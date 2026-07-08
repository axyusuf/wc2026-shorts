import "../src/lib/dns-fix.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateImageBuffer } from "../src/lib/falimage.mjs";
import { generateVideoBuffer } from "../src/lib/falvideo.mjs";
import { ROOT, loadConfig } from "../src/lib/config.mjs";

const logger = console;

const prompt = "A WIDE action shot of a soccer match moment, 3D animated character style (like a high-quality Blender render / Pixar movie). A giant humanoid cicada (insect) football player wearing England's plain white and red soccer kit is striking the soccer ball with a powerful kick from outside the penalty box. Far in the background, a solid soccer goal with a realistic tight net is firmly anchored to the green grass. The goalkeeper, also a giant humanoid 3D cicada (wingless), is diving on the pitch outside the goal line. Several other giant humanoid 3D cicada players (all wingless) wearing soccer kits are on the pitch around the play. Bright stadium floodlights, warm cinematic lighting, high-quality character design, clean 3D rendering.";

async function run() {
  console.log("1. Generating 3D Cicada goal v7 still image...");
  const cfg = loadConfig();
  const imgModel = cfg.images?.heroModel || "fal-ai/flux/dev";
  const imgBuf = await generateImageBuffer(prompt, { logger, model: imgModel, styleSuffix: "no wings, no insect wings, wingless, no text, no watermark, no logos, solid structures" });
  writeFileSync(join(ROOT, "output", "cicada-goal-still-v7.png"), imgBuf);
  console.log("Image generated successfully!");

  console.log("2. Generating Kling video v7 (rigid net physics)...");
  // Explicitly tell the AI that the net is tight, does not stretch, and the ball drops down
  const motionStyle = "The wingless cicada player shoots from outside the penalty box. The ball flies rapidly through the air and goes straight into the goal. Upon hitting the tight net, the ball drops down immediately to the grass. The net does not stretch, deform, or expand outwards; it remains completely stable and rigid, absorbing the impact naturally. No warping or ballooning of the goal.";
  
  const { buffer } = await generateVideoBuffer(imgBuf, prompt, {
    logger,
    durationSec: 5,
    style: motionStyle,
  });
  
  const outPath = join(ROOT, "output", "cicada-goal-kling-v7.mp4");
  writeFileSync(outPath, buffer);
  console.log("SUCCESS! Wrote Kling video v7 to", outPath);
}

run().catch(console.error);
