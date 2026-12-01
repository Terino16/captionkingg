"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Check, Search } from "lucide-react";
import { FontPicker } from "@/components/editor/FontPicker";
import { handmadeStarPath } from "@/lib/captions/starShapes";
import { requireFontFamily } from "@/lib/fonts/registry";
import { templateFontLoad, VisibleFontQueue } from "@/components/editor/visibleFontQueue";
import type { CaptionTemplate, Fill } from "@/lib/timeline/template";
import {
  resolveTemplate,
  templateIds,
  type TemplateId,
} from "@/remotion/resolveTemplate";

type CategoryFilter = "all" | "mixed";

type TemplateListItem = {
  id: TemplateId;
  name: string;
  family: string;
  accentFamily?: string;
  category: "featured" | "mixed";
  template?: CaptionTemplate;
};

const thumbFontQueue = new VisibleFontQueue(3);

const TEMPLATE_BACKGROUNDS = [
  "/BG/BG1.jpg",
  "/BG/BG2.jpg",
  "/BG/BG3.jpg",
  "/BG/BG4.jpg",
  "/BG/BG5.jpg",
  "/BG/BG6.jpg",
  "/BG/BG7.jpg",
] as const;

const specimenShadow =
  "0 1px 2px rgba(0,0,0,0.85), 0 6px 16px rgba(0,0,0,0.5)";

function backgroundForTemplate(id: TemplateId): string {
  const index = (templateIds as readonly string[]).indexOf(id);
  const slot = index >= 0 ? index : 0;
  return TEMPLATE_BACKGROUNDS[slot % TEMPLATE_BACKGROUNDS.length] ?? TEMPLATE_BACKGROUNDS[0];
}

function hexChannel(hex: string, start: number): number {
  return Number.parseInt(hex.slice(start, start + 2), 16);
}

function isNearWhite(color: string): boolean {
  const hex = color.trim().toLowerCase();
  const full =
    hex.length === 4
      ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
      : hex;
  if (!/^#[0-9a-f]{6}$/.test(full)) {
    return false;
  }
  return (
    hexChannel(full, 1) >= 220 &&
    hexChannel(full, 3) >= 220 &&
    hexChannel(full, 5) >= 220
  );
}

function fillIsNearWhite(fill: Fill | undefined): boolean {
  if (!fill) {
    return true;
  }
  if (fill.type === "solid") {
    return isNearWhite(fill.color);
  }
  return fill.stops.every((stop) => isNearWhite(stop.color));
}

function signatureFill(fill: Fill | undefined): Fill | null {
  if (!fill || fillIsNearWhite(fill)) {
    return null;
  }
  return fill;
}

function fillInk(fill: Fill): string {
  if (fill.type === "solid") {
    return fill.color;
  }
  const mid = fill.stops[Math.min(1, fill.stops.length - 1)];
  return mid?.color ?? fill.stops[0]?.color ?? "#FFFFFF";
}

function paintFill(fill: Fill | null): CSSProperties {
  if (!fill) {
    return { color: "#FFFFFF", textShadow: specimenShadow };
  }
  const ink = fillInk(fill);
  if (fill.type === "solid") {
    return {
      color: ink,
      textShadow: `${specimenShadow}, 0 0 12px ${ink}`,
    };
  }
  const stops = fill.stops
    .map((stop) => `${stop.color} ${Math.round(stop.at * 100)}%`)
    .join(", ");
  return {
    color: ink,
    backgroundImage: `linear-gradient(${fill.angleDeg}deg, ${stops})`,
    WebkitBackgroundClip: "text",
    backgroundClip: "text",
    WebkitTextFillColor: "transparent",
    filter:
      "drop-shadow(0 1px 1px rgba(0,0,0,0.85)) drop-shadow(0 4px 8px rgba(0,0,0,0.45))",
  };
}

function CardStar({
  variant,
  color,
  size,
  rotateDeg = 0,
}: {
  variant: number;
  color: string;
  size: string;
  rotateDeg?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      style={{
        width: size,
        height: size,
        display: "block",
        flex: "0 0 auto",
        transform: `rotate(${rotateDeg}deg)`,
      }}
    >
      <path fill={color} d={handmadeStarPath(variant)} />
    </svg>
  );
}

function specimenSize(
  label: string,
  widthPercent: number,
  minPx: number,
  maxPx: number,
): string {
  const cqw = Math.min(widthPercent, 88 / Math.max(label.length, 1));
  return `clamp(${minPx}px, ${cqw.toFixed(2)}cqw, ${maxPx}px)`;
}

function templateFontKey(family: string, weight: number): string {
  return `${family}@${weight}`;
}

