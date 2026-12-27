/* ==========================================================================
   PlantUML パッケージ図 手動レイアウト SVG シーングラフ・DOM 操作（DD-PLANTUML-023〜024）
   ・SVG DOM からのシーングラフ構築（ノード・ノート・クラスタ・エッジ）
   ・親枠追従伸縮、ノートリンク更新、エッジ・経由点ハンドル描画、viewBox 拡張
   ・ドラッグターゲット解決およびプライマリ／Expand シーン同期
   ========================================================================== */
import { toPositiveNumber } from '../../utils/safe-math';
import type { BoxRect, Point } from '../layout-core/types';
import {
  clipPointToNodeBoundary,
  computeEdgePointsWithWaypoints,
  parseSvgTranslate,
  pointAlongPath,
  rectFromCenter,
  serializeEdgePath
} from '../layout-core/geometry';
import type { CanvasDragTarget } from '../layout-core/canvas-drag';
import {
  collectClusterDescendantIds,
  computeClusterDomGeometry,
  computeClusterEntityBox,
  computeClusterRectFromBody,
  computeExpandedViewBox,
  computeParentClusterRect,
  parseViewBoxString,
  round1,
  sortClustersBottomUp,
  type DescendantIdCollection,
  type ParsedViewBox
} from './manual-layout-math';

const SVG_NS = 'http://www.w3.org/2000/svg';

export interface PkgNodeState {
  id: string;
  el: SVGGElement;
  cx: number;
  cy: number;
  initialCx: number;
  initialCy: number;
  width: number;
  height: number;
  containerId: string | null;
  moved: boolean;
}

export interface PkgNoteState {
  id: string;
  el: SVGGElement;
  linkEl: SVGLineElement | null;
  targetId: string | null;
  cx: number;
  cy: number;
  initialCx: number;
  initialCy: number;
  width: number;
  height: number;
  moved: boolean;
}

export interface PkgClusterState {
  id: string;
  kind: string;
  el: SVGGElement;
  parentId: string | null;
  isEmpty: boolean;
  tabWidth: number;
  tabHeight: number;
  initialRect: BoxRect;
  rect: BoxRect;
  childNodeIds: string[];
  childClusterIds: string[];
  moved: boolean;
}

export interface PkgEdgeState {
  key: string;
  el: SVGGElement;
  pathEl: SVGPathElement;
  labelEl: SVGGElement | null;
  srcId: string;
  dstId: string;
  initialD: string;
  initialLabelTransform: string | null;
}

export interface PkgSceneGraph {
  svgEl: SVGSVGElement;
  initialViewBox: ParsedViewBox;
  nodes: Map<string, PkgNodeState>;
  notes: Map<string, PkgNoteState>;
  clusters: Map<string, PkgClusterState>;
  edges: PkgEdgeState[];
}

export function parseViewBox(svgEl: SVGSVGElement): ParsedViewBox {
  return parseViewBoxString(svgEl.getAttribute('viewBox'));
}

export function readClusterRectFromDom(el: SVGGElement, kind: string, tabH: number): BoxRect | null {
  const body = el.querySelector<SVGRectElement>(':scope > rect.puml-pkg-body');
  if (!body) return null;
  const bx = parseFloat(body.getAttribute('x') || '0');
  const by = parseFloat(body.getAttribute('y') || '0');
  const bw = parseFloat(body.getAttribute('width') || '0');
  const bh = parseFloat(body.getAttribute('height') || '0');
  return computeClusterRectFromBody(bx, by, bw, bh, kind, tabH);
}

