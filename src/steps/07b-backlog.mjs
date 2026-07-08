import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { OUTPUT, todayStr } from "../lib/paths.mjs";
import { loadConfig } from "../lib/config.mjs";
import { uploadShort, listRecentUploads } from "./07-upload.mjs";
import { normalizeTitle, recordUpload, loadLedger, findByDir, dirKey } from "../lib/uploads.mjs";

// Persist an upload result onto a short's status.json so it is no longer a
// backlog candidate. Clears any stale error from an earlier quota-blocked try.
function writeUploadStatus(dir, up) {
  const sp = join(dir, "status.json");
  let st = {};
  try {
    st = existsSync(sp) ? JSON.parse(readFileSync(sp, "utf8")) : {};
  } catch {
    st = {};
  }
  st.upload = up;
  delete st.error;
  writeFileSync(sp, JSON.stringify(st, null, 2));
}

// Upload priority (lower = first): a genuinely-missing MATCH hero short (…-goal)
// must beat the daily recap for the limited daily-quota slots.
function priorityRank(dir) {
  return /recap/i.test(dirKey(dir)) ? 2 : 0;
}

// Recent date folders (output/YYYY-MM-DD/) for the last `days` days, newest first.
function recentDates(days) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push(todayStr(d));
  }
  return out;
}

// Don't grab a short that's still being produced. If video.mp4 was written in the
// last few minutes another process (the main pipeline, or a manual regen) is very
// likely mid-render/mid-upload on it; uploading it here too races that process
// into a public duplicate (happened 2026-06-15 when a manual Sweden regen ran
// alongside the scheduled tick). Real backlog items are minutes/hours old.
const FRESH_MS = 3 * 60 * 1000;

// A short dir is a re-upload candidate if it has a rendered video + metadata
// but no recorded successful upload (rendered last run, failed/never published).
function isCandidate(dir) {
  if (!existsSync(join(dir, "video.mp4")) || !existsSync(join(dir, "meta.json")))
    return false;
  try {
    if (Date.now() - statSync(join(dir, "video.mp4")).mtimeMs < FRESH_MS) return false;
  } catch {}
  const sp = join(dir, "status.json");
  if (!existsSync(sp)) return true; // produced but never tracked an upload
  try {
    const st = JSON.parse(readFileSync(sp, "utf8"));
    return !st?.upload?.url; // missing or failed upload
  } catch {
    return true;
  }
}

