import { useEffect, useRef } from 'react';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

/**
 * Hook: sets canvas width/height to match its container's CSS size multiplied by DPR.
 * Caller passes a React refObject<HTMLCanvasElement>. The canvas is resized on mount
 * and whenever the window resizes. Returns nothing; use `ctx.scale(dpr, dpr)` in
 * draw logic, or pass `true` for `applyScale` to have the hook apply ctx.scale for you.
 */
export function useCanvasSetup(
  ref: React.RefObject<HTMLCanvasElement | null>,
  applyScale = false,
): void {
  const scaleRef = useRef(1);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      scaleRef.current = dpr;
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      if (applyScale) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      }
    };

    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [ref, applyScale]);
}

export function getDpr(): number {
  return typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
}
