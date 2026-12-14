import { afterEach, describe, expect, it, vi } from "vitest";
import { detectExportCapabilities, exportProjectVideo, type ExportProgress } from "../exporter";
import { createDefaultProjectState } from "../types";

function createFakeCanvasContext(width: number, height: number): CanvasRenderingContext2D {
  const noop = vi.fn();
  const gradient = { addColorStop: vi.fn() };
  return {
    save: noop,
    restore: noop,
    scale: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    rect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    fillText: noop,
    drawImage: noop,
    measureText: () => ({ width: 24 }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    getImageData: () => ({
      data: new Uint8ClampedArray(width * height * 4),
      width,
      height,
    }),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    shadowColor: "",
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    imageSmoothingEnabled: true,
    imageSmoothingQuality: "high",
  } as unknown as CanvasRenderingContext2D;
}

function createFakeDocument(trackStop: ReturnType<typeof vi.fn>) {
  return {
    createElement(tag: string) {
      if (tag !== "canvas") return {};
      const canvas: Record<string, unknown> = {
        width: 320,
        height: 180,
        getContext() {
          return createFakeCanvasContext(
            canvas.width as number,
            canvas.height as number,
          );
        },
        captureStream() {
          return {
            getTracks: () => [{ stop: trackStop }],
          };
        },
      };
      return canvas;
    },
  };
}

class FakeExportMediaRecorder {
  static supported = new Set<string>(["video/webm;codecs=vp9"]);
  static instances: FakeExportMediaRecorder[] = [];

  static isTypeSupported(mime: string): boolean {
    return FakeExportMediaRecorder.supported.has(mime);
  }

  state: "inactive" | "recording" = "inactive";
  ondataavailable: ((ev: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  stopCalls = 0;
  private mimeType: string;

  constructor(_stream: MediaStream, opts?: { mimeType?: string }) {
    this.mimeType = opts?.mimeType ?? "video/webm";
    FakeExportMediaRecorder.instances.push(this);
  }

  start(): void {
    this.state = "recording";
  }

  stop(): void {
    this.stopCalls += 1;
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["webm-bytes"], { type: this.mimeType }) });
    this.onstop?.();
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeExportMediaRecorder.instances = [];
  FakeExportMediaRecorder.supported = new Set(["video/webm;codecs=vp9"]);
});

describe("exporter capabilities and pipelines", () => {
  it("reports empty capabilities in non-browser environment", async () => {
    const caps = await detectExportCapabilities();
    expect(caps).toEqual({
      webCodecsMp4: false,
      avcCodec: null,
      mediaRecorderWebm: false,
      webmMimeType: null,
    });
  });

  it("detects WebCodecs AVC and MediaRecorder WebM capabilities when available", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("VideoFrame", function VideoFrame() {});
    vi.stubGlobal("VideoEncoder", {
      isConfigSupported: vi
        .fn()
        .mockResolvedValueOnce({ supported: false })
        .mockResolvedValueOnce({ supported: true }),
    });
    vi.stubGlobal("MediaRecorder", FakeExportMediaRecorder);

    const caps = await detectExportCapabilities();
    expect(caps).toEqual({
      webCodecsMp4: true,
      avcCodec: "avc1.4d0028",
      mediaRecorderWebm: true,
      webmMimeType: "video/webm;codecs=vp9",
    });
  });

  it("exports a valid GIF89a blob at 15 fps and reports progress", async () => {
    const trackStop = vi.fn();
    vi.stubGlobal("window", {
      setTimeout: (fn: () => void) => {
        fn();
        return 0;
      },
    });
    vi.stubGlobal("document", createFakeDocument(trackStop));

    const project = createDefaultProjectState(1);
    project.output.format = "gif";
    project.output.resolution = "720p";
    project.trim = { start: 0, end: 0.25 };

    const progressEvents: ExportProgress[] = [];
    const result = await exportProjectVideo({
      source: { kind: "demo", duration: 1 },
      project,
      backgroundImage: null,
      onProgress: (p) => progressEvents.push(p),
    });

    expect(result.actualFormat).toBe("gif");
    expect(result.usedFallback).toBe(false);
    expect(result.filename.endsWith(".gif")).toBe(true);
    expect(result.blob.type).toBe("image/gif");
    // 0.25s * 15fps = 4 frames
    expect(progressEvents.length).toBe(4);
    expect(progressEvents[progressEvents.length - 1]!.progress).toBe(1);

    const header = new TextDecoder().decode(
      new Uint8Array(await result.blob.arrayBuffer()).slice(0, 6),
    );
    expect(header).toBe("GIF89a");
  });

  it("falls back from MP4 to WebM when WebCodecs is absent and stops recorder only once on abort", async () => {
    const trackStop = vi.fn();
    vi.stubGlobal("window", {
      setTimeout: (fn: () => void) => {
        fn();
        return 0;
      },
    });
    vi.stubGlobal("document", createFakeDocument(trackStop));
    vi.stubGlobal("MediaRecorder", FakeExportMediaRecorder);

    const project = createDefaultProjectState(1);
    project.output.format = "mp4";
    project.output.fps = 30;
    project.trim = { start: 0, end: 0.25 };

    const result = await exportProjectVideo({
      source: { kind: "demo", duration: 1 },
      project,
      backgroundImage: null,
      onProgress: () => {},
    });

    expect(result.actualFormat).toBe("webm");
    expect(result.usedFallback).toBe(true);
    expect(result.note).toBeTruthy();
    expect(trackStop).toHaveBeenCalledTimes(1);

    // Abort mid-export: recorder.stop() must be called exactly once (catch checks state !== "inactive")
    FakeExportMediaRecorder.instances = [];
    const controller = new AbortController();
    let frames = 0;

    await expect(
      exportProjectVideo({
        source: { kind: "demo", duration: 1 },
        project,
        backgroundImage: null,
        signal: controller.signal,
        onProgress: () => {
          frames += 1;
          if (frames === 2) {
            controller.abort();
          }
        },
      }),
    ).rejects.toMatchObject({ name: "AbortError" });

    expect(FakeExportMediaRecorder.instances[0]!.stopCalls).toBe(1);
    expect(trackStop).toHaveBeenCalledTimes(2);
  });

  it("throws a clear error when neither WebCodecs nor MediaRecorder is supported", async () => {
    const project = createDefaultProjectState(1);
    project.output.format = "mp4";

    await expect(
      exportProjectVideo({
        source: { kind: "demo", duration: 1 },
        project,
        backgroundImage: null,
        onProgress: () => {},
      }),
    ).rejects.toThrow(/WebCodecs MP4.*MediaRecorder WebM/i);
  });
});
