import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig, Easing } from "remotion";

// Shows the template's headline block full-screen for the first beats, then
// slides it up and out so the scene imagery + karaoke captions carry the rest.
// Before this, the headline poster sat on screen for the entire video — viewers
// read everything in 1s and swiped (the channel's distribution died on it).
export const HERO_INTRO_SECONDS = 2.6;
const EXIT_SECONDS = 0.6;

export const HeroIntro: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const exitStart = HERO_INTRO_SECONDS * fps;
  const exitEnd = exitStart + EXIT_SECONDS * fps;

  if (f >= exitEnd) return null;

  const t = interpolate(f, [exitStart, exitEnd], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.in(Easing.cubic),
  });
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        opacity: 1 - t,
        transform: `translateY(${-360 * t}px)`,
      }}
    >
      {children}
    </div>
  );
};
