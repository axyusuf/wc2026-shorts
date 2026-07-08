import { writeFileSync, readFileSync, existsSync, copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, loadData, ROOT } from "./config.mjs";
import { shortDir, slugify, todayStr, OUTPUT } from "./paths.mjs";
import { generateImageBuffer, stripLogosBuffer, hasFalKey } from "./falimage.mjs";
import { generateVideoBuffer } from "./falvideo.mjs";
import { kenBurnsAnimate, kenBurnsMontage } from "./kenburns.mjs";
import { renderShort } from "../steps/04-render.mjs";
import { uploadShort } from "../steps/07-upload.mjs";

// ---------------------------------------------------------------------------
// AI "broadcast crowd-cutaway" fan short. A glamorous female fan of one team,
// styled to look like a real TV match-broadcast cutaway (channel bug + score
// bug rendered in code over a Kling-animated AI still). Music only, no
// narration — the format that goes viral on Reels/TikTok (tati.artspace,
// sportz_hub247). PLATFORM-SAFE by design: attractive/stylish/glamorous in
// team colors, NOT explicit — YouTube age-restricts/strikes sexual content,
// which would defeat the growth goal. Keep the ceiling here.
// ---------------------------------------------------------------------------

// Photoreal broadcast look for the still (overrides falimage's soccer suffix).
const FAN_IMAGE_STYLE =
  "Real live sports TV broadcast crowd-cutaway look: an accidental telephoto capture " +
  "(300mm-equivalent, ~f/4) from across a packed night stadium, heavy lens compression, " +
  "shallow depth of field — sharp on her, the dense crowd and floodlights softly blurred " +
  "behind. The PACKED STADIUM STANDS and electric big-match atmosphere are VERY PROMINENT " +
  "and fill the frame: dense tiers of cheering fans in team colors, waving flags and " +
  "scarves, colored seats, blurred LED advertising boards and bright floodlight glow all " +
  "around and behind her. Natural true-to-life color, realistic stadium lighting, NO " +
  "beautifying, NO skin smoothing, visible natural skin texture and pores, faint sensor " +
  "grain and slight TV compression, subtle motion blur on the crowd. Vertical 9:16 " +
  "full-figure framing (head to knee) so her outfit AND bare legs show, lower third clear " +
  "of graphics. She is glamorous and alluring with a SLIM slender toned fit figure (flat " +
  "stomach, NOT chubby, NOT overweight) but a LARGE full bust and a VERY LOW-CUT PLUNGING " +
  "neckline showing lots of deep cleavage (décolletage), but nipples and areola fully covered, NO nudity, " +
  "not explicit (platform-safe, monetizable). Looks " +
  "like a REAL ESPN/Fox broadcast grab, NOT a photoshoot, NOT cinematic, NOT stylized, NOT " +
  "an AI render. CRITICAL: her top is a tight form-fitting official team jersey (forma) " +
  "matching the exact official national football team colors, design, and patterns, featuring the " +
  "official country crest/badge on the chest — but with absolutely NO commercial brand logos " +
  "(no Nike swoosh, no adidas stripes/logo, no Puma, no brand name of any kind), NO sponsor " +
  "text, NO numbers, NO lettering; no on-screen text, no captions, no watermark, no scoreboard graphics. " +
  "Negatives: nike, adidas, puma, brand name, sponsor text, distorted text, plastic/waxy/airbrushed skin, " +
  "over-smoothed, beautified, cinematic color grade, oversaturated, HDR glow, posing for " +
  "camera, distorted hands, extra fingers, deformed face, AI model look, nudity.";

// "Caught on camera" pitch-side look (the @imageatai stadium-broadcast trend):
// telephoto-compressed, night floodlights, looks like accidental live TV footage
// of a woman near/on the pitch. Used for the "pitch" scene variants.
const PITCH_IMAGE_STYLE =
  "ultra-realistic cinematic photograph that looks like REAL accidental live TV " +
  "sports broadcast footage captured on a long telephoto lens from the camera " +
  "gantry: heavy telephoto lens compression, shallow depth of field, the bright " +
  "floodlit green pitch under her and a blurred packed night stadium crowd behind " +
  "her, dramatic stadium floodlights with subtle lens flare, high-contrast " +
  "cinematic color grade with vivid saturated colors, a slightly surreal " +
  "larger-than-life cinematic mood, faint motion blur as " +
  "if handheld; vertical 9:16 framing showing her three-quarter / full figure so " +
  "her outfit AND her legs are visible, the lower third kept clear of graphics; " +
  "glamorous and alluring with a curvy full-busted figure and a deep low-cut " +
  "neckline showing prominent, generous cleavage and bold décolletage, " +
  "her legs visible, but NEVER explicit and NO nudity, breasts fully covered " +
  "(platform-safe, monetizable). CRITICAL: her tight form-fitting team jersey (forma) matches " +
  "the exact official national football team colors, design, and patterns, featuring the " +
  "official country crest/badge on the chest — but with absolutely NO commercial brand logos " +
  "(no Nike swoosh, no adidas stripes/logo, no Puma, no brand name of any kind), NO sponsor " +
  "text, NO numbers, NO lettering; no text, no captions, no watermark, no writing anywhere in the image.";

// Shared motion tail appended to every STANDS variant's specific motion (overrides
// falvideo's goal-action style).
const FAN_MOTION_TAIL =
  " The packed stadium crowd all around her cheers, claps and moves with real match " +
  "energy. She is cheering and celebrating, laughing, and reacting with joy. " +
  "Real live TV broadcast capture: telephoto lens with a subtle handheld " +
  "micro-shake, natural lifelike human movement, NOT " +
  "robotic, NOT morphing, no identity drift. No cinematic slow-motion drama. No food, " +
  "no drinks, no phone; no text, no logos, no watermark.";

// Motion tail for PITCH variants: sells the "accidentally caught on live TV" feel
// with a subtle handheld telephoto shake and night floodlights.
const PITCH_MOTION_TAIL =
  " Telephoto broadcast camera with a subtle, realistic handheld shake as if a TV " +
  "operator caught this live during the match; bright night stadium floodlights, " +
  "elegant cinematic slow-motion with fluid graceful motion. She is cheering and " +
  "celebrating on the pitch, laughing, and reacting with joy. " +
  "Realistic human anatomy, graceful and lifelike, NOT robotic or static; no text, " +
  "no logos, no watermark.";

// "Fan-to-hero" look (the iamsofiavalentino / #fantohero viral format): the
// glamorous woman IS the player who just scored — on the floodlit pitch in the
// national-team KIT, mid-celebration, ball in the net, stadium erupting. Still
// platform-safe (alluring but covered) and on-screen sade; the dramatic
// first-person framing lives in the YouTube title/caption, not on the video.
const HERO_IMAGE_STYLE =
  "ultra-realistic cinematic photograph that looks like a real live TV World Cup " +
  "broadcast of the match-winning goal celebration, dramatic low broadcast camera " +
  "angle, bright night stadium floodlights with subtle lens flare, high-contrast " +
  "cinematic color grade with vivid saturated colors, a slightly surreal heroic " +
  "larger-than-life mood, shallow depth of field, a packed roaring floodlit stadium " +
  "erupting behind her; vertical 9:16 framing showing her full figure so her kit " +
  "and legs are visible, the lower third kept clear of graphics; glamorous and " +
  "alluring with a curvy full-busted figure and a fitted low-cut team jersey (forma) with a plunging neckline showing deep cleavage, but " +
  "NEVER explicit and NO nudity, body fully covered (platform-safe, monetizable). " +
  "CRITICAL: her kit matches the exact official national football team colors, design, and patterns, " +
  "featuring the official country crest/badge on the chest — but with absolutely NO commercial brand " +
  "logos (no Nike swoosh, no adidas stripes/logo, no Puma, no brand name of any kind), NO sponsor " +
  "text, NO numbers, NO lettering; no text, no captions, no watermark, no writing anywhere in the image.";

const HERO_MOTION_TAIL =
  " She has run down from the stands onto the pitch; she strikes the ball with her " +
  "FOOT and it flies toward the goal, the footballers around her reacting and the " +
  "packed stands erupting behind her. Epic cinematic broadcast camera with dramatic " +
  "slow-motion and a heroic speed-ramp, fluid powerful motion. She plays the ball " +
  "ONLY with her feet/legs, NEVER her hands (this is football). Realistic human " +
  "anatomy, lifelike and athletic, NOT robotic or static; no text, no logos, no watermark.";

