/**
 * Simplified SVG paths for the Seven Warring States (战国七雄).
 * Coordinate system: 1200 x 800, roughly approximating Warring States geography:
 *   West (Qin)  <--  x  --> East (Qi)
 *   North (Yan) <--  y  --> South (Chu)   (y grows downward)
 *
 * These are hand-drawn abstract polygons — geographically approximate,
 * not cartographically accurate.
 */

// Qin: west — Shaanxi / Gansu / Sichuan basin, around xianyang
const QIN =
  'M 120,280 L 200,220 L 290,200 L 360,240 L 380,320 L 360,400 L 310,460 L 240,500 L 160,520 L 100,480 L 80,400 L 90,340 Z';

// Zhao: north — Hebei / Shanxi, north of Wei
const ZHAO =
  'M 380,120 L 500,100 L 600,110 L 660,150 L 680,220 L 620,260 L 540,270 L 460,260 L 400,230 L 370,180 Z';

// Wei: central — Henan, between Zhao and Han
const WEI =
  'M 400,260 L 500,250 L 570,270 L 600,320 L 560,370 L 490,380 L 430,360 L 400,320 Z';

// Han: small central plain, between Wei/Qin/Chu
const HAN =
  'M 380,340 L 450,330 L 500,360 L 490,410 L 420,420 L 380,390 Z';

// Chu: large southern territory
const CHU =
  'M 380,420 L 500,400 L 620,410 L 740,430 L 860,460 L 960,500 L 1020,570 L 980,650 L 880,700 L 760,720 L 620,710 L 500,680 L 400,620 L 350,540 L 360,470 Z';

// Yan: northeast — Beijing / Liaoning area
const YAN =
  'M 660,80 L 780,60 L 900,80 L 980,140 L 1000,220 L 940,280 L 840,300 L 740,290 L 680,240 L 660,170 Z';

// Qi: east — Shandong peninsula
const QI =
  'M 700,280 L 820,270 L 920,300 L 1000,360 L 1020,440 L 960,480 L 860,470 L 780,440 L 720,390 L 690,340 Z';

export const kingdomPaths: Record<string, string> = {
  秦: QIN,
  赵: ZHAO,
  魏: WEI,
  韩: HAN,
  楚: CHU,
  燕: YAN,
  齐: QI,
};

// Label positions (rough centers of each territory)
export const kingdomLabels: Record<string, { x: number; y: number; text: string }> = {
  秦: { x: 220, y: 370, text: '秦' },
  赵: { x: 520, y: 190, text: '赵' },
  魏: { x: 490, y: 315, text: '魏' },
  韩: { x: 440, y: 375, text: '韩' },
  楚: { x: 680, y: 560, text: '楚' },
  燕: { x: 830, y: 180, text: '燕' },
  齐: { x: 860, y: 380, text: '齐' },
};

// Xianyang (秦都) position in 1200x800 coords — central Shaanxi, inside Qin territory
export const xianyangPos = { x: 280, y: 420 };
