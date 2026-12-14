// Stage 1 & 3a: pdfjs-dist (Apache-2.0) を用いた PDF Parser & Region Renderer Adapter（DD-PDF2MD-040）

import './dom-polyfills';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { WorkerMessageHandler } from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { bboxesOverlap, mergeBBoxes, normalizeBBox, roundCoord } from '../evaluator';
import type {
  BBox,
  IPdfDocumentSession,
  IPdfParser,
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

function decodeDrawOpsPath(
  drawData: ArrayLike<number>,
  ctm: Matrix2D,
  pageW: number,
  pageH: number
): { commands: VectorPathCommand[]; bbox: BBox } | null {
  const commands: VectorPathCommand[] = [];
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

  // PDF.js v5 DrawOPS: 0=moveTo, 1=lineTo, 2=curveTo, 3=quadraticCurveTo, 4=closePath
  for (let i = 0; i < drawData.length; ) {
    const op = drawData[i++];
    if (op === 0 && i + 1 < drawData.length) {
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

  if (commands.length === 0 || !Number.isFinite(minX)) {
    return null;
  }
  return {
    commands,
    bbox: normalizeBBox([minX, minY, maxX, maxY], pageW, pageH),
  };
}

function clusterVectorPaths(paths: VectorPathSpec[]): RawVisualRegion[] {
  const clusters: Array<{ bbox: BBox; paths: VectorPathSpec[] }> = [];
  for (const spec of paths) {
    let mergedIntoExisting = false;
    for (const cluster of clusters) {
      if (bboxesOverlap(cluster.bbox, spec.bbox, 12)) {
        cluster.paths.push(spec);
        cluster.bbox = mergeBBoxes(cluster.bbox, spec.bbox);
        mergedIntoExisting = true;
        break;
      }
    }
    if (!mergedIntoExisting) {
      clusters.push({ bbox: [...spec.bbox], paths: [spec] });
    }
  }

  // 2パス目で近接クラスタ同士を再統合
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < clusters.length; i += 1) {
      for (let j = i + 1; j < clusters.length; j += 1) {
        if (bboxesOverlap(clusters[i].bbox, clusters[j].bbox, 10)) {
          clusters[i].bbox = mergeBBoxes(clusters[i].bbox, clusters[j].bbox);
          clusters[i].paths.push(...clusters[j].paths);
          clusters.splice(j, 1);
          changed = true;
          break;
        }
      }
      if (changed) break;
    }
  }

  return clusters.map(c => ({
    kind: 'vector',
    bbox: c.bbox,
    vectorPaths: c.paths,
  }));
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

  constructor(doc: any, forceSoftwareRasterizer: boolean) {
    this.doc = doc;
    this.forceSoftwareRasterizer = forceSoftwareRasterizer;
  }

  get pageCount(): number {
    return this.doc.numPages || 0;
  }

  async parsePage(pageNumber: number): Promise<RawPageData> {
    const page = await this.doc.getPage(pageNumber);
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
        const fontObj = getLoadedPdfObject(page, currentLine.fontName);
        const missingUnicode = Boolean(fontObj && fontObj.missingFile);
        textLines.push({
          text: fullText,
          bbox: normalizeBBox(
            [currentLine.x0, currentLine.y0, currentLine.x1, currentLine.y1],
            pageW,
            pageH
          ),
          fontSize: roundCoord(currentLine.fontSize),
          fontName: currentLine.fontName,
          hasToUnicode: !missingUnicode,
          columnGaps: currentLine.columnGaps,
        });
      }
      currentLine = null;
    };

    for (const it of rawItems) {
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
          if (it.hasEOL) flushCurrentLine();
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
        if (it.hasEOL) flushCurrentLine();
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
          if (it.hasEOL) flushCurrentLine();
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

    const fnArray: number[] = opList.fnArray || [];
    const argsArray: any[][] = opList.argsArray || [];

    for (let i = 0; i < fnArray.length; i += 1) {
      const fn = fnArray[i];
      const args = argsArray[i] || [];

      if (fn === OPS.save) {
        stateStack.push({
          ctm: [...state.ctm] as Matrix2D,
          strokeColor: state.strokeColor,
          fillColor: state.fillColor,
          lineWidth: state.lineWidth,
        });
      } else if (fn === OPS.restore) {
        const prev = stateStack.pop();
        if (prev) state = prev;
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
        fn === OPS.paintImageXObject ||
        fn === OPS.paintInlineImageXObject ||
        fn === OPS.paintImageMaskXObject
      ) {
        // PDF 画像空間の単位矩形 [0,0]-[1,1] を CTM でページ座標へ投影
        const p0 = applyMatrix(state.ctm, 0, 0);
        const p1 = applyMatrix(state.ctm, 1, 0);
        const p2 = applyMatrix(state.ctm, 1, 1);
        const p3 = applyMatrix(state.ctm, 0, 1);
        const minX = Math.min(p0[0], p1[0], p2[0], p3[0]);
        const minY = Math.min(p0[1], p1[1], p2[1], p3[1]);
        const maxX = Math.max(p0[0], p1[0], p2[0], p3[0]);
        const maxY = Math.max(p0[1], p1[1], p2[1], p3[1]);
        const bbox = normalizeBBox([minX, minY, maxX, maxY], pageW, pageH);

        let imgObj: any = null;
        if (fn === OPS.paintInlineImageXObject) {
          imgObj = args[0];
        } else if (typeof args[0] === 'string') {
          imgObj = getLoadedPdfObject(page, args[0]);
        }
        const rasterImage = convertPdfJsImageToRgba(imgObj);
        rasterRegions.push({
          kind: 'raster',
          bbox,
          ...(rasterImage ? { rasterImage } : {}),
        });
      } else if (fn === OPS.constructPath && args.length >= 2) {
        const finishOp = Number(args[0]);
        if (finishOp === OPS.endPath) continue;
        const dataContainer = args[1];
        const drawBuf = Array.isArray(dataContainer) ? dataContainer[0] : dataContainer;
        if (!drawBuf || typeof drawBuf.length !== 'number') continue;

        const decoded = decodeDrawOpsPath(drawBuf, state.ctm, pageW, pageH);
        if (!decoded) continue;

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

        vectorPaths.push({
          bbox: decoded.bbox,
          commands: decoded.commands,
          strokeColor: hasStroke ? state.strokeColor : 'none',
          fillColor: hasFill ? state.fillColor : 'none',
          lineWidth: state.lineWidth,
        });
      }
    }

    const vectorRegions = clusterVectorPaths(vectorPaths);

    return {
      page: pageNumber,
      pageSize: { width: roundCoord(pageW), height: roundCoord(pageH) },
      textLines,
      visualRegions: [...rasterRegions, ...vectorRegions],
    };
  }

  async renderRegion(
    pageNumber: number,
    bbox: BBox,
    dpi: number,
    rawPage?: RawPageData
  ): Promise<RgbaBitmap> {
    const page = await this.doc.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1.0 });
    const pageW = baseViewport.width || 595;
    const pageH = baseViewport.height || 842;

    const padPt = 2;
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
            data: new Uint8ClampedArray(imgData.data),
          };
        } catch {
          // OffscreenCanvas 2D 描画に制約がある環境ではソフトウェアラスタライザへ安全にフォールバックする
        }
      }
    }

    const fallbackRaw = rawPage ?? (await this.parsePage(pageNumber));
    return rasterizeRegionInSoftware(bbox, dpi, fallbackRaw);
  }

  extractSvg(_pageNumber: number, bbox: BBox, rawPage: RawPageData): string | null {
    return extractVectorRegionSvg(bbox, rawPage);
  }

  async close(): Promise<void> {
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
