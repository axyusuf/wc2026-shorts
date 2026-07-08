import "../src/lib/dns-fix.mjs";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fal } from "@fal-ai/client";
import { loadFalKey } from "../src/lib/secret.mjs";

// Hybrid test: FLUX gives the figure/cleavage but bakes in a Nike swoosh + crest.
// Ask Nano Banana EDIT (Gemini) to remove ONLY the logos/badges and keep the rest
// identical. If it works, this is the best-of-both pipeline.

const SRC = process.argv[2] ||
  "C:\\Users\\bgook\\Desktop\\wc_2026_short\\output\\test-0617c\\argentina-fan-cutaway\\bg.png";
const MODEL = process.argv[3] || "fal-ai/nano-banana-2/edit";

const EDIT_PROMPT =
  "Remove every brand logo and emblem from her shirt: delete the Nike swoosh, any " +
  "adidas/Puma marks, the club/national crest, the badge, any sponsor text and any " +
  "numbers or lettering. Make her shirt a completely PLAIN BLANK striped fan t-shirt in " +
  "the same colours with an empty chest. Keep EVERYTHING ELSE exactly the same — her face, " +
  "body, pose, hair, the cleavage and neckline, the shorts, the crowd, the stadium, the " +
  "lighting and the framing must stay identical. Photorealistic, natural.";

const key = loadFalKey();
if (!key) throw new Error("no FAL_KEY");
fal.config({ credentials: key });

const dir = join("C:\\Users\\bgook\\Desktop\\wc_2026_short", "output", "nano-test");
mkdirSync(dir, { recursive: true });

const buf = readFileSync(SRC);
const dataUri = `data:image/png;base64,${buf.toString("base64")}`;

console.log(`[nano-edit] model=${MODEL} src=${SRC}`);
try {
  const r = await fal.subscribe(MODEL, {
    input: { prompt: EDIT_PROMPT, image_urls: [dataUri], num_images: 1 },
  });
  const url = r?.data?.images?.[0]?.url || r?.images?.[0]?.url;
  console.log("[nano-edit] url:", url);
  if (url) {
    const res = await fetch(url);
    writeFileSync(join(dir, "nano-edit.png"), Buffer.from(await res.arrayBuffer()));
    console.log("[nano-edit] saved -> output/nano-test/nano-edit.png");
  } else {
    console.log("[nano-edit] no url; raw:", JSON.stringify(r).slice(0, 500));
  }
} catch (e) {
  console.log("[nano-edit] ERROR:", e?.message || e);
  if (e?.body) console.log("[nano-edit] body:", JSON.stringify(e.body).slice(0, 600));
}
