import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { PALETTE } from '../composables/colors';
import { FONT_KAI, FONT_HEI } from '../composables/fonts';
import { kingdomPaths, kingdomLabels, xianyangPos } from '../data/warringStatesGeo';

interface Props {
  conquered?: string[];
  highlight?: string | null;
  yearText?: string;
}

const WarringStatesMap: React.FC<Props> = ({
  conquered = [],
  highlight = null,
  yearText = '',
}) => {
  const frame = useCurrentFrame();

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        zIndex: 20,
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <svg
        viewBox="0 0 1200 800"
        width="100%"
        height="100%"
        style={{ display: 'block' }}
      >
        <defs>
          <filter id="inkSpread" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.02"
              numOctaves={3}
              seed={2}
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale={8}
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>

        {/* Background */}
        <rect width="1200" height="800" fill="#1a1410" />

        {/* Kingdom territories */}
        {Object.entries(kingdomPaths).map(([k, d]) => {
          const isQin = k === '秦';
          const isConquered = conquered.includes(k);
          const isHighlight = highlight === k;

          let fill: string;
          if (isQin) {
            fill = PALETTE.gold;
          } else if (isConquered) {
            fill = PALETTE.goldBright;
          } else {
            fill = '#3a2e20';
          }

          return (
            <path
              key={k}
              d={d}
              fill={fill}
              stroke={isHighlight ? PALETTE.forgeOrange : PALETTE.gold}
              strokeWidth={isConquered || isHighlight ? 3 : 1.5}
              opacity={isConquered ? 0.95 : 0.7}
              filter={isConquered ? 'url(#inkSpread)' : ''}
            />
          );
        })}

        {/* Xianyang pulsing marker */}
        <circle
          cx={xianyangPos.x}
          cy={xianyangPos.y}
          r={10}
          fill={PALETTE.forgeOrange}
        >
          <animate
            attributeName="r"
            values="8;14;8"
            dur="1.5s"
            repeatCount="indefinite"
          />
          <animate
            attributeName="opacity"
            values="1;0.6;1"
            dur="1.5s"
            repeatCount="indefinite"
          />
        </circle>

        {/* Kingdom labels */}
        {Object.entries(kingdomLabels).map(([k, l]) => {
          const isQin = k === '秦';
          const isConquered = conquered.includes(k);
          const useDarkText = isConquered || isQin;

          return (
            <text
              key={k}
              x={l.x}
              y={l.y}
              fontFamily={FONT_KAI}
              fill={useDarkText ? PALETTE.bgDeep : PALETTE.gold}
              fontSize={isQin ? 36 : 28}
              textAnchor="middle"
              fontWeight={isQin ? 900 : 500}
            >
              {l.text}
            </text>
          );
        })}

        {/* Year text — bottom right */}
        {yearText && (
          <text
            x={1100}
            y={750}
            fontFamily={FONT_HEI}
            fill={PALETTE.gold}
            fontSize={32}
            textAnchor="end"
          >
            {yearText}
          </text>
        )}

        {/* Title — top center */}
        <text
          x={600}
          y={80}
          fontFamily={FONT_KAI}
          fill={PALETTE.goldBright}
          fontSize={48}
          textAnchor="middle"
          fontWeight={700}
        >
          战国七雄
        </text>
      </svg>
    </AbsoluteFill>
  );
};

export default WarringStatesMap;
