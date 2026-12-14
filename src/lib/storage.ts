import {
  clampTrimRange,
  clampZoomKeyframe,
} from "./camera";
import {
  createDefaultProjectState,
  GRADIENT_PRESETS,
  type AspectRatioId,
  type BackgroundKind,
  type ExportFormat,
  type FpsPreset,
  type ProjectState,
  type ResolutionPreset,
  type WindowFrameStyle,
  type ZoomKeyframe,
} from "./types";

export const STORAGE_KEY = "kadraj:project:v1";
export const MAX_PERSISTED_BG_IMAGE_CHARS = 750_000;
export const BACKGROUND_IMAGE_ASSET_KEY = "background-image";

const IDB_DB_NAME = "kadraj-assets";
const IDB_DB_VERSION = 1;
const IDB_STORE_NAME = "blobs";

const VALID_ASPECT_RATIOS = new Set<AspectRatioId>(["16:9", "1:1", "9:16", "4:3"]);
const VALID_RESOLUTIONS = new Set<ResolutionPreset>(["720p", "1080p"]);
const VALID_FPS = new Set<FpsPreset>([30, 60]);
const VALID_FORMATS = new Set<ExportFormat>(["mp4", "webm", "gif"]);
const VALID_BG_KINDS = new Set<BackgroundKind>(["gradient", "solid", "image"]);
const VALID_FRAMES = new Set<WindowFrameStyle>(["none", "terminal", "minimal"]);
const VALID_GRADIENT_IDS = new Set<string>(GRADIENT_PRESETS.map((g) => g.id));

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface BackgroundAssetStore {
  save(key: string, blob: Blob): Promise<void>;
  load(key: string): Promise<Blob | null>;
  remove(key: string): Promise<void>;
}

export interface SerializeProjectOptions {
  imageRef?: string | null;
}

export interface DeserializedProjectPayload {
  state: ProjectState;
  imageRef: string | null;
}

export interface SaveProjectResult {
  saved: boolean;
  imageStorage: "none" | "inline" | "indexeddb" | "dropped";
  warning: string | null;
}

export interface LoadProjectResult {
  state: ProjectState;
  warning: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asString(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

/**
 * Converts an image `data:` URL into a `Blob` without relying on `fetch()`.
 */
export function dataUrlToBlob(dataUrl: string): Blob | null {
  if (!dataUrl.startsWith("data:image/")) return null;
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) return null;

  const meta = dataUrl.slice(5, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const parts = meta.split(";");
  const mime = parts[0] || "image/png";
  const isBase64 = parts.includes("base64");

  try {
    if (isBase64) {
      const binary = atob(body);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mime });
    }
    const decoded = decodeURIComponent(body);
    return new Blob([decoded], { type: mime });
  } catch {
    return null;
  }
}

/**
 * Converts a `Blob` into a base64 `data:` URL (works in both browser and Node).
 */
export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  const mime = blob.type && blob.type.startsWith("image/") ? blob.type : "image/png";
  return `data:${mime};base64,${btoa(binary)}`;
}

/**
 * Creates an IndexedDB-backed store for large binary background assets.
 */
export function createIndexedDbAssetStore(
  idb?: IDBFactory | null,
): BackgroundAssetStore | null {
  const factory =
    idb !== undefined
      ? idb
      : typeof window !== "undefined" && "indexedDB" in window
        ? window.indexedDB
        : null;
  if (!factory) return null;

  const openDb = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
      const request = factory.open(IDB_DB_NAME, IDB_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(request.error ?? new Error("IndexedDB açılamadı."));
    });

  return {
    async save(key: string, blob: Blob): Promise<void> {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE_NAME, "readwrite");
        tx.objectStore(IDB_STORE_NAME).put(blob, key);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error("Görsel IndexedDB'ye yazılamadı."));
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error ?? new Error("IndexedDB yazma işlemi iptal edildi."));
        };
      });
    },

    async load(key: string): Promise<Blob | null> {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE_NAME, "readonly");
        const req = tx.objectStore(IDB_STORE_NAME).get(key);
        req.onsuccess = () => {
          const val: unknown = req.result;
          db.close();
          resolve(val instanceof Blob ? val : null);
        };
        req.onerror = () => {
          db.close();
          reject(req.error ?? new Error("Görsel IndexedDB'den okunamadı."));
        };
      });
    },

    async remove(key: string): Promise<void> {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE_NAME, "readwrite");
        tx.objectStore(IDB_STORE_NAME).delete(key);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error("Görsel IndexedDB'den silinemedi."));
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error ?? new Error("IndexedDB silme işlemi iptal edildi."));
        };
      });
    },
  };
}

/**
 * Serializes project state to JSON for localStorage.
 * Oversized background image data URLs are stored externally (IndexedDB via `imageRef`)
 * or omitted without silently mutating `kind` away from `"image"`.
 */
