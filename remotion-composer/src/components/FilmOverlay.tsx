/**
 * FilmOverlay — cinematic film grain, light leaks, vignette, subtle flicker.
 * Sits on top of footage to add texture and "film print" feel.
 */
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";

interface FilmOverlayProps {
  grainStrength?: number;    // 0-1, default 0.08
  flickerStrength?: number;  // 0-1, default 0.04
  lightLeak?: boolean;       // warm light leak in corners, default true
  lightLeakColor?: string;   // CSS color for the light leak gradient stop, default "rgba(255,160,60,0.35)"
  vignetteStrength?: number; // 0-1, default 0.6
  grainSize?: number;        // px size of grain tile, default 180
}

export const FilmOverlay: React.FC<FilmOverlayProps> = ({
  grainStrength = 0.08,
  flickerStrength = 0.04,
  lightLeak = true,
  lightLeakColor = "rgba(255,160,60,0.35)",
  vignetteStrength = 0.6,
  grainSize = 180,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Pseudo-random deterministic grain seed based on frame
  const grain = React.useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    const img = ctx.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i+1] = img.data[i+2] = v;
      img.data[i+3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL();
  }, []);

  const flicker = 1 - flickerStrength + (Math.sin(frame * 0.73) * 0.5 + 0.5) * flickerStrength;

  // Occasional light leak (warm orange flare from corner) pulsing slowly
  const leakPhase = Math.sin(frame / (fps * 3)) * 0.5 + 0.5;
  const leakOpacity = lightLeak ? leakPhase * leakPhase * 0.12 : 0;

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {/* Vignette */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,${vignetteStrength}) 100%)`,
        }}
      />
      {/* Film grain (animated via background-position shifting) */}
      <AbsoluteFill
        style={{
          backgroundImage: `url(${grain})`,
          backgroundSize: `${grainSize}px ${grainSize}px`,
          backgroundPosition: `${(frame * 13) % grainSize}px ${(frame * 17) % grainSize}px`,
          opacity: grainStrength,
          mixBlendMode: "overlay",
        }}
      />
      {/* Flicker */}
      <AbsoluteFill
        style={{
          background: "black",
          opacity: 1 - flicker,
        }}
      />
      {/* Warm light leak (top-right) */}
      {lightLeak && (
        <AbsoluteFill
          style={{
            background:
              `radial-gradient(ellipse at 85% 15%, ${lightLeakColor} 0%, transparent 45%)`,
            opacity: leakOpacity,
            mixBlendMode: "screen",
          }}
        />
      )}
    </AbsoluteFill>
  );
};
