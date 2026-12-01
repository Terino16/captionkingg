"use client";

import { Player, type CallbackListener, type PlayerRef } from "@remotion/player";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { collectTimelineFontSpecs, fontSpecsKey } from "@/lib/fonts/collectSpecs";
import { loadFontsForFamilies } from "@/lib/fonts/loadFont";
import { compositionMeta } from "@/lib/timeline/compositionMeta";
import { Timeline, type Timeline as TimelineData } from "@/lib/timeline/schema";
import { CaptionedVideo } from "@/remotion/compositions/CaptionedVideo";
import { resolveTemplate, type TemplateId } from "@/remotion/resolveTemplate";

export function PreviewPlayer({
  timeline,
  template,
  videoSrc,
  watermark = false,
  playerRef: externalRef,
  onFrameChange,
  overlay,
  fill = false,
}: {
  timeline: TimelineData;
  template: TemplateId;
  videoSrc: string;
  watermark?: boolean;
  playerRef?: RefObject<PlayerRef | null>;
  onFrameChange?: (frame: number) => void;
  overlay?: ReactNode;
  fill?: boolean;
}) {
  const internalRef = useRef<PlayerRef | null>(null);
  const playerRef = externalRef ?? internalRef;
  const [fontsReady, setFontsReady] = useState(false);
  const [fontError, setFontError] = useState<string | null>(null);
  const meta = compositionMeta(timeline);
  const playbackTimeline = useMemo(() => {
    if (!fontsReady) {
      return null;
    }
    return timelineWithVideoSrc(timeline, videoSrc);
  }, [fontsReady, timeline, videoSrc]);

  useEffect(() => {
    if (!onFrameChange || !playbackTimeline) {
      return;
    }
    const player = playerRef.current;
    if (!player) {
      return;
    }
    const handleFrameUpdate: CallbackListener<"frameupdate"> = (event) => {
      onFrameChange(event.detail.frame);
    };
    player.addEventListener("frameupdate", handleFrameUpdate);
    return () => {
      player.removeEventListener("frameupdate", handleFrameUpdate);
    };
  }, [onFrameChange, playbackTimeline, playerRef]);

  const requiredFontKey = useMemo(() => {
    const base = resolveTemplate(template);
    return fontSpecsKey(collectTimelineFontSpecs(base, timeline.tracks));
  }, [template, timeline]);

  useEffect(() => {
    let active = true;
    const base = resolveTemplate(template);
    const specs = collectTimelineFontSpecs(base, timeline.tracks);
    loadFontsForFamilies(specs, "browser").then(
      () => {
        if (active) {
          setFontsReady(true);
        }
      },
      (error: unknown) => {
        if (!active) {
          return;
        }
        setFontError(
          error instanceof Error ? error.message : "Fonts failed to load",
        );
      },
    );
    return () => {
      active = false;
    };
  }, [requiredFontKey, template, timeline]);

  return (
    <div
      className="relative mx-auto overflow-hidden rounded-lg bg-black"
      style={
        fill
          ? {
              aspectRatio: `${meta.width} / ${meta.height}`,
              width: `min(100cqw, calc(100cqh * ${meta.width} / ${meta.height}))`,
              maxHeight: "100%",
            }
          : {
              aspectRatio: `${meta.width} / ${meta.height}`,
              width: "100%",
              maxWidth: `min(340px, calc(56vh * ${meta.width} / ${meta.height}))`,
            }
      }
    >
      {fontError ? (
        <p className="flex h-full items-center justify-center px-6 text-center text-sm text-white">
          {fontError}
        </p>
      ) : playbackTimeline ? (
        <Player
          ref={playerRef}
          component={CaptionedVideo}
          inputProps={{ timeline: playbackTimeline, template, watermark }}
          durationInFrames={meta.durationInFrames}
          compositionWidth={meta.width}
          compositionHeight={meta.height}
          fps={meta.fps}
          controls
          initiallyShowControls
          clickToPlay
          acknowledgeRemotionLicense
          style={{ width: "100%", height: "100%" }}
          errorFallback={({ error }) => (
            <p className="flex h-full items-center justify-center bg-black px-6 text-center text-sm text-white">
              {error.message}
            </p>
          )}
        />
      ) : (
        <div className="h-full w-full" role="status" aria-live="polite">
          <span className="sr-only">Loading fonts</span>
        </div>
      )}
      {overlay}
    </div>
  );
}

function timelineWithVideoSrc(
  timeline: TimelineData,
  videoSrc: string,
): TimelineData {
  const src = absoluteVideoSrc(videoSrc);
  return Timeline.parse({
    ...timeline,
    tracks: timeline.tracks.map((track) => {
      if (track.type !== "video") {
        return track;
      }
      return {
        ...track,
        clips: track.clips.map((clip) => ({
          ...clip,
          src,
          srcKey: "playback",
        })),
      };
    }),
  });
}

function absoluteVideoSrc(videoSrc: string): string {
  if (videoSrc.startsWith("http://") || videoSrc.startsWith("https://")) {
    return videoSrc;
  }
  return new URL(videoSrc, window.location.origin).href;
}