function cardFontJobs(item: TemplateListItem): Array<{
  key: string;
  family: string;
  weight: string;
}> {
  const jobs: Array<{ key: string; family: string; weight: string }> = [];
  const seen = new Set<string>();
  const add = (family: string | undefined, weight: number | undefined) => {
    if (!family) {
      return;
    }
    const resolved = weight ?? 700;
    const key = templateFontKey(family, resolved);
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    jobs.push({ key, family, weight: String(resolved) });
  };
  add(item.family, item.template?.font.weight);
  add(
    item.template?.looks?.special.fontFamily,
    item.template?.looks?.special.fontWeight ?? item.template?.font.weight,
  );
  add(item.accentFamily, item.template?.looks?.special.fontWeight);
  return jobs;
}

const seededItems: readonly TemplateListItem[] = templateIds.map((id) => {
  const template = resolveTemplate(id);
  const accentFamily = template.looks?.specialFont ?? template.looks?.special.fontFamily;
  const isMixed = Boolean(accentFamily && accentFamily !== template.font.family);
  return {
    id,
    name: template.name,
    family: template.font.family,
    accentFamily: isMixed ? accentFamily : undefined,
    category: isMixed ? "mixed" : "featured",
    template,
  };
});

function TemplateCard({
  item,
  isSelected,
  onSelect,
  scrollRoot,
}: {
  item: TemplateListItem;
  isSelected: boolean;
  onSelect: (templateId: TemplateId) => void;
  scrollRoot: HTMLDivElement | null;
}) {
  const cardRef = useRef<HTMLButtonElement>(null);
  const [fontReady, setFontReady] = useState(false);

  useEffect(() => {
    const node = cardRef.current;
    if (!node || !scrollRoot) return;
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          for (const job of cardFontJobs(item)) {
            thumbFontQueue.enqueue(
              job.key,
              templateFontLoad(job.family, [job.weight]),
              () => {
                if (active) setFontReady(true);
              },
            );
          }
          observer.disconnect();
        }
      },
      { root: scrollRoot, rootMargin: "120px 0px" },
    );
    observer.observe(node);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [item, scrollRoot]);

  const template = item.template;
  const baseName = item.family;
  const accentFamily = item.accentFamily;
  const heroSource = accentFamily ?? baseName;
  const heroName =
    accentFamily && template?.looks?.special.casing === "upper"
      ? heroSource.toUpperCase()
      : heroSource;
  const baseWeight = template?.font.weight ?? 700;
  const accentWeight = template?.looks?.special.fontWeight ?? baseWeight;
  const hasStars = (template?.stars?.length ?? 0) > 0;
  const starColor =
    template?.fill.type === "solid" ? template.fill.color : "#F6E4A0";
  const accentSignature = signatureFill(template?.looks?.special.fill);
  const basePaint = paintFill(
    accentSignature ? signatureFill(template?.fill) : signatureFill(template?.looks?.special.fill),
  );
  const accentPaint = paintFill(accentSignature);

  return (
    <button
      ref={cardRef}
      type="button"
      onClick={() => {
        for (const job of cardFontJobs(item)) {
          thumbFontQueue.prioritize(job.key, templateFontLoad(job.family, [job.weight]));
        }
        onSelect(item.id);
      }}
      aria-label={item.name}
      aria-pressed={isSelected}
      data-font-ready={fontReady ? "true" : "false"}
      className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-colors ${
        isSelected
          ? "border-foreground ring-2 ring-foreground/20"
          : "border-border hover:border-foreground/50"
      }`}
    >
      <div
        className="relative aspect-[16/9] w-full overflow-hidden bg-neutral-900"
        style={{ containerType: "inline-size" }}
      >
        {/* Already compressed static thumbnails in public/BG. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={backgroundForTemplate(item.id)}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse at center, rgba(0,0,0,0.34) 0%, rgba(0,0,0,0.12) 58%, rgba(0,0,0,0.04) 100%)",
          }}
        />
        <div className="relative flex h-full w-full flex-col items-center justify-center px-2 text-center text-white">
          {hasStars && template?.stars ? (
            <div className="relative flex h-full w-full items-center justify-center">
              <div
                className="absolute"
                style={{ top: "14%", left: "50%", transform: "translateX(-50%)" }}
              >
                <CardStar
                  variant={template.stars[2]?.variant ?? 2}
                  color={template.stars[2]?.color ?? starColor}
                  size="clamp(12px, 7cqw, 26px)"
                  rotateDeg={template.stars[2]?.rotateDeg ?? 6}
                />
              </div>
              <div
                className="flex items-center justify-center"
                style={{ gap: "clamp(6px, 2.2cqw, 12px)" }}
              >
                <CardStar
                  variant={template.stars[0]?.variant ?? 0}
                  color={template.stars[0]?.color ?? starColor}
                  size="clamp(18px, 11cqw, 40px)"
                  rotateDeg={template.stars[0]?.rotateDeg ?? -8}
                />
                <span
                  style={{
                    fontFamily: requireFontFamily(baseName),
                    fontWeight: baseWeight,
                    fontSize: specimenSize(template.name, 18, 20, 52),
                    lineHeight: 0.95,
                    letterSpacing: "-0.03em",
                    ...paintFill(signatureFill(template.fill)),
                  }}
                >
                  {template.name}
                </span>
                <CardStar
                  variant={template.stars[1]?.variant ?? 1}
                  color={template.stars[1]?.color ?? starColor}
                  size="clamp(14px, 8cqw, 30px)"
                  rotateDeg={template.stars[1]?.rotateDeg ?? 8}
                />
              </div>
            </div>
          ) : accentFamily ? (
            <>
              <span
                style={{
                  fontFamily: requireFontFamily(baseName),
                  fontWeight: baseWeight,
                  fontSize: specimenSize(baseName, 6.4, 12, 26),
                  lineHeight: 1,
                  whiteSpace: "nowrap",
                  ...basePaint,
                }}
              >
                {baseName}
              </span>
              <span
                style={{
                  fontFamily: requireFontFamily(accentFamily),
                  fontWeight: accentWeight,
                  fontSize: specimenSize(heroName, 20, 14, 72),
                  lineHeight: 0.88,
                  letterSpacing: "-0.03em",
                  marginTop: "2px",
                  whiteSpace: "nowrap",
                  ...accentPaint,
                }}
              >
                {heroName}
              </span>
              <span
                className="mt-1.5 max-w-full px-1 font-medium leading-tight"
                style={{
                  fontSize: "clamp(11px, 3.4cqw, 15px)",
                  textShadow: specimenShadow,
                }}
              >
                {baseName} + {accentFamily}
              </span>
            </>
          ) : (
            <span
              style={{
                fontFamily: requireFontFamily(baseName),
                fontWeight: baseWeight,
                fontSize: specimenSize(baseName, 16, 20, 64),
                lineHeight: 0.95,
                letterSpacing: "-0.03em",
                ...paintFill(signatureFill(template?.fill)),
              }}
            >
              {baseName}
            </span>
          )}
        </div>
        {isSelected ? (
          <span className="absolute right-2 top-2 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-white text-black">
            <Check className="h-3.5 w-3.5" />
          </span>
        ) : null}
      </div>
    </button>
  );
}

export function TemplatesTab({
  selectedId,
  onSelect,
  selectedFontId,
  onSelectFont,
}: {
  selectedId: TemplateId;
  onSelect: (templateId: TemplateId) => void;
  selectedFontId: string | undefined;
  onSelectFont: (fontId: string | undefined) => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return seededItems.filter((item) => {
      if (category === "mixed" && item.category !== "mixed") {
        return false;
      }
      if (q.length > 0) {
        return (
          item.name.toLowerCase().includes(q) ||
          item.family.toLowerCase().includes(q) ||
          (item.accentFamily?.toLowerCase().includes(q) ?? false)
        );
      }
      return true;
    });
  }, [category, query]);

  function resetScroll() {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div>
        <h2 className="text-sm font-medium">
          Templates ({filtered.length.toLocaleString()})
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Clean White first, then handwriting styles and the curated 2-font mixes.
        </p>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
        <input
          type="text"
          aria-label="Search templates"
          placeholder={`Search ${seededItems.length.toLocaleString()} templates...`}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            resetScroll();
          }}
          className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-2.5 text-sm"
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: "all", label: "All" },
            { id: "mixed", label: "2-Font Mixes" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setCategory(tab.id);
              resetScroll();
            }}
            className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
              category === tab.id
                ? "border-foreground bg-foreground text-background"
                : "border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {selectedId === "clean-white" ? (
        <FontPicker
          selectedFontId={selectedFontId}
          baseFamily={resolveTemplate("clean-white").font.family}
          onSelectFont={onSelectFont}
        />
      ) : null}

      <div
        ref={(node) => {
          scrollRef.current = node;
          setScrollRoot(node);
        }}
        className="min-h-0 flex-1 overflow-y-auto pr-1"
      >
        {filtered.length === 0 ? (
          <p className="p-6 text-center text-xs text-muted-foreground">
            No templates match your search.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {filtered.map((item) => (
              <TemplateCard
                key={item.id}
                item={item}
                isSelected={item.id === selectedId}
                onSelect={onSelect}
                scrollRoot={scrollRoot}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
