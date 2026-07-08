import React from "react";
import { useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { DISPLAY, BODY } from "../fonts";
import { rgba, readableOn } from "../theme";
import type { Script } from "../types";

function teamsFrom(subject: string, headline: string): [string, string] {
  const src = (subject || headline || "").trim();
  const m = src.split(/\s+(?:vs\.?|v\.?|x|-|–|—)\s+/i);
  if (m.length >= 2 && m[0].trim() && m[1].trim()) {
    return [m[0].trim(), m[1].trim()];
  }
  return [src || "Home", "Away"];
}

// Each fact = one team row. Pull a trailing number out for a "points" column.
function parseRow(fact: string) {
  const txt = (fact || "").trim();
  const m = txt.match(/(\d+)\s*$/);
  const val = m ? m[1] : "";
  const name = (m ? txt.slice(0, m.index).trim() : txt).replace(/[·:\-–—]\s*$/, "").trim();
  return { name: name || txt, val };
}

export const Scoreboard: React.FC<{ script: Script }> = ({ script }) => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const { subject, headline, bigStat, bigStatLabel, accent } = script.visual;

  const pop = spring({ frame: f, fps, config: { damping: 13, mass: 0.9 } });
  const [home, away] = teamsFrom(subject, headline);
  const score = bigStat || "0-0";

  // Ticking match clock: ramps 90:00 -> 90+N over the composition.
  const stoppage = Math.min(
    9,
    Math.max(0, Math.round(interpolate(f, [0, durationInFrames - 1], [0, 7], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }))),
  );
  const clockText = stoppage > 0 ? `90+${stoppage}'` : "90:00";
  const clockPulse = 1 + 0.04 * Math.sin((f / fps) * 9);
  const danger = stoppage >= 4;

  // Standings table: prefer structured rows (label=team, tag=pts/record), else
  // fall back to parsing facts.
  const structured = Array.isArray(script.rows)
    ? script.rows.filter((r) => r && r.label)
    : [];
  const rows = structured.length
    ? structured.slice(0, 5).map((r) => ({ name: r.label, val: (r.tag || "").trim() }))
    : (Array.isArray(script.facts) ? script.facts.filter(Boolean) : [])
        .slice(0, 5)
        .map(parseRow);

  // Payoff: one row jumps up + glows in the last ~25% of the comp.
  const revealStart = Math.floor(durationInFrames * 0.75);
  const reveal = interpolate(f, [revealStart, durationInFrames - 1], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  // The decisive row is the last one — it climbs to the top.
  const jumpIdx = rows.length ? rows.length - 1 : -1;

  return (
    <div
      style={{
        position: "absolute",
        top: 180,
        width: "100%",
        padding: "0 64px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      }}
    >
      {/* Broadcast scoreboard panel */}
      <div
        style={{
          width: "100%",
          background: "rgba(10,10,14,0.62)",
          border: `2px solid ${rgba(accent, 0.55)}`,
          borderRadius: 28,
          padding: "26px 30px 30px",
          boxShadow: `0 24px 80px rgba(0,0,0,0.5)`,
          transform: `scale(${interpolate(pop, [0, 1], [0.92, 1])})`,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 14,
          }}
        >
          <div
            style={{
              fontFamily: BODY,
              fontWeight: 800,
              fontSize: 28,
              letterSpacing: 4,
              color: "#fff",
              opacity: 0.85,
              textTransform: "uppercase",
            }}
          >
            Live
          </div>
          <div
            style={{
              fontFamily: DISPLAY,
              fontSize: 46,
              color: danger ? readableOn(accent) : "#fff",
              background: danger ? accent : rgba(accent, 0.18),
              border: `2px solid ${rgba(accent, 0.7)}`,
              borderRadius: 14,
              padding: "4px 20px",
              letterSpacing: 2,
              transform: `scale(${clockPulse})`,
              boxShadow: danger ? `0 0 36px ${accent}` : "none",
            }}
          >
            {clockText}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div
            style={{
              flex: 1,
              fontFamily: DISPLAY,
              fontSize: 64,
              color: "#fff",
              textTransform: "uppercase",
              lineHeight: 0.95,
              textAlign: "left",
              wordBreak: "break-word",
            }}
          >
            {home}
          </div>
          <div
            style={{
              fontFamily: DISPLAY,
              fontSize: 96,
              color: accent,
              textShadow: `0 0 50px ${accent}`,
              letterSpacing: 2,
              whiteSpace: "nowrap",
              padding: "0 6px",
            }}
          >
            {score}
          </div>
          <div
            style={{
              flex: 1,
              fontFamily: DISPLAY,
              fontSize: 64,
              color: "#fff",
              textTransform: "uppercase",
              lineHeight: 0.95,
              textAlign: "right",
              wordBreak: "break-word",
            }}
          >
            {away}
          </div>
        </div>

        {bigStatLabel ? (
          <div
            style={{
              fontFamily: BODY,
              fontWeight: 800,
              fontSize: 30,
              letterSpacing: 3,
              color: accent,
              textTransform: "uppercase",
              textAlign: "center",
              marginTop: 16,
            }}
          >
            {bigStatLabel}
          </div>
        ) : null}
      </div>

      {/* Mini standings table */}
      {rows.length ? (
        <div
          style={{
            width: "100%",
            background: "rgba(10,10,14,0.62)",
            border: "1px solid rgba(255,255,255,0.10)",
            borderRadius: 24,
            padding: "20px 22px",
            marginTop: 26,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div
            style={{
              fontFamily: BODY,
              fontWeight: 800,
              fontSize: 26,
              letterSpacing: 5,
              color: "#fff",
              opacity: 0.7,
              textTransform: "uppercase",
              marginBottom: 6,
            }}
          >
            Group Table
          </div>
          {rows.map((row, i) => {
            const rowSpring = spring({
              frame: f - 8 - i * 5,
              fps,
              config: { damping: 14, mass: 0.8 },
            });
            const enterX = interpolate(rowSpring, [0, 1], [-40, 0]);
            const enterO = interpolate(rowSpring, [0, 1], [0, 1]);

            const isPayoff = i === jumpIdx;
            // Decisive row climbs upward (negative Y) as it overtakes.
            const climb = isPayoff ? interpolate(reveal, [0, 1], [0, -78]) : 0;
            const glow = isPayoff ? reveal : 0;
            const rank = isPayoff
              ? Math.round(interpolate(reveal, [0, 1], [i + 1, 1]))
              : i + 1;

            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 16,
                  padding: "12px 16px",
                  borderRadius: 14,
                  background: isPayoff
                    ? rgba(accent, 0.1 + 0.25 * glow)
                    : "rgba(255,255,255,0.05)",
                  border: isPayoff
                    ? `2px solid ${rgba(accent, 0.3 + 0.6 * glow)}`
                    : "2px solid rgba(255,255,255,0.06)",
                  boxShadow: isPayoff ? `0 0 ${40 * glow}px ${rgba(accent, glow)}` : "none",
                  transform: `translateX(${enterX}px) translateY(${climb}px)`,
                  opacity: enterO,
                  position: "relative",
                  zIndex: isPayoff ? 2 : 1,
                }}
              >
                <div
                  style={{
                    fontFamily: DISPLAY,
                    fontSize: 38,
                    color: isPayoff ? accent : "#fff",
                    width: 48,
                    textAlign: "center",
                  }}
                >
                  {rank}
                </div>
                <div
                  style={{
                    flex: 1,
                    fontFamily: BODY,
                    fontWeight: 700,
                    fontSize: 36,
                    color: "#fff",
                    textTransform: "uppercase",
                    letterSpacing: 1,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {row.name}
                </div>
                {row.val ? (
                  <div
                    style={{
                      fontFamily: DISPLAY,
                      fontSize: 40,
                      color: isPayoff ? readableOn(accent) : "#fff",
                      background: isPayoff ? rgba(accent, 0.4 + 0.6 * glow) : "rgba(255,255,255,0.08)",
                      borderRadius: 10,
                      padding: "2px 16px",
                      minWidth: 44,
                      textAlign: "center",
                    }}
                  >
                    {row.val}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {script.cta ? (
        <div
          style={{
            fontFamily: BODY,
            fontWeight: 800,
            fontSize: 34,
            letterSpacing: 2,
            color: readableOn(accent),
            background: accent,
            padding: "10px 28px",
            borderRadius: 100,
            marginTop: 26,
            textAlign: "center",
            textTransform: "uppercase",
            opacity: interpolate(reveal, [0, 1], [0.85, 1]),
          }}
        >
          {script.cta}
        </div>
      ) : null}
    </div>
  );
};
