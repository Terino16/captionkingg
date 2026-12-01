# Caption Templates (v1)

A template is a JSON document. The caption layer reads it and draws text. No code per template.

## Schema (put in `lib/timeline/template.ts`)

```ts
import { z } from "zod";

const Shadow = z.object({
  xPx: z.number(), yPx: z.number(), blurPx: z.number().min(0), color: z.string(),
});

export const CaptionTemplate = z.object({
  id: z.string(),
  version: z.number().int(),
  name: z.string(),

  font: z.object({
    family: z.string(),          // must exist in lib/fonts registry
    weight: z.number().int().default(700),
    sizePx: z.number(),          // at 1080 wide, scaled by composition width
    lineHeight: z.number().default(1.15),
    letterSpacingPx: z.number().default(0),
    casing: z.enum(["none", "upper", "lower", "title"]).default("none"),
  }),

  layout: z.object({
    anchor: z.enum(["top", "center", "bottom"]).default("bottom"),
    yPct: z.number().min(0).max(100).default(18),   // offset from anchor
    maxWidthPct: z.number().min(30).max(100).default(86),
    align: z.enum(["left", "center", "right"]).default("center"),
    maxWordsPerLine: z.number().int().min(1).max(8).default(3),
    maxCharsPerLine: z.number().int().default(22),
    maxLines: z.number().int().min(1).max(3).default(2),
  }),

  fill: z.discriminatedUnion("type", [
    z.object({ type: z.literal("solid"), color: z.string() }),
    z.object({ type: z.literal("gradient"), angleDeg: z.number(),
               stops: z.array(z.object({ at: z.number().min(0).max(1), color: z.string() })).min(2) }),
  ]),

  stroke: z.object({ color: z.string(), widthPx: z.number() }).nullable().default(null),
  shadows: z.array(Shadow).default([]),               // legacy; converted to layers at resolve time
  glow: z.object({ color: z.string(), blurPx: z.number(), strength: z.number().int().min(1).max(4) })
        .nullable().default(null),                    // legacy; strength becomes one layer's opacity
  glowLayers: z.array(z.object({
    blurPx: z.number().min(0),
    color: z.string(),
    opacity: z.number().min(0).max(1),
    offsetYPx: z.number().optional(),
  })).optional(),
  dropShadow: z.object({
    yPx: z.number(), blurPx: z.number().min(0), color: z.string(),
  }).optional(),

  background: z.object({
    color: z.string(), opacity: z.number().min(0).max(1),
    paddingXPx: z.number(), paddingYPx: z.number(), radiusPx: z.number(),
    scope: z.enum(["line", "activeWord"]),
  }).nullable().default(null),

  activeWord: z.object({
    mode: z.enum(["none", "color", "scale", "background"]),
    color: z.string().optional(),
    scale: z.number().optional(),                     // e.g. 1.15
    backgroundColor: z.string().optional(),
  }).default({ mode: "none" }),

  animation: z.object({
    in: z.enum(["none", "fade", "pop", "slideUp", "bounce"]).default("pop"),
    out: z.enum(["none", "fade"]).default("none"),
    durationMs: z.number().int().default(160),
    spring: z.object({ damping: z.number(), stiffness: z.number(), mass: z.number() }).optional(),
    perWordStaggerMs: z.number().int().default(0),
  }),
});
export type CaptionTemplate = z.infer<typeof CaptionTemplate>;
```

## Rendering rules (implement in `remotion/layers/CaptionLayer.tsx`)

- Scale all px values by `width / 1080`.
- **Stroke:** paint the stroke on a duplicate behind the fill, so the fill covers the inner half and the stroke never thins the letter. `paint-order: stroke fill` is the same idea when a look has no separate stroke duplicate.
- **Glow and drop shadow:** do not put glow and shadows in one `text-shadow` list. Resolve them into layers (`lib/templates/effectLayers.ts`) and draw each as its own absolutely positioned copy of the word, behind a sharp letter. Wide glow, then tight glow, then the drop, then the letter. Glow copies use `filter: blur(sigma)` where sigma is `blurPx * px / 2`, because a CSS text-shadow blur radius is about twice that sigma. Blur only the words on the visible page, and only when that look has glow. A drop is a downward copy with a small blur, not another glow pass.
- **Legacy fields:** `glow.strength` becomes one layer whose opacity is `min(1, strength * 0.35)`. Each legacy shadow becomes a layer in order. A dark shadow with a vertical offset becomes `dropShadow`. The resolver caps the widest blur at `0.3 * sizePx`, lowers opacity as blur grows, darkens a glow that is within 10 lightness points of the fill, and adds a drop whenever a glow is present.
- **Gradient fill:** `background-clip: text` with `-webkit-text-fill-color: transparent` on the front letter only. Solid and gradient fills use the same layer stack.
- **Animations:** only `interpolate()` and `spring()` driven by `frame - lineStartFrame`. No CSS animation.
- **Active word:** compute the active word from the current time (see `CAPTION_SYNC.md`), then apply `activeWord` style to it.
- **Fonts:** load through the fonts registry. Hindi and Hinglish need a font with Devanagari glyphs. Do not rely on browser fallback, it can differ between preview and Lambda.
- **RTL:** set `direction: rtl` and let the browser shape text. Never split words into characters.

