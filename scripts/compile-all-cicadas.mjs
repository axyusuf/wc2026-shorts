import "../src/lib/dns-fix.mjs";
import { writeFileSync, mkdirSync, existsSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { runPipeline } from "../src/match-react.mjs";
import { ROOT, loadConfig } from "../src/lib/config.mjs";

const logger = console;
const date = "2026-06-18";

// All 8 versions we need to compile with audio, narration, and subtitles
const versions = [
  { suffix: "", label: "v1" },
  { suffix: "-v2", label: "v2" },
  { suffix: "-v3", label: "v3" },
  { suffix: "-v4", label: "v4" },
  { suffix: "-v5", label: "v5" },
  { suffix: "-v6", label: "v6" },
  { suffix: "-v7", label: "v7" },
  { suffix: "-v8", label: "v8" },
];

async function main() {
  const cfg = loadConfig();
  if (!cfg.upload) cfg.upload = {};
  cfg.upload.enabled = true;
  cfg.upload.privacyStatus = "public";

  console.log("Starting batch compilation of cicada goal shorts...");

  for (const ver of versions) {
    const slug = `england-cicada-goal-${ver.label}`;
    const targetDir = join(ROOT, "output", date, slug);

    console.log(`\n==================================================`);
    console.log(`Compiling version ${ver.label}...`);
    console.log(`==================================================`);

    if (!existsSync(targetDir)) {
      mkdirSync(targetDir, { recursive: true });
    }

    const stillName = ver.suffix ? `cicada-goal-still${ver.suffix}.png` : "cicada-goal-still.png";
    const videoName = ver.suffix ? `cicada-goal-kling${ver.suffix}.mp4` : "cicada-goal-kling.mp4";

    const srcStill = join(ROOT, "output", stillName);
    const srcVideo = join(ROOT, "output", videoName);

    if (!existsSync(srcStill) || !existsSync(srcVideo)) {
      console.warn(`WARNING: Missing source files for ${ver.label}. Skipping...`);
      continue;
    }

    copyFileSync(srcStill, join(targetDir, "bg.png"));
    copyFileSync(srcVideo, join(targetDir, "bg.mp4"));
    console.log(`Copied ${stillName} and ${videoName} to target folder.`);

    const topic = `A stunning 3D Pixar-style soccer goal recreation where a giant wingless cicada-like player ` +
      `wearing England's kit shoots a powerful long-range shot from outside the penalty box and scores. ` +
      `Describe the wingless insect player's incredible shot, the goalkeeper diving, and the crowd going wild (version ${ver.label}).`;

    try {
      const status = await runPipeline({
        angleId: "match_moment_hero",
        topic,
        hero: true,
        slug,
        date,
        cfg,
        used: { subjects: [] },
        logger,
        heroImagePrompt: "Bypassed by existing bg.png",
        noRealPhoto: true,
      });

      console.log(`Completed ${ver.label} with status:`, status.status);
      if (status.upload?.url) {
        console.log(`URL for ${ver.label}: ${status.upload.url}`);
      }
    } catch (e) {
      console.error(`FAILED compiling/uploading ${ver.label}:`, e.message || e);
    }
  }

  console.log("\nAll requested cicada compilations completed!");
}

main().catch(console.error);
