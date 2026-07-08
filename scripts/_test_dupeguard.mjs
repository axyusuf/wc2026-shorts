import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert";
import { normalizeTitle, findByTitle } from "../src/lib/uploads.mjs";
import { uploadShort } from "../src/steps/07-upload.mjs";
import { reuploadBacklog } from "../src/steps/07b-backlog.mjs";

const quiet = { info(){}, warn(...a){ console.log("WARN:", ...a); }, error(){} };

// 1) title normalization + lookup
assert.equal(normalizeTitle("  Hello   WORLD  "), "hello world");
const ledger = { uploads: [{ title: "Brazil vs Morocco — Preview #Shorts", videoId: "abc123" }] };
assert.ok(findByTitle(ledger, "brazil vs morocco — preview  #shorts"));
assert.equal(findByTitle(ledger, "different title"), null);
console.log("PASS 1: normalize/findByTitle");

// 2) uploadShort blocks a ledger-known title without any API call
const dir = join("output", "2026-06-12", "_dupe-guard-test");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "meta.json"), JSON.stringify({ title: "Dupe Guard Test Title #Shorts", description: "", tags: [] }));
writeFileSync(join(dir, "video.mp4"), "fake");
writeFileSync(join("data", "uploads.json"), JSON.stringify({ uploads: [{ title: "Dupe Guard Test Title #Shorts", videoId: "EXISTING1" }] }, null, 2));
const r2 = await uploadShort({ dir, logger: quiet });
assert.equal(r2.deduped, true);
assert.equal(r2.videoId, "EXISTING1");
console.log("PASS 2: uploadShort returns existing video, no insert");

// 3) backlog heals a candidate already on YouTube instead of re-uploading
writeFileSync(join("data", "uploads.json"), JSON.stringify({ uploads: [] }, null, 2));
let uploadCalled = false;
const r3 = await reuploadBacklog({
  days: 1, cap: 4, logger: quiet,
  upload: async () => { uploadCalled = true; return { videoId: "NEW", url: "x" }; },
  listRecent: async () => [{ title: "Dupe Guard Test Title #Shorts", videoId: "REMOTE99" }],
});
assert.equal(uploadCalled, false, "must NOT re-upload a title already on the channel");
const st = JSON.parse((await import("node:fs")).readFileSync(join(dir, "status.json"), "utf8"));
assert.equal(st.upload.videoId, "REMOTE99");
console.log("PASS 3: backlog healed status.json from remote, zero uploads");

// 4) backlog refuses to upload when the remote check fails (duplicate-safe)
rmSync(join(dir, "status.json"));
let uploadCalled4 = false;
const r4 = await reuploadBacklog({
  days: 1, cap: 4, logger: quiet,
  upload: async () => { uploadCalled4 = true; return { videoId: "NEW", url: "x" }; },
  listRecent: async () => { throw new Error("network down"); },
});
assert.equal(uploadCalled4, false, "must skip all re-uploads when remote check fails");
assert.equal(r4.skipped, 1);
console.log("PASS 4: remote-check failure -> no blind re-uploads");

// cleanup
rmSync(dir, { recursive: true, force: true });
writeFileSync(join("data", "uploads.json"), JSON.stringify({ uploads: [] }, null, 2));
console.log("ALL DUPE-GUARD TESTS PASS");

