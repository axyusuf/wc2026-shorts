import React from "react";
import { Audio, interpolate, useVideoConfig } from "remotion";

// Music for the music-only broadcast fan-cutaway. Fixes the "sounds bad" issues:
//  - the source track is 4+ min, so playing from 0s lands on its soft intro;
//    we skip into an energetic section (varied per short via the seed)
//  - no abrupt hard cut at the 8s end → quick fade-in + a proper fade-out
//  - a full, present level since there is no narration to share the mix with
export const FanMusic: React.FC<{ src: string; seed?: string }> = ({
  src,
  seed = "",
}) => {
  const { fps, durationInFrames } = useVideoConfig();

  // Deterministic but varied entry point so every short isn't the same loop.
  // The hype track is ~30s, the short ~8s, so keep the offset small (0–9s) to
  // stay well inside the track and never run past its end into silence.
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const startSec = h % 10;

  const fadeIn = Math.max(1, Math.round(fps * 0.5));
  const fadeOut = Math.max(1, Math.round(fps * 1.2));
  const peak = 0.85;

  return (
    <Audio
      src={src}
      startFrom={Math.round(startSec * fps)}
      volume={(f) =>
        interpolate(
          f,
          [0, fadeIn, Math.max(fadeIn + 1, durationInFrames - fadeOut), durationInFrames],
          [0, peak, peak, 0],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
        )
      }
    />
  );
};