// VARIETY: each fan short picks a DIFFERENT scene + action/mood so the 3 daily fan
// shorts never look identical (same pose = "repeated content" to the algorithm).
// Two SCENES vary the shorts structurally, not just by pose:
//   - "stands" : classic glamorous fan in the crowd (STANDS_VARIANTS)
//   - "pitch"  : "caught on camera" woman on/near the pitch (PITCH_VARIANTS)
// Each variant has a still-image action (`mood`) and a matching Kling `motion`.
const STANDS_VARIANTS = [
  {
    mood: "cheering ecstatically with both arms raised high, mouth open screaming with pure joy",
    motion: "throws both arms up and screams with joy, jumping in celebration",
  },
  {
    mood: "passionately singing the national anthem, one hand pressed over her heart, eyes intense and proud",
    motion: "sings emotionally with her hand on her heart, swaying and chanting",
  },
  {
    mood: "nervous and tense, hands clasped near her mouth, hopeful wide eyes fixed on the pitch",
    motion: "bites her nails nervously, then gasps and clutches her face, on edge",
  },
  {
    mood: "waving a large team-color flag/scarf stretched overhead with both hands",
    motion: "waves a big scarf/flag overhead with both hands, hair flying",
  },
  {
    mood: "leaping up out of her seat celebrating a goal, fists clenched in triumph, ecstatic",
    motion: "leaps up celebrating, pumps both fists, absolutely ecstatic",
  },
  {
    mood: "overcome with emotion, happy tears in her eyes, both hands pressed to her cheeks, beaming",
    motion: "wipes a happy tear, hands to her cheeks, overwhelmed and smiling",
  },
  {
    mood: "clapping rhythmically and chanting with the crowd, big confident radiant smile",
    motion: "claps rhythmically and chants, bouncing along with the crowd",
  },
  {
    mood: "blowing a kiss toward the pitch with a playful confident grin, arms spread wide",
    motion: "blows a kiss and spreads her arms wide, laughing",
  },
  {
    mood: "playing with her hair, twirling a strand around her finger, flirty confident smile, watching the match",
    motion: "playfully runs her fingers through her hair and twirls a strand, glancing at the pitch with a smile",
  },
  {
    mood: "gathering her long hair up with both hands to tie it into a high ponytail, elbows raised, glancing at the pitch mid-gesture",
    motion: "gathers her hair with both hands and ties it up into a ponytail, then drops her arms and looks back to the match",
  },
  {
    mood: "jumping up and down on the spot with excitement, both fists pumping in the air, mouth open cheering",
    motion: "bounces up and down pumping both fists, cheering with the crowd",
  },
  {
    mood: "leaning forward and pointing toward the pitch, shouting passionate encouragement to the players",
    motion: "leans forward, points at the pitch and shouts encouragement, intense and animated",
  },
  {
    mood: "wrapping a team-color scarf around her neck and pulling it taut across her chest with both hands, proud",
    motion: "wraps the scarf around her neck and pulls it taut overhead then across her chest, chanting",
  },
  {
    mood: "fanning herself with her hand in the heat, tossing her hair back over her shoulder, relaxed confident smile",
    motion: "tosses her hair back over her shoulder and fans herself, then settles to watch the match",
  },
  // Cinematic, emotionally-told fan moments (the "kurgu" the user wants): she is
  // draped in her national flag, crying with emotion, or walking the stands with
  // the flag raised — story beats, not just a pose.
  {
    mood: "draped in her large national flag worn like a cape over her shoulders, eyes glistening with emotional tears, overcome with national pride as she sings",
    motion: "pulls the flag cape tighter around her shoulders and sings with tears in her eyes, swaying with deep emotion",
  },
  {
    mood: "crying with raw emotion, tears streaming down both cheeks, one hand pressed to her chest, utterly overcome as the anthem plays",
    motion: "wipes the streaming tears from her cheeks with the back of her hand, lips trembling, then lifts her chin and sings proudly",
  },
  {
    mood: "walking up the stadium steps holding a large team flag raised high above her head, turning to look back over the roaring crowd",
    motion: "climbs a step and turns back over her shoulder, raising the flag higher, hair and flag flowing in the floodlights",
  },
  {
    mood: "burying her face in her hands then looking up with tear-filled eyes and a trembling proud smile, completely swept up in the moment",
    motion: "lowers her hands from her face, looks up with watery eyes and a shaky emotional smile, breathing hard",
  },
  // --- Extra variety: dance, hype, candid, reaction beats ---
  {
    mood: "dancing joyfully to her country's traditional celebration dance, hips and arms moving to the rhythm, laughing with pure delight",
    motion: "breaks into a joyful traditional dance, swaying her hips and waving her arms to the beat, laughing",
  },
  {
    mood: "starting a 'Mexican wave' with both arms sweeping upward, head thrown back laughing as the crowd follows",
    motion: "sweeps both arms up to start a wave and throws her head back laughing as the crowd rises around her",
  },
  {
    mood: "banging a stadium drum slung at her hip with both hands, leading the chant, fierce joyful grin",
    motion: "pounds a hand-drum at her hip in rhythm and shouts the chant, bouncing with the beat",
  },
  {
    mood: "painting one last stripe of team colors on her cheek with a stick, then grinning proudly at the result",
    motion: "finishes a face-paint stroke on her cheek, lowers the stick and beams proudly toward the pitch",
  },
  {
    mood: "biting her scarf in suspense as the ball nears the goal, eyes huge, then EXPLODING in celebration",
    motion: "clutches her scarf to her mouth in tension, then rips it away and erupts in screaming celebration",
  },
  {
    mood: "hugging a friend beside her and jumping together in a tight celebratory embrace, both screaming with joy",
    motion: "throws her arms around the fan next to her and they jump together screaming, scarves flying",
  },
  {
    mood: "twirling a team scarf overhead like a helicopter, hips swaying, radiant carefree party energy",
    motion: "whirls the scarf overhead in circles and sways her hips, dancing in place with a huge smile",
  },
  {
    mood: "holding up a homemade cardboard sign with both hands and pointing to it proudly, beaming at the camera",
    motion: "lifts a handmade sign higher, points to it and grins straight down the lens, then back to the match",
  },
  {
    mood: "roaring a passionate solo chant with a cupped hand at her mouth, veins of emotion, totally fired up",
    motion: "cups a hand to her mouth and bellows a chant toward the pitch, fist pumping with each word",
  },
  {
    mood: "wiping rain from her face and laughing it off, soaked team shirt clinging, undeterred and euphoric",
    motion: "shakes the rain from her hair, wipes her face and laughs, then throws her arms up cheering anyway",
  },
  {
    mood: "lifting a small child on her shoulders so they can see, both pointing excitedly at the pitch, glowing with joy",
    motion: "steadies a child on her shoulders and points with them toward the action, laughing up at them",
  },
  {
    mood: "doing a playful shimmy with both shoulders to the stadium music, winking confidently at the camera",
    motion: "shimmies her shoulders to the beat, gives a confident wink and a grin, then turns back to the game",
  },
  // --- Further variety: more reactions, rituals, crowd moments ---
  {
    mood: "covering her open mouth with both hands in disbelief at a near-miss, eyes wide, then exhaling in relief",
    motion: "claps both hands over her mouth gasping, then drops them and blows out a long relieved breath",
  },
  {
    mood: "holding a scarf taut overhead with both arms wide, head tipped back belting out the team anthem",
    motion: "stretches the scarf wide overhead and sings up to the sky, swaying side to side",
  },
  {
    mood: "pointing and laughing with a friend beside her, sharing the moment, glowing with joy",
    motion: "nudges the fan beside her, points at the pitch and they laugh together, then cheer",
  },
  {
    mood: "throwing both hands onto her head in agony at a missed chance, then shaking it off with a laugh",
    motion: "grabs her head with both hands groaning, then laughs and shakes it off, clapping encouragement",
  },
  {
    mood: "blowing into a vuvuzela/horn with puffed cheeks, eyes bright with mischief and excitement",
    motion: "raises a horn to her lips and blows hard with puffed cheeks, bouncing to the noise",
  },
  {
    mood: "raising both fists and chanting the team name in rhythm with the whole stand, fierce and proud",
    motion: "pumps both fists in time chanting the team name, leaning into each beat with the crowd",
  },
  {
    mood: "catching confetti/streamers falling around her, reaching up laughing with childlike delight",
    motion: "reaches up to catch drifting confetti, laughing, then tosses a handful back into the air",
  },
  {
    mood: "pressing a team flag to her chest with both hands, eyes shining, mouthing 'come on' to the players",
    motion: "hugs the flag to her chest, closes her eyes for a beat, then opens them and urges the team on",
  },
  {
    mood: "doing a celebratory little jump-and-spin, team colors flaring, pure unfiltered happiness",
    motion: "does a quick joyful jump and half-spin, arms out, beaming as she lands facing the pitch",
  },
  {
    mood: "leaning over the railing waving frantically to get on camera, huge grin, totally caught up in it",
    motion: "leans on the barrier waving both arms overhead with a giant grin, then points to herself laughing",
  },
  {
    mood: "wrapping an arm around a friend's shoulder as they sway together singing, scarves held up",
    motion: "links arms with the fan beside her and they sway and sing together, scarves raised",
  },
  {
    mood: "clutching her cheeks with both hands in a silent scream of joy as her team nearly scores",
    motion: "presses both palms to her cheeks, mouth wide in a silent scream, then erupts cheering",
  },
  {
    mood: "tossing a handful of team-color glitter into the air above her and watching it rain down, laughing",
    motion: "throws glitter up over her head and looks up laughing as it falls, arms spread wide",
  },
  {
    mood: "standing tall with a hand over her heart and the other raised, utterly absorbed in the anthem",
    motion: "stands proud, hand on heart, slowly raises the other hand, eyes glistening as she sings",
  },
  {
    mood: "doing a coordinated clap-clap-chant with the section, grinning and glancing around at the unity",
    motion: "claps the section's rhythm and chants, glancing around grinning at the crowd in sync",
  },
  {
    mood: "lifting a giant team flag with both hands and sweeping it back and forth over the seats below",
    motion: "hoists a big flag and sweeps it in wide arcs over the crowd, hair and fabric flying",
  },
  {
    mood: "biting her lip in nervous hope with hands clasped under her chin, then breaking into a hopeful smile",
    motion: "clasps her hands under her chin biting her lip, then exhales into a hopeful smile",
  },
  {
    mood: "punching the air repeatedly with one fist while screaming the team's chant, fully fired up",
    motion: "jabs the air with her fist on every chant beat, screaming the words, totally fired up",
  },
  {
    mood: "swaying with a lit phone-torch held up during an emotional crowd moment, eyes soft and proud",
    motion: "sways slowly holding a light aloft, turning her head to take in the sea of lights, smiling",
  },
  {
    mood: "doing an exaggerated dramatic gasp with a hand on her chest at a referee decision, then laughing it off",
    motion: "throws a hand to her chest in mock outrage, gasps, then laughs and waves it away",
  },
  {
    mood: "hugging the national flag wrapped around her like a cape and giving a slow proud twirl",
    motion: "wraps the flag-cape around herself and turns a slow proud twirl, smiling over her shoulder",
  },
  {
    mood: "cupping both hands around her mouth to start a roaring chant that spreads through the stand",
    motion: "cups her hands and bellows a chant, then grins as the rows around her pick it up",
  },
  {
    mood: "jumping and bouncing in a tight celebration huddle with friends, all screaming together",
    motion: "bounces in a huddle with friends, arms over shoulders, all jumping and screaming as one",
  },
  {
    mood: "fixing the flag painted on her cheek with a fingertip while smiling shyly at the camera",
    motion: "touches up the flag on her cheek with a fingertip, smiles shyly at the lens, then looks away",
  },
  {
    mood: "raising a celebratory scarf overhead with both hands and kissing it before lifting it to the sky",
    motion: "kisses the scarf then thrusts it overhead with both hands toward the floodlights, chanting",
  },
  // --- Even more variety: rituals, candid beats, big-match emotions ---
  {
    mood: "drumming on the seat-back in front of her in rhythm with the chant, grinning fiercely",
    motion: "beats out the chant rhythm on the seat-back, bouncing, then throws her hands up cheering",
  },
  {
    mood: "spreading her arms wide like wings and tipping her head back, soaking in the roar of the crowd",
    motion: "opens her arms wide, tips her head back and turns slowly, basking in the noise, smiling",
  },
  {
    mood: "clutching a teammate's hand beside her in tense hope, both leaning forward toward the pitch",
    motion: "grips the hand of the fan beside her, both leaning in, then leaps up together celebrating",
  },
  {
    mood: "doing a slow disbelieving headshake with a delighted grin after an outrageous piece of skill",
    motion: "shakes her head slowly in disbelief, grinning, then claps hard and points at the pitch",
  },
  {
    mood: "wrapping both hands around her face peeking through her fingers at a tense penalty moment",
    motion: "covers her face peeking through her fingers, then rips her hands away screaming in joy",
  },
  {
    mood: "leading a call-and-response chant, cupping her ear toward the crowd then pumping her fist",
    motion: "cups her ear toward the stand, then thrusts her fist up as the crowd roars the response back",
  },
  {
    mood: "swaying arm-in-arm with the whole row during the anthem, eyes closed, deeply moved",
    motion: "links arms and sways the full row through the anthem, eyes closed, then opens them shining",
  },
  {
    mood: "jumping onto the seat to be taller, balancing with arms out, waving a flag above everyone",
    motion: "steps up onto the seat, steadies herself and waves a flag high above the crowd, beaming",
  },
  {
    mood: "kissing two fingers and pointing them to the sky in a heartfelt dedication after a goal",
    motion: "kisses two fingers and points them to the sky, eyes glistening, then claps and cheers",
  },
  {
    mood: "fanning her face with a flag in the heat while laughing, cheeks flushed with excitement",
    motion: "fans herself with a small flag laughing, then lifts it to wave as the crowd surges",
  },
  {
    mood: "thumping her chest twice with a fist and pointing at the crest on her shirt, fiercely proud",
    motion: "pounds her chest twice and jabs a finger at the badge on her shirt, shouting with pride",
  },
  {
    mood: "bursting into relieved laughter and hugging herself after a nervy clearance off the line",
    motion: "doubles over in relieved laughter, hugs herself, then straightens up clapping and cheering",
  },
  {
    mood: "raising a homemade scarf-banner with a friend, stretching it between them above the crowd",
    motion: "stretches a banner taut with a friend overhead, both bouncing and chanting behind it",
  },
  {
    mood: "doing an exaggerated countdown on her fingers with the crowd in the final seconds, eyes alight",
    motion: "counts down on her fingers with the crowd, then throws both arms up as the whistle nears",
  },
  {
    mood: "blowing kisses to the players warming up and waving with both hands, bubbly and delighted",
    motion: "blows kisses with both hands toward the pitch and waves enthusiastically, laughing",
  },
  {
    mood: "pressing a scarf to her eyes wiping happy tears, then lowering it with a radiant proud smile",
    motion: "dabs her eyes with the scarf, lowers it and beams, then lifts it overhead chanting",
  },
  {
    mood: "linking elbows and doing a bouncing terrace 'poznan'-style turn-and-jump with the crowd",
    motion: "turns her back to the pitch, links elbows with neighbors and bounces in the terrace jump",
  },
  {
    mood: "holding up ten fingers then a fist, tallying a chant count with the section, grinning",
    motion: "flashes counts on her fingers leading the section's chant, then punches the air grinning",
  },
  {
    mood: "shielding her eyes against the floodlights to track a long ball, then gasping and rising",
    motion: "shades her eyes to follow the ball, gasps, and springs up onto her toes cheering",
  },
  {
    mood: "doing a delighted little dance in place with jazz-hands as the team's goal song plays",
    motion: "breaks into a giddy little dance with jazz-hands to the goal song, laughing with the crowd",
  },
  {
    mood: "cupping her hands around a friend's ear to shout over the noise, both then cracking up laughing",
    motion: "shouts into a friend's ear over the roar, they both burst out laughing and turn back cheering",
  },
  {
    mood: "raising a single fist slowly and holding it aloft in solidarity during an emotional tribute",
    motion: "lifts one fist slowly and holds it high, expression solemn and proud, then softens to a smile",
  },
  {
    mood: "twirling a flag on a short pole like a baton and catching it, showing off with a playful grin",
    motion: "spins a small flag-pole like a baton, catches it and grins at the camera, then waves it high",
  },
  {
    mood: "leaning her head on a friend's shoulder mid-anthem then both lifting their scarves together",
    motion: "rests her head briefly on a friend's shoulder, then they both raise their scarves and sing",
  },
  {
    mood: "doing a big two-armed 'come on!' beckon to rally the crowd louder, fierce and joyful",
    motion: "sweeps both arms up and in, beckoning the crowd to get louder, roaring along with them",
  },
];

