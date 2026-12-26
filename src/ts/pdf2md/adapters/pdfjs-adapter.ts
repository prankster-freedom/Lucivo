// Stage 1 & 3a: pdfjs-dist (Apache-2.0) を用いた PDF Parser & Region Renderer Adapter（DD-PDF2MD-040）

import './dom-polyfills';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { WorkerMessageHandler } from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { bboxesOverlap, mergeBBoxes, normalizeBBox, roundCoord } from '../evaluator';
import { hasDistinctPageLabels } from '../page-range';
import type {
  BBox,
  IPdfDocumentSession,
  IPdfParser,
  PdfPageLabelsInfo,
  RawPageData,
  RawTextLine,
  RawVisualRegion,
  RgbaBitmap,
  VectorPathCommand,
  VectorPathSpec,
} from '../types';
import { rasterizeRegionInSoftware } from './software-rasterizer';
import { extractVectorRegionSvg } from './svg-extractor';

// サブ Worker を別途起動せず現在のスレッド（Web Worker または Node Worker）内で完結させる
if (!(globalThis as Record<string, unknown>).pdfjsWorker) {
  (globalThis as Record<string, unknown>).pdfjsWorker = { WorkerMessageHandler };
}

export interface PdfJsAdapterOptions {
  /** 末尾スラッシュ付きの CMap ディレクトリ URL またはファイルパス */
  cMapUrl?: string;
  /** 末尾スラッシュ付きの標準フォントディレクトリ URL またはファイルパス */
  standardFontDataUrl?: string;
  /** Node 単体テスト等でソフトウェアラスタライザを強制する場合 true */
  forceSoftwareRasterizer?: boolean;
}

type Matrix2D = [number, number, number, number, number, number];

function multiplyMatrix(m1: Matrix2D, m2: Matrix2D): Matrix2D {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMatrix(m: Matrix2D, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function normalizeColorArg(args: unknown[]): string {
  if (!args || args.length === 0) return '#000000';
  const first = args[0];
  if (typeof first === 'string') return first;
  if (args.length >= 3 && typeof args[0] === 'number') {
    const r = Number(args[0]) <= 1 ? Math.round(Number(args[0]) * 255) : Math.round(Number(args[0]));
    const g = Number(args[1]) <= 1 ? Math.round(Number(args[1]) * 255) : Math.round(Number(args[1]));
    const b = Number(args[2]) <= 1 ? Math.round(Number(args[2]) * 255) : Math.round(Number(args[2]));
    return `#${[r, g, b].map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
  }
  if (typeof first === 'number') {
    const gray = first <= 1 ? Math.round(first * 255) : Math.round(first);
    const hex = Math.max(0, Math.min(255, gray)).toString(16).padStart(2, '0');
    return `#${hex}${hex}${hex}`;
  }
  return '#000000';
}

function convertPdfJsImageToRgba(imgObj: any): RgbaBitmap | undefined {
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

  if (kind === pdfjsLib.ImageKind.RGBA_32BPP || raw.length === pixelCount * 4) {
    out.set(raw.subarray(0, pixelCount * 4));
    return { width, height, data: out };
  }

  if (kind === pdfjsLib.ImageKind.RGB_24BPP || raw.length === pixelCount * 3) {
    for (let i = 0, s = 0, d = 0; i < pixelCount; i += 1, s += 3, d += 4) {
      out[d] = raw[s];
      out[d + 1] = raw[s + 1];
      out[d + 2] = raw[s + 2];
      out[d + 3] = 255;
    }
    return { width, height, data: out };
  }

  if (kind === pdfjsLib.ImageKind.GRAYSCALE_1BPP) {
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

function getLoadedPdfObject(page: any, objId: string): any {
  try {
    if (objId.startsWith('g_') && page.commonObjs?.has?.(objId)) {
      return page.commonObjs.get(objId);
    }
    if (page.objs?.has?.(objId)) {
      return page.objs.get(objId);
    }
  } catch {
    return null;
  }
  return null;
}

function decodeDrawOpsSubPaths(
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
      commands.push({ op: 'Z', coords: [] });
    } else {
      break;
    }
  }

  flushSubPath();
  return results;
}

function clusterVectorPaths(paths: VectorPathSpec[]): RawVisualRegion[] {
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
          existing.paths.push(...clusters[i].paths);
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

function canUseBrowserCanvas2D(): boolean {
  return (
    typeof OffscreenCanvas !== 'undefined' ||
    (typeof document !== 'undefined' && typeof document.createElement === 'function')
  );
}

function createBrowserCanvas2D(width: number, height: number): { canvas: any; ctx: any } | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) return { canvas, ctx };
  }
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) return { canvas, ctx };
  }
  return null;
}

