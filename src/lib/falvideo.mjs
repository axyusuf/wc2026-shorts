import { fal } from "@fal-ai/client";
import { loadConfig } from "./config.mjs";
import { loadFalKey } from "./secret.mjs";

// fal.ai Kling image-to-video. Animates a stylized still (our FLUX bg.png) into
// a short motion clip — the ONLY expensive step, so it's used on ~1 hero short
// per day. Throws on failure; callers treat that as non-fatal (fall back to the
// still image). Keep the motion subtle + stylized for legal/likeness safety.
const STYLE =
  "HIGH-ENERGY SOCCER (FOOTBALL) GOAL ACTION. The outfield player SHOOTS WITH THEIR " +
  "FOOT: the LEG swings through and the BOOT strikes the ball in a powerful kick or " +
  "volley, the foot connecting cleanly with the ball. Players play the ball ONLY with " +
  "their FEET, LEGS and head — they NEVER touch, throw, punch, carry or score the ball " +
  "with their HANDS or ARMS (this is soccer/football, NOT basketball or handball; no " +
  "throwing motion, no hand-to-ball contact). The shot comes from outside or on the edge " +
  "of the penalty box; the struck ball then TRAVELS across the box and ROCKETS into the back " +
  "of the goal net and the net BILLOWS and ripples from the impact as the ball settles " +
  "inside the goal (a clear goal is scored). The GOALKEEPER is in his goal, diving and beaten; " +
  "several other outfield players from both teams are on the pitch around the play; the " +
  "PACKED stadium crowd ERUPTS — jumping up, going wild, clearly moving (never static or " +
  "robotic). Realistic human anatomy and natural football body mechanics; dynamic camera, " +
  "motion blur, vivid energy; no text, no logos, no watermark, no real-person likeness, stylized not photorealistic";

// CICADA MODE goal-action style: the SCORER is a giant cicada (ağustos böceği)
// in the team jersey that kicks the ball in with its LEG; the keeper and the
// other players stay HUMAN. Mirrors the cicada hero still so Kling doesn't try
// to "humanize" the bug. Selected when config.video.cicadaMode is on.
const STYLE_CICADA =
  "HIGH-ENERGY SURREAL SOCCER (FOOTBALL) GOAL ACTION. The SCORER is a GIANT funny CICADA " +
  "bug (ağustos böceği — bulging eyes, translucent wings, segmented legs) wearing the team " +
  "jersey; it SWINGS a powerful HIND LEG and strikes the ball, kicking it cleanly (the bug " +
  "plays the ball ONLY with its LEGS, never hands/arms). The shot comes from outside or on " +
  "the edge of the penalty box; the struck ball TRAVELS across the box and ROCKETS into the " +
  "back of the goal net and the net BILLOWS from the impact (a clear goal is scored). The " +
  "GOALKEEPER is a NORMAL HUMAN footballer in his goal, diving and beaten; several other " +
  "HUMAN outfield players from both teams are on the pitch around the play; the PACKED stadium " +
  "crowd ERUPTS — jumping up, going wild, clearly moving. The cicada moves with lively " +
  "energetic bug motion; dynamic camera, motion blur, vivid energy; no text, no logos, no " +
  "watermark, no real-person likeness, stylized cartoonish-surreal not photorealistic";

export async function generateVideoBuffer(
  imageBuffer,
  prompt,
  { logger = console, durationSec, style } = {},
) {
  const key = loadFalKey();
  if (!key) throw new Error("FAL_KEY not set (env or secrets/fal_key.enc)");
  const cfg = loadConfig();
  const model =
    cfg.video?.model || "fal-ai/kling-video/v2.1/standard/image-to-video";
  const duration = String(durationSec || cfg.video?.durationSec || 5);

  fal.config({ credentials: key });
  const dataUri = `data:image/png;base64,${imageBuffer.toString("base64")}`;

  // Most clips get the goal-action STYLE; callers (e.g. the fan crowd-cutaway)
  // can override with their own subtle motion prompt. In cicada mode the goal
  // style swaps to the cicada-scorer variant so Kling matches the hero still.
  const defaultStyle = cfg.video?.cicadaMode === true ? STYLE_CICADA : STYLE;
  const motionStyle = style || defaultStyle;
  const result = await fal.subscribe(model, {
    input: {
      prompt: `${(prompt || "").trim()}. ${motionStyle}`,
      image_url: dataUri,
      duration,
      // Higher cfg = follow the motion prompt harder (more action, less "still").
      cfg_scale: cfg.video?.cfgScale ?? 0.8,
    },
  });

  const url = result?.data?.video?.url || result?.video?.url;
  if (!url) throw new Error("fal returned no video url");
  logger.info(`[video] fal ${model} (${duration}s) -> ${url}`);

  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  return { url, buffer: Buffer.from(await res.arrayBuffer()) };
}
