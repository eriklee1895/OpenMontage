import React from 'react';
import { AbsoluteFill } from 'remotion';
import {PALETTE} from '../composables/colors';

interface Props {
  opacity?: number;
}

const FilmGrain: React.FC<Props> = ({ opacity = 0.06 }) => (
  <AbsoluteFill
    style={{
      pointerEvents: 'none',
      zIndex: 50,
    }}
  >
    <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <filter id="grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.9"
            numOctaves={4}
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      </defs>
      <rect
        width="100%"
        height="100%"
        fill={PALETTE.bgDeep}
        filter="url(#grain)"
        opacity={opacity}
        style={{ mixBlendMode: 'overlay' }}
      />
    </svg>
  </AbsoluteFill>
);

export default FilmGrain;
