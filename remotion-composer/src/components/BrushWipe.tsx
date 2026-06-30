/**
 * BrushWipe — ink-wash / cinnabar brush stroke wipes across the screen to transition.
 * Rendered as an SVG brush-mark shape that scales from 0 → cover.
 * Can be used as a "wipe in" (covers screen then clears) or "brush mark reveal" (stays briefly).
 */
import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

interface BrushWipeProps {
  /** Direction the brush travels */
  direction?: "left-to-right" | "right-to-left" | "top-to-bottom";
  /** Stroke color (default cinnabar red; "#0A0A0A" for ink-black) */
  color?: string;
  /** If true, ink comes on and then exits (wipe). If false, stays (brush mark). */
  wipe?: boolean;
  /** How many frames the wipe-in takes */
  inFrames?: number;
  /** How many frames the hold lasts (for wipe=true, between in and out) */
  holdFrames?: number;
  /** How many frames the wipe-out takes */
  outFrames?: number;
}

export const BrushWipe: React.FC<BrushWipeProps> = ({
  direction = "left-to-right",
  color = "#C1292E",
  wipe = true,
  inFrames = 12,
  holdFrames = 4,
  outFrames = 14,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  // Progress 0→1 (enter), hold, then 1→0 (exit) if wipe
  let progress: number;
  if (!wipe) {
    progress = interpolate(frame, [0, inFrames], [0, 1.2], {
      extrapolateLeft: "clamp", extrapolateRight: "clamp",
    });
  } else {
    const outStart = inFrames + holdFrames;
    if (frame < inFrames) {
      progress = interpolate(frame, [0, inFrames], [0, 1.2], { extrapolateLeft: "clamp" });
    } else if (frame < outStart) {
      progress = 1.2;
    } else {
      progress = interpolate(frame, [outStart, outStart + outFrames], [1.2, -0.2], { extrapolateRight: "clamp" });
    }
  }

  const isVertical = direction === "top-to-bottom";
  const isReverse = direction === "right-to-left";

  // Build a jagged brush-stroke path (horizontal stroke with rough edges)
  const W = 1920, H = 1080;
  const strokeWidth = H * 1.4;  // thick enough to cover screen
  const pathD = React.useMemo(() => {
    // A rough horizontal S-like splatter with jagged top/bottom edges
    const pts: [number, number][] = [];
    const steps = 40;
    const cy = H / 2;
    // Top edge
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = t * W * 1.2 - W * 0.1;
      const base = cy - strokeWidth / 2;
      const jitter = Math.sin(i * 1.7) * 30 + Math.sin(i * 3.1) * 18 + Math.sin(i * 0.7) * 50;
      const edgeTaper = Math.sin(t * Math.PI) * 40;
      pts.push([x, base + jitter + (1 - Math.sin(t * Math.PI)) * strokeWidth * 0.4 - edgeTaper]);
    }
    // Bottom edge
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      const x = t * W * 1.2 - W * 0.1;
      const base = cy + strokeWidth / 2;
      const jitter = Math.sin(i * 2.3 + 10) * 35 + Math.sin(i * 4.2 + 2) * 20 + Math.sin(i * 0.9) * 45;
      const edgeTaper = Math.sin(t * Math.PI) * 40;
      pts.push([x, base + jitter - (1 - Math.sin(t * Math.PI)) * strokeWidth * 0.4 + edgeTaper]);
    }
    return "M " + pts.map(([x, y]) => `${x} ${y}`).join(" L ") + " Z";
  }, []);

  // Scale the stroke to slide across the screen
  // progress: 0 = offscreen start, 1 = covers screen, 1.2 = slight overshoot, negative = offscreen end
  let tx: number, ty: number;
  if (isVertical) {
    tx = 0;
    ty = interpolate(progress, [-0.2, 1.2], [-W, H * 0.2]);
  } else if (isReverse) {
    tx = interpolate(progress, [-0.2, 1.2], [W, -W * 0.2]);
    ty = 0;
  } else {
    tx = interpolate(progress, [-0.2, 1.2], [-W, W * 0.2]);
    ty = 0;
  }

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <svg
        width="100%" height="100%"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        style={{ position: "absolute", inset: 0 }}
      >
        <g transform={`translate(${tx}, ${ty})`}>
          <path d={pathD} fill={color} opacity={0.95} />
          {/* Ink splatters around main stroke */}
          <circle cx={W * 0.3} cy={cyOf(H) - 200} r={20 + 10 * progress} fill={color} opacity={0.4 * Math.min(1, progress)} />
          <circle cx={W * 0.6} cy={cyOf(H) + 180} r={28 + 12 * progress} fill={color} opacity={0.3 * Math.min(1, progress)} />
          <circle cx={W * 0.8} cy={cyOf(H) - 120} r={16} fill={color} opacity={0.25 * Math.min(1, progress)} />
          <circle cx={W * 0.15} cy={cyOf(H) + 260} r={22} fill={color} opacity={0.35 * Math.min(1, progress)} />
        </g>
      </svg>
    </AbsoluteFill>
  );
};

function cyOf(H: number) { return H / 2; }
