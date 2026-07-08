import "./dns-fix.mjs"; // resilient DNS first (uploads/APIs)
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, loadConfig } from "./config.mjs";
import { OUTPUT, todayStr, slugify } from "./paths.mjs";
import { runClaudeJson } from "./claude.mjs";
import { renderShort } from "../steps/04-render.mjs";
import { uploadShort } from "../steps/07-upload.mjs";

// ---------------------------------------------------------------------------
// 6-SECOND LOOP-BAIT INFOGRAPHIC — the "Night Owl" format (44M-view outlier on
// a 15K-sub channel; the whole channel is 6s videos). One bold code-rendered
// graphic (VS duel / guess quiz / stat list / bracket path) + hype music. NO
// narration, NO TTS, NO fal calls → $0 per short. The 6s loop inflates
// watch-time; the title (curiosity/debate + emoji) and the comment-bait
// description do the audience work.
//
// Content comes from one small Claude JSON call; if Claude is unavailable
// (weekly CLI limit — this factory's main failure mode) a built-in evergreen
// topic pool keeps the daily slot alive at $0.
// ---------------------------------------------------------------------------

// "transfer" is 3× weighted: mid-2026 the transfer window is the single
// biggest football topic — rumors now, done deals once the WC ends (~2 weeks).
const VARIANTS = ["transfer", "leak", "duel", "transfer", "quiz", "stat_list", "transfer", "bracket", "leak"];

// ---------------------------------------------------------------------------
// "LEAKED DOCUMENT" variant — replica of the 44.5M-view "My Uncle Works At
// FIFA And Sent Me This" meme (Night Owl, 15K subs). A fake CONFIDENTIAL paper
// lists World Cup winners past AND future; the 2026 pick starts the comment
// war, the absurd last row is the punchline, and the slow pan forces a rewatch.
// Fully deterministic (no Claude call): joke quality is curated, cost is $0.
// The document is drawn in code (LeakedDoc.tsx) — nothing copyrightable copied.
// ---------------------------------------------------------------------------
const LEAK_CAPTIONS = [
  "My bald uncle works at FIFA. He just sent me this.",
  "My uncle works at FIFA and he wasn't supposed to send me this.",
  "My uncle got fired from FIFA today. This was his last text.",
  "Found this in my uncle's FIFA briefcase. I have questions.",
];
const LEAK_2026_PICKS = ["Portugal", "Argentina", "Brazil", "England", "France", "Spain"];
const LEAK_PUNCHLINES = [
  { label: "2046", tag: "Greenland", note: "(?!)" },
  { label: "2046", tag: "Vatican City", note: "(?!)" },
  { label: "2046", tag: "Atlantis", note: "(?!)" },
  { label: "2046", tag: "The Moon XI", note: "(?!)" },
];
const LEAK_TITLES = [
  "My Uncle Works At FIFA And Sent Me This 🥶🔥",
  "My Uncle Works At FIFA… He Shouldn't Have Sent This 🥶",
  "FIFA Doesn't Want You To See This List 🥶🔥",
  "My Uncle Leaked This From FIFA HQ 🥶",
];

function buildLeak(date, index) {
  const seed = `${date}#${index}#leak`;
  const pickOf = (arr, salt) => hashPick(arr, seed + salt);
  const pick2026 = pickOf(LEAK_2026_PICKS, "p26");
  // Future winners: sample WITHOUT replacement so the list never repeats a
  // nation (a repeated pick reads as a bug, not a joke).
  const future = ["England", "Spain", "France", "Brazil", "Germany", "Argentina", "Italy"]
    .filter((t) => t !== pick2026);
  let fh = 0;
  for (const ch of seed) fh = (fh * 31 + ch.charCodeAt(0)) >>> 0;
  const futurePicks = [];
  while (futurePicks.length < 3) {
    const t = future[fh % future.length];
    if (!futurePicks.includes(t)) futurePicks.push(t);
    fh = (fh * 1103515245 + 12345) >>> 0;
  }
  const rows = [
    { label: "2010", tag: "Spain" },
    { label: "2014", tag: "Germany" },
    { label: "2018", tag: "France" },
    { label: "2022", tag: "Argentina" },
    { label: "2026", tag: pick2026, note: "←" },
    { label: "2030", tag: futurePicks[0] },
    { label: "2034", tag: futurePicks[1] },
    { label: "2038", tag: futurePicks[2] },
    pickOf(LEAK_PUNCHLINES, "pl"),
  ];
  return {
    headline: pickOf(LEAK_CAPTIONS, "cap"),
    docTitle: "World Cup Winners 2010–2046",
    rows,
    title: `${pickOf(LEAK_TITLES, "t")} #football #fifaworldcup2026`,
    description:
      `He says the ${pick2026} 2026 pick is "already decided"… 🥶\n` +
      "Do you believe the list? Comment the year they got wrong 👇",
    tags: ["fifa leak meme", "world cup 2026", "world cup winners", "football meme", pick2026.toLowerCase()],
    accent: "#c9a84c",
  };
}

