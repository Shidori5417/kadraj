import { describe, expect, it } from "vitest";
import {
  BACKGROUND_IMAGE_ASSET_KEY,
  blobToDataUrl,
  createIndexedDbAssetStore,
  dataUrlToBlob,
  deserializeProjectPayload,
  deserializeProjectState,
  loadProjectWithAssets,
  MAX_PERSISTED_BG_IMAGE_CHARS,
  saveProjectWithAssets,
  serializeProjectState,
  STORAGE_KEY,
  type BackgroundAssetStore,
  type StorageLike,
} from "../storage";
import { createDefaultProjectState } from "../types";

function createMemoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key) {
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      data.set(key, value);
    },
  };
}

function createMemoryAssetStore(): BackgroundAssetStore & {
  blobs: Map<string, Blob>;
  removedKeys: string[];
} {
  const blobs = new Map<string, Blob>();
  const removedKeys: string[] = [];
  return {
    blobs,
    removedKeys,
    async save(key, blob) {
      blobs.set(key, blob);
    },
    async load(key) {
      return blobs.get(key) ?? null;
    },
    async remove(key) {
      removedKeys.push(key);
      blobs.delete(key);
    },
  };
}

function makeLargePngDataUrl(minChars = MAX_PERSISTED_BG_IMAGE_CHARS + 50_000): string {
  // Valid base64 length is a multiple of 4
  const bodyLen = Math.ceil(minChars / 4) * 4;
  return `data:image/png;base64,${"AAAA".repeat(bodyLen / 4)}`;
}

describe("project state storage serialization", () => {
  it("roundtrips a valid project state cleanly", () => {
    const state = createDefaultProjectState(12);
    state.scene.padding = 14;
    state.scene.frameStyle = "minimal";
    state.output.aspectRatio = "1:1";
    state.output.fps = 60;
    state.trim = { start: 1.5, end: 10.5 };

    const raw = serializeProjectState(state);
    const restored = deserializeProjectState(raw, 12);

    expect(restored).toEqual(state);
  });

  it("returns null on malformed or non-object JSON", () => {
    expect(deserializeProjectState("{invalid", 10)).toBeNull();
    expect(deserializeProjectState("[]", 10)).toBeNull();
    expect(deserializeProjectState('"hello"', 10)).toBeNull();
  });

  it("sanitizes invalid enum values and clamps out-of-range fields", () => {
    const restored = deserializeProjectState(
      JSON.stringify({
        version: 1,
        scene: {
          background: {
            kind: "invalid-kind",
            gradientId: "non-existent",
            solidColor: "#111111",
          },
          padding: 999,
          borderRadius: -10,
          shadow: 150,
          frameStyle: "unknown",
        },
        output: {
          aspectRatio: "21:9",
          resolution: "8k",
          fps: 120,
          format: "avi",
        },
        trim: { start: -1, end: 40 },
        keyframes: [
          {
            id: "k1",
            time: 12,
            duration: 0.05,
            scale: 10,
            centerX: 2,
            centerY: -1,
          },
        ],
      }),
      8,
    );

    expect(restored).not.toBeNull();
    expect(restored!.scene.background.kind).toBe("gradient");
    expect(restored!.scene.background.gradientId).toBe("amber-dusk");
    expect(restored!.scene.padding).toBe(24);
    expect(restored!.scene.borderRadius).toBe(0);
    expect(restored!.scene.shadow).toBe(100);
    expect(restored!.scene.frameStyle).toBe("terminal");
    expect(restored!.output).toEqual({
      aspectRatio: "16:9",
      resolution: "1080p",
      fps: 30,
      format: "mp4",
    });
    expect(restored!.trim).toEqual({ start: 0, end: 8 });
    expect(restored!.keyframes[0]!.scale).toBe(3.5);
    expect(restored!.keyframes[0]!.centerX).toBe(1);
    expect(restored!.keyframes[0]!.centerY).toBe(0);
  });

  it("omits oversized inline image on serialize without silently flipping kind to gradient", () => {
    const state = createDefaultProjectState(10);
    state.scene.background.kind = "image";
    state.scene.background.imageDataUrl = makeLargePngDataUrl();

    const raw = serializeProjectState(state, { imageRef: BACKGROUND_IMAGE_ASSET_KEY });
    const payload = deserializeProjectPayload(raw, 10);

    expect(payload).not.toBeNull();
    expect(payload!.state.scene.background.kind).toBe("image");
    expect(payload!.state.scene.background.imageDataUrl).toBeNull();
    expect(payload!.imageRef).toBe(BACKGROUND_IMAGE_ASSET_KEY);
    expect(raw.length).toBeLessThan(2000);
  });
});

