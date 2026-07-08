import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { DISPLAY, BODY } from "../fonts";
import { rgba, readableOn } from "../theme";
import type { Broadcast } from "../types";

// Fake-but-believable live-TV overlay for the AI fan crowd-cutaway short.
// Mimics a real match broadcast: a channel bug + a "LIVE" tag top-right, a
// lower-third score bug bottom-left (team color chips + codes + score + minute),
// and the featured country name big across the lower third — exactly the look
// that makes these AI-fan reels read as "captured from the telecast".
export const BroadcastChrome: React.FC<{
  b: Broadcast;
  accent?: string;
  mode?: "minimal" | "full";
}> = ({ b, accent = "#1FA34A", mode = "full" }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  // Graphics slide/fade in over the first ~0.7s, like a broadcast inserting them.
  const s = spring({ frame: f, fps, config: { damping: 16 } });
  const yIn = interpolate(s, [0, 1], [40, 0]);
  // Pulsing red LIVE dot.
  const pulse = 0.55 + 0.45 * Math.abs(Math.sin((f / fps) * Math.PI * 1.4));

  const homeColor = b.homeColor || "#888";
  const awayColor = b.awayColor || "#444";

  // Minimal: just a small, classy channel handle bottom-left — no score, no
  // big country label, no LIVE bug. Keeps brand identity on an otherwise clean clip.
  if (mode === "minimal") {
    return (
      <AbsoluteFill style={{ pointerEvents: "none" }}>
        <div
          style={{
            position: "absolute",
            left: 40,
            bottom: 64,
            fontFamily: DISPLAY,
            fontSize: 34,
            letterSpacing: 1,
            color: "#fff",
            opacity: s * 0.85,
            textShadow: "0 4px 24px rgba(0,0,0,0.8)",
          }}
        >
          @{b.channel || "WC26"}
        </div>
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {/* ---- Channel bug + LIVE, top-right ---- */}
      <div
        style={{
          position: "absolute",
          top: 44,
          right: 40,
          display: "flex",
          alignItems: "center",
          gap: 12,
          opacity: s,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 9,
            background: "rgba(190,20,30,0.92)",
            borderRadius: 8,
            padding: "8px 14px",
            fontFamily: BODY,
            fontWeight: 800,
            fontSize: 26,
            letterSpacing: 2,
            color: "#fff",
          }}
        >
          <span
            style={{
              width: 14,
              height: 14,
              borderRadius: "50%",
              background: "#fff",
              opacity: pulse,
            }}
          />
          LIVE
        </div>
        <div
          style={{
            background: "rgba(8,10,14,0.85)",
            borderRadius: 8,
            padding: "8px 14px",
            fontFamily: DISPLAY,
            fontSize: 30,
            letterSpacing: 1,
            color: "#fff",
          }}
        >
          {b.channel || "WC26"}
        </div>
      </div>

      {/* ---- Score bug, lower-third left ---- */}
      <div
        style={{
          position: "absolute",
          left: 40,
          bottom: 250,
          display: "flex",
          alignItems: "stretch",
          height: 78,
          borderRadius: 10,
          overflow: "hidden",
          boxShadow: "0 10px 40px rgba(0,0,0,0.55)",
          opacity: s,
          transform: `translateY(${yIn}px)`,
          fontFamily: BODY,
        }}
      >
        {/* home chip */}
        <div style={{ width: 12, background: homeColor }} />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            background: "rgba(10,12,16,0.92)",
            color: "#fff",
            fontWeight: 800,
            fontSize: 34,
            letterSpacing: 2,
            padding: "0 18px",
          }}
        >
          {b.homeCode || "HOM"}
        </div>
        {/* score box */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            background: "#fff",
            color: "#0B0B0F",
            fontFamily: DISPLAY,
            fontSize: 40,
            letterSpacing: 2,
            padding: "0 18px",
          }}
        >
          {b.score || "0-0"}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            background: "rgba(10,12,16,0.92)",
            color: "#fff",
            fontWeight: 800,
            fontSize: 34,
            letterSpacing: 2,
            padding: "0 18px",
          }}
        >
          {b.awayCode || "AWY"}
        </div>
        <div style={{ width: 12, background: awayColor }} />
        {/* minute */}
        {b.minute ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              background: rgba(accent, 0.95),
              color: readableOn(accent),
              fontWeight: 800,
              fontSize: 30,
              letterSpacing: 1,
              padding: "0 16px",
            }}
          >
            {b.minute}
          </div>
        ) : null}
      </div>

      {/* group tag under the score bug */}
      {b.group ? (
        <div
          style={{
            position: "absolute",
            left: 52,
            bottom: 212,
            fontFamily: BODY,
            fontWeight: 700,
            fontSize: 22,
            letterSpacing: 4,
            color: "rgba(255,255,255,0.8)",
            textTransform: "uppercase",
            opacity: s,
          }}
        >
          {b.group}
        </div>
      ) : null}

      {/* ---- Featured country, big across the lower third ---- */}
      {b.featured ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 96,
            textAlign: "center",
            opacity: s,
            transform: `translateY(${yIn * 0.5}px)`,
          }}
        >
          <div
            style={{
              fontFamily: DISPLAY,
              fontSize: 96,
              lineHeight: 1,
              color: "#fff",
              textTransform: "uppercase",
              letterSpacing: 2,
              textShadow: "0 6px 30px rgba(0,0,0,0.85)",
            }}
          >
            {b.featured}
          </div>
          <div
            style={{
              margin: "16px auto 0",
              width: 120,
              height: 8,
              borderRadius: 4,
              background: accent,
              boxShadow: `0 0 30px ${accent}`,
            }}
          />
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
