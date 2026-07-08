import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, loadConfig } from "./lib/config.mjs";
import { OUTPUT, todayStr } from "./lib/paths.mjs";
import { makeLogger } from "./lib/log.mjs";
import { loadSeries, nextEpisode, nextHero, saveSeries } from "./lib/series.mjs";
import { fetchMatchDigest } from "./steps/00-digest.mjs";
import { updateStandings } from "./steps/00b-standings.mjs";
import { generateScript } from "./steps/01-script.mjs";
import { factCheck } from "./steps/02-factcheck.mjs";
import { synthTTS } from "./steps/03-tts.mjs";
import { generateImage } from "./steps/03b-image.mjs";
import { generateVideo } from "./steps/03c-video.mjs";
import { renderShort } from "./steps/04-render.mjs";
import { qaShort } from "./steps/05-qa.mjs";
import { makeMetadata } from "./steps/06-metadata.mjs";
import { uploadShort } from "./steps/07-upload.mjs";
import { reuploadBacklog } from "./steps/07b-backlog.mjs";
import { sendAlert, sendSummary } from "./lib/notify.mjs";
import { withRetry, isLimitErr } from "./lib/retry.mjs";

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}
const has = (name) => process.argv.includes(`--${name}`);

// Pull a human message out of a failed step's error string. The script step
// shells out to claude.exe, and on a quota error execa appends the raw JSON
// envelope ({..."result":"You've hit your weekly limit..."}) to the message; we
// surface that line instead of the giant "Command failed with exit code 1: ...".
function cleanErr(s = "") {
  const m = String(s).match(/"result":"([^"]+)"/);
  if (m) return m[1];
  return String(s).replace(/\s+/g, " ").trim().slice(0, 200);
}

