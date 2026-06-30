import React, { useMemo } from 'react';
import {
  AbsoluteFill,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import PALETTE from '../composables/colors';

interface Props {
  durationFrames?: number;
}

interface Particle {
  x: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  seed: number;
}

interface Shard {
  x: number;
  w: number;
  h: number;
  rot: number;
  rotSpeed: number;
  delay: number;
  duration: number;
}

function seededRand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

function makeParticles(count: number): Particle[] {
  const rand = seededRand(9090);
  const colors = [PALETTE.forgeOrange, PALETTE.goldBright, '#ff8844', '#ffcc66', PALETTE.blood];
  const ps: Particle[] = [];
  for (let i = 0; i < count; i++) {
    ps.push({
      x: rand() * 100, // percentage
      vx: (rand() - 0.5) * 0.15,
      vy: 0.4 + rand() * 1.2, // upward speed (screen coords go down, so negative)
      size: 2 + rand() * 4,
      life: rand() * 100,
      maxLife: 80 + rand() * 80,
      color: colors[Math.floor(rand() * colors.length)],
      seed: Math.floor(rand() * 10000),
    });
  }
  return ps;
}

function makeShards(count: number): Shard[] {
  const rand = seededRand(7070);
  const shards: Shard[] = [];
  for (let i = 0; i < count; i++) {
    shards.push({
      x: rand() * 100,
      w: 40 + rand() * 80,
      h: 8 + rand() * 16,
      rot: rand() * 360,
      rotSpeed: (rand() - 0.5) * 4,
      delay: rand() * 60,
      duration: 120 + rand() * 80,
    });
  }
  return shards;
}

const FlameToAsh: React.FC<Props> = ({ durationFrames = 300 }) => {
  const frame = useCurrentFrame();
  const { width: vw, height: vh } = useVideoConfig();

  const particles = useMemo(() => makeParticles(50), []);
  const shards = useMemo(() => makeShards(5), []);

  // Bottom flame glow: ramps up over 60 frames
  const glowOpacity = interpolate(frame, [0, 60], [0, 0.7], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Overall exit fade (last 30 frames)
  const exitStart = durationFrames - 30;
  const exitOpacity = interpolate(frame, [exitStart, durationFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        zIndex: 45,
      }}
    >
      {/* Bottom flame glow gradient */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(ellipse 120% 60% at 50% 120%, ${PALETTE.forgeOrange}cc 0%, ${PALETTE.blood}66 30%, transparent 70%)`,
          opacity: glowOpacity * exitOpacity,
          mixBlendMode: 'screen',
        }}
      />

      {/* Secondary hotter glow */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(ellipse 80% 40% at 50% 110%, #ffaa44aa 0%, ${PALETTE.forgeOrange}44 40%, transparent 70%)`,
          opacity: glowOpacity * 0.8 * exitOpacity,
          mixBlendMode: 'screen',
        }}
      />

      {/* Ember particles (rising from bottom) */}
      {particles.map((p, i) => {
        const age = (frame + p.seed) % p.maxLife;
        const t = age / p.maxLife;

        // Start from bottom, rise upward
        const startY = vh + 20;
        const y = startY - age * p.vy * 2.5;
        const drift = Math.sin(age * 0.04 + p.seed) * 30;
        const x = (p.x / 100) * vw + drift + age * p.vx;

        let alpha: number;
        if (t < 0.15) {
          alpha = t / 0.15;
        } else if (t > 0.6) {
          alpha = (1 - t) / 0.4;
        } else {
          alpha = 1;
        }
        alpha *= exitOpacity;

        const flickerSize = p.size * (1 + Math.sin(frame * 0.3 + p.seed) * 0.3);

        return (
          <div
            key={`p-${i}`}
            style={{
              position: 'absolute',
              left: x,
              top: y,
              width: flickerSize,
              height: flickerSize,
              borderRadius: '50%',
              background: p.color,
              opacity: alpha,
              boxShadow: `0 0 ${flickerSize * 3}px ${p.color}`,
            }}
          />
        );
      })}

      {/* Bamboo shards falling from top */}
      {shards.map((shard, i) => {
        const shardFrame = frame - shard.delay;
        if (shardFrame < 0 || shardFrame > shard.duration) return null;
        const t = shardFrame / shard.duration;

        // Falling from top (-50px) to bottom (vh + 50px)
        const y = -50 + t * (vh + 100);
        const swayX = Math.sin(shardFrame * 0.03 + i * 2) * 40;
        const x = (shard.x / 100) * vw + swayX;
        const rot = shard.rot + shardFrame * shard.rotSpeed;

        let alpha: number;
        if (t < 0.1) {
          alpha = t / 0.1 * 0.6;
        } else if (t > 0.7) {
          alpha = 0.6 * (1 - (t - 0.7) / 0.3);
        } else {
          alpha = 0.6;
        }
        // Burning darkening: shift from bamboo-brown to charred black as it falls
        const burnT = Math.min(1, t * 1.5);
        const r = Math.round(139 - burnT * 90);
        const g = Math.round(115 - burnT * 80);
        const b = Math.round(85 - burnT * 60);
        const shardColor = `rgb(${r},${g},${b})`;

        // Glowing ember edges as it burns
        const glowR = Math.round(212 * burnT);
        const glowG = Math.round(80 * burnT);
        const edgeGlow = burnT > 0.3
          ? `0 0 8px rgba(${glowR},${glowG},20,0.8)`
          : 'none';

        return (
          <div
            key={`s-${i}`}
            style={{
              position: 'absolute',
              left: x,
              top: y,
              width: shard.w,
              height: shard.h,
              background: shardColor,
              opacity: alpha * exitOpacity,
              transform: `rotate(${rot}deg)`,
              borderRadius: 2,
              boxShadow: edgeGlow,
            }}
          />
        );
      })}

      {/* Heat haze shimmer line at bottom */}
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: 200,
          background: `linear-gradient(to top, rgba(255,150,50,0.15) 0%, transparent 100%)`,
          opacity: glowOpacity * exitOpacity,
          filter: 'blur(4px)',
        }}
      />
    </AbsoluteFill>
  );
};

export default FlameToAsh;
