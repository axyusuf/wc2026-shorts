import React from "react";
import { AbsoluteFill, Audio } from "remotion";
import bgMusic from "./assets/music/bgmusic.mp3";
import bgMusicHype from "./assets/music/bgmusic-hype.mp3";
import { FAN_MUSIC } from "./assets/music/fan/manifest";
import type { ShortProps, Script } from "./types";
import { Background } from "./components/Background";
import { ImageBackground } from "./components/ImageBackground";
import { VideoBackground } from "./components/VideoBackground";
import { SceneBackground } from "./components/SceneBackground";
import { ProgressBar, Kicker } from "./components/Chrome";
import { Captions } from "./components/Captions";
import { CTA } from "./components/CTA";
import { FanMusic } from "./components/FanMusic";
import { HeroIntro } from "./components/HeroIntro";
import { StatCard } from "./templates/StatCard";
import { PlayerStory } from "./templates/PlayerStory";
import { MatchMoment } from "./templates/MatchMoment";
import { Explainer } from "./templates/Explainer";
import { Prediction } from "./templates/Prediction";
import { TierList } from "./templates/TierList";
import { VarVerdict } from "./templates/VarVerdict";
import { LoopBait } from "./templates/LoopBait";
import { LeakedDoc } from "./templates/LeakedDoc";
import { Scoreboard } from "./templates/Scoreboard";
import { ShootoutBoard } from "./templates/ShootoutBoard";
import { BroadcastChrome } from "./components/BroadcastChrome";

const TEMPLATES: Record<string, React.FC<{ script: Script }>> = {
  StatCard,
  PlayerStory,
  MatchMoment,
  Explainer,
  Prediction,
  TierList,
  VarVerdict,
  Scoreboard,
  ShootoutBoard,
};

// Data-driven templates render their own header, so the "World Cup 2026" kicker
// pill would just crowd the top — hide it for those.
const DATA_TEMPLATES = new Set([
  "TierList",
  "VarVerdict",
  "Scoreboard",
  "ShootoutBoard",
]);

export const Short: React.FC<ShortProps> = ({ script, audioSrc, words, bgImage, bgVideo, bgScenes }) => {
  const accent = script.visual.accent || "#1FA34A";

  // Broadcast fan-cutaway: full-bleed AI clip + a fake live-TV overlay, no
  // captions/kicker/CTA. It reads as a real telecast crowd cutaway, carried by
  // music + the score bug — not narration.
  if (script.template === "BroadcastCutaway" && script.broadcast) {
    // Per-country generic music: the fan short's hype track changes from nation
    // to nation (samba for Brazil, mariachi for Mexico, taiko for Japan…). The
    // key is chosen in fan-broadcast.mjs; fall back to the default hype track for
    // any country whose dedicated track hasn't been generated yet.
    const fanMusicSrc =
      (script.broadcast.musicKey && FAN_MUSIC[script.broadcast.musicKey]) || bgMusicHype;
    return (
      <AbsoluteFill style={{ backgroundColor: "#050507" }}>
        {bgVideo ? (
          <VideoBackground src={bgVideo} accent={accent} />
        ) : bgImage ? (
          <ImageBackground src={bgImage} accent={accent} />
        ) : (
          <Background accent={accent} />
        )}
        {(script.broadcast.chrome ?? "off") !== "off" ? (
          <BroadcastChrome
            b={script.broadcast}
            accent={accent}
            mode={script.broadcast.chrome ?? "full"}
          />
        ) : null}
        <FanMusic src={fanMusicSrc} seed={script.broadcast.featured + script.broadcast.score} />
        {audioSrc ? <Audio src={audioSrc} /> : null}
      </AbsoluteFill>
    );
  }

  // Rotating background music for the graphic shorts: every short hashes its
  // own title/headline into the full track pool (46 country/regional tracks +
  // the two generic ones), so no two consecutive uploads share the same music.
  // FanMusic also varies the entry offset and fades in/out.
  const musicPool = [...Object.values(FAN_MUSIC), bgMusicHype, bgMusic];
  const musicSeed = `${script.title_working || ""}${script.visual.headline || ""}`;
  let mh = 0;
  for (const ch of musicSeed) mh = (mh * 31 + ch.charCodeAt(0)) >>> 0;
  const rotatedMusic = musicPool[mh % musicPool.length];

  // LOOP-BAIT 6s infographic: pure code-rendered graphic + hype music. No
  // narration, no captions/kicker/CTA — the short loops while the title and
  // description bait the comments (Night Owl format).
  if (script.template === "LoopBait") {
    return (
      <AbsoluteFill style={{ backgroundColor: "#050507" }}>
        <Background accent={script.visual.accent || "#1FA34A"} />
        <LoopBait script={script} />
        <FanMusic src={rotatedMusic} seed={musicSeed} />
      </AbsoluteFill>
    );
  }

  // LEAKED-DOC meme short: fake classified paper, rotating music, no chrome.
  if (script.template === "LeakedDoc") {
    return (
      <AbsoluteFill style={{ backgroundColor: "#0a0a0c" }}>
        <LeakedDoc script={script} />
        <FanMusic src={rotatedMusic} seed={musicSeed} />
      </AbsoluteFill>
    );
  }

  // CLEAN goal short: just the AI goal-recreation clip + narration voice (+ faint
  // music). NO on-screen text at all — no headline card, kicker, captions, CTA or
  // score. The clip + voice carry it. (User: "sade short üzerinde hiçbir şey yok".)
  if (script.clean) {
    return (
      <AbsoluteFill style={{ backgroundColor: "#050507" }}>
        {bgScenes && bgScenes.length ? (
          <SceneBackground scenes={bgScenes} accent={accent} />
        ) : bgVideo ? (
          <VideoBackground src={bgVideo} accent={accent} />
        ) : bgImage ? (
          <ImageBackground src={bgImage} accent={accent} />
        ) : (
          <Background accent={accent} />
        )}
        <Audio src={bgMusic} volume={0.12} />
        {audioSrc ? <Audio src={audioSrc} /> : null}
      </AbsoluteFill>
    );
  }

  const Hero = TEMPLATES[script.template] ?? StatCard;
  // Data templates ARE the content (tier rows, scoreboards) and reveal
  // progressively, so they stay up; poster templates exit after the intro so
  // the video doesn't read as a static card.
  const isPoster = !DATA_TEMPLATES.has(script.template);
  const showKicker = isPoster;
  return (
    <AbsoluteFill style={{ backgroundColor: "#050507" }}>
      {bgScenes && bgScenes.length ? (
        <SceneBackground scenes={bgScenes} accent={accent} />
      ) : bgVideo ? (
        <VideoBackground src={bgVideo} accent={accent} />
      ) : bgImage ? (
        <ImageBackground src={bgImage} accent={accent} />
      ) : (
        <Background accent={accent} />
      )}
      <ProgressBar accent={accent} />
      {showKicker ? <Kicker accent={accent} /> : null}
      {isPoster ? (
        <HeroIntro>
          <Hero script={script} />
        </HeroIntro>
      ) : (
        <Hero script={script} />
      )}
      <Captions words={words} accent={accent} lift={isPoster} />
      <CTA text={script.cta} accent={accent} />
      <Audio src={bgMusic} volume={0.12} />
      {audioSrc ? <Audio src={audioSrc} /> : null}
    </AbsoluteFill>
  );
};