class PdfJsDocumentSession implements IPdfDocumentSession {
  private readonly doc: any;
  private readonly forceSoftwareRasterizer: boolean;
  private readonly pageCache = new Map<number, any>();

  constructor(doc: any, forceSoftwareRasterizer: boolean) {
    this.doc = doc;
    this.forceSoftwareRasterizer = forceSoftwareRasterizer;
  }

  get pageCount(): number {
    return this.doc.numPages || 0;
  }

  private async getPageProxy(pageNumber: number): Promise<any> {
    let page = this.pageCache.get(pageNumber);
    if (!page) {
      page = await this.doc.getPage(pageNumber);
      this.pageCache.set(pageNumber, page);
    }
    return page;
  }

  async parsePage(pageNumber: number): Promise<RawPageData> {
    const page = await this.getPageProxy(pageNumber);
    const viewport = page.getViewport({ scale: 1.0 });
    const pageW = viewport.width || 595;
    const pageH = viewport.height || 842;

    // 1. テキストオブジェクト群の抽出と行統合
    const textContent = await page.getTextContent({ includeMarkedContent: false });
    const rawItems: Array<{
      str: string;
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      fontSize: number;
      fontName: string;
      hasEOL: boolean;
    }> = [];

    for (const item of textContent.items || []) {
      if (typeof item.str !== 'string') continue;
      if (item.str.length === 0 && !item.hasEOL) continue;
      const tr: number[] = item.transform || [10, 0, 0, 10, 0, 0];
      const fontSize = Math.max(
        4,
        Math.hypot(tr[2], tr[3]) || Math.hypot(tr[0], tr[1]) || Number(item.height) || 10
      );
      const [vx, vy] = viewport.convertToViewportPoint(tr[4], tr[5]);
      const advW = Math.max(fontSize * 0.4, Math.abs(Number(item.width) || item.str.length * fontSize * 0.5));
      const yTop = vy - fontSize * 0.85;
      const yBottom = vy + fontSize * 0.2;
      rawItems.push({
        str: item.str,
        x0: vx,
        y0: Math.min(yTop, yBottom),
        x1: vx + advW,
        y1: Math.max(yTop, yBottom),
        fontSize,
        fontName: String(item.fontName || 'default'),
        hasEOL: Boolean(item.hasEOL),
      });
    }

    // 同一行内で右→左（X降順）に出現するテキストが1文字ずつ分割されないよう、Y帯ごとに行内X昇順へ整列する
    const orderedItems = [...rawItems];
    orderedItems.sort((a, b) => {
      const tol = Math.max(2.5, Math.min(a.fontSize, b.fontSize) * 0.45);
      if (Math.abs(a.y0 - b.y0) <= tol) {
        return a.x0 - b.x0;
      }
      return a.y0 - b.y0;
    });

    // Y座標が近い連続アイテムを行にまとめる
    const textLines: RawTextLine[] = [];
    let currentLine: {
      parts: string[];
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      lastX1: number;
      fontSize: number;
      fontName: string;
      columnGaps: number;
    } | null = null;

    const flushCurrentLine = (): void => {
      if (!currentLine) return;
      const fullText = currentLine.parts.join('');
      if (fullText.trim().length > 0) {
        // 非埋め込み標準フォント（例: Adobe-Japan1 CID フォント）では fontObj.missingFile が true になるが、
        // PDF.js の CMap により Unicode 文字列は正常抽出されるため、missingFile は ToUnicode 欠損とみなさない。
        // 実際の文字化けは Evaluator 側の computeGarbledRatio で判定する。
        textLines.push({
          text: fullText,
          bbox: normalizeBBox(
            [currentLine.x0, currentLine.y0, currentLine.x1, currentLine.y1],
            pageW,
            pageH
          ),
          fontSize: roundCoord(currentLine.fontSize),
          fontName: currentLine.fontName,
          hasToUnicode: true,
          columnGaps: currentLine.columnGaps,
        });
      }
      currentLine = null;
    };

    for (const it of orderedItems) {
      if (!currentLine) {
        if (it.str.length > 0) {
          currentLine = {
            parts: [it.str],
            x0: it.x0,
            y0: it.y0,
            x1: it.x1,
            y1: it.y1,
            lastX1: it.x1,
            fontSize: it.fontSize,
            fontName: it.fontName,
            columnGaps: 0,
          };
        }
        continue;
      }

      const sameRow = Math.abs(it.y0 - currentLine.y0) <= Math.max(2.5, currentLine.fontSize * 0.45);
      const gap = it.x0 - currentLine.lastX1;

      if (sameRow && gap >= -currentLine.fontSize * 0.8) {
        if (gap > currentLine.fontSize * 2.5) {
          currentLine.columnGaps += 1;
          currentLine.parts.push('   ', it.str);
        } else if (
          gap > currentLine.fontSize * 0.22 &&
          !currentLine.parts[currentLine.parts.length - 1]?.endsWith(' ') &&
          !it.str.startsWith(' ')
        ) {
          currentLine.parts.push(' ', it.str);
        } else {
          currentLine.parts.push(it.str);
        }
        currentLine.x0 = Math.min(currentLine.x0, it.x0);
        currentLine.y0 = Math.min(currentLine.y0, it.y0);
        currentLine.x1 = Math.max(currentLine.x1, it.x1);
        currentLine.y1 = Math.max(currentLine.y1, it.y1);
        currentLine.lastX1 = Math.max(currentLine.lastX1, it.x1);
        currentLine.fontSize = Math.max(currentLine.fontSize, it.fontSize);
      } else {
        flushCurrentLine();
        if (it.str.length > 0) {
          currentLine = {
            parts: [it.str],
            x0: it.x0,
            y0: it.y0,
            x1: it.x1,
            y1: it.y1,
            lastX1: it.x1,
            fontSize: it.fontSize,
            fontName: it.fontName,
            columnGaps: 0,
          };
        }
      }
    }
    flushCurrentLine();

    // 2. オペレータリスト走査（埋め込みラスタ画像 & ベクター図形パス抽出）
    const opList = await page.getOperatorList();
    const OPS = pdfjsLib.OPS;
    const baseTransform = (viewport.transform as Matrix2D) || [1, 0, 0, -1, 0, pageH];

    interface GraphicsState {
      ctm: Matrix2D;
      strokeColor: string;
      fillColor: string;
      lineWidth: number;
    }

    let state: GraphicsState = {
      ctm: [...baseTransform] as Matrix2D,
      strokeColor: '#000000',
      fillColor: '#000000',
      lineWidth: 1,
    };
    const stateStack: GraphicsState[] = [];
    const rasterRegions: RawVisualRegion[] = [];
    const vectorPaths: VectorPathSpec[] = [];
    let hasVisualContent = textLines.length > 0;

    const pushState = (): void => {
      stateStack.push({
        ctm: [...state.ctm] as Matrix2D,
        strokeColor: state.strokeColor,
        fillColor: state.fillColor,
        lineWidth: state.lineWidth,
      });
    };

    const popState = (): void => {
      const prev = stateStack.pop();
      if (prev) state = prev;
    };

    const projectUnitRect = (ctm: Matrix2D): BBox => {
      const p0 = applyMatrix(ctm, 0, 0);
      const p1 = applyMatrix(ctm, 1, 0);
      const p2 = applyMatrix(ctm, 1, 1);
      const p3 = applyMatrix(ctm, 0, 1);
      const minX = Math.min(p0[0], p1[0], p2[0], p3[0]);
      const minY = Math.min(p0[1], p1[1], p2[1], p3[1]);
      const maxX = Math.max(p0[0], p1[0], p2[0], p3[0]);
      const maxY = Math.max(p0[1], p1[1], p2[1], p3[1]);
      return normalizeBBox([minX, minY, maxX, maxY], pageW, pageH);
    };

    const fnArray: number[] = opList.fnArray || [];
    const argsArray: any[][] = opList.argsArray || [];

    for (let i = 0; i < fnArray.length; i += 1) {
      const fn = fnArray[i];
      const args = argsArray[i] || [];

      if (fn === OPS.save) {
        pushState();
      } else if (fn === OPS.restore) {
        popState();
      } else if (fn === OPS.paintFormXObjectBegin) {
        pushState();
        const matrix = args[0];
        if (matrix && matrix.length >= 6) {
          state.ctm = multiplyMatrix(state.ctm, [
            Number(matrix[0]),
            Number(matrix[1]),
            Number(matrix[2]),
            Number(matrix[3]),
            Number(matrix[4]),
            Number(matrix[5]),
          ]);
        }
      } else if (fn === OPS.paintFormXObjectEnd) {
        popState();
      } else if (fn === OPS.beginGroup) {
        pushState();
      } else if (fn === OPS.endGroup) {
        popState();
      } else if (fn === OPS.transform && args.length >= 6) {
        state.ctm = multiplyMatrix(state.ctm, [
          Number(args[0]),
          Number(args[1]),
          Number(args[2]),
          Number(args[3]),
          Number(args[4]),
          Number(args[5]),
        ]);
      } else if (fn === OPS.setLineWidth && typeof args[0] === 'number') {
        const scaleApprox = Math.hypot(state.ctm[0], state.ctm[1]) || 1;
        state.lineWidth = Math.max(0.5, Number(args[0]) * scaleApprox);
      } else if (fn === OPS.setStrokeRGBColor || fn === OPS.setStrokeGray || fn === OPS.setStrokeColor) {
        state.strokeColor = normalizeColorArg(args);
      } else if (fn === OPS.setFillRGBColor || fn === OPS.setFillGray || fn === OPS.setFillColor) {
        state.fillColor = normalizeColorArg(args);
      } else if (fn === OPS.setStrokeTransparent) {
        state.strokeColor = 'none';
      } else if (fn === OPS.setFillTransparent) {
        state.fillColor = 'none';
      } else if (
        fn === OPS.showText ||
        fn === OPS.showSpacedText ||
        fn === OPS.nextLineShowText ||
        fn === OPS.nextLineSetSpacingShowText ||
        fn === OPS.shadingFill
      ) {
        hasVisualContent = true;
      } else if (
        fn === OPS.paintImageXObject ||
        fn === OPS.paintInlineImageXObject ||
        fn === OPS.paintImageMaskXObject ||
        fn === OPS.paintSolidColorImageMask
      ) {
        hasVisualContent = true;
        // PDF 画像空間の単位矩形 [0,0]-[1,1] を CTM でページ座標へ投影
        const bbox = projectUnitRect(state.ctm);

        let rasterImage: RgbaBitmap | undefined;
        if (
          fn !== OPS.paintSolidColorImageMask &&
          (this.forceSoftwareRasterizer || !canUseBrowserCanvas2D())
        ) {
          let imgObj: any = null;
          if (fn === OPS.paintInlineImageXObject) {
            imgObj = args[0];
          } else if (typeof args[0] === 'string') {
            imgObj = getLoadedPdfObject(page, args[0]);
          }
          rasterImage = convertPdfJsImageToRgba(imgObj);
        }
        rasterRegions.push({
          kind: 'raster',
          bbox,
          ...(rasterImage ? { rasterImage } : {}),
        });
      } else if (fn === OPS.paintImageXObjectRepeat && args.length >= 4) {
        hasVisualContent = true;
        const scaleX = Number(args[1]) || 1;
        const scaleY = Number(args[2]) || 1;
        const positions = args[3];
        if (positions && typeof positions.length === 'number' && positions.length >= 2) {
          let combined: BBox | null = null;
          for (let p = 0; p + 1 < positions.length; p += 2) {
            const tileCtm = multiplyMatrix(state.ctm, [
              scaleX,
              0,
              0,
              scaleY,
              Number(positions[p]),
              Number(positions[p + 1]),
            ]);
            const box = projectUnitRect(tileCtm);
            combined = combined ? mergeBBoxes(combined, box) : box;
          }
          if (combined) {
            rasterRegions.push({ kind: 'raster', bbox: combined });
          }
        }
      } else if (fn === OPS.paintImageMaskXObjectRepeat && args.length >= 6) {
        hasVisualContent = true;
        const scaleX = Number(args[1]) || 1;
        const skewX = Number(args[2]) || 0;
        const skewY = Number(args[3]) || 0;
        const scaleY = Number(args[4]) || 1;
        const positions = args[5];
        if (positions && typeof positions.length === 'number' && positions.length >= 2) {
          let combined: BBox | null = null;
          for (let p = 0; p + 1 < positions.length; p += 2) {
            const tileCtm = multiplyMatrix(state.ctm, [
              scaleX,
              skewX,
              skewY,
              scaleY,
              Number(positions[p]),
              Number(positions[p + 1]),
            ]);
            const box = projectUnitRect(tileCtm);
            combined = combined ? mergeBBoxes(combined, box) : box;
          }
          if (combined) {
            rasterRegions.push({ kind: 'raster', bbox: combined });
          }
        }
      } else if (fn === OPS.paintImageMaskXObjectGroup && Array.isArray(args[0])) {
        hasVisualContent = true;
        let combined: BBox | null = null;
        for (const item of args[0]) {
          const tr = item?.transform;
          const tileCtm =
            tr && tr.length >= 6
              ? multiplyMatrix(state.ctm, [
                  Number(tr[0]),
                  Number(tr[1]),
                  Number(tr[2]),
                  Number(tr[3]),
                  Number(tr[4]),
                  Number(tr[5]),
                ])
              : state.ctm;
          const box = projectUnitRect(tileCtm);
          combined = combined ? mergeBBoxes(combined, box) : box;
        }
        if (combined) {
          rasterRegions.push({ kind: 'raster', bbox: combined });
        }
      } else if (fn === OPS.paintInlineImageXObjectGroup && Array.isArray(args[1])) {
        hasVisualContent = true;
        let combined: BBox | null = null;
        for (const entry of args[1]) {
          const tr = entry?.transform;
          const tileCtm =
            tr && tr.length >= 6
              ? multiplyMatrix(state.ctm, [
                  Number(tr[0]),
                  Number(tr[1]),
                  Number(tr[2]),
                  Number(tr[3]),
                  Number(tr[4]),
                  Number(tr[5]),
                ])
              : state.ctm;
          const box = projectUnitRect(tileCtm);
          combined = combined ? mergeBBoxes(combined, box) : box;
        }
        if (combined) {
          rasterRegions.push({ kind: 'raster', bbox: combined });
        }
      } else if (fn === OPS.constructPath && args.length >= 2) {
        const finishOp = Number(args[0]);
        if (finishOp === OPS.endPath) continue;
        const hasStroke =
          finishOp === OPS.stroke ||
          finishOp === OPS.closeStroke ||
          finishOp === OPS.fillStroke ||
          finishOp === OPS.eoFillStroke ||
          finishOp === OPS.closeFillStroke ||
          finishOp === OPS.closeEOFillStroke;
        const hasFill =
          finishOp === OPS.fill ||
          finishOp === OPS.eoFill ||
          finishOp === OPS.fillStroke ||
          finishOp === OPS.eoFillStroke ||
          finishOp === OPS.closeFillStroke ||
          finishOp === OPS.closeEOFillStroke;
        // 描画を伴わないクリッピングパス（clip / eoClip 等）はベクター図形へ混ぜない
        if (!hasStroke && !hasFill) continue;

        const dataContainer = args[1];
        const drawBuf = Array.isArray(dataContainer) ? dataContainer[0] : dataContainer;
        if (!drawBuf || typeof drawBuf.length !== 'number') continue;

        // ストローク専用パス（塗りなし）は独立した線分（例: ヘッダー罫線とフッター罫線のまとめ描画）が
        // 1 つの constructPath に入ることがあるため moveTo 単位でサブパス分割して正確な bbox を得る
        const subPaths = decodeDrawOpsSubPaths(drawBuf, state.ctm, pageW, pageH, hasStroke && !hasFill);
        if (subPaths.length === 0) continue;

        const strokeColor = hasStroke ? state.strokeColor : 'none';
        const fillColor = hasFill ? state.fillColor : 'none';
        if (strokeColor !== 'none' || fillColor !== 'none') {
          hasVisualContent = true;
        }

        for (const decoded of subPaths) {
          vectorPaths.push({
            bbox: decoded.bbox,
            commands: decoded.commands,
            strokeColor,
            fillColor,
            lineWidth: state.lineWidth,
          });
        }
      }
    }

    // ページ上下の装飾用水平罫線（ヘッダー・フッター区切り線）が近傍図表と結合してページ全域へ膨張するのを防ぐ
    const headerRuleY = pageH * 0.14;
    const footerRuleY = pageH * 0.86;
    const headerLogoY = pageH * 0.08;
    const footerLogoY = pageH * 0.88;
    const pageArea = Math.max(1, pageW * pageH);
    const figureVectorPaths = vectorPaths.filter(p => {
      const pw = p.bbox[2] - p.bbox[0];
      const ph = p.bbox[3] - p.bbox[1];
      const isThinWideRule = ph <= 3.5 && pw >= pageW * 0.5;
      const isInHeaderOrFooter = p.bbox[3] <= headerRuleY || p.bbox[1] >= footerRuleY;
      return !(isThinWideRule && isInHeaderOrFooter);
    });
    // ヘッダー最上部／フッター最下部帯に収まる小規模な装飾ベクター（社名ロゴ等）が
    // 毎ページのヘッダー・フッターテキストと結合して画像化されるのを防ぐ
    const vectorRegions = clusterVectorPaths(figureVectorPaths).filter(region => {
      const rw = region.bbox[2] - region.bbox[0];
      const rh = region.bbox[3] - region.bbox[1];
      const inEdgeLogoBand = region.bbox[3] <= headerLogoY || region.bbox[1] >= footerLogoY;
      const isSmallEdgeLogo = inEdgeLogoBand && rh <= 32 && (rw * rh) / pageArea < 0.02;
      return !isSmallEdgeLogo;
    });

    return {
      page: pageNumber,
      pageSize: { width: roundCoord(pageW), height: roundCoord(pageH) },
      textLines,
      visualRegions: [...rasterRegions, ...vectorRegions],
      hasVisualContent,
    };
  }

