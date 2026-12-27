// PDF to Markdown 座標・BBox 幾何計算ユーティリティ（DD-PDF2MD-030）

import type { BBox } from './types';

export function roundCoord(n: number): number {
  return Math.round(n * 10) / 10;
}

export function normalizeBBox(bbox: BBox, pageWidth: number, pageHeight: number): BBox {
  const safeW = Math.max(0, pageWidth);
  const safeH = Math.max(0, pageHeight);
  const x0 = Math.max(0, Math.min(Math.max(0, safeW - 1), Math.min(bbox[0], bbox[2])));
  const y0 = Math.max(0, Math.min(Math.max(0, safeH - 1), Math.min(bbox[1], bbox[3])));
  const x1 = Math.min(safeW, Math.max(x0 + 1, Math.max(bbox[0], bbox[2])));
  const y1 = Math.min(safeH, Math.max(y0 + 1, Math.max(bbox[1], bbox[3])));
  return [roundCoord(x0), roundCoord(y0), roundCoord(x1), roundCoord(y1)];
}

export function mergeBBoxes(a: BBox, b: BBox): BBox {
  return [
    roundCoord(Math.min(a[0], b[0])),
    roundCoord(Math.min(a[1], b[1])),
    roundCoord(Math.max(a[2], b[2])),
    roundCoord(Math.max(a[3], b[3])),
  ];
}

export function bboxArea(b: BBox): number {
  return Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
}

export function bboxIntersectionArea(a: BBox, b: BBox): number {
  const ix0 = Math.max(a[0], b[0]);
  const iy0 = Math.max(a[1], b[1]);
  const ix1 = Math.min(a[2], b[2]);
  const iy1 = Math.min(a[3], b[3]);
  if (ix1 <= ix0 || iy1 <= iy0) return 0;
  return (ix1 - ix0) * (iy1 - iy0);
}

export function bboxesOverlap(a: BBox, b: BBox, margin = 2): boolean {
  return !(
    a[2] + margin < b[0] ||
    b[2] + margin < a[0] ||
    a[3] + margin < b[1] ||
    b[3] + margin < a[1]
  );
}
