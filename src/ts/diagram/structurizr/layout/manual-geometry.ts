/* ==========================================================================
   手動レイアウト幾何計算（workspace.json 再現・キャンバスドラッグ共通）
   （ARC-STRUCTURIZR-001, DD-STRUCTURIZR-022）
   ・リーフノード寸法計測と複合境界（scope / group / deploymentNode）外接矩形算出
   ・接続エッジ端点のノード外周クリップと折れ線（vertices）・ラベル衝突補正
   ========================================================================== */
import { safePositiveDiv } from '../../../utils/safe-math';
import type {
  BoxRect,
  EdgeLayout,
  Point,
  ResolvedBoundary,
  ResolvedView,
  StructurizrRelationship,
  StructurizrStyles,
  ViewLayout
} from '../types';
import { measureEdgeLabel, measureNodeBox, measureTextWidth } from '../text-metrics';
import { resolveElementShape, resolveMergedElementStyle } from './elk-layout';

export interface ManualEdgeInput {
  vertices?: Point[];
  position?: number;
  preservedPoints?: Point[];
  preservedLabelPosition?: Point;
}

export interface AssembleManualLayoutOptions {
  normalizeOrigin?: boolean;
  minDimensions?: { width: number; height: number };
  styles?: StructurizrStyles;
}

type EdgeRouting = 'Direct' | 'Orthogonal' | 'Curved';

const CANVAS_MIN_MARGIN = 24;
const CANVAS_PAD_END = 32;

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function resolveEdgeRouting(rel: StructurizrRelationship, styles?: StructurizrStyles): EdgeRouting {
  if (!styles) return 'Orthogonal';
  let routing: EdgeRouting | undefined;
  for (const style of styles.relationships) {
    if (rel.tags.some(t => t.toLowerCase() === style.tag.toLowerCase()) && style.routing) {
      routing = style.routing;
    }
  }
  return routing ?? 'Orthogonal';
}

function clampPortCoord(center: number, offset: number, min: number, max: number): number {
  const pad = Math.min(16, Math.max(0, (max - min) / 4));
  return round1(Math.max(min + pad, Math.min(max - pad, center + offset)));
}

function simplifyOrthogonalPolyline(raw: Point[]): Point[] {
  const dedup: Point[] = [];
  for (const p of raw) {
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
    if (!sameX && !sameY) {
      out.push(curr);
    }
  }
  out.push(dedup[dedup.length - 1]);
  return out;
}

function clipEndpointToRect(rect: BoxRect, target: Point, routing: EdgeRouting): Point {
  if (routing === 'Orthogonal') {
    const insideX = target.x >= rect.x && target.x <= rect.x + rect.width;
    const insideY = target.y >= rect.y && target.y <= rect.y + rect.height;
    if (insideX && !insideY) {
      return {
        x: round1(target.x),
        y: round1(target.y < rect.y ? rect.y : rect.y + rect.height)
      };
    }
    if (insideY && !insideX) {
      return {
        x: round1(target.x < rect.x ? rect.x : rect.x + rect.width),
        y: round1(target.y)
      };
    }
  }
  return clipSegmentToRectBorder(rect, target);
}

