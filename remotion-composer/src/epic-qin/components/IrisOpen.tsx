import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {PALETTE} from '../composables/colors';

interface IrisOpenProps {
	durationFrames?: number;
	direction?: 'open' | 'close';
	color?: string;
}

export const IrisOpen: React.FC<IrisOpenProps> = ({
	durationFrames = 30,
	direction = 'open',
	color = PALETTE.bgDeep,
}) => {
	const frame = useCurrentFrame();
	const progress = interpolate(frame, [0, durationFrames], [0, 80], {
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
	});
	const r = direction === 'open' ? progress : 80 - progress;

	return (
		<AbsoluteFill
			style={{
				background: color,
				clipPath: `circle(${r}% at 50% 50%)`,
				zIndex: 200,
				pointerEvents: 'none',
			}}
		/>
	);
};

export default IrisOpen;
