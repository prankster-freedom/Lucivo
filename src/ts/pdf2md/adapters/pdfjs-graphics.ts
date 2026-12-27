// Stage 1 補助: PDF.js 座標変換・色正規化・RGBA 変換・ベクターパスクラスタリング（DD-PDF2MD-040）

import { bboxesOverlap, mergeBBoxes, normalizeBBox } from '../geometry';
import type {
  BBox,
  RawVisualRegion,
  RgbaBitmap,
  VectorPathCommand,
  VectorPathSpec,
} from '../types';

export type Matrix2D = [number, number, number, number, number, number];

export interface PdfImageKind {
  GRAYSCALE_1BPP: number;
  RGB_24BPP: number;
  RGBA_32BPP: number;
}

export const DEFAULT_PDF_IMAGE_KIND: PdfImageKind = {
  GRAYSCALE_1BPP: 1,
  RGB_24BPP: 2,
  RGBA_32BPP: 3,
};

export function multiplyMatrix(m1: Matrix2D, m2: Matrix2D): Matrix2D {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

export function applyMatrix(m: Matrix2D, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export function projectUnitRect(ctm: Matrix2D, pageW: number, pageH: number): BBox {
  const p0 = applyMatrix(ctm, 0, 0);
  const p1 = applyMatrix(ctm, 1, 0);
  const p2 = applyMatrix(ctm, 1, 1);
  const p3 = applyMatrix(ctm, 0, 1);
  const minX = Math.min(p0[0], p1[0], p2[0], p3[0]);
  const minY = Math.min(p0[1], p1[1], p2[1], p3[1]);
  const maxX = Math.max(p0[0], p1[0], p2[0], p3[0]);
  const maxY = Math.max(p0[1], p1[1], p2[1], p3[1]);
  return normalizeBBox([minX, minY, maxX, maxY], pageW, pageH);
}

function formatRgbHex(r: number, g: number, b: number, isUnitScale: boolean): string {
  const scale = isUnitScale ? 255 : 1;
  return `#${[r, g, b]
    .map(v => {
      const n = Number.isFinite(v) ? Math.round(v * scale) : 0;
      return Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
    })
    .join('')}`;
}

export function normalizeColorArg(args: unknown[]): string {
  if (!args || args.length === 0) return '#000000';
  const first = args[0];
  if (typeof first === 'string') return first;
  if (
    first &&
    typeof first === 'object' &&
    'length' in first &&
    typeof (first as ArrayLike<unknown>).length === 'number'
  ) {
    const arr = first as ArrayLike<unknown>;
    const isByteArray = first instanceof Uint8ClampedArray || first instanceof Uint8Array;
    if (
      arr.length >= 3 &&
      typeof arr[0] === 'number' &&
      typeof arr[1] === 'number' &&
      typeof arr[2] === 'number'
    ) {
      const isUnitScale = !isByteArray && Math.max(arr[0], arr[1], arr[2]) <= 1;
      return formatRgbHex(arr[0], arr[1], arr[2], isUnitScale);
    }
    if (arr.length >= 1 && typeof arr[0] === 'number') {
      const isUnitScale = !isByteArray && arr[0] <= 1;
      return formatRgbHex(arr[0], arr[0], arr[0], isUnitScale);
    }
    return '#000000';
  }
  if (
    args.length >= 3 &&
    typeof args[0] === 'number' &&
    typeof args[1] === 'number' &&
    typeof args[2] === 'number'
  ) {
    const isUnitScale = Math.max(args[0], args[1], args[2]) <= 1;
    return formatRgbHex(args[0], args[1], args[2], isUnitScale);
  }
  if (typeof first === 'number') {
    return formatRgbHex(first, first, first, first <= 1);
  }
  return '#000000';
}

export function convertPdfJsImageToRgba(
  imgObj: any,
  imageKind: PdfImageKind = DEFAULT_PDF_IMAGE_KIND
): RgbaBitmap | undefined {
  if (!imgObj || typeof imgObj.width !== 'number' || typeof imgObj.height !== 'number') {
    return undefined;
  }
  const width = imgObj.width;
  const height = imgObj.height;
  if (width <= 0 || height <= 0) return undefined;

  const raw: Uint8Array | Uint8ClampedArray | undefined = imgObj.data;
  if (!raw) return undefined;

  const pixelCount = width * height;
  const out = new Uint8ClampedArray(pixelCount * 4);
  const kind = imgObj.kind;

  if (kind === imageKind.RGBA_32BPP || raw.length === pixelCount * 4) {
    out.set(raw.subarray(0, pixelCount * 4));
    return { width, height, data: out };
  }

  if (kind === imageKind.RGB_24BPP || raw.length === pixelCount * 3) {
    for (let i = 0, s = 0, d = 0; i < pixelCount; i += 1, s += 3, d += 4) {
      out[d] = raw[s];
      out[d + 1] = raw[s + 1];
      out[d + 2] = raw[s + 2];
      out[d + 3] = 255;
    }
    return { width, height, data: out };
  }

  if (kind === imageKind.GRAYSCALE_1BPP) {
    const rowBytes = (width + 7) >> 3;
    for (let y = 0; y < height; y += 1) {
      const rowOffset = y * rowBytes;
      for (let x = 0; x < width; x += 1) {
        const byte = raw[rowOffset + (x >> 3)] ?? 0;
        const bit = (byte >> (7 - (x & 7))) & 1;
        const val = bit ? 255 : 0;
        const d = (y * width + x) * 4;
        out[d] = val;
        out[d + 1] = val;
        out[d + 2] = val;
        out[d + 3] = 255;
      }
    }
    return { width, height, data: out };
  }

  if (raw.length === pixelCount) {
    for (let i = 0, d = 0; i < pixelCount; i += 1, d += 4) {
      const v = raw[i];
      out[d] = v;
      out[d + 1] = v;
      out[d + 2] = v;
      out[d + 3] = 255;
    }
    return { width, height, data: out };
  }

  return undefined;
}

export function decodeDrawOpsSubPaths(
  drawData: ArrayLike<number>,
  ctm: Matrix2D,
  pageW: number,
  pageH: number,
  splitSubPaths: boolean
): Array<{ commands: VectorPathCommand[]; bbox: BBox }> {
  const results: Array<{ commands: VectorPathCommand[]; bbox: BBox }> = [];
  let commands: VectorPathCommand[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;

  const track = (x: number, y: number): void => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  const flushSubPath = (): void => {
    if (commands.length > 0 && Number.isFinite(minX)) {
      results.push({
        commands,
        bbox: normalizeBBox([minX, minY, maxX, maxY], pageW, pageH),
      });
    }
    commands = [];
    minX = Infinity;
    minY = Infinity;
    maxX = -Infinity;
    maxY = -Infinity;
  };

  // PDF.js v5 DrawOPS: 0=moveTo, 1=lineTo, 2=curveTo, 3=quadraticCurveTo, 4=closePath
  for (let i = 0; i < drawData.length; ) {
    const op = drawData[i++];
    if (op === 0 && i + 1 < drawData.length) {
      if (splitSubPaths && commands.length > 0) {
        flushSubPath();
      }
      const [x, y] = applyMatrix(ctm, drawData[i++], drawData[i++]);
      startX = x;
      startY = y;
      curX = x;
      curY = y;
      track(x, y);
      commands.push({ op: 'M', coords: [x, y] });
    } else if (op === 1 && i + 1 < drawData.length) {
      const [x, y] = applyMatrix(ctm, drawData[i++], drawData[i++]);
      curX = x;
      curY = y;
      track(x, y);
      commands.push({ op: 'L', coords: [x, y] });
    } else if (op === 2 && i + 5 < drawData.length) {
      const [x1, y1] = applyMatrix(ctm, drawData[i++], drawData[i++]);
      const [x2, y2] = applyMatrix(ctm, drawData[i++], drawData[i++]);
      const [x3, y3] = applyMatrix(ctm, drawData[i++], drawData[i++]);
      curX = x3;
      curY = y3;
      track(x1, y1);
      track(x2, y2);
      track(x3, y3);
      commands.push({ op: 'C', coords: [x1, y1, x2, y2, x3, y3] });
    } else if (op === 3 && i + 3 < drawData.length) {
      const [qx, qy] = applyMatrix(ctm, drawData[i++], drawData[i++]);
      const [ex, ey] = applyMatrix(ctm, drawData[i++], drawData[i++]);
      // 2次ベジエを3次ベジエへ正確に変換
      const cp1x = curX + (2 / 3) * (qx - curX);
      const cp1y = curY + (2 / 3) * (qy - curY);
      const cp2x = ex + (2 / 3) * (qx - ex);
      const cp2y = ey + (2 / 3) * (qy - ey);
      curX = ex;
      curY = ey;
      track(cp1x, cp1y);
      track(cp2x, cp2y);
      track(ex, ey);
      commands.push({ op: 'C', coords: [cp1x, cp1y, cp2x, cp2y, ex, ey] });
    } else if (op === 4) {
      curX = startX;
      curY = startY;
      commands.push({ op: 'Z', coords: [] });
    } else {
      break;
    }
  }

  flushSubPath();
  return results;
}

export function clusterVectorPaths(paths: VectorPathSpec[]): RawVisualRegion[] {
  const n = paths.length;
  if (n === 0) return [];
  if (n === 1) {
    return [{ kind: 'vector', bbox: [...paths[0].bbox], vectorPaths: [paths[0]] }];
  }

  // Union-Find で近接パスを高速統合（X 座標ソート＋早期打ち切りで O(N^2) 最悪ケースを抑制）
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i += 1) parent[i] = i;
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    let cur = x;
    while (parent[cur] !== r) {
      const next = parent[cur];
      parent[cur] = r;
      cur = next;
    }
    return r;
  };
  const unite = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const order = Array.from({ length: n }, (_, i) => i);
  order.sort((a, b) => paths[a].bbox[0] - paths[b].bbox[0]);
  const pass1Margin = 24;
  for (let oi = 0; oi < n; oi += 1) {
    const idxA = order[oi];
    const boxA = paths[idxA].bbox;
    const limitX = boxA[2] + pass1Margin;
    for (let oj = oi + 1; oj < n; oj += 1) {
      const idxB = order[oj];
      const boxB = paths[idxB].bbox;
      if (boxB[0] > limitX) break;
      if (bboxesOverlap(boxA, boxB, pass1Margin)) {
        unite(idxA, idxB);
      }
    }
  }

  const clusterMap = new Map<number, { bbox: BBox; paths: VectorPathSpec[] }>();
  for (let i = 0; i < n; i += 1) {
    const root = find(i);
    const spec = paths[i];
    const existing = clusterMap.get(root);
    if (existing) {
      existing.paths.push(spec);
      existing.bbox = mergeBBoxes(existing.bbox, spec.bbox);
    } else {
      clusterMap.set(root, { bbox: [...spec.bbox], paths: [spec] });
    }
  }

  let clusters = Array.from(clusterMap.values());

  // 2パス目で近接クラスタ同士を再統合（X ソートスイープ）
  const pass2Margin = 20;
  let changed = clusters.length > 1;
  while (changed) {
    changed = false;
    clusters.sort((a, b) => a.bbox[0] - b.bbox[0]);
    const cCount = clusters.length;
    const cParent = new Int32Array(cCount);
    for (let i = 0; i < cCount; i += 1) cParent[i] = i;
    const cFind = (x: number): number => {
      let r = x;
      while (cParent[r] !== r) r = cParent[r];
      let cur = x;
      while (cParent[cur] !== r) {
        const next = cParent[cur];
        cParent[cur] = r;
        cur = next;
      }
      return r;
    };
    for (let i = 0; i < cCount; i += 1) {
      const boxA = clusters[i].bbox;
      const limitX = boxA[2] + pass2Margin;
      for (let j = i + 1; j < cCount; j += 1) {
        if (clusters[j].bbox[0] > limitX) break;
        if (bboxesOverlap(boxA, clusters[j].bbox, pass2Margin)) {
          const ri = cFind(i);
          const rj = cFind(j);
          if (ri !== rj) {
            cParent[rj] = ri;
            changed = true;
          }
        }
      }
    }
    if (changed) {
      const merged = new Map<number, { bbox: BBox; paths: VectorPathSpec[] }>();
      for (let i = 0; i < cCount; i += 1) {
        const root = cFind(i);
        const existing = merged.get(root);
        if (existing) {
          existing.bbox = mergeBBoxes(existing.bbox, clusters[i].bbox);
          for (const p of clusters[i].paths) {
            existing.paths.push(p);
          }
        } else {
          merged.set(root, clusters[i]);
        }
      }
      clusters = Array.from(merged.values());
      if (clusters.length <= 1) break;
    }
  }

  return clusters.map(c => ({
    kind: 'vector',
    bbox: c.bbox,
    vectorPaths: c.paths,
  }));
}

/**
 * ページ上下の装飾用水平罫線（ヘッダー・フッター区切り線）が近傍図表と結合してページ全域へ膨張するのを防ぐ。
 */
export function filterHeaderFooterVectorRules(
  vectorPaths: VectorPathSpec[],
  pageW: number,
  pageH: number
): VectorPathSpec[] {
  const headerRuleY = pageH * 0.14;
  const footerRuleY = pageH * 0.86;
  return vectorPaths.filter(p => {
    const pw = p.bbox[2] - p.bbox[0];
    const ph = p.bbox[3] - p.bbox[1];
    const isThinWideRule = ph <= 3.5 && pw >= pageW * 0.5;
    const isInHeaderOrFooter = p.bbox[3] <= headerRuleY || p.bbox[1] >= footerRuleY;
    return !(isThinWideRule && isInHeaderOrFooter);
  });
}

/**
 * ヘッダー最上部／フッター最下部帯に収まる小規模な装飾ベクター（社名ロゴ等）が
 * 毎ページのヘッダー・フッターテキストと結合して画像化されるのを防ぐ。
 */
export function filterEdgeLogoVectorRegions(
  vectorRegions: RawVisualRegion[],
  pageW: number,
  pageH: number
): RawVisualRegion[] {
  const headerLogoY = pageH * 0.08;
  const footerLogoY = pageH * 0.88;
  const pageArea = Math.max(1, pageW * pageH);
  return vectorRegions.filter(region => {
    const rw = region.bbox[2] - region.bbox[0];
    const rh = region.bbox[3] - region.bbox[1];
    const inEdgeLogoBand = region.bbox[3] <= headerLogoY || region.bbox[1] >= footerLogoY;
    // safe-div: pageArea は Math.max(1, pageW * pageH) により正の値
    const isSmallEdgeLogo = inEdgeLogoBand && rh <= 32 && (rw * rh) / pageArea < 0.02;
    return !isSmallEdgeLogo;
  });
}
