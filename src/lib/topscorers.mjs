import "./dns-fix.mjs"; // resilient DNS first (uploads/APIs)
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, loadConfig } from "./config.mjs";
import { OUTPUT, todayStr, slugify } from "./paths.mjs";
import { runClaudeJson } from "./claude.mjs";
import { renderShort } from "../steps/04-render.mjs";
import { uploadShort } from "../steps/07-upload.mjs";

// ---------------------------------------------------------------------------
// TOP SCORERS (Golden Boot race) — a per-match extra short: the current WC2026
// top-8 scorer table as a 7s loop-bait leaderboard (LoopBait template, compact
// 8-row mode). $0: no TTS, no fal.
//
// Repetition guard (the mistake that killed the old channel): the table is
// hashed and a new short is produced ONLY when the top-8 actually changed since
// the last upload. Several matches ending with no top-8 goal → no new video.
//
// Facts must be REAL: primary source is Claude CLI + WebSearch; if Claude is
// limited we fall back to the last-known cached table (which the unchanged-hash
// gate then skips) — there is NO made-up evergreen leaderboard.
// ---------------------------------------------------------------------------

const STATE_PATH = join(ROOT, "data", "topscorers.json");

// Two leaderboard stats share one module: the Golden Boot race (goals) and the
// assist-kings race. Each has its own change-hash gate, cached table and
// per-match cover id — an assist doesn't retrigger the goals board and vice versa.
const STATS = {
  goals: {
    what: "Golden Boot race (top goal scorers)",
    unit: "tournament goals only, not career",
    tag: "goal count",
    tiebreak: "on equal goals order by assists then minutes if known",
    headlineEx: "WC2026 GOLDEN BOOT RACE",
    verdictEx: "Who wins the Golden Boot? 👇",
    pickLine: "Golden Boot pick",
    fallbackHeadline: "WC2026 GOLDEN BOOT RACE",
    fallbackVerdict: "Who wins the Golden Boot? 👇",
    fallbackTitle: (leader) => `${leader} leads the WC2026 Golden Boot 😳🔥 #football #fifaworldcup2026`,
    fallbackDesc: "The World Cup 2026 Golden Boot race right now.\nWho finishes top scorer? Comment your pick 👇",
    accent: "#ffd21f",
    extraTags: ["golden boot", "top scorer"],
  },
  assists: {
    what: "assist leaders (most assists)",
    unit: "tournament assists only, not career",
    tag: "assist count",
    tiebreak: "on equal assists order by goals then minutes if known",
    headlineEx: "WC2026 ASSIST KINGS",
    verdictEx: "Best playmaker of the WC? 👇",
    pickLine: "assist-king pick",
    fallbackHeadline: "WC2026 ASSIST KINGS",
    fallbackVerdict: "Best playmaker of the WC? 👇",
    fallbackTitle: (leader) => `${leader} leads the WC2026 assist race 😳🎯 #football #fifaworldcup2026`,
    fallbackDesc: "The World Cup 2026 assist race right now.\nWho finishes top playmaker? Comment your pick 👇",
    accent: "#37b7f3",
    extraTags: ["assist king", "most assists", "playmaker"],
  },
};

const buildSystem = (st) => `You build a 7-second looping YouTube Short: the CURRENT FIFA World Cup 2026 ${st.what} as one bold leaderboard graphic. NO narration; the table IS the video.
FIRST use WebSearch to find the CURRENT, REAL World Cup 2026 standings for this stat (${st.unit}).
Then return ONLY a JSON object with EXACTLY these fields:
{
  "headline": "on-screen hook, <= 40 chars, e.g. '${st.headlineEx}'",
  "rows": [ { "label": "PLAYER SURNAME + flag emoji, <= 24 chars", "tag": "${st.tag}, digits only", "note": "optional tiebreak/context <= 16 chars" } ],
  "verdict": "bottom comment-bait line, <= 40 chars, e.g. '${st.verdictEx}'",
  "title": "YouTube title <= 90 chars: curiosity/debate hook about the race + 1-2 emoji 😳🔥⚽👑🎯 + '#football #fifaworldcup2026'",
  "description": "2-3 short lines: tease the tightest battle in the race, end asking viewers to comment their ${st.pickLine} 👇",
  "tags": ["5-10 short tags"],
  "accent": "#hex accent color"
}
Row rules:
- EXACTLY 8 rows, ranked by ${st.tag} descending (the REAL current top 8; ${st.tiebreak}).
- label = SURNAME in CAPS + the player's national flag emoji. tag = ${st.tag}.
- Every number must be real and current. Keep every string SHORT — phone screen.`;

// ROBUST content hash: the gate must not care HOW Claude formatted the table,
// only WHO has HOW MANY. Labels are stripped to bare A-Z (no emoji/accents/
// punctuation) and the rows are SORTED, so a swapped tie order ("Messi, Mbappé"
// vs "Mbappé, Messi") or a cosmetic label tweak can never read as "changed"
// and slip a duplicate video onto the channel.
function hashRows(rows) {
  const s = rows
    .map((r) => {
      const name = String(r.label || "")
        .normalize("NFD")
        .toUpperCase()
        .replace(/[^A-Z]/g, "");
      const n = String(r.tag || "").replace(/[^0-9]/g, "");
      return `${name}=${n}`;
    })
    .sort()
    .join("|");
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return String(h);
}

