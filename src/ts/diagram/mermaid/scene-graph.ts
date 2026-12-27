/* ==========================================================================
   Mermaid SVG シーングラフ構築・描画・オーバーレイ同期（ARC-MERMAID-008〜009, DD-MERMAID-102〜106）
   ・4 図種アダプタ経由で SVG DOM の初期幾何スナップショットを抽出
   ・ノード移動・クラスター外接矩形伸縮・エッジ再配線・viewBox 更新・当たり判定＆ハンドル描画を担当
   ========================================================================== */
import { toPositiveNumber } from '../../utils/safe-math';
import type { ClusterBoxRect } from '../core/contracts';
import type {
  BoxRect,
  EdgeCurveKind,
  LayoutClusterState,
  LayoutEdgeState,
  LayoutNodeState,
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
  buildEdgePairGroups,
  computeManualViewBox,
  computeParallelEdgeOffset,
  nearestEntityId,
  parseViewBoxString,
  round1,
  type ParsedViewBox
} from './layout-state';

const SVG_NS = 'http://www.w3.org/2000/svg';

export interface SvgSceneGraph {
  svgEl: SVGSVGElement;
  adapter: MermaidDiagramAdapter;
  initialViewBox: ParsedViewBox;
  nodes: Map<string, LayoutNodeState>;
  clusters: Map<string, LayoutClusterState>;
  edges: LayoutEdgeState[];
}

export function parseViewBox(svgEl: SVGSVGElement): ParsedViewBox {
  const fromAttr = parseViewBoxString(svgEl.getAttribute('viewBox'));
  if (fromAttr) return fromAttr;
  const vb = svgEl.viewBox?.baseVal;
  if (vb && vb.width > 0 && vb.height > 0) {
    return { x: vb.x, y: vb.y, width: vb.width, height: vb.height };
  }
  return { x: 0, y: 0, width: 600, height: 400 };
}

export function ancestorTranslateOffset(el: Element, stopAt: Element): Point {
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
    const w = toPositiveNumber(rect.getAttribute('width'), 100);
    const h = toPositiveNumber(rect.getAttribute('height'), 44);
    return { width: w, height: h, cxOffset: x + w / 2, cyOffset: y + h / 2 };
  }
  const circle = nodeEl.querySelector(':scope > circle');
  if (circle) {
    const r = toPositiveNumber(circle.getAttribute('r'), 16);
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

export function buildSceneGraph(svgEl: SVGSVGElement, adapter: MermaidDiagramAdapter): SvgSceneGraph {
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

export function syncModalSceneInitialGeometry(cardScene: SvgSceneGraph, modalScene: SvgSceneGraph): void {
  // 初期座標はカード側の初期座標に合わせ、編集済み状態・リセットが完全に一致するようにする
  for (const [nid, cardNode] of cardScene.nodes.entries()) {
    const mNode = modalScene.nodes.get(nid);
    if (mNode) {
      mNode.initialCx = cardNode.initialCx;
      mNode.initialCy = cardNode.initialCy;
    }
  }
  for (const [cid, cardCluster] of cardScene.clusters.entries()) {
    const mCluster = modalScene.clusters.get(cid);
    if (mCluster) {
      mCluster.initialRect = { ...cardCluster.initialRect };
    }
  }
  for (let i = 0; i < cardScene.edges.length && i < modalScene.edges.length; i++) {
    modalScene.edges[i].initialD = cardScene.edges[i].initialD;
    modalScene.edges[i].initialLabelTransform = cardScene.edges[i].initialLabelTransform;
  }
  modalScene.initialViewBox = { ...cardScene.initialViewBox };
}

export function defaultSyncClusterDecorations(clusterEl: Element, rect: ClusterBoxRect): void {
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
    const foH = fo ? toPositiveNumber(fo.getAttribute('height'), 20) : 20;
    if (clusterEl.classList.contains('statediagram-cluster')) {
      const foW = fo ? toPositiveNumber(fo.getAttribute('width'), 60) : 60;
      labelGroup.setAttribute('transform', `translate(${rect.x + (rect.width - foW) / 2}, ${rect.y + 4})`);
    } else {
      const hasPill = Boolean(labelGroup.querySelector('rect'));
      const labelY = hasPill ? rect.y - foH / 2 - 1 : rect.y + 8;
      labelGroup.setAttribute('transform', `translate(${rect.x + 14}, ${labelY})`);
    }
  }
}

export function ensureOverlayGroup(svgEl: SVGSVGElement, className: string, beforeNodes: boolean): SVGGElement {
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

export function syncEdgeHitPaths(scene: SvgSceneGraph): void {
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

export function renderEdgeHandles(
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

export function getEdgeEndpointsCenter(scene: SvgSceneGraph, edgeKey: string): { srcPt: Point; dstPt: Point } | null {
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

export function applyPositionsToScene(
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
  const pairGroups = buildEdgePairGroups(scene.edges);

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

    const parallelOffset = computeParallelEdgeOffset(edge, pairGroups);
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
  const nextVb = isManual
    ? computeManualViewBox(scene.initialViewBox, scene.nodes.values(), scene.clusters.values(), edgeWaypoints)
    : {
      x: round1(scene.initialViewBox.x),
      y: round1(scene.initialViewBox.y),
      width: round1(scene.initialViewBox.width),
      height: round1(scene.initialViewBox.height)
    };
  scene.svgEl.setAttribute('viewBox', `${nextVb.x} ${nextVb.y} ${nextVb.width} ${nextVb.height}`);

  syncEdgeHitPaths(scene);
  scene.svgEl.setAttribute('data-lucivo-layout-source', isManual ? 'manual' : 'auto');
  scene.svgEl.classList.add('lucivo-mermaid-editable');
}
