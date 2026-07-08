import React from "react";
import {
  AbsoluteFill,
  Img,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
} from "remotion";
import { rgba } from "../theme";

const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

type Scene = { src: string; fromMs: number; toMs: number };

// Cross-fades through one AI image per narrated subject (team/player), each
// with a slow Ken Burns push, so the background changes as each is mentioned.
// Shares ImageBackground's scrim + grain for legibility + a consistent look.
const FADE = 350; // ms crossfade

export const SceneBackground: React.FC<{
  scenes?: Scene[];
  accent?: string;
}> = ({ scenes, accent = "#1FA34A" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!scenes?.length) return null;
  const t = (frame / fps) * 1000; // current time in ms

  return (
    <AbsoluteFill style={{ backgroundColor: "#050507", overflow: "hidden" }}>
      {scenes.map((s, i) => {
        const op = interpolate(
          t,
          [s.fromMs - FADE, s.fromMs, s.toMs, s.toMs + FADE],
          [0, 1, 1, 0],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
        );
        if (op <= 0.001) return null; // only mount the visible scene(s)
        const prog = interpolate(t, [s.fromMs, s.toMs], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
        const scale = 1.05 + prog * 0.12;
        return (
          <Img
            key={i}
            src={s.src}
            style={{
              position: "absolute",
              width: "100%",
              height: "100%",
              objectFit: "cover",
              opacity: op,
              transform: `scale(${scale})`,
              filter: "saturate(0.9) contrast(1.05)",
            }}
          />
        );
      })}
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
          backgroundPosition: `${(frame * 7) % 160}px ${(frame * 11) % 160}px`,
          opacity: 0.1,
          mixBlendMode: "overlay",
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};
