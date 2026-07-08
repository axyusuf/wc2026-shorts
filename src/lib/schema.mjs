import { z } from "zod";

export const TEMPLATES = [
  "StatCard",
  "PlayerStory",
  "MatchMoment",
  "Explainer",
  "Prediction",
  "TierList",
  "VarVerdict",
  "Scoreboard",
  "ShootoutBoard",
  "BroadcastCutaway",
];

const VisualSchema = z
  .object({
    headline: z.coerce.string().catch(""),
    subject: z.coerce.string().catch(""),
    country: z.coerce.string().catch(""),
    bigStat: z.coerce.string().catch(""),
    bigStatLabel: z.coerce.string().catch(""),
    accent: z.coerce.string().catch("#1FA34A"),
  })
  .catch({
    headline: "",
    subject: "",
    country: "",
    bigStat: "",
    bigStatLabel: "",
    accent: "#1FA34A",
  });

// narration is the one field we refuse to fall back on — without it there is no
// short. Everything else degrades gracefully so a slightly-off model response
// still renders.
export const ScriptSchema = z.object({
  angle: z.coerce.string().catch("stat_shocker"),
  template: z.enum(TEMPLATES).catch("StatCard"),
  title_working: z.coerce.string().catch("World Cup 2026"),
  narration: z.string().min(20),
  visual: VisualSchema,
  cta: z.coerce.string().catch("Follow for daily World Cup 2026 shorts"),
  facts: z.array(z.coerce.string()).catch([]),
  est_seconds: z.coerce.number().catch(30),
  image_prompt: z.coerce.string().catch(""),
  // Structured data for the data-driven hero templates (TierList, Scoreboard,
  // ShootoutBoard, etc.). Optional + fully graceful — non-list angles leave it
  // empty and the templates fall back to facts.
  rows: z
    .array(
      z
        .object({
          label: z.coerce.string().catch(""),
          tag: z.coerce.string().catch(""),
          note: z.coerce.string().catch(""),
        })
        .catch({ label: "", tag: "", note: "" }),
    )
    .catch([]),
  verdict: z.coerce.string().catch(""),
  // Multi-scene: one background per narrated subject (team/player), so the
  // visual changes as each is mentioned. Optional + graceful — empty = single image.
  scenes: z
    .array(
      z
        .object({
          cue: z.coerce.string().catch(""),
          image_prompt: z.coerce.string().catch(""),
        })
        .catch({ cue: "", image_prompt: "" }),
    )
    .catch([]),
});