## Seed templates (create in `lib/templates/seed/*.json`)

Handwritten seeds:
1. `clean-white` - white fill, thin dark stroke, soft shadow, fade in. This is the only template that exposes the Fontshare and Google font picker.
2. `hot-script` - white gradient sans base (`Outfit` 800), glowing red numerals (`hot`, auto-styled on number tokens with diagonal sheen), and overlapping upright brush script (`Mansalva` 400 in `script` red and `scriptWhite` white with `fitMaxWidthPx: 540` run scaling), with automatic emphasis (`autoEmphasis: true`), in-place 3-frame `wordReveal` entrance, and instant cut exit.
3. `stars` - displayed as Star. Cream (`#F6E4A0`) Satoshi 900, left-aligned lines in a centered cluster, fade in, no emphasis. Three handmade star paths sit around the words, each a different shape. They render inside the word they belong to, so they fade in with that word. The spot is chosen from the word id: the same word keeps its stars, and the next word gets a different spot. Stars sit just outside the letters (above, below, or beside the first and last word) and are shifted outward by half the star plus a small gap so the points do not touch the glyphs. `sizePx` is at a 1080-wide frame. Star color defaults to the solid fill. The template picture shows a star, the word Star, and a star.
4. `beth-ellen` - Beth Ellen 400, lime `#E4FF33`, soft shadow, fade in. This is the Google Font on the poster (SIL OFL). The face only has weight 400.
5. `chewy` - Chewy 400 in blue `#2D22F5` with a thin white stroke and a soft shadow, scale-up entrance. Stand-in for the quirky thick handwriting poster. Chat Favour is not embedded: the designer sells web, app, and broadcast licenses.
6. `sriracha` - Sriracha 400 in brush yellow `#D2F000`, soft shadow, scale-up entrance. Stand-in for the bold brush poster. Torumi's demo is personal-use only.
7. `caveat` - Caveat 700 in editorial yellow `#E8E000`, soft shadow, fade in. Stand-in for the loose editorial handwriting poster. Didoska is personal-use only.
8. `pixelify` - Pixelify Sans 600, white, scale-up. Stand-in for the block pixel poster. Minecraft is a Mojang face and is not embedded.
9. `pacifico` - Pacifico 400 in pink `#F4B6D0`, fade in. Stand-in for the curly script poster. Theri Curls is not a free commercial face.
10. `fredoka` - Fredoka 600 in pink `#F3B7D4`, scale-up. Stand-in for the round lowercase poster. Chick is not a free commercial face.
11. `satisfy` - Satisfy 400 in blue `#7ED0F0` with a thin stroke of the same blue, fade in. Stand-in for the light brush script poster. Loves Story is not a free commercial face.
12. `varela-round` - Varela Round 400, white, fade in. Stand-in for the soft round poster. Babydoll is not a free commercial face.
13. `great-vibes` - Great Vibes 400 in pink `#F2B4D6` with a thin white stroke, fade in. Stand-in for the outlined script poster. Marline is not a free commercial face.
14. `inter` - Inter 600, white, slight negative tracking, fade in. Stand-in for the clean grotesque poster. SF Pro is an Apple system font and is not embedded.
15. `press-start` - Press Start 2P 400, white, scale-up. Stand-in for the bitmap poster. PP Neue Bit is a commercial face.
16. `cookie` - Cookie 400 in pink `#F6C6DC`, fade in. Stand-in for the smooth script poster. Loverine is not a free commercial face.
17. `baloo` - Baloo 2 800, white, scale-up. Stand-in for the balloon poster. Auto Lova is not a free commercial face.
18. `silkscreen` - Silkscreen 700, white, scale-up. Stand-in for the pixel sans poster. Kiwi Soda is not a free commercial face.
19. `micro-5` - Micro 5 400 in lime `#C8E85A`, scale-up. Stand-in for the small bitmap poster. Redaction is not a free commercial face. The Google font named Redacted draws black bars, so it is not used here.
20. `permanent-marker` - Permanent Marker 400, uppercase, yellow `#E4FF33`, scale-up. Stand-in for the ink brush poster. Paper Inko is sold by the designer and is not embedded.

