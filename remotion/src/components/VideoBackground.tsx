import React from "react";
import {
  AbsoluteFill,
  Video,
  Loop,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { rgba } from "../theme";

const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

// Full-bleed AI motion clip (fal Kling) looped to fill the short, with the same
// dark scrim + grain as ImageBackground so captions stay legible and the look
// is consistent. The clip already moves, so no Ken Burns. Renders nothing if no
// src, letting Short.tsx fall back to the still image / gradient.
export const VideoBackground: React.FC<{
  src?: string;
  accent?: string;
  clipSeconds?: number;
}> = ({ src, accent = "#1FA34A", clipSeconds = 5 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!src) return null;

  const clipFrames = Math.max(1, Math.round(fps * clipSeconds));
  const gx = (frame * 7) % 160;
  const gy = (frame * 11) % 160;

  return (
    <AbsoluteFill style={{ backgroundColor: "#050507", overflow: "hidden" }}>
      <Loop durationInFrames={clipFrames}>
        <Video
          src={src}
          muted
          style={{
            position: "absolute",
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
        />
      </Loop>
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.12) 28%, rgba(0,0,0,0.12) 62%, rgba(0,0,0,0.82) 100%)",
        }}
      />
      <AbsoluteFill
        style={{
          background: `radial-gradient(120% 75% at 50% 0%, ${rgba(
            accent,
            0.18,
          )} 0%, rgba(0,0,0,0) 55%)`,
        }}
      />
      <AbsoluteFill style={{ boxShadow: "inset 0 0 380px rgba(0,0,0,0.7)" }} />
      <AbsoluteFill
        style={{
          backgroundImage: GRAIN,
          backgroundPosition: `${gx}px ${gy}px`,
          opacity: 0.1,
          mixBlendMode: "overlay",
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};
