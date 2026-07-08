import { fetchMatchDigest } from "../steps/00-digest.mjs";

// ---------------------------------------------------------------------------
// VIRAL GOAL PICKER. The daily model produces exactly ONE goal short, and it
// must be the goal from the day's MOST viral / most-talked-about match — not
// the biggest-brand match. The digest (00-digest.mjs) already returns
// `talking_points` ORDERED BY virality (most-discussed first, each tagged with a
// `type` like wonder_goal | upset | late_winner | …). So "most viral match" =
// the first talking_point that maps to a real, already-fired fixture in our
// plan. No extra AI ranking is needed — we just walk the digest in order.
// ---------------------------------------------------------------------------

// Same alias collapsing as match-react.mjs / matches.mjs so digest spellings
// ("Türkiye", "Korea Republic") map onto matchplan spellings.
const ALIASES = {
  turkiye: "turkey",
  trkiye: "turkey",
  korearepublic: "southkorea",
  republicofkorea: "southkorea",
  irrepublicofiran: "iran",
  bosniaandherzegovina: "bosniaherzegovina",
};
const norm = (s) => {
  const t = String(s || "").normalize("NFD").toLowerCase().replace(/[^a-z]/g, "");
  return ALIASES[t] || t;
};

const hasBoth = (text, home, away) => {
  const t = norm(text);
  return t.includes(norm(home)) && t.includes(norm(away));
};
const hasEither = (text, home, away) => {
  const t = norm(text);
  return t.includes(norm(home)) || t.includes(norm(away));
};

// True when the day's #1 (most viral) talking point is a clear screamer — a
// wonder goal or last-gasp winner is extremely unlikely to be topped later, so
// we commit to it immediately instead of waiting for the whole slate to finish.
export function hotScreamer(digest) {
  const tp = digest?.talking_points?.[0];
  return !!tp && ["wonder_goal", "late_winner"].includes(String(tp.type || "").toLowerCase());
}

// All candidate fixtures of the current night, across BOTH the today and
// yesterday plans. Matches kick off in US time zones (UTC-4..-7), so a US-evening
// match finishes when it is already the NEXT calendar day in Turkey (UTC+3) —
// it lives in a different plan file than Turkey's "today". Combining both plans
// is what makes "all of tonight's matches" correct regardless of the US↔TR
// offset. (Fire times are absolute epoch ms, so they're timezone-agnostic.)
export function candidateMatches({ todayPlan, yPlan }) {
  return [...(yPlan?.matches || []), ...(todayPlan?.matches || [])].filter(
    (m) => m && Number.isFinite(m.fireMs),
  );
}

// True once EVERY candidate fixture of the night has fired (none upcoming) — the
// slate is done, the digest reflects the whole night, so the #1 talking point is
// genuinely the night's most-talked-about goal. Operates on the COMBINED
// today+yesterday candidate set so a US-evening match that rolled into Turkey's
// next day is still counted.
export function slateSettled(candidates, now) {
  if (!candidates?.length) return false;
  return candidates.every((m) => m.fireMs <= now);
}

// The slate's date = the plan date (US matchday) of the LAST match to fire. The
// daily goal cover id is keyed by THIS, not Turkey's clock, so it stays one goal
// per night even across the Turkey midnight rollover (no double production).
export function slateDate(candidates, fallback) {
  let latest = null;
  for (const m of candidates || []) if (!latest || m.fireMs > latest.fireMs) latest = m;
  return (latest?.id && latest.id.slice(-10)) || fallback;
}

// Pick the most viral FIRED match of the day. Returns { id, home, away,
// matchDate, tp } or null if no fired candidate maps to a talking point.
//   - candidates = today + yesterday plan matches whose fire time has passed
//   - digest can be passed in to reuse a single fetch (tick already needs it)
export async function pickViralMatch({
  todayPlan,
  yPlan,
  date,
  now,
  digest = null,
  exclude = [], // match ids already produced this night — skip them
  logger = console,
}) {
  const dg = digest || (await fetchMatchDigest({ date, logger }));
  const tps = dg?.talking_points || [];
  if (!tps.length) {
    logger.info?.("[goal-pick] no talking points in digest — nothing to pick");
    return null;
  }

  const excludeSet = new Set(exclude || []);
  const candidates = [...(yPlan?.matches || []), ...(todayPlan?.matches || [])].filter(
    (m) => m && Number.isFinite(m.fireMs) && m.fireMs <= now && !excludeSet.has(m.id),
  );
  if (!candidates.length) return null;

  const resolve = (m, tp) => {
    const matchDate = (m.id && m.id.slice(-10)) || date;
    logger.info?.(
      `[goal-pick] most viral: ${m.home} v ${m.away} (type=${tp.type || "?"}) ← "${String(tp.match || tp.moment || "").slice(0, 60)}"`,
    );
    return { id: m.id, home: m.home, away: m.away, matchDate, tp };
  };

  // Pass 1 (strong): a talking point whose `match` names BOTH teams of a fired
  // fixture. Walk in virality order → first hit is the most viral match.
  for (const tp of tps) {
    const hit = candidates.find((m) => hasBoth(tp.match || "", m.home, m.away));
    if (hit) return resolve(hit, tp);
  }
  // Pass 2 (loose): match/moment names EITHER team (covers digests that label a
  // talking point only by the scorer's side).
  for (const tp of tps) {
    const hit = candidates.find(
      (m) => hasEither(tp.match || "", m.home, m.away) || hasEither(tp.moment || "", m.home, m.away),
    );
    if (hit) return resolve(hit, tp);
  }
  logger.info?.("[goal-pick] no fired fixture matched any talking point yet");
  return null;
}
