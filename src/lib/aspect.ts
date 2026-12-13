import type {
  AspectRatioId,
  CameraState,
  Rect,
  ResolutionPreset,
  VideoLayout,
  WindowFrameStyle,
} from "./types";

export interface Dimensions {
  width: number;
  height: number;
}

export const ASPECT_RATIO_VALUES: Record<AspectRatioId, number> = {
  "16:9": 16 / 9,
  "1:1": 1,
  "9:16": 9 / 16,
  "4:3": 4 / 3,
};

const RESOLUTION_SHORT_EDGE: Record<ResolutionPreset, number> = {
  "720p": 720,
  "1080p": 1080,
};

function roundToEven(value: number): number {
  const rounded = Math.max(2, Math.round(value));
  return rounded % 2 === 0 ? rounded : rounded + 1;
}

/**
 * Computes output pixel dimensions for an aspect ratio and resolution preset.
 * Dimensions are guaranteed to be positive even integers (required by H.264/WebCodecs).
 */
export function computeOutputDimensions(
  aspectRatio: AspectRatioId,
  resolution: ResolutionPreset,
): Dimensions {
  const shortEdge = RESOLUTION_SHORT_EDGE[resolution];
  const ratio = ASPECT_RATIO_VALUES[aspectRatio];

  if (ratio >= 1) {
    const height = roundToEven(shortEdge);
    const width = roundToEven(shortEdge * ratio);
    return { width, height };
  }

  const width = roundToEven(shortEdge);
  const height = roundToEven(shortEdge / ratio);
  return { width, height };
}

/**
 * Computes the outer window frame, optional terminal title bar, and inner video
 * rectangles inside the output canvas, preserving the source aspect ratio.
 */
export function computeVideoLayout(
  canvasWidth: number,
  canvasHeight: number,
  sourceWidth: number,
  sourceHeight: number,
  paddingPercent: number,
  borderRadiusPx: number,
  frameStyle: WindowFrameStyle,
): VideoLayout {
  const safeCanvasW = Math.max(1, canvasWidth);
  const safeCanvasH = Math.max(1, canvasHeight);
  const safeSourceW = Math.max(1, sourceWidth);
  const safeSourceH = Math.max(1, sourceHeight);

  const clampedPadding = Math.min(35, Math.max(0, paddingPercent));
  const minEdge = Math.min(safeCanvasW, safeCanvasH);
  const scaleFactor = minEdge / 1080;

  const pad = (minEdge * clampedPadding) / 100;
  const availW = Math.max(16, safeCanvasW - pad * 2);
  const availH = Math.max(16, safeCanvasH - pad * 2);

  const rawTitleBarH = frameStyle === "terminal" ? Math.round(38 * scaleFactor) : 0;
  const titleBarH = Math.min(rawTitleBarH, Math.floor(availH * 0.25));
  const maxVideoH = Math.max(8, availH - titleBarH);

  const sourceAspect = safeSourceW / safeSourceH;
  const availAspect = availW / maxVideoH;

  let videoW: number;
  let videoH: number;

  if (sourceAspect > availAspect) {
    videoW = availW;
    videoH = availW / sourceAspect;
  } else {
    videoH = maxVideoH;
    videoW = maxVideoH * sourceAspect;
  }

  const frameW = videoW;
  const frameH = videoH + titleBarH;
  const frameX = (safeCanvasW - frameW) / 2;
  const frameY = (safeCanvasH - frameH) / 2;

  const frameRect: Rect = {
    x: frameX,
    y: frameY,
    width: frameW,
    height: frameH,
  };

  const titleBarRect: Rect | null =
    titleBarH > 0
      ? {
          x: frameX,
          y: frameY,
          width: frameW,
          height: titleBarH,
        }
      : null;

  const videoRect: Rect = {
    x: frameX,
    y: frameY + titleBarH,
    width: videoW,
    height: videoH,
  };

  const scaledRadius = Math.max(
    0,
    Math.min(Math.min(frameW, frameH) / 2, borderRadiusPx * scaleFactor),
  );

  return {
    frameRect,
    titleBarRect,
    videoRect,
    borderRadius: scaledRadius,
  };
}

