// OS 非依存の純粋 TypeScript 領域ソフトウェアラスタライザ（Node.js / Extension Host フォールバック用、DD-PDF2MD-040）

import { bboxesOverlap } from '../evaluator';
import type { BBox, RawPageData, RgbaBitmap, VectorPathSpec } from '../types';
import { safePositiveDiv } from '../../utils/safe-math';

function parseCssRgb(color: string | null | undefined): [number, number, number] | null {
  if (!color || color === 'none' || color === 'transparent') return null;
  const hex = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16),
    ];
  }
  if (/^#[0-9a-fA-F]{3}$/.test(hex)) {
    return [
      parseInt(hex[1] + hex[1], 16),
      parseInt(hex[2] + hex[2], 16),
      parseInt(hex[3] + hex[3], 16),
    ];
  }
  const rgbMatch = hex.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    return [
      Math.min(255, Number(rgbMatch[1])),
      Math.min(255, Number(rgbMatch[2])),
      Math.min(255, Number(rgbMatch[3])),
    ];
  }
  return [30, 41, 59];
}

function setPixel(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number
): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const idx = (y * width + x) * 4;
  buf[idx] = r;
  buf[idx + 1] = g;
  buf[idx + 2] = b;
  buf[idx + 3] = 255;
}

function fillRect(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rgb: [number, number, number]
): void {
  const sx = Math.max(0, Math.min(width, Math.round(Math.min(x0, x1))));
  const ex = Math.max(0, Math.min(width, Math.round(Math.max(x0, x1))));
  const sy = Math.max(0, Math.min(height, Math.round(Math.min(y0, y1))));
  const ey = Math.max(0, Math.min(height, Math.round(Math.max(y0, y1))));
  for (let y = sy; y < ey; y += 1) {
    for (let x = sx; x < ex; x += 1) {
      const idx = (y * width + x) * 4;
      buf[idx] = rgb[0];
      buf[idx + 1] = rgb[1];
      buf[idx + 2] = rgb[2];
      buf[idx + 3] = 255;
    }
  }
}

function drawLine(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  rgb: [number, number, number]
): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  const half = Math.max(0, Math.floor(thickness / 2));
  for (let s = 0; s <= steps; s += 1) {
    // safe-div: steps は Math.max(1, ...) かつループ条件 s <= steps により 1 以上の有限値
    const t = s / steps;
    const cx = Math.round(x0 + (x1 - x0) * t);
    const cy = Math.round(y0 + (y1 - y0) * t);
    for (let dy = -half; dy <= half; dy += 1) {
      for (let dx = -half; dx <= half; dx += 1) {
        setPixel(buf, width, height, cx + dx, cy + dy, rgb[0], rgb[1], rgb[2]);
      }
    }
  }
}

function flattenPathPolygons(spec: VectorPathSpec, originX: number, originY: number, scale: number): Array<Array<[number, number]>> {
  const polygons: Array<Array<[number, number]>> = [];
  let current: Array<[number, number]> = [];
  let px = 0;
  let py = 0;

  for (const cmd of spec.commands) {
    if (cmd.op === 'M') {
      if (current.length > 1) polygons.push(current);
      px = (cmd.coords[0] - originX) * scale;
      py = (cmd.coords[1] - originY) * scale;
      current = [[px, py]];
    } else if (cmd.op === 'L') {
      px = (cmd.coords[0] - originX) * scale;
      py = (cmd.coords[1] - originY) * scale;
      current.push([px, py]);
    } else if (cmd.op === 'C') {
      const x1 = (cmd.coords[0] - originX) * scale;
      const y1 = (cmd.coords[1] - originY) * scale;
      const x2 = (cmd.coords[2] - originX) * scale;
      const y2 = (cmd.coords[3] - originY) * scale;
      const x3 = (cmd.coords[4] - originX) * scale;
      const y3 = (cmd.coords[5] - originY) * scale;
      const segs = 12;
      for (let i = 1; i <= segs; i += 1) {
        const t = i / segs;
        const mt = 1 - t;
        const bx = mt * mt * mt * px + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3;
        const by = mt * mt * mt * py + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3;
        current.push([bx, by]);
      }
      px = x3;
      py = y3;
    } else if (cmd.op === 'Z') {
      if (current.length > 1) {
        current.push([current[0][0], current[0][1]]);
        polygons.push(current);
      }
      current = [];
    }
  }
  if (current.length > 1) polygons.push(current);
  return polygons;
}

