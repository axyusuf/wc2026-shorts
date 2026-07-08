import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { generateVideoBuffer } from "../lib/falvideo.mjs";
import { hasFalKey } from "../lib/falimage.mjs";
import { kenBurnsAnimate } from "../lib/kenburns.mjs";

// Animate the hero still (bg.png) into a motion clip. Primary: fal Kling (paid).
// Fallback: ffmpeg Ken Burns pan/zoom (free). The hero short should ALWAYS have
// motion — either AI-generated or simple camera movement. Writes bg.mp4 + bgvideo.url.
export async function generateVideo({ dir, logger = console }) {
  const img = join(dir, "bg.png");
  if (!existsSync(img)) {
    logger.info("[video] skip: bg.png missing (run image step first)");
    return false;
  }
  const mp4Path = join(dir, "bg.mp4");
  if (existsSync(mp4Path)) {
    logger.info("[video] bg.mp4 already exists - skipping Kling generation");
    return true;
  }
  const scriptPath = join(dir, "script.json");
  const script = existsSync(scriptPath)
    ? JSON.parse(readFileSync(scriptPath, "utf8"))
    : {};
  const prompt =
    (script.image_prompt && script.image_prompt.trim()) ||
    [script.visual?.headline, script.visual?.subject].filter(Boolean).join(", ");

  // --- Primary: fal.ai Kling ---
  if (hasFalKey()) {
    try {
      const { url, buffer } = await generateVideoBuffer(readFileSync(img), prompt, {
        logger,
      });
      writeFileSync(join(dir, "bg.mp4"), buffer);
      writeFileSync(join(dir, "bgvideo.url"), url);
      logger.info(`[video] Kling OK — wrote bg.mp4 (${Math.round(buffer.length / 1024)} KB)`);
      return true;
    } catch (e) {
      logger.warn(`[video] Kling failed (falling back to Ken Burns): ${e?.message || e}`);
      // fall through to free fallback
    }
  } else {
    logger.info("[video] FAL_KEY not set — using free Ken Burns fallback");
  }

  // --- Fallback: ffmpeg Ken Burns (free) ---
  const mp4 = join(dir, "bg.mp4");
  const result = kenBurnsAnimate(img, mp4, { logger });
  if (result.ok) {
    // Write a file:// URL so Remotion's OffthreadVideo can find the local file
    writeFileSync(join(dir, "bgvideo.url"), `file:///${mp4.replace(/\\/g, "/")}`);
    logger.info("[video] Ken Burns fallback OK");
    return true;
  }
  logger.warn("[video] both Kling and Ken Burns failed — render will use still image");
  return false;
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

if (process.argv[1]?.endsWith("03c-video.mjs")) {
  const dir = arg("dir") || process.argv[2];
  if (!dir) {
    console.error("usage: node src/steps/03c-video.mjs <shortDir>");
    process.exit(1);
  }
  generateVideo({ dir })
    .then((ok) => console.log(ok ? "DONE" : "SKIPPED"))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
