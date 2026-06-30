/**
 * CJKChapterCard — Songti/NotoSerifSC chapter label for Chinese historical content.
 *
 * Renders a small red-cinnabar accent bar with a Chinese title + subtitle.
 * Designed to appear briefly at the start of each narrative act over footage,
 * evoking CCTV documentary / 《河西走廊》 titling.
 */
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

// Noto Serif SC is loaded via @remotion/google-fonts in Explainer.tsx and
// the fontFamily string is exported as `cjkFontFamily`. We import it here
// via a sibling module to avoid double-loading.
import { cjkFontFamily } from "../cjk-font";

interface CJKChapterCardProps {
  title: string;
  subtitle?: string;
  /** Position on screen: "top-left" (default) or "center" */
  position?: "top-left" | "center" | "bottom-left";
  /** Cinnabar red #C1292E is the traditional 印章 seal color */
  accentColor?: string;
  textColor?: string;
  /** When true, subtitle is rendered as smaller secondary text below title;
   *  when false, subtitle is ignored. */
}

export const CJKChapterCard: React.FC<CJKChapterCardProps> = ({
  title,
  subtitle,
  position = "top-left",
  accentColor = "#C1292E",
  textColor = "#F5E6C8",
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Slide-in spring for the whole card
  const slideIn = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 90, mass: 0.8 },
    durationInFrames: 25,
  });
  const translateX = interpolate(slideIn, [0, 1], [-80, 0]);
  const opacityIn = interpolate(slideIn, [0, 1], [0, 1]);

  // Accent bar grows horizontally after card enters
  const barDelay = 8;
  const barGrow = spring({
    frame: Math.max(0, frame - barDelay),
    fps,
    config: { damping: 20, stiffness: 120 },
    durationInFrames: 18,
  });
  const barWidth = interpolate(barGrow, [0, 1], [0, 72]);

  // Fade out in the last 15 frames of the overlay
  const fadeOut = interpolate(
    frame,
    [durationInFrames - 15, durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  const opacity = opacityIn * fadeOut;

  // Positioning
  let posStyle: React.CSSProperties = { top: 80, left: 80, alignItems: "flex-start" };
  if (position === "center") {
    posStyle = {
      top: 0, left: 0, right: 0, bottom: 0,
      alignItems: "center", justifyContent: "center",
    };
  } else if (position === "bottom-left") {
    posStyle = { bottom: 120, left: 80, alignItems: "flex-start" };
  }

  const titleSize = position === "center" ? 64 : 42;
  const subSize = position === "center" ? 26 : 20;

  return (
    <AbsoluteFill
      style={{
        ...posStyle,
        display: "flex",
        flexDirection: "column",
        transform: `translateX(${translateX}px)`,
        opacity,
        fontFamily: `${cjkFontFamily}, "Songti SC", "Noto Serif SC", serif`,
        textShadow: "0 2px 12px rgba(0,0,0,0.7)",
      }}
    >
      <div
        style={{
          width: barWidth,
          height: 4,
          background: accentColor,
          marginBottom: 14,
          borderRadius: 2,
          boxShadow: `0 0 12px ${accentColor}80`,
        }}
      />
      <div
        style={{
          fontSize: titleSize,
          fontWeight: 700,
          color: textColor,
          letterSpacing: position === "center" ? "0.2em" : "0.1em",
          lineHeight: 1.3,
          marginBottom: subtitle ? 8 : 0,
        }}
      >
        {title}
      </div>
      {subtitle ? (
        <div
          style={{
            fontSize: subSize,
            fontWeight: 500,
            color: accentColor,
            letterSpacing: position === "center" ? "0.3em" : "0.15em",
            opacity: 0.95,
            textShadow: "0 2px 8px rgba(0,0,0,0.9)",
          }}
        >
          {subtitle}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
