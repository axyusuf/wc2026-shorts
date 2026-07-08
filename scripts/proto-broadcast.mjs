import "../src/lib/dns-fix.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { generateImageBuffer } from "../src/lib/falimage.mjs";
import { generateVideoBuffer } from "../src/lib/falvideo.mjs";

// One-off: reproduce the viral "stadium fan-cam / I was there too" broadcast
// cutaway trend, tuned by multi-source research (workflow viral-stadium-woman).
// Argentina jersey, large full bust + deep cleavage (platform-safe/covered),
// denim shorts + legs, intently watching the match, REAL-broadcast realism.
// Generated 9:16 for the Short. Image -> Kling 2.1 clip only.

const IMG_PROMPT =
  "Hyper-realistic live TV football broadcast crowd-cutaway frame, accidental telephoto " +
  "capture of a single beautiful young woman seated among fans in the lower stands of a " +
  "packed World Cup 2026 stadium during a night match under bright floodlights. She is an " +
  "attractive curvy woman in her mid-20s with an hourglass figure, LARGE full naturally " +
  "rounded bust and a defined waist, long wavy brunette hair slightly mussed from the " +
  "stadium breeze, soft natural makeup, sun-kissed skin with visible pores, faint freckles " +
  "and natural skin texture. She is wearing the Argentina national-team home jersey (light " +
  "blue and white vertical stripes, no visible logos) with a scoop neckline showing deep " +
  "cleavage, fully covered, paired with fitted blue denim shorts; she is seated so her bare " +
  "legs are visible, framed full-figure from head to knee. She sits leaning slightly forward, " +
  "both hands resting in her lap, NO phone, NO drink, intently watching the match with her " +
  "eyes locked on the pitch to the side of the camera, NOT looking at the lens, NOT posing, " +
  "mouth in a relaxed focused expression. Around and behind her, an out-of-focus cheering " +
  "crowd of fans in blue and white, blurred LED advertising boards and stadium floodlight " +
  "glow. Authentic candid unstaged real-broadcast moment.";

const IMG_STYLE =
  "Style: real live sports TV broadcast look, shot on a long telephoto lens (300mm " +
  "equivalent, ~f/4) with heavy lens compression flattening the busy crowd, subject popped " +
  "from the background, shallow depth of field with sharp face and soft blurred fans behind. " +
  "Natural true-to-life color grading, neutral white balance, realistic stadium floodlight " +
  "lighting, NO beautifying, NO skin smoothing, NO eye enlargement, visible natural skin " +
  "texture and pores. Mild video softness and slight TV/streaming compression noise, faint " +
  "sensor grain, subtle motion blur on the surrounding crowd. Vertical 9:16 broadcast " +
  "composition, imperfect off-center candid framing, full-figure head-to-knee crop. Must " +
  "look like a real accidental ESPN/Fox broadcast capture, NOT a model photoshoot, NOT " +
  "cinematic, NOT stylized, NOT an AI render. Negatives: plastic skin, airbrushed, waxy, " +
  "over-smoothed, beautified, glamour studio lighting, cinematic color grade, oversaturated, " +
  "HDR glow, posing for camera, looking at camera, phone in hand, selfie, text, watermark, " +
  "scoreboard graphics, logos, distorted hands, extra fingers, extra limbs, deformed face, " +
  "uncanny valley, AI model look, nudity, see-through clothing.";

const MOTION =
  "Single continuous live sports broadcast shot, 5 seconds, vertical 9:16, 1080p, no cuts. " +
  "Telephoto broadcast lens (~300mm) zoomed from an upper-stands camera, shallow depth of " +
  "field, slight handheld micro-shake and gentle breathing drift only. The seated " +
  "Argentina-jersey woman stays intently watching the match, eyes on the pitch off to the " +
  "side, NOT looking at the camera, NOT posing. She sits still and blinks once naturally, " +
  "chest rises with a calm breath, a subtle weight shift, her head turns slightly to follow " +
  "the play on the field, then a small natural reaction to the match — eyebrows lift and lips " +
  "part slightly with quiet excitement, hands shift, hair sways gently in the breeze. Behind " +
  "her the blurred crowd cheers and claps with motion blur, floodlights and out-of-focus LED " +
  "boards glow. Keep motion intensity LOW and physically natural, no morphing, no identity " +
  "drift. Unstaged candid real broadcast moment, no cinematic drama, pure live TV capture. " +
  "Negative: face warping, morphing, plastic skin, warping fingers, extra limbs, sliding " +
  "feet, looking at camera, posing, phone, stiff robotic movement, flickering.";

const dir = join("C:\\Users\\bgook\\Desktop\\wc_2026_short", "output", "proto-broadcast");
mkdirSync(dir, { recursive: true });

console.log("[proto-broadcast] generating image…");
const imgBuf = await generateImageBuffer(IMG_PROMPT, {
  logger: console,
  model: "fal-ai/flux/dev",
  styleSuffix: IMG_STYLE,
});
writeFileSync(join(dir, "bg.png"), imgBuf);
console.log("[proto-broadcast] image OK -> bg.png");

console.log("[proto-broadcast] animating (Kling 2.1)…");
const { buffer } = await generateVideoBuffer(imgBuf, "stadium broadcast cutaway: " + MOTION, {
  logger: console,
  durationSec: 5,
  style: MOTION,
});
writeFileSync(join(dir, "clip.mp4"), buffer);
console.log("[proto-broadcast] DONE -> " + join(dir, "clip.mp4"));
