/* ==========================================================================
   ELK.js 自動レイアウトアダプタ（ARC-STRUCTURIZR-004）
   記述順尊重（considerModelOrder）・複合グラフ（hierarchyHandling: INCLUDE_CHILDREN）
   で ViewLayout を生成し、すべての座標を絶対座標へ正規化する。
   ========================================================================== */
import ELK from 'elkjs/lib/elk.bundled.js';
import { safePositiveDiv } from '../../../utils/safe-math';
import type {
  AutoLayoutDirection,
  BoxRect,
  EdgeLayout,
  ElementShape,
  ElementStyle,
  Point,
  ResolvedBoundary,
  ResolvedNode,
  ResolvedView,
  StructurizrStyles,
  ViewLayout
} from '../types';
import {
  measureEdgeLabel,
  measureNodeBox,
  measureTextWidth
} from '../text-metrics';
import type { LayoutEngine } from './layout-engine';

const DIRECTION_MAP: Record<AutoLayoutDirection, string> = {
  tb: 'DOWN',
  bt: 'UP',
  lr: 'RIGHT',
  rl: 'LEFT'
};

interface ElkNodeInput {
  id: string;
  width?: number;
  height?: number;
  layoutOptions?: Record<string, string>;
  children?: ElkNodeInput[];
}

interface ElkEdgeInput {
  id: string;
  sources: string[];
  targets: string[];
  labels?: Array<{ text: string; width: number; height: number }>;
}

interface ElkGraphOutput {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  children?: ElkGraphOutput[];
  edges?: Array<{
    id: string;
    container?: string;
    sections?: Array<{
      startPoint: Point;
      endPoint: Point;
      bendPoints?: Point[];
    }>;
    labels?: Array<{
      x?: number;
      y?: number;
      width?: number;
      height?: number;
    }>;
  }>;
}

export function resolveMergedElementStyle(node: ResolvedNode, styles: StructurizrStyles): ElementStyle {
  const merged: ElementStyle = { tag: '' };
  for (const style of styles.elements) {
    if (node.element.tags.some(t => t.toLowerCase() === style.tag.toLowerCase())) {
      Object.assign(merged, style);
    }
  }
  return merged;
}

export function resolveElementShape(node: ResolvedNode, mergedStyle: ElementStyle): ElementShape {
  if (mergedStyle.shape) return mergedStyle.shape;
  if (node.element.kind === 'person') return 'Person';
  if (node.element.kind === 'component') return 'Component';
  return 'RoundedBox';
}

function buildCompoundTree(
  nodes: ResolvedNode[],
  boundaries: ResolvedBoundary[],
  styles: StructurizrStyles,
  rankSep: number,
  nodeSep: number,
  preserveNodeOrder = false
): ElkNodeInput[] {
  const boundaryMap = new Map<string, ElkNodeInput>();
  for (const b of boundaries) {
    // 境界ラベルは下端（または上端）に表示するため十分なパディングを確保する
    const isBottomLabeled = b.kind === 'scope' || b.kind === 'deploymentNode';
    const topPad = b.kind === 'deploymentNode' ? 28 : b.kind === 'scope' ? 28 : 34;
    const bottomPad = isBottomLabeled ? 46 : 24;
    const labelW = measureTextWidth(b.label, 12.5, true);
    const subW = b.sublabel ? measureTextWidth(b.sublabel, 10.5, false) : 0;
    const instExtraW = b.instances && b.instances !== '1' ? 44 : 0;
    const minW = Math.max(180, Math.ceil(Math.max(labelW + instExtraW, subW) + 36));
    boundaryMap.set(b.id, {
      id: b.id,
      layoutOptions: {
        'org.eclipse.elk.padding': `[top=${topPad},left=24,bottom=${bottomPad},right=24]`,
        'org.eclipse.elk.spacing.nodeNode': String(Math.max(24, Math.round(nodeSep * 0.75))),
        'org.eclipse.elk.layered.spacing.nodeNodeBetweenLayers': String(Math.max(36, Math.round(rankSep * 0.75))),
        'org.eclipse.elk.nodeSize.constraints': 'MINIMUM_SIZE',
        'org.eclipse.elk.nodeSize.minimum': `(${minW}, 96)`
      },
      children: []
    });
  }

  const rootChildren: ElkNodeInput[] = [];
  for (const b of boundaries) {
    const elkBoundary = boundaryMap.get(b.id)!;
    if (b.parentBoundaryId && boundaryMap.has(b.parentBoundaryId)) {
      boundaryMap.get(b.parentBoundaryId)!.children!.push(elkBoundary);
    } else {
      rootChildren.push(elkBoundary);
    }
  }

  const sortedNodes = preserveNodeOrder
    ? [...nodes]
    : [...nodes].sort((a, b) => a.element.sourceOrder - b.element.sourceOrder);
  for (const node of sortedNodes) {
    const style = resolveMergedElementStyle(node, styles);
    const shape = resolveElementShape(node, style);
    const measured = measureNodeBox(node, shape, style);
    const elkNode: ElkNodeInput = {
      id: node.element.id,
      width: measured.width,
      height: measured.height
    };
    if (node.boundaryId && boundaryMap.has(node.boundaryId)) {
      boundaryMap.get(node.boundaryId)!.children!.push(elkNode);
    } else {
      rootChildren.push(elkNode);
    }
  }

  return rootChildren;
}

