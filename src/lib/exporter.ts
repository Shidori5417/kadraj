import { applyPalette, GIFEncoder, quantize } from "gifenc";
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import { computeOutputDimensions } from "./aspect";
import { clampTrimRange, evaluateCameraAtTime } from "./camera";
import { renderCompositeFrame } from "./compositor";
import {
  DEMO_SOURCE_HEIGHT,
  DEMO_SOURCE_WIDTH,
  renderSyntheticTerminalFrame,
} from "./demo-video";
import type { ExportFormat, ProjectState } from "./types";

export interface ExportCapabilities {
  webCodecsMp4: boolean;
  avcCodec: string | null;
  mediaRecorderWebm: boolean;
  webmMimeType: string | null;
}

export interface ExportProgress {
  progress: number; // 0..1
  stage: string;
  currentFrame: number;
  totalFrames: number;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  actualFormat: ExportFormat;
  usedFallback: boolean;
  note?: string;
}

export type ExportVideoSource =
  | {
      kind: "demo";
      duration: number;
    }
  | {
      kind: "video";
      video: HTMLVideoElement;
      width: number;
      height: number;
      duration: number;
    };

const AVC_CANDIDATES = [
  "avc1.640028", // High Profile Level 4.0 (1080p)
  "avc1.4d0028", // Main Profile Level 4.0
  "avc1.42001f", // Baseline Profile Level 3.1
] as const;

const WEBM_CANDIDATES = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
] as const;

export async function detectExportCapabilities(): Promise<ExportCapabilities> {
  if (typeof window === "undefined") {
    return {
      webCodecsMp4: false,
      avcCodec: null,
      mediaRecorderWebm: false,
      webmMimeType: null,
    };
  }

  let avcCodec: string | null = null;
  if (
    typeof VideoEncoder !== "undefined" &&
    typeof VideoFrame !== "undefined" &&
    typeof VideoEncoder.isConfigSupported === "function"
  ) {
    for (const codec of AVC_CANDIDATES) {
      try {
        const support = await VideoEncoder.isConfigSupported({
          codec,
          width: 1280,
          height: 720,
          bitrate: 5_000_000,
          framerate: 30,
        });
        if (support.supported) {
          avcCodec = codec;
          break;
        }
      } catch {
        // Continue checking next AVC profile
      }
    }
  }

  let webmMimeType: string | null = null;
  if (typeof MediaRecorder !== "undefined") {
    for (const mime of WEBM_CANDIDATES) {
      if (MediaRecorder.isTypeSupported(mime)) {
        webmMimeType = mime;
        break;
      }
    }
  }

  return {
    webCodecsMp4: avcCodec !== null,
    avcCodec,
    mediaRecorderWebm: webmMimeType !== null,
    webmMimeType,
  };
}

function seekVideoElement(video: HTMLVideoElement, timeSec: number): Promise<void> {
  const clamped = Math.max(0, Math.min(Number.isFinite(video.duration) ? video.duration : timeSec, timeSec));
  if (Math.abs(video.currentTime - clamped) < 0.002 && video.readyState >= 2) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Video karesine gidilirken hata oluştu."));
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, 1500);

    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };

    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.currentTime = clamped;
  });
}

function createTimestampFilename(ext: string): string {
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
    "-",
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
  ].join("");
  return `kadraj-demo-${stamp}.${ext}`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

interface InternalRenderContext {
  outputCanvas: HTMLCanvasElement;
  outputCtx: CanvasRenderingContext2D;
  demoCanvas: HTMLCanvasElement | null;
  demoCtx: CanvasRenderingContext2D | null;
  sourceWidth: number;
  sourceHeight: number;
}

function createRenderContext(
  width: number,
  height: number,
  source: ExportVideoSource,
): InternalRenderContext {
  const outputCanvas = document.createElement("canvas");
  outputCanvas.width = width;
  outputCanvas.height = height;
  const outputCtx = outputCanvas.getContext("2d", { willReadFrequently: false });
  if (!outputCtx) {
    throw new Error("Canvas 2D bağlamı oluşturulamadı.");
  }

  let demoCanvas: HTMLCanvasElement | null = null;
  let demoCtx: CanvasRenderingContext2D | null = null;

  if (source.kind === "demo") {
    demoCanvas = document.createElement("canvas");
    demoCanvas.width = DEMO_SOURCE_WIDTH;
    demoCanvas.height = DEMO_SOURCE_HEIGHT;
    demoCtx = demoCanvas.getContext("2d");
  }

  return {
    outputCanvas,
    outputCtx,
    demoCanvas,
    demoCtx,
    sourceWidth: source.kind === "demo" ? DEMO_SOURCE_WIDTH : source.width,
    sourceHeight: source.kind === "demo" ? DEMO_SOURCE_HEIGHT : source.height,
  };
}

