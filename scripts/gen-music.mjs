import "../src/lib/dns-fix.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fal } from "@fal-ai/client";
import { loadFalKey } from "../src/lib/secret.mjs";

// Generate a ROYALTY-FREE celebratory/hype instrumental for the fan shorts.
// fal text-to-audio → copyright-safe (no YouTube claims), fits the joyful vibe.
const key = loadFalKey();
if (!key) throw new Error("FAL_KEY missing");
fal.config({ credentials: key });

const prompt =
  process.argv.slice(2).filter((a) => !a.startsWith("--")).join(" ") ||
  "Energetic upbeat celebratory stadium anthem, triumphant punchy brass and big " +
    "drums, festive football victory crowd vibe, joyful and high-energy, cinematic " +
    "sports highlight hype music, driving rhythm, uplifting, instrumental, no vocals";

const model = "fal-ai/stable-audio";
const seconds = 30;
console.log(`[music] ${model} -> "${prompt.slice(0, 70)}…" (${seconds}s)`);

const result = await fal.subscribe(model, {
  input: { prompt, seconds_total: seconds },
});
const url =
  result?.data?.audio_file?.url ||
  result?.audio_file?.url ||
  result?.data?.audio?.url;
if (!url) {
  console.error("no audio url; raw:", JSON.stringify(result).slice(0, 400));
  process.exit(1);
}
console.log("[music] url:", url);
const res = await fetch(url);
if (!res.ok) throw new Error(`download HTTP ${res.status}`);
const buf = Buffer.from(await res.arrayBuffer());
const out = join("remotion", "src", "assets", "music", "bgmusic-hype.mp3");
writeFileSync(out, buf);
console.log(`[music] saved -> ${out} (${Math.round(buf.length / 1024)} KB)`);