function scanlineFillPolygon(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  poly: Array<[number, number]>,
  rgb: [number, number, number]
): void {
  if (poly.length < 3) return;
  let minY = height;
  let maxY = 0;
  for (const [, y] of poly) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const sy = Math.max(0, Math.floor(minY));
  const ey = Math.min(height - 1, Math.ceil(maxY));
  for (let y = sy; y <= ey; y += 1) {
    const nodes: number[] = [];
    const scanY = y + 0.5;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
      const yi = poly[i][1];
      const yj = poly[j][1];
      if ((yi < scanY && yj >= scanY) || (yj < scanY && yi >= scanY)) {
        const xi = poly[i][0];
        const xj = poly[j][0];
        // safe-div: 直前の条件により yi !== yj が保証されている
        nodes.push(xi + ((scanY - yi) / (yj - yi)) * (xj - xi));
      }
    }
    nodes.sort((a, b) => a - b);
    for (let k = 0; k + 1 < nodes.length; k += 2) {
      const xStart = Math.max(0, Math.round(nodes[k]));
      const xEnd = Math.min(width, Math.round(nodes[k + 1]));
      for (let x = xStart; x < xEnd; x += 1) {
        const idx = (y * width + x) * 4;
        buf[idx] = rgb[0];
        buf[idx + 1] = rgb[1];
        buf[idx + 2] = rgb[2];
        buf[idx + 3] = 255;
      }
    }
  }
}

function blitRasterImage(
  dst: Uint8ClampedArray,
  dstW: number,
  dstH: number,
  src: RgbaBitmap,
  dx0: number,
  dy0: number,
  dw: number,
  dh: number
): void {
  if (!(dw > 0) || !(dh > 0) || !(src.width > 0) || !(src.height > 0)) return;
  const xStart = Math.max(0, Math.floor(dx0));
  const yStart = Math.max(0, Math.floor(dy0));
  const xEnd = Math.min(dstW, Math.ceil(dx0 + dw));
  const yEnd = Math.min(dstH, Math.ceil(dy0 + dh));
  for (let y = yStart; y < yEnd; y += 1) {
    // safe-div: 関数冒頭で dh > 0 を検証済み
    const sy = Math.min(src.height - 1, Math.max(0, Math.floor(((y - dy0) / dh) * src.height)));
    for (let x = xStart; x < xEnd; x += 1) {
      // safe-div: 関数冒頭で dw > 0 を検証済み
      const sx = Math.min(src.width - 1, Math.max(0, Math.floor(((x - dx0) / dw) * src.width)));
      const sIdx = (sy * src.width + sx) * 4;
      const dIdx = (y * dstW + x) * 4;
      const alpha = src.data[sIdx + 3] / 255;
      dst[dIdx] = Math.round(src.data[sIdx] * alpha + dst[dIdx] * (1 - alpha));
      dst[dIdx + 1] = Math.round(src.data[sIdx + 1] * alpha + dst[dIdx + 1] * (1 - alpha));
      dst[dIdx + 2] = Math.round(src.data[sIdx + 2] * alpha + dst[dIdx + 2] * (1 - alpha));
      dst[dIdx + 3] = 255;
    }
  }
}

/**
 * DOM Canvas を持たない環境（Node.js / VS Code Extension Host）向けに、
 * 解析済みの埋め込みラスタ画像・ベクター図形・テキストボックス配置から領域ビットマップを合成する。
 */
