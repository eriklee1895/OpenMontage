import React from 'react';
import { AbsoluteFill, useCurrentFrame, interpolate } from 'remotion';
import { PALETTE } from '../composables/colors';
import { FONT_KAI } from '../composables/fonts';

interface Props {
  durationFrames: number;
  text?: string;
}

const DEFAULT_TEXT = '廿六年皇帝尽并兼天下诸侯黔首大安立号为皇帝乃诏丞相状绾法度量则不壹歉疑者皆明壹之';

const SLIP_WIDTH = 38;
const SLIP_HEIGHT = 480;
const SLIP_GAP = 2;
const ROPE_OFFSET_TOP = Math.floor(SLIP_HEIGHT * 0.3);
const ROPE_OFFSET_BOTTOM = Math.floor(SLIP_HEIGHT * 0.7);

const BambooScrollEdict: React.FC<Props> = ({ durationFrames, text = DEFAULT_TEXT }) => {
  const frame = useCurrentFrame();

  const slips = Array.from(text.replace(/\s/g, '')).slice(0, 18);
  const numSlips = slips.length;
  const totalWidth = numSlips * SLIP_WIDTH + (numSlips - 1) * SLIP_GAP;

  // Fade out last 30 frames
  const fadeOut = interpolate(
    frame,
    [durationFrames - 30, durationFrames],
    [1, 0],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    }
  );

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'center',
        alignItems: 'center',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'row',
          gap: SLIP_GAP,
          position: 'relative',
          width: totalWidth,
          height: SLIP_HEIGHT,
          opacity: fadeOut,
        }}
      >
        {/* Rope lines (behind slips but within container) */}
        <div
          style={{
            position: 'absolute',
            top: ROPE_OFFSET_TOP,
            left: 0,
            width: '100%',
            height: 2,
            background: '#4a3220',
            zIndex: 2,
            boxShadow: '0 0 2px rgba(0,0,0,0.5)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: ROPE_OFFSET_BOTTOM,
            left: 0,
            width: '100%',
            height: 2,
            background: '#4a3220',
            zIndex: 2,
            boxShadow: '0 0 2px rgba(0,0,0,0.5)',
          }}
        />

        {slips.map((char, index) => {
          const delay = index * 4;
          const translateX = interpolate(frame - delay, [0, 25], [400, 0], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
          const slipOpacity = interpolate(frame - delay, [0, 15], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });

          return (
            <div
              key={index}
              style={{
                width: SLIP_WIDTH,
                height: SLIP_HEIGHT,
                background: 'linear-gradient(180deg, #a08960 0%, #7a6540 50%, #5e4d30 100%)',
                borderRadius: '2px',
                boxShadow: 'inset 0 0 8px rgba(0,0,0,0.5), 1px 1px 2px rgba(0,0,0,0.3)',
                position: 'relative',
                transform: `translateX(${translateX}px)`,
                opacity: slipOpacity,
                flexShrink: 0,
              }}
            >
              {/* Bamboo grain line */}
              <div
                style={{
                  position: 'absolute',
                  top: 2,
                  bottom: 2,
                  left: '50%',
                  width: 1,
                  background: 'rgba(0,0,0,0.12)',
                  transform: 'translateX(-50%)',
                }}
              />
              {/* Character */}
              <div
                style={{
                  position: 'absolute',
                  top: 40,
                  left: 0,
                  right: 0,
                  textAlign: 'center',
                  fontFamily: FONT_KAI,
                  color: PALETTE.ink,
                  fontSize: 28,
                  fontWeight: 700,
                }}
              >
                {char}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export default BambooScrollEdict;
