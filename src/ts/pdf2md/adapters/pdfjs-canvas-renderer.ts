// Stage 3a 補助: Browser Canvas 2D / OffscreenCanvas 領域レンダリングと Worker 安全ファクトリ（DD-PDF2MD-040）

import type { BBox, RgbaBitmap } from '../types';
import { safePositiveDiv } from '../../utils/safe-math';

export interface SingleRegionRenderPlan {
  originX: number;
  originY: number;
  ptW: number;
  ptH: number;
  scale: number;
  width: number;
  height: number;
}

export interface BatchRegionRect {
  ox: number;
  oy: number;
  pw: number;
  ph: number;
}

export interface BatchRegionRenderPlan {
  uMinX: number;
  uMinY: number;
  unionPxW: number;
  unionPxH: number;
  requestedScale: number;
  fitsMaxDim: boolean;
  rects: BatchRegionRect[];
}

export function canUseBrowserCanvas2D(): boolean {
  return (
    typeof OffscreenCanvas !== 'undefined' ||
    (typeof document !== 'undefined' && typeof document.createElement === 'function')
  );
}

export function createBrowserCanvas2D(width: number, height: number): { canvas: any; ctx: any } | null {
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

export function computeSingleRegionRenderPlan(
  bbox: BBox,
  pageW: number,
  pageH: number,
  dpi: number,
  maxDim = 4096
): SingleRegionRenderPlan {
  const padPt = 6;
  const originX = Math.max(0, bbox[0] - padPt);
  const originY = Math.max(0, bbox[1] - padPt);
  const ptW = Math.max(4, Math.min(pageW - originX, bbox[2] - bbox[0] + padPt * 2));
  const ptH = Math.max(4, Math.min(pageH - originY, bbox[3] - bbox[1] + padPt * 2));

  const requestedScale = Math.max(1, dpi / 72);
  const scale = Math.min(requestedScale, safePositiveDiv(maxDim, Math.max(ptW, ptH), requestedScale));
  const width = Math.max(8, Math.round(ptW * scale));
  const height = Math.max(8, Math.round(ptH * scale));
  return { originX, originY, ptW, ptH, scale, width, height };
}

export function computeBatchRegionRenderPlan(
  bboxes: BBox[],
  pageW: number,
  pageH: number,
  dpi: number,
  maxDim = 4096
): BatchRegionRenderPlan {
  const padPt = 6;
  const requestedScale = Math.max(1, dpi / 72);
  if (bboxes.length === 0) {
    return {
      uMinX: 0,
      uMinY: 0,
      unionPxW: 0,
      unionPxH: 0,
      requestedScale,
      fitsMaxDim: false,
      rects: [],
    };
  }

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

  return {
    uMinX,
    uMinY,
    unionPxW,
    unionPxH,
    requestedScale,
    fitsMaxDim: unionPxW <= maxDim && unionPxH <= maxDim,
    rects,
  };
}

export async function renderSingleRegionOnCanvas(
  page: any,
  plan: SingleRegionRenderPlan
): Promise<RgbaBitmap | null> {
  const surface = createBrowserCanvas2D(plan.width, plan.height);
  if (!surface) return null;
  try {
    const { canvas, ctx } = surface;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, plan.width, plan.height);
    const clippedViewport = page.getViewport({
      scale: plan.scale,
      offsetX: -plan.originX * plan.scale,
      offsetY: -plan.originY * plan.scale,
    });
    await page.render({
      canvasContext: ctx,
      canvas,
      viewport: clippedViewport,
    }).promise;
    const imgData = ctx.getImageData(0, 0, plan.width, plan.height);
    return {
      width: imgData.width,
      height: imgData.height,
      data: imgData.data,
    };
  } catch {
    // OffscreenCanvas 2D 描画に制約がある環境ではソフトウェアラスタライザへ安全にフォールバックする
    return null;
  }
}

export async function renderBatchRegionsOnCanvas(
  page: any,
  plan: BatchRegionRenderPlan
): Promise<RgbaBitmap[] | null> {
  if (!plan.fitsMaxDim || plan.rects.length === 0 || plan.unionPxW <= 0 || plan.unionPxH <= 0) {
    return null;
  }
  const surface = createBrowserCanvas2D(plan.unionPxW, plan.unionPxH);
  if (!surface) return null;
  try {
    const { canvas, ctx } = surface;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, plan.unionPxW, plan.unionPxH);
    const clippedViewport = page.getViewport({
      scale: plan.requestedScale,
      offsetX: -plan.uMinX * plan.requestedScale,
      offsetY: -plan.uMinY * plan.requestedScale,
    });
    await page.render({
      canvasContext: ctx,
      canvas,
      viewport: clippedViewport,
    }).promise;

    return plan.rects.map(r => {
      const sx = Math.max(0, Math.min(plan.unionPxW - 1, Math.round((r.ox - plan.uMinX) * plan.requestedScale)));
      const sy = Math.max(0, Math.min(plan.unionPxH - 1, Math.round((r.oy - plan.uMinY) * plan.requestedScale)));
      const maxSw = Math.max(1, plan.unionPxW - sx);
      const maxSh = Math.max(1, plan.unionPxH - sy);
      const sw = Math.min(maxSw, Math.max(8, Math.round(r.pw * plan.requestedScale)));
      const sh = Math.min(maxSh, Math.max(8, Math.round(r.ph * plan.requestedScale)));
      const imgData = ctx.getImageData(sx, sy, sw, sh);
      return {
        width: imgData.width,
        height: imgData.height,
        data: imgData.data,
      };
    });
  } catch {
    // 失敗時は個別描画にフォールバック
    return null;
  }
}

export class WorkerSafeCanvasFactory {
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

export class WorkerSafeFilterFactory {
  addFilter(): string { return 'none'; }
  addHCMFilter(): string { return 'none'; }
  addAlphaFilter(): string { return 'none'; }
  addLuminosityFilter(): string { return 'none'; }
  addHighlightHCMFilter(): string { return 'none'; }
  destroy(): void {}
}
