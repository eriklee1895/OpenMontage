import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import PALETTE from '../composables/colors';
import { FONT_SONG, FONT_KAI, FONT_HEI } from '../composables/fonts';

type Variant = 'seal' | 'bronze' | 'fire';
type Align = 'center' | 'left' | 'right';

interface Props {
  text: string;
  variant?: Variant;
  size?: number;
  durationFrames?: number;
  align?: Align;
}

const TextImpact: React.FC<Props> = ({
  text,
  variant = 'bronze',
  size = 120,
  durationFrames = 120,
  align = 'center',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // --- entrance (first 30 frames) ---
  const entranceProgress = Math.min(frame / 30, 1);

  // --- exit (last 15 frames) ---
  const exitStart = durationFrames - 15;
  const exitProgress = frame < exitStart ? 0 : (frame - exitStart) / 15;
  const exitOpacity = interpolate(exitProgress, [0, 1], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const exitTranslateY = interpolate(exitProgress, [0, 1], [0, -20], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const alignItems = align === 'center' ? 'center' : align === 'left' ? 'flex-start' : 'flex-end';
  const sidePadding = align === 'left' ? { left: '12%' } : align === 'right' ? { right: '12%' } : {};

  const containerStyle: React.CSSProperties = {
    justifyContent: 'center',
    alignItems,
    zIndex: 80,
    pointerEvents: 'none',
    ...sidePadding,
  };

  // ---- variant: seal (red stamp) ----
  if (variant === 'seal') {
    const s = spring({ frame, fps, config: { damping: 8 }, durationInFrames: 30 });
    const entranceTranslateY = interpolate(s, [0, 1], [-200, 0]);
    const entranceScale = interpolate(s, [0, 1], [0.5, 1]);
    const opacity = frame < 1 ? 0 : 1;

    return (
      <AbsoluteFill style={containerStyle}>
        <div
          style={{
            padding: '30px 40px',
            background: PALETTE.sealRed,
            border: `4px solid ${PALETTE.gold}`,
            boxShadow: `0 0 40px ${PALETTE.sealRed}88`,
            opacity: opacity * exitOpacity,
            transform: `translateY(${entranceTranslateY + exitTranslateY}px) scale(${entranceScale})`,
            transformOrigin: 'center center',
          }}
        >
          <span
            style={{
              fontFamily: FONT_SONG,
              color: PALETTE.goldBright,
              fontWeight: 900,
              fontSize: size * 0.8,
              display: 'block',
            }}
          >
            {text}
          </span>
        </div>
      </AbsoluteFill>
    );
  }

  // ---- variant: bronze ----
  if (variant === 'bronze') {
    const s = spring({
      frame,
      fps,
      config: { damping: 16, stiffness: 120 },
      durationInFrames: 30,
    });
    const entranceOpacity = s;
    const entranceTranslateY = interpolate(s, [0, 1], [40, 0]);

    return (
      <AbsoluteFill style={containerStyle}>
        <div
          style={{
            opacity: entranceOpacity * exitOpacity,
            transform: `translateY(${entranceTranslateY + exitTranslateY}px)`,
          }}
        >
          <span
            style={{
              fontFamily: FONT_KAI,
              color: PALETTE.goldBright,
              fontWeight: 700,
              fontSize: size,
              textShadow: `2px 2px 0 #3a2a1a, -1px -1px 0 ${PALETTE.gold}, 0 0 30px ${PALETTE.gold}66`,
              display: 'block',
            }}
          >
            {text}
          </span>
        </div>
      </AbsoluteFill>
    );
  }

  // ---- variant: fire ----
  {
    const s = spring({
      frame,
      fps,
      config: { damping: 14, stiffness: 100 },
      durationInFrames: 30,
    });
    const entranceScaleX = s;
    const entranceBlur = interpolate(s, [0, 1], [10, 0]);
    const opacity = frame < 1 ? 0 : 1;

    return (
      <AbsoluteFill style={containerStyle}>
        <div
          style={{
            opacity: opacity * exitOpacity,
            transform: `translateY(${exitTranslateY}px) scaleX(${entranceScaleX})`,
            transformOrigin: 'center center',
            filter: `blur(${entranceBlur}px) drop-shadow(0 0 20px rgba(212,80,26,0.8))`,
          }}
        >
          <span
            style={{
              background: `linear-gradient(180deg, #fff 0%, ${PALETTE.goldBright} 40%, ${PALETTE.forgeOrange} 100%)`,
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              fontFamily: FONT_HEI,
              fontWeight: 900,
              fontSize: size,
              display: 'block',
              whiteSpace: 'nowrap',
            }}
          >
            {text}
          </span>
        </div>
      </AbsoluteFill>
    );
  }
};

export default TextImpact;
