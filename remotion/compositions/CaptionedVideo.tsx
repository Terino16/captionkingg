import { useEffect, useMemo } from "react";
import { AbsoluteFill, continueRender, delayRender } from "remotion";
import { collectTimelineFontSpecs, fontSpecsKey } from "../../lib/fonts/collectSpecs";
import { loadFontsForFamilies } from "../../lib/fonts/loadFont";
import { applyTemplateOverrides } from "../../lib/timeline/overrides";
import { Timeline } from "../../lib/timeline/schema";
import { CaptionLayer } from "../layers/CaptionLayer";
import { VideoLayer } from "../layers/VideoLayer";
import { WatermarkLayer } from "../layers/WatermarkLayer";
import { captionedVideoSchema, type CaptionedVideoProps } from "../props";
import { resolveTemplate } from "../resolveTemplate";

export function CaptionedVideo(props: CaptionedVideoProps) {
  const timeline = Timeline.parse(props.timeline);
  const template = resolveTemplate(props.template);

  const fontSpecs = useMemo(
    () => collectTimelineFontSpecs(template, timeline.tracks),
    [template, timeline],
  );
  const fontFamiliesKey = useMemo(() => fontSpecsKey(fontSpecs), [fontSpecs]);

  useEffect(() => {
    const families = fontSpecs.map((spec) => spec.family);
    const handle = delayRender(`Loading fonts: ${families.join(", ")}`);
    let settled = false;
    loadFontsForFamilies(fontSpecs, "remotion")
      .catch(() => {
        // Fallback stack (Noto Sans Devanagari, sans-serif) handles missing local font files gracefully.
      })
      .finally(() => {
        if (!settled) {
          settled = true;
          continueRender(handle);
        }
      });
    return () => {
      if (!settled) {
        settled = true;
        continueRender(handle);
      }
    };
  }, [fontFamiliesKey, fontSpecs]);

  return (
    <AbsoluteFill style={{ backgroundColor: props.canvasColor ?? "#000000" }}>
      {timeline.tracks.flatMap((track) => {
        if (track.type === "video") {
          return track.clips.map((clip) => (
            <VideoLayer key={clip.id} clip={clip} />
          ));
        }
        const effectiveTemplate = applyTemplateOverrides(
          template,
          track.templateOverrides,
        );
        return [
          <CaptionLayer key={track.id} track={track} template={effectiveTemplate} />,
        ];
      })}
      {props.watermark ? <WatermarkLayer /> : null}
    </AbsoluteFill>
  );
}

export { captionedVideoSchema };
