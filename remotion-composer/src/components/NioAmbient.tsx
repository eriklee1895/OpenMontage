/**
 * NioAmbient — shared ambient motion layers for the dark-gold-cjk theme.
 *
 * These layers sit UNDER the data cards/tiles to prevent the "frozen black"
 * feeling. They're intentionally subtle (opacities in the 0.03-0.08 range) so
 * they read as "HUD texture" rather than as foreground elements.
 */
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";

// ---------------------------------------------------------------------------
// GoldParticles — tiny blurred gold dots drifting upward on sine paths
// ---------------------------------------------------------------------------
interface GoldParticlesProps {
  count?: number;
  color?: string;
  intensity?: number; // 0..1, scales opacity and size
  bgColor?: string;
}

export const GoldParticles: React.FC<GoldParticlesProps> = ({
  count = 24,
  color = "#D4AF37",
  intensity = 0.5,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const particles = [];
  for (let i = 0; i < count; i++) {
    // Deterministic seeds so React reconciliation stays cheap and no Math.random() in render
    const seed = (i * 9301 + 49297) % 233280;
    const px = ((seed / 233280) * 1920);
    const py = (((seed * 7) % 233280) / 233280) * 1100;
    const size = 2 + ((seed * 3) % 6);
    const spd = 10 + ((seed * 5) % 16);
    const y = (py - frame * spd * 0.4) % 1180 - 80; // drift upward
    const x = px + Math.sin(frame / (fps * (5 + (i % 5)))) * 14;
    const op = (0.18 + Math.sin(frame / (fps * 4) + i) * 0.12) * intensity;
    // Cycle gold / NIO blue / rice-paper for variety
    const c = i % 4 === 0 ? "#00B0FF" : i % 4 === 1 ? "#F5E6C8" : color;
    particles.push(
      <div key={i} style={{
        position: "absolute", left: x, top: y, width: size, height: size,
        borderRadius: "50%", background: c, opacity: op,
        filter: `blur(${Math.ceil(size / 2)}px)`,
        pointerEvents: "none",
      }} />
    );
  }
  return <AbsoluteFill style={{ pointerEvents: "none" }}>{particles}</AbsoluteFill>;
};

// ---------------------------------------------------------------------------
// SignalAccent — horizontal scan lines + diagonal light spears at the edges
//   (loosely patterned after CinematicRenderer.SignalTexture but more restrained)
// ---------------------------------------------------------------------------
interface SignalAccentProps {
  accent?: string;
  count?: number;       // number of horizontal lines
  opacity?: number;     // base opacity 0..1
  diagonals?: boolean;  // add diagonal light spears in corners
}

export const SignalAccent: React.FC<SignalAccentProps> = ({
  accent = "#D4AF37",
  count = 6,
  opacity = 0.06,
  diagonals = true,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const lines = [];
  for (let i = 0; i < count; i++) {
    const seed = (i * 159 + 31) % 233280;
    const top = ((seed / 233280) * 1080);
    const width = 80 + ((seed * 7) % 300);
    const side = i % 2 === 0 ? "left" : "right";
    const phase = Math.sin(frame * 0.06 + i * 0.85) * 0.5 + 0.5;
    const op = (0.02 + phase * opacity) * 0.8;
    lines.push(
      <div key={`h-${i}`} style={{
        position: "absolute",
        top,
        [side]: 40 + ((seed * 3) % 160),
        width,
        height: 1,
        background: `linear-gradient(90deg, ${side === "right" ? "transparent" : accent} 0%, ${accent} 50%, ${side === "right" ? accent : "transparent"} 100%)`,
        opacity: op,
        boxShadow: `0 0 8px ${accent}`,
        pointerEvents: "none",
      }} />
    );
  }

  // Subtle scanlines overlay (1px/5px stripes, very faint)
  const scanlines = (
    <div style={{
      position: "absolute", inset: 0,
      backgroundImage: `repeating-linear-gradient(0deg, rgba(245,230,200,0.035) 0px, rgba(245,230,200,0.035) 1px, transparent 1px, transparent 5px)`,
      pointerEvents: "none",
    }} />
  );

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {lines}
      {scanlines}
      {diagonals && (
        <>
          {/* Top-right diagonal blue spear */}
          <div style={{
            position: "absolute", top: -40, right: 200, width: 520, height: 2,
            background: `linear-gradient(90deg, transparent 0%, ${accent}66 50%, transparent 100%)`,
            transform: "rotate(-22deg)",
            transformOrigin: "right center",
            opacity: 0.08 + Math.sin(frame / (fps * 5.5)) * 0.04,
            boxShadow: `0 0 14px ${accent}88`,
            pointerEvents: "none",
          }} />
          <div style={{
            position: "absolute", top: -20, right: 40, width: 360, height: 1,
            background: `linear-gradient(90deg, transparent 0%, #00B0FF66 60%, transparent 100%)`,
            transform: "rotate(-18deg)",
            transformOrigin: "right center",
            opacity: 0.06 + Math.sin(frame / (fps * 6) + 1.2) * 0.03,
            boxShadow: `0 0 10px #00B0FF88`,
            pointerEvents: "none",
          }} />
        </>
      )}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// VignetteBreath — slow-pulsing vignette (used inside data cards, not global)
// ---------------------------------------------------------------------------
interface VignetteBreathProps {
  color?: string;
  strength?: number; // 0..1 base strength
  amount?: number;   // +/- oscillation amplitude
  periodSec?: number;
}

export const VignetteBreath: React.FC<VignetteBreathProps> = ({
  color = "rgba(0,0,0,",
  strength = 0.55,
  amount = 0.08,
  periodSec = 6,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const op = strength + Math.sin(frame / (fps * periodSec)) * amount;
  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        background: `radial-gradient(ellipse at center, transparent 40%, ${color}${op}) 100%)`,
      }}
    />
  );
};

// ---------------------------------------------------------------------------
// Breathing value helper — returns a value oscillating between base-amp and base+amp
// ---------------------------------------------------------------------------
export function useBreath(
  frame: number,
  fps: number,
  base: number,
  amp: number,
  periodSec = 3.5,
  phase = 0
): number {
  return base + Math.sin(frame / (fps * periodSec) + phase) * amp;
}
