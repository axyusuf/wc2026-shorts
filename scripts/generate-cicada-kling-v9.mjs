import "../src/lib/dns-fix.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateImageBuffer } from "../src/lib/falimage.mjs";
import { generateVideoBuffer } from "../src/lib/falvideo.mjs";
import { ROOT, loadConfig } from "../src/lib/config.mjs";

const logger = console;

// Use the same approved wingless still image prompt
const prompt = "A WIDE action shot of a soccer match moment, 3D animated character style (like a high-quality Blender render / Pixar movie). A giant humanoid cartoon character with a smooth light-brown head shell, two long thin antennae, giant glossy reflective round black eyes, and thin segmented brown limbs is wearing England's plain white and red soccer kit. He is striking the soccer ball with a powerful kick from outside the penalty box. He is completely wingless, with a clean back and absolutely no wings. In the far background, a solid soccer goal with a realistic tight net is firmly anchored to the green grass. The goalkeeper, also a giant humanoid cartoon character (completely wingless, no wings), is diving on the pitch outside the goal line. Several other giant humanoid cartoon players (all completely wingless, no wings) wearing soccer kits are on the pitch around the play. Bright stadium floodlights, warm cinematic lighting, high-quality character design, clean 3D rendering.";

async function run() {
  console.log("1. Generating 3D character goal v9 still image...");
  const cfg = loadConfig();
  const imgModel = cfg.images?.heroModel || "fal-ai/flux/dev";
  const imgBuf = await generateImageBuffer(prompt, { logger, model: imgModel, styleSuffix: "completely wingless, clean backs, no wings at all, no insect wings, no text, no watermark, no logos, solid structures" });
  writeFileSync(join(ROOT, "output", "cicada-goal-still-v9.png"), imgBuf);
  console.log("Image generated successfully!");

  console.log("2. Generating Kling video v9 (static net)...");
  // Strictly instruct Kling to keep the net and goal completely static and motionless
  const motionStyle = "The wingless player shoots from outside the penalty box. The ball flies rapidly through the air and goes straight into the goal. The goalposts, crossbar, and goal net remain completely static, stationary, and motionless in the background. The goalkeeper dives to make a save but misses. Only the ball and players move; the net does not morph, stretch, or move at all.";
  
  const { buffer } = await generateVideoBuffer(imgBuf, prompt, {
    logger,
    durationSec: 5,
    style: motionStyle,
  });
  
  const outPath = join(ROOT, "output", "cicada-goal-kling-v9.mp4");
  writeFileSync(outPath, buffer);
  console.log("SUCCESS! Wrote Kling video v9 to", outPath);
}

run().catch(console.error);