// ---------------------------------------------------------------------------
// "TRANSFER LEAK" variant — the leaked-document meme applied to the transfer
// window (the hottest football topic while the market is open; transfer shorts
// out-pull tournament trivia). Same LeakedDoc render: a fake CONFIDENTIAL
// agent/deadline-day paper listing REAL current sagas (via WebSearch) plus one
// absurd punchline row. Primary path is a Claude CLI call WITH WebSearch so the
// rumors are today's; if Claude is limited, an evergreen all-meme fallback doc
// keeps the slot alive at $0 (fallback makes NO real news claims — real rumors
// go stale, jokes don't).
// ---------------------------------------------------------------------------
const TRANSFER_CAPTIONS = [
  "My uncle is a football agent. He left this on the table.",
  "This got leaked from the agents' group chat.",
  "My uncle works at a super-agency. He shouldn't have sent this.",
  "Found this in a football agent's briefcase. I have questions.",
];
const TRANSFER_TITLES = [
  "My Uncle Is A Football Agent And Sent Me This 🥶🔥",
  "Leaked From The Agents' Group Chat 💀",
  "Agents Don't Want You To See This List 🥶",
  "Every Done Deal This Summer… Leaked 😳🔥",
];

const SYSTEM_TRANSFER = `You create a 6-7 second looping YouTube Short: a fake "leaked confidential document" listing this summer's (2026) football transfer sagas. There is NO narration; the paper IS the video.
FIRST use WebSearch to find TODAY'S hottest real transfer rumors/sagas (big names, big fees).
Then return ONLY a JSON object with EXACTLY these fields:
{
  "headline": "meme caption over the paper, <= 70 chars, deadpan, e.g. 'My uncle is a football agent. He sent me this.'",
  "docTitle": "the paper's underlined title, <= 34 chars, e.g. 'DONE DEALS — SUMMER 2026'",
  "rows": [ { "label": "player surname, <= 14 chars", "tag": "destination club, <= 18 chars", "note": "fee/status, <= 12 chars, e.g. '€120m' or 'agreed'" } ],
  "title": "YouTube title <= 90 chars: leak-meme hook + 1-2 emoji 🥶🔥😳💀 + '#football #transfernews'",
  "description": "2-3 short lines: tease the most controversial row, end asking viewers to comment which one is real/fake 👇",
  "tags": ["5-10 short tags"],
  "accent": "#hex accent color"
}
Row rules:
- 5-7 rows total. Rows 1-5: REAL current sagas from your search (the more debated the destination, the better — a rumor presented as 'done' is the whole joke).
- SECOND-TO-LAST row: the most controversial/debated real saga, note "←".
- LAST row: an absurd obviously-fake punchline (a legend to a tiny club, a rival-club betrayal), note "(?!)".
- Facts: player names and linked clubs must come from real current rumors. Fees may be the reported figures.
- Keep every string SHORT — it is rendered on a phone-photo of a paper.`;

