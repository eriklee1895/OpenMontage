import React, { useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame, interpolate, spring, useVideoConfig } from 'remotion';
import { PALETTE } from '../composables/colors';
import { FONT_KAI, FONT_SONG } from '../composables/fonts';

interface Props {
  durationFrames?: number;
}

const POSITIONS: [number, number][] = [
  [200, 200],
  [500, 400],
  [1400, 180],
  [1600, 500],
  [400, 800],
  [1200, 700],
  [800, 300],
];

const VARIANTS = ['馬', '駡', '嗎', '媽', '瑪', '碼', '獁'];

const CENTER_X = 960;
const CENTER_Y = 540;

const CharacterUnification: React.FC<Props> = ({ durationFrames = 300 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Deterministic random rotations seeded by index
  const rotations = useMemo(
    () => [-18, 12, -25, 8, -8, 22, -15],
    []
  );

  // Phase 1+2: scatter characters (0-170)
  const scatteredChars = POSITIONS.map(([x, y], i) => {
    const flyStart = 120;
    const flyEnd = 170;

    const tx = interpolate(frame, [flyStart, flyEnd], [x, CENTER_X], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const ty = interpolate(frame, [flyStart, flyEnd], [y, CENTER_Y], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const charOpacity = interpolate(frame, [flyStart, flyEnd], [1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const charScale = interpolate(frame, [flyStart, flyEnd], [1, 2], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });

    // Hide before frame 0 or after flyEnd
    const visible = frame < flyEnd;

    if (!visible) return null;

    return (
      <div
        key={i}
        style={{
          position: 'absolute',
          left: tx,
          top: ty,
          transform: `translate(-50%, -50%) rotate(${rotations[i]}deg) scale(${charScale})`,
          color: PALETTE.textDim,
          fontSize: 110,
          fontFamily: FONT_KAI,
          opacity: charOpacity,
          whiteSpace: 'nowrap',
          userSelect: 'none',
        }}
      >
        {VARIANTS[i]}
      </div>
    );
  });

  // Phase 3: unified big character (170 onwards)
  const unifiedStart = 170;
  const unifiedVisible = frame >= unifiedStart;
  const springVal = spring({
    frame: frame - unifiedStart,
    fps,
    config: { damping: 12, stiffness: 120, mass: 1.2 },
  });
  const bigScale = springVal; // 0->1

  // Fade out last 30 frames
  const fadeOut = interpolate(
    frame,
    [durationFrames - 30, durationFrames],
    [1, 0],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    }
  );

  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {scatteredChars}
      {unifiedVisible && (
        <>
          {/* Radial glow behind the big character */}
          <div
            style={{
              position: 'absolute',
              left: CENTER_X,
              top: CENTER_Y,
              width: 800,
              height: 800,
              borderRadius: '50%',
              background: `radial-gradient(circle, ${PALETTE.gold}44, transparent 70%)`,
              transform: 'translate(-50%, -50%)',
              opacity: fadeOut * 0.8,
            }}
          />
          {/* Big unified character */}
          <div
            style={{
              position: 'absolute',
              left: CENTER_X,
              top: CENTER_Y,
              transform: `translate(-50%, -50%) scale(${bigScale})`,
              fontFamily: FONT_SONG,
              fontSize: 240,
              color: PALETTE.goldBright,
              fontWeight: 900,
              textShadow: `0 0 20px ${PALETTE.gold}, 0 0 60px ${PALETTE.gold}88, 0 4px 8px rgba(0,0,0,0.6)`,
              opacity: fadeOut,
              whiteSpace: 'nowrap',
              userSelect: 'none',
            }}
          >
            馬
          </div>
        </>
      )}
    </AbsoluteFill>
  );
};

export default CharacterUnification;
