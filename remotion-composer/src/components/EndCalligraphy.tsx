/**
 * EndCalligraphy — animated brush writing of a Chinese character (e.g. "唐") at the end.
 * Uses a mask that reveals the character stroke-by-stroke via animated clipPath.
 * For MVP we approximate by revealing via a sweeping circular mask (simulates brush writing).
 */
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { cjkFontFamily } from "../cjk-font";

interface EndCalligraphyProps {
  character?: string;  // default "唐"
  subtitle?: string;   // e.g. "公元六一八 — 九〇七"
  color?: string;
  accentColor?: string;
}

export const EndCalligraphy: React.FC<EndCalligraphyProps> = ({
  character = "唐",
  subtitle,
  color = "#1A1410",
  accentColor = "#C1292E",
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Paper/scroll background fade-in
  const paperFade = spring({ frame, fps, config: { damping: 20, stiffness: 60 }, durationInFrames: 30 });

  // Character reveal — simulate brush writing with a wipe that grows from top-left
  // over ~60 frames (2.5s), with slight randomness
  const writeDuration = Math.min(70, durationInFrames - 40);
  const writeProgress = interpolate(frame, [20, 20 + writeDuration], [0, 1], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
    easing: (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
  });
  // Clip path: two diagonally-expanding ellipses simulating broad brush
  const cx = 50, cy = 35; // start point (top-left area of char)
  const ex = 50, ey = 65; // end point
  const radius1 = writeProgress * 120;
  const radius2 = writeProgress * 120 * 0.8;

  // Red seal stamps on after the character is written
  const sealAppear = spring({
    frame: Math.max(0, frame - (20 + writeDuration + 5)),
    fps, config: { damping: 12, stiffness: 300 }, durationInFrames: 18,
  });

  // Fade to black at end
  const fadeOut = interpolate(frame, [durationInFrames - 40, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });

  const subtitleAppear = spring({
    frame: Math.max(0, frame - (20 + writeDuration - 10)),
    fps, config: { damping: 20, stiffness: 80 }, durationInFrames: 25,
  });

  return (
    <AbsoluteFill
      style={{
        background: "#F5E6C8",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "column",
        opacity: paperFade * fadeOut,
      }}
    >
      {/* Paper texture */}
      <AbsoluteFill
        style={{
          opacity: 0.08,
          backgroundImage:
            "radial-gradient(circle at 20% 30%, #8B4513 0.5px, transparent 0.5px), radial-gradient(circle at 60% 70%, #8B4513 0.5px, transparent 0.5px), radial-gradient(circle at 80% 20%, #8B4513 0.5px, transparent 0.5px)",
          backgroundSize: "5px 5px, 7px 7px, 6px 6px",
          mixBlendMode: "multiply",
        }}
      />
      {/* Aged edge vignette */}
      <AbsoluteFill
        style={{
          boxShadow: "inset 0 0 200px rgba(139,69,19,0.4)",
        }}
      />

      <div
        style={{ position: "relative", transform: "scale(1.1)" }}
      >
        {/* The character, revealed via animated clip-path */}
        <div
          style={{
            fontFamily: `"${cjkFontFamily}", "STKaiti", "KaiTi", serif`,
            fontSize: 520,
            fontWeight: 900,
            color,
            lineHeight: 1,
            letterSpacing: 0,
            // Clip path: two radial-gradients (ellipses) expanding along the writing direction
            clipPath: writeProgress >= 1
              ? undefined
              : `ellipse(${radius1}% ${radius1*1.4}% at ${cx + (ex-cx)*writeProgress}% ${cy + (ey-cy)*writeProgress}%), ellipse(${radius2}% ${radius2*1.3}% at ${cx + (ex-cx)*writeProgress - 15}% ${cy + (ey-cy)*writeProgress}%)`,
            textShadow: "0 2px 0 rgba(0,0,0,0.08)",
            filter: "contrast(1.05)",
          }}
        >
          {character}
        </div>
        {/* Red cinnabar seal */}
        <div
          style={{
            position: "absolute",
            right: -20,
            bottom: 60,
            width: 90,
            height: 90,
            background: accentColor,
            color: "#F5E6C8",
            fontFamily: `"${cjkFontFamily}", serif`,
            fontSize: 38,
            fontWeight: 900,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transform: `scale(${sealAppear}) rotate(-5deg)`,
            opacity: sealAppear,
            borderRadius: 4,
            boxShadow: `inset 0 0 0 3px ${accentColor}cc, inset 0 0 0 5px #F5E6C822`,
            letterSpacing: 0,
            lineHeight: 1,
          }}
        >
          史
        </div>
      </div>

      {subtitle && (
        <div
          style={{
            fontFamily: `"${cjkFontFamily}", serif`,
            fontSize: 28,
            fontWeight: 500,
            color: "#8B4513",
            letterSpacing: "0.5em",
            marginTop: 30,
            opacity: subtitleAppear * fadeOut,
          }}
        >
          {subtitle}
        </div>
      )}
    </AbsoluteFill>
  );
};
