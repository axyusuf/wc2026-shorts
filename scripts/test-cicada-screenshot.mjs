import "../src/lib/dns-fix.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateImageBuffer } from "../src/lib/falimage.mjs";
import { ROOT, loadConfig } from "../src/lib/config.mjs";

const logger = console;
const prompt = "A WIDE action shot of a soccer match moment, 3D animated character style (like a high-quality Blender render / Pixar movie). A giant humanoid cicada (insect) football player wearing England's plain white and red soccer kit is mid-action, striking a soccer ball with his foot. He has a smooth light-brown insect head shell, two long thin antennae, giant glossy reflective round black eyes, and thin segmented brown limbs. The goalkeeper, also a giant humanoid 3D cicada in a yellow kit, is diving in the background. Green grass field, bright stadium floodlights with soft focus, warm cinematic lighting, high-quality character design, clean 3D rendering";

async function run() {
  console.log("Generating England Cicada in 3D animated screenshot style still image...");
  const cfg = loadConfig();
  const model = cfg.images?.heroModel || "fal-ai/flux/dev";
  const buf = await generateImageBuffer(prompt, { logger, model, styleSuffix: "no text, no watermark, no logos" });
  const outPath = join(ROOT, "output", "test-cicada-screenshot.png");
  writeFileSync(outPath, buf);
  console.log("SUCCESS! Wrote still to", outPath);
}

run().catch(console.error);
