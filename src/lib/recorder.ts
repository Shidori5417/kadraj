export interface RecordedClip {
  blob: Blob;
  url: string;
  mimeType: string;
  durationSeconds: number;
}

export interface ActiveScreenRecorder {
  stop: () => Promise<RecordedClip>;
}

const PREFERRED_MIME_TYPES = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
  "video/mp4",
] as const;

export function isScreenRecordingSupported(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    navigator.mediaDevices &&
      typeof navigator.mediaDevices.getDisplayMedia === "function" &&
      typeof MediaRecorder !== "undefined",
  );
}

/**
 * Detects whether a `getDisplayMedia` error represents user cancellation or permission denial
 * across localized browsers (via standard `DOMException.name` as well as English messages).
 */
export function isRecordingCancelledError(err: unknown): boolean {
  if (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    ((err as { name?: unknown }).name === "NotAllowedError" ||
      (err as { name?: unknown }).name === "AbortError")
  ) {
    return true;
  }
  if (err instanceof Error) {
    const lower = err.message.toLowerCase();
    return lower.includes("cancel") || lower.includes("denied");
  }
  return false;
}

export function pickSupportedRecorderMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const mime of PREFERRED_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

export async function startScreenRecording(options?: {
  onStreamEnded?: (clip: RecordedClip) => void;
}): Promise<ActiveScreenRecorder> {
  if (!isScreenRecordingSupported()) {
    throw new Error("Bu tarayıcıda ekran kaydı (getDisplayMedia / MediaRecorder) desteklenmiyor.");
  }

  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: {
      frameRate: { ideal: 60, max: 60 },
    },
    audio: false,
  });

  const mimeType = pickSupportedRecorderMimeType();
  const recorder = mimeType
    ? new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 10_000_000,
      })
    : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  const startedAt = performance.now();
  let stopped = false;
  let resolveStop: ((clip: RecordedClip) => void) | null = null;
  let completedClip: RecordedClip | null = null;

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  recorder.onstop = () => {
    for (const track of stream.getTracks()) {
      track.stop();
    }
    const finalMime = recorder.mimeType || mimeType || "video/webm";
    const blob = new Blob(chunks, { type: finalMime });
    const clip: RecordedClip = {
      blob,
      url: URL.createObjectURL(blob),
      mimeType: finalMime,
      durationSeconds: Math.max(0.5, (performance.now() - startedAt) / 1000),
    };
    completedClip = clip;
    if (resolveStop) {
      resolveStop(clip);
      resolveStop = null;
    } else {
      options?.onStreamEnded?.(clip);
    }
  };

  const [videoTrack] = stream.getVideoTracks();
  if (videoTrack) {
    videoTrack.addEventListener("ended", () => {
      if (!stopped && recorder.state !== "inactive") {
        stopped = true;
        recorder.stop();
      }
    });
  }

  recorder.start(250);

  return {
    stop: () =>
      new Promise<RecordedClip>((resolve) => {
        if (completedClip) {
          resolve(completedClip);
          return;
        }
        resolveStop = resolve;
        if (!stopped && recorder.state !== "inactive") {
          stopped = true;
          recorder.stop();
        }
      }),
  };
}
