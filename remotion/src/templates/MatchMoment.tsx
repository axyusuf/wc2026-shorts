import React from "react";
import { useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { DISPLAY, BODY } from "../fonts";
import { rgba } from "../theme";
import type { Script } from "../types";

export const MatchMoment: React.FC<{ script: Script }> = ({ script }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { subject, headline, accent, bigStat } = script.visual;
  const s = spring({ frame: f, fps, config: { damping: 14 } });
  const x = interpolate(s, [0, 1], [-60, 0]);

  return (
    <div
      style={{
        position: "absolute",
        top: 340,
        width: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "0 70px",
        opacity: s,
        transform: `translateX(${x}px)`,
      }}
    >
      <div
        style={{
          fontFamily: BODY,
          fontWeight: 800,
          fontSize: 34,
          letterSpacing: 6,
          color: accent,
          textTransform: "uppercase",
          marginBottom: 26,
        }}
      >
        Iconic Moment
      </div>
      <div
        style={{
          width: "100%",
          maxWidth: 900,
          background: rgba("#FFFFFF", 0.06),
          border: `3px solid ${accent}`,
          borderRadius: 28,
          padding: "44px 40px",
          textAlign: "center",
        }}
      >
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 84,
            color: "#fff",
            lineHeight: 0.98,
            textTransform: "uppercase",
          }}
        >
          {subject || headline}
        </div>
        {bigStat ? (
          <div
            style={{
              fontFamily: DISPLAY,
              fontSize: 120,
              color: accent,
              marginTop: 18,
              textShadow: `0 0 50px ${accent}`,
            }}
          >
            {bigStat}
          </div>
        ) : null}
      </div>
      {headline && subject ? (
        <div
          style={{
            fontFamily: BODY,
            fontWeight: 700,
            fontSize: 38,
            color: "#fff",
            opacity: 0.9,
            marginTop: 30,
            textAlign: "center",
          }}
        >
          {headline}
        </div>
      ) : null}
    </div>
  );
};