function buildTransferFallback(date, index) {
  const seed = `${date}#${index}#transfer`;
  const pickOf = (arr, salt) => hashPick(arr, seed + salt);
  // Evergreen meme rows only — no dated "real rumor" claims that go stale.
  const rows = [
    { label: "Mbappé", tag: "Real Madrid", note: "done ✓" },
    { label: "Haaland", tag: "???", note: "€200m" },
    { label: "Yamal", tag: "staying", note: "for now" },
    { label: "Vinícius", tag: "Saudi bid", note: "€300m" },
    { label: "Bellingham", tag: "not for sale", note: "←" },
    pickOf(
      [
        { label: "Messi", tag: "Sunday League FC", note: "(?!)" },
        { label: "Ronaldo", tag: "your local 5-a-side", note: "(?!)" },
        { label: "Neymar", tag: "retirement home XI", note: "(?!)" },
      ],
      "pl",
    ),
  ];
  return {
    headline: pickOf(TRANSFER_CAPTIONS, "cap"),
    docTitle: "DONE DEALS — SUMMER 2026",
    rows,
    title: `${pickOf(TRANSFER_TITLES, "t")} #football #transfernews`,
    description:
      "One of these is 100% happening. One is 100% not. 🥶\n" +
      "Which row is real and which is fake? Comment below 👇",
    tags: ["transfer news", "transfer leak", "done deal", "football transfers", "summer 2026"],
    accent: "#c9a84c",
  };
}

async function buildTransfer({ date, index, recent, cfg, logger }) {
  try {
    const content = await runClaudeJson({
      system: SYSTEM_TRANSFER,
      prompt:
        `Today: ${date}\n` +
        `Do NOT reuse these recent subjects: ${JSON.stringify(recent)}\n` +
        `Search today's transfer news and generate one transfer-leak JSON now.`,
      model: cfg.claude?.model,
      allowedTools: ["WebSearch"],
      timeoutMs: 240000,
    });
    if (!content?.headline || !Array.isArray(content?.rows) || content.rows.length < 4)
      throw new Error("incomplete JSON from model");
    content.docTitle = content.docTitle || "DONE DEALS — SUMMER 2026";
    return content;
  } catch (e) {
    logger.warn(`[loopbait] transfer generation failed (${e?.message || e}) — using evergreen fallback`);
    return buildTransferFallback(date, index);
  }
}

const SYSTEM = `You write 6-second looping YouTube Shorts infographics about the FIFA World Cup 2026.
The video is ONE static-ish animated graphic that must be fully readable in 6 seconds, then it loops.
There is NO narration. The TITLE is the hook and the DESCRIPTION baits comments.
Debate bait (Messi vs Ronaldo, "who wins", nightmare brackets) outperforms neutral trivia.
Facts must be real and verifiable. Keep every string SHORT — it must fit a phone screen.
Return ONLY a JSON object with EXACTLY these fields:
{
  "headline": "on-screen hook, <= 40 chars, punchy, may be a question",
  "rows": [ { "label": "<= 26 chars", "tag": "<= 8 chars number/value", "note": "<= 20 chars, optional" } ],
  "verdict": "bottom comment-bait line, <= 40 chars, e.g. 'Your pick 👇'",
  "title": "YouTube title <= 90 chars: curiosity/debate hook + 1-2 emoji like 🥶🔥😳💀 + '#football #fifaworldcup2026'",
  "description": "2-3 short lines: expand the debate, end asking viewers to comment their answer 👇",
  "tags": ["5-10 short tags"],
  "accent": "#hex accent color fitting the topic"
}
Variant rules:
- duel: EXACTLY 2 rows (side A / side B), tags are the comparable numbers.
- quiz: 3-4 rows = clues (label only, tag optional); headline poses the guess; verdict = 'Comment your guess 👇'. NEVER reveal the answer on screen or in the description.
- stat_list: 3-5 rows ranked by the number in tag; headline states the shocking claim.
- bracket: 3-4 rows = a team's knockout path (round in label, opponent in tag).`;

