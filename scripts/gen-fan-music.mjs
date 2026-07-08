import "../src/lib/dns-fix.mjs";
import { writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync, statSync } from "node:fs";
import { join, basename, extname } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { fal } from "@fal-ai/client";
import { ROOT } from "../src/lib/config.mjs";
import { loadFalKey } from "../src/lib/secret.mjs";
import { resolveFfmpeg } from "../src/lib/ffmpeg.mjs";

// ---------------------------------------------------------------------------
// Generate the PER-COUNTRY royalty-free fan-short music. Each fan short's hype
// track changes from nation to nation so every clip carries its own musical
// identity. fal text-to-audio (stable-audio) → copyright-safe (no YouTube
// claims), 30s instrumental loops with no vocals. Tracks are written to
// remotion/src/assets/music/fan/<key>.mp3 and surfaced to the renderer through
// that folder's manifest.ts (which Short.tsx imports).
//
// The KEYS here MUST match the values of COUNTRY_MUSIC in src/lib/fan-broadcast.mjs.
//
// Usage:
//   node scripts/gen-fan-music.mjs                # generate any MISSING tracks, then rebuild manifest
//   node scripts/gen-fan-music.mjs --force        # regenerate ALL tracks
//   node scripts/gen-fan-music.mjs --only brazil  # (re)generate one key
//   node scripts/gen-fan-music.mjs --manifest     # only rebuild manifest.ts from existing mp3s (no fal calls)
//   node scripts/gen-fan-music.mjs --list         # list keys and exit
// ---------------------------------------------------------------------------

// Shared tail keeps every track a copyright-safe, vocal-free, post-match
// celebration hype loop — only the cultural flavour changes per country.
const TAIL =
  ", energetic upbeat celebratory football-stadium victory crowd vibe, joyful " +
  "and high-energy, driving danceable rhythm, uplifting and triumphant, fully " +
  "instrumental, no vocals, no lyrics, no singing, royalty-free, loopable";

const FAN_MUSIC_STYLES = {
  // --- Signature footballing nations ---
  brazil:
    "Brazilian samba batucada carnival groove, fast surdo and caixa drums, " +
    "agogô bells and tamborim, festive Rio carnival brass, sun-soaked and joyful",
  argentina:
    "Argentine terrace stadium anthem, passionate bombo legüero drum beat, " +
    "soaring strings and brass with an emotional tango-tinged bandoneón, " +
    "proud and rousing",
  mexico:
    "Mexican mariachi fiesta, bright triumphant trumpets, festive guitarrón " +
    "and vihuela, sunny ranchera celebration energy, proud and lively",
  spain:
    "Spanish flamenco fiesta, fiery flamenco guitar, rhythmic palmas hand-claps " +
    "and cajón, passionate Mediterranean brass, proud and fiery",
  italy:
    "Epic Italian operatic stadium anthem, soaring cinematic orchestra, " +
    "triumphant strings and brass, grand and dramatic notti-magiche grandeur",
  france:
    "Elegant triumphant French anthem, sweeping cinematic orchestra and bright " +
    "brass fanfare, chic modern electronic pulse, sophisticated and proud",
  portugal:
    "Uplifting Portuguese guitar anthem, melodic fado-tinged Portuguese guitar " +
    "and warm strings building to a triumphant celebration, heartfelt and proud",
  england:
    "English terrace football anthem, big stadium rock drums and electric guitar, " +
    "anthemic singalong brass, roaring coming-home crowd energy",
  germany:
    "Powerful German stadium anthem, driving four-on-the-floor techno pulse, " +
    "massive synth-brass stabs, precise euphoric high-energy build",
  netherlands:
    "Festive Dutch orange party anthem, bouncy oompah brass band and upbeat " +
    "eurodance synths, joyful beer-tent celebration groove",
  turkey:
    "Turkish celebration anthem, energetic davul drum and zurna, driving " +
    "Anatolian percussion and proud modern brass, festive folk-fusion",
  morocco:
    "North African celebration, gnawa and chaabi rhythms, bendir and darbuka " +
    "drums, festive oud melody, joyful and proud Maghreb groove",
  japan:
    "Japanese festival hype, thunderous taiko drums, energetic electronic J-pop " +
    "synths, bright melodic build, disciplined euphoric crowd energy",
  korea:
    "Korean K-pop stadium hype, punchy electronic dance beat, bright catchy " +
    "synth hooks, high-energy euphoric pop celebration",
  usa:
    "American arena hype anthem, huge stadium rock drums and electric guitar, " +
    "hip-hop trap hi-hats and booming 808s, bombastic lets-go crowd energy",
  // --- Regional styles (cover the rest of the field) ---
  latin:
    "Latin American cumbia and salsa celebration, lively brass section, congas, " +
    "timbales and güira percussion, tropical festive party groove",
  fairEuro:
    "Nordic European stadium hype anthem, big uplifting brass and drums, bright " +
    "euphoric synths, clean modern triumphant crowd energy",
  balkan:
    "Balkan brass band celebration, fast frenetic trumpets and tuba, driving " +
    "folk percussion, wild joyful Guča-festival energy",
  slavic:
    "Eastern-European folk celebration, energetic accordion and fiddle, driving " +
    "folk drums, proud uplifting Slavic stadium anthem",
  mena:
    "Middle-Eastern festive celebration, darbuka and riq percussion, oud and " +
    "qanun melody, soaring Arabic brass, proud and joyful groove",
  africa:
    "West-African afrobeat celebration, djembe and sabar drums, bright highlife " +
    "guitar and brass, joyful dancing groove, sunny and triumphant",
  eastAsia:
    "East-Asian celebration anthem, energetic taiko and ethnic percussion, " +
    "bright modern electronic synths, festive triumphant build",
  seAsia:
    "Southeast-Asian festival celebration, bright gamelan-tinged metallophones " +
    "and percussion, upbeat tropical groove, joyful and festive",
};

