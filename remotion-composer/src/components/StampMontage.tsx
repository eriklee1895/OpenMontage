import React from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

/** A single red/gold seal "stamp" that slams down at a given frame */
const Stamp: React.FC<{
  text: string;
  atFrame: number;
  x: number; // percent 0-100
  y: number; // percent 0-100
  size: number; // px
  rotation: number; // deg
  color: string;
}> = ({ text, atFrame, x, y, size, rotation, color }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const local = frame - atFrame;
  if (local < -4) return null;

  // slam animation: scale 2.5 -> 1.0 with a bounce
  const scale = spring({
    frame: local,
    fps,
    from: 2.8,
    to: 1,
    config: { damping: 6, stiffness: 400, mass: 0.6 },
  });
  const opacity = interpolate(local, [-4, 0], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  // Ink-burst ring
  const burst = interpolate(local, [0, 8, 18], [0, 30, 48], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const burstOpacity = interpolate(local, [0, 6, 18], [0.6, 0.35, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        left: `${x}%`,
        top: `${y}%`,
        transform: `translate(-50%, -50%) scale(${scale}) rotate(${rotation}deg)`,
        opacity,
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      {/* Ink burst halo */}
      <div
        style={{
          position: "absolute",
          inset: -burst,
          borderRadius: "8px",
          background: color,
          opacity: burstOpacity * 0.4,
          filter: "blur(8px)",
        }}
      />
      {/* Stamp body */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          border: `6px solid ${color}`,
          borderRadius: 6,
          background: `${color}18`,
          boxShadow: `0 0 24px ${color}88 inset, 0 0 20px ${color}44`,
        }}
      />
      {/* Stamp text */}
      <div
        style={{
          position: "relative",
          color,
          fontFamily: '"Source Han Serif SC", "Songti SC", serif',
          fontWeight: 900,
          fontSize: size * 0.28,
          letterSpacing: "0.05em",
          textAlign: "center",
          textShadow: `0 0 8px ${color}`,
          lineHeight: 1.15,
          padding: 6,
        }}
      >
        {text}
      </div>
    </div>
  );
};

/**
 * StampMontage — SHOWCASE SHOT 3
 *
 * A rapid-fire sequence of 6 red/gold seals slamming onto a rice-paper
 * background, each a key data point from the quarter. The final stamp
 * is the climactic "向上的路" seal that center-screens.
 */
export const StampMontage: React.FC<{
  stamps?: { text: string; x: number; y: number; size?: number; color?: string; rotation?: number; delayFrames?: number }[];
  finalStamp?: { text: string; sub?: string };
  bgColor?: string;
  paperColor?: string;
}> = ({
  stamps,
  finalStamp = { text: "向上", sub: "NIO · 2026" },
  bgColor = "#F5E6C8",
  paperColor = "#F5E6C8",
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Default stamps: 6 quarter-highlights in a grid pattern
  const defaultStamps = [
    { text: "255.3\n亿", x: 16, y: 22, size: 180, rotation: -5, color: "#C8102E" },
    { text: "18.8%", x: 82, y: 20, size: 170, rotation: 4, color: "#00A86B" },
    { text: "83,465\n辆", x: 20, y: 75, size: 170, rotation: 3, color: "#00B0FF" },
    { text: "482亿", x: 80, y: 72, size: 160, rotation: -6, color: "#D4AF37" },
    { text: "11.98\n万", x: 50, y: 15, size: 140, rotation: 2, color: "#D4AF37" },
    { text: "4,124\n座", x: 50, y: 80, size: 140, rotation: -3, color: "#00B0FF" },
  ];
  const STAMP_INTERVAL = Math.floor(fps * 0.35); // 0.35s between stamps
  const stampList = stamps || defaultStamps;

  const introOpacity = interpolate(frame, [0, 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  // Final big seal pops ~1.4s after first stamp
  const finalAt = STAMP_INTERVAL * stampList.length + 2;
  const finalScale = spring({
    frame: frame - finalAt,
    fps,
    from: 3,
    to: 1,
    config: { damping: 5, stiffness: 350, mass: 1 },
  });
  const finalOpacity = interpolate(frame, [finalAt - 3, finalAt + 4], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ background: bgColor, overflow: "hidden" }}>
      {/* Paper texture via radial vignette */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse at center, ${paperColor} 0%, ${paperColor} 60%, #D9C9A3 100%)`,
          opacity: introOpacity,
        }}
      />
      {/* Fiber noise (rendered as multiple layered box-shadows) */}
      <AbsoluteFill
        style={{
          opacity: 0.15 * introOpacity,
          backgroundImage:
            "repeating-linear-gradient(92deg, transparent, transparent 3px, rgba(80,50,20,0.06) 3px, rgba(80,50,20,0.06) 4px)",
        }}
      />

      {/* The 6 quick stamps */}
      {stampList.map((s, i) => (
        <Stamp
          key={i}
          text={s.text}
          x={s.x}
          y={s.y}
          size={s.size || 160}
          color={s.color || "#C8102E"}
          rotation={s.rotation || 0}
          atFrame={i * STAMP_INTERVAL}
        />
      ))}

      {/* Final climactic seal in center */}
      {frame >= finalAt - 4 && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            transform: `translate(-50%, -50%) scale(${finalScale})`,
            opacity: finalOpacity,
            width: 380,
            height: 380,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexDirection: "column",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: 0,
              border: "10px solid #C8102E",
              borderRadius: 10,
              background: "#C8102E18",
              boxShadow: "0 0 60px #C8102E88 inset, 0 0 40px #C8102E66",
            }}
          />
          <div
            style={{
              position: "relative",
              color: "#C8102E",
              fontFamily: '"Source Han Serif SC", "Songti SC", serif',
              fontWeight: 900,
              fontSize: 130,
              lineHeight: 1,
              letterSpacing: "0.1em",
              textShadow: "0 0 20px #C8102E",
            }}
          >
            {finalStamp.text}
          </div>
          {finalStamp.sub && (
            <div
              style={{
                position: "relative",
                color: "#8B2500",
                fontFamily: '"Source Han Serif SC", "Songti SC", serif',
                fontSize: 24,
                marginTop: 18,
                letterSpacing: "0.5em",
                opacity: 0.8,
              }}
            >
              {finalStamp.sub}
            </div>
          )}
        </div>
      )}
    </AbsoluteFill>
  );
};
