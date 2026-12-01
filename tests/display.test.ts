import { describe, expect, it } from "vitest";
import { activeWordId, visibleWindows } from "@/lib/captions/display";

describe("visibleWindows", () => {
  it("leads by 60ms and holds without overlapping the next line", () => {
    const windows = visibleWindows([
      { startMs: 200, endMs: 800 },
      { startMs: 1220, endMs: 1800 },
    ]);

    expect(windows[0]).toEqual({ startMs: 140, endMs: 1050 });
    expect(windows[1]?.startMs).toBe(1160);
  });

  it("shortens the earlier hold when the lead would overlap", () => {
    const windows = visibleWindows([
      { startMs: 100, endMs: 200 },
      { startMs: 300, endMs: 500 },
    ]);

    expect(windows[0]).toEqual({ startMs: 40, endMs: 240 });
    expect(windows[1]?.startMs).toBe(240);
  });
});

describe("activeWordId", () => {
  const words = [
    { id: "a", startMs: 100, endMs: 200 },
    { id: "b", startMs: 400, endMs: 500 },
  ];

  it("returns null before the first word", () => {
    expect(activeWordId(words, 39, 500)).toBeNull();
  });

  it("keeps the previous word active through the gap", () => {
    expect(activeWordId(words, 250, 500)).toBe("a");
  });

  it("keeps the last word active until the line ends", () => {
    expect(activeWordId(words, 499, 500)).toBe("b");
    expect(activeWordId(words, 500, 500)).toBeNull();
  });

  it("gives a zero-length range to an earlier word with the same timestamp", () => {
    expect(
      activeWordId(
        [
          { id: "a", startMs: 100, endMs: 100 },
          { id: "b", startMs: 100, endMs: 200 },
        ],
        40,
        400,
      ),
    ).toBe("b");
  });
});
