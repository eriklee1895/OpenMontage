/**
 * StatCard — single-stat callout card with optional dark fintech mode.
 *
 * Default (light): same as legacy. Dark mode: transparent bg, count-up number,
 * breathing glow, left accent bar.
 */
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { cjkFontFamily } from "../cjk-font";
import { tweenCJKNumber } from "../utils/tweenCJKNumber";

interface StatCardProps {
  stat: string;
  subtitle?: string;
  statFontSize?: number;
  subtitleFontSize?: number;
  color?: string;
  accentColor?: string;
  backgroundColor?: string;
  fontFamily?: string;
  /** Dark fintech mode (auto-detected from transparent bg). */
  dark?: boolean;
  /** Count-up the stat string (default true when dark). */
  countUp?: boolean;
}

export const StatCard: React.FC<StatCardProps> = ({
  stat,
  subtitle,
  statFontSize = 128,
  subtitleFontSize = 36,
  color = "#FFFFFF",
  accentColor = "#F59E0B",
  backgroundColor = "#1F2937",
  fontFamily = `"${cjkFontFamily}", Inter, system-ui, sans-serif`,
  dark,
  countUp,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const isDark = dark ?? (backgroundColor === "transparent" || backgroundColor === "rgba(0,0,0,0)");
  const bg = isDark ? "transparent" : backgroundColor;
  const useCountUp = countUp ?? isDark;

  const scaleIn = spring({
    frame,
    fps,
    config: { damping: 12, stiffness: 120 },
    from: 0.8,
    to: 1,
  });

  const settled = frame > 25;
  const breathScale = isDark && settled ? 1 + Math.sin(frame / (fps * 3.8)) * 0.005 : 1;
  const scale = scaleIn * breathScale;

  const subtitleOpacity = spring({
    frame: frame - 8,
    fps,
    config: { damping: 20 },
  });

  // Count-up for stat string
  const statProgress = useCountUp
    ? interpolate(scaleIn, [0.3, 1], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : 1;
  const displayedStat = useCountUp ? tweenCJKNumber(stat, statProgress) : stat;

  // Glow breath
  const glowR = isDark && settled ? 30 + Math.sin(frame / (fps * 3.4)) * 15 : 0;
  const textGlow = isDark ? `0 0 ${glowR}px ${accentColor}88` : "none";

  // Left accent bar
  const leftBarH = isDark
    ? interpolate(spring({ frame: frame - 4, fps, config: { damping: 14 } }), [0, 1], [0, 1], { extrapolateRight: "clamp" })
    : 0;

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
      <div style={{
        textAlign: "center",
        position: "relative",
        padding: isDark ? "40px 60px" : undefined,
        background: isDark ? "rgba(15,12,8,0.45)" : undefined,
        border: isDark ? `1px solid ${accentColor}33` : undefined,
        borderTop: isDark ? `3px solid ${accentColor}` : undefined,
        borderRadius: isDark ? 8 : undefined,
        backdropFilter: isDark ? "blur(6px)" : undefined,
        boxShadow: isDark
          ? `0 0 ${40 + (settled ? Math.sin(frame / (fps * 4)) * 20 : 0)}px ${accentColor}22, 0 10px 40px rgba(0,0,0,0.5)`
          : undefined,
      }}>
        {isDark && (
          <div style={{
            position: "absolute", left: 0, top: 0, bottom: 0, width: 4,
            background: `linear-gradient(180deg, ${accentColor}, ${accentColor}00)`,
            transform: `scaleY(${leftBarH})`,
            transformOrigin: "top",
            boxShadow: `0 0 10px ${accentColor}`,
          }} />
        )}
        <div
          style={{
            transform: `scale(${scale})`,
            fontSize: statFontSize,
            color: accentColor,
            fontFamily,
            fontWeight: 800,
            lineHeight: 1.1,
            textShadow: textGlow,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {displayedStat}
        </div>
        {subtitle && (
          <div
            style={{
              opacity: subtitleOpacity,
              fontSize: subtitleFontSize,
              color: isDark ? "#F5E6C8" : color,
              fontFamily,
              fontWeight: 400,
              marginTop: 16,
              letterSpacing: isDark ? "0.08em" : "normal",
            }}
          >
            {subtitle}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
