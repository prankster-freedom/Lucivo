// Stage 1 & 3a: pdfjs-dist (Apache-2.0) を用いた PDF Parser & Region Renderer Adapter（DD-PDF2MD-040）

import './dom-polyfills';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { WorkerMessageHandler } from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { roundCoord } from '../geometry';
import { hasDistinctPageLabels } from '../page-range';
import type {
  BBox,
  IPdfDocumentSession,
  IPdfParser,
  PdfPageLabelsInfo,
  RawPageData,
  RgbaBitmap,
} from '../types';
import {
  WorkerSafeCanvasFactory,
  WorkerSafeFilterFactory,
  canUseBrowserCanvas2D,
  computeBatchRegionRenderPlan,
  computeSingleRegionRenderPlan,
  renderBatchRegionsOnCanvas,
  renderSingleRegionOnCanvas,
} from './pdfjs-canvas-renderer';
import {
  extractTextLinesFromContent,
  extractVisualRegionsFromOperatorList,
} from './pdfjs-page-parser';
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

export function getLoadedPdfObject(page: any, objId: string): any {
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

export class PdfJsDocumentSession implements IPdfDocumentSession {
  private readonly doc: any;
  private readonly forceSoftwareRasterizer: boolean;
  private readonly pageCache = new Map<number, any>();
  private closed = false;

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
    const textLines = extractTextLinesFromContent(textContent, viewport, pageW, pageH);

    // 2. オペレータリスト走査（埋め込みラスタ画像 & ベクター図形パス抽出）
    const opList = await page.getOperatorList();
    const baseTransform = (viewport.transform as [number, number, number, number, number, number]) || [
      1,
      0,
      0,
      -1,
      0,
      pageH,
    ];
    const { visualRegions, hasVisualContent } = extractVisualRegionsFromOperatorList(opList, {
      baseTransform,
      pageW,
      pageH,
      ops: pdfjsLib.OPS,
      imageKind: pdfjsLib.ImageKind,
      shouldExtractRasterBitmap: this.forceSoftwareRasterizer || !canUseBrowserCanvas2D(),
      resolveImageObj: objId => getLoadedPdfObject(page, objId),
      hasInitialVisualContent: textLines.length > 0,
    });

    return {
      page: pageNumber,
      pageSize: { width: roundCoord(pageW), height: roundCoord(pageH) },
      textLines,
      visualRegions,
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

    const plan = computeSingleRegionRenderPlan(bbox, pageW, pageH, dpi);
    if (!this.forceSoftwareRasterizer) {
      const rendered = await renderSingleRegionOnCanvas(page, plan);
      if (rendered) return rendered;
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

    const plan = computeBatchRegionRenderPlan(bboxes, pageW, pageH, dpi);
    // 和集合が maxDim 以内に収まるなら 1 回の page.render() で全ブロックを切り出す
    const batchRendered = await renderBatchRegionsOnCanvas(page, plan);
    if (batchRendered) return batchRendered;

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
    if (this.closed) return;
    this.closed = true;
    if (typeof this.doc.destroy === 'function') {
      await this.doc.destroy();
    }
  }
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
    if (!this.options.forceSoftwareRasterizer && canUseBrowserCanvas2D()) {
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
    const rawLabels =
      typeof doc.getPageLabels === 'function'
        ? await Promise.resolve().then(() => doc.getPageLabels()).catch(() => null)
        : null;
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
