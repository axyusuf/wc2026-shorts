import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { generateImageBuffer, hasFalKey } from "../lib/falimage.mjs";
import { loadConfig } from "../lib/config.mjs";

// Generate the cinematic background image for one short from script.image_prompt
// and write it to <dir>/bg.png. Returns true on success, false if skipped/failed
// — the orchestrator keeps going with the gradient background either way.
export async function generateImage({ dir, logger = console, single = false }) {
  if (!hasFalKey()) {
    logger.info("[image] skip: FAL_KEY not set");
    return false;
  }
  const scriptPath = join(dir, "script.json");
  if (!existsSync(scriptPath)) throw new Error("script.json missing");
  const script = JSON.parse(readFileSync(scriptPath, "utf8"));

  // The hero still (single=true) is what gets Kling-animated and carries the
  // whole short, so render it on the higher-quality model when configured;
  // recap scenes stay on the cheap default to control cost.
  const cfg = loadConfig();
  const heroModel = single ? cfg.images?.heroModel : undefined;

  // For the HERO still (single=true) the image IS the short — it gets Kling-
  // animated and carries everything. A bare headline ("12 SECONDS. WILD VAR.")
  // yields an ambiguous frame that Kling then animates into arm/upper-body motion
  // that reads as "scoring with the hands" (Sweden-Tunisia, 2026-06-15). So the
  // hero ALWAYS gets an explicit FOOT-strike action scene: prefer a real script
  // image_prompt, then scene 1's prompt, else a constructed kick scene.
  const heroFootScene =
    "A soccer player mid-kick, striking the ball cleanly with their FOOT, leg " +
    "extended through the shot and the ball leaving the boot toward the goal net, " +
    "dynamic low angle, stadium glow";
  const basePrompt = single
    ? (script.image_prompt && script.image_prompt.trim()) ||
      (Array.isArray(script.scenes) && script.scenes[0]?.image_prompt?.trim()) ||
      [heroFootScene, script.visual?.subject ? `(${script.visual.subject})` : ""]
        .filter(Boolean)
        .join(" ")
    : (script.image_prompt && script.image_prompt.trim()) ||
      [script.visual?.headline, script.visual?.subject].filter(Boolean).join(", ");

  const scenes =
    !single && Array.isArray(script.scenes)
      ? script.scenes.filter((s) => s && (s.image_prompt || s.cue)).slice(0, 6)
      : [];

  // Multi-scene: one image per narrated subject (team/player) -> scene-N.png.
  // Scene 0 also becomes bg.png (hero + single-image/Kling fallback).
  if (scenes.length >= 2) {
    let hero = null;
    for (let i = 0; i < scenes.length; i++) {
      const p =
        (scenes[i].image_prompt && scenes[i].image_prompt.trim()) ||
        `${scenes[i].cue}, ${basePrompt}`;
      const buf = await generateImageBuffer(p, { logger });
      writeFileSync(join(dir, `scene-${i}.png`), buf);
      if (i === 0) hero = buf;
      logger.info(
        `[image] scene ${i + 1}/${scenes.length} (${scenes[i].cue || "?"}) ${Math.round(buf.length / 1024)}KB`,
      );
    }
    if (hero) writeFileSync(join(dir, "bg.png"), hero);
    return true;
  }

  // Single image (default / hero fallback).
  const buf = await generateImageBuffer(basePrompt, { logger, model: heroModel });
  writeFileSync(join(dir, "bg.png"), buf);
  logger.info(`[image] wrote bg.png (${Math.round(buf.length / 1024)} KB)`);
  return true;
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

if (process.argv[1]?.endsWith("03b-image.mjs")) {
  const dir = arg("dir") || process.argv[2];
  if (!dir) {
    console.error("usage: node src/steps/03b-image.mjs <shortDir>");
    process.exit(1);
  }
  generateImage({ dir })
    .then((ok) => console.log(ok ? "DONE" : "SKIPPED"))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