  async renderRegion(
    pageNumber: number,
    bbox: BBox,
    dpi: number,
    rawPage?: RawPageData
  ): Promise<RgbaBitmap> {
    const page = await this.getPageProxy(pageNumber);
    const baseViewport = page.getViewport({ scale: 1.0 });
    const pageW = baseViewport.width || 595;
    const pageH = baseViewport.height || 842;

    const padPt = 6;
    const originX = Math.max(0, bbox[0] - padPt);
    const originY = Math.max(0, bbox[1] - padPt);
    const ptW = Math.max(4, Math.min(pageW - originX, bbox[2] - bbox[0] + padPt * 2));
    const ptH = Math.max(4, Math.min(pageH - originY, bbox[3] - bbox[1] + padPt * 2));

    const requestedScale = Math.max(1, dpi / 72);
    const maxDim = 4096;
    const scale = Math.min(requestedScale, maxDim / Math.max(ptW, ptH));
    const width = Math.max(8, Math.round(ptW * scale));
    const height = Math.max(8, Math.round(ptH * scale));

    if (!this.forceSoftwareRasterizer) {
      const surface = createBrowserCanvas2D(width, height);
      if (surface) {
        try {
          const { canvas, ctx } = surface;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          const clippedViewport = page.getViewport({
            scale,
            offsetX: -originX * scale,
            offsetY: -originY * scale,
          });
          await page.render({
            canvasContext: ctx,
            canvas,
            viewport: clippedViewport,
          }).promise;
          const imgData = ctx.getImageData(0, 0, width, height);
          return {
            width: imgData.width,
            height: imgData.height,
            data: imgData.data,
          };
        } catch {
          // OffscreenCanvas 2D 描画に制約がある環境ではソフトウェアラスタライザへ安全にフォールバックする
        }
      }
    }

    const fallbackRaw = rawPage ?? (await this.parsePage(pageNumber));
    return rasterizeRegionInSoftware(bbox, dpi, fallbackRaw);
  }

