"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Search } from "lucide-react";
import {
  findFontById,
  fontStackForFamily,
  getAllCatalogTags,
  getFontCatalog,
  type FontCatalogEntry,
} from "@/lib/fonts/catalog";
import { previewFontLoad, VisibleFontQueue } from "@/components/editor/visibleFontQueue";

const ROW_HEIGHT = 44;
const VIEWPORT_HEIGHT = 264;
const OVERSCAN = 4;

type SourceFilter = "all" | "fontshare" | "google";

const previewQueue = new VisibleFontQueue(3);

function FontRow({
  entry,
  selected,
  onSelect,
  topPx,
  scrollRoot,
}: {
  entry: FontCatalogEntry;
  selected: boolean;
  onSelect: (id: string) => void;
  topPx: number;
  scrollRoot: HTMLDivElement | null;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let active = true;
    if (!scrollRoot) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((item) => item.isIntersecting)) {
          previewQueue.enqueue(entry.id, previewFontLoad(entry.id), () => {
            if (active) {
              setLoaded(true);
            }
          });
          observer.disconnect();
        }
      },
      { root: scrollRoot, rootMargin: "80px 0px" },
    );
    observer.observe(node);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [entry.id, scrollRoot]);

  return (
    <button
      ref={ref}
      type="button"
      onClick={() => {
        previewQueue.prioritize(entry.id, previewFontLoad(entry.id));
        onSelect(entry.id);
      }}
      style={{
        position: "absolute",
        top: topPx,
        left: 0,
        right: 0,
        height: ROW_HEIGHT,
      }}
      className={`flex items-center justify-between gap-2 px-3 text-left transition-colors ${
        selected ? "bg-muted font-medium" : "hover:bg-muted/50"
      }`}
    >
      <span
        className="truncate text-sm"
        style={{
          fontFamily: loaded ? fontStackForFamily(entry.family) : undefined,
        }}
      >
        {entry.family}
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] capitalize text-muted-foreground">
          {entry.source}
        </span>
        {selected ? <Check className="h-3.5 w-3.5 text-foreground" /> : null}
      </span>
    </button>
  );
}

export function FontPicker({
  selectedFontId,
  baseFamily,
  onSelectFont,
}: {
  selectedFontId: string | undefined;
  baseFamily: string;
  onSelectFont: (fontId: string | undefined) => void;
}) {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<SourceFilter>("all");
  const [tag, setTag] = useState<string>("all");
  const [scrollTop, setScrollTop] = useState(0);
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  function resetScroll() {
    setScrollTop(0);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }

  const catalog = useMemo(() => getFontCatalog(), []);
  const tags = useMemo(() => getAllCatalogTags(), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((entry) => {
      if (source !== "all" && entry.source !== source) {
        return false;
      }
      if (tag !== "all" && !entry.tags.includes(tag)) {
        return false;
      }
      if (q.length > 0) {
        return (
          entry.family.toLowerCase().includes(q) ||
          entry.tags.some((t) => t.includes(q))
        );
      }
      return true;
    });
  }, [catalog, query, source, tag]);

  const totalHeight = filtered.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(filtered.length, startIndex + visibleCount);
  const visibleItems = filtered.slice(startIndex, endIndex);

  const selectedEntry = selectedFontId
    ? findFontById(selectedFontId)
    : undefined;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-sm font-medium">Font</span>
          <p className="text-xs text-muted-foreground">
            {selectedEntry
              ? `${selectedEntry.family} (${selectedEntry.source})`
              : `Template default (${baseFamily})`}
          </p>
        </div>
        {selectedFontId ? (
          <button
            type="button"
            onClick={() => onSelectFont(undefined)}
            className="text-xs text-muted-foreground underline hover:text-foreground"
          >
            Use default
          </button>
        ) : null}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
        <input
          type="text"
          aria-label="Search fonts"
          placeholder={`Search ${catalog.length} fonts...`}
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
            { id: "fontshare", label: "Fontshare" },
            { id: "google", label: "Google" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setSource(item.id);
              resetScroll();
            }}
            className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
              source === item.id
                ? "border-foreground bg-foreground text-background"
                : "border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}

        <select
          aria-label="Filter by tag"
          value={tag}
          onChange={(event) => {
            setTag(event.target.value);
            resetScroll();
          }}
          className="ml-auto h-6 rounded-md border border-border bg-background px-2 text-xs text-foreground"
        >
          <option value="all">All tags</option>
          {tags.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>

      <div
        ref={(node) => {
          scrollRef.current = node;
          setScrollRoot(node);
        }}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        style={{ height: VIEWPORT_HEIGHT }}
        className="relative overflow-y-auto rounded-lg border border-border bg-background"
      >
        {filtered.length === 0 ? (
          <p className="p-4 text-center text-xs text-muted-foreground">
            No fonts match your search.
          </p>
        ) : (
          <div style={{ height: totalHeight, position: "relative" }}>
            {visibleItems.map((entry, offset) => (
              <FontRow
                key={entry.id}
                entry={entry}
                selected={entry.id === selectedFontId}
                onSelect={(id) => onSelectFont(id)}
                topPx={(startIndex + offset) * ROW_HEIGHT}
                scrollRoot={scrollRoot}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
