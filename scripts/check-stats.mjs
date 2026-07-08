// One-off: pull view stats for all uploaded shorts + channel totals.
import { readFileSync, existsSync, readdirSync } from "node:fs";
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

// Channel overview
const ch = await yt.channels.list({ part: ["snippet", "statistics"], mine: true });
const c = ch.data.items?.[0];
console.log("CHANNEL:", c?.snippet?.title);
console.log("  subscribers:", c?.statistics?.subscriberCount, "| total views:", c?.statistics?.viewCount, "| videos:", c?.statistics?.videoCount);

// Collect IDs from output status.json files
const ids = new Set(["PX6RW5N0f30"]);
const out = join(ROOT, "output");
for (const day of readdirSync(out)) {
  const dayDir = join(out, day);
  let entries;
  try { entries = readdirSync(dayDir); } catch { continue; }
  for (const slug of entries) {
    const sp = join(dayDir, slug, "status.json");
    if (!existsSync(sp)) continue;
    try {
      const s = JSON.parse(readFileSync(sp, "utf8"));
      if (s.upload?.videoId) ids.add(s.upload.videoId);
    } catch {}
  }
}

const idArr = [...ids];
const res = await yt.videos.list({
  part: ["snippet", "statistics", "status"],
  id: idArr,
  maxResults: 50,
});

console.log("\nVIDEOS:");
for (const v of res.data.items || []) {
  const st = v.statistics, s = v.status;
  console.log(
    `${v.id} | ${v.snippet.publishedAt?.slice(0, 10)} | ${s.privacyStatus}${s.uploadStatus !== "processed" ? "/" + s.uploadStatus : ""} | views=${st.viewCount} likes=${st.likeCount ?? "-"} comments=${st.commentCount ?? "-"} | ${v.snippet.title.slice(0, 70)}`
  );
}
const missing = idArr.filter((i) => !(res.data.items || []).some((v) => v.id === i));
if (missing.length) console.log("\nNOT FOUND (deleted?):", missing.join(", "));
