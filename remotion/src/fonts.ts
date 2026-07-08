import { EMBEDDED_FACES } from "./fonts.data";

// Anton = heavy display face for big numbers/headlines. Inter = body/captions.
// The faces are EMBEDDED as base64 woff2 (see scripts/embed-fonts.mjs) and
// registered SYNCHRONOUSLY as @font-face data URIs at module load. This makes
// the render fully offline: the headless Chromium never fetches
// fonts.gstatic.com, which fails on this laptop's flaky DNS
// (net::ERR_NAME_NOT_RESOLVED) and used to kill the render with "NetworkError".
// No delayRender/await: data-URI fonts decode in milliseconds (no network), so
// blocking the render risks a hang for zero benefit. font-display:block hides
// text until the (instant) decode, and visible text only appears after the
// intro animates in — by then the faces are ready.
const DISPLAY_FAMILY = "Anton";
const BODY_FAMILY = "Inter";

if (typeof document !== "undefined") {
  const style = document.createElement("style");
  style.textContent = EMBEDDED_FACES.map(
    (f) =>
      `@font-face{font-family:'${f.family}';font-style:normal;font-weight:${f.weight};` +
      `font-display:block;src:url(data:font/woff2;base64,${f.b64}) format('woff2');}`,
  ).join("\n");
  document.head.appendChild(style);
  // Kick off decode immediately (fire-and-forget; never blocks the render).
  EMBEDDED_FACES.forEach((f) => {
    try {
      document.fonts.load(`${f.weight} 16px ${f.family}`);
    } catch {}
  });
}

// Fallback stacks so text still renders even if a face somehow fails to load.
export const DISPLAY = `${DISPLAY_FAMILY}, Impact, "Arial Black", sans-serif`;
export const BODY = `${BODY_FAMILY}, "Segoe UI", Arial, sans-serif`;
