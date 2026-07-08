// fal.ai FLUX schnell image generator. $0-ish (~$0.006/image): the only paid
// step in the pipeline. Claude writes the prompt for free; this just draws it.
// Returns a Buffer of the generated PNG. Throws on any failure — callers in the
// unattended nightly job MUST treat that as non-fatal (fall back to the gradient
// background) so a fal outage never kills a short.
import { fal } from "@fal-ai/client";
import { loadConfig } from "./config.mjs";
import { loadFalKey } from "./secret.mjs";

// Baked into every prompt: keep outputs legally safe + readable as a background.
const STYLE_SUFFIX =
  "cinematic, dramatic lighting, shallow depth of field, " +
  "realistic correct human anatomy with proper legs and feet; this is soccer/football, " +
  "so any player plays the ball with their feet, legs and head and NEVER with their hands " +
  "or arms (no handball, no throwing or carrying the ball by hand), " +
  "no text, no captions, no watermark, no logos, no brand crests, no sponsor marks, " +
  "plain solid-color kits with no lettering or sponsor names on clothing, " +
  "no writing anywhere in the image, not photorealistic deepfake";

export function hasFalKey() {
  return !!loadFalKey();
}

// FLUX bakes real brand logos (Nike swoosh, club/national crests) onto famous
// national kits no matter how hard the negative prompt forbids them. Nano Banana
// (Gemini image EDIT) reliably strips them while keeping the figure/pose/cleavage
// identical — so we run FLUX → logo-strip as a cheap (~$0.07) cleanup pass.
// Non-fatal: callers fall back to the original FLUX buffer on any failure.
const LOGO_STRIP_PROMPT =
  "Remove commercial brand logos and sponsor names from her shirt: delete any Nike swoosh, " +
  "adidas or Puma marks, and any sponsor text, numbers or lettering, but KEEP the national football " +
  "team crest and patterns. Her shirt should remain a beautiful team jersey. " +
  "Keep EVERYTHING ELSE exactly the same — her face, her SLIM " +
  "fit toned body (do NOT make her heavier or chubby), her LARGE bust and deep cleavage and " +
  "low-cut neckline (do NOT cover her chest), her pose, hair, the shorts, the crowd, the " +
  "stadium, the lighting and the framing must stay identical. Photorealistic, natural.";

export async function stripLogosBuffer(imageBuffer, { logger = console, model } = {}) {
  const key = loadFalKey();
  if (!key) throw new Error("FAL_KEY not set");
  const cfg = loadConfig();
  const m = model || cfg.images?.editModel || "fal-ai/nano-banana-2/edit";
  fal.config({ credentials: key });
  const dataUri = `data:image/png;base64,${imageBuffer.toString("base64")}`;
  const result = await fal.subscribe(m, {
    input: { prompt: LOGO_STRIP_PROMPT, image_urls: [dataUri], num_images: 1 },
  });
  const url = result?.data?.images?.[0]?.url || result?.images?.[0]?.url;
  if (!url) throw new Error("fal edit returned no image url");
  logger.info(`[image] logo-strip ${m} -> ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`logo-strip download failed: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

export async function generateImageBuffer(
  prompt,
  { logger = console, model, styleSuffix } = {},
) {
  const key = loadFalKey();
  if (!key) throw new Error("FAL_KEY not set (env or secrets/fal_key.enc)");
  const cfg = loadConfig();
  // Caller may pin a higher-quality model (e.g. flux/dev for the hero still that
  // gets Kling-animated). Otherwise fall back to the configured default.
  const model_ = model || cfg.images?.model || "fal-ai/flux/schnell";

  fal.config({ credentials: key });

  // Most shorts get the soccer-action STYLE_SUFFIX, but some (e.g. the broadcast
  // fan-cutaway) need a different look — callers can override it. Both keep the
  // legal/brand-safety constraints (no text/logos/sponsor marks).
  const suffix = styleSuffix || STYLE_SUFFIX;
  const fullPrompt = `${(prompt || "").trim()}. ${suffix}`;
  const result = await fal.subscribe(model_, {
    input: {
      prompt: fullPrompt,
      // 9:16 vertical. If the model rejects exact 1080x1920, Remotion covers/
      // crops the result, so a near-9:16 size is fine.
      image_size: { width: 1080, height: 1920 },
      num_images: 1,
      enable_safety_checker: true,
    },
  });

  const url = result?.data?.images?.[0]?.url || result?.images?.[0]?.url;
  if (!url) throw new Error("fal returned no image url");
  logger.info(`[image] fal ${model_} -> ${url}`);

  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
