import { AbsoluteFill, Img, staticFile, useVideoConfig } from "remotion";

const LOGO_ASPECT = 368 / 866;

/**
 * Static watermark. Position and size come from the composition, not the clock.
 * The mark is public/king-logo.svg, the same brand asset as the site nav.
 */
export function WatermarkLayer() {
  const { width } = useVideoConfig();
  const inset = Math.round(width * 0.04);
  const markWidth = Math.round(width * 0.22);
  const markHeight = Math.round(markWidth * LOGO_ASPECT);

  const pad = Math.round(width * 0.012);

  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 2 }}>
      <div
        style={{
          position: "absolute",
          right: inset,
          bottom: inset,
          backgroundColor: "#ffffff",
          borderRadius: Math.max(6, Math.round(width * 0.01)),
          padding: pad,
          lineHeight: 0,
          boxShadow: "0 1px 3px rgba(0,0,0,0.45)",
        }}
      >
        <Img
          src={staticFile("king-logo.svg")}
          style={{
            display: "block",
            width: markWidth,
            height: markHeight,
            objectFit: "contain",
          }}
        />
      </div>
    </AbsoluteFill>
  );
}
