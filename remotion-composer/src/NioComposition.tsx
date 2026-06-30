import React, { useEffect, useState } from "react";
import { AbsoluteFill, Sequence, staticFile, useVideoConfig, interpolate, useCurrentFrame, delayRender, continueRender } from "remotion";
import { Explainer, ExplainerProps } from "./Explainer";
import { FilmOverlay } from "./components/FilmOverlay";
import { BrushWipe } from "./components/BrushWipe";

/**
 * NioComposition — loads props.json from public/nio-q1-earnings/ and renders
 * the full NIO Q1 earnings explainer inside <Explainer>, with a persistent
 * FilmOverlay grain layer, slow-breathing global vignette, and the s6 brush
 * wipe transition overlaid.
 */
export const NioComposition: React.FC = () => {
  const [props, setProps] = useState<ExplainerProps | null>(null);
  const [handle] = useState(() => delayRender("Loading NIO props"));

  useEffect(() => {
    fetch(staticFile("nio-q1-earnings/props.json"))
      .then((r) => r.json())
      .then((data) => {
        setProps(data);
        continueRender(handle);
      })
      .catch((err) => {
        console.error("Failed to load NIO props", err);
        continueRender(handle);
      });
  }, [handle]);

  if (!props) {
    return (
      <AbsoluteFill style={{ background: "#0A0A0C" }} />
    );
  }

  return (
    <AbsoluteFill style={{ background: "#0A0A0C" }}>
      <Explainer {...props} />
      {/* Slow-breathing global vignette — adds subtle light/dark motion on top of everything */}
      <BreathingVignette />
      {/* Global film grain + gold-tinted light leak (cinematic texture across the entire video) */}
      <FilmOverlay
        grainStrength={0.10}
        flickerStrength={0.04}
        lightLeak={true}
        lightLeakColor="rgba(212,175,55,0.35)"
        vignetteStrength={0.0} // vignette handled by BreathingVignette for fine control
        grainSize={180}
      />
      {/* s6 brush wipe at 45.0s (overlaid between scenes via absolute positioning) */}
      <BrushWipeOverlay atSeconds={45.0} durationSeconds={0.5} />
      {/* s1 fade-to-black tail at 118s */}
      <FadeToBlack atSeconds={118} durationSeconds={2} />
    </AbsoluteFill>
  );
};

const BreathingVignette: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // Triple-sine sum at incommensurate frequencies gives a natural "breath"
  const p =
    0.68 +
    Math.sin(frame / (fps * 6.7)) * 0.04 +
    Math.sin(frame / (fps * 4.1) + 1.3) * 0.025 +
    Math.sin(frame / (fps * 9.3) + 2.6) * 0.015;
  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        background: `radial-gradient(ellipse at center, transparent 42%, rgba(0,0,0,${p}) 100%)`,
      }}
    />
  );
};

const BrushWipeOverlay: React.FC<{ atSeconds: number; durationSeconds: number }> = ({
  atSeconds,
  durationSeconds,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const from = Math.round(atSeconds * fps);
  const dur = Math.round(durationSeconds * fps);
  const local = frame - from;
  if (local < 0 || local > dur) return null;
  return (
    <Sequence from={from} durationInFrames={dur}>
      <BrushWipe direction="left-to-right" color="#1A0808" wipe={true} />
    </Sequence>
  );
};

const FadeToBlack: React.FC<{ atSeconds: number; durationSeconds: number }> = ({ atSeconds, durationSeconds }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const from = Math.round(atSeconds * fps);
  const dur = Math.round(durationSeconds * fps);
  const local = frame - from;
  if (local < 0) return null;
  const opacity = interpolate(local, [0, dur], [0, 1], { extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ background: "#000", opacity, pointerEvents: "none" }} />;
};
