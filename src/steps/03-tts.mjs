import { createWriteStream, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { loadConfig } from "../lib/config.mjs";

// Azure/Edge boundary offsets are in 100-nanosecond ticks. 10,000 ticks = 1 ms.
const TICKS_PER_MS = 10000;

export async function synthTTS({ dir, text = null, logger = console }) {
  const cfg = loadConfig();
  let narration = text;
  if (!narration) {
    const script = JSON.parse(readFileSync(join(dir, "script.json"), "utf8"));
    narration = script.narration;
  }
  narration = (narration || "").trim();
  if (!narration) throw new Error("no narration text to synthesize");

  const voice = cfg.tts?.voice || "en-US-AndrewNeural";
  // Higher-fidelity audio reads far less "tinny/AI" than the old 24kHz/48kbps.
  const fmtKey = cfg.tts?.format || "AUDIO_48KHZ_192KBITRATE_MONO_MP3";
  const fmt =
    OUTPUT_FORMAT[fmtKey] ||
    OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3 ||
    OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3;
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, fmt, {
    wordBoundaryEnabled: true,
  });

  const { audioStream, metadataStream } = tts.toStream(narration, {
    rate: cfg.tts?.rate ?? "+0%",
    pitch: cfg.tts?.pitch ?? "+0Hz",
  });

  const mp3Path = join(dir, "narration.mp3");
  const words = [];

  const onMeta = (chunk) => {
    try {
      const obj = JSON.parse(chunk.toString());
      for (const m of obj.Metadata || []) {
        if (m.Type === "WordBoundary" && m.Data) {
          const startMs = Math.round((m.Data.Offset || 0) / TICKS_PER_MS);
          const durMs = Math.round((m.Data.Duration || 0) / TICKS_PER_MS);
          const w = (m.Data.text && m.Data.text.Text) || m.Data.Text || "";
          if (w) words.push({ text: w, startMs, endMs: startMs + durMs });
        }
      }
    } catch {
      /* partial chunk; ignore */
    }
  };

  await new Promise((resolve, reject) => {
    const out = createWriteStream(mp3Path);
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    audioStream.on("error", reject);
    out.on("error", reject);
    if (metadataStream) {
      metadataStream.on("data", onMeta);
      metadataStream.on("error", reject);
    }
    audioStream.pipe(out);
    // Resolve shortly after audio is fully written so any trailing word-boundary
    // metadata has a chance to flush.
    out.on("finish", () => setTimeout(done, 300));
  });

  const lastEnd = words.length
    ? words[words.length - 1].endMs
    : Math.round((narration.split(/\s+/).length / 2.6) * 1000);

  const result = {
    voice,
    text: narration,
    words,
    wordCount: words.length,
    durationMs: lastEnd,
  };
  writeFileSync(join(dir, "words.json"), JSON.stringify(result, null, 2));
  logger.info(
    `[tts] ${words.length} words, ~${(lastEnd / 1000).toFixed(1)}s, voice=${voice} -> ${mp3Path}`,
  );
  return { mp3Path, ...result };
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

if (process.argv[1]?.endsWith("03-tts.mjs")) {
  const dir = arg("dir") || process.argv[2];
  if (!dir) {
    console.error("usage: node src/steps/03-tts.mjs <shortDir>");
    process.exit(1);
  }
  synthTTS({ dir })
    .then((r) => console.log("DONE", r.mp3Path))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