export function applyClusterRectToDom(cluster: PkgClusterState): void {
  const geom = computeClusterDomGeometry(cluster.rect, cluster.kind, cluster.tabWidth, cluster.tabHeight);
  const body = cluster.el.querySelector<SVGRectElement>(':scope > rect.puml-pkg-body');
  const tab = cluster.el.querySelector<SVGPathElement>(':scope > path.puml-pkg-tab');
  const title = cluster.el.querySelector<SVGTextElement>(':scope > text.puml-pkg-title');
  const hit = cluster.el.querySelector<SVGRectElement>(':scope > rect.puml-pkg-header-hit');

  if (body) {
    body.setAttribute('x', String(geom.body.x));
    body.setAttribute('y', String(geom.body.y));
    body.setAttribute('width', String(geom.body.width));
    body.setAttribute('height', String(geom.body.height));
  }
  if (tab && geom.tabPath !== undefined) {
    tab.setAttribute('d', geom.tabPath);
  }
  if (hit && geom.hit) {
    hit.setAttribute('x', String(geom.hit.x));
    hit.setAttribute('y', String(geom.hit.y));
    hit.setAttribute('width', String(geom.hit.width));
    hit.setAttribute('height', String(geom.hit.height));
  }
  if (title) {
    title.setAttribute('x', String(geom.title.x));
    title.setAttribute('y', String(geom.title.y));
  }
}

