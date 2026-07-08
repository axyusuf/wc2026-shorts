import { existsSync, statSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { loadConfig } from "../lib/config.mjs";
import { resolveFfmpeg } from "../lib/ffmpeg.mjs";

export async function qaShort({ dir, logger = console }) {
  const cfg = loadConfig();
  const mp4 = join(dir, "video.mp4");
  const checks = {
    exists: false,
    sizeOk: false,
    resolutionOk: null,
    durationOk: null,
    hasAudio: null,
    loudnorm: false,
  };

  if (!existsSync(mp4)) {
    checks.error = "video.mp4 missing";
    return { ok: false, checks };
  }
  checks.exists = true;
  checks.sizeOk = statSync(mp4).size > 50 * 1024;

  const { ffmpeg, ffprobe } = resolveFfmpeg();

  if (ffprobe) {
    try {
      const out = execFileSync(
        ffprobe,
        ["-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", mp4],
        { encoding: "utf8", timeout: 30000 },
      );
      const meta = JSON.parse(out);
      const v = (meta.streams || []).find((s) => s.codec_type === "video");
      const a = (meta.streams || []).find((s) => s.codec_type === "audio");
      checks.hasAudio = !!a;
      if (v) {
        checks.width = v.width;
        checks.height = v.height;
        checks.resolutionOk = v.width === cfg.video.width && v.height === cfg.video.height;
      }
      const dur = parseFloat(meta.format?.duration || "0");
      checks.durationSec = Math.round(dur * 10) / 10;
      checks.durationOk = dur >= cfg.video.minSeconds && dur <= cfg.video.maxSeconds;
    } catch (e) {
      logger.warn(`[qa] ffprobe failed: ${e?.message || e}`);
    }
  } else {
    logger.warn("[qa] ffprobe not found; skipping deep checks (render still valid)");
  }

  // Loudness-normalize audio to YouTube's ~ -14 LUFS target.
  if (ffmpeg) {
    try {
      const norm = join(dir, "video.norm.mp4");
      execFileSync(
        ffmpeg,
        [
          "-y", "-i", mp4,
          "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
          "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
          norm,
        ],
        { stdio: "ignore", timeout: 120000 },
      );
      rmSync(mp4);
      renameSync(norm, mp4);
      checks.loudnorm = true;
    } catch (e) {
      logger.warn(`[qa] loudnorm failed (keeping original audio): ${e?.message || e}`);
    }
  }

  const ok =
    checks.exists &&
    checks.sizeOk &&
    checks.resolutionOk !== false &&
    checks.durationOk !== false;
  logger.info(`[qa] ${ok ? "PASS" : "WARN"} ${JSON.stringify(checks)}`);
  return { ok, checks };
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

if (process.argv[1]?.endsWith("05-qa.mjs")) {
  const dir = arg("dir") || process.argv[2];
  qaShort({ dir })
    .then((r) => console.log("DONE", JSON.stringify(r.checks)))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
