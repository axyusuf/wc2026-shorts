import { writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { loadConfig } from "./config.mjs";
import { runClaudeText, extractJson } from "./claude.mjs";
import { resolveFfmpeg } from "./ffmpeg.mjs";

// Real photo lookup for the HERO (viral-moment) short. Instead of a fully
// synthetic FLUX render, ground the clip in reality: use Claude + WebSearch to
// find ONE freely-reusable photograph (Wikimedia Commons / public domain / CC)
// of the relevant team, stadium, or tournament, download it, cover-crop it to
// 1080x1920, and hand it to the Kling/Ken Burns animator as bg.png.
//
// STRICT licensing: only freely-reusable sources are accepted; copyrighted
// agency/press/broadcast images are rejected. Any failure is non-fatal — the
// caller falls back to the FLUX still, so a miss never kills a short.

const W = 1080;
const H = 1920;

const SYSTEM =
  "You find ONE real, freely-reusable photograph URL for a faceless, automated " +
  "FIFA World Cup 2026 YouTube Shorts channel. You use WebSearch/WebFetch. You " +
  "return ONLY one minified JSON object — no markdown, no commentary.";

// Two search passes. STRICT (pass 1) hunts the best-quality "Scotland-grade"
// asset: a free-licensed portrait of the actual key player in his NATIONAL kit.
// If that misses, RELAXED (pass 2) widens to any on-topic real photo (the
// national team in action/celebrating, fans, the venue, the trophy) — a real
// photo of the right nation still beats the generic AI-render look, so we only
// fall back to FLUX when truly nothing free exists.
function buildPrompt(query, relax = false) {
  const common = [
    `STRICT licensing — the image MUST be freely reusable. Prefer Wikimedia Commons (upload.wikimedia.org), public-domain, or Creative Commons (CC0 / CC BY / CC BY-SA). NEVER return copyrighted agency/press images (Getty, AP, Reuters, AFP, Alamy, Shutterstock) or TV/broadcast screenshots.`,
    `The URL MUST be a DIRECT image file ending in .jpg/.jpeg/.png/.webp (not a web/article page). For Wikimedia, return the direct upload.wikimedia.org "/commons/" file URL, NOT the "File:" wiki page.`,
    `Return ONLY this JSON: {"url":"<direct image url, or empty string>","source":"wikimedia|public_domain|cc|none","license":"<e.g. CC BY-SA 4.0 / Public domain>","credit":"<author or source>","subject":"<what the photo shows>"}`,
    `NEVER invent or guess a URL — only return a URL you actually found.`,
    `Return the JSON now.`,
  ];
  if (!relax) {
    return [
      `Find ONE real photograph that best illustrates this topic: "${String(query).slice(0, 300)}".`,
      ...common.slice(0, 2),
      `Subject priority (in order): a freely-licensed portrait or action shot of the SPECIFIC key player named in the topic, in their NATIONAL team jersey; then the national team in action or celebrating; then the real national stadium/venue. A large landscape image is fine (it will be cropped to vertical).`,
      `STRICT jersey/logo requirement: The player MUST be wearing their national team jersey. If the only available photo shows the player in a club jersey (like Al Arabi, Bayern, etc.), training wear, or has visible club/sponsor logos (like Adidas, Emirates, etc.), do NOT return it. Instead, return {"url":"","source":"none"} so a second, broader search can run.`,
      ...common.slice(2),
    ].join("\n");
  }
  return [
    `A strict search for a national-team player portrait found nothing free. Now find ONE real, freely-reusable photograph that is simply ON-TOPIC for: "${String(query).slice(0, 300)}".`,
    ...common.slice(0, 2),
    `Acceptable subjects (any ONE, prefer earlier): one of the two NATIONAL teams in action or celebrating; the national-team supporters/crowd; the actual stadium/venue of the match; a freely-licensed portrait of the key player even if not perfect; or the World Cup 2026 setting. A clean photo with no prominent club crest or sponsor lettering is strongly preferred, but a real, on-topic national-team or venue photo beats returning nothing.`,
    `Only return {"url":"","source":"none"} if you genuinely cannot find ANY freely-licensed on-topic real photo.`,
    ...common.slice(2),
  ].join("\n");
}

// Cover-crop an arbitrary image buffer to a 1080x1920 PNG at outPath. Falls back
// to writing the raw bytes if ffmpeg is unavailable (Remotion/Kling still cope).
function coverToVertical(inputBuf, outPath, logger) {
  const { ffmpeg } = resolveFfmpeg();
  if (!ffmpeg) {
    writeFileSync(outPath, inputBuf);
    logger.info("[realphoto] ffmpeg missing — wrote raw image (no cover-crop)");
    return;
  }
  const tmp = join(dirname(outPath), "_realsrc.img");
  writeFileSync(tmp, inputBuf);
  try {
    execFileSync(
      ffmpeg,
      [
        "-y",
        "-i", tmp,
        "-vf", `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`,
        "-frames:v", "1",
        outPath,
      ],
      { timeout: 30000, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
    );
  } finally {
    try {
      rmSync(tmp, { force: true });
    } catch {
      /* ignore */
    }
  }
}

// One search pass: ask Claude+WebSearch for a free image URL, validate it's a
// direct image link. Returns the parsed result object (with .url) or null.
async function searchPhoto({ query, relax, model, timeoutMs, logger }) {
  let res;
  try {
    const text = await runClaudeText({
      system: SYSTEM,
      prompt: buildPrompt(query, relax),
      model,
      allowedTools: ["WebSearch", "WebFetch"],
      timeoutMs,
      retries: 2,
    });
    res = extractJson(text);
  } catch (e) {
    logger.warn(`[realphoto] ${relax ? "relaxed" : "strict"} search failed (non-fatal): ${e?.message || e}`);
    return null;
  }

  const url = String(res?.url || "").trim();
  if (!url || !/^https?:\/\//i.test(url)) {
    logger.info(`[realphoto] ${relax ? "relaxed" : "strict"} pass found no free image`);
    return null;
  }
  if (!/\.(jpe?g|png|webp)(\?|#|$)/i.test(url)) {
    logger.info(`[realphoto] url is not a direct image, skipping: ${url.slice(0, 120)}`);
    return null;
  }
  return { ...res, url };
}

// Download a found image, validate it, cover-crop to vertical. Returns the
// success object or null (so the caller can try the next pass / FLUX).
async function downloadPhoto({ res, outPath, logger }) {
  try {
    const r = await fetch(res.url, {
      headers: {
        // Wikimedia requires a descriptive UA or returns 403.
        "user-agent": "wc2026-shorts/1.0 (+educational; contact bgook333@gmail.com)",
      },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const ct = r.headers.get("content-type") || "";
    if (!/^image\//i.test(ct)) throw new Error(`not an image (content-type ${ct})`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 8000) throw new Error(`image too small (${buf.length}B)`);

    coverToVertical(buf, outPath, logger);
    logger.info(
      `[realphoto] OK ${res.source || "?"} (${Math.round(buf.length / 1024)}KB) — ` +
        `${res.subject || "?"} [${res.license || "?"}${res.credit ? `, ${res.credit}` : ""}]`,
    );
    return {
      ok: true,
      path: outPath,
      url: res.url,
      source: res.source || "",
      license: res.license || "",
      credit: res.credit || "",
      subject: res.subject || "",
    };
  } catch (e) {
    logger.warn(`[realphoto] download/process failed (non-fatal): ${e?.message || e}`);
    return null;
  }
}

export async function fetchRealPhoto({
  query,
  outPath,
  logger = console,
  timeoutMs = 240000,
} = {}) {
  if (!query || !outPath) return null;
  const cfg = loadConfig();
  const model = cfg.claude?.model;

  // Two passes: strict (national-jersey player portrait — "Scotland-grade"),
  // then relaxed (any on-topic real photo) so a missed portrait drops to a real
  // team/venue/fan shot rather than straight to the generic FLUX render.
  for (const relax of [false, true]) {
    const res = await searchPhoto({ query, relax, model, timeoutMs, logger });
    if (!res) continue;
    const out = await downloadPhoto({ res, outPath, logger });
    if (out) return out;
  }
  logger.info("[realphoto] no free image found in either pass — using FLUX still");
  return null;
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

if (process.argv[1]?.endsWith("realphoto.mjs")) {
  const query = arg("query") || "FIFA World Cup 2026 USA national team stadium";
  const outPath = arg("out") || join(process.cwd(), "realphoto-test.png");
  fetchRealPhoto({ query, outPath })
    .then((r) => console.log(r?.ok ? `DONE ${r.path}` : "NONE"))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
