/* ==========================================================================
   Mermaid 手動レイアウト DOM コントローラ（ARC-MERMAID-008〜009, DD-MERMAID-102〜106）
   ・4 図種独立アダプタを通じて SVG DOM の初期幾何スナップショットを抽出
   ・外部 JSON / インラインコメントの部分適用、ノード＆クラスター見出しドラッグ
   ・背面カード⇔Expand モーダル双方向同期、編集時限定操作バー、二層保存・リセット
   ========================================================================== */
import { downloadBlob } from '../../utils/download';
import { escapeHtml } from '../../utils/escape';
import type { ClusterBoxRect } from '../core/contracts';
import type {
  BoxRect,
  EdgeCurveKind,
  LayoutClusterState,
  LayoutEdgeState,
  LayoutNodeState,
  LucivoDiagramLayoutV1,
  LucivoEdgeLayoutV1,
  MermaidDiagramAdapter,
  Point
} from '../layout-core/types';
import {
  computeClusterBoundingRect,
  computeEdgePointsWithWaypoints,
  extractPathEndpoints,
  parseSvgTranslate,
  pointAlongPath,
  rectFromCenter,
  replaceSvgTranslate,
  serializeEdgePath
} from '../layout-core/geometry';
import {
  deriveLucivoLayoutFileName,
  parseExternalLayoutBundle,
  parseExternalLayoutJson,
  parseInlineLayoutComment,
  serializeExternalLayoutBundle,
  upsertInlineLayoutComment
} from '../layout-core/persistence';
import { bindGenericCanvasDrag, clientPointToSvgPoint, type CanvasDragTarget } from '../layout-core/canvas-drag';
import { resolveMermaidEditableKind, type MermaidEditableKind } from './stamp';
import { flowchartAdapter } from './adapters/flowchart';
import { stateAdapter } from './adapters/state';
import { classAdapter } from './adapters/class';
import { erAdapter } from './adapters/er';

const ADAPTERS: Record<MermaidEditableKind, MermaidDiagramAdapter> = {
  flowchart: flowchartAdapter,
  state: stateAdapter,
  class: classAdapter,
  er: erAdapter
};

export interface MountMermaidLayoutOptions {
  frameEl: HTMLElement;
  viewportEl: HTMLElement;
  svgEl: SVGSVGElement;
  code: string;
  sessionKey: string;
  diagramIndex?: number;
  documentFileName?: string;
  curve?: EdgeCurveKind | null;
  diagramId?: string;
  layoutPath?: string;
  externalLayoutJson?: string;
  isVscode?: boolean;
  syncClusterDecorations?: (clusterEl: Element, rect: ClusterBoxRect) => void;
  onApplyInlineMarkdown?: (originalCode: string, nextCode: string) => Promise<boolean> | boolean;
  onSvgMutated?: (svgEl: SVGSVGElement, isManual: boolean) => void;
}

interface ParsedViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface SvgSceneGraph {
  svgEl: SVGSVGElement;
  adapter: MermaidDiagramAdapter;
  initialViewBox: ParsedViewBox;
  nodes: Map<string, LayoutNodeState>;
  clusters: Map<string, LayoutClusterState>;
  edges: LayoutEdgeState[];
}

function isEn(): boolean {
  return typeof document !== 'undefined' && document.documentElement.lang === 'en';
}

