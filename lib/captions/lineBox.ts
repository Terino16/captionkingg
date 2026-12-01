/**
 * Line heights below 1 crop the em box, so descenders (g, y, p) get sliced
 * off inside a flex row. Keep the template's tighter value when it is already
 * tall enough, and never paint shorter than this.
 */
export const MIN_PAINTED_LINE_HEIGHT = 1.2;

export function paintedLineHeight(lineHeight: number): number {
  if (!Number.isFinite(lineHeight) || lineHeight <= 0) {
    return MIN_PAINTED_LINE_HEIGHT;
  }
  return Math.max(lineHeight, MIN_PAINTED_LINE_HEIGHT);
}
