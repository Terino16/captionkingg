# Fonts

Fonts are data. Preview and export both read `.woff2` files from `public/fonts/`. No font binaries are committed to git, and a render does not need Google's font servers when those files are present.

## Catalog (`lib/fonts/catalog.ts`)

Two sources are combined into one Zod-validated catalog:

1. **Google Fonts** (`@remotion/google-fonts`, pinned to exact `4.0.547`): generated dynamically from `getAvailableFonts()`. A Google font module is imported only as a fallback when its local file is missing.
2. **Fontshare** (`fonts/fontshare.manifest.json`): committed lightweight manifest listing all 100 Fontshare families (IDs, family names, weights, `.woff2` file names, and license file names, with zero binaries).

Every rendered font stack ends with `"Noto Sans Devanagari", sans-serif` so Devanagari text has a consistent fallback in preview and Lambda. That fallback is the hosted Noto file (weight 700, latin and devanagari). Other subsets (cyrillic, greek, vietnamese, latin-ext) are not downloaded or requested.

## Syncing fonts

`public/fonts/` and `font-kits/` are gitignored.

### Fontshare (`pnpm fonts:sync`)

Run this locally and in CI before deploying the Remotion site bundle:

- Downloads unmodified `.woff2` files (preferring variable fonts when available) plus the license text into `public/fonts/<id>/`.
- Skips families already present with matching file sizes.
- Runs up to 4 concurrent downloads with exponential-backoff retry.
- Refuses to leave any family on disk without its license file.
- Useful flags:
  - `pnpm fonts:sync --list` (print all manifest families)
  - `pnpm fonts:sync --dry-run` (show what would download without writing)
  - `pnpm fonts:sync --only=fontshare-satoshi,fontshare-switzer` (sync specific families)

### Google fonts used by built-in templates (`pnpm fonts:sync --google`)

Downloads the latin woff2 for every Google family a seeded template actually uses (Outfit, Mansalva, Montserrat, Anton, Caveat, Beth Ellen, Chewy, Sriracha, Inter, Pixelify Sans, Pacifico, Fredoka, Satisfy, Varela Round, Great Vibes, Press Start 2P, Cookie, Baloo 2, Silkscreen, Micro 5, Permanent Marker, Fraunces, Playfair Display, and any other Google family those templates reference). Noto Sans Devanagari also gets its devanagari file at weight 700. Weights come from the template's base style and role looks. Italic files are included only when a template sets italic.

- Source is the official Google Fonts CSS API. The woff2 bytes are saved unmodified.
- Files land in `public/fonts/google-<slug>/` next to `OFL.txt`.
- Skips files that are already present.
- Runs up to 4 downloads at a time with exponential-backoff retry, then prints the total size.
- `pnpm fonts:sync --google --list` prints the planned families and weights.
- `pnpm fonts:sync --google --dry-run` prints the plan without writing.

`pnpm remotion:deploy-site` runs `scripts/check-fonts.ts` first. It fails with a clear message if a Fontshare manifest file is missing, or if a Google font referenced by a built-in template has no local file.

## On-demand loading (`lib/fonts/loadFont.ts`)

Loads request only the weights a template uses. When the caller does not know a weight, the request is `400` and `700`. Each call to the Google loader passes `loadFont("normal", { weights, subsets: ["latin"] })` (plus `"italic"` only when needed, and `devanagari` only for Noto Sans Devanagari). The loader never sets `ignoreTooManyRequestsWarning`.

The same family, weight, style, and mode share one in-flight promise, so a React StrictMode remount does not fetch twice.

- **Preview and Remotion**: try `public/fonts/...` first (`FontFace` in the browser, `@remotion/fonts` `loadFont` + `staticFile` in the composition).
- **Fallback**: if a local file is missing, load that one weight from Google and log a single warning naming the family. Run `pnpm fonts:sync --google` so exports stay off Google's servers.

The font picker and template cards load a face only when its row is on screen, with at most 3 loads in flight. Choosing a font or template starts that load immediately.

## License rules (plain words)

- Free for personal and commercial use (ITF Free Font License and SIL OFL 1.1).
- Self-hosting `.woff2` files for rendering captions in our web app and video exports is allowed.
- Do **not** resell the fonts.
- Do **not** build a font download feature or expose standalone font downloads to users.
- Do **not** modify, subset, or convert the downloaded `.woff2` files.
- Always keep each family's license file alongside its `.woff2` files in `public/fonts/<id>/`.
- Keep this repository private, and note that third-party font terms may change over time.
