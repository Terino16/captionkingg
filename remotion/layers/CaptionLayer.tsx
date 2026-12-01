import type { CSSProperties } from "react";
import { measureText } from "@remotion/layout-utils";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  activeWordId,
  LEAD_MS,
  MAX_HOLD_MS,
  visibleWindows,
} from "../../lib/captions/display";
import { paintedLineHeight } from "../../lib/captions/lineBox";
import {
  computeFadeShrinkExit,
  computeScaleUpEntrance,
} from "../../lib/captions/scaleUp";
import { requireFontFamily } from "../../lib/fonts/registry";
import {
  glowLayersBackToFront,
  glowSigmaPx,
  resolveEffectLayers,
} from "../../lib/templates/effectLayers";
import {
  placeStarsForWords,
  type PlacedStar,
} from "../../lib/captions/starPlacement";
import { handmadeStarPath } from "../../lib/captions/starShapes";
import {
  dropShadowForWord,
  prepareLineForRender,
} from "../../lib/templates/resolveRoleLook";
import type { CaptionLine, CaptionTrack, Word } from "../../lib/timeline/schema";
import type {
  CaptionTemplate,
  DropShadow,
  Fill,
  GlowLayer,
  Shadow,
  Sheen,
  WordStyle,
} from "../../lib/timeline/template";

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

type Entrance = {
  opacity: number;
  scale: number;
  translateY: number;
};

type ResolvedWordStyle = {
  fontFamily: string;
  fontWeight: number;
  sizePx: number;
  lineHeight: number;
  letterSpacingPx: number;
  casing: CaptionTemplate["font"]["casing"];
  fill: Fill;
  sheen: Sheen | null;
  stroke: CaptionTemplate["stroke"];
  shadows: readonly Shadow[];
  glow: CaptionTemplate["glow"];
  glowLayers?: readonly GlowLayer[];
  dropShadow?: DropShadow;
  ownLine: boolean;
  groupRun: boolean;
  overlapPrevPx: number;
  fitMaxWidthPx: number | null;
  zIndex: number;
  fontStyle?: "normal" | "italic";
};

type VisualRow = {
  words: Word[];
  overlapPrevPx: number;
  fitMaxWidthPx: number | null;
  zIndex: number;
  gapSizePx: number;
};

function wordsForLine(track: CaptionTrack, line: CaptionLine): Word[] {
  const byId = new Map(track.words.map((word) => [word.id, word]));
  return line.wordIds.flatMap((id) => {
    const word = byId.get(id);
    return word ? [word] : [];
  });
}

function applyCasing(
  text: string,
  casing: CaptionTemplate["font"]["casing"],
): string {
  if (casing === "upper") {
    return text.toUpperCase();
  }
  if (casing === "lower") {
    return text.toLowerCase();
  }
  if (casing === "title") {
    return text.replace(/[\p{L}\p{N}]+/gu, (word) => {
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    });
  }
  return text;
}

function anchorStyle(
  anchor: CaptionTemplate["layout"]["anchor"],
  yPct: number,
): CSSProperties {
  if (anchor === "top") {
    return { top: `${yPct}%` };
  }
  if (anchor === "center") {
    return { top: `${yPct}%`, transform: "translateY(-50%)" };
  }
  return { bottom: `${yPct}%` };
}

function gradientCss(fill: Extract<Fill, { type: "gradient" }>): string {
  const stops = fill.stops
    .map((stop) => `${stop.color} ${stop.at * 100}%`)
    .join(", ");
  return `linear-gradient(${fill.angleDeg}deg, ${stops})`;
}

function sheenCss(sheen: Sheen): string {
  return `linear-gradient(${sheen.angleDeg}deg, ${sheen.color} ${sheen.fromPct}%, rgba(255, 255, 255, 0) ${sheen.toPct}%)`;
}

