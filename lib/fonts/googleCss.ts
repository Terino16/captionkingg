export type GoogleCssFace = {
  subset: string;
  style: "normal" | "italic";
  weight: string;
  url: string;
};

/**
 * Reads the CSS from the Google Fonts CSS API. Each face is preceded by a
 * subset comment such as "latin" or "devanagari". The woff2 URLs are kept
 * as returned so the files can be saved unmodified.
 */
export function parseGoogleFontCss(css: string): GoogleCssFace[] {
  const faces: GoogleCssFace[] = [];
  const blocks = css.split("/*").slice(1);
  for (const block of blocks) {
    const commentEnd = block.indexOf("*/");
    if (commentEnd < 0) {
      continue;
    }
    const subset = block.slice(0, commentEnd).trim().toLowerCase();
    const body = block.slice(commentEnd + 2);
    const styleMatch = /font-style:\s*(normal|italic)/i.exec(body);
    const weightMatch = /font-weight:\s*(\d+)/i.exec(body);
    const urlMatch = /url\(([^)]+)\)/i.exec(body);
    const style = styleMatch?.[1]?.toLowerCase();
    const weight = weightMatch?.[1];
    const url = urlMatch?.[1]?.trim().replace(/^['"]|['"]$/g, "");
    if ((style !== "normal" && style !== "italic") || !weight || !url) {
      continue;
    }
    if (!url.startsWith("https://")) {
      continue;
    }
    faces.push({ subset, style, weight, url });
  }
  return faces;
}
