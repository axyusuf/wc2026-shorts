import "../src/lib/dns-fix.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { uploadShort } from "../src/steps/07-upload.mjs";

// Upload a single already-rendered short dir, optionally overriding the title
// (so a fresh-style re-test passes the dir/title dedup guard).
//   node scripts/upload-one.mjs "<absolute dir>" "<title>"
const dir = process.argv[2];
const title = process.argv[3];
if (!dir) {
  console.error("usage: node scripts/upload-one.mjs <dir> [title]");
  process.exit(1);
}
if (title) {
  const mp = join(dir, "meta.json");
  const meta = JSON.parse(readFileSync(mp, "utf8"));
  meta.title = title;
  writeFileSync(mp, JSON.stringify(meta, null, 2));
  console.log("[upload-one] title overridden -> " + title);
}
const r = await uploadShort({ dir, logger: console });
console.log("RESULT " + JSON.stringify(r));