function resolveWordStyle(
  template: CaptionTemplate,
  styleId: string | undefined,
): ResolvedWordStyle {
  const override: WordStyle | undefined =
    styleId && template.wordStyles ? template.wordStyles[styleId] : undefined;

  return {
    fontFamily: override?.fontFamily ?? template.font.family,
    fontWeight: override?.fontWeight ?? template.font.weight,
    sizePx: override?.sizePx ?? template.font.sizePx,
    lineHeight: override?.lineHeight ?? template.font.lineHeight,
    letterSpacingPx: override?.letterSpacingPx ?? template.font.letterSpacingPx,
    casing: override?.casing ?? template.font.casing,
    fill: override?.fill ?? template.fill,
    sheen: override?.sheen ?? null,
    stroke: override?.stroke !== undefined ? override.stroke : template.stroke,
    shadows: override?.shadows ?? template.shadows,
    glow: override?.glow !== undefined ? override.glow : template.glow,
    glowLayers: override?.glowLayers,
    dropShadow: dropShadowForWord(template, override),
    ownLine: override?.ownLine ?? false,
    groupRun: override?.groupRun ?? false,
    overlapPrevPx: override?.overlapPrevPx ?? 0,
    fitMaxWidthPx: override?.fitMaxWidthPx ?? null,
    zIndex: override?.zIndex ?? 1,
    fontStyle: override?.fontStyle,
  };
}

function rowFitScale(row: VisualRow, template: CaptionTemplate): number {
  const safeWidth = (template.layout.maxWidthPct / 100) * 1080;
  const limit = row.fitMaxWidthPx
    ? Math.min(row.fitMaxWidthPx, safeWidth)
    : safeWidth;
  if (!limit || row.words.length === 0) {
    return 1;
  }
  const firstWord = row.words[0];
  if (!firstWord) {
    return 1;
  }
  const style = resolveWordStyle(template, firstWord.style);
  const family = requireFontFamily(style.fontFamily);
  let totalWidth = 0;
  for (let i = 0; i < row.words.length; i += 1) {
    const word = row.words[i];
    if (!word) {
      continue;
    }
    const label = applyCasing(word.text, style.casing);
    const measured = measureText({
      text: label,
      fontFamily: family,
      fontSize: style.sizePx,
      fontWeight: style.fontWeight,
      letterSpacing: `${style.letterSpacingPx}px`,
    });
    totalWidth += measured.width;
    if (i > 0) {
      totalWidth += row.gapSizePx * (row.zIndex > 1 ? 0.16 : 0.32);
    }
  }
  if (totalWidth <= limit || totalWidth <= 0) {
    return 1;
  }
  return Math.min(1, limit / totalWidth);
}

function splitVisualRows(
  words: readonly Word[],
  template: CaptionTemplate,
): VisualRow[] {
  const rows: VisualRow[] = [];
  let current: Word[] = [];
  let currentMode: "base" | "run" | null = null;
  let currentOverlap = 0;
  let currentFitMaxWidth: number | null = null;
  let currentZ = 1;
  let currentGapSize = template.font.sizePx;

  const flush = () => {
    if (current.length === 0) {
      return;
    }
    rows.push({
      words: current,
      overlapPrevPx: rows.length > 0 ? currentOverlap : 0,
      fitMaxWidthPx: currentFitMaxWidth,
      zIndex: currentZ,
      gapSizePx: currentGapSize,
    });
    current = [];
    currentMode = null;
    currentOverlap = 0;
    currentFitMaxWidth = null;
    currentZ = 1;
    currentGapSize = template.font.sizePx;
  };

  for (const word of words) {
    const resolved = resolveWordStyle(template, word.style);
    if (resolved.ownLine) {
      flush();
      rows.push({
        words: [word],
        overlapPrevPx: rows.length > 0 ? resolved.overlapPrevPx : 0,
        fitMaxWidthPx: resolved.fitMaxWidthPx,
        zIndex: resolved.zIndex,
        gapSizePx: resolved.sizePx,
      });
      continue;
    }

    if (resolved.groupRun) {
      if (currentMode !== "run") {
        flush();
        currentMode = "run";
        currentOverlap = resolved.overlapPrevPx;
        currentFitMaxWidth = resolved.fitMaxWidthPx;
        currentZ = resolved.zIndex;
        currentGapSize = resolved.sizePx;
      }
      current.push(word);
      continue;
    }

    if (currentMode !== "base") {
      flush();
      currentMode = "base";
      currentOverlap = resolved.overlapPrevPx;
      currentFitMaxWidth = resolved.fitMaxWidthPx;
      currentZ = resolved.zIndex;
      currentGapSize = resolved.sizePx;
    }
    current.push(word);
  }
  flush();
  return rows;
}

