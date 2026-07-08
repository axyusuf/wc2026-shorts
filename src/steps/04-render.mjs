import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { bundle } from "@remotion/bundler";
import {
  selectComposition,
  renderMedia,
  ensureBrowser,
} from "@remotion/renderer";
import { ROOT, loadConfig } from "../lib/config.mjs";
import { alignScenes } from "../lib/scenes.mjs";

let _bundlePromise = null;

// Bundle the Remotion project once per process and reuse across shorts.
export function getBundle(logger = console) {
  if (!_bundlePromise) {
    const entryPoint = join(ROOT, "remotion", "src", "index.ts");
    logger.info("[render] bundling Remotion project (first time is slow)…");
    _bundlePromise = bundle({ entryPoint });
  }
  return _bundlePromise;
}

export async function renderShort({ dir, logger = console }) {
  const cfg = loadConfig();
  const script = JSON.parse(readFileSync(join(dir, "script.json"), "utf8"));
  const wordsData = JSON.parse(readFileSync(join(dir, "words.json"), "utf8"));
  // narration.mp3 is optional: music-only shorts (e.g. the broadcast fan-cutaway)
  // skip TTS, so fall back to an empty audioSrc and let the bg music carry it.
  const mp3Path = join(dir, "narration.mp3");
  const audioSrc = existsSync(mp3Path)
    ? `data:audio/mpeg;base64,${readFileSync(mp3Path).toString("base64")}`
    : "";
  const tailMs = cfg.video?.tailMs ?? 600;

  // Optional AI background (same data-URL pattern as audio). Falls back to the
  // gradient Background when bg.png is absent (fal skipped/failed/disabled).
  const bgPath = join(dir, "bg.png");
  const bgImage = existsSync(bgPath)
    ? `data:image/png;base64,${readFileSync(bgPath).toString("base64")}`
    : "";

  // AI motion clip (fal Kling or ffmpeg Ken Burns fallback) — the hero short's
  // animated full-screen background. When present it overrides BOTH the
  // multi-scene stills and the single image (see Short.tsx). For remote fal URLs
  // we pass the URL straight to OffthreadVideo; for local Ken Burns clips (bg.mp4)
  // we encode as a data URI so Remotion doesn't need to serve local files.
  const bgVideoUrlPath = join(dir, "bgvideo.url");
  let bgVideo = "";
  const localMp4 = join(dir, "bg.mp4");
  if (existsSync(localMp4)) {
    // Local mp4 (either Kling download or Ken Burns fallback) → data URI (avoids file:// protocol and remote network issues in Chrome)
    bgVideo = `data:video/mp4;base64,${readFileSync(localMp4).toString("base64")}`;
    logger.info(`[render] using local bg.mp4 as data URI (${Math.round(readFileSync(localMp4).length / 1024)} KB)`);
  } else if (existsSync(bgVideoUrlPath)) {
    const urlStr = readFileSync(bgVideoUrlPath, "utf8").trim();
    if (urlStr) {
      bgVideo = urlStr; // Remote fal URL
    }
  }

  // Multi-scene: one image per narrated subject, time-aligned to the words so
  // the background switches as each is mentioned. Used on non-hero shorts only —
  // when a Kling motion clip exists it takes over the whole short, so we skip
  // multi-scene here and let VideoBackground win in Short.tsx (bgScenes would
  // otherwise shadow it, leaving the paid-for clip unused).
  let bgScenes = [];
  const scenes = Array.isArray(script.scenes) ? script.scenes : [];
  if (!bgVideo && scenes.length >= 2 && existsSync(join(dir, "scene-0.png"))) {
    bgScenes = alignScenes(scenes, wordsData.words || [], wordsData.durationMs || 20000)
      .map((r) => {
        const p = join(dir, `scene-${r.index}.png`);
        if (!existsSync(p)) return null;
        return {
          src: `data:image/png;base64,${readFileSync(p).toString("base64")}`,
          fromMs: r.fromMs,
          toMs: r.toMs,
        };
      })
      .filter(Boolean);
  }

  const inputProps = {
    script,
    audioSrc,
    words: wordsData.words || [],
    durationMs: wordsData.durationMs || 20000,
    tailMs,
    bgImage,
    bgVideo,
    bgScenes,
  };

  await ensureBrowser();
  const serveUrl = await getBundle(logger);
  const composition = await selectComposition({
    serveUrl,
    id: "Short",
    inputProps,
  });

  const out = join(dir, "video.mp4");
  logger.info(
    `[render] ${script.template} ${composition.durationInFrames}f @${composition.fps}fps -> ${out}`,
  );

  let lastPct = -1;
  await renderMedia({
    serveUrl,
    composition,
    codec: "h264",
    audioCodec: "aac",
    outputLocation: out,
    inputProps,
    concurrency: cfg.video?.concurrency ?? 2,
    imageFormat: "jpeg",
    jpegQuality: 90,
    chromiumOptions: { gl: "angle" },
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 100);
      if (pct >= lastPct + 20) {
        lastPct = pct;
        logger.info(`[render] ${pct}%`);
      }
    },
  });

  return { out, durationInFrames: composition.durationInFrames, fps: composition.fps };
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

if (process.argv[1]?.endsWith("04-render.mjs")) {
  const dir = arg("dir") || process.argv[2];
  if (!dir) {
    console.error("usage: node src/steps/04-render.mjs <shortDir>");
    process.exit(1);
  }
  renderShort({ dir })
    .then((r) => console.log("DONE", r.out))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