export function rasterizeRegionInSoftware(bbox: BBox, dpi: number, rawPage: RawPageData): RgbaBitmap {
  const scale = Math.max(1, dpi / 72);
  const padPt = 2;
  const originX = Math.max(0, bbox[0] - padPt);
  const originY = Math.max(0, bbox[1] - padPt);
  const ptW = Math.max(4, Math.min(rawPage.pageSize.width - originX, bbox[2] - bbox[0] + padPt * 2));
  const ptH = Math.max(4, Math.min(rawPage.pageSize.height - originY, bbox[3] - bbox[1] + padPt * 2));

  // 単一ページ内の巨大領域でもメモリを圧迫しないよう上限 4096px にクランプ
  const maxDim = 4096;
  const effectiveScale = Math.min(scale, safePositiveDiv(maxDim, Math.max(ptW, ptH), scale));
  const width = Math.max(8, Math.round(ptW * effectiveScale));
  const height = Math.max(8, Math.round(ptH * effectiveScale));

  const data = new Uint8ClampedArray(width * height * 4);
  data.fill(255); // 白背景

  // 1. 単一の埋め込みラスタ画像とほぼ一致する場合は、可能な限りネイティブ解像度を活かして描画
  for (const vis of rawPage.visualRegions) {
    if (!bboxesOverlap(bbox, vis.bbox, 2)) continue;
    if (vis.kind === 'raster' && vis.rasterImage) {
      const dx = (vis.bbox[0] - originX) * effectiveScale;
      const dy = (vis.bbox[1] - originY) * effectiveScale;
      const dw = (vis.bbox[2] - vis.bbox[0]) * effectiveScale;
      const dh = (vis.bbox[3] - vis.bbox[1]) * effectiveScale;
      blitRasterImage(data, width, height, vis.rasterImage, dx, dy, dw, dh);
    } else if (vis.kind === 'vector' && vis.vectorPaths) {
      for (const spec of vis.vectorPaths) {
        if (!bboxesOverlap(bbox, spec.bbox, 2)) continue;
        const polys = flattenPathPolygons(spec, originX, originY, effectiveScale);
        const fillRgb = parseCssRgb(spec.fillColor);
        if (fillRgb) {
          for (const poly of polys) {
            scanlineFillPolygon(data, width, height, poly, fillRgb);
          }
        }
        const strokeRgb = parseCssRgb(spec.strokeColor);
        if (strokeRgb) {
          const lineW = Math.max(1, Math.round((spec.lineWidth ?? 1) * effectiveScale));
          for (const poly of polys) {
            for (let i = 1; i < poly.length; i += 1) {
              drawLine(
                data,
                width,
                height,
                poly[i - 1][0],
                poly[i - 1][1],
                poly[i][0],
                poly[i][1],
                lineW,
                strokeRgb
              );
            }
          }
        }
      }
    }
  }

  // 2. フォールバック領域内のテキスト行の位置に簡易グリフバーを描画（視覚的な領域確認用）
  for (const ln of rawPage.textLines) {
    if (!bboxesOverlap(bbox, ln.bbox, 1)) continue;
    const tx0 = (ln.bbox[0] - originX) * effectiveScale;
    const ty0 = (ln.bbox[1] - originY) * effectiveScale;
    const tx1 = (ln.bbox[2] - originX) * effectiveScale;
    const ty1 = (ln.bbox[3] - originY) * effectiveScale;
    const charCount = Math.max(1, Math.min(80, ln.text.trim().length));
    // safe-div: charCount は Math.max(1, ...) により 1..80 の正整数
    const step = (tx1 - tx0) / charCount;
    const barH = Math.max(2, (ty1 - ty0) * 0.65);
    const barY0 = ty0 + (ty1 - ty0 - barH) * 0.5;
    for (let c = 0; c < charCount; c += 1) {
      if (ln.text[c] === ' ') continue;
      const cx0 = tx0 + c * step + 0.5;
      const cx1 = Math.max(cx0 + 1, tx0 + (c + 0.78) * step);
      fillRect(data, width, height, cx0, barY0, cx1, barY0 + barH, [30, 41, 59]);
    }
  }

  return { width, height, data };
}