// "Caught on camera" pitch moments — a woman on/near the pitch, telephoto, as if
// the live TV camera accidentally found her. Elegant team-color dress, tasteful.
const PITCH_VARIANTS = [
  {
    mood: "walking gracefully barefoot along the edge of the floodlit pitch, glancing back over her shoulder with a playful smile, as if she just stepped onto the field",
    motion: "walks elegantly along the touchline and glances back over her shoulder, dress and hair flowing",
  },
  {
    mood: "gently kicking a football on the pitch near the touchline, mid-stride, elegant and playful",
    motion: "takes a light graceful kick at the ball and follows through, smiling toward the stands",
  },
  {
    mood: "standing on the pitch holding a football under one arm, looking toward the roaring stands with a confident radiant smile, floodlights behind her",
    motion: "tosses the ball up and catches it, tilts her head with a confident smile",
  },
  {
    mood: "doing a slow joyful twirl on the pitch, team-color dress flaring out, arms slightly raised, beaming",
    motion: "does a slow graceful twirl, dress flaring, then looks up toward the floodlights laughing",
  },
  {
    mood: "jogging a few light steps onto the pitch celebrating, arms raised toward the crowd, ecstatic, hair flying",
    motion: "jogs forward a couple of steps and throws her arms up toward the crowd, hair flying",
  },
  {
    mood: "kneeling on one knee on the floodlit pitch brushing her hair back, looking up at the stands with a soft confident smile",
    motion: "rises from one knee, sweeping her hair back, and smiles toward the camera",
  },
  {
    mood: "balancing a football on her hip with one hand, blowing a kiss to the roaring stands, floodlights flaring behind her",
    motion: "shifts the ball on her hip and blows a kiss to the crowd, hair catching the floodlights",
  },
  {
    mood: "doing keepy-uppies with the ball near the center circle, laughing as she focuses, the stadium glowing around her",
    motion: "juggles the ball a few times on her feet, laughs as she loses it, then scoops it up grinning",
  },
  {
    mood: "skipping a few playful steps across the pitch waving a team flag that streams behind her",
    motion: "skips forward trailing a flag that ripples behind her, then twirls to face the stands beaming",
  },
  {
    mood: "crouching to set the ball on the penalty spot and looking up at the goal with a playful determined smile",
    motion: "places the ball on the spot, stands and steps back eyeing the goal, then grins at the camera",
  },
  {
    mood: "standing arms-spread at the center circle slowly turning to take in the whole floodlit stadium, awestruck and radiant",
    motion: "spreads her arms and turns a slow full circle drinking in the stadium, head tilted back smiling",
  },
  {
    mood: "blowing a two-handed kiss and taking a graceful little bow toward the cheering stands, dress flowing",
    motion: "blows a two-handed kiss then dips into a playful bow, hair and dress flowing, and rises laughing",
  },
];

// "Fan-to-hero" moments — the ACTUAL viral narrative: a glamorous fan who has
// just RUN DOWN FROM THE STANDS onto the pitch, charges at the ball and STRIKES
// it with her FOOT toward the goal (she scores). The crowd/seats/advertising
// boards are behind her to sell the "she came from the stands" story. She plays
// the ball ONLY with her feet/legs (football, never hands).
const HERO_VARIANTS = [
  {
    mood: "having just sprinted down from the packed stands onto the pitch, charging at the loose ball mid-run with her leg drawn back to strike it, the crowd and advertising boards right behind her",
    motion: "sprints in from the stands, plants her foot and swings her leg to smash the ball toward the goal",
  },
  {
    mood: "mid-stride running onto the floodlit pitch from the crowd, foot connecting with the ball in a powerful kick, the ball blurring forward off her boot",
    motion: "runs onto the pitch and strikes the ball hard with her foot, following through as it flies away",
  },
  {
    mood: "leaning into a running volley, her leg swinging through the ball she has just chased down after jumping from the stands, packed crowd behind her",
    motion: "chases the ball, leans in and volleys it with her foot, leg following through powerfully",
  },
  {
    mood: "in full sprint across the green pitch toward the ball with the goal ahead, about to plant and shoot, the roaring stands a wall of color behind her",
    motion: "sprints toward the ball and the goal, then plants and shoots it with her foot",
  },
  {
    mood: "side-on action as she strikes the ball with her instep mid-run, having just come over the boards from the stands, ball rocketing off her foot toward the net",
    motion: "drives the ball with her instep mid-run and watches it rocket toward the net, arms out for balance",
  },
];

