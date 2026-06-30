import React from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

/**
 * DigitalRain — SHOWCASE SHOT 1
 *
 * 0-3.2s cold open: full-screen matrix-like rain of financial numbers
 * (83465, 255, 18.8, 482, 11.98, 4124, 2026, Q1, +112%, etc.) cascading
 * downward in random columns. At ~2.5s everything spring-converges to the
 * center of the screen, and at 3.2s the number 83,465 locks into place as
 * a big gold KineticKeyword-style impact.
 *
 * Designed for the opening cold-open before any narration starts.
 */
export const DigitalRain: React.FC<{
  convergeAt?: number; // seconds, default 2.5
  lockAt?: number; // seconds, default 3.0
  finalNumber?: string;
  bgColor?: string;
  rainColor?: string;
  accentColor?: string;
  finalColor?: string;
}> = ({
  convergeAt = 2.5,
  lockAt = 3.0,
  finalNumber = "83,465",
  bgColor = "#0A0A0C",
  rainColor = "#00B0FF",
  accentColor = "#00B0FF",
  finalColor = "#D4AF37",
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  // Stable pseudo-random sequence for columns
  const cols = React.useMemo(() => {
    const arr: {
      x: number;
      chars: string[];
      speed: number;
      startY: number;
      size: number;
      opacity: number;
      delay: number;
    }[] = [];
    const NUM_COLS = 56;
    const NUM_CHARS = 22;
    const pool = ["8", "3", "4", "6", "5", "2", "0", "1", "9", "7", "，", "."];
    const keywords = ["255", "18.8", "482", "Q1", "亿", "万", "+112%", "¥", "$", "NIO", "83,465"];
    let seed = 42;
    const rnd = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    for (let c = 0; c < NUM_COLS; c++) {
      const chars: string[] = [];
      for (let i = 0; i < NUM_CHARS; i++) {
        chars.push(rnd() < 0.12 ? keywords[Math.floor(rnd() * keywords.length)] : pool[Math.floor(rnd() * pool.length)]);
      }
      arr.push({
        x: (c / NUM_COLS) * width + rnd() * (width / NUM_COLS) - 10,
        chars,
        speed: 3 + rnd() * 8,
        startY: -rnd() * height,
        size: 14 + rnd() * 16,
        opacity: 0.25 + rnd() * 0.5,
        delay: rnd() * 0.8,
      });
    }
    return arr;
  }, [width, height]);

  const convergeFrame = convergeAt * fps;
  const lockFrame = lockAt * fps;

  // White flash at impact (frame == lockFrame ± 2)
  const flashIntensity = interpolate(
    frame,
    [lockFrame - 2, lockFrame, lockFrame + 3],
    [0, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  // Convergence strength: 0 = rain free-fall, 1 = all particles at center
  const converge = spring({
    frame: frame - convergeFrame * 0 + 0,
    fps,
    config: { damping: 14, stiffness: 80, mass: 1.2 },
    durationInFrames: Math.max(1, lockFrame - convergeFrame + 2),
  });
  const convergeStrength = frame < convergeFrame ? 0 : Math.min(1, (frame - convergeFrame) / (lockFrame - convergeFrame + 2));

  // Final number scale pop
  const finalScale = spring({
    frame: frame - lockFrame,
    fps,
    config: { damping: 8, stiffness: 220, mass: 0.8 },
  });

  const centerX = width / 2;
  const centerY = height / 2;

  return (
    <AbsoluteFill style={{ background: bgColor, overflow: "hidden" }}>
      {/* Falling characters */}
      {cols.map((col, ci) =>
        col.chars.map((ch, ri) => {
          const t = (frame - col.delay * fps) / fps;
          const y = col.startY + t * col.speed * 60;
          // Wrap around
          const wrappedY = ((y % (height + 200)) + height + 200) % (height + 200) - 100;

          // During converge, move each char toward center
          const cx = interpolate(convergeStrength, [0, 1], [col.x, centerX]);
          const cy = interpolate(convergeStrength, [0, 1], [wrappedY + ri * (col.size + 4), centerY]);
          const cSize = interpolate(convergeStrength, [0, 1], [col.size, col.size * 0.2]);
          const cOpacity = interpolate(convergeStrength, [0, 0.6, 1], [col.opacity, col.opacity * 0.3, 0]);

          return (
            <div
              key={`${ci}-${ri}`}
              style={{
                position: "absolute",
                left: cx,
                top: cy,
                fontFamily: '"JetBrains Mono", "SF Mono", monospace',
                fontSize: cSize,
                color: ri === 0 ? accentColor : rainColor,
                opacity: cOpacity,
                textShadow: `0 0 ${col.size / 2}px ${accentColor}55`,
                fontWeight: 600,
                transform: "translate(-50%, -50%)",
                willChange: "transform, opacity",
                whiteSpace: "nowrap",
              }}
            >
              {ch}
            </div>
          );
        })
      )}

      {/* Final big number slam at lockFrame */}
      {frame >= lockFrame - 2 && (
        <div
          style={{
            position: "absolute",
            left: centerX,
            top: centerY,
            transform: `translate(-50%, -50%) scale(${finalScale})`,
            fontFamily: '"Source Han Serif SC", "Songti SC", serif',
            fontWeight: 900,
            fontSize: 164,
            color: finalColor,
            letterSpacing: "0.05em",
            textShadow: `0 0 60px ${finalColor}AA, 0 0 120px ${finalColor}44`,
            opacity: finalScale,
            textAlign: "center",
          }}
        >
          {finalNumber}
          <div
            style={{
              fontSize: 40,
              color: "#F5E6C8",
              opacity: 0.85,
              marginTop: 16,
              fontWeight: 500,
              letterSpacing: "0.4em",
            }}
          >
            首次登顶
          </div>
        </div>
      )}

      {/* White flash */}
      {flashIntensity > 0 && (
        <AbsoluteFill
          style={{
            background: "#ffffff",
            opacity: flashIntensity * 0.9,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Vignette */}
      <AbsoluteFill
        style={{
          background: "radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,0.7) 100%)",
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};