export function buildPkgSceneGraph(svgEl: SVGSVGElement): PkgSceneGraph {
  const initialViewBox = parseViewBox(svgEl);
  const nodes = new Map<string, PkgNodeState>();
  const notes = new Map<string, PkgNoteState>();
  const clusters = new Map<string, PkgClusterState>();
  const edges: PkgEdgeState[] = [];

  svgEl.querySelectorAll<SVGGElement>('g.puml-pkg-node[data-lucivo-node-id]').forEach(el => {
    const id = el.getAttribute('data-lucivo-node-id') || '';
    if (!id) return;
    const tr = parseSvgTranslate(el.getAttribute('transform'));
    const width = toPositiveNumber(el.getAttribute('data-width'), 128);
    const height = toPositiveNumber(el.getAttribute('data-height'), 48);
    const cx = tr.x + width / 2;
    const cy = tr.y + height / 2;
    const containerId = el.getAttribute('data-container-id') || null;
    nodes.set(id, {
      id,
      el,
      cx,
      cy,
      initialCx: cx,
      initialCy: cy,
      width,
      height,
      containerId: containerId || null,
      moved: false
    });
  });

  svgEl.querySelectorAll<SVGGElement>('g.puml-note[data-lucivo-note-id]').forEach(el => {
    const id = el.getAttribute('data-lucivo-note-id') || '';
    if (!id) return;
    const tr = parseSvgTranslate(el.getAttribute('transform'));
    const width = toPositiveNumber(el.getAttribute('data-width'), 120);
    const height = toPositiveNumber(el.getAttribute('data-height'), 40);
    const cx = tr.x + width / 2;
    const cy = tr.y + height / 2;
    const targetId = el.getAttribute('data-note-target') || null;
    const escapedId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(id)
      : id.replace(/["\\]/g, '\\$&');
    const linkEl = svgEl.querySelector<SVGLineElement>(`line.puml-note-link[data-note-link="${escapedId}"]`);
    notes.set(id, {
      id,
      el,
      linkEl,
      targetId: targetId || null,
      cx,
      cy,
      initialCx: cx,
      initialCy: cy,
      width,
      height,
      moved: false
    });
  });

  svgEl.querySelectorAll<SVGGElement>('g.puml-pkg-cluster[data-lucivo-cluster-id]').forEach(el => {
    const id = el.getAttribute('data-lucivo-cluster-id') || '';
    if (!id) return;
    const kind = Array.from(el.classList)
      .find(cls => cls.startsWith('puml-container-'))
      ?.replace('puml-container-', '') || 'package';
    const tabWidth = toPositiveNumber(el.getAttribute('data-tab-width'), 110);
    const tabHeight = toPositiveNumber(el.getAttribute('data-tab-height'), 28);
    const rect = readClusterRectFromDom(el, kind, tabHeight);
    if (!rect) return;
    const parentId = el.getAttribute('data-parent-id') || null;
    const isEmpty = el.getAttribute('data-empty') === '1';
    clusters.set(id, {
      id,
      kind,
      el,
      parentId: parentId || null,
      isEmpty,
      tabWidth,
      tabHeight,
      initialRect: { ...rect },
      rect: { ...rect },
      childNodeIds: [],
      childClusterIds: [],
      moved: false
    });
  });

  // 親子関係を構築
  for (const n of nodes.values()) {
    if (n.containerId && clusters.has(n.containerId)) {
      clusters.get(n.containerId)!.childNodeIds.push(n.id);
    }
  }
  for (const c of clusters.values()) {
    if (c.parentId && clusters.has(c.parentId)) {
      clusters.get(c.parentId)!.childClusterIds.push(c.id);
    }
  }

  svgEl.querySelectorAll<SVGGElement>('g.puml-pkg-edge[data-lucivo-edge-key]').forEach(el => {
    const key = el.getAttribute('data-lucivo-edge-key') || '';
    const srcId = el.getAttribute('data-lucivo-edge-src') || '';
    const dstId = el.getAttribute('data-lucivo-edge-dst') || '';
    const pathEl = el.querySelector<SVGPathElement>(':scope > path.puml-pkg-edge-path');
    if (!key || !pathEl) return;
    const labelEl = el.querySelector<SVGGElement>(':scope > g.puml-pkg-edge-label');
    edges.push({
      key,
      el,
      pathEl,
      labelEl,
      srcId,
      dstId,
      initialD: pathEl.getAttribute('d') || '',
      initialLabelTransform: labelEl ? labelEl.getAttribute('transform') : null
    });
  });

  return { svgEl, initialViewBox, nodes, notes, clusters, edges };
}

export function collectDescendantIds(
  scene: PkgSceneGraph,
  clusterId: string
): DescendantIdCollection {
  return collectClusterDescendantIds(scene.clusters, clusterId);
}

export function recomputeClustersBottomUp(scene: PkgSceneGraph): void {
  const ordered = sortClustersBottomUp(scene.clusters);
  for (const c of ordered) {
    if (c.isEmpty) {
      applyClusterRectToDom(c);
      continue;
    }
    const childRects: BoxRect[] = [];
    for (const nid of c.childNodeIds) {
      const n = scene.nodes.get(nid);
      if (n) childRects.push(rectFromCenter(n.cx, n.cy, n.width, n.height));
    }
    for (const ccid of c.childClusterIds) {
      const cc = scene.clusters.get(ccid);
      if (cc) childRects.push(cc.rect);
    }
    const nextRect = computeParentClusterRect(childRects, c.tabWidth, c.tabHeight);
    if (!nextRect) continue;
    c.rect = nextRect;
    applyClusterRectToDom(c);
  }
}

export function getEntityBox(scene: PkgSceneGraph, id: string): { rect: BoxRect; moved: boolean } | null {
  const n = scene.nodes.get(id);
  if (n) return { rect: rectFromCenter(n.cx, n.cy, n.width, n.height), moved: n.moved };
  const c = scene.clusters.get(id);
  if (c) return computeClusterEntityBox(c);
  return null;
}

export function updateNoteLinks(scene: PkgSceneGraph): void {
  for (const note of scene.notes.values()) {
    if (!note.linkEl || !note.targetId) continue;
    const target = getEntityBox(scene, note.targetId);
    if (!target) continue;
    const noteRect = rectFromCenter(note.cx, note.cy, note.width, note.height);
    const p1 = clipPointToNodeBoundary(target.rect, 'rect', { x: note.cx, y: note.cy });
    const p2 = clipPointToNodeBoundary(noteRect, 'rect', {
      x: target.rect.x + target.rect.width / 2,
      y: target.rect.y + target.rect.height / 2
    });
    note.linkEl.setAttribute('x1', String(round1(p1.x)));
    note.linkEl.setAttribute('y1', String(round1(p1.y)));
    note.linkEl.setAttribute('x2', String(round1(p2.x)));
    note.linkEl.setAttribute('y2', String(round1(p2.y)));
  }
}

export function expandViewBoxToFit(
  scene: PkgSceneGraph,
  waypointsByEdge?: Map<string, Point[]>
): void {
  const nodeRects = Array.from(scene.nodes.values(), n => rectFromCenter(n.cx, n.cy, n.width, n.height));
  const noteRects = Array.from(scene.notes.values(), note => rectFromCenter(note.cx, note.cy, note.width, note.height));
  const clusterRects = Array.from(scene.clusters.values(), c => c.rect);
  const waypointPoints: Point[] = [];
  if (waypointsByEdge) {
    for (const wps of waypointsByEdge.values()) {
      for (const wp of wps) waypointPoints.push(wp);
    }
  }
  const next = computeExpandedViewBox(scene.initialViewBox, nodeRects, noteRects, clusterRects, 28, waypointPoints);
  scene.svgEl.setAttribute('viewBox', `${next.x} ${next.y} ${next.width} ${next.height}`);
  scene.svgEl.setAttribute('width', String(next.width));
  scene.svgEl.setAttribute('height', String(next.height));
}

export function updateSceneEdgesAndHandles(
  scene: PkgSceneGraph,
  waypointsByEdge: Map<string, Point[]>,
  selectedEdgeKey: string | null
): void {
  let hitsGroup = scene.svgEl.querySelector<SVGGElement>(':scope > g.lucivo-edge-hits');
  if (!hitsGroup) {
    hitsGroup = document.createElementNS(SVG_NS, 'g');
    hitsGroup.setAttribute('class', 'lucivo-edge-hits');
    scene.svgEl.appendChild(hitsGroup);
  }
  hitsGroup.innerHTML = '';

  let handlesGroup = scene.svgEl.querySelector<SVGGElement>(':scope > g.lucivo-edge-handles');
  if (!handlesGroup) {
    handlesGroup = document.createElementNS(SVG_NS, 'g');
    handlesGroup.setAttribute('class', 'lucivo-edge-handles');
    scene.svgEl.appendChild(handlesGroup);
  }
  handlesGroup.innerHTML = '';

  for (const edge of scene.edges) {
    const src = getEntityBox(scene, edge.srcId);
    const dst = getEntityBox(scene, edge.dstId);
    const wps = waypointsByEdge.get(edge.key) || [];

    if (src && dst && (src.moved || dst.moved || wps.length > 0)) {
      const curve = wps.length > 0 ? 'smooth' : 'straight';
      const pts = computeEdgePointsWithWaypoints(src.rect, 'rect', dst.rect, 'rect', wps, curve);
      const d = serializeEdgePath(pts, curve);
      edge.pathEl.setAttribute('d', d);
      if (edge.labelEl) {
        const mid = pointAlongPath(pts, 0.5);
        edge.labelEl.setAttribute('transform', `translate(${round1(mid.x)}, ${round1(mid.y)})`);
      }
    } else {
      edge.pathEl.setAttribute('d', edge.initialD);
      if (edge.labelEl && edge.initialLabelTransform !== null) {
        edge.labelEl.setAttribute('transform', edge.initialLabelTransform);
      }
    }

    const hitPath = document.createElementNS(SVG_NS, 'path');
    hitPath.setAttribute('class', 'lucivo-edge-hit');
    hitPath.setAttribute('data-lucivo-edge-hit', edge.key);
    hitPath.setAttribute('d', edge.pathEl.getAttribute('d') || edge.initialD);
    hitsGroup.appendChild(hitPath);

    if (wps.length > 0 && (selectedEdgeKey === null || selectedEdgeKey === edge.key || true)) {
      wps.forEach((wp, wpIdx) => {
        const circle = document.createElementNS(SVG_NS, 'circle');
        circle.setAttribute('class', 'lucivo-edge-handle');
        circle.setAttribute('data-lucivo-edge-handle', edge.key);
        circle.setAttribute('data-lucivo-wp-index', String(wpIdx));
        circle.setAttribute('cx', String(round1(wp.x)));
        circle.setAttribute('cy', String(round1(wp.y)));
        circle.setAttribute('r', '5.5');
        handlesGroup!.appendChild(circle);
      });
    }
  }
}

export function resetScenePositions(
  scene: PkgSceneGraph,
  waypointsByEdge: Map<string, Point[]>
): void {
  for (const n of scene.nodes.values()) {
    n.cx = n.initialCx;
    n.cy = n.initialCy;
    n.moved = false;
    n.el.setAttribute('transform', `translate(${round1(n.cx - n.width / 2)}, ${round1(n.cy - n.height / 2)})`);
  }
  for (const note of scene.notes.values()) {
    note.cx = note.initialCx;
    note.cy = note.initialCy;
    note.moved = false;
    note.el.setAttribute('transform', `translate(${round1(note.cx - note.width / 2)}, ${round1(note.cy - note.height / 2)})`);
  }
  for (const c of scene.clusters.values()) {
    c.rect = { ...c.initialRect };
    c.moved = false;
    applyClusterRectToDom(c);
  }
  scene.svgEl.setAttribute(
    'viewBox',
    `${scene.initialViewBox.x} ${scene.initialViewBox.y} ${scene.initialViewBox.width} ${scene.initialViewBox.height}`
  );
  scene.svgEl.setAttribute('width', String(scene.initialViewBox.width));
  scene.svgEl.setAttribute('height', String(scene.initialViewBox.height));
  updateSceneEdgesAndHandles(scene, waypointsByEdge, null);
  updateNoteLinks(scene);
}

export function copySceneStateToTarget(
  sourceScene: PkgSceneGraph,
  targetScene: PkgSceneGraph,
  waypointsByEdge: Map<string, Point[]>
): void {
  for (const [id, n] of sourceScene.nodes.entries()) {
    const pn = targetScene.nodes.get(id);
    if (pn) {
      pn.cx = n.cx;
      pn.cy = n.cy;
      pn.moved = n.moved;
      pn.el.setAttribute('transform', `translate(${round1(pn.cx - pn.width / 2)}, ${round1(pn.cy - pn.height / 2)})`);
    }
  }
  for (const [id, note] of sourceScene.notes.entries()) {
    const pnote = targetScene.notes.get(id);
    if (pnote) {
      pnote.cx = note.cx;
      pnote.cy = note.cy;
      pnote.moved = note.moved;
      pnote.el.setAttribute('transform', `translate(${round1(pnote.cx - pnote.width / 2)}, ${round1(pnote.cy - pnote.height / 2)})`);
    }
  }
  for (const [id, c] of sourceScene.clusters.entries()) {
    const pc = targetScene.clusters.get(id);
    if (pc && pc.isEmpty) {
      pc.rect = { ...c.rect };
      pc.moved = c.moved;
    }
  }
  recomputeClustersBottomUp(targetScene);
  updateSceneEdgesAndHandles(targetScene, waypointsByEdge, null);
  updateNoteLinks(targetScene);
  expandViewBoxToFit(targetScene, waypointsByEdge);
}

export function resolveDragTargetFromElement(rawTarget: Element): CanvasDragTarget | null {
  const handle = rawTarget.closest('[data-lucivo-edge-handle]');
  if (handle) {
    const key = handle.getAttribute('data-lucivo-edge-handle') || '';
    const parsedIdx = parseInt(handle.getAttribute('data-lucivo-wp-index') || '0', 10);
    const idx = Number.isFinite(parsedIdx) && parsedIdx >= 0 ? parsedIdx : 0;
    if (key) return { kind: 'edge-handle', id: key, waypointIndex: idx };
  }
  const edgeHit = rawTarget.closest('[data-lucivo-edge-hit]');
  if (edgeHit) {
    const key = edgeHit.getAttribute('data-lucivo-edge-hit') || '';
    if (key) return { kind: 'edge', id: key };
  }
  const noteEl = rawTarget.closest('g.puml-note[data-lucivo-note-id]');
  if (noteEl) {
    const id = noteEl.getAttribute('data-lucivo-note-id') || '';
    if (id) return { kind: 'node', id };
  }
  const nodeEl = rawTarget.closest('g.puml-pkg-node[data-lucivo-node-id]');
  if (nodeEl) {
    const id = nodeEl.getAttribute('data-lucivo-node-id') || '';
    if (id) return { kind: 'node', id };
  }
  const clusterDrag = rawTarget.closest('[data-lucivo-cluster-drag]');
  if (clusterDrag) {
    const id = clusterDrag.getAttribute('data-lucivo-cluster-drag') || '';
    if (id) return { kind: 'cluster', id };
  }
  return null;
}
