import "../src/lib/dns-fix.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateImageBuffer } from "../src/lib/falimage.mjs";
import { generateVideoBuffer } from "../src/lib/falvideo.mjs";
import { ROOT, loadConfig } from "../src/lib/config.mjs";

const logger = console;

// Strict prompt to place the player outside the box and show the goal far in the back
const prompt = "A WIDE action shot of a soccer match moment, 3D animated character style (like a high-quality Blender render / Pixar movie). A giant humanoid cicada (insect) football player wearing England's plain white and red soccer kit is striking the soccer ball with a powerful kick from outside the penalty box. Far in the background, a solid soccer goal with a realistic net is firmly anchored to the green grass. The goalkeeper, also a giant humanoid 3D cicada, is diving in the goal. Bright stadium floodlights, warm cinematic lighting, high-quality character design, clean 3D rendering.";

async function run() {
  console.log("1. Generating 3D Cicada long-range still image...");
  const cfg = loadConfig();
  const imgModel = cfg.images?.heroModel || "fal-ai/flux/dev";
  const imgBuf = await generateImageBuffer(prompt, { logger, model: imgModel, styleSuffix: "no text, no watermark, no logos, solid structures" });
  writeFileSync(join(ROOT, "output", "cicada-goal-still-v4.png"), imgBuf);
  console.log("Image generated successfully!");

  console.log("2. Generating Kling video with explicit ball trajectory and net shaking...");
  // Step-by-step motion instructions for a clear long-range shot and goal
  const motionStyle = "The cicada player kicks the ball from outside the penalty box. The ball flies through the air, travels all the way into the goal, and hits the back of the net, making the net shake and ripple. The goalkeeper dives but fails to save it. The entire goal remains firmly on the ground. Realistic ball trajectory and net physics.";
  
  const { buffer } = await generateVideoBuffer(imgBuf, prompt, {
    logger,
    durationSec: 5,
    style: motionStyle,
  });
  
  const outPath = join(ROOT, "output", "cicada-goal-kling-v4.mp4");
  writeFileSync(outPath, buffer);
  console.log("SUCCESS! Wrote Kling video v4 to", outPath);
}

run().catch(console.error);
