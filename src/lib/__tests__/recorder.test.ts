import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isRecordingCancelledError,
  isScreenRecordingSupported,
  pickSupportedRecorderMimeType,
  startScreenRecording,
} from "../recorder";

interface FakeTrack {
  stop: ReturnType<typeof vi.fn>;
  addEventListener: (event: string, listener: () => void) => void;
  emitEnded: () => void;
}

function createFakeTrack(): FakeTrack {
  const listeners = new Map<string, (() => void)[]>();
  return {
    stop: vi.fn(),
    addEventListener(event, listener) {
      const list = listeners.get(event) ?? [];
      list.push(listener);
      listeners.set(event, list);
    },
    emitEnded() {
      for (const fn of listeners.get("ended") ?? []) {
        fn();
      }
    },
  };
}

class FakeMediaRecorder {
  static supportedTypes = new Set<string>(["video/webm;codecs=vp9"]);
  static instances: FakeMediaRecorder[] = [];

  static isTypeSupported(mime: string): boolean {
    return FakeMediaRecorder.supportedTypes.has(mime);
  }

  state: "inactive" | "recording" = "inactive";
  mimeType: string;
  ondataavailable: ((ev: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  stopCalls = 0;

  constructor(_stream: MediaStream, options?: { mimeType?: string }) {
    this.mimeType = options?.mimeType ?? "video/webm";
    FakeMediaRecorder.instances.push(this);
  }

  start(): void {
    this.state = "recording";
  }

  stop(): void {
    this.stopCalls += 1;
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["chunk"], { type: this.mimeType }) });
    this.onstop?.();
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeMediaRecorder.instances = [];
  FakeMediaRecorder.supportedTypes = new Set(["video/webm;codecs=vp9"]);
});

describe("recorder utilities and lifecycle", () => {
  it("reports screen recording support accurately", () => {
    expect(isScreenRecordingSupported()).toBe(false);

    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", {
      mediaDevices: { getDisplayMedia: vi.fn() },
    });
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);

    expect(isScreenRecordingSupported()).toBe(true);
  });

  it("picks the first preferred supported mime type", () => {
    FakeMediaRecorder.supportedTypes = new Set(["video/webm", "video/mp4"]);
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);

    expect(pickSupportedRecorderMimeType()).toBe("video/webm");

    FakeMediaRecorder.supportedTypes = new Set();
    expect(pickSupportedRecorderMimeType()).toBe("");
  });

  it("resolves stop() with a RecordedClip and stops all tracks", async () => {
    const track = createFakeTrack();
    const fakeStream = {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream;

    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", {
      mediaDevices: {
        getDisplayMedia: vi.fn().mockResolvedValue(fakeStream),
      },
    });
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
    const createObjectUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:rec-1");

    const active = await startScreenRecording();
    const clip = await active.stop();

    expect(clip.url).toBe("blob:rec-1");
    expect(clip.mimeType).toBe("video/webm;codecs=vp9");
    expect(clip.blob.size).toBeGreaterThan(0);
    expect(clip.durationSeconds).toBeGreaterThanOrEqual(0.5);
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(FakeMediaRecorder.instances[0]!.stopCalls).toBe(1);

    createObjectUrl.mockRestore();
  });

  it("fires onStreamEnded when user stops screen sharing externally and caches completed clip", async () => {
    const track = createFakeTrack();
    const fakeStream = {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream;

    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", {
      mediaDevices: {
        getDisplayMedia: vi.fn().mockResolvedValue(fakeStream),
      },
    });
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
    const createObjectUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:rec-ended");

    const onStreamEnded = vi.fn();
    const active = await startScreenRecording({ onStreamEnded });

    track.emitEnded();

    expect(onStreamEnded).toHaveBeenCalledTimes(1);
    expect(track.stop).toHaveBeenCalledTimes(1);

    // Calling stop() afterwards should return the cached clip without double-stopping
    const clipFromStop = await active.stop();
    expect(clipFromStop.url).toBe("blob:rec-ended");
    expect(FakeMediaRecorder.instances[0]!.stopCalls).toBe(1);

    createObjectUrl.mockRestore();
  });

  it("detects localized cancellation errors via DOMException.name as well as English messages", () => {
    expect(isRecordingCancelledError(new DOMException("İzin reddedildi", "NotAllowedError"))).toBe(
      true,
    );
    expect(isRecordingCancelledError(new DOMException("İptal edildi", "AbortError"))).toBe(true);
    expect(isRecordingCancelledError(new Error("Permission denied by user"))).toBe(true);
    expect(isRecordingCancelledError(new Error("User cancelled selection"))).toBe(true);
    expect(isRecordingCancelledError(new Error("Donanım hatası"))).toBe(false);
    expect(isRecordingCancelledError(null)).toBe(false);
  });
});
