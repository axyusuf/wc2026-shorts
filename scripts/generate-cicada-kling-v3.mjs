import "../src/lib/dns-fix.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateImageBuffer } from "../src/lib/falimage.mjs";
import { generateVideoBuffer } from "../src/lib/falvideo.mjs";
import { ROOT, loadConfig } from "../src/lib/config.mjs";

const logger = console;

// Prompt adjusted for a long-range shot from outside the penalty area
const prompt = "A WIDE action shot of a soccer match moment, 3D animated character style (like a high-quality Blender render / Pixar movie). A giant humanoid cicada (insect) football player wearing England's plain white and red soccer kit is striking the soccer ball with a powerful kick from outside the penalty box, far from the goal. In the far background, a solid soccer goal with a realistic net is firmly anchored to the green grass field. The goalkeeper, also a giant humanoid 3D cicada, is diving in the goal. Bright stadium floodlights, warm cinematic lighting, high-quality character design, clean 3D rendering.";

async function run() {
  console.log("1. Generating 3D Cicada long-range shot image...");
  const cfg = loadConfig();
  const imgModel = cfg.images?.heroModel || "fal-ai/flux/dev";
  const imgBuf = await generateImageBuffer(prompt, { logger, model: imgModel, styleSuffix: "no text, no watermark, no logos, solid structures" });
  writeFileSync(join(ROOT, "output", "cicada-goal-still-v3.png"), imgBuf);
  console.log("Image generated successfully!");

  console.log("2. Generating Kling video for long-range goal...");
  const motionStyle = "The player shoots a powerful long-range shot from outside the penalty box. The ball flies in a dynamic trajectory into the top corner of the goal, shaking the net. The goal structure and net remain completely stable and anchored. The goalkeeper dives but cannot reach it. Clean 3D animation, realistic physics.";
  
  const { buffer } = await generateVideoBuffer(imgBuf, prompt, {
    logger,
    durationSec: 5,
    style: motionStyle,
  });
  
  const outPath = join(ROOT, "output", "cicada-goal-kling-v3.mp4");
  writeFileSync(outPath, buffer);
  console.log("SUCCESS! Wrote long-range Kling video to", outPath);
}

run().catch(console.error);
