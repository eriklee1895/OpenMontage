import React, { useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig, interpolate } from 'remotion';
import { PALETTE } from '../composables/colors';

interface Props {
  durationFrames?: number;
}

const ROWS = 25;
const COLS = 32;
const TOTAL = ROWS * COLS; // 800

const LIGHT_COLORS = [PALETTE.gold, '#ffffff', '#82b1ff', PALETTE.goldBright];

interface Cell {
  col: number;
  row: number;
  color: string;
  delay: number;
  lightSize: number;
}

const ArmyToModernDissolve: React.FC<Props> = ({ durationFrames = 150 }) => {
  const frame = useCurrentFrame();
  const { width: w, height: h } = useVideoConfig();

  const cells: Cell[] = useMemo(
    () =>
      Array.from({ length: TOTAL }, (_, i) => ({
        col: i % COLS,
        row: Math.floor(i / COLS),
        color: LIGHT_COLORS[Math.floor(Math.random() * 4)],
        delay: Math.floor(Math.random() * 80),
        lightSize: 3 + Math.random() * 2,
      })),
    []
  );

  // Layer1 (army) fades out from frame 30
  const armyOpacity = interpolate(frame, [0, 30, 90], [1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Layer2 (lights) stagger in: first light at frame 10, last by frame ~90+80
  // Each cell: individual opacity = interpolate(frame, [delay, delay+20], [0,1])
  // Overall layer 2 opacity ceiling also ramps
  const lightsCeiling = interpolate(frame, [10, 90], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Flash overlay frames 90-120: peak at frame 105
  const flashOpacity = interpolate(
    frame,
    [90, 105, 120],
    [0, 0.25, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // Background gradient: warm -> deep blue night, frames 120-150
  const bgT = interpolate(frame, [120, durationFrames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const bgColor = lerpColor(PALETTE.bgDeep, '#0c1a2e', bgT);

  const rowSpacing = h * 0.018;
  const colSpacing = w * 0.018;
  const gridOriginX = w / 2;
  const gridOriginY = h * 0.18;

  return (
    <AbsoluteFill style={{ zIndex: 20, background: bgColor, overflow: 'hidden' }}>
      {/* Layer 1: Terracotta army silhouettes */}
      <AbsoluteFill style={{ opacity: armyOpacity }}>
        {cells.map((cell, i) => {
          const x = gridOriginX + (cell.col - COLS / 2) * colSpacing;
          const y = gridOriginY + cell.row * rowSpacing;
          // Near rows larger
          const size = 4 + (ROWS - cell.row) * 0.35;
          return (
            <div
              key={`army-${i}`}
              style={{
                position: 'absolute',
                left: x - size / 2,
                top: y - size * 2,
                width: size,
                height: size * 2,
                background: '#6b4423',
                borderRadius: 1,
              }}
            />
          );
        })}
      </AbsoluteFill>

      {/* Layer 2: City window lights */}
      <AbsoluteFill>
        {cells.map((cell, i) => {
          const x = gridOriginX + (cell.col - COLS / 2) * colSpacing;
          const y = gridOriginY + cell.row * rowSpacing;
          const size = cell.lightSize;
          const cellOpacity = interpolate(
            frame,
            [cell.delay + 10, cell.delay + 30],
            [0, 1],
            { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
          );
          const opacity = cellOpacity * lightsCeiling;
          return (
            <div
              key={`light-${i}`}
              style={{
                position: 'absolute',
                left: x - size / 2,
                top: y - size / 2,
                width: size,
                height: size,
                borderRadius: '50%',
                background: cell.color,
                boxShadow: `0 0 ${size + 2}px ${cell.color}`,
                opacity,
              }}
            />
          );
        })}
      </AbsoluteFill>

      {/* Gold flash overlay */}
      <AbsoluteFill
        style={{
          background: PALETTE.goldBright,
          opacity: flashOpacity,
          pointerEvents: 'none',
          mixBlendMode: 'screen',
        }}
      />
    </AbsoluteFill>
  );
};

function lerpColor(hexA: string, hexB: string, t: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return `rgb(${Math.round(a.r + (b.r - a.r) * t)},${Math.round(a.g + (b.g - a.g) * t)},${Math.round(a.b + (b.b - a.b) * t)})`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const v = hex.replace('#', '');
  return {
    r: parseInt(v.substring(0, 2), 16),
    g: parseInt(v.substring(2, 4), 16),
    b: parseInt(v.substring(4, 6), 16),
  };
}

export default ArmyToModernDissolve;
