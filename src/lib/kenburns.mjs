import { existsSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { resolveFfmpeg } from "./ffmpeg.mjs";

// Free fallback for Kling: animate a still image with a slow Ken Burns
// (zoom + pan) effect via ffmpeg. Not as good as AI video, but:
//   - $0 cost
//   - ~3-5 seconds to generate
//   - Gives visual motion so the short doesn't feel static
//
// Produces a 5-second 1080x1920 mp4 at 30fps. The camera slowly pushes
// in on the center of the image with a slight drift upward. The still
// is scaled to 120% and eased with a smooth sine curve.
//
// Returns { ok: true, path } on success or { ok: false, error } on failure.

const DURATION = 5;
const FPS = 30;
const W = 1080;
const H = 1920;

// The 4 zoom/pan motions, parametrized by the segment's frame count.
function kbDirections(totalFrames) {
  return [
    `zoompan=z='1.0+0.2*on/${totalFrames}':x='iw/2-(iw/zoom/2)+sin(on/${totalFrames}*PI/2)*30':y='ih/2-(ih/zoom/2)-on/${totalFrames}*40':d=${totalFrames}:s=${W}x${H}:fps=${FPS}`,
    `zoompan=z='1.0+0.2*on/${totalFrames}':x='iw/2-(iw/zoom/2)+sin(on/${totalFrames}*PI/2)*50':y='ih/2-(ih/zoom/2)-sin(on/${totalFrames}*PI/2)*20':d=${totalFrames}:s=${W}x${H}:fps=${FPS}`,
    `zoompan=z='1.2-0.15*on/${totalFrames}':x='iw/2-(iw/zoom/2)-sin(on/${totalFrames}*PI/2)*30':y='ih/2-(ih/zoom/2)+sin(on/${totalFrames}*PI/2)*25':d=${totalFrames}:s=${W}x${H}:fps=${FPS}`,
    `zoompan=z='1.0+0.25*on/${totalFrames}':x='iw/2-(iw/zoom/2)+sin(on/${totalFrames}*PI/2)*40':y='ih/2-(ih/zoom/2)-sin(on/${totalFrames}*PI/2)*35':d=${totalFrames}:s=${W}x${H}:fps=${FPS}`,
  ];
}

// Ken Burns MONTAGE: stitch several stills into ONE clip, each getting its own
// zoom/pan segment, so the background CHANGES through the short (different fans
// of the same country). $0 (ffmpeg only). Falls back to single-image Ken Burns
// when only one image is given. Returns { ok, path } / { ok:false, error }.
export function kenBurnsMontage(inputPngs, outputMp4, { logger = console, totalSec = 8 } = {}) {
  const { ffmpeg } = resolveFfmpeg();
  if (!ffmpeg) return { ok: false, error: "ffmpeg not found" };
  const imgs = (inputPngs || []).filter((p) => p && existsSync(p));
  if (!imgs.length) return { ok: false, error: "no input images" };
  if (imgs.length === 1) return kenBurnsAnimate(imgs[0], outputMp4, { logger });

  const segSec = Math.max(2, Math.round((totalSec / imgs.length) * 100) / 100);
  const segFrames = Math.round(segSec * FPS);
  const dirs = kbDirections(segFrames);
  const outDir = dirname(outputMp4);
  const segs = [];
  try {
    imgs.forEach((img, i) => {
      const seg = join(outDir, `kb-seg-${i}.mp4`);
      execFileSync(ffmpeg, [
        "-y", "-loop", "1", "-i", img,
        "-vf", dirs[i % dirs.length],
        "-t", String(segSec),
        "-r", String(FPS),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast", "-crf", "23",
        seg,
      ], { timeout: 30000, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      segs.push(seg);
    });
    // Concatenate the segments (re-encode for safe, uniform timestamps).
    const listFile = join(outDir, "kb-list.txt");
    writeFileSync(listFile, segs.map((s) => `file '${s.replace(/\\/g, "/")}'`).join("\n"));
    execFileSync(ffmpeg, [
      "-y", "-f", "concat", "-safe", "0", "-i", listFile,
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast", "-crf", "23",
      outputMp4,
    ], { timeout: 45000, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    try {
      segs.forEach((s) => existsSync(s) && unlinkSync(s));
      if (existsSync(listFile)) unlinkSync(listFile);
    } catch { /* cleanup best-effort */ }
    logger.info(`[kenburns] montage wrote ${outputMp4} (${imgs.length} stills × ${segSec}s)`);
    return { ok: true, path: outputMp4 };
  } catch (e) {
    logger.error(`[kenburns] montage failed: ${e?.message || e}`);
    return { ok: false, error: String(e?.message || e) };
  }
}

export function kenBurnsAnimate(inputPng, outputMp4, { logger = console } = {}) {
  const { ffmpeg } = resolveFfmpeg();
  if (!ffmpeg) {
    logger.warn("[kenburns] ffmpeg not found — cannot generate fallback video");
    return { ok: false, error: "ffmpeg not found" };
  }
  if (!existsSync(inputPng)) {
    logger.warn(`[kenburns] input not found: ${inputPng}`);
    return { ok: false, error: "input not found" };
  }

  // Pick a random motion direction for variety (each match looks different).
  // zoompan filter: z=zoom level (1.0=original), x/y=pan position.
  // 'on' = output total frames, 'd' = duration per input frame in output frames.
  const totalFrames = DURATION * FPS;
  const directions = kbDirections(totalFrames);
  const filter = directions[Math.floor(Math.random() * directions.length)];

  try {
    execFileSync(ffmpeg, [
      "-y",
      "-loop", "1",
      "-i", inputPng,
      "-vf", filter,
      "-t", String(DURATION),
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-preset", "fast",
      "-crf", "23",
      outputMp4,
    ], {
      timeout: 30000,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    logger.info(`[kenburns] wrote ${outputMp4}`);
    return { ok: true, path: outputMp4 };
  } catch (e) {
    logger.error(`[kenburns] failed: ${e?.message || e}`);
    return { ok: false, error: String(e?.message || e) };
  }
}