// Evergreen fallback pool — real, safe facts; keeps the slot alive when Claude
// is rate-limited. Rotated by date+index so consecutive days differ.
const FALLBACK = [
  {
    variant: "duel",
    headline: "MOST WORLD CUP GOALS?",
    rows: [
      { label: "MESSI", tag: "13", note: "5 tournaments" },
      { label: "RONALDO", tag: "8", note: "5 tournaments" },
    ],
    verdict: "GOAT debate — your pick 👇",
    title: "Messi vs Ronaldo — World Cup goals 🥶🔥 #football #fifaworldcup2026",
    description:
      "Messi vs Ronaldo at World Cups — the numbers don't lie… or do they?\nWho's the real GOAT of the biggest stage? Comment below 👇",
    tags: ["messi", "ronaldo", "world cup 2026", "goat debate", "football"],
    accent: "#37b7f3",
  },
  {
    variant: "stat_list",
    headline: "MOST WORLD CUP TITLES",
    rows: [
      { label: "BRAZIL", tag: "5" },
      { label: "GERMANY", tag: "4" },
      { label: "ITALY", tag: "4" },
      { label: "ARGENTINA", tag: "3" },
    ],
    verdict: "Who makes it +1 in 2026? 👇",
    title: "Only ONE nation has 5 World Cups 😳🔥 #football #fifaworldcup2026",
    description:
      "Brazil still stand alone with 5 stars.\nWho adds a title at the 2026 World Cup? Comment your winner 👇",
    tags: ["world cup titles", "brazil", "world cup 2026", "football history"],
    accent: "#ffd21f",
  },
  {
    variant: "quiz",
    headline: "GUESS THE WC LEGEND",
    rows: [
      { label: "Won it as player AND coach" },
      { label: "Scored in a final at 23" },
      { label: "Nicknamed 'Der Kaiser'" },
    ],
    verdict: "Comment your guess 👇",
    title: "99% can't guess this World Cup legend 💀 #football #fifaworldcup2026",
    description: "Three clues. One legend.\nComment your guess before you google it 👇",
    tags: ["football quiz", "world cup legend", "guess the player", "world cup 2026"],
    accent: "#1FA34A",
  },
  {
    variant: "duel",
    headline: "BIGGEST FINAL EVER?",
    rows: [
      { label: "WORLD CUP", tag: "1.5B", note: "viewers" },
      { label: "SUPER BOWL", tag: "124M", note: "viewers" },
    ],
    verdict: "Not even close… or is it? 👇",
    title: "The dumbest football argument ever? 💀🔥 #football #fifaworldcup2026",
    description:
      "World Cup final vs Super Bowl — the audience numbers are absurd.\nAmericans, defend your case in the comments 👇",
    tags: ["world cup vs super bowl", "world cup 2026", "football debate"],
    accent: "#e5484d",
  },
];

function hashPick(arr, seed) {
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return arr[h % arr.length];
}

// Local scrub of takedown-prone words (mirrors 06-metadata's BANNED list) —
// but WITHOUT the "AI animation" title marker: these are original code-drawn
// graphics, not AI recreations of footage, and the marker kills the meme tone.
const BANNED = /\b(highlights?|full\s+match|footage|live\s+stream|livestream|replay|broadcast)\b/gi;
const scrub = (s) => String(s || "").replace(BANNED, "").replace(/\s{2,}/g, " ").trim();