function wordRevealEntrance(input: {
  word: Word;
  frame: number;
  fps: number;
  leadMs: number;
  durationFrames: number;
  offsetPx: number;
}): Entrance {
  const startFrame = Math.round(((input.word.startMs - input.leadMs) / 1000) * input.fps);
  const localFrame = input.frame - startFrame;
  if (localFrame < 0) {
    return {
      opacity: 0,
      scale: 1,
      translateY: input.offsetPx,
    };
  }
  const progress = interpolate(
    localFrame,
    [0, input.durationFrames],
    [0, 1],
    clamp,
  );
  const eased = 1 - Math.pow(1 - progress, 3);
  return {
    opacity: 0.6 + 0.4 * eased,
    scale: 1,
    translateY: input.offsetPx * (1 - eased),
  };
}

function entranceFor(
  kind: CaptionTemplate["animation"]["in"],
  localFrame: number,
  durationFrames: number,
  fps: number,
  springConfig: { damping: number; stiffness: number; mass: number } | undefined,
  px: number,
): Entrance {
  if (localFrame < 0) {
    return {
      opacity: 0,
      scale: kind === "pop" || kind === "bounce" ? 0.7 : 1,
      translateY: kind === "slideUp" ? 28 * px : 0,
    };
  }
  if (kind === "none") {
    return { opacity: 1, scale: 1, translateY: 0 };
  }
  if (kind === "fade") {
    return {
      opacity: interpolate(localFrame, [0, durationFrames], [0, 1], clamp),
      scale: 1,
      translateY: 0,
    };
  }
  if (kind === "slideUp") {
    return {
      opacity: interpolate(localFrame, [0, durationFrames], [0, 1], clamp),
      scale: 1,
      translateY: interpolate(localFrame, [0, durationFrames], [28 * px, 0], clamp),
    };
  }
  const sprung = spring({
    frame: localFrame,
    fps,
    durationInFrames: durationFrames,
    config:
      kind === "bounce"
        ? { damping: 8, stiffness: 160, mass: 0.7 }
        : springConfig,
  });
  return {
    opacity: interpolate(localFrame, [0, durationFrames], [0, 1], clamp),
    scale: 0.7 + 0.3 * sprung,
    translateY: 0,
  };
}