function flattenNodeOffsets(
  node: ElkGraphOutput,
  offsetX: number,
  offsetY: number,
  outRects: Record<string, BoxRect>,
  outOffsets: Map<string, Point>,
  isRoot = false
): void {
  const absX = offsetX + (node.x || 0);
  const absY = offsetY + (node.y || 0);
  outOffsets.set(node.id, { x: absX, y: absY });
  if (!isRoot) {
    outRects[node.id] = {
      x: Math.round(absX),
      y: Math.round(absY),
      width: Math.round(node.width || 0),
      height: Math.round(node.height || 0)
    };
  }
  for (const child of node.children || []) {
    flattenNodeOffsets(child, absX, absY, outRects, outOffsets, false);
  }
}

function collectEdgesRecursive(
  node: ElkGraphOutput,
  offsets: Map<string, Point>,
  outEdges: Record<string, EdgeLayout>
): void {
  const selfOffset = offsets.get(node.id) || { x: 0, y: 0 };
  for (const edge of node.edges || []) {
    const base = edge.container && offsets.has(edge.container)
      ? offsets.get(edge.container)!
      : selfOffset;
    const points: Point[] = [];
    for (const section of edge.sections || []) {
      points.push({ x: Math.round(base.x + section.startPoint.x), y: Math.round(base.y + section.startPoint.y) });
      for (const bp of section.bendPoints || []) {
        points.push({ x: Math.round(base.x + bp.x), y: Math.round(base.y + bp.y) });
      }
      points.push({ x: Math.round(base.x + section.endPoint.x), y: Math.round(base.y + section.endPoint.y) });
    }
    const lbl = edge.labels?.[0];
    const labelPosition = lbl && typeof lbl.x === 'number' && typeof lbl.y === 'number'
      ? {
          x: Math.round(base.x + lbl.x + (lbl.width || 0) / 2),
          y: Math.round(base.y + lbl.y + (lbl.height || 0) / 2)
        }
      : undefined;
    outEdges[edge.id] = { points, labelPosition };
  }
  for (const child of node.children || []) {
    collectEdgesRecursive(child, offsets, outEdges);
  }
}

function polylineMidpoint(points: Point[]): Point | undefined {
  if (points.length === 0) return undefined;
  if (points.length === 1) return { ...points[0] };
  let total = 0;
  const segs: number[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    segs.push(len);
    total += len;
  }
  let target = total / 2;
  for (let i = 0; i < segs.length; i += 1) {
    if (target <= segs[i] || i === segs.length - 1) {
      const ratio = safePositiveDiv(target, segs[i], 0.5);
      return {
        x: Math.round(points[i].x + (points[i + 1].x - points[i].x) * ratio),
        y: Math.round(points[i].y + (points[i + 1].y - points[i].y) * ratio)
      };
    }
    target -= segs[i];
  }
  return { ...points[0] };
}