function uiText(ja: string, en: string): string {
  return isEn() ? en : ja;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function parseViewBox(svgEl: SVGSVGElement): ParsedViewBox {
  const raw = (svgEl.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  if (raw.length === 4 && raw.every(Number.isFinite)) {
    return { x: raw[0], y: raw[1], width: raw[2], height: raw[3] };
  }
  const vb = svgEl.viewBox?.baseVal;
  if (vb && vb.width > 0 && vb.height > 0) {
    return { x: vb.x, y: vb.y, width: vb.width, height: vb.height };
  }
  return { x: 0, y: 0, width: 600, height: 400 };
}

function ancestorTranslateOffset(el: Element, stopAt: Element): Point {
  let x = 0;
  let y = 0;
  let curr = el.parentElement;
  while (curr && curr !== stopAt) {
    const tr = parseSvgTranslate(curr.getAttribute('transform'));
    x += tr.x;
    y += tr.y;
    curr = curr.parentElement;
  }
  return { x, y };
}

function measureLocalShapeBox(nodeEl: SVGGElement): { width: number; height: number; cxOffset: number; cyOffset: number } {
  try {
    const b = nodeEl.getBBox();
    if (b && b.width > 1 && b.height > 1) {
      return {
        width: b.width,
        height: b.height,
        cxOffset: b.x + b.width / 2,
        cyOffset: b.y + b.height / 2
      };
    }
  } catch {
    // 非接続 DOM 時は属性からフォールバック計測
  }
  const rect = nodeEl.querySelector(':scope > rect');
  if (rect) {
    const x = parseFloat(rect.getAttribute('x') || '0');
    const y = parseFloat(rect.getAttribute('y') || '0');
    const w = parseFloat(rect.getAttribute('width') || '100');
    const h = parseFloat(rect.getAttribute('height') || '44');
    return { width: w, height: h, cxOffset: x + w / 2, cyOffset: y + h / 2 };
  }
  const circle = nodeEl.querySelector(':scope > circle');
  if (circle) {
    const r = parseFloat(circle.getAttribute('r') || '16');
    const cx = parseFloat(circle.getAttribute('cx') || '0');
    const cy = parseFloat(circle.getAttribute('cy') || '0');
    return { width: r * 2, height: r * 2, cxOffset: cx, cyOffset: cy };
  }
  return { width: 100, height: 44, cxOffset: 0, cyOffset: 0 };
}

function readClusterRect(clusterEl: Element, parentOff: Point): ClusterBoxRect | null {
  const ownTr = parseSvgTranslate(clusterEl.getAttribute('transform'));
  const outer = clusterEl.querySelector(':scope > rect.outer')
    || clusterEl.querySelector(':scope > rect:not(.deco-inner-frame):not(.vs-cluster-pill-bg)');
  if (!outer) return null;
  const x = parseFloat(outer.getAttribute('x') || '0');
  const y = parseFloat(outer.getAttribute('y') || '0');
  const width = parseFloat(outer.getAttribute('width') || '0');
  const height = parseFloat(outer.getAttribute('height') || '0');
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  return {
    x: x + ownTr.x + parentOff.x,
    y: y + ownTr.y + parentOff.y,
    width,
    height
  };
}

function nearestEntityId(
  pt: Point,
  nodes: Map<string, LayoutNodeState>,
  clusters: Map<string, LayoutClusterState>
): string | null {
  let bestId: string | null = null;
  let bestDist = 32;
  for (const n of nodes.values()) {
    const r = rectFromCenter(n.cx, n.cy, n.width, n.height);
    const dx = Math.max(r.x - pt.x, 0, pt.x - (r.x + r.width));
    const dy = Math.max(r.y - pt.y, 0, pt.y - (r.y + r.height));
    const d = Math.hypot(dx, dy);
    if (d < bestDist) {
      bestDist = d;
      bestId = n.id;
    }
  }
  if (bestId) return bestId;
  for (const c of clusters.values()) {
    const r = c.rect;
    const dx = Math.max(r.x - pt.x, 0, pt.x - (r.x + r.width));
    const dy = Math.max(r.y - pt.y, 0, pt.y - (r.y + r.height));
    const d = Math.hypot(dx, dy);
    if (d < bestDist) {
      bestDist = d;
      bestId = c.id;
    }
  }
  return bestId;
}

function buildSceneGraph(svgEl: SVGSVGElement, adapter: MermaidDiagramAdapter): SvgSceneGraph {
  const initialViewBox = parseViewBox(svgEl);
  const nodes = new Map<string, LayoutNodeState>();
  const clusters = new Map<string, LayoutClusterState>();

  svgEl.querySelectorAll<SVGGElement>('g.node[data-lucivo-node-id]').forEach(el => {
    const id = el.getAttribute('data-lucivo-node-id') || '';
    if (!id) return;
    const parentOff = ancestorTranslateOffset(el, svgEl);
    const ownTr = parseSvgTranslate(el.getAttribute('transform'));
    const box = measureLocalShapeBox(el);
    const cx = parentOff.x + ownTr.x + box.cxOffset;
    const cy = parentOff.y + ownTr.y + box.cyOffset;
    nodes.set(id, {
      id,
      el,
      shape: adapter.detectNodeShape(el),
      cx,
      cy,
      initialCx: cx,
      initialCy: cy,
      parentOffsetX: parentOff.x,
      parentOffsetY: parentOff.y,
      width: box.width,
      height: box.height,
      localCenterOffsetX: box.cxOffset,
      localCenterOffsetY: box.cyOffset,
      clusterIds: [],
      moved: false
    });
  });

  if (adapter.supportsClusters) {
    svgEl.querySelectorAll<SVGGElement>('g[data-lucivo-cluster-id]').forEach(el => {
      const id = el.getAttribute('data-lucivo-cluster-id') || '';
      if (!id) return;
      const parentOff = ancestorTranslateOffset(el, svgEl);
      const rect = readClusterRect(el, parentOff);
      if (!rect) return;
      clusters.set(id, {
        id,
        el,
        parentOffsetX: parentOff.x + parseSvgTranslate(el.getAttribute('transform')).x,
        parentOffsetY: parentOff.y + parseSvgTranslate(el.getAttribute('transform')).y,
        initialRect: { ...rect },
        rect: { ...rect },
        childNodeIds: [],
        childClusterIds: []
      });
    });

    // 所属判定（DOM 子孫関係または初期矩形内包含）
    for (const c of clusters.values()) {
      for (const n of nodes.values()) {
        const insideDom = c.el.contains(n.el);
        const insideRect = n.cx >= c.initialRect.x && n.cx <= c.initialRect.x + c.initialRect.width
          && n.cy >= c.initialRect.y && n.cy <= c.initialRect.y + c.initialRect.height;
        if (insideDom || insideRect) {
          c.childNodeIds.push(n.id);
          n.clusterIds.push(c.id);
        }
      }
      for (const other of clusters.values()) {
        if (other.id === c.id) continue;
        const areaC = c.initialRect.width * c.initialRect.height;
        const areaO = other.initialRect.width * other.initialRect.height;
        if (areaO >= areaC) continue;
        const ox = other.initialRect.x + other.initialRect.width / 2;
        const oy = other.initialRect.y + other.initialRect.height / 2;
        if (
          c.el.contains(other.el)
          || (ox >= c.initialRect.x && ox <= c.initialRect.x + c.initialRect.width
            && oy >= c.initialRect.y && oy <= c.initialRect.y + c.initialRect.height)
        ) {
          c.childClusterIds.push(other.id);
        }
      }
    }
  }

  const labelEls = Array.from(svgEl.querySelectorAll<SVGGElement>('g.edgeLabel'));
  const edges: LayoutEdgeState[] = [];
  svgEl.querySelectorAll<SVGPathElement>(adapter.edgeSelector).forEach((pathEl, idx) => {
    const key = pathEl.getAttribute('data-lucivo-edge-key') || `edge-${idx}`;
    const initialD = pathEl.getAttribute('d') || '';
    const parentOff = ancestorTranslateOffset(pathEl, svgEl);
    let srcId = pathEl.getAttribute('data-lucivo-edge-src');
    let dstId = pathEl.getAttribute('data-lucivo-edge-dst');
    if (srcId && !nodes.has(srcId) && !clusters.has(srcId)) srcId = null;
    if (dstId && !nodes.has(dstId) && !clusters.has(dstId)) dstId = null;

    if (!srcId || !dstId) {
      const ends = extractPathEndpoints(initialD);
      if (ends) {
        const rootStart = { x: ends.start.x + parentOff.x, y: ends.start.y + parentOff.y };
        const rootEnd = { x: ends.end.x + parentOff.x, y: ends.end.y + parentOff.y };
        if (!srcId) srcId = nearestEntityId(rootStart, nodes, clusters);
        if (!dstId) dstId = nearestEntityId(rootEnd, nodes, clusters);
      }
    }

    const labelEl = labelEls[idx] || null;
    edges.push({
      key,
      index: idx,
      pathEl,
      labelEl,
      srcId,
      dstId,
      initialD,
      initialLabelTransform: labelEl ? labelEl.getAttribute('transform') : null,
      hasTextLabel: Boolean(labelEl && (labelEl.textContent || '').trim().length > 0),
      hasMarkerStart: Boolean(pathEl.getAttribute('marker-start')),
      hasMarkerEnd: Boolean(pathEl.getAttribute('marker-end'))
    });
  });

  return { svgEl, adapter, initialViewBox, nodes, clusters, edges };
}

function defaultSyncClusterDecorations(clusterEl: Element, rect: ClusterBoxRect): void {
  const outer = clusterEl.querySelector(':scope > rect.outer')
    || clusterEl.querySelector(':scope > rect:not(.deco-inner-frame):not(.vs-cluster-pill-bg)');
  if (outer) {
    outer.setAttribute('x', String(rect.x));
    outer.setAttribute('y', String(rect.y));
    outer.setAttribute('width', String(rect.width));
    outer.setAttribute('height', String(rect.height));
  }
  const decoInner = clusterEl.querySelector(':scope > rect.deco-inner-frame');
  if (decoInner && rect.width > 16 && rect.height > 16) {
    decoInner.setAttribute('x', String(rect.x + 4));
    decoInner.setAttribute('y', String(rect.y + 4));
    decoInner.setAttribute('width', String(rect.width - 8));
    decoInner.setAttribute('height', String(rect.height - 8));
  }
  const stateInner = clusterEl.querySelector(':scope > rect.inner');
  if (stateInner) {
    const titleBand = 28;
    stateInner.setAttribute('x', String(rect.x));
    stateInner.setAttribute('y', String(rect.y + titleBand));
    stateInner.setAttribute('width', String(rect.width));
    stateInner.setAttribute('height', String(Math.max(24, rect.height - titleBand)));
  }
  const labelGroup = clusterEl.querySelector(':scope > .cluster-label');
  if (labelGroup) {
    const fo = labelGroup.querySelector('foreignObject');
    const foH = fo ? parseFloat(fo.getAttribute('height') || '20') : 20;
    if (clusterEl.classList.contains('statediagram-cluster')) {
      const foW = fo ? parseFloat(fo.getAttribute('width') || '60') : 60;
      labelGroup.setAttribute('transform', `translate(${rect.x + (rect.width - foW) / 2}, ${rect.y + 4})`);
    } else {
      const hasPill = Boolean(labelGroup.querySelector('rect'));
      const labelY = hasPill ? rect.y - foH / 2 - 1 : rect.y + 8;
      labelGroup.setAttribute('transform', `translate(${rect.x + 14}, ${labelY})`);
    }
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function ensureOverlayGroup(svgEl: SVGSVGElement, className: string, beforeNodes: boolean): SVGGElement {
  let g = svgEl.querySelector(`:scope > g.${className}`) as SVGGElement | null;
  if (g) return g;
  g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('class', className);
  if (beforeNodes) {
    const nodesLayer = svgEl.querySelector('g.nodes');
    if (nodesLayer && nodesLayer.parentNode === svgEl) {
      svgEl.insertBefore(g, nodesLayer);
      return g;
    }
  }
  svgEl.appendChild(g);
  return g;
}

function syncEdgeHitPaths(scene: SvgSceneGraph): void {
  if (scene.edges.length === 0) return;
  const hitLayer = ensureOverlayGroup(scene.svgEl, 'lucivo-edge-hits', true);
  hitLayer.innerHTML = '';
  for (const edge of scene.edges) {
    const d = edge.pathEl.getAttribute('d') || '';
    if (!d) continue;
    const hit = document.createElementNS(SVG_NS, 'path');
    hit.setAttribute('class', 'lucivo-edge-hit');
    hit.setAttribute('data-lucivo-edge-hit', edge.key);
    hit.setAttribute('d', d);
    const off = ancestorTranslateOffset(edge.pathEl, scene.svgEl);
    if (Math.abs(off.x) > 0.01 || Math.abs(off.y) > 0.01) {
      hit.setAttribute('transform', `translate(${round1(off.x)}, ${round1(off.y)})`);
    }
    hitLayer.appendChild(hit);
  }
}

function renderEdgeHandles(
  scene: SvgSceneGraph,
  selectedEdgeKey: string | null,
  edgeWaypoints: Record<string, Point[]>
): void {
  const existing = scene.svgEl.querySelector(':scope > g.lucivo-edge-handles') as SVGGElement | null;
  const wps = selectedEdgeKey ? edgeWaypoints[selectedEdgeKey] : undefined;
  if (!selectedEdgeKey || !wps || wps.length === 0) {
    if (existing) existing.innerHTML = '';
    return;
  }
  const layer = existing || ensureOverlayGroup(scene.svgEl, 'lucivo-edge-handles', false);
  layer.innerHTML = '';
  wps.forEach((pt, idx) => {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('class', 'lucivo-edge-handle');
    circle.setAttribute('data-lucivo-edge-handle', selectedEdgeKey);
    circle.setAttribute('data-lucivo-wp-index', String(idx));
    circle.setAttribute('cx', String(round1(pt.x)));
    circle.setAttribute('cy', String(round1(pt.y)));
    circle.setAttribute('r', '6');
    layer.appendChild(circle);
  });
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

function insertWaypointAtNearestSegment(
  srcPt: Point,
  dstPt: Point,
  current: Point[],
  newPt: Point
): { next: Point[]; index: number } {
  const cleanPt = { x: round1(newPt.x), y: round1(newPt.y) };
  if (current.length === 0) {
    return { next: [cleanPt], index: 0 };
  }
  const poly = [srcPt, ...current, dstPt];
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < poly.length - 1; i++) {
    const d = distToSegment(cleanPt, poly[i], poly[i + 1]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  const next = current.slice();
  next.splice(bestIdx, 0, cleanPt);
  return { next, index: bestIdx };
}

function cloneEdgeWaypoints(map: Record<string, Point[]>): Record<string, Point[]> {
  const out: Record<string, Point[]> = {};
  for (const [k, list] of Object.entries(map)) {
    if (list && list.length > 0) {
      out[k] = list.map(p => ({ x: round1(p.x), y: round1(p.y) }));
    }
  }
  return out;
}

function applyPositionsToScene(
  scene: SvgSceneGraph,
  positions: Record<string, Point>,
  edgeWaypoints: Record<string, Point[]>,
  curve: EdgeCurveKind,
  syncCluster: (clusterEl: Element, rect: ClusterBoxRect) => void,
  isManual: boolean
): void {
  const movedIds = new Set<string>();

  for (const node of scene.nodes.values()) {
    const target = positions[node.id];
    const nextCx = target ? round1(target.x) : node.initialCx;
    const nextCy = target ? round1(target.y) : node.initialCy;
    node.cx = nextCx;
    node.cy = nextCy;
    node.moved = Math.hypot(nextCx - node.initialCx, nextCy - node.initialCy) >= 0.5;
    if (node.moved) movedIds.add(node.id);

    const localX = nextCx - node.parentOffsetX - node.localCenterOffsetX;
    const localY = nextCy - node.parentOffsetY - node.localCenterOffsetY;
    node.el.setAttribute('transform', replaceSvgTranslate(node.el.getAttribute('transform'), localX, localY));
  }

  // クラスター外接矩形を内側から外側へ再計算
  const clusterOrder = Array.from(scene.clusters.values()).sort(
    (a, b) => (a.initialRect.width * a.initialRect.height) - (b.initialRect.width * b.initialRect.height)
  );
  const changedClusters = new Set<string>();
  for (const c of clusterOrder) {
    const hasMovedChild = c.childNodeIds.some(nid => movedIds.has(nid))
      || c.childClusterIds.some(cid => changedClusters.has(cid));
    if (!hasMovedChild) {
      c.rect = { ...c.initialRect };
    } else {
      const childRects: BoxRect[] = [];
      for (const nid of c.childNodeIds) {
        const n = scene.nodes.get(nid);
        if (n) childRects.push(rectFromCenter(n.cx, n.cy, n.width, n.height));
      }
      for (const cid of c.childClusterIds) {
        const sub = scene.clusters.get(cid);
        if (sub) childRects.push(sub.rect);
      }
      const nextRect = computeClusterBoundingRect(childRects, scene.adapter.clusterPadding);
      if (nextRect) {
        c.rect = nextRect;
        changedClusters.add(c.id);
      }
    }
    const localRect: ClusterBoxRect = {
      x: round1(c.rect.x - c.parentOffsetX),
      y: round1(c.rect.y - c.parentOffsetY),
      width: round1(c.rect.width),
      height: round1(c.rect.height)
    };
    syncCluster(c.el, localRect);
  }

  // 同一ペア間の多重エッジを数えてレーン分散
  const pairGroups = new Map<string, number[]>();
  for (const edge of scene.edges) {
    if (!edge.srcId || !edge.dstId) continue;
    const pairKey = edge.srcId < edge.dstId ? `${edge.srcId}\0${edge.dstId}` : `${edge.dstId}\0${edge.srcId}`;
    const list = pairGroups.get(pairKey) || [];
    list.push(edge.index);
    pairGroups.set(pairKey, list);
  }

  const getEntityRectAndShape = (id: string | null) => {
    if (!id) return null;
    const n = scene.nodes.get(id);
    if (n) return { rect: rectFromCenter(n.cx, n.cy, n.width, n.height), shape: n.shape };
    const c = scene.clusters.get(id);
    if (c) return { rect: c.rect, shape: 'rect' as const };
    return null;
  };

  const forceVerticalEnds = scene.adapter.shouldForceVerticalEnds(curve);
  for (const edge of scene.edges) {
    const wps = edgeWaypoints[edge.key] || [];
    const hasWaypoints = wps.length > 0;
    const touched = hasWaypoints || Boolean(
      (edge.srcId && (movedIds.has(edge.srcId) || changedClusters.has(edge.srcId)))
      || (edge.dstId && (movedIds.has(edge.dstId) || changedClusters.has(edge.dstId)))
    );
    if (!touched) {
      edge.pathEl.setAttribute('d', edge.initialD);
      if (edge.labelEl && edge.initialLabelTransform !== null) {
        edge.labelEl.setAttribute('transform', edge.initialLabelTransform);
      }
      continue;
    }

    const src = getEntityRectAndShape(edge.srcId);
    const dst = getEntityRectAndShape(edge.dstId);
    if (!src || !dst) continue;

    const pairKey = edge.srcId! < edge.dstId! ? `${edge.srcId}\0${edge.dstId}` : `${edge.dstId}\0${edge.srcId}`;
    const group = pairGroups.get(pairKey) || [edge.index];
    const orderInGroup = group.indexOf(edge.index);
    const parallelOffset = group.length > 1 ? (orderInGroup - (group.length - 1) / 2) * 14 : 0;

    const ptsRoot = computeEdgePointsWithWaypoints(src.rect, src.shape, dst.rect, dst.shape, wps, curve, {
      forceVerticalEnds,
      parallelOffset
    });
    const pathParentOff = ancestorTranslateOffset(edge.pathEl, scene.svgEl);
    const ptsLocal = ptsRoot.map(p => ({ x: p.x - pathParentOff.x, y: p.y - pathParentOff.y }));
    edge.pathEl.setAttribute('d', serializeEdgePath(ptsLocal, curve));

    if (edge.labelEl && edge.hasTextLabel) {
      const mid = pointAlongPath(ptsRoot, 0.5);
      const labelParentOff = ancestorTranslateOffset(edge.labelEl, scene.svgEl);
      edge.labelEl.setAttribute('transform', `translate(${round1(mid.x - labelParentOff.x)}, ${round1(mid.y - labelParentOff.y)})`);
    }
  }

  // viewBox 更新（自動配置復帰時は初期 viewBox をそのまま復元し、手動配置時のみ拡張する）
  if (!isManual) {
    scene.svgEl.setAttribute(
      'viewBox',
      `${round1(scene.initialViewBox.x)} ${round1(scene.initialViewBox.y)} ${round1(scene.initialViewBox.width)} ${round1(scene.initialViewBox.height)}`
    );
  } else {
    let minX = scene.initialViewBox.x;
    let minY = scene.initialViewBox.y;
    let maxX = scene.initialViewBox.x + scene.initialViewBox.width;
    let maxY = scene.initialViewBox.y + scene.initialViewBox.height;
    const pad = 20;
    for (const n of scene.nodes.values()) {
      minX = Math.min(minX, n.cx - n.width / 2 - pad);
      minY = Math.min(minY, n.cy - n.height / 2 - pad);
      maxX = Math.max(maxX, n.cx + n.width / 2 + pad);
      maxY = Math.max(maxY, n.cy + n.height / 2 + pad);
    }
    for (const c of scene.clusters.values()) {
      minX = Math.min(minX, c.rect.x - pad);
      minY = Math.min(minY, c.rect.y - pad);
      maxX = Math.max(maxX, c.rect.x + c.rect.width + pad);
      maxY = Math.max(maxY, c.rect.y + c.rect.height + pad);
    }
    for (const wps of Object.values(edgeWaypoints)) {
      for (const pt of wps) {
        minX = Math.min(minX, pt.x - pad);
        minY = Math.min(minY, pt.y - pad);
        maxX = Math.max(maxX, pt.x + pad);
        maxY = Math.max(maxY, pt.y + pad);
      }
    }
    scene.svgEl.setAttribute(
      'viewBox',
      `${round1(minX)} ${round1(minY)} ${round1(maxX - minX)} ${round1(maxY - minY)}`
    );
  }
  syncEdgeHitPaths(scene);
  scene.svgEl.setAttribute('data-lucivo-layout-source', isManual ? 'manual' : 'auto');
  scene.svgEl.classList.add('lucivo-mermaid-editable');
}

const sessionEditsByKey = new Map<string, LucivoDiagramLayoutV1>();
const docLayoutsByTargetFile = new Map<string, Map<string, LucivoDiagramLayoutV1>>();
const controllersByFrame = new WeakMap<HTMLElement, MermaidLayoutController>();

export function clearMermaidLayoutSessionEdits(): void {
  sessionEditsByKey.clear();
  docLayoutsByTargetFile.clear();
}

function getTargetBundleMap(targetFileName: string): Map<string, LucivoDiagramLayoutV1> {
  let map = docLayoutsByTargetFile.get(targetFileName);
  if (!map) {
    map = new Map<string, LucivoDiagramLayoutV1>();
    docLayoutsByTargetFile.set(targetFileName, map);
  }
  return map;
}

export class MermaidLayoutController {
  readonly frameEl: HTMLElement;
  readonly viewportEl: HTMLElement;
  readonly kind: MermaidEditableKind;
  private readonly adapter: MermaidDiagramAdapter;
  private readonly code: string;
  private readonly sessionKey: string;
  private readonly curve: EdgeCurveKind;
  private readonly diagramId?: string;
  private readonly bundleKey: string;
  private readonly layoutPath?: string;
  private readonly targetFileName: string;
  private readonly isVscode: boolean;
  private readonly syncCluster: (clusterEl: Element, rect: ClusterBoxRect) => void;
  private readonly onApplyInlineMarkdown?: (originalCode: string, nextCode: string) => Promise<boolean> | boolean;
  private readonly onSvgMutated?: (svgEl: SVGSVGElement, isManual: boolean) => void;
  private readonly barEl: HTMLElement;
  private readonly cardScene: SvgSceneGraph;
  private modalScene: SvgSceneGraph | null = null;
  private modalBarHost: HTMLElement | null = null;
  private currentPositions: Record<string, Point> = {};
  private currentEdgeWaypoints: Record<string, Point[]> = {};
  private selectedEdgeKey: string | null = null;
  private hasManualLayout = false;

  constructor(options: MountMermaidLayoutOptions, kind: MermaidEditableKind) {
    this.frameEl = options.frameEl;
    this.viewportEl = options.viewportEl;
    this.kind = kind;
    this.adapter = ADAPTERS[kind];
    this.code = options.code;
    this.sessionKey = options.sessionKey;
    this.curve = options.curve || this.adapter.defaultCurve;
    this.diagramId = options.diagramId;
    const idx = Number.isInteger(options.diagramIndex) ? options.diagramIndex! : 0;
    this.bundleKey = (options.diagramId && options.diagramId.trim()) ? options.diagramId.trim() : `diagram-${idx}`;
    this.layoutPath = options.layoutPath;
    const defaultFileName = deriveLucivoLayoutFileName(options.documentFileName);
    this.targetFileName = this.layoutPath
      ? (this.layoutPath.split(/[\\/]/).pop() || defaultFileName)
      : defaultFileName;
    this.isVscode = Boolean(options.isVscode);
    this.syncCluster = options.syncClusterDecorations || defaultSyncClusterDecorations;
    this.onApplyInlineMarkdown = options.onApplyInlineMarkdown;
    this.onSvgMutated = options.onSvgMutated;

    this.cardScene = buildSceneGraph(options.svgEl, this.adapter);
    this.barEl = this.ensureBarElement();

    // 既存外部バンドル JSON の他図エントリを保持（一部図のみの再保存時に他図を消さない）
    const targetBundle = getTargetBundleMap(this.targetFileName);
    const loadedBundle = parseExternalLayoutBundle(options.externalLayoutJson);
    for (const [k, v] of Object.entries(loadedBundle)) {
      if (!targetBundle.has(k)) {
        targetBundle.set(k, v);
      }
    }

    // 優先度: セッション編集 ＞ 外部 JSON（明示 layout= または同名 <base>.lucivo-layout.json） ＞ インラインコメント ＞ 自動配置
    const sessionLayout = sessionEditsByKey.get(this.sessionKey);
    const externalLayout = parseExternalLayoutJson(options.externalLayoutJson, this.bundleKey);
    const inlineLayout = parseInlineLayoutComment(this.code);
    const initial = sessionLayout || externalLayout || inlineLayout;

    if (initial) {
      // 部分適用: SVG に存在するノード座標とエッジ経由点のみ採用し、未登録要素は自動配置を維持
      for (const [nid, pt] of Object.entries(initial.nodes || {})) {
        if (this.cardScene.nodes.has(nid)) {
          this.currentPositions[nid] = { x: round1(pt.x), y: round1(pt.y) };
        }
      }
      const knownEdgeKeys = new Set(this.cardScene.edges.map(e => e.key));
      for (const [ekey, edgeCfg] of Object.entries(initial.edges || {})) {
        if (knownEdgeKeys.has(ekey) && edgeCfg?.waypoints?.length) {
          this.currentEdgeWaypoints[ekey] = edgeCfg.waypoints.map(pt => ({ x: round1(pt.x), y: round1(pt.y) }));
        }
      }
      this.hasManualLayout = Object.keys(this.currentPositions).length > 0
        || Object.keys(this.currentEdgeWaypoints).length > 0;
    }

    if (this.hasManualLayout) {
      applyPositionsToScene(this.cardScene, this.currentPositions, this.currentEdgeWaypoints, this.curve, this.syncCluster, true);
      targetBundle.set(this.bundleKey, this.buildExportLayout());
    } else {
      syncEdgeHitPaths(this.cardScene);
      this.cardScene.svgEl.setAttribute('data-lucivo-layout-source', 'auto');
      this.cardScene.svgEl.classList.add('lucivo-mermaid-editable');
    }
    this.bindSceneDrag(this.cardScene, false);
    this.renderActionBar(this.barEl);
  }

  private ensureBarElement(): HTMLElement {
    const existing = this.frameEl.querySelector(':scope > .lucivo-mermaid-layout-bar') as HTMLElement | null;
    if (existing) return existing;
    const el = document.createElement('div');
    el.className = 'lucivo-mermaid-layout-bar hidden';
    this.frameEl.insertBefore(el, this.viewportEl);
    return el;
  }

  private buildExportLayout(): LucivoDiagramLayoutV1 {
    const nodes: Record<string, Point> = {};
    for (const n of this.cardScene.nodes.values()) {
      nodes[n.id] = { x: round1(n.cx), y: round1(n.cy) };
    }
    const edges: Record<string, LucivoEdgeLayoutV1> = {};
    for (const [ekey, wps] of Object.entries(this.currentEdgeWaypoints)) {
      if (wps && wps.length > 0) {
        edges[ekey] = { waypoints: wps.map(p => ({ x: round1(p.x), y: round1(p.y) })) };
      }
    }
    return {
      v: 1,
      diagram: this.kind,
      nodes,
      ...(Object.keys(edges).length > 0 ? { edges } : {})
    };
  }

  private getEdgeEndpointsCenter(scene: SvgSceneGraph, edgeKey: string): { srcPt: Point; dstPt: Point } | null {
    const edge = scene.edges.find(e => e.key === edgeKey);
    if (!edge) return null;
    const resolveCenter = (id: string | null): Point | null => {
      if (!id) return null;
      const n = scene.nodes.get(id);
      if (n) return { x: n.cx, y: n.cy };
      const c = scene.clusters.get(id);
      if (c) return { x: c.rect.x + c.rect.width / 2, y: c.rect.y + c.rect.height / 2 };
      return null;
    };
    const srcPt = resolveCenter(edge.srcId);
    const dstPt = resolveCenter(edge.dstId);
    return srcPt && dstPt ? { srcPt, dstPt } : null;
  }

  private resolveTargetPositions(
    scene: SvgSceneGraph,
    target: CanvasDragTarget,
    baseSnapshot: Record<string, Point>,
    delta: Point
  ): Record<string, Point> {
    const next: Record<string, Point> = { ...baseSnapshot };
    if (target.kind === 'node') {
      const node = scene.nodes.get(target.id);
      if (node) {
        const base = baseSnapshot[target.id] || { x: node.initialCx, y: node.initialCy };
        next[target.id] = { x: round1(base.x + delta.x), y: round1(base.y + delta.y) };
      }
      return next;
    }

    if (target.kind === 'cluster') {
      // クラスター見出しドラッグ: 所属する全子孫ノードを一括移動
      const cluster = scene.clusters.get(target.id);
      if (!cluster) return next;
      for (const nid of cluster.childNodeIds) {
        const node = scene.nodes.get(nid);
        if (!node) continue;
        const base = baseSnapshot[nid] || { x: node.initialCx, y: node.initialCy };
        next[nid] = { x: round1(base.x + delta.x), y: round1(base.y + delta.y) };
      }
    }
    return next;
  }

  private resolveClusterEdgeWaypoints(
    scene: SvgSceneGraph,
    clusterId: string,
    baseEdges: Record<string, Point[]>,
    delta: Point
  ): Record<string, Point[]> {
    const next = cloneEdgeWaypoints(baseEdges);
    const cluster = scene.clusters.get(clusterId);
    if (!cluster) return next;
    const childSet = new Set(cluster.childNodeIds);
    for (const edge of scene.edges) {
      if (!edge.srcId || !edge.dstId) continue;
      if (childSet.has(edge.srcId) && childSet.has(edge.dstId) && next[edge.key]) {
        next[edge.key] = next[edge.key].map(p => ({ x: round1(p.x + delta.x), y: round1(p.y + delta.y) }));
      }
    }
    return next;
  }

  private commitCurrentState(sourceScene: SvgSceneGraph, isModal: boolean): void {
    const anyMovedNode = Object.keys(this.currentPositions).some(nid => {
      const n = this.cardScene.nodes.get(nid);
      const p = this.currentPositions[nid];
      return Boolean(n && p && Math.hypot(p.x - n.initialCx, p.y - n.initialCy) >= 0.5);
    });
    const anyEdgeWaypoints = Object.keys(this.currentEdgeWaypoints).length > 0;
    this.hasManualLayout = anyMovedNode || anyEdgeWaypoints;

    if (this.hasManualLayout) {
      const exported = this.buildExportLayout();
      sessionEditsByKey.set(this.sessionKey, exported);
      getTargetBundleMap(this.targetFileName).set(this.bundleKey, exported);
    } else {
      sessionEditsByKey.delete(this.sessionKey);
      docLayoutsByTargetFile.get(this.targetFileName)?.delete(this.bundleKey);
    }

    // カードと Expand モーダルを双方向同期
    applyPositionsToScene(
      this.cardScene,
      this.currentPositions,
      this.currentEdgeWaypoints,
      this.curve,
      this.syncCluster,
      this.hasManualLayout
    );
    renderEdgeHandles(this.cardScene, this.selectedEdgeKey, this.currentEdgeWaypoints);
    if (this.modalScene && this.modalScene.svgEl.isConnected) {
      applyPositionsToScene(
        this.modalScene,
        this.currentPositions,
        this.currentEdgeWaypoints,
        this.curve,
        this.syncCluster,
        this.hasManualLayout
      );
      renderEdgeHandles(this.modalScene, this.selectedEdgeKey, this.currentEdgeWaypoints);
    }
    this.renderActionBar(this.barEl);
    if (this.modalBarHost && this.modalBarHost.isConnected) {
      this.renderActionBar(this.modalBarHost);
    }
    this.onSvgMutated?.(isModal ? this.cardScene.svgEl : sourceScene.svgEl, this.hasManualLayout);
  }

  private bindSceneDrag(scene: SvgSceneGraph, isModal: boolean): void {
    let baseSnapshot: Record<string, Point> = {};
    let baseEdgesSnapshot: Record<string, Point[]> = {};
    let activeEdgeKey: string | null = null;
    let activeWaypointIdx = -1;

    const edgeKeySet = new Set(scene.edges.map(e => e.key));

    bindGenericCanvasDrag(scene.svgEl, {
      resolveTarget: rawTarget => {
        const handleEl = rawTarget.closest('[data-lucivo-edge-handle]');
        const handleKey = handleEl?.getAttribute('data-lucivo-edge-handle');
        if (handleKey && edgeKeySet.has(handleKey)) {
          const wpIdx = parseInt(handleEl?.getAttribute('data-lucivo-wp-index') || '0', 10);
          return { kind: 'edge-handle', id: handleKey, waypointIndex: Number.isFinite(wpIdx) ? wpIdx : 0 };
        }
        const clusterDrag = rawTarget.closest('[data-lucivo-cluster-drag]');
        const cid = clusterDrag?.getAttribute('data-lucivo-cluster-drag');
        if (cid && scene.clusters.has(cid)) {
          return { kind: 'cluster', id: cid };
        }
        const nodeEl = rawTarget.closest('g.node[data-lucivo-node-id]');
        const nid = nodeEl?.getAttribute('data-lucivo-node-id');
        if (nid && scene.nodes.has(nid)) {
          return { kind: 'node', id: nid };
        }
        const edgeHit = rawTarget.closest('[data-lucivo-edge-hit]');
        const ekey = edgeHit?.getAttribute('data-lucivo-edge-hit');
        if (ekey && edgeKeySet.has(ekey)) {
          return { kind: 'edge', id: ekey };
        }
        if (this.selectedEdgeKey) {
          this.selectedEdgeKey = null;
          renderEdgeHandles(this.cardScene, null, this.currentEdgeWaypoints);
          if (this.modalScene && this.modalScene.svgEl.isConnected) {
            renderEdgeHandles(this.modalScene, null, this.currentEdgeWaypoints);
          }
        }
        return null;
      },
      onDragStart: (target, startSvg) => {
        baseSnapshot = {};
        for (const n of scene.nodes.values()) {
          baseSnapshot[n.id] = { x: n.cx, y: n.cy };
        }
        baseEdgesSnapshot = cloneEdgeWaypoints(this.currentEdgeWaypoints);
        activeEdgeKey = null;
        activeWaypointIdx = -1;

        if (target.kind === 'edge-handle') {
          activeEdgeKey = target.id;
          activeWaypointIdx = target.waypointIndex ?? 0;
          this.selectedEdgeKey = target.id;
          renderEdgeHandles(scene, this.selectedEdgeKey, baseEdgesSnapshot);
        } else if (target.kind === 'edge') {
          activeEdgeKey = target.id;
          this.selectedEdgeKey = target.id;
          const existing = baseEdgesSnapshot[target.id] || [];
          // 既存経由点の近く（36px以内）を掴んだ場合はそれを移動、そうでなければ新経由点を挿入
          let nearestIdx = -1;
          let nearestDist = 36;
          existing.forEach((pt, idx) => {
            const d = Math.hypot(pt.x - startSvg.x, pt.y - startSvg.y);
            if (d < nearestDist) {
              nearestDist = d;
              nearestIdx = idx;
            }
          });
          if (nearestIdx >= 0) {
            activeWaypointIdx = nearestIdx;
          } else {
            const endpoints = this.getEdgeEndpointsCenter(scene, target.id);
            const inserted = endpoints
              ? insertWaypointAtNearestSegment(endpoints.srcPt, endpoints.dstPt, existing, startSvg)
              : { next: [...existing, { x: round1(startSvg.x), y: round1(startSvg.y) }], index: existing.length };
            baseEdgesSnapshot[target.id] = inserted.next;
            activeWaypointIdx = inserted.index;
          }
          renderEdgeHandles(scene, this.selectedEdgeKey, baseEdgesSnapshot);
        }
      },
      onDragMove: (target, delta) => {
        if ((target.kind === 'edge' || target.kind === 'edge-handle') && activeEdgeKey && activeWaypointIdx >= 0) {
          const nextEdges = cloneEdgeWaypoints(baseEdgesSnapshot);
          const list = nextEdges[activeEdgeKey];
          if (list && list[activeWaypointIdx]) {
            list[activeWaypointIdx] = {
              x: round1(list[activeWaypointIdx].x + delta.x),
              y: round1(list[activeWaypointIdx].y + delta.y)
            };
          }
          applyPositionsToScene(scene, baseSnapshot, nextEdges, this.curve, this.syncCluster, true);
          renderEdgeHandles(scene, this.selectedEdgeKey, nextEdges);
          return;
        }
        const nextPos = this.resolveTargetPositions(scene, target, baseSnapshot, delta);
        const nextEdges = target.kind === 'cluster'
          ? this.resolveClusterEdgeWaypoints(scene, target.id, baseEdgesSnapshot, delta)
          : baseEdgesSnapshot;
        applyPositionsToScene(scene, nextPos, nextEdges, this.curve, this.syncCluster, true);
        renderEdgeHandles(scene, this.selectedEdgeKey, nextEdges);
      },
      onDragCancel: () => {
        applyPositionsToScene(scene, this.currentPositions, this.currentEdgeWaypoints, this.curve, this.syncCluster, this.hasManualLayout);
        renderEdgeHandles(scene, this.selectedEdgeKey, this.currentEdgeWaypoints);
      },
      onDragCommit: (target, delta) => {
        if ((target.kind === 'edge' || target.kind === 'edge-handle') && activeEdgeKey && activeWaypointIdx >= 0) {
          const nextEdges = cloneEdgeWaypoints(baseEdgesSnapshot);
          const list = nextEdges[activeEdgeKey];
          if (list && list[activeWaypointIdx]) {
            list[activeWaypointIdx] = {
              x: round1(list[activeWaypointIdx].x + delta.x),
              y: round1(list[activeWaypointIdx].y + delta.y)
            };
          }
          this.currentEdgeWaypoints = nextEdges;
          this.commitCurrentState(scene, isModal);
          return;
        }
        this.currentPositions = this.resolveTargetPositions(scene, target, baseSnapshot, delta);
        if (target.kind === 'cluster') {
          this.currentEdgeWaypoints = this.resolveClusterEdgeWaypoints(scene, target.id, baseEdgesSnapshot, delta);
        }
        this.commitCurrentState(scene, isModal);
      }
    });

    // エッジのダブルクリックで経由点追加、経由点ハンドルのダブルクリックで削除
    scene.svgEl.addEventListener('dblclick', (ev: MouseEvent) => {
      if (
        document.documentElement.classList.contains('is-stage-show')
        || document.body.classList.contains('stage-active')
        || scene.svgEl.closest('#stage-overlay')
      ) {
        return;
      }
      const rawTarget = ev.target as Element | null;
      if (!rawTarget) return;

      const handleEl = rawTarget.closest('[data-lucivo-edge-handle]');
      if (handleEl) {
        ev.stopPropagation();
        ev.preventDefault();
        const ekey = handleEl.getAttribute('data-lucivo-edge-handle');
        const idx = parseInt(handleEl.getAttribute('data-lucivo-wp-index') || '-1', 10);
        if (!ekey || idx < 0) return;
        const nextEdges = cloneEdgeWaypoints(this.currentEdgeWaypoints);
        const list = nextEdges[ekey];
        if (!list || idx >= list.length) return;
        list.splice(idx, 1);
        if (list.length === 0) {
          delete nextEdges[ekey];
          if (this.selectedEdgeKey === ekey) this.selectedEdgeKey = null;
        }
        this.currentEdgeWaypoints = nextEdges;
        this.commitCurrentState(scene, isModal);
        return;
      }

      const edgeHit = rawTarget.closest('[data-lucivo-edge-hit]');
      if (edgeHit) {
        ev.stopPropagation();
        ev.preventDefault();
        const ekey = edgeHit.getAttribute('data-lucivo-edge-hit');
        if (!ekey || !edgeKeySet.has(ekey)) return;
        const clickSvg = clientPointToSvgPoint(scene.svgEl, { x: ev.clientX, y: ev.clientY });
        const nextEdges = cloneEdgeWaypoints(this.currentEdgeWaypoints);
        const existing = nextEdges[ekey] || [];
        const endpoints = this.getEdgeEndpointsCenter(scene, ekey);
        const inserted = endpoints
          ? insertWaypointAtNearestSegment(endpoints.srcPt, endpoints.dstPt, existing, clickSvg)
          : { next: [...existing, { x: round1(clickSvg.x), y: round1(clickSvg.y) }], index: existing.length };
        nextEdges[ekey] = inserted.next;
        this.selectedEdgeKey = ekey;
        this.currentEdgeWaypoints = nextEdges;
        this.commitCurrentState(scene, isModal);
      }
    });
  }

  private renderActionBar(hostEl: HTMLElement): void {
    if (!this.hasManualLayout) {
      hostEl.innerHTML = '';
      hostEl.classList.add('hidden');
      return;
    }
    hostEl.classList.remove('hidden');
    const applyLabel = this.isVscode
      ? uiText('エディタに反映', 'Apply to Editor')
      : uiText('Markdown に反映', 'Apply to Markdown');
    const jsonLabel = uiText('JSON 保存', 'Save JSON');
    const resetLabel = uiText('配置リセット', 'Reset layout');
    hostEl.innerHTML =
      `<span class="mermaid-layout-badge">${escapeHtml(uiText('手動配置', 'Manual layout'))}</span>`
      + `<div class="c4-bar-spacer"></div>`
      + `<div class="c4-layout-actions">`
      + `<button type="button" class="c4-layout-btn" data-mermaid-layout-reset="true">${escapeHtml(resetLabel)}</button>`
      + `<button type="button" class="c4-layout-btn" data-mermaid-layout-export="true">${escapeHtml(jsonLabel)}</button>`
      + `<button type="button" class="c4-layout-btn c4-layout-btn-primary" data-mermaid-layout-apply="true">${escapeHtml(applyLabel)}</button>`
      + `</div>`;

    const resetBtn = hostEl.querySelector('[data-mermaid-layout-reset]') as HTMLButtonElement | null;
    if (resetBtn) {
      resetBtn.onclick = ev => {
        ev.stopPropagation();
        this.resetLayout();
      };
    }
    const exportBtn = hostEl.querySelector('[data-mermaid-layout-export]') as HTMLButtonElement | null;
    if (exportBtn) {
      exportBtn.onclick = ev => {
        ev.stopPropagation();
        this.downloadLayoutJson();
      };
    }
    const applyBtn = hostEl.querySelector('[data-mermaid-layout-apply]') as HTMLButtonElement | null;
    if (applyBtn) {
      applyBtn.onclick = ev => {
        ev.stopPropagation();
        void this.applyToMarkdown();
      };
    }
  }

  resetLayout(): void {
    this.currentPositions = {};
    this.currentEdgeWaypoints = {};
    this.selectedEdgeKey = null;
    this.hasManualLayout = false;
    sessionEditsByKey.delete(this.sessionKey);
    docLayoutsByTargetFile.get(this.targetFileName)?.delete(this.bundleKey);
    applyPositionsToScene(this.cardScene, this.currentPositions, this.currentEdgeWaypoints, this.curve, this.syncCluster, false);
    renderEdgeHandles(this.cardScene, null, this.currentEdgeWaypoints);
    if (this.modalScene && this.modalScene.svgEl.isConnected) {
      applyPositionsToScene(this.modalScene, this.currentPositions, this.currentEdgeWaypoints, this.curve, this.syncCluster, false);
      renderEdgeHandles(this.modalScene, null, this.currentEdgeWaypoints);
    }
    this.renderActionBar(this.barEl);
    if (this.modalBarHost && this.modalBarHost.isConnected) {
      this.renderActionBar(this.modalBarHost);
    }
    this.onSvgMutated?.(this.cardScene.svgEl, false);
  }

  exportLayoutJson(): string {
    const merged: Record<string, LucivoDiagramLayoutV1> = {};
    const existing = docLayoutsByTargetFile.get(this.targetFileName);
    if (existing) {
      for (const [k, v] of existing.entries()) {
        merged[k] = v;
      }
    }
    if (this.hasManualLayout) {
      merged[this.bundleKey] = this.buildExportLayout();
    }
    return serializeExternalLayoutBundle(merged);
  }

  downloadLayoutJson(): void {
    const json = this.exportLayoutJson();
    downloadBlob(json, this.targetFileName, 'application/json;charset=utf-8');
  }

  async applyToMarkdown(): Promise<boolean> {
    if (!this.onApplyInlineMarkdown) return false;
    const nextCode = upsertInlineLayoutComment(this.code, this.buildExportLayout());
    return Boolean(await this.onApplyInlineMarkdown(this.code, nextCode));
  }

  mountExpandModal(
    modalBarHost: HTMLElement,
    zoomCanvas: HTMLElement,
    onSvgUpdated?: (svgEl: SVGSVGElement) => void
  ): void {
    zoomCanvas.innerHTML = this.cardScene.svgEl.outerHTML;
    const modalSvg = zoomCanvas.querySelector('svg') as SVGSVGElement | null;
    if (!modalSvg) return;
    modalSvg.removeAttribute('data-lucivo-drag-bound');
    this.modalScene = buildSceneGraph(modalSvg, this.adapter);
    // 初期座標はカード側の初期座標に合わせ、編集済み状態・リセットが完全に一致するようにする
    for (const [nid, cardNode] of this.cardScene.nodes.entries()) {
      const mNode = this.modalScene.nodes.get(nid);
      if (mNode) {
        mNode.initialCx = cardNode.initialCx;
        mNode.initialCy = cardNode.initialCy;
      }
    }
    for (const [cid, cardCluster] of this.cardScene.clusters.entries()) {
      const mCluster = this.modalScene.clusters.get(cid);
      if (mCluster) {
        mCluster.initialRect = { ...cardCluster.initialRect };
      }
    }
    for (let i = 0; i < this.cardScene.edges.length && i < this.modalScene.edges.length; i++) {
      this.modalScene.edges[i].initialD = this.cardScene.edges[i].initialD;
      this.modalScene.edges[i].initialLabelTransform = this.cardScene.edges[i].initialLabelTransform;
    }
    this.modalBarHost = modalBarHost;
    syncEdgeHitPaths(this.modalScene);
    renderEdgeHandles(this.modalScene, this.selectedEdgeKey, this.currentEdgeWaypoints);
    this.bindSceneDrag(this.modalScene, true);
    this.renderActionBar(modalBarHost);
    onSvgUpdated?.(modalSvg);
  }
}

export function mountMermaidLayoutBlock(options: MountMermaidLayoutOptions): MermaidLayoutController | null {
  const kind = resolveMermaidEditableKind(options.svgEl.getAttribute('aria-roledescription'))
    || (options.svgEl.getAttribute('data-lucivo-mermaid-kind') as MermaidEditableKind | null);
  if (!kind || !ADAPTERS[kind]) {
    const oldBar = options.frameEl.querySelector(':scope > .lucivo-mermaid-layout-bar');
    if (oldBar) {
      oldBar.innerHTML = '';
      oldBar.classList.add('hidden');
    }
    return null;
  }
  const ctrl = new MermaidLayoutController(options, kind);
  controllersByFrame.set(options.frameEl, ctrl);
  return ctrl;
}

export function getMermaidLayoutController(frameEl: HTMLElement | null): MermaidLayoutController | null {
  if (!frameEl) return null;
  return controllersByFrame.get(frameEl) || null;
}
