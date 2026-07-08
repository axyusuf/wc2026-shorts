import React from "react";
import { useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { DISPLAY, BODY } from "../fonts";
import { rgba, darken, lighten, readableOn } from "../theme";
import type { Script } from "../types";

type Row = { team: string; reason: string; tier?: string };

// Split a fact like "Brazil: elite attack" into team + reason. Falls back
// gracefully when there is no colon, dash, or reason present.
function parseRow(fact: string): Row {
  const raw = (fact || "").trim();
  if (!raw) return { team: "", reason: "" };
  const m = raw.match(/^([^:–—\-]+)[\s]*[:–—\-][\s]*(.*)$/);
  if (m) return { team: m[1].trim(), reason: (m[2] || "").trim() };
  return { team: raw, reason: "" };
}

const TIERS = ["S", "A", "B", "C", "C", "C"];

// Distinct tier colors. The accent is woven in via gradients/borders below.
function tierColor(letter: string, accent: string) {
  switch (letter) {
    case "S":
      return "#E5B23B"; // gold
    case "A":
      return "#E8702A"; // orange
    case "B":
      return "#2E78D6"; // blue
    case "C":
      return "#3FA66A"; // green
    case "D":
      return "#7A6BD6"; // violet
    case "F":
      return "#D6453B"; // red
    default:
      return lighten(accent, 0.05);
  }
}

export const TierList: React.FC<{ script: Script }> = ({ script }) => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const { headline, subject, accent } = script.visual;

  const facts = Array.isArray(script.facts) ? script.facts : [];
  const structured = Array.isArray(script.rows)
    ? script.rows.filter((r) => r && r.label)
    : [];
  const rows: Row[] = (
    structured.length
      ? structured.map((r) => ({
          team: r.label,
          reason: r.note || "",
          tier: (r.tag || "").toUpperCase().slice(0, 1),
        }))
      : facts.map(parseRow).filter((r) => r.team)
  ).slice(0, 6);

  const titleText =
    (headline && headline.trim()) || (subject && subject.trim()) || "Tier List";

  // Title pops in immediately on frame 0.
  const titlePop = spring({ frame: f, fps, config: { damping: 13, mass: 0.9 } });

  // End-beat caption reveals in the last ~20% of the composition.
  const capStart = Math.floor(durationInFrames * 0.8);
  const capIn = interpolate(f, [capStart, capStart + 18], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        top: 230,
        width: "100%",
        padding: "0 64px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      }}
    >
      {/* Accent pill label */}
      <div
        style={{
          fontFamily: BODY,
          fontWeight: 800,
          fontSize: 32,
          letterSpacing: 6,
          color: readableOn(accent),
          background: accent,
          padding: "8px 24px",
          borderRadius: 100,
          textTransform: "uppercase",
          transform: `scale(${interpolate(titlePop, [0, 1], [0.7, 1])})`,
        }}
      >
        Tier List
      </div>

      {/* Headline */}
      <div
        style={{
          fontFamily: DISPLAY,
          fontSize: 80,
          color: "#fff",
          marginTop: 22,
          textAlign: "center",
          lineHeight: 0.96,
          textTransform: "uppercase",
        }}
      >
        {titleText}
      </div>

      {/* Rows panel */}
      <div
        style={{
          marginTop: 44,
          width: "100%",
          background: "rgba(10,10,14,0.62)",
          borderRadius: 32,
          padding: rows.length ? "28px 26px" : "40px 26px",
          border: `2px solid ${rgba(accent, 0.35)}`,
          display: "flex",
          flexDirection: "column",
          gap: 18,
        }}
      >
        {rows.length ? (
          rows.map((row, i) => {
            const letter = (row.tier || TIERS[i] || "C").toUpperCase();
            const col = tierColor(letter, accent);
            const delay = 8 + i * 7;
            const rs = spring({
              frame: f - delay,
              fps,
              config: { damping: 14, mass: 0.7 },
            });
            const x = interpolate(rs, [0, 1], [-260, 0]);
            const op = interpolate(rs, [0, 1], [0, 1]);

            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 22,
                  transform: `translateX(${x}px)`,
                  opacity: op,
                  background: rgba(col, 0.12),
                  borderRadius: 18,
                  padding: "12px 16px",
                  borderLeft: `6px solid ${col}`,
                }}
              >
                {/* Tier-letter badge */}
                <div
                  style={{
                    flex: "0 0 auto",
                    width: 92,
                    height: 92,
                    borderRadius: 16,
                    background: `linear-gradient(160deg, ${lighten(
                      col,
                      0.18,
                    )}, ${darken(col, 0.22)})`,
                    border: `3px solid ${rgba("#FFFFFF", 0.85)}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: `0 0 34px ${rgba(col, 0.6)}`,
                  }}
                >
                  <span
                    style={{
                      fontFamily: DISPLAY,
                      fontSize: 64,
                      lineHeight: 1,
                      color: readableOn(col),
                    }}
                  >
                    {letter}
                  </span>
                </div>

                {/* Team + reason */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    minWidth: 0,
                    flex: 1,
                  }}
                >
                  <div
                    style={{
                      fontFamily: DISPLAY,
                      fontSize: 44,
                      color: "#fff",
                      lineHeight: 1.0,
                      textTransform: "uppercase",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {row.team}
                  </div>
                  {row.reason ? (
                    <div
                      style={{
                        fontFamily: BODY,
                        fontWeight: 700,
                        fontSize: 34,
                        color: "#fff",
                        opacity: 0.88,
                        marginTop: 6,
                        lineHeight: 1.1,
                      }}
                    >
                      {row.reason}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })
        ) : (
          <div
            style={{
              fontFamily: BODY,
              fontWeight: 700,
              fontSize: 38,
              color: "#fff",
              opacity: 0.9,
              textAlign: "center",
            }}
          >
            {subject || "Ranking the contenders"}
          </div>
        )}
      </div>

      {/* End-beat caption (last ~20%) */}
      <div
        style={{
          marginTop: 36,
          opacity: capIn,
          transform: `translateY(${interpolate(capIn, [0, 1], [20, 0])}px)`,
          fontFamily: DISPLAY,
          fontSize: 50,
          color: readableOn(accent),
          background: accent,
          padding: "14px 36px",
          borderRadius: 16,
          textTransform: "uppercase",
          letterSpacing: 1,
          textAlign: "center",
        }}
      >
        Who did I rank too low?
      </div>
    </div>
  );
};
