import React, {useCallback, useRef} from 'react';
import {
	AbsoluteFill,
	interpolate,
	useCurrentFrame,
	useVideoConfig,
} from 'remotion';
import {PALETTE} from '../composables/colors';

interface TimeWarpTunnelProps {
	durationFrames?: number;
}

const PARTICLE_COUNT = 250;
const COLORS = [PALETTE.gold, PALETTE.goldBright, PALETTE.forgeOrange, '#ffffff'];

// Mulberry32 seeded PRNG for deterministic particle initialization
function mulberry32(seed: number) {
	return function () {
		let t = (seed += 0x6d2b79f5);
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

interface ParticleInit {
	angle: number;
	speed: number;
	color: string;
	size: number;
	startDist: number;
}

function initParticles(): ParticleInit[] {
	const rand = mulberry32(42);
	const particles: ParticleInit[] = [];
	for (let i = 0; i < PARTICLE_COUNT; i++) {
		particles.push({
			angle: rand() * Math.PI * 2,
			speed: 4 + rand() * 6,
			color: COLORS[Math.floor(rand() * COLORS.length)],
			size: rand() * 2 + 0.5,
			startDist: 10 + ((i * 37) % 90), // staggered starting distances
		});
	}
	return particles;
}

const PARTICLES = initParticles();

function drawFrame(
	ctx: CanvasRenderingContext2D,
	frame: number,
	width: number,
	height: number,
) {
	const cx = width / 2;
	const cy = height / 2;
	const maxScreenDist = Math.max(width, height) * 1.5 / 8;

	ctx.fillStyle = PALETTE.bgDeep;
	ctx.fillRect(0, 0, width, height);

	for (const p of PARTICLES) {
		// Deterministic dist: startDist increments by speed each frame; wrap when past maxScreenDist
		const cycle = (p.startDist + frame * p.speed) % (maxScreenDist + 50);
		const dist = cycle < 10 ? 10 : cycle;

		const screenX = Math.cos(p.angle) * dist * 8;
		const screenY = Math.sin(p.angle) * dist * 8;

		const x = cx + screenX;
		const y = cy + screenY;
		const radius = 1 + dist * 0.1;
		const alpha = Math.min(1, dist / 100);

		// Motion streak toward center
		if (dist > 20) {
			const tailDist = dist - p.speed * 2;
			const tx = cx + Math.cos(p.angle) * tailDist * 8;
			const ty = cy + Math.sin(p.angle) * tailDist * 8;
			ctx.globalAlpha = alpha * 0.4;
			ctx.strokeStyle = p.color;
			ctx.lineWidth = radius * p.size * 0.6;
			ctx.beginPath();
			ctx.moveTo(tx, ty);
			ctx.lineTo(x, y);
			ctx.stroke();
		}

		ctx.globalAlpha = alpha;
		ctx.fillStyle = p.color;
		ctx.beginPath();
		ctx.arc(x, y, radius * p.size, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.globalAlpha = 1;
}

export const TimeWarpTunnel: React.FC<TimeWarpTunnelProps> = ({
	durationFrames = 90,
}) => {
	const frame = useCurrentFrame();
	const {width, height} = useVideoConfig();
	const canvasRef = useRef<HTMLCanvasElement>(null);

	const canvasCb = useCallback(
		(canvas: HTMLCanvasElement | null) => {
			if (!canvas) return;
			const ctx = canvas.getContext('2d');
			if (!ctx) return;
			canvas.width = width;
			canvas.height = height;
			drawFrame(ctx, frame, width, height);
		},
		[frame, width, height],
	);

	const whiteOpacity = interpolate(
		frame,
		[durationFrames - 20, durationFrames],
		[0, 0.4],
		{extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
	);
	const isLastFrame = frame >= durationFrames - 1;

	return (
		<AbsoluteFill style={{background: PALETTE.bgDeep}}>
			<canvas
				ref={canvasCb}
				width={width}
				height={height}
				style={{
					position: 'absolute',
					top: 0,
					left: 0,
					width,
					height,
				}}
			/>
			<AbsoluteFill
				style={{
					background: isLastFrame
						? '#ffffff'
						: `rgba(255,255,255,${whiteOpacity})`,
					pointerEvents: 'none',
				}}
			/>
		</AbsoluteFill>
	);
};

export default TimeWarpTunnel;