// COUNT-BASED change gate (2026-07-07). The hash above still catches exact
// duplicates, but WebSearch noise in the TIE TAIL (which of five 3-assist
// players fills row 8) used to flip the hash and slip a near-duplicate video
// out (two identical "Olise 5" assist shorts on 2026-07-07). The tournament is
// almost over — a new short is now justified ONLY when a NUMBER moves:
//   - a player already on the board has a different count, or
//   - a player breaks in ABOVE the old tie line (count > previous minimum).
// A different name at the same minimum count is tie-roster noise, not news.
const normName = (label) =>
  String(label || "").normalize("NFD").toUpperCase().replace(/[^A-Z]/g, "");
const rowCount = (r) => Number(String(r?.tag || "").replace(/[^0-9]/g, "")) || 0;
function countsChanged(prevRows, newRows) {
  const prev = new Map(prevRows.map((r) => [normName(r.label), rowCount(r)]));
  if (!prev.size) return true;
  const prevMin = Math.min(...prev.values());
  for (const r of newRows) {
    const name = normName(r.label);
    const n = rowCount(r);
    if (prev.has(name)) {
      if (prev.get(name) !== n) return true;
    } else if (n > prevMin) return true;
  }
  return false;
}

function loadState() {
  try {
    return JSON.parse(readFileSync(STATE_PATH, "utf8"));
  } catch {
    return {};
  }
}

// Same takedown-prone-word scrub as loopbait (original code-drawn graphic — no
// "AI animation" marker needed).
const BANNED = /\b(highlights?|full\s+match|footage|live\s+stream|livestream|replay|broadcast)\b/gi;
const scrub = (s) => String(s || "").replace(BANNED, "").replace(/\s{2,}/g, " ").trim();

