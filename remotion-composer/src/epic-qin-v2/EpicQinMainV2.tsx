import React, { useEffect, useMemo, useState } from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  staticFile,
  OffthreadVideo,
  Img,
  interpolate,
  delayRender,
  continueRender,
  Sequence,
} from 'remotion';
import PALETTE from './composables/colors';
import Vignette from './components/Vignette';
import EmberParticles from './components/EmberParticles';
import FilmGrain from './components/FilmGrain';
import CinematicSubtitle from './components/CinematicSubtitle';
import MainTitleSlam from './components/MainTitleSlam';
import SixKingdomConquest from './components/SixKingdomConquest';
import ImperialSealPress from './components/ImperialSealPress';
import FlameToAsh from './components/FlameToAsh';
import EchoFade from './components/EchoFade';

type AtelierName =
  | 'MainTitleSlam'
  | 'SixKingdomConquest'
  | 'ImperialSealPress'
  | 'FlameToAsh'
  | 'EchoFade'
  | null;

type Scene = {
  id: string;
  start_s: number;
  end_s: number;
  section: 'prologue' | 'war' | 'unification' | 'system' | 'fall' | 'epilogue';
  asset_type: 'video' | 'image' | 'black' | 'atelier_full';
  video_file?: string | null;
  bg_image?: string | null;
  // Overlay atelier component
  atelier: AtelierName;
  atelier_props?: any;
  // Show subtitles on this scene
  subtitle_show: boolean;
  // Ken burns for image backgrounds
  ken_burns?: 'zoom_in' | 'pan_right' | null;
};

type Cue = {
  startMs: number;
  endMs: number;
  text: string;
  speaker: 'history' | 'inner';
};

const AtelierRenderer: React.FC<{
  name: AtelierName;
  localFrame: number;
  durationFrames: number;
  props?: any;
}> = ({ name, localFrame: _lf, durationFrames: _df, props }) => {
  if (!name) return null;
  switch (name) {
    case 'MainTitleSlam':
      return (
        <MainTitleSlam
          text={props.text}
          subtitle={props.subtitle}
          variant={props.variant || 'gold'}
          durationFrames={props.durationFrames}
        />
      );
    case 'SixKingdomConquest':
      return (
        <SixKingdomConquest
          schedule={props.schedule}
          durationFrames={props.durationFrames}
        />
      );
    case 'ImperialSealPress':
      return <ImperialSealPress durationFrames={props.durationFrames} />;
    case 'FlameToAsh':
      return <FlameToAsh durationFrames={props.durationFrames} />;
    case 'EchoFade':
      return <EchoFade durationFrames={props.durationFrames} />;
    default:
      return null;
  }
};

