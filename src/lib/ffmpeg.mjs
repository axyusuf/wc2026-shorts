import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// Prefer npm static binaries (downloaded at install; no winget needed).
function fromStatic() {
  let ffmpeg = null;
  let ffprobe = null;
  try {
    const p = require("ffmpeg-static");
    if (typeof p === "string" && existsSync(p)) ffmpeg = p;
  } catch {
    /* not installed */
  }
  try {
    const p = require("ffprobe-static").path;
    if (typeof p === "string" && existsSync(p)) ffprobe = p;
  } catch {
    /* not installed */
  }
  return { ffmpeg, ffprobe };
}

function onPath(bin) {
  try {
    execFileSync(bin, ["-version"], { stdio: "ignore", timeout: 8000 });
    return bin;
  } catch {
    return null;
  }
}

// winget installs Gyan.FFmpeg deep under %LOCALAPPDATA%\Microsoft\WinGet\Packages
// and may not refresh PATH for already-running shells. Search for the exe.
function searchWinget(exeLower) {
  const base = process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, "Microsoft", "WinGet", "Packages")
    : null;
  if (!base || !existsSync(base)) return null;
  const stack = [[base, 0]];
  while (stack.length) {
    const [d, depth] = stack.pop();
    if (depth > 6) continue;
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) stack.push([p, depth + 1]);
      else if (e.isFile() && e.name.toLowerCase() === exeLower) return p;
    }
  }
  return null;
}

let _cache = null;
export function resolveFfmpeg() {
  if (_cache) return _cache;
  const isWin = process.platform === "win32";
  const s = fromStatic();
  let ffmpeg = s.ffmpeg || onPath("ffmpeg");
  let ffprobe = s.ffprobe || onPath("ffprobe");
  if (!ffmpeg && isWin) ffmpeg = searchWinget("ffmpeg.exe");
  if (!ffprobe && isWin) ffprobe = searchWinget("ffprobe.exe");
  _cache = { ffmpeg, ffprobe };
  return _cache;
}
