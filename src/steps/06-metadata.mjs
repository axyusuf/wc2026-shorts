import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../lib/config.mjs";
import { agentPrompt } from "../lib/agents.mjs";
import { runClaudeJson } from "../lib/claude.mjs";

export async function makeMetadata({ dir, logger = console, forceTitle = null }) {
  const cfg = loadConfig();

  // Idempotent: if this short already has metadata with a real title, keep it.
  // The title is the human-facing identity of the upload; regenerating it on a
  // re-render (Claude returns a different phrasing each time) is what let the
  // title-keyed dupe-guard miss Germany-Curaçao and upload it twice on
  // 2026-06-15. The dir-keyed guard now also covers this, but a stable title is
  // the cleaner root fix. Delete meta.json to force a fresh title.
  const metaPath = join(dir, "meta.json");
  if (existsSync(metaPath)) {
    try {
      const existing = JSON.parse(readFileSync(metaPath, "utf8"));
      if (existing && typeof existing.title === "string" && existing.title.trim()) {
        logger.info(`[meta] reusing existing meta.json (stable title): ${existing.title}`);
        return existing;
      }
    } catch {
      // unreadable/corrupt — fall through and regenerate
    }
  }

  const script = JSON.parse(readFileSync(join(dir, "script.json"), "utf8"));

  let meta;
  if (forceTitle) {
    // Deterministic themed metadata (e.g. cicada goal shorts): skip the SEO
    // agent entirely so the title is exactly the match-specific theme we want.
    // The copyright sanitizer below still runs (adds the AI marker/disclosure).
    logger.info(`[meta] forced title: ${forceTitle}`);
    meta = {
      title: forceTitle,
      description:
        `${forceTitle}\n\nA fun AI-animated take on the goal. ` +
        `Subscribe for daily World Cup 2026 shorts ⚽🔥\n\n#Shorts #WorldCup2026 #Soccer`,
      tags: ["cicada goal", "cicada", "funny football", "ai animation", "goal animation"],
      hashtags: ["#Shorts", "#WorldCup2026", "#Soccer"],
    };
  } else {
    const system = agentPrompt("youtube-seo");
    const prompt =
      "Generate metadata and return the JSON object.\n\n" +
      JSON.stringify({
        title_working: script.title_working,
        narration: script.narration,
        angle: script.angle,
        visual: script.visual,
      });
    try {
      meta = await runClaudeJson({
        system,
        prompt,
        model: cfg.claude?.model,
        timeoutMs: 120000,
      });
    } catch (e) {
      logger.warn(`[meta] generation failed, using fallback: ${e?.message || e}`);
      meta = {
        title: `${script.title_working} #Shorts`,
        description: `${script.visual.headline}\n\nFollow for daily World Cup 2026 shorts.\n\n#Shorts #WorldCup2026 #Soccer`,
        tags: [],
        hashtags: ["#Shorts", "#WorldCup2026", "#Soccer"],
      };
    }
  }

  // Merge base tags, dedupe, cap to 18, lowercase.
  const base = cfg.baseTags || [];
  meta.tags = Array.from(
    new Set([...(meta.tags || []), ...base].map((t) => String(t).toLowerCase())),
  ).slice(0, 18);

  // Copyright-safety sanitizer (deterministic — does NOT trust Claude to obey
  // the prompt). These shorts are AI-animated recreations, not real footage.
  // A real Messi-goal short was removed by YouTube because the auto title said
  // "just scored… highlights". Strip that language and guarantee an AI marker.
  meta = sanitizeCopyrightMeta(meta, script);

  let title = meta.title || script.title_working || "World Cup 2026";
  if (!/#shorts/i.test(title)) title = `${title} #Shorts`;
  meta.title = title.slice(0, 100);
  if (!Array.isArray(meta.hashtags) || !meta.hashtags.length)
    meta.hashtags = ["#Shorts", "#WorldCup2026", "#Soccer"];

  writeFileSync(join(dir, "meta.json"), JSON.stringify(meta, null, 2));
  logger.info(`[meta] ${meta.title}`);
  return meta;
}

// Strip "real footage / highlights" language and guarantee an AI-animation
// marker + disclosure. Belt-and-suspenders against the youtube-seo agent
// drifting back to takedown-prone phrasing.
const BANNED = /\b(highlights?|full\s+match|footage|live\s+stream|livestream|replay|broadcast)\b/gi;
export function sanitizeCopyrightMeta(meta, script = {}) {
  const m = { ...meta };
  const scrub = (s) => String(s || "").replace(BANNED, "").replace(/\s{2,}/g, " ").trim();

  // Title: scrub banned words, ensure an AI/animated marker is present. A
  // "cicada goal" title is an obviously-surreal original format (a bug scores)
  // — clearly not real footage — so it's exempt from the appended AI marker and
  // keeps its clean proven phrasing. The description still carries the disclosure.
  let title = scrub(m.title || script.title_working || "World Cup 2026");
  if (!/\b(ai|animat|recreat)/i.test(title) && !/cicada/i.test(title)) {
    const tail = " — AI animation 🎨";
    title = title
      .replace(/\s*#shorts\s*$/i, "")
      .replace(/[\s—–-]+$/, "") // strip trailing dashes/space left by scrub
      .slice(0, 100 - tail.length - 9)
      .trim() + tail;
  }
  m.title = title;

  // Description: scrub banned words, force disclosure as the first line.
  const DISCLOSURE = "AI-animated recreation — not real footage.";
  let desc = scrub(m.description || "");
  if (!/ai-?animated recreation/i.test(desc)) desc = `${DISCLOSURE}\n${desc}`.trim();
  m.description = desc;

  // Tags: drop banned terms. Use a non-global clone so .test() is stateless.
  if (Array.isArray(m.tags)) {
    const bannedTest = new RegExp(BANNED.source, "i");
    m.tags = m.tags.filter((t) => !bannedTest.test(String(t)));
  }
  return m;
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

if (process.argv[1]?.endsWith("06-metadata.mjs")) {
  const dir = arg("dir") || process.argv[2];
  makeMetadata({ dir })
    .then((m) => console.log("DONE", m.title))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
