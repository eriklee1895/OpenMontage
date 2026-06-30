/**
 * PoemQuotation — vertical Chinese poem text that fades in line by line,
 * styled like classical 书法 (brush calligraphy) on aged 宣纸 paper.
 *
 * Optional ambient motion (off by default for other themes; enable for
 * the NIO coda scene s16):
 *  - paperDrift: ±6px/±3px/±0.4deg float on a slow triple-sine
 *  - inkBreath: per-character opacity 0.92+sin*0.08 "wet ink" breath
 *  - candleFlicker: vignette uses three incommensurate sines simulating candlelight
 */
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { cjkFontFamily } from "../cjk-font";

interface PoemQuotationProps {
  /** Lines of poetry, read top-to-bottom, right-to-left per classical convention */
  lines: string[];
  attribution?: string;  // e.g. "杜甫《忆昔》"
  paperColor?: string;   // default aged paper
  inkColor?: string;     // default black ink
  accentColor?: string;  // seal color
  sealText?: string;     // small red seal text at bottom
  fontSize?: number;
  /** Seconds between each line appearing */
  lineStaggerFrames?: number;
  paperDrift?: boolean;
  inkBreath?: boolean;
  candleFlicker?: boolean;
}

export const PoemQuotation: React.FC<PoemQuotationProps> = ({
  lines,
  attribution,
  paperColor = "#F5E6C8",
  inkColor = "#1A1410",
  accentColor = "#C1292E",
  sealText = "唐",
  fontSize = 46,
  lineStaggerFrames = 10,
  paperDrift = false,
  inkBreath = false,
  candleFlicker = false,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Paper slides in from right with spring
  const slideIn = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 70, mass: 1 },
    durationInFrames: 24,
  });
  const translateX = interpolate(slideIn, [0, 1], [120, 0]);
  const paperOpacity = interpolate(slideIn, [0, 0.3], [0, 0.96]);

  // Paper drift float
  const driftX = paperDrift ? Math.sin(frame / (fps * 7.3)) * 6 : 0;
  const driftY = paperDrift ? Math.sin(frame / (fps * 5.1) + 1.2) * 3 : 0;
  const driftR = paperDrift ? Math.sin(frame / (fps * 9.6) + 2.4) * 0.4 : 0;

  // Fade out last 15 frames
  const fadeOut = interpolate(
    frame,
    [durationInFrames - 15, durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  // Candle flicker vignette (triple-sine)
  const vignetteOp = candleFlicker
    ? 0.55 + Math.sin(frame / (fps * 4.1)) * 0.06 + Math.sin(frame / (fps * 2.7) + 1.7) * 0.03 + Math.sin(frame / (fps * 6.3) + 3.1) * 0.02
    : 0.55;

  // Seal wobble
  const sealRot = -3 + (paperDrift ? Math.sin(frame / (fps * 3.2)) * 0.8 : 0);

  // Vertical lines — classical Chinese reads right-to-left
  const columns = [...lines].reverse();

  return (
    <AbsoluteFill
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* Dark dim on background footage (with optional candle flicker) */}
      <AbsoluteFill style={{
        background: `radial-gradient(ellipse at center, transparent 30%, rgba(0,0,0,${vignetteOp}) 100%)`,
      }} />
      <AbsoluteFill style={{ background: `rgba(0,0,0,${0.55 - (candleFlicker ? 0.1 : 0)})` }} />

      {/* Aged paper scroll */}
      <div
        style={{
          transform: `translateX(${translateX + driftX}px) translateY(${driftY}px) rotate(${driftR}deg)`,
          opacity: paperOpacity * fadeOut,
          background: `
            linear-gradient(180deg, ${paperColor} 0%, #EDDFB8 50%, ${paperColor} 100%)`,
          padding: "48px 56px 56px 56px",
          boxShadow:
            "0 20px 80px rgba(0,0,0,0.6), inset 0 0 60px rgba(139,90,43,0.18)",
          borderLeft: `3px solid ${accentColor}60`,
          borderRight: `3px solid ${accentColor}60`,
          position: "relative",
          display: "flex",
          flexDirection: "row-reverse",  // right-to-left columns
          gap: 36,
          alignItems: "flex-start",
        }}
      >
        {/* Paper fiber texture via subtle noise */}
        <div
          style={{
            position: "absolute", inset: 0, pointerEvents: "none",
            opacity: 0.06, mixBlendMode: "multiply",
            backgroundImage:
              "radial-gradient(circle at 30% 40%, #8B4513 0.5px, transparent 0.5px), radial-gradient(circle at 70% 60%, #8B4513 0.5px, transparent 0.5px)",
            backgroundSize: "4px 4px, 5px 5px",
          }}
        />

        {columns.map((line, ci) => {
          const delay = ci * lineStaggerFrames;
          const lineSpring = spring({
            frame: Math.max(0, frame - delay - 12),
            fps,
            config: { damping: 22, stiffness: 150 },
            durationInFrames: 20,
          });
          const lineOpacity = lineSpring;
          const brushIn = interpolate(lineSpring, [0, 1], [8, 0]);
          // Ink breath: per-character subtle opacity oscillation
          const inkOp = inkBreath ? (0.92 + Math.sin(frame / (fps * 2.8) + ci) * 0.08) : 1;
          return (
            <div
              key={ci}
              style={{
                fontFamily: `"${cjkFontFamily}", "STKaiti", "KaiTi", serif`,
                fontSize,
                fontWeight: 700,
                color: inkColor,
                writingMode: "vertical-rl",
                textOrientation: "upright",
                letterSpacing: "0.15em",
                lineHeight: 1.3,
                opacity: lineOpacity * inkOp,
                transform: `translateY(${brushIn}px)`,
                textShadow: "0 1px 0 rgba(0,0,0,0.1)",
              }}
            >
              {line}
            </div>
          );
        })}

        {/* Attribution in small script on leftmost column */}
        {attribution && (
          <div
            style={{
              fontFamily: `"${cjkFontFamily}", "STKaiti", serif`,
              fontSize: fontSize * 0.4,
              fontWeight: 500,
              color: inkColor,
              writingMode: "vertical-rl",
              opacity: interpolate(
                frame,
                [lines.length * lineStaggerFrames + 12, lines.length * lineStaggerFrames + 30],
                [0, 0.8],
                { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
              ) * fadeOut,
              marginTop: fontSize * 2,
              letterSpacing: "0.2em",
            }}
          >
            {attribution}
          </div>
        )}

        {/* Red cinnabar seal */}
        <div
          style={{
            position: "absolute",
            bottom: 44,
            left: 44,
            width: fontSize,
            height: fontSize,
            background: accentColor,
            color: "#F5E6C8",
            fontFamily: `"${cjkFontFamily}", serif`,
            fontSize: fontSize * 0.6,
            fontWeight: 900,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: interpolate(
              frame,
              [lines.length * lineStaggerFrames + 20, lines.length * lineStaggerFrames + 35],
              [0, 0.9],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
            ) * fadeOut,
            boxShadow: `inset 0 0 0 2px ${accentColor}`,
            borderRadius: 2,
            transform: `rotate(${sealRot}deg)`,
            letterSpacing: 0,
            lineHeight: 1,
          }}
        >
          {sealText}
        </div>
      </div>
    </AbsoluteFill>
  );
};
