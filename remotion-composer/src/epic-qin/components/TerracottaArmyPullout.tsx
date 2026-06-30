import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig, interpolate } from 'remotion';

interface Props {
  durationFrames?: number;
}

const ROWS = 25;
const COLS = 32;

const TerracottaArmyPullout: React.FC<Props> = ({ durationFrames = 300 }) => {
  const frame = useCurrentFrame();
  const { width: w, height: h } = useVideoConfig();
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  const cameraTilt = interpolate(frame, [0, durationFrames], [0, 1], {
    extrapolateRight: 'clamp',
  });

  // Color shift: warm earth -> cool blue-gray
  const colorShift = interpolate(
    frame,
    [durationFrames * 0.6, durationFrames],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );
  const r = Math.round(107 + (58 - 107) * colorShift);
  const g = Math.round(68 + (74 - 68) * colorShift);
  const b = Math.round(35 + (90 - 35) * colorShift);
  const figureColor = `rgb(${r},${g},${b})`;

  const rowSpacing = h * 0.022;
  const colSpacing = w * 0.022;
  const groundY = h * 0.4;

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Sky / background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    if (colorShift < 0.5) {
      const t = colorShift / 0.5;
      bgGrad.addColorStop(0, lerpColor('#2a1a0a', '#1a2535', t));
      bgGrad.addColorStop(1, lerpColor('#1a0e05', '#0c1a2e', t));
    } else {
      const t = (colorShift - 0.5) / 0.5;
      bgGrad.addColorStop(0, lerpColor('#1a2535', '#0d1520', t));
      bgGrad.addColorStop(1, lerpColor('#0c1a2e', '#060d18', t));
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Ground plane
    const groundGrad = ctx.createLinearGradient(0, groundY, 0, h);
    groundGrad.addColorStop(0, `rgba(${r},${g},${b},0.15)`);
    groundGrad.addColorStop(0.3, `rgba(${r},${g},${b},0.35)`);
    groundGrad.addColorStop(
      1,
      `rgba(${Math.floor(r * 0.6)},${Math.floor(g * 0.6)},${Math.floor(b * 0.6)},0.6)`
    );
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, groundY, w, h - groundY);

    // Horizon line (fade out as camera tilts up)
    const horizonAlpha = interpolate(cameraTilt, [0, 0.6], [0.6, 0.08], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    ctx.strokeStyle = `rgba(${r},${g},${b},${horizonAlpha})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(w, groundY);
    ctx.stroke();

    ctx.fillStyle = figureColor;

    // Draw back-to-front so front rows occlude back rows
    for (let row = ROWS - 1; row >= 0; row--) {
      const depth = row / (ROWS - 1); // 0 = front, 1 = back
      const parallaxY = cameraTilt * row * rowSpacing * 0.6;
      const spreadFactor = cameraTilt * 0.012 * (ROWS - row);

      for (let col = 0; col < COLS; col++) {
        const colOffset = col - COLS / 2;
        const baseX = colOffset * colSpacing + w / 2;
        const x = baseX + colOffset * colSpacing * spreadFactor;
        const baseY = h * 0.48 + row * rowSpacing;
        const y = baseY - parallaxY;

        const size = (3 + (ROWS - row) * 0.45) * (1 - cameraTilt * 0.45);

        // Atmospheric fade for distant rows
        const alpha = interpolate(depth, [0.55, 1], [1, 0.25], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        ctx.globalAlpha = alpha;

        // Body (rectangle)
        ctx.fillRect(x - size / 2, y - size * 2, size, size * 2);
        // Head (circle)
        ctx.beginPath();
        ctx.arc(x, y - size * 2 - size * 0.35, size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // Atmospheric haze near horizon
    const hazeGrad = ctx.createLinearGradient(0, groundY - 40, 0, groundY + 80);
    hazeGrad.addColorStop(0, 'rgba(0,0,0,0)');
    hazeGrad.addColorStop(
      0.5,
      `rgba(${Math.floor((r + 58) / 2)},${Math.floor((g + 74) / 2)},${Math.floor((b + 90) / 2)},0.12)`
    );
    hazeGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hazeGrad;
    ctx.fillRect(0, groundY - 40, w, 120);
  });

  return (
    <AbsoluteFill style={{ zIndex: 5 }}>
      <canvas ref={canvasRef} style={{ width: w, height: h, display: 'block' }} />
    </AbsoluteFill>
  );
};

function lerpColor(hexA: string, hexB: string, t: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return `rgb(${Math.round(a.r + (b.r - a.r) * t)},${Math.round(a.g + (b.g - a.g) * t)},${Math.round(a.b + (b.b - a.b) * t)})`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const v = hex.replace('#', '');
  return {
    r: parseInt(v.substring(0, 2), 16),
    g: parseInt(v.substring(2, 4), 16),
    b: parseInt(v.substring(4, 6), 16),
  };
}

export default TerracottaArmyPullout;
