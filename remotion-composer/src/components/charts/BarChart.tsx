import React from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { cjkFontFamily } from "../../cjk-font";
import { tweenCJKNumber } from "../../utils/tweenCJKNumber";

interface BarDatum {
  label: string;
  value: number;
  color?: string;
}

type BarAnimationStyle = "grow-up" | "slide-in" | "pop";

interface ReferenceLine {
  y: number;
  label?: string;
  color?: string;
}

interface BarChartProps {
  data: BarDatum[];
  title?: string;
  colors?: string[];
  fontFamily?: string;
  textColor?: string;
  backgroundColor?: string;
  gridColor?: string;
  showGrid?: boolean;
  showValues?: boolean;
  animationStyle?: BarAnimationStyle;
  barGap?: number;
  // Cinematic upgrades
  variant?: "default" | "fintech";
  dark?: boolean;
  referenceLines?: ReferenceLine[];
  valueFormatter?: (n: number) => string;
  xLabel?: string;
  yLabel?: string;
}

function hexToRgba(hex: string, alpha: number): string {
  if (hex.startsWith("rgb")) return hex;
  const h = hex.replace("#", "");
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function lighten(hex: string, amount: number): string {
  if (hex.startsWith("rgb")) return hex;
  const h = hex.replace("#", "");
  let r = parseInt(h.substring(0, 2), 16);
  let g = parseInt(h.substring(2, 4), 16);
  let b = parseInt(h.substring(4, 6), 16);
  r = Math.min(255, Math.round(r + (255 - r) * amount));
  g = Math.min(255, Math.round(g + (255 - g) * amount));
  b = Math.min(255, Math.round(b + (255 - b) * amount));
  return `rgb(${r},${g},${b})`;
}

function defaultFormat(n: number): string {
  if (Math.abs(n) >= 10_000) return `${(n / 1000).toFixed(1)}K`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  if (Number.isInteger(n)) return String(Math.round(n));
  return n.toFixed(1);
}

export const BarChart: React.FC<BarChartProps> = ({
  data,
  title,
  colors = ["#2563EB", "#F59E0B", "#10B981", "#EC4899", "#06B6D4", "#8B5CF6"],
  fontFamily,
  textColor,
  backgroundColor,
  gridColor,
  showGrid = true,
  showValues = true,
  animationStyle = "grow-up",
  barGap = 12,
  variant = "default",
  dark = false,
  referenceLines = [],
  valueFormatter = defaultFormat,
  xLabel,
  yLabel,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const isFintech = variant === "fintech" || dark;
  const ff = fontFamily ?? (isFintech ? `"${cjkFontFamily}", Inter, sans-serif` : "Inter, system-ui, sans-serif");
  const tc = textColor ?? (isFintech ? "#F5E6C8" : "#1F2937");
  const bg = backgroundColor ?? (isFintech ? "transparent" : "#FFFFFF");
  const gc = gridColor ?? (isFintech ? "rgba(245,230,200,0.18)" : "#E5E7EB");

  const maxValue = Math.max(...data.map((d) => Math.abs(d.value)), 1);
  const allPositive = data.every((d) => d.value >= 0);
  const yMin = allPositive ? 0 : -maxValue;
  const yMax = maxValue * 1.1;

  // Chart layout
  const chartLeft = isFintech ? 180 : 140;
  const chartRight = isFintech ? 1760 : 1780;
  const chartTop = title ? (isFintech ? 180 : 160) : (isFintech ? 120 : 80);
  const chartBottom = isFintech ? 900 : 920;
  const chartWidth = chartRight - chartLeft;
  const chartHeight = chartBottom - chartTop;

  const zeroY = chartBottom - ((0 - yMin) / (yMax - yMin || 1)) * chartHeight;

  const barCount = data.length;
  const totalGap = barGap * (barCount + 1);
  const barWidth = Math.min((chartWidth - totalGap) / barCount, isFintech ? 110 : 120);
  const actualTotalWidth = barCount * barWidth + (barCount + 1) * barGap;
  const offsetX = chartLeft + (chartWidth - actualTotalWidth) / 2;

  // Slow drift (fintech Ken Burns)
  const progress = Math.min(1, frame / durationInFrames);
  const driftX = isFintech ? -progress * 6 : 0;
  const driftY = isFintech ? -progress * 3 : 0;

  // Grid
  const gridLineCount = 5;
  const gridLines = Array.from({ length: gridLineCount + 1 }, (_, i) => {
    const value = yMin + ((yMax - yMin) / gridLineCount) * i;
    const y = chartBottom - ((value - yMin) / (yMax - yMin || 1)) * chartHeight;
    return { value, y };
  });

  // Title entrance + accent bar
  const titleIn = spring({ frame, fps, config: { damping: 20 } });
  const titleBarWidth = isFintech
    ? interpolate(titleIn, [0, 1], [0, 220], { extrapolateRight: "clamp" }) *
      (0.93 + Math.sin(frame / (fps * 3.5)) * 0.07)
    : 0;

  return (
    <AbsoluteFill
      style={{
        background: bg,
        justifyContent: "flex-start",
        alignItems: "center",
        padding: 40,
      }}
    >
      <svg viewBox="0 0 1920 1080" style={{ width: "100%", height: "100%" }}>
        <defs>
          {data.map((datum, i) => {
            const color = datum.color || colors[i % colors.length];
            return (
              <React.Fragment key={`defs-${i}`}>
                {isFintech && (
                  <linearGradient id={`bar-grad-${i}`} x1="0" x2="0" y1="1" y2="0">
                    <stop offset="0%" stopColor={color} stopOpacity="0.75" />
                    <stop offset="92%" stopColor={color} stopOpacity="1" />
                    <stop offset="100%" stopColor={lighten(color, 0.45)} stopOpacity="1" />
                  </linearGradient>
                )}
                {isFintech && (
                  <filter id={`bar-glow-${i}`} x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation="5" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                )}
              </React.Fragment>
            );
          })}
        </defs>

        {/* Whole-chart drift transform for fintech */}
        <g transform={`translate(${driftX},${driftY})`}>
          {/* Title */}
          {title && (
            <g>
              <text x={960} y={isFintech ? 110 : 80}
                textAnchor="middle" fill={tc}
                fontFamily={ff} fontWeight={700}
                fontSize={isFintech ? 44 : 48}
                letterSpacing={isFintech ? "0.08em" : "normal"}
                opacity={titleIn}>{title}</text>
              {isFintech && (
                <rect x={960 - titleBarWidth / 2} y={isFintech ? 130 : 100}
                  width={titleBarWidth} height={2} fill={colors[0]} opacity={titleIn} />
              )}
            </g>
          )}

          {/* Grid */}
          {showGrid && (
            <g opacity={interpolate(frame, [0, 12], [0, isFintech ? 0.6 : 0.6], { extrapolateRight: "clamp" })}>
              {gridLines.map((line, i) => {
                const isZero = Math.abs(line.value) < 0.001;
                return (
                  <g key={`g-${i}`}>
                    <line x1={chartLeft} y1={line.y} x2={chartRight} y2={line.y}
                      stroke={isZero && isFintech ? colors[0] : gc}
                      strokeWidth={isZero && isFintech ? 2 : 1} />
                    <text x={chartLeft - 14} y={line.y + 6}
                      textAnchor="end" fill={tc} fontFamily={ff}
                      fontSize={isFintech ? 20 : 20} fontWeight={400}
                      opacity={isFintech ? 0.7 : 1}
                    >{valueFormatter(line.value)}</text>
                  </g>
                );
              })}
            </g>
          )}

          {/* Reference lines */}
          {referenceLines.map((rl, i) => {
            const y = zeroY - (rl.y / (yMax - yMin || 1)) * chartHeight;
            const drawIn = interpolate(frame, [8, 28], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
            return (
              <g key={`rl-${i}`} opacity={drawIn}>
                <line x1={chartLeft} y1={y} x2={chartRight} y2={y}
                  stroke={rl.color || hexToRgba(colors[0], 0.55)}
                  strokeWidth={1.5} strokeDasharray="6 6" />
                {rl.label && (
                  <text x={chartRight - 10} y={y - 8} textAnchor="end"
                    fill={rl.color || colors[0]} fontFamily={ff} fontSize={16} opacity={0.85}
                  >{rl.label}</text>
                )}
              </g>
            );
          })}

          {/* Axes */}
          <line x1={chartLeft} y1={chartTop} x2={chartLeft} y2={chartBottom}
            stroke={gc} strokeWidth={isFintech ? 1 : 2}
            opacity={interpolate(frame, [0, 8], [0, 1], { extrapolateRight: "clamp" })} />
          <line x1={chartLeft} y1={zeroY} x2={chartRight} y2={zeroY}
            stroke={isFintech ? colors[0] : gc}
            strokeWidth={isFintech ? 2 : 2}
            opacity={interpolate(frame, [0, 8], [0, 1], { extrapolateRight: "clamp" })} />

          {/* Axis labels */}
          {xLabel && (
            <text x={chartLeft + chartWidth / 2} y={chartBottom + 78}
              textAnchor="middle" fill={tc} fontFamily={ff} fontSize={22} fontWeight={500}
              opacity={interpolate(frame, [8, 18], [0, 1], { extrapolateLeft: "clamp" })}
            >{xLabel}</text>
          )}
          {yLabel && (
            <text x={50} y={chartTop + chartHeight / 2}
              textAnchor="middle" fill={tc} fontFamily={ff} fontSize={22} fontWeight={500}
              transform={`rotate(-90, 50, ${chartTop + chartHeight / 2})`}
              opacity={interpolate(frame, [8, 18], [0, 1], { extrapolateLeft: "clamp" })}
            >{yLabel}</text>
          )}

          {/* Bars */}
          {data.map((datum, i) => {
            const color = datum.color || colors[i % colors.length];
            const barX = offsetX + barGap + i * (barWidth + barGap);
            const barHeightFull = (Math.abs(datum.value) / (yMax - yMin)) * chartHeight;
            const staggerDelay = i * (isFintech ? 5 : 4);

            let barProgress: number, barOpacity: number;
            if (animationStyle === "grow-up") {
              barProgress = spring({
                frame: frame - staggerDelay,
                fps,
                config: { damping: isFintech ? 12 : 14, stiffness: isFintech ? 110 : 80 },
              });
              barOpacity = interpolate(frame,
                [staggerDelay, staggerDelay + 6], [0, 1],
                { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
            } else if (animationStyle === "slide-in") {
              barProgress = interpolate(frame,
                [staggerDelay + 5, staggerDelay + 25], [0, 1],
                { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
              barOpacity = interpolate(frame,
                [staggerDelay + 5, staggerDelay + 12], [0, 1],
                { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
            } else {
              const s = spring({ frame: frame - staggerDelay, fps,
                config: { damping: 8, stiffness: 150, mass: 0.6 } });
              barProgress = s;
              barOpacity = interpolate(frame,
                [staggerDelay, staggerDelay + 3], [0, 1],
                { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
            }

            const animatedHeight = barHeightFull * barProgress;
            const positive = datum.value >= 0;
            const barY = positive ? zeroY - animatedHeight : zeroY;

            // Fade out
            const fadeOut = interpolate(frame,
              [durationInFrames - 15, durationInFrames], [1, 0],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

            // Count-up value label
            const valProgress = interpolate(barProgress, [0.2, 1], [0, 1], {
              extrapolateLeft: "clamp", extrapolateRight: "clamp",
            });
            const valStr = tweenCJKNumber(valueFormatter(datum.value), valProgress);

            // Top highlight sheen breath
            const capOpacity = isFintech
              ? (0.65 + Math.sin(frame / (fps * 0.8) + i) * 0.35)
              : 1;
            const capR = isFintech ? 5 + Math.sin(frame / (fps * 1.2) + i) * 1.2 : 0;

            return (
              <g key={datum.label} opacity={fadeOut * barOpacity}>
                {/* Bar */}
                <rect
                  x={barX}
                  y={barY}
                  width={barWidth}
                  height={Math.max(animatedHeight, 0)}
                  fill={isFintech ? `url(#bar-grad-${i})` : color}
                  rx={isFintech ? 3 : 4}
                />

                {/* Top highlight cap (fintech) */}
                {isFintech && positive && animatedHeight > 4 && (
                  <>
                    <rect x={barX + 3} y={barY}
                      width={barWidth - 6} height={3} rx={1}
                      fill={lighten(color, 0.55)}
                      opacity={capOpacity * barProgress} />
                    <circle cx={barX + barWidth / 2} cy={barY}
                      r={capR} fill={color}
                      opacity={barProgress}
                      style={{ filter: `drop-shadow(0 0 6px ${hexToRgba(color, 0.8)})` }} />
                  </>
                )}

                {/* Value label (count-up) */}
                {showValues && (
                  <text
                    x={barX + barWidth / 2}
                    y={positive ? barY - (isFintech ? 18 : 12) : barY + animatedHeight + 28}
                    textAnchor="middle"
                    fill={isFintech ? tc : tc}
                    fontFamily={ff}
                    fontWeight={isFintech ? 700 : 600}
                    fontSize={isFintech ? 22 : 22}
                    opacity={interpolate(valProgress, [0.3, 1], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}
                    style={isFintech ? { textShadow: `0 0 8px ${hexToRgba(color, 0.5)}`, fontVariantNumeric: "tabular-nums" } : { fontVariantNumeric: "tabular-nums" }}
                  >
                    {valStr}
                  </text>
                )}

                {/* Label */}
                <text
                  x={barX + barWidth / 2}
                  y={chartBottom + 40}
                  textAnchor="middle"
                  fill={tc}
                  fontFamily={ff}
                  fontWeight={isFintech ? 600 : 500}
                  fontSize={isFintech ? 22 : 20}
                  opacity={barOpacity * (isFintech ? 0.85 : 1)}
                >
                  {datum.label}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </AbsoluteFill>
  );
};
