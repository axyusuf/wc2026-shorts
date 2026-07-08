import React from "react";
import { useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { BODY } from "../fonts";
import { readableOn } from "../theme";

export const CTA: React.FC<{ text: string; accent: string }> = ({
  text,
  accent,
}) => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const start = Math.max(0, durationInFrames - Math.round(fps * 3.2));
  if (f < start) return null;
  const s = spring({ frame: f - start, fps, config: { damping: 14 } });
  const y = interpolate(s, [0, 1], [40, 0]);
  return (
    <div
      style={{
        position: "absolute",
        top: 1540,
        width: "100%",
        display: "flex",
        justifyContent: "center",
        padding: "0 70px",
        opacity: s,
        transform: `translateY(${y}px)`,
      }}
    >
      <div
        style={{
          fontFamily: BODY,
          fontWeight: 900,
          fontSize: 38,
          color: readableOn(accent),
          background: accent,
          padding: "20px 40px",
          borderRadius: 18,
          textTransform: "uppercase",
          letterSpacing: 1,
          textAlign: "center",
          maxWidth: 900,
          boxShadow: `0 12px 40px ${accent}55`,
        }}
      >
        {text}
      </div>
    </div>
  );
};
