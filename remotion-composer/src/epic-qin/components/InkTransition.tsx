import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import PALETTE from '../composables/colors';

interface Props {
  durationFrames?: number;
  direction?: 'expand' | 'retract';
}

const InkTransition: React.FC<Props> = ({ durationFrames = 45, direction = 'expand' }) => {
  const frame = useCurrentFrame();

  const progress = interpolate(frame, [0, durationFrames - 10], [0, 1500], {
    extrapolateRight: 'clamp',
  });

  const r = direction === 'expand' ? progress : 1500 - progress;

  return (
    <AbsoluteFill
      style={{
        zIndex: 100,
        pointerEvents: 'none',
      }}
    >
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 1920 1080"
        preserveAspectRatio="none"
        style={{ position: 'absolute', top: 0, left: 0 }}
      >
        <defs>
          <filter id="inkEdge">
            <feTurbulence
              type="turbulence"
              baseFrequency="0.03 0.05"
              numOctaves={2}
              result="noise"
            />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="30" />
          </filter>
        </defs>
        <circle cx={960} cy={540} r={r} fill={PALETTE.bgDeep} filter="url(#inkEdge)" />
      </svg>
    </AbsoluteFill>
  );
};

export default InkTransition;
