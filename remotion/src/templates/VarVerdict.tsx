import React from "react";
import { useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { DISPLAY, BODY } from "../fonts";
import { rgba, readableOn } from "../theme";
import type { Script } from "../types";

export const VarVerdict: React.FC<{ script: Script }> = ({ script }) => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const { headline, subject, bigStat, accent } = script.visual;

  // Hook / question visible from frame 0 (no slow fade on first beat).
  const titleScale = interpolate(
    spring({ frame: f, fps, config: { damping: 13, mass: 0.9 } }),
    [0, 1],
    [0.92, 1],
  );

  // Pitch diagram eases in just after the hook.
  const pitch = spring({ frame: f - 8, fps, config: { damping: 14 } });
  const pitchScale = interpolate(pitch, [0, 1], [0.85, 1]);

  // Law / explainer line (first fact) staggers in below the pitch.
  const facts = Array.isArray(script.facts) ? script.facts.filter(Boolean) : [];
  const law = (facts[0] || "").trim();
  const lawIn = spring({ frame: f - 22, fps, config: { damping: 16 } });

  // PAYOFF: verdict stamp slams in near the END (~last 25%).
  const stampStart = Math.round(durationInFrames * 0.75);
  const stamp = spring({
    frame: f - stampStart,
    fps,
    config: { damping: 11, mass: 0.7 },
  });
  const stampScale = interpolate(stamp, [0, 1], [1.6, 1]);
  const stampRot = interpolate(stamp, [0, 1], [-9, -4]);
  const stampOpacity = interpolate(stamp, [0, 0.2], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const raw = ((script.verdict || bigStat) || "").trim().toUpperCase();
  const isCorrect = raw.includes("CORRECT");
  const isWrong = raw.includes("WRONG");
  const verdictText = isCorrect ? "CORRECT" : isWrong ? "WRONG" : "VERDICT";
  const verdictColor = isCorrect ? "#1FCB5A" : isWrong ? "#E5384B" : accent;

  // Dashes for the schematic offside line.
  const dashes = Array.from({ length: 14 });

  return (
    <div
      style={{
        position: "absolute",
        top: 220,
        width: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "0 64px",
      }}
    >
      {/* VAR tag */}
      <div
        style={{
          fontFamily: BODY,
          fontWeight: 800,
          fontSize: 32,
          letterSpacing: 8,
          color: readableOn(accent),
          background: accent,
          padding: "8px 26px",
          borderRadius: 100,
          marginBottom: 26,
          textTransform: "uppercase",
        }}
      >
        VAR
      </div>

      {/* The disputed call as a QUESTION */}
      <div
        style={{
          width: "100%",
          maxWidth: 940,
          background: "rgba(10,10,14,0.62)",
          borderRadius: 26,
          padding: "30px 36px",
          transform: `scale(${titleScale})`,
        }}
      >
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 70,
            color: "#fff",
            textAlign: "center",
            lineHeight: 0.98,
            textTransform: "uppercase",
          }}
        >
          {headline || subject || "WAS IT A FOUL?"}
        </div>
      </div>

      {/* Top-down schematic pitch */}
      <div
        style={{
          position: "relative",
          width: 900,
          height: 480,
          marginTop: 36,
          borderRadius: 28,
          background: "linear-gradient(160deg, #1E7A3C, #145C2C)",
          border: "6px solid rgba(255,255,255,0.85)",
          boxShadow: "0 0 60px rgba(0,0,0,0.45)",
          transform: `scale(${pitchScale})`,
          opacity: pitch,
          overflow: "hidden",
        }}
      >
        {/* mowing stripes */}
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={`stripe-${i}`}
            style={{
              position: "absolute",
              top: (480 / 6) * i,
              left: 0,
              width: "100%",
              height: 480 / 6,
              background: i % 2 === 0 ? "rgba(255,255,255,0.05)" : "transparent",
            }}
          />
        ))}

        {/* center line */}
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: 0,
            width: "100%",
            height: 4,
            background: "rgba(255,255,255,0.85)",
            transform: "translateY(-50%)",
          }}
        />
        {/* center circle */}
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            width: 150,
            height: 150,
            borderRadius: "50%",
            border: "4px solid rgba(255,255,255,0.85)",
            transform: "translate(-50%, -50%)",
          }}
        />
        {/* center spot */}
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            width: 12,
            height: 12,
            borderRadius: "50%",
            background: "rgba(255,255,255,0.9)",
            transform: "translate(-50%, -50%)",
          }}
        />

        {/* horizontal dashed offside line */}
        <div
          style={{
            position: "absolute",
            top: "32%",
            left: 30,
            right: 30,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          {dashes.map((_, i) => (
            <div
              key={`dash-${i}`}
              style={{
                width: 30,
                height: 6,
                borderRadius: 4,
                background: verdictColor,
                opacity: 0.95,
              }}
            />
          ))}
        </div>

        {/* two stylized players (no faces) */}
        <div
          style={{
            position: "absolute",
            top: "32%",
            left: "30%",
            width: 30,
            height: 30,
            borderRadius: "50%",
            background: "#fff",
            border: `4px solid ${accent}`,
            transform: "translate(-50%, -50%)",
            boxShadow: "0 0 20px rgba(0,0,0,0.4)",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: "40%",
            left: "66%",
            width: 30,
            height: 30,
            borderRadius: "50%",
            background: verdictColor,
            border: "4px solid #fff",
            transform: "translate(-50%, -50%)",
            boxShadow: "0 0 20px rgba(0,0,0,0.4)",
          }}
        />

        {/* THE STAMP — payoff, slams in near the end */}
        {stamp > 0 ? (
          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: `translate(-50%, -50%) scale(${stampScale}) rotate(${stampRot}deg)`,
              opacity: stampOpacity,
              fontFamily: DISPLAY,
              fontSize: 120,
              color: verdictColor,
              textTransform: "uppercase",
              letterSpacing: 4,
              padding: "14px 40px",
              border: `10px solid ${verdictColor}`,
              borderRadius: 18,
              background: rgba("#0A0A0E", 0.7),
              textShadow: `0 0 40px ${verdictColor}`,
              whiteSpace: "nowrap",
            }}
          >
            {verdictText}
          </div>
        ) : null}
      </div>

      {/* Law / explainer line panel */}
      {law ? (
        <div
          style={{
            width: "100%",
            maxWidth: 900,
            background: "rgba(10,10,14,0.62)",
            borderLeft: `8px solid ${accent}`,
            borderRadius: 18,
            padding: "22px 30px",
            marginTop: 30,
            opacity: lawIn,
            transform: `translateY(${interpolate(lawIn, [0, 1], [24, 0])}px)`,
          }}
        >
          <div
            style={{
              fontFamily: BODY,
              fontWeight: 800,
              fontSize: 26,
              letterSpacing: 4,
              color: accent,
              textTransform: "uppercase",
              marginBottom: 10,
            }}
          >
            The Law
          </div>
          <div
            style={{
              fontFamily: BODY,
              fontWeight: 700,
              fontSize: 38,
              color: "#fff",
              lineHeight: 1.1,
            }}
          >
            {law}
          </div>
        </div>
      ) : null}
    </div>
  );
};
