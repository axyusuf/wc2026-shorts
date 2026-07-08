export type WordTiming = { text: string; startMs: number; endMs: number };

export type Visual = {
  headline: string;
  subject: string;
  country: string;
  bigStat: string;
  bigStatLabel: string;
  accent: string;
};

// Fake-but-consistent live-broadcast graphics for the BroadcastCutaway template
// (AI fan crowd-cutaway short). All text is code-rendered so the score is always
// correct + legible — never drawn into the AI image.
export type Broadcast = {
  channel: string; // top-right bug text, e.g. "WC26"
  homeCode: string; // 3-letter, e.g. "ARG"
  awayCode: string; // 3-letter, e.g. "ALG"
  homeColor: string; // hex swatch for home
  awayColor: string; // hex swatch for away
  score: string; // "2-0"
  minute: string; // "72'" or "FT"
  group: string; // "GROUP J"
  featured: string; // big bottom label — the country whose fan is shown, e.g. "ARGENTINA"
  chrome?: "off" | "minimal" | "full"; // how much overlay to draw (default "off" = clean)
  musicKey?: string; // per-country fan-music style key (see COUNTRY_MUSIC in fan-broadcast.mjs); falls back to the default hype track
};

export type Script = {
  angle: string;
  template: string;
  title_working: string;
  narration: string;
  visual: Visual;
  cta: string;
  facts?: string[];
  est_seconds?: number;
  image_prompt?: string;
  rows?: { label: string; tag: string; note: string }[];
  verdict?: string;
  scenes?: { cue: string; image_prompt: string }[];
  broadcast?: Broadcast;
  clean?: boolean; // render with NO on-screen text (no headline/kicker/captions/CTA) — just the clip + audio
};

export type ShortProps = {
  script: Script;
  audioSrc: string; // data: URL or http(s) URL; empty string in Studio preview
  words: WordTiming[];
  durationMs: number;
  tailMs?: number;
  bgImage?: string; // data: URL of the AI background; gradient fallback if empty
  bgVideo?: string; // URL of the AI motion clip; takes priority over bgImage
  bgScenes?: { src: string; fromMs: number; toMs: number }[]; // multi-scene; wins over all
};
