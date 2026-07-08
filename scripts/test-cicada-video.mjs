import "../src/lib/dns-fix.mjs";
import { runPipeline } from "../src/match-react.mjs";
import { loadConfig } from "../src/lib/config.mjs";

const cfg = loadConfig();
// Disable uploading for this test run
if (cfg.upload) {
  cfg.upload.enabled = false;
}

const topic = "England scores a magnificent long-range goal in the 2026 World Cup match.";
const heroImagePrompt = 
  `A WIDE action shot of a soccer match moment, 3D animated character style (like a high-quality Blender render / Pixar movie). ` +
  `A giant humanoid cicada (insect) football player wearing England's plain white and red kit is mid-action, striking the soccer ball with his FOOT, ` +
  `re-enacting the goal. He has a smooth light-brown insect head shell, two long thin antennae, giant glossy ` +
  `reflective round black eyes, and thin segmented brown limbs. The goalkeeper, also a giant humanoid 3D cicada in a goalkeeper kit, ` +
  `is positioned in his goal, diving and beaten. Several other giant humanoid 3D cicadas in their kits are on the pitch. ` +
  `Green grass field, bright stadium floodlights with soft focus, warm cinematic lighting, high-quality character design, clean 3D rendering.`;

async function main() {
  console.log("Starting pipeline to generate 3D cicada goal video...");
  const status = await runPipeline({
    angleId: "match_moment_hero",
    topic,
    hero: true,
    slug: "test-cicada-goal-video",
    date: "2026-06-18",
    cfg,
    used: { subjects: [] },
    logger: console,
    heroImagePrompt,
    noRealPhoto: true,
  });
  console.log("PIPELINE RESULT:", JSON.stringify(status, null, 2));
}

main().catch(console.error);