function StyledWord({
  word,
  wordIndex,
  template,
  activeId,
  frame,
  fps,
  px,
  lineStartFrame,
  leadMs,
  layer,
  fitScale = 1,
  stars = [],
}: {
  word: Word;
  wordIndex: number;
  template: CaptionTemplate;
  activeId: string | null;
  frame: number;
  fps: number;
  px: number;
  lineStartFrame: number;
  leadMs: number;
  layer: "fill" | "underlay";
  fitScale?: number;
  stars?: readonly PlacedStar[];
}) {
  const resolved = resolveWordStyle(template, word.style);
  const durationFrames = Math.max(
    1,
    Math.round((template.animation.durationMs / 1000) * fps),
  );
  const staggerFrames = Math.round(
    (template.animation.perWordStaggerMs / 1000) * fps,
  );
  const isActive = word.id === activeId;
  const revealOffsetPx =
    (template.animation.wordRevealOffsetPx ?? template.font.sizePx * 0.29) * px;

  const isScaleAnim =
    template.animation.in === "scaleUp" ||
    template.animation.in === "scaleDown";
  const defaultFromScale = template.animation.in === "scaleDown" ? 1.24 : 0.86;
  const isWordScaleUp =
    isScaleAnim && (template.animation.unit ?? "word") === "word";
  const isLineScaleUp = isScaleAnim && template.animation.unit === "line";

  const entrance =
    template.animation.in === "wordReveal"
      ? wordRevealEntrance({
          word,
          frame,
          fps,
          leadMs,
          durationFrames,
          offsetPx: revealOffsetPx,
        })
      : isWordScaleUp
        ? (() => {
            const wordStartFrame = Math.round(
              ((word.startMs - leadMs) / 1000) * fps,
            );
            const result = computeScaleUpEntrance({
              localFrame: frame - wordStartFrame,
              fps,
              fromScale: template.animation.fromScale ?? defaultFromScale,
              springConfig: template.animation.spring,
              opacityFrames: template.animation.opacityFrames ?? 2,
              durationFrames,
            });
            return {
              opacity: result.opacity,
              scale: result.scale,
              translateY: 0,
            };
          })()
        : isLineScaleUp
          ? { opacity: 1, scale: 1, translateY: 0 }
          : entranceFor(
              template.animation.in,
              frame - lineStartFrame - wordIndex * staggerFrames,
              durationFrames,
              fps,
              template.animation.spring,
              px,
            );

  const activationFrame = Math.round(((word.startMs - leadMs) / 1000) * fps);
  const activeProgress =
    isActive && template.activeWord.mode === "scale"
      ? spring({
          frame: Math.max(0, frame - activationFrame),
          fps,
          durationInFrames: durationFrames,
          config: template.animation.spring,
        })
      : 0;
  const activeScale =
    template.activeWord.mode === "scale"
      ? 1 + ((template.activeWord.scale ?? 1) - 1) * activeProgress
      : 1;

  const usesBaseActiveColor =
    !word.style &&
    isActive &&
    template.activeWord.mode !== "none" &&
    Boolean(template.activeWord.color);

  const fillColor = usesBaseActiveColor
    ? template.activeWord.color!
    : resolved.fill.type === "solid"
      ? resolved.fill.color
      : "#FFFFFF";

  const hasGradientClip =
    !usesBaseActiveColor &&
    (resolved.fill.type === "gradient" || resolved.sheen !== null);
  const effects = resolveEffectLayers({
    glowLayers: resolved.glowLayers,
    dropShadow: resolved.dropShadow,
    glow: resolved.glow,
    shadows: resolved.shadows,
    sizePx: resolved.sizePx,
    fill: usesBaseActiveColor
      ? { type: "solid", color: fillColor }
      : resolved.fill,
  });
  const paintGlow = effects.glowLayers.length > 0;
  const layered = paintGlow || effects.dropShadow !== null;

  const showActiveBackground =
    layer === "fill" &&
    isActive &&
    template.activeWord.mode === "background";

  const glyphFont: CSSProperties = {
    display: "inline-block",
    fontFamily: requireFontFamily(resolved.fontFamily),
    fontStyle: resolved.fontStyle,
    fontWeight: resolved.fontWeight,
    fontSize: resolved.sizePx * fitScale * px,
    lineHeight: paintedLineHeight(resolved.lineHeight),
    letterSpacing: resolved.letterSpacingPx * fitScale * px,
    whiteSpace: "pre",
    overflow: "visible",
  };

  const activePad: CSSProperties = {
    backgroundColor: showActiveBackground
      ? template.activeWord.backgroundColor
      : undefined,
    borderRadius:
      showActiveBackground && template.background?.scope === "activeWord"
        ? template.background.radiusPx * px
        : undefined,
    padding:
      showActiveBackground && template.background?.scope === "activeWord"
        ? `${template.background.paddingYPx * px}px ${template.background.paddingXPx * px}px`
        : undefined,
  };

  const label = applyCasing(word.text, resolved.casing);
  const totalScale = entrance.scale * activeScale;
  const transform =
    totalScale === 1
      ? `translateY(${entrance.translateY}px)`
      : `translateY(${entrance.translateY}px) scale(${totalScale})`;
  const originY =
    template.animation.originY ?? (isScaleAnim ? "center" : "bottom");
  const transformOrigin = `center ${originY}`;

  const fillStyle: CSSProperties = {
    ...glyphFont,
    position: "relative",
    color: fillColor,
    ...activePad,
  };
  if (hasGradientClip) {
    const layers: string[] = [];
    if (resolved.sheen) {
      layers.push(sheenCss(resolved.sheen));
    }
    if (resolved.fill.type === "gradient") {
      layers.push(gradientCss(resolved.fill));
    } else {
      layers.push(
        `linear-gradient(180deg, ${resolved.fill.color} 0%, ${resolved.fill.color} 100%)`,
      );
    }
    fillStyle.backgroundImage = layers.join(", ");
    fillStyle.WebkitBackgroundClip = "text";
    fillStyle.WebkitTextFillColor = "transparent";
    fillStyle.color = "transparent";
  }

  const wordStars = (
    <WordStars stars={stars} template={template} px={px} />
  );
  const wordMotion: CSSProperties = {
    opacity: entrance.opacity,
    transform,
    transformOrigin,
  };

  if (!layered) {
    const glyph = (
      <span
        style={{
          ...fillStyle,
          position: "static",
          WebkitTextStroke: resolved.stroke
            ? `${resolved.stroke.widthPx * px}px ${resolved.stroke.color}`
            : undefined,
          paintOrder: "stroke fill",
          ...(stars.length > 0 ? {} : wordMotion),
        }}
      >
        {label}
      </span>
    );
    if (stars.length === 0) {
      return glyph;
    }
    return (
      <span
        style={{
          position: "relative",
          display: "inline-block",
          ...wordMotion,
        }}
      >
        {glyph}
        {wordStars}
      </span>
    );
  }

  const glowLayers = paintGlow ? glowLayersBackToFront(effects.glowLayers) : [];
  const stroke = resolved.stroke
    ? `${resolved.stroke.widthPx * px}px ${resolved.stroke.color}`
    : undefined;

  return (
    <span
      style={{
        position: "relative",
        display: "inline-block",
        ...wordMotion,
      }}
    >
      {glowLayers.map((glowLayer, index) => (
        <span
          key={`glow-${glowLayer.blurPx}-${index}`}
          aria-hidden="true"
          style={{
            ...glyphFont,
            position: "absolute",
            left: 0,
            top: 0,
            color: glowLayer.color,
            opacity: glowLayer.opacity,
            filter: `blur(${glowSigmaPx(glowLayer.blurPx, px)}px)`,
            WebkitTextStroke: "0px transparent",
            transform:
              glowLayer.offsetYPx !== undefined
                ? `translateY(${glowLayer.offsetYPx * px}px)`
                : undefined,
          }}
        >
          {label}
        </span>
      ))}
      {effects.dropShadow ? (
        <span
          aria-hidden="true"
          style={{
            ...glyphFont,
            position: "absolute",
            left: 0,
            top: 0,
            color: effects.dropShadow.color,
            filter: `blur(${glowSigmaPx(effects.dropShadow.blurPx, px)}px)`,
            WebkitTextStroke: "0px transparent",
            transform: `translateY(${effects.dropShadow.yPx * px}px)`,
          }}
        >
          {label}
        </span>
      ) : null}
      {stroke ? (
        <span
          aria-hidden="true"
          style={{
            ...glyphFont,
            position: "absolute",
            left: 0,
            top: 0,
            color: "transparent",
            WebkitTextStroke: stroke,
            paintOrder: "stroke fill",
          }}
        >
          {label}
        </span>
      ) : null}
      <span style={fillStyle}>{label}</span>
      {wordStars}
    </span>
  );
}

