import React, { useMemo } from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig, interpolate } from 'remotion';
import { PALETTE } from '../composables/colors';
import { FONT_SONG } from '../composables/fonts';

interface Props {
  durationFrames?: number;
}

const LIGHT_COLORS = [PALETTE.gold, '#ffffff', '#82b1ff'];
const NUM_LIGHTS = 300;

interface Light {
  x: number;
  y: number;
  color: string;
  size: number;
  phase: number;
}

const ModernCityNight: React.FC<Props> = ({ durationFrames = 240 }) => {
  const frame = useCurrentFrame();
  const { width: w, height: h } = useVideoConfig();

  const imgOpacity = interpolate(frame, [0, 30], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Character "秦" fades in later
  const charOpacity = interpolate(frame, [60, 120], [0, 0.35], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const lights: Light[] = useMemo(
    () =>
      Array.from({ length: NUM_LIGHTS }, () => ({
        x: Math.random() * w,
        // concentrated in lower third (buildings)
        y: h * 0.4 + Math.random() * h * 0.55,
        color: LIGHT_COLORS[Math.floor(Math.random() * LIGHT_COLORS.length)],
        size: 2 + Math.random() * 2,
        phase: Math.random() * Math.PI * 2,
      })),
    [w, h]
  );

  return (
    <AbsoluteFill style={{ zIndex: 5, background: '#060d18', overflow: 'hidden' }}>
      {/* City background image */}
      <AbsoluteFill style={{ opacity: imgOpacity }}>
        <Img
          src={staticFile('epic-qin/img_modern_city_night.png')}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </AbsoluteFill>

      {/* Building lights twinkle layer */}
      <AbsoluteFill>
        {lights.map((light, i) => {
          const flicker = 0.4 + Math.sin(frame * 0.05 + light.phase) * 0.3;
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: light.x - light.size / 2,
                top: light.y - light.size / 2,
                width: light.size,
                height: light.size,
                borderRadius: '50%',
                background: light.color,
                boxShadow: `0 0 ${light.size + 3}px ${light.color}`,
                opacity: flicker * imgOpacity,
              }}
            />
          );
        })}
      </AbsoluteFill>

      {/* Gold mist overlay */}
      <AbsoluteFill
        style={{
          background: `linear-gradient(180deg, transparent 0%, ${PALETTE.gold}08 50%, transparent 100%)`,
          pointerEvents: 'none',
          mixBlendMode: 'overlay',
        }}
      />

      {/* "秦" glass reflection on right side */}
      <div
        style={{
          position: 'absolute',
          right: '12%',
          top: '35%',
          fontFamily: FONT_SONG,
          fontSize: 150,
          color: PALETTE.gold,
          opacity: charOpacity,
          mixBlendMode: 'overlay',
          textShadow: `0 0 40px ${PALETTE.gold}`,
          transform: 'skewY(-3deg)',
          pointerEvents: 'none',
          lineHeight: 1,
        }}
      >
        秦
      </div>
    </AbsoluteFill>
  );
};

export default ModernCityNight;
