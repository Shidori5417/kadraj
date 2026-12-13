import { describe, expect, it } from "vitest";
import {
  canvasPointToVideoNormalized,
  computeCameraSourceRect,
  computeOutputDimensions,
  computeVideoLayout,
  videoNormalizedToCanvasPoint,
} from "../aspect";

describe("computeOutputDimensions", () => {
  it("computes standard dimensions for all aspect ratios and resolutions", () => {
    expect(computeOutputDimensions("16:9", "1080p")).toEqual({ width: 1920, height: 1080 });
    expect(computeOutputDimensions("16:9", "720p")).toEqual({ width: 1280, height: 720 });
    expect(computeOutputDimensions("1:1", "1080p")).toEqual({ width: 1080, height: 1080 });
    expect(computeOutputDimensions("1:1", "720p")).toEqual({ width: 720, height: 720 });
    expect(computeOutputDimensions("9:16", "1080p")).toEqual({ width: 1080, height: 1920 });
    expect(computeOutputDimensions("9:16", "720p")).toEqual({ width: 720, height: 1280 });
    expect(computeOutputDimensions("4:3", "1080p")).toEqual({ width: 1440, height: 1080 });
    expect(computeOutputDimensions("4:3", "720p")).toEqual({ width: 960, height: 720 });
  });

  it("always returns even dimensions required by H.264 encoders", () => {
    const ratios = ["16:9", "1:1", "9:16", "4:3"] as const;
    const resolutions = ["720p", "1080p"] as const;

    for (const ratio of ratios) {
      for (const res of resolutions) {
        const { width, height } = computeOutputDimensions(ratio, res);
        expect(width % 2).toBe(0);
        expect(height % 2).toBe(0);
        expect(width).toBeGreaterThan(0);
        expect(height).toBeGreaterThan(0);
      }
    }
  });
});

describe("computeVideoLayout", () => {
  it("centers a 16:9 source cleanly inside a 16:9 canvas with padding", () => {
    const layout = computeVideoLayout(1920, 1080, 1280, 720, 10, 16, "none");

    expect(layout.titleBarRect).toBeNull();
    expect(layout.frameRect).toEqual(layout.videoRect);
    expect(layout.videoRect.width / layout.videoRect.height).toBeCloseTo(16 / 9, 5);
    expect(layout.frameRect.x).toBeCloseTo((1920 - layout.frameRect.width) / 2, 5);
    expect(layout.frameRect.y).toBeCloseTo((1080 - layout.frameRect.height) / 2, 5);
    expect(layout.borderRadius).toBeCloseTo(16, 5);
  });

  it("reserves terminal title bar height above the video rectangle", () => {
    const layout = computeVideoLayout(1920, 1080, 1280, 720, 8, 14, "terminal");

    expect(layout.titleBarRect).not.toBeNull();
    expect(layout.titleBarRect!.height).toBe(38);
    expect(layout.videoRect.y).toBeCloseTo(
      layout.frameRect.y + layout.titleBarRect!.height,
      5,
    );
    expect(layout.frameRect.height).toBeCloseTo(
      layout.videoRect.height + layout.titleBarRect!.height,
      5,
    );
    expect(layout.videoRect.width / layout.videoRect.height).toBeCloseTo(16 / 9, 5);
  });

  it("fits landscape source cleanly inside portrait 9:16 canvas without overflow", () => {
    const layout = computeVideoLayout(1080, 1920, 1920, 1080, 10, 16, "terminal");

    expect(layout.frameRect.x).toBeGreaterThanOrEqual(108 - 0.01);
    expect(layout.frameRect.x + layout.frameRect.width).toBeLessThanOrEqual(1080 - 108 + 0.01);
    expect(layout.videoRect.width / layout.videoRect.height).toBeCloseTo(16 / 9, 5);
  });
});

describe("computeCameraSourceRect", () => {
  it("returns the full source at scale 1", () => {
    expect(
      computeCameraSourceRect(1280, 720, { scale: 1, centerX: 0.5, centerY: 0.5 }),
    ).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
  });

  it("crops around center at 2x zoom", () => {
    const rect = computeCameraSourceRect(1280, 720, {
      scale: 2,
      centerX: 0.5,
      centerY: 0.5,
    });
    expect(rect).toEqual({ x: 320, y: 180, width: 640, height: 360 });
  });

  it("clamps viewport strictly inside source boundaries near corners", () => {
    const topLeft = computeCameraSourceRect(1280, 720, {
      scale: 2,
      centerX: 0.02,
      centerY: 0.05,
    });
    expect(topLeft.x).toBe(0);
    expect(topLeft.y).toBe(0);

    const bottomRight = computeCameraSourceRect(1280, 720, {
      scale: 2,
      centerX: 0.99,
      centerY: 0.95,
    });
    expect(bottomRight.x).toBe(640);
    expect(bottomRight.y).toBe(360);
    expect(bottomRight.x + bottomRight.width).toBe(1280);
    expect(bottomRight.y + bottomRight.height).toBe(720);
  });
});

describe("canvasPointToVideoNormalized and videoNormalizedToCanvasPoint", () => {
  it("roundtrips accurately both at 1x and zoomed camera states", () => {
    const layout = computeVideoLayout(1920, 1080, 1280, 720, 10, 12, "terminal");
    const zoomed = { scale: 2.2, centerX: 0.35, centerY: 0.6 };

    const targetNorm = { x: 0.41, y: 0.52 };
    const projected = videoNormalizedToCanvasPoint(
      targetNorm.x,
      targetNorm.y,
      layout,
      1280,
      720,
      zoomed,
    );
    expect(projected.visible).toBe(true);

    const recovered = canvasPointToVideoNormalized(
      projected.x,
      projected.y,
      layout,
      1280,
      720,
      zoomed,
    );
    expect(recovered.inside).toBe(true);
    expect(recovered.x).toBeCloseTo(targetNorm.x, 5);
    expect(recovered.y).toBeCloseTo(targetNorm.y, 5);
  });

  it("marks clicks outside the video frame as inside=false", () => {
    const layout = computeVideoLayout(1920, 1080, 1280, 720, 15, 12, "none");
    const hit = canvasPointToVideoNormalized(
      5,
      5,
      layout,
      1280,
      720,
      { scale: 1, centerX: 0.5, centerY: 0.5 },
    );

    expect(hit.inside).toBe(false);
    expect(hit.x).toBe(0);
    expect(hit.y).toBe(0);
  });
});
