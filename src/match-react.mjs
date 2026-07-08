import "./lib/dns-fix.mjs"; // MUST be first: resilient DNS for uploads/APIs
import { readFileSync, writeFileSync, existsSync, copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import dns from "node:dns";
import { ROOT, loadConfig, loadData } from "./lib/config.mjs";
import { OUTPUT, todayStr, shortDir, slugify } from "./lib/paths.mjs";
import { makeLogger } from "./lib/log.mjs";

dns.setServers(["8.8.8.8", "8.8.4.4", "1.1.1.1"]);
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder("ipv4first");
}
import { fetchMatchDigest } from "./steps/00-digest.mjs";
import { generateScript } from "./steps/01-script.mjs";
import { factCheck } from "./steps/02-factcheck.mjs";
import { synthTTS } from "./steps/03-tts.mjs";
import { generateImage } from "./steps/03b-image.mjs";
import { generateVideo } from "./steps/03c-video.mjs";
import { fetchRealPhoto } from "./lib/realphoto.mjs";
import { renderShort } from "./steps/04-render.mjs";
import { qaShort } from "./steps/05-qa.mjs";
import { makeMetadata } from "./steps/06-metadata.mjs";
import { uploadShort } from "./steps/07-upload.mjs";
import { loadPlan, markCovered } from "./lib/matches.mjs";
import { sendAlert } from "./lib/notify.mjs";
import { jerseyDescription } from "./lib/fan-broadcast.mjs";

// Country-name aliases: the scout/digest uses official names (e.g. "Türkiye")
// while the matchplan may use the common form ("Turkey"). NFD strips accents
// (Türkiye→turkiye) and the alias map collapses known variants so findFinished
// matches regardless of which spelling each source used.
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

function refersTo(text, home, away) {
  const t = norm(text);
  return t.includes(norm(home)) || t.includes(norm(away));
}

