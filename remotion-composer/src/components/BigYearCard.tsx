/**
 * BigYearCard — huge year numeral (e.g. "618" / "907") that fills the screen over dimmed footage.
 *
 * Used at the bookends of a historical piece. Animates:
 *  - Scale-up spring entrance
 *  - Top/bottom accent bars grow from center
 *  - Continuous scale + glow breath after settle
 *  - Subtitle Y drift
 *  - Subtitle fade-in 12 frames after numeral lands
 *  - Fade out in last 15 frames
 */
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { cjkFontFamily } from "../cjk-font";

interface BigYearCardProps {
  year: string;           // e.g. "618", "907", "七五五年" — any string
  subtitle?: string;      // e.g. "唐朝建立", "大唐谢幕"
  accentColor?: string;
  dimOverlay?: number;    // 0-1 dark overlay on background footage
  yearFontSize?: number;
  /** Show top/bottom accent bars growing from center (default true for dark-gold). */
  accentBars?: boolean;
}

export const BigYearCard: React.FC<BigYearCardProps> = ({
  year,
  subtitle,
  accentColor = "#D4A84B",
  dimOverlay = 0.55,
  yearFontSize = 320,
  accentBars = true,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Entrance: spring from 0.7 scale to 1.0
  const enter = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 80, mass: 1.2 },
    durationInFrames: 35,
  });
  const settled = frame > 40;
  const breathScale = settled ? 1 + Math.sin(frame / (fps * 4.2)) * 0.008 : 1;
  const scale = interpolate(enter, [0, 1], [0.7, 1]) * breathScale;
  const opacity = enter;

  // Glow breath after settle
  const glowR1 = settled ? 40 + Math.sin(frame / (fps * 3.6)) * 20 : 40;
  const glowR2 = settled ? 80 + Math.sin(frame / (fps * 4.5) + 0.8) * 20 : 80;

  // Accent bar grow
  const barW = accentBars
    ? interpolate(spring({ frame: frame - 10, fps, config: { damping: 16 } }), [0, 1], [0, 420], { extrapolateRight: "clamp" })
    : 0;

  // Subtitle fades in after numeral lands
  const subDelay = 12;
  const subFade = spring({
    frame: Math.max(0, frame - subDelay),
    fps,
    config: { damping: 20, stiffness: 100 },
    durationInFrames: 20,
  });
  const subOpacity = subFade;
  const subY = settled ? Math.sin(frame / (fps * 5.5)) * 3 : 0;

  // Fade out last 15 frames
  const fadeOut = interpolate(
    frame,
    [durationInFrames - 15, durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <AbsoluteFill
      style={{
        background: `rgba(0,0,0,${dimOverlay})`,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        opacity: opacity * fadeOut,
      }}
    >
      {/* Top accent bar */}
      {accentBars && (
        <div style={{
          position: "absolute",
          top: "28%",
          left: "50%",
          width: barW,
          height: 2,
          marginLeft: -barW / 2,
          background: accentColor,
          boxShadow: `0 0 10px ${accentColor}`,
          opacity: spring({ frame: frame - 8, fps, config: { damping: 20 } }),
        }} />
      )}

      <div
        style={{
          fontFamily: `"${cjkFontFamily}", "Songti SC", "Noto Serif SC", serif`,
          fontSize: yearFontSize,
          fontWeight: 700,
          color: accentColor,
          letterSpacing: "0.08em",
          textShadow: `0 4px ${glowR1}px ${accentColor}60, 0 0 ${glowR2}px ${accentColor}30`,
          transform: `scale(${scale})`,
          lineHeight: 1,
        }}
      >
        {year}
      </div>

      {/* Bottom accent bar */}
      {accentBars && (
        <div style={{
          position: "absolute",
          bottom: "28%",
          left: "50%",
          width: barW,
          height: 2,
          marginLeft: -barW / 2,
          background: accentColor,
          boxShadow: `0 0 10px ${accentColor}`,
          opacity: spring({ frame: frame - 14, fps, config: { damping: 20 } }),
        }} />
      )}

      {subtitle ? (
        <div
          style={{
            fontFamily: `"${cjkFontFamily}", "Songti SC", serif`,
            fontSize: 36,
            color: "#F5E6C8",
            letterSpacing: "0.15em",
            opacity: subOpacity,
            textShadow: "0 2px 12px rgba(0,0,0,0.8)",
            transform: `translateY(${subY}px)`,
            marginTop: 28,
          }}
        >
          {subtitle}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
