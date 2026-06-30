import React, { useRef, useEffect, useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig, interpolate } from 'remotion';
import { PALETTE } from '../composables/colors';

interface Props {
  durationFrames?: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  side: 'red' | 'gold';
  life: number;
  size: number;
  seed: number;
  sparkCooldown: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

function seededRand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

const TOTAL_RED = 1200;
const TOTAL_GOLD = 1300;

const ParticleArmyClash: React.FC<Props> = ({ durationFrames = 180 }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frame = useCurrentFrame();
  const { width: vw, height: vh } = useVideoConfig();

  // Mutable particle state — initialized once, updated every frame
  const particlesRef = useRef<Particle[] | null>(null);
  const sparksRef = useRef<Spark[]>([]);

  const initialParticles = useMemo<Particle[]>(() => {
    const rand = seededRand(5555);
    const ps: Particle[] = [];

    // Red (blood) particles — left 1/3–0.4, moving right
    for (let i = 0; i < TOTAL_RED; i++) {
      ps.push({
        x: rand() * vw * 0.4,
        y: rand() * vh,
        vx: 0.8 + rand() * 1.7, // 0.8–2.5
        vy: (rand() - 0.5) * 0.6, // ±0.3
        color: PALETTE.blood,
        side: 'red',
        life: 1,
        size: 2 + rand() * 1, // 2–3px
        seed: Math.floor(rand() * 10000),
        sparkCooldown: 0,
      });
    }

    // Gold particles — right 0.6–1.0, moving left
    for (let i = 0; i < TOTAL_GOLD; i++) {
      ps.push({
        x: vw * 0.6 + rand() * vw * 0.4,
        y: rand() * vh,
        vx: -(0.8 + rand() * 1.7), // -2.5 to -0.8
        vy: (rand() - 0.5) * 0.6,
        color: PALETTE.gold,
        side: 'gold',
        life: 1,
        size: 2 + rand() * 1,
        seed: Math.floor(rand() * 10000),
        sparkCooldown: 0,
      });
    }

    return ps;
  }, [vw, vh]);

  // Seed the mutable ref on first render
  if (particlesRef.current === null) {
    particlesRef.current = initialParticles.map((p) => ({ ...p }));
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const particles = particlesRef.current;
    if (!particles) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = vw * dpr;
    canvas.height = vh * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, vw, vh);

    const lf = frame;
    const clashX = vw / 2;
    const clashZone = 60;
    const fadeStart = durationFrames * 0.7;
    const fadeEnd = durationFrames;

    const sparkRand = seededRand(lf * 1337 + 42);

    // On first frame, reset all particles to deterministic initial positions
    if (lf === 0) {
      const initRand = seededRand(5555);
      for (const p of particles) {
        if (p.side === 'red') {
          p.x = initRand() * vw * 0.4;
          p.y = initRand() * vh;
          p.vx = 0.8 + initRand() * 1.7;
        } else {
          p.x = vw * 0.6 + initRand() * vw * 0.4;
          p.y = initRand() * vh;
          p.vx = -(0.8 + initRand() * 1.7);
        }
        p.vy = (initRand() - 0.5) * 0.6;
        p.life = 1;
        p.size = 2 + initRand() * 1;
        p.sparkCooldown = 0;
      }
      sparksRef.current = [];
    }

    // Advance particles
    for (const p of particles) {
      // Late-phase behavior
      const fadeT = lf > fadeStart ? (lf - fadeStart) / (fadeEnd - fadeStart) : 0;
      if (p.side === 'red') {
        p.life = interpolate(fadeT, [0, 1], [1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
      } else {
        // Gold pushes through: gradually reduce leftward velocity and add rightward bias
        if (lf > fadeStart) {
          p.vx = interpolate(fadeT, [0, 1], [p.vx, Math.abs(p.vx) * 0.5], {
            extrapolateRight: 'clamp',
          });
        }
      }

      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.995;
      p.vy *= 0.995;

      if (p.sparkCooldown > 0) p.sparkCooldown -= 1;

      // Clash spark spawn: particle is in clash zone and cooldown is 0
      if (
        Math.abs(p.x - clashX) < clashZone &&
        p.sparkCooldown <= 0 &&
        sparksRef.current.length < 600
      ) {
        // Spawn 1–2 sparks per collision entry
        const numSparks = 1 + (sparkRand() > 0.6 ? 1 : 0);
        for (let s = 0; s < numSparks; s++) {
          sparksRef.current.push({
            x: p.x,
            y: p.y,
            vx: (sparkRand() - 0.5) * 10,
            vy: (sparkRand() - 0.5) * 10,
            life: 20,
            maxLife: 20,
            color: sparkRand() > 0.5 ? '#ffffff' : PALETTE.forgeOrange,
            size: 3 + sparkRand() * 2,
          });
        }
        p.sparkCooldown = 8 + Math.floor(sparkRand() * 12);
      }

      // Draw particle
      if (p.life > 0.01) {
        ctx.globalAlpha = p.life;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      }
    }

    // Advance and draw sparks
    const aliveSparks: Spark[] = [];
    for (const s of sparksRef.current) {
      s.x += s.vx;
      s.y += s.vy;
      s.vx *= 0.94;
      s.vy *= 0.94;
      s.life -= 1;

      if (s.life > 0) {
        const alpha = s.life / s.maxLife;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * alpha, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.fill();
        aliveSparks.push(s);
      }
    }
    sparksRef.current = aliveSparks;

    ctx.globalAlpha = 1;
  }, [frame, vw, vh, durationFrames]);

  // Fade out the whole component in the last 10 frames
  const opacity = interpolate(
    frame,
    [durationFrames - 10, durationFrames],
    [1, 0],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    }
  );

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        zIndex: 25,
        opacity,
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

export default ParticleArmyClash;
