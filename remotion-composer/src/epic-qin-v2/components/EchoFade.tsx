import React, { useMemo } from 'react';
import {
  AbsoluteFill,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import PALETTE from '../composables/colors';
import { FONT_SONG } from '../composables/fonts';

interface Props {
  durationFrames?: number;
}

interface Particle {
  x: number;
  y: number;
  size: number;
  seed: number;
  speed: number;
  drift: number;
}

function seededRand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

function makeParticles(count: number): Particle[] {
  const rand = seededRand(5050);
  const ps: Particle[] = [];
  for (let i = 0; i < count; i++) {
    ps.push({
      x: rand() * 100,
      y: rand() * 100,
      size: 1 + rand() * 3,
      seed: Math.floor(rand() * 10000),
      speed: 0.2 + rand() * 0.6,
      drift: (rand() - 0.5) * 0.3,
    });
  }
  return ps;
}

const EchoFade: React.FC<Props> = ({ durationFrames = 240 }) => {
  const frame = useCurrentFrame();
  const { width: vw, height: vh } = useVideoConfig();

  const particles = useMemo(() => makeParticles(80), []);

  // Layer 1 (terracotta): opacity 1→0 over first 120 frames
  const terracottaOpacity = interpolate(frame, [0, 120], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Layer 2 (modern city): opacity 0→1 over frames 60-180
  const modernOpacity = interpolate(frame, [60, 180], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Golden 秦 character: appears in last 40 frames, peaking then fading
  const qinStart = durationFrames - 40;
  const qinProgress = interpolate(frame, [qinStart, qinStart + 15, qinStart + 30, durationFrames], [0, 0.6, 0.5, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Particle color transition: terracotta brown → gold → cool blue/white as we cross-fade
  const colorProgress = interpolate(frame, [0, 60, 140, durationFrames], [0, 0.3, 0.8, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  function lerpColor(a: [number, number, number], b: [number, number, number], t: number): string {
    const r = Math.round(a[0] + (b[0] - a[0]) * t);
    const g = Math.round(a[1] + (b[1] - a[1]) * t);
    const bl = Math.round(a[2] + (b[2] - a[2]) * t);
    return `rgb(${r},${g},${bl})`;
  }

  const brownColor: [number, number, number] = [107, 68, 35];
  const goldColor: [number, number, number] = [245, 215, 138];
  const coolColor: [number, number, number] = [180, 200, 255];

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 60 }}>
      {/* Layer 1: Terracotta army pit */}
      <AbsoluteFill style={{ opacity: terracottaOpacity }}>
        <Img
          src={staticFile('epic-qin-v2/img_terracotta_army_pit.png')}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
        {/* Slight warm grade on terracotta */}
        <AbsoluteFill
          style={{
            background: `linear-gradient(180deg, rgba(107,68,35,0.2) 0%, transparent 50%, rgba(0,0,0,0.3) 100%)`,
          }}
        />
      </AbsoluteFill>

      {/* Layer 2: Modern city night */}
      <AbsoluteFill style={{ opacity: modernOpacity }}>
        <Img
          src={staticFile('epic-qin-v2/img_modern_city_night.png')}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
        {/* Cool blue grade on modern */}
        <AbsoluteFill
          style={{
            background: `linear-gradient(180deg, rgba(12,26,46,0.3) 0%, transparent 40%, rgba(0,0,0,0.2) 100%)`,
          }}
        />
      </AbsoluteFill>

      {/* Transition light leak: gold flash during cross-fade peak */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(ellipse at center, ${PALETTE.goldBright}33 0%, transparent 60%)`,
          opacity: interpolate(frame, [80, 110, 150], [0, 0.5, 0], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          }),
          mixBlendMode: 'screen',
        }}
      />

      {/* Color-transitioning particles */}
      {particles.map((p, i) => {
        const age = (frame * p.speed + p.seed) % 300;
        const t = age / 300;
        const y = ((p.y / 100) * vh - age * p.speed * 0.8 + vh) % vh;
        const x = ((p.x / 100) * vw + Math.sin(age * 0.02 + p.seed) * 20 * p.drift + vw) % vw;

        let alpha: number;
        if (t < 0.1) alpha = t / 0.1;
        else if (t > 0.8) alpha = (1 - t) / 0.2;
        else alpha = 1;

        // Pick color based on global colorProgress
        let particleColor: string;
        if (colorProgress < 0.5) {
          const localT = colorProgress / 0.5;
          particleColor = lerpColor(brownColor, goldColor, localT);
        } else {
          const localT = (colorProgress - 0.5) / 0.5;
          particleColor = lerpColor(goldColor, coolColor, localT);
        }

        const size = p.size * (1 + Math.sin(frame * 0.1 + p.seed) * 0.2);

        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: x,
              top: y,
              width: size,
              height: size,
              borderRadius: '50%',
              background: particleColor,
              opacity: alpha * 0.7,
              boxShadow: `0 0 ${size * 3}px ${particleColor}`,
            }}
          />
        );
      })}

      {/* Golden 秦 character in upper third — last 40 frames */}
      <AbsoluteFill
        style={{
          justifyContent: 'flex-start',
          alignItems: 'center',
          paddingTop: '15%',
        }}
      >
        <div
          style={{
            fontFamily: FONT_SONG,
            fontSize: 120,
            color: PALETTE.goldBright,
            fontWeight: 900,
            textShadow: `0 0 60px ${PALETTE.gold}`,
            opacity: qinProgress,
            letterSpacing: '0.1em',
          }}
        >
          秦
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export default EchoFade;
