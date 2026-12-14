"use client";

import { useRef } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Layers,
  Plus,
  Sliders,
  Trash2,
  X,
  ZoomIn,
} from "lucide-react";
import { computeOutputDimensions } from "@/lib/aspect";
import { formatTimecode, MIN_KEYFRAME_DURATION } from "@/lib/camera";
import type { ExportCapabilities, ExportProgress, ExportResult } from "@/lib/exporter";
import {
  GRADIENT_PRESETS,
  SOLID_SWATCHES,
  type AspectRatioId,
  type BackgroundKind,
  type ExportFormat,
  type FpsPreset,
  type OutputSettings,
  type ResolutionPreset,
  type SceneSettings,
  type TrimRange,
  type WindowFrameStyle,
  type ZoomKeyframe,
} from "@/lib/types";

export type InspectorTab = "scene" | "zoom" | "export";

interface InspectorPanelProps {
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  scene: SceneSettings;
  onChangeScene: (next: SceneSettings) => void;
  backgroundWarning?: string | null;
  keyframes: ZoomKeyframe[];
  selectedKeyframeId: string | null;
  duration: number;
  onSelectKeyframe: (id: string | null) => void;
  onAddKeyframe: () => void;
  onUpdateKeyframe: (id: string, patch: Partial<ZoomKeyframe>) => void;
  onDeleteKeyframe: (id: string) => void;
  onSeek: (time: number) => void;
  output: OutputSettings;
  onChangeOutput: (next: OutputSettings) => void;
  trim: TrimRange;
  capabilities: ExportCapabilities | null;
  isExporting: boolean;
  exportProgress: ExportProgress | null;
  lastExport: ExportResult | null;
  onStartExport: () => void;
  onCancelExport: () => void;
  onDownloadLastExport: () => void;
}

const ASPECT_OPTIONS: readonly { id: AspectRatioId; label: string }[] = [
  { id: "16:9", label: "16:9" },
  { id: "1:1", label: "1:1" },
  { id: "9:16", label: "9:16" },
  { id: "4:3", label: "4:3" },
];

const FRAME_OPTIONS: readonly { id: WindowFrameStyle; label: string }[] = [
  { id: "none", label: "Yok" },
  { id: "terminal", label: "Terminal" },
  { id: "minimal", label: "Minimal" },
];

function SliderRow({
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-zinc-400">{label}</span>
        <span className="font-mono-tabular text-zinc-200">{valueLabel}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider"
      />
    </div>
  );
}

