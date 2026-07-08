import { loadConfig } from "../lib/config.mjs";
import { runClaudeJson } from "../lib/claude.mjs";
import { todayStr } from "../lib/paths.mjs";
import { loadStandings, saveStandings } from "../lib/standings.mjs";

// Refresh the cumulative World Cup 2026 standings (all 48 teams) from the web
// via claude + WebSearch, so the "power ranking / 1-48" content stays accurate
// as the tournament unfolds. Best-effort: on failure or before kickoff it keeps
// the existing standings (returns empty until matches are played).
const SYSTEM =
  "You are a football data scout. Using WebSearch/WebFetch you report the CURRENT " +
  "cumulative FIFA World Cup 2026 standings for ALL teams (still in + eliminated). " +
  "You return ONLY one minified JSON object — no markdown, no commentary.";

function buildPrompt(date) {
  return [
    `Date: ${date}. Get the current FIFA World Cup 2026 standings/results so far (cumulative across every match played).`,
    `Return ONLY this JSON:`,
    `{"teams":[{"team":"","group":"A-L","played":0,"points":0,"gf":0,"ga":0,"gd":0,"stage":"group|r32|r16|qf|sf|final|champion","eliminated":false}]}`,
    `Use ONLY real, verifiable data. gd = gf - ga. stage = the furthest round the team has reached/is in. If the tournament has NOT started yet, return {"teams":[]}.`,
    `Return the JSON now.`,
  ].join("\n");
}

export async function updateStandings({ date = todayStr(), logger = console } = {}) {
  const cfg = loadConfig();
  let res;
  try {
    res = await runClaudeJson({
      system: SYSTEM,
      prompt: buildPrompt(date),
      model: cfg.claude?.model,
      allowedTools: ["WebSearch", "WebFetch"],
      // 48-team standings is the heaviest WebSearch task. Like the digest, the
      // real fix is config.claude.permissionMode=bypassPermissions (the old
      // call hung on the WebFetch gate); 10 min + a single retry is headroom.
      timeoutMs: 600000,
      retries: 1,
    });
  } catch (e) {
    logger.warn(`[standings] failed (non-fatal): ${e?.message || e}`);
    return loadStandings();
  }

  const teams = Array.isArray(res?.teams) ? res.teams.filter((t) => t && t.team) : [];
  if (!teams.length) {
    logger.info("[standings] no data yet (tournament not started)");
    return loadStandings();
  }

  const data = {
    date,
    teams: teams.map((t) => {
      const gf = Number(t.gf) || 0;
      const ga = Number(t.ga) || 0;
      return {
        team: String(t.team),
        group: String(t.group || ""),
        played: Number(t.played) || 0,
        points: Number(t.points) || 0,
        gf,
        ga,
        gd: t.gd != null ? Number(t.gd) : gf - ga,
        stage: String(t.stage || "group"),
        eliminated: !!t.eliminated,
      };
    }),
  };
  saveStandings(data);
  logger.info(`[standings] updated ${data.teams.length} teams`);
  return data;
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

if (process.argv[1]?.endsWith("00b-standings.mjs")) {
  updateStandings({ date: arg("date") || undefined })
    .then((d) => console.log(`${(d.teams || []).length} teams`))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
