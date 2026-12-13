"use client";

import { useRef, useState } from "react";
import {
  Circle,
  Download,
  Film,
  Keyboard,
  RotateCcw,
  Square,
  Terminal,
  Upload,
} from "lucide-react";
import { formatTimecode } from "@/lib/camera";

interface TopBarProps {
  sourceLabel: string;
  sourceMeta: string;
  isRecording: boolean;
  recordingSeconds: number;
  recordingSupported: boolean;
  isExporting: boolean;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onImportVideo: (file: File) => void;
  onLoadDemo: () => void;
  onResetProject: () => void;
  onOpenExport: () => void;
}

export function TopBar({
  sourceLabel,
  sourceMeta,
  isRecording,
  recordingSeconds,
  recordingSupported,
  isExporting,
  onStartRecording,
  onStopRecording,
  onImportVideo,
  onLoadDemo,
  onResetProject,
  onOpenExport,
}: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);

  return (
    <header className="relative z-20 flex h-13 shrink-0 items-center justify-between gap-3 border-b border-zinc-800/90 bg-[#111114] px-4">
      {/* Brand + Source info */}
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-400">
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M2.5 5.5V3.5C2.5 2.95 2.95 2.5 3.5 2.5H5.5M10.5 2.5H12.5C13.05 2.5 13.5 2.95 13.5 3.5V5.5M13.5 10.5V12.5C13.5 13.05 13.05 13.5 12.5 13.5H10.5M5.5 13.5H3.5C2.95 13.5 2.5 13.05 2.5 12.5V10.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <circle cx="8" cy="8" r="2" fill="currentColor" />
            </svg>
          </div>
          <span className="text-sm font-semibold tracking-tight text-zinc-100">
            Kadraj
          </span>
        </div>

        <div className="hidden h-4 w-px bg-zinc-800 sm:block" />

        <div className="hidden min-w-0 items-center gap-2 sm:flex">
          <span className="flex items-center gap-1.5 truncate rounded border border-zinc-800 bg-zinc-900/90 px-2 py-0.5 text-xs text-zinc-300">
            <Film className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate max-w-[160px]">{sourceLabel}</span>
          </span>
          <span className="font-mono-tabular text-[11px] text-zinc-500">
            {sourceMeta}
          </span>
        </div>
      </div>

      {/* Center source actions */}
      <div className="flex items-center gap-1.5">
        {isRecording ? (
          <button
            type="button"
            onClick={onStopRecording}
            className="inline-flex h-8 items-center gap-2 rounded-md border border-red-500/50 bg-red-500/15 px-3 text-xs font-medium text-red-300 transition hover:bg-red-500/25"
          >
            <Square className="h-3 w-3 fill-current" />
            <span className="font-mono-tabular">
              Kaydı Durdur · {formatTimecode(recordingSeconds)}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onStartRecording}
            disabled={!recordingSupported || isExporting}
            title={
              recordingSupported
                ? "Ekran veya tarayıcı sekmesi kaydet"
                : "Bu tarayıcıda getDisplayMedia desteklenmiyor"
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-700/80 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Circle className="h-3 w-3 fill-amber-500 text-amber-500" />
            <span>Ekran Kaydet</span>
          </button>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/webm,video/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onImportVideo(file);
            }
            e.target.value = "";
          }}
        />
        <button
          type="button"
          disabled={isRecording || isExporting}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-700/80 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Upload className="h-3.5 w-3.5 text-zinc-400" />
          <span className="hidden md:inline">Video İçe Aktar</span>
          <span className="md:hidden">Yükle</span>
        </button>

        <button
          type="button"
          disabled={isRecording || isExporting}
          onClick={onLoadDemo}
          title="Yerleşik sentetik terminal demosunu yükle"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-800 bg-transparent px-2.5 text-xs font-medium text-zinc-400 transition hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Terminal className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Örnek Demo</span>
        </button>
      </div>

      {/* Right utilities + Export CTA */}
      <div className="flex items-center gap-1.5">
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowShortcuts((v) => !v)}
            aria-label="Klavye kısayolları"
            title="Klavye kısayolları"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-md border transition ${
              showShortcuts
                ? "border-amber-500/60 bg-amber-500/10 text-amber-300"
                : "border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" />
          </button>

          {showShortcuts && (
            <div className="absolute right-0 top-10 z-50 w-64 rounded-lg border border-zinc-800 bg-[#141418] p-3 shadow-2xl">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200">
                  Klavye Kısayolları
                </span>
                <button
                  type="button"
                  onClick={() => setShowShortcuts(false)}
                  className="text-[11px] text-zinc-500 hover:text-zinc-300"
                >
                  Kapat
                </button>
              </div>
              <dl className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-zinc-400">
                  <dt>Oynat / Duraklat</dt>
                  <dd className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono-tabular text-[11px] text-zinc-200">
                    Space
                  </dd>
                </div>
                <div className="flex items-center justify-between text-zinc-400">
                  <dt>Şu ana Zoom ekle</dt>
                  <dd className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono-tabular text-[11px] text-zinc-200">
                    Z
                  </dd>
                </div>
                <div className="flex items-center justify-between text-zinc-400">
                  <dt>Seçili Zoom&apos;u sil</dt>
                  <dd className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono-tabular text-[11px] text-zinc-200">
                    Delete
                  </dd>
                </div>
                <div className="flex items-center justify-between text-zinc-400">
                  <dt>0.1 sn / 1 sn ileri-geri</dt>
                  <dd className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono-tabular text-[11px] text-zinc-200">
                    ← / →
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onResetProject}
          disabled={isExporting}
          title="Sahne ve zoom ayarlarını sıfırla"
          aria-label="Ayarları sıfırla"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900/70 text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200 disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          disabled={isRecording}
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-500 px-3 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{isExporting ? "Aktarılıyor..." : "Dışa Aktar"}</span>
        </button>
      </div>
    </header>
  );
}
