// 用途別 5 誌面とページ割りの純粋計算モジュール（FR-VISUAL-015, FR-VISUAL-018, FR-VISUAL-019, ARC-VISUAL-005〜011, DD-VISUAL-100〜117）
// DOM やブラウザグローバルに一切依存せず、幾何・倍率・段階見積・行分割・画像/図高・追い込み判定を純粋関数として提供する。
// 計算後のスタイル（getComputedStyle）は読まない（TC-VISUAL-019）。余白は CSS（visual-page.css）と同じ定数で持つ。
import type { VisualLayoutId } from './themes';
import { type PositiveNumber, safePositiveDiv, toPositiveNumber } from '../utils/safe-math';

// 用途別の段階 zoom と章下端余白（px。visual-page.css の --page-pad-y と同じ値。DD-VISUAL-101, DD-VISUAL-102）
export const STEP_ZOOM_BY_LAYOUT: Readonly<Record<string, readonly number[]>> = {
  slide: [1, 1, 0.93, 0.86],
  'a4-portrait-1col': [1, 1, 0.92, 0.85],
  'a4-portrait-2col': [1, 1, 0.92, 0.85],
  'a4-landscape-2col': [1, 1, 0.92, 0.85]
};

export const STEP_PAD_BOTTOM: Readonly<Record<string, readonly number[]>> = {
  slide: [32, 22, 22, 22],
  'a4-portrait-1col': [32, 22, 22, 22],
  'a4-portrait-2col': [32, 22, 22, 22],
  'a4-landscape-2col': [28, 20, 20, 20]
};

export const STEP_MAX = 3;
// 段階ごとの本文の高さの目安（段階 0 に対する比）
export const STEP_ESTIMATE: readonly number[] = [1, 0.93, 0.86, 0.78];
// 図の表示枠の上下の余白（px。visual-page.css）
export const VIEWPORT_PAD = 24;
// 図に残す高さの下限（本文の高さに対する比。DD-VISUAL-104）
export const FIGURE_MIN_RATIO = 0.4;
// 1 コマで使う時間（ms。DD-VISUAL-106）
export const FRAME_BUDGET = 12;
// 段落を行の途中で分けるとき、前後それぞれに残す最少の行数（孤立行を避ける。DD-VISUAL-104）
export const SPLIT_MIN_LINES = 2;
// 画像を縮めてページ下に残すときの、元の高さに対する最小の比と最小の高さ（px。DD-VISUAL-104）
export const IMAGE_MIN_KEEP = 0.6;
export const IMAGE_MIN_PX = 48;
export const TOLERANCE = 0.5;

export const BODY_EXCLUDE: ReadonlySet<string> = new Set(['H2']);
export const BODY_EXCLUDE_CLASSES: readonly string[] = [
  'front-matter',
  'slab-actions',
  'page-continued',
  'vs-cover-texture',
  'vs-watermark-num'
];
export const SUBHEADING_TAGS: ReadonlySet<string> = new Set(['H3', 'H4', 'H5', 'H6']);
export const TRANSPARENT_SELECTOR = '.vs-two-col-body, .exhibition-slab-body, .exhibition-slab-prose';
// 冊子で前の章のページへ追い込んだ章のスラブに付ける印（DD-VISUAL-117）
export const TUCKED = 'is-pf-tucked';

// ページの大きさの上限（#455, DD-VISUAL-101）
export const PAGE_VIEW_MARGIN = 16;
export const PAGE_MIN_WIDTH = 240;

export type PageScale = 'fit' | 'width' | 'height';
export const PAGE_SCALE_IDS: readonly PageScale[] = ['fit', 'width', 'height'];
export const PAGE_SCALE_KEY = 'lucivo-page-scale';

// 画面の大きさによらない一様拡縮（#503, #519, FR-VISUAL-019, DD-VISUAL-115）
// 用途ごとの基準幅（px）。縮小下限によるリフローは行わず、PC・タブレット・スマホ・印刷でページ割りを 100% 一致させる
export const PAGE_BASE_WIDTH: Readonly<Record<string, number>> = {
  slide: 992,
  'a4-portrait-1col': 760,
  'a4-portrait-2col': 760,
  'a4-landscape-2col': 1152
};