async function renderFrameAtTime(
  rc: InternalRenderContext,
  source: ExportVideoSource,
  project: ProjectState,
  timeSec: number,
  backgroundImage: HTMLImageElement | null,
): Promise<void> {
  const camera = evaluateCameraAtTime(project.keyframes, timeSec);
  let frameSource: CanvasImageSource;

  if (source.kind === "demo") {
    renderSyntheticTerminalFrame(
      rc.demoCtx!,
      DEMO_SOURCE_WIDTH,
      DEMO_SOURCE_HEIGHT,
      timeSec,
    );
    frameSource = rc.demoCanvas!;
  } else {
    await seekVideoElement(source.video, timeSec);
    frameSource = source.video;
  }

  renderCompositeFrame({
    ctx: rc.outputCtx,
    width: rc.outputCanvas.width,
    height: rc.outputCanvas.height,
    source: frameSource,
    sourceWidth: rc.sourceWidth,
    sourceHeight: rc.sourceHeight,
    scene: project.scene,
    camera,
    backgroundImage,
  });
}

async function exportMp4WithWebCodecs(
  source: ExportVideoSource,
  project: ProjectState,
  avcCodec: string,
  backgroundImage: HTMLImageElement | null,
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const { width, height } = computeOutputDimensions(
    project.output.aspectRatio,
    project.output.resolution,
  );
  const fps = project.output.fps;
  const trim = clampTrimRange(project.trim, source.duration);
  const clipDuration = Math.max(0.25, trim.end - trim.start);
  const totalFrames = Math.max(1, Math.round(clipDuration * fps));

  const rc = createRenderContext(width, height, source);

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: "avc",
      width,
      height,
      frameRate: fps,
    },
    fastStart: "in-memory",
  });

  let encodeError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });

  const bitrate =
    project.output.resolution === "1080p"
      ? fps === 60
        ? 12_000_000
        : 8_000_000
      : fps === 60
        ? 7_000_000
        : 4_500_000;

  encoder.configure({
    codec: avcCodec,
    width,
    height,
    bitrate,
    framerate: fps,
  });

  const frameDurationUs = Math.round(1_000_000 / fps);

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        throw new DOMException("Dışa aktarma iptal edildi.", "AbortError");
      }
      if (encodeError) {
        throw encodeError;
      }

      const timeSec = trim.start + i / fps;
      await renderFrameAtTime(rc, source, project, timeSec, backgroundImage);

      const frame = new VideoFrame(rc.outputCanvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });

      const keyFrame = i % (fps * 2) === 0;
      encoder.encode(frame, { keyFrame });
      frame.close();

      // Backpressure guard so browser encoder queue stays bounded
      if (encoder.encodeQueueSize > 8) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 12));
      }

      if (i % 2 === 0 || i === totalFrames - 1) {
        onProgress({
          progress: (i + 1) / totalFrames,
          stage: `MP4 (H.264) kodlanıyor · ${i + 1}/${totalFrames} kare`,
          currentFrame: i + 1,
          totalFrames,
        });
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }
    }

    onProgress({
      progress: 0.99,
      stage: "MP4 kapsayıcısı tamamlanıyor...",
      currentFrame: totalFrames,
      totalFrames,
    });

    await encoder.flush();
    encoder.close();
    muxer.finalize();

    const blob = new Blob([target.buffer], { type: "video/mp4" });
    return {
      blob,
      filename: createTimestampFilename("mp4"),
      actualFormat: "mp4",
      usedFallback: false,
    };
  } catch (err) {
    try {
      if (encoder.state !== "closed") {
        encoder.close();
      }
    } catch {
      // ignore close errors during abort
    }
    throw err;
  }
}

