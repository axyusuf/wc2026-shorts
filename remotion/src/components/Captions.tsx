import React, { useMemo } from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { DISPLAY } from "../fonts";
import { HERO_INTRO_SECONDS } from "./HeroIntro";
import type { WordTiming } from "../types";

type Page = { startMs: number; showUntil: number; words: WordTiming[] };

function buildPages(words: WordTiming[]): Page[] {
  const MAX_WORDS = 3;
  const MAX_GAP = 380;
  const MAX_PAGE_MS = 1500;
  const pages: Page[] = [];
  let cur: WordTiming[] = [];
  const flush = () => {
    if (cur.length)
      pages.push({
        startMs: cur[0].startMs,
        showUntil: cur[cur.length - 1].endMs,
        words: cur,
      });
    cur = [];
  };
  for (const w of words) {
    if (!cur.length) {
      cur = [w];
      continue;
    }
    const prev = cur[cur.length - 1];
    const gap = w.startMs - prev.endMs;
    const dur = w.endMs - cur[0].startMs;
    if (cur.length >= MAX_WORDS || gap > MAX_GAP || dur > MAX_PAGE_MS) {
      flush();
      cur = [w];
    } else {
      cur.push(w);
    }
  }
  flush();
  // Keep a page on screen until the next one starts (no flicker between words).
  for (let i = 0; i < pages.length; i++) {
    pages[i].showUntil =
      i < pages.length - 1
        ? pages[i + 1].startMs
        : pages[i].words[pages[i].words.length - 1].endMs + 700;
  }
  return pages;
}

export const Captions: React.FC<{
  words: WordTiming[];
  accent: string;
  lift?: boolean;
}> = ({ words, accent, lift = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ms = (frame / fps) * 1000;
  const pages = useMemo(() => buildPages(words || []), [words]);
  const page = pages.find((p) => ms >= p.startMs && ms < p.showUntil) ?? null;
  // Once the headline poster exits (HeroIntro), the captions are the video's
  // main element — ride up toward center and grow.
  const exitStart = HERO_INTRO_SECONDS * fps;
  const t = lift
    ? interpolate(frame, [exitStart, exitStart + 0.6 * fps], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 0;
  const fontSize = 76 + 16 * t;
  if (!page) return null;
  return (
    <div
      style={{
        position: "absolute",
        top: 1140 - 280 * t,
        height: 340,
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "0 80px",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "16px 18px",
          justifyContent: "center",
        }}
      >
        {page.words.map((w, i) => {
          const active = ms >= w.startMs && ms < w.endMs;
          return (
            <span
              key={i}
              style={{
                fontFamily: DISPLAY,
                fontWeight: 900,
                fontSize,
                lineHeight: 1.05,
                textTransform: "uppercase",
                color: active ? "#0B0B0F" : "#FFFFFF",
                background: active ? accent : "transparent",
                padding: active ? "4px 18px" : "4px 0",
                borderRadius: 14,
                textShadow: active ? "none" : "0 4px 18px rgba(0,0,0,0.65)",
                transform: active ? "scale(1.05)" : "scale(1)",
              }}
            >
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};
