import React, { useEffect, useState } from "react";
import { AbsoluteFill, staticFile, delayRender, continueRender, useCurrentFrame, useVideoConfig } from "remotion";
import { Explainer, ExplainerProps } from "./Explainer";
import { FilmOverlay } from "./components/FilmOverlay";

/**
 * BeijingBirthDecade — 北京·新生人口十年
 * Loads props.json from public/beijing-birth-decade/ (the scene_plan output),
 * renders Explainer, and layers cinematic film grain + breathing vignette on top.
 */
export const BeijingComposition: React.FC = () => {
  const [props, setProps] = useState<ExplainerProps | null>(null);
  const [handle] = useState(() => delayRender("Loading Beijing props"));

  useEffect(() => {
    fetch(staticFile("beijing-birth-decade/props.json"))
      .then((r) => r.json())
      .then((data: ExplainerProps) => {
        setProps(data);
        continueRender(handle);
      })
      .catch((err) => {
        console.error("Failed to load Beijing props", err);
        continueRender(handle);
      });
  }, [handle]);

  if (!props) {
    return <AbsoluteFill style={{ background: "#0A0A0A" }} />;
  }

  return (
    <AbsoluteFill style={{ background: "#0A0A0A" }}>
      <Explainer {...props} />
      {/* Subtle breathing vignette for cinematic depth */}
      <BreathingVignette />
      {/* Very light film grain + gold light-leak for ink-wash documentary feel */}
      <FilmOverlay
        grainStrength={0.06}
        flickerStrength={0.025}
        lightLeak={true}
        lightLeakColor="rgba(193,41,46,0.12)"
        vignetteStrength={0.0}
        grainSize={200}
      />
    </AbsoluteFill>
  );
};

const BreathingVignette: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p =
    0.62 +
    Math.sin(frame / (fps * 7.3)) * 0.04 +
    Math.sin(frame / (fps * 4.7) + 1.1) * 0.025 +
    Math.sin(frame / (fps * 11.1) + 2.3) * 0.012;
  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        background: `radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,${p}) 100%)`,
      }}
    />
  );
};
