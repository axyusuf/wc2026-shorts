import type { ShortProps } from "./types";

// Sample props for Remotion Studio preview (`npm run studio`). Real renders get
// props from the pipeline. audioSrc is empty here so the preview is silent.
export const defaultProps: ShortProps = {
  script: {
    angle: "stat_shocker",
    template: "StatCard",
    title_working: "Just Fontaine's 13 Goals",
    narration:
      "Thirteen goals. One tournament. Nobody has come close in 68 years.",
    visual: {
      headline: "ONE TOURNAMENT, 13 GOALS",
      subject: "Just Fontaine",
      country: "FRA",
      bigStat: "13",
      bigStatLabel: "GOALS ONE CUP",
      accent: "#002395",
    },
    cta: "Follow for more insane World Cup records",
    facts: [],
    est_seconds: 12,
  },
  audioSrc: "",
  durationMs: 6000,
  tailMs: 600,
  words: [
    { text: "Thirteen", startMs: 100, endMs: 600 },
    { text: "goals.", startMs: 650, endMs: 1100 },
    { text: "One", startMs: 1300, endMs: 1500 },
    { text: "tournament.", startMs: 1520, endMs: 2100 },
    { text: "Nobody", startMs: 2400, endMs: 2800 },
    { text: "has", startMs: 2820, endMs: 2980 },
    { text: "come", startMs: 3000, endMs: 3250 },
    { text: "close", startMs: 3270, endMs: 3650 },
    { text: "in", startMs: 3670, endMs: 3780 },
    { text: "68", startMs: 3800, endMs: 4300 },
    { text: "years.", startMs: 4320, endMs: 4900 },
  ],
};