export function computeOrthogonalPoints(
  src: BoxRect,
  dst: BoxRect,
  preferHorizontal = false,
  parallelOffset = 0
): Point[] {
  const isSameRect = Math.abs(src.x - dst.x) < 0.1
    && Math.abs(src.y - dst.y) < 0.1
    && Math.abs(src.width - dst.width) < 0.1
    && Math.abs(src.height - dst.height) < 0.1;
  if (isSameRect) {
    const startY = clampPortCoord(src.y + src.height / 2, parallelOffset, src.y, src.y + src.height);
    const endX = clampPortCoord(src.x + src.width / 2, parallelOffset, src.x, src.x + src.width);
    const outX = round1(src.x + src.width + 28 + Math.abs(parallelOffset));
    const outY = round1(src.y - 24 - Math.abs(parallelOffset));
    return simplifyOrthogonalPolyline([
      { x: src.x + src.width, y: startY },
      { x: outX, y: startY },
      { x: outX, y: outY },
      { x: endX, y: outY },
      { x: endX, y: src.y }
    ]);
  }

  const gapRight = dst.x - (src.x + src.width);
  const gapLeft = src.x - (dst.x + dst.width);
  const horizGap = Math.max(gapRight, gapLeft);
  const gapDown = dst.y - (src.y + src.height);
  const gapUp = src.y - (dst.y + dst.height);
  const vertGap = Math.max(gapDown, gapUp);

  if (vertGap <= 0 && horizGap <= 0) {
    // 重なり時は 90 度 L 字で直交性を維持する
    const srcCx = src.x + src.width / 2;
    const srcCy = src.y + src.height / 2;
    const dstCx = dst.x + dst.width / 2;
    const dstCy = dst.y + dst.height / 2;
    if (Math.abs(dstCy - srcCy) >= Math.abs(dstCx - srcCx)) {
      const sx = clampPortCoord(srcCx, parallelOffset, src.x, src.x + src.width);
      const sy = dstCy >= srcCy ? src.y + src.height : src.y;
      const ex = dstCx >= srcCx ? dst.x : dst.x + dst.width;
      const ey = clampPortCoord(dstCy, parallelOffset, dst.y, dst.y + dst.height);
      return simplifyOrthogonalPolyline([
        { x: sx, y: sy },
        { x: sx, y: ey },
        { x: ex, y: ey }
      ]);
    }
    const sx = dstCx >= srcCx ? src.x + src.width : src.x;
    const sy = clampPortCoord(srcCy, parallelOffset, src.y, src.y + src.height);
    const ex = clampPortCoord(dstCx, parallelOffset, dst.x, dst.x + dst.width);
    const ey = dstCy >= srcCy ? dst.y : dst.y + dst.height;
    return simplifyOrthogonalPolyline([
      { x: sx, y: sy },
      { x: ex, y: sy },
      { x: ex, y: ey }
    ]);
  }

  let useVertical: boolean;
  if (vertGap >= 12 && horizGap < 12) {
    useVertical = true;
  } else if (horizGap >= 12 && vertGap < 12) {
    useVertical = false;
  } else if (vertGap >= 12 && horizGap >= 12) {
    useVertical = preferHorizontal ? (vertGap > horizGap * 2) : (vertGap >= horizGap * 0.5);
  } else if (vertGap > 0 && horizGap <= 0) {
    useVertical = true;
  } else if (horizGap > 0 && vertGap <= 0) {
    useVertical = false;
  } else {
    useVertical = preferHorizontal ? (vertGap > horizGap) : (vertGap >= horizGap);
  }

  if (useVertical) {
    const goingDown = gapDown >= gapUp;
    const sx = clampPortCoord(src.x + src.width / 2, parallelOffset, src.x, src.x + src.width);
    const ex = clampPortCoord(dst.x + dst.width / 2, parallelOffset, dst.x, dst.x + dst.width);
    const sy = goingDown ? src.y + src.height : src.y;
    const ey = goingDown ? dst.y : dst.y + dst.height;
    const maxShift = Math.max(0, (Math.abs(ey - sy) - 12) / 2);
    const midShift = Math.max(-maxShift, Math.min(maxShift, parallelOffset * 0.5));
    const midY = round1((sy + ey) / 2 + midShift);
    return simplifyOrthogonalPolyline([
      { x: sx, y: sy },
      { x: sx, y: midY },
      { x: ex, y: midY },
      { x: ex, y: ey }
    ]);
  }

  const goingRight = gapRight >= gapLeft;
  const sy = clampPortCoord(src.y + src.height / 2, parallelOffset, src.y, src.y + src.height);
  const ey = clampPortCoord(dst.y + dst.height / 2, parallelOffset, dst.y, dst.y + dst.height);
  const sx = goingRight ? src.x + src.width : src.x;
  const ex = goingRight ? dst.x : dst.x + dst.width;
  const maxShift = Math.max(0, (Math.abs(ex - sx) - 12) / 2);
  const midShift = Math.max(-maxShift, Math.min(maxShift, parallelOffset * 0.5));
  const midX = round1((sx + ex) / 2 + midShift);
  return simplifyOrthogonalPolyline([
    { x: sx, y: sy },
    { x: midX, y: sy },
    { x: midX, y: ey },
    { x: ex, y: ey }
  ]);
}

