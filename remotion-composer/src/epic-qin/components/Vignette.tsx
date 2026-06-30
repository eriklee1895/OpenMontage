import React from 'react';
import { AbsoluteFill } from 'remotion';
import {PALETTE} from '../composables/colors';

interface Props {
  strength?: number;
}

const Vignette: React.FC<Props> = ({ strength = 0.45 }) => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(ellipse at center, transparent 30%, rgba(0,0,0,${strength}) 100%)`,
      pointerEvents: 'none',
      zIndex: 50,
    }}
  />
);

export default Vignette;