export async function produceLoopBait({
  date = todayStr(),
  index = 0,
  variant = null,
  noUpload = false,
  logger = console,
} = {}) {
  const cfg = loadConfig();
  const pick = variant || hashPick(VARIANTS, `${date}#${index}`);

  // Subject dedup (shared factory ledger) so consecutive loop-baits differ.
  const usedPath = join(ROOT, "data", "used.json");
  let used = { subjects: [] };
  try {
    used = JSON.parse(readFileSync(usedPath, "utf8"));
  } catch {
    /* fresh */
  }
  const recent = (used.subjects || []).slice(-40);

  logger.info(`[loopbait] variant=${pick} date=${date} #${index}`);

  let content = null;
  if (pick === "leak") {
    // Curated deterministic meme — no model call (joke quality > variety).
    content = buildLeak(date, index);
  } else if (pick === "transfer") {
    // Claude + WebSearch for today's real sagas; falls back internally.
    content = await buildTransfer({ date, index, recent, cfg, logger });
  } else
  try {
    content = await runClaudeJson({
      system: SYSTEM,
      prompt:
        `Variant: ${pick}\nToday: ${date}\n` +
        `Do NOT reuse these recent subjects: ${JSON.stringify(recent)}\n` +
        `Generate one ${pick} loop-bait JSON now.`,
      model: cfg.claude?.model,
      timeoutMs: 120000,
    });
    if (!content?.headline || !Array.isArray(content?.rows) || !content.rows.length)
      throw new Error("incomplete JSON from model");
  } catch (e) {
    logger.warn(`[loopbait] generation failed (${e?.message || e}) — using fallback pool`);
    content = hashPick(FALLBACK, `${date}#${index}#fb`);
  }

  const slug = slugify(`loopbait-${content.headline}`.slice(0, 60));
  const dir = join(OUTPUT, date, slug);
  mkdirSync(dir, { recursive: true });

  // Document-style shorts (leak + transfer) run slightly longer (the pan down
  // the paper IS the loop hook) and keep more + longer rows than the
  // on-screen-graphic variants.
  const isLeak = pick === "leak" || pick === "transfer";
  const seconds = isLeak ? 7 : cfg.loopBait?.seconds || 6;
  const script = {
    angle: "loop_bait",
    template: isLeak ? "LeakedDoc" : "LoopBait",
    title_working: scrub(content.title || content.headline),
    narration: "",
    visual: {
      headline: scrub(content.headline).slice(0, isLeak ? 80 : 44),
      subject: isLeak ? content.docTitle : "",
      country: "",
      bigStat: "",
      bigStatLabel: "",
      accent: /^#[0-9a-f]{6}$/i.test(content.accent || "") ? content.accent : "#1FA34A",
    },
    cta: "",
    facts: [],
    est_seconds: seconds,
    rows: content.rows.slice(0, isLeak ? 10 : 5).map((r) => ({
      label: scrub(r.label).slice(0, 28),
      tag: scrub(r.tag || "").slice(0, isLeak ? 20 : 10),
      note: scrub(r.note || "").slice(0, 22),
    })),
    verdict: scrub(content.verdict || "").slice(0, 44),
  };
  writeFileSync(join(dir, "script.json"), JSON.stringify(script, null, 2));
  writeFileSync(
    join(dir, "words.json"),
    JSON.stringify({ words: [], durationMs: seconds * 1000 }, null, 2),
  );

  await renderShort({ dir, logger });
  const mp4 = join(dir, "video.mp4");

  // Metadata written directly (no SEO agent call — the model already wrote the
  // title/description under the loop-bait rules; scrub keeps it takedown-safe).
  const meta = {
    title: scrub(content.title).slice(0, 100) || `${script.visual.headline} 🔥 #Shorts`,
    description:
      scrub(content.description) +
      (pick === "transfer"
        ? "\n\nOriginal animated graphic — satire, not confirmed news.\n#Shorts #TransferNews #Football"
        : "\n\nOriginal animated graphic — World Cup 2026.\n#Shorts #WorldCup2026 #Football"),
    tags: Array.from(
      new Set([...(content.tags || []), ...(cfg.baseTags || [])].map((t) => String(t).toLowerCase())),
    ).slice(0, 18),
    hashtags:
      pick === "transfer"
        ? ["#Shorts", "#TransferNews", "#Football"]
        : ["#Shorts", "#WorldCup2026", "#Football"],
  };
  writeFileSync(join(dir, "meta.json"), JSON.stringify(meta, null, 2));
  logger.info(`[loopbait] meta: ${meta.title}`);

  // Remember the subject so tomorrow's loop-bait differs.
  try {
    used.subjects = [...(used.subjects || []), `loopbait: ${script.visual.headline}`].slice(-200);
    writeFileSync(usedPath, JSON.stringify(used, null, 2));
  } catch {
    /* non-fatal */
  }

  try {
    const desk = "C:\\Users\\bgook\\Desktop\\WC2026-Shorts-Uploads";
    if (!existsSync(desk)) mkdirSync(desk, { recursive: true });
    copyFileSync(mp4, join(desk, `${date}_${slug}.mp4`));
  } catch (e) {
    logger.warn(`[loopbait] desktop copy failed (non-fatal): ${e?.message || e}`);
  }

  let upload = null;
  if (cfg.upload?.enabled && !noUpload) {
    try {
      upload = await uploadShort({ dir, logger });
    } catch (e) {
      logger.error(`[loopbait] upload failed (will retry via backlog): ${e?.message || e}`);
    }
  }

  logger.info(`[loopbait] ===== DONE -> ${mp4}${upload?.url ? ` -> ${upload.url}` : ""} =====`);
  return { ok: existsSync(mp4), dir, mp4, title: meta.title, variant: pick, upload };
}

function arg(name, def = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

if (process.argv[1]?.endsWith("loopbait.mjs")) {
  produceLoopBait({
    date: arg("date") || todayStr(),
    index: Number(arg("index") || 0),
    variant: arg("variant"),
    noUpload: process.argv.includes("--no-upload"),
  })
    .then((r) => console.log("DONE", r.title, "->", r.mp4))
    .catch((e) => {
      console.error("FAILED", e?.message || e);
      process.exit(1);
    });
}
