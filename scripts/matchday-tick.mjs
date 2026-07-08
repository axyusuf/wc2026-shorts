import "../src/lib/dns-fix.mjs"; // MUST be first: resilient DNS for uploads/APIs
import { join } from "node:path";
import dns from "node:dns";
import { OUTPUT, todayStr } from "../src/lib/paths.mjs";
import { makeLogger } from "../src/lib/log.mjs";
import { loadConfig } from "../src/lib/config.mjs";
import { fetchFixtures } from "../src/steps/00c-fixtures.mjs";
import { loadPlan, isCovered, markCovered, loadCovered, GIVE_UP_MS } from "../src/lib/matches.mjs";
import { produceMatchShort } from "../src/match-react.mjs";
import { produceFanShortForMatch } from "../src/lib/fan-broadcast.mjs";
import { rankMatches } from "../src/lib/match-importance.mjs";
import {
  pickViralMatch,
  candidateMatches,
  slateDate,
  hotScreamer,
} from "../src/lib/goal-picker.mjs";
import { fetchMatchDigest } from "../src/steps/00-digest.mjs";
import { reuploadBacklog } from "../src/steps/07b-backlog.mjs";

dns.setServers(["8.8.8.8", "8.8.4.4", "1.1.1.1"]);
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder("ipv4first");
}

// The cheap watcher. Scheduled every ~30 min. On most ticks it does NO Claude
// work at all: it reads today's (and yesterday's, for late-night kickoffs) match
// plan and only acts when a match's fire time has passed and it hasn't been
// produced yet. The plan itself is built once per day, lazily, on the first tick
// that finds it missing (one Claude fixtures call/day). This keeps the weekly
// Claude budget for actual match shorts, not for polling.

