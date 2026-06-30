import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import PALETTE from '../composables/colors';
import { FONT_SONG } from '../composables/fonts';

type Variant = 'gold' | 'red' | 'black';

interface Props {
  text: string;
  subtitle?: string;
  durationFrames?: number;
  variant?: Variant;
}

const MainTitleSlam: React.FC<Props> = ({
  text,
  subtitle,
  durationFrames = 120,
  variant = 'gold',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Exit fade: last 15 frames
  const exitStart = durationFrames - 15;
  const exitProgress = frame < exitStart ? 0 : (frame - exitStart) / 15;
  const exitOpacity = interpolate(exitProgress, [0, 1], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Subtitle fades in 20 frames after mount
  const subtitleOpacity = interpolate(frame, [20, 40], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Gold flash overlay: 0→1→0 over 5 frames at frame 0
  const flashOpacity = interpolate(frame, [0, 2, 5], [0, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  if (variant === 'gold') {
    const s = spring({
      frame,
      fps,
      config: { damping: 6, stiffness: 180, mass: 0.8 },
      durationInFrames: 35,
    });
    const entranceScale = interpolate(s, [0, 1], [3, 1]);
    const entranceBlur = interpolate(s, [0, 1], [20, 0]);
    const entranceOpacity = interpolate(s, [0, 0.3, 1], [0, 1, 1]);

    // Post-landing shake: small translate jitter after spring settles (~frame 25+)
    const shakeActive = frame > 25 && frame < exitStart;
    const shakeX = shakeActive ? Math.sin(frame * 0.9) * 2 : 0;
    const shakeY = shakeActive ? Math.cos(frame * 0.7) * 2 : 0;

    return (
      <AbsoluteFill
        style={{
          justifyContent: 'center',
          alignItems: 'center',
          pointerEvents: 'none',
          zIndex: 90,
          background: PALETTE.bgDeep,
        }}
      >
        {/* Gold flash */}
        <AbsoluteFill
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(255,245,200,1) 0%, rgba(255,220,100,0.6) 30%, transparent 70%)',
            opacity: flashOpacity,
          }}
        />

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            opacity: entranceOpacity * exitOpacity,
            transform: `translate(${shakeX}px, ${shakeY}px) scale(${entranceScale})`,
            filter: `blur(${entranceBlur}px)`,
            transformOrigin: 'center center',
          }}
        >
          <div
            style={{
              fontFamily: FONT_SONG,
              fontSize: 220,
              color: PALETTE.goldBright,
              fontWeight: 900,
              letterSpacing: '0.08em',
              lineHeight: 1,
              textShadow: `0 0 60px ${PALETTE.gold}, 0 0 120px ${PALETTE.gold}88, 0 2px 0 ${PALETTE.blood}`,
            }}
          >
            {text}
          </div>
          {subtitle && (
            <div
              style={{
                fontFamily: FONT_SONG,
                fontSize: 40,
                color: PALETTE.gold,
                marginTop: 30,
                letterSpacing: '0.15em',
                opacity: subtitleOpacity,
                textShadow: `0 0 20px ${PALETTE.gold}88`,
              }}
            >
              {subtitle}
            </div>
          )}
        </div>
      </AbsoluteFill>
    );
  }

  if (variant === 'red') {
    // Red seal slam: 240px square seal
    const s = spring({
      frame,
      fps,
      config: { damping: 8, stiffness: 200 },
      durationInFrames: 30,
    });
    const entranceTranslateY = interpolate(s, [0, 1], [-300, 0]);
    const entranceScale = interpolate(s, [0, 1], [0.6, 1]);
    const entranceOpacity = interpolate(frame, [0, 5], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });

    // Ink splash on landing
    const splashScale = interpolate(frame, [12, 30], [0.3, 2.5], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const splashOpacity = interpolate(frame, [12, 25, 35], [0.6, 0.4, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });

    return (
      <AbsoluteFill
        style={{
          justifyContent: 'center',
          alignItems: 'center',
          pointerEvents: 'none',
          zIndex: 90,
        }}
      >
        {/* Red ink splash */}
        <div
          style={{
            position: 'absolute',
            width: 240,
            height: 240,
            borderRadius: '50%',
            background: `radial-gradient(circle, ${PALETTE.sealRed}cc 0%, ${PALETTE.blood}66 40%, transparent 70%)`,
            transform: `scale(${splashScale})`,
            opacity: splashOpacity,
          }}
        />

        <div
          style={{
            width: 240,
            height: 240,
            background: PALETTE.sealRed,
            border: `5px solid ${PALETTE.gold}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: `0 0 60px ${PALETTE.sealRed}88, inset 0 0 30px ${PALETTE.blood}88`,
            opacity: entranceOpacity * exitOpacity,
            transform: `translateY(${entranceTranslateY}px) scale(${entranceScale})`,
            transformOrigin: 'center center',
          }}
        >
          <span
            style={{
              fontFamily: FONT_SONG,
              fontSize: 140,
              color: PALETTE.goldBright,
              fontWeight: 900,
              lineHeight: 1,
              textShadow: `0 0 20px ${PALETTE.gold}66`,
            }}
          >
            {text}
          </span>
        </div>

        {subtitle && (
          <div
            style={{
              position: 'absolute',
              bottom: '32%',
              fontFamily: FONT_SONG,
              fontSize: 40,
              color: PALETTE.gold,
              marginTop: 30,
              letterSpacing: '0.15em',
              opacity: subtitleOpacity * exitOpacity,
            }}
          >
            {subtitle}
          </div>
        )}
      </AbsoluteFill>
    );
  }

  // variant === 'black': slow fade-in gold text on black
  const slowOpacity = interpolate(frame, [0, 30], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const slowTranslateY = interpolate(frame, [0, 30], [20, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'center',
        alignItems: 'center',
        pointerEvents: 'none',
        zIndex: 90,
        background: PALETTE.bgDeep,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          opacity: slowOpacity * exitOpacity,
          transform: `translateY(${slowTranslateY}px)`,
        }}
      >
        <div
          style={{
            fontFamily: FONT_SONG,
            fontSize: 220,
            color: PALETTE.goldBright,
            fontWeight: 900,
            letterSpacing: '0.08em',
            lineHeight: 1,
            textShadow: `0 0 80px ${PALETTE.gold}88, 0 0 160px ${PALETTE.gold}44`,
          }}
        >
          {text}
        </div>
        {subtitle && (
          <div
            style={{
              fontFamily: FONT_SONG,
              fontSize: 40,
              color: PALETTE.gold,
              marginTop: 30,
              letterSpacing: '0.15em',
              opacity: subtitleOpacity,
            }}
          >
            {subtitle}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};

export default MainTitleSlam;
