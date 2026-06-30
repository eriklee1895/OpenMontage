/**
 * RiseFallLine — animated ink-wash line chart.
 *
 * By default renders the Tang dynasty (618-907) curve for backward compat.
 * Pass `dataPoints` + `axisLabels` to render any modern data (population, GDP, prices...)
 * in the same Chinese-documentary aesthetic (gold/cinnabar gradient, glow, paper palette).
 */
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { cjkFontFamily } from "../cjk-font";

export interface DataPoint {
  /** x-axis value (e.g. year) */
  x: number;
  /** y-axis value 0..1 normalized (0=bottom, 1=peak) OR raw number when yMax/yMin given */
  y: number;
}

export interface Milestone {
  /** x value (e.g. year); if omitted defaults to a labeled tick at that x */
  x: number;
  label: string;
  color?: string;
  /** y override 0..1 (otherwise snapped to curve) */
  height?: number;
  /** Small sub-label (e.g. year number or value) */
  sub?: string;
}

interface RiseFallLineProps {
  /** X axis range. Default 618..907 (Tang). */
  startX?: number;
  endX?: number;
  /** Override curve points; if omitted, uses built-in Tang dynasty curve. */
  dataPoints?: DataPoint[];
  /** Milestones to annotate on the curve */
  milestones?: Milestone[];
  title?: string;
  lineColor?: string;
  accentColor?: string;
  bgOverlay?: number;
  /** Bottom axis label (e.g. "年份" / "公元"). Default "年" */
  xLabel?: string;
  /** Top/bottom y-axis anchor labels (e.g. ["高","低"]). Default ["盛","衰"] */
  yLabels?: [string, string];
  /** X-axis tick labels to render (defaults: 5 evenly spaced) */
  xTicks?: number[];
  /** Explicit yMax/yMin for raw data (when dataPoints.y is NOT 0..1 normalized) */
  yMin?: number;
  yMax?: number;
  /** Whether to fill area under the curve */
  showArea?: boolean;
  /** Optional subtitle under title */
  subtitle?: string;
}

// Default Tang dynasty curve (backward compat)
const TANG_CURVE: DataPoint[] = [
  { x: 618, y: 0.20 },
  { x: 630, y: 0.45 },
  { x: 660, y: 0.65 },
  { x: 713, y: 0.78 },
  { x: 742, y: 0.95 },
  { x: 755, y: 0.90 },
  { x: 763, y: 0.35 },
  { x: 805, y: 0.45 },
  { x: 825, y: 0.38 },
  { x: 860, y: 0.28 },
  { x: 880, y: 0.15 },
  { x: 907, y: 0.05 },
];

const TANG_MILESTONES_DEFAULT: Milestone[] = [];

