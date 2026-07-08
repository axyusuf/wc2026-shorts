import "../src/lib/dns-fix.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateImageBuffer } from "../src/lib/falimage.mjs";
import { generateVideoBuffer } from "../src/lib/falvideo.mjs";
import { ROOT, loadConfig } from "../src/lib/config.mjs";

const logger = console;
const prompt = "A WIDE action shot of a soccer match moment, 3D animated character style (like a high-quality Blender render / Pixar movie). A giant humanoid cicada (insect) football player wearing England's plain white and red soccer kit is mid-action, striking the soccer ball with his FOOT. He has a smooth light-brown insect head shell, two long thin antennae, giant glossy reflective round black eyes, and thin segmented brown limbs. The goalkeeper, also a giant humanoid 3D cicada in a goalkeeper kit, is positioned in his goal, diving and beaten. Several other giant humanoid 3D cicadas in their kits are on the pitch. Green grass field, bright stadium floodlights with soft focus, warm cinematic lighting, high-quality character design, clean 3D rendering.";

async function run() {
  console.log("1. Generating 3D Cicada image...");
  const cfg = loadConfig();
  const imgModel = cfg.images?.heroModel || "fal-ai/flux/dev";
  const imgBuf = await generateImageBuffer(prompt, { logger, model: imgModel, styleSuffix: "no text, no watermark, no logos" });
  writeFileSync(join(ROOT, "output", "cicada-goal-still.png"), imgBuf);
  console.log("Image generated successfully!");

  console.log("2. Generating Kling video from still...");
  const motionStyle = "A giant humanoid cicada football player strikes the ball with his foot and it flies into the goal net, the goalkeeper dives in slow motion, the stadium crowd cheers, dynamic 3D animation motion.";
  const { buffer } = await generateVideoBuffer(imgBuf, prompt, {
    logger,
    durationSec: 5,
    style: motionStyle,
  });
  const outPath = join(ROOT, "output", "cicada-goal-kling.mp4");
  writeFileSync(outPath, buffer);
  console.log("SUCCESS! Wrote Kling video to", outPath);
}

run().catch(console.error);