async function exportWebmWithMediaRecorder(
  source: ExportVideoSource,
  project: ProjectState,
  webmMimeType: string,
  backgroundImage: HTMLImageElement | null,
  onProgress: (p: ExportProgress) => void,
  usedFallback: boolean,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const { width, height } = computeOutputDimensions(
    project.output.aspectRatio,
    project.output.resolution,
  );
  const fps = project.output.fps;
  const trim = clampTrimRange(project.trim, source.duration);
  const clipDuration = Math.max(0.25, trim.end - trim.start);
  const totalFrames = Math.max(1, Math.round(clipDuration * fps));

  const rc = createRenderContext(width, height, source);
  const stream = rc.outputCanvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: webmMimeType,
    videoBitsPerSecond: project.output.resolution === "1080p" ? 8_000_000 : 4_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const stopPromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      resolve(new Blob(chunks, { type: webmMimeType }));
    };
  });

  recorder.start(250);
  const frameMs = 1000 / fps;
  const startedAt = performance.now();

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        recorder.stop();
        throw new DOMException("Dışa aktarma iptal edildi.", "AbortError");
      }

      const timeSec = trim.start + i / fps;
      await renderFrameAtTime(rc, source, project, timeSec, backgroundImage);

      onProgress({
        progress: (i + 1) / totalFrames,
        stage: usedFallback
          ? `WebCodecs yok · WebM yedeği kaydediliyor (${i + 1}/${totalFrames})`
          : `WebM kaydediliyor · ${i + 1}/${totalFrames} kare`,
        currentFrame: i + 1,
        totalFrames,
      });

      const targetElapsed = (i + 1) * frameMs;
      const waitMs = Math.max(0, targetElapsed - (performance.now() - startedAt));
      await new Promise<void>((resolve) => window.setTimeout(resolve, waitMs));
    }
  } catch (err) {
    if (recorder.state !== "inactive") {
      recorder.stop();
    }
    throw err;
  }

  recorder.stop();
  const blob = await stopPromise;

  return {
    blob,
    filename: createTimestampFilename("webm"),
    actualFormat: "webm",
    usedFallback,
    note: usedFallback
      ? "Bu tarayıcıda WebCodecs H.264 bulunmadığı için MediaRecorder WebM yedeği kullanıldı."
      : undefined,
  };
}

async function exportGif(
  source: ExportVideoSource,
  project: ProjectState,
  backgroundImage: HTMLImageElement | null,
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const full = computeOutputDimensions(
    project.output.aspectRatio,
    project.output.resolution,
  );
  // Keep GIF resolution fast and shareable (max 720px on longest edge)
  const scale = Math.min(1, 720 / Math.max(full.width, full.height));
  const width = Math.max(2, Math.round((full.width * scale) / 2) * 2);
  const height = Math.max(2, Math.round((full.height * scale) / 2) * 2);

  const gifFps = 15;
  const delayMs = Math.round(1000 / gifFps);
  const trim = clampTrimRange(project.trim, source.duration);
  const clipDuration = Math.max(0.25, trim.end - trim.start);
  const totalFrames = Math.max(1, Math.round(clipDuration * gifFps));

  const rc = createRenderContext(width, height, source);
  const gif = GIFEncoder();

  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) {
      throw new DOMException("Dışa aktarma iptal edildi.", "AbortError");
    }

    const timeSec = trim.start + i / gifFps;
    await renderFrameAtTime(rc, source, project, timeSec, backgroundImage);

    const imageData = rc.outputCtx.getImageData(0, 0, width, height);
    const palette = quantize(imageData.data, 256);
    const index = applyPalette(imageData.data, palette);

    gif.writeFrame(index, width, height, {
      palette,
      delay: delayMs,
      repeat: 0,
    });

    onProgress({
      progress: (i + 1) / totalFrames,
      stage: `GIF oluşturuluyor (15 fps) · ${i + 1}/${totalFrames} kare`,
      currentFrame: i + 1,
      totalFrames,
    });

    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
  }

  gif.finish();
  const bytes = gif.bytes();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: "image/gif" });

  return {
    blob,
    filename: createTimestampFilename("gif"),
    actualFormat: "gif",
    usedFallback: false,
  };
}

export async function exportProjectVideo(options: {
  source: ExportVideoSource;
  project: ProjectState;
  backgroundImage: HTMLImageElement | null;
  onProgress: (p: ExportProgress) => void;
  signal?: AbortSignal;
}): Promise<ExportResult> {
  const { source, project, backgroundImage, onProgress, signal } = options;
  const caps = await detectExportCapabilities();

  if (project.output.format === "gif") {
    return exportGif(source, project, backgroundImage, onProgress, signal);
  }

  if (project.output.format === "mp4" && caps.webCodecsMp4 && caps.avcCodec) {
    return exportMp4WithWebCodecs(
      source,
      project,
      caps.avcCodec,
      backgroundImage,
      onProgress,
      signal,
    );
  }

  if (caps.mediaRecorderWebm && caps.webmMimeType) {
    return exportWebmWithMediaRecorder(
      source,
      project,
      caps.webmMimeType,
      backgroundImage,
      onProgress,
      project.output.format === "mp4",
      signal,
    );
  }

  throw new Error(
    "Bu tarayıcıda ne WebCodecs MP4 ne de MediaRecorder WebM dışa aktarma destekleniyor. GIF dışa aktarmayı deneyebilirsiniz.",
  );
}
