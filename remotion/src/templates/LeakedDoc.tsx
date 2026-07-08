import React from "react";
import { useCurrentFrame, useVideoConfig, interpolate, random } from "remotion";
import { BODY } from "../fonts";
import type { Script } from "../types";

// "LEAKED DOCUMENT" meme short (the 44.5M-view "My Uncle Works At FIFA And
// Sent Me This" format): a grainy phone-photo of a secret paper listing future
// World Cup winners. All drawn in code — our own document, our own picks — so
// zero copyright surface. The camera slowly pans DOWN the list so the viewer
// must rewatch (loop) to read every row; the absurd final row is the punchline.

export const LeakedDoc: React.FC<{ script: Script }> = ({ script }) => {
  const f = useCurrentFrame();
  const { fps, durationInFrames, height } = useVideoConfig();
  const rows = Array.isArray(script.rows) ? script.rows : [];

  // Handheld wobble: tiny pseudo-random jitter, like a phone-shot photo.
  const wob = (seed: string, amp: number) =>
    (random(`${seed}-${Math.floor(f / 4)}`) - 0.5) * amp;

  // Slow pan down the document across the whole short (the loop hook). Gentle:
  // the paper must still fill the frame on the final beat, not drift away.
  const pan = interpolate(f, [fps * 0.8, durationInFrames - 4], [0, -height * 0.2], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  // The meme caption owns the opening beat, then fades so the paper panning up
  // never collides with it.
  const captionOpacity = interpolate(
    f,
    [durationInFrames * 0.5, durationInFrames * 0.68],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <div style={{ position: "absolute", inset: 0, background: "#0a0a0c", overflow: "hidden" }}>
      {/* Top meme caption — typewriter serif on black, like a tumblr/9gag repost */}
      <div
        style={{
          position: "absolute",
          top: 90,
          left: 40,
          right: 40,
          zIndex: 3,
          textAlign: "center",
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: 52,
          lineHeight: 1.25,
          color: "#f3f0e8",
          textShadow: "0 2px 12px rgba(0,0,0,0.9)",
          opacity: captionOpacity,
        }}
      >
        {script.visual.headline}
      </div>

      {/* The "photographed" document */}
      <div
        style={{
          position: "absolute",
          top: 320,
          left: 70,
          right: 70,
          transform: `translateY(${pan + wob("y", 5)}px) translateX(${wob("x", 4)}px) rotate(${-1.6 + wob("r", 0.5)}deg)`,
        }}
      >
        <div
          style={{
            background: "linear-gradient(173deg, #f5f1e4 0%, #ece6d2 55%, #e2dbc4 100%)",
            borderRadius: 6,
            boxShadow: "0 30px 80px rgba(0,0,0,0.85), inset 0 0 90px rgba(120,100,60,0.18)",
            padding: "70px 64px 90px",
          }}
        >
          <div
            style={{
              fontFamily: "Georgia, 'Times New Roman', serif",
              fontWeight: 700,
              fontSize: 54,
              color: "#181410",
              textDecoration: "underline",
              marginBottom: 40,
            }}
          >
            {script.visual.subject}
          </div>
          {rows.map((r, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                gap: 26,
                fontFamily: "'Courier New', monospace",
                fontWeight: 700,
                fontSize: 54,
                lineHeight: 1.9,
                color: "#231d15",
              }}
            >
              <span>{r.label}:</span>
              <span>{r.tag}</span>
              {r.note ? (
                <span style={{ color: "#8a2f22", fontSize: 38, alignSelf: "center" }}>{r.note}</span>
              ) : null}
            </div>
          ))}
          {/* CLASSIFIED stamp */}
          <div
            style={{
              position: "absolute",
              top: 30,
              right: 26,
              fontFamily: BODY,
              fontWeight: 900,
              fontSize: 40,
              letterSpacing: 6,
              color: "rgba(160,30,25,0.75)",
              border: "5px solid rgba(160,30,25,0.75)",
              borderRadius: 8,
              padding: "6px 18px",
              transform: "rotate(8deg)",
            }}
          >
            CONFIDENTIAL
          </div>
        </div>
      </div>

      {/* Phone-photo vignette + film grain */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 4,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse at 50% 45%, transparent 52%, rgba(0,0,0,0.55) 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 5,
          pointerEvents: "none",
          opacity: 0.09,
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
};
