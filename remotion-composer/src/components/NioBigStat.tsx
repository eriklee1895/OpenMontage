/**
 * NioBigStat — dark-gold CJK big-stat card for hero numbers.
 *
 * Renders one or more large CJK-formatted stats (e.g. "¥255.3亿") with
 * subtitles, each in a spring-pop tile with fintech ambient motion:
 * count-up numbers, breathing glow, readout-style top border, inner
 * particle drift.
 */
import React from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { cjkFontFamily, cjkWeights } from "../cjk-font";
import { tweenCJKNumber } from "../utils/tweenCJKNumber";

interface BigStatItem {
  value: string;
  subtitle?: string;
  color?: string;
  prefix?: string;
}

interface NioBigStatProps {
  title?: string;
  items: BigStatItem[];
  columns?: 1 | 2 | 3;
  titleColor?: string;
  bgColor?: string;
  bgImage?: string;
  bgOverlay?: number;
  /** When true (default), numbers count-up from 0 on entrance. */
  countUp?: boolean;
  /** When true (auto-detected from bgColor==='transparent'), activates ambient motion. */
  dark?: boolean;
}

// Deterministic pseudo-random for per-tile particles
function seededRand(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

export const NioBigStat: React.FC<NioBigStatProps> = ({
  title,
  items,
  columns = 1,
  titleColor = "#D4AF37",
  bgColor = "#0A0A0C",
  countUp = true,
  dark,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const isDark = dark ?? (bgColor === "transparent" || bgColor === "rgba(0,0,0,0)");
  const bg = isDark ? "transparent" : bgColor;

  const fadeOut = interpolate(frame, [durationInFrames - 15, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });

  const cols = Math.min(columns, items.length);
  const gap = 48;
  const tileMaxW = cols === 1 ? 1200 : cols === 2 ? 640 : 420;
  const totalW = cols * tileMaxW + (cols - 1) * gap;

  // Breathing values (shared across tiles)
  const vignetteOp = 0.55 + Math.sin(frame / (fps * 6.2)) * 0.08;
  const titleLs = "0.3em";
  const titleBarWidth = title
    ? interpolate(spring({ frame: frame - 8, fps, config: { damping: 20 } }), [0, 1], [0, 260], { extrapolateRight: "clamp" })
      * (0.93 + Math.sin(frame / (fps * 3.3)) * 0.07)
    : 0;

  // Inline gold particles in background (when dark/transparent)
  const bgParticles: React.ReactNode[] = [];
  if (isDark) {
    for (let i = 0; i < 18; i++) {
      const rnd = seededRand(i * 131 + 7);
      const px = rnd() * 1920;
      const py = rnd() * 1080;
      const size = 2 + Math.floor(rnd() * 4);
      const spd = 8 + Math.floor(rnd() * 10);
      const y = (py - frame * spd * 0.3) % 1180 - 80;
      const x = px + Math.sin(frame / (fps * (4 + (i % 5)))) * 10;
      const op = (0.12 + Math.sin(frame / (fps * 4.5) + i) * 0.08);
      const c = i % 5 === 0 ? "#00B0FF" : i % 5 === 2 ? "#F5E6C8" : titleColor;
      bgParticles.push(
        <div key={`bp-${i}`} style={{
          position: "absolute", left: x, top: y, width: size, height: size,
          borderRadius: "50%", background: c, opacity: op,
          filter: `blur(${Math.ceil(size / 2)}px)`,
          pointerEvents: "none",
        }} />
      );
    }
  }

  return (
    <AbsoluteFill
      style={{
        background: bg,
        justifyContent: "center",
        alignItems: "center",
        opacity: fadeOut,
        fontFamily: `"${cjkFontFamily}", Inter, sans-serif`,
      }}
    >
      {/* Background particles (dark mode only) */}
      {isDark && <AbsoluteFill style={{ pointerEvents: "none" }}>{bgParticles}</AbsoluteFill>}

      {/* Animated vignette */}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          background:
            `radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,${vignetteOp}) 100%)`,
        }}
      />

      {/* Corner signal accents (dark mode) */}
      {isDark && (
        <>
          <div style={{
            position: "absolute", top: 60, left: 80, width: 160, height: 1,
            background: `linear-gradient(90deg, ${titleColor}AA, transparent)`,
            opacity: 0.4 + Math.sin(frame / (fps * 5)) * 0.2,
            boxShadow: `0 0 6px ${titleColor}88`,
            pointerEvents: "none",
          }} />
          <div style={{
            position: "absolute", top: 80, left: 60, width: 1, height: 80,
            background: `linear-gradient(180deg, ${titleColor}AA, transparent)`,
            opacity: 0.4 + Math.sin(frame / (fps * 5) + 0.7) * 0.2,
            boxShadow: `0 0 6px ${titleColor}88`,
            pointerEvents: "none",
          }} />
          <div style={{
            position: "absolute", top: 60, right: 80, width: 160, height: 1,
            background: `linear-gradient(270deg, ${titleColor}AA, transparent)`,
            opacity: 0.4 + Math.sin(frame / (fps * 5.5) + 1.3) * 0.2,
            boxShadow: `0 0 6px ${titleColor}88`,
            pointerEvents: "none",
          }} />
          <div style={{
            position: "absolute", top: 80, right: 60, width: 1, height: 80,
            background: `linear-gradient(180deg, ${titleColor}AA, transparent)`,
            opacity: 0.4 + Math.sin(frame / (fps * 4.8) + 2.1) * 0.2,
            boxShadow: `0 0 6px ${titleColor}88`,
            pointerEvents: "none",
          }} />
        </>
      )}

      {title && (
        <div style={{ position: "absolute", top: 100, left: 0, right: 0, textAlign: "center" }}>
          <div
            style={{
              fontSize: 42,
              fontWeight: cjkWeights.bold,
              color: titleColor,
              letterSpacing: titleLs,
              opacity: spring({ frame: frame - 6, fps, config: { damping: 18 } }),
            }}
          >
            {title}
          </div>
          {isDark && (
            <div
              style={{
                margin: "14px auto 0",
                height: 2,
                width: titleBarWidth,
                background: titleColor,
                boxShadow: `0 0 8px ${titleColor}`,
                opacity: spring({ frame: frame - 8, fps, config: { damping: 20 } }),
              }}
            />
          )}
        </div>
      )}

      <div
        style={{
          display: "flex",
          flexDirection: "row",
          gap,
          width: totalW,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        {items.map((item, i) => {
          const delay = i * 8;
          const pop = spring({
            frame: frame - delay,
            fps,
            config: { damping: 10, stiffness: 180, mass: 0.8 },
          });
          const opacity = spring({
            frame: frame - delay,
            fps,
            config: { damping: 20 },
          });
          // Left accent bar grow-in (fintech)
          const leftBarH = isDark
            ? interpolate(spring({ frame: frame - delay - 4, fps, config: { damping: 14 } }), [0, 1], [0, 1], { extrapolateRight: "clamp" })
            : 0;
          // Breathing scale after settle
          const settled = frame > delay + 30;
          const breathScale = settled ? 1 + Math.sin(frame / (fps * 3.5) + i * 0.8) * 0.004 : 1;
          const finalScale = pop * breathScale;
          // Glow breath
          const innerGlowR = 30 + (settled ? Math.sin(frame / (fps * 4) + i) * 20 : 0);
          const outerGlowR = 60 + (settled ? Math.sin(frame / (fps * 3.8) + i + 0.5) * 20 : 0);
          const textGlowR = 40 + (settled ? Math.sin(frame / (fps * 3.2) + i + 1.2) * 20 : 0);
          const accent = item.color || titleColor;

          // Per-tile particles (inside tile, only dark)
          const tileParticles: React.ReactNode[] = [];
          if (isDark) {
            for (let p = 0; p < 4; p++) {
              const prnd = seededRand(i * 1000 + p * 17 + 3);
              const ppx = prnd() * tileMaxW;
              const ppy = prnd() * 100;
              const psize = 1.5 + Math.floor(prnd() * 2);
              const py = (ppy + 220 - frame * (3 + prnd() * 3) * 0.3) % 260;
              const pop_ = 0.2 + Math.sin(frame / (fps * 3) + p + i) * 0.12;
              tileParticles.push(
                <div key={`tp-${i}-${p}`} style={{
                  position: "absolute", left: ppx, top: py, width: psize, height: psize,
                  borderRadius: "50%", background: accent, opacity: pop_ * opacity,
                  filter: `blur(${psize}px)`,
                  pointerEvents: "none",
                }} />
              );
            }
          }

          // Count-up value
          const valProgress = countUp
            ? interpolate(pop, [0.3, 1], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
            : 1;
          const displayedValue = countUp ? tweenCJKNumber(item.value, valProgress) : item.value;

          return (
            <div
              key={i}
              style={{
                position: "relative",
                width: tileMaxW,
                padding: "40px 32px",
                background: isDark ? "rgba(15,12,8,0.45)" : "rgba(30,26,18,0.55)",
                border: isDark
                  ? `1px solid ${accent}33`
                  : `2px solid ${accent}55`,
                borderTop: isDark ? `3px solid ${accent}` : undefined,
                borderRadius: 8,
                textAlign: "center",
                transform: `scale(${finalScale})`,
                opacity,
                backdropFilter: "blur(6px)",
                boxShadow: isDark
                  ? `0 0 ${innerGlowR}px ${accent}22 inset, 0 0 ${outerGlowR}px ${accent}22, 0 10px 40px rgba(0,0,0,0.6)`
                  : `0 0 60px ${accent}22 inset, 0 10px 40px rgba(0,0,0,0.5)`,
                overflow: "hidden",
              }}
            >
              {/* Left accent bar */}
              {isDark && (
                <div style={{
                  position: "absolute", left: 0, top: 0, bottom: 0,
                  width: 4,
                  background: `linear-gradient(180deg, ${accent}, ${accent}00)`,
                  transform: `scaleY(${leftBarH})`,
                  transformOrigin: "top",
                  boxShadow: `0 0 10px ${accent}`,
                }} />
              )}
              {tileParticles}

              {item.prefix && (
                <div
                  style={{
                    fontSize: 28,
                    color: accent + "BB",
                    marginBottom: 12,
                    letterSpacing: "0.3em",
                    fontWeight: cjkWeights.medium,
                  }}
                >
                  {item.prefix}
                </div>
              )}
              <div
                style={{
                  fontSize: cols === 1 ? 180 : cols === 2 ? 120 : 88,
                  fontWeight: cjkWeights.black,
                  color: accent,
                  lineHeight: 1,
                  textShadow: isDark
                    ? `0 0 ${textGlowR}px ${accent}88`
                    : `0 0 40px ${accent}88`,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {displayedValue}
              </div>
              {item.subtitle && (
                <div
                  style={{
                    marginTop: 24,
                    fontSize: cols === 1 ? 30 : 24,
                    color: "#F5E6C8",
                    opacity: 0.75,
                    letterSpacing: "0.1em",
                    fontWeight: cjkWeights.regular,
                  }}
                >
                  {item.subtitle}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
