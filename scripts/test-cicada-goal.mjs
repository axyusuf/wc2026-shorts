import "../src/lib/dns-fix.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { generateImageBuffer } from "../src/lib/falimage.mjs";
import { ROOT, loadConfig } from "../src/lib/config.mjs";

const logger = console;
const prompt = "Cinematic photorealistic STYLIZED RECREATION of a World Cup goal, shown as a WIDE full-pitch action shot that captures the whole play. A giant humanoid cicada (insect) football player wearing England's national-team kit (mainly white and red) strikes the ball with his FOOT from outside the penalty box; the ball is flying across the box toward the goal and INTO the net. The goalkeeper, who is also a giant humanoid cicada, is positioned in his goal, diving and beaten. Several other giant humanoid cicada (insect) football players in their kit colors are on the green floodlit pitch around the play, all players have realistic cicada body textures, large translucent wings, and big compound eyes. The packed stadium crowd explodes behind. Players play the ball ONLY with feet/legs/head, NEVER hands. Dynamic low broadcast camera angle, wide enough to show the shooter, the ball's path AND the goal with the keeper, mid-action, dramatic motion and energy, the decisive split-second of the goal.";

async function run() {
  console.log("Generating England Cicada goal still image...");
  const cfg = loadConfig();
  const model = cfg.images?.heroModel || "fal-ai/flux/dev";
  const buf = await generateImageBuffer(prompt, { logger, model });
  const outPath = join(ROOT, "output", "test-cicada-goal.png");
  writeFileSync(outPath, buf);
  console.log("SUCCESS! Wrote still to", outPath);
}

run().catch(console.error);
