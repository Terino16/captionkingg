import {
  AbsoluteFill,
  OffthreadVideo,
  Sequence,
  staticFile,
  useRemotionEnvironment,
  useVideoConfig,
} from "remotion";
import type { VideoClip } from "../../lib/timeline/schema";

function resolveVideoSrc(clip: VideoClip): string {
  if (clip.srcKey.startsWith("public/")) {
    return staticFile(clip.srcKey.slice("public/".length));
  }
  return clip.src;
}

export function VideoLayer({ clip }: { clip: VideoClip }) {
  const { fps } = useVideoConfig();
  const { isRendering } = useRemotionEnvironment();
  const from = Math.max(0, Math.round((clip.startMs / 1000) * fps));
  const trimBefore = Math.max(0, Math.round((clip.inMs / 1000) * fps));
  const durationInFrames = Math.max(
    1,
    Math.round(((clip.outMs - clip.inMs) / 1000) * fps),
  );

  return (
    <Sequence from={from} durationInFrames={durationInFrames}>
      <AbsoluteFill
        style={
          isRendering
            ? undefined
            : { isolation: "isolate", transform: "translateZ(0)", zIndex: 0 }
        }
      >
        <OffthreadVideo
          src={resolveVideoSrc(clip)}
          trimBefore={trimBefore}
          durationInFrames={durationInFrames}
          volume={clip.volume}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            // Preview uses a <video> inside the player's CSS scale(). Chrome can
            // copy caption pixels into that hardware video layer, so an old
            // caption stays painted on the footage after it moves, including
            // across a reload of the same tab. A fully opaque mask keeps the
            // picture unchanged and stops that overlay. Export paints extracted
            // frames and does not need it.
            ...(isRendering
              ? {}
              : {
                  maskImage: "linear-gradient(#fff, #fff)",
                  WebkitMaskImage: "linear-gradient(#fff, #fff)",
                }),
          }}
        />
      </AbsoluteFill>
    </Sequence>
  );
}