  async renderRegions(
    pageNumber: number,
    bboxes: BBox[],
    dpi: number,
    rawPage?: RawPageData
  ): Promise<RgbaBitmap[]> {
    if (bboxes.length === 0) return [];
    if (bboxes.length === 1 || this.forceSoftwareRasterizer || !canUseBrowserCanvas2D()) {
      const results: RgbaBitmap[] = [];
      for (const bbox of bboxes) {
        results.push(await this.renderRegion(pageNumber, bbox, dpi, rawPage));
      }
      return results;
    }

    const page = await this.getPageProxy(pageNumber);
    const baseViewport = page.getViewport({ scale: 1.0 });
    const pageW = baseViewport.width || 595;
    const pageH = baseViewport.height || 842;

    const padPt = 6;
    const requestedScale = Math.max(1, dpi / 72);
    const maxDim = 4096;

    // 各ブロックのパディング込み矩形と和集合を計算
    let uMinX = Infinity;
    let uMinY = Infinity;
    let uMaxX = -Infinity;
    let uMaxY = -Infinity;
    const rects = bboxes.map(bbox => {
      const ox = Math.max(0, bbox[0] - padPt);
      const oy = Math.max(0, bbox[1] - padPt);
      const pw = Math.max(4, Math.min(pageW - ox, bbox[2] - bbox[0] + padPt * 2));
      const ph = Math.max(4, Math.min(pageH - oy, bbox[3] - bbox[1] + padPt * 2));
      if (ox < uMinX) uMinX = ox;
      if (oy < uMinY) uMinY = oy;
      if (ox + pw > uMaxX) uMaxX = ox + pw;
      if (oy + ph > uMaxY) uMaxY = oy + ph;
      return { ox, oy, pw, ph };
    });

    const unionW = Math.max(4, uMaxX - uMinX);
    const unionH = Math.max(4, uMaxY - uMinY);
    const unionPxW = Math.max(8, Math.round(unionW * requestedScale));
    const unionPxH = Math.max(8, Math.round(unionH * requestedScale));

    // 和集合が maxDim 以内に収まるなら 1 回の page.render() で全ブロックを切り出す
    if (unionPxW <= maxDim && unionPxH <= maxDim) {
      const surface = createBrowserCanvas2D(unionPxW, unionPxH);
      if (surface) {
        try {
          const { canvas, ctx } = surface;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, unionPxW, unionPxH);
          const clippedViewport = page.getViewport({
            scale: requestedScale,
            offsetX: -uMinX * requestedScale,
            offsetY: -uMinY * requestedScale,
          });
          await page.render({
            canvasContext: ctx,
            canvas,
            viewport: clippedViewport,
          }).promise;

          return rects.map(r => {
            const sx = Math.max(0, Math.min(unionPxW - 1, Math.round((r.ox - uMinX) * requestedScale)));
            const sy = Math.max(0, Math.min(unionPxH - 1, Math.round((r.oy - uMinY) * requestedScale)));
            const sw = Math.max(8, Math.min(unionPxW - sx, Math.round(r.pw * requestedScale)));
            const sh = Math.max(8, Math.min(unionPxH - sy, Math.round(r.ph * requestedScale)));
            const imgData = ctx.getImageData(sx, sy, sw, sh);
            return {
              width: imgData.width,
              height: imgData.height,
              data: imgData.data,
            };
          });
        } catch {
          // 失敗時は個別描画にフォールバック
        }
      }
    }