const MUSIC_DIR = join(ROOT, "remotion", "src", "assets", "music", "fan");
// cassetteai/music-generator: fast (~10s, not stuck in queue like stable-audio)
// instrumental text-to-music. Returns a .wav which we transcode to a small .mp3.
const MODEL = "cassetteai/music-generator";
const SECONDS = 30;

function flag(name) {
  return process.argv.includes(`--${name}`);
}
function flagVal(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : null;
}

// Rebuild manifest.ts from whatever .mp3 files currently exist in MUSIC_DIR.
function writeManifest() {
  // Collect every audio file, keyed by basename. Prefer .mp3 over .wav when both
  // exist for the same key (mp3 is the small transcoded version).
  const byKey = {};
  if (existsSync(MUSIC_DIR)) {
    for (const f of readdirSync(MUSIC_DIR)) {
      const ext = extname(f).toLowerCase();
      if (ext !== ".mp3" && ext !== ".wav") continue;
      const k = basename(f, ext);
      if (!/^[A-Za-z][A-Za-z0-9]*$/.test(k)) continue; // must be a valid JS identifier
      if (byKey[k] && byKey[k].endsWith(".mp3")) continue; // keep existing mp3 over wav
      byKey[k] = f;
    }
  }
  const files = Object.keys(byKey).sort();
  const imports = files.map((k) => `import ${k} from "./${byKey[k]}";`).join("\n");
  const entries = files.map((k) => `  ${k},`).join("\n");
  const body =
    "// AUTO-GENERATED by scripts/gen-fan-music.mjs — do not edit by hand.\n" +
    "// Maps a fan-short music style key (see COUNTRY_MUSIC in src/lib/fan-broadcast.mjs)\n" +
    "// to its bundled royalty-free track. Short.tsx falls back to the default hype\n" +
    "// track (bgmusic-hype.mp3) for any key missing here.\n" +
    (imports ? imports + "\n\n" : "\n") +
    "export const FAN_MUSIC: Record<string, string> = {\n" +
    entries +
    (entries ? "\n" : "") +
    "};\n";
  writeFileSync(join(MUSIC_DIR, "manifest.ts"), body);
  console.log(`[fan-music] manifest.ts → ${files.length} track(s): ${files.join(", ") || "(none)"}`);
}

const { ffmpeg } = resolveFfmpeg();

