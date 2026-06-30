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

// Accept both numeric and string x values (strings -> ordinal / category axis)
interface DataPoint {
  x: number | string;
  y: number;
}

interface Series {
  name?: string;
  label?: string;
  data: DataPoint[];
  color?: string;
}

interface ReferenceBand {
  from: number;
  to: number;
  color?: string;
  label?: string;
}
interface ReferenceLine {
  y: number;
  label?: string;
  color?: string;
  dashed?: boolean;
}

type LineAnimationStyle = "draw" | "fade-in";

interface LineChartProps {
  series: Series[];
  title?: string;
  colors?: string[];
  fontFamily?: string;
  textColor?: string;
  backgroundColor?: string;
  gridColor?: string;
  showGrid?: boolean;
  showMarkers?: boolean;
  showLegend?: boolean;
  xLabel?: string;
  yLabel?: string;
  xLabels?: (string | number)[];
  animationStyle?: LineAnimationStyle;
  strokeWidth?: number;
  smooth?: boolean;
  highlightEndpoint?: boolean;
  referenceBands?: ReferenceBand[];
  referenceLines?: ReferenceLine[];
  variant?: "default" | "fintech";
  dark?: boolean;
  /** Format the endpoint/value number as a string (e.g. append units). */
  valueFormatter?: (n: number) => string;
}

// Utility: lighten a hex color by mixing with white (or gold tint)
function mixColor(hex: string, amount: number, toward = "#FFFFFF"): string {
  const h = hex.replace("#", "");
  const r1 = parseInt(h.substring(0, 2), 16);
  const g1 = parseInt(h.substring(2, 4), 16);
  const b1 = parseInt(h.substring(4, 6), 16);
  const t = toward.replace("#", "");
  const r2 = parseInt(t.substring(0, 2), 16);
  const g2 = parseInt(t.substring(2, 4), 16);
  const b2 = parseInt(t.substring(4, 6), 16);
  const r = Math.round(r1 + (r2 - r1) * amount);
  const g = Math.round(g1 + (g2 - g1) * amount);
  const b = Math.round(b1 + (b2 - b1) * amount);
  return `rgb(${r},${g},${b})`;
}

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