    const fallbackResults: RgbaBitmap[] = [];
    for (const bbox of bboxes) {
      fallbackResults.push(await this.renderRegion(pageNumber, bbox, dpi, rawPage));
    }
    return fallbackResults;
  }

  extractSvg(_pageNumber: number, bbox: BBox, rawPage: RawPageData): string | null {
    return extractVectorRegionSvg(bbox, rawPage);
  }

  cleanupPage(pageNumber: number): void {
    const page = this.pageCache.get(pageNumber);
    if (page) {
      this.pageCache.delete(pageNumber);
      try {
        if (typeof page.cleanup === 'function') {
          page.cleanup();
        }
      } catch {
        // 解放エラーは無視
      }
    }
  }

  async close(): Promise<void> {
    for (const pageNum of Array.from(this.pageCache.keys())) {
      this.cleanupPage(pageNum);
    }
    if (typeof this.doc.destroy === 'function') {
      await this.doc.destroy();
    }
  }
}

class WorkerSafeCanvasFactory {
  create(width: number, height: number): { canvas: any; context: any } {
    if (width <= 0 || height <= 0) {
      throw new Error('Invalid canvas size');
    }
    const surface = createBrowserCanvas2D(Math.ceil(width), Math.ceil(height));
    if (!surface) {
      throw new Error('Canvas 2D context is not available in this environment');
    }
    return { canvas: surface.canvas, context: surface.ctx };
  }

