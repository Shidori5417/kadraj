"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  canvasPointToVideoNormalized,
  computeOutputDimensions,
} from "@/lib/aspect";
import {
  clampTrimRange,
  clampZoomKeyframe,
  evaluateCameraAtTime,
  sortKeyframes,
} from "@/lib/camera";
import { renderCompositeFrame } from "@/lib/compositor";
import {
  DEMO_SOURCE_HEIGHT,
  DEMO_SOURCE_WIDTH,
  renderSyntheticTerminalFrame,
} from "@/lib/demo-video";
import {
  detectExportCapabilities,
  exportProjectVideo,
  triggerBlobDownload,
  type ExportCapabilities,
  type ExportProgress,
  type ExportResult,
  type ExportVideoSource,
} from "@/lib/exporter";
import {
  isRecordingCancelledError,
  isScreenRecordingSupported,
  startScreenRecording,
  type ActiveScreenRecorder,
  type RecordedClip,
} from "@/lib/recorder";
import { loadProjectWithAssets, saveProjectWithAssets } from "@/lib/storage";
import {
  createDefaultProjectState,
  DEMO_DURATION_SECONDS,
  type CameraState,
  type ProjectState,
  type TrimRange,
  type VideoLayout,
  type ZoomKeyframe,
} from "@/lib/types";
import { InspectorPanel, type InspectorTab } from "./InspectorPanel";
import { PreviewStage } from "./PreviewStage";
import { Timeline } from "./Timeline";
import { TopBar } from "./TopBar";

interface MediaSourceInfo {
  kind: "demo" | "video";
  label: string;
  width: number;
  height: number;
  duration: number;
  objectUrl: string | null;
}

const DEMO_SOURCE_INFO: MediaSourceInfo = {
  kind: "demo",
  label: "Örnek Demo (Terminal)",
  width: DEMO_SOURCE_WIDTH,
  height: DEMO_SOURCE_HEIGHT,
  duration: DEMO_DURATION_SECONDS,
  objectUrl: null,
};

