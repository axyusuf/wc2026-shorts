import React from "react";
import { useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { DISPLAY, BODY } from "../fonts";
import type { Script } from "../types";

// 6-second LOOP-BAIT infographic (the "Night Owl" format): one bold graphic —
// a VS duel, a clue quiz or a stat list — fully readable within a single 6s
// loop. No narration, no captions: the video loops while the title and the
// comment-bait line do the talking. Everything animates in fast (< 1s) and
// then HOLDS, so a loop restart reads as a punchy re-pop, not a jump cut.

const panel: React.CSSProperties = {
  background: "rgba(255,255,255,0.07)",
  border: "2px solid rgba(255,255,255,0.14)",
  borderRadius: 28,
  padding: "34px 44px",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 24,
};

export const LoopBait: React.FC<{ script: Script }> = ({ script }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const accent = script.visual.accent || "#1FA34A";
  const rows = Array.isArray(script.rows) ? script.rows.slice(0, 8) : [];
  const duel = rows.length === 2;
  // Compact mode for long leaderboards (6-8 rows, e.g. the Golden Boot race):
  // tighter panels + smaller type so 8 rows fit above the verdict line. Lists
  // of 5 or fewer keep the exact original look.
  const compact = rows.length > 5;

  const pop = (delayFrames: number) =>
    spring({ frame: f - delayFrames, fps, config: { damping: 13, mass: 0.7 } });

  const headIn = pop(0);
  const verdictIn = pop(Math.round(fps * 0.9));

  return (
    <div style={{ position: "absolute", inset: 0, padding: "150px 70px 130px" }}>
      {/* Hook headline */}
      <div
        style={{
          fontFamily: DISPLAY,
          fontSize: script.visual.headline.length > 34 ? 92 : 112,
          lineHeight: 1.02,
          color: "#fff",
          textAlign: "center",
          textTransform: "uppercase",
          textShadow: `0 0 60px ${accent}`,
          transform: `scale(${interpolate(headIn, [0, 1], [0.6, 1])})`,
          opacity: headIn,
        }}
      >
        {script.visual.headline}
      </div>

      {duel ? (
        // ---- VS duel: two big panels with a slamming VS badge between ----
        <div
          style={{
            marginTop: 90,
            display: "flex",
            flexDirection: "column",
            gap: 36,
            alignItems: "stretch",
          }}
        >
          {rows.map((r, i) => {
            const s = pop(Math.round(fps * (0.35 + i * 0.35)));
            return (
              <React.Fragment key={i}>
                {i === 1 ? (
                  <div
                    style={{
                      alignSelf: "center",
                      fontFamily: DISPLAY,
                      fontSize: 86,
                      color: accent,
                      transform: `scale(${interpolate(pop(Math.round(fps * 0.55)), [0, 1], [2.2, 1])})`,
                      opacity: pop(Math.round(fps * 0.55)),
                      textShadow: "0 6px 30px rgba(0,0,0,0.6)",
                      margin: "-6px 0",
                    }}
                  >
                    VS
                  </div>
                ) : null}
                <div
                  style={{
                    ...panel,
                    transform: `translateX(${interpolate(s, [0, 1], [i === 0 ? -700 : 700, 0])}px)`,
                    opacity: s,
                  }}
                >
                  <div style={{ fontFamily: DISPLAY, fontSize: 72, color: "#fff" }}>
                    {r.label}
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontFamily: DISPLAY, fontSize: 96, color: accent, lineHeight: 1 }}>
                      {r.tag}
                    </div>
                    {r.note ? (
                      <div
                        style={{
                          fontFamily: BODY,
                          fontWeight: 700,
                          fontSize: 32,
                          color: "rgba(255,255,255,0.75)",
                        }}
                      >
                        {r.note}
                      </div>
                    ) : null}
                  </div>
                </div>
              </React.Fragment>
            );
          })}
        </div>
      ) : (
        // ---- Stacked list: clues / stats / bracket steps, staggered in ----
        <div
          style={{
            marginTop: compact ? 50 : 80,
            display: "flex",
            flexDirection: "column",
            gap: compact ? 16 : 30,
          }}
        >
          {rows.map((r, i) => {
            const s = pop(Math.round(fps * (0.3 + i * (compact ? 0.18 : 0.28))));
            return (
              <div
                key={i}
                style={{
                  ...panel,
                  ...(compact ? { padding: "18px 36px", borderRadius: 22 } : {}),
                  transform: `translateY(${interpolate(s, [0, 1], [90, 0])}px)`,
                  opacity: s,
                }}
              >
                <div
                  style={{
                    fontFamily: BODY,
                    fontWeight: 800,
                    fontSize: compact ? 38 : 46,
                    color: "#fff",
                    flex: 1,
                    lineHeight: 1.15,
                  }}
                >
                  {compact ? `${i + 1}. ${r.label}` : r.label}
                </div>
                {r.note && compact ? (
                  <div
                    style={{
                      fontFamily: BODY,
                      fontWeight: 700,
                      fontSize: 26,
                      color: "rgba(255,255,255,0.65)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {r.note}
                  </div>
                ) : null}
                {r.tag ? (
                  <div
                    style={{
                      fontFamily: DISPLAY,
                      fontSize: compact ? 54 : 70,
                      color: accent,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {r.tag}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {/* Comment-bait line, pinned to the bottom */}
      {script.verdict ? (
        <div
          style={{
            position: "absolute",
            left: 70,
            right: 70,
            bottom: 140,
            textAlign: "center",
            fontFamily: BODY,
            fontWeight: 800,
            fontSize: 52,
            color: "#fff",
            background: `linear-gradient(90deg, transparent, ${accent}44, transparent)`,
            padding: "18px 0",
            borderRadius: 20,
            opacity: verdictIn,
            transform: `translateY(${interpolate(verdictIn, [0, 1], [50, 0])}px)`,
          }}
        >
          {script.verdict}
        </div>
      ) : null}
    </div>
  );
};
