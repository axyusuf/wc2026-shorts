import "../lib/dns-fix.mjs"; // MUST be first: resilient DNS for YouTube uploads
import {
  readFileSync,
  writeFileSync,
  existsSync,
  createReadStream,
  mkdirSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { createInterface } from "node:readline";
import dns from "node:dns";
import { google } from "googleapis";
import { ROOT, loadConfig } from "../lib/config.mjs";
import { withRetry } from "../lib/retry.mjs";
import { loadLedger, findByTitle, findByDir, dirKey, recordUpload } from "../lib/uploads.mjs";
import { todayStr } from "../lib/paths.mjs";

dns.setServers(["8.8.8.8", "8.8.4.4", "1.1.1.1"]);
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder("ipv4first");
}


// Decide whether a failed YouTube call is worth retrying within this run.
// Transient: 5xx server errors and network blips (ECONNRESET/ETIMEDOUT/...).
// Fail-fast: daily upload quota (quotaExceeded — won't reset tonight) and any
// auth failure (invalid_grant / 401 / 403) so it surfaces in the alert email.
function isTransientUploadErr(e) {
  const code = e?.code;
  const reason = e?.errors?.[0]?.reason || "";
  const msg = String(e?.message || e);
  if (/invalid_grant|unauthorized|forbidden/i.test(msg) || code === 401 || code === 403)
    return false;
  if (/quotaExceeded|dailyLimitExceeded/i.test(reason)) return false;
  if (typeof code === "number" && code >= 500) return true;
  if (/rateLimitExceeded|userRateLimitExceeded|backendError/i.test(reason)) return true;
  if (/ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|network|timeout/i.test(msg))
    return true;
  return false;
}

// youtube.upload alone can insert a video but NOT update its status (unlisted->public).
// The broader youtube scope is required for the videos.update publish step.
const SCOPES = ["https://www.googleapis.com/auth/youtube"];

const clientSecretPath = () =>
  process.env.YOUTUBE_CLIENT_SECRET_FILE
    ? join(ROOT, process.env.YOUTUBE_CLIENT_SECRET_FILE)
    : join(ROOT, "secrets", "client_secret.json");

const tokenPath = () =>
  process.env.YOUTUBE_TOKEN_FILE
    ? join(ROOT, process.env.YOUTUBE_TOKEN_FILE)
    : join(ROOT, "secrets", "youtube_token.json");

function oauthClient() {
  const p = clientSecretPath();
  if (!existsSync(p))
    throw new Error(
      `client secret not found at ${p} — download a Desktop OAuth client from Google Cloud Console (YouTube Data API v3)`,
    );
  const raw = JSON.parse(readFileSync(p, "utf8"));
  const c = raw.installed || raw.web;
  if (!c) throw new Error("invalid client secret json (no installed/web key)");
  const redirect =
    (c.redirect_uris && c.redirect_uris[0]) || "urn:ietf:wg:oauth:2.0:oob";
  return new google.auth.OAuth2(c.client_id, c.client_secret, redirect);
}

// One-time interactive consent: node src/steps/07-upload.mjs --auth
export async function authInteractive() {
  const o = oauthClient();
  const url = o.generateAuthUrl({
    access_type: "offline",
    scope: SCOPES,
    prompt: "consent",
  });
  console.log("\n1) Open this URL and authorize:\n\n" + url + "\n");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const code = await new Promise((res) =>
    rl.question("2) Paste the code here: ", (a) => {
      rl.close();
      res(a.trim());
    }),
  );
  const { tokens } = await o.getToken(code);
  mkdirSync(dirname(tokenPath()), { recursive: true });
  writeFileSync(tokenPath(), JSON.stringify(tokens, null, 2));
  console.log("Saved token to " + tokenPath());
}

function authedClient() {
  const o = oauthClient();
  const tp = tokenPath();
  if (!existsSync(tp))
    throw new Error(
      `no YouTube token at ${tp} — run once: node src/steps/07-upload.mjs --auth`,
    );
  o.setCredentials(JSON.parse(readFileSync(tp, "utf8")));
  return o;
}

