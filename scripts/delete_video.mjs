import "./setup-dns.mjs";
import { readFileSync } from "node:fs";
import { google } from "googleapis";

const raw = JSON.parse(readFileSync("secrets/client_secret.json", "utf8"));
const c = raw.installed || raw.web;
const o = new google.auth.OAuth2(c.client_id, c.client_secret, c.redirect_uris?.[0]);
o.setCredentials(JSON.parse(readFileSync("secrets/youtube_token.json", "utf8")));
const yt = google.youtube({ version: "v3", auth: o });

const videoId = "TNAVtiy-_1o";
try {
  await yt.videos.delete({ id: videoId });
  console.log(`Successfully deleted video: ${videoId}`);
} catch (e) {
  console.error("Failed to delete video:", e.message || e);
}
