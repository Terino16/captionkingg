import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DevPreview, type PreviewSource } from "@/app/dev/preview/dev-preview";
import fixture from "@/fixtures/timeline.json";
import referenceFixture from "@/fixtures/reference-style.timeline.json";
import { Timeline, type Timeline as TimelineData } from "@/lib/timeline/schema";
import {
  isTemplateId,
  resolveTemplate,
  templateIds,
  type TemplateId,
} from "@/remotion/resolveTemplate";

const seeds = templateIds.map((id) => resolveTemplate(id));

const localFixture = z.object({
  timeline: Timeline,
  template: z.string(),
});

export default function DevPreviewPage() {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }

  const sources = [sampleSource(), referenceSource(), ...localSources()];
  const first = sources[0];
  if (!first) {
    throw new Error("No preview timelines are available");
  }

  return (
    <DevPreview
      sources={sources}
      initialSourceId={first.id}
      templates={seeds.map(seedOption)}
    />
  );
}

function sampleSource(): PreviewSource {
  const timeline = Timeline.parse(fixture.timeline);
  if (!isTemplateId(fixture.template)) {
    throw new Error(`Fixture template "${fixture.template}" is not seeded`);
  }
  return {
    id: "sample",
    label: "Sample fixture",
    timeline,
    videoSrc: playbackSrc(timeline),
    template: fixture.template,
  };
}

function referenceSource(): PreviewSource {
  const timeline = Timeline.parse(referenceFixture.timeline);
  if (!isTemplateId(referenceFixture.template)) {
    throw new Error(`Fixture template "${referenceFixture.template}" is not seeded`);
  }
  return {
    id: "reference-style",
    label: "Reference style (hot-script)",
    timeline,
    videoSrc: playbackSrc(timeline),
    template: referenceFixture.template,
  };
}

function localSources(): PreviewSource[] {
  const dir = path.join(process.cwd(), "fixtures", "local");
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir)
    .filter((name) => name.endsWith(".timeline.json"))
    .sort((left, right) => left.localeCompare(right))
    .map((name) => {
      const raw: unknown = JSON.parse(readFileSync(path.join(dir, name), "utf8"));
      const parsed = localFixture.safeParse(raw);
      if (!parsed.success) {
        throw new Error(`Could not parse fixtures/local/${name}`);
      }
      if (!isTemplateId(parsed.data.template)) {
        throw new Error(`Unknown template in fixtures/local/${name}`);
      }
      return {
        id: name,
        label: name.slice(0, -".timeline.json".length),
        timeline: parsed.data.timeline,
        videoSrc: playbackSrc(parsed.data.timeline),
        template: parsed.data.template,
      };
    });
}

function seedOption(seed: { id: string; name: string }): {
  id: TemplateId;
  name: string;
} {
  if (!isTemplateId(seed.id)) {
    throw new Error(`Seed template "${seed.id}" is not registered`);
  }
  return { id: seed.id, name: seed.name };
}

function playbackSrc(timeline: TimelineData): string {
  for (const track of timeline.tracks) {
    if (track.type !== "video") {
      continue;
    }
    const clip = track.clips[0];
    if (!clip) {
      continue;
    }
    if (clip.srcKey.startsWith("public/")) {
      return `/${clip.srcKey.slice("public/".length)}`;
    }
    return clip.src;
  }
  throw new Error("Timeline has no video clip");
}