async function main() {
  const cfg = loadConfig();
  const count = parseInt(arg("count", String(cfg.shortsPerNight || 5)), 10);
  const angle = arg("angle");
  const topic = arg("topic");
  const noUpload = has("no-upload");
  const noFactcheck = has("no-factcheck");
  const noImage = has("no-image");
  const noVideo = has("no-video");
  const noDigest = has("no-digest");
  const forceHero = has("hero");

  const date = todayStr();
  const dayDir = join(OUTPUT, date);
  mkdirSync(dayDir, { recursive: true });
  const logger = makeLogger(join(dayDir, "run.log"));

  const usedPath = join(ROOT, "data", "used.json");
  const used = existsSync(usedPath)
    ? JSON.parse(readFileSync(usedPath, "utf8"))
    : { subjects: [] };

  logger.info(`=== nightly batch: ${count} short(s) for ${date} ===`);

  // Recover shorts that rendered on a prior run but never made it to YouTube
  // (failed upload, crash mid-publish). Runs first, on fresh daily quota, before
  // tonight's own uploads. Best-effort — never blocks the batch.
  let backlog = { recovered: 0, attempted: 0, candidates: 0 };
  if (cfg.upload?.enabled && !noUpload) {
    try {
      backlog = await reuploadBacklog({ logger });
      if (backlog.candidates)
        logger.info(
          `[backlog] recovered ${backlog.recovered}/${backlog.attempted} (of ${backlog.candidates} unpublished)`,
        );
    } catch (e) {
      logger.warn(`[backlog] skip (non-fatal): ${e?.message || e}`);
    }
  }

  // Two-phase: before kickoff (2026-06-11) we run pre/evergreen attention
  // builders; once matches start, pull the day's most-talked-about moments and
  // turn the top ones into match-reaction shorts. Digest is best-effort.
  const KICKOFF = Date.parse("2026-06-11T00:00:00Z");
  const phase = Date.now() >= KICKOFF ? "during" : "pre";
  const POST_ANGLES = new Set([
    "var_verdict", "red_card_tracker", "penalty_board", "stoppage_swing",
    "goal_geometry", "manager_quote", "three_numbers", "group_verdict",
  ]);
  let digest = { talking_points: [] };
  if (cfg.matchDigest?.enabled && phase === "during" && !noDigest && !angle) {
    digest = await fetchMatchDigest({ date, logger });
    // Refresh the cumulative 1-48 standings so power_ranking content is accurate.
    try {
      await updateStandings({ date, logger });
    } catch (e) {
      logger.warn(`[standings] skip: ${e?.message || e}`);
    }
  }

  // Episodic accelerator series (Group A->L rankings etc.) — fills a slot per
  // run so viewers binge + subscribe. Skipped when --angle is forced.
  const series = !angle ? loadSeries() : null;
  let seriesUsed = 0;

  // One short per run becomes the Kling moving-video "hero" (single subject,
  // single image animated); the rest use the changing multi-scene images.
  const heroEnabled =
    forceHero || (!angle && cfg.video?.enabled && !noVideo);
  const heroAngle = cfg.video?.heroAngle || "group_hype";
  const heroPerDay = heroEnabled ? (cfg.video?.perDay ?? 1) : 0;
  let heroUsed = 0;

  // Build a "who won / who advanced / who's eliminated" recap topic from the
  // day's digest. Returns null when no match finished today, so the slot falls
  // back to evergreen content instead of inventing results. Early in the group
  // stage there are no eliminations yet, so it focuses on who won + group
  // control; the elimination/advancement lines kick in automatically once the
  // digest/standings report them.
  function buildResultsRecap() {
    const finished = (digest.matches || []).filter(
      (m) => m && ((m.score && /\d/.test(m.score)) || /finish/i.test(m.status || "")),
    );
    if (!finished.length) return null;
    const scores = finished
      .map((m) => `${m.home} ${m.score} ${m.away}`.replace(/\s+/g, " ").trim())
      .join("; ");
    const decided = (digest.talking_points || [])
      .filter(
        (tp) =>
          tp &&
          (tp.type === "group_decided" ||
            /eliminat|advanc|through|knocked|qualif|out of/i.test(tp.moment || "")),
      )
      .map((tp) => tp.moment);
    const impact = decided.length
      ? ` Advancement/elimination: ${decided.join(" ")}.`
      : "";
    return (
      `Today's World Cup 2026 results recap. Final scores: ${scores}. ` +
      `For each match, state who won, the decisive moment/scorer, and what it ` +
      `means for the group — who is now in control and who is in trouble` +
      `${decided.length ? ", plus who advanced or was eliminated" : ""}. ` +
      `Use ONLY these real scores; never invent results or scorers.${impact}`
    );
  }

  // Decide this slot's role. Tournament nightly plan (3 slots):
  //   slot 0    = the day's biggest match moment  -> Kling moving video
  //   slot 1    = results recap (who won / advanced / eliminated)
  //   last slot = next-match prediction
  // Each tournament slot falls back to evergreen content (series / Kling hype)
  // when its data is missing (no digest, no finished match). (--angle forces
  // all.) This MUTATES shared cursors (series/heroUsed/seriesUsed), so it runs
  // ONCE per slot — outside the produce-retry — to avoid double-advancing.
  function decideRole(i) {
    let shortAngle = angle;
    let shortTopic = topic;
    let heroShort = false;
    const extra = {}; // status fields (moment / series) carried into every attempt

    // Forced angle (manual / test runs) wins outright.
    if (angle) {
      if (forceHero) {
        heroShort = true;
        logger.info(`[hero] Forced Kling video via --hero flag.`);
      }
      return { shortAngle, shortTopic, heroShort, extra };
    }

    const tps = digest.talking_points || [];

    if (phase === "during") {
      // LAST slot -> next-match prediction (pick an upcoming/scheduled match,
      // never a finished one).
      if (i === count - 1 && count > 1) {
        shortAngle = "match_preview_prediction";
        const upcoming = (digest.matches || []).find((m) =>
          /sched|upcom|live|kickoff/i.test(m?.status || ""),
        );
        shortTopic = upcoming
          ? `Match: ${upcoming.home} vs ${upcoming.away}. Compare both teams side-by-side: list each team's strengths and weaknesses, state who the favorite is, and make a final prediction of who will win.`
          : `Match Preview and Prediction: Pick a high-profile upcoming World Cup 2026 match. Compare both teams side-by-side: list each team's strengths and weaknesses, state who the favorite is, and make a final prediction of who will win.`;
        extra.moment = shortTopic;
        logger.info(`[topic] match_preview_prediction: ${shortTopic.slice(0, 90)}`);
        return { shortAngle, shortTopic, heroShort, extra };
      }

      // SLOT 0 -> the day's biggest match moment, animated via Kling.
      if (i === 0 && tps[0] && heroEnabled && heroUsed < heroPerDay) {
        const tp = tps[0];
        shortTopic = tp.moment;
        if (tp.suggested_angle && POST_ANGLES.has(tp.suggested_angle)) {
          shortAngle = tp.suggested_angle;
        }
        heroShort = true;
        heroUsed++;
        extra.moment = tp.moment;
        logger.info(`[hero] slot0 Kling match moment: ${String(tp.moment).slice(0, 90)}`);
        return { shortAngle, shortTopic, heroShort, extra };
      }

      // MIDDLE slot(s) -> results recap (who won / advanced / eliminated).
      if (i >= 1 && i < count - 1) {
        const recap = buildResultsRecap();
        if (recap) {
          shortAngle = "group_verdict";
          shortTopic = recap;
          extra.moment = recap;
          logger.info(`[results] recap slot ${i}: ${recap.slice(0, 90)}`);
          return { shortAngle, shortTopic, heroShort, extra };
        }
        // no finished match today -> fall through to evergreen below
      }
    }

    // ---- Evergreen / fallback chain ----
    const tp = tps[i];
    if (tp) {
      shortTopic = tp.moment || topic;
      if (tp.suggested_angle && POST_ANGLES.has(tp.suggested_angle)) {
        shortAngle = tp.suggested_angle;
      }
      extra.moment = tp.moment;
      logger.info(`[topic] ${tp.type}: ${tp.moment}`);

      // Turnuva donemi: ilk ve en onemli an (i === 0) Kling hareketli video.
      if (i === 0 && heroEnabled && heroUsed < heroPerDay) {
        heroShort = true;
        heroUsed++;
        logger.info(`[hero] fallback slot0 Kling moving video.`);
      }
    } else if (series && seriesUsed < series.perRun) {
      const ep = nextEpisode(series);
      if (ep) {
        if (ep.angle) shortAngle = ep.angle;
        if (ep.topic) shortTopic = ep.topic;
        seriesUsed++;
        extra.series = ep.topic;
        logger.info(`[series] ${ep.angle}: ${(ep.topic || "").slice(0, 80)}`);
      }
    } else if (heroUsed < heroPerDay) {
      shortAngle = heroAngle;
      const hep = series ? nextHero(series) : null;
      if (hep?.topic) shortTopic = hep.topic;
      heroShort = true;
      heroUsed++;
      logger.info(
        `[hero] Kling video: ${heroAngle} :: ${(shortTopic || "").slice(0, 60)}`,
      );
    }

    return { shortAngle, shortTopic, heroShort, extra };
  }

  // Produce one short end-to-end. Retryable: it performs no shared-cursor
  // mutation (that's decideRole's job) and only commits to used.json on success.
  // Throws on failure with the partial `status` attached as `err.status` so the
  // caller can persist it.
  async function produceShort(i, role) {
    const { shortAngle, shortTopic, heroShort, extra } = role;
    const status = { ok: false, step: "script", ...extra };
    let dir = null;
    let script = null;
    try {
      const g = await generateScript({
        angleId: shortAngle,
        topic: shortTopic,
        used: used.subjects,
        logger,
      });
      script = g.script;
      dir = g.dir;
      status.dir = dir;
      status.title = script.title_working;
      status.angle = script.angle;

      if (cfg.claude?.factCheck && !noFactcheck) {
        status.step = "factcheck";
        await factCheck({ dir, logger });
        script = JSON.parse(readFileSync(join(dir, "script.json"), "utf8"));
      }

      status.step = "tts";
      await synthTTS({ dir, logger });

      // AI background is best-effort: a fal failure must never kill the short —
      // render falls back to the gradient Background when bg.png is absent.
      let imgOk = false;
      if (cfg.images?.enabled && !noImage) {
        status.step = "image";
        try {
          imgOk = await generateImage({ dir, logger, single: heroShort });
          status.image = imgOk;
        } catch (e) {
          status.image = false;
          logger.error(`[image] skip (non-fatal): ${e?.message || e}`);
        }
      }

      // The hero slot becomes a single Kling moving-video short; every other
      // short uses the changing multi-scene images instead. Best-effort.
      if (heroShort && imgOk && cfg.video?.enabled && !noVideo) {
        status.step = "video";
        try {
          status.video = await generateVideo({ dir, logger });
        } catch (e) {
          status.video = false;
          logger.error(`[video] skip (non-fatal): ${e?.message || e}`);
        }
      }

      status.step = "render";
      await renderShort({ dir, logger });

      status.step = "qa";
      const qa = await qaShort({ dir, logger });
      status.qa = qa.checks;

      status.step = "metadata";
      const meta = await makeMetadata({ dir, logger });
      status.metaTitle = meta.title;

      if (cfg.upload?.enabled && !noUpload) {
        status.step = "upload";
        status.upload = await uploadShort({ dir, logger });
      }

      status.ok = true;
      status.step = "done";

      // Record BOTH the subject and the working title — subject alone let the
      // same topic slip through twice (Just Fontaine, 06-06 + 06-12).
      const subjects = [script.visual?.subject, script.title_working].filter(
        (s) => s && !used.subjects.includes(s),
      );
      if (subjects.length) {
        used.subjects.push(...subjects);
        used.subjects = used.subjects.slice(-200);
        writeFileSync(usedPath, JSON.stringify(used, null, 2));
      }
      return { status, dir };
    } catch (e) {
      status.dir = dir;
      e.status = status; // carry the partial status out to the caller
      throw e;
    }
  }

  const results = [];
  let quotaHit = false;

  for (let i = 0; i < count; i++) {
    logger.info(`--- short ${i + 1}/${count} ---`);

    // Circuit breaker: once Claude's weekly limit is hit, every remaining short
    // would fail the same way — skip them instead of burning minutes retrying.
    if (quotaHit) {
      logger.warn(`short ${i + 1} skipped (Claude weekly limit circuit breaker)`);
      results.push({
        ok: false,
        skipped: "quota",
        step: "script",
        error: "skipped: Claude weekly limit already hit this run",
      });
      continue;
    }

    const role = decideRole(i);
    try {
      const { status, dir } = await withRetry(() => produceShort(i, role), {
        retries: 1,
        baseMs: 8000,
        // Transient (timeout/network/render hiccup) -> one more try. A quota /
        // weekly-limit error can't clear mid-batch, so fail fast.
        shouldRetry: (e) => !isLimitErr(e?.message),
        onRetry: (e, n) =>
          logger.warn(
            `short ${i + 1} attempt ${n + 1} failed, retrying: ${cleanErr(e?.message || e)}`,
          ),
      });
      if (dir) writeFileSync(join(dir, "status.json"), JSON.stringify(status, null, 2));
      results.push(status);
    } catch (e) {
      const status = e?.status || { ok: false, step: "script" };
      status.error = String(e?.message || e);
      logger.error(`short ${i + 1} failed at ${status.step}: ${status.error}`);
      if (isLimitErr(status.error)) {
        quotaHit = true;
        logger.error(`[circuit] Claude weekly limit hit — skipping remaining shorts this run`);
      }
      if (status.dir) writeFileSync(join(status.dir, "status.json"), JSON.stringify(status, null, 2));
      results.push(status);
    }
  }

  if (series) saveSeries(series); // persist the advanced cursor

  // Cross-post pack: list the day's finished videos + ready captions so they can
  // be reposted to TikTok / Instagram Reels in a couple of minutes (until those
  // platforms' posting APIs are wired up).
  try {
    const lines = [
      `# Cross-post pack for ${date} — repost these to TikTok + Instagram Reels`,
      "",
    ];
    for (const r of results.filter((x) => x.ok && x.dir)) {
      let caption = r.metaTitle || r.title || "";
      try {
        const m = JSON.parse(readFileSync(join(r.dir, "meta.json"), "utf8"));
        caption = `${m.title || ""}\n${(m.description || "").trim()}`.trim();
      } catch {
        /* fall back to title */
      }
      lines.push(`VIDEO: ${join(r.dir, "video.mp4")}`, "CAPTION:", caption, "", "----", "");
    }
    writeFileSync(join(dayDir, "crosspost.txt"), lines.join("\n"));
    logger.info(`[crosspost] pack -> ${join(dayDir, "crosspost.txt")}`);
  } catch (e) {
    logger.warn(`[crosspost] ${e?.message || e}`);
  }

  const okN = results.filter((r) => r.ok).length;
  const skippedN = results.filter((r) => r.skipped).length;
  const failedN = results.filter((r) => !r.ok && !r.skipped).length;
  logger.info(`=== BATCH DONE: ${okN}/${count} ok ===`);
  for (const r of results) {
    logger.info(
      `${r.ok ? "OK  " : r.skipped ? "SKIP" : "FAIL"} ${r.title || r.angle || "?"}` +
        (r.error ? ` :: ${r.error}` : "") +
        (r.upload?.url ? ` :: ${r.upload.url}` : ""),
    );
  }

  // Always email a summary (success too) so silence reliably means the
  // scheduler/Node never ran — that's how the 2026-06-08 weekly-limit miss went
  // unnoticed. On a clean run this goes via sendSummary (suppressible with
  // ALERT_ON_SUCCESS=0); any failure goes via sendAlert (always sent).
  const limitHit = quotaHit || results.some((r) => isLimitErr(r.error));
  const hasFailure = failedN > 0 || skippedN > 0;
  const line = (r) =>
    `- [${r.ok ? "OK" : r.skipped ? "SKIP" : "FAIL"}] ${r.title || r.angle || "?"} @ ${r.step}` +
    (r.upload?.url ? ` -> ${r.upload.url}` : r.error ? `: ${cleanErr(r.error)}` : "");
  const subject =
    (hasFailure ? "⚠️" : "✅") +
    ` WC2026 Shorts: ${okN}/${count} ok` +
    (failedN ? ` — ${failedN} failed` : "") +
    (skippedN ? ` — ${skippedN} skipped` : "") +
    (limitHit ? " — Claude weekly limit" : "") +
    ` (${date})`;
  const body = [
    `Nightly batch produced ${okN}/${count} shorts (${failedN} failed, ${skippedN} skipped).`,
    backlog.candidates
      ? `Backlog re-upload: recovered ${backlog.recovered}/${backlog.attempted} unpublished short(s).`
      : "",
    limitHit
      ? "\nCAUSE: Claude weekly usage limit hit (HTTP 429). Resets 9am " +
        "(Europe/Istanbul). Remaining shorts were skipped. Free up weekly budget " +
        "or re-run after the reset."
      : "",
    "\nShorts:",
    ...results.map(line),
    `\nLog: output/${date}/run.log`,
  ]
    .filter(Boolean)
    .join("\n");
  try {
    const sent = hasFailure
      ? await sendAlert({ subject, body })
      : await sendSummary({ subject, body });
    logger.info(`[mail] ${sent ? "summary sent" : "skipped (no SMTP creds or success-mail off)"}`);
  } catch (e) {
    logger.warn(`[mail] email failed: ${e?.message || e}`);
  }

  process.exit(okN > 0 || count === 0 ? 0 : 1);
}

main().catch(async (e) => {
  console.error("orchestrate fatal:", e?.message || e);
  try {
    await sendAlert({
      subject: "⚠️ WC2026 Shorts: batch crashed",
      body: `The nightly batch crashed before finishing.\n\n${e?.stack || e?.message || e}`,
    });
  } catch {
    /* alerting is best-effort */
  }
  process.exit(1);
});
