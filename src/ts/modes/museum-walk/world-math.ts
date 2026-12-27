// ミュージアム・ウォーク 3D 空間の純粋な幾何・霞み・可視性・フレーム状態計算（DOM 非依存）。
// world.ts から分離し、L1 単体テストで決定論的に境界・状態遷移を検証可能にする（DD-PRESENTMODE-015, DTP-MWLK-020〜070）。
import { safePositiveDiv } from '../../utils/safe-math';
import { TINTS, type PartKind } from './layout';
import { clamp, lerp, smooth } from './camera';

export type LightLevel = 1 | 2 | 3 | 4;
export interface RenderLevel { fog0: number; fog1: number; flat: number; tile: number; still: boolean; }

export const RENDER_LEVELS: Record<LightLevel, RenderLevel> = {
  1: { fog0: 900, fog1: 7000, flat: 7000, tile: 1000, still: false },
  2: { fog0: 750, fog1: 5000, flat: 5000, tile: 1000, still: false },
  3: { fog0: 450, fog1: 2500, flat: 1500, tile: 1000, still: true },
  4: { fog0: 300, fog1: 1800, flat: 900, tile: 500, still: true }
};

// 静止画にした作品の、画素の幅の上限（px）。画面の画素密度によらず、描く面積とメモリを抑える
export const STILL_MAX_PX = 1200;
export const FOG_STOPS: Array<[number, number]> = [[0, 0], [0.28, 0.2], [0.58, 0.58], [0.84, 0.88], [1, 1]];
// 横を向いたときに描く、立つ位置より後ろのタイルの距離（px）
export const BACK_REACH = 1400;
// 通り過ぎた壁のパーツが、薄くなり始めてから消えるまでの距離（px）
export const PASS_FADE = 340;

// パーツの種類ごとの、壁からの距離（奥行き）と、現れ始める距離・現れ終わる距離（DTP-MWLK-030）
export const KIND: Record<PartKind, { off: number; range: [number, number] }> = {
  h3: { off: 150, range: [3700, 2600] },
  h3shadow: { off: 3, range: [3700, 2600] },
  body: { off: 20, range: [2300, 1500] },
  bullet: { off: 46, range: [2000, 1300] },
  plate: { off: 30, range: [2300, 1500] },
  aside: { off: 24, range: [1500, 800] },
  number: { off: 110, range: [3600, 2500] }
};

// 立体図の層（DTP-MWLK-050）。dz は進む向きと逆へずらす量（大きいほど手前）。refDist は広間入口から額縁までの基準鑑賞距離（#387）
export const STAND = { maxW: 1100, maxH: 520, padX: 60, padTop: 104, padBottom: 90, bottom: 180, dzLines: 70, dzNodes: 210, refDist: 700 };

export interface EmotionTone {
  ja: string;
  en: string;
  x: number;
  y: number;
  z: number;
  c1: string;
  c2: string;
}

export const EMOTION_TONES: EmotionTone[] = [
  { ja: '桃の花', en: 'Peach Blossom', x: 0.14, y: 0.25, z: 0.30, c1: '#F4A295', c2: '#FFC4BA' },
  { ja: 'レモンメレンゲ', en: 'Lemon Meringue', x: 0.29, y: 0.11, z: 0.68, c1: '#DCD900', c2: '#FEF08A' },
  { ja: '綿菓子', en: 'Cotton Candy', x: 0.39, y: 0.33, z: 0.20, c1: '#B6A9E3', c2: '#F1CCB1' },
  { ja: '抹茶と和三盆', en: 'Matcha & Wasanbon', x: 0.42, y: 0.44, z: 0.62, c1: '#99B37F', c2: '#B8E0A4' },
  { ja: '朝の窓辺', en: 'Morning Window', x: 0.59, y: 0.19, z: 0.28, c1: '#F5B7BF', c2: '#BAE6FD' },
  { ja: 'ライラックと雪', en: 'Lilac Snow', x: 0.77, y: 0.11, z: 0.68, c1: '#E2C9E5', c2: '#F5EEFA' },
  { ja: '北欧の霜柱', en: 'Nordic Frost', x: 0.89, y: 0.32, z: 0.24, c1: '#9EC1D6', c2: '#CFFAFE' },
  { ja: 'シーグラスの浜辺', en: 'Sea Glass Shore', x: 0.67, y: 0.37, z: 0.60, c1: '#8297FD', c2: '#4FD8E8' },
  { ja: '琥珀の夕暮れ', en: 'Amber Sunset', x: 0.12, y: 0.62, z: 0.66, c1: '#F2AF5C', c2: '#FCD34D' },
  { ja: 'テラコッタの中庭', en: 'Terracotta Courtyard', x: 0.33, y: 0.69, z: 0.26, c1: '#E48670', c2: '#FF9D80' },
  { ja: '黒と白い花', en: 'Black Blossom', x: 0.17, y: 0.85, z: 0.30, c1: '#FFB99E', c2: '#FFE4D6' },
  { ja: '夜を編む図書館', en: 'Midnight Library', x: 0.41, y: 0.82, z: 0.70, c1: '#CC6B79', c2: '#F3D56B' },
  { ja: '晴天の工作舎', en: 'Cobalt Workshop', x: 0.64, y: 0.64, z: 0.32, c1: '#EB576D', c2: '#7DD3FC' },
  { ja: '分光プリズムと黒曜石', en: 'Cyber Prism', x: 0.84, y: 0.78, z: 0.66, c1: '#38BDF8', c2: '#A5F3FC' }
];

