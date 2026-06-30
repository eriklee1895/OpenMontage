import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import PALETTE from '../composables/colors';
import { FONT_SONG } from '../composables/fonts';

interface Cue {
  text: string;
  speaker: 'history' | 'inner';
}

interface Props {
  cue: Cue | null;
}

const CinematicSubtitle: React.FC<Props> = ({ cue }) => {
  const frame = useCurrentFrame();

  if (cue === null) return null;

  // Entrance: 0-8 frames from component mount
  const entranceProgress = interpolate(frame, [0, 8], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const opacity = entranceProgress;
  const translateY = interpolate(entranceProgress, [0, 1], [10, 0]);

  const isHistory = cue.speaker === 'history';
  const bottom = isHistory ? 160 : 260;

  const pillStyle: React.CSSProperties = {
    display: 'inline-block',
    padding: '14px 36px',
    borderRadius: 999,
    background: isHistory ? 'rgba(10,8,7,0.82)' : 'rgba(30,22,45,0.82)',
    border: isHistory
      ? `1px solid ${PALETTE.gold}66`
      : `1px solid ${PALETTE.innerVoice}66`,
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    color: isHistory ? PALETTE.goldBright : PALETTE.innerVoice,
    fontFamily: FONT_SONG,
    fontSize: 34,
    fontWeight: 500,
    letterSpacing: '0.08em',
    whiteSpace: 'nowrap',
  };

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 120 }}>
      <div
        style={{
          position: 'absolute',
          bottom,
          left: 0,
          right: 0,
          display: 'flex',
          justifyContent: 'center',
          opacity,
          transform: `translateY(${translateY}px)`,
        }}
      >
        <div style={pillStyle}>{cue.text}</div>
      </div>
    </AbsoluteFill>
  );
};

export default CinematicSubtitle;