export interface RectBox {
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export function stepZoomForLayout(layout: string, step: number): number {
  const arr = STEP_ZOOM_BY_LAYOUT[layout] || STEP_ZOOM_BY_LAYOUT.slide;
  const idx = Number.isFinite(step) ? Math.max(0, Math.min(Math.trunc(step), arr.length - 1)) : 0;
  return arr[idx];
}

export function padBottomForLayout(layout: string, step: number): number {
  const arr = STEP_PAD_BOTTOM[layout] || STEP_PAD_BOTTOM.slide;
  const idx = Number.isFinite(step) ? Math.max(0, Math.min(Math.trunc(step), arr.length - 1)) : 0;
  return arr[idx];
}

export function ratioForLayout(layout: VisualLayoutId | null): '16:10' | '10:16' | null {
  if (!layout || layout === 'scroll') return null;
  if (layout === 'a4-portrait-1col' || layout === 'a4-portrait-2col') return '10:16';
  return '16:10';
}

export function parseRatioValue(ratioStr: string | null | undefined): PositiveNumber {
  const [w, h] = (ratioStr || '16:10').split(':').map(Number);
  // safe-div: w, h とも正の有限値であることを直前で検証済み
  return toPositiveNumber(Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? w / h : 1.6, 1.6);
}

export function baseWidthForLayout(layout: string): PositiveNumber {
  return toPositiveNumber(PAGE_BASE_WIDTH[layout] || PAGE_BASE_WIDTH.slide, PAGE_BASE_WIDTH.slide);
}

export function isTwoColBookletLayout(layout: string): boolean {
  return layout === 'a4-portrait-2col' || layout === 'a4-landscape-2col';
}

export function isBookletLayout(layout: string): boolean {
  return layout === 'a4-portrait-1col' || layout === 'a4-portrait-2col' || layout === 'a4-landscape-2col';
}

// 上下中央配置の対象か: 表紙・ステートメント型・リード型は全用途で中央、それ以外の章は slide のみ中央（冊子は上詰め。DTP-VTPL-150, DD-VISUAL-101）
export function shouldCenterForLayout(layout: string, isHeroOrStatementOrLead: boolean): boolean {
  if (isHeroOrStatementOrLead) return true;
  return layout === 'slide';
}

export function normalizePageScale(value: unknown): PageScale {
  return (PAGE_SCALE_IDS as readonly unknown[]).includes(value) ? (value as PageScale) : 'fit';
}

export function computePageWidth(scale: PageScale, ratio: number, areaH: number): number {
  if (!Number.isFinite(areaH) || !Number.isFinite(ratio) || areaH <= 0 || ratio <= 0) return 0;
  const w = scale === 'height' ? areaH * ratio : (areaH - PAGE_VIEW_MARGIN * 2) * ratio;
  return Math.max(PAGE_MIN_WIDTH, Math.floor(w));
}

export function computePageLayout(visible: number, base: number): { width: number; scale: number } {
  if (!Number.isFinite(visible) || !Number.isFinite(base) || visible <= 0 || base <= 0) return { width: base, scale: 1 };
  // safe-div: visible, base とも正の有限値であることを直前で検証済み
  return { width: base, scale: visible / base };
}

// 印刷: 版面（16:10 は A4 横の 277 × 172mm、10:16 は A4 縦の 173 × 276mm）に収める倍率（DD-VISUAL-108）
export function computePrintZoom(pageRatio: string | undefined, offsetWidth: number, offsetHeight: number): number {
  if (!Number.isFinite(offsetWidth) || !Number.isFinite(offsetHeight) || offsetWidth <= 0 || offsetHeight <= 0) {
    return 1;
  }
  const mm = 96 / 25.4;
  const [areaW, areaH] = pageRatio === '10:16' ? [173, 276] : [277, 172];
  // safe-div: offsetWidth, offsetHeight とも正の有限値であることを直前で検証済み
  return Math.min((areaW * mm) / offsetWidth, (areaH * mm) / offsetHeight) * 0.995;
}

export function estimateStartStep(avail: number, used: number, factor = 1): number {
  const ratio = safePositiveDiv(avail * factor, used, 0);
  const found = STEP_ESTIMATE.findIndex((f, s) => s > 0 && f <= ratio);
  return found > 0 ? found : STEP_MAX;
}

export function computeShrinkZoomExtra(currentExtra: number, avail: number, used: number): number {
  const baseExtra = Number.isFinite(currentExtra) && currentExtra > 0 ? currentExtra : 1;
  if (!Number.isFinite(used) || used <= 0) return Math.max(0.1, baseExtra);
  if (!Number.isFinite(avail) || avail <= 0) return 0.1;
  // safe-div: used, avail とも正の有限値であることを直前で検証済み
  return Math.max(0.1, baseExtra * (avail / used) * 0.97);
}

// 1 ページに収まる段落・リスト項目でも、行の途中で分ければページ下の空きを埋められるかを見る（DD-VISUAL-104）。
// 収まる側・送る側ともに minLines 行以上残るときだけ分け、1 行だけ取り残される組み（孤立行）を避ける。
// 戻り値は splitText() に渡す分け目の高さ（収める最後の行の字面の下端）。分けないときは null。
// 行の箱は字面より行間の半分だけ下へ広がるため、字面の下端に行間の半分を足した位置が limit を超えない行までを収める
export function computeLineSplitLimit(
  rects: ArrayLike<RectBox>,
  containerHeight: number,
  limit: number,
  minLines: number,
  scale = 1
): number | null {
  const lines: { top: number; bottom: number }[] = [];
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (r.height <= 0 || r.width <= 0) continue;
    const mid = (r.top + r.bottom) / 2;
    const lastLine = lines.length ? lines[lines.length - 1] : null;
    let line = lastLine && mid >= lastLine.top && mid <= lastLine.bottom ? lastLine : null;
    if (!line && lines.length > 1) {
      line = lines.find(l => mid >= l.top && mid <= l.bottom) || null;
    }
    if (line) {
      if (r.top < line.top) line.top = r.top;
      if (r.bottom > line.bottom) line.bottom = r.bottom;
    } else {
      lines.push({ top: r.top, bottom: r.bottom });
    }
  }
  if (lines.length > 1) lines.sort((a, b) => a.top - b.top);
  const n = lines.length;
  if (n <= 0 || minLines <= 0 || n < minLines * 2) return null;
  const lineH = safePositiveDiv(containerHeight, n, 0);
  let fit = 0;
  for (let i = 0; i < n; i++) {
    const half = Math.max(0, (lineH - (lines[i].bottom - lines[i].top)) / 2);
    if (lines[i].bottom + half > limit) break;
    fit = i + 1;
  }
  if (n - fit < minLines) fit = n - minLines;
  if (fit < minLines) return null;
  const k = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return lines[fit - 1].bottom + 0.5 * k;
}

