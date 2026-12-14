import { describe, expect, it, vi } from "vitest";
import { computeCameraSourceRect } from "../aspect";
import { renderCompositeFrame } from "../compositor";
import { createDefaultProjectState, type CameraState } from "../types";

function createSpyContext() {
  const calls = {
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn(),
    stroke: vi.fn(),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  };

  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    clearRect: vi.fn(),
    fillRect: calls.fillRect,
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: calls.stroke,
    fillText: calls.fillText,
    drawImage: calls.drawImage,
    createLinearGradient: calls.createLinearGradient,
    createRadialGradient: calls.createRadialGradient,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    shadowColor: "",
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    imageSmoothingEnabled: true,
    imageSmoothingQuality: "high",
  } as unknown as CanvasRenderingContext2D;

  return { ctx, calls };
}

describe("Canvas 2D compositor", () => {
  const source = {} as CanvasImageSource;
  const baseCamera: CameraState = {
    scale: 1,
    centerX: 0.5,
    centerY: 0.5,
    activeKeyframeId: null,
  };

  it("renders zoomed video crop within source bounds and draws terminal title bar", () => {
    const { ctx, calls } = createSpyContext();
    const state = createDefaultProjectState(10);
    state.scene.frameStyle = "terminal";
    state.scene.windowTitle = "demo — bash";

    const zoomedCamera: CameraState = {
      scale: 2.2,
      centerX: 0.95,
      centerY: 0.05,
      activeKeyframeId: "z1",
    };

    const layout = renderCompositeFrame({
      ctx,
      width: 1920,
      height: 1080,
      source,
      sourceWidth: 1280,
      sourceHeight: 720,
      scene: state.scene,
      camera: zoomedCamera,
    });

    expect(layout.titleBarRect).not.toBeNull();
    expect(calls.fillText).toHaveBeenCalledWith(
      "demo — bash",
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
    );

    const expectedCrop = computeCameraSourceRect(1280, 720, zoomedCamera);
    expect(expectedCrop.x).toBeGreaterThanOrEqual(0);
    expect(expectedCrop.y).toBeGreaterThanOrEqual(0);
    expect(expectedCrop.x + expectedCrop.width).toBeLessThanOrEqual(1280.001);
    expect(expectedCrop.y + expectedCrop.height).toBeLessThanOrEqual(720.001);

    expect(calls.drawImage).toHaveBeenCalledWith(
      source,
      expectedCrop.x,
      expectedCrop.y,
      expectedCrop.width,
      expectedCrop.height,
      layout.videoRect.x,
      layout.videoRect.y,
      layout.videoRect.width,
      layout.videoRect.height,
    );
  });

  it("draws loaded background image in cover mode and degrades to gradient when image is null", () => {
    const state = createDefaultProjectState(10);
    state.scene.background.kind = "image";

    // Case 1: loaded image draws background via drawImage (no linear gradient needed)
    const loaded = createSpyContext();
    const fakeImg = {
      complete: true,
      naturalWidth: 800,
      naturalHeight: 400,
    } as HTMLImageElement;

    renderCompositeFrame({
      ctx: loaded.ctx,
      width: 1280,
      height: 720,
      source,
      sourceWidth: 1280,
      sourceHeight: 720,
      scene: state.scene,
      camera: baseCamera,
      backgroundImage: fakeImg,
    });

    expect(loaded.calls.createLinearGradient).not.toHaveBeenCalled();
    expect(loaded.calls.drawImage).toHaveBeenNthCalledWith(
      1,
      fakeImg,
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
    );

    // Case 2: missing image with kind === "image" falls back cleanly to gradient backdrop
    const degraded = createSpyContext();
    renderCompositeFrame({
      ctx: degraded.ctx,
      width: 1280,
      height: 720,
      source,
      sourceWidth: 1280,
      sourceHeight: 720,
      scene: state.scene,
      camera: baseCamera,
      backgroundImage: null,
    });

    expect(degraded.calls.createLinearGradient).toHaveBeenCalledTimes(1);
    expect(degraded.calls.drawImage).toHaveBeenCalledTimes(1);
  });

  it("supports solid background, frameless layout, and target reticle overlay", () => {
    const { ctx, calls } = createSpyContext();
    const state = createDefaultProjectState(10);
    state.scene.background.kind = "solid";
    state.scene.background.solidColor = "#20252b";
    state.scene.frameStyle = "none";
    state.scene.shadow = 0;

    const layout = renderCompositeFrame({
      ctx,
      width: 1080,
      height: 1080,
      source,
      sourceWidth: 1280,
      sourceHeight: 720,
      scene: state.scene,
      camera: baseCamera,
      overlayTarget: { centerX: 0.5, centerY: 0.5, active: true },
    });

    expect(layout.titleBarRect).toBeNull();
    expect(calls.createLinearGradient).not.toHaveBeenCalled();
    // Reticle draws circle + crosshairs via stroke()
    expect(calls.stroke).toHaveBeenCalledTimes(2);
  });
});
