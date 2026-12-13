import {
  computeCameraSourceRect,
  computeVideoLayout,
  videoNormalizedToCanvasPoint,
} from "./aspect";
import {
  GRADIENT_PRESETS,
  type CameraState,
  type Rect,
  type SceneSettings,
} from "./types";

export interface TargetOverlay {
  centerX: number;
  centerY: number;
  active: boolean;
}

export interface CompositeRenderParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  source: CanvasImageSource;
  sourceWidth: number;
  sourceHeight: number;
  scene: SceneSettings;
  camera: CameraState;
  backgroundImage?: HTMLImageElement | null;
  overlayTarget?: TargetOverlay | null;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, Math.min(rect.width, rect.height) / 2));
  const { x, y, width: w, height: h } = rect;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: SceneSettings,
  backgroundImage?: HTMLImageElement | null,
): void {
  const { background } = scene;

  if (background.kind === "image" && backgroundImage && backgroundImage.complete && backgroundImage.naturalWidth > 0) {
    const imgW = backgroundImage.naturalWidth;
    const imgH = backgroundImage.naturalHeight;
    const scale = Math.max(width / imgW, height / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const dx = (width - drawW) / 2;
    const dy = (height - drawH) / 2;
    ctx.drawImage(backgroundImage, dx, dy, drawW, drawH);
    return;
  }

  if (background.kind === "solid") {
    ctx.fillStyle = background.solidColor || "#18181b";
    ctx.fillRect(0, 0, width, height);
    return;
  }

  const preset =
    GRADIENT_PRESETS.find((g) => g.id === background.gradientId) ??
    GRADIENT_PRESETS[0]!;

  const rad = (preset.angle * Math.PI) / 180;
  const cx = width / 2;
  const cy = height / 2;
  const halfDiag = Math.hypot(width, height) / 2;

  const grad = ctx.createLinearGradient(
    cx - Math.cos(rad) * halfDiag,
    cy - Math.sin(rad) * halfDiag,
    cx + Math.cos(rad) * halfDiag,
    cy + Math.sin(rad) * halfDiag,
  );

  const stops = preset.stops;
  stops.forEach((color, idx) => {
    grad.addColorStop(idx / Math.max(1, stops.length - 1), color);
  });

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle ambient vignette for depth without adding neon/generic glow
  const vignette = ctx.createRadialGradient(
    cx,
    cy,
    Math.min(width, height) * 0.25,
    cx,
    cy,
    halfDiag * 1.15,
  );
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, "rgba(0, 0, 0, 0.28)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

function drawTerminalTitleBar(
  ctx: CanvasRenderingContext2D,
  titleBarRect: Rect,
  title: string,
  scaleFactor: number,
): void {
  const { x, y, width, height } = titleBarRect;

  ctx.fillStyle = "#16181d";
  ctx.fillRect(x, y, width, height);

  // Subtle bottom hairline separator
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.fillRect(x, y + height - Math.max(1, scaleFactor), width, Math.max(1, scaleFactor));

  // Minimalist terminal window dots
  const dotRadius = Math.max(3, 5.2 * scaleFactor);
  const dotY = y + height / 2;
  const startX = x + 18 * scaleFactor;
  const gap = 18 * scaleFactor;
  const dotColors = ["#f59e0b", "#52525b", "#3f3f46"];

  dotColors.forEach((color, i) => {
    ctx.beginPath();
    ctx.arc(startX + i * gap, dotY, dotRadius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  });

  // Centered window title
  const fontSize = Math.max(9, Math.round(13 * scaleFactor));
  ctx.font = `500 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.fillStyle = "#a1a1aa";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title || "kadraj — terminal", x + width / 2, dotY + 0.5, width - 140 * scaleFactor);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
}

function drawTargetOverlay(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  active: boolean,
  scaleFactor: number,
): void {
  const outerR = Math.max(10, 18 * scaleFactor);
  const innerR = Math.max(3, 4.5 * scaleFactor);

  ctx.save();
  ctx.strokeStyle = active ? "#f59e0b" : "rgba(245, 158, 11, 0.75)";
  ctx.lineWidth = Math.max(1.5, 2.2 * scaleFactor);

  ctx.beginPath();
  ctx.arc(x, y, outerR, 0, Math.PI * 2);
  ctx.stroke();

  // Crosshair ticks
  const tick = outerR + 6 * scaleFactor;
  ctx.beginPath();
  ctx.moveTo(x - tick, y);
  ctx.lineTo(x - outerR * 0.55, y);
  ctx.moveTo(x + outerR * 0.55, y);
  ctx.lineTo(x + tick, y);
  ctx.moveTo(x, y - tick);
  ctx.lineTo(x, y - outerR * 0.55);
  ctx.moveTo(x, y + outerR * 0.55);
  ctx.lineTo(x, y + tick);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, innerR, 0, Math.PI * 2);
  ctx.fillStyle = "#f59e0b";
  ctx.fill();
  ctx.restore();
}

/**
 * Renders one complete composited Kadraj studio frame onto `ctx`.
 * Returns the computed layout so callers can map pointer interactions cleanly.
 */
export function renderCompositeFrame(params: CompositeRenderParams) {
  const {
    ctx,
    width,
    height,
    source,
    sourceWidth,
    sourceHeight,
    scene,
    camera,
    backgroundImage,
    overlayTarget,
  } = params;

  const scaleFactor = Math.min(width, height) / 1080;

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // 1. Background
  drawBackground(ctx, width, height, scene, backgroundImage);

  // 2. Layout calculation
  const layout = computeVideoLayout(
    width,
    height,
    sourceWidth,
    sourceHeight,
    scene.padding,
    scene.borderRadius,
    scene.frameStyle,
  );

  // 3. Drop shadow behind window frame
  if (scene.shadow > 0) {
    const strength = scene.shadow / 100;
    ctx.save();
    traceRoundedRect(ctx, layout.frameRect, layout.borderRadius);
    ctx.shadowColor = `rgba(0, 0, 0, ${(0.58 * strength).toFixed(3)})`;
    ctx.shadowBlur = Math.max(4, 68 * strength * scaleFactor);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 24 * strength * scaleFactor;
    ctx.fillStyle = "#09090b";
    ctx.fill();
    ctx.restore();
  }

  // 4. Clipped window frame + title bar + zoomed video
  ctx.save();
  traceRoundedRect(ctx, layout.frameRect, layout.borderRadius);
  ctx.clip();

  // Fill dark backdrop inside frame to avoid edge fringing
  ctx.fillStyle = "#09090b";
  ctx.fillRect(
    layout.frameRect.x,
    layout.frameRect.y,
    layout.frameRect.width,
    layout.frameRect.height,
  );

  if (layout.titleBarRect && scene.frameStyle === "terminal") {
    drawTerminalTitleBar(ctx, layout.titleBarRect, scene.windowTitle, scaleFactor);
  }

  // Clip strictly to the video area and draw cropped/zoomed source
  ctx.save();
  ctx.beginPath();
  ctx.rect(
    layout.videoRect.x,
    layout.videoRect.y,
    layout.videoRect.width,
    layout.videoRect.height,
  );
  ctx.clip();

  const crop = computeCameraSourceRect(sourceWidth, sourceHeight, camera);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    source,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    layout.videoRect.x,
    layout.videoRect.y,
    layout.videoRect.width,
    layout.videoRect.height,
  );
  ctx.restore();

  ctx.restore();

  // 5. Crisp 1px window border for terminal & minimal styles
  if (scene.frameStyle === "terminal" || scene.frameStyle === "minimal") {
    ctx.save();
    traceRoundedRect(ctx, layout.frameRect, layout.borderRadius);
    ctx.strokeStyle =
      scene.frameStyle === "terminal"
        ? "rgba(255, 255, 255, 0.14)"
        : "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = Math.max(1, 1.5 * scaleFactor);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Optional interactive zoom target reticle (preview only)
  if (overlayTarget) {
    const pt = videoNormalizedToCanvasPoint(
      overlayTarget.centerX,
      overlayTarget.centerY,
      layout,
      sourceWidth,
      sourceHeight,
      camera,
    );
    if (pt.visible) {
      drawTargetOverlay(ctx, pt.x, pt.y, overlayTarget.active, scaleFactor);
    }
  }

  ctx.restore();
  return layout;
}