/**
 * Computes the cropped source rectangle in source-pixel space for the current camera state.
 * Clamped strictly within [0, sourceWidth] x [0, sourceHeight] so the camera never exposes
 * out-of-bounds areas.
 */
export function computeCameraSourceRect(
  sourceWidth: number,
  sourceHeight: number,
  camera: Pick<CameraState, "scale" | "centerX" | "centerY">,
): Rect {
  const safeW = Math.max(1, sourceWidth);
  const safeH = Math.max(1, sourceHeight);
  const scale = Math.max(1, Number.isFinite(camera.scale) ? camera.scale : 1);

  const sw = safeW / scale;
  const sh = safeH / scale;

  const cx = Math.min(1, Math.max(0, Number.isFinite(camera.centerX) ? camera.centerX : 0.5));
  const cy = Math.min(1, Math.max(0, Number.isFinite(camera.centerY) ? camera.centerY : 0.5));

  const maxSx = safeW - sw;
  const maxSy = safeH - sh;

  const sx = Math.min(maxSx, Math.max(0, cx * safeW - sw / 2));
  const sy = Math.min(maxSy, Math.max(0, cy * safeH - sh / 2));

  return {
    x: sx,
    y: sy,
    width: sw,
    height: sh,
  };
}

export interface NormalizedPointHit {
  x: number;
  y: number;
  inside: boolean;
}

/**
 * Converts a point in output-canvas coordinates into normalized [0, 1] source-video
 * coordinates, compensating for both scene layout and the active camera zoom viewport.
 */
export function canvasPointToVideoNormalized(
  canvasX: number,
  canvasY: number,
  layout: VideoLayout,
  sourceWidth: number,
  sourceHeight: number,
  camera: Pick<CameraState, "scale" | "centerX" | "centerY">,
): NormalizedPointHit {
  const { videoRect } = layout;
  const inside =
    canvasX >= videoRect.x &&
    canvasX <= videoRect.x + videoRect.width &&
    canvasY >= videoRect.y &&
    canvasY <= videoRect.y + videoRect.height;

  const localU = Math.min(
    1,
    Math.max(0, (canvasX - videoRect.x) / Math.max(1e-6, videoRect.width)),
  );
  const localV = Math.min(
    1,
    Math.max(0, (canvasY - videoRect.y) / Math.max(1e-6, videoRect.height)),
  );

  const safeW = Math.max(1, sourceWidth);
  const safeH = Math.max(1, sourceHeight);
  const crop = computeCameraSourceRect(safeW, safeH, camera);

  const sourceX = crop.x + localU * crop.width;
  const sourceY = crop.y + localV * crop.height;

  return {
    x: Math.min(1, Math.max(0, sourceX / safeW)),
    y: Math.min(1, Math.max(0, sourceY / safeH)),
    inside,
  };
}

/**
 * Maps a normalized [0, 1] source-video point to output-canvas coordinates under the
 * current layout and camera viewport (used for rendering zoom target crosshair overlays).
 */
export function videoNormalizedToCanvasPoint(
  normX: number,
  normY: number,
  layout: VideoLayout,
  sourceWidth: number,
  sourceHeight: number,
  camera: Pick<CameraState, "scale" | "centerX" | "centerY">,
): { x: number; y: number; visible: boolean } {
  const safeW = Math.max(1, sourceWidth);
  const safeH = Math.max(1, sourceHeight);
  const crop = computeCameraSourceRect(safeW, safeH, camera);

  const srcX = Math.min(1, Math.max(0, normX)) * safeW;
  const srcY = Math.min(1, Math.max(0, normY)) * safeH;

  const u = (srcX - crop.x) / Math.max(1e-6, crop.width);
  const v = (srcY - crop.y) / Math.max(1e-6, crop.height);

  const visible = u >= 0 && u <= 1 && v >= 0 && v <= 1;

  return {
    x: layout.videoRect.x + u * layout.videoRect.width,
    y: layout.videoRect.y + v * layout.videoRect.height,
    visible,
  };
}
