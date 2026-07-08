import "../src/lib/dns-fix.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { generateImageBuffer } from "../src/lib/falimage.mjs";
import { ROOT, loadConfig } from "../src/lib/config.mjs";

const logger = console;
const prompt = "A cute minimalist chibi 2D cartoon cicada (insect) football player in the cute Bongo Cat style, thick hand-drawn outlines, simple flat colors, adorable big cute eyes, wearing England's plain red and white soccer kit, kicking a soccer ball, simple flat 2D vector illustration style, cute and wholesome, minimal simple green grass background";

async function run() {
  console.log("Generating England Cicada cartoon (Bongo Cat) style still image...");
  const cfg = loadConfig();
  const model = cfg.images?.heroModel || "fal-ai/flux/dev";
  const buf = await generateImageBuffer(prompt, { logger, model, styleSuffix: "no text, no watermark, no logos" });
  const outPath = join(ROOT, "output", "test-cicada-cartoon.png");
  writeFileSync(outPath, buf);
  console.log("SUCCESS! Wrote still to", outPath);
}

run().catch(console.error);
