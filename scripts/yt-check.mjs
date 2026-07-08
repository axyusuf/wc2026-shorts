import "../src/lib/dns-fix.mjs";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import dns from "node:dns";
import { google } from "googleapis";
import { ROOT } from "../src/lib/config.mjs";

dns.setServers(["8.8.8.8", "8.8.4.4", "1.1.1.1"]);
if (dns.setDefaultResultOrder) dns.setDefaultResultOrder("ipv4first");

function authed() {
  const cs = join(ROOT, "secrets", "client_secret.json");
  const tk = join(ROOT, "secrets", "youtube_token.json");
  const raw = JSON.parse(readFileSync(cs, "utf8"));
  const c = raw.installed || raw.web;
  const o = new google.auth.OAuth2(c.client_id, c.client_secret, (c.redirect_uris && c.redirect_uris[0]) || "urn:ietf:wg:oauth:2.0:oob");
  o.setCredentials(JSON.parse(readFileSync(tk, "utf8")));
  return o;
}

const yt = google.youtube({ version: "v3", auth: authed() });

// 1) Which channel is this token for?
const ch = await yt.channels.list({ part: ["snippet", "contentDetails", "statistics"], mine: true });
const c0 = ch.data.items?.[0];
console.log("=== AUTHED CHANNEL ===");
console.log("title:", c0?.snippet?.title);
console.log("channelId:", c0?.id);
console.log("customUrl:", c0?.snippet?.customUrl);
console.log("videoCount:", c0?.statistics?.videoCount);

// 2) Do the recorded video IDs actually exist + what status?
const ids = ["RSZ8q41uSDU", "PH9KGcd3AGc", "EfsA5A8BpJQ", "1mDTSzNTLec", "k3juPaAC6rw"];
const vids = await yt.videos.list({ part: ["snippet", "status"], id: ids });
console.log("\n=== RECORDED VIDEO IDS ===");
const found = new Set();
for (const v of vids.data.items || []) {
  found.add(v.id);
  console.log(`${v.id} | ${v.status?.privacyStatus} | ${v.status?.uploadStatus} | ${v.snippet?.title?.slice(0, 50)}`);
}
for (const id of ids) if (!found.has(id)) console.log(`${id} | NOT FOUND (deleted or wrong account)`);

// 3) The channel's actual recent uploads
const pl = c0?.contentDetails?.relatedPlaylists?.uploads;
console.log("\n=== CHANNEL RECENT UPLOADS ===");
if (pl) {
  const r = await yt.playlistItems.list({ part: ["snippet", "contentDetails"], playlistId: pl, maxResults: 15 });
  for (const it of r.data.items || [])
    console.log(`${it.contentDetails?.videoId} | ${it.snippet?.title?.slice(0, 55)}`);
  if (!(r.data.items || []).length) console.log("(no uploads in this channel)");
} else {
  console.log("(no uploads playlist)");
}
