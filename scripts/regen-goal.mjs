import "../src/lib/dns-fix.mjs";
import { readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { generateImage } from "../src/steps/03b-image.mjs";
import { generateVideo } from "../src/steps/03c-video.mjs";
import { renderShort } from "../src/steps/04-render.mjs";

// Regenerate ONLY the visuals (image -> Kling -> render) of an existing goal
// short, with a new outside-the-box full-pitch goal scene. Reuses the existing
// TTS/words/narration (no Claude calls). Pass the dir + the new image prompt.
const dir = process.argv[2];
const newPrompt = process.argv[3];
if (!dir || !newPrompt) {
  console.error("usage: node scripts/regen-goal.mjs <dir> <imagePrompt>");
  process.exit(1);
}
const sp = join(dir, "script.json");
const script = JSON.parse(readFileSync(sp, "utf8"));
script.image_prompt = newPrompt;
script.clean = true;
writeFileSync(sp, JSON.stringify(script, null, 2));
for (const f of ["bg.png", "bg.mp4", "bgvideo.url", "video.mp4", "status.json"]) {
  const p = join(dir, f);
  if (existsSync(p)) rmSync(p);
}
console.log("[regen] image…");
await generateImage({ dir, logger: console, single: true });
console.log("[regen] video…");
await generateVideo({ dir, logger: console });
console.log("[regen] render…");
await renderShort({ dir, logger: console });
console.log("[regen] DONE -> " + join(dir, "video.mp4"));
