import "../src/lib/dns-fix.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateImageBuffer } from "../src/lib/falimage.mjs";
import { generateVideoBuffer } from "../src/lib/falvideo.mjs";
import { ROOT, loadConfig } from "../src/lib/config.mjs";

const logger = console;

// Prompts to keep the goalkeeper outside the goal line
const prompt = "A WIDE action shot of a soccer match moment, 3D animated character style (like a high-quality Blender render / Pixar movie). A giant humanoid cicada (insect) football player wearing England's plain white and red soccer kit is striking the soccer ball with a powerful kick from outside the penalty box. Far in the background, a solid soccer goal with a realistic net is firmly anchored to the green grass. The goalkeeper, also a giant humanoid 3D cicada, is diving on the pitch outside the goal line. Bright stadium floodlights, warm cinematic lighting, high-quality character design, clean 3D rendering.";

async function run() {
  console.log("1. Generating 3D Cicada goal v5 still image...");
  const cfg = loadConfig();
  const imgModel = cfg.images?.heroModel || "fal-ai/flux/dev";
  const imgBuf = await generateImageBuffer(prompt, { logger, model: imgModel, styleSuffix: "no text, no watermark, no logos, solid structures" });
  writeFileSync(join(ROOT, "output", "cicada-goal-still-v5.png"), imgBuf);
  console.log("Image generated successfully!");

  console.log("2. Generating Kling video v5 (goalkeeper remains outside goal)...");
  // Explicitly command the goalkeeper to dive outside and stay outside
  const motionStyle = "The player shoots from outside the penalty box. The ball flies rapidly through the air and goes straight into the goal, shaking the net. The goalkeeper dives to make a save but falls on the grass outside the goal line; only the ball enters the goal net. The goalkeeper remains outside the goal. The goalposts and net remain completely stable and anchored to the ground.";
  
  const { buffer } = await generateVideoBuffer(imgBuf, prompt, {
    logger,
    durationSec: 5,
    style: motionStyle,
  });
  
  const outPath = join(ROOT, "output", "cicada-goal-kling-v5.mp4");
  writeFileSync(outPath, buffer);
  console.log("SUCCESS! Wrote Kling video v5 to", outPath);
}

run().catch(console.error);
