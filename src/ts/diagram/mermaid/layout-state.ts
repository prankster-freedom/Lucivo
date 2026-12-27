/* ==========================================================================
   Mermaid 手動レイアウト純粋状態・幾何・永続化ヘルパー（ARC-MERMAID-008, DD-MERMAID-102〜104）
   ・DOM 非依存の純粋計算（座標丸め、経由点挿入/移動/削除、ドラッグ座標解決、
     viewBox 拡張、並列エッジレーン計算、初期レイアウト部分適用）を集約
   ・インメモリのセッション編集／ドキュメントバンドル保持も管理し、L1 単体テスト可能にする
   ========================================================================== */
import type {
  LucivoDiagramLayoutV1,
  LucivoEdgeLayoutV1,
  Point
} from '../layout-core/types';
import { safePositiveDiv } from '../../utils/safe-math';
import { rectFromCenter } from '../layout-core/geometry';
import {
  deriveLucivoLayoutFileName,
  parseExternalLayoutBundle,
  parseExternalLayoutJson,
  parseInlineLayoutComment,
  serializeExternalLayoutBundle,
  upsertInlineLayoutComment
} from '../layout-core/persistence';
import type { CanvasDragTarget } from '../layout-core/canvas-drag';
import type { MermaidEditableKind } from './stamp';

export interface ParsedViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NodeGeometrySnapshot {
  id: string;
  cx: number;
  cy: number;
  initialCx: number;
  initialCy: number;
  width: number;
  height: number;
}

export interface ClusterGeometrySnapshot {
  id: string;
  rect: { x: number; y: number; width: number; height: number };
  childNodeIds: string[];
  childClusterIds?: string[];
}

export interface EdgeEndpointSnapshot {
  key: string;
  index: number;
  srcId: string | null;
  dstId: string | null;
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function parseViewBoxString(rawAttr: string | null | undefined): ParsedViewBox | null {
  const raw = (rawAttr || '').trim().split(/[\s,]+/).map(Number);
  if (raw.length === 4 && raw.every(Number.isFinite)) {
    return { x: raw[0], y: raw[1], width: raw[2], height: raw[3] };
  }
  return null;
}

export function nearestEntityId(
  pt: Point,
  nodes: Map<string, Pick<NodeGeometrySnapshot, 'id' | 'cx' | 'cy' | 'width' | 'height'>>,
  clusters: Map<string, Pick<ClusterGeometrySnapshot, 'id' | 'rect'>>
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

export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, safePositiveDiv((p.x - a.x) * dx + (p.y - a.y) * dy, lenSq, 0)));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

export function findNearestWaypointIndex(existing: Point[], pt: Point, maxDist = 36): number {
  let nearestIdx = -1;
  let nearestDist = maxDist;
  existing.forEach((wp, idx) => {
    const d = Math.hypot(wp.x - pt.x, wp.y - pt.y);
    if (d < nearestDist) {
      nearestDist = d;
      nearestIdx = idx;
    }
  });
  return nearestIdx;
}

