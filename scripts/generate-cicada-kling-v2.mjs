import "../src/lib/dns-fix.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateImageBuffer } from "../src/lib/falimage.mjs";
import { generateVideoBuffer } from "../src/lib/falvideo.mjs";
import { ROOT, loadConfig } from "../src/lib/config.mjs";

const logger = console;

// Optimized image prompt to ensure solid goalposts and net
const prompt = "A WIDE action shot of a soccer match moment, 3D animated character style (like a high-quality Blender render / Pixar movie). A giant humanoid cicada (insect) football player wearing England's plain white and red soccer kit is striking the soccer ball on the pitch. In the background, a solid, standard soccer goal with a realistic net is firmly anchored to the green grass. The goalkeeper, also a giant humanoid 3D cicada in a goalkeeper kit, is positioned in his goal, diving. Bright stadium floodlights with soft focus, warm cinematic lighting, high-quality character design, clean 3D rendering.";

async function run() {
  console.log("1. Generating physics-stable 3D Cicada image...");
  const cfg = loadConfig();
  const imgModel = cfg.images?.heroModel || "fal-ai/flux/dev";
  const imgBuf = await generateImageBuffer(prompt, { logger, model: imgModel, styleSuffix: "no text, no watermark, no logos, solid structures" });
  writeFileSync(join(ROOT, "output", "cicada-goal-still-v2.png"), imgBuf);
  console.log("Image generated successfully!");

  console.log("2. Generating Kling video with rigid goal structure...");
  // Clear motion prompt to enforce goal and net rigidity
  const motionStyle = "The player kicks the soccer ball towards the goal. The ball flies rapidly into the goal, shaking the net on impact. The goalposts, crossbar, and net remain completely solid, rigid, and firmly anchored to the ground. The goalkeeper dives to make a save but misses. Clean 3D animation, realistic physics, no floating structures, no warping.";
  
  const { buffer } = await generateVideoBuffer(imgBuf, prompt, {
    logger,
    durationSec: 5,
    style: motionStyle,
  });
  
  const outPath = join(ROOT, "output", "cicada-goal-kling-v2.mp4");
  writeFileSync(outPath, buffer);
  console.log("SUCCESS! Wrote physics-stable Kling video to", outPath);
}

run().catch(console.error);