Recipe-generated seeds (`templates/recipes.ts`, expanded via `pnpm templates:generate` into `lib/templates/seed/*.json` and `lib/templates/generatedRegistry.ts`):
- The curated 2-font mixes in `MIXED_RECIPES`. Each mix pairs a base font with an accent font.
- Single-font look templates are not generated. Fontshare and Google fonts are chosen from the picker on `clean-white`, not listed as their own templates.
- See `docs/FONTS.md` for font syncing, on-demand loading, and license rules.

### Font verification notes (`hot-script`)

Compared side-by-side in a Remotion still against the reference frames:
- **Base / hot sans**: tested `Plus Jakarta Sans 800`, `Outfit 800`, and `Urbanist 800` on `"to go all in"`. Selected **`Outfit` (weight 800)** because the reference has a single-storey `a` (Plus Jakarta Sans uses a double-storey `a`), a geometric single-storey `g` with a flat horizontal tail, tall straight `l`, and a flat-cut `t` crossbar (Urbanist is narrower with a curved `g` tail).
- **Script**: first tested `Kaushan Script`, `Yellowtail`, and `Caveat Brush`, then tested taller upright brush candidates (`Mansalva`, `Sriracha`, `Gochi Hand`, `Kalam Bold`, `Permanent Marker`) on `"Burnout."` and `"the decision"`. Selected **`Mansalva` (weight 400)** because it matches the reference's tall, narrow, upright hand-drawn marker shapes and cap height (`B`, `t`), whereas `Caveat Brush` was too short, `Sriracha` and `Kalam` were slanted, `Gochi Hand` was too wide/short, and `Permanent Marker` is all-caps.

## Important words

A word is either important or not. `word.important` defaults to false. `word.importantBy` is `auto` or `user`. The template decides the look.

`looks.normal` is the ordinary caption. `looks.special` is the important-word look: font, size, tracking, color, stroke, glow, and layout (`ownLine`, `inline`, or `overlapRun`). `looks.specialFont` is set when the special face differs from the base font. A template is single-font when `templateFontFamilies()` finds one family across the base font, both looks, and any word styles. `resolveTemplate()` then sets the special fill and `altColor` to the normal fill, so a leftover white alt color cannot paint a second ink. The special color control is shown only when the template has a second font. `looks.altColor` (white by default) is the fill of the second special word on a page that uses a second font. `looks.maxColoredPerPage` defaults to 1. Extra important marks stay stored and render as normal. Two special words are never adjacent. If the special font does not cover the word's script, the word keeps the special color and uses the normal font.

`track.templateOverrides.specialColor` replaces the special fill's main color on templates that use a second font, and rebuilds the gradient, stroke, and glow from that color. A near-white custom color keeps a dark outline. Single-font templates ignore it.

Size, tightness, and line height are multipliers and a pixel delta on the track, not new pixel sizes in the template. `textScale` multiplies both the normal and special `sizePx`, so the two faces grow and shrink together. `tracking` is added to both looks' letter spacing. `lineHeightScale` multiplies both line heights. Page grouping stays on the template's base word and character limits, so these controls scale the words inside the existing lines. A row that is wider than the page shrinks to fit instead of wrapping onto another line.

`overlapPrevPx` on the special look becomes `base overlap × textScale × lineHeightScale`. The special row is pulled up by that amount. If the pull is taller than 70% of the normal line box, the glyphs would cover the line above, and the overlap is set to 0.

Adding a template safely:

1. Put the JSON in `lib/templates/seed/` or add a mix recipe and run `pnpm templates:generate`.
2. Set `looks.normal` and `looks.special`.
3. Run `pnpm templates:validate`. It names the template and the problem when a font is missing or a special font does not cover Latin.

`lib/emphasis/pick.ts` marks digits, currency, percents, k/x units, and number-words as important, then ranks remaining non-filler words of 4 or more graphemes up to the amount cap. Off is 0. Light, balanced, and heavy are 20, 40, and 60 percent of non-filler words, and at least one when the amount is not off and any non-filler word exists. Re-pick asks the model chain and keeps every `importantBy: "user"` word. Switching templates does not pick again.

## Versioning

- Editing a template creates a new `version` row. Projects store `templateId` and `templateVersion`, so old exports never change.
- Adding a new field with a default is backward compatible. Removing or renaming a field requires a schema bump and a migration.
- `stars` is an optional effect. Older templates omit it and draw no marks. A template that sets `stars` uses the same caption renderer. Each star is placed just outside a word. The spot is chosen from that word's id, so one word keeps its stars and the next word gets a different spot. `sizePx` is at a 1080-wide frame. Star color defaults to the solid fill.
