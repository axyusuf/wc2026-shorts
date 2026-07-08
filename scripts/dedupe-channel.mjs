import { readFileSync } from "node:fs";
import { google } from "googleapis";

const raw = JSON.parse(readFileSync("secrets/client_secret.json","utf8"));
const c = raw.installed || raw.web;
const o = new google.auth.OAuth2(c.client_id, c.client_secret, c.redirect_uris?.[0]);
o.setCredentials(JSON.parse(readFileSync("secrets/youtube_token.json","utf8")));
const yt = google.youtube({version:"v3", auth:o});

const norm = (t) => String(t||"").toLowerCase().replace(/\s+/g," ").trim();

const ch = await yt.channels.list({part:["contentDetails"], mine:true});
const uploads = ch.data.items[0].contentDetails.relatedPlaylists.uploads;
let ids=[], pageToken;
do {
  const r = await yt.playlistItems.list({part:["contentDetails"], playlistId:uploads, maxResults:50, pageToken});
  ids.push(...r.data.items.map(i=>i.contentDetails.videoId)); pageToken=r.data.nextPageToken;
} while(pageToken);

const vids=[];
for (let i=0;i<ids.length;i+=50){
  const r = await yt.videos.list({part:["snippet","statistics","status"], id:ids.slice(i,i+50)});
  vids.push(...r.data.items.map(v=>({
    id:v.id, title:v.snippet.title, views:+(v.statistics.viewCount||0),
    privacy:v.status.privacyStatus, published:v.snippet.publishedAt.slice(0,10)
  })));
}

// Only touch World Cup shorts (this old channel may hold unrelated videos).
const wc = vids.filter(v=>/world cup|#shorts/i.test(v.title));
const groups = new Map();
for (const v of wc){
  const k = norm(v.title);
  if(!groups.has(k)) groups.set(k,[]);
  groups.get(k).push(v);
}

const toDelete=[];
for (const [k,g] of groups){
  if (g.length<2) continue;
  // Keep the best copy: public beats unlisted/private; then most views.
  g.sort((a,b)=>(b.privacy==="public")-(a.privacy==="public") || b.views-a.views);
  const keep=g[0];
  console.log(`\nGROUP: ${keep.title}`);
  console.log(`  KEEP   ${keep.id} ${keep.privacy} ${keep.views}v (${keep.published})`);
  for (const v of g.slice(1)){
    console.log(`  DELETE ${v.id} ${v.privacy} ${v.views}v (${v.published})`);
    toDelete.push(v);
  }
}
console.log(`\nTOTAL TO DELETE: ${toDelete.length}`);

if (process.argv.includes("--delete")){
  for (const v of toDelete){
    await yt.videos.delete({id:v.id});
    console.log(`deleted ${v.id} (${v.title.slice(0,50)} ${v.views}v)`);
  }
  console.log("DONE");
} else {
  console.log("(dry-run — pass --delete to execute)");
}