// Choose the SCENE for a short: varied by team + the day's rotation offset so the
// 3 daily fan shorts get a structural mix of stands and pitch moments.
function pickScene(seed, offset = 0) {
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (h + offset) % 2 === 0 ? "stands" : "pitch";
}

// Stable but varied: same team always maps to the same base index within its
// scene's pool; the tick passes an explicit rotation offset so the day's 3 fan
// shorts differ.
function pickVariant(seed, offset = 0, scene = "stands") {
  const pool =
    scene === "hero" ? HERO_VARIANTS : scene === "pitch" ? PITCH_VARIANTS : STANDS_VARIANTS;
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return pool[(h + offset) % pool.length];
}

function seedHash(seed) {
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

// Day-level variety ledger: guarantees the SAME day's fan shorts never repeat
// the same scene+action (even if the hash of two teams would collide). Stored
// per match-date under output/<date>/fan-variety.json.
function varietyFile(date) {
  return join(OUTPUT, date, "fan-variety.json");
}
function loadVariety(date) {
  try {
    return JSON.parse(readFileSync(varietyFile(date), "utf8"));
  } catch {
    return { used: [] };
  }
}
function saveVariety(date, data) {
  try {
    mkdirSync(join(OUTPUT, date), { recursive: true });
    writeFileSync(varietyFile(date), JSON.stringify(data));
  } catch {
    /* non-fatal */
  }
}

// Cross-DAY variety ledger: a persistent per-country appearance counter. Same
// country featured on different days must NOT repeat the same pose/look (that
// reads as "repeated content"). Each time a country is featured we bump its
// count; the count is added to the base offset so pickVariant/buildAppearance/
// chooseUniqueVariety all advance — a different (scene, action, hair, look)
// combo every appearance until the pools cycle. Stored in data/fan-history.json.
function fanHistoryFile() {
  return join(ROOT, "data", "fan-history.json");
}
function loadFanHistory() {
  try {
    return JSON.parse(readFileSync(fanHistoryFile(), "utf8"));
  } catch {
    return {};
  }
}
function peekCountryCount(country) {
  return Number(loadFanHistory()[nrmName(country)] || 0);
}
function bumpCountryCount(country) {
  try {
    const h = loadFanHistory();
    const k = nrmName(country);
    h[k] = Number(h[k] || 0) + 1;
    mkdirSync(join(ROOT, "data"), { recursive: true });
    writeFileSync(fanHistoryFile(), JSON.stringify(h, null, 2));
  } catch {
    /* non-fatal */
  }
}

// Pick a scene+variant+look that has NOT been used yet today. Rotates the offset
// until it finds a free (scene, variantIndex) combo, then reserves it.
function chooseUniqueVariety(seed, offset, date, scenes = ["stands"]) {
  const pools = { stands: STANDS_VARIANTS, pitch: PITCH_VARIANTS };
  const allowed = (scenes || []).filter((s) => pools[s]);
  if (!allowed.length) allowed.push("stands");
  const v = loadVariety(date);
  const used = new Set(v.used || []);
  const h = seedHash(seed);
  const TOTAL = allowed.reduce((n, s) => n + pools[s].length, 0);
  for (let i = 0; i <= TOTAL; i++) {
    const off = offset + i;
    const scene = allowed[(h + off) % allowed.length];
    const pool = pools[scene];
    const idx = (h + off) % pool.length;
    const key = `${scene}#${idx}`;
    if (!used.has(key)) {
      used.add(key);
      saveVariety(date, { used: [...used] });
      return { scene, variant: pool[idx], off };
    }
  }
  // All combos exhausted — just use the base pick.
  const scene = allowed[(h + offset) % allowed.length];
  const pool = pools[scene];
  return { scene, variant: pool[(h + offset) % pool.length], off: offset };
}

// Reverse lookup: team name -> { code, colors } from data/teams.json (keyed by code).
function teamInfo(name) {
  const teams = loadData("teams.json").teams || {};
  const norm = (s) =>
    String(s || "").normalize("NFD").toLowerCase().replace(/[^a-z]/g, "");
  const want = norm(name);
  for (const [code, t] of Object.entries(teams)) {
    if (norm(t.name) === want || code.toLowerCase() === want) {
      return { code, name: t.name, colors: t.colors || ["#1FA34A", "#FFFFFF"] };
    }
  }
  // Unknown team: derive a 3-letter code, neutral colors.
  return { code: String(name).slice(0, 3).toUpperCase(), name, colors: ["#1FA34A", "#FFFFFF"] };
}

// Mapping of country to its specific detailed jersey description.
export function jerseyDescription(countryName) {
  const c = String(countryName || "").normalize("NFD").toLowerCase().replace(/[^a-z]/g, "");
  const jerseys = {
    brazil: "Brazil national football team yellow jersey with green collar and cuffs, featuring the official Brazil soccer crest on the left chest",
    argentina: "Argentina national football team jersey with the iconic vertical light blue and white stripes, featuring the Argentina soccer crest on the left chest",
    turkey: "Turkey national football team red jersey featuring a white crescent and star crest on the chest",
    turkiye: "Turkey national football team red jersey featuring a white crescent and star crest on the chest",
    croatia: "Croatia national football team jersey with the iconic red and white checkered pattern, featuring the Croatia soccer crest on the left chest",
    england: "England national football team white jersey with blue trim, featuring the Three Lions crest on the left chest",
    france: "France national football team dark blue jersey with gold trim, featuring the French rooster crest on the left chest",
    germany: "Germany national football team white jersey with black, red, and yellow accents, featuring the German eagle crest on the left chest",
    italy: "Italy national football team azure blue jersey with white details, featuring the Italian shield crest on the left chest",
    spain: "Spain national football team red jersey with yellow details, featuring the Spanish crest on the left chest",
    netherlands: "Netherlands national football team bright orange jersey, featuring the Dutch lion crest on the left chest",
    portugal: "Portugal national football team red jersey with green accents, featuring the Portuguese crest on the left chest",
    mexico: "Mexico national football team green jersey with red details, featuring the Mexican eagle crest on the left chest",
    usa: "USA national football team white jersey with red and blue accents, featuring the USA soccer crest on the left chest",
    unitedstates: "USA national football team white jersey with red and blue accents, featuring the USA soccer crest on the left chest",
    canada: "Canada national football team red jersey with white details, featuring the maple leaf crest on the left chest",
    morocco: "Morocco national football team red jersey with green details, featuring the Moroccan soccer crest on the left chest",
    japan: "Japan national football team blue jersey with white details, featuring the Japan soccer crest on the left chest",
    southkorea: "South Korea national football team red jersey with black details, featuring the Korean tiger crest on the left chest",
    korea: "South Korea national football team red jersey with black details, featuring the Korean tiger crest on the left chest",
    colombia: "Colombia national football team yellow jersey with blue and red details, featuring the Colombian soccer crest on the left chest",
    uruguay: "Uruguay national football team sky blue jersey, featuring the Uruguayan soccer crest on the left chest",
    belgium: "Belgium national football team red jersey with black and yellow details, featuring the Belgian soccer crest on the left chest",
    senegal: "Senegal national football team white jersey with green, yellow, and red chest patterns, featuring the Senegalese lion crest on the left chest",
    nigeria: "Nigeria national football team green jersey with white patterns, featuring the Nigerian eagle crest on the left chest",
    australia: "Australia national football team yellow jersey with green details, featuring the Australian crest on the left chest",
    switzerland: "Switzerland national football team red jersey with white details, featuring the Swiss cross crest on the left chest",
    denmark: "Denmark national football team red jersey with white details, featuring the Danish soccer crest on the left chest",
    poland: "Poland national football team white jersey with red details, featuring the Polish white eagle crest on the left chest",
    serbia: "Serbia national football team red jersey with white and blue details, featuring the Serbian crest on the left chest",
    ecuador: "Ecuador national football team yellow jersey with blue and red details, featuring the Ecuadorian crest on the left chest",
    saudiarabia: "Saudi Arabia national football team white jersey with green details, featuring the Saudi crest on the left chest",
    qatar: "Qatar national football team maroon jersey with white details, featuring the Qatari crest on the left chest",
    cameroon: "Cameroon national football team green jersey with red and yellow details, featuring the Cameroonian lion crest on the left chest",
    wales: "Wales national football team red jersey with green and white details, featuring the Welsh dragon crest on the left chest",
  };
  return jerseys[c] || `${countryName} national football team jersey in team colors, featuring the ${countryName} soccer crest on the chest`;
}

// Map a hex to a human color word so the FLUX prompt can describe the kit.
function colorWord(hex) {
  const h = (hex || "").replace("#", "");
  const r = parseInt(h.slice(0, 2), 16),
    g = parseInt(h.slice(2, 4), 16),
    b = parseInt(h.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return "team-colored";
  if (r > 200 && g > 200 && b > 200) return "white";
  if (r < 60 && g < 60 && b < 60) return "black";
  if (r > 150 && g < 100 && b < 100) return "red";
  if (b > 150 && r < 120 && g < 150) return "blue";
  if (g > 130 && r < 130 && b < 130) return "green";
  if (r > 200 && g > 150 && b < 90) return "yellow";
  if (r > 200 && g > 100 && b < 60) return "orange";
  if (r > 120 && b > 120 && g < 100) return "purple";
  if (r > 100 && g > 80 && b < 80) return "light blue";
  return "team-colored";
}

// ---------------------------------------------------------------------------
// APPEARANCE: every team's fan must look like a DIFFERENT woman, and ideally
// reflect that nation. We combine a nationality-appropriate base look with a
// hash-rotated hairstyle so two fans never look the same (different match =
// different featured team = visibly different fan).
// ---------------------------------------------------------------------------
const nrmName = (s) =>
  String(s || "").normalize("NFD").toLowerCase().replace(/[^a-z]/g, "");

// Region buckets → base appearance phrase.
const REGION_LOOK = {
  latin: "a beautiful Latina woman with warm sun-kissed skin and dark eyes",
  fairEuro: "a beautiful fair-skinned European woman with light eyes",
  medEuro: "a beautiful Mediterranean woman with olive skin and dark hair",
  slavic: "a beautiful Eastern-European woman with fair skin and striking features",
  mena: "a beautiful Middle-Eastern/North-African woman with olive-tan skin and dark almond eyes",
  africa: "a beautiful West-African woman with radiant deep-brown skin",
  eastAsia: "a beautiful East-Asian woman with fair skin and dark eyes",
  seAsia: "a beautiful Southeast-Asian woman with warm tan skin",
  american: "a beautiful all-American woman with a healthy tan",
  default: "a beautiful young woman",
};

// Country (normalized) → region bucket. Covers the likely WC2026 field; anything
// missing falls back to "default".
const COUNTRY_REGION = {
  // Latin America
  brazil: "latin", argentina: "latin", uruguay: "latin", colombia: "latin",
  ecuador: "latin", peru: "latin", chile: "latin", paraguay: "latin",
  mexico: "latin", bolivia: "latin", venezuela: "latin", costarica: "latin",
  panama: "latin", honduras: "latin", jamaica: "latin",
  // Fair / Northern Europe
  england: "fairEuro", germany: "fairEuro", netherlands: "fairEuro",
  denmark: "fairEuro", sweden: "fairEuro", norway: "fairEuro",
  scotland: "fairEuro", ireland: "fairEuro", belgium: "fairEuro",
  austria: "fairEuro", switzerland: "fairEuro", finland: "fairEuro",
  iceland: "fairEuro", wales: "fairEuro",
  // Mediterranean / Southern Europe
  spain: "medEuro", italy: "medEuro", portugal: "medEuro", france: "medEuro",
  greece: "medEuro",
  // Slavic / Eastern Europe
  croatia: "slavic", serbia: "slavic", poland: "slavic", czechia: "slavic",
  ukraine: "slavic", russia: "slavic", slovakia: "slavic", slovenia: "slavic",
  romania: "slavic", hungary: "slavic",
  // MENA
  morocco: "mena", algeria: "mena", tunisia: "mena", egypt: "mena",
  saudiarabia: "mena", iran: "mena", iraq: "mena", qatar: "mena",
  jordan: "mena", uae: "mena", unitedarabemirates: "mena", syria: "mena",
  turkey: "mena", lebanon: "mena", oman: "mena",
  // Sub-Saharan / West Africa
  senegal: "africa", nigeria: "africa", ghana: "africa", ivorycoast: "africa",
  cameroon: "africa", mali: "africa", southafrica: "africa", drcongo: "africa",
  congo: "africa", capeverde: "africa",
  // East Asia
  japan: "eastAsia", southkorea: "eastAsia", korea: "eastAsia", china: "eastAsia",
  // Southeast / South Asia / Oceania
  australia: "fairEuro", newzealand: "fairEuro", indonesia: "seAsia",
  thailand: "seAsia", vietnam: "seAsia", india: "seAsia", uzbekistan: "mena",
  // North America
  usa: "american", unitedstates: "american", canada: "american",
};

// ---------------------------------------------------------------------------
// PER-COUNTRY GENERIC MUSIC: the fan short's hype track changes from nation to
// nation so each country's clip carries its own musical identity (samba for
// Brazil, mariachi for Mexico, davul-zurna for Türkiye, taiko for Japan…). The
// big footballing nations get a signature style; everyone else maps to a
// regional style. Each value is a music KEY whose royalty-free track lives at
// remotion/src/assets/music/fan/<key>.mp3 (generated by scripts/gen-fan-music.mjs
// and surfaced to the renderer via that folder's manifest.ts). Any country not
// listed — or whose track isn't generated yet — falls back to the default hype
// track. Keep these keys in sync with FAN_MUSIC_STYLES in gen-fan-music.mjs.
const COUNTRY_MUSIC = {
  // Signature footballing nations
  brazil: "brazil",
  argentina: "argentina",
  mexico: "mexico",
  spain: "spain",
  italy: "italy",
  france: "france",
  portugal: "portugal",
  england: "england",
  germany: "germany",
  netherlands: "netherlands",
  turkey: "turkey", turkiye: "turkey",
  morocco: "morocco",
  japan: "japan",
  southkorea: "korea", korea: "korea",
  usa: "usa", unitedstates: "usa", canada: "usa",
  // Latin America (regional cumbia/salsa)
  uruguay: "latin", colombia: "latin", ecuador: "latin", peru: "latin",
  chile: "latin", paraguay: "latin", bolivia: "latin", venezuela: "latin",
  costarica: "latin", panama: "latin", honduras: "latin", jamaica: "latin",
  // Northern / fair Europe + Oceania (clean Euro stadium hype)
  denmark: "fairEuro", sweden: "fairEuro", norway: "fairEuro",
  scotland: "fairEuro", ireland: "fairEuro", belgium: "fairEuro",
  austria: "fairEuro", switzerland: "fairEuro", finland: "fairEuro",
  iceland: "fairEuro", wales: "fairEuro", australia: "fairEuro",
  newzealand: "fairEuro",
  // Balkan / Mediterranean brass
  croatia: "balkan", serbia: "balkan", greece: "balkan",
  // Slavic / Eastern-European folk
  poland: "slavic", czechia: "slavic", ukraine: "slavic", russia: "slavic",
  slovakia: "slavic", slovenia: "slavic", romania: "slavic", hungary: "slavic",
  // MENA (darbuka/oud festive); Maghreb shares Morocco's chaabi/gnawa
  algeria: "morocco", tunisia: "morocco",
  egypt: "mena", saudiarabia: "mena", iran: "mena", iraq: "mena", qatar: "mena",
  jordan: "mena", uae: "mena", unitedarabemirates: "mena", syria: "mena",
  lebanon: "mena", oman: "mena", uzbekistan: "mena",
  // Sub-Saharan Africa (afrobeat / djembe / sabar)
  senegal: "africa", nigeria: "africa", ghana: "africa", ivorycoast: "africa",
  cameroon: "africa", mali: "africa", southafrica: "africa", drcongo: "africa",
  congo: "africa", capeverde: "africa",
  // East / Southeast Asia
  china: "eastAsia",
  indonesia: "seAsia", thailand: "seAsia", vietnam: "seAsia", india: "seAsia",
};

// Directory holding the generated per-country fan tracks (<key>.mp3, plus
// optional numbered variants <key>2.mp3, <key>3.mp3 … from gen-fan-music.mjs).
const FAN_MUSIC_DIR = join(ROOT, "remotion", "src", "assets", "music", "fan");

// List the variant track keys that ACTUALLY exist on disk for a base style key,
// e.g. base "brazil" → ["brazil", "brazil2", "brazil3"] if those mp3s were
// generated. Always returns the base first; degrades to just [base] when no
// numbered variants exist. Cached per process (the asset folder is static at
// runtime). Pure base key in → graceful even if nothing is generated yet
// (Short.tsx falls back to bgmusic-hype.mp3 for any missing key).
let _variantCache = null;
function variantKeysFor(base) {
  if (!_variantCache) {
    _variantCache = {};
    try {
      for (const f of readdirSync(FAN_MUSIC_DIR)) {
        const m = /^([a-z]+)(\d*)\.mp3$/i.exec(f);
        if (!m) continue;
        const b = m[1].toLowerCase();
        (_variantCache[b] ||= []).push(f.replace(/\.mp3$/i, ""));
      }
      // Stable order: base ("") first, then numbered ascending.
      for (const b of Object.keys(_variantCache)) {
        _variantCache[b].sort((a, c) => {
          const na = Number(a.replace(/[a-z]+/i, "")) || 0;
          const nc = Number(c.replace(/[a-z]+/i, "")) || 0;
          return na - nc;
        });
      }
    } catch {
      _variantCache = {};
    }
  }
  const lc = String(base).toLowerCase();
  return _variantCache[lc] && _variantCache[lc].length ? _variantCache[lc] : [base];
}

// Resolve a country to its fan-music style key. Unknown/unlisted → "default"
// (Short.tsx then uses the generic bgmusic-hype.mp3). `rot` (the country's
// cross-day appearance offset) rotates among the generated variant tracks so
// the SAME nation gets a different track each appearance.
export function musicKeyFor(country, rot = 0) {
  const base = COUNTRY_MUSIC[nrmName(country)] || "default";
  const variants = variantKeysFor(base);
  return variants[((rot % variants.length) + variants.length) % variants.length];
}

// Hairstyle variation pool — keeps two same-region fans visibly distinct.
const HAIR_POOL = [
  "long glossy hair in loose waves",
  "hair pulled back in a sleek high ponytail",
  "long straight hair worn down",
  "voluminous curls framing her face",
  "hair in a chic half-up style",
  "hair styled in braids",
  "a tousled shoulder-length bob",
  "hair in a messy bun with loose strands",
  "two long dutch braids with team-color ribbons woven in",
  "a sleek low bun with a center part",
  "beachy tousled waves blowing in the wind",
  "a high messy top-knot with face-framing strands",
  "long hair crimped and teased big for the match",
  "a slick wet-look ponytail",
  "soft bouncy blowout curls",
  "space buns with loose tendrils",
  "a thick fishtail braid draped over one shoulder",
  "natural voluminous afro curls",
  "a single thick braid down her back tied with a team-color band",
  "a sleek pin-straight lob with a deep side part",
  "boho waves with two small braids pinning the front back",
  "tight glossy cornrows gathered into a low ponytail",
  "a 70s-style voluminous feathered blowout",
  "long hair in cascading ringlet curls",
  "a half-up top-knot with the rest flowing in waves",
  "a sporty double-french-braid 'boxer braid' style",
  "a sleek high bun with a few face-framing curls left loose",
  "long beach-blonde balayage waves",
  "a tousled pixie-adjacent crop styled with texture",
  "long jet-black hair with a blunt fringe",
  "loose hair tucked behind one ear with a team-color clip",
  "voluminous curly hair pulled into a high puff",
  "long hair in soft Hollywood retro waves",
  "a braided crown wrapped around her head",
  "two high pigtails with loose waves",
  "a low side-swept ponytail over one shoulder",
  "tight spiral curls pulled half-up",
  "a sleek straight high ponytail with a wrapped base",
  "long hair with curtain bangs framing her face",
  "a messy french twist with escaped strands",
  "waist-length straight hair with subtle ombré ends",
  "a voluminous half-up bouffant with the rest down",
  "chunky braided pigtails resting on her shoulders",
  "shoulder-length tousled shag with feathered layers",
  "a slick-back style with a small bun",
  "loose ringlets gathered to one side with a clip",
  "long box braids pulled into a high ponytail",
];

function regionFor(country) {
  return REGION_LOOK[COUNTRY_REGION[nrmName(country)] || "default"] || REGION_LOOK.default;
}

// Small accessory/makeup accents — rotated independently so two same-region
// fans with the same hairstyle still read as different women.
const ACCENT_POOL = [
  "team-color glitter under her eyes",
  "small team-flag stickers on her cheekbones",
  "bold festive winged eyeliner",
  "a team-color bandana tied around her forehead",
  "oversized team-color hoop earrings",
  "a thin team-color ribbon tied around her wrist",
  "team-color beads braided into a strand of her hair",
  "natural fresh dewy makeup with glossy lips",
  "a flower crown in her team colors",
  "team-color star decals at the corner of one eye",
  "two thin team-color stripes painted high on each cheekbone",
  "a delicate team-color gem cluster at the corner of her eye",
  "bold red lipstick and softly flushed cheeks",
  "a thin team-color headband across her forehead",
  "small team-flag face tattoos on her temple",
  "shimmery team-color eyeshadow catching the floodlights",
  "freckles dusted across her nose with fresh natural makeup",
  "a team-color choker necklace",
  "tiny rhinestones lining the inner corners of her eyes",
  "a painted team-color heart on one cheek",
  "layered team-color friendship bracelets up one wrist",
  "a thin braided team-color headwrap",
  "subtle bronze glowy makeup with a nude lip",
  "team-color tassel earrings brushing her shoulders",
  "a painted team-color flag band across the bridge of her nose",
  "glitter freckles scattered across her cheeks",
  "small star studs dotted along one cheekbone",
  "a team-color silk scrunchie on her wrist",
  "graphic team-color eyeliner flicked at the corners",
  "a tiny gem teardrop painted under one eye",
  "team-color ribbon laced through small braids at her temple",
  "metallic team-color foil accents on her cheekbones",
  "a bold matte berry lip with soft smoky eyes",
  "a thin chain of team-color beads across her forehead",
  "dewy highlighter on her cheekbones catching the lights",
  "a painted team crest on the side of her neck",
  "delicate team-color rhinestones tracing one brow",
  "two small braids pinned back with team-color clips",
];

// How the team kit is STYLED. Keeps the locked look (fitted team jersey, plunging
// neckline + cleavage, short shorts, legs visible) — only the styling detail
// rotates, so two fans of the same country never wear it identically.
const OUTFIT_POOL = [
  "knotted up into a crop at the waist",
  "tied off to bare one shoulder",
  "with the sleeves rolled up",
  "worn tucked into high-waisted denim shorts",
  "with the national flag draped as a cape over it",
  "cut and restyled into a fitted sleeveless vest",
  "half-tucked with the collar popped",
  "with team-color body-paint stripes on her arms",
  "paired with a team scarf draped around her neck",
  "with thin straps like a fitted tank",
  "loosely knotted at the front",
  "worn slightly off-the-shoulder",
  "knotted at the side over high-waisted shorts",
  "layered under an open lightweight team bomber jacket",
  "restyled with a deep scooped neckline",
  "cropped short to show her toned midriff",
  "with the hem tucked into a team-color mini skirt",
  "worn as a fitted bodysuit-style top",
  "with a team scarf tied around her waist like a sash",
  "paired with team-color arm sleeves",
  "restyled into a halter-neck cut",
  "with one sleeve pushed up and the collar undone",
  "tied in a knot just below the bust",
  "worn with the national flag tucked at her shoulders",
];

// Distinctive facial / vibe features so two same-region fans read as different
// women even with the same hairstyle.
const FEATURE_POOL = [
  "with a bright radiant wide smile and dimples",
  "with striking light-colored eyes",
  "with a scatter of natural freckles across her nose",
  "with sharp elegant cheekbones",
  "with full expressive lips",
  "with a cute button nose and rosy cheeks",
  "with bold dark expressive eyebrows",
  "with a warm sun-kissed glow",
  "with a small beauty mark near her lip",
  "with playful almond-shaped eyes",
  "with a soft heart-shaped face",
  "with long fluttering eyelashes",
  "with a bright confident grin and even white teeth",
  "with deep-set expressive dark eyes",
  "with a delicate jawline and elegant neck",
  "with naturally arched brows and a serene expression",
  "with rosy full cheeks and a youthful glow",
  "with a striking symmetrical face and clear skin",
  "with a sun-freckled nose and bright eyes",
  "with high defined cheekbones and a soft smile",
  "with captivating green-hazel eyes",
  "with a wide cheerful smile and laugh lines",
  "with smooth radiant skin and a calm gaze",
  "with a cute upturned nose and dimpled cheeks",
];

// Deterministic but distinct appearance string for a country (rotated by offset
// so even the same team varies day to day). Each visual dimension uses a
// DIFFERENT stride so the combination decorrelates — the pools multiply out to
// hundreds of thousands of distinct fans (HAIR × ACCENT × OUTFIT × FEATURE),
// which is what keeps the channel clear of any "repeated content" signal.
function buildAppearance(country, offset = 0) {
  let h = 0;
  for (const ch of nrmName(country)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hair = HAIR_POOL[(h + offset) % HAIR_POOL.length];
  const accentDetail = ACCENT_POOL[(h + offset * 3 + 1) % ACCENT_POOL.length];
  const feature = FEATURE_POOL[(h + offset * 7 + 3) % FEATURE_POOL.length];
  return `${regionFor(country)} ${feature}, ${hair}, ${accentDetail}, in her mid-twenties, gorgeous fitness-model looks, ` +
    `with a SLIM slender toned fit figure, flat toned stomach and long legs but a LARGE full ` +
    `bust and deep cleavage (slim AND busty, definitely NOT overweight, NOT chubby, NOT fat), ` +
    `visible natural skin texture`;
}

// The kit-styling detail for a country+offset (consumed by the image-prompt
// builders so the outfit styling rotates as its own independent dimension).
function outfitFor(country, offset = 0) {
  let h = 0;
  for (const ch of nrmName(country)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return OUTFIT_POOL[(h + offset * 5 + 2) % OUTFIT_POOL.length];
}

function buildStandsImagePrompt(countryName, primaryHex, variant, look, outfit = "") {
  const jerseyDesc = jerseyDescription(countryName);
  const styling = outfit ? ` ${outfit}` : "";
  return (
    `${look}, a beautiful passionate ${countryName} football fan cheering and celebrating in the packed ` +
    `stands at the 2026 World Cup, absorbed in the match and reacting naturally to the ` +
    `game (NOT posing for the camera, NO phone, NO drinks): she is ${variant.mood}. ` +
    `The PACKED STADIUM and its electric big-match atmosphere are VERY PROMINENT and fill the frame — ` +
    `dense tiers of cheering ${countryName} fans, waving flags and scarves, colored seats, ` +
    `blurred LED boards and bright floodlights all around and behind her. She wears a ` +
    `fitted, tight ${jerseyDesc}${styling} (with no commercial brand logos like Nike or adidas, and no sponsors) with a VERY LOW-CUT PLUNGING neckline showing a LARGE ` +
    `full bust and lots of cleavage (décolletage, nipples covered, not explicit), paired with short ` +
    `denim shorts in coordinating colors so her bare legs are clearly visible; the ${countryName} ` +
    `flag painted on BOTH cheeks (one small ${countryName} flag on each cheek). Captured as an accidental WIDE telephoto TV ` +
    `broadcast crowd-cutaway from across the stadium, framing her full-figure head-to-knee ` +
    `so her outfit and legs show, the roaring crowd obvious all around her. Glamorous and ` +
    `alluring, platform-safe (no nudity).`
  );
}

function buildPitchImagePrompt(countryName, primaryHex, variant, look, outfit = "") {
  const jerseyDesc = jerseyDescription(countryName);
  const styling = outfit ? ` ${outfit}` : "";
  return (
    `${look}, a passionate ${countryName} supporter, ON THE ` +
    `FOOTBALL PITCH at the 2026 World Cup at night, cheering and celebrating, having fun. ` +
    `She is ${variant.mood}. ` +
    `She wears a fitted, tight ${jerseyDesc}${styling} (with no commercial brand logos like Nike or adidas, and no sponsors) ` +
    `with a deep low-cut neckline showing her prominent, generous cleavage ` +
    `and bold décolletage (breasts fully covered, not explicit) and short shorts that ` +
    `leave her legs visible; the ${countryName} flag is painted on BOTH cheeks (one small ` +
    `${countryName} flag on each cheek). The floodlit green pitch is under her and the packed ` +
    `night stadium crowd is blurred behind her. WIDE FULL-FIGURE SHOT from across the ` +
    `stadium on a long TV broadcast telephoto lens, framing her whole body so her ` +
    `outfit and legs show, as if accidentally caught on the live match camera. ` +
    `Glamorous and alluring yet tasteful (platform-safe, no nudity), electric ` +
    `night-match atmosphere, dramatic floodlights.`
  );
}

function buildHeroImagePrompt(countryName, primaryHex, variant, look) {
  const jerseyDesc = jerseyDescription(countryName);
  return (
    `${look}, a glamorous ${countryName} fan who has just RUN DOWN FROM THE STANDS ` +
    `onto the football pitch at the 2026 World Cup and is SHOOTING the ball toward ` +
    `the goal, ${variant.mood}. She wears a fitted, tight ${jerseyDesc} (with no commercial brand logos like Nike or adidas, and no sponsors) ` +
    `with a deep low-cut plunging neckline showing her prominent cleavage, and short team-color shorts, her bare legs ` +
    `visible. She strikes the ball ONLY with her FOOT/leg (this is football, never ` +
    `the hands), the ball rocketing toward the goal and the goalkeeper ahead of her. ` +
    `AROUND HER on the floodlit green pitch are several real ${countryName} and ` +
    `opponent footballers in their kits, reacting in shock; BEHIND her the packed ` +
    `night stadium stands are full of roaring fans, flags and advertising boards. ` +
    `DYNAMIC LOW BROADCAST CAMERA ANGLE as if filmed live on the match TV feed, ` +
    `mid-action, dramatic motion blur and heroic energy. Glamorous and alluring yet ` +
    `tasteful (platform-safe, no nudity), electric match-winning atmosphere, dramatic ` +
    `floodlights.`
  );
}

function buildFanImagePrompt(scene, countryName, primaryHex, variant, look, outfit = "") {
  if (scene === "hero") return buildHeroImagePrompt(countryName, primaryHex, variant, look);
  return scene === "pitch"
    ? buildPitchImagePrompt(countryName, primaryHex, variant, look, outfit)
    : buildStandsImagePrompt(countryName, primaryHex, variant, look, outfit);
}

// Animate bg.png -> bg.mp4 (Kling, fan motion). Ken Burns fallback on failure.
async function animateFan({ dir, imgBuf, prompt, durationSec, motionStyle, logger }) {
  // COST: fan shorts under-perform, so by default they use the FREE Ken Burns
  // (ffmpeg zoom/pan) instead of paid Kling — the paid budget is reserved for
  // the cicada goal shorts. Set fanBroadcast.useKenBurns:false to put fan shorts
  // back on Kling.
  const useKenBurns = loadConfig().fanBroadcast?.useKenBurns !== false;
  if (!useKenBurns && hasFalKey()) {
    try {
      const { url, buffer } = await generateVideoBuffer(imgBuf, prompt, {
        logger,
        durationSec,
        style: motionStyle,
      });
      writeFileSync(join(dir, "bg.mp4"), buffer);
      writeFileSync(join(dir, "bgvideo.url"), url);
      logger.info(`[fan] Kling OK — bg.mp4 (${Math.round(buffer.length / 1024)} KB)`);
      return true;
    } catch (e) {
      logger.warn(`[fan] Kling failed, Ken Burns fallback: ${e?.message || e}`);
    }
  } else if (useKenBurns) {
    logger.info("[fan] useKenBurns ON — skipping paid Kling, using free Ken Burns");
  }
  const mp4 = join(dir, "bg.mp4");
  const r = kenBurnsAnimate(join(dir, "bg.png"), mp4, { logger });
  if (r.ok) {
    writeFileSync(join(dir, "bgvideo.url"), `file:///${mp4.replace(/\\/g, "/")}`);
    logger.info("[fan] Ken Burns fallback OK");
    return true;
  }
  logger.warn("[fan] no motion clip — render falls back to still");
  return false;
}

// Produce ONE broadcast fan-cutaway short for `featured` team in a given match.
//   { home, away, score, minute, group, featured, date, slug, durationSec }
// `featured` defaults to `home`. Returns { ok, dir, mp4 }.
export async function produceFanCutaway({
  home,
  away,
  score = "",
  minute = "",
  group = "",
  featured = null,
  channel = null,
  date = todayStr(),
  slug = null,
  durationSec,
  variantOffset = 0,
  scene: sceneOverride = null,
  noUpload = false,
  logger = console,
}) {
  const cfg = loadConfig();
  const H = teamInfo(home);
  const A = teamInfo(away);
  const feat = featured ? teamInfo(featured) : H;
  const accent = feat.colors[0] || "#1FA34A";
  const dir = shortDir(date, slugify(slug || `${feat.name}-fan-cutaway`));

  // Pick a DIFFERENT scene + action/mood per short so the day's fan shorts never
  // repeat (structural variety: stands crowd-cutaway vs "caught on camera" pitch).
  let scene, variant, lookOff = variantOffset;
  if (sceneOverride) {
    scene = sceneOverride;
    variant = pickVariant(feat.name, variantOffset, scene);
  } else {
    // Reserve a scene+action not yet used today → no two daily fan shorts repeat.
    const allowedScenes =
      Array.isArray(cfg.fanBroadcast?.scenes) && cfg.fanBroadcast.scenes.length
        ? cfg.fanBroadcast.scenes
        : ["stands"];
    const u = chooseUniqueVariety(feat.name, variantOffset, date, allowedScenes);
    scene = u.scene;
    variant = u.variant;
    lookOff = u.off;
  }
  // Nationality-appropriate, hash-distinct look so every team's fan differs.
  const look = buildAppearance(feat.name, lookOff);
  logger.info(`[fan] ===== ${feat.name} fan-cutaway [${scene}] (${H.code} ${score} ${A.code}) | ${variant.motion.slice(0, 40)}… =====`);
  logger.info(`[fan] look: ${look}`);

  // 1) FLUX stills. For the Ken Burns montage we generate SEVERAL images so the
  //    background CHANGES through the short. CRITICAL: every still is STILL a
  //    female fan supporter of the SAME country and SAME scene — only the
  //    pose/look/outfit varies, so the change is a different fan of that nation,
  //    NEVER an unrelated visual.
  const styleSuffix =
    scene === "hero" ? HERO_IMAGE_STYLE : scene === "pitch" ? PITCH_IMAGE_STYLE : FAN_IMAGE_STYLE;
  const useKenBurns = cfg.fanBroadcast?.useKenBurns !== false;
  const nImages = useKenBurns ? Math.max(1, cfg.fanBroadcast?.fanImages ?? 3) : 1;

  const imgPaths = [];
  let imgBuf = null; // the first still (hero/thumbnail + Kling source)
  for (let i = 0; i < nImages; i++) {
    // i=0 uses the reserved (unique-today) variant/look; extra montage frames
    // rotate to a DIFFERENT fan of the same country (related, not random).
    const vi = i === 0 ? variant : pickVariant(feat.name, lookOff + i * 3 + 1, scene);
    const looki = i === 0 ? look : buildAppearance(feat.name, lookOff + i * 5 + 2);
    const outfiti = outfitFor(feat.name, lookOff + i * 7 + 1);
    const prompt = buildFanImagePrompt(scene, feat.name, accent, vi, looki, outfiti);
    // First still = best quality (hero model, also the thumbnail); extra montage
    // frames use the cheaper default model to keep cost ~$0.04/short.
    const model = i === 0 ? cfg.images?.heroModel : cfg.images?.model || cfg.images?.heroModel;
    logger.info(`[fan] image ${i + 1}/${nImages}: ${prompt.slice(0, 70)}…`);
    let buf;
    try {
      buf = await generateImageBuffer(prompt, { logger, model, styleSuffix });
    } catch (e) {
      logger.warn(`[fan] image ${i + 1} failed (non-fatal): ${e?.message || e}`);
      continue;
    }
    // FLUX bakes Nike/crests onto kits → strip with Nano edit (non-fatal).
    if (cfg.images?.logoStrip !== false) {
      try {
        buf = await stripLogosBuffer(buf, { logger });
      } catch (e) {
        logger.warn(`[fan] logo-strip skipped (non-fatal): ${e?.message || e}`);
      }
    }
    const p = i === 0 ? join(dir, "bg.png") : join(dir, `fan-${i}.png`);
    writeFileSync(p, buf);
    imgPaths.push(p);
    if (i === 0) imgBuf = buf;
  }

  // 2) Motion → bg.mp4. Default: a $0 Ken Burns MONTAGE cycling all the fan
  //    stills (changing fans). Otherwise Kling on the first still.
  const shortSec = cfg.fanBroadcast?.shortSeconds || 8;
  let animated = false;
  if (useKenBurns && imgPaths.length >= 2) {
    const r = kenBurnsMontage(imgPaths, join(dir, "bg.mp4"), { logger, totalSec: shortSec });
    if (r.ok) {
      writeFileSync(join(dir, "bgvideo.url"), `file:///${join(dir, "bg.mp4").replace(/\\/g, "/")}`);
      logger.info(`[fan] Ken Burns montage OK — ${imgPaths.length} fans of ${feat.name}`);
      animated = true;
    } else {
      logger.warn(`[fan] montage failed (${r.error}); falling back to single motion`);
    }
  }
  if (!animated && imgBuf) {
    const motionContext =
      scene === "hero"
        ? `${feat.name} fan who ran from the stands onto the pitch and shoots the ball at the goal, players around her: ${variant.motion}`
        : scene === "pitch"
          ? `${feat.name} supporter on the football pitch at night, cheering and celebrating, having fun, reacting to the match: ${variant.motion}`
          : `${feat.name} football fan in the stadium crowd, cheering and celebrating, having fun, reacting to the match: ${variant.motion}`;
    const motionTail =
      scene === "hero" ? HERO_MOTION_TAIL : scene === "pitch" ? PITCH_MOTION_TAIL : FAN_MOTION_TAIL;
    await animateFan({
      dir,
      imgBuf,
      prompt: motionContext,
      durationSec: durationSec || cfg.fanBroadcast?.durationSec || cfg.video?.durationSec || 5,
      motionStyle: variant.motion + motionTail,
      logger,
    });
  }

  // 3) script.json (BroadcastCutaway) + words.json (no narration; music-only)
  const durationMs = (cfg.fanBroadcast?.shortSeconds || 8) * 1000;
  const script = {
    angle: "fan_cutaway",
    template: "BroadcastCutaway",
    title_working: `${feat.name} fan — ${H.code} ${score} ${A.code}`,
    narration: "",
    visual: {
      headline: "",
      subject: feat.name,
      country: feat.code,
      bigStat: score,
      bigStatLabel: "",
      accent,
    },
    cta: "",
    facts: [],
    est_seconds: Math.round(durationMs / 1000),
    broadcast: {
      channel: channel || cfg.fanBroadcast?.channel || "WC26",
      homeCode: H.code,
      awayCode: A.code,
      homeColor: H.colors[0] || "#888",
      awayColor: A.colors[0] || "#444",
      score,
      minute,
      group: group ? (/group/i.test(group) ? group : `GROUP ${group}`) : "",
      featured: feat.name.toUpperCase(),
      chrome: cfg.fanBroadcast?.chrome || "off",
      musicKey: musicKeyFor(feat.name, lookOff),
    },
  };
  logger.info(`[fan] music: ${script.broadcast.musicKey} (${feat.name})`);
  writeFileSync(join(dir, "script.json"), JSON.stringify(script, null, 2));
  writeFileSync(
    join(dir, "words.json"),
    JSON.stringify({ words: [], durationMs }, null, 2),
  );

  // 4) Render
  await renderShort({ dir, logger });
  const mp4 = join(dir, "video.mp4");

  // 5) Metadata (no Claude needed — title varies per short so uploads don't
  //    read as repeated content) + Desktop copy + YouTube upload.
  const meta = buildFanMeta({ feat, H, A, score, cfg, scene });
  writeFileSync(join(dir, "meta.json"), JSON.stringify(meta, null, 2));
  logger.info(`[fan] meta: ${meta.title}`);

  try {
    const desk = "C:\\Users\\bgook\\Desktop\\WC2026-Shorts-Uploads";
    if (!existsSync(desk)) mkdirSync(desk, { recursive: true });
    copyFileSync(mp4, join(desk, `${date}_${slugify(slug || feat.name + "-fan")}.mp4`));
  } catch (e) {
    logger.warn(`[fan] desktop copy failed (non-fatal): ${e?.message || e}`);
  }

  let upload = null;
  if (cfg.upload?.enabled && !noUpload) {
    try {
      upload = await uploadShort({ dir, logger });
    } catch (e) {
      logger.error(`[fan] upload failed (will retry via backlog): ${e?.message || e}`);
    }
  }

  logger.info(`[fan] ===== DONE -> ${mp4}${upload?.url ? ` -> ${upload.url}` : ""} =====`);
  return { ok: existsSync(mp4), dir, mp4, upload };
}

// Varied, SEO-ish titles so 3 daily fan shorts never share a title (which would
// trip YouTube's "reused content" guard). Spun from a small template pool.
function buildFanMeta({ feat, H, A, score, cfg, scene = "stands" }) {
  const templates =
    scene === "hero"
      ? [
          `I scored for ${feat.name}... and the stadium ERUPTED 🏟️⚽`,
          `POV: you score the winner for ${feat.name} 🔥`,
          `From the stands to HERO for ${feat.name} ❤️⚽`,
          `One shot. One dream. ${feat.name}'s moment 🥹`,
          `When YOU win it for ${feat.name} 😭🔥`,
          `She came off the bench and saved ${feat.name} 🦸‍♀️⚽`,
        ]
      : scene === "pitch"
      ? [
          `She walked onto the pitch for ${feat.name} 😍🏟️`,
          `${feat.name} on the pitch hits different 🔥`,
          `Caught on camera at the ${feat.name} match 👀`,
          `When ${feat.name} steals the show ⚽😍`,
          `This ${feat.name} moment broke the internet 🔥`,
          `POV: the camera finds you at the ${feat.name} game 🏟️`,
        ]
      : [
          // Curiosity / question hooks
          `Why is nobody talking about the ${feat.name} fans? 👀`,
          `Tell me you support ${feat.name} without telling me… 🏟️`,
          `Is this the loudest fanbase at the World Cup? (${feat.name}) 🔊`,
          `What's it really like in the ${feat.name} end? 🏟️`,
          // Reaction / energy
          `The ${feat.name} crowd just went CRAZY 🔥`,
          `${feat.name} fans did NOT come to sit quietly 😤`,
          `This is what ${feat.name} passion looks like ❤️`,
          `${feat.name} fans turning the stadium into a party 🎉`,
          // Story / emotional
          `She waited 4 years for this ${feat.name} moment 🥹`,
          `One ${feat.name} fan. One unforgettable night. 🌙`,
          `${feat.name} supporters living the dream ⚽`,
          // POV / classic (kept but minority)
          `POV: you're in the ${feat.name} crowd right now 🏟️`,
          `When you're a ${feat.name} fan at the World Cup 😍`,
          `${feat.name} in the stands hits different 🔥`,
        ];
  let h = 0;
  for (const ch of `${feat.name}${H.code}${A.code}${score}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const base = templates[h % templates.length];
  // SADE: no scoreline anywhere on the fan short — not even in the title.
  const title = `${base} | World Cup 2026 #Shorts`.slice(0, 100);
  const tags = Array.from(
    new Set(
      [
        feat.name.toLowerCase(),
        `${feat.name.toLowerCase()} fans`,
        "worldcupfans", "footballfans", "stadium", "matchday",
        ...(scene === "hero" ? ["fantohero", "fantasy", `${feat.name.toLowerCase()} goal`, "goal"] : []),
        ...(cfg.baseTags || []),
      ].map((t) => String(t).toLowerCase()),
    ),
  ).slice(0, 18);
  const description =
    scene === "hero"
      ? `The stadium was roaring. The pressure was on. ${feat.name} needed one goal... ` +
        `and she took her chance. One shot. One dream. One unforgettable celebration. ` +
        `Come on, ${feat.name}! ❤️⚽\n\nSubscribe for daily World Cup 2026 shorts ⚽🔥\n\n` +
        `#Shorts #WorldCup2026 #FanToHero #${feat.name.replace(/\s+/g, "")} #Football #Soccer`
      : (() => {
          const lines = [
            `${feat.name} fans bringing the noise at the 2026 World Cup. The atmosphere was electric.`,
            `Inside the ${feat.name} end at the 2026 World Cup — chills. This is why we love this game.`,
            `${feat.name} supporters never stopped singing all night. Pure World Cup 2026 energy.`,
            `Some fans travel across the world for moments like this. ${feat.name} at the 2026 World Cup. ❤️`,
          ];
          return `${lines[h % lines.length]}` +
            `\n\nSubscribe for daily World Cup 2026 shorts ⚽🔥\n\n#Shorts #WorldCup2026 #${feat.name.replace(/\s+/g, "")} #Football #Soccer`;
        })();
  return {
    title,
    description,
    tags,
    hashtags: scene === "hero"
      ? ["#Shorts", "#WorldCup2026", "#FanToHero"]
      : ["#Shorts", "#WorldCup2026", "#Football"],
  };
}

// ---------------------------------------------------------------------------
// Tick entry point: produce a fan-cutaway for a FINISHED match, pulling the real
// score from the digest. Marks `coverId` covered on success; returns status so
// the tick can retry "not_ready" next tick. featured = the marquee side.
// ---------------------------------------------------------------------------
export async function produceFanShortForMatch({
  coverId,
  home,
  away,
  group = "",
  date = todayStr(),
  variantOffset = 0,
  scene = null, // null = auto (stands/pitch variety); "hero" = fan-to-hero short
  logger = console,
}) {
  const { fetchMatchDigest } = await import("../steps/00-digest.mjs");
  const { favoredTeam } = await import("./match-importance.mjs");
  const { markCovered } = await import("./matches.mjs");

  const nrm = (s) => String(s || "").normalize("NFD").toLowerCase().replace(/[^a-z]/g, "");
  const findFinished = (dg) =>
    (dg.matches || []).find(
      (m) =>
        m &&
        ((nrm(m.home) === nrm(home) && nrm(m.away) === nrm(away)) ||
          (nrm(m.home) === nrm(away) && nrm(m.away) === nrm(home))) &&
        ((m.score && /\d/.test(m.score)) || /finish/i.test(m.status || "")),
    );

  let digest = await fetchMatchDigest({ date, logger });
  let fin = findFinished(digest);
  if (!fin || !fin.score || !/\d+\s*-\s*\d+/.test(fin.score)) {
    digest = await fetchMatchDigest({ date, logger, force: true });
    fin = findFinished(digest);
  }
  if (!fin) {
    logger.info(`[fan] ${home} v ${away} not finished/visible yet — not ready`);
    return { status: "not_ready", coverId };
  }

  // Normalize score to home-away order matching our home/away arg.
  let score = (fin.score || "").replace(/\s+/g, "");
  if (nrm(fin.home) === nrm(away) && nrm(fin.away) === nrm(home)) {
    const m = score.match(/(\d+)-(\d+)/);
    if (m) score = `${m[2]}-${m[1]}`;
  }

  const featured = favoredTeam({ home, away });
  // Cross-day rotation: shift this country's base offset by how many times it
  // has been featured before, so the same nation never repeats yesterday's
  // pose/look. Same-day uniqueness is still enforced by chooseUniqueVariety.
  const histOff = peekCountryCount(featured);
  const slugKind = scene === "hero" ? "hero" : "fan";
  const r = await produceFanCutaway({
    home,
    away,
    score,
    minute: "FT",
    group,
    featured,
    date,
    slug: `${featured.toLowerCase()}-${slugKind}-${nrm(home)}-${nrm(away)}`,
    variantOffset: variantOffset + histOff,
    scene,
    logger,
  });

  if (r.ok) {
    bumpCountryCount(featured);
    markCovered(coverId, {
      match: `${home} ${score} ${away} (fan)`,
      urls: r.upload?.url ? [r.upload.url] : [],
      date,
      shorts: 1,
    });
    return { status: "ok", coverId, short: r };
  }
  return { status: "failed", coverId };
}
