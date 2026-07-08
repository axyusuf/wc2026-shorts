import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./config.mjs";
import { slugify } from "./paths.mjs";

// State for the per-match reaction pipeline (replaces the single nightly batch).
//
//  - matchplan-<date>.json : the day's fixtures with computed fire times. Built
//    once per day (lazily, on the first matchday tick) so the cheap 30-min
//    watcher knows WHEN each match should be reacted to without re-calling
//    Claude every tick.
//  - covered-matches.json  : the durable ledger of matches we've already turned
//    into a short (or given up on), so a match is never double-produced.

const PLAN_PATH = (date) => join(ROOT, "data", `matchplan-${date}.json`);
const COVERED_PATH = join(ROOT, "data", "covered-matches.json");

// Real group-stage matches run ~115 min wall-clock; we wait a further ~45 min so
// the result has settled and the digest's web sources have published it before
// firing. Tunable here.
export const MATCH_MINUTES = 115;
export const SETTLE_MINUTES = 10;
export const FIRE_OFFSET_MS = (MATCH_MINUTES + SETTLE_MINUTES) * 60 * 1000;
// Stop retrying a match this long after its fire time (e.g. it was postponed or
// no source ever published a usable moment) so we don't burn Claude forever.
export const GIVE_UP_MS = 8 * 60 * 60 * 1000;

export function matchId(home, away, date) {
  return slugify(`${home}-vs-${away}-${date}`);
}

// --- match plan (per day) ---
export function loadPlan(date) {
  const p = PLAN_PATH(date);
  if (!existsSync(p)) return null;
  try {
    const plan = JSON.parse(readFileSync(p, "utf8"));
    return Array.isArray(plan?.matches) ? plan : null;
  } catch {
    return null;
  }
}

export function savePlan(date, matches) {
  const plan = { date, matches };
  writeFileSync(PLAN_PATH(date), JSON.stringify(plan, null, 2));
  return plan;
}

// --- covered ledger ---
export function loadCovered() {
  if (!existsSync(COVERED_PATH)) return { matches: [] };
  try {
    const l = JSON.parse(readFileSync(COVERED_PATH, "utf8"));
    return Array.isArray(l?.matches) ? l : { matches: [] };
  } catch {
    return { matches: [] };
  }
}

const ALIASES = {
  turkiye: "turkey",
  trkiye: "turkey",
  korearepublic: "southkorea",
  republicofkorea: "southkorea",
  irrepublicofiran: "iran",
  bosniaandherzegovina: "bosniaherzegovina",
};

const norm = (s) => {
  const t = String(s || "")
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  return ALIASES[t] || t;
};

export function isMatchupEqual(id1, id2) {
  const parts1 = id1.split("-vs-");
  const parts2 = id2.split("-vs-");
  if (parts1.length < 2 || parts2.length < 2) return false;

  const team1_a = parts1[0];
  const team1_b = parts1[1].replace(/-\d{4}-\d{2}-\d{2}$/, "");

  const team2_a = parts2[0];
  const team2_b = parts2[1].replace(/-\d{4}-\d{2}-\d{2}$/, "");

  const t1 = [norm(team1_a), norm(team1_b)].sort();
  const t2 = [norm(team2_a), norm(team2_b)].sort();

  return t1[0] === t2[0] && t1[1] === t2[1];
}

export function isCovered(id) {
  return loadCovered().matches.some((m) => m.id === id || isMatchupEqual(m.id, id));
}

export function markCovered(id, info = {}) {
  const led = loadCovered();
  if (led.matches.some((m) => m.id === id || isMatchupEqual(m.id, id))) return led;
  led.matches.push({ id, at: new Date().toISOString(), ...info });
  led.matches = led.matches.slice(-500);
  writeFileSync(COVERED_PATH, JSON.stringify(led, null, 2));
  return led;
}