export function serializeProjectState(
  state: ProjectState,
  options?: SerializeProjectOptions,
): string {
  const imageRef = options?.imageRef ?? null;
  const safeImage =
    !imageRef &&
    state.scene.background.imageDataUrl &&
    state.scene.background.imageDataUrl.length <= MAX_PERSISTED_BG_IMAGE_CHARS
      ? state.scene.background.imageDataUrl
      : null;

  const payload = {
    ...state,
    scene: {
      ...state.scene,
      background: {
        ...state.scene.background,
        kind: state.scene.background.kind,
        imageDataUrl: safeImage,
        ...(imageRef ? { imageRef } : {}),
      },
    },
  };

  return JSON.stringify(payload);
}

/**
 * Deserializes and sanitizes JSON project state along with any external asset reference.
 */
export function deserializeProjectPayload(
  raw: string,
  videoDuration: number,
): DeserializedProjectPayload | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isRecord(parsed)) {
    return null;
  }

  const defaults = createDefaultProjectState(videoDuration);

  const rawScene = isRecord(parsed.scene) ? parsed.scene : {};
  const rawBg = isRecord(rawScene.background) ? rawScene.background : {};
  const rawOutput = isRecord(parsed.output) ? parsed.output : {};
  const rawTrim = isRecord(parsed.trim) ? parsed.trim : {};

  const bgKindCandidate = asString(rawBg.kind, defaults.scene.background.kind) as BackgroundKind;
  const bgKind: BackgroundKind = VALID_BG_KINDS.has(bgKindCandidate)
    ? bgKindCandidate
    : defaults.scene.background.kind;

  const gradientIdCandidate = asString(
    rawBg.gradientId,
    defaults.scene.background.gradientId,
  );
  const gradientId = VALID_GRADIENT_IDS.has(gradientIdCandidate)
    ? gradientIdCandidate
    : defaults.scene.background.gradientId;

  const solidColor = asString(rawBg.solidColor, defaults.scene.background.solidColor);
  const imageDataUrl =
    typeof rawBg.imageDataUrl === "string" &&
    rawBg.imageDataUrl.startsWith("data:image/") &&
    rawBg.imageDataUrl.length <= MAX_PERSISTED_BG_IMAGE_CHARS
      ? rawBg.imageDataUrl
      : null;

  const imageRef =
    typeof rawBg.imageRef === "string" &&
    rawBg.imageRef.length > 0 &&
    rawBg.imageRef.length <= 128
      ? rawBg.imageRef
      : null;

  const frameCandidate = asString(
    rawScene.frameStyle,
    defaults.scene.frameStyle,
  ) as WindowFrameStyle;
  const frameStyle: WindowFrameStyle = VALID_FRAMES.has(frameCandidate)
    ? frameCandidate
    : defaults.scene.frameStyle;

  const aspectCandidate = asString(
    rawOutput.aspectRatio,
    defaults.output.aspectRatio,
  ) as AspectRatioId;
  const aspectRatio: AspectRatioId = VALID_ASPECT_RATIOS.has(aspectCandidate)
    ? aspectCandidate
    : defaults.output.aspectRatio;

  const resolutionCandidate = asString(
    rawOutput.resolution,
    defaults.output.resolution,
  ) as ResolutionPreset;
  const resolution: ResolutionPreset = VALID_RESOLUTIONS.has(resolutionCandidate)
    ? resolutionCandidate
    : defaults.output.resolution;

  const fpsCandidate = asNumber(rawOutput.fps, defaults.output.fps) as FpsPreset;
  const fps: FpsPreset = VALID_FPS.has(fpsCandidate)
    ? fpsCandidate
    : defaults.output.fps;

  const formatCandidate = asString(
    rawOutput.format,
    defaults.output.format,
  ) as ExportFormat;
  const format: ExportFormat = VALID_FORMATS.has(formatCandidate)
    ? formatCandidate
    : defaults.output.format;

  const keyframes: ZoomKeyframe[] = Array.isArray(parsed.keyframes)
    ? parsed.keyframes
        .filter((item): item is Record<string, unknown> => isRecord(item))
        .map((item, idx) =>
          clampZoomKeyframe(
            {
              id: asString(item.id, `zoom-${idx + 1}`),
              time: asNumber(item.time, 0),
              duration: asNumber(item.duration, 2.5),
              scale: asNumber(item.scale, 1.75),
              centerX: asNumber(item.centerX, 0.5),
              centerY: asNumber(item.centerY, 0.5),
            },
            videoDuration,
          ),
        )
    : defaults.keyframes;

  const trim = clampTrimRange(
    {
      start: asNumber(rawTrim.start, 0),
      end: asNumber(rawTrim.end, videoDuration),
    },
    videoDuration,
  );

  return {
    state: {
      version: 1,
      scene: {
        background: {
          kind: bgKind,
          gradientId,
          solidColor,
          imageDataUrl,
        },
        padding: Math.min(24, Math.max(0, asNumber(rawScene.padding, defaults.scene.padding))),
        borderRadius: Math.min(
          36,
          Math.max(0, asNumber(rawScene.borderRadius, defaults.scene.borderRadius)),
        ),
        shadow: Math.min(100, Math.max(0, asNumber(rawScene.shadow, defaults.scene.shadow))),
        frameStyle,
        windowTitle: asString(rawScene.windowTitle, defaults.scene.windowTitle).slice(0, 80),
      },
      output: {
        aspectRatio,
        resolution,
        fps,
        format,
      },
      trim,
      keyframes,
    },
    imageRef,
  };
}

