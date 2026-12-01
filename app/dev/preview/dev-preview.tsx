"use client";

import { useState } from "react";
import { PreviewPlayer } from "@/components/editor/PreviewPlayer";
import type { Timeline } from "@/lib/timeline/schema";
import { isTemplateId, type TemplateId } from "@/remotion/resolveTemplate";

export type PreviewSource = {
  id: string;
  label: string;
  timeline: Timeline;
  videoSrc: string;
  template: TemplateId;
};

export function DevPreview({
  sources,
  initialSourceId,
  templates,
}: {
  sources: readonly PreviewSource[];
  initialSourceId: string;
  templates: readonly { id: TemplateId; name: string }[];
}) {
  const initial = sources.find((source) => source.id === initialSourceId) ?? sources[0];
  const [sourceId, setSourceId] = useState(initial?.id ?? "");
  const [template, setTemplate] = useState<TemplateId>(initial?.template ?? "clean-white");
  const source = sources.find((item) => item.id === sourceId) ?? sources[0];
  const selected = templates.find((item) => item.id === template) ?? templates[0];

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-6 py-8 lg:flex-row lg:items-start lg:justify-center">
      <section className="flex w-full max-w-sm flex-col gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Caption preview</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Fixture timeline rendered with the same CaptionedVideo composition as
            Remotion Studio.
          </p>
        </div>
        <label className="flex flex-col gap-2 text-sm font-medium" htmlFor="video">
          Video
          <select
            id="video"
            className="h-10 rounded-lg border border-border bg-background px-3"
            value={source?.id ?? ""}
            onChange={(event) => {
              const next = sources.find((item) => item.id === event.target.value);
              if (!next) {
                return;
              }
              setSourceId(next.id);
              setTemplate(next.template);
            }}
          >
            {sources.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium" htmlFor="template">
          Template
          <select
            id="template"
            className="h-10 rounded-lg border border-border bg-background px-3"
            value={selected?.id ?? template}
            onChange={(event) => {
              const next = event.target.value;
              if (isTemplateId(next)) {
                setTemplate(next);
              }
            }}
          >
            {templates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      </section>
      {source && selected ? (
        <PreviewPlayer
          key={source.id}
          timeline={source.timeline}
          template={selected.id}
          videoSrc={source.videoSrc}
        />
      ) : null}
    </main>
  );
}
