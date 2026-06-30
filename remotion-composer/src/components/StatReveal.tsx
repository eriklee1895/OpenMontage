import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { cjkFontFamily } from "../cjk-font";

interface StatRevealProps {
  stat: string;
  label?: string;
  accentColor?: string;
  /** Label color. Defaults to near-white; pass the theme's textColor on light themes. */
  textColor?: string;
  position?: "center" | "bottom-right" | "right" | "top-right" | "bottom-left" | "top-left";
  fontFamily?: string;
}

export const StatReveal: React.FC<StatRevealProps> = ({
  stat,
  label,
  accentColor = "#A78BFA",
  textColor = "#F8FAFC",
  position = "bottom-right",
  fontFamily = `"${cjkFontFamily}", "Space Grotesk", Inter, system-ui, sans-serif`,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Bouncy entrance
  const scale = spring({
    frame,
    fps,
    config: { damping: 10, stiffness: 100, mass: 0.8 },
    from: 0,
    to: 1,
  });

  const glow = spring({
    frame: frame - 5,
    fps,
    config: { damping: 20, stiffness: 60 },
  });

  // Exit
  const exitStart = durationInFrames - 12;
  const fadeOut = interpolate(frame, [exitStart, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const opacity = Math.min(spring({ frame, fps, config: { damping: 20 } }), fadeOut);

  const positionStyles: React.CSSProperties = (() => {
    switch (position) {
      case "center":
        return { justifyContent: "center", alignItems: "center" };
      case "right":
        return { justifyContent: "center", alignItems: "flex-end", paddingRight: 80 };
      case "top-right":
        return { justifyContent: "flex-start", alignItems: "flex-end", padding: 80, paddingTop: 120 };
      case "bottom-left":
        return { justifyContent: "flex-end", alignItems: "flex-start", padding: 80 };
      case "top-left":
        return { justifyContent: "flex-start", alignItems: "flex-start", padding: 80, paddingTop: 120 };
      case "bottom-right":
      default:
        return { justifyContent: "flex-end", alignItems: "flex-end", padding: 80 };
    }
  })();

  const textAlign: React.CSSProperties["textAlign"] =
    position === "center" ? "center" : position === "bottom-left" || position === "top-left" ? "left" : "right";

  return (
    <AbsoluteFill style={positionStyles}>
      <div
        style={{
          opacity,
          transform: `scale(${scale})`,
          textAlign,
        }}
      >
        <div
          style={{
            fontSize: 96,
            fontWeight: 800,
            color: accentColor,
            fontFamily,
            lineHeight: 1,
            textShadow: `0 0 ${interpolate(glow, [0, 1], [0, 30])}px ${accentColor}66, 0 4px 12px rgba(0,0,0,0.5)`,
          }}
        >
          {stat}
        </div>
        {label && (
          <div
            style={{
              fontSize: 22,
              fontWeight: 500,
              color: textColor,
              fontFamily,
              marginTop: 8,
              opacity: spring({
                frame: frame - 10,
                fps,
                config: { damping: 20 },
              }),
              textShadow: "0 2px 8px rgba(0,0,0,0.6)",
            }}
          >
            {label}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
