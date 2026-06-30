/**
 * ChineseSubtitle — single-line Songti pill caption for Chinese documentary narration.
 *
 * Design spec (matches tools/video/burn_subtitles.py Pillow output at 720p baseline,
 * auto-scales to composition resolution; optimized for 1080p here):
 *   - Font: Songti SC Regular (same as Pillow and cjk-font.ts)
 *   - Single line, tight rounded pill (fits text width, max 13 chars per cue)
 *   - Pill: black @ ~47% alpha, rounded 9px (1080p)
 *   - Text: white, black outline 2px (for bright-scene legibility)
 *   - Animation: spring fade-in + slight rise; fade out on last 8 frames
 *   - Position: bottom center, margin-bottom 48px (1080p) — clears the vignette
 *
 * Input is an array of { text, startMs, endMs } captions (same shape as @remotion/captions).
 * Only one cue is shown at a time (single-line convention: no two-line Chinese subs).
 */
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { cjkFontFamily } from "../cjk-font";

export interface CaptionCue {
  text: string;
  startMs: number;
  endMs: number;
}

interface ChineseSubtitleProps {
  captions: CaptionCue[];
  /** Bottom margin in px (baseline 1080p; scales with composition height) */
  marginBottom?: number;
  fontSize?: number;
  barAlpha?: number;
}

export const ChineseSubtitle: React.FC<ChineseSubtitleProps> = ({
  captions,
  marginBottom = 80,
  fontSize = 48,
  barAlpha = 0.47,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tMs = (frame / fps) * 1000;

  // Find active caption
  const active = captions.find((c) => c.startMs <= tMs && tMs <= c.endMs);
  if (!active) return null;

  const startFrame = Math.round((active.startMs / 1000) * fps);
  const endFrame = Math.round((active.endMs / 1000) * fps);
  const dur = endFrame - startFrame;

  // Fade in over first 6 frames
  const fadeIn = spring({
    frame: frame - startFrame,
    fps,
    config: { damping: 20, stiffness: 200, mass: 0.6 },
    durationInFrames: 10,
  });
  const rise = interpolate(fadeIn, [0, 1], [10, 0]);

  // Fade out over last 8 frames
  const fadeOut = interpolate(
    frame,
    [endFrame - 8, endFrame],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  const opacity = fadeIn * fadeOut;

  // Use offscreen measurement? We rely on browser text layout via an inner
  // wrapper with inline-block so the pill hugs the text width.
  const padX = fontSize * 0.85;
  const padY = fontSize * 0.28;
  const radius = Math.round(fontSize * 0.2);

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: marginBottom,
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-end",
          opacity,
          transform: `translateY(${rise}px)`,
        }}
      >
        <div
          style={{
            position: "relative",
            display: "inline-block",
            padding: `${padY}px ${padX}px`,
            borderRadius: radius,
            background: `rgba(0,0,0,${barAlpha})`,
            // Text styles
            fontFamily: `"${cjkFontFamily}", serif`,
            fontSize,
            fontWeight: 600,
            color: "#FFFFFF",
            letterSpacing: "0.05em",
            lineHeight: 1.3,
            textAlign: "center",
            whiteSpace: "nowrap",
            // 2px black outline (via text-shadow; -webkit-text-stroke can look too harsh in Chromium)
            textShadow:
              "2px 0 0 rgba(0,0,0,0.9), -2px 0 0 rgba(0,0,0,0.9), 0 2px 0 rgba(0,0,0,0.9), 0 -2px 0 rgba(0,0,0,0.9), 2px 2px 0 rgba(0,0,0,0.7), -2px -2px 0 rgba(0,0,0,0.7), 0 0 8px rgba(0,0,0,0.6)",
            // Soft pill glow
            boxShadow: "0 4px 20px rgba(0,0,0,0.4)",
          }}
        >
          {active.text}
        </div>
      </div>
    </AbsoluteFill>
  );
};
