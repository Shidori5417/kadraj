import type { CameraState, TrimRange, ZoomKeyframe } from "./types";

export interface Spring1DState {
  value: number;
  velocity: number;
}

export interface CameraEvaluationOptions {
  /**
   * Natural angular frequency (rad/s) for the critically-damped spring.
   * Higher values settle faster. Default 9.5 settles >99% within ~0.7s.
   */
  angularFrequency?: number;
  /**
   * Lead time in seconds before a keyframe ends to start returning to rest,
   * so zoom-out visually aligns with the keyframe bar's end edge.
   */
  releaseLeadSeconds?: number;
}

export const DEFAULT_ANGULAR_FREQUENCY = 9.5;
export const DEFAULT_RELEASE_LEAD_SECONDS = 0.55;
export const MIN_ZOOM_SCALE = 1;
export const MAX_ZOOM_SCALE = 3.5;
export const MIN_KEYFRAME_DURATION = 0.4;
export const MIN_TRIM_DURATION = 0.25;

/**
 * Exact analytical solution for a 1D critically-damped spring moving from
 * (value, velocity) toward `target` over elapsed time `dt` >= 0.
 *
 * Differential equation: x'' + 2*w*x' + w^2*(x - target) = 0
 * Solution: d(t) = (d0 + (v0 + w*d0)*t) * exp(-w*t), where d = x - target.
 */
export function integrateCriticallyDampedSpring(
  state: Spring1DState,
  target: number,
  dt: number,
  angularFrequency = DEFAULT_ANGULAR_FREQUENCY,
): Spring1DState {
  if (dt <= 0 || angularFrequency <= 0) {
    return { value: state.value, velocity: state.velocity };
  }

  const w = angularFrequency;
  const d0 = state.value - target;
  const v0 = state.velocity;

  const exp = Math.exp(-w * dt);
  const c2 = v0 + w * d0;

  const d = (d0 + c2 * dt) * exp;
  const v = (c2 - w * (d0 + c2 * dt)) * exp;

  return {
    value: target + d,
    velocity: v,
  };
}

/**
 * Normalized critically-damped step easing on progress u in [0, 1].
 * Guarantees f(0) = 0, f(1) = 1, monotonic increase, and zero overshoot.
 */
export function criticallyDampedEase(progress: number, stiffness = 7.5): number {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;

  const w = Math.max(0.5, stiffness);
  const raw = 1 - (1 + w * progress) * Math.exp(-w * progress);
  const norm = 1 - (1 + w) * Math.exp(-w);

  return Math.min(1, Math.max(0, raw / norm));
}

/**
 * Returns keyframes sorted deterministically by start time, then id.
 */
