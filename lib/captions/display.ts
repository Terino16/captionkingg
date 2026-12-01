export const LEAD_MS = 60;
export const MAX_HOLD_MS = 250;

export type TimedLine = {
  startMs: number;
  endMs: number;
};

export type VisibleWindow = {
  startMs: number;
  endMs: number;
};

export type TimedWord = {
  id: string;
  startMs: number;
  endMs: number;
};

export type DisplayTimingOptions = {
  leadMs?: number;
  maxHoldMs?: number;
};

export function visibleWindows(
  lines: readonly TimedLine[],
  options?: DisplayTimingOptions,
): VisibleWindow[] {
  const leadMs = options?.leadMs ?? LEAD_MS;
  const maxHoldMs = options?.maxHoldMs ?? MAX_HOLD_MS;

  return lines.map((line, index) => {
    const next = lines[index + 1];
    const gapToNext = next
      ? Math.max(0, next.startMs - line.endMs)
      : maxHoldMs;
    const holdMs = Math.min(maxHoldMs, gapToNext);
    const rawStart = line.startMs - leadMs;
    let endMs = line.endMs + holdMs;
    if (next) {
      const nextVisibleStart = next.startMs - leadMs;
      if (endMs > nextVisibleStart) {
        endMs = nextVisibleStart;
      }
    }
    const startMs = Math.max(0, rawStart);
    return {
      startMs,
      endMs: Math.max(startMs, endMs),
    };
  });
}

export function activeWordId(
  words: readonly TimedWord[],
  timeMs: number,
  lineEndMs: number,
  options?: Pick<DisplayTimingOptions, "leadMs">,
): string | null {
  const leadMs = options?.leadMs ?? LEAD_MS;
  if (words.length === 0 || timeMs >= lineEndMs) {
    return null;
  }

  let low = 0;
  let high = words.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const word = words[mid];
    if (!word) {
      break;
    }
    if (word.startMs - leadMs <= timeMs) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  if (found < 0) {
    return null;
  }

  const word = words[found];
  const next = words[found + 1];
  if (!word) {
    return null;
  }
  const activeUntil = next ? next.startMs - leadMs : lineEndMs;
  if (timeMs < activeUntil) {
    return word.id;
  }
  return null;
}
