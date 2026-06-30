import React, { useRef, useEffect, useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import {PALETTE} from '../composables/colors';

type Mode = 'war' | 'system' | 'ending';

interface Props {
  mode?: Mode;
  density?: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  seed: number;
}

function seededRand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

function getConfig(mode: Mode, density: number) {
  switch (mode) {
    case 'war':
      return {
        count: Math.floor(300 * density),
        colors: [PALETTE.forgeOrange, PALETTE.blood, PALETTE.gold],
        speedMul: 1,
        amp: 3,
      };
    case 'system':
      return {
        count: Math.floor(200 * density),
        colors: [PALETTE.gold, PALETTE.goldBright],
        speedMul: 0.4,
        amp: 2,
      };
    case 'ending':
      return {
        count: Math.floor(150 * density),
        colors: ['#e0e0f0', '#b0c0ff', '#ffffff'],
        speedMul: 0.25,
        amp: 1.5,
      };
  }
}

const EmberParticles: React.FC<Props> = ({ mode = 'war', density = 1 }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frame = useCurrentFrame();
  const { width: vw, height: vh } = useVideoConfig();

  const config = useMemo(() => getConfig(mode, density), [mode, density]);

  const particles = useMemo<Particle[]>(() => {
    const rand = seededRand(mode === 'war' ? 1337 : mode === 'system' ? 4242 : 7777);
    const { count, colors } = config;
    const ps: Particle[] = [];
    for (let i = 0; i < count; i++) {
      ps.push({
        x: rand() * vw,
        y: rand() * vh,
        vx: (rand() - 0.5) * 0.3,
        vy: -(0.3 + rand() * 1.0),
        life: rand() * 200,
        maxLife: 120 + rand() * 80,
        color: colors[Math.floor(rand() * colors.length)],
        size: 1 + rand() * 2,
        seed: Math.floor(rand() * 1000),
      });
    }
    return ps;
  }, [config, vw, vh]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = vw * dpr;
    canvas.height = vh * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, vw, vh);

    const { speedMul, amp } = config;

    for (const p of particles) {
      const age = (frame + p.seed) % p.maxLife;
      const t = age / p.maxLife;

      const y = p.y - age * p.vy * speedMul;
      const x = p.x + Math.sin(age * 0.05 + p.seed) * amp;

      let alpha: number;
      if (t < 0.1) {
        alpha = t / 0.1;
      } else if (t > 0.7) {
        alpha = (1 - t) / 0.3;
      } else {
        alpha = 1;
      }

      const drawX = ((x % vw) + vw) % vw;
      const drawY = ((y % vh) + vh) % vh;

      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(drawX, drawY, p.size, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
    }

    ctx.globalAlpha = 1;
  }, [frame, particles, config, vw, vh]);

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        zIndex: 40,
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: vw,
          height: vh,
          display: 'block',
        }}
      />
    </AbsoluteFill>
  );
};

export default EmberParticles;
