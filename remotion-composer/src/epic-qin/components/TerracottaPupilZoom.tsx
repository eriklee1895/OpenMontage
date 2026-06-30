import React from 'react';
import {
	AbsoluteFill,
	Img,
	interpolate,
	staticFile,
	useCurrentFrame,
	useVideoConfig,
} from 'remotion';
import {PALETTE} from '../composables/colors';

interface TerracottaPupilZoomProps {
	durationFrames?: number;
}

const PUPIL_X_PERCENT = 72;
const PUPIL_Y_PERCENT = 43;
const MAX_MASK_RADIUS = 2400;

export const TerracottaPupilZoom: React.FC<TerracottaPupilZoomProps> = ({
	durationFrames = 360,
}) => {
	const frame = useCurrentFrame();
	const {width, height} = useVideoConfig();

	// Image zoom: scale 1 → 22 over first 85%
	const imgScale = interpolate(frame, [0, durationFrames * 0.85], [1, 22], {
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
	});

	// Mask radius: 0 → 2400 over full duration
	const maskR = interpolate(frame, [0, durationFrames], [0, MAX_MASK_RADIUS], {
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
	});

	// Pupil fire glow opacity: 0.4 → 1 over first 50%
	const fireOpacity = interpolate(
		frame,
		[0, durationFrames * 0.5],
		[0.4, 1],
		{extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
	);

	return (
		<AbsoluteFill style={{background: PALETTE.bgDeep, overflow: 'hidden'}}>
			{/* Terracotta close-up layer */}
			<Img
				src={staticFile('epic-qin/img_terracotta_closeup.png')}
				style={{
					width: '100%',
					height: '100%',
					objectFit: 'cover',
					transform: `scale(${imgScale})`,
					transformOrigin: 'center center',
				}}
			/>

			{/* Pupil fire glow (screen-blended orange radial) */}
			<div
				style={{
					position: 'absolute',
					left: `${PUPIL_X_PERCENT}%`,
					top: `${PUPIL_Y_PERCENT}%`,
					width: 300,
					height: 300,
					borderRadius: '50%',
					background: `radial-gradient(circle, ${PALETTE.forgeOrange}88, transparent 70%)`,
					mixBlendMode: 'screen',
					transform: 'translate(-50%,-50%)',
					opacity: fireOpacity,
					pointerEvents: 'none',
				}}
			/>

			{/* Black circle mask expanding from pupil — clips the bgDeep fill */}
			<AbsoluteFill
				style={{
					background: PALETTE.bgDeep,
					clipPath: `circle(${maskR}px at ${PUPIL_X_PERCENT}% ${PUPIL_Y_PERCENT}%)`,
					pointerEvents: 'none',
				}}
			/>
		</AbsoluteFill>
	);
};

export default TerracottaPupilZoom;