// Build a smooth Catmull-Rom to Bezier path for nicer curves
function smoothPath(points: { x: number; y: number }[]): string {
  if (points.length < 2) return "";
  if (points.length === 2) return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

function linePath(points: { x: number; y: number }[], smooth: boolean): string {
  if (smooth) return smoothPath(points);
  return points.map((p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `L ${p.x} ${p.y}`)).join(" ");
}

export const LineChart: React.FC<LineChartProps> = ({
  series,
  title,
  colors = ["#2563EB", "#F59E0B", "#10B981", "#EC4899", "#06B6D4", "#8B5CF6"],
  fontFamily,
  textColor,
  backgroundColor,
  gridColor,
  showGrid = true,
  showMarkers = true,
  showLegend = true,
  xLabel,
  yLabel,
  xLabels,
  animationStyle = "draw",
  strokeWidth,
  smooth = false,
  highlightEndpoint = false,
  referenceBands = [],
  referenceLines = [],
  variant = "default",
  dark = false,
  valueFormatter = defaultFormat,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const isFintech = variant === "fintech" || dark;
  // Defaults by variant
  const ff = fontFamily ?? (isFintech ? `"${cjkFontFamily}", Inter, sans-serif` : "Inter, system-ui, sans-serif");
  const tc = textColor ?? (isFintech ? "#F5E6C8" : "#1F2937");
  const bg = backgroundColor ?? (isFintech ? "transparent" : "#FFFFFF");
  const gc = gridColor ?? (isFintech ? "rgba(245,230,200,0.18)" : "#E5E7EB");
  const sw = strokeWidth ?? (isFintech ? 3.5 : 3);
  const useSmooth = smooth || isFintech;

  // Chart layout
  const chartLeft = isFintech ? 170 : 160;
  const chartRight = isFintech ? 1760 : 1760;
  const chartTop = title ? (isFintech ? 180 : 160) : (isFintech ? 120 : 100);
  const chartBottom = showLegend ? 880 : 940;
  const chartWidth = chartRight - chartLeft;
  const chartHeight = chartBottom - chartTop;

  // Normalize data: string x -> ordinal index
  const normalizedSeries = series.map((s) => {
    const hasStringX = s.data.some((p) => typeof p.x === "string");
    return {
      ...s,
      data: s.data.map((p, i) => ({
        x: hasStringX ? i : (p.x as number),
        y: p.y,
        label: typeof p.x === "string" ? p.x : undefined,
      })),
    };
  });

  const allPoints = normalizedSeries.flatMap((s) => s.data);
  const xMin = 0;
  const xMax = Math.max(...allPoints.map((p) => p.x as number), 1);
  const allY = allPoints.map((p) => p.y);
  const yDataMin = Math.min(...allY, 0);
  const yDataMax = Math.max(...allY);
  const yMin = yDataMin < 0 ? yDataMin * 1.1 : 0;
  const yMax = yDataMax * 1.15;

  const toSvgX = (x: number) =>
    chartLeft + ((x - xMin) / (xMax - xMin || 1)) * chartWidth;
  const toSvgY = (y: number) =>
    chartBottom - ((y - yMin) / (yMax - yMin || 1)) * chartHeight;

  // Grid
  const gridLineCountY = 5;
  const gridLinesY = Array.from({ length: gridLineCountY + 1 }, (_, i) => {
    const value = yMin + ((yMax - yMin) / gridLineCountY) * i;
    const y = toSvgY(value);
    return { value, y };
  });

  // X-axis category labels
  const firstSeries = normalizedSeries[0];
  const categoryLabels = xLabels ?? (firstSeries?.data.map((p) => p.label ?? String(p.x)) ?? []);

  // Fade out near end
  const fadeOut = interpolate(
    frame,
    [durationInFrames - 15, durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  // Title accent bar (fintech)
  const titleIn = spring({ frame, fps, config: { damping: 20 } });
  const titleBarWidth = isFintech
    ? interpolate(titleIn, [0, 1], [0, 200], { extrapolateRight: "clamp" }) *
      (0.92 + Math.sin(frame / (fps * 3.5)) * 0.08)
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
          {normalizedSeries.map((s, si) => {
            const color = s.color || colors[si % colors.length];
            return (
              <React.Fragment key={`defs-${si}`}>
                {/* Area gradient (top -> transparent) */}
                {isFintech && (
                  <linearGradient id={`lc-area-${si}`} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity="0.35" />
                    <stop offset="100%" stopColor={color} stopOpacity="0" />
                  </linearGradient>
                )}
                {/* Line glow filter */}
                {isFintech && (
                  <filter id={`lc-glow-${si}`} x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation="4" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                )}
                {/* Endpoint radial */}
                {isFintech && (
                  <radialGradient id={`lc-end-${si}`} cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
                    <stop offset="40%" stopColor={color} stopOpacity="0.8" />
                    <stop offset="100%" stopColor={color} stopOpacity="0" />
                  </radialGradient>
                )}
              </React.Fragment>
            );
          })}
        </defs>

        {/* Reference bands (behind grid) */}
        {isFintech && referenceBands.map((b, i) => {
          const y1 = toSvgY(b.to);
          const y2 = toSvgY(b.from);
          return (
            <g key={`rb-${i}`}>
              <rect
                x={chartLeft} y={Math.min(y1, y2)}
                width={chartWidth} height={Math.abs(y2 - y1)}
                fill={b.color || "rgba(212,175,55,0.08)"}
              />
              {b.label && (
                <text x={chartRight - 10} y={Math.min(y1, y2) + 22}
                  textAnchor="end" fill={tc} fontFamily={ff} fontSize={16} opacity={0.6}
                >{b.label}</text>
              )}
            </g>
          );
        })}

        {/* Title */}
        {title && (
          <g>
            <text
              x={960} y={isFintech ? 110 : 80}
              textAnchor="middle" fill={tc}
              fontFamily={ff} fontWeight={700}
              fontSize={isFintech ? 44 : 48}
              letterSpacing={isFintech ? "0.08em" : "normal"}
              opacity={titleIn}
            >{title}</text>
            {isFintech && (
              <rect
                x={960 - titleBarWidth / 2}
                y={isFintech ? 130 : 100}
                width={titleBarWidth}
                height={2}
                fill={colors[0]}
                opacity={titleIn}
              />
            )}
          </g>
        )}

        {/* Grid */}
        {showGrid && (
          <g opacity={interpolate(frame, [0, 10], [0, isFintech ? 0.6 : 0.5], { extrapolateRight: "clamp" })}>
            {gridLinesY.map((line, i) => {
              const isZero = Math.abs(line.value) < 0.001;
              return (
                <g key={`gy-${i}`}>
                  <line
                    x1={chartLeft} y1={line.y} x2={chartRight} y2={line.y}
                    stroke={isZero && isFintech ? colors[0] : gc}
                    strokeWidth={isZero && isFintech ? 2 : 1}
                    strokeDasharray={isZero && isFintech ? "0" : undefined}
                  />
                  <text
                    x={chartLeft - 14} y={line.y + 6}
                    textAnchor="end" fill={tc}
                    fontFamily={ff} fontSize={isFintech ? 20 : 18} fontWeight={400}
                    opacity={isFintech ? 0.7 : 1}
                  >{valueFormatter(line.value)}</text>
                </g>
              );
            })}
          </g>
        )}

        {/* Reference lines */}
        {referenceLines.map((rl, i) => {
          const y = toSvgY(rl.y);
          const drawIn = interpolate(frame, [5, 25], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          return (
            <g key={`rl-${i}`} opacity={drawIn}>
              <line
                x1={chartLeft} y1={y} x2={chartRight} y2={y}
                stroke={rl.color || hexToRgba(colors[0], 0.5)}
                strokeWidth={1.5}
                strokeDasharray={rl.dashed === false ? "0" : "6 6"}
              />
              {rl.label && (
                <text x={chartRight - 10} y={y - 8} textAnchor="end"
                  fill={rl.color || colors[0]} fontFamily={ff} fontSize={16} opacity={0.8}
                >{rl.label}</text>
              )}
            </g>
          );
        })}

        {/* Axes */}
        <line x1={chartLeft} y1={chartTop} x2={chartLeft} y2={chartBottom}
          stroke={gc} strokeWidth={isFintech ? 1 : 2}
          opacity={interpolate(frame, [0, 8], [0, 1], { extrapolateRight: "clamp" })} />
        <line x1={chartLeft} y1={chartBottom} x2={chartRight} y2={chartBottom}
          stroke={gc} strokeWidth={isFintech ? 2 : 2}
          opacity={interpolate(frame, [0, 8], [0, 1], { extrapolateRight: "clamp" })} />

        {/* X-axis category labels */}
        {categoryLabels.length > 0 && (
          <g opacity={interpolate(frame, [5, 20], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}>
            {firstSeries.data.map((p, i) => (
              <text key={`xl-${i}`}
                x={toSvgX(p.x as number)} y={chartBottom + 42}
                textAnchor="middle" fill={tc}
                fontFamily={ff} fontSize={20} fontWeight={500}
                opacity={isFintech ? 0.75 : 1}
              >{categoryLabels[i] ?? String(p.x)}</text>
            ))}
          </g>
        )}

        {/* Axis labels */}
        {xLabel && (
          <text x={chartLeft + chartWidth / 2} y={chartBottom + 78}
            textAnchor="middle" fill={tc} fontFamily={ff} fontSize={22} fontWeight={500}
            opacity={interpolate(frame, [5, 15], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}
          >{xLabel}</text>
        )}
        {yLabel && (
          <text x={48} y={chartTop + chartHeight / 2}
            textAnchor="middle" fill={tc} fontFamily={ff} fontSize={22} fontWeight={500}
            transform={`rotate(-90, 48, ${chartTop + chartHeight / 2})`}
            opacity={interpolate(frame, [5, 15], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}
          >{yLabel}</text>
        )}

        {/* Series */}
        {normalizedSeries.map((s, seriesIdx) => {
          const color = s.color || colors[seriesIdx % colors.length];
          const sorted = [...s.data].sort((a, b) => (a.x as number) - (b.x as number));
          if (sorted.length < 2) return null;

          const pts = sorted.map((p) => ({ x: toSvgX(p.x as number), y: toSvgY(p.y) }));
          const lineD = linePath(pts, useSmooth);
          const areaD =
            lineD +
            ` L ${pts[pts.length - 1].x} ${chartBottom} L ${pts[0].x} ${chartBottom} Z`;

          // Approximate path length
          let pathLength = 0;
          for (let i = 1; i < pts.length; i++) {
            const dx = pts[i].x - pts[i - 1].x;
            const dy = pts[i].y - pts[i - 1].y;
            pathLength += Math.sqrt(dx * dx + dy * dy);
          }

          const staggerDelay = seriesIdx * 8;
          let drawProgress: number, lineOpacity: number;
          if (animationStyle === "draw") {
            drawProgress = spring({
              frame: frame - staggerDelay - 8,
              fps,
              config: { damping: 22, stiffness: isFintech ? 60 : 40 },
            });
            lineOpacity = interpolate(frame,
              [staggerDelay + 5, staggerDelay + 12], [0, 1],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          } else {
            drawProgress = 1;
            lineOpacity = spring({ frame: frame - staggerDelay - 5, fps, config: { damping: 20 } });
          }

          const dashOffset = pathLength * (1 - drawProgress);
          const lastPoint = pts[pts.length - 1];
          const lastDataPoint = sorted[sorted.length - 1];
          const endLabelIn = highlightEndpoint ? interpolate(drawProgress, [0.92, 1], [0, 1], {
            extrapolateLeft: "clamp", extrapolateRight: "clamp",
          }) : 0;
          const endDotScale = highlightEndpoint
            ? spring({ frame: frame - staggerDelay - 50, fps, config: { damping: 12, stiffness: 120 }, from: 0, to: 1 })
            : 0;
          const endDotBreath = 1 + Math.sin(frame / (fps * 2)) * 0.12;

          // Count-up label value
          const countP = spring({ frame: frame - staggerDelay - 30, fps, config: { damping: 20, stiffness: 50 } });
          const endValStr = tweenCJKNumber(valueFormatter(lastDataPoint.y), countP);

          return (
            <g key={s.label || s.name || seriesIdx} opacity={fadeOut}>
              {/* Area fill (fintech) */}
              {isFintech && (
                <path d={areaD} fill={`url(#lc-area-${seriesIdx})`} opacity={lineOpacity * 0.9} />
              )}

              {/* Glow under-layer (fintech) */}
              {isFintech && (
                <path d={lineD} fill="none" stroke={color} strokeWidth={sw * 2.5}
                  strokeLinecap="round" strokeLinejoin="round"
                  strokeDasharray={pathLength} strokeDashoffset={dashOffset}
                  opacity={lineOpacity * 0.35} filter={`url(#lc-glow-${seriesIdx})`} />
              )}

              {/* Main line */}
              <path d={lineD} fill="none" stroke={color} strokeWidth={sw}
                strokeLinecap="round" strokeLinejoin="round"
                strokeDasharray={pathLength} strokeDashoffset={dashOffset}
                opacity={lineOpacity}
                style={isFintech ? { filter: `drop-shadow(0 0 6px ${hexToRgba(color, 0.6)})` } : undefined}
              />

              {/* Markers */}
              {showMarkers && sorted.map((p, pIdx) => {
                const threshold = (pIdx + 0.5) / sorted.length;
                const markerProgress = interpolate(drawProgress, [Math.max(0, threshold - 0.1), Math.min(1, threshold + 0.1)], [0, 1],
                  { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
                const breath = isFintech ? 0.9 + Math.sin(frame / (fps * 1.2) + pIdx) * 0.1 : 1;
                return (
                  <circle key={`p-${pIdx}`}
                    cx={toSvgX(p.x as number)} cy={toSvgY(p.y)}
                    r={(isFintech ? 4 : 5) * breath}
                    fill={isFintech ? color : bg}
                    stroke={color}
                    strokeWidth={isFintech ? 0 : 2.5}
                    opacity={markerProgress * lineOpacity}
                    style={isFintech ? { filter: `drop-shadow(0 0 4px ${hexToRgba(color, 0.7)})` } : undefined}
                  />
                );
              })}

              {/* Endpoint traveling dot + label (fintech) */}
              {isFintech && highlightEndpoint && drawProgress > 0.01 && (
                <g opacity={lineOpacity}>
                  <circle cx={lastPoint.x} cy={lastPoint.y}
                    r={14 * endDotScale * endDotBreath}
                    fill={`url(#lc-end-${seriesIdx})`} />
                  <circle cx={lastPoint.x} cy={lastPoint.y}
                    r={6 * endDotScale}
                    fill={color} stroke="#FFFFFF" strokeWidth={2} />
                  {/* Endpoint value label */}
                  <g opacity={endLabelIn} transform={`translate(${lastPoint.x + 14}, ${lastPoint.y - 28})`}>
                    <rect x={0} y={-28} width={140} height={38} rx={6}
                      fill="rgba(10,10,12,0.75)" stroke={color} strokeWidth={1} />
                    <text x={70} y={-2} textAnchor="middle"
                      fill={color} fontFamily={ff} fontSize={22} fontWeight={700}
                      style={{ fontVariantNumeric: "tabular-nums" }}
                    >{endValStr}</text>
                  </g>
                </g>
              )}
            </g>
          );
        })}

        {/* Legend */}
        {showLegend && series.length > 1 && (
          <g opacity={interpolate(frame, [15, 25], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}>
            {series.map((s, i) => {
              const color = s.color || colors[i % colors.length];
              const legendX = 960 - (series.length * 160) / 2 + i * 160;
              return (
                <g key={`lg-${i}`}>
                  <rect x={legendX} y={960} width={24} height={4} rx={2} fill={color} />
                  <text x={legendX + 32} y={966} fill={tc} fontFamily={ff} fontSize={20} fontWeight={500}>
                    {s.label || s.name}
                  </text>
                </g>
              );
            })}
          </g>
        )}
      </svg>
    </AbsoluteFill>
  );
};

function defaultFormat(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  if (Number.isInteger(n)) return String(Math.round(n));
  return n.toFixed(1);
}