function starFill(template: CaptionTemplate, star: { color?: string }): string {
  if (star.color) {
    return star.color;
  }
  if (template.fill.type === "solid") {
    return template.fill.color;
  }
  return "#F6E4A0";
}

function StarGlyph({
  size,
  color,
  variant,
}: {
  size: number;
  color: string;
  variant: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <path fill={color} d={handmadeStarPath(variant)} />
    </svg>
  );
}

function WordStars({
  stars,
  template,
  px,
}: {
  stars: readonly PlacedStar[];
  template: CaptionTemplate;
  px: number;
}) {
  if (stars.length === 0) {
    return null;
  }
  return (
    <>
      {stars.map((star, index) => {
        const size = star.sizePx * px;
        const awayX = star.xPct - 50;
        const awayY = star.yPct - 50;
        const away = Math.hypot(awayX, awayY) || 1;
        const gap = size / 2 + 8 * px;
        return (
          <span
            key={`${star.wordId}-${index}`}
            style={{
              position: "absolute",
              left: `calc(${star.xPct}% + ${(awayX / away) * gap}px)`,
              top: `calc(${star.yPct}% + ${(awayY / away) * gap}px)`,
              width: size,
              height: size,
              transform: `translate(-50%, -50%) rotate(${star.rotateDeg}deg)`,
              pointerEvents: "none",
            }}
          >
            <StarGlyph
              size={size}
              color={starFill(template, star)}
              variant={star.variant}
            />
          </span>
        );
      })}
    </>
  );
}

