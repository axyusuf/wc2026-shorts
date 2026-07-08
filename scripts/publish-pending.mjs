// One-off: flip yesterday's unlisted uploads to public using the renewed token.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { google } from "googleapis";
import { ROOT } from "../src/lib/config.mjs";

const IDS = process.argv.slice(2);
if (!IDS.length) {
  console.error("usage: node scripts/publish-pending.mjs <videoId> [<videoId> ...]");
  process.exit(1);
}

const secret = JSON.parse(
  readFileSync(join(ROOT, "secrets", "client_secret.json"), "utf8"),
);
const c = secret.installed || secret.web;
const oauth = new google.auth.OAuth2(
  c.client_id,
  c.client_secret,
  (c.redirect_uris && c.redirect_uris[0]) || "http://localhost",
);
oauth.setCredentials(
  JSON.parse(readFileSync(join(ROOT, "secrets", "youtube_token.json"), "utf8")),
);
const yt = google.youtube({ version: "v3", auth: oauth });

for (const id of IDS) {
  try {
    await yt.videos.update({
      part: ["status"],
      requestBody: { id, status: { privacyStatus: "public" } },
    });
    console.log(`PUBLIC  https://youtu.be/${id}`);
  } catch (e) {
    console.error(`FAILED  ${id}: ${e?.message || e}`);
  }
}
