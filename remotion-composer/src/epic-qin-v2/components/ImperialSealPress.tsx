import React, { useMemo } from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import PALETTE from '../composables/colors';
import { FONT_SONG } from '../composables/fonts';

interface Props {
  durationFrames?: number;
  text?: string;
}

// Pre-generated splash particles (deterministic positions)
function makeSplashParticles() {
  // Simple LCG for reproducibility
  let seed = 42;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) & 0xffffffff;
    return (seed >>> 0) / 0xffffffff;
  };
  const particles: {
    angle: number;
    dist: number;
    size: number;
    shape: 'circle' | 'rect';
    rot: number;
  }[] = [];
  for (let i = 0; i < 18; i++) {
    particles.push({
      angle: rnd() * Math.PI * 2,
      dist: 40 + rnd() * 80,
      size: 4 + rnd() * 14,
      shape: rnd() > 0.4 ? 'circle' : 'rect',
      rot: rnd() * 360,
    });
  }
  return particles;
}

const ImperialSealPress: React.FC<Props> = ({
  durationFrames = 90,
  text = '受命于天 既寿永昌',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const splashParticles = useMemo(() => makeSplashParticles(), []);

  // Seal entrance: spring fall from above, 0..40 frames
  const s = spring({
    frame,
    fps,
    config: { damping: 10, stiffness: 180 },
    durationInFrames: 40,
  });
  const sealScale = interpolate(s, [0, 0.7, 1], [0.5, 1.55, 1.0]);
  const sealRotate = interpolate(s, [0, 1], [-5, 0]);
  const sealOpacity = interpolate(frame, [0, 8], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const sealTranslateY = interpolate(s, [0, 1], [-200, 0]);

  // Red ink splash: particles fly outward frames 25..45
  const splashProgress = interpolate(frame, [25, 45], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const splashOpacity = interpolate(frame, [25, 38, 55], [0, 0.9, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Hold period opacity: frames 40..durationFrames-10 fully visible
  const exitStart = durationFrames - 10;
  const exitOpacity = interpolate(frame, [exitStart, durationFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Text glow that intensifies after landing
  const textGlow = interpolate(frame, [30, 50], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const overallOpacity = sealOpacity * exitOpacity;

  // Seal is ~400px wide to fit 8 seal-script chars (2 rows x 4 cols)
  const sealSize = 400;

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'center',
        alignItems: 'center',
        background: '#000',
        pointerEvents: 'none',
        zIndex: 90,
      }}
    >
      {/* Splash particles */}
      {splashParticles.map((p, i) => {
        const dist = p.dist * splashProgress;
        const x = Math.cos(p.angle) * dist;
        const y = Math.sin(p.angle) * dist + 8; // bias slightly downward
        const size = p.size * (1 - splashProgress * 0.5);
        const isRect = p.shape === 'rect';
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: isRect ? size * 1.6 : size,
              height: isRect ? size * 0.6 : size,
              marginLeft: isRect ? -(size * 1.6) / 2 : -size / 2,
              marginTop: isRect ? -(size * 0.6) / 2 : -size / 2,
              borderRadius: isRect ? 2 : '50%',
              background: i % 3 === 0 ? PALETTE.sealRed : PALETTE.blood,
              transform: `translate(${x}px, ${y}px) rotate(${p.rot + splashProgress * 90}deg)`,
              opacity: splashOpacity * (1 - splashProgress * 0.5),
              boxShadow: `0 0 8px ${PALETTE.sealRed}88`,
            }}
          />
        );
      })}

      {/* Main seal */}
      <div
        style={{
          width: sealSize,
          height: sealSize,
          background: PALETTE.sealRed,
          border: `6px solid ${PALETTE.gold}`,
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gridTemplateRows: 'repeat(2, 1fr)',
          padding: 20,
          boxShadow: `0 0 80px ${PALETTE.sealRed}88, inset 0 0 40px ${PALETTE.blood}99, 0 0 ${60 + textGlow * 60}px ${PALETTE.goldBright}44`,
          opacity: overallOpacity,
          transform: `translateY(${sealTranslateY}px) scale(${sealScale}) rotate(${sealRotate}deg)`,
          transformOrigin: 'center center',
        }}
      >
        {text.split('').map((char, i) => (
          <div
            key={i}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span
              style={{
                fontFamily: FONT_SONG,
                fontSize: 72,
                color: '#fff',
                fontWeight: 900,
                lineHeight: 1,
                textShadow: `0 0 ${textGlow * 20}px ${PALETTE.goldBright}`,
              }}
            >
              {char}
            </span>
          </div>
        ))}
      </div>

      {/* Subtle ground shadow */}
      <div
        style={{
          position: 'absolute',
          bottom: '28%',
          left: '50%',
          transform: 'translateX(-50%)',
          width: sealSize * 1.2,
          height: 20,
          borderRadius: '50%',
          background: `radial-gradient(ellipse, ${PALETTE.sealRed}66 0%, transparent 70%)`,
          opacity: overallOpacity * 0.6 * s,
        }}
      />
    </AbsoluteFill>
  );
};

export default ImperialSealPress;