/**
 * Deserializes and sanitizes JSON project state, falling back cleanly for invalid fields.
 */
export function deserializeProjectState(
  raw: string,
  videoDuration: number,
): ProjectState | null {
  return deserializeProjectPayload(raw, videoDuration)?.state ?? null;
}

export function loadProjectFromStorage(videoDuration: number): ProjectState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return deserializeProjectState(raw, videoDuration);
  } catch {
    return null;
  }
}

export function saveProjectToStorage(state: ProjectState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeProjectState(state));
    return true;
  } catch {
    return false;
  }
}

/**
 * Persists project state to localStorage and stores large background images in IndexedDB.
 * Returns a warning if the image or project could not be persisted so the UI can inform the user.
 */
export async function saveProjectWithAssets(
  state: ProjectState,
  deps?: {
    storage?: StorageLike | null;
    assets?: BackgroundAssetStore | null;
  },
): Promise<SaveProjectResult> {
  const storage =
    deps?.storage !== undefined
      ? deps.storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;

  if (!storage) {
    return { saved: false, imageStorage: "none", warning: null };
  }

  const assets =
    deps?.assets !== undefined ? deps.assets : createIndexedDbAssetStore();
  const imageDataUrl = state.scene.background.imageDataUrl;

  const tryRemoveAsset = async () => {
    if (!assets) return;
    try {
      await assets.remove(BACKGROUND_IMAGE_ASSET_KEY);
    } catch {
      // Ignore IndexedDB cleanup errors
    }
  };

  if (!imageDataUrl) {
    await tryRemoveAsset();
    try {
      storage.setItem(STORAGE_KEY, serializeProjectState(state));
      return { saved: true, imageStorage: "none", warning: null };
    } catch {
      return {
        saved: false,
        imageStorage: "none",
        warning: "Proje ayarları tarayıcı deposuna kaydedilemedi (depolama kotası dolu olabilir).",
      };
    }
  }

  if (imageDataUrl.length <= MAX_PERSISTED_BG_IMAGE_CHARS) {
    try {
      storage.setItem(STORAGE_KEY, serializeProjectState(state));
      await tryRemoveAsset();
      return { saved: true, imageStorage: "inline", warning: null };
    } catch {
      // Fall through to IndexedDB storage if localStorage is tight
    }
  }

  const blob = dataUrlToBlob(imageDataUrl);
  if (blob && assets) {
    try {
      await assets.save(BACKGROUND_IMAGE_ASSET_KEY, blob);
      storage.setItem(
        STORAGE_KEY,
        serializeProjectState(state, { imageRef: BACKGROUND_IMAGE_ASSET_KEY }),
      );
      return { saved: true, imageStorage: "indexeddb", warning: null };
    } catch {
      // Fall through to graceful degradation below
    }
  }

  try {
    storage.setItem(STORAGE_KEY, serializeProjectState(state, { imageRef: null }));
    return {
      saved: true,
      imageStorage: "dropped",
      warning:
        "Büyük arka plan görseli tarayıcı deposuna kaydedilemedi; sayfa yenilendiğinde görseli yeniden yüklemeniz gerekebilir.",
    };
  } catch {
    return {
      saved: false,
      imageStorage: "dropped",
      warning: "Proje ayarları tarayıcı deposuna kaydedilemedi (depolama kotası dolu olabilir).",
    };
  }
}

/**
 * Loads project state from localStorage and restores any IndexedDB-backed background image.
 */
export async function loadProjectWithAssets(
  videoDuration: number,
  deps?: {
    storage?: StorageLike | null;
    assets?: BackgroundAssetStore | null;
  },
): Promise<LoadProjectResult | null> {
  const storage =
    deps?.storage !== undefined
      ? deps.storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;

  if (!storage) return null;

  let raw: string | null = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  const payload = deserializeProjectPayload(raw, videoDuration);
  if (!payload) return null;

  const { state, imageRef } = payload;

  if (imageRef && !state.scene.background.imageDataUrl) {
    const assets =
      deps?.assets !== undefined ? deps.assets : createIndexedDbAssetStore();
    if (assets) {
      try {
        const blob = await assets.load(imageRef);
        if (blob) {
          state.scene.background.imageDataUrl = await blobToDataUrl(blob);
          return { state, warning: null };
        }
      } catch {
        // Handled by graceful degradation warning below
      }
    }

    return {
      state,
      warning:
        "Kaydedilmiş arka plan görseli tarayıcı deposunda bulunamadı. Görseli yeniden yükleyebilirsiniz.",
    };
  }

  return { state, warning: null };
}