function resolveEdgeLabelCollisions(
  view: ResolvedView,
  nodeRects: Record<string, BoxRect>,
  edgeLayouts: Record<string, EdgeLayout>,
  bounds: { width: number; height: number }
): void {
  interface LabelBox {
    edgeId: string;
    idx: number;
    x: number;
    y: number;
    w: number;
    h: number;
  }

  const boxes: LabelBox[] = [];
  for (let i = 0; i < view.edges.length; i += 1) {
    const rel = view.edges[i];
    const measured = measureEdgeLabel(rel);
    const el = edgeLayouts[rel.id];
    if (!measured || !el) continue;
    const pos = el.labelPosition ?? polylineMidpoint(el.points);
    if (!pos) continue;
    boxes.push({
      edgeId: rel.id,
      idx: i,
      x: pos.x,
      y: pos.y,
      w: measured.width,
      h: measured.height
    });
  }

  if (boxes.length === 0) return;

  // リーフノード本体と境界ラベル帯を障害物として収集する
  const obstacles: BoxRect[] = [];
  for (const node of view.nodes) {
    const r = nodeRects[node.element.id];
    if (r) obstacles.push(r);
  }
  for (const b of view.boundaries) {
    const r = nodeRects[b.id];
    if (!r) continue;
    const isBottom = b.kind === 'scope' || b.kind === 'deploymentNode';
    obstacles.push(
      isBottom
        ? { x: r.x + 6, y: r.y + r.height - 38, width: Math.min(r.width - 12, 260), height: 34 }
        : { x: r.x + 6, y: r.y + 4, width: Math.min(r.width - 12, 240), height: 26 }
    );
  }

  const gap = 6;
  for (let iter = 0; iter < 12; iter += 1) {
    let moved = false;
    // 1. ラベル同士の重なり解消
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i];
        const b = boxes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDistX = (a.w + b.w) / 2 + gap;
        const minDistY = (a.h + b.h) / 2 + gap;
        if (Math.abs(dx) < minDistX && Math.abs(dy) < minDistY) {
          const pushX = minDistX - Math.abs(dx);
          const pushY = minDistY - Math.abs(dy);
          if (pushY <= pushX * 1.25) {
            const sign = dy === 0 ? (a.idx < b.idx ? 1 : -1) : (dy > 0 ? 1 : -1);
            const delta = Math.ceil(pushY / 2);
            a.y -= sign * delta;
            b.y += sign * delta;
          } else {
            const sign = dx === 0 ? (a.idx < b.idx ? 1 : -1) : (dx > 0 ? 1 : -1);
            const delta = Math.ceil(pushX / 2);
            a.x -= sign * delta;
            b.x += sign * delta;
          }
          moved = true;
        }
      }
    }
    // 2. ラベルとノード本体・境界ラベル帯との重なり解消
    for (const a of boxes) {
      for (const obs of obstacles) {
        const ocx = obs.x + obs.width / 2;
        const ocy = obs.y + obs.height / 2;
        const dx = a.x - ocx;
        const dy = a.y - ocy;
        const minDistX = (a.w + obs.width) / 2 + gap;
        const minDistY = (a.h + obs.height) / 2 + gap;
        if (Math.abs(dx) < minDistX && Math.abs(dy) < minDistY) {
          const pushX = minDistX - Math.abs(dx);
          const pushY = minDistY - Math.abs(dy);
          if (pushY <= pushX) {
            a.y += (dy >= 0 ? 1 : -1) * Math.ceil(pushY);
          } else {
            a.x += (dx >= 0 ? 1 : -1) * Math.ceil(pushX);
          }
          moved = true;
        }
      }
    }
    if (!moved) break;
  }

  for (const box of boxes) {
    const clampedX = Math.max(Math.ceil(box.w / 2) + 8, Math.round(box.x));
    const clampedY = Math.max(Math.ceil(box.h / 2) + 8, Math.round(box.y));
    edgeLayouts[box.edgeId].labelPosition = { x: clampedX, y: clampedY };
    bounds.width = Math.max(bounds.width, Math.ceil(clampedX + box.w / 2 + 16));
    bounds.height = Math.max(bounds.height, Math.ceil(clampedY + box.h / 2 + 16));
  }
}

