export const FALLBACK_FPS = 30;

export function fpsFromMediaTimes(times: readonly number[]): number | null {
  if (times.length < 2) {
    return null;
  }
  const deltas: number[] = [];
  for (let index = 1; index < times.length; index += 1) {
    const current = times[index];
    const previous = times[index - 1];
    if (current === undefined || previous === undefined) {
      continue;
    }
    const delta = current - previous;
    if (delta > 0.001 && delta < 0.1) {
      deltas.push(delta);
    }
  }
  if (deltas.length === 0) {
    return null;
  }
  const average = deltas.reduce((sum, value) => sum + value, 0) / deltas.length;
  const fps = Math.round(1 / average);
  if (!Number.isInteger(fps) || fps < 24 || fps > 60) {
    return null;
  }
  return fps;
}
