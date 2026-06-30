/**
 * CJKBarChart — dark ink-wash / gold-cinnabar bar chart for Chinese documentary.
 * Used for: policy effectiveness bars, global cost comparisons, etc.
 *
 * Bars grow up with spring; negative values extend below baseline in cinnabar.
 */
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { cjkFontFamily } from "../cjk-font";

export interface CJKBarDatum {
  label: string;
  value: number;          // positive = up (gold), negative = down (cinnabar)
  sub?: string;           // small annotation above/below bar (e.g., "+18万")
  highlight?: boolean;    // pulse-glow this bar
}

interface CJKBarChartProps {
  data: CJKBarDatum[];
  title?: string;
  subtitle?: string;
  /** Unit label shown above y-axis (e.g. "万" / "%") */
  unit?: string;
  /** Max absolute value for scaling (defaults to max of data) */
  maxValue?: number;
  positiveColor?: string;
  negativeColor?: string;
  bgOverlay?: number;
}

export const CJKBarChart: React.FC<CJKBarChartProps> = ({
  data,
  title,
  subtitle,
  unit,
  maxValue,
  positiveColor = "#D4A84B",
  negativeColor = "#C1292E",
  bgOverlay = 0.75,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const fadeOut = interpolate(frame, [durationInFrames - 15, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });
  const enter = spring({ frame, fps, config: { damping: 20, stiffness: 90 }, durationInFrames: 25 });
  const chartY = interpolate(enter, [0, 1], [40, 0]);

  const absMax = maxValue ?? Math.max(...data.map((d) => Math.abs(d.value)), 1);

  const W = 1600, H = 700;
  const padL = 160, padR = 80, padT = 100, padB = 180;
  const baselineY = H - padB - 200;  // baseline (zero) position
  const chartTop = padT + 60;
  const upH = baselineY - chartTop;
  const downH = (H - padB) - baselineY;

  const n = data.length;
  const slot = (W - padL - padR) / n;
  const barW = Math.min(slot * 0.55, 160);

  return (
    <AbsoluteFill
      style={{
        display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center",
        transform: `translateY(${chartY}px)`,
        opacity: enter * fadeOut,
      }}
    >
      <AbsoluteFill style={{ background: `rgba(10,10,10,${bgOverlay})` }} />

      {title && (
        <div style={{
          position: "relative",
          fontFamily: `"${cjkFontFamily}", serif`,
          fontSize: 38, fontWeight: 700, color: "#F5E6C8",
          letterSpacing: "0.2em", marginBottom: 6,
          textShadow: "0 2px 12px rgba(0,0,0,0.8)",
        }}>{title}</div>
      )}
      {subtitle && (
        <div style={{
          position: "relative",
          fontFamily: `"${cjkFontFamily}", serif`,
          fontSize: 20, color: "rgba(212,168,75,0.7)",
          letterSpacing: "0.15em", marginBottom: 20,
        }}>{subtitle}</div>
      )}

      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "relative", maxWidth: "92%" }}>
        <defs>
          <filter id="barGlow">
            <feGaussianBlur stdDeviation="5" result="blur"/>
            <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
          <linearGradient id="barGold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={positiveColor}/>
            <stop offset="100%" stopColor="#8B6F2A"/>
          </linearGradient>
          <linearGradient id="barCin" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7A1A1F"/>
            <stop offset="100%" stopColor={negativeColor}/>
          </linearGradient>
        </defs>

        {/* Baseline (zero line) */}
        <line x1={padL - 30} y1={baselineY} x2={W - padR + 30} y2={baselineY}
          stroke="rgba(245,230,200,0.4)" strokeWidth={2}/>
        {/* Baseline annotation */}
        <text x={padL - 40} y={baselineY + 6} fill="rgba(245,230,200,0.5)"
          fontFamily={`"${cjkFontFamily}", serif`} fontSize={18} textAnchor="end">0</text>

        {/* Unit marker at top */}
        {unit && (
          <text x={padL - 40} y={chartTop + 6} fill="rgba(212,168,75,0.6)"
            fontFamily={`"${cjkFontFamily}", serif`} fontSize={18} textAnchor="end">{unit}</text>
        )}

        {data.map((d, i) => {
          const cx = padL + slot * i + slot / 2;
          const isUp = d.value >= 0;
          const t = Math.min(1, Math.abs(d.value) / absMax);

          // Each bar animates in with small stagger
          const delay = i * 6;
          const grow = spring({
            frame: Math.max(0, frame - delay),
            fps, config: { damping: 14, stiffness: 160, mass: 0.9 },
            durationInFrames: 25,
          });

          let barH: number;
          let y: number;
          if (isUp) {
            barH = upH * t * grow;
            y = baselineY - barH;
          } else {
            barH = downH * Math.min(1, t * 1.8) * grow;  // negative bars can be visually taller
            y = baselineY;
          }
          const fill = isUp ? "url(#barGold)" : "url(#barCin)";

          return (
            <g key={i}>
              {/* Bar */}
              <rect
                x={cx - barW / 2}
                y={y}
                width={barW}
                height={barH}
                rx={3}
                fill={fill}
                filter={d.highlight ? "url(#barGlow)" : undefined}
                opacity={d.highlight ? 1 : 0.92}
              />
              {/* Top/bottom cap glow on highlight */}
              {d.highlight && (
                <rect
                  x={cx - barW / 2 - 2}
                  y={isUp ? y - 3 : y + barH - 2}
                  width={barW + 4}
                  height={4}
                  rx={2}
                  fill={isUp ? positiveColor : negativeColor}
                />
              )}

              {/* Value label */}
              {d.sub && (
                <text
                  x={cx}
                  y={isUp ? y - 16 : y + barH + 32}
                  fill={isUp ? positiveColor : negativeColor}
                  fontFamily={`"${cjkFontFamily}", serif`}
                  fontSize={26} fontWeight={700}
                  textAnchor="middle"
                  opacity={grow}
                  style={{ textShadow: "0 2px 8px rgba(0,0,0,0.9)" }}
                >{d.sub}</text>
              )}

              {/* Bottom label */}
              <text
                x={cx}
                y={baselineY + 40}
                fill="#F5E6C8"
                fontFamily={`"${cjkFontFamily}", serif`}
                fontSize={24} fontWeight={600}
                textAnchor="middle"
                opacity={grow * 0.9}
              >{d.label}</text>
            </g>
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};