describe("background image asset persistence (IndexedDB)", () => {
  it("roundtrips base64 data URLs through Blob conversion", async () => {
    const original = "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=";
    const blob = dataUrlToBlob(original);
    expect(blob).not.toBeNull();
    expect(blob!.type).toBe("image/webp");

    const restored = await blobToDataUrl(blob!);
    expect(restored).toBe(original);
    expect(dataUrlToBlob("https://example.com/a.png")).toBeNull();
    expect(dataUrlToBlob("data:image/png;base64,!!!invalid!!!")).toBeNull();
  });

  it("persists large (>750 KB) background images in asset store and restores them on reload", async () => {
    const storage = createMemoryStorage();
    const assets = createMemoryAssetStore();
    const largeDataUrl = makeLargePngDataUrl();

    const state = createDefaultProjectState(10);
    state.scene.background.kind = "image";
    state.scene.background.imageDataUrl = largeDataUrl;

    const saveResult = await saveProjectWithAssets(state, { storage, assets });
    expect(saveResult).toEqual({
      saved: true,
      imageStorage: "indexeddb",
      warning: null,
    });
    expect(assets.blobs.has(BACKGROUND_IMAGE_ASSET_KEY)).toBe(true);
    // localStorage only keeps a compact reference, not the huge data URL
    expect((storage.getItem(STORAGE_KEY) ?? "").length).toBeLessThan(2000);

    const loaded = await loadProjectWithAssets(10, { storage, assets });
    expect(loaded).not.toBeNull();
    expect(loaded!.warning).toBeNull();
    expect(loaded!.state.scene.background.kind).toBe("image");
    expect(loaded!.state.scene.background.imageDataUrl).toBe(largeDataUrl);
  });

  it("keeps kind as image and returns a warning when asset store fails for a large image", async () => {
    const storage = createMemoryStorage();
    const failingAssets: BackgroundAssetStore = {
      async save() {
        throw new Error("QuotaExceededError");
      },
      async load() {
        return null;
      },
      async remove() {},
    };

    const state = createDefaultProjectState(10);
    state.scene.background.kind = "image";
    state.scene.background.imageDataUrl = makeLargePngDataUrl();

    const saveResult = await saveProjectWithAssets(state, {
      storage,
      assets: failingAssets,
    });

    expect(saveResult.saved).toBe(true);
    expect(saveResult.imageStorage).toBe("dropped");
    expect(saveResult.warning).toBeTruthy();

    const loaded = await loadProjectWithAssets(10, {
      storage,
      assets: failingAssets,
    });
    expect(loaded).not.toBeNull();
    expect(loaded!.state.scene.background.kind).toBe("image");
    expect(loaded!.state.scene.background.imageDataUrl).toBeNull();
  });

  it("degrades gracefully with a warning if the referenced IndexedDB blob is missing on reload", async () => {
    const storage = createMemoryStorage();
    const assets = createMemoryAssetStore();

    const state = createDefaultProjectState(10);
    state.scene.background.kind = "image";
    state.scene.background.imageDataUrl = makeLargePngDataUrl();

    await saveProjectWithAssets(state, { storage, assets });
    // Simulate IndexedDB cleared separately from localStorage
    assets.blobs.clear();

    const loaded = await loadProjectWithAssets(10, { storage, assets });
    expect(loaded).not.toBeNull();
    expect(loaded!.state.scene.background.kind).toBe("image");
    expect(loaded!.state.scene.background.imageDataUrl).toBeNull();
    expect(loaded!.warning).toContain("bulunamadı");
  });

  it("removes stale IndexedDB asset when switching back to a small image or gradient", async () => {
    const storage = createMemoryStorage();
    const assets = createMemoryAssetStore();

    const state = createDefaultProjectState(10);
    state.scene.background.kind = "image";
    state.scene.background.imageDataUrl = makeLargePngDataUrl();
    await saveProjectWithAssets(state, { storage, assets });
    expect(assets.blobs.size).toBe(1);

    state.scene.background.kind = "gradient";
    state.scene.background.imageDataUrl = null;
    const res = await saveProjectWithAssets(state, { storage, assets });
    expect(res).toEqual({ saved: true, imageStorage: "none", warning: null });
    expect(assets.blobs.size).toBe(0);
  });

  it("wraps an IDBFactory cleanly for save, load, and remove", async () => {
    const storeData = new Map<string, unknown>();
    let closedCount = 0;

    const fakeFactory = {
      open() {
        const req: Record<string, unknown> = {};
        const db = {
          objectStoreNames: { contains: () => true },
          createObjectStore: () => ({}),
          close: () => {
            closedCount += 1;
          },
          transaction() {
            const tx: Record<string, unknown> = {
              objectStore() {
                return {
                  put(val: unknown, key: string) {
                    storeData.set(key, val);
                    queueMicrotask(() => (tx.oncomplete as (() => void) | undefined)?.());
                  },
                  get(key: string) {
                    const getReq: Record<string, unknown> = { result: storeData.get(key) };
                    queueMicrotask(() => (getReq.onsuccess as (() => void) | undefined)?.());
                    return getReq;
                  },
                  delete(key: string) {
                    storeData.delete(key);
                    queueMicrotask(() => (tx.oncomplete as (() => void) | undefined)?.());
                  },
                };
              },
            };
            return tx;
          },
        };
        queueMicrotask(() => {
          req.result = db;
          (req.onupgradeneeded as (() => void) | undefined)?.();
          (req.onsuccess as (() => void) | undefined)?.();
        });
        return req;
      },
    } as unknown as IDBFactory;

    const idbStore = createIndexedDbAssetStore(fakeFactory);
    expect(idbStore).not.toBeNull();

    const sample = new Blob(["hello"], { type: "image/png" });
    await idbStore!.save(BACKGROUND_IMAGE_ASSET_KEY, sample);
    const loaded = await idbStore!.load(BACKGROUND_IMAGE_ASSET_KEY);
    expect(loaded).toBe(sample);

    await idbStore!.remove(BACKGROUND_IMAGE_ASSET_KEY);
    expect(await idbStore!.load(BACKGROUND_IMAGE_ASSET_KEY)).toBeNull();
    expect(closedCount).toBe(4);
  });
});
