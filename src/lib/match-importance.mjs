import { loadConfig } from "./config.mjs";

// Rank a matchday's fixtures by "marquee value" so the limited daily output goes
// to the biggest matches: the top N get a goal short, the top M get a fan short.
// Score = sum of both teams' weights (+ host bonus). Bigger names = more reach.

const norm = (s) =>
  String(s || "").normalize("NFD").toLowerCase().replace(/[^a-z]/g, "");

// Built-in tiers (override/extend via config.fanBroadcast.favorites: {Team: weight}).
const TIER = {
  // Tier A — global giants & high-CPM/high-Shorts consumption regions
  argentina: 6, brazil: 6, france: 6, england: 6, spain: 6, germany: 6,
  portugal: 6, usa: 6, unitedstates: 6, mexico: 6, turkey: 6, turkiye: 6,
  netherlands: 5, japan: 5, southkorea: 5,
  // Tier B — strong/popular & high-engagement
  italy: 4, belgium: 4, croatia: 4, uruguay: 4, morocco: 4, colombia: 4,
  indonesia: 4, canada: 3, senegal: 3, denmark: 3, switzerland: 3,
  nigeria: 3, ghana: 3, norway: 3,
  ecuador: 2, poland: 2, serbia: 2, australia: 2,
};
const HOSTS = new Set(["usa", "unitedstates", "mexico", "canada"]);

export function teamWeight(name) {
  const cfg = loadConfig();
  const favs = cfg.fanBroadcast?.favorites || {};
  // config favorites take priority (keyed by display name)
  for (const [k, v] of Object.entries(favs)) {
    if (norm(k) === norm(name)) return Number(v) || 1;
  }
  const t = norm(name);
  let w = TIER[t] || 1;
  if (HOSTS.has(t)) w += 1;
  return w;
}

export function matchScore(m) {
  return teamWeight(m.home) + teamWeight(m.away);
}

// The more marquee side of a match — whose fan we feature (more recognizable
// fan = more reach). Tie → the home team.
export function favoredTeam(m) {
  return teamWeight(m.away) > teamWeight(m.home) ? m.away : m.home;
}

// Return a Map(matchId -> rank) where rank 0 is the biggest match of the day.
export function rankMatches(matches = []) {
  const ranked = [...matches]
    .filter((m) => m && m.id)
    .map((m) => ({
      id: m.id,
      // The single biggest team in the match. Sorting by this FIRST guarantees
      // any match featuring a giant (Argentina/Brazil/France/England/Spain/
      // Germany/Portugal = 6) outranks every match without one — so a giant's
      // game is always picked first. Total score is the tiebreaker; if no giant
      // plays, this naturally falls back to "the most popular match of the day".
      top: Math.max(teamWeight(m.home), teamWeight(m.away)),
      score: matchScore(m),
      kickoffMs: m.kickoffMs || 0,
    }))
    .sort((a, b) => b.top - a.top || b.score - a.score || a.kickoffMs - b.kickoffMs);
  const map = new Map();
  ranked.forEach((r, i) => map.set(r.id, i));
  return map;
}
