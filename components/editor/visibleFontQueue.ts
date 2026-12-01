import { loadFontByFamily, loadFontById, type FontLoadOptions } from "@/lib/fonts/loadFont";

type Job = {
  key: string;
  run: () => Promise<void>;
  onDone: () => void;
};

/**
 * Loads fonts for rows that are on screen. At most `limit` loads run at once.
 * Nothing is fetched until enqueue or prioritize is called.
 */
export class VisibleFontQueue {
  private active = 0;
  private readonly activeKeys = new Set<string>();
  private queue: Job[] = [];
  private readonly queued = new Set<string>();
  private readonly done = new Set<string>();
  private readonly waiters = new Map<string, Array<() => void>>();

  constructor(private readonly limit: number) {}

  enqueue(key: string, run: () => Promise<void>, onDone: () => void) {
    if (this.done.has(key)) {
      onDone();
      return;
    }
    if (this.activeKeys.has(key)) {
      const waiting = this.waiters.get(key) ?? [];
      waiting.push(onDone);
      this.waiters.set(key, waiting);
      return;
    }
    if (this.queued.has(key)) {
      return;
    }
    this.queued.add(key);
    this.queue.push({ key, run, onDone });
    this.pump();
  }

  prioritize(key: string, run: () => Promise<void>) {
    if (this.done.has(key) || this.activeKeys.has(key)) {
      return;
    }
    const existing = this.queue.find((job) => job.key === key);
    this.queue = this.queue.filter((job) => job.key !== key);
    this.queued.add(key);
    this.queue.unshift(existing ?? { key, run, onDone: () => undefined });
    this.pump();
  }

  private pump() {
    while (this.active < this.limit && this.queue.length > 0) {
      const next = this.queue.shift();
      if (!next) {
        return;
      }
      this.queued.delete(next.key);
      this.active += 1;
      this.activeKeys.add(next.key);
      next
        .run()
        .catch(() => undefined)
        .finally(() => {
          this.active -= 1;
          this.activeKeys.delete(next.key);
          this.done.add(next.key);
          next.onDone();
          const extra = this.waiters.get(next.key) ?? [];
          this.waiters.delete(next.key);
          for (const notify of extra) {
            notify();
          }
          this.pump();
        });
    }
  }
}

export function previewFontLoad(fontId: string): () => Promise<void> {
  return () => loadFontById(fontId, "browser", { weights: ["400"] });
}

export function templateFontLoad(
  family: string,
  weights: readonly string[],
  options?: FontLoadOptions,
): () => Promise<void> {
  return () =>
    loadFontByFamily(family, "browser", {
      weights,
      italic: options?.italic,
    });
}
