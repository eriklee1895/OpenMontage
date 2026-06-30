import React, { useMemo } from 'react';
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import PALETTE from '../composables/colors';
import { FONT_SONG } from '../composables/fonts';

interface KingdomSchedule {
  kingdom: string;
  atFrame: number;
  year: string;
  pre_landed?: boolean;
}

interface Props {
  schedule: KingdomSchedule[];
  durationFrames: number;
}

const KINGDOM_POSITIONS: Record<string, { x: number; y: number }> = {
  han:  { x: 55, y: 50 },
  zhao: { x: 48, y: 28 },
  wei:  { x: 52, y: 42 },
  chu:  { x: 55, y: 72 },
  yan:  { x: 70, y: 22 },
  qi:   { x: 75, y: 45 },
};

const KINGDOM_CHARS: Record<string, string> = {
  han: '韩',
  zhao: '赵',
  wei: '魏',
  chu: '楚',
  yan: '燕',
  qi: '齐',
};

const XIANYANG = { x: 32, y: 42 };

interface SealState {
  kingdom: string;
  char: string;
  xPct: number;
  yPct: number;
  year: string;
  relativeFrame: number; // frame - atFrame
}

const SixKingdomConquest: React.FC<Props> = ({ schedule, durationFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Ken Burns slow zoom on background map
  const kbScale = interpolate(frame, [0, durationFrames], [1.0, 1.1], {
    extrapolateRight: 'clamp',
  });

  // Determine which kingdoms are currently active / have landed
  const activeSeals: (SealState & { preLanded: boolean })[] = useMemo(() => {
    return schedule
      .map((s) => {
        const preLanded = !!s.pre_landed || s.atFrame < -100;
        return {
          kingdom: s.kingdom,
          char: KINGDOM_CHARS[s.kingdom] || s.kingdom,
          xPct: KINGDOM_POSITIONS[s.kingdom]?.x ?? 50,
          yPct: KINGDOM_POSITIONS[s.kingdom]?.y ?? 50,
          year: s.year,
          relativeFrame: preLanded ? 9999 : frame - s.atFrame,
          preLanded,
        };
      })
      .filter((s) => s.preLanded || s.relativeFrame >= 0);
  }, [schedule, frame]);

  // Xianyang gold pulse
  const xianyangPulse = 0.6 + Math.sin(frame * 0.08) * 0.4;

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 60 }}>
      {/* Xianyang pulsing gold dot */}
      <div
        style={{
          position: 'absolute',
          left: `${XIANYANG.x}%`,
          top: `${XIANYANG.y}%`,
          transform: 'translate(-50%, -50%)',
        }}
      >
        {/* Outer glow */}
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            width: 60 * xianyangPulse,
            height: 60 * xianyangPulse,
            borderRadius: '50%',
            background: `radial-gradient(circle, ${PALETTE.goldBright}88 0%, transparent 70%)`,
          }}
        />
        {/* Core dot */}
        <div
          style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            background: PALETTE.goldBright,
            boxShadow: `0 0 20px ${PALETTE.gold}, 0 0 40px ${PALETTE.goldBright}`,
          }}
        />
      </div>

      {/* Kingdom seals */}
      {activeSeals.map((seal) => {
        const rf = seal.relativeFrame;
        const pre = seal.preLanded;

        // Spring drop: lands around rf=20 (skipped for pre-landed)
        const s = pre
          ? 1
          : spring({
              frame: rf,
              fps,
              config: { damping: 10, stiffness: 200 },
              durationInFrames: 25,
            });
        const dropY = pre ? 0 : interpolate(s, [0, 1], [-300, 0]);
        const sealScale = pre ? 1 : interpolate(s, [0, 0.8, 1], [0.5, 1.1, 1]);

        // Red ink splash on landing
        const splashScale = pre ? 0 : interpolate(rf, [10, 35], [0, 2.5], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        const splashOpacity = pre ? 0 : interpolate(rf, [10, 25, 40], [0.5, 0.3, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });

        // Gold ink spread on map region
        const inkSpreadScale = interpolate(pre ? 60 : rf, [15, 60], [0, 1.5], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        const inkSpreadOpacity = interpolate(pre ? 90 : rf, [15, 30, 90], [0, 0.4, 0.15], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });

        // Year text: only shown for freshly-landing seals
        const yearOpacity = pre ? 0 : interpolate(rf, [5, 15, 45, 55], [0, 1, 1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        const yearTranslateY = pre ? 0 : interpolate(rf, [5, 15], [-10, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });

        // Seal fades slightly after long presence
        const sealLongFade = interpolate(pre ? 120 : rf, [60, 120], [1, 0.7], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });

        return (
          <div
            key={seal.kingdom}
            style={{
              position: 'absolute',
              left: `${seal.xPct}%`,
              top: `${seal.yPct}%`,
              transform: 'translate(-50%, -50%)',
            }}
          >
            {/* Gold ink spread on map */}
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                transform: `translate(-50%, -50%) scale(${inkSpreadScale})`,
                width: 200,
                height: 200,
                borderRadius: '50%',
                background: `radial-gradient(circle, ${PALETTE.gold} 0%, ${PALETTE.gold}66 30%, transparent 70%)`,
                opacity: inkSpreadOpacity,
              }}
            />

            {/* Red ink splash */}
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                transform: `translate(-50%, -50%) scale(${splashScale})`,
                width: 80,
                height: 80,
                borderRadius: '50%',
                background: `radial-gradient(circle, ${PALETTE.sealRed}99 0%, ${PALETTE.blood}55 40%, transparent 70%)`,
                opacity: splashOpacity,
              }}
            />

            {/* Year label */}
            <div
              style={{
                position: 'absolute',
                bottom: '100%',
                left: '50%',
                transform: `translateX(-50%) translateY(${yearTranslateY - 30}px)`,
                fontFamily: FONT_SONG,
                fontSize: 36,
                color: PALETTE.goldBright,
                fontWeight: 700,
                whiteSpace: 'nowrap',
                opacity: yearOpacity,
                textShadow: `0 0 20px ${PALETTE.bgDeep}ee, 0 0 40px ${PALETTE.gold}88`,
                letterSpacing: '0.1em',
              }}
            >
              {seal.year}
            </div>

            {/* Seal square */}
            <div
              style={{
                width: 80,
                height: 80,
                background: PALETTE.sealRed,
                border: `3px solid ${PALETTE.gold}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transform: `translateY(${dropY}px) scale(${sealScale})`,
                opacity: sealLongFade,
                boxShadow: `0 0 20px ${PALETTE.sealRed}88, inset 0 0 12px ${PALETTE.blood}88`,
              }}
            >
              <span
                style={{
                  fontFamily: FONT_SONG,
                  fontSize: 52,
                  color: '#fff',
                  fontWeight: 900,
                  lineHeight: 1,
                  textShadow: `0 1px 3px rgba(0,0,0,0.5)`,
                }}
              >
                {seal.char}
              </span>
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

export default SixKingdomConquest;
