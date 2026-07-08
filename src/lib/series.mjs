import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./config.mjs";

// Episodic "series" accelerator: a deterministic queue of {angle, topic}
// episodes (e.g. Group A->L power rankings) that advances 1+ per nightly run so
// viewers binge and subscribe to follow along. State (the cursor) persists in
// data/series.json. All best-effort — a missing/corrupt file just disables it.
const PATH = join(ROOT, "data", "series.json");

export function loadSeries() {
  if (!existsSync(PATH)) return null;
  try {
    const s = JSON.parse(readFileSync(PATH, "utf8"));
    if (!Array.isArray(s.episodes) || !s.episodes.length) return null;
    s.cursor = Number.isInteger(s.cursor) ? s.cursor : 0;
    s.perRun = Number.isInteger(s.perRun) && s.perRun > 0 ? s.perRun : 1;
    return s;
  } catch {
    return null;
  }
}

// Pull the next episode and advance the cursor (wraps around at the end).
export function nextEpisode(s) {
  if (!s?.episodes?.length) return null;
  const ep = s.episodes[s.cursor % s.episodes.length];
  s.cursor = (s.cursor + 1) % s.episodes.length;
  return ep;
}

// Parallel queue for the daily Kling "hero" video (e.g. one group-hype clip per
// day, in sync with the ranking series). Advances its own cursor.
export function nextHero(s) {
  if (!s?.heroEpisodes?.length) return null;
  const c = Number.isInteger(s.heroCursor) ? s.heroCursor : 0;
  const ep = s.heroEpisodes[c % s.heroEpisodes.length];
  s.heroCursor = (c + 1) % s.heroEpisodes.length;
  return ep;
}

export function saveSeries(s) {
  if (!s) return;
  try {
    writeFileSync(PATH, JSON.stringify(s, null, 2));
  } catch {
    /* ignore */
  }
}