export async function produceTopScorersShort({
  date = todayStr(),
  stat = "goals",
  force = false,
  noUpload = false,
  logger = console,
} = {}) {
  const cfg = loadConfig();
  const st = STATS[stat] || STATS.goals;
  const state = loadState();
  // Per-stat sub-state; a legacy flat file (pre-assists) is treated as "goals".
  const sub = state[stat] || (stat === "goals" && state.lastHash ? state : {});

  let content = null;
  try {
    content = await runClaudeJson({
      system: buildSystem(st),
      prompt:
        `Today: ${date}\n` +
        `Search the current World Cup 2026 ${st.what} standings and generate the leaderboard JSON now.`,
      model: cfg.claude?.model,
      allowedTools: ["WebSearch"],
      timeoutMs: 240000,
    });
    if (!content?.headline || !Array.isArray(content?.rows) || content.rows.length < 5)
      throw new Error("incomplete JSON from model");
  } catch (e) {
    logger.warn(`[topscorers:${stat}] generation failed (${e?.message || e})`);
    if (Array.isArray(sub.lastContent?.rows) && sub.lastContent.rows.length >= 5) {
      logger.warn(`[topscorers:${stat}] using last-known cached table`);
      content = sub.lastContent;
    } else {
      // No real data available — a factual leaderboard must never be invented.
      return { ok: false, skipped: "no-data" };
    }
  }

  const rows = content.rows.slice(0, 8);
  const hash = hashRows(rows);
  if (!force && hash === sub.lastHash) {
    logger.info(`[topscorers:${stat}] top-8 unchanged since last upload — skipping (repetition guard)`);
    return { ok: false, skipped: "unchanged" };
  }
  // Count gate: even a "different" table only warrants a video when an actual
  // goal/assist NUMBER changed (see countsChanged above).
  const prevRows = Array.isArray(sub.lastContent?.rows) ? sub.lastContent.rows : null;
  if (!force && prevRows && !countsChanged(prevRows, rows)) {
    logger.info(`[topscorers:${stat}] counts unchanged (only tie-tail roster differs) — skipping`);
    return { ok: false, skipped: "unchanged" };
  }
  // Cooldown belt-and-braces: even a "changed" table within 3h of the last
  // upload for this stat is suspicious (WebSearch noise / cosmetic diffs can
  // fake a change). Real table movement needs a finished match anyway, and two
  // near-identical leaderboards in one evening is exactly what suppressed the
  // old channel. --force bypasses for manual runs.
  const GAP_MS = 3 * 60 * 60 * 1000;
  if (!force && sub.updatedAt && Date.now() - Date.parse(sub.updatedAt) < GAP_MS) {
    logger.info(`[topscorers:${stat}] last upload < 3h ago — cooldown skip`);
    return { ok: false, skipped: "cooldown" };
  }

  const seconds = 7;
  const slug = slugify(`top${stat}-${date}-${hash.slice(0, 6)}`);
  const dir = join(OUTPUT, date, slug);
  mkdirSync(dir, { recursive: true });

  const script = {
    angle: "top_scorers",
    template: "LoopBait",
    title_working: scrub(content.title || content.headline),
    narration: "",
    visual: {
      headline: scrub(content.headline).slice(0, 44) || st.fallbackHeadline,
      subject: "",
      country: "",
      bigStat: "",
      bigStatLabel: "",
      accent: /^#[0-9a-f]{6}$/i.test(content.accent || "") ? content.accent : st.accent,
    },
    cta: "",
    facts: [],
    est_seconds: seconds,
    rows: rows.map((r) => ({
      // Tag-sequence flags (England/Scotland/Wales 🏴...) render as a black
      // blob in headless Chromium — strip them; two-letter flags render fine.
      label: scrub(r.label).replace(/\u{1F3F4}[\u{E0000}-\u{E007F}]*/gu, "").trim().slice(0, 26),
      tag: scrub(r.tag || "").slice(0, 6),
      note: scrub(r.note || "").slice(0, 18),
    })),
    verdict: scrub(content.verdict || st.fallbackVerdict).slice(0, 44),
  };
  writeFileSync(join(dir, "script.json"), JSON.stringify(script, null, 2));
  writeFileSync(
    join(dir, "words.json"),
    JSON.stringify({ words: [], durationMs: seconds * 1000 }, null, 2),
  );

  await renderShort({ dir, logger });
  const mp4 = join(dir, "video.mp4");

  const leader = rows[0] || {};
  const meta = {
    title: scrub(content.title).slice(0, 100) || st.fallbackTitle(scrub(leader.label)),
    description:
      (scrub(content.description) || st.fallbackDesc) +
      "\n\nOriginal animated graphic — World Cup 2026.\n#Shorts #WorldCup2026 #Football",
    tags: Array.from(
      new Set(
        [...(content.tags || []), ...st.extraTags, ...(cfg.baseTags || [])].map((t) =>
          String(t).toLowerCase(),
        ),
      ),
    ).slice(0, 18),
    hashtags: ["#Shorts", "#WorldCup2026", "#Football"],
  };
  writeFileSync(join(dir, "meta.json"), JSON.stringify(meta, null, 2));
  logger.info(`[topscorers:${stat}] meta: ${meta.title}`);

  // Remember the table so the next match only triggers on a real change, and
  // cache the content as the Claude-limited fallback. Per-stat sub-state; a
  // legacy flat file is MIGRATED into "goals", never dropped (dropping it once
  // cost the goals hash and let a duplicate video through on 2026-07-06).
  const nextState = {};
  for (const key of Object.keys(STATS)) {
    if (state[key]) nextState[key] = state[key];
    else if (key === "goals" && state.lastHash)
      nextState.goals = { lastHash: state.lastHash, lastContent: state.lastContent, updatedAt: state.updatedAt };
  }
  nextState[stat] = { lastHash: hash, lastContent: content, updatedAt: new Date().toISOString() };
  writeFileSync(STATE_PATH, JSON.stringify(nextState, null, 2));

  // Subject dedup ledger (shared across the factory).
  try {
    const usedPath = join(ROOT, "data", "used.json");
    const used = existsSync(usedPath) ? JSON.parse(readFileSync(usedPath, "utf8")) : { subjects: [] };
    used.subjects = [...(used.subjects || []), `top${stat}: ${meta.title}`].slice(-200);
    writeFileSync(usedPath, JSON.stringify(used, null, 2));
  } catch {
    /* non-fatal */
  }

  try {
    const desk = "C:\\Users\\bgook\\Desktop\\WC2026-Shorts-Uploads";
    if (!existsSync(desk)) mkdirSync(desk, { recursive: true });
    copyFileSync(mp4, join(desk, `${date}_${slug}.mp4`));
  } catch (e) {
    logger.warn(`[topscorers:${stat}] desktop copy failed (non-fatal): ${e?.message || e}`);
  }

  let upload = null;
  if (cfg.upload?.enabled && !noUpload) {
    try {
      upload = await uploadShort({ dir, logger });
    } catch (e) {
      logger.error(`[topscorers:${stat}] upload failed (will retry via backlog): ${e?.message || e}`);
    }
  }

  logger.info(`[topscorers:${stat}] ===== DONE -> ${mp4}${upload?.url ? ` -> ${upload.url}` : ""} =====`);
  return { ok: existsSync(mp4), dir, mp4, title: meta.title, stat, upload };
}

if (process.argv[1]?.endsWith("topscorers.mjs")) {
  const si = process.argv.indexOf("--stat");
  produceTopScorersShort({
    date: todayStr(),
    stat: si >= 0 ? process.argv[si + 1] : "goals",
    force: process.argv.includes("--force"),
    noUpload: process.argv.includes("--no-upload"),
  })
    .then((r) =>
      r.skipped
        ? console.log("SKIPPED", r.skipped)
        : console.log("DONE", r.title, "->", r.mp4, r.upload?.url || ""),
    )
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