  reset(canvasAndContext: { canvas: any; context: any }, width: number, height: number): void {
    if (!canvasAndContext?.canvas) return;
    canvasAndContext.canvas.width = Math.ceil(width);
    canvasAndContext.canvas.height = Math.ceil(height);
  }

  destroy(canvasAndContext: { canvas: any; context: any }): void {
    if (!canvasAndContext?.canvas) return;
    canvasAndContext.canvas.width = 0;
    canvasAndContext.canvas.height = 0;
    canvasAndContext.canvas = null;
    canvasAndContext.context = null;
  }
}

class WorkerSafeFilterFactory {
  addFilter(): string { return 'none'; }
  addHCMFilter(): string { return 'none'; }
  addAlphaFilter(): string { return 'none'; }
  addLuminosityFilter(): string { return 'none'; }
  addHighlightHCMFilter(): string { return 'none'; }
  destroy(): void {}
}

export class PdfJsAdapter implements IPdfParser {
  private readonly options: PdfJsAdapterOptions;

  constructor(options: PdfJsAdapterOptions = {}) {
    this.options = options;
  }

  async open(pdfData: Uint8Array): Promise<IPdfDocumentSession> {
    // PDF.js による ArrayBuffer transfer で呼び出し元のバッファが detach されないよう複製を渡す
    const safeCopy = new Uint8Array(pdfData.byteLength);
    safeCopy.set(pdfData);

    const params: Record<string, unknown> = {
      data: safeCopy,
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
      useWorkerFetch: false,
      verbosity: pdfjsLib.VerbosityLevel.ERRORS,
    };
    if (!this.options.forceSoftwareRasterizer && (typeof OffscreenCanvas !== 'undefined' || typeof document !== 'undefined')) {
      params.CanvasFactory = WorkerSafeCanvasFactory;
      params.FilterFactory = WorkerSafeFilterFactory;
    }
    if (this.options.cMapUrl) {
      params.cMapUrl = this.options.cMapUrl;
      params.cMapPacked = true;
    }
    if (this.options.standardFontDataUrl) {
      params.standardFontDataUrl = this.options.standardFontDataUrl;
    }

    const loadingTask = pdfjsLib.getDocument(params);
    const doc = await loadingTask.promise;
    return new PdfJsDocumentSession(doc, Boolean(this.options.forceSoftwareRasterizer));
  }
}

/**
 * PDF のページ数および /PageLabels（文書内ページ番号）のみを軽量に取得する。
 * ページ描画・テキスト解析を行わないため、数千ページの PDF でも短時間で完了する。
 */
export async function inspectPdfPageLabels(pdfData: Uint8Array): Promise<PdfPageLabelsInfo> {
  const safeCopy = new Uint8Array(pdfData.byteLength);
  safeCopy.set(pdfData);
  const loadingTask = pdfjsLib.getDocument({
    data: safeCopy,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    useWorkerFetch: false,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
  });
  const doc = await loadingTask.promise;
  try {
    const totalPages = doc.numPages || 0;
    const rawLabels = await doc.getPageLabels().catch(() => null);
    const distinct = hasDistinctPageLabels(rawLabels, totalPages);
    return {
      totalPages,
      pageLabels: distinct && Array.isArray(rawLabels) ? rawLabels.map(l => String(l ?? '')) : null,
      hasDistinctPageLabels: distinct,
    };
  } finally {
    if (typeof doc.destroy === 'function') {
      await doc.destroy();
    }
  }
}
