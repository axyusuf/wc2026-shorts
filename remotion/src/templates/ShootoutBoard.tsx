import React from "react";
import { useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { DISPLAY, BODY } from "../fonts";
import { rgba, readableOn } from "../theme";
import type { Script } from "../types";

type Kick = "goal" | "miss";

// Split a "Team A vs Team B" style string into two sides.
function twoTeams(primary: string, secondary: string): [string, string] {
  const src = (primary || "").trim();
  const parts = src
    .split(/\s+(?:vs\.?|v\.?|x|–|—|-|·)\s+/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) return [parts[0], parts[1]];
  const alt = (secondary || "")
    .split(/\s+(?:vs\.?|v\.?|x|–|—|-|·)\s+/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 1 && alt.length >= 1) return [parts[0], alt[0]];
  if (alt.length >= 2) return [alt[0], alt[1]];
  return [parts[0] || "Home", alt[0] || "Away"];
}

// Read a goal/miss from a fact line; null if no clear signal.
function kickFromFact(fact: string): Kick | null {
  const t = (fact || "").toLowerCase();
  if (/\b(miss|missed|saved|save|blocked|off|wide|over|post|crossbar)\b/.test(t))
    return "miss";
  if (/\b(goal|scored|score|converted|net|buried|in)\b/.test(t)) return "goal";
  return null;
}

// Build 5 kicks per team. Use facts when they give a signal, else alternate
// toward a clear, suspenseful winner (team A edges it on the last kick).
function buildKicks(facts: string[]): { a: Kick[]; b: Kick[] } {
  const parsed = facts.map(kickFromFact).filter((k): k is Kick => k !== null);
  const a: Kick[] = [];
  const b: Kick[] = [];
  for (let i = 0; i < 10; i++) {
    let k = parsed[i];
    if (!k) {
      // Default rhythm: mostly goals, two misses placed for a tight finish.
      const isB = i % 2 === 1;
      const round = Math.floor(i / 2);
      if (isB && round === 2) k = "miss"; // B misses round 3 -> A can win
      else if (!isB && round === 4) k = "goal"; // A buries the decider
      else k = round === 3 && !isB ? "miss" : "goal";
    }
    if (i % 2 === 0) a.push(k);
    else b.push(k);
  }
  return { a: a.slice(0, 5), b: b.slice(0, 5) };
}

function tally(kicks: Kick[]) {
  return kicks.filter((k) => k === "goal").length;
}

const Slot: React.FC<{
  kick: Kick;
  revealed: boolean;
  s: number;
  accent: string;
}> = ({ kick, revealed, s, accent }) => {
  const scale = revealed ? interpolate(s, [0, 1], [0.2, 1]) : 0.6;
  const goal = kick === "goal";
  const filled = revealed;
  return (
    <div
      style={{
        width: 74,
        height: 74,
        borderRadius: "50%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        transform: `scale(${scale})`,
        background: filled
          ? goal
            ? accent
            : "rgba(220,46,52,0.95)"
          : "rgba(255,255,255,0.10)",
        border: filled
          ? `4px solid ${goal ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.6)"}`
          : "4px solid rgba(255,255,255,0.22)",
        boxShadow: filled
          ? `0 0 26px ${goal ? rgba(accent, 0.8) : "rgba(220,46,52,0.8)"}`
          : "none",
        fontFamily: DISPLAY,
        fontSize: 42,
        color: filled ? (goal ? readableOn(accent) : "#fff") : "transparent",
        lineHeight: 1,
      }}
    >
      {filled ? (goal ? "✓" : "✕") : ""}
    </div>
  );
};

export const ShootoutBoard: React.FC<{ script: Script }> = ({ script }) => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const { headline, subject, accent } = script.visual;
  const facts = Array.isArray(script.facts) ? script.facts : [];

  const [teamA, teamB] = twoTeams(subject, headline);
  
  let a: Kick[] = [];
  let b: Kick[] = [];

  const matchTeam = (label: string, name: string) => {
    const l = (label || "").toLowerCase().trim();
    const n = (name || "").toLowerCase().trim();
    return l === n || n.includes(l) || l.includes(n);
  };

  const kickFromRow = (r: any): Kick => {
    const tag = (r.tag || "").toLowerCase().trim();
    if (tag === "miss") return "miss";
    if (tag === "goal") return "goal";
    return kickFromFact(r.tag || r.note || "") || "goal";
  };

  if (Array.isArray(script.rows) && script.rows.length > 0) {
    const rowsA = script.rows.filter((r) => matchTeam(r.label, teamA));
    const rowsB = script.rows.filter((r) => matchTeam(r.label, teamB));
    a = rowsA.map(kickFromRow);
    b = rowsB.map(kickFromRow);
  } else {
    const parsedKicks = buildKicks(facts);
    a = parsedKicks.a;
    b = parsedKicks.b;
  }

  // Ensure they have exactly 5 kicks each by padding or slicing
  while (a.length < 5) a.push("goal");
  while (b.length < 5) b.push("goal");
  a = a.slice(0, 5);
  b = b.slice(0, 5);

  // Slots fill in interleaved order across the timeline, with the DECISIVE
  // kick (the last filled slot) landing in the final ~25% of the comp.
  const firstShooter = (Array.isArray(script.rows) && script.rows.length > 0 && matchTeam(script.rows[0].label, teamB)) ? "b" : "a";
  const secondShooter = firstShooter === "a" ? "b" : "a";

  const order: Array<{ side: "a" | "b"; idx: number }> = [];
  for (let i = 0; i < 5; i++) {
    order.push({ side: firstShooter, idx: i });
    order.push({ side: secondShooter, idx: i });
  }
  const total = order.length; // 10
  const startFill = Math.round(durationInFrames * 0.18);
  const decisiveStart = Math.round(durationInFrames * 0.75);
  const lastFill = decisiveStart; // final kick begins at the payoff window
  const step = (lastFill - startFill) / Math.max(1, total - 1);

  const revealFrame = (n: number) => startFill + step * n;

  const isRevealed = (side: "a" | "b", idx: number) => {
    const n = order.findIndex((o) => o.side === side && o.idx === idx);
    return f >= revealFrame(n);
  };
  const revealSpring = (side: "a" | "b", idx: number) => {
    const n = order.findIndex((o) => o.side === side && o.idx === idx);
    return spring({
      frame: f - revealFrame(n),
      fps,
      config: { damping: 12, mass: 0.7 },
    });
  };

  const scoreA = a.filter((k, i) => isRevealed("a", i) && k === "goal").length;
  const scoreB = b.filter((k, i) => isRevealed("b", i) && k === "goal").length;

  // Final outcome (full result, used for the stamp verdict).
  const finalA = tally(a);
  const finalB = tally(b);
  const aThrough = finalA >= finalB;

  const titlePop = spring({ frame: f, fps, config: { damping: 13, mass: 0.9 } });
  const titleScale = interpolate(titlePop, [0, 1], [0.92, 1]);

  // Stamp slams in right after the decisive kick resolves.
  const stampStart = decisiveStart + Math.round(fps * 0.35);
  const stamp = spring({
    frame: f - stampStart,
    fps,
    config: { damping: 9, mass: 0.8, stiffness: 140 },
  });
  const stampScale = interpolate(stamp, [0, 1], [2.4, 1]);
  const stampOn = f >= stampStart;

  const Column: React.FC<{
    name: string;
    kicks: Kick[];
    side: "a" | "b";
    score: number;
    through: boolean;
  }> = ({ name, kicks, side, score, through }) => (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 18,
      }}
    >
      <div
        style={{
          fontFamily: DISPLAY,
          fontSize: 48,
          color: "#fff",
          textAlign: "center",
          lineHeight: 0.95,
          textTransform: "uppercase",
          minHeight: 92,
          display: "flex",
          alignItems: "center",
        }}
      >
        {name}
      </div>
      <div
        style={{
          fontFamily: DISPLAY,
          fontSize: 96,
          color: through && stampOn ? accent : "#fff",
          lineHeight: 0.9,
          textShadow: `0 0 40px ${rgba(accent, 0.5)}`,
        }}
      >
        {score}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {kicks.map((k, i) => (
          <Slot
            key={i}
            kick={k}
            revealed={isRevealed(side, i)}
            s={revealSpring(side, i)}
            accent={accent}
          />
        ))}
      </div>
    </div>
  );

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
      <div
        style={{
          fontFamily: BODY,
          fontWeight: 800,
          fontSize: 32,
          letterSpacing: 6,
          color: accent,
          textTransform: "uppercase",
          marginBottom: 18,
        }}
      >
        Penalty Shootout
      </div>
      <div
        style={{
          fontFamily: DISPLAY,
          fontSize: 80,
          color: "#fff",
          textAlign: "center",
          lineHeight: 0.95,
          textTransform: "uppercase",
          transform: `scale(${titleScale})`,
          marginBottom: 36,
        }}
      >
        {headline || `${teamA} vs ${teamB}`}
      </div>

      <div
        style={{
          width: "100%",
          background: "rgba(10,10,14,0.62)",
          border: `2px solid ${rgba(accent, 0.35)}`,
          borderRadius: 36,
          padding: "44px 36px 52px",
          position: "relative",
          boxShadow: "0 30px 90px rgba(0,0,0,0.45)",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start" }}>
          <Column
            name={teamA}
            kicks={a}
            side="a"
            score={scoreA}
            through={aThrough}
          />
          <div
            style={{
              width: 100,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "flex-start",
              paddingTop: 96,
            }}
          >
            <div
              style={{
                fontFamily: DISPLAY,
                fontSize: 56,
                color: "rgba(255,255,255,0.55)",
              }}
            >
              –
            </div>
          </div>
          <Column
            name={teamB}
            kicks={b}
            side="b"
            score={scoreB}
            through={!aThrough}
          />
        </div>

        {stampOn ? (
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: -34,
              display: "flex",
              justifyContent: "center",
              transform: `scale(${stampScale}) rotate(-6deg)`,
              opacity: interpolate(stamp, [0, 0.4, 1], [0, 1, 1]),
            }}
          >
            <div
              style={{
                fontFamily: DISPLAY,
                fontSize: 70,
                letterSpacing: 4,
                color: readableOn(accent),
                background: accent,
                padding: "16px 48px",
                borderRadius: 16,
                textTransform: "uppercase",
                border: "5px solid #fff",
                boxShadow: `0 0 60px ${rgba(accent, 0.8)}`,
                whiteSpace: "nowrap",
              }}
            >
              {aThrough ? `${teamA} Through` : `${teamB} Through`}
            </div>
          </div>
        ) : null}
      </div>

      <div
        style={{
          fontFamily: BODY,
          fontWeight: 700,
          fontSize: 34,
          color: "#fff",
          opacity: interpolate(stamp, [0, 1], [0, 0.85], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          marginTop: 64,
          textAlign: "center",
        }}
      >
        {(aThrough ? teamB : teamA).toUpperCase()} ELIMINATED
      </div>
    </div>
  );
};