export function rectCenter(rect: BoxRect): Point {
  return {
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2
  };
}

export function clipSegmentToRectBorder(rect: BoxRect, target: Point): Point {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const dx = target.x - cx;
  const dy = target.y - cy;
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
    return { x: Math.round(cx * 10) / 10, y: Math.round(cy * 10) / 10 };
  }
  const hw = Math.max(1, rect.width / 2);
  const hh = Math.max(1, rect.height / 2);
  const scaleDenom = Math.max(
    safePositiveDiv(Math.abs(dx), hw, 0),
    safePositiveDiv(Math.abs(dy), hh, 0)
  );
  const t = safePositiveDiv(1, scaleDenom, 0);
  return {
    x: Math.round((cx + dx * t) * 10) / 10,
    y: Math.round((cy + dy * t) * 10) / 10
  };
}

export function pointAlongPolyline(points: Point[], percent = 50): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  const clamped = Math.max(0, Math.min(100, percent));
  let total = 0;
  const segs: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    segs.push(len);
    total += len;
  }
  if (total < 0.001) return points[0];
  let target = (total * clamped) / 100;
  for (let i = 0; i < segs.length; i++) {
    if (target <= segs[i] || i === segs.length - 1) {
      const ratio = safePositiveDiv(target, segs[i], 0.5);
      return {
        x: Math.round(points[i].x + (points[i + 1].x - points[i].x) * ratio),
        y: Math.round(points[i].y + (points[i + 1].y - points[i].y) * ratio)
      };
    }
    target -= segs[i];
  }
  return points[0];
}

export function measureViewLeafRects(
  view: ResolvedView,
  positions: Record<string, Point>,
  styles: StructurizrStyles
): Record<string, BoxRect> {
  const out: Record<string, BoxRect> = {};
  for (const node of view.nodes) {
    const pos = positions[node.element.id];
    if (!pos) continue;
    const style = resolveMergedElementStyle(node, styles);
    const shape = resolveElementShape(node, style);
    const measured = measureNodeBox(node, shape, style);
    out[node.element.id] = {
      x: Math.round(pos.x),
      y: Math.round(pos.y),
      width: measured.width,
      height: measured.height
    };
  }
  return out;
}

function computeSingleBoundaryRect(
  boundary: ResolvedBoundary,
  childRects: BoxRect[]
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
  const isBottomLabeled = boundary.kind === 'scope' || boundary.kind === 'deploymentNode';
  const topPad = boundary.kind === 'group' ? 34 : 28;
  const bottomPad = isBottomLabeled ? 46 : 24;
  const sidePad = 24;

  const labelW = measureTextWidth(boundary.label, 12.5, true);
  const subW = boundary.sublabel ? measureTextWidth(boundary.sublabel, 10.5, false) : 0;
  const instExtraW = boundary.instances && boundary.instances !== '1' ? 44 : 0;
  const minW = Math.max(180, Math.ceil(Math.max(labelW + instExtraW, subW) + 36));

  const rawW = (maxX - minX) + sidePad * 2;
  const width = Math.max(minW, Math.round(rawW));
  const height = Math.max(96, Math.round((maxY - minY) + topPad + bottomPad));
  return {
    x: Math.round(minX - sidePad),
    y: Math.round(minY - topPad),
    width,
    height
  };
}

