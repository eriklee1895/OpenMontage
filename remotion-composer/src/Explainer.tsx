import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadFont } from "@remotion/google-fonts/SpaceGrotesk";
import { TextCard } from "./components/TextCard";
import { StatCard } from "./components/StatCard";
import { CalloutBox } from "./components/CalloutBox";
import { ComparisonCard } from "./components/ComparisonCard";
import { BarChart } from "./components/charts/BarChart";
import { LineChart } from "./components/charts/LineChart";
import { PieChart } from "./components/charts/PieChart";
import { KPIGrid } from "./components/charts/KPIGrid";
import { ProgressBar } from "./components/ProgressBar";
import { CaptionOverlay, WordCaption } from "./components/CaptionOverlay";
import { SectionTitle } from "./components/SectionTitle";
import { StatReveal } from "./components/StatReveal";
import { HeroTitle } from "./components/HeroTitle";
import { CJKChapterCard } from "./components/CJKChapterCard";
import { BigYearCard } from "./components/BigYearCard";
import { CountUpNumber } from "./components/CountUpNumber";
import { KineticKeyword } from "./components/KineticKeyword";
import { PoemQuotation } from "./components/PoemQuotation";
import { RiseFallLine } from "./components/RiseFallLine";
import { ThreePanelSplit } from "./components/ThreePanelSplit";
import { BrushWipe } from "./components/BrushWipe";
import { FilmOverlay } from "./components/FilmOverlay";
import { EndCalligraphy } from "./components/EndCalligraphy";
import { DigitalRain } from "./components/DigitalRain";
import { StampMontage } from "./components/StampMontage";
import { NioBigStat } from "./components/NioBigStat";
import { GoldParticles, SignalAccent } from "./components/NioAmbient";
import { CJKBarChart } from "./components/CJKBarChart";
import { ChineseSubtitle, type CaptionCue } from "./components/ChineseSubtitle";
import { AnimeScene } from "./components/AnimeScene";
import type { CameraMotion } from "./components/AnimeScene";
import { TerminalScene } from "./components/TerminalScene";
import type { TerminalStep } from "./components/TerminalScene";
import { ScreenshotScene } from "./components/ScreenshotScene";
import type { ScreenshotStep } from "./components/ScreenshotScene";
import { ProviderChip } from "./components/ProviderChip";
import { resolveAsset } from "./lib/resolveAsset";
import type { ParticleType } from "./components/ParticleOverlay";
import { resolveTheme, type ThemeConfig, DEFAULT_THEME } from "./Root";

// Load Space Grotesk font for cinematic typography
const { fontFamily } = loadFont("normal", {
  weights: ["400", "700"],
  subsets: ["latin"],
});

// ---------------------------------------------------------------------------
// Animated Background — Gradient Mesh + Floating Orbs
// ---------------------------------------------------------------------------

// Parse hex color to RGB components
function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "");
  const bigint = parseInt(clean.length === 3
    ? clean.split("").map(c => c + c).join("")
    : clean, 16);
  return { r: (bigint >> 16) & 255, g: (bigint >> 8) & 255, b: bigint & 255 };
}

// Detect if a color is "light" (for choosing grid/overlay treatment)
function isLightColor(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex);
  return (r * 299 + g * 587 + b * 114) / 1000 > 128;
}

// Scrim painted behind a hero title. It has to wash *away* from the theme's
// text color: a dark scrim under a light theme's dark text drops the pair to
// ~3.4:1, which is the same legibility bug in reverse.
function heroScrim(theme: ThemeConfig): string {
  const { r, g, b } = hexToRgb(
    isLightColor(theme.backgroundColor) ? "#FFFFFF" : "#0F172A"
  );
  return (
    `radial-gradient(ellipse at center, rgba(${r},${g},${b},0.35) 0%, ` +
    `rgba(${r},${g},${b},0.55) 100%)`
  );
}

// Darken/lighten a color by mixing toward black or white
function shiftColor(hex: string, amount: number): string {
  const { r, g, b } = hexToRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  if (amount < 0) {
    // Darken
    const f = 1 + amount;
    return `rgb(${clamp(r * f)}, ${clamp(g * f)}, ${clamp(b * f)})`;
  }
  // Lighten
  return `rgb(${clamp(r + (255 - r) * amount)}, ${clamp(g + (255 - g) * amount)}, ${clamp(b + (255 - b) * amount)})`;
}

