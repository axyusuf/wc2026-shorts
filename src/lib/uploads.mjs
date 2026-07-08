import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./config.mjs";

// Persistent ledger of every successful YouTube upload. status.json alone proved
// unreliable (a crash between insert and status write made 07b-backlog re-upload
// already-published videos as exact public duplicates on 2026-06-11), so this is
// the single source of truth consulted before ANY insert.
const LEDGER_PATH = join(ROOT, "data", "uploads.json");

// Title comparison must survive YouTube's whitespace handling and case.
export function normalizeTitle(t) {
  return String(t || "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function loadLedger() {
  if (!existsSync(LEDGER_PATH)) return { uploads: [] };
  try {
    const l = JSON.parse(readFileSync(LEDGER_PATH, "utf8"));
    return Array.isArray(l?.uploads) ? l : { uploads: [] };
  } catch {
    return { uploads: [] };
  }
}

export function findByTitle(ledger, title) {
  const key = normalizeTitle(title);
  if (!key) return null;
  return ledger.uploads.find((u) => normalizeTitle(u.title) === key) || null;
}

// Stable per-short identity = the output dir's basename (the match slug, e.g.
// "germany-cura-ao-goal"). Unlike the LLM-regenerated title, the dir never drifts
// across re-renders, so this is the PRIMARY dedup key: a match re-rendered with a
// fresh title (06-metadata rewrites it every run) must still be recognized as
// already-uploaded. (2026-06-15: a title-only guard let Germany-Curaçao upload
// twice — "Historic First..." then "Wildest... Debut" — wasting scarce quota.)
// Cross-platform basename: handles both "C:\\...\\slug" and "output/date/slug".
export function dirKey(dir) {
  return String(dir || "")
    .replace(/\\/g, "/")
    .replace(/\/+$/, "")
    .split("/")
    .pop()
    .toLowerCase();
}

export function findByDir(ledger, dir) {
  const key = dirKey(dir);
  if (!key) return null;
  // Newest matching record wins (the live upload for this dir).
  for (let i = ledger.uploads.length - 1; i >= 0; i--) {
    if (dirKey(ledger.uploads[i].dir) === key) return ledger.uploads[i];
  }
  return null;
}

export function recordUpload({ title, videoId, dir = "", date = "" }) {
  const ledger = loadLedger();
  ledger.uploads.push({ title, videoId, dir, date });
  ledger.uploads = ledger.uploads.slice(-500);
  writeFileSync(LEDGER_PATH, JSON.stringify(ledger, null, 2));
  return ledger;
}