function makeKeyframeId(): string {
  return `zoom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function KadrajStudio() {
  const [project, setProject] = useState<ProjectState>(() =>
    createDefaultProjectState(DEMO_DURATION_SECONDS),
  );
  const [hydrated, setHydrated] = useState(false);

  const [sourceInfo, setSourceInfo] = useState<MediaSourceInfo>(DEMO_SOURCE_INFO);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [selectedKeyframeId, setSelectedKeyframeId] = useState<string | null>(
    "demo-zoom-1",
  );
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("scene");

  const [recordingSupported, setRecordingSupported] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const [capabilities, setCapabilities] = useState<ExportCapabilities | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [lastExport, setLastExport] = useState<ExportResult | null>(null);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [backgroundWarning, setBackgroundWarning] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const demoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const lastLayoutRef = useRef<VideoLayout | null>(null);
  const saveSeqRef = useRef(0);

  const recorderRef = useRef<ActiveScreenRecorder | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const currentTimeRef = useRef(currentTime);
  const isPlayingRef = useRef(isPlaying);
  const projectRef = useRef(project);
  const sourceInfoRef = useRef(sourceInfo);
  const selectedKeyframeIdRef = useRef(selectedKeyframeId);

  currentTimeRef.current = currentTime;
  isPlayingRef.current = isPlaying;
  projectRef.current = project;
  sourceInfoRef.current = sourceInfo;
  selectedKeyframeIdRef.current = selectedKeyframeId;

  // Hydrate persisted settings (including IndexedDB background image) + browser capabilities once on client mount
  useEffect(() => {
    let cancelled = false;
    setRecordingSupported(isScreenRecordingSupported());
    void detectExportCapabilities().then((caps) => {
      if (!cancelled) setCapabilities(caps);
    });

    void loadProjectWithAssets(DEMO_DURATION_SECONDS).then((loaded) => {
      if (cancelled) return;
      if (loaded) {
        setProject(loaded.state);
        setSelectedKeyframeId(loaded.state.keyframes[0]?.id ?? null);
        if (loaded.warning) {
          setBackgroundWarning(loaded.warning);
          setStatusMessage(loaded.warning);
        }
      }
      setHydrated(true);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Persist project state (localStorage + IndexedDB for large background images)
  useEffect(() => {
    if (!hydrated) return;
    const handle = window.setTimeout(() => {
      const seq = ++saveSeqRef.current;
      void saveProjectWithAssets(project).then((result) => {
        if (saveSeqRef.current !== seq) return;
        setBackgroundWarning(result.warning);
        if (result.warning) {
          setStatusMessage(result.warning);
        }
      });
    }, 250);
    return () => window.clearTimeout(handle);
  }, [project, hydrated]);

  // Preload custom background image when configured
  useEffect(() => {
    const dataUrl = project.scene.background.imageDataUrl;
    if (!dataUrl) {
      bgImageRef.current = null;
      return;
    }
    const img = new Image();
    img.src = dataUrl;
    img.onload = () => {
      bgImageRef.current = img;
    };
  }, [project.scene.background.imageDataUrl]);

  // Revoke object URL on unmount
  useEffect(() => {
    return () => {
      if (sourceInfoRef.current.objectUrl) {
        URL.revokeObjectURL(sourceInfoRef.current.objectUrl);
      }
    };
  }, []);

  // Load a recorded or imported video Blob/File into the hidden <video> element
  const loadVideoUrl = useCallback(
    (url: string, label: string, fallbackDuration?: number) => {
      const video = videoRef.current;
      if (!video) return;

      setErrorMessage(null);
      setIsPlaying(false);

      const previousUrl = sourceInfoRef.current.objectUrl;
      video.pause();
      video.src = url;
      video.load();

      const finishMetadata = () => {
        const rawDur =
          Number.isFinite(video.duration) && video.duration > 0 && video.duration !== Infinity
            ? video.duration
            : fallbackDuration ?? 10;
        const duration = Math.max(0.5, Number(rawDur.toFixed(2)));
        const width = video.videoWidth || 1280;
        const height = video.videoHeight || 720;

        if (previousUrl && previousUrl !== url) {
          URL.revokeObjectURL(previousUrl);
        }

        setSourceInfo({
          kind: "video",
          label,
          width,
          height,
          duration,
          objectUrl: url,
        });

        setProject((prev) => ({
          ...prev,
          trim: { start: 0, end: duration },
          keyframes: prev.keyframes
            .filter((k) => k.time < duration - 0.3)
            .map((k) => clampZoomKeyframe(k, duration)),
        }));
        setCurrentTime(0);
        video.currentTime = 0;
        setIsPlaying(true);
        setStatusMessage(`"${label}" yüklendi (${width}×${height}, ${duration.toFixed(1)} sn).`);
      };

      const onLoadedMetadata = () => {
        // Chrome MediaRecorder WebM sometimes reports Infinity duration until seeked
        if (video.duration === Infinity) {
          video.currentTime = 1e6;
          video.addEventListener(
            "timeupdate",
            () => {
              video.currentTime = 0;
              finishMetadata();
            },
            { once: true },
          );
        } else {
          finishMetadata();
        }
      };

      const onError = () => {
        setErrorMessage("Video dosyası çözümlenemedi. MP4 veya WebM dosyası deneyin.");
      };

      video.addEventListener("loadedmetadata", onLoadedMetadata, { once: true });
      video.addEventListener("error", onError, { once: true });
    },
    [],
  );

  const handleImportVideo = useCallback(
    (file: File) => {
      const url = URL.createObjectURL(file);
      loadVideoUrl(url, file.name);
    },
    [loadVideoUrl],
  );

  const handleLoadDemo = useCallback(() => {
    const previousUrl = sourceInfoRef.current.objectUrl;
    if (previousUrl) {
      URL.revokeObjectURL(previousUrl);
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.removeAttribute("src");
    }
    setSourceInfo(DEMO_SOURCE_INFO);
    setProject((prev) => ({
      ...prev,
      trim: { start: 0, end: DEMO_DURATION_SECONDS },
      keyframes:
        prev.keyframes.length > 0
          ? prev.keyframes.map((k) => clampZoomKeyframe(k, DEMO_DURATION_SECONDS))
          : createDefaultProjectState(DEMO_DURATION_SECONDS).keyframes,
    }));
    setCurrentTime(0);
    setIsPlaying(true);
    setStatusMessage("Yerleşik sentetik terminal demosu yüklendi.");
  }, []);

  const handleRecordingCompleted = useCallback(
    (clip: RecordedClip) => {
      recorderRef.current = null;
      setIsRecording(false);
      setRecordingSeconds(0);
      loadVideoUrl(clip.url, "Ekran Kaydı", clip.durationSeconds);
    },
    [loadVideoUrl],
  );

  const handleStartRecording = useCallback(async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const active = await startScreenRecording({
        onStreamEnded: handleRecordingCompleted,
      });
      recorderRef.current = active;
      setIsRecording(true);
      setRecordingSeconds(0);
      setIsPlaying(false);
    } catch (err) {
      if (isRecordingCancelledError(err)) {
        setStatusMessage("Ekran paylaşımı iptal edildi.");
      } else {
        const msg =
          err instanceof Error ? err.message : "Ekran kaydı başlatılamadı.";
        setErrorMessage(msg);
      }
    }
  }, [handleRecordingCompleted]);

  const handleStopRecording = useCallback(async () => {
    const active = recorderRef.current;
    if (!active) return;
    const clip = await active.stop();
    handleRecordingCompleted(clip);
  }, [handleRecordingCompleted]);

  // Recording elapsed timer
  useEffect(() => {
    if (!isRecording) return;
    const started = performance.now();
    const id = window.setInterval(() => {
      setRecordingSeconds((performance.now() - started) / 1000);
    }, 100);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Seek helper keeping hidden <video> synchronized
  const seekTo = useCallback((nextTime: number) => {
    const dur = sourceInfoRef.current.duration;
    const clamped = Math.min(dur, Math.max(0, nextTime));
    currentTimeRef.current = clamped;
    setCurrentTime(clamped);
    if (sourceInfoRef.current.kind === "video" && videoRef.current) {
      videoRef.current.currentTime = clamped;
    }
  }, []);

  const togglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      const trim = projectRef.current.trim;
      if (next && (currentTimeRef.current < trim.start || currentTimeRef.current >= trim.end - 0.05)) {
        seekTo(trim.start);
      }
      return next;
    });
  }, [seekTo]);

  // Sync real <video> play/pause with `isPlaying`
  useEffect(() => {
    const video = videoRef.current;
    if (!video || sourceInfo.kind !== "video") return;
    if (isPlaying && !isExporting) {
      video.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      video.pause();
    }
  }, [isPlaying, isExporting, sourceInfo.kind]);

  // Keyframe mutations
  const addKeyframeAt = useCallback(
    (timeSec: number, centerX = 0.5, centerY = 0.5) => {
      const dur = sourceInfoRef.current.duration;
      const id = makeKeyframeId();
      const kf = clampZoomKeyframe(
        {
          id,
          time: Number(timeSec.toFixed(2)),
          duration: Math.min(2.6, Math.max(0.8, dur - timeSec)),
          scale: 1.85,
          centerX: Number(centerX.toFixed(3)),
          centerY: Number(centerY.toFixed(3)),
        },
        dur,
      );

      setProject((prev) => ({
        ...prev,
        keyframes: sortKeyframes([...prev.keyframes, kf]),
      }));
      setSelectedKeyframeId(id);
      setInspectorTab("zoom");
      return id;
    },
    [],
  );

  const updateKeyframe = useCallback((id: string, patch: Partial<ZoomKeyframe>) => {
    const dur = sourceInfoRef.current.duration;
    setProject((prev) => ({
      ...prev,
      keyframes: sortKeyframes(
        prev.keyframes.map((k) =>
          k.id === id ? clampZoomKeyframe({ ...k, ...patch }, dur) : k,
        ),
      ),
    }));
  }, []);

  const deleteKeyframe = useCallback((id: string) => {
    setProject((prev) => ({
      ...prev,
      keyframes: prev.keyframes.filter((k) => k.id !== id),
    }));
    setSelectedKeyframeId((curr) => (curr === id ? null : curr));
  }, []);

  const handleChangeTrim = useCallback((next: TrimRange) => {
    const dur = sourceInfoRef.current.duration;
    setProject((prev) => ({
      ...prev,
      trim: clampTrimRange(next, dur),
    }));
  }, []);

  const handleResetProject = useCallback(() => {
    const fresh = createDefaultProjectState(sourceInfoRef.current.duration);
    if (sourceInfoRef.current.kind === "video") {
      fresh.keyframes = [];
    }
    setProject(fresh);
    setSelectedKeyframeId(fresh.keyframes[0]?.id ?? null);
    setStatusMessage("Sahne ve zaman çizelgesi ayarları sıfırlandı.");
  }, []);

  // Clicking on the preview canvas sets zoom center for selected keyframe (or creates one)
  const handleCanvasClick = useCallback(
    (event: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      const layout = lastLayoutRef.current;
      if (!canvas || !layout) return;

      const rect = canvas.getBoundingClientRect();
      const canvasX = ((event.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
      const canvasY = ((event.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;

      const proj = projectRef.current;
      const src = sourceInfoRef.current;
      const cam = evaluateCameraAtTime(proj.keyframes, currentTimeRef.current);

      const hit = canvasPointToVideoNormalized(
        canvasX,
        canvasY,
        layout,
        src.width,
        src.height,
        cam,
      );

      if (!hit.inside) return;

      const activeId = selectedKeyframeIdRef.current;
      if (activeId && proj.keyframes.some((k) => k.id === activeId)) {
        updateKeyframe(activeId, {
          centerX: Number(hit.x.toFixed(3)),
          centerY: Number(hit.y.toFixed(3)),
        });
        setStatusMessage(
          `Zoom odağı güncellendi (${Math.round(hit.x * 100)}%, ${Math.round(hit.y * 100)}%).`,
        );
      } else {
        addKeyframeAt(currentTimeRef.current, hit.x, hit.y);
        setStatusMessage(
          `Yeni zoom eklendi (${Math.round(hit.x * 100)}%, ${Math.round(hit.y * 100)}%).`,
        );
      }
    },
    [addKeyframeAt, updateKeyframe],
  );

  // Global keyboard shortcuts: Space, Z, Delete/Backspace, Left/Right arrows
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        togglePlay();
        return;
      }

      if ((event.key === "z" || event.key === "Z") && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        addKeyframeAt(currentTimeRef.current);
        return;
      }

      if (event.key === "Delete" || event.key === "Backspace") {
        if (selectedKeyframeIdRef.current) {
          event.preventDefault();
          deleteKeyframe(selectedKeyframeIdRef.current);
        }
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        const delta = event.shiftKey ? 1 : 0.1;
        seekTo(currentTimeRef.current - delta);
        return;
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        const delta = event.shiftKey ? 1 : 0.1;
        seekTo(currentTimeRef.current + delta);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [addKeyframeAt, deleteKeyframe, seekTo, togglePlay]);

  // Live 60fps Canvas 2D compositor & playback loop
  useEffect(() => {
    let rafId = 0;
    let lastTick = performance.now();
    let lastUiSync = 0;

    if (!demoCanvasRef.current) {
      const c = document.createElement("canvas");
      c.width = DEMO_SOURCE_WIDTH;
      c.height = DEMO_SOURCE_HEIGHT;
      demoCanvasRef.current = c;
    }

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - lastTick) / 1000);
      lastTick = now;

      const proj = projectRef.current;
      const src = sourceInfoRef.current;
      const trim = clampTrimRange(proj.trim, src.duration);

      let t = currentTimeRef.current;

      if (isPlayingRef.current && !isExporting) {
        if (src.kind === "demo") {
          t += dt;
          if (t >= trim.end) {
            t = trim.start;
          } else if (t < trim.start) {
            t = trim.start;
          }
          currentTimeRef.current = t;
        } else if (videoRef.current) {
          const v = videoRef.current;
          t = v.currentTime;
          if (t >= trim.end - 0.03) {
            v.currentTime = trim.start;
            t = trim.start;
          } else if (t < trim.start - 0.05) {
            v.currentTime = trim.start;
            t = trim.start;
          }
          currentTimeRef.current = t;
        }

        if (now - lastUiSync > 50) {
          lastUiSync = now;
          setCurrentTime(t);
        }
      }

      // Render composited frame onto live preview canvas (capped cleanly for crisp 60fps preview)
      const canvas = canvasRef.current;
      if (canvas) {
        const fullDims = computeOutputDimensions(
          proj.output.aspectRatio,
          proj.output.resolution,
        );
        const previewScale = Math.min(1, 1280 / Math.max(fullDims.width, fullDims.height));
        const renderW = Math.max(2, Math.round((fullDims.width * previewScale) / 2) * 2);
        const renderH = Math.max(2, Math.round((fullDims.height * previewScale) / 2) * 2);

        if (canvas.width !== renderW || canvas.height !== renderH) {
          canvas.width = renderW;
          canvas.height = renderH;
        }

        const ctx = canvas.getContext("2d");
        if (ctx) {
          let frameSource: CanvasImageSource | null = null;

          if (src.kind === "demo" && demoCanvasRef.current) {
            const dCtx = demoCanvasRef.current.getContext("2d");
            if (dCtx) {
              renderSyntheticTerminalFrame(
                dCtx,
                DEMO_SOURCE_WIDTH,
                DEMO_SOURCE_HEIGHT,
                t,
              );
              frameSource = demoCanvasRef.current;
            }
          } else if (videoRef.current && videoRef.current.readyState >= 2) {
            frameSource = videoRef.current;
          }

          if (frameSource) {
            const camera = evaluateCameraAtTime(proj.keyframes, t);
            const selectedKf = proj.keyframes.find(
              (k) => k.id === selectedKeyframeIdRef.current,
            );
            const showReticle = selectedKf
              ? {
                  centerX: selectedKf.centerX,
                  centerY: selectedKf.centerY,
                  active: camera.activeKeyframeId === selectedKf.id,
                }
              : null;

            lastLayoutRef.current = renderCompositeFrame({
              ctx,
              width: renderW,
              height: renderH,
              source: frameSource,
              sourceWidth: src.width,
              sourceHeight: src.height,
              scene: proj.scene,
              camera,
              backgroundImage: bgImageRef.current,
              overlayTarget: showReticle,
            });
          }
        }
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [isExporting]);

  // Export orchestration
  const handleStartExport = useCallback(async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setInspectorTab("export");
    setIsPlaying(false);
    setIsExporting(true);
    setExportProgress({
      progress: 0.02,
      stage: "Dışa aktarma hazırlanıyor...",
      currentFrame: 0,
      totalFrames: 1,
    });

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const src = sourceInfoRef.current;
      let exportSource: ExportVideoSource;

      if (src.kind === "demo") {
        exportSource = {
          kind: "demo",
          duration: src.duration,
        };
      } else {
        if (!videoRef.current) {
          throw new Error("Video kaynağı hazır değil.");
        }
        videoRef.current.pause();
        exportSource = {
          kind: "video",
          video: videoRef.current,
          width: src.width,
          height: src.height,
          duration: src.duration,
        };
      }

      const result = await exportProjectVideo({
        source: exportSource,
        project: projectRef.current,
        backgroundImage: bgImageRef.current,
        onProgress: setExportProgress,
        signal: controller.signal,
      });

      setLastExport(result);
      triggerBlobDownload(result.blob, result.filename);
      setStatusMessage(
        result.note ?? `${result.filename} indirildi.`,
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setStatusMessage("Dışa aktarma iptal edildi.");
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : "Dışa aktarma sırasında bir hata oluştu.",
        );
      }
    } finally {
      exportAbortRef.current = null;
      setIsExporting(false);
    }
  }, []);

  const handleCancelExport = useCallback(() => {
    exportAbortRef.current?.abort();
  }, []);

  const currentCamera: CameraState = evaluateCameraAtTime(
    project.keyframes,
    currentTime,
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#09090b] text-zinc-100">
      {/* Hidden video element backing recorded/imported media */}
      <video
        ref={videoRef}
        playsInline
        muted
        preload="auto"
        className="hidden"
      />

      <TopBar
        sourceLabel={sourceInfo.label}
        sourceMeta={`${sourceInfo.width}×${sourceInfo.height} · ${sourceInfo.duration.toFixed(1)}s`}
        isRecording={isRecording}
        recordingSeconds={recordingSeconds}
        recordingSupported={recordingSupported}
        isExporting={isExporting}
        onStartRecording={handleStartRecording}
        onStopRecording={handleStopRecording}
        onImportVideo={handleImportVideo}
        onLoadDemo={handleLoadDemo}
        onResetProject={handleResetProject}
        onOpenExport={() => setInspectorTab("export")}
      />

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        <PreviewStage
          canvasRef={canvasRef}
          output={project.output}
          camera={currentCamera}
          hasSelectedKeyframe={selectedKeyframeId !== null}
          statusMessage={statusMessage}
          errorMessage={errorMessage}
          onCanvasClick={handleCanvasClick}
          onDismissNotice={() => {
            setStatusMessage(null);
            setErrorMessage(null);
          }}
        />

        <InspectorPanel
          activeTab={inspectorTab}
          onChangeTab={setInspectorTab}
          scene={project.scene}
          onChangeScene={(scene) => {
            if (scene.background.kind !== "image" || scene.background.imageDataUrl) {
              setBackgroundWarning(null);
            }
            setProject((prev) => ({ ...prev, scene }));
          }}
          backgroundWarning={backgroundWarning}
          keyframes={project.keyframes}
          selectedKeyframeId={selectedKeyframeId}
          duration={sourceInfo.duration}
          onSelectKeyframe={setSelectedKeyframeId}
          onAddKeyframe={() => addKeyframeAt(currentTime)}
          onUpdateKeyframe={updateKeyframe}
          onDeleteKeyframe={deleteKeyframe}
          onSeek={seekTo}
          output={project.output}
          onChangeOutput={(output) => setProject((prev) => ({ ...prev, output }))}
          trim={project.trim}
          capabilities={capabilities}
          isExporting={isExporting}
          exportProgress={exportProgress}
          lastExport={lastExport}
          onStartExport={handleStartExport}
          onCancelExport={handleCancelExport}
          onDownloadLastExport={() => {
            if (lastExport) {
              triggerBlobDownload(lastExport.blob, lastExport.filename);
            }
          }}
        />
      </main>

      <Timeline
        duration={sourceInfo.duration}
        currentTime={currentTime}
        isPlaying={isPlaying}
        trim={project.trim}
        keyframes={project.keyframes}
        selectedKeyframeId={selectedKeyframeId}
        onTogglePlay={togglePlay}
        onSeek={seekTo}
        onChangeTrim={handleChangeTrim}
        onResetTrim={() =>
          handleChangeTrim({ start: 0, end: sourceInfo.duration })
        }
        onAddKeyframeAtPlayhead={() => addKeyframeAt(currentTime)}
        onSelectKeyframe={setSelectedKeyframeId}
        onUpdateKeyframe={updateKeyframe}
        onDeleteKeyframe={deleteKeyframe}
      />
    </div>
  );
}