function CaptionWords({
  words,
  template,
  activeId,
  frame,
  fps,
  px,
  lineStartFrame,
  leadMs,
  layer,
  fitContent = false,
  starsByWord,
}: {
  words: readonly Word[];
  template: CaptionTemplate;
  activeId: string | null;
  frame: number;
  fps: number;
  px: number;
  lineStartFrame: number;
  leadMs: number;
  layer: "fill" | "underlay";
  fitContent?: boolean;
  starsByWord: ReadonlyMap<string, readonly PlacedStar[]>;
}) {
  const justify =
    template.layout.align === "left"
      ? "flex-start"
      : template.layout.align === "right"
        ? "flex-end"
        : "center";

  const hasMultiRow = Boolean(
    template.wordStyles ||
      template.looks?.special.layout === "overlapRun" ||
      template.looks?.special.layout === "ownLine",
  );
  const boxWidth = fitContent ? "fit-content" : "100%";
  if (!hasMultiRow) {
    return (
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: justify,
          alignItems: "flex-end",
          columnGap: template.font.sizePx * px * 0.28,
          rowGap: template.font.sizePx * px * 0.12,
          width: boxWidth,
          maxWidth: fitContent ? "100%" : undefined,
          direction: "inherit",
          textAlign: template.layout.align,
        }}
      >
        {words.map((word, index) => (
          <StyledWord
            key={word.id}
            word={word}
            wordIndex={index}
            template={template}
            activeId={activeId}
            frame={frame}
            fps={fps}
            px={px}
            lineStartFrame={lineStartFrame}
            leadMs={leadMs}
            layer={layer}
            stars={starsByWord.get(word.id) ?? []}
          />
        ))}
      </div>
    );
  }

  const rows = splitVisualRows(words, template);
  const indexById = new Map(words.map((word, index) => [word.id, index]));

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems:
          template.layout.align === "left"
            ? "flex-start"
            : template.layout.align === "right"
              ? "flex-end"
              : "center",
        width: boxWidth,
        maxWidth: fitContent ? "100%" : undefined,
        direction: "inherit",
        textAlign: template.layout.align,
      }}
    >
      {rows.map((row, rowIndex) => {
        const fitScale = rowFitScale(row, template);
        return (
          <div
            key={`${rowIndex}-${row.words[0]?.id ?? "row"}`}
            style={{
              position: "relative",
              zIndex: row.zIndex,
              overflow: "visible",
              marginTop:
                row.overlapPrevPx !== 0
                  ? `${-row.overlapPrevPx * fitScale * px}px`
                  : undefined,
              display: "flex",
              flexWrap: "wrap",
              justifyContent: justify,
              alignItems: "flex-end",
              columnGap:
                row.zIndex > 1
                  ? row.gapSizePx * fitScale * px * 0.16
                  : row.gapSizePx * fitScale * px * 0.32,
              rowGap: row.gapSizePx * fitScale * px * 0.04,
              width: "100%",
            }}
          >
            {row.words.map((word) => (
              <StyledWord
                key={word.id}
                word={word}
                wordIndex={indexById.get(word.id) ?? 0}
                template={template}
                activeId={activeId}
                frame={frame}
                fps={fps}
                px={px}
                lineStartFrame={lineStartFrame}
                leadMs={leadMs}
                layer={layer}
                fitScale={fitScale}
                stars={starsByWord.get(word.id) ?? []}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function CaptionLayer({
  track,
  template,
}: {
  track: CaptionTrack;
  template: CaptionTemplate;
}) {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const timeMs = (frame / fps) * 1000;
  const px = width / 1080;
  const leadMs = template.timing?.leadMs ?? LEAD_MS;
  const maxHoldMs = template.timing?.maxHoldMs ?? MAX_HOLD_MS;
  const windows = visibleWindows(track.lines, { leadMs, maxHoldMs });
  const lineIndex = windows.findIndex(
    (window) => timeMs >= window.startMs && timeMs < window.endMs,
  );
  const line = track.lines[lineIndex];
  const lineWindow = windows[lineIndex];
  if (!line || !lineWindow) {
    return null;
  }

  const sourceWords = wordsForLine(track, line);
  if (sourceWords.length === 0) {
    return null;
  }
  const prepared = prepareLineForRender(sourceWords, template);
  const words = prepared.words;
  const renderTemplate = prepared.template;

  const activeId = activeWordId(words, timeMs, line.endMs, { leadMs });
  const durationFrames = Math.max(
    1,
    Math.round((template.animation.durationMs / 1000) * fps),
  );
  const lineEndFrame = Math.round((lineWindow.endMs / 1000) * fps);
  const lineStartFrame = Math.round((lineWindow.startMs / 1000) * fps);
  const fadeOutStart = Math.min(
    lineEndFrame - 1,
    Math.max(lineStartFrame, lineEndFrame - durationFrames),
  );
  const fadeOutEnd = Math.max(fadeOutStart + 1, lineEndFrame);
  const fadeShrinkExit =
    template.animation.out === "fadeShrink"
      ? computeFadeShrinkExit({
          frame,
          lineStartFrame,
          lineEndFrame,
          exitFrames: 3,
        })
      : null;
  const outOpacity = fadeShrinkExit
    ? fadeShrinkExit.opacity
    : template.animation.out === "fade"
      ? interpolate(frame, [fadeOutStart, fadeOutEnd], [1, 0], clamp)
      : 1;
  const isLineScale =
    (template.animation.in === "scaleUp" ||
      template.animation.in === "scaleDown") &&
    template.animation.unit === "line";
  const lineScaleUp = isLineScale
    ? computeScaleUpEntrance({
        localFrame: frame - lineStartFrame,
        fps,
        fromScale:
          template.animation.fromScale ??
          (template.animation.in === "scaleDown" ? 1.24 : 0.86),
        springConfig: template.animation.spring,
        opacityFrames: template.animation.opacityFrames ?? 2,
        durationFrames,
      })
    : null;
  const blockOpacity = outOpacity * (lineScaleUp ? lineScaleUp.opacity : 1);
  const blockScale =
    (lineScaleUp ? lineScaleUp.scale : 1) *
    (fadeShrinkExit ? fadeShrinkExit.scale : 1);
  const blockOrigin = `center ${template.animation.originY ?? "center"}`;
  const lineBackground =
    template.background?.scope === "line" ? template.background : null;
  const hasStars = (template.stars?.length ?? 0) > 0;
  const starsByWord = new Map<string, PlacedStar[]>();
  if (hasStars) {
    for (const star of placeStarsForWords(words, template.stars ?? [])) {
      const group = starsByWord.get(star.wordId);
      if (group) {
        group.push(star);
      } else {
        starsByWord.set(star.wordId, [star]);
      }
    }
  }
  const justify = hasStars
    ? "center"
    : template.layout.align === "left"
      ? "flex-start"
      : template.layout.align === "right"
        ? "flex-end"
        : "center";

  return (
    <AbsoluteFill style={{ pointerEvents: "none", isolation: "isolate", zIndex: 1 }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: justify,
          direction: track.direction,
          opacity: blockOpacity,
          ...anchorStyle(template.layout.anchor, template.layout.yPct),
        }}
      >
        <div
          style={{
            position: "relative",
            width: hasStars ? "fit-content" : undefined,
            maxWidth: `${template.layout.maxWidthPct}%`,
            transform: blockScale !== 1 ? `scale(${blockScale})` : undefined,
            transformOrigin: blockOrigin,
            padding: lineBackground
              ? `${lineBackground.paddingYPx * px}px ${lineBackground.paddingXPx * px}px`
              : undefined,
          }}
        >
          {lineBackground ? (
            <div
              style={{
                position: "absolute",
                inset: 0,
                backgroundColor: lineBackground.color,
                opacity: lineBackground.opacity,
                borderRadius: lineBackground.radiusPx * px,
              }}
            />
          ) : null}
          <div style={{ position: "relative", zIndex: 1, overflow: "visible" }}>
            <CaptionWords
              words={words}
              template={renderTemplate}
              activeId={activeId}
              frame={frame}
              fps={fps}
              px={px}
              lineStartFrame={lineStartFrame}
              leadMs={leadMs}
              layer="fill"
              fitContent={hasStars}
              starsByWord={starsByWord}
            />
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
}
