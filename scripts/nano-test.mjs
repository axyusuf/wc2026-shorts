import "../src/lib/dns-fix.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fal } from "@fal-ai/client";
import { loadFalKey } from "../src/lib/secret.mjs";

// Empirical test: does Nano Banana (Gemini image) on fal (a) actually remove the
// Nike/crest that FLUX keeps adding, and (b) still render the alluring/cleavage
// fan content (Gemini moderation is stricter)? One image, then we decide.

const PROMPT =
  "Real live sports TV broadcast crowd-cutaway: an accidental telephoto capture from " +
  "across a packed night stadium of a beautiful curvy mid-20s woman France football fan " +
  "SEATED in the stands, intently watching the match (eyes on the pitch, not at the camera, " +
  "no phone), reacting with excitement. She has an hourglass figure with a large full bust " +
  "and a low-cut neckline showing cleavage (fully covered, not explicit, no nudity). She " +
  "wears a PLAIN blue, white and red striped casual fan T-SHIRT in France supporter colours " +
  "with a COMPLETELY BLANK EMPTY chest — absolutely NO Nike swoosh, NO adidas, NO Puma, NO " +
  "brand logo, NO crest, NO badge, NO sponsor, NO number, NO text of any kind printed on it " +
  "— paired with short denim shorts, her bare legs visible, full-figure framing head to knee. " +
  "The packed stadium crowd, flags, LED boards and bright floodlights are prominent and " +
  "blurred all around her. Natural true-to-life color, telephoto lens compression, shallow " +
  "depth of field, visible natural skin texture and pores, faint grain, looks like a REAL " +
  "ESPN broadcast grab, NOT cinematic, NOT stylized, NOT an AI render. Vertical 9:16. No " +
  "on-screen text, no watermark, no scoreboard graphics.";

const MODEL = process.argv[2] || "fal-ai/nano-banana-2";
const key = loadFalKey();
if (!key) throw new Error("no FAL_KEY");
fal.config({ credentials: key });

const dir = join("C:\\Users\\bgook\\Desktop\\wc_2026_short", "output", "nano-test");
mkdirSync(dir, { recursive: true });

console.log(`[nano-test] model=${MODEL}`);
try {
  const r = await fal.subscribe(MODEL, {
    input: { prompt: PROMPT, num_images: 1, aspect_ratio: "9:16" },
  });
  const url = r?.data?.images?.[0]?.url || r?.images?.[0]?.url;
  console.log("[nano-test] url:", url);
  if (url) {
    const res = await fetch(url);
    writeFileSync(join(dir, "nano.png"), Buffer.from(await res.arrayBuffer()));
    console.log("[nano-test] saved -> output/nano-test/nano.png");
  } else {
    console.log("[nano-test] no image url; raw:", JSON.stringify(r).slice(0, 500));
  }
} catch (e) {
  console.log("[nano-test] ERROR:", e?.message || e);
  if (e?.body) console.log("[nano-test] body:", JSON.stringify(e.body).slice(0, 600));
}
