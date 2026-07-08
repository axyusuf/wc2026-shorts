import "./dns-fix.mjs"; // resilient DNS first (uploads/APIs)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT, loadConfig } from "./config.mjs";
import { todayStr } from "./paths.mjs";
import { generateScript } from "../steps/01-script.mjs";
import { synthTTS } from "../steps/03-tts.mjs";
import { generateImage } from "../steps/03b-image.mjs";
import { renderShort } from "../steps/04-render.mjs";
import { makeMetadata } from "../steps/06-metadata.mjs";
import { uploadShort } from "../steps/07-upload.mjs";

// ---------------------------------------------------------------------------
// DAILY PREDICTION / ANALYSIS SHORT — the "Goal Stories"-style faceless format
// (winner picks, group power rankings, dark horses, head-to-heads, hot takes)
// that pulls search + debate traffic before/through the tournament. This is a
// TEXT + TTS + Remotion-template short with CHEAP changing FLUX-schnell scene
// backgrounds (~$0.015/short, NO Kling). It complements (does NOT replace) the
// daily fan + goal shorts.
//
// Why no factcheck step: these are OPINION/ranking shorts (low fact-risk), and
// skipping the second Claude call conserves the weekly Claude budget — the
// pipeline's main failure mode. The copyright sanitizer in 06-metadata still
// runs on the title/description.
// ---------------------------------------------------------------------------

// Curated rotation. Each is an existing angle in data/angles.json that renders
// from a data/poster template (no AI imagery). Rotated by date so consecutive
// days differ. `winner_prediction` (the proven #1 view-getter) is weighted in
// by appearing twice.
const PREDICTION_ANGLES = [
  "winner_prediction",
  "group_tier_rank",
  "dark_horse_countdown",
  "winner_prediction",
  "comparison_duel",
  "hot_take_claim",
  "power_ranking",
];

export function pickPredictionAngle(date = todayStr()) {
  let h = 0;
  for (const ch of String(date)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PREDICTION_ANGLES[h % PREDICTION_ANGLES.length];
}

export async function producePredictionShort({
  angleId = null,
  date = todayStr(),
  logger = console,
  noUpload = false,
} = {}) {
  const cfg = loadConfig();
  const angle = angleId || pickPredictionAngle(date);

  // Subject dedup ledger (shared with the rest of the factory).
  const usedPath = join(ROOT, "data", "used.json");
  let used = { subjects: [] };
  try {
    used = JSON.parse(readFileSync(usedPath, "utf8"));
  } catch {
    /* fresh */
  }

  logger.info(`[prediction] angle=${angle} date=${date}`);
  const { script, dir } = await generateScript({
    angleId: angle,
    used: used.subjects,
    logger,
  });
  logger.info(`[prediction] script: ${script.title_working}`);

  logger.info(`[prediction] step: tts`);
  await synthTTS({ dir, logger });

  // CHANGING VISUALS: generate cheap multi-scene images (flux/schnell, ~$0.003
  // each → ~$0.015/short) so the prediction isn't a static card. The
  // scriptwriter emits 4-6 scenes (one per subject); 04-render aligns the
  // scene-N.png images to the narration so the background switches as each
  // team/pick is spoken (SceneBackground). NO Kling. Best-effort — a failure
  // just falls back to the template's gradient. Toggle: prediction.images:false.
  if (cfg.images?.enabled !== false && cfg.prediction?.images !== false) {
    logger.info(`[prediction] step: images (cheap schnell, changing backgrounds)`);
    try {
      await generateImage({ dir, logger });
    } catch (e) {
      logger.warn(`[prediction] images skipped (non-fatal): ${e?.message || e}`);
    }
  }

  logger.info(`[prediction] step: render`);
  await renderShort({ dir, logger });

  logger.info(`[prediction] step: metadata`);
  const meta = await makeMetadata({ dir, logger });
  logger.info(`[prediction] meta: ${meta.title}`);

  let upload = null;
  if (cfg.upload?.enabled && !noUpload) {
    try {
      upload = await uploadShort({ dir, logger });
    } catch (e) {
      // Non-fatal: the rendered short stays in the backlog and the tick's
      // reuploadBacklog() publishes it once the quota resets.
      logger.error(`[prediction] upload failed (backlog will retry): ${e?.message || e}`);
    }
  }

  // Record the subject/title so the same prediction isn't produced twice.
  try {
    const subj = [script.visual?.subject, script.title_working].filter(
      (s) => s && !used.subjects.includes(s),
    );
    if (subj.length) {
      used.subjects.push(...subj);
      used.subjects = used.subjects.slice(-200);
      mkdirSync(join(ROOT, "data"), { recursive: true });
      writeFileSync(usedPath, JSON.stringify(used, null, 2));
    }
  } catch {
    /* non-fatal */
  }

  return { ok: true, dir, mp4: join(dir, "video.mp4"), title: meta.title, angle, upload };
}

// CLI: node src/lib/prediction.mjs [--angle <id>] [--no-upload]
function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}
if (process.argv[1]?.endsWith("prediction.mjs")) {
  producePredictionShort({
    angleId: arg("angle"),
    noUpload: process.argv.includes("--no-upload"),
  })
    .then((r) => {
      console.log(r.ok ? `OK -> ${r.mp4} (${r.title})` : `FAILED dir=${r.dir}`);
      process.exit(r.ok ? 0 : 1);
    })
    .catch((e) => {
      console.error("FAILED", e?.stack || e?.message || e);
      process.exit(1);
    });
}
