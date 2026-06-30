import React from 'react';
import { AbsoluteFill, useCurrentFrame, interpolate, spring } from 'remotion';
import { PALETTE } from '../composables/colors';
import { FONT_SONG } from '../composables/fonts';

interface Props {
  char: string;
  triggerFrame: number;
  x: number | string;
  y: number | string;
  size?: number;
  color?: string;
}

function resolveX(x: number | string): number {
  if (typeof x === 'number') return x;
  switch (x) {
    case 'left':
      return 300;
    case 'center':
      return 960;
    case 'right':
      return 1620;
    default:
      return 960;
  }
}

function resolveY(y: number | string): number {
  if (typeof y === 'number') return y;
  switch (y) {
    case 'top':
      return 200;
    case 'center':
      return 540;
    case 'bottom':
      return 840;
    default:
      return 540;
  }
}

const SixSealsSlam: React.FC<Props> = ({
  char,
  triggerFrame,
  x,
  y,
  size = 140,
  color = PALETTE.sealRed,
}) => {
  const frame = useCurrentFrame();

  if (frame < triggerFrame) return null;

  const lf = frame - triggerFrame;
  const px = resolveX(x);
  const py = resolveY(y);

  // Drop animation: translateY from -400 to 0 over lf 0–15 with spring overshoot
  const dropProgress = interpolate(lf, [0, 15], [0, 1], {
    extrapolateRight: 'clamp',
  });
  const dropSpring = spring({
    frame: lf,
    fps: 30,
    config: { damping: 12, stiffness: 200, mass: 1.5 },
    durationInFrames: 20,
  });
  const translateY = interpolate(dropSpring, [0, 1], [-400, 0], {
    extrapolateRight: 'clamp',
  });

  // Impact scale: lf 12–25, scale 1→1.15→1 with damping
  const impactScale = spring({
    frame: Math.max(0, lf - 12),
    fps: 30,
    config: { damping: 6, stiffness: 300, mass: 0.8 },
    durationInFrames: 20,
  });
  const scale = interpolate(impactScale, [0, 0.5, 1], [1, 1.15, 1], {
    extrapolateRight: 'clamp',
  });

  // Ink spread circle: lf 12→40, scale 0→3, opacity 0.6→0
  const inkProgress = interpolate(lf, [12, 40], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const inkScale = interpolate(inkProgress, [0, 1], [0, 3]);
  const inkOpacity = interpolate(inkProgress, [0, 1], [0.6, 0]);

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        zIndex: 70,
      }}
    >
      {/* Ink spread circle */}
      {lf >= 12 && lf <= 45 && (
        <div
          style={{
            position: 'absolute',
            left: px - size * 1.5,
            top: py - size * 1.5,
            width: size * 3,
            height: size * 3,
            borderRadius: '50%',
            background: `radial-gradient(circle, ${color}cc, transparent 70%)`,
            transform: `scale(${inkScale})`,
            opacity: inkOpacity,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Seal square */}
      <div
        style={{
          position: 'absolute',
          left: px - size / 2,
          top: py - size / 2,
          width: size,
          height: size,
          background: color,
          border: `4px solid ${PALETTE.gold}`,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          boxShadow: `0 0 30px ${color}88, inset 0 0 20px rgba(0,0,0,0.3)`,
          transform: `translateY(${translateY}px) scale(${scale})`,
          transformOrigin: 'center center',
        }}
      >
        <span
          style={{
            fontFamily: FONT_SONG,
            color: PALETTE.goldBright,
            fontSize: size * 0.6,
            fontWeight: 900,
            lineHeight: 1,
            userSelect: 'none',
          }}
        >
          {char}
        </span>
      </div>
    </AbsoluteFill>
  );
};

export default SixSealsSlam;
