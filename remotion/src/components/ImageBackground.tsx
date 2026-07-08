import React from "react";
import {
  AbsoluteFill,
  Img,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
} from "remotion";
import { rgba } from "../theme";

// Animated film grain via inline SVG turbulence (no asset needed).
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

// Full-bleed AI background with a slow Ken Burns move, a dark scrim for caption
// legibility, and a grain overlay for the vintage-film look. Renders nothing if
// no image is supplied, so Short.tsx can fall back to the gradient Background.
export const ImageBackground: React.FC<{ src?: string; accent?: string }> = ({
  src,
  accent = "#1FA34A",
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  if (!src) return null;

  const span: [number, number] = [0, Math.max(1, durationInFrames)];
  const scale = interpolate(frame, span, [1.06, 1.2], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const tx = interpolate(frame, span, [-1.5, 1.5], { extrapolateRight: "clamp" });
  const ty = interpolate(frame, span, [1.2, -2.2], { extrapolateRight: "clamp" });
  // Grain drifts so it reads as moving film, not a static texture.
  const gx = (frame * 7) % 160;
  const gy = (frame * 11) % 160;

  return (
    <AbsoluteFill style={{ backgroundColor: "#050507", overflow: "hidden" }}>
      <Img
        src={src}
        style={{
          position: "absolute",
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${scale}) translate(${tx}%, ${ty}%)`,
          filter: "saturate(0.85) contrast(1.05)",
        }}
      />
      {/* Top + bottom darkening so captions/CTA stay readable. */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.12) 28%, rgba(0,0,0,0.12) 62%, rgba(0,0,0,0.82) 100%)",
        }}
      />
      {/* Subtle accent wash + vignette to tie into the brand palette. */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(120% 75% at 50% 0%, ${rgba(
            accent,
            0.18,
          )} 0%, rgba(0,0,0,0) 55%)`,
        }}
      />
      <AbsoluteFill style={{ boxShadow: "inset 0 0 380px rgba(0,0,0,0.7)" }} />
      {/* Film grain. */}
      <AbsoluteFill
        style={{
          backgroundImage: GRAIN,
          backgroundPosition: `${gx}px ${gy}px`,
          opacity: 0.12,
          mixBlendMode: "overlay",
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};