// Hex -> human colour word, so the goal-recreation prompt can name the real kit
// colours (e.g. Ivory Coast = orange, not the generic yellow FLUX guesses).
function colorWord(hex) {
  const h = String(hex || "").replace("#", "");
  const r = parseInt(h.slice(0, 2), 16),
    g = parseInt(h.slice(2, 4), 16),
    b = parseInt(h.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return "";
  if (r > 200 && g > 200 && b > 200) return "white";
  if (r < 55 && g < 55 && b < 55) return "black";
  if (r > 150 && g < 110 && b < 110) return "red";
  if (r > 200 && g > 100 && g < 190 && b < 80) return "orange";
  if (r > 200 && g > 180 && b < 110) return "yellow";
  if (b > 140 && r < 120 && g < 160) return "blue";
  if (g > 120 && r < 130 && b < 130) return "green";
  if (r > 110 && b > 110 && g < 100) return "purple";
  return "";
}

// "mainly orange and white" from a team's colors[] in teams.json (by name).
function kitColorWords(name) {
  try {
    const teams = (loadData("teams.json") || {}).teams || {};
    const want = norm(name);
    for (const [code, t] of Object.entries(teams)) {
      if (norm(t.name) === want || code.toLowerCase() === norm(name)) {
        const words = (t.colors || [])
          .map(colorWord)
          .filter(Boolean)
          .filter((w, i, a) => a.indexOf(w) === i)
          .slice(0, 2);
        if (words.length) return `mainly ${words.join(" and ")}`;
      }
    }
  } catch {
    /* non-fatal */
  }
  return "";
}

function findFinished(digest, home, away) {
  return (digest.matches || []).find(
    (m) =>
      m &&
      ((norm(m.home) === norm(home) && norm(m.away) === norm(away)) ||
        (norm(m.home) === norm(away) && norm(m.away) === norm(home))) &&
      ((m.score && /\d/.test(m.score)) || /finish/i.test(m.status || "")),
  );
}

function bestTalkingPoint(digest, home, away) {
  const tps = digest.talking_points || [];
  return (
    tps.find((tp) => refersTo(tp.match, home, away)) ||
    tps.find((tp) => refersTo(tp.moment, home, away)) ||
    null
  );
}

// ---------------------------------------------------------------------------
// Run a single short through the full pipeline (script → upload). Returns a
// status object. `hero` controls Kling moving-video (slot 1 = recap, no Kling).
// ---------------------------------------------------------------------------
export async function runPipeline({
  angleId,
  topic,
  hero,
  slug,
  date,
  cfg,
  used,
  logger,
  heroImagePrompt = null, // force the hero still/Kling to recreate a specific goal
  noRealPhoto = false, // skip the real-photo step so AI generates the goal scene
  titleOverride = null, // force an exact match-specific title (e.g. cicada goals)
}) {
  const outDir = shortDir(date, slugify(slug));

  // Cache guard: if the video is already rendered and QA passed, but upload failed/skipped,
  // just resume from the upload step to save Claude credits and render costs.
  const mp4Path = join(outDir, "video.mp4");
  const metaPath = join(outDir, "meta.json");
  const statusPath = join(outDir, "status.json");
  if (existsSync(mp4Path) && existsSync(metaPath)) {
    logger.info(`[pipeline] Cache hit: ${slug} is already rendered. Resuming from upload...`);
    let cachedStatus = { ok: false, step: "upload", slug, topic: topic.slice(0, 120), dir: outDir };
    if (existsSync(statusPath)) {
      try {
        cachedStatus = JSON.parse(readFileSync(statusPath, "utf8"));
      } catch {}
    }
    if (cfg.upload?.enabled && !cachedStatus.upload?.url) {
      cachedStatus.step = "upload";
      try {
        cachedStatus.upload = await uploadShort({ dir: outDir, logger });
        cachedStatus.ok = true;
        cachedStatus.step = "done";
        delete cachedStatus.error; // clear any stale error from a prior quota-blocked try
        writeFileSync(statusPath, JSON.stringify(cachedStatus, null, 2));
        return cachedStatus;
      } catch (e) {
        cachedStatus.error = String(e?.message || e);
        writeFileSync(statusPath, JSON.stringify(cachedStatus, null, 2));
        logger.error(`[pipeline] FAILED resume-upload for ${slug}: ${cachedStatus.error}`);
        return cachedStatus;
      }
    } else {
      cachedStatus.ok = true;
      cachedStatus.step = "done";
      return cachedStatus;
    }
  }

  const status = { ok: false, step: "script", slug, topic: topic.slice(0, 120) };
  let dir = null;
  let script = null;
  try {
    const g = await generateScript({ angleId, topic, used: used.subjects, logger, outDir });
    script = g.script;
    dir = g.dir;
    status.dir = dir;
    status.title = script.title_working;

    if (cfg.claude?.factCheck) {
      status.step = "factcheck";
      await factCheck({ dir, logger });
      script = JSON.parse(readFileSync(join(dir, "script.json"), "utf8"));
    }

    // SADE: the user wants NO scoreline shown on ANY short. The scriptwriter
    // often drops the final score into bigStat ("2-2" / label "FINAL SCORE"),
    // which MatchMoment renders huge. Strip any scoreline from the on-screen
    // fields so goal shorts stay clean — the moment carries the short, not a
    // scoreboard. (Narration may still mention it; only the GRAPHIC is removed.)
    if (dir && script?.visual) {
      const SCORE_RE = /\b\d{1,2}\s*[-–:]\s*\d{1,2}\b/;
      const v = script.visual;
      if (SCORE_RE.test(v.bigStat || "") || /score/i.test(v.bigStatLabel || "")) {
        v.bigStat = "";
        v.bigStatLabel = "";
      }
      for (const k of ["headline", "subject"]) {
        if (SCORE_RE.test(v[k] || "")) {
          v[k] = v[k].replace(SCORE_RE, "").replace(/\s{2,}/g, " ").replace(/\s+([.,!?])/g, "$1").trim();
        }
      }
      writeFileSync(join(dir, "script.json"), JSON.stringify(script, null, 2));
      logger.info("[match] sade: stripped any scoreline from on-screen graphics");
    }

    // GOAL RECREATION: for the goal hero, force the FLUX still + Kling motion to
    // depict THIS match's actual goal (scorer's kit + how it was scored + net
    // ripple + celebration) instead of a generic action shot. Both 03b-image
    // (hero still) and 03c-video (Kling) read script.image_prompt, so overriding
    // it here drives the recreation end-to-end.
    if (dir && heroImagePrompt && script) {
      script.image_prompt = heroImagePrompt;
      script.clean = true; // sade: no on-screen text — just the goal clip + voice
      writeFileSync(join(dir, "script.json"), JSON.stringify(script, null, 2));
      logger.info(`[match] goal recreation prompt set (clean/sade): ${heroImagePrompt.slice(0, 80)}…`);
    }

    status.step = "tts";
    await synthTTS({ dir, logger });

    // Visual background.
    //  - hero (viral moment): try a REAL freely-licensed photo first (grounds
    //    the clip in reality + dodges the generic AI-render look), then fall
    //    back to a FLUX still if none is found.
    //  - recap: per-scene FLUX stills.
    let imgOk = false;
    let realPhoto = false;
    const existingBg = dir ? join(dir, "bg.png") : null;
    if (existingBg && existsSync(existingBg)) {
      logger.info(`[match] using existing bg.png found in ${dir}`);
      imgOk = true;
      realPhoto = true;
    } else if (hero && cfg.video?.realPhoto !== false && !noRealPhoto) {
      status.step = "realphoto";
      try {
        const rp = await fetchRealPhoto({ query: topic, outPath: join(dir, "bg.png"), logger });
        if (rp?.ok) {
          realPhoto = true;
          imgOk = true;
          status.realPhoto = {
            source: rp.source,
            license: rp.license,
            credit: rp.credit,
            subject: rp.subject,
          };
          writeFileSync(join(dir, "photo-credit.json"), JSON.stringify(status.realPhoto, null, 2));
        }
      } catch (e) {
        logger.error(`[realphoto] skip (non-fatal): ${e?.message || e}`);
      }
    }
    if (cfg.images?.enabled && !realPhoto) {
      status.step = "image";
      try {
        imgOk = await generateImage({ dir, logger, single: hero });
        status.image = imgOk;
      } catch (e) {
        status.image = false;
        logger.error(`[image] skip (non-fatal): ${e?.message || e}`);
      }
    }

    // Kling moving video — only for the hero (viral-moment) short
    if (hero && imgOk && cfg.video?.enabled) {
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
    status.qa = (await qaShort({ dir, logger })).checks;

    status.step = "metadata";
    status.metaTitle = (await makeMetadata({ dir, logger, forceTitle: titleOverride })).title;

    // Copy to Desktop upload folder for easy drag-and-drop
    try {
      const desktopUploadDir = "C:\\Users\\bgook\\Desktop\\WC2026-Shorts-Uploads";
      if (!existsSync(desktopUploadDir)) {
        mkdirSync(desktopUploadDir, { recursive: true });
      }
      const destPath = join(desktopUploadDir, `${date}_${slugify(slug)}.mp4`);
      copyFileSync(mp4Path, destPath);
      logger.info(`[pipeline] Copied final video to Desktop upload folder: ${destPath}`);
    } catch (err) {
      logger.warn(`[pipeline] Failed to copy video to Desktop folder: ${err.message}`);
    }

    if (cfg.upload?.enabled) {
      status.step = "upload";
      status.upload = await uploadShort({ dir, logger });
    }

    status.ok = true;
    status.step = "done";

    // Track used subjects to avoid repeats
    const subjects = [script.visual?.subject, script.title_working].filter(
      (s) => s && !used.subjects.includes(s),
    );
    if (subjects.length) {
      used.subjects.push(...subjects);
      used.subjects = used.subjects.slice(-200);
      writeFileSync(join(ROOT, "data", "used.json"), JSON.stringify(used, null, 2));
    }

    if (dir) writeFileSync(join(dir, "status.json"), JSON.stringify(status, null, 2));
    return status;
  } catch (e) {
    status.error = String(e?.message || e);
    if (dir) writeFileSync(join(dir, "status.json"), JSON.stringify(status, null, 2));
    logger.error(`[pipeline] FAILED ${slug} at ${status.step}: ${status.error}`);
    return status;
  }
}

// ---------------------------------------------------------------------------
// Produce ONE short for a single finished match:
//   the match's MOST IMPORTANT goal, Kling-animated (hero).
// (The day's collective analysis is a single daily recap, produced once all
//  matches are covered — see produceDailyRecapShort. NOT one recap per match.)
// Returns { status: "ok"|"not_ready"|"failed", shorts: [...] }.
// "not_ready" means the match hasn't surfaced in the digest yet.
// ---------------------------------------------------------------------------
export async function produceMatchShort({
  id,
  home,
  away,
  date = todayStr(),
  logger = console,
  dry = false,
  noUpload = false,
  noVideo = false,
}) {
  const cfg = loadConfig();

  // 1) Ensure the digest has this finished match
  let digest = await fetchMatchDigest({ date, logger });
  if (!findFinished(digest, home, away)) {
    logger.info(`[match] ${home} v ${away} not in cached digest — forcing refresh`);
    digest = await fetchMatchDigest({ date, logger, force: true });
  }

  // 2) Smart staleness check: if the match is "finished" but score looks
  //    incomplete or there's no talking point, the digest was probably cached
  //    mid-match. Force-refresh to get the final score + viral moments.
  const cachedFinished = findFinished(digest, home, away);
  const cachedTp = bestTalkingPoint(digest, home, away);
  if (
    cachedFinished &&
    (!cachedFinished.score || !/\d+-\d+/.test(cachedFinished.score) || !cachedTp)
  ) {
    logger.info(
      `[match] ${home} v ${away} in digest but looks stale ` +
        `(score=${JSON.stringify(cachedFinished.score)}, tp=${!!cachedTp}) — forcing refresh`,
    );
    digest = await fetchMatchDigest({ date, logger, force: true });
  }

  const finished = findFinished(digest, home, away);
  if (!finished) {
    logger.info(`[match] ${home} v ${away} still not finished/visible — not ready`);
    return { status: "not_ready", id };
  }

  const score = finished.score || "";
  const matchLabel = `${home} ${score} ${away}`;
  logger.info(`[match] ===== ${matchLabel} — producing 1 goal short (hero) =====`);

  // used.json
  const usedPath = join(ROOT, "data", "used.json");
  const used = existsSync(usedPath)
    ? JSON.parse(readFileSync(usedPath, "utf8"))
    : { subjects: [] };

  const results = [];

  // Work out the winning side from the score so the short headlines the match's
  // MOST IMPORTANT goal — the decisive goal by the winner — not the losing side's
  // consolation. (Germany 7-1 Curaçao must headline Germany's key goal, not
  // Curaçao's "first-ever" goal, however viral that underdog moment was.)
  const sm = score.match(/(\d+)\s*-\s*(\d+)/);
  const hs = sm ? Number(sm[1]) : null;
  const as = sm ? Number(sm[2]) : null;
  let winner = null, loser = null;
  if (Number.isFinite(hs) && Number.isFinite(as) && hs !== as) {
    [winner, loser] = hs > as ? [home, away] : [away, home];
  }

  // ---- The match's most important GOAL, Kling-animated (hero) ----
  // The hero short is ALWAYS the clean, moving "Iconic Moment" (MatchMoment
  // template) — Scotland-Haiti quality. The digest's `suggested_angle` is meant
  // for the daily RECAP (group_verdict/stoppage_swing = Scoreboard template) and
  // must NEVER override the hero, or the moving clip ends up with a broadcast
  // scoreboard + group table slapped on top of it. We still use the talking
  // point's CONTENT (the goal moment + why it's viral) to ground the narration.
  const tp = bestTalkingPoint(digest, home, away);
  let viralMoment = "";
  const viralAngle = "match_moment_hero";

  if (tp) {
    viralMoment = `${matchLabel} at the 2026 World Cup. Match moment/goal details: ${tp.moment} Why it is viral/important: ${tp.why_viral} Use ONLY real, verifiable facts; never invent details.`;
  } else {
    const goalFocus = winner
      ? `Build the short around the SINGLE most important goal of this match — the decisive goal ` +
        `by the winning side (${winner}) that defined the ${score || "final"} result. State the real ` +
        `scorer and the minute. Do NOT center the short on ${loser}'s consolation goal.`
      : `Build the short around the SINGLE most important goal of this match — the decisive goal ` +
        `that defined the ${score || "final"} result. State the real scorer and the minute.`;
    viralMoment = `${matchLabel} at the 2026 World Cup. ${goalFocus} Use ONLY real, verifiable facts; never invent a scorer.`;
  }

  // Build the AI GOAL-RECREATION scene prompt. Drives FLUX + Kling to depict THIS
  // match's actual goal (how it was scored), not a generic action clip. Stylized
  // recreation (no real footage, no exact likeness) → legal + on-topic. NO score
  // or any text is rendered (the moment carries the short).
  const goalKit = winner || home;
  const jerseyDesc = jerseyDescription(goalKit);
  const kitPhrase = `the official ${jerseyDesc}`;
  const sm3 = score.match(/(\d+)\s*-\s*(\d+)/);
  const totalGoals = sm3 ? Number(sm3[1]) + Number(sm3[2]) : 1;
  const momentText = tp?.moment
    ? String(tp.moment).replace(/\s+/g, " ").trim()
    : winner
      ? `the decisive goal scored by ${winner}`
      : "the most important goal of the match";
  // CICADA MODE: the SCORER is a giant comical cicada (ağustos böceği) wearing
  // the scoring team's jersey, kicking the ball in with its leg — the keeper and
  // the other players stay human. This surreal/funny format proved to be one of
  // the channel's best performers ("England's Cicada Goal" ~1.2K). Toggle with
  // config.video.cicadaMode.
  const cicada = cfg.video?.cicadaMode === true;
  const scorer = cicada
    ? `a GIANT funny photorealistic CICADA (an "ağustos böceği" bug with bulging round eyes, ` +
      `translucent wings and segmented legs) standing upright on its hind legs and wearing ${kitPhrase} ` +
      `stretched over its body`
    : `a footballer wearing ${kitPhrase}`;
  const strikeLimb = cicada ? "its powerful hind LEG" : "his FOOT";
  const heroImagePrompt = totalGoals > 0
    ? `Cinematic photorealistic STYLIZED RECREATION of this exact 2026 World Cup goal, shown as a ` +
      `WIDE full-pitch action shot that captures the whole play: ${momentText}. ${scorer} strikes the ball with ${strikeLimb} from OUTSIDE / on the EDGE of the penalty box (a ` +
      `powerful long-range shot, unless the moment clearly says a header or close-range finish); the ` +
      `ball is flying across the box toward the goal and INTO the net. The GOALKEEPER (a normal human ` +
      `footballer) is positioned in his goal, diving and beaten. Several other HUMAN outfield players ` +
      `from BOTH teams (teammates and defenders) are on the green floodlit pitch around the play. The ` +
      `packed stadium crowd explodes behind. The ball is played ONLY with feet/legs/head, NEVER hands. ` +
      `Dynamic low broadcast camera angle, wide enough to show the shooter, the ball's path AND the goal ` +
      `with the keeper, mid-action, dramatic motion and energy, the decisive split-second of the goal.`
    : `Cinematic photorealistic STYLIZED RECREATION of the most dramatic moment of this 2026 World ` +
      `Cup match, WIDE full-pitch action shot: ${momentText}. ${scorer} striking the ` +
      `ball toward goal and the GOALKEEPER (a normal human footballer) in his goal at full stretch, ` +
      `other HUMAN outfield players from both teams on the floodlit pitch, the packed crowd reacting. ` +
      `Dynamic low broadcast camera angle, mid-action, dramatic motion and energy.`;

  logger.info(`[match] goal short (AI recreation hero): ${viralMoment.slice(0, 100)}`);
  // Cicada goals keep the themed title but VARY the phrasing per match: the old
  // single fixed template ("X's Cicada Goal vs Y") repeated across the whole
  // channel and fed the repetitious-content suppression that killed WC26
  // Tonight's distribution. A pool rotated by match slug keeps the 🦗 brand
  // recognizable while every title reads differently. The opponent is the side
  // that did NOT score.
  const nrmEq = (a, b) =>
    String(a).normalize("NFD").toLowerCase().replace(/[^a-z]/g, "") ===
    String(b).normalize("NFD").toLowerCase().replace(/[^a-z]/g, "");
  const oppName = nrmEq(goalKit, home) ? away : home;
  const CICADA_TITLES = [
    (t, o) => `${t}'s Cicada Goal vs ${o} 🦗⚽`,
    (t, o) => `A giant cicada just scored for ${t} 🦗😳 (vs ${o})`,
    (t, o) => `${o} never saw the ${t} cicada coming 🦗🔥`,
    (t, o) => `POV: a cicada wins it for ${t} vs ${o} 🦗`,
    (t, o) => `The ${t} cicada strikes again — sorry ${o} 🦗⚽`,
    (t, o) => `${t} 🦗 cicada golazo stuns ${o}!`,
    (t, o) => `No way the cicada scored THAT for ${t} 🦗🤯 vs ${o}`,
    (t, o) => `${t}'s secret weapon vs ${o}: a giant cicada 🦗`,
  ];
  let titleOverride = null;
  if (cicada) {
    let h = 0;
    for (const ch of `${home}${away}${date}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    titleOverride = CICADA_TITLES[h % CICADA_TITLES.length](goalKit, oppName);
  }
  const r1 = await runPipeline({
    angleId: viralAngle,
    topic: viralMoment,
    hero: true,
    slug: `${home.toLowerCase()}-${away.toLowerCase()}-goal`,
    date,
    cfg,
    used,
    logger,
    heroImagePrompt,
    noRealPhoto: true,
    titleOverride,
  });
  results.push({ type: "match_goal", ...r1 });

  // Mark match as covered only if the short succeeded.
  // If the short failed (e.g. API limit), leave uncovered so the next tick retries.
  const urls = results.filter((r) => r.upload?.url).map((r) => r.upload.url);
  const anyOk = results.some((r) => r.ok);
  if (anyOk) {
    markCovered(id, { match: matchLabel, urls, date, shorts: results.length });
  } else {
    logger.warn(`[match] Short failed for ${matchLabel} — NOT marking covered, will retry next tick`);
  }

  const allOk = results.every((r) => r.ok);
  logger.info(
    `[match] ===== ${matchLabel} DONE (${results.filter((r) => r.ok).length}/${results.length} ok) =====` +
      (urls.length ? ` -> ${urls.join(", ")}` : ""),
  );

  return {
    status: allOk ? "ok" : anyOk ? "partial" : "failed",
    id,
    match: matchLabel,
    shorts: results,
  };
}

// ---------------------------------------------------------------------------
// Produce ONE collective daily results recap short for all matches of the day
// ---------------------------------------------------------------------------
export async function produceDailyRecapShort({
  date = todayStr(),
  logger = console,
}) {
  const cfg = loadConfig();
  
  // 1) Load the match plan for today
  const plan = loadPlan(date);
  if (!plan || !plan.matches || !plan.matches.length) {
    logger.info(`[daily-recap] No plan or matches found for ${date}`);
    return { status: "failed", error: "No matches in plan" };
  }

  // 2) Fetch match digest
  const digest = await fetchMatchDigest({ date, logger, force: true });
  
  // 3) Filter finished matches from digest
  const finished = (digest.matches || []).filter(
    (m) => m && ((m.score && /\d/.test(m.score)) || /finish/i.test(m.status || "")),
  );
  if (!finished.length) {
    logger.info(`[daily-recap] No finished matches found in digest for ${date}`);
    return { status: "failed", error: "No finished matches in digest" };
  }

  // Restrict the recap to THIS matchday's OWN fixtures. The digest uses a ~36h
  // window (to catch US-evening matches that roll into the next calendar day in
  // Turkey), so without this filter the combined recap MIXES days — the
  // 2026-06-14 recap wrongly pulled in 2026-06-13's Brazil/Qatar/Haiti matches.
  // The day's plan is the source of truth for which matches belong to this recap.
  const planPairs = new Set(
    (plan.matches || []).map((m) => [norm(m.home), norm(m.away)].sort().join("|")),
  );
  const dayFinished = finished.filter((m) =>
    planPairs.has([norm(m.home), norm(m.away)].sort().join("|")),
  );
  if (!dayFinished.length) {
    logger.warn(
      `[daily-recap] none of the ${finished.length} digest matches matched ${date}'s plan — recapping all (check plan)`,
    );
  }
  const recapMatches = dayFinished.length ? dayFinished : finished;

  const scores = recapMatches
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

  const recapTopic =
    `Today's World Cup 2026 results recap for ${date}. Final scores: ${scores}. ` +
    `For each match, state who won, the decisive moment/scorer, and what it ` +
    `means for the group — who is now in control and who is in trouble` +
    `${decided.length ? ", plus who advanced or was eliminated" : ""}. ` +
    `Use ONLY these real scores; never invent results or scorers.${impact}`;

  logger.info(`[daily-recap] ===== Producing daily recap short for ${date} =====`);
  logger.info(`[daily-recap] Topic: ${recapTopic.slice(0, 150)}...`);

  // used.json
  const usedPath = join(ROOT, "data", "used.json");
  const used = existsSync(usedPath)
    ? JSON.parse(readFileSync(usedPath, "utf8"))
    : { subjects: [] };

  const r = await runPipeline({
    angleId: "group_verdict",
    topic: recapTopic,
    hero: false, // no Kling — multi-scene stills
    slug: "daily-results-recap",
    date,
    cfg,
    used,
    logger,
  });

  const id = `daily-recap-${date}`;
  if (r.ok) {
    const url = r.upload?.url || "";
    markCovered(id, { match: `Daily Recap ${date}`, urls: url ? [url] : [], date, shorts: 1 });
    logger.info(`[daily-recap] ===== Daily recap for ${date} DONE (success) =====` + (url ? ` -> ${url}` : ""));
    return { status: "ok", id, short: r };
  } else {
    logger.error(`[daily-recap] ===== Daily recap for ${date} FAILED: ${r.error} =====`);
    return { status: "failed", id, error: r.error };
  }
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

// Direct CLI: node src/match-react.mjs --home USA --away Paraguay [--date 2026-06-13]
if (process.argv[1]?.endsWith("match-react.mjs")) {
  const home = arg("home");
  const away = arg("away");
  const date = arg("date") || todayStr();
  if (!home || !away) {
    console.error("usage: node src/match-react.mjs --home <Home> --away <Away> [--date YYYY-MM-DD]");
    process.exit(1);
  }
  const { matchId } = await import("./lib/matches.mjs");
  const dayDir = join(OUTPUT, date);
  const logger = makeLogger(join(dayDir, "match.log"));
  produceMatchShort({ id: matchId(home, away, date), home, away, date, logger })
    .then((r) => {
      console.log(r.status?.toUpperCase?.() || r.status);
      process.exit(r.status === "failed" ? 1 : 0);
    })
    .catch(async (e) => {
      console.error("match-react fatal:", e?.message || e);
      try {
        await sendAlert({
          subject: "⚠️ WC2026 match-react crashed",
          body: `${home} v ${away}\n\n${e?.stack || e?.message || e}`,
        });
      } catch {}
      process.exit(1);
    });
}
