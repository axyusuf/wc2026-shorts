import React from "react";
import { useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { DISPLAY, BODY } from "../fonts";
import { readableOn } from "../theme";
import type { Script } from "../types";

export const Prediction: React.FC<{ script: Script }> = ({ script }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { headline, subject, accent } = script.visual;
  const s = spring({ frame: f, fps, config: { damping: 13 } });
  const pulse = 1 + 0.03 * Math.sin((f / fps) * 4);

  return (
    <div
      style={{
        position: "absolute",
        top: 340,
        width: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "0 80px",
        opacity: s,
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
          marginBottom: 30,
        }}
      >
        Prediction
      </div>
      <div
        style={{
          fontFamily: DISPLAY,
          fontSize: 100,
          color: "#fff",
          textAlign: "center",
          lineHeight: 0.98,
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
            fontSize: 40,
            color: "#fff",
            opacity: 0.9,
            marginTop: 26,
            textAlign: "center",
          }}
        >
          {subject}
        </div>
      ) : null}
      <div
        style={{
          fontFamily: DISPLAY,
          fontSize: 58,
          color: readableOn(accent),
          background: accent,
          padding: "16px 44px",
          borderRadius: 18,
          marginTop: 46,
          transform: `scale(${pulse})`,
          textTransform: "uppercase",
          letterSpacing: 2,
        }}
      >
        You Decide
      </div>
    </div>
  );
};
