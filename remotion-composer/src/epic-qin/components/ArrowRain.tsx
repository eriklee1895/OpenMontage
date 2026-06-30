import React, { useRef, useEffect, useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { PALETTE } from '../composables/colors';

interface Props {
  density?: number;
}

interface Arrow {
  x: number;
  y: number;
  depth: number;
}

function seededRand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

const ArrowRain: React.FC<Props> = ({ density = 1 }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frame = useCurrentFrame();
  const { width: vw, height: vh } = useVideoConfig();

  const count = Math.floor(300 * density);

  // Mutable arrow state — initialized on first render, updated each frame
  const arrowsRef = useRef<Arrow[] | null>(null);

  const initialArrows = useMemo<Arrow[]>(() => {
    const rand = seededRand(9001);
    const arr: Arrow[] = [];
    for (let i = 0; i < count; i++) {
      arr.push({
        x: rand() * vw - vw * 0.2,
        y: rand() * vh * 1.5 - vh * 0.2,
        depth: 0.2 + rand() * 0.8,
      });
    }
    return arr;
  }, [count, vw, vh]);

  // Lazily seed the mutable ref once
  if (arrowsRef.current === null) {
    arrowsRef.current = initialArrows.map((a) => ({ ...a }));
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const arrows = arrowsRef.current;
    if (!arrows) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = vw * dpr;
    canvas.height = vh * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, vw, vh);

    const resetRand = seededRand(frame * 31 + 7);

    for (const a of arrows) {
      // Advance position
      a.x += a.depth * 28;
      a.y += a.depth * 20;

      // If arrow exits screen (bottom-right), reset to top with new random x
      if (a.x > vw + 50 || a.y > vh + 50) {
        a.x = resetRand() * vw - vw * 0.2;
        a.y = -50;
        a.depth = 0.2 + resetRand() * 0.8;
      }

      const { x, y, depth } = a;

      // Shaft
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 18 * depth, y - 12 * depth);
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 1 + depth * 1.5;
      ctx.stroke();

      // Arrowhead triangle
      ctx.fillStyle = PALETTE.goldBright;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 6 * depth, y - 10 * depth);
      ctx.lineTo(x - 12 * depth, y - 4 * depth);
      ctx.closePath();
      ctx.fill();
    }
  }, [frame, vw, vh]);

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        zIndex: 30,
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

export default ArrowRain;
