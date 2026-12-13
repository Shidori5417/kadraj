import { describe, expect, it } from "vitest";
import {
  clampTrimRange,
  clampZoomKeyframe,
  criticallyDampedEase,
  evaluateCameraAtTime,
  formatTimecode,
  integrateCriticallyDampedSpring,
  sortKeyframes,
} from "../camera";
import type { ZoomKeyframe } from "../types";

describe("criticallyDampedEase", () => {
  it("maps boundaries cleanly and increases monotonically without overshoot", () => {
    expect(criticallyDampedEase(-0.5)).toBe(0);
    expect(criticallyDampedEase(0)).toBe(0);
    expect(criticallyDampedEase(1)).toBe(1);
    expect(criticallyDampedEase(1.5)).toBe(1);

    let prev = 0;
    for (let i = 1; i <= 50; i++) {
      const val = criticallyDampedEase(i / 50);
      expect(val).toBeGreaterThanOrEqual(prev);
      expect(val).toBeLessThanOrEqual(1);
      prev = val;
    }
  });
});

describe("integrateCriticallyDampedSpring", () => {
  it("converges smoothly toward target without overshoot from zero velocity", () => {
    let state = { value: 1, velocity: 0 };
    const target = 2.2;

    for (let i = 0; i < 120; i++) {
      state = integrateCriticallyDampedSpring(state, target, 1 / 60, 9.5);
      expect(state.value).toBeGreaterThanOrEqual(1);
      expect(state.value).toBeLessThanOrEqual(target + 1e-9);
    }

    expect(state.value).toBeCloseTo(target, 4);
    expect(Math.abs(state.velocity)).toBeLessThan(1e-3);
  });

  it("satisfies exact analytical time-composition invariance", () => {
    const start = { value: 1, velocity: 0.35 };
    const singleStep = integrateCriticallyDampedSpring(start, 2.0, 0.75, 8.0);

    const mid = integrateCriticallyDampedSpring(start, 2.0, 0.3, 8.0);
    const twoStep = integrateCriticallyDampedSpring(mid, 2.0, 0.45, 8.0);

    expect(twoStep.value).toBeCloseTo(singleStep.value, 10);
    expect(twoStep.velocity).toBeCloseTo(singleStep.velocity, 10);
  });
});

describe("evaluateCameraAtTime", () => {
  const kf1: ZoomKeyframe = {
    id: "z1",
    time: 2.0,
    duration: 3.0,
    scale: 2.0,
    centerX: 0.25,
    centerY: 0.3,
  };

  it("returns rest state when there are no keyframes", () => {
    expect(evaluateCameraAtTime([], 3.5)).toEqual({
      scale: 1,
      centerX: 0.5,
      centerY: 0.5,
      activeKeyframeId: null,
    });
  });

  it("stays at rest before keyframe starts, zooms in during keyframe, and returns afterward", () => {
    const before = evaluateCameraAtTime([kf1], 1.9);
    expect(before.scale).toBe(1);
    expect(before.centerX).toBe(0.5);
    expect(before.centerY).toBe(0.5);

    const entering = evaluateCameraAtTime([kf1], 2.25);
    expect(entering.scale).toBeGreaterThan(1.2);
    expect(entering.scale).toBeLessThan(2.0);
    expect(entering.activeKeyframeId).toBe("z1");

    const holding = evaluateCameraAtTime([kf1], 3.8);
    expect(holding.scale).toBeCloseTo(2.0, 2);
    expect(holding.centerX).toBeCloseTo(0.25, 2);
    expect(holding.centerY).toBeCloseTo(0.3, 2);

    const settledAfter = evaluateCameraAtTime([kf1], 6.0);
    expect(settledAfter.scale).toBeCloseTo(1.0, 2);
    expect(settledAfter.centerX).toBeCloseTo(0.5, 2);
    expect(settledAfter.centerY).toBeCloseTo(0.5, 2);
    expect(settledAfter.activeKeyframeId).toBeNull();
  });

  it("glides directly between overlapping keyframes without dropping to 1x", () => {
    const kfA: ZoomKeyframe = {
      id: "a",
      time: 1.0,
      duration: 3.0,
      scale: 2.0,
      centerX: 0.2,
      centerY: 0.2,
    };
    const kfB: ZoomKeyframe = {
      id: "b",
      time: 3.0,
      duration: 3.0,
      scale: 2.4,
      centerX: 0.8,
      centerY: 0.75,
    };

    const handoff = evaluateCameraAtTime([kfB, kfA], 3.3);
    expect(handoff.scale).toBeGreaterThan(1.9);
    expect(handoff.centerX).toBeGreaterThan(0.2);
    expect(handoff.centerX).toBeLessThan(0.8);
    expect(handoff.activeKeyframeId).toBe("b");

    const onB = evaluateCameraAtTime([kfB, kfA], 4.8);
    expect(onB.scale).toBeCloseTo(2.4, 2);
    expect(onB.centerX).toBeCloseTo(0.8, 2);
    expect(onB.centerY).toBeCloseTo(0.75, 2);
  });

  it("is deterministic under arbitrary scrubbing order", () => {
    const a = evaluateCameraAtTime([kf1], 2.75);
    evaluateCameraAtTime([kf1], 8.2);
    evaluateCameraAtTime([kf1], 0.1);
    const b = evaluateCameraAtTime([kf1], 2.75);
    expect(b).toEqual(a);
  });
});

describe("keyframe and trim clamping helpers", () => {
  it("sorts keyframes by time then id", () => {
    const sorted = sortKeyframes([
      { id: "b", time: 2, duration: 1, scale: 1.5, centerX: 0.5, centerY: 0.5 },
      { id: "c", time: 1, duration: 1, scale: 1.5, centerX: 0.5, centerY: 0.5 },
      { id: "a", time: 2, duration: 1, scale: 1.5, centerX: 0.5, centerY: 0.5 },
    ]);
    expect(sorted.map((k) => k.id)).toEqual(["c", "a", "b"]);
  });

  it("clamps zoom keyframe fields within valid bounds", () => {
    const clamped = clampZoomKeyframe(
      {
        id: "x",
        time: -2,
        duration: 99,
        scale: 9,
        centerX: -1,
        centerY: 4,
      },
      10,
    );
    expect(clamped).toEqual({
      id: "x",
      time: 0,
      duration: 10,
      scale: 3.5,
      centerX: 0,
      centerY: 1,
    });
  });

  it("clamps trim range while keeping minimum clip duration", () => {
    expect(clampTrimRange({ start: -5, end: 50 }, 10)).toEqual({ start: 0, end: 10 });
    expect(clampTrimRange({ start: 8, end: 8 }, 10)).toEqual({ start: 8, end: 8.25 });
    expect(clampTrimRange({ start: 9.9, end: 10 }, 10)).toEqual({ start: 9.75, end: 10 });
  });

  it("formats timecodes cleanly", () => {
    expect(formatTimecode(0)).toBe("00:00.0");
    expect(formatTimecode(64.56)).toBe("01:04.5");
    expect(formatTimecode(-3)).toBe("00:00.0");
  });
});