export interface StandGeometry {
  iw: number;
  ih: number;
  fw: number;
  fh: number;
  x: number;
  top: number;
}

export function computeFogAlpha(d: number, fog0: number, fog1: number): number {
  const span = Math.max(1, fog1 - fog0);
  const t = clamp(safePositiveDiv(d - fog0, span, 0), 0, 1);
  for (let i = 1; i < FOG_STOPS.length; i++) {
    const [t0, a0] = FOG_STOPS[i - 1];
    const [t1, a1] = FOG_STOPS[i];
    if (t <= t1) return lerp(a0, a1, safePositiveDiv(t - t0, t1 - t0, 0));
  }
  return 1;
}

// 視点の距離（perspective）。縦長の狭い画面では、視野が狭くなりすぎないよう縮める（DTP-MWLK-060）
export function perspectiveFor(fov: number, width: number): number {
  return fov * clamp(width / 1290, 0.45, 1);
}

export function standGeometry(fig: { width: number; height: number }): StandGeometry {
  // 0・負数・非有限値の画像寸法で 0 除算や NaN が波及しないよう最小 1px でガードする
  const safeW = Number.isFinite(fig.width) && fig.width > 0 ? fig.width : 1;
  const safeH = Number.isFinite(fig.height) && fig.height > 0 ? fig.height : 1;
  const k = Math.min(safePositiveDiv(STAND.maxW, safeW, 1), safePositiveDiv(STAND.maxH, safeH, 1));
  const iw = safeW * k;
  const ih = safeH * k;
  const fw = iw + STAND.padX * 2;
  const fh = ih + STAND.padTop + STAND.padBottom;
  return { iw, ih, fw, fh, x: -fw / 2, top: STAND.bottom - fh };
}

export function standLayerTransform(g: { x: number; top: number }, baseZ: number, dz: number, elev: number): string {
  // 手前に浮く層はカメラから近く大きく見えるため、基準鑑賞距離（refDist）での透視拡大を打ち消す倍率 m で縮小配置する（#387）
  const m = dz > 0 ? safePositiveDiv(STAND.refDist - dz, STAND.refDist, 1) : 1;
  const s = 0.5 * m;
  return `translate3d(${(g.x * m).toFixed(2)}px, ${(g.top * m + elev).toFixed(2)}px, ${baseZ + dz}px) scale(${s.toFixed(6)})`;
}

export function partTransform(
  p: { side: 'L' | 'R'; half: number; y: number; z: number; w: number },
  off: number,
  r: number,
  reduced: boolean
): string {
  const slide = reduced ? 0 : (1 - r) * 90;
  const rise = reduced ? 0 : (1 - r) * 28;
  if (p.side === 'L') {
    return `translate3d(${-p.half + off}px, ${p.y}px, ${p.z}px) rotateY(90deg) translate3d(${slide}px, ${rise}px, 0) scale(0.5)`;
  }
  return `translate3d(${p.half - off}px, ${p.y}px, ${p.z - p.w}px) rotateY(-90deg) translate3d(${-slide}px, ${rise}px, 0) scale(0.5)`;
}

export function computeStillWorkSize(iw: number, ih: number, dpr: number): { width: number; height: number } {
  const safeIw = Math.max(1, Number.isFinite(iw) ? iw : 1);
  const safeIh = Math.max(1, Number.isFinite(ih) ? ih : 1);
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const k = Math.min(Math.min(2, safeDpr), safePositiveDiv(STILL_MAX_PX, safeIw, 1));
  return {
    width: Math.max(1, Math.round(safeIw * k)),
    height: Math.max(1, Math.round(safeIh * k))
  };
}

