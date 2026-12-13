export type AspectRatioId = "16:9" | "1:1" | "9:16" | "4:3";

export type ResolutionPreset = "720p" | "1080p";

export type FpsPreset = 30 | 60;

export type ExportFormat = "mp4" | "webm" | "gif";

export type BackgroundKind = "gradient" | "solid" | "image";

export type WindowFrameStyle = "none" | "terminal" | "minimal";

export interface GradientPreset {
  id: string;
  name: string;
  angle: number;
  stops: readonly [string, string, ...string[]];
}

export interface BackgroundSettings {
  kind: BackgroundKind;
  gradientId: string;
  solidColor: string;
  imageDataUrl: string | null;
}

export interface SceneSettings {
  background: BackgroundSettings;
  padding: number; // 0..24 percentage of shorter canvas edge
  borderRadius: number; // 0..36 px at 1080p baseline
  shadow: number; // 0..100 intensity
  frameStyle: WindowFrameStyle;
  windowTitle: string;
}

export interface ZoomKeyframe {
  id: string;
  time: number; // seconds from video start
  duration: number; // seconds total bar length
  scale: number; // 1.0..3.5
  centerX: number; // 0..1 normalized source X
  centerY: number; // 0..1 normalized source Y
}

export interface TrimRange {
  start: number;
  end: number;
}

export interface OutputSettings {
  aspectRatio: AspectRatioId;
  resolution: ResolutionPreset;
  fps: FpsPreset;
  format: ExportFormat;
}

export interface ProjectState {
  version: 1;
  scene: SceneSettings;
  output: OutputSettings;
  trim: TrimRange;
  keyframes: ZoomKeyframe[];
}

export interface CameraState {
  scale: number;
  centerX: number;
  centerY: number;
  activeKeyframeId: string | null;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VideoLayout {
  frameRect: Rect;
  titleBarRect: Rect | null;
  videoRect: Rect;
  borderRadius: number;
}

export const GRADIENT_PRESETS: readonly GradientPreset[] = [
  {
    id: "obsidian",
    name: "Obsidyen",
    angle: 135,
    stops: ["#0f1115", "#1c2028", "#101319"],
  },
  {
    id: "amber-dusk",
    name: "Kehribar",
    angle: 135,
    stops: ["#1a1410", "#3a2514", "#151210"],
  },
  {
    id: "slate-steel",
    name: "Çelik",
    angle: 145,
    stops: ["#161b22", "#263241", "#12161c"],
  },
  {
    id: "pine-night",
    name: "Çam Gecesi",
    angle: 135,
    stops: ["#0d1915", "#18332a", "#0c1411"],
  },
  {
    id: "copper-smoke",
    name: "Bakır",
    angle: 125,
    stops: ["#1c1512", "#47291b", "#1a1715"],
  },
  {
    id: "nordic-fog",
    name: "Sis",
    angle: 150,
    stops: ["#262a30", "#3d444d", "#1e2126"],
  },
  {
    id: "sandstone",
    name: "Kumtaşı",
    angle: 135,
    stops: ["#d6cfc4", "#b9afa0", "#cfc7bb"],
  },
  {
    id: "graphite",
    name: "Grafit",
    angle: 180,
    stops: ["#18181b", "#09090b"],
  },
] as const;

export const SOLID_SWATCHES: readonly string[] = [
  "#09090b",
  "#18181b",
  "#1e242b",
  "#14201b",
  "#261a12",
  "#e4e0d8",
] as const;

export const DEMO_DURATION_SECONDS = 10;

export function createDefaultKeyframes(): ZoomKeyframe[] {
  return [
    {
      id: "demo-zoom-1",
      time: 1.8,
      duration: 3.2,
      scale: 1.75,
      centerX: 0.36,
      centerY: 0.42,
    },
    {
      id: "demo-zoom-2",
      time: 6.0,
      duration: 2.8,
      scale: 1.9,
      centerX: 0.68,
      centerY: 0.62,
    },
  ];
}

export function createDefaultProjectState(duration = DEMO_DURATION_SECONDS): ProjectState {
  return {
    version: 1,
    scene: {
      background: {
        kind: "gradient",
        gradientId: "amber-dusk",
        solidColor: "#18181b",
        imageDataUrl: null,
      },
      padding: 9,
      borderRadius: 14,
      shadow: 65,
      frameStyle: "terminal",
      windowTitle: "kadraj — zsh",
    },
    output: {
      aspectRatio: "16:9",
      resolution: "1080p",
      fps: 30,
      format: "mp4",
    },
    trim: {
      start: 0,
      end: duration,
    },
    keyframes: createDefaultKeyframes(),
  };
}