async function main() {
  const now = Date.now();
  const today = todayStr();
  const yesterday = todayStr(new Date(now - 24 * 60 * 60 * 1000));
  const logger = makeLogger(join(OUTPUT, today, "matchday.log"));

  // Ensure today's plan exists (lazy daily fixtures fetch). Yesterday's plan was
  // built on its own day; if absent we just skip it (no back-fetch).
  let todayPlan = loadPlan(today);
  if (!todayPlan) {
    logger.info(`[tick] no plan for ${today} yet — fetching fixtures`);
    todayPlan = await fetchFixtures({ date: today, logger });
  }
  const yPlan = loadPlan(yesterday);

  const cfg = loadConfig();
  // Daily output (viral-growth format):
  //   - exactly ONE goal short, for the day's MOST VIRAL match (digest-ranked,
  //     produced once the slate settles — see the viral-goal block below)
  //   - FAN_N broadcast fan-cutaway shorts for the biggest FAN_N matches.
  // NO daily recap. goalShortsPerDay = how many viral goal shorts per night.
  const GOAL_N = Math.max(0, cfg.fanBroadcast?.goalShortsPerDay ?? 1);
  const GOAL_ENABLED = GOAL_N >= 1;
  const FAN_N = cfg.fanBroadcast?.fanShortsPerDay ?? 5;
  // One of the FAN_N fan shorts is a "fan-to-hero" short (the woman scores the
  // goal herself, #fantohero viral format). Which match gets it rotates by the
  // slate date, so over the tournament every country's woman cycles through it.
  const HERO_ENABLED = (cfg.fanBroadcast?.heroShortsPerDay ?? 1) >= 1;

  // Rank each day's fixtures by marquee value so the limited output goes to the
  // biggest matches (rank 0 = biggest of that day).
  const rank = new Map();
  for (const p of [yPlan, todayPlan]) {
    if (p?.matches?.length)
      for (const [id, r] of rankMatches(p.matches)) rank.set(id, r);
  }
  const groupOf = new Map();
  for (const p of [yPlan, todayPlan])
    for (const m of p?.matches || []) groupOf.set(m.id, m.group || "");

  const candidates = [
    ...(yPlan?.matches || []),
    ...(todayPlan?.matches || []),
  ].filter((m) => m && Number.isFinite(m.fireMs));

  // Deterministically pick WHICH rank (0..FAN_N-1) is today's fan-to-hero short.
  // Keyed by the slate date so it's stable across ticks but rotates day to day —
  // different matches/countries get the hero treatment over time.
  const fanEligible = candidates.filter((m) => (rank.get(m.id) ?? 99) < FAN_N).length;
  let heroRank = -1;
  if (HERO_ENABLED && fanEligible > 0) {
    const sd = slateDate(candidates, today);
    let hh = 0;
    for (const ch of String(sd)) hh = (hh * 31 + ch.charCodeAt(0)) >>> 0;
    heroRank = hh % Math.min(FAN_N, fanEligible);
  }

  // Build the FAN job list. COST-SAVING RULE: a fan (woman) short is produced
  // ONLY for matches that feature one of the FAVORITE teams (config
  // fanBroadcast.favoriteTeams), and at most FAN_N (=2) per day. On a day with
  // no favorite playing, ZERO fan shorts are made. The single daily GOAL short
  // is NOT per-match — it's chosen by virality in the viral-goal block below.
  const nrmTeam = (s) =>
    String(s || "").normalize("NFD").toLowerCase().replace(/[^a-z]/g, "");
  const favSet = new Set((cfg.fanBroadcast?.favoriteTeams || []).map(nrmTeam));
  const isFavMatch = (m) =>
    favSet.size === 0 || favSet.has(nrmTeam(m.home)) || favSet.has(nrmTeam(m.away));

  const fired = candidates.filter((m) => m.fireMs <= now);
  // Among FIRED favorite matches, take the top FAN_N by marquee rank.
  const favFired = fired
    .filter(isFavMatch)
    .sort((a, b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99))
    .slice(0, FAN_N);

  const jobs = [];
  for (const m of favFired) {
    const r = rank.get(m.id) ?? 99;
    const matchDate = m.id.slice(-10) || today;
    const fanId = `fan-${m.id}`;
    if (!isCovered(fanId)) jobs.push({ kind: "fan", m, r, matchDate, fanId });
  }
  jobs.sort((a, b) => a.m.fireMs - b.m.fireMs);

  if (!jobs.length) {
    const next = candidates
      .filter((m) => m.fireMs > now && isFavMatch(m))
      .sort((a, b) => a.fireMs - b.fireMs)[0];
    logger.info(
      `[tick] no favorite-team fan jobs due. ${next ? `next favorite: ${next.home} v ${next.away} @ ${new Date(next.fireMs).toISOString()}` : "no upcoming favorite-team fixtures"}`,
    );
    // NOTE: do NOT return — the viral-goal block + backlog drain must run EVERY tick.
  }

  // Use the match's plan date (from the ID: "...YYYY-MM-DD"), NOT todayStr():
  // US evening matches finish when it's already the next day in Turkey (UTC+3).
  for (const job of jobs) {
    const { m, matchDate } = job;
    const overdue = now - m.fireMs > GIVE_UP_MS;

    if (job.kind === "fan") {
      if (overdue) {
        logger.warn(`[tick] giving up FAN ${m.home} v ${m.away}`);
        markCovered(job.fanId, { match: `${m.home} v ${m.away} (fan)`, skipped: "timeout", date: matchDate });
        continue;
      }
      const isHero = job.r === heroRank;
      logger.info(`[tick] ${isHero ? "HERO" : "FAN"} short: ${m.home} v ${m.away} (rank ${job.r})`);
      try {
        const r = await produceFanShortForMatch({
          coverId: job.fanId,
          home: m.home,
          away: m.away,
          group: groupOf.get(m.id) || "",
          date: matchDate,
          variantOffset: job.r,
          scene: isHero ? "hero" : null,
          logger,
        });
        logger.info(`[tick] FAN ${m.home} v ${m.away}: ${r.status}`);
      } catch (err) {
        logger.error(`[tick] FAN ${m.home} v ${m.away} crashed: ${err?.message || err}`);
      }
    }
  }

  // ---- The night's single VIRAL goal short --------------------------------
  // Exactly one goal short per night, for the MOST VIRAL / most-talked-about
  // match (not the biggest brand). Keyed by the slate's match date (US matchday)
  // so it stays one goal per night. TIMING: we do NOT wait for the whole slate —
  // once a viral goal is found, a small/low-marquee late match (Australia v Saudi)
  // must NOT delay it. We publish as soon as the picked match is the most viral
  // AND no bigger-or-equal-marquee match is still to come (a smaller match can't
  // out-viral it). We only keep waiting if a genuinely BIGGER match is still
  // unplayed (it could produce the night's real top goal). A clear screamer
  // (wonder goal / last-gasp winner) publishes immediately regardless.
  if (GOAL_ENABLED) {
    const datesToCheck = [];
    if (yPlan?.date) datesToCheck.push(yPlan.date);
    if (todayPlan?.date) datesToCheck.push(todayPlan.date);

    for (const targetDate of datesToCheck) {
      try {
        const slatePlan = targetDate === yPlan?.date ? yPlan : todayPlan;
        const slateCandidates = (slatePlan?.matches || []).filter((m) => m && Number.isFinite(m.fireMs));
        if (!slateCandidates.length) continue;

        // A goal short marks its raw match id covered on success → that IS our
        // per-match "goal produced" record. Count how many of this slate's
        // matches already have a goal, and stop at the GOAL_N/night cap.
        let producedIds = slateCandidates.filter((m) => isCovered(m.id)).map((m) => m.id);
        if (producedIds.length >= GOAL_N) continue;

        const digest = await fetchMatchDigest({ date: targetDate, logger });

        // Produce as many goals as we can this tick, up to the remaining cap,
        // each time picking the NEXT most-viral match not already produced.
        while (producedIds.length < GOAL_N) {
          const pick = await pickViralMatch({
            todayPlan: slatePlan,
            yPlan: null,
            date: targetDate,
            now,
            digest,
            exclude: producedIds,
            logger,
          });
          if (!pick) {
            logger.info(`[tick] viral goal for ${targetDate}: no further fired fixture matched a talking point yet`);
            break;
          }
          const pickRank = rank.get(pick.id) ?? 99;
          // Only wait if a genuinely BIGGER, still-unplayed, not-yet-produced
          // match could out-viral this pick. Small late matches never block.
          const biggerPending = slateCandidates.some(
            (m) =>
              m.fireMs > now &&
              m.id !== pick.id &&
              !producedIds.includes(m.id) &&
              (rank.get(m.id) ?? 99) <= pickRank,
          );
          if (!(hotScreamer(digest) || !biggerPending)) {
            logger.info(`[tick] viral goal for ${targetDate}: a bigger match is still to come — waiting (small matches do NOT block)`);
            break;
          }
          logger.info(`[tick] VIRAL GOAL ${producedIds.length + 1}/${GOAL_N} for ${targetDate}: ${pick.home} v ${pick.away} (type=${pick.tp?.type || "?"}, rank ${pickRank})`);
          const r = await produceMatchShort({
            id: pick.id,
            home: pick.home,
            away: pick.away,
            date: pick.matchDate,
            logger,
          });
          logger.info(`[tick] VIRAL GOAL ${pick.home} v ${pick.away}: ${r.status}`);
          if (r.status === "ok" || r.status === "partial") {
            producedIds.push(pick.id); // produceMatchShort already marked m.id covered
          } else {
            // Failed (e.g. Claude/API limit) — leave uncovered, retry next tick.
            break;
          }
        }
      } catch (e) {
        logger.error(`[tick] viral goal for ${targetDate} failed: ${e?.message || e}`);
      }
    }
  }

  // ---- One daily PREDICTION / analysis short (Goal-Stories style) ---------
  // A faceless WC2026 prediction/group-analysis short (winner pick, power
  // ranking, dark horses, head-to-head…). TEXT + TTS + template → $0 (no
  // Kling/FLUX). One per day, date-keyed so it never doubles. Complements the
  // fan + goal shorts and pulls search + debate traffic.
  const PRED_ENABLED =
    cfg.prediction?.enabled !== false && (cfg.prediction?.perDay ?? 1) >= 1;
  if (PRED_ENABLED) {
    const predCover = `prediction-day-${today}`;
    if (!isCovered(predCover)) {
      try {
        const { producePredictionShort } = await import("../src/lib/prediction.mjs");
        const r = await producePredictionShort({ date: today, logger });
        logger.info(`[tick] PREDICTION short: ${r.title} (angle ${r.angle})`);
        if (r.ok) markCovered(predCover, { kind: "prediction", title: r.title, date: today });
      } catch (e) {
        logger.error(`[tick] prediction short failed: ${e?.message || e}`);
      }
    }
  }

  // ---- Daily LOOP-BAIT 6s infographics (Night Owl format) -----------------
  // Pure code-rendered 6-second looping graphic + hype music: $0 (no TTS, no
  // fal). At most ONE per tick so multiple daily slots land spaced ~30min+
  // apart instead of back-to-back (spam signal on a young channel).
  const LB_N = cfg.loopBait?.enabled === false ? 0 : (cfg.loopBait?.perDay ?? 0);
  for (let i = 0; i < LB_N; i++) {
    const lbCover = `loopbait-day-${today}-${i}`;
    if (isCovered(lbCover)) continue;
    try {
      const { produceLoopBait } = await import("../src/lib/loopbait.mjs");
      const r = await produceLoopBait({ date: today, index: i, logger });
      logger.info(`[tick] LOOPBAIT short: ${r.title} (variant ${r.variant})`);
      if (r.ok) markCovered(lbCover, { kind: "loopbait", title: r.title, date: today });
    } catch (e) {
      logger.error(`[tick] loop-bait short failed: ${e?.message || e}`);
    }
    break; // one per tick
  }

  // ---- Per-match TOP SCORERS (Golden Boot race) leaderboard short ---------
  // After each finished match, one extra 7s loop-bait leaderboard of the
  // tournament's top-8 scorers ($0, LoopBait compact mode). REPETITION GUARD:
  // topscorers.mjs hashes the table and skips when the top-8 didn't change —
  // several matches with no top-8 goal produce NOTHING (near-duplicate videos
  // are what got the old channel suppressed). Daily cap + one per tick for
  // upload spacing.
  const TS = cfg.topScorers || {};
  if (TS.enabled) {
    const cap = TS.maxPerDay ?? 3;
    // Both leaderboards (goals + assists) share the daily cap and the
    // one-production-per-tick spacing rule.
    const statsToRun = [
      { stat: "goals", prefix: "scorers" },
      ...(TS.assists === false ? [] : [{ stat: "assists", prefix: "assists" }]),
    ];
    let producedToday = loadCovered().matches.filter(
      (x) => x.kind === "topscorers" && x.produced && x.date === today,
    ).length;
    if (producedToday >= cap) {
      logger.info(`[tick] topscorers: daily cap reached (${producedToday}/${cap})`);
    } else {
      let producedThisTick = false;
      outer: for (const m of [...fired].sort((a, b) => a.fireMs - b.fireMs)) {
        for (const { stat, prefix } of statsToRun) {
          const cid = `${prefix}-${m.id}`;
          if (isCovered(cid)) continue;
          logger.info(`[tick] TOP-${stat.toUpperCase()} short after ${m.home} v ${m.away}`);
          try {
            const { produceTopScorersShort } = await import("../src/lib/topscorers.mjs");
            const r = await produceTopScorersShort({ date: today, stat, logger });
            if (r.ok) {
              markCovered(cid, { kind: "topscorers", stat, produced: true, title: r.title, date: today });
              logger.info(`[tick] TOP-${stat.toUpperCase()}: ${r.title}`);
              producedThisTick = true;
            } else if (r.skipped === "unchanged") {
              // Table didn't move — this match never needs this leaderboard.
              markCovered(cid, { kind: "topscorers", stat, produced: false, skipped: r.skipped, date: today });
              logger.info(`[tick] TOP-${stat.toUpperCase()}: table unchanged after ${m.home} v ${m.away} — skipped`);
              continue; // skip is free — try the next stat/match this same tick
            } else {
              // no-data (Claude limited, no cache): leave uncovered and stop —
              // more attempts this tick would just fail the same way.
              logger.warn(`[tick] TOP-${stat.toUpperCase()}: no data yet — will retry next tick`);
              break outer;
            }
          } catch (e) {
            logger.error(`[tick] top-${stat} short failed: ${e?.message || e}`);
            break outer;
          }
          if (producedThisTick) break outer; // one production per tick (spacing)
        }
      }
    }
  }

  // Auto-publish backlog: every tick, drain any short that rendered but never
  // made it to YouTube (most commonly because the daily upload quota was full).
  // This is fully automatic and decoupled from the per-match give-up window, so
  // the instant the quota resets the pending shorts upload themselves — there is
  // never a manual upload step. Dupe-safe (verifies against YouTube first) and
  // best-effort (never throws).
  try {
    const bk = await reuploadBacklog({ days: 4, cap: 1, logger });
    if (bk.candidates) {
      logger.info(
        `[tick] backlog: ${bk.recovered}/${bk.candidates} published` +
          (bk.skipped ? `, ${bk.skipped} left for next tick` : ""),
      );
    }
  } catch (e) {
    logger.error(`[tick] backlog drain failed: ${e?.message || e}`);
  }
}

main().catch((e) => {
  console.error("matchday-tick fatal:", e?.message || e);
  process.exit(1);
});
