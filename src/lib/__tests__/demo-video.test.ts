import { describe, expect, it, vi } from "vitest";
import {
  DEMO_SOURCE_HEIGHT,
  DEMO_SOURCE_WIDTH,
  renderSyntheticTerminalFrame,
} from "../demo-video";

function createTerminalSpyContext() {
  const texts: string[] = [];
  const scale = vi.fn();
  const fillRect = vi.fn();

  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    scale,
    fillRect,
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn((text: string) => {
      texts.push(text);
    }),
    measureText: vi.fn((text: string) => ({ width: text.length * 9 })),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
  } as unknown as CanvasRenderingContext2D;

  return { ctx, texts, scale, fillRect };
}

describe("synthetic terminal demo renderer", () => {
  it("scales drawing to target canvas dimensions and fills the full terminal canvas", () => {
    const { ctx, scale, fillRect } = createTerminalSpyContext();

    renderSyntheticTerminalFrame(ctx, 640, 360, 0);

    expect(scale).toHaveBeenCalledWith(640 / DEMO_SOURCE_WIDTH, 360 / DEMO_SOURCE_HEIGHT);
    expect(fillRect).toHaveBeenCalledWith(0, 0, DEMO_SOURCE_WIDTH, DEMO_SOURCE_HEIGHT);
  });

  it("reveals progressively more terminal lines as timestamp advances", () => {
    const early = createTerminalSpyContext();
    renderSyntheticTerminalFrame(early.ctx, DEMO_SOURCE_WIDTH, DEMO_SOURCE_HEIGHT, 0.5);

    const late = createTerminalSpyContext();
    renderSyntheticTerminalFrame(late.ctx, DEMO_SOURCE_WIDTH, DEMO_SOURCE_HEIGHT, 9.5);

    expect(late.texts.length).toBeGreaterThan(early.texts.length);
    expect(late.texts.some((t) => t.includes("READY TO EXPORT"))).toBe(true);
    expect(early.texts.some((t) => t.includes("READY TO EXPORT"))).toBe(false);
  });

  it("wraps negative and overflowing timestamps cleanly without throwing", () => {
    const neg = createTerminalSpyContext();
    const wrapped = createTerminalSpyContext();

    renderSyntheticTerminalFrame(neg.ctx, DEMO_SOURCE_WIDTH, DEMO_SOURCE_HEIGHT, -2);
    renderSyntheticTerminalFrame(wrapped.ctx, DEMO_SOURCE_WIDTH, DEMO_SOURCE_HEIGHT, 8);

    expect(neg.texts).toEqual(wrapped.texts);
  });
});
