import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, loadData } from "../lib/config.mjs";
import { agentPrompt } from "../lib/agents.mjs";
import { runClaudeJson } from "../lib/claude.mjs";
import { ScriptSchema } from "../lib/schema.mjs";
import { shortDir, todayStr, slugify } from "../lib/paths.mjs";
import { loadStandings, rankTeams } from "../lib/standings.mjs";

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

function pickWeighted(angles) {
  const total = angles.reduce((s, a) => s + (a.weight || 1), 0);
  let r = Math.random() * total;
  for (const a of angles) {
    r -= a.weight || 1;
    if (r <= 0) return a;
  }
  return angles[0];
}

const HEX6 = /^#?[0-9a-fA-F]{6}$/;

// --- Frame-0 hook gate -----------------------------------------------------
// The first spoken sentence decides retention on Shorts. Reject openers that
// greet or merely name the matchup/topic, and force ONE rewrite with corrective
// feedback so the hook is a question or a shocking number/claim.
const HOOK_GREETING =
  /^\s*(hey|hi|hello|welcome|so|ok|okay|alright|today|in this (video|short)|let'?s|what'?s up)\b/i;
// "Brazil vs England", "Spain against Morocco", "USA take on Mexico" — a bare matchup label.
const HOOK_MATCHUP =
  /^\s*[\p{L}.''-]+(?:\s+[\p{L}.''-]+){0,2}\s+(?:vs\.?|versus|against|take on|takes on|face|faces|meet|meets)\s+/iu;
// At least one curiosity/shock device must be present in the opener.
// Real digits are a strong device; spelled-out small numbers ("two teams") are
// too weak to count, so they are deliberately excluded.
const HOOK_DEVICE =
  /(\?|\d|\bnever\b|\bnobody\b|\bno one\b|\bonly\b|\bfirst\b|\blast\b|\bmost\b|\bfewest\b|\byoungest\b|\boldest\b|\brecord\b|\bshock|\bstun|\bended?\b|\bknocked out\b|\beliminat|\bunbeaten\b)/i;

function firstSentence(text) {
  const t = String(text || "").trim();
  const m = t.match(/^.*?[.!?](\s|$)/);
  return (m ? m[0] : t).trim();
}

function isWeakHook(narration) {
  const fs = firstSentence(narration);
  if (!fs || fs.length < 8) return true;
  if (HOOK_GREETING.test(fs)) return true;
  if (HOOK_MATCHUP.test(fs)) return true;
  // A flat declarative that merely names the topic (no number/question/trigger).
  return !HOOK_DEVICE.test(fs);
}