export function computeEmotionSpherePos(
  t: EmotionTone,
  boxW: number,
  boxH: number,
  boxD: number
): { px: number; py: number; pz: number } {
  const isRight = t.x >= 0.5;
  const isTop = t.y >= 0.5;
  const lx = isRight ? (t.x - 0.5) * 2 : t.x * 2;
  const ly = isTop ? (t.y - 0.5) * 2 : t.y * 2;
  const ox = isRight ? boxW + 24 : 0;
  const oy = (isTop ? 0 : boxH) + (isRight ? -36 : 0);
  const oz = isRight ? -150 : 0;
  return {
    px: ox + 36 + lx * (boxW - 72),
    py: oy + 36 + (1 - ly) * (boxH - 72),
    pz: oz + (t.z - 0.5) * (boxD - 80)
  };
}

export function computeProgressRatio(start: number, end: number, camZ: number): number {
  const denom = Math.max(1, start - end - 520);
  return clamp(safePositiveDiv(start - camZ, denom, 0), 0, 1);
}

export function computeGateFlash(
  gates: ReadonlyArray<{ z: number; tint: string }>,
  camZ: number
): { flashA: number; flashTint: string } {
  let flashA = 0;
  let flashTint = TINTS[0];
  for (const g of gates) {
    const f = 1 - Math.abs(camZ - g.z) / 170;
    if (f > flashA) {
      flashA = f;
      flashTint = g.tint;
    }
  }
  return { flashA, flashTint };
}

export function computeBehindGateFactor(
  gates: ReadonlyArray<{ z: number }>,
  camZ: number,
  targetZ: number,
  minA: number
): number {
  let m = 1;
  for (const g of gates) {
    if (camZ > g.z && g.z > targetZ) m *= lerp(1, minA, smooth(60, 220, camZ - g.z));
  }
  return m;
}

export function computeBehindStandFactor(
  stands: ReadonlyArray<{ frame: boolean; key: number; z: number }>,
  camZ: number,
  targetZ: number
): number {
  let m = 1;
  for (const s of stands) {
    if (s.frame && s.key > 0 && camZ > s.z && s.z > targetZ) m *= 1 - 0.9 * (s.key / 100);
  }
  return m;
}

export function computeTileFrameState(
  t: { near: number; far: number; wall: boolean; flat: boolean },
  camZ: number,
  back: number,
  fog0: number,
  fog1: number,
  flat: number
): { vis: boolean; key: number } {
  const limit = (t.wall ? camZ - 20 : camZ + 220) + back;
  const reach = t.flat ? flat : fog1;
  const vis = t.near > camZ - reach - 100 && t.far < limit;
  if (!vis) return { vis: false, key: -1 };
  const dist = camZ - (t.near + t.far) * 0.5;
  const safeFlat = Math.max(1, flat);
  const key = Math.round(computeFogAlpha(t.flat ? dist * safePositiveDiv(fog1, safeFlat, 1) : dist, fog0, fog1) * 40);
  return { vis: true, key };
}

export function computePartFrameState(
  p: { kind: PartKind; side: 'L' | 'R'; half: number; y: number; z: number; w: number },
  camZ: number,
  back: number,
  fog0: number,
  fog1: number,
  behindGateFactor: number,
  reduced: boolean
): { vis: boolean; key: string; opacity: string; transform: string } {
  const a = camZ - p.z;
  const gone = -p.w - PASS_FADE - back;
  const vis = a < fog1 && a > gone;
  if (!vis) return { vis: false, key: '', opacity: '0.00', transform: '' };
  const k = KIND[p.kind];
  const r = 1 - smooth(k.range[1], k.range[0], a);
  const pass = smooth(gone, gone + PASS_FADE, a);
  const o = r * pass * (1 - computeFogAlpha(Math.max(0, a + p.w * 0.5), fog0, fog1)) * behindGateFactor;
  const key = `${Math.round(o * 100)}|${Math.round(r * 100)}`;
  return {
    vis: true,
    key,
    opacity: o.toFixed(2),
    transform: partTransform(p, k.off, r, reduced)
  };
}

export function computeGateFrameState(
  g: { z: number },
  camZ: number,
  fog0: number,
  fog1: number,
  behindGateFactor: number,
  behindStandFactor: number
): { key: number; visible: boolean; opacity: string } {
  const d = camZ - g.z;
  const far = (1 - computeFogAlpha(Math.max(0, d), fog0, fog1)) * behindGateFactor * behindStandFactor;
  const o = d <= 0 ? 0 : smooth(40, 280, d) * far;
  const key = Math.round(o * 100);
  return {
    key,
    visible: !(d <= 20 || d > fog1 || key <= 0),
    opacity: (key / 100).toFixed(2)
  };
}
