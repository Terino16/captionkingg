import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseGoogleFontCss } from "@/lib/fonts/googleCss";
import { loadFontByFamily, loadFontById, resetFontLoadStateForTests } from "@/lib/fonts/loadFont";

const { loadFontMock } = vi.hoisted(() => ({
  loadFontMock: vi.fn(
    (
      style: string,
      options: { weights: string[]; subsets: string[] },
    ): { fontFamily: string; waitUntilDone: () => Promise<void> } => ({
      fontFamily: style.length > 0 ? "Inter" : "Inter",
      waitUntilDone: () => Promise.resolve(options.subsets).then(() => undefined),
    }),
  ),
}));

vi.mock("@remotion/google-fonts", () => ({
  getAvailableFonts: () => [
    {
      fontFamily: "Inter",
      importName: "Inter",
      load: () => Promise.resolve({ loadFont: loadFontMock }),
    },
    {
      fontFamily: "Noto Sans Devanagari",
      importName: "NotoSansDevanagari",
      load: () => Promise.resolve({ loadFont: loadFontMock }),
    },
  ],
}));

describe("Google font loading", () => {
  beforeEach(() => {
    loadFontMock.mockClear();
    resetFontLoadStateForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls loadFont with explicit weights and latin subsets, never with empty options", async () => {
    await loadFontById("google-inter", "browser");

    expect(loadFontMock.mock.calls.length).toBeGreaterThan(0);
    const weights = loadFontMock.mock.calls.map((call) => call[1]?.weights?.[0]).sort();
    expect(weights).toEqual(["400", "700"]);
    for (const call of loadFontMock.mock.calls) {
      expect(call[0]).toBe("normal");
      expect(call[1]).toEqual({
        weights: call[1]?.weights,
        subsets: ["latin"],
      });
      expect(call[1]?.weights?.length).toBeGreaterThan(0);
      expect(call[1]?.subsets?.length).toBeGreaterThan(0);
      expect(call[1]).not.toHaveProperty("ignoreTooManyRequestsWarning");
    }
  });

  it("does not load the same family, weight, and style twice", async () => {
    const first = loadFontById("google-inter", "browser", { weights: ["700"] });
    const second = loadFontById("google-inter", "browser", { weights: ["700"] });
    await Promise.all([first, second]);
    expect(loadFontMock).toHaveBeenCalledTimes(1);
    expect(loadFontMock).toHaveBeenCalledWith("normal", {
      weights: ["700"],
      subsets: ["latin"],
    });

    await loadFontByFamily("Inter", "browser", { weights: [700] });
    expect(loadFontMock).toHaveBeenCalledTimes(1);
  });

  it("loads italic only when a template asks for it", async () => {
    await loadFontByFamily("Inter", "browser", { weights: ["400"], italic: true });
    const styles = loadFontMock.mock.calls.map((call) => call[0]).sort();
    expect(styles).toEqual(["italic", "normal"]);
    for (const call of loadFontMock.mock.calls) {
      expect(call[1]).toEqual({ weights: ["400"], subsets: ["latin"] });
    }
  });

  it("uses the hosted woff2 and does not call Google when the file loads", async () => {
    const sources: string[] = [];
    class FakeFontFace {
      constructor(family: string, source: string) {
        if (family.length === 0) {
          throw new Error("missing font family");
        }
        sources.push(source);
      }
      load() {
        return Promise.resolve(this);
      }
    }
    vi.stubGlobal("FontFace", FakeFontFace);
    vi.stubGlobal("document", { fonts: { add: () => undefined } });

    await loadFontById("google-inter", "browser", { weights: ["700"] });

    expect(loadFontMock).not.toHaveBeenCalled();
    expect(sources).toEqual([
      'url("/fonts/google-inter/inter-latin-normal-700.woff2") format("woff2")',
    ]);
  });
});

describe("Google CSS parser", () => {
  it("keeps latin and devanagari faces and drops other subsets", () => {
    const css = `
      /* vietnamese */
      @font-face {
        font-family: 'Inter';
        font-style: normal;
        font-weight: 700;
        src: url(https://fonts.gstatic.com/s/inter/vietnamese.woff2) format('woff2');
      }
      /* latin */
      @font-face {
        font-family: 'Inter';
        font-style: normal;
        font-weight: 700;
        src: url(https://fonts.gstatic.com/s/inter/latin.woff2) format('woff2');
      }
      /* devanagari */
      @font-face {
        font-family: 'Noto Sans Devanagari';
        font-style: italic;
        font-weight: 700;
        src: url(https://fonts.gstatic.com/s/notosansdevanagari/deva.woff2) format('woff2');
      }
    `;
    const faces = parseGoogleFontCss(css);
    expect(faces).toEqual([
      {
        subset: "vietnamese",
        style: "normal",
        weight: "700",
        url: "https://fonts.gstatic.com/s/inter/vietnamese.woff2",
      },
      {
        subset: "latin",
        style: "normal",
        weight: "700",
        url: "https://fonts.gstatic.com/s/inter/latin.woff2",
      },
      {
        subset: "devanagari",
        style: "italic",
        weight: "700",
        url: "https://fonts.gstatic.com/s/notosansdevanagari/deva.woff2",
      },
    ]);
  });
});
