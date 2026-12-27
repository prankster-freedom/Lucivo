/* ==========================================================================
   汎用 SVG 幾何・形状別外周クリップ・矢印形状連動エッジ再配線（ARC-MERMAID-008, DD-MERMAID-103）
   ・DOM 非依存の純粋モジュール（Node 単体テストで直接検証可能）
   ========================================================================== */
import { safePositiveDiv } from '../../utils/safe-math';
import type { BoxRect, ClusterPadding, EdgeCurveKind, NodeShapeKind, Point } from './types';

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function parseSvgTranslate(transformStr: string | null | undefined): Point {
  if (!transformStr) return { x: 0, y: 0 };
  const m = /translate\(\s*([-\d.]+)(?:[\s,]+([-\d.]+))?\s*\)/.exec(transformStr);
  if (!m) return { x: 0, y: 0 };
  const x = parseFloat(m[1]);
  const y = parseFloat(m[2] || '0');
  return {
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0
  };
}

export function replaceSvgTranslate(transformStr: string | null | undefined, x: number, y: number): string {
  const rx = round1(x);
  const ry = round1(y);
  const next = `translate(${rx}, ${ry})`;
  if (!transformStr || !transformStr.trim()) return next;
  if (/translate\([^)]*\)/.test(transformStr)) {
    return transformStr.replace(/translate\([^)]*\)/, next);
  }
  return `${next} ${transformStr.trim()}`;
}

export function rectFromCenter(cx: number, cy: number, width: number, height: number): BoxRect {
  return {
    x: cx - width / 2,
    y: cy - height / 2,
    width,
    height
  };
}

/**
 * ノード中心から target 方向へ向かうレイとノード外周（矩形・ひし形・円/楕円）の交点を算出する。
 */
export function clipPointToNodeBoundary(rect: BoxRect, shape: NodeShapeKind, target: Point): Point {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const dx = target.x - cx;
  const dy = target.y - cy;
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
    return { x: round1(cx), y: round1(cy) };
  }
  const hw = Math.max(1, rect.width / 2);
  const hh = Math.max(1, rect.height / 2);

  if (shape === 'diamond') {
    // |x|/hw + |y|/hh = 1
    const denom = safePositiveDiv(Math.abs(dx), hw, 0) + safePositiveDiv(Math.abs(dy), hh, 0);
    const t = denom > 1e-6 ? safePositiveDiv(1, denom, 1) : 1;
    return { x: round1(cx + dx * t), y: round1(cy + dy * t) };
  }

  if (shape === 'circle' || shape === 'ellipse') {
    const rNorm = Math.hypot(safePositiveDiv(dx, hw, 0), safePositiveDiv(dy, hh, 0));
    const t = rNorm > 1e-6 ? safePositiveDiv(1, rNorm, 1) : 1;
    return { x: round1(cx + dx * t), y: round1(cy + dy * t) };
  }

  // rect / stadium
  const maxNorm = Math.max(safePositiveDiv(Math.abs(dx), hw, 0), safePositiveDiv(Math.abs(dy), hh, 0));
  const t = maxNorm > 1e-6 ? safePositiveDiv(1, maxNorm, 1) : 1;
  return { x: round1(cx + dx * t), y: round1(cy + dy * t) };
}

function simplifyPolyline(pts: Point[]): Point[] {
  const dedup: Point[] = [];
  for (const p of pts) {
    const pt = { x: round1(p.x), y: round1(p.y) };
    const prev = dedup[dedup.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 0.1) {
      dedup.push(pt);
    }
  }
  if (dedup.length <= 2) return dedup;
  const out: Point[] = [dedup[0]];
  for (let i = 1; i < dedup.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = dedup[i];
    const next = dedup[i + 1];
    const sameX = Math.abs(prev.x - curr.x) < 0.1 && Math.abs(curr.x - next.x) < 0.1;
    const sameY = Math.abs(prev.y - curr.y) < 0.1 && Math.abs(curr.y - next.y) < 0.1;
    if (!sameX && !sameY) out.push(curr);
  }
  out.push(dedup[dedup.length - 1]);
  return out;
}

export interface ComputeEdgePointsOptions {
  forceVerticalEnds?: boolean;
  parallelOffset?: number;
}

function clampPort(center: number, offset: number, min: number, max: number): number {
  const pad = Math.min(12, Math.max(0, (max - min) / 4));
  return round1(Math.max(min + pad, Math.min(max - pad, center + offset)));
}

