import "../src/lib/dns-fix.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateImageBuffer } from "../src/lib/falimage.mjs";
import { generateVideoBuffer } from "../src/lib/falvideo.mjs";
import { ROOT, loadConfig } from "../src/lib/config.mjs";

const logger = console;

// Prompts to strictly prevent wings, include other players, and show the long-range shot
const prompt = "A WIDE action shot of a soccer match moment, 3D animated character style (like a high-quality Blender render / Pixar movie). A giant humanoid cicada (insect) football player wearing England's plain white and red soccer kit is striking the soccer ball with a powerful kick from outside the penalty box. This cicada player has NO wings (completely wingless, with a clean back). He has a smooth light-brown insect head shell, two long thin antennae, giant glossy reflective round black eyes, and thin segmented brown limbs. In the far background, a solid soccer goal with a realistic net is firmly anchored to the green grass. The goalkeeper, also a giant humanoid 3D cicada (wingless), is diving on the pitch outside the goal line. Several other giant humanoid 3D cicada players (all wingless) wearing soccer kits are on the pitch around the play. Bright stadium floodlights, warm cinematic lighting, high-quality character design, clean 3D rendering.";

async function run() {
  console.log("1. Generating wingless 3D Cicada goal v6 still image...");
  const cfg = loadConfig();
  const imgModel = cfg.images?.heroModel || "fal-ai/flux/dev";
  const imgBuf = await generateImageBuffer(prompt, { logger, model: imgModel, styleSuffix: "no wings, no insect wings, wingless, no text, no watermark, no logos, solid structures" });
  writeFileSync(join(ROOT, "output", "cicada-goal-still-v6.png"), imgBuf);
  console.log("Image generated successfully!");

  console.log("2. Generating Kling video v6...");
  // Motion prompt ensuring only the ball enters, no wings, stable goal, and goalkeeper outside
  const motionStyle = "The wingless cicada player shoots from outside the penalty box. The ball flies rapidly through the air and goes straight into the goal, shaking the net. The goalkeeper dives to make a save but falls on the grass outside the goal line; only the ball enters the goal net. The goalkeeper remains outside the goal. The goalposts and net remain completely stable and anchored to the ground. No wings appear on any player.";
  
  const { buffer } = await generateVideoBuffer(imgBuf, prompt, {
    logger,
    durationSec: 5,
    style: motionStyle,
  });
  
  const outPath = join(ROOT, "output", "cicada-goal-kling-v6.mp4");
  writeFileSync(outPath, buffer);
  console.log("SUCCESS! Wrote Kling video v6 to", outPath);
}

run().catch(console.error);