// Scan the last `days` days for shorts that rendered but never made it to
// YouTube and re-upload them (capped per run to protect the daily upload quota).
// Best-effort: a single failure is logged and skipped, never thrown.
export async function reuploadBacklog({
  days = 3,
  cap = 4,
  logger = console,
  upload = uploadShort, // injectable for testing (avoids real YouTube calls)
  listRecent = listRecentUploads, // injectable: remote dupe-check source
} = {}) {
  const cfg = loadConfig();
  if (!cfg.upload?.enabled) return { recovered: 0, attempted: 0, candidates: 0 };

  const dirs = [];
  for (const date of recentDates(days)) {
    const dayDir = join(OUTPUT, date);
    if (!existsSync(dayDir)) continue;
    let entries;
    try {
      entries = readdirSync(dayDir);
    } catch {
      continue;
    }
    for (const name of entries) {
      const dir = join(dayDir, name);
      try {
        if (!statSync(dir).isDirectory()) continue;
      } catch {
        continue;
      }
      if (isCandidate(dir)) dirs.push(dir);
    }
  }

  if (!dirs.length) return { recovered: 0, attempted: 0, candidates: 0 };

  // (A) Local dir-keyed heal. Any candidate whose match dir is ALREADY in the
  // upload ledger was published before — its meta.json title may since have been
  // regenerated (06-metadata rewrites it every run). Heal its status.json from
  // the ledger and DROP it from the queue so it is never re-uploaded and never
  // spends a scarce daily-quota slot. This is the exact gap that produced the
  // Germany-Curaçao public duplicate on 2026-06-15.
  const ledger = loadLedger();
  const pending = [];
  let healedLocal = 0;
  for (const dir of dirs) {
    const rec = findByDir(ledger, dir);
    if (rec?.videoId) {
      writeUploadStatus(dir, { videoId: rec.videoId, url: `https://youtu.be/${rec.videoId}` });
      logger.info(
        `[backlog] healed from ledger (already uploaded, NOT re-uploaded) ${dirKey(dir)} -> https://youtu.be/${rec.videoId}`,
      );
      healedLocal++;
    } else {
      pending.push(dir);
    }
  }
  if (!pending.length)
    return { recovered: 0, attempted: 0, candidates: dirs.length, healedLocal, skipped: 0 };

  // (B) Priority: a genuinely-missing MATCH hero short (…-goal) must win the
  // limited daily upload slots over the daily recap. Without this, the quota that
  // opens at the daily reset can be spent on a lower-value short while a real
  // match goes unpublished (Sweden-Tunisia waited hours behind a Curaçao
  // re-upload on 2026-06-15).
  pending.sort((a, b) => priorityRank(a) - priorityRank(b));

  logger.info(
    `[backlog] ${pending.length} unpublished short(s) to upload; cap=${cap}` +
      (healedLocal ? ` (+${healedLocal} healed from ledger)` : ""),
  );

  // Verify against YouTube itself before re-inserting anything. status.json can
  // be missing even though the video IS up (crash between insert and status
  // write) — that exact gap produced public duplicates on 2026-06-11. If the
  // remote check fails we skip re-uploads entirely: a missed recovery costs one
  // night; a duplicate public upload poisons the channel.
  let remote;
  try {
    remote = await listRecent({ max: 50 });
  } catch (e) {
    logger.warn(
      `[backlog] cannot verify against YouTube (${e?.message || e}) — skipping all re-uploads (duplicate-safe)`,
    );
    return { recovered: 0, attempted: 0, candidates: dirs.length, healedLocal, skipped: pending.length };
  }
  const remoteByTitle = new Map(remote.map((v) => [normalizeTitle(v.title), v]));

  let recovered = 0;
  let attempted = 0;
  const recoveredUrls = [];
  for (const dir of pending.slice(0, cap)) {
    // Already on the channel (matched by title)? Heal + learn the dir mapping
    // (so dir-keyed dedup catches it next time) instead of re-uploading.
    try {
      const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
      const found = remoteByTitle.get(normalizeTitle(meta.title));
      if (found) {
        writeUploadStatus(dir, { videoId: found.videoId, url: `https://youtu.be/${found.videoId}` });
        recordUpload({ title: meta.title, videoId: found.videoId, dir, date: todayStr() });
        logger.info(
          `[backlog] healed (already on YouTube, NOT re-uploaded) ${dirKey(dir)} -> https://youtu.be/${found.videoId}`,
        );
        continue;
      }
    } catch (e) {
      logger.warn(`[backlog] dupe-check failed for ${dir}, skipping (duplicate-safe): ${e?.message || e}`);
      continue;
    }

    attempted++;
    try {
      const up = await upload({ dir, logger });
      if (up?.url) {
        recovered++;
        recoveredUrls.push(up.url);
        writeUploadStatus(dir, up);
        logger.info(`[backlog] recovered ${dirKey(dir)} -> ${up.url}`);
      }
    } catch (e) {
      logger.warn(`[backlog] re-upload failed for ${dir}: ${e?.message || e}`);
    }
  }

  const skipped = pending.length - attempted;
  if (skipped > 0) logger.info(`[backlog] ${skipped} candidate(s) left for next run (cap reached)`);
  return { recovered, attempted, candidates: dirs.length, recoveredUrls, healedLocal, skipped };
}

if (process.argv[1]?.endsWith("07b-backlog.mjs")) {
  const arg = (n, d) => {
    const i = process.argv.indexOf(`--${n}`);
    return i >= 0 ? process.argv[i + 1] : d;
  };
  reuploadBacklog({ days: parseInt(arg("days", "3"), 10), cap: parseInt(arg("cap", "4"), 10) })
    .then((r) => console.log("DONE", JSON.stringify(r)))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