export async function uploadShort({ dir, logger = console }) {
  const cfg = loadConfig();
  if (!cfg.upload?.enabled) {
    logger.info("[upload] disabled in config.json");
    return { skipped: true };
  }
  const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
  const mp4 = join(dir, "video.mp4");
  if (!existsSync(mp4)) throw new Error("video.mp4 missing");

  // Duplicate guard. Exact public re-uploads (2026-06-11) read as "reused
  // content" to YouTube and tanked the whole channel's distribution — return the
  // existing video instead of inserting again.
  //  - PRIMARY key = the output dir (match slug): survives title regeneration.
  //    06-metadata rewrites meta.title every run, so a re-rendered match gets a
  //    fresh title; a title-only guard let Germany-Curaçao upload twice on
  //    2026-06-15. The dir is the stable identity.
  //  - SECONDARY key = the title: catches a same-title video produced under a
  //    different dir/date.
  const ledger = loadLedger();
  const priorDir = findByDir(ledger, dir);
  if (priorDir) {
    logger.warn(
      `[upload] DUPLICATE blocked (match "${dirKey(dir)}" already uploaded) — https://youtu.be/${priorDir.videoId}`,
    );
    return { videoId: priorDir.videoId, url: `https://youtu.be/${priorDir.videoId}`, deduped: true };
  }
  const prior = findByTitle(ledger, meta.title);
  if (prior) {
    logger.warn(
      `[upload] DUPLICATE blocked — "${meta.title}" already uploaded as https://youtu.be/${prior.videoId}`,
    );
    return { videoId: prior.videoId, url: `https://youtu.be/${prior.videoId}`, deduped: true };
  }

  const yt = google.youtube({ version: "v3", auth: authedClient() });
  
  const requestedPrivacy = cfg.upload.privacyStatus || "private";

  // A fresh ReadStream per attempt — a stream consumed by a failed insert can't
  // be replayed, so withRetry must re-open the file each try.
  const res = await withRetry(
    () =>
      yt.videos.insert({
        part: ["snippet", "status"],
        requestBody: {
          snippet: {
            title: meta.title,
            description: meta.description,
            tags: meta.tags,
            categoryId: cfg.upload.categoryId || "17",
          },
          status: {
            privacyStatus: requestedPrivacy,
            selfDeclaredMadeForKids: !!cfg.upload.madeForKids,
          },
        },
        media: { body: createReadStream(mp4) },
      }),
    {
      retries: 2,
      baseMs: 15000,
      shouldRetry: isTransientUploadErr,
      onRetry: (e, n) =>
        logger.warn(`[upload] insert failed (try ${n + 1}), retrying: ${e?.message || e}`),
    },
  );
  const videoId = res.data.id;
  const url = `https://youtu.be/${videoId}`;
  recordUpload({ title: meta.title, videoId, dir, date: todayStr() });
  logger.info(`[upload] ${url} uploaded as ${requestedPrivacy}`);

  return { videoId, url };
}

// Titles + ids of the channel's most recent uploads (newest first). Used by the
// backlog re-uploader to verify against YouTube itself before re-inserting —
// the local status.json can lie (crash between insert and status write).
export async function listRecentUploads({ max = 50 } = {}) {
  const yt = google.youtube({ version: "v3", auth: authedClient() });
  const ch = await yt.channels.list({ part: ["contentDetails"], mine: true });
  const playlist = ch.data.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!playlist) return [];
  const out = [];
  let pageToken;
  while (out.length < max) {
    const r = await yt.playlistItems.list({
      part: ["snippet", "contentDetails"],
      playlistId: playlist,
      maxResults: Math.min(50, max - out.length),
      pageToken,
    });
    for (const it of r.data.items || [])
      out.push({ title: it.snippet?.title || "", videoId: it.contentDetails?.videoId || "" });
    pageToken = r.data.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

if (process.argv[1]?.endsWith("07-upload.mjs")) {
  const run = process.argv.includes("--auth")
    ? authInteractive()
    : uploadShort({ dir: arg("dir") || process.argv[2] });
  run
    .then((r) => console.log("DONE", r ? JSON.stringify(r) : ""))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