export async function generateScript({
  angleId = null,
  topic = null,
  outDir = null,
  used = [],
  logger = console,
} = {}) {
  const cfg = loadConfig();
  const allAngles = loadData("angles.json");
  const teams = loadData("teams.json").teams;

  // Two-phase content plan: before kickoff (2026-06-11) run pre/evergreen
  // attention-builders; once the tournament starts, auto-pivot to post-match
  // reaction angles. An explicit --angle always wins (for testing any angle).
  const KICKOFF = Date.parse("2026-06-11T00:00:00Z");
  const phase = Date.now() >= KICKOFF ? "during" : "pre";
  const inPhase = (a) => {
    const t = a.timing || "evergreen";
    if (t === "evergreen") return true;
    return phase === "pre" ? t === "pre" : t === "post";
  };
  const pool = allAngles.filter(inPhase);
  const angles = pool.length ? pool : allAngles;
  const angle = angleId
    ? allAngles.find((a) => a.id === angleId) || angles[0]
    : pickWeighted(angles);

  // For the cumulative power ranking, inject the live standings so the 1-48
  // ranking uses real numbers (points / goal diff / stage reached).
  let topicText = topic;
  if (angle.id === "power_ranking" && !topicText) {
    const ranked = rankTeams(loadStandings());
    if (ranked.length >= 4) {
      const top = ranked
        .slice(0, 6)
        .map(
          (t, n) =>
            `${n + 1}. ${t.team} (${t.points}pts, GD ${t.gd >= 0 ? "+" : ""}${t.gd}, ${t.stage})`,
        )
        .join("; ");
      topicText = `Tier-rank these World Cup 2026 teams by cumulative performance so far (REAL current standings): ${top}. Tier S to F.`;
    }
  }

  const system = agentPrompt("shorts-scriptwriter");
  const avoid = used.slice(-40).join("; ");
  const userPrompt = [
    `Angle: ${angle.id} (${angle.label}).`,
    `Preferred template: ${angle.template}.`,
    `Guidance: ${angle.hint}`,
    topicText
      ? `Specific topic to cover: ${topicText}.`
      : `Pick one fresh, original topic that fits the angle.`,
    avoid ? `Do NOT repeat these recently-used subjects/topics: ${avoid}.` : "",
    `Return the single JSON object now.`,
  ]
    .filter(Boolean)
    .join("\n");

  logger.info(`[script] angle=${angle.id} template=${angle.template}`);
  const callOnce = (prompt) =>
    runClaudeJson({ system, prompt, model: cfg.claude?.model, timeoutMs: 240000 });

  let script = ScriptSchema.parse(await callOnce(userPrompt));

  // Frame-0 hook gate: if the opener is weak, regenerate ONCE with explicit
  // corrective feedback. The first ~2 seconds decide whether viewers stay.
  if (isWeakHook(script.narration)) {
    logger.info(
      `[script] weak hook -> "${firstSentence(script.narration).slice(0, 70)}" — regenerating once`,
    );
    const fixPrompt = [
      userPrompt,
      "",
      "REJECTED — your previous opening line was a weak hook: it greeted, or merely named the matchup/topic, with no number, question, or shocking claim.",
      "REWRITE the whole JSON so the FIRST spoken sentence of `narration` is EITHER a provocative question OR a shocking number/stat/record/claim that opens an instant curiosity gap.",
      "NEVER open with 'X vs Y', 'X against Y', a greeting, or a sentence that just states the topic. Lead with the most surprising TRUE fact inside the topic.",
      "Keep everything else compliant with the contract. Return the full JSON object only.",
    ].join("\n");
    try {
      const s2 = ScriptSchema.parse(await callOnce(fixPrompt));
      script = s2; // corrective pass wins — it had targeted guidance
      if (isWeakHook(script.narration))
        logger.warn(`[script] hook still weak after retry — keeping best effort`);
      else
        logger.info(
          `[script] hook fixed -> "${firstSentence(script.narration).slice(0, 70)}"`,
        );
    } catch (e) {
      logger.warn(
        `[script] hook retry failed (non-fatal, keeping first pass): ${e?.message || e}`,
      );
    }
  }

  // --- normalize ---
  script.angle = script.angle || angle.id;
  // Force the angle's template (the model doesn't always know the newer ones).
  script.template = angle.template || script.template;
  script.visual.country = (script.visual.country || "").toUpperCase().slice(0, 3);
  let accent = (script.visual.accent || "").trim();
  if (!HEX6.test(accent)) {
    const t = teams[script.visual.country];
    accent = (t && t.colors && t.colors[0]) || "#1FA34A";
  }
  if (accent[0] !== "#") accent = "#" + accent;
  script.visual.accent = accent;
  script.est_seconds = Math.min(80, Math.max(8, Math.round(script.est_seconds || 30)));

  const dir =
    outDir ||
    shortDir(
      todayStr(),
      slugify(script.title_working || script.visual.subject || angle.id),
    );
  writeFileSync(join(dir, "script.json"), JSON.stringify(script, null, 2));
  logger.info(`[script] wrote ${join(dir, "script.json")}`);
  return { script, dir };
}

if (process.argv[1]?.endsWith("01-script.mjs")) {
  generateScript({ angleId: arg("angle"), topic: arg("topic"), outDir: arg("out") })
    .then(({ dir }) => console.log("DONE", dir))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
