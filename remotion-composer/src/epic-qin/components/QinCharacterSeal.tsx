import React from 'react';
import {
	AbsoluteFill,
	interpolate,
	spring,
	useCurrentFrame,
	useVideoConfig,
} from 'remotion';
import {PALETTE} from '../composables/colors';
import {FONT_SONG} from '../composables/fonts';

interface QinCharacterSealProps {
	durationFrames?: number;
}

export const QinCharacterSeal: React.FC<QinCharacterSealProps> = ({
	durationFrames = 300,
}) => {
	const frame = useCurrentFrame();
	const {fps} = useVideoConfig();

	// Entrance: frame 0–30 (opacity) + spring scale
	const entranceProgress = interpolate(frame, [0, 30], [0, 1], {
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
	});
	const springScale = spring({
		fps,
		frame,
		config: {damping: 12, stiffness: 100},
		durationInFrames: 45,
	});
	// Breathing after frame 30
	const breathScale =
		frame >= 30 ? 1 + Math.sin((frame - 30) / 20) * 0.02 : springScale;
	const mainScale = frame < 30 ? springScale : breathScale;

	// Fade out in last 60 frames
	const fadeOut = interpolate(
		frame,
		[durationFrames - 60, durationFrames],
		[1, 0],
		{extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
	);
	const mainOpacity = entranceProgress * fadeOut;

	// Subtitle: fades in at frame 60, out same as main
	const subOpacity = interpolate(
		frame,
		[60, 75, durationFrames - 60, durationFrames],
		[0, 1, 1, 0],
		{extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
	);

	return (
		<AbsoluteFill
			style={{
				justifyContent: 'center',
				alignItems: 'center',
				flexDirection: 'column',
				pointerEvents: 'none',
			}}
		>
			<div
				style={{
					fontFamily: FONT_SONG,
					fontSize: 420,
					color: PALETTE.goldBright,
					fontWeight: 900,
					letterSpacing: '0.05em',
					textShadow: `0 0 80px ${PALETTE.gold}, 0 0 40px ${PALETTE.goldBright}, 0 0 120px ${PALETTE.forgeOrange}`,
					opacity: mainOpacity,
					transform: `scale(${mainScale})`,
					transformOrigin: 'center center',
					lineHeight: 1,
				}}
			>
				秦
			</div>
			<div
				style={{
					fontSize: 34,
					color: PALETTE.gold,
					marginTop: 60,
					opacity: subOpacity,
					fontFamily: FONT_SONG,
					letterSpacing: '0.1em',
				}}
			>
				公元前221年 · 郡县制延续2133年
			</div>
		</AbsoluteFill>
	);
};

export default QinCharacterSeal;