/**
 * 2 ノード間を curve（step / smooth / straight）に従って結ぶ経路点列を算出する（DD-MERMAID-103）。
 * forceVerticalEnds が true のとき（クラス図直角など）、始点・終点の区間を垂直に保つ（DD-MERMAID-084 準拠）。
 */
export function computeEdgePoints(
  src: BoxRect,
  srcShape: NodeShapeKind,
  dst: BoxRect,
  dstShape: NodeShapeKind,
  curve: EdgeCurveKind,
  options: ComputeEdgePointsOptions = {}
): Point[] {
  const parallelOffset = options.parallelOffset || 0;
  const srcCx = src.x + src.width / 2;
  const srcCy = src.y + src.height / 2;
  const dstCx = dst.x + dst.width / 2;
  const dstCy = dst.y + dst.height / 2;

  // 自己ループ
  const isSelf = Math.abs(srcCx - dstCx) < 0.5 && Math.abs(srcCy - dstCy) < 0.5
    && Math.abs(src.width - dst.width) < 0.5 && Math.abs(src.height - dst.height) < 0.5;
  if (isSelf) {
    const outX = round1(src.x + src.width + 26 + Math.abs(parallelOffset));
    const outY = round1(src.y - 22 - Math.abs(parallelOffset));
    return simplifyPolyline([
      { x: round1(src.x + src.width), y: round1(srcCy) },
      { x: outX, y: round1(srcCy) },
      { x: outX, y: outY },
      { x: round1(srcCx), y: outY },
      { x: round1(srcCx), y: round1(src.y) }
    ]);
  }

  if (curve === 'step') {
    const gapRight = dst.x - (src.x + src.width);
    const gapLeft = src.x - (dst.x + dst.width);
    const horizGap = Math.max(gapRight, gapLeft);
    const gapDown = dst.y - (src.y + src.height);
    const gapUp = src.y - (dst.y + dst.height);
    const vertGap = Math.max(gapDown, gapUp);

    const useVertical = options.forceVerticalEnds ? true : (vertGap >= horizGap * 0.7);

    if (useVertical) {
      const goingDown = dstCy >= srcCy;
      const sx = clampPort(srcCx, parallelOffset, src.x, src.x + src.width);
      const ex = clampPort(dstCx, parallelOffset, dst.x, dst.x + dst.width);
      const sy = round1(goingDown ? src.y + src.height : src.y);
      const ey = round1(goingDown ? dst.y : dst.y + dst.height);
      const midY = Math.abs(ey - sy) >= 12
        ? round1((sy + ey) / 2 + parallelOffset * 0.4)
        : round1(goingDown ? Math.max(src.y + src.height, dst.y + dst.height) + 18 : Math.min(src.y, dst.y) - 18);
      return simplifyPolyline([
        { x: sx, y: sy },
        { x: sx, y: midY },
        { x: ex, y: midY },
        { x: ex, y: ey }
      ]);
    }

    const goingRight = dstCx >= srcCx;
    const sy = clampPort(srcCy, parallelOffset, src.y, src.y + src.height);
    const ey = clampPort(dstCy, parallelOffset, dst.y, dst.y + dst.height);
    const sx = round1(goingRight ? src.x + src.width : src.x);
    const ex = round1(goingRight ? dst.x : dst.x + dst.width);
    const midX = round1((sx + ex) / 2 + parallelOffset * 0.4);
    return simplifyPolyline([
      { x: sx, y: sy },
      { x: midX, y: sy },
      { x: midX, y: ey },
      { x: ex, y: ey }
    ]);
  }

  // straight / smooth: 外周クリップ端点（多重エッジ時は法線方向へ微小オフセット）
  const startPt = clipPointToNodeBoundary(src, srcShape, { x: dstCx, y: dstCy });
  const endPt = clipPointToNodeBoundary(dst, dstShape, { x: srcCx, y: srcCy });
  if (Math.abs(parallelOffset) > 0.1) {
    const dx = endPt.x - startPt.x;
    const dy = endPt.y - startPt.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = safePositiveDiv(-dy, len, 0);
    const ny = safePositiveDiv(dx, len, 0);
    return [
      startPt,
      { x: round1((startPt.x + endPt.x) / 2 + nx * parallelOffset), y: round1((startPt.y + endPt.y) / 2 + ny * parallelOffset) },
      endPt
    ];
  }
  return [startPt, endPt];
}

