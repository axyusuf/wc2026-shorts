import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, loadConfig } from "../lib/config.mjs";
import { runClaudeJson } from "../lib/claude.mjs";
import { todayStr } from "../lib/paths.mjs";

// Match digest: the "brain" that lets the channel react to what actually
// happened today. Uses claude -p + WebSearch (same capability as factcheck) to
// find the day's finished World Cup 2026 matches and the most-talked-about
// moments, ranked by virality, each mapped to a suggested post-match angle.
// Result is cached per-date so the nightly job fetches once. Any failure is
// non-fatal: it returns an empty digest and the pipeline falls back to
// evergreen content (it never crashes the batch).

const SYSTEM =
  "You are a football news scout for a faceless, automated FIFA World Cup 2026 " +
  "YouTube Shorts channel. Using WebSearch/WebFetch you find what ACTUALLY happened " +
  "in World Cup 2026 matches on a given date and identify the most viral, most " +
  "argued-about moments. You return ONLY one minified JSON object — no markdown, no commentary.";

function buildPrompt(date) {
  return [
    `Date: ${date}. The FIFA World Cup 2026 is hosted by USA / Canada / Mexico (starts 2026-06-11).`,
    `Use WebSearch/WebFetch to find every World Cup 2026 match that FINISHED in the LAST 36 HOURS (i.e. on ${date} OR the evening before it) and the moments fans are talking about most. IMPORTANT: host venues are in US/Canada/Mexico time zones (UTC-4 to UTC-7), so an evening kickoff often gets reported/dated to the previous calendar day — DO count those. Prefer the most RECENT finished matches; do not list matches that have not kicked off yet (those are "scheduled").`,
    `Return ONLY this JSON shape:`,
    `{"date":"${date}","matches":[{"home":"","away":"","score":"","status":"finished|live|scheduled"}],"talking_points":[{"moment":"one concrete factual sentence about the incident","type":"var|red_card|penalty|late_winner|wonder_goal|quote|upset|group_decided|other","match":"Home X-Y Away","why_viral":"why fans are arguing about it","suggested_angle":"var_verdict|red_card_tracker|penalty_board|stoppage_swing|goal_geometry|manager_quote|three_numbers|group_verdict|match_moment_hero"}]}`,
    `Always derive at least one talking_point from each FINISHED match. Crucially, the talking_point for a finished match MUST focus on the most important, spectacular, or key GOAL scored in that match (who scored, the minute, and describe the play vividly). If the match had NO goals (e.g. a 0-0 draw or no goals in regular/extra time), the talking_point MUST focus on the clearest missed opportunity of the match (e.g., a missed penalty, hitting the woodwork, or a spectacular save/open goal miss). Do NOT write general summaries of the match; write specifically about the goal or the miss. If a GROUP finished or a team ADVANCED / was ELIMINATED, add a talking_point (type "group_decided", suggested_angle "group_verdict") with the real final standings in the moment.`,
    `Rules: order talking_points by how viral/discussed they are (most first), max 5. Use ONLY real, verifiable events — NEVER invent matches, scores, players, or moments. If NO World Cup 2026 match finished in the last 36 hours, return "matches":[] and "talking_points":[].`,
    `Return the JSON now.`,
  ].join("\n");
}

export async function fetchMatchDigest({
  date = todayStr(),
  logger = console,
  force = false,
} = {}) {
  const cfg = loadConfig();
  const cachePath = join(ROOT, "data", `digest-${date}.json`);

  let cached = null;
  if (existsSync(cachePath)) {
    try {
      cached = JSON.parse(readFileSync(cachePath, "utf8"));
    } catch {
      /* corrupt cache — refetch */
    }
  }

  // Rate-limit check: only fetch if cache doesn't exist, we aren't forcing, OR we are forcing but last fetch was > 15m ago
  const isRecent = cached && cached.lastFetchedMs && (Date.now() - cached.lastFetchedMs < 15 * 60 * 1000);
  if (cached && (!force || isRecent)) {
    if (force && isRecent) {
      logger.info(
        `[digest] Force-refresh skipped: cache is recent (fetched ${Math.round((Date.now() - cached.lastFetchedMs) / 1000)}s ago)`,
      );
    } else {
      logger.info(
        `[digest] cached ${date}: ${cached.talking_points?.length || 0} talking point(s)`,
      );
    }
    return cached;
  }

  let res;
  try {
    res = await runClaudeJson({
      system: SYSTEM,
      prompt: buildPrompt(date),
      model: cfg.claude?.model,
      allowedTools: ["WebSearch", "WebFetch"],
      // Two reasons the old call always failed: (1) no --permission-mode, so
      // claude.exe hung on the WebFetch permission gate until the timeout;
      // (2) the 240s limit was too short anyway (a real run takes ~6 min of
      // searching). Fix (1) is config.claude.permissionMode=bypassPermissions;
      // here we give a 10 min budget + a single retry as headroom.
      timeoutMs: 600000,
      retries: 1,
    });
  } catch (e) {
    logger.warn(`[digest] failed (non-fatal): ${e?.message || e}`);
    // Save a placeholder so we don't spam the API on consecutive ticks
    const fallback = {
      date,
      lastFetchedMs: Date.now(),
      matches: cached?.matches || [],
      talking_points: cached?.talking_points || [],
      failed: true
    };
    try {
      writeFileSync(cachePath, JSON.stringify(fallback, null, 2));
    } catch {
      /* ignore cache write errors */
    }
    return fallback;
  }

  const digest = {
    date,
    lastFetchedMs: Date.now(),
    matches: Array.isArray(res?.matches) ? res.matches : [],
    talking_points: Array.isArray(res?.talking_points)
      ? res.talking_points.slice(0, 5)
      : [],
  };
  try {
    writeFileSync(cachePath, JSON.stringify(digest, null, 2));
  } catch {
    /* ignore cache write errors */
  }
  logger.info(
    `[digest] ${date}: ${digest.matches.length} match(es), ${digest.talking_points.length} talking point(s)`,
  );
  return digest;
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

if (process.argv[1]?.endsWith("00-digest.mjs")) {
  fetchMatchDigest({
    date: arg("date") || undefined,
    force: process.argv.includes("--force"),
  })
    .then((d) => console.log(JSON.stringify(d, null, 2)))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