export function InspectorPanel({
  activeTab,
  onChangeTab,
  scene,
  onChangeScene,
  backgroundWarning,
  keyframes,
  selectedKeyframeId,
  duration,
  onSelectKeyframe,
  onAddKeyframe,
  onUpdateKeyframe,
  onDeleteKeyframe,
  onSeek,
  output,
  onChangeOutput,
  trim,
  capabilities,
  isExporting,
  exportProgress,
  lastExport,
  onStartExport,
  onCancelExport,
  onDownloadLastExport,
}: InspectorPanelProps) {
  const bgFileRef = useRef<HTMLInputElement>(null);

  const selectedKeyframe =
    keyframes.find((k) => k.id === selectedKeyframeId) ?? null;

  const updateBackground = (patch: Partial<SceneSettings["background"]>) => {
    onChangeScene({
      ...scene,
      background: {
        ...scene.background,
        ...patch,
      },
    });
  };

  const handleBgImageUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        updateBackground({
          kind: "image",
          imageDataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const dims = computeOutputDimensions(output.aspectRatio, output.resolution);
  const clipDuration = Math.max(0.25, trim.end - trim.start);

  return (
    <aside className="flex w-full shrink-0 flex-col border-t border-zinc-800/90 bg-[#111114] lg:w-[336px] lg:border-t-0 lg:border-l">
      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-zinc-800/90 p-1.5">
        {(
          [
            { id: "scene", label: "Sahne", icon: Layers },
            { id: "zoom", label: `Zoom (${keyframes.length})`, icon: ZoomIn },
            { id: "export", label: "Çıkış", icon: Download },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChangeTab(id)}
              className={`flex h-8 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition ${
                active
                  ? "bg-zinc-800/90 text-amber-400"
                  : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === "scene" && (
          <div className="space-y-5">
            {/* Background Section */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Arka Plan
                </h2>
                <div className="flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]">
                  {(
                    [
                      { id: "gradient", label: "Gradyan" },
                      { id: "solid", label: "Düz" },
                      { id: "image", label: "Görsel" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        updateBackground({ kind: item.id as BackgroundKind })
                      }
                      className={`rounded px-2 py-0.5 transition ${
                        scene.background.kind === item.id
                          ? "bg-zinc-800 text-amber-400"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {scene.background.kind === "gradient" && (
                <div className="grid grid-cols-4 gap-2">
                  {GRADIENT_PRESETS.map((preset) => {
                    const selected = scene.background.gradientId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          updateBackground({ kind: "gradient", gradientId: preset.id })
                        }
                        title={preset.name}
                        className={`group flex flex-col items-center gap-1 rounded-md border p-1 transition ${
                          selected
                            ? "border-amber-500 bg-amber-500/10"
                            : "border-zinc-800 bg-zinc-950 hover:border-zinc-700"
                        }`}
                      >
                        <span
                          className="h-7 w-full rounded-sm border border-white/10"
                          style={{
                            background: `linear-gradient(${preset.angle}deg, ${preset.stops.join(", ")})`,
                          }}
                        />
                        <span className="truncate text-[10px] text-zinc-400 group-hover:text-zinc-200">
                          {preset.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {scene.background.kind === "solid" && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-6 gap-2">
                    {SOLID_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          updateBackground({ kind: "solid", solidColor: hex })
                        }
                        aria-label={`Renk ${hex}`}
                        className={`h-8 rounded-md border transition ${
                          scene.background.solidColor.toLowerCase() === hex
                            ? "border-amber-400 ring-1 ring-amber-400"
                            : "border-zinc-700 hover:border-zinc-500"
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <label className="flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs">
                    <span className="text-zinc-400">Özel Renk</span>
                    <span className="flex items-center gap-2">
                      <span className="font-mono-tabular text-zinc-300">
                        {scene.background.solidColor.toUpperCase()}
                      </span>
                      <input
                        type="color"
                        value={scene.background.solidColor}
                        onChange={(e) =>
                          updateBackground({
                            kind: "solid",
                            solidColor: e.target.value,
                          })
                        }
                        className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                      />
                    </span>
                  </label>
                </div>
              )}

              {scene.background.kind === "image" && (
                <div className="space-y-2">
                  <input
                    ref={bgFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleBgImageUpload(file);
                      e.target.value = "";
                    }}
                  />
                  {scene.background.imageDataUrl ? (
                    <div className="space-y-2">
                      <div
                        className="h-20 w-full rounded-md border border-zinc-800 bg-cover bg-center"
                        style={{
                          backgroundImage: `url(${scene.background.imageDataUrl})`,
                        }}
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => bgFileRef.current?.click()}
                          className="flex-1 rounded-md border border-zinc-700 bg-zinc-900 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                        >
                          Görseli Değiştir
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateBackground({ kind: "gradient", imageDataUrl: null })
                          }
                          className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-400 hover:text-red-300"
                        >
                          Kaldır
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => bgFileRef.current?.click()}
                      className="flex h-20 w-full flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-zinc-700 bg-zinc-950/70 text-xs text-zinc-400 transition hover:border-amber-500/60 hover:text-zinc-200"
                    >
                      <ImageIcon className="h-4 w-4 text-amber-400" />
                      <span>Arka plan görseli yükle (PNG / JPG / WebP)</span>
                    </button>
                  )}
                  {backgroundWarning && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-md border border-amber-500/35 bg-amber-950/30 p-2 text-[11px] leading-relaxed text-amber-200"
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span>{backgroundWarning}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="h-px bg-zinc-800/80" />

            {/* Frame Style */}
            <div className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Pencere Çerçevesi
              </h2>
              <div className="grid grid-cols-3 gap-1.5">
                {FRAME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onChangeScene({ ...scene, frameStyle: opt.id })
                    }
                    className={`rounded-md border py-1.5 text-xs font-medium transition ${
                      scene.frameStyle === opt.id
                        ? "border-amber-500/70 bg-amber-500/12 text-amber-300"
                        : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {scene.frameStyle === "terminal" && (
                <div className="space-y-1">
                  <label
                    htmlFor="kadraj-window-title"
                    className="text-[11px] text-zinc-400"
                  >
                    Terminal Başlık Çubuğu
                  </label>
                  <input
                    id="kadraj-window-title"
                    type="text"
                    maxLength={80}
                    value={scene.windowTitle}
                    onChange={(e) =>
                      onChangeScene({ ...scene, windowTitle: e.target.value })
                    }
                    placeholder="kadraj — zsh"
                    className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono-tabular text-xs text-zinc-200 outline-none focus:border-amber-500/70"
                  />
                </div>
              )}
            </div>

            <div className="h-px bg-zinc-800/80" />

            {/* Geometry sliders */}
            <div className="space-y-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <Sliders className="h-3.5 w-3.5" />
                <span>Görünüm</span>
              </div>

              <SliderRow
                label="Kenar Boşluğu"
                valueLabel={`${scene.padding}%`}
                min={0}
                max={24}
                step={1}
                value={scene.padding}
                onChange={(padding) => onChangeScene({ ...scene, padding })}
              />

              <SliderRow
                label="Köşe Yuvarlatma"
                valueLabel={`${scene.borderRadius} px`}
                min={0}
                max={36}
                step={1}
                value={scene.borderRadius}
                onChange={(borderRadius) =>
                  onChangeScene({ ...scene, borderRadius })
                }
              />

              <SliderRow
                label="Gölge Yoğunluğu"
                valueLabel={`${scene.shadow}%`}
                min={0}
                max={100}
                step={1}
                value={scene.shadow}
                onChange={(shadow) => onChangeScene({ ...scene, shadow })}
              />
            </div>
          </div>
        )}

        {activeTab === "zoom" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Kamera Zoom Keyframe&apos;leri
              </h2>
              <button
                type="button"
                onClick={onAddKeyframe}
                className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Ekle</span>
              </button>
            </div>

            {selectedKeyframe ? (
              <div className="space-y-3.5 rounded-lg border border-amber-500/35 bg-zinc-950/90 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-300">
                    Seçili Keyframe
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteKeyframe(selectedKeyframe.id)}
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-red-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Sil</span>
                  </button>
                </div>

                <SliderRow
                  label="Başlangıç Zamanı"
                  valueLabel={formatTimecode(selectedKeyframe.time)}
                  min={0}
                  max={Math.max(0, duration - MIN_KEYFRAME_DURATION)}
                  step={0.05}
                  value={selectedKeyframe.time}
                  onChange={(time) =>
                    onUpdateKeyframe(selectedKeyframe.id, {
                      time: Number(time.toFixed(2)),
                    })
                  }
                />

                <SliderRow
                  label="Süre"
                  valueLabel={`${selectedKeyframe.duration.toFixed(2)} sn`}
                  min={MIN_KEYFRAME_DURATION}
                  max={Math.max(
                    MIN_KEYFRAME_DURATION,
                    duration - selectedKeyframe.time,
                  )}
                  step={0.05}
                  value={selectedKeyframe.duration}
                  onChange={(dur) =>
                    onUpdateKeyframe(selectedKeyframe.id, {
                      duration: Number(dur.toFixed(2)),
                    })
                  }
                />

                <SliderRow
                  label="Yakınlaştırma (Ölçek)"
                  valueLabel={`${selectedKeyframe.scale.toFixed(2)}×`}
                  min={1.1}
                  max={3.5}
                  step={0.05}
                  value={selectedKeyframe.scale}
                  onChange={(scale) =>
                    onUpdateKeyframe(selectedKeyframe.id, {
                      scale: Number(scale.toFixed(2)),
                    })
                  }
                />

                <SliderRow
                  label="Odak Merkezi X"
                  valueLabel={`${Math.round(selectedKeyframe.centerX * 100)}%`}
                  min={0}
                  max={1}
                  step={0.01}
                  value={selectedKeyframe.centerX}
                  onChange={(centerX) =>
                    onUpdateKeyframe(selectedKeyframe.id, {
                      centerX: Number(centerX.toFixed(3)),
                    })
                  }
                />

                <SliderRow
                  label="Odak Merkezi Y"
                  valueLabel={`${Math.round(selectedKeyframe.centerY * 100)}%`}
                  min={0}
                  max={1}
                  step={0.01}
                  value={selectedKeyframe.centerY}
                  onChange={(centerY) =>
                    onUpdateKeyframe(selectedKeyframe.id, {
                      centerY: Number(centerY.toFixed(3)),
                    })
                  }
                />

                <p className="text-[11px] leading-relaxed text-zinc-500">
                  İpucu: Önizleme videosu üzerinde istediğiniz noktaya tıklayarak odak merkezini doğrudan seçebilirsiniz.
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/50 p-3 text-xs text-zinc-500">
                Düzenlemek için aşağıdan veya zaman çizelgesinden bir zoom seçin ya da önizleme videosuna tıklayın.
              </div>
            )}

            <div className="space-y-1.5">
              {keyframes.map((kf, index) => {
                const selected = kf.id === selectedKeyframeId;
                return (
                  <div
                    key={kf.id}
                    onClick={() => {
                      onSelectKeyframe(kf.id);
                      onSeek(kf.time + Math.min(0.4, kf.duration * 0.35));
                    }}
                    className={`flex cursor-pointer items-center justify-between rounded-md border px-2.5 py-2 text-xs transition ${
                      selected
                        ? "border-amber-500/60 bg-amber-500/10 text-zinc-100"
                        : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-mono-tabular">
                        <span className="text-[11px] text-zinc-500">
                          #{index + 1}
                        </span>
                        <span className="font-semibold text-amber-400">
                          {kf.scale.toFixed(2)}×
                        </span>
                        <span className="text-zinc-300">
                          {formatTimecode(kf.time)} –{" "}
                          {formatTimecode(kf.time + kf.duration)}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono-tabular text-[11px] text-zinc-500">
                        Odak: {Math.round(kf.centerX * 100)}%,{" "}
                        {Math.round(kf.centerY * 100)}%
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-label="Zoom keyframe sil"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteKeyframe(kf.id);
                      }}
                      className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === "export" && (
          <div className="space-y-5">
            {/* Aspect Ratio */}
            <div className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                En-Boy Oranı
              </h2>
              <div className="grid grid-cols-2 gap-1.5">
                {ASPECT_OPTIONS.map((opt) => {
                  const previewDims = computeOutputDimensions(
                    opt.id,
                    output.resolution,
                  );
                  const active = output.aspectRatio === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onChangeOutput({ ...output, aspectRatio: opt.id })
                      }
                      className={`flex flex-col items-start rounded-md border px-2.5 py-2 text-left transition ${
                        active
                          ? "border-amber-500/70 bg-amber-500/12 text-amber-300"
                          : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
                      }`}
                    >
                      <span className="text-xs font-semibold">{opt.label}</span>
                      <span className="font-mono-tabular text-[10px] text-zinc-500">
                        {previewDims.width}×{previewDims.height}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Resolution + FPS */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Çözünürlük
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {(["720p", "1080p"] as ResolutionPreset[]).map((res) => (
                    <button
                      key={res}
                      type="button"
                      onClick={() =>
                        onChangeOutput({ ...output, resolution: res })
                      }
                      className={`rounded-md border py-1.5 font-mono-tabular text-xs font-medium transition ${
                        output.resolution === res
                          ? "border-amber-500/70 bg-amber-500/12 text-amber-300"
                          : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700"
                      }`}
                    >
                      {res}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Kare Hızı
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {([30, 60] as FpsPreset[]).map((fps) => (
                    <button
                      key={fps}
                      type="button"
                      onClick={() => onChangeOutput({ ...output, fps })}
                      className={`rounded-md border py-1.5 font-mono-tabular text-xs font-medium transition ${
                        output.fps === fps
                          ? "border-amber-500/70 bg-amber-500/12 text-amber-300"
                          : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700"
                      }`}
                    >
                      {fps} fps
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Format */}
            <div className="space-y-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Format
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "mp4", label: "MP4", sub: "WebCodecs" },
                    { id: "webm", label: "WebM", sub: "Yedek" },
                    { id: "gif", label: "GIF", sub: "15 fps" },
                  ] as { id: ExportFormat; label: string; sub: string }[]
                ).map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() =>
                      onChangeOutput({ ...output, format: fmt.id })
                    }
                    className={`flex flex-col items-center rounded-md border py-1.5 transition ${
                      output.format === fmt.id
                        ? "border-amber-500/70 bg-amber-500/12 text-amber-300"
                        : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
                    }`}
                  >
                    <span className="text-xs font-semibold">{fmt.label}</span>
                    <span className="text-[10px] text-zinc-500">{fmt.sub}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Browser Capability Check */}
            {capabilities && (
              <div
                className={`flex items-start gap-2 rounded-md border p-2.5 text-[11px] leading-relaxed ${
                  capabilities.webCodecsMp4
                    ? "border-emerald-500/25 bg-emerald-950/20 text-emerald-300"
                    : "border-amber-500/30 bg-amber-950/25 text-amber-200"
                }`}
              >
                {capabilities.webCodecsMp4 ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                )}
                <div>
                  {capabilities.webCodecsMp4 ? (
                    <span>
                      WebCodecs H.264 ({capabilities.avcCodec}) etkin — donanım hızlandırmalı MP4 dışa aktarma hazır.
                    </span>
                  ) : (
                    <span>
                      Bu tarayıcıda WebCodecs H.264 bulunamadı. MP4 seçildiğinde otomatik olarak MediaRecorder WebM yedeği kullanılacaktır.
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Output summary */}
            <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3 font-mono-tabular text-xs">
              <div className="flex justify-between text-zinc-400">
                <span>Çıkış boyutu</span>
                <span className="text-zinc-200">
                  {dims.width}×{dims.height}
                </span>
              </div>
              <div className="mt-1 flex justify-between text-zinc-400">
                <span>Klip süresi</span>
                <span className="text-zinc-200">
                  {clipDuration.toFixed(1)} sn ({formatTimecode(trim.start)}–
                  {formatTimecode(trim.end)})
                </span>
              </div>
              <div className="mt-1 flex justify-between text-zinc-400">
                <span>Zoom keyframe</span>
                <span className="text-zinc-200">{keyframes.length} adet</span>
              </div>
            </div>

            {/* Export Action + Progress */}
            {isExporting && exportProgress ? (
              <div className="space-y-2.5 rounded-lg border border-amber-500/40 bg-zinc-950 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-amber-300">
                    {Math.round(exportProgress.progress * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={onCancelExport}
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200"
                  >
                    <X className="h-3 w-3" />
                    <span>İptal</span>
                  </button>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full bg-amber-500 transition-all duration-150"
                    style={{
                      width: `${Math.min(100, Math.max(2, exportProgress.progress * 100))}%`,
                    }}
                  />
                </div>
                <p className="font-mono-tabular text-[11px] text-zinc-400">
                  {exportProgress.stage}
                </p>
              </div>
            ) : (
              <button
                type="button"
                onClick={onStartExport}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-md bg-amber-500 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
              >
                <Download className="h-4 w-4" />
                <span>
                  {output.format.toUpperCase()} Olarak Dışa Aktar
                </span>
              </button>
            )}

            {lastExport && !isExporting && (
              <div className="space-y-2 rounded-md border border-zinc-800 bg-zinc-950/90 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-emerald-400">
                    Dışa aktarma tamamlandı
                  </span>
                  <span className="font-mono-tabular text-[11px] text-zinc-500">
                    {(lastExport.blob.size / (1024 * 1024)).toFixed(2)} MB
                  </span>
                </div>
                {lastExport.note && (
                  <p className="text-[11px] text-amber-300/90">{lastExport.note}</p>
                )}
                <button
                  type="button"
                  onClick={onDownloadLastExport}
                  className="w-full rounded border border-zinc-700 bg-zinc-900 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                >
                  Tekrar İndir ({lastExport.filename})
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