/**
 * 手動経由点列（waypoints）を通る経路点列を算出する（DD-MERMAID-103）。
 * waypoints が空の場合は従来の computeEdgePoints へ委譲する。
 */
export function computeEdgePointsWithWaypoints(
  src: BoxRect,
  srcShape: NodeShapeKind,
  dst: BoxRect,
  dstShape: NodeShapeKind,
  waypoints: Point[],
  curve: EdgeCurveKind,
  options: ComputeEdgePointsOptions = {}
): Point[] {
  if (!waypoints || waypoints.length === 0) {
    return computeEdgePoints(src, srcShape, dst, dstShape, curve, options);
  }
  const cleanWps = waypoints.map(p => ({ x: round1(p.x), y: round1(p.y) }));
  const firstWp = cleanWps[0];
  const lastWp = cleanWps[cleanWps.length - 1];

  if (curve === 'step') {
    const srcCx = src.x + src.width / 2;
    const srcCy = src.y + src.height / 2;
    const dstCx = dst.x + dst.width / 2;
    const dstCy = dst.y + dst.height / 2;

    const pts: Point[] = [];
    const startVertical = Boolean(options.forceVerticalEnds) || Math.abs(firstWp.y - srcCy) >= Math.abs(firstWp.x - srcCx);
    if (startVertical) {
      const sy = round1(firstWp.y >= srcCy ? src.y + src.height : src.y);
      const sx = clampPort(firstWp.x, 0, src.x, src.x + src.width);
      pts.push({ x: sx, y: sy });
      if (Math.abs(sx - firstWp.x) >= 0.5) {
        const elbowY = options.forceVerticalEnds
          ? round1(sy + (firstWp.y >= srcCy ? Math.max(12, (firstWp.y - sy) * 0.5) : Math.min(-12, (firstWp.y - sy) * 0.5)))
          : firstWp.y;
        pts.push({ x: sx, y: elbowY }, { x: firstWp.x, y: elbowY });
      }
      pts.push(firstWp);
    } else {
      const sx = round1(firstWp.x >= srcCx ? src.x + src.width : src.x);
      const sy = clampPort(firstWp.y, 0, src.y, src.y + src.height);
      pts.push({ x: sx, y: sy });
      if (Math.abs(sy - firstWp.y) >= 0.5) {
        pts.push({ x: firstWp.x, y: sy });
      }
      pts.push(firstWp);
    }

    for (let i = 1; i < cleanWps.length; i++) {
      const prev = cleanWps[i - 1];
      const curr = cleanWps[i];
      if (Math.abs(prev.x - curr.x) >= 0.5 && Math.abs(prev.y - curr.y) >= 0.5) {
        if (Math.abs(curr.x - prev.x) >= Math.abs(curr.y - prev.y)) {
          pts.push({ x: curr.x, y: prev.y });
        } else {
          pts.push({ x: prev.x, y: curr.y });
        }
      }
      pts.push(curr);
    }

    const endVertical = Boolean(options.forceVerticalEnds) || Math.abs(dstCy - lastWp.y) >= Math.abs(dstCx - lastWp.x);
    if (endVertical) {
      const ey = round1(lastWp.y <= dstCy ? dst.y : dst.y + dst.height);
      const ex = clampPort(lastWp.x, 0, dst.x, dst.x + dst.width);
      if (Math.abs(ex - lastWp.x) >= 0.5) {
        const elbowY = options.forceVerticalEnds
          ? round1(ey + (lastWp.y <= dstCy ? Math.min(-12, (lastWp.y - ey) * 0.5) : Math.max(12, (lastWp.y - ey) * 0.5)))
          : lastWp.y;
        pts.push({ x: lastWp.x, y: elbowY }, { x: ex, y: elbowY });
      }
      pts.push({ x: ex, y: ey });
    } else {
      const ex = round1(lastWp.x <= dstCx ? dst.x : dst.x + dst.width);
      const ey = clampPort(lastWp.y, 0, dst.y, dst.y + dst.height);
      if (Math.abs(ey - lastWp.y) >= 0.5) {
        pts.push({ x: lastWp.x, y: ey });
      }
      pts.push({ x: ex, y: ey });
    }

    return simplifyPolyline(pts);
  }

  const startPt = clipPointToNodeBoundary(src, srcShape, firstWp);
  const endPt = clipPointToNodeBoundary(dst, dstShape, lastWp);
  return simplifyPolyline([startPt, ...cleanWps, endPt]);
}

