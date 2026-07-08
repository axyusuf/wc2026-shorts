import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { BODY } from "../fonts";

// Top progress bar.
export const ProgressBar: React.FC<{ accent: string }> = ({ accent }) => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const p = Math.min(1, f / Math.max(1, durationInFrames - 1));
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        height: 8,
        width: `${p * 100}%`,
        background: accent,
        boxShadow: `0 0 16px ${accent}`,
      }}
    />
  );
};

// Top "WORLD CUP 2026" pill.
export const Kicker: React.FC<{ accent: string }> = ({ accent }) => (
  <div
    style={{
      position: "absolute",
      top: 74,
      width: "100%",
      display: "flex",
      justifyContent: "center",
    }}
  >
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 16,
        fontFamily: BODY,
        fontWeight: 800,
        letterSpacing: 6,
        fontSize: 30,
        color: "#fff",
        padding: "14px 30px",
        borderRadius: 100,
        background: "rgba(255,255,255,0.08)",
        border: `2px solid ${accent}`,
        textTransform: "uppercase",
      }}
    >
      <span
        style={{
          width: 16,
          height: 16,
          borderRadius: "50%",
          background: accent,
          boxShadow: `0 0 14px ${accent}`,
        }}
      />
      World Cup 2026
    </div>
  </div>
);