const AnimatedBackground: React.FC<{ theme: ThemeConfig; minimal?: boolean }> = ({ theme, minimal }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const bg = theme.backgroundColor;
  const primary = theme.primaryColor;
  const accent = theme.accentColor;
  const surface = theme.surfaceColor;
  const light = isLightColor(bg);

  // For dark CJK themes, render a nearly-static black with very subtle gold dust
  if (minimal || theme.primaryColor === "#00B0FF") {
    // NIO dark-gold-cjk theme — very subtle floating gold particles, no sweeping gradients
    const particleCount = 40;
    const particles = [];
    for (let i = 0; i < particleCount; i++) {
      const seed = (i * 9301 + 49297) % 233280;
      const px = ((seed / 233280) * 1920);
      const py = (((seed * 7) % 233280) / 233280) * 1080;
      const size = 2 + ((seed * 3) % 7);
      const spd = 8 + ((seed * 5) % 14);
      const y = (py + frame * spd * 0.3) % 1100 - 50;
      const x = px + Math.sin(frame / (fps * (6 + (i%5)))) * 8;
      const opacity = 0.15 + Math.sin(frame / (fps * 4) + i) * 0.1;
      particles.push(
        <div key={i} style={{
          position: "absolute", left: x, top: y, width: size, height: size,
          borderRadius: "50%", background: i%3===0 ? accent : primary, opacity,
          filter: `blur(${Math.ceil(size/2)}px)`,
        }} />
      );
    }
    return (
      <AbsoluteFill style={{ background: bg }}>
        {particles}
        <AbsoluteFill style={{
          background: "radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.6) 100%)",
        }} />
      </AbsoluteFill>
    );
  }

  // Slow-moving gradient angles
  const angle1 = 135 + Math.sin(frame / (fps * 8)) * 30;

  // Build gradient from theme colors instead of hardcoded dark blue
  const { r: bgR, g: bgG, b: bgB } = hexToRgb(bg);
  const { r: priR, g: priG, b: priB } = hexToRgb(primary);
  const { r: accR, g: accG, b: accB } = hexToRgb(accent);

  const gradient = `
    radial-gradient(ellipse at ${30 + Math.sin(frame / (fps * 10)) * 20}% ${40 + Math.cos(frame / (fps * 8)) * 20}%,
      rgba(${priR}, ${priG}, ${priB}, 0.15) 0%, transparent 60%),
    radial-gradient(ellipse at ${70 + Math.cos(frame / (fps * 7)) * 20}% ${60 + Math.sin(frame / (fps * 9)) * 25}%,
      rgba(${accR}, ${accG}, ${accB}, 0.1) 0%, transparent 55%),
    linear-gradient(${angle1}deg, ${bg} 0%, ${shiftColor(bg, light ? -0.05 : 0.05)} 40%, ${surface} 70%, ${bg} 100%)
  `;

  // Floating orbs — derived from theme chart colors with low opacity
  const orbColors = theme.chartColors.slice(0, 5);
  const orbOpacity = light ? 0.06 : 0.08;
  const orbs = [
    { x: 20, y: 30, size: 300, color: orbColors[0] || primary, speedX: 7, speedY: 11 },
    { x: 70, y: 60, size: 250, color: orbColors[1] || accent, speedX: 9, speedY: 8 },
    { x: 40, y: 80, size: 200, color: orbColors[2] || primary, speedX: 13, speedY: 6 },
    { x: 80, y: 20, size: 350, color: orbColors[3] || accent, speedX: 11, speedY: 14 },
    { x: 10, y: 70, size: 180, color: orbColors[4] || primary, speedX: 8, speedY: 10 },
  ];

  // Grid and overlay colors adapt to light vs dark backgrounds
  const gridColor = light ? "rgba(0,0,0,0.03)" : "rgba(255,255,255,0.02)";
  const fadeColor = light
    ? `rgba(${bgR},${bgG},${bgB},0.2)`
    : `rgba(${bgR},${bgG},${bgB},0.4)`;

  return (
    <AbsoluteFill style={{ background: gradient }}>
      {/* Floating glow orbs */}
      {orbs.map((orb, i) => {
        const ox = orb.x + Math.sin(frame / (fps * orb.speedX)) * 15;
        const oy = orb.y + Math.cos(frame / (fps * orb.speedY)) * 12;
        const { r, g, b } = hexToRgb(orb.color);
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: `${ox}%`,
              top: `${oy}%`,
              width: orb.size,
              height: orb.size,
              borderRadius: "50%",
              background: `rgba(${r}, ${g}, ${b}, ${orbOpacity})`,
              filter: `blur(${orb.size * 0.4}px)`,
              transform: "translate(-50%, -50%)",
              willChange: "transform",
            }}
          />
        );
      })}

      {/* Subtle grid overlay */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: `
            linear-gradient(${gridColor} 1px, transparent 1px),
            linear-gradient(90deg, ${gridColor} 1px, transparent 1px)
          `,
          backgroundSize: "60px 60px",
          opacity: 0.5 + Math.sin(frame / (fps * 20)) * 0.2,
        }}
      />

      {/* Top gradient fade for depth */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: "30%",
          background: `linear-gradient(to bottom, ${fadeColor}, transparent)`,
        }}
      />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Types — aligned with edit_decisions artifact schema
// ---------------------------------------------------------------------------

interface Cut {
  id: string;
  source?: string;  // optional for typed full-frame scenes (e.g. big_year)
  in_seconds: number;
  out_seconds: number;
  layer?: string;
  type?: string;
  // Component-specific props
  text?: string;
  stat?: string;
  subtitle?: string;
  // Big year card props (type: "big_year")
  year?: string;
  yearFontSize?: number;
  dimOverlay?: number;
  callout_type?: "info" | "warning" | "tip" | "quote";
  title?: string;
  // Video source trim — seek to this point in the source before playback.
  // Defaults to 0 (play from beginning). Use this instead of in_seconds for source trimming.
  source_in_seconds?: number;
  // Comparison props
  leftLabel?: string;
  rightLabel?: string;
  leftValue?: string;
  rightValue?: string;
  // Chart props
  chartData?: any[];
  chartSeries?: any[];
  chartColors?: string[];
  chartAnimation?: string;
  donut?: boolean;
  centerLabel?: string;
  centerValue?: string;
  showGrid?: boolean;
  showValues?: boolean;
  showLegend?: boolean;
  showMarkers?: boolean;
  xLabel?: string;
  yLabel?: string;
  columns?: 2 | 3 | 4;
  // Progress bar props
  progress?: number;
  progressLabel?: string;
  progressColor?: string;
  progressAnimation?: string;
  progressSegments?: any[];
  // Hero title props (when used as scene, not overlay)
  heroSubtitle?: string;
  // Styling overrides
  backgroundColor?: string;
  cardBackgroundColor?: string; // Inner card surface (comparison); defaults to theme.surfaceColor
  backgroundImage?: string; // AI-generated or stock image rendered behind the component
  backgroundVideo?: string; // Video clip rendered behind the component (takes priority over backgroundImage)
  backgroundVideoStart?: number; // Seek position in seconds for background video (default 0)
  backgroundOverlay?: number; // Opacity of dark overlay on backgroundImage/backgroundVideo (0-1, default 0.55)
  color?: string;
  accentColor?: string;
  fontSize?: number;
  // Animation & transitions
  animation?: string;
  transition_in?: string;
  transition_out?: string;
  transition_duration?: number;
  transform?: {
    animation?: string;
    scale?: number;
    position?: string | { x: number; y: number };
  };
  // Anime scene props (type: "anime_scene")
  images?: string[];
  particles?: ParticleType;
  particleColor?: string;
  particleCount?: number;
  particleIntensity?: number;
  vignette?: boolean;
  lightingFrom?: string;
  lightingTo?: string;
  // Terminal scene props (type: "terminal_scene")
  steps?: TerminalStep[];
  terminalTitle?: string;
  prompt?: string;
  // Screenshot scene props (type: "screenshot_scene")
  screenshotSteps?: ScreenshotStep[];
  screenshotSize?: { width: number; height: number };
  cursorStartAt?: [number, number];
  // Kinetic keyword props (type: "kinetic_keyword")
  keywordColor?: string;
  keywordGlow?: string;
  slamFrames?: number;
  holdFrames?: number;
  // Poem quotation props (type: "poem_quote")
  poemLines?: string[];
  poemAttribution?: string;
  poemSealText?: string;
  paperColor?: string;
  inkColor?: string;
  // Rise/fall line (type: "rise_fall_line")
  startYear?: number;
  endYear?: number;
  startX?: number;
  endX?: number;
  milestones?: { year?: number; x?: number; label: string; color?: string; height?: number; sub?: string }[];
  dataPoints?: { x: number; y: number }[];
  yLabels?: [string, string];
  xTicks?: number[];
  yMin?: number;
  yMax?: number;
  showArea?: boolean;
  // Three panel split (type: "three_panel")
  panels?: { keyword: string; subtitle: string; color: string }[];
  // Brush wipe (type: "brush_wipe")
  wipeDirection?: "left-to-right" | "right-to-left" | "top-to-bottom";
  wipeColor?: string;
  wipeMode?: boolean;
  // End calligraphy (type: "end_calligraphy")
  character?: string;
  // CJK bar chart (type: "cjk_bar")
  cjkBars?: { label: string; value: number; sub?: string; highlight?: boolean }[];
  cjkBarUnit?: string;
  cjkBarMaxValue?: number;
  cjkBarPositiveColor?: string;
  cjkBarNegativeColor?: string;
  // Film grain overlay toggle (renders on all scenes when enabled via theme)
  filmGrain?: boolean;
}