/**
 * 経路点列を SVG path の d 属性へ変換する。
 */
export function serializeEdgePath(points: Point[], curve: EdgeCurveKind): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M${round1(points[0].x)},${round1(points[0].y)}`;

  if (curve === 'smooth' && points.length === 2) {
    const [p0, p1] = points;
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    if (Math.abs(dy) >= Math.abs(dx)) {
      const cy1 = round1(p0.y + dy * 0.45);
      const cy2 = round1(p1.y - dy * 0.45);
      return `M${round1(p0.x)},${round1(p0.y)}C${round1(p0.x)},${cy1},${round1(p1.x)},${cy2},${round1(p1.x)},${round1(p1.y)}`;
    }
    const cx1 = round1(p0.x + dx * 0.45);
    const cx2 = round1(p1.x - dx * 0.45);
    return `M${round1(p0.x)},${round1(p0.y)}C${cx1},${round1(p0.y)},${cx2},${round1(p1.y)},${round1(p1.x)},${round1(p1.y)}`;
  }

  if (curve === 'smooth' && points.length === 3) {
    const [p0, p1, p2] = points;
    return `M${round1(p0.x)},${round1(p0.y)}Q${round1(p1.x)},${round1(p1.y)},${round1(p2.x)},${round1(p2.y)}`;
  }

  if (curve === 'smooth' && points.length >= 4) {
    // Catmull-Rom スプラインを 3 次ベジェへ変換して全経由点を滑らかに通過させる
    const segs: string[] = [`M${round1(points[0].x)},${round1(points[0].y)}`];
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[Math.max(0, i - 1)];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[Math.min(points.length - 1, i + 2)];
      const cp1x = round1(p1.x + (p2.x - p0.x) / 6);
      const cp1y = round1(p1.y + (p2.y - p0.y) / 6);
      const cp2x = round1(p2.x - (p3.x - p1.x) / 6);
      const cp2y = round1(p2.y - (p3.y - p1.y) / 6);
      segs.push(`C${cp1x},${cp1y},${cp2x},${cp2y},${round1(p2.x)},${round1(p2.y)}`);
    }
    return segs.join('');
  }

  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${round1(p.x)},${round1(p.y)}`).join('');
}

/**
 * 経路点列の中点（ratio = 0.5）を算出する（エッジラベル配置用）。
 */
export function pointAlongPath(points: Point[], ratio = 0.5): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  let total = 0;
  const lens: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const l = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    lens.push(l);
    total += l;
  }
  if (total < 0.001) return points[0];
  let rem = total * Math.max(0, Math.min(1, ratio));
  for (let i = 0; i < lens.length; i++) {
    if (rem <= lens[i] || i === lens.length - 1) {
      const r = safePositiveDiv(rem, lens[i], 0.5);
      return {
        x: round1(points[i].x + (points[i + 1].x - points[i].x) * r),
        y: round1(points[i].y + (points[i + 1].y - points[i].y) * r)
      };
    }
    rem -= lens[i];
  }
  return points[0];
}

/**
 * 子要素矩形群からクラスターの外接矩形を算出する。
 */
export function computeClusterBoundingRect(
  childRects: BoxRect[],
  padding: ClusterPadding,
  minWidth = 100,
  minHeight = 64
): BoxRect | null {
  if (childRects.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of childRects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  return {
    x: round1(minX - padding.left),
    y: round1(minY - padding.top),
    width: round1(Math.max(minWidth, (maxX - minX) + padding.left + padding.right)),
    height: round1(Math.max(minHeight, (maxY - minY) + padding.top + padding.bottom))
  };
}

/**
 * SVG path の d 属性から始点と終点の近似座標を抽出する（近接マッチング用）。
 */
export function extractPathEndpoints(d: string | null | undefined): { start: Point; end: Point } | null {
  if (!d) return null;
  const nums = d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi);
  if (!nums || nums.length < 4) return null;
  const sx = parseFloat(nums[0]);
  const sy = parseFloat(nums[1]);
  const ex = parseFloat(nums[nums.length - 2]);
  const ey = parseFloat(nums[nums.length - 1]);
  if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(ex) || !Number.isFinite(ey)) {
    return null;
  }
  return { start: { x: sx, y: sy }, end: { x: ex, y: ey } };
}