export class ElkLayoutEngine implements LayoutEngine {
  private readonly elk = new ELK();

  async layout(view: ResolvedView, styles: StructurizrStyles): Promise<ViewLayout> {
    if (view.nodes.length === 0) {
      return { source: 'auto', width: 320, height: 140, nodes: {}, edges: {} };
    }

    const auto = view.spec.autoLayout ?? { direction: 'tb' };
    const direction = DIRECTION_MAP[auto.direction] || 'DOWN';
    // Structurizr の既定 rankSep(300)/nodeSep(300) を SVG のピクセル空間へ自然にスケーリングする
    let rankSep = auto.rankSeparation ? Math.max(40, Math.min(220, Math.round(auto.rankSeparation * 0.3))) : 72;
    const nodeSep = auto.nodeSeparation ? Math.max(28, Math.min(180, Math.round(auto.nodeSeparation * 0.25))) : 48;

    const edges: ElkEdgeInput[] = view.edges.map(rel => {
      const measured = measureEdgeLabel(rel);
      const labelText = [rel.stepOrder, rel.description || rel.technology || ''].filter(Boolean).join('. ');
      if (measured && !auto.rankSeparation) {
        const needed = direction === 'DOWN' || direction === 'UP'
          ? Math.min(124, measured.height + 34)
          : Math.min(96, Math.round(measured.width * 0.42) + 24);
        if (needed > rankSep) rankSep = needed;
      }
      return {
        id: rel.id,
        sources: [rel.sourceId],
        targets: [rel.destinationId],
        labels: measured ? [{ text: labelText, width: measured.width, height: measured.height }] : undefined
      };
    });

    const children = buildCompoundTree(
      view.nodes,
      view.boundaries,
      styles,
      rankSep,
      nodeSep,
      view.spec.kind === 'dynamic'
    );

    const graph = {
      id: 'root',
      layoutOptions: {
        'org.eclipse.elk.algorithm': 'layered',
        'org.eclipse.elk.direction': direction,
        'org.eclipse.elk.hierarchyHandling': 'INCLUDE_CHILDREN',
        'org.eclipse.elk.edgeRouting': 'ORTHOGONAL',
        'org.eclipse.elk.aspectRatio': '1.5',
        'org.eclipse.elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
        'org.eclipse.elk.layered.crossingMinimization.forceNodeModelOrder': 'false',
        'org.eclipse.elk.layered.crossingMinimization.greedySwitch.type': 'TWO_SIDED',
        'org.eclipse.elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
        'org.eclipse.elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
        'org.eclipse.elk.layered.thoroughness': '10',
        'org.eclipse.elk.spacing.nodeNode': String(nodeSep),
        'org.eclipse.elk.spacing.edgeNode': '28',
        'org.eclipse.elk.spacing.edgeEdge': '22',
        'org.eclipse.elk.spacing.edgeLabel': '10',
        'org.eclipse.elk.layered.spacing.nodeNodeBetweenLayers': String(rankSep),
        'org.eclipse.elk.layered.spacing.edgeNodeBetweenLayers': '28',
        'org.eclipse.elk.layered.spacing.edgeEdgeBetweenLayers': '22',
        'org.eclipse.elk.padding': '[top=28,left=28,bottom=28,right=28]'
      },
      children,
      edges
    };

    const result = (await this.elk.layout(graph as any)) as ElkGraphOutput;
    const nodeRects: Record<string, BoxRect> = {};
    const offsets = new Map<string, Point>();
    flattenNodeOffsets(result, 0, 0, nodeRects, offsets, true);

    const edgeLayouts: Record<string, EdgeLayout> = {};
    collectEdgesRecursive(result, offsets, edgeLayouts);

    const bounds = {
      width: Math.max(280, Math.ceil(result.width || 400)),
      height: Math.max(160, Math.ceil(result.height || 240))
    };
    resolveEdgeLabelCollisions(view, nodeRects, edgeLayouts, bounds);

    return {
      source: 'auto',
      width: bounds.width,
      height: bounds.height,
      nodes: nodeRects,
      edges: edgeLayouts
    };
  }
}
