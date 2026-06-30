import React from 'react';
import { AbsoluteFill, useCurrentFrame, interpolate } from 'remotion';
import { PALETTE } from '../composables/colors';

interface Props {
  durationFrames: number;
  rows?: number;
  cols?: number;
}

const CountyGrid: React.FC<Props> = ({ durationFrames, rows = 10, cols = 16 }) => {
  const frame = useCurrentFrame();

  // Overall fade-in first 20 frames
  const overallOpacity = interpolate(frame, [0, 20], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const centerI = Math.floor(cols / 2);
  const centerJ = Math.floor(rows / 2);

  // Pulsing scale for center light
  const pulse = 1 + 0.5 * (0.5 + 0.5 * Math.sin(frame * 0.08));

  const cells: React.ReactNode[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const delay = Math.abs(i - centerI) * 6 + Math.abs(j - centerJ) * 5;
      const localFrame = frame - delay;
      const cellOpacity = interpolate(localFrame, [0, 30], [0, 0.7], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
      const isLit = localFrame > 0;
      cells.push(
        <div
          key={`${i}-${j}`}
          style={{
            border: `1px solid ${PALETTE.gold}44`,
            background: isLit ? `${PALETTE.gold}22` : 'transparent',
            opacity: cellOpacity,
            transition: 'none',
          }}
        />
      );
    }
  }

  return (
    <AbsoluteFill
      style={{
        perspective: '1600px',
        perspectiveOrigin: '50% 30%',
        opacity: overallOpacity,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          transform: 'rotateX(65deg) translateZ(-200px)',
          transformStyle: 'preserve-3d',
          width: '100%',
          height: '200%',
          position: 'absolute',
          top: '-30%',
          display: 'grid',
          gridTemplateColumns: `repeat(${cols}, 1fr)`,
          gridTemplateRows: `repeat(${rows}, 1fr)`,
          gap: 2,
        }}
      >
        {cells}
      </div>
      {/* Center light (Xianyang) */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: 20,
          height: 20,
          borderRadius: '50%',
          background: PALETTE.goldBright,
          boxShadow: `0 0 30px ${PALETTE.gold}`,
          transform: `translate(-50%, -50%) scale(${pulse})`,
        }}
      />
    </AbsoluteFill>
  );
};

export default CountyGrid;
