import {
  clampTrimRange,
  clampZoomKeyframe,
} from "./camera";
import {
  createDefaultProjectState,
  GRADIENT_PRESETS,
  type AspectRatioId,
  type BackgroundKind,
  type ExportFormat,
  type FpsPreset,
  type ProjectState,
  type ResolutionPreset,
  type WindowFrameStyle,
  type ZoomKeyframe,
} from "./types";

export const STORAGE_KEY = "kadraj:project:v1";

const VALID_ASPECT_RATIOS = new Set<AspectRatioId>(["16:9", "1:1", "9:16", "4:3"]);
const VALID_RESOLUTIONS = new Set<ResolutionPreset>(["720p", "1080p"]);
const VALID_FPS = new Set<FpsPreset>([30, 60]);
const VALID_FORMATS = new Set<ExportFormat>(["mp4", "webm", "gif"]);
const VALID_BG_KINDS = new Set<BackgroundKind>(["gradient", "solid", "image"]);
const VALID_FRAMES = new Set<WindowFrameStyle>(["none", "terminal", "minimal"]);
const VALID_GRADIENT_IDS = new Set<string>(GRADIENT_PRESETS.map((g) => g.id));

const MAX_PERSISTED_BG_IMAGE_CHARS = 750_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asString(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

/**
 * Serializes project state to JSON for localStorage.
 * Oversized background image data URLs are omitted to avoid quota failures.
 */
export function serializeProjectState(state: ProjectState): string {
  const safeImage =
    state.scene.background.imageDataUrl &&
    state.scene.background.imageDataUrl.length <= MAX_PERSISTED_BG_IMAGE_CHARS
      ? state.scene.background.imageDataUrl
      : null;

  const payload: ProjectState = {
    ...state,
    scene: {
      ...state.scene,
      background: {
        ...state.scene.background,
        kind:
          state.scene.background.kind === "image" && !safeImage
            ? "gradient"
            : state.scene.background.kind,
        imageDataUrl: safeImage,
      },
    },
  };

  return JSON.stringify(payload);
}

/**
 * Deserializes and sanitizes JSON project state, falling back cleanly for invalid fields.
 */
export function deserializeProjectState(
  raw: string,
  videoDuration: number,
): ProjectState | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isRecord(parsed)) {
    return null;
  }

  const defaults = createDefaultProjectState(videoDuration);

  const rawScene = isRecord(parsed.scene) ? parsed.scene : {};
  const rawBg = isRecord(rawScene.background) ? rawScene.background : {};
  const rawOutput = isRecord(parsed.output) ? parsed.output : {};
  const rawTrim = isRecord(parsed.trim) ? parsed.trim : {};

  const bgKindCandidate = asString(rawBg.kind, defaults.scene.background.kind) as BackgroundKind;
  const bgKind: BackgroundKind = VALID_BG_KINDS.has(bgKindCandidate)
    ? bgKindCandidate
    : defaults.scene.background.kind;

  const gradientIdCandidate = asString(
    rawBg.gradientId,
    defaults.scene.background.gradientId,
  );
  const gradientId = VALID_GRADIENT_IDS.has(gradientIdCandidate)
    ? gradientIdCandidate
    : defaults.scene.background.gradientId;

  const solidColor = asString(rawBg.solidColor, defaults.scene.background.solidColor);
  const imageDataUrl =
    typeof rawBg.imageDataUrl === "string" &&
    rawBg.imageDataUrl.startsWith("data:image/") &&
    rawBg.imageDataUrl.length <= MAX_PERSISTED_BG_IMAGE_CHARS
      ? rawBg.imageDataUrl
      : null;

  const frameCandidate = asString(
    rawScene.frameStyle,
    defaults.scene.frameStyle,
  ) as WindowFrameStyle;
  const frameStyle: WindowFrameStyle = VALID_FRAMES.has(frameCandidate)
    ? frameCandidate
    : defaults.scene.frameStyle;

  const aspectCandidate = asString(
    rawOutput.aspectRatio,
    defaults.output.aspectRatio,
  ) as AspectRatioId;
  const aspectRatio: AspectRatioId = VALID_ASPECT_RATIOS.has(aspectCandidate)
    ? aspectCandidate
    : defaults.output.aspectRatio;

  const resolutionCandidate = asString(
    rawOutput.resolution,
    defaults.output.resolution,
  ) as ResolutionPreset;
  const resolution: ResolutionPreset = VALID_RESOLUTIONS.has(resolutionCandidate)
    ? resolutionCandidate
    : defaults.output.resolution;

  const fpsCandidate = asNumber(rawOutput.fps, defaults.output.fps) as FpsPreset;
  const fps: FpsPreset = VALID_FPS.has(fpsCandidate)
    ? fpsCandidate
    : defaults.output.fps;

  const formatCandidate = asString(
    rawOutput.format,
    defaults.output.format,
  ) as ExportFormat;
  const format: ExportFormat = VALID_FORMATS.has(formatCandidate)
    ? formatCandidate
    : defaults.output.format;

  const keyframes: ZoomKeyframe[] = Array.isArray(parsed.keyframes)
    ? parsed.keyframes
        .filter((item): item is Record<string, unknown> => isRecord(item))
        .map((item, idx) =>
          clampZoomKeyframe(
            {
              id: asString(item.id, `zoom-${idx + 1}`),
              time: asNumber(item.time, 0),
              duration: asNumber(item.duration, 2.5),
              scale: asNumber(item.scale, 1.75),
              centerX: asNumber(item.centerX, 0.5),
              centerY: asNumber(item.centerY, 0.5),
            },
            videoDuration,
          ),
        )
    : defaults.keyframes;

  const trim = clampTrimRange(
    {
      start: asNumber(rawTrim.start, 0),
      end: asNumber(rawTrim.end, videoDuration),
    },
    videoDuration,
  );

  return {
    version: 1,
    scene: {
      background: {
        kind: bgKind === "image" && !imageDataUrl ? "gradient" : bgKind,
        gradientId,
        solidColor,
        imageDataUrl,
      },
      padding: Math.min(24, Math.max(0, asNumber(rawScene.padding, defaults.scene.padding))),
      borderRadius: Math.min(
        36,
        Math.max(0, asNumber(rawScene.borderRadius, defaults.scene.borderRadius)),
      ),
      shadow: Math.min(100, Math.max(0, asNumber(rawScene.shadow, defaults.scene.shadow))),
      frameStyle,
      windowTitle: asString(rawScene.windowTitle, defaults.scene.windowTitle).slice(0, 80),
    },
    output: {
      aspectRatio,
      resolution,
      fps,
      format,
    },
    trim,
    keyframes,
  };
}

export function loadProjectFromStorage(videoDuration: number): ProjectState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return deserializeProjectState(raw, videoDuration);
  } catch {
    return null;
  }
}

export function saveProjectToStorage(state: ProjectState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeProjectState(state));
    return true;
  } catch {
    return false;
  }
}
