import { loadConfig } from "../lib/config.mjs";
import { runClaudeJson } from "../lib/claude.mjs";
import { todayStr } from "../lib/paths.mjs";
import { loadPlan, savePlan, matchId, FIRE_OFFSET_MS, MATCH_MINUTES } from "../lib/matches.mjs";

// Fetch the day's World Cup 2026 fixtures + kickoff times so the matchday watcher
// knows WHEN to react to each match. Run once per day (lazily on the first tick).
// Returns the saved plan: each match carries kickoffMs / endMs / fireMs (epoch)
// so the cheap watcher never has to parse times or call Claude again.

const SYSTEM =
  "You are a football fixtures scout. Using WebSearch/WebFetch you report the " +
  "EXACT kickoff date-times (in UTC, ISO 8601) of FIFA World Cup 2026 matches on " +
  "a given day. You return ONLY one minified JSON object — no markdown.";

function buildPrompt(date) {
  return [
    `Date: ${date}. List EVERY FIFA World Cup 2026 match whose kickoff is on ${date} (local host time), PLUS any that kick off in the early hours of the next day.`,
    `For each, give the kickoff instant in UTC as ISO 8601 (e.g. "2026-06-13T19:00:00Z"). Host venues are in US/Canada/Mexico time zones (UTC-4 to UTC-7); convert their local kickoff to UTC carefully.`,
    `Return ONLY this JSON: {"date":"${date}","matches":[{"home":"","away":"","kickoff_utc":"ISO8601","group":"A-L"}]}`,
    `Use ONLY the real, verifiable fixture list. If you cannot find the schedule, return {"date":"${date}","matches":[]}. Return the JSON now.`,
  ].join("\n");
}

export async function fetchFixtures({ date = todayStr(), logger = console, force = false } = {}) {
  const existing = force ? null : loadPlan(date);
  if (existing) {
    logger.info(`[fixtures] cached ${date}: ${existing.matches.length} fixture(s)`);
    return existing;
  }

  const cfg = loadConfig();
  let res;
  try {
    res = await runClaudeJson({
      system: SYSTEM,
      prompt: buildPrompt(date),
      model: cfg.claude?.model,
      allowedTools: ["WebSearch", "WebFetch"],
      timeoutMs: 600000,
      retries: 1,
    });
  } catch (e) {
    logger.error(`[fixtures] failed: ${e?.message || e}`);
    throw e;
  }

  const raw = Array.isArray(res?.matches) ? res.matches : [];
  const matches = raw
    .map((m) => {
      const kickoffMs = Date.parse(m?.kickoff_utc);
      if (!m?.home || !m?.away || !Number.isFinite(kickoffMs)) return null;
      return {
        id: matchId(m.home, m.away, date),
        home: String(m.home),
        away: String(m.away),
        group: String(m.group || ""),
        kickoffMs,
        endMs: kickoffMs + MATCH_MINUTES * 60 * 1000,
        fireMs: kickoffMs + FIRE_OFFSET_MS,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.kickoffMs - b.kickoffMs);

  const plan = savePlan(date, matches);
  logger.info(`[fixtures] ${date}: ${matches.length} fixture(s) planned`);
  for (const m of matches) {
    logger.info(`[fixtures]   ${m.home} v ${m.away} — fire ${new Date(m.fireMs).toISOString()}`);
  }
  return plan;
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

if (process.argv[1]?.endsWith("00c-fixtures.mjs")) {
  fetchFixtures({ date: arg("date") || undefined, force: process.argv.includes("--force") })
    .then((p) => console.log(JSON.stringify(p, null, 2)))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
