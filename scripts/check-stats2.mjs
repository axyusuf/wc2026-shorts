// One-off: list ALL videos on the channel via the uploads playlist.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { google } from "googleapis";
import { ROOT } from "../src/lib/config.mjs";

function oauth() {
  const raw = JSON.parse(readFileSync(join(ROOT, "secrets", "client_secret.json"), "utf8"));
  const c = raw.installed || raw.web;
  const o = new google.auth.OAuth2(c.client_id, c.client_secret, c.redirect_uris?.[0]);
  o.setCredentials(JSON.parse(readFileSync(join(ROOT, "secrets", "youtube_token.json"), "utf8")));
  return o;
}

const yt = google.youtube({ version: "v3", auth: oauth() });
const ch = await yt.channels.list({ part: ["contentDetails"], mine: true });
const uploads = ch.data.items[0].contentDetails.relatedPlaylists.uploads;

let pageToken, all = [];
do {
  const r = await yt.playlistItems.list({ part: ["snippet", "status"], playlistId: uploads, maxResults: 50, pageToken });
  all.push(...(r.data.items || []));
  pageToken = r.data.nextPageToken;
} while (pageToken);

const ids = all.map((i) => i.snippet.resourceId.videoId);
const stats = await yt.videos.list({ part: ["statistics", "status", "snippet"], id: ids, maxResults: 50 });
for (const v of stats.data.items) {
  console.log(`${v.id} | ${v.snippet.publishedAt.slice(0, 10)} | ${v.status.privacyStatus} | views=${v.statistics.viewCount} | ${v.snippet.title.slice(0, 65)}`);
}
