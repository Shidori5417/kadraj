"use client";

import { useRef, useState } from "react";
import {
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  SkipBack,
  Trash2,
} from "lucide-react";
import { formatTimecode, MIN_KEYFRAME_DURATION, MIN_TRIM_DURATION } from "@/lib/camera";
import type { TrimRange, ZoomKeyframe } from "@/lib/types";

interface TimelineProps {
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  trim: TrimRange;
  keyframes: ZoomKeyframe[];
  selectedKeyframeId: string | null;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onChangeTrim: (next: TrimRange) => void;
  onResetTrim: () => void;
  onAddKeyframeAtPlayhead: () => void;
  onSelectKeyframe: (id: string | null) => void;
  onUpdateKeyframe: (id: string, patch: Partial<ZoomKeyframe>) => void;
  onDeleteKeyframe: (id: string) => void;
}

type DragState =
  | { kind: "scrub" }
  | { kind: "trim-start" }
  | { kind: "trim-end" }
  | { kind: "kf-move"; id: string; pointerOffsetSec: number }
  | { kind: "kf-resize"; id: string; startTime: number };

export function Timeline({
  duration,
  currentTime,
  isPlaying,
  trim,
  keyframes,
  selectedKeyframeId,
  onTogglePlay,
  onSeek,
  onChangeTrim,
  onResetTrim,
  onAddKeyframeAtPlayhead,
  onSelectKeyframe,
  onUpdateKeyframe,
  onDeleteKeyframe,
}: TimelineProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  const safeDuration = Math.max(0.25, duration);
  const pct = (time: number) => `${Math.min(100, Math.max(0, (time / safeDuration) * 100))}%`;

  const clientXToTime = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    return ratio * safeDuration;
  };

  const applyDrag = (state: DragState, clientX: number) => {
    const t = clientXToTime(clientX);

    if (state.kind === "scrub") {
      onSeek(t);
      return;
    }

    if (state.kind === "trim-start") {
      const nextStart = Math.min(trim.end - MIN_TRIM_DURATION, Math.max(0, t));
      onChangeTrim({ start: nextStart, end: trim.end });
      if (currentTime < nextStart) onSeek(nextStart);
      return;
    }

    if (state.kind === "trim-end") {
      const nextEnd = Math.max(trim.start + MIN_TRIM_DURATION, Math.min(safeDuration, t));
      onChangeTrim({ start: trim.start, end: nextEnd });
      if (currentTime > nextEnd) onSeek(nextEnd);
      return;
    }

    if (state.kind === "kf-move") {
      const kf = keyframes.find((k) => k.id === state.id);
      if (!kf) return;
      const maxTime = Math.max(0, safeDuration - kf.duration);
      const nextTime = Math.min(maxTime, Math.max(0, t - state.pointerOffsetSec));
      onUpdateKeyframe(state.id, { time: Number(nextTime.toFixed(2)) });
      return;
    }

    if (state.kind === "kf-resize") {
      const maxDur = Math.max(MIN_KEYFRAME_DURATION, safeDuration - state.startTime);
      const nextDur = Math.min(
        maxDur,
        Math.max(MIN_KEYFRAME_DURATION, t - state.startTime),
      );
      onUpdateKeyframe(state.id, { duration: Number(nextDur.toFixed(2)) });
    }
  };

  const beginDrag = (
    event: React.PointerEvent,
    nextDrag: DragState,
  ) => {
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    setDrag(nextDrag);
    applyDrag(nextDrag, event.clientX);
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    if (!drag) return;
    applyDrag(drag, event.clientX);
  };

  const handlePointerUp = () => {
    setDrag(null);
  };

  const tickCount = Math.min(12, Math.max(4, Math.ceil(safeDuration)));
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => (i / tickCount) * safeDuration);
  const clipDuration = Math.max(0, trim.end - trim.start);

  return (
    <footer className="flex shrink-0 flex-col border-t border-zinc-800/90 bg-[#111114] select-none">
      {/* Transport & Timeline Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/70 px-4 py-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSeek(trim.start)}
            title="Kırpma başlangıcına git"
            aria-label="Başa sar"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            title="Oynat / Duraklat (Space)"
            aria-label={isPlaying ? "Duraklat" : "Oynat"}
            className="inline-flex h-8 w-9 items-center justify-center rounded-md bg-amber-500 text-zinc-950 transition hover:bg-amber-400"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 fill-current translate-x-[0.5px]" />
            )}
          </button>

          <div className="ml-1 flex items-center gap-1.5 font-mono-tabular text-xs">
            <span className="text-zinc-100">{formatTimecode(currentTime)}</span>
            <span className="text-zinc-600">/</span>
            <span className="text-zinc-400">{formatTimecode(safeDuration)}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded border border-zinc-800 bg-zinc-900/80 px-2 py-1 font-mono-tabular text-[11px] text-zinc-400 sm:inline-flex">
            <Scissors className="h-3 w-3 text-amber-400" />
            {formatTimecode(trim.start)} – {formatTimecode(trim.end)} ({clipDuration.toFixed(1)}s)
          </span>

          {(trim.start > 0.01 || trim.end < safeDuration - 0.01) && (
            <button
              type="button"
              onClick={onResetTrim}
              title="Kırpmayı sıfırla"
              className="inline-flex h-7 items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 text-[11px] text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Kırpmayı Sıfırla</span>
            </button>
          )}

          <button
            type="button"
            onClick={onAddKeyframeAtPlayhead}
            title="Şu anki zamana zoom keyframe ekle (Z)"
            className="inline-flex h-7 items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 text-xs font-medium text-amber-300 transition hover:bg-amber-500/20"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Zoom Ekle</span>
            <kbd className="ml-0.5 rounded bg-amber-500/20 px-1 font-mono-tabular text-[10px] text-amber-200">
              Z
            </kbd>
          </button>

          {selectedKeyframeId && (
            <button
              type="button"
              onClick={() => onDeleteKeyframe(selectedKeyframeId)}
              title="Seçili zoom keyframe'i sil (Delete)"
              className="inline-flex h-7 items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-300 transition hover:border-red-500/50 hover:text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sil</span>
            </button>
          )}
        </div>
      </div>

      {/* Tracks Area */}
      <div
        className="px-4 py-3"
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <div ref={trackRef} className="relative">
          {/* Ruler */}
          <div
            onPointerDown={(e) => beginDrag(e, { kind: "scrub" })}
            className="relative mb-2 flex h-5 cursor-ew-resize items-end justify-between border-b border-zinc-800 pb-1 font-mono-tabular text-[10px] text-zinc-500"
          >
            {ticks.map((tick, idx) => (
              <span key={idx} className="pointer-events-none">
                {formatTimecode(tick)}
              </span>
            ))}
          </div>

          {/* Video + Trim Track */}
          <div
            onPointerDown={(e) => beginDrag(e, { kind: "scrub" })}
            className="relative mb-2 h-9 cursor-ew-resize overflow-hidden rounded-md border border-zinc-800 bg-zinc-950"
          >
            {/* Subtle track waveform/grid pattern */}
            <div
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  "repeating-linear-gradient(90deg, #3f3f46 0px, #3f3f46 1px, transparent 1px, transparent 14px)",
              }}
            />

            {/* Dimmed trimmed-out left region */}
            <div
              className="pointer-events-none absolute inset-y-0 left-0 bg-black/70"
              style={{ width: pct(trim.start) }}
            />
            {/* Dimmed trimmed-out right region */}
            <div
              className="pointer-events-none absolute inset-y-0 right-0 bg-black/70"
              style={{ width: `${Math.max(0, 100 - (trim.end / safeDuration) * 100)}%` }}
            />

            {/* Active trimmed clip range */}
            <div
              className="pointer-events-none absolute inset-y-0 border-y border-amber-500/50 bg-amber-500/8"
              style={{
                left: pct(trim.start),
                width: pct(trim.end - trim.start),
              }}
            >
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-zinc-300/80">
                Video Klibi
              </span>
            </div>

            {/* Trim Start Handle */}
            <div
              role="slider"
              aria-label="Kırpma başlangıcı"
              aria-valuemin={0}
              aria-valuemax={safeDuration}
              aria-valuenow={trim.start}
              tabIndex={0}
              onPointerDown={(e) => beginDrag(e, { kind: "trim-start" })}
              style={{ left: pct(trim.start) }}
              className="absolute inset-y-0 z-20 -ml-1.5 flex w-3 cursor-col-resize items-center justify-center rounded-l bg-amber-500 hover:bg-amber-400"
            >
              <div className="h-3.5 w-0.5 rounded bg-zinc-950/80" />
            </div>

            {/* Trim End Handle */}
            <div
              role="slider"
              aria-label="Kırpma bitişi"
              aria-valuemin={0}
              aria-valuemax={safeDuration}
              aria-valuenow={trim.end}
              tabIndex={0}
              onPointerDown={(e) => beginDrag(e, { kind: "trim-end" })}
              style={{ left: pct(trim.end) }}
              className="absolute inset-y-0 z-20 -ml-1.5 flex w-3 cursor-col-resize items-center justify-center rounded-r bg-amber-500 hover:bg-amber-400"
            >
              <div className="h-3.5 w-0.5 rounded bg-zinc-950/80" />
            </div>
          </div>

          {/* Zoom Keyframes Track */}
          <div
            onClick={() => onSelectKeyframe(null)}
            className="relative h-9 rounded-md border border-zinc-800/80 bg-zinc-950/80"
          >
            {keyframes.length === 0 && (
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-zinc-600">
                Zoom keyframe yok · &quot;Z&quot; tuşuyla veya videoya tıklayarak ekleyin
              </span>
            )}

            {keyframes.map((kf) => {
              const selected = kf.id === selectedKeyframeId;
              return (
                <div
                  key={kf.id}
                  onPointerDown={(e) => {
                    onSelectKeyframe(kf.id);
                    const pointerSec = clientXToTime(e.clientX);
                    beginDrag(e, {
                      kind: "kf-move",
                      id: kf.id,
                      pointerOffsetSec: pointerSec - kf.time,
                    });
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectKeyframe(kf.id);
                  }}
                  style={{
                    left: pct(kf.time),
                    width: pct(kf.duration),
                  }}
                  className={`absolute inset-y-1 z-10 flex cursor-grab items-center justify-between overflow-hidden rounded border px-2 text-[11px] font-medium active:cursor-grabbing ${
                    selected
                      ? "border-amber-400 bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/50"
                      : "border-amber-500/40 bg-amber-500/12 text-amber-300/90 hover:bg-amber-500/20"
                  }`}
                >
                  <span className="truncate font-mono-tabular">
                    {kf.scale.toFixed(2)}×
                  </span>
                  <div
                    title="Zoom süresini sürükleyerek ayarla"
                    onPointerDown={(e) => {
                      onSelectKeyframe(kf.id);
                      beginDrag(e, {
                        kind: "kf-resize",
                        id: kf.id,
                        startTime: kf.time,
                      });
                    }}
                    className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-amber-400/30 hover:bg-amber-400/70"
                  />
                </div>
              );
            })}
          </div>

          {/* Playhead Needle */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-30 w-0.5 bg-zinc-100 shadow-[0_0_8px_rgba(255,255,255,0.45)]"
            style={{ left: pct(currentTime) }}
          >
            <div className="absolute -top-0.5 -left-[5px] h-2.5 w-3 rounded-b-sm bg-amber-400" />
          </div>
        </div>
      </div>
    </footer>
  );
}
