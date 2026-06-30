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
import TextImpact from './components/TextImpact';
import TerracottaPupilZoom from './components/TerracottaPupilZoom';
import QinCharacterSeal from './components/QinCharacterSeal';
import WarringStatesMap from './components/WarringStatesMap';
import CountyGrid from './components/CountyGrid';
import CharacterUnification from './components/CharacterUnification';
import BambooScrollEdict from './components/BambooScrollEdict';
import TerracottaArmyPullout from './components/TerracottaArmyPullout';
import ArmyToModernDissolve from './components/ArmyToModernDissolve';

type Scene = {
  id: string;
  start_s: number;
  end_s: number;
  section: 'opening' | 'war' | 'system' | 'fall' | 'ending';
  asset_type: 'seedance_video' | 'seedream_image' | 'atelier' | 'solid' | 'atelier_with_bg';
  video_shot: string | null;
  bg_image: string | null;
  atelier_component: string | null;
  subtitle_show: boolean;
  ember_mode: 'war' | 'system' | 'ending';
  text_impact: null | { text: string; variant: 'seal' | 'bronze' | 'fire'; at_s: number };
  ken_burns: 'zoom_in' | 'pan_right' | null;
};

type Cue = {
  startMs: number;
  endMs: number;
  text: string;
  speaker: 'history' | 'inner';
};

// Hard-coded conquest progression for WarringStatesMap overlay
const CONQUEST_SCHEDULE: { kingdom: string; at_s: number; year: string }[] = [
  { kingdom: 'han', at_s: 68, year: '前230' },
  { kingdom: 'zhao', at_s: 71, year: '前228' },
  { kingdom: 'wei', at_s: 74, year: '前225' },
  { kingdom: 'chu', at_s: 77, year: '前223' },
  { kingdom: 'yan', at_s: 80, year: '前222' },
  { kingdom: 'qi', at_s: 83, year: '前221' },
];

const AtelierRenderer: React.FC<{
  name: string | null;
  localFrame: number;
  durationFrames: number;
  conquered: string[];
  yearText: string;
}> = ({ name, localFrame, durationFrames, conquered, yearText }) => {
  switch (name) {
    case 'TerracottaPupilZoom':
      return <TerracottaPupilZoom durationFrames={durationFrames} />;
    case 'QinCharacterSeal':
      return <QinCharacterSeal durationFrames={durationFrames} />;
    case 'WarringStatesMap':
      return <WarringStatesMap conquered={conquered} yearText={yearText} />;
    case 'CountyGrid':
      return <CountyGrid durationFrames={durationFrames} />;
    case 'CharacterUnification':
      return <CharacterUnification durationFrames={durationFrames} />;
    case 'BambooScrollEdict':
      return <BambooScrollEdict durationFrames={durationFrames} />;
    case 'TerracottaArmyPullout':
      return <TerracottaArmyPullout durationFrames={durationFrames} />;
    case 'ArmyToModernDissolve':
      return <ArmyToModernDissolve durationFrames={durationFrames} />;
    default:
      return null;
  }
};