interface Overlay {
  type: "section_title" | "stat_reveal" | "hero_title" | "provider_chip" | "cjk_chapter" | "count_up";
  in_seconds: number;
  out_seconds: number;
  text?: string;
  subtitle?: string;
  accentColor?: string;
  titleColor?: string;
  position?: string;
  // provider_chip
  providers?: string[];
  cycleSeconds?: number;
  label?: string;
  // count_up
  start?: number;
  end?: number;
  prefix?: string;
  suffix?: string;
  endLabel?: string;
  countDurationFrames?: number;
  numberFontSize?: number;
  labelFontSize?: number;
}

interface AudioLayer {
  src: string;
  volume?: number;
}

interface AudioConfig {
  narration?: AudioLayer;
  music?: AudioLayer & {
    fadeInSeconds?: number;
    fadeOutSeconds?: number;
    /** Start playback from this offset in seconds (skip quiet intros).
     *  Use the audio_energy tool to find the optimal offset. */
    offsetSeconds?: number;
    /** Loop the music if it's shorter than the video duration. */
    loop?: boolean;
  };
  sfx?: Array<AudioLayer & { startSeconds?: number }>;
}

export interface ExplainerProps {
  [key: string]: unknown;
  cuts: Cut[];
  overlays?: Overlay[];
  captions?: WordCaption[];
  /** Single-line Chinese narration subtitles (pill-style, bottom-center).
   *  These replace the English word-highlight captions for Chinese documentaries. */
  subtitleCaptions?: CaptionCue[];
  audio?: AudioConfig;
}

// ---------------------------------------------------------------------------
// Image Extensions
// ---------------------------------------------------------------------------

const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".bmp", ".tiff", ".tif", ".webp"];
const VIDEO_EXTENSIONS = [".mp4", ".mov", ".webm", ".avi", ".mkv"];