export function computeBoundaryRects(
  view: ResolvedView,
  leafRects: Record<string, BoxRect>
): Record<string, BoxRect> {
  const boundaryRects: Record<string, BoxRect> = {};
  if (view.boundaries.length === 0) return boundaryRects;

  const depthOf = (b: ResolvedBoundary): number => {
    let depth = 0;
    let curr: ResolvedBoundary | undefined = b;
    const seen = new Set<string>();
    while (curr?.parentBoundaryId && !seen.has(curr.id)) {
      seen.add(curr.id);
      depth++;
      curr = view.boundaries.find(x => x.id === curr!.parentBoundaryId);
    }
    return depth;
  };

  const ordered = [...view.boundaries].sort((a, b) => depthOf(b) - depthOf(a));
  for (const b of ordered) {
    const childRects: BoxRect[] = [];
    for (const n of view.nodes) {
      if (n.boundaryId === b.id && leafRects[n.element.id]) {
        childRects.push(leafRects[n.element.id]);
      }
    }
    for (const cb of view.boundaries) {
      if (cb.parentBoundaryId === b.id && boundaryRects[cb.id]) {
        childRects.push(boundaryRects[cb.id]);
      }
    }
    const rect = computeSingleBoundaryRect(b, childRects);
    if (rect) boundaryRects[b.id] = rect;
  }
  return boundaryRects;
}

function offsetOverlappingManualLabels(
  rels: StructurizrRelationship[],
  edges: Record<string, EdgeLayout>
): void {
  const boxes: Array<{ edgeId: string; x: number; y: number; w: number; h: number }> = [];
  for (const rel of rels) {
    const layout = edges[rel.id];
    const measured = layout?.labelPosition ? measureEdgeLabel(rel) : null;
    if (!layout?.labelPosition || !measured) continue;
    boxes.push({
      edgeId: rel.id,
      x: layout.labelPosition.x,
      y: layout.labelPosition.y,
      w: measured.width + 8,
      h: measured.height + 6
    });
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlapX = (a.w + b.w) / 2 - Math.abs(a.x - b.x);
      const overlapY = (a.h + b.h) / 2 - Math.abs(a.y - b.y);
      if (overlapX > 0 && overlapY > 0) {
        const shift = Math.ceil(overlapY / 2) + 2;
        a.y -= shift;
        b.y += shift;
      }
    }
  }
  for (const box of boxes) {
    edges[box.edgeId].labelPosition = { x: Math.round(box.x), y: Math.round(box.y) };
  }
}

