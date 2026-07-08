import React from "react";
import { useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { DISPLAY, BODY } from "../fonts";
import type { Script } from "../types";

export const StatCard: React.FC<{ script: Script }> = ({ script }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { bigStat, bigStatLabel, subject, headline, accent, country } =
    script.visual;
  const pop = spring({ frame: f, fps, config: { damping: 12, mass: 0.8 } });
  const scale = interpolate(pop, [0, 1], [0.55, 1]);
  const num = bigStat || "";
  const size = num.length >= 4 ? 230 : num.length === 3 ? 300 : 380;

  return (
    <div
      style={{
        position: "absolute",
        top: 320,
        width: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "0 80px",
      }}
    >
      {headline ? (
        <div
          style={{
            fontFamily: BODY,
            fontWeight: 800,
            fontSize: 40,
            letterSpacing: 2,
            color: "#fff",
            opacity: 0.9,
            textAlign: "center",
            marginBottom: 24,
            textTransform: "uppercase",
          }}
        >
          {headline}
        </div>
      ) : null}
      <div
        style={{
          fontFamily: DISPLAY,
          fontSize: size,
          lineHeight: 0.9,
          color: "#fff",
          transform: `scale(${scale})`,
          textShadow: `0 0 70px ${accent}`,
        }}
      >
        {num}
      </div>
      {bigStatLabel ? (
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 62,
            letterSpacing: 4,
            color: accent,
            marginTop: 8,
            textTransform: "uppercase",
            textAlign: "center",
          }}
        >
          {bigStatLabel}
        </div>
      ) : null}
      {subject ? (
        <div
          style={{
            fontFamily: BODY,
            fontWeight: 700,
            fontSize: 44,
            color: "#fff",
            opacity: 0.92,
            marginTop: 30,
            textAlign: "center",
          }}
        >
          {subject}
          {country ? ` · ${country}` : ""}
        </div>
      ) : null}
    </div>
  );
};
