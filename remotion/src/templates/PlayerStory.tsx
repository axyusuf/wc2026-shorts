import React from "react";
import { useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { DISPLAY, BODY } from "../fonts";
import { lighten, darken, readableOn } from "../theme";
import type { Script } from "../types";

function initials(name: string) {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "★";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

export const PlayerStory: React.FC<{ script: Script }> = ({ script }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { subject, headline, accent, country } = script.visual;
  const pop = spring({ frame: f, fps, config: { damping: 13, mass: 0.9 } });
  const ring = interpolate(pop, [0, 1], [0.6, 1]);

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
      <div
        style={{
          width: 360,
          height: 360,
          borderRadius: "50%",
          transform: `scale(${ring})`,
          background: `linear-gradient(160deg, ${lighten(accent, 0.25)}, ${darken(
            accent,
            0.25,
          )})`,
          border: "10px solid rgba(255,255,255,0.9)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: `0 0 80px ${accent}`,
        }}
      >
        <span
          style={{
            fontFamily: DISPLAY,
            fontSize: 180,
            color: readableOn(accent),
          }}
        >
          {initials(subject)}
        </span>
      </div>
      <div
        style={{
          fontFamily: DISPLAY,
          fontSize: 96,
          color: "#fff",
          marginTop: 40,
          textAlign: "center",
          lineHeight: 0.95,
          textTransform: "uppercase",
        }}
      >
        {subject}
      </div>
      {country ? (
        <div
          style={{
            fontFamily: BODY,
            fontWeight: 800,
            fontSize: 34,
            letterSpacing: 4,
            color: "#0B0B0F",
            background: accent,
            padding: "8px 22px",
            borderRadius: 100,
            marginTop: 22,
          }}
        >
          {country}
        </div>
      ) : null}
      {headline ? (
        <div
          style={{
            fontFamily: BODY,
            fontWeight: 700,
            fontSize: 40,
            color: "#fff",
            opacity: 0.92,
            marginTop: 26,
            textAlign: "center",
          }}
        >
          {headline}
        </div>
      ) : null}
    </div>
  );
};
