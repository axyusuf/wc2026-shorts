import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./config.mjs";

// Cumulative tournament standings tracker. data/standings.json holds every
// team's running record (points, goal diff, stage reached, eliminated) so the
// channel can produce the "1-48 power ranking" / "best eliminated vs worst
// survivor" content across the whole tournament. Populated by 00b-standings.mjs.
const PATH = join(ROOT, "data", "standings.json");

const STAGE_ORDER = {
  champion: 7,
  final: 6,
  sf: 5,
  qf: 4,
  r16: 3,
  r32: 2,
  group: 1,
};

export function loadStandings() {
  if (!existsSync(PATH)) return { teams: [] };
  try {
    const s = JSON.parse(readFileSync(PATH, "utf8"));
    return { teams: Array.isArray(s.teams) ? s.teams : [] };
  } catch {
    return { teams: [] };
  }
}

export function saveStandings(s) {
  try {
    writeFileSync(PATH, JSON.stringify(s, null, 2));
  } catch {
    /* ignore */
  }
}

// Best-first order: deepest stage reached, then points, goal diff, goals for.
export function rankTeams(s) {
  const t = [...(s?.teams || [])];
  t.sort((a, b) => {
    const sa = STAGE_ORDER[a.stage] || 1;
    const sb = STAGE_ORDER[b.stage] || 1;
    if (sb !== sa) return sb - sa;
    if ((b.points || 0) !== (a.points || 0)) return (b.points || 0) - (a.points || 0);
    if ((b.gd || 0) !== (a.gd || 0)) return (b.gd || 0) - (a.gd || 0);
    return (b.gf || 0) - (a.gf || 0);
  });
  return t;
}

export const remaining = (s) => (s?.teams || []).filter((t) => !t.eliminated);
export const eliminated = (s) => (s?.teams || []).filter((t) => t.eliminated);
export const hasData = (s) =>
  (s?.teams || []).some((t) => (t.played || 0) > 0 || (t.points || 0) > 0);
