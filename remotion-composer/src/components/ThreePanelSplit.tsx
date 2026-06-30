/**
 * ThreePanelSplit — 3 vertical panels with synchronized spring reveal,
 * for the "藩镇 / 宦官 / 朋党" mid-Tang triad of problems.
 * Each panel shows a Chinese keyword + subtitle, revealed sequentially.
 */
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { cjkFontFamily } from "../cjk-font";

interface Panel {
  keyword: string;
  subtitle: string;
  color: string;
}
interface ThreePanelSplitProps {
  panels: Panel[];
  title?: string;
}

export const ThreePanelSplit: React.FC<ThreePanelSplitProps> = ({
  panels,
  title = "三大困局",
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const fadeOut = interpolate(
    frame, [durationInFrames - 12, durationInFrames], [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <AbsoluteFill style={{ display: "flex", flexDirection: "column" }}>
      <AbsoluteFill style={{ background: "rgba(0,0,0,0.65)" }} />

      {/* Title */}
      {title && (
        <div
          style={{
            position: "absolute", top: 60, left: 0, right: 0,
            textAlign: "center",
            fontFamily: `"${cjkFontFamily}", serif`,
            fontSize: 34, fontWeight: 700, color: "#F5E6C8",
            letterSpacing: "0.3em",
            opacity: spring({ frame, fps, config: { damping: 20, stiffness: 100 }, durationInFrames: 18 }) * fadeOut,
            textShadow: "0 2px 12px rgba(0,0,0,0.9)",
          }}
        >
          {title}
        </div>
      )}

      {/* Three panels */}
      <div
        style={{
          position: "absolute", inset: 120, top: 140, bottom: 120,
          display: "flex", gap: 16,
        }}
      >
        {panels.map((p, i) => {
          const delay = 8 + i * 10;
          const inSpring = spring({
            frame: Math.max(0, frame - delay),
            fps,
            config: { damping: 14, stiffness: 200, mass: 0.8 },
            durationInFrames: 18,
          });
          const translateY = interpolate(inSpring, [0, 1], [200, 0]);
          const opacity = inSpring;
          return (
            <div
              key={i}
              style={{
                flex: 1,
                background: `linear-gradient(180deg, ${p.color}dd, ${p.color}88)`,
                display: "flex", flexDirection: "column",
                alignItems: "center", justifyContent: "center",
                transform: `translateY(${translateY}px)`,
                opacity: opacity * fadeOut,
                boxShadow: `0 8px 40px ${p.color}66, inset 0 0 40px rgba(0,0,0,0.3)`,
                border: `2px solid ${p.color}`,
                position: "relative",
              }}
            >
              <div
                style={{
                  fontFamily: `"${cjkFontFamily}", serif`,
                  fontSize: 90, fontWeight: 900, color: "#F5E6C8",
                  textShadow: `0 4px 30px ${p.color}, 0 2px 4px rgba(0,0,0,0.8)`,
                  letterSpacing: "0.15em",
                }}
              >{p.keyword}</div>
              <div
                style={{
                  fontFamily: `"${cjkFontFamily}", serif`,
                  fontSize: 24, fontWeight: 500, color: "#F5E6C8",
                  marginTop: 20, opacity: 0.9,
                  letterSpacing: "0.2em",
                }}
              >{p.subtitle}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