// Transcode the downloaded .wav buffer to a small .mp3 so the Remotion bundle
// stays light (~0.6 MB/track vs ~5 MB wav). Falls back to writing the raw .wav
// (manifest handles either) if ffmpeg isn't available.
function saveTrack(key, buf) {
  if (ffmpeg) {
    const tmp = join(tmpdir(), `fanmusic-${key}-${buf.length}.wav`);
    const out = join(MUSIC_DIR, `${key}.mp3`);
    try {
      writeFileSync(tmp, buf);
      execFileSync(ffmpeg, ["-y", "-i", tmp, "-b:a", "160k", "-ac", "2", out], {
        stdio: "ignore",
      });
      unlinkSync(tmp);
      // If a stale .wav for this key exists, drop it so the mp3 wins in the manifest.
      const staleWav = join(MUSIC_DIR, `${key}.wav`);
      if (existsSync(staleWav)) unlinkSync(staleWav);
      const kb = existsSync(out) ? Math.round(statSync(out).size / 1024) : 0;
      console.log(`[fan-music]   saved ${key}.mp3 (${kb} KB, transcoded)`);
      return true;
    } catch (e) {
      console.warn(`[fan-music]   ffmpeg transcode failed for ${key}, saving wav: ${e?.message || e}`);
    }
  }
  writeFileSync(join(MUSIC_DIR, `${key}.wav`), buf);
  console.log(`[fan-music]   saved ${key}.wav (${Math.round(buf.length / 1024)} KB, raw)`);
  return true;
}

// Per-country VARIANT modifiers. Index 0 = the base track (no modifier). Each
// later index keeps the SAME cultural flavour (the country's style prompt) but
// changes the arrangement/tempo/instrumentation so <key>2, <key>3 … are
// musically distinct tracks — that is what gives the same nation a fresh track
// each time it is featured (rotated by musicKeyFor in fan-broadcast.mjs).
const VARIANT_MODS = [
  "", // v1 (base)
  ", alternative arrangement: slower anthemic emotional build, more melodic, " +
    "prominent strings and a soaring lead line, different chord progression",
  ", alternative arrangement: faster frantic tempo, heavier driving percussion " +
    "breakdown, club-remix euphoria, punchy synth bass, different melody",
  ", alternative arrangement: stripped-back chant-and-drums groove, big call-and-" +
    "response crowd rhythm, raw terrace energy, minimal melody, different hook",
];

async function generateOne(key, prompt, extra = "") {
  const full = prompt + extra + TAIL;
  console.log(`[fan-music] ${key} → "${full.slice(0, 64)}…" (${SECONDS}s)`);
  let lastErr;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const result = await fal.subscribe(MODEL, {
        input: { prompt: full, duration: SECONDS },
      });
      const url =
        result?.data?.audio_file?.url ||
        result?.audio_file?.url ||
        result?.data?.audio?.url;
      if (!url) throw new Error(`no audio url; raw: ${JSON.stringify(result).slice(0, 200)}`);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`download HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      return saveTrack(key, buf);
    } catch (e) {
      lastErr = e;
      console.warn(`[fan-music]   ${key} attempt ${attempt} failed: ${e?.message || e}`);
    }
  }
  console.error(`[fan-music]   GIVE UP ${key}: ${lastErr?.message || lastErr}`);
  return false;
}

async function main() {
  mkdirSync(MUSIC_DIR, { recursive: true });

  if (flag("list")) {
    console.log(Object.keys(FAN_MUSIC_STYLES).join("\n"));
    return;
  }
  if (flag("manifest")) {
    writeManifest();
    return;
  }

  const key = loadFalKey();
  if (!key) throw new Error("FAL_KEY missing (secrets/fal_key.enc could not be decrypted)");
  fal.config({ credentials: key });

  const only = flagVal("only");
  const force = flag("force");
  const keys = only ? [only] : Object.keys(FAN_MUSIC_STYLES);

  // --variants N → produce N total tracks per country (base + N-1 numbered
  // variants). Default 1 = base only (unchanged behaviour). Capped to the
  // number of distinct arrangement modifiers we have.
  const variants = Math.max(
    1,
    Math.min(VARIANT_MODS.length, Number(flagVal("variants")) || 1),
  );

  let made = 0,
    skipped = 0,
    failed = 0;
  for (const k of keys) {
    const prompt = FAN_MUSIC_STYLES[k];
    if (!prompt) {
      console.warn(`[fan-music] unknown key "${k}" — skipping`);
      continue;
    }
    for (let i = 0; i < variants; i++) {
      const subKey = i === 0 ? k : `${k}${i + 1}`; // brazil, brazil2, brazil3…
      const path = join(MUSIC_DIR, `${subKey}.mp3`);
      if (existsSync(path) && !force && !only) {
        skipped++;
        continue;
      }
      const ok = await generateOne(subKey, prompt, VARIANT_MODS[i]);
      ok ? made++ : failed++;
    }
  }

  writeManifest();
  console.log(`[fan-music] DONE — generated ${made}, skipped ${skipped}, failed ${failed}`);
  if (failed) process.exitCode = 1;
}

main().catch((e) => {
  console.error("[fan-music] FATAL", e?.message || e);
  process.exit(1);
});