export function computeManualEdges(
  view: ResolvedView,
  allRects: Record<string, BoxRect>,
  edgeInputs: Record<string, ManualEdgeInput> = {},
  styles?: StructurizrStyles
): Record<string, EdgeLayout> {
  const edges: Record<string, EdgeLayout> = {};
  const dir = view.spec.autoLayout?.direction;
  const preferHorizontal = dir === 'lr' || dir === 'rl';

  // 同一ノードペア間の多重エッジを識別して直交レーンを分散する
  const pairGroups = new Map<string, string[]>();
  for (const rel of view.edges) {
    const input = edgeInputs[rel.id];
    if (input?.preservedPoints && input.preservedPoints.length >= 2) continue;
    if ((input?.vertices?.length ?? 0) > 0) continue;
    const key = rel.sourceId < rel.destinationId
      ? `${rel.sourceId}\0${rel.destinationId}`
      : `${rel.destinationId}\0${rel.sourceId}`;
    const list = pairGroups.get(key) || [];
    list.push(rel.id);
    pairGroups.set(key, list);
  }

  for (const rel of view.edges) {
    const src = allRects[rel.sourceId];
    const dst = allRects[rel.destinationId];
    if (!src || !dst) continue;
    const input = edgeInputs[rel.id];
    const pct = typeof input?.position === 'number' ? input.position : 50;

    if (input?.preservedPoints && input.preservedPoints.length >= 2) {
      const points = input.preservedPoints.map(p => ({ x: round1(p.x), y: round1(p.y) }));
      edges[rel.id] = {
        points,
        labelPosition: input.preservedLabelPosition
          ? { x: Math.round(input.preservedLabelPosition.x), y: Math.round(input.preservedLabelPosition.y) }
          : pointAlongPolyline(points, pct)
      };
      continue;
    }

    const routing = resolveEdgeRouting(rel, styles);
    const bends = (input?.vertices || []).map(v => ({
      x: round1(v.x),
      y: round1(v.y)
    }));

    let points: Point[];
    if (bends.length === 0 && routing === 'Orthogonal') {
      const key = rel.sourceId < rel.destinationId
        ? `${rel.sourceId}\0${rel.destinationId}`
        : `${rel.destinationId}\0${rel.sourceId}`;
      const group = pairGroups.get(key) || [rel.id];
      const idx = group.indexOf(rel.id);
      const parallelOffset = group.length > 1
        ? (idx - (group.length - 1) / 2) * 16
        : 0;
      points = computeOrthogonalPoints(src, dst, preferHorizontal, parallelOffset);
    } else {
      const firstTarget = bends.length > 0 ? bends[0] : rectCenter(dst);
      const lastTarget = bends.length > 0 ? bends[bends.length - 1] : rectCenter(src);
      const startPt = clipEndpointToRect(src, firstTarget, routing);
      const endPt = clipEndpointToRect(dst, lastTarget, routing);
      points = [startPt, ...bends, endPt];
    }

    edges[rel.id] = {
      points,
      labelPosition: pointAlongPolyline(points, pct)
    };
  }
  offsetOverlappingManualLabels(view.edges, edges);
  return edges;
}

function shiftAllCoordinates(
  nodes: Record<string, BoxRect>,
  edges: Record<string, EdgeLayout>,
  dx: number,
  dy: number
): void {
  if (dx === 0 && dy === 0) return;
  for (const rect of Object.values(nodes)) {
    rect.x = Math.round(rect.x + dx);
    rect.y = Math.round(rect.y + dy);
  }
  for (const edge of Object.values(edges)) {
    edge.points = edge.points.map(p => ({
      x: Math.round((p.x + dx) * 10) / 10,
      y: Math.round((p.y + dy) * 10) / 10
    }));
    if (edge.labelPosition) {
      edge.labelPosition = {
        x: Math.round(edge.labelPosition.x + dx),
        y: Math.round(edge.labelPosition.y + dy)
      };
    }
  }
}

export function assembleManualViewLayout(
  view: ResolvedView,
  leafRectsInput: Record<string, BoxRect>,
  edgeInputs: Record<string, ManualEdgeInput> = {},
  options: AssembleManualLayoutOptions = {}
): ViewLayout {
  const leafRects: Record<string, BoxRect> = {};
  for (const [id, r] of Object.entries(leafRectsInput)) {
    leafRects[id] = { ...r };
  }
  const boundaryRects = computeBoundaryRects(view, leafRects);
  const nodes: Record<string, BoxRect> = { ...boundaryRects, ...leafRects };
  const edges = computeManualEdges(view, nodes, edgeInputs, options.styles);

  let minX = Infinity;
  let minY = Infinity;
  for (const r of Object.values(nodes)) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
  }
  for (const e of Object.values(edges)) {
    for (const p of e.points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
    }
  }

  if (Number.isFinite(minX) && Number.isFinite(minY)) {
    const dx = options.normalizeOrigin
      ? (minX < CANVAS_MIN_MARGIN ? CANVAS_MIN_MARGIN - minX : 0)
      : (minX < 8 ? 8 - minX : 0);
    const dy = options.normalizeOrigin
      ? (minY < CANVAS_MIN_MARGIN ? CANVAS_MIN_MARGIN - minY : 0)
      : (minY < 8 ? 8 - minY : 0);
    shiftAllCoordinates(nodes, edges, dx, dy);
  }

  let maxRight = 240;
  let maxBottom = 140;
  for (const r of Object.values(nodes)) {
    maxRight = Math.max(maxRight, r.x + r.width + CANVAS_PAD_END);
    maxBottom = Math.max(maxBottom, r.y + r.height + CANVAS_PAD_END);
  }
  for (const e of Object.values(edges)) {
    for (const p of e.points) {
      maxRight = Math.max(maxRight, p.x + CANVAS_PAD_END);
      maxBottom = Math.max(maxBottom, p.y + CANVAS_PAD_END);
    }
  }
  if (options.minDimensions) {
    maxRight = Math.max(maxRight, options.minDimensions.width);
    maxBottom = Math.max(maxBottom, options.minDimensions.height);
  }

  return {
    source: 'manual',
    width: Math.ceil(maxRight),
    height: Math.ceil(maxBottom),
    nodes,
    edges
  };
}