// ページ下に残る高さへ画像を縮めて収めるときの寸法を算出する（DD-VISUAL-104）
export function computeImageFitDimensions(
  imgWidth: number,
  imgHeight: number,
  imgTop: number,
  limit: number,
  scale: number,
  zoom: number
): { widthPx: number; maxHeightPx: number } | null {
  if (!Number.isFinite(imgHeight) || !Number.isFinite(imgWidth) || imgHeight <= 0 || imgWidth <= 0) return null;
  const k = toPositiveNumber(scale, 1);
  const z = toPositiveNumber(zoom, 1);
  const room = limit - imgTop - k;
  if (room < imgHeight * IMAGE_MIN_KEEP || room < IMAGE_MIN_PX * k) return null;
  const s = Math.min(1, safePositiveDiv(room, imgHeight, 0));
  return {
    widthPx: Math.floor(safePositiveDiv(imgWidth * s, k * z, 0)),
    maxHeightPx: Math.floor(safePositiveDiv(room, k * z, 0))
  };
}

// 図の最小表示高さと残り高さの算出（DD-VISUAL-103）
export function computeFigureMinArea(bodyH: number, scale: PositiveNumber, zoom: PositiveNumber): number {
  const k = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return safePositiveDiv(bodyH * FIGURE_MIN_RATIO, k * z, 0);
}

export function computeFigureRemainingHeight(
  limit: number,
  vpTop: number,
  cardBottom: number,
  vpBottom: number,
  after: number,
  scale: PositiveNumber,
  zoom: PositiveNumber,
  minArea: number
): number {
  const k = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const chrome = 2 * VIEWPORT_PAD * k * z + Math.max(0, cardBottom - vpBottom);
  const remaining = safePositiveDiv(limit - vpTop - chrome - after, k * z, minArea);
  return Math.round(Math.max(minArea, remaining));
}

// 要素分割時の移動開始インデックス判定（図の残り確保・小見出しの孤立防止・境界クランプ。DD-VISUAL-104）
export function computeSplitStartIndex(
  idx: number,
  totalCount: number,
  isFigureEl: boolean,
  limit: number,
  rectTop: number,
  bodyH: number,
  prevIsSubheading: boolean
): number {
  let start = idx;
  if (isFigureEl && limit - rectTop >= FIGURE_MIN_RATIO * bodyH) start = idx + 1;
  else if (start > 0 && prevIsSubheading) start--;
  if (start <= 0) start = idx === 0 && totalCount > 1 ? 1 : 0;
  return start;
}

// 受けるページの残りに入りそうかの見積もり（DD-VISUAL-117）
export function mayTuckFit(
  free: number,
  head: number,
  body: number,
  recvZoom: PositiveNumber,
  slabZoom: PositiveNumber
): boolean {
  if (
    !Number.isFinite(free)
    || !Number.isFinite(head)
    || !Number.isFinite(body)
    || !Number.isFinite(recvZoom)
    || !Number.isFinite(slabZoom)
  ) {
    return false;
  }
  if (free <= 0 || recvZoom <= 0 || slabZoom <= 0) return false;
  // 見出しの上のアキ（約 2 行）は、見出しの高さで見込む
  // safe-div: slabZoom は正の有限値であることを直前で検証済み
  return head * 2 + body * (recvZoom / slabZoom) <= free * 1.05;
}

export function computeViewportDistance(rectTop: number, rectBottom: number, viewportHeight: number): number {
  if (rectBottom < 0) return -rectBottom;
  if (rectTop > viewportHeight) return rectTop - viewportHeight;
  return 0;
}
