/**
 * Shared CJK font family string for Tang-style historical content.
 *
 * Uses macOS system Songti SC (宋体) by default — this is the same
 * authoritative 宋体 font the Pillow-based burn_subtitles tool uses for
 * burned-in captions, so overlay typography matches captions exactly.
 *
 * Remotion renders in headless Chromium, which sees all system fonts. On macOS
 * Songti SC ships at /System/Library/Fonts/Supplemental/Songti.ttc. On Linux CI
 * runners, the fallback chain picks up Noto Serif CJK SC / SimSun / serif.
 */
export const cjkFontFamily =
  '"Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", "SimSun", serif';

/**
 * Font weights used in our overlay components. Regular 400 for body,
 * 700 bold for titles, 900 black for big year numbers.
 */
export const cjkWeights = {
  regular: 400,
  medium: 500,
  bold: 700,
  black: 900,
} as const;
