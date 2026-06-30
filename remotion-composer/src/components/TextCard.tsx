import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { cjkFontFamily } from "../cjk-font";

interface TextCardProps {
  text: string;
  fontSize?: number;
  color?: string;
  backgroundColor?: string;
  fontFamily?: string;
  /** Dark fintech mode (auto-detected from transparent bg). */
  dark?: boolean;
}

export const TextCard: React.FC<TextCardProps> = ({
  text,
  fontSize = 64,
  color = "#FFFFFF",
  backgroundColor = "#1F2937",
  fontFamily = `"${cjkFontFamily}", Inter, system-ui, sans-serif`,
  dark,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const isDark = dark ?? (backgroundColor === "transparent" || backgroundColor === "rgba(0,0,0,0)");
  const bg = isDark ? "transparent" : backgroundColor;

  const opacity = spring({ frame, fps, config: { damping: 20 } });
  const scaleIn = spring({
    frame,
    fps,
    config: { damping: 15, stiffness: 100 },
    from: 0.95,
    to: 1,
  });

  // Slow drift to 1.04 scale over the cut
  const driftProgress = Math.min(1, frame / durationInFrames);
  const kenBurnsScale = isDark ? 1 + driftProgress * 0.04 : 1;
  const scale = scaleIn * kenBurnsScale;

  // Glow breath on dark
  const settled = frame > 20;
  const glowR = isDark && settled ? 20 + Math.sin(frame / (fps * 4)) * 10 : 0;

  // Fade out
  const fadeOut = interpolate(frame, [durationInFrames - 12, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        background: bg,
        opacity: fadeOut,
      }}
    >
      <div
        style={{
          opacity,
          transform: `scale(${scale})`,
          fontSize,
          color: isDark ? "#F5E6C8" : color,
          fontFamily,
          fontWeight: 700,
          textAlign: "center",
          maxWidth: "80%",
          lineHeight: 1.3,
          textShadow: isDark ? `0 0 ${glowR}px rgba(212,175,55,0.5)` : "none",
          letterSpacing: isDark ? "0.05em" : "normal",
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};
