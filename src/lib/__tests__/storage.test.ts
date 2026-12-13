import { describe, expect, it } from "vitest";
import { deserializeProjectState, serializeProjectState } from "../storage";
import { createDefaultProjectState } from "../types";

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

  it("drops oversized background images on serialize and falls back to gradient", () => {
    const state = createDefaultProjectState(10);
    state.scene.background.kind = "image";
    state.scene.background.imageDataUrl = "data:image/png;base64," + "A".repeat(800_000);

    const raw = serializeProjectState(state);
    const restored = deserializeProjectState(raw, 10);

    expect(restored).not.toBeNull();
    expect(restored!.scene.background.kind).toBe("gradient");
    expect(restored!.scene.background.imageDataUrl).toBeNull();
  });
});
