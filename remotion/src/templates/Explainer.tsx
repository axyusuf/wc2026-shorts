import React from "react";
import { useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { DISPLAY, BODY } from "../fonts";
import { readableOn } from "../theme";
import type { Script } from "../types";

export const Explainer: React.FC<{ script: Script }> = ({ script }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { headline, subject, accent } = script.visual;
  const pop = spring({ frame: f, fps, config: { damping: 12 } });
  const scale = interpolate(pop, [0, 1], [0.7, 1]);

  return (
    <div
      style={{
        position: "absolute",
        top: 330,
        width: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "0 80px",
      }}
    >
      <div
        style={{
          width: 200,
          height: 200,
          borderRadius: "50%",
          background: accent,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transform: `scale(${scale})`,
          boxShadow: `0 0 70px ${accent}`,
          marginBottom: 40,
        }}
      >
        <span
          style={{ fontFamily: DISPLAY, fontSize: 150, color: readableOn(accent) }}
        >
          ?
        </span>
      </div>
      <div
        style={{
          fontFamily: DISPLAY,
          fontSize: 92,
          color: "#fff",
          textAlign: "center",
          lineHeight: 1.0,
          textTransform: "uppercase",
        }}
      >
        {headline || subject}
      </div>
      {subject && headline ? (
        <div
          style={{
            fontFamily: BODY,
            fontWeight: 700,
            fontSize: 38,
            letterSpacing: 2,
            color: accent,
            marginTop: 26,
            textTransform: "uppercase",
          }}
        >
          {subject}
        </div>
      ) : null}
    </div>
  );
};