export function sortKeyframes(keyframes: readonly ZoomKeyframe[]): ZoomKeyframe[] {
  return [...keyframes].sort((a, b) => {
    if (a.time !== b.time) return a.time - b.time;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Clamps a zoom keyframe so all numeric fields stay within valid video bounds.
 */
export function clampZoomKeyframe(
  keyframe: ZoomKeyframe,
  videoDuration: number,
): ZoomKeyframe {
  const safeDuration = Math.max(MIN_KEYFRAME_DURATION, videoDuration);
  const time = Math.min(
    Math.max(0, safeDuration - MIN_KEYFRAME_DURATION),
    Math.max(0, Number.isFinite(keyframe.time) ? keyframe.time : 0),
  );
  const maxDur = Math.max(MIN_KEYFRAME_DURATION, safeDuration - time);
  const duration = Math.min(
    maxDur,
    Math.max(
      MIN_KEYFRAME_DURATION,
      Number.isFinite(keyframe.duration) ? keyframe.duration : 2.5,
    ),
  );
  const scale = Math.min(
    MAX_ZOOM_SCALE,
    Math.max(
      MIN_ZOOM_SCALE,
      Number.isFinite(keyframe.scale) ? keyframe.scale : 1.75,
    ),
  );
  const centerX = Math.min(
    1,
    Math.max(0, Number.isFinite(keyframe.centerX) ? keyframe.centerX : 0.5),
  );
  const centerY = Math.min(
    1,
    Math.max(0, Number.isFinite(keyframe.centerY) ? keyframe.centerY : 0.5),
  );

  return {
    id: keyframe.id,
    time,
    duration,
    scale,
    centerX,
    centerY,
  };
}

/**
 * Clamps a trim range within [0, videoDuration] while preserving minimum clip duration.
 */
export function clampTrimRange(trim: TrimRange, videoDuration: number): TrimRange {
  const safeDuration = Math.max(0, Number.isFinite(videoDuration) ? videoDuration : 0);
  if (safeDuration <= 0) {
    return { start: 0, end: 0 };
  }

  const minGap = Math.min(MIN_TRIM_DURATION, safeDuration);
  const rawStart = Number.isFinite(trim.start) ? trim.start : 0;
  const rawEnd = Number.isFinite(trim.end) ? trim.end : safeDuration;

  let start = Math.min(Math.max(0, rawStart), Math.max(0, safeDuration - minGap));
  const end = Math.min(safeDuration, Math.max(start + minGap, rawEnd));

  if (end - start < minGap) {
    start = Math.max(0, end - minGap);
  }

  return { start, end };
}

interface TargetSegment {
  startTime: number;
  scale: number;
  centerX: number;
  centerY: number;
  keyframeId: string | null;
}

const REST_TARGET = {
  scale: 1,
  centerX: 0.5,
  centerY: 0.5,
  keyframeId: null,
} as const;

/**
 * Builds the piecewise-constant camera target schedule from keyframes.
 * Each keyframe activates at `kf.time` and releases at `kf.time + kf.duration - lead`
 * so the critically-damped zoom-out finishes near the end of the timeline block.
 * Overlapping keyframes seamlessly hand off camera targets without dipping to 1.0x.
 */
function buildTargetSchedule(
  keyframes: readonly ZoomKeyframe[],
  releaseLeadSeconds: number,
): TargetSegment[] {
  const sorted = sortKeyframes(keyframes);
  if (sorted.length === 0) {
    return [{ startTime: 0, ...REST_TARGET }];
  }

  interface ActiveSpan {
    id: string;
    start: number;
    release: number;
    scale: number;
    centerX: number;
    centerY: number;
    order: number;
  }

  const spans: ActiveSpan[] = sorted.map((kf, order) => {
    const start = Math.max(0, kf.time);
    const dur = Math.max(MIN_KEYFRAME_DURATION, kf.duration);
    const effectiveLead = Math.min(releaseLeadSeconds, dur * 0.35);
    const release = Math.max(start + 0.1, start + dur - effectiveLead);

    return {
      id: kf.id,
      start,
      release,
      scale: Math.min(MAX_ZOOM_SCALE, Math.max(MIN_ZOOM_SCALE, kf.scale)),
      centerX: Math.min(1, Math.max(0, kf.centerX)),
      centerY: Math.min(1, Math.max(0, kf.centerY)),
      order,
    };
  });

  const timePoints = new Set<number>([0]);
  for (const span of spans) {
    timePoints.add(span.start);
    timePoints.add(span.release);
  }

  const orderedTimes = [...timePoints].sort((a, b) => a - b);
  const segments: TargetSegment[] = [];

  for (const t of orderedTimes) {
    // Most recently started span active at instant t wins.
    let winner: ActiveSpan | null = null;
    for (const span of spans) {
      if (span.start <= t && t < span.release) {
        if (!winner || span.start > winner.start || (span.start === winner.start && span.order > winner.order)) {
          winner = span;
        }
      }
    }

    const nextSeg: TargetSegment = winner
      ? {
          startTime: t,
          scale: winner.scale,
          centerX: winner.centerX,
          centerY: winner.centerY,
          keyframeId: winner.id,
        }
      : {
          startTime: t,
          ...REST_TARGET,
        };

    const prev = segments[segments.length - 1];
    if (
      prev &&
      prev.scale === nextSeg.scale &&
      prev.centerX === nextSeg.centerX &&
      prev.centerY === nextSeg.centerY &&
      prev.keyframeId === nextSeg.keyframeId
    ) {
      continue;
    }

    segments.push(nextSeg);
  }

  return segments;
}

/**
 * Evaluates the exact critically-damped camera state at any arbitrary timestamp `timeSec`.
 * Deterministic and O(K) over keyframes, suitable for both random-access scrubbing
 * and frame-accurate video export.
 */
export function evaluateCameraAtTime(
  keyframes: readonly ZoomKeyframe[],
  timeSec: number,
  options?: CameraEvaluationOptions,
): CameraState {
  if (keyframes.length === 0 || !Number.isFinite(timeSec) || timeSec <= 0) {
    return {
      scale: 1,
      centerX: 0.5,
      centerY: 0.5,
      activeKeyframeId: null,
    };
  }

  const w = options?.angularFrequency ?? DEFAULT_ANGULAR_FREQUENCY;
  const lead = options?.releaseLeadSeconds ?? DEFAULT_RELEASE_LEAD_SECONDS;
  const schedule = buildTargetSchedule(keyframes, lead);

  let scaleState: Spring1DState = { value: 1, velocity: 0 };
  let xState: Spring1DState = { value: 0.5, velocity: 0 };
  let yState: Spring1DState = { value: 0.5, velocity: 0 };

  let currentTime = 0;
  let activeKeyframeId: string | null = null;

  for (let i = 0; i < schedule.length; i++) {
    const seg = schedule[i]!;
    const nextSeg = schedule[i + 1];

    if (seg.startTime >= timeSec) {
      break;
    }

    const segEnd = nextSeg ? Math.min(nextSeg.startTime, timeSec) : timeSec;
    const dt = Math.max(0, segEnd - Math.max(currentTime, seg.startTime));

    if (dt > 0) {
      scaleState = integrateCriticallyDampedSpring(scaleState, seg.scale, dt, w);
      xState = integrateCriticallyDampedSpring(xState, seg.centerX, dt, w);
      yState = integrateCriticallyDampedSpring(yState, seg.centerY, dt, w);
      currentTime = segEnd;
    }

    activeKeyframeId = seg.keyframeId;

    if (segEnd >= timeSec) {
      break;
    }
  }

  // Also report keyframe as active if playhead is visually within its timeline block
  if (activeKeyframeId === null) {
    const sorted = sortKeyframes(keyframes);
    for (let i = sorted.length - 1; i >= 0; i--) {
      const kf = sorted[i]!;
      if (timeSec >= kf.time && timeSec <= kf.time + kf.duration) {
        activeKeyframeId = kf.id;
        break;
      }
    }
  }

  const clampedScale = Math.min(
    MAX_ZOOM_SCALE,
    Math.max(MIN_ZOOM_SCALE, Math.abs(scaleState.value - 1) < 1e-4 ? 1 : scaleState.value),
  );
  const clampedX = Math.min(1, Math.max(0, xState.value));
  const clampedY = Math.min(1, Math.max(0, yState.value));

  return {
    scale: clampedScale,
    centerX: clampedX,
    centerY: clampedY,
    activeKeyframeId,
  };
}

/**
 * Formats seconds as MM:SS.d (e.g., 01:04.5).
 */
export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);

  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}