export const RiseFallLine: React.FC<RiseFallLineProps> = ({
  startX,
  endX,
  dataPoints,
  milestones,
  title = "大唐兴亡 · 公元618—907",
  lineColor = "#D4A84B",
  accentColor = "#C1292E",
  bgOverlay = 0.7,
  xLabel,
  yLabels = ["盛", "衰"],
  xTicks,
  yMin,
  yMax,
  showArea = true,
  subtitle,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Resolve data: custom points or Tang default
  const pts: DataPoint[] = dataPoints && dataPoints.length >= 2
    ? dataPoints
    : TANG_CURVE;

  // Resolve x range
  const resolvedStartX = startX ?? pts[0].x;
  const resolvedEndX = endX ?? pts[pts.length - 1].x;
  const span = resolvedEndX - resolvedStartX;

  const W = 1600, H = 540;
  const padL = 120, padR = 100, padT = 60, padB = 80;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;

  // Y normalization
  const rawYs = pts.map((p) => p.y);
  const dataYMin = yMin ?? Math.min(...rawYs);
  const dataYMax = yMax ?? Math.max(...rawYs);
  const ySpan = dataYMax - dataYMin || 1;

  const xOf = (xv: number) => padL + ((xv - resolvedStartX) / span) * chartW;
  // y=0 at chart bottom (y=H-padB), y=1 at chart top (y=padT)
  const yOf = (yv: number) => padT + (1 - (yv - dataYMin) / ySpan) * chartH;

  // Build smooth SVG path
  const toXY = (p: DataPoint) => [xOf(p.x), yOf(p.y)] as const;
  const pathStr = pts.map((p, i) => {
    const [x, y] = toXY(p);
    if (i === 0) return `M ${x} ${y}`;
    const [px, py] = toXY(pts[i - 1]);
    // Catmull-Rom-ish smooth Bezier
    const c1x = px + (x - px) * 0.5;
    const c2x = px + (x - px) * 0.5;
    return `C ${c1x} ${py}, ${c2x} ${y}, ${x} ${y}`;
  }).join(" ");

  // Animate stroke draw
  const drawDuration = Math.max(30, durationInFrames - 40);
  const drawProgress = interpolate(frame, [0, drawDuration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const fadeOut = interpolate(frame, [durationInFrames - 20, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });

  const enter = spring({ frame, fps, config: { damping: 20, stiffness: 100 }, durationInFrames: 25 });
  const chartY = interpolate(enter, [0, 1], [30, 0]);

  // X ticks
  const defaultXTicks = (() => {
    // 5 evenly-spaced round ticks
    const step = Math.ceil((span / 4) / 10) * 10 || 1;
    const ticks: number[] = [];
    for (let v = Math.ceil(resolvedStartX / step) * step; v <= resolvedEndX; v += step) {
      ticks.push(v);
    }
    return ticks.slice(0, 8);
  })();
  const ticks = xTicks ?? defaultXTicks;

  // Milestone y-at-x interpolation helper
  const yAtX = (xv: number, h?: number): number => {
    if (h !== undefined) {
      // h is 0..1 normalized in chart space
      return yOf(dataYMin + h * ySpan);
    }
    for (let j = 0; j < pts.length - 1; j++) {
      const a = pts[j], b = pts[j + 1];
      if (a.x <= xv && xv <= b.x) {
        const t = (xv - a.x) / (b.x - a.x || 1);
        const iv = a.y + (b.y - a.y) * t;
        return yOf(iv);
      }
    }
    return yOf(pts[0].y);
  };

  // Gradient id unique per instance (avoid svg id collisions)
  const gradId = React.useId();
  const areaId = React.useId();
  const glowId = React.useId();

  return (
    <AbsoluteFill
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        transform: `translateY(${chartY}px)`,
        opacity: enter * fadeOut,
      }}
    >
      <AbsoluteFill style={{ background: `rgba(10,10,10,${bgOverlay})` }} />

      <div
        style={{
          fontFamily: `"${cjkFontFamily}", serif`,
          fontSize: 36,
          fontWeight: 700,
          color: "#F5E6C8",
          letterSpacing: "0.2em",
          marginBottom: 8,
          textShadow: "0 2px 12px rgba(0,0,0,0.8)",
          position: "relative",
        }}
      >
        {title}
      </div>
      {subtitle && (
        <div
          style={{
            fontFamily: `"${cjkFontFamily}", serif`,
            fontSize: 18,
            color: "rgba(212,168,75,0.7)",
            letterSpacing: "0.15em",
            marginBottom: 18,
            position: "relative",
          }}
        >
          {subtitle}
        </div>
      )}

      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "relative", maxWidth: "90%" }}>
        {/* Baseline */}
        <line
          x1={padL} y1={yOf(dataYMin)} x2={W - padR} y2={yOf(dataYMin)}
          stroke="rgba(212,168,75,0.3)" strokeWidth={2} strokeDasharray="4 8"
        />
        {/* Peak line */}
        <line
          x1={padL} y1={yOf(dataYMax)} x2={W - padR} y2={yOf(dataYMax)}
          stroke="rgba(212,168,75,0.15)" strokeWidth={1}
        />
        {/* Light horizontal grid */}
        {[0.25, 0.5, 0.75].map((t) => (
          <line
            key={t}
            x1={padL} y1={yOf(dataYMin + t * ySpan)}
            x2={W - padR} y2={yOf(dataYMin + t * ySpan)}
            stroke="rgba(212,168,75,0.08)" strokeWidth={1}
          />
        ))}

        {/* X ticks */}
        {ticks.map((t) => (
          <text
            key={t}
            x={xOf(t)} y={H - padB + 36}
            fill="#F5E6C8" opacity={0.6}
            fontFamily={`"${cjkFontFamily}", serif`} fontSize={18}
            textAnchor="middle"
          >{t}</text>
        ))}
        {/* X axis label */}
        {xLabel && (
          <text
            x={W / 2} y={H - padB + 64}
            fill="rgba(212,168,75,0.6)" fontSize={16}
            fontFamily={`"${cjkFontFamily}", serif`} textAnchor="middle"
            letterSpacing="0.2em"
          >{xLabel}</text>
        )}

        {/* Y axis labels */}
        <text x={padL - 20} y={yOf(dataYMax) + 6} fill="#F5E6C8" opacity={0.5} fontSize={18}
          fontFamily={`"${cjkFontFamily}", serif`} textAnchor="end">{yLabels[0]}</text>
        <text x={padL - 20} y={yOf(dataYMin) + 6} fill="#F5E6C8" opacity={0.5} fontSize={18}
          fontFamily={`"${cjkFontFamily}", serif`} textAnchor="end">{yLabels[1]}</text>

        <defs>
          <filter id={glowId}>
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={lineColor}/>
            <stop offset="45%" stopColor={lineColor}/>
            <stop offset="60%" stopColor={accentColor}/>
            <stop offset="100%" stopColor="#6B4423"/>
          </linearGradient>
          <linearGradient id={areaId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={lineColor}/>
            <stop offset="100%" stopColor={lineColor} stopOpacity="0"/>
          </linearGradient>
        </defs>

        {/* Area under curve */}
        {showArea && (
          <path
            d={`${pathStr} L ${xOf(resolvedEndX)} ${yOf(dataYMin)} L ${xOf(resolvedStartX)} ${yOf(dataYMin)} Z`}
            fill={`url(#${areaId})`} opacity={0.25 * drawProgress}
          />
        )}

        {/* Main curve */}
        <path
          d={pathStr}
          stroke={`url(#${gradId})`} strokeWidth={5} fill="none"
          strokeLinecap="round"
          filter={`url(#${glowId})`}
          strokeDasharray="4000"
          strokeDashoffset={(1 - drawProgress) * 4000}
          style={{ transition: "stroke-dashoffset 0s" }}
        />

        {/* Milestone markers */}
        {(milestones ?? TANG_MILESTONES_DEFAULT).map((m, i) => {
          const mx = xOf(m.x);
          const my = yAtX(m.x, m.height);
          const appearFrame = ((m.x - resolvedStartX) / span) * drawDuration;
          const markerIn = spring({
            frame: Math.max(0, frame - appearFrame),
            fps, config: { damping: 14, stiffness: 200 },
            durationInFrames: 15,
          });
          const col = m.color || accentColor;
          return (
            <g key={i} opacity={markerIn}>
              <circle cx={mx} cy={my} r={10} fill={col} filter={`url(#${glowId})`}/>
              <circle cx={mx} cy={my} r={5} fill="#F5E6C8"/>
              <line x1={mx} y1={my - 14} x2={mx} y2={my - 44} stroke={col} strokeWidth={2}/>
              <text
                x={mx} y={my - 56}
                fill="#F5E6C8"
                fontFamily={`"${cjkFontFamily}", serif`}
                fontSize={22} fontWeight={700}
                textAnchor="middle"
                style={{ textShadow: "0 2px 8px rgba(0,0,0,0.9)" }}
              >{m.label}</text>
              {m.sub && (
                <text
                  x={mx} y={my - 28}
                  fill={col}
                  fontFamily={`"${cjkFontFamily}", serif`}
                  fontSize={16}
                  textAnchor="middle"
                >{m.sub}</text>
              )}
            </g>
          );
        })}
      </svg>

      {xLabel === undefined && (
        <div style={{
          position: "relative", fontFamily: `"${cjkFontFamily}", serif`,
          fontSize: 18, color: "#D4A84B", opacity: 0.7, marginTop: 12, letterSpacing: "0.2em",
        }}>
          人口 · 国力 · 疆域
        </div>
      )}
    </AbsoluteFill>
  );
};