export const EpicQinMainV2: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const current_s = frame / fps;

  const [scenes, setScenes] = useState<Scene[]>([]);
  const [subtitles, setSubtitles] = useState<Cue[]>([]);
  const [dataReady, setDataReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const h = delayRender('EpicQinV2 load scenes + subtitles');
    Promise.all([
      fetch(staticFile('epic-qin-v2/scenes.json')).then((r) => r.json()),
      fetch(staticFile('epic-qin-v2/subtitles.json')).then((r) => r.json()),
    ])
      .then(([s, c]) => {
        if (cancelled) return;
        setScenes(s);
        setSubtitles(c);
        setDataReady(true);
        continueRender(h);
      })
      .catch((err) => {
        console.error('EpicQinV2 load error', err);
        if (!cancelled) {
          setDataReady(true);
          continueRender(h);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const current: Scene | null = useMemo(() => {
    if (!scenes.length) return null;
    return (
      scenes.find((s) => current_s >= s.start_s && current_s < s.end_s) ||
      scenes[scenes.length - 1]
    );
  }, [scenes, current_s]);

  const activeCue: Cue | null = useMemo(() => {
    const t_ms = current_s * 1000;
    const matches = subtitles.filter((c) => t_ms >= c.startMs && t_ms < c.endMs);
    // Inner voice is sparse and intimate; let it take precedence over history when both overlap.
    return matches.find((c) => c.speaker === 'inner') || matches[0] || null;
  }, [subtitles, current_s]);

  if (!dataReady || !current) {
    return <AbsoluteFill style={{ background: PALETTE.bgDeep }} />;
  }

  const startFrame = Math.round(current.start_s * fps);
  const endFrame = Math.round(current.end_s * fps);
  const localFrame = frame - startFrame;
  const durationFrames = endFrame - startFrame;

  // Ken burns
  const kbScale =
    current.ken_burns === 'zoom_in'
      ? interpolate(localFrame, [0, durationFrames], [1, 1.12], {
          extrapolateRight: 'clamp',
        })
      : 1;
  const kbTranslateX =
    current.ken_burns === 'pan_right'
      ? interpolate(localFrame, [0, durationFrames], [-40, 40], {
          extrapolateRight: 'clamp',
        })
      : 0;

  // Ember mode
  let emberMode: 'war' | 'system' | 'ending' = 'system';
  if (current.section === 'war' || current.section === 'prologue' || current.section === 'fall') {
    emberMode = 'war';
  } else if (current.section === 'epilogue') {
    emberMode = 'ending';
  } else {
    emberMode = 'system';
  }

  // Scene enter fade (12 frames)
  const sceneEnterOpacity = interpolate(localFrame, [0, 12], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // atelier_full replaces the base layer
  const atelierReplacesBase = current.asset_type === 'atelier_full';

  // Merge atelier_props with computed durationFrames
  const atelierProps = {
    ...(current.atelier_props || {}),
    durationFrames,
  };

  const showSubtitle = current.subtitle_show && activeCue !== null;

  return (
    <AbsoluteFill style={{ background: PALETTE.bgDeep, overflow: 'hidden' }}>
      {/* Base layer */}
      {!atelierReplacesBase && current.asset_type === 'video' && current.video_file && (
        <OffthreadVideo
          key={current.id}
          src={staticFile(`epic-qin-v2/${current.video_file}`)}
          muted
          loop
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            opacity: sceneEnterOpacity,
          }}
        />
      )}
      {!atelierReplacesBase &&
        (current.asset_type === 'image') &&
        current.bg_image && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              overflow: 'hidden',
              opacity: sceneEnterOpacity,
            }}
          >
            <Img
              src={staticFile(`epic-qin-v2/${current.bg_image}`)}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: `scale(${kbScale}) translateX(${kbTranslateX}px)`,
              }}
            />
            {current.atelier && (
              <AbsoluteFill
                style={{
                  background: `linear-gradient(180deg, ${PALETTE.bgDeep}aa 0%, ${PALETTE.bgDeep}33 40%, ${PALETTE.bgDeep}bb 100%)`,
                }}
              />
            )}
          </div>
        )}
      {!atelierReplacesBase && current.asset_type === 'black' && (
        <AbsoluteFill style={{ background: PALETTE.bgDeep, opacity: sceneEnterOpacity }} />
      )}

      {/* Atelier overlay (or full) — wrap in <Sequence> so useCurrentFrame is local */}
      {current.atelier && (
        <Sequence from={startFrame} style={{ position: 'absolute', inset: 0 }}>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              opacity: atelierReplacesBase ? 1 : sceneEnterOpacity,
            }}
          >
            <AtelierRenderer
              name={current.atelier}
              localFrame={localFrame}
              durationFrames={durationFrames}
              props={atelierProps}
            />
          </div>
        </Sequence>
      )}

      {/* Embers */}
      <EmberParticles mode={emberMode} density={current.section === 'war' ? 1 : 0.5} />

      {/* Vignette */}
      <Vignette strength={current.section === 'epilogue' ? 0.55 : 0.42} />

      {/* Film grain */}
      <FilmGrain opacity={0.06} />

      {/* Letterbox 2.35:1 — 1080 - 1920/2.35 ≈ 264, ~132 per side */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 132,
          background: '#000',
          zIndex: 100,
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: 132,
          background: '#000',
          zIndex: 100,
          pointerEvents: 'none',
        }}
      />

      {/* Subtitle */}
      {showSubtitle && <CinematicSubtitle cue={activeCue} />}
    </AbsoluteFill>
  );
};

export default EpicQinMainV2;