export function insertWaypointAtNearestSegment(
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

export function cloneEdgeWaypoints(map: Record<string, Point[]>): Record<string, Point[]> {
  const out: Record<string, Point[]> = {};
  for (const [k, list] of Object.entries(map)) {
    if (list && list.length > 0) {
      out[k] = list.map(p => ({ x: round1(p.x), y: round1(p.y) }));
    }
  }
  return out;
}

export function moveWaypointAt(
  baseEdges: Record<string, Point[]>,
  edgeKey: string,
  waypointIdx: number,
  delta: Point
): Record<string, Point[]> {
  const nextEdges = cloneEdgeWaypoints(baseEdges);
  const list = nextEdges[edgeKey];
  if (list && list[waypointIdx]) {
    list[waypointIdx] = {
      x: round1(list[waypointIdx].x + delta.x),
      y: round1(list[waypointIdx].y + delta.y)
    };
  }
  return nextEdges;
}

export function removeWaypointAt(
  currentEdges: Record<string, Point[]>,
  edgeKey: string,
  waypointIdx: number
): { nextEdges: Record<string, Point[]>; removed: boolean; becameEmpty: boolean } {
  const nextEdges = cloneEdgeWaypoints(currentEdges);
  const list = nextEdges[edgeKey];
  if (!list || waypointIdx < 0 || waypointIdx >= list.length) {
    return { nextEdges, removed: false, becameEmpty: false };
  }
  list.splice(waypointIdx, 1);
  let becameEmpty = false;
  if (list.length === 0) {
    delete nextEdges[edgeKey];
    becameEmpty = true;
  }
  return { nextEdges, removed: true, becameEmpty };
}

export function resolveTargetPositions(
  nodes: Map<string, Pick<NodeGeometrySnapshot, 'initialCx' | 'initialCy'>>,
  clusters: Map<string, Pick<ClusterGeometrySnapshot, 'childNodeIds'>>,
  target: CanvasDragTarget,
  baseSnapshot: Record<string, Point>,
  delta: Point
): Record<string, Point> {
  const next: Record<string, Point> = { ...baseSnapshot };
  if (target.kind === 'node') {
    const node = nodes.get(target.id);
    if (node) {
      const base = baseSnapshot[target.id] || { x: node.initialCx, y: node.initialCy };
      next[target.id] = { x: round1(base.x + delta.x), y: round1(base.y + delta.y) };
    }
    return next;
  }

  if (target.kind === 'cluster') {
    // クラスター見出しドラッグ: 所属する全子孫ノードを一括移動
    const cluster = clusters.get(target.id);
    if (!cluster) return next;
    for (const nid of cluster.childNodeIds) {
      const node = nodes.get(nid);
      if (!node) continue;
      const base = baseSnapshot[nid] || { x: node.initialCx, y: node.initialCy };
      next[nid] = { x: round1(base.x + delta.x), y: round1(base.y + delta.y) };
    }
  }
  return next;
}

export function resolveClusterEdgeWaypoints(
  clusters: Map<string, Pick<ClusterGeometrySnapshot, 'childNodeIds' | 'childClusterIds'>>,
  edges: EdgeEndpointSnapshot[],
  clusterId: string,
  baseEdges: Record<string, Point[]>,
  delta: Point
): Record<string, Point[]> {
  const next = cloneEdgeWaypoints(baseEdges);
  const cluster = clusters.get(clusterId);
  if (!cluster) return next;
  const memberSet = new Set<string>();
  const visitedClusters = new Set<string>();
  const collectClusterMembers = (cid: string) => {
    if (visitedClusters.has(cid)) return;
    visitedClusters.add(cid);
    memberSet.add(cid);
    const c = clusters.get(cid);
    if (!c) return;
    for (const nid of c.childNodeIds) memberSet.add(nid);
    for (const ccid of c.childClusterIds || []) {
      memberSet.add(ccid);
      collectClusterMembers(ccid);
    }
  };
  collectClusterMembers(clusterId);
  for (const edge of edges) {
    if (!edge.srcId || !edge.dstId) continue;
    if (memberSet.has(edge.srcId) && memberSet.has(edge.dstId) && next[edge.key]) {
      next[edge.key] = next[edge.key].map(p => ({ x: round1(p.x + delta.x), y: round1(p.y + delta.y) }));
    }
  }
  return next;
}

export function buildEdgePairGroups(edges: EdgeEndpointSnapshot[]): Map<string, number[]> {
  const pairGroups = new Map<string, number[]>();
  for (const edge of edges) {
    if (!edge.srcId || !edge.dstId) continue;
    const pairKey = edge.srcId < edge.dstId ? `${edge.srcId}\0${edge.dstId}` : `${edge.dstId}\0${edge.srcId}`;
    const list = pairGroups.get(pairKey) || [];
    list.push(edge.index);
    pairGroups.set(pairKey, list);
  }
  return pairGroups;
}

export function computeParallelEdgeOffset(
  edge: Pick<EdgeEndpointSnapshot, 'index' | 'srcId' | 'dstId'>,
  pairGroups: Map<string, number[]>
): number {
  if (!edge.srcId || !edge.dstId) return 0;
  const pairKey = edge.srcId < edge.dstId ? `${edge.srcId}\0${edge.dstId}` : `${edge.dstId}\0${edge.srcId}`;
  const group = pairGroups.get(pairKey) || [edge.index];
  const orderInGroup = group.indexOf(edge.index);
  return group.length > 1 ? (orderInGroup - (group.length - 1) / 2) * 14 : 0;
}

export function computeManualViewBox(
  initialViewBox: ParsedViewBox,
  nodes: Iterable<Pick<NodeGeometrySnapshot, 'cx' | 'cy' | 'width' | 'height'>>,
  clusters: Iterable<Pick<ClusterGeometrySnapshot, 'rect'>>,
  edgeWaypoints: Record<string, Point[]>,
  pad = 20
): ParsedViewBox {
  let minX = initialViewBox.x;
  let minY = initialViewBox.y;
  let maxX = initialViewBox.x + initialViewBox.width;
  let maxY = initialViewBox.y + initialViewBox.height;
  for (const n of nodes) {
    minX = Math.min(minX, n.cx - n.width / 2 - pad);
    minY = Math.min(minY, n.cy - n.height / 2 - pad);
    maxX = Math.max(maxX, n.cx + n.width / 2 + pad);
    maxY = Math.max(maxY, n.cy + n.height / 2 + pad);
  }
  for (const c of clusters) {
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
  return {
    x: round1(minX),
    y: round1(minY),
    width: round1(maxX - minX),
    height: round1(maxY - minY)
  };
}

export function hasAnyManualChange(
  nodes: Map<string, Pick<NodeGeometrySnapshot, 'initialCx' | 'initialCy'>>,
  currentPositions: Record<string, Point>,
  currentEdgeWaypoints: Record<string, Point[]>
): boolean {
  const anyMovedNode = Object.keys(currentPositions).some(nid => {
    const n = nodes.get(nid);
    const p = currentPositions[nid];
    return Boolean(n && p && Math.hypot(p.x - n.initialCx, p.y - n.initialCy) >= 0.5);
  });
  const anyEdgeWaypoints = Object.keys(currentEdgeWaypoints).length > 0;
  return anyMovedNode || anyEdgeWaypoints;
}

export function filterApplicableInitialLayout(
  initial: LucivoDiagramLayoutV1 | null,
  knownNodeIds: ReadonlySet<string>,
  knownEdgeKeys: ReadonlySet<string>
): {
  positions: Record<string, Point>;
  edgeWaypoints: Record<string, Point[]>;
  hasManualLayout: boolean;
} {
  const positions: Record<string, Point> = {};
  const edgeWaypoints: Record<string, Point[]> = {};
  if (!initial) {
    return { positions, edgeWaypoints, hasManualLayout: false };
  }
  // 部分適用: SVG に存在するノード座標とエッジ経由点のみ採用し、未登録要素は自動配置を維持
  for (const [nid, pt] of Object.entries(initial.nodes || {})) {
    if (knownNodeIds.has(nid)) {
      positions[nid] = { x: round1(pt.x), y: round1(pt.y) };
    }
  }
  for (const [ekey, edgeCfg] of Object.entries(initial.edges || {})) {
    if (knownEdgeKeys.has(ekey) && edgeCfg?.waypoints?.length) {
      edgeWaypoints[ekey] = edgeCfg.waypoints.map(pt => ({ x: round1(pt.x), y: round1(pt.y) }));
    }
  }
  const hasManualLayout = Object.keys(positions).length > 0
    || Object.keys(edgeWaypoints).length > 0;
  return { positions, edgeWaypoints, hasManualLayout };
}

export function buildDiagramExportLayout(
  kind: MermaidEditableKind,
  nodes: Iterable<Pick<NodeGeometrySnapshot, 'id' | 'cx' | 'cy'>>,
  edgeWaypoints: Record<string, Point[]>
): LucivoDiagramLayoutV1 {
  const exportedNodes: Record<string, Point> = {};
  for (const n of nodes) {
    exportedNodes[n.id] = { x: round1(n.cx), y: round1(n.cy) };
  }
  const edges: Record<string, LucivoEdgeLayoutV1> = {};
  for (const [ekey, wps] of Object.entries(edgeWaypoints)) {
    if (wps && wps.length > 0) {
      edges[ekey] = { waypoints: wps.map(p => ({ x: round1(p.x), y: round1(p.y) })) };
    }
  }
  return {
    v: 1,
    diagram: kind,
    nodes: exportedNodes,
    ...(Object.keys(edges).length > 0 ? { edges } : {})
  };
}

export function resolveBundleKey(diagramId?: string, diagramIndex?: number): string {
  const idx = Number.isInteger(diagramIndex) ? diagramIndex! : 0;
  return (diagramId && diagramId.trim()) ? diagramId.trim() : `diagram-${idx}`;
}

export function resolveTargetLayoutFileName(layoutPath?: string, documentFileName?: string): string {
  const defaultFileName = deriveLucivoLayoutFileName(documentFileName);
  return layoutPath
    ? (layoutPath.split(/[\\/]/).pop() || defaultFileName)
    : defaultFileName;
}

export function buildInlineUpdatedCode(code: string, layout: LucivoDiagramLayoutV1): string {
  return upsertInlineLayoutComment(code, layout);
}

const sessionEditsByKey = new Map<string, LucivoDiagramLayoutV1>();
const docLayoutsByTargetFile = new Map<string, Map<string, LucivoDiagramLayoutV1>>();

export function clearMermaidLayoutSessionEdits(): void {
  sessionEditsByKey.clear();
  docLayoutsByTargetFile.clear();
}

export function getTargetBundleMap(targetFileName: string): Map<string, LucivoDiagramLayoutV1> {
  let map = docLayoutsByTargetFile.get(targetFileName);
  if (!map) {
    map = new Map<string, LucivoDiagramLayoutV1>();
    docLayoutsByTargetFile.set(targetFileName, map);
  }
  return map;
}

export function mergeExternalBundleIntoTarget(
  targetFileName: string,
  externalLayoutJson?: string
): Map<string, LucivoDiagramLayoutV1> {
  // 既存外部バンドル JSON の他図エントリを保持（一部図のみの再保存時に他図を消さない）
  const targetBundle = getTargetBundleMap(targetFileName);
  const loadedBundle = parseExternalLayoutBundle(externalLayoutJson);
  for (const [k, v] of Object.entries(loadedBundle)) {
    if (!targetBundle.has(k)) {
      targetBundle.set(k, v);
    }
  }
  return targetBundle;
}

export function resolveInitialLayout(
  sessionKey: string,
  externalLayoutJson: string | undefined,
  bundleKey: string,
  code: string
): LucivoDiagramLayoutV1 | null {
  // 優先度: セッション編集 ＞ 外部 JSON（明示 layout= または同名 <base>.lucivo-layout.json） ＞ インラインコメント ＞ 自動配置
  const sessionLayout = sessionEditsByKey.get(sessionKey);
  const externalLayout = parseExternalLayoutJson(externalLayoutJson, bundleKey);
  const inlineLayout = parseInlineLayoutComment(code);
  return sessionLayout || externalLayout || inlineLayout;
}

export function saveLayoutToStores(
  sessionKey: string,
  targetFileName: string,
  bundleKey: string,
  exported: LucivoDiagramLayoutV1
): void {
  sessionEditsByKey.set(sessionKey, exported);
  getTargetBundleMap(targetFileName).set(bundleKey, exported);
}

export function clearLayoutFromStores(
  sessionKey: string,
  targetFileName: string,
  bundleKey: string
): void {
  sessionEditsByKey.delete(sessionKey);
  docLayoutsByTargetFile.get(targetFileName)?.delete(bundleKey);
}

export function exportTargetBundleJson(
  targetFileName: string,
  bundleKey: string,
  currentExportLayout: LucivoDiagramLayoutV1 | null
): string {
  const merged: Record<string, LucivoDiagramLayoutV1> = {};
  const existing = docLayoutsByTargetFile.get(targetFileName);
  if (existing) {
    for (const [k, v] of existing.entries()) {
      merged[k] = v;
    }
  }
  if (currentExportLayout) {
    merged[bundleKey] = currentExportLayout;
  }
  return serializeExternalLayoutBundle(merged);
}
