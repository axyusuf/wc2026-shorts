import "../src/lib/dns-fix.mjs"; // resilient DNS first
import { produceFanCutaway } from "../src/lib/fan-broadcast.mjs";
import { todayStr } from "../src/lib/paths.mjs";

// Prototype: one broadcast fan-cutaway short. Defaults to today's marquee match
// (Argentina vs Algeria). Override with flags:
//   node scripts/proto-fan.mjs --home Argentina --away Algeria --featured Argentina \
//        --score "2-0" --minute "73'" --group J
function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

const opts = {
  home: arg("home", "Argentina"),
  away: arg("away", "Algeria"),
  featured: arg("featured", arg("home", "Argentina")),
  score: arg("score", "2-0"),
  minute: arg("minute", "73'"),
  group: arg("group", "J"),
  date: arg("date", todayStr()),
  scene: arg("scene", null), // "pitch" | "stands" | null (auto)
  variantOffset: Number(arg("variantOffset", 0)) || 0, // dial in a specific pose for testing
  noUpload: process.argv.includes("--no-upload"),
};

console.log("[proto-fan] generating:", JSON.stringify(opts));
produceFanCutaway({ ...opts, logger: console })
  .then((r) => {
    console.log(r.ok ? `OK -> ${r.mp4}` : `FAILED (no mp4) dir=${r.dir}`);
    process.exit(r.ok ? 0 : 1);
  })
  .catch((e) => {
    console.error("FAILED", e?.stack || e?.message || e);
    process.exit(1);
  });
