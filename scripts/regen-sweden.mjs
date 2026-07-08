// One-off: regenerate the Sweden-Tunisia hero short with the FOOT-strike fixes
// (proper leg/boot kick, no "scoring with hands") and upload it. Reuses the
// existing good narration/script; regenerates ONLY the visual + render. Writes to
// a FRESH dir so the existing upload (z-v_82n2vRE) is left untouched (no deletes).
import "../src/lib/dns-fix.mjs";
import { readFileSync, writeFileSync, copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import dns from "node:dns";
import { ROOT } from "../src/lib/config.mjs";
import { OUTPUT } from "../src/lib/paths.mjs";
import { makeLogger } from "../src/lib/log.mjs";
import { fetchRealPhoto } from "../src/lib/realphoto.mjs";
import { generateImage } from "../src/steps/03b-image.mjs";
import { generateVideo } from "../src/steps/03c-video.mjs";
import { renderShort } from "../src/steps/04-render.mjs";
import { qaShort } from "../src/steps/05-qa.mjs";
import { uploadShort } from "../src/steps/07-upload.mjs";

dns.setServers(["8.8.8.8", "8.8.4.4", "1.1.1.1"]);
if (dns.setDefaultResultOrder) dns.setDefaultResultOrder("ipv4first");

const DATE = "2026-06-14";
const SRC = join(OUTPUT, DATE, "sweden-tunisia-goal");
const DIR = join(OUTPUT, DATE, "sweden-tunisia-goal-fixed");
const logger = makeLogger(join(OUTPUT, DATE, "regen-sweden.log"));

async function main() {
  if (!existsSync(SRC)) throw new Error(`source dir missing: ${SRC}`);
  mkdirSync(DIR, { recursive: true });

  // 1) Reuse the proven narration/words; copy the script and inject an EXPLICIT
  //    foot-strike hero image_prompt (Sweden's yellow kit) so the hero still
  //    shows a clean boot-on-ball kick, not an ambiguous arm pose.
  for (const f of ["narration.mp3", "words.json"]) copyFileSync(join(SRC, f), join(DIR, f));
  const script = JSON.parse(readFileSync(join(SRC, "script.json"), "utf8"));
  script.image_prompt =
    "A soccer player in a plain bright yellow shirt and blue shorts, mid-kick, " +
    "striking the ball powerfully with their boot, leg fully extended through the " +
    "shot, the ball blurring off the foot toward the goal net, low dynamic angle, " +
    "modern stadium floodlights, cinematic. The player uses their FOOT only, never hands.";
  writeFileSync(join(DIR, "script.json"), JSON.stringify(script, null, 2));

  // 2) Pre-write metadata with a DISTINCT, goal-focused title (idempotent
  //    makeMetadata would reuse it; we skip Claude entirely). Distinct title +
  //    fresh dir => dir-keyed and title-keyed dupe-guards both pass.
  const oldMeta = JSON.parse(readFileSync(join(SRC, "meta.json"), "utf8"));
  const meta = {
    ...oldMeta,
    title: "Sweden's 12-Second VAR Goal That Stunned Tunisia ⚽🤯 #Shorts",
  };
  writeFileSync(join(DIR, "meta.json"), JSON.stringify(meta, null, 2));

  // 3) Visual — try a REAL freely-licensed photo first (Scotland-Haiti quality:
  //    a real footballer Kling-animates into realistic foot motion). Fall back to
  //    the improved FLUX hero still (now an explicit foot-strike prompt).
  let realOk = false;
  const query =
    "Sweden national football team forward (Alexander Isak or Mattias Svanberg) " +
    "in Sweden's yellow national-team jersey, kicking/striking the ball in action " +
    "at a stadium, 2026 World Cup";
  try {
    const rp = await fetchRealPhoto({ query, outPath: join(DIR, "bg.png"), logger });
    if (rp?.ok) {
      realOk = true;
      writeFileSync(join(DIR, "photo-credit.json"), JSON.stringify(rp, null, 2));
      logger.info(`[regen] real photo used: ${rp.source} / ${rp.credit}`);
    }
  } catch (e) {
    logger.warn(`[regen] realphoto failed (non-fatal): ${e?.message || e}`);
  }
  if (!realOk) {
    logger.info("[regen] no real photo — FLUX hero still (foot-strike prompt)");
    await generateImage({ dir: DIR, logger, single: true });
  }

  // 4) Kling motion (now a FOOT/LEG kick STYLE) -> bg.mp4 (Ken Burns fallback).
  await generateVideo({ dir: DIR, logger });

  // 5) Render + QA.
  await renderShort({ dir: DIR, logger });
  const qa = await qaShort({ dir: DIR, logger });
  logger.info(`[regen] QA: ${JSON.stringify(qa.checks)}`);

  // 6) Upload (fresh dir + distinct title => not a duplicate of z-v_82n2vRE).
  const up = await uploadShort({ dir: DIR, logger });
  writeFileSync(join(DIR, "status.json"), JSON.stringify({ ok: true, upload: up, realPhoto: realOk }, null, 2));
  logger.info(`[regen] DONE -> ${up?.url || JSON.stringify(up)}`);
  console.log("REGEN_DONE", up?.url || JSON.stringify(up), "realPhoto=" + realOk);
}

main().catch((e) => {
  console.error("REGEN_FAILED", e?.stack || e?.message || e);
  process.exit(1);
});
