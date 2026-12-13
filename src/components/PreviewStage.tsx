"use client";

import type { RefObject } from "react";
import { Crosshair, ShieldCheck } from "lucide-react";
import { computeOutputDimensions } from "@/lib/aspect";
import type { CameraState, OutputSettings } from "@/lib/types";

interface PreviewStageProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  output: OutputSettings;
  camera: CameraState;
  hasSelectedKeyframe: boolean;
  statusMessage: string | null;
  errorMessage: string | null;
  onCanvasClick: (event: React.MouseEvent<HTMLCanvasElement>) => void;
  onDismissNotice: () => void;
}

export function PreviewStage({
  canvasRef,
  output,
  camera,
  hasSelectedKeyframe,
  statusMessage,
  errorMessage,
  onCanvasClick,
  onDismissNotice,
}: PreviewStageProps) {
  const dims = computeOutputDimensions(output.aspectRatio, output.resolution);

  return (
    <section className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden bg-[#09090b] p-4 md:p-6">
      {/* Subtle studio dot grid backdrop */}
      <div
        className="pointer-events-none absolute inset-0 opacity-35"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, #27272a 1px, transparent 0)",
          backgroundSize: "24px 24px",
        }}
      />

      {/* Top HUD pills */}
      <div className="relative z-10 mb-3 flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-[#111114]/95 px-2.5 py-1 text-zinc-300">
            <Crosshair className="h-3 w-3 text-amber-400" />
            {hasSelectedKeyframe
              ? "Seçili zoom odağını değiştirmek için videoya tıklayın"
              : "Zoom odak noktası eklemek için videoya tıklayın"}
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono-tabular">
          <span className="rounded border border-zinc-800 bg-[#111114]/95 px-2 py-0.5 text-zinc-400">
            {output.aspectRatio} · {dims.width}×{dims.height} · {output.fps} fps
          </span>
          <span
            className={`rounded border px-2 py-0.5 ${
              camera.scale > 1.01
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                : "border-zinc-800 bg-[#111114]/95 text-zinc-400"
            }`}
          >
            {camera.scale.toFixed(2)}×
          </span>
        </div>
      </div>

      {/* Live Canvas Stage */}
      <div className="relative z-10 flex min-h-0 w-full flex-1 items-center justify-center">
        <canvas
          ref={canvasRef}
          onClick={onCanvasClick}
          style={{
            aspectRatio: `${dims.width} / ${dims.height}`,
          }}
          className="max-h-full max-w-full cursor-crosshair rounded-lg border border-zinc-800/90 bg-zinc-950 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
        />
      </div>

      {/* Bottom local-first badge + optional status/error toast */}
      <div className="relative z-10 mt-3 flex w-full max-w-5xl items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500">
          <ShieldCheck className="h-3.5 w-3.5 text-zinc-500" />
          Tüm kayıt ve dışa aktarma işlemleri tarayıcınızda yerel olarak yapılır.
        </span>

        {(errorMessage || statusMessage) && (
          <div
            className={`flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs ${
              errorMessage
                ? "border-red-500/40 bg-red-950/70 text-red-200"
                : "border-amber-500/35 bg-amber-950/50 text-amber-200"
            }`}
          >
            <span>{errorMessage ?? statusMessage}</span>
            <button
              type="button"
              onClick={onDismissNotice}
              className="text-[11px] opacity-70 hover:opacity-100"
            >
              ×
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