function isImage(source: string): boolean {
  const lower = source.toLowerCase();
  return IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function isVideo(source: string): boolean {
  const lower = source.toLowerCase();
  return VIDEO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

// ---------------------------------------------------------------------------
// Cinematic vignette overlay
// ---------------------------------------------------------------------------

const Vignette: React.FC = () => (
  <AbsoluteFill
    style={{
      background:
        "radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.6) 100%)",
      pointerEvents: "none",
    }}
  />
);

// ---------------------------------------------------------------------------
// Enhanced Image Scene — spring physics, parallax, variety
// ---------------------------------------------------------------------------

const ImageScene: React.FC<{ src: string; animation?: string }> = ({
  src,
  animation,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Smooth spring fade-in
  const fadeIn = spring({ frame, fps, config: { damping: 18, stiffness: 80 } });

  // Fade-out for crossfade effect
  const fadeOutStart = durationInFrames - 8;
  const fadeOut = interpolate(frame, [fadeOutStart, durationInFrames], [1, 0.3], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  let scale = 1;
  let translateX = 0;
  let translateY = 0;
  const anim = animation || "zoom-in";

  // Progress with easing — smoother than linear
  const progress = interpolate(frame, [0, durationInFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  if (anim === "zoom-in") {
    scale = 1 + progress * 0.18;
  } else if (anim === "zoom-out") {
    scale = 1.18 - progress * 0.18;
  } else if (anim === "pan-left") {
    translateX = interpolate(progress, [0, 1], [40, -40]);
    scale = 1.15;
  } else if (anim === "pan-right") {
    translateX = interpolate(progress, [0, 1], [-40, 40]);
    scale = 1.15;
  } else if (anim === "ken-burns" || anim === "ken-burns-slow-zoom") {
    // Cinematic Ken Burns: gentle zoom + diagonal drift
    scale = 1 + progress * 0.22;
    translateX = interpolate(progress, [0, 1], [0, -25]);
    translateY = interpolate(progress, [0, 1], [0, -15]);
  } else if (anim === "parallax") {
    // Subtle parallax — foreground moves faster
    translateY = interpolate(progress, [0, 1], [15, -15]);
    scale = 1.1;
  }
  // "static" or "none" → just display

  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#0F172A" }}>
      <Img
        src={resolveAsset(src)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          opacity: fadeIn * fadeOut,
          transform: `scale(${scale}) translate(${translateX}px, ${translateY}px)`,
          willChange: "transform, opacity",
        }}
      />
      <Vignette />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Enhanced Video Scene
// ---------------------------------------------------------------------------

const VideoScene: React.FC<{
  src: string;
  startFrom?: number;
  transitionIn?: string;
  transitionOut?: string;
  transitionDuration?: number;
  sceneDurationSeconds: number;
  backgroundColor?: string;
}> = ({
  src,
  startFrom = 0,
  transitionIn,
  transitionOut,
  transitionDuration,
  sceneDurationSeconds,
  backgroundColor = "#0F172A",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const durationInFrames = Math.max(1, Math.round(sceneDurationSeconds * fps));

  const hardIn = ["cut", "none"].includes((transitionIn || "").toLowerCase());
  const hardOut = ["cut", "none"].includes((transitionOut || "").toLowerCase());
  const transitionFrames = Math.max(
    1,
    Math.round((transitionDuration ?? 8 / fps) * fps),
  );
  const fadeIn = hardIn
    ? 1
    : interpolate(frame, [0, transitionFrames], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
  const fadeOutStart = Math.max(0, durationInFrames - transitionFrames);
  const fadeOut = hardOut
    ? 1
    : interpolate(frame, [fadeOutStart, durationInFrames], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });

  return (
    <AbsoluteFill style={{ background: backgroundColor }}>
      <OffthreadVideo
        src={resolveAsset(src)}
        startFrom={Math.round(startFrom * fps)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          opacity: fadeIn * fadeOut,
        }}
        muted
      />
      <Vignette />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// KenBurnsShell — subtle slow push-in for data/stat scenes
// ---------------------------------------------------------------------------

const KenBurnsShell: React.FC<{ children: React.ReactNode; scale?: number; driftX?: number; driftY?: number }> = ({
  children, scale = 0.04, driftX = -8, driftY = -4,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const p = Math.min(1, frame / durationInFrames);
  return (
    <AbsoluteFill style={{
      transform: `scale(${1.02 + p * scale}) translate(${p * driftX}px, ${p * driftY}px)`,
    }}>
      {children}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Scene renderer — maps cut type / source to the right component
// ---------------------------------------------------------------------------

// Background image layer — renders an AI-generated/stock image behind data components
const BackgroundImageLayer: React.FC<{
  src: string;
  overlayOpacity?: number;
  children: React.ReactNode;
}> = ({ src, overlayOpacity = 0.55, children }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Subtle ken-burns on the background
  const progress = interpolate(frame, [0, durationInFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const bgScale = 1 + progress * 0.08;

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {/* Background image with subtle zoom */}
      <Img
        src={resolveAsset(src)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${bgScale})`,
          willChange: "transform",
        }}
      />
      {/* Dark overlay for readability */}
      <AbsoluteFill
        style={{
          background: `rgba(15, 23, 42, ${overlayOpacity})`,
        }}
      />
      {/* Component content on top */}
      {children}
    </AbsoluteFill>
  );
};

// Background video layer — plays a looping video behind component content with dark overlay
const BackgroundVideoLayer: React.FC<{
  src: string;
  startFrom?: number;
  overlayOpacity?: number;
  children: React.ReactNode;
}> = ({ src, startFrom = 0, overlayOpacity = 0.55, children }) => {
  const { fps } = useVideoConfig();

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {/* Background video */}
      <OffthreadVideo
        src={resolveAsset(src)}
        startFrom={Math.round(startFrom * fps)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
        }}
        muted
      />
      {/* Dark overlay for readability */}
      <AbsoluteFill
        style={{
          background: `rgba(15, 23, 42, ${overlayOpacity})`,
        }}
      />
      {/* Component content on top */}
      {children}
    </AbsoluteFill>
  );
};

const SceneRenderer: React.FC<{ cut: Cut; theme: ThemeConfig }> = ({ cut, theme }) => {
  // Detect NIO dark-gold-cjk cinematic theme for automatic fintech upgrades
  const isDarkCjk = theme.primaryColor === "#00B0FF";

  // Wrap component with background video or image if specified
  const maybeWrapWithBg = (element: React.ReactElement) => {
    if (cut.backgroundVideo) {
      return (
        <BackgroundVideoLayer
          src={cut.backgroundVideo}
          startFrom={cut.backgroundVideoStart ?? 0}
          overlayOpacity={cut.backgroundOverlay ?? 0.55}
        >
          {element}
        </BackgroundVideoLayer>
      );
    }
    if (cut.backgroundImage) {
      return (
        <BackgroundImageLayer
          src={cut.backgroundImage}
          overlayOpacity={cut.backgroundOverlay ?? 0.55}
        >
          {element}
        </BackgroundImageLayer>
      );
    }
    return element;
  };

  // For data cuts on the dark-gold theme, inject ambient gold particles + scan lines under content
  // and apply Ken Burns slow push-in wrapper (when bg is transparent / #0A0A0C so ambient shows through).
  const dataTypes = new Set([
    "bar_chart", "line_chart", "nio_big_stat", "kpi_grid", "stat_card",
    "big_year", "kinetic_keyword", "text_card", "callout", "comparison",
    "progress_bar", "cjk_bar", "rise_fall_line", "three_panel",
  ]);
  const isDataCut = cut.type ? dataTypes.has(cut.type) : false;
  const bgTransparent = !cut.backgroundColor || cut.backgroundColor === "transparent"
    || cut.backgroundColor === "#0A0A0C" || cut.backgroundColor === "rgba(0,0,0,0)";
  const needsAmbient = isDarkCjk && isDataCut && bgTransparent && !cut.backgroundImage && !cut.backgroundVideo;
  const needsKenBurns = isDarkCjk && isDataCut;

  // Helper to wrap a data element with ambient + KB shell
  const cinematicWrap = (el: React.ReactElement, applyVignette = false) => {
    let wrapped = el;
    if (applyVignette) {
      wrapped = (
        <AbsoluteFill>
          {wrapped}
          <AbsoluteFill style={{
            pointerEvents: "none",
            background: "radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.35) 100%)",
          }} />
        </AbsoluteFill>
      );
    }
    if (needsAmbient) {
      wrapped = (
        <AbsoluteFill>
          <GoldParticles count={24} color="#D4AF37" intensity={0.5} />
          <SignalAccent accent="#D4AF37" count={6} opacity={0.06} />
          {wrapped}
        </AbsoluteFill>
      );
    }
    if (needsKenBurns) {
      wrapped = <KenBurnsShell>{wrapped}</KenBurnsShell>;
    }
    return wrapped;
  };

  // Resolve the scene element based on cut type, then wrap with backgroundImage if set
  // Use transparent bg so the animated gradient background shows through
  // When no explicit backgroundColor on the cut, inherit from theme
  const rawBg = (cut.backgroundImage || cut.backgroundVideo) ? "transparent" : (cut.backgroundColor || theme.surfaceColor);
  const bgColor = (rawBg === theme.backgroundColor || rawBg === "#0F172A" || rawBg === "#0f172a") ? "transparent" : rawBg;
  const textColor = cut.color || theme.textColor;
  const accent = cut.accentColor || theme.accentColor;

  // Fintech/dark shorthands for chart components
  const fintech = isDarkCjk;
  const darkChart = isDarkCjk;

  // Explicit component types — use theme-derived defaults for colors
  if (cut.type === "text_card" && cut.text) {
    return maybeWrapWithBg(cinematicWrap(
      <TextCard text={cut.text} fontSize={cut.fontSize} color={textColor} backgroundColor={bgColor} dark={fintech} />
    ));
  }
  if (cut.type === "big_year" && cut.year) {
    // Full-bleed year card; background video must come via cut.backgroundVideo since
    // BigYearCard applies its own dim overlay and sits on top of footage.
    const { fps } = useVideoConfig();
    const inner = (
      <BigYearCard
        year={cut.year}
        subtitle={cut.subtitle}
        accentColor={accent}
        dimOverlay={cut.dimOverlay ?? 0.55}
        yearFontSize={cut.yearFontSize}
        accentBars={fintech}
      />
    );
    if (cut.backgroundVideo) {
      return (
        <AbsoluteFill>
          <OffthreadVideo
            src={resolveAsset(cut.backgroundVideo)}
            startFrom={Math.round((cut.backgroundVideoStart ?? 0) * fps)}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
            muted
          />
          {inner}
          {(cut.filmGrain ?? false) && <FilmOverlay grainStrength={0.04} flickerStrength={0.02} lightLeak={false} />}
        </AbsoluteFill>
      );
    }
    return <AbsoluteFill style={{ background: bgColor }}>{cinematicWrap(inner)}{(cut.filmGrain ?? false) && <FilmOverlay grainStrength={0.04} />}</AbsoluteFill>;
  }
  if (cut.type === "kinetic_keyword" && cut.text) {
    return (
      <AbsoluteFill>
        {cut.backgroundVideo && (
          <OffthreadVideo
            src={resolveAsset(cut.backgroundVideo)}
            startFrom={Math.round((cut.backgroundVideoStart ?? 0) * useVideoConfig().fps)}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
            muted
          />
        )}
        <AbsoluteFill style={{ background: `rgba(0,0,0,${cut.dimOverlay ?? 0.5})` }} />
        <KineticKeyword
          text={cut.text}
          subtitle={cut.subtitle}
          color={cut.keywordColor}
          glowColor={cut.keywordGlow || accent}
          fontSize={cut.fontSize}
          slamFrames={cut.slamFrames}
          holdFrames={cut.holdFrames}
          lightSweep={(cut as any).lightSweep ?? fintech}
        />
      </AbsoluteFill>
    );
  }
  if (cut.type === "poem_quote" && cut.poemLines) {
    return (
      <AbsoluteFill>
        {cut.backgroundVideo && (
          <OffthreadVideo
            src={resolveAsset(cut.backgroundVideo)}
            startFrom={Math.round((cut.backgroundVideoStart ?? 0) * useVideoConfig().fps)}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
            muted
          />
        )}
        <PoemQuotation
          lines={cut.poemLines}
          attribution={cut.poemAttribution}
          sealText={cut.poemSealText}
          paperColor={cut.paperColor}
          inkColor={cut.inkColor}
          accentColor={accent}
          fontSize={cut.fontSize || 46}
          paperDrift={(cut as any).paperDrift ?? false}
          inkBreath={(cut as any).inkBreath ?? false}
          candleFlicker={(cut as any).candleFlicker ?? false}
        />
      </AbsoluteFill>
    );
  }
  if (cut.type === "rise_fall_line" && cut.milestones) {
    return (
      <AbsoluteFill>
        {cut.backgroundVideo && (
          <OffthreadVideo
            src={resolveAsset(cut.backgroundVideo)}
            startFrom={Math.round((cut.backgroundVideoStart ?? 0) * useVideoConfig().fps)}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
            muted
          />
        )}
        <RiseFallLine
          startX={cut.startX ?? (cut.startYear || 618)}
          endX={cut.endX ?? (cut.endYear || 907)}
          dataPoints={(cut as any).dataPoints}
          milestones={(cut.milestones as any).map((m: any) => ({
            x: m.x ?? m.year,
            label: m.label,
            color: m.color,
            height: m.height,
            sub: m.sub ?? (m.year ? String(m.year) : undefined),
          }))}
          title={cut.text}
          subtitle={(cut as any).subtitle}
          lineColor={cut.keywordGlow || "#D4A84B"}
          accentColor={accent}
          bgOverlay={(cut as any).bgOverlay}
          xLabel={(cut as any).xLabel}
          yLabels={(cut as any).yLabels}
          xTicks={(cut as any).xTicks}
          yMin={(cut as any).yMin}
          yMax={(cut as any).yMax}
          showArea={(cut as any).showArea ?? true}
        />
      </AbsoluteFill>
    );
  }
  if (cut.type === "three_panel" && cut.panels) {
    return (
      <AbsoluteFill>
        {cut.backgroundVideo && (
          <OffthreadVideo
            src={resolveAsset(cut.backgroundVideo)}
            startFrom={Math.round((cut.backgroundVideoStart ?? 0) * useVideoConfig().fps)}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
            muted
          />
        )}
        <ThreePanelSplit panels={cut.panels} title={cut.text} />
      </AbsoluteFill>
    );
  }
  if (cut.type === "brush_wipe") {
    return (
      <BrushWipe
        direction={(cut.wipeDirection as any) || "left-to-right"}
        color={cut.wipeColor || "#C1292E"}
        wipe={cut.wipeMode ?? true}
      />
    );
  }
  if (cut.type === "digital_rain") {
    return (
      <DigitalRain
        convergeAt={(cut as any).convergeAt}
        lockAt={(cut as any).lockAt}
        finalNumber={(cut as any).finalNumber}
        finalColor={(cut as any).finalColor}
        bgColor={cut.backgroundColor || "#0A0A0C"}
        rainColor={(cut as any).rainColor || "#00B0FF"}
        accentColor={accent}
      />
    );
  }
  if (cut.type === "stamp_montage") {
    return (
      <StampMontage
        stamps={(cut as any).stamps}
        finalStamp={(cut as any).finalStamp}
        bgColor={cut.backgroundColor || "#F5E6C8"}
        paperColor={(cut as any).paperColor || "#F5E6C8"}
      />
    );
  }
  if (cut.type === "nio_big_stat" || (cut.type === "kpi_grid" && (cut as any).items)) {
    const items = (cut as any).items || (cut as any).chartData?.map((m: any) => ({
      value: m.value, subtitle: m.sub, color: m.color, prefix: m.label,
    }));
    const stat = (
      <NioBigStat
        title={cut.title}
        items={items}
        columns={(cut.columns as 1|2|3) || 1}
        titleColor={(cut as any).accentColor || "#D4AF37"}
        bgColor={cut.backgroundImage ? "transparent" : (cut.backgroundColor || (fintech ? "transparent" : "#0A0A0C"))}
        dark={fintech}
      />
    );
    const wrapped = needsKenBurns ? <KenBurnsShell>{stat}</KenBurnsShell> : stat;
    if (cut.backgroundImage) {
      return (
        <BackgroundImageLayer
          src={cut.backgroundImage}
          overlayOpacity={cut.backgroundOverlay ?? 0.6}
        >
          {wrapped}
        </BackgroundImageLayer>
      );
    }
    return needsAmbient ? (
      <AbsoluteFill>
        <GoldParticles count={24} color="#D4AF37" intensity={0.5} />
        <SignalAccent accent="#D4AF37" count={6} opacity={0.06} />
        {wrapped}
      </AbsoluteFill>
    ) : wrapped;
  }
  if (cut.type === "end_calligraphy") {
    return (
      <EndCalligraphy
        character={cut.character || "唐"}
        subtitle={cut.subtitle}
        color={cut.inkColor || "#1A1410"}
        accentColor={accent}
      />
    );
  }
  if (cut.type === "cjk_bar" && cut.cjkBars) {
    return (
      <CJKBarChart
        data={cut.cjkBars}
        title={cut.text}
        subtitle={cut.subtitle}
        unit={cut.cjkBarUnit}
        maxValue={cut.cjkBarMaxValue}
        positiveColor={cut.cjkBarPositiveColor || "#D4A84B"}
        negativeColor={cut.cjkBarNegativeColor || "#C1292E"}
        bgOverlay={0.75}
      />
    );
  }
  if (cut.type === "stat_card" && cut.stat) {
    return maybeWrapWithBg(cinematicWrap(
      <StatCard stat={cut.stat} subtitle={cut.subtitle} accentColor={accent} backgroundColor={bgColor} dark={fintech} />
    ));
  }
  if (cut.type === "callout" && cut.text) {
    return maybeWrapWithBg(
      <CalloutBox
        text={cut.text} type={cut.callout_type} title={cut.title}
        borderColor={accent} backgroundColor={cut.backgroundColor || theme.surfaceColor}
        textColor={textColor} containerBackgroundColor={bgColor}
      />
    );
  }
  if (cut.type === "comparison" && cut.leftLabel && cut.rightLabel && cut.leftValue && cut.rightValue) {
    return maybeWrapWithBg(
      <ComparisonCard
        leftLabel={cut.leftLabel} rightLabel={cut.rightLabel}
        leftValue={cut.leftValue} rightValue={cut.rightValue}
        title={cut.title} backgroundColor={bgColor} textColor={textColor}
        cardBackgroundColor={cut.cardBackgroundColor || theme.surfaceColor}
      />
    );
  }
  if (cut.type === "hero_title" && cut.text) {
    return maybeWrapWithBg(
      <HeroTitle
        title={cut.text}
        subtitle={cut.heroSubtitle || cut.subtitle}
        accentColor={accent}
        textColor={textColor}
        subtitleColor={theme.mutedTextColor}
        scrimBackground={heroScrim(theme)}
      />
    );
  }
  if (cut.type === "terminal_scene" && cut.steps) {
    return maybeWrapWithBg(
      <TerminalScene
        title={cut.terminalTitle || "Terminal"}
        steps={cut.steps as TerminalStep[]}
        prompt={cut.prompt}
        accentColor={accent}
        backgroundColor={bgColor || theme.backgroundColor}
      />
    );
  }
  if (cut.type === "screenshot_scene" && cut.backgroundImage && cut.screenshotSteps) {
    return (
      <ScreenshotScene
        backgroundImage={cut.backgroundImage}
        backgroundSize={cut.screenshotSize}
        steps={cut.screenshotSteps as ScreenshotStep[]}
        accentColor={accent}
        cursorStartAt={cut.cursorStartAt}
      />
    );
  }

  // --- Chart types — use theme.chartColors as default palette ---
  if (cut.type === "bar_chart" && cut.chartData) {
    const anyCut = cut as any;
    return maybeWrapWithBg(cinematicWrap(
      <BarChart
        data={cut.chartData} title={cut.title} colors={cut.chartColors || theme.chartColors}
        animationStyle={(cut.chartAnimation as any) || "grow-up"}
        showGrid={cut.showGrid ?? true} showValues={cut.showValues ?? true} backgroundColor={bgColor}
        textColor={textColor}
        variant={fintech ? "fintech" : "default"} dark={darkChart}
        xLabel={cut.xLabel} yLabel={cut.yLabel}
        referenceLines={anyCut.referenceLines}
        valueFormatter={anyCut.valueFormatter}
      />, true // apply chart vignette
    ));
  }
  if (cut.type === "line_chart" && cut.chartSeries) {
    const anyCut = cut as any;
    return maybeWrapWithBg(cinematicWrap(
      <LineChart
        series={cut.chartSeries} title={cut.title} colors={cut.chartColors || theme.chartColors}
        animationStyle={(cut.chartAnimation as any) || "draw"}
        showGrid={cut.showGrid ?? true} showMarkers={cut.showMarkers ?? true} showLegend={cut.showLegend ?? false}
        xLabel={cut.xLabel} yLabel={cut.yLabel} backgroundColor={bgColor}
        textColor={textColor}
        variant={fintech ? "fintech" : "default"} dark={darkChart}
        xLabels={anyCut.xLabels} smooth={anyCut.smooth ?? fintech}
        highlightEndpoint={anyCut.highlightEndpoint ?? fintech}
        referenceLines={anyCut.referenceLines}
        referenceBands={anyCut.referenceBands}
        valueFormatter={anyCut.valueFormatter}
      />, true // apply chart vignette
    ));
  }
  if (cut.type === "pie_chart" && cut.chartData) {
    return maybeWrapWithBg(
      <PieChart
        data={cut.chartData} title={cut.title} colors={cut.chartColors || theme.chartColors}
        animationStyle={(cut.chartAnimation as any) || "expand"}
        donut={cut.donut} centerLabel={cut.centerLabel} centerValue={cut.centerValue}
        showLegend={cut.showLegend} backgroundColor={bgColor}
        textColor={textColor}
      />
    );
  }
  if (cut.type === "kpi_grid" && cut.chartData) {
    return maybeWrapWithBg(
      <KPIGrid
        metrics={cut.chartData} title={cut.title} columns={cut.columns}
        colors={cut.chartColors || theme.chartColors} animationStyle={(cut.chartAnimation as any) || "count-up"}
        backgroundColor={bgColor}
        textColor={textColor}
      />
    );
  }
  if (cut.type === "progress_bar" && cut.progress !== undefined) {
    return maybeWrapWithBg(
      <AbsoluteFill
        style={{
          background: bgColor || theme.surfaceColor,
          display: "flex", alignItems: "center", justifyContent: "center",
          padding: "80px 120px",
        }}
      >
        {cut.title && (
          <div style={{
            position: "absolute", top: 120, fontSize: 48, fontWeight: 700,
            color: textColor, textAlign: "center", width: "100%",
          }}>
            {cut.title}
          </div>
        )}
        <ProgressBar
          progress={cut.progress} label={cut.progressLabel}
          color={cut.progressColor || accent}
          animationStyle={(cut.progressAnimation as any) || "fill"}
          segments={cut.progressSegments} backgroundColor={cut.backgroundColor || theme.surfaceColor}
        />
      </AbsoluteFill>
    );
  }

  // --- Anime scene (multi-image crossfade + particles) ---
  if (cut.type === "anime_scene" && cut.images && cut.images.length > 0) {
    return (
      <AnimeScene
        images={cut.images}
        animation={(cut.animation as CameraMotion) || "ken-burns"}
        particles={cut.particles}
        particleColor={cut.particleColor}
        particleCount={cut.particleCount}
        particleIntensity={cut.particleIntensity}
        backgroundColor={cut.backgroundColor}
        vignette={cut.vignette ?? true}
        lightingFrom={cut.lightingFrom}
        lightingTo={cut.lightingTo}
        sceneDurationSeconds={cut.out_seconds - cut.in_seconds}
      />
    );
  }

  // --- Media types (image / video fallback) ---
  const animation = cut.animation || cut.transform?.animation;

  if (cut.source && isImage(cut.source)) {
    const dim = (cut as any).dim as number | undefined;
    return (
      <AbsoluteFill>
        {maybeWrapWithBg(<ImageScene src={cut.source} animation={animation} />)}
        {dim !== undefined && dim > 0 && (
          <AbsoluteFill style={{ background: `rgba(0,0,0,${dim})`, pointerEvents: "none" }} />
        )}
      </AbsoluteFill>
    );
  }

  if (cut.source && isVideo(cut.source)) {
    const dim = (cut as any).dim as number | undefined;
    return (
      <AbsoluteFill>
        {maybeWrapWithBg(
          <AbsoluteFill>
            <VideoScene
              src={cut.source}
              startFrom={cut.source_in_seconds ?? 0}
              transitionIn={cut.transition_in}
              transitionOut={cut.transition_out}
              transitionDuration={cut.transition_duration}
              sceneDurationSeconds={cut.out_seconds - cut.in_seconds}
              backgroundColor={cut.backgroundColor}
            />
          </AbsoluteFill>,
        )}
        {dim !== undefined && dim > 0 && (
          <AbsoluteFill style={{ background: `rgba(0,0,0,${dim})`, pointerEvents: "none" }} />
        )}
        {(cut.filmGrain ?? true) && <FilmOverlay grainStrength={0.05} />}
      </AbsoluteFill>
    );
  }

  // Final fallback — try as image if source exists, otherwise show text_card
  if (cut.source) {
    return maybeWrapWithBg(<ImageScene src={cut.source} animation={animation} />);
  }

  // No source, no type — render as text card with cut id as fallback
  return <TextCard text={cut.text || cut.id} color={textColor} backgroundColor={bgColor} />;
};

// ---------------------------------------------------------------------------
// Overlay renderer
// ---------------------------------------------------------------------------

const OverlayRenderer: React.FC<{ overlay: Overlay; theme: ThemeConfig }> = ({
  overlay,
  theme,
}) => {
  if (overlay.type === "section_title") {
    return (
      <SectionTitle
        title={overlay.text || ""}
        subtitle={overlay.subtitle}
        accentColor={overlay.accentColor || theme.accentColor}
        textColor={theme.textColor}
        position={(overlay.position as any) || "top-left"}
      />
    );
  }
  if (overlay.type === "stat_reveal") {
    return (
      <StatReveal
        stat={overlay.text || ""}
        label={overlay.subtitle}
        accentColor={overlay.accentColor || theme.accentColor}
        textColor={theme.textColor}
        position={(overlay.position as any) || "bottom-right"}
      />
    );
  }
  if (overlay.type === "hero_title") {
    return (
      <HeroTitle
        title={overlay.text || ""}
        subtitle={overlay.subtitle}
        accentColor={overlay.accentColor || theme.accentColor}
        textColor={theme.textColor}
        subtitleColor={theme.mutedTextColor}
        scrimBackground={heroScrim(theme)}
      />
    );
  }
  if (overlay.type === "provider_chip" && overlay.providers) {
    return (
      <ProviderChip
        providers={overlay.providers as string[]}
        cycleSeconds={overlay.cycleSeconds}
        position={(overlay.position as any) || "bottom-right"}
        accentColor={overlay.accentColor}
        label={overlay.label}
      />
    );
  }
  if (overlay.type === "cjk_chapter") {
    return (
      <CJKChapterCard
        title={overlay.text || ""}
        subtitle={overlay.subtitle}
        accentColor={overlay.accentColor}
        position={(overlay.position as any) || "top-left"}
      />
    );
  }
  if (overlay.type === "count_up") {
    return (
      <CountUpNumber
        start={overlay.start ?? 0}
        end={overlay.end ?? 0}
        prefix={overlay.prefix}
        suffix={overlay.suffix}
        label={overlay.text}
        endLabel={overlay.endLabel}
        countDurationFrames={overlay.countDurationFrames}
        accentColor={overlay.accentColor}
        numberFontSize={overlay.numberFontSize}
        labelFontSize={overlay.labelFontSize}
        position={(overlay.position as any) || "bottom-right"}
      />
    );
  }
  return null;
};

// ---------------------------------------------------------------------------
// Main composition
// ---------------------------------------------------------------------------

export const Explainer: React.FC<ExplainerProps> = (props) => {
  const { cuts, overlays, captions, subtitleCaptions, audio } = props;
  const { fps, durationInFrames } = useVideoConfig();

  // Resolve theme from props — playbook name, theme name, or custom themeConfig
  const theme = resolveTheme(props as Record<string, unknown>);

  return (
    <AbsoluteFill style={{ background: theme.backgroundColor, fontFamily: theme.headingFont || fontFamily }}>
      {/* Layer 0: Animated gradient background — driven by theme */}
      <AnimatedBackground theme={theme} />

      {/* Layer 1: Visual scenes */}
      {cuts.map((cut) => {
        const from = Math.round(cut.in_seconds * fps);
        const duration = Math.round((cut.out_seconds - cut.in_seconds) * fps);

        return (
          <Sequence key={cut.id} from={from} durationInFrames={duration}>
            <SceneRenderer cut={cut} theme={theme} />
          </Sequence>
        );
      })}

      {/* Layer 2: Overlays (section titles, stat reveals, hero titles) */}
      {overlays?.map((overlay, i) => {
        const from = Math.round(overlay.in_seconds * fps);
        const duration = Math.round(
          (overlay.out_seconds - overlay.in_seconds) * fps
        );

        return (
          <Sequence key={`overlay-${i}`} from={from} durationInFrames={duration}>
            <OverlayRenderer overlay={overlay} theme={theme} />
          </Sequence>
        );
      })}

      {/* Layer 3: Captions (word-by-word highlight) */}
      {captions && captions.length > 0 && !subtitleCaptions && (
        <CaptionOverlay
          words={captions}
          wordsPerPage={6}
          fontSize={42}
          color={theme.textColor}
          highlightColor={theme.captionHighlightColor}
          backgroundColor={theme.captionBackgroundColor}
        />
      )}

      {/* Layer 3b: Single-line Chinese narration subtitles (Songti pill) */}
      {subtitleCaptions && subtitleCaptions.length > 0 && (
        <ChineseSubtitle captions={subtitleCaptions} />
      )}

      {/* Layer 4: Audio — narration */}
      {audio?.narration?.src && (
        <Audio src={resolveAsset(audio.narration.src)} volume={audio.narration.volume ?? 1} />
      )}

      {/* Layer 4: Audio — music with offset, fade in/out, and optional loop */}
      {audio?.music?.src && (
        <Audio
          src={resolveAsset(audio.music.src)}
          startFrom={Math.round((audio.music.offsetSeconds ?? 0) * fps)}
          loop={audio.music.loop ?? false}
          loopVolumeCurveBehavior="repeat"
          volume={(f) => {
            const baseVol = audio.music!.volume ?? 0.1;
            const fadeInDur = (audio.music!.fadeInSeconds ?? 2) * fps;
            const fadeOutDur = (audio.music!.fadeOutSeconds ?? 3) * fps;
            const totalFrames = durationInFrames;

            // Fade in
            const fadeIn = interpolate(f, [0, fadeInDur], [0, baseVol], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            // Fade out
            const fadeOut = interpolate(
              f,
              [totalFrames - fadeOutDur, totalFrames],
              [baseVol, 0],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
            );
            return Math.min(fadeIn, fadeOut);
          }}
        />
      )}

      {/* Layer 4: Audio — SFX (one-shots positioned in time) */}
      {audio?.sfx?.map((s, i) => {
        const start = Math.round((s.startSeconds ?? 0) * fps);
        return (
          <Audio
            key={`sfx-${i}`}
            src={resolveAsset(s.src)}
            startFrom={start}
            volume={s.volume ?? 0.8}
          />
        );
      })}
    </AbsoluteFill>
  );
};
