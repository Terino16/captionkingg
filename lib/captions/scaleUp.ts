import { interpolate, spring } from "remotion";

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

export type ScaleUpSpringConfig = {
  damping: number;
  stiffness: number;
  mass: number;
};

export type ScaleUpResult = {
  opacity: number;
  scale: number;
};

/**
 * Deterministic frame-driven scaleUp entrance using Remotion's spring() and interpolate().
 * - Smooth preset (high damping >= 100): settles smoothly to 1.0 with zero overshoot.
 * - Pop preset (low damping, e.g. 12): overshoots slightly (~1.06) then settles to 1.0.
 */
export function computeScaleUpEntrance(input: {
  localFrame: number;
  fps: number;
  fromScale: number;
  springConfig?: ScaleUpSpringConfig;
  opacityFrames: number;
  durationFrames?: number;
}): ScaleUpResult {
  if (input.localFrame < 0) {
    return {
      opacity: 0,
      scale: input.fromScale,
    };
  }

  const config = input.springConfig ?? {
    damping: 200,
    stiffness: 300,
    mass: 1,
  };
  const isOverdamped = config.damping >= 100;

  const progress = spring({
    frame: input.localFrame,
    fps: input.fps,
    config,
    ...(isOverdamped && input.durationFrames
      ? { durationInFrames: input.durationFrames }
      : {}),
  });

  const rawScale = input.fromScale + (1 - input.fromScale) * progress;
  const scale = isOverdamped
    ? input.fromScale <= 1
      ? Math.min(1, rawScale)
      : Math.max(1, rawScale)
    : rawScale;
  const opacity = interpolate(
    input.localFrame,
    [0, Math.max(1, input.opacityFrames)],
    [0, 1],
    clamp,
  );

  return { opacity, scale };
}

/**
 * Deterministic fadeShrink exit over the last 3 frames:
 * opacity 1 -> 0 and scale 1 -> 0.96.
 */
export function computeFadeShrinkExit(input: {
  frame: number;
  lineStartFrame: number;
  lineEndFrame: number;
  exitFrames?: number;
}): ScaleUpResult {
  const exitFrames = Math.max(1, input.exitFrames ?? 3);
  const exitStart = Math.min(
    input.lineEndFrame - 1,
    Math.max(input.lineStartFrame, input.lineEndFrame - exitFrames),
  );
  const exitEnd = Math.max(exitStart + 1, input.lineEndFrame);
  const opacity = interpolate(input.frame, [exitStart, exitEnd], [1, 0], clamp);
  const scale = interpolate(input.frame, [exitStart, exitEnd], [1, 0.96], clamp);
  return { opacity, scale };
}
