/**
 * KineticKeyword — a single word/phrase that SLAMS onto screen with scale-bounce,
 * glow, light-sweep, then fades. Used for impact keywords like "天可汗" / "马嵬坡" / "289年".
 */
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { cjkFontFamily } from "../cjk-font";

interface KineticKeywordProps {
  text: string;
  subtitle?: string;
  color?: string;
  glowColor?: string;
  fontSize?: number;
  slamFrames?: number;     // how many frames the slam-in takes
  holdFrames?: number;     // static hold time after slam
  slamOvershoot?: boolean; // bouncy overshoot
  /** Enable a white light-sweep that travels across the word once (or twice) after slam. */
  lightSweep?: boolean;
}

export const KineticKeyword: React.FC<KineticKeywordProps> = ({
  text,
  subtitle,
  color = "#F5E6C8",
  glowColor = "#D4A84B",
  fontSize = 140,
  slamFrames = 14,
  holdFrames = 30,
  slamOvershoot = true,
  lightSweep = false,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Slam-in spring
  const slam = spring({
    frame,
    fps,
    config: {
      damping: slamOvershoot ? 10 : 20,
      stiffness: 300,
      mass: 0.7,
    },
    durationInFrames: slamFrames,
  });
  const scale = interpolate(slam, [0, 1], [2.5, 1], {
    extrapolateRight: "clamp",
  });
  const opacity = interpolate(slam, [0, 0.3, 1], [0, 1, 1]);

  // Subtitle fades in a few frames after slam
  const subFade = spring({
    frame: Math.max(0, frame - slamFrames + 4),
    fps,
    config: { damping: 20, stiffness: 120 },
    durationInFrames: 15,
  });

  // Fade out last 12 frames
  const fadeOut = interpolate(
    frame,
    [durationInFrames - 12, durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  // Impact flash — brief white radial flash at slam moment
  const flash = interpolate(slam, [0.6, 0.95, 1], [0.8, 0.3, 0]);

  // After slam settles: letter-spacing expand 0.12→0.22em over 30 frames, then breath
  const settledFrame = Math.max(0, frame - slamFrames - 4);
  const trackingExpand = interpolate(settledFrame, [0, 30], [0.12, 0.22], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });
  const trackingBreath = settledFrame > 30
    ? Math.sin(settledFrame / (fps * 3.5)) * 0.02
    : 0;
  const letterSpacing = `${trackingExpand + trackingBreath}em`;

  // Glow radius breathing after settle
  const glowBase = settledFrame > 30 ? 40 + Math.sin(settledFrame / (fps * 3.2)) * 15 : 40;
  const glowOuter = settledFrame > 30 ? 80 + Math.sin(settledFrame / (fps * 4) + 1) * 20 : 80;

  // Light sweep(s): at +0.8s and +2.0s after slam
  const sweep1Start = slamFrames + Math.round(fps * 0.8);
  const sweep2Start = slamFrames + Math.round(fps * 2.0);
  const sweepDur = 18;
  const sweep1 = interpolate(frame, [sweep1Start, sweep1Start + sweepDur], [-120, 220], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });
  const sweep2 = interpolate(frame, [sweep2Start, sweep2Start + sweepDur], [-120, 220], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });
  const sweep1Active = frame >= sweep1Start && frame <= sweep1Start + sweepDur;
  const sweep2Active = frame >= sweep2Start && frame <= sweep2Start + sweepDur;

  return (
    <AbsoluteFill
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "column",
        opacity: fadeOut,
      }}
    >
      {/* Impact flash */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at center, rgba(255,255,255,${flash}) 0%, transparent 60%)`,
        }}
      />
      <div style={{ position: "relative" }}>
        <div
          style={{
            fontFamily: `"${cjkFontFamily}", serif`,
            fontSize,
            fontWeight: 900,
            color,
            letterSpacing,
            transform: `scale(${scale})`,
            textShadow:
              `0 0 ${glowBase}px ${glowColor}cc, 0 0 ${glowOuter}px ${glowColor}66, 0 4px 20px rgba(0,0,0,0.8), 0 0 3px ${color}`,
            lineHeight: 1,
            opacity,
            position: "relative",
          }}
        >
          {text}
          {/* Light sweep overlay */}
          {lightSweep && (sweep1Active || sweep2Active) && (
            <div style={{
              position: "absolute",
              top: "-10%",
              bottom: "-10%",
              left: `${sweep1Active ? sweep1 : sweep2}%`,
              width: "40%",
              background: "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.5) 50%, transparent 100%)",
              mixBlendMode: "screen",
              pointerEvents: "none",
              filter: "blur(6px)",
            }} />
          )}
        </div>
      </div>
      {subtitle && (
        <div
          style={{
            fontFamily: `"${cjkFontFamily}", serif`,
            fontSize: fontSize * 0.22,
            fontWeight: 500,
            color: glowColor,
            letterSpacing: "0.3em",
            marginTop: fontSize * 0.2,
            textShadow: "0 2px 8px rgba(0,0,0,0.9)",
            opacity: subFade * fadeOut,
          }}
        >
          {subtitle}
        </div>
      )}
    </AbsoluteFill>
  );
};