export const EpicQinMain: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const current_s = frame / fps;

  const [scenes, setScenes] = useState<Scene[]>([]);
  const [subtitles, setSubtitles] = useState<Cue[]>([]);
  const [dataReady, setDataReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const h = delayRender('EpicQin load scenes + subtitles');
    Promise.all([
      fetch(staticFile('epic-qin/scenes.json')).then((r) => r.json()),
      fetch(staticFile('epic-qin/subtitles.json')).then((r) => r.json()),
    ])
      .then(([s, c]) => {
        if (cancelled) return;
        setScenes(s);
        setSubtitles(c);
        setDataReady(true);
        continueRender(h);
      })
      .catch((err) => {
        console.error('EpicQin load error', err);
        if (!cancelled) {
          setDataReady(true);
          continueRender(h);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Active scene
  const current: Scene | null = useMemo(() => {
    if (!scenes.length) return null;
    return (
      scenes.find((s) => current_s >= s.start_s && current_s < s.end_s) ||
      scenes[scenes.length - 1]
    );
  }, [scenes, current_s]);

  // Active subtitle cue
  const activeCue: Cue | null = useMemo(() => {
    const t_ms = current_s * 1000;
    return subtitles.find((c) => t_ms >= c.startMs && t_ms < c.endMs) || null;
  }, [subtitles, current_s]);

  // Conquered kingdoms up to current time
  const conquered = useMemo(
    () => CONQUEST_SCHEDULE.filter((c) => current_s >= c.at_s).map((c) => c.kingdom),
    [current_s],
  );
  const lastConquest = useMemo(() => {
    const past = CONQUEST_SCHEDULE.filter((c) => current_s >= c.at_s);
    return past.length ? past[past.length - 1].year : '';
  }, [current_s]);

  if (!dataReady || !current) {
    return (
      <AbsoluteFill style={{ background: PALETTE.bgDeep }} />
    );
  }

  const startFrame = Math.round(current.start_s * fps);
  const endFrame = Math.round(current.end_s * fps);
  const localFrame = frame - startFrame;
  const durationFrames = endFrame - startFrame;

  // Video offset (within the shot file, startFrom)
  const videoStartOffset = 0; // always start the mp4 at beginning; we only play a chunk
  const videoEndOffset = Math.max(1, Math.round((current.end_s - current.start_s) * fps));

  // Ken burns transform
  const kbScale =
    current.ken_burns === 'zoom_in'
      ? interpolate(localFrame, [0, durationFrames], [1, 1.1], {
          extrapolateRight: 'clamp',
        })
      : 1;
  const kbTranslateX =
    current.ken_burns === 'pan_right'
      ? interpolate(localFrame, [0, durationFrames], [-30, 30], {
          extrapolateRight: 'clamp',
        })
      : 0;

  // Decide what to render as base layer
  // scene-001 (TerracottaPupilZoom): atelier fully replaces video (pupil zoom has its own image+mask)
  const atelierReplacesBase =
    current.atelier_component === 'TerracottaPupilZoom';

  const emberMode: 'war' | 'system' | 'ending' =
    current.section === 'war' || current.section === 'opening' || current.section === 'fall'
      ? 'war'
      : current.section === 'ending'
      ? 'ending'
      : 'system';

  const showSubtitle = current.subtitle_show && activeCue !== null;

  // Active text impact
  const showImpact =
    current.text_impact &&
    current_s >= current.text_impact.at_s &&
    current_s < current.text_impact.at_s + Math.max(3, (current.end_s - current.text_impact.at_s) * 0.6);

  // Scene transition: cross-fade at start of each scene (15 frames)
  const sceneEnterOpacity = interpolate(localFrame, [0, 15], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill style={{ background: PALETTE.bgDeep, overflow: 'hidden' }}>
      {/* Base layer: video / image / solid */}
      {!atelierReplacesBase && current.asset_type === 'seedance_video' && current.video_shot && (
        <OffthreadVideo
          key={current.id}
          src={staticFile(`epic-qin/${current.video_shot}`)}
          muted
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            opacity: sceneEnterOpacity,
          }}
        />
      )}
      {!atelierReplacesBase &&
        (current.asset_type === 'seedream_image' || current.asset_type === 'atelier_with_bg') &&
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
              src={staticFile(`epic-qin/${current.bg_image}`)}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: `scale(${kbScale}) translateX(${kbTranslateX}px)`,
              }}
            />
            {/* Darken bg for atelier overlays */}
            {current.atelier_component && (
              <AbsoluteFill
                style={{
                  background: `linear-gradient(180deg, ${PALETTE.bgDeep}aa 0%, ${PALETTE.bgDeep}44 40%, ${PALETTE.bgDeep}cc 100%)`,
                }}
              />
            )}
          </div>
        )}
      {(current.asset_type === 'solid' ||
        (current.asset_type === 'atelier' && !current.atelier_component && !current.bg_image)) && (
        <AbsoluteFill style={{ background: PALETTE.bgDeep, opacity: sceneEnterOpacity }} />
      )}
      {current.asset_type === 'atelier_with_bg' && !current.bg_image && (
        <AbsoluteFill style={{ background: PALETTE.bgDeep }} />
      )}

      {/* Atelier component overlay (or replacement) */}
      {current.atelier_component && (
        <div style={{ position: 'absolute', inset: 0, opacity: atelierReplacesBase ? 1 : sceneEnterOpacity }}>
          <AtelierRenderer
            name={current.atelier_component}
            localFrame={localFrame}
            durationFrames={durationFrames}
            conquered={conquered}
            yearText={lastConquest}
          />
        </div>
      )}

      {/* Ember particles */}
      <EmberParticles mode={emberMode} density={current.section === 'war' ? 1 : 0.5} />

      {/* Vignette */}
      <Vignette strength={current.section === 'ending' ? 0.55 : 0.42} />

      {/* Film grain */}
      <FilmGrain opacity={0.06} />

      {/* Text Impact (title cards) */}
      {showImpact && current.text_impact && (
        <TextImpact
          text={current.text_impact.text}
          variant={current.text_impact.variant}
          size={current.text_impact.variant === 'seal' ? 96 : current.text_impact.variant === 'fire' ? 82 : 76}
          durationFrames={Math.min(durationFrames, 120)}
        />
      )}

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

export default EpicQinMain;