function rectsEqual(a: BoxRect | undefined, b: BoxRect | undefined): boolean {
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/**
 * 指定リーフ要素を nextPos へ移動した新しい ViewLayout を算出する（DD-STRUCTURIZR-023）。
 * 両端矩形が変化しない既存エッジは端点・折れ点・ラベル位置をそのまま保持し、
 * 移動要素（または伸縮した親複合境界）に接続するエッジは routing 指定に従って再配線する。
 */
export function moveNodeInViewLayout(
  view: ResolvedView,
  baseLayout: ViewLayout,
  elementId: string,
  nextPos: Point,
  minDimensions?: { width: number; height: number },
  styles?: StructurizrStyles
): ViewLayout {
  const targetNode = view.nodes.find(n => n.element.id === elementId);
  if (!targetNode || !baseLayout.nodes[elementId]) {
    return baseLayout;
  }

  const minXBound = targetNode.boundaryId ? 48 : CANVAS_MIN_MARGIN;
  const minYBound = targetNode.boundaryId ? 60 : CANVAS_MIN_MARGIN;

  const leafRects: Record<string, BoxRect> = {};
  for (const node of view.nodes) {
    const cur = baseLayout.nodes[node.element.id];
    if (!cur) continue;
    if (node.element.id === elementId) {
      leafRects[node.element.id] = {
        x: Math.max(minXBound, Math.round(nextPos.x)),
        y: Math.max(minYBound, Math.round(nextPos.y)),
        width: cur.width,
        height: cur.height
      };
    } else {
      leafRects[node.element.id] = { ...cur };
    }
  }

  const nextBoundaryRects = computeBoundaryRects(view, leafRects);
  const nextAllRects: Record<string, BoxRect> = { ...nextBoundaryRects, ...leafRects };

  const edgeInputs: Record<string, ManualEdgeInput> = {};
  for (const rel of view.edges) {
    if (rel.sourceId === elementId || rel.destinationId === elementId) {
      continue;
    }
    const prevEdge = baseLayout.edges[rel.id];
    if (!prevEdge || prevEdge.points.length < 2) {
      continue;
    }
    const srcUnchanged = rectsEqual(baseLayout.nodes[rel.sourceId], nextAllRects[rel.sourceId]);
    const dstUnchanged = rectsEqual(baseLayout.nodes[rel.destinationId], nextAllRects[rel.destinationId]);
    if (srcUnchanged && dstUnchanged) {
      edgeInputs[rel.id] = {
        preservedPoints: prevEdge.points.map(p => ({ ...p })),
        preservedLabelPosition: prevEdge.labelPosition ? { ...prevEdge.labelPosition } : undefined
      };
    }
  }

  return assembleManualViewLayout(view, leafRects, edgeInputs, {
    normalizeOrigin: false,
    minDimensions: minDimensions ?? {
      width: baseLayout.width,
      height: baseLayout.height
    },
    styles
  });
}

