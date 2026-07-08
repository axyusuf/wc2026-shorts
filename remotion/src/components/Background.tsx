import React from "react";
import { AbsoluteFill, useCurrentFrame, interpolate } from "remotion";
import { rgba, darken } from "../theme";

export const Background: React.FC<{ accent: string }> = ({ accent }) => {
  const f = useCurrentFrame();
  const drift = interpolate(f, [0, 300], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "extend",
  });
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(120% 80% at 50% 0%, ${darken(
          accent,
          0.4,
        )} 0%, #08080C 58%, #050507 100%)`,
      }}
    >
      <div
        style={{
          position: "absolute",
          width: 1200,
          height: 1200,
          left: -200 + drift * 120,
          top: 180,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${rgba(accent, 0.34)} 0%, ${rgba(
            accent,
            0,
          )} 70%)`,
          filter: "blur(40px)",
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 900,
          height: 900,
          right: -150 - drift * 100,
          bottom: 80,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${rgba(accent, 0.2)} 0%, ${rgba(
            accent,
            0,
          )} 70%)`,
          filter: "blur(40px)",
        }}
      />
      <AbsoluteFill
        style={{ boxShadow: "inset 0 0 400px rgba(0,0,0,0.72)" }}
      />
    </AbsoluteFill>
  );
};
