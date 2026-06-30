/**
 * CountUpNumber — animates a number from start to end over a duration, settling on end.
 *
 * Positioning uses absolute coordinates (not AbsoluteFill) so it never stretches to
 * full screen and never pushes content to the wrong edge.
 */
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { cjkFontFamily } from "../cjk-font";

interface CountUpNumberProps {
  start: number;
  end: number;
  suffix?: string;
  prefix?: string;
  label?: string;
  endLabel?: string;
  countDurationFrames?: number;
  accentColor?: string;
  numberFontSize?: number;
  labelFontSize?: number;
  /** "bottom-right" (default) — good for stat reveals in the lower-right safe area
   *  "bottom-left" — e.g. chapter stats on opposite side of chapter card
   *  "center" — centered dramatic reveal
   *  "top-right" — avoid; reserved for future, clips into vignette
   */
  position?: "bottom-right" | "bottom-left" | "center" | "top-right";
}

export const CountUpNumber: React.FC<CountUpNumberProps> = ({
  start,
  end,
  suffix = "",
  prefix = "",
  label,
  endLabel,
  countDurationFrames = 60,
  accentColor = "#D4A84B",
  numberFontSize = 80,
  labelFontSize = 22,
  position = "bottom-right",
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const enter = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 100, mass: 0.9 },
    durationInFrames: 22,
  });
  const enterScale = interpolate(enter, [0, 1], [0.7, 1]);
  const enterOpacity = enter;

  const countProgress = interpolate(
    frame,
    [10, 10 + countDurationFrames],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  const eased = 1 - Math.pow(1 - countProgress, 3);
  const current = Math.round(start + (end - start) * eased);
  const currentStr = String(current);
  const countDone = frame >= 10 + countDurationFrames;

  const endLabelDelay = 10 + countDurationFrames + 5;
  const endLabelFade = spring({
    frame: Math.max(0, frame - endLabelDelay),
    fps,
    config: { damping: 20, stiffness: 80 },
    durationInFrames: 25,
  });

  const fadeOut = interpolate(
    frame,
    [durationInFrames - 12, durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  // Safe positioning — at 1080p, keep at least 140px from any edge so the vignette/film
  // overlay doesn't clip the text, and stay clear of CJKChapterCard (top-left, ~200px tall)
  // and the subtitle pill (bottom-center, ~120px tall).
  const posStyle: React.CSSProperties = (() => {
    switch (position) {
      case "center":
        return {
          top: 0, left: 0, right: 0, bottom: 0,
          alignItems: "center", justifyContent: "center",
        };
      case "bottom-left":
        return {
          left: 96, bottom: 180, right: "auto", top: "auto",
          alignItems: "flex-start", justifyContent: "flex-end",
          textAlign: "left",
        };
      case "top-right":
        return {
          right: 96, top: 160, left: "auto", bottom: "auto",
          alignItems: "flex-end", justifyContent: "flex-start",
        };
      case "bottom-right":
      default:
        return {
          right: 96, bottom: 180, left: "auto", top: "auto",
          alignItems: "flex-end", justifyContent: "flex-end",
        };
    }
  })();

  const isCenter = position === "center";

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          ...posStyle,
          display: "flex",
          flexDirection: "column",
          opacity: enterOpacity * fadeOut,
          transform: `scale(${enterScale})`,
          transformOrigin: isCenter ? "center" : "right bottom",
          fontFamily: `"${cjkFontFamily}", "Songti SC", serif`,
          textShadow: "0 2px 12px rgba(0,0,0,0.8), 0 0 24px rgba(0,0,0,0.4)",
          textAlign: posStyle.textAlign || "right",
        }}
      >
        {label ? (
          <div style={{
            fontSize: labelFontSize,
            color: "#F5E6C8",
            opacity: 0.85,
            letterSpacing: "0.25em",
            marginBottom: 10,
            fontWeight: 500,
          }}>
            {label}
          </div>
        ) : null}
        <div style={{
          fontSize: numberFontSize,
          fontWeight: 900,
          color: accentColor,
          lineHeight: 1,
          letterSpacing: "0.05em",
        }}>
          {prefix}
          {currentStr}
          {suffix}
        </div>
        {endLabel && countDone ? (
          <div style={{
            fontSize: labelFontSize,
            color: endLabel.includes("消失") || endLabel.includes("蒸发") ? "#C1292E" : "#F5E6C8",
            letterSpacing: "0.3em",
            marginTop: 14,
            opacity: endLabelFade,
            fontWeight: 600,
            textShadow: "0 2px 8px rgba(0,0,0,0.9)",
          }}>
            {endLabel}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
