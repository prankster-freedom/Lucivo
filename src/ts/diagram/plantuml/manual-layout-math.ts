/* ==========================================================================
   PlantUML パッケージ図 手動レイアウト 純粋幾何・状態計算ヘルパー（DD-PLANTUML-023〜024）
   ・DOM 非依存の viewBox 解析・拡張計算、クラスタ外枠/タブ形状計算
   ・ボトムアップ親枠伸縮計算、子孫収集、レイアウト永続化ペイロード生成
   ========================================================================== */
import type { BoxRect, LucivoDiagramLayoutV1, LucivoEdgeLayoutV1, Point } from '../layout-core/types';
import { deriveLucivoLayoutFileName } from '../layout-core/persistence';

export const MANUAL_PKG_PAD_X = 24;
export const MANUAL_PKG_PAD_TOP = 24;
export const MANUAL_PKG_PAD_BOTTOM = 24;

export interface ParsedViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ClusterDomGeometry {
  mode: 'tabbed' | 'frame' | 'plain';
  body: BoxRect;
  tabPath?: string;
  hit?: BoxRect;
  title: Point;
}

export interface ClusterHierarchyNode {
  id: string;
  parentId: string | null;
  isEmpty: boolean;
  childNodeIds: string[];
  childClusterIds: string[];
}

export interface DescendantIdCollection {
  nodeIds: string[];
  emptyClusterIds: string[];
  allClusterIds: Set<string>;
}

export interface ManualNodeData {
  id: string;
  cx: number;
  cy: number;
  moved: boolean;
}

export interface ManualClusterData {
  id: string;
  isEmpty: boolean;
  rect: BoxRect;
  moved: boolean;
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function parseViewBoxString(raw: string | null): ParsedViewBox {
  const parts = (raw || '').trim().split(/[\s,]+/).map(Number);
  if (parts.length === 4 && parts.every(Number.isFinite)) {
    return { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
  }
  return { x: 0, y: 0, width: 600, height: 400 };
}

export function isTabbedClusterKind(kind: string): boolean {
  return kind === 'package' || kind === 'folder' || kind === 'namespace';
}

export function buildFolderTabPath(x: number, y: number, tabW: number, tabH: number): string {
  const r = 6;
  return `M ${x} ${y + tabH} L ${x} ${y + r} Q ${x} ${y} ${x + r} ${y} L ${x + tabW - r} ${y} Q ${x + tabW} ${y} ${x + tabW} ${y + r} L ${x + tabW} ${y + tabH} Z`;
}

export function buildFrameNotchPath(x: number, y: number, tabW: number, tabH: number): string {
  return `M ${round1(x)} ${round1(y + tabH)} L ${round1(x + tabW - 10)} ${round1(y + tabH)} L ${round1(x + tabW)} ${round1(y + tabH - 10)} L ${round1(x + tabW)} ${round1(y)}`;
}

export function computeClusterRectFromBody(
  bx: number,
  by: number,
  bw: number,
  bh: number,
  kind: string,
  tabH: number
): BoxRect | null {
  if (!Number.isFinite(bw) || !Number.isFinite(bh) || bw <= 0 || bh <= 0) return null;
  if (isTabbedClusterKind(kind)) {
    return { x: bx, y: by - tabH, width: bw, height: bh + tabH };
  }
  return { x: bx, y: by, width: bw, height: bh };
}

export function computeClusterDomGeometry(
  r: BoxRect,
  kind: string,
  tabWidth: number,
  tabHeight: number
): ClusterDomGeometry {
  const tabW = Math.min(Math.max(48, r.width - 12), tabWidth);
  const tabH = tabHeight;

  if (isTabbedClusterKind(kind)) {
    return {
      mode: 'tabbed',
      body: {
        x: round1(r.x),
        y: round1(r.y + tabH),
        width: round1(r.width),
        height: round1(Math.max(20, r.height - tabH))
      },
      tabPath: buildFolderTabPath(round1(r.x), round1(r.y), round1(tabW), tabH),
      title: { x: round1(r.x + 12), y: round1(r.y + 18) }
    };
  }

  if (kind === 'frame') {
    return {
      mode: 'frame',
      body: {
        x: round1(r.x),
        y: round1(r.y),
        width: round1(r.width),
        height: round1(r.height)
      },
      tabPath: buildFrameNotchPath(r.x, r.y, tabW, tabH),
      title: { x: round1(r.x + 12), y: round1(r.y + 18) }
    };
  }

  return {
    mode: 'plain',
    body: {
      x: round1(r.x),
      y: round1(r.y),
      width: round1(r.width),
      height: round1(r.height)
    },
    hit: {
      x: round1(r.x),
      y: round1(r.y),
      width: round1(r.width),
      height: tabH
    },
    title: { x: round1(r.x + 14), y: round1(r.y + 20) }
  };
}

export function collectClusterDescendantIds<T extends ClusterHierarchyNode>(
  clusters: Map<string, T>,
  clusterId: string
): DescendantIdCollection {
  const nodeIds: string[] = [];
  const emptyClusterIds: string[] = [];
  const allClusterIds = new Set<string>();
  const walk = (cid: string) => {
    if (allClusterIds.has(cid)) return;
    allClusterIds.add(cid);
    const c = clusters.get(cid);
    if (!c) return;
    if (c.isEmpty) {
      emptyClusterIds.push(cid);
    }
    for (const nid of c.childNodeIds) nodeIds.push(nid);
    for (const ccid of c.childClusterIds) walk(ccid);
  };
  walk(clusterId);
  return { nodeIds, emptyClusterIds, allClusterIds };
}

export function sortClustersBottomUp<T extends { id: string; parentId: string | null }>(
  clusters: Map<string, T>
): T[] {
  const depthOf = (cid: string): number => {
    let d = 0;
    let curr = clusters.get(cid)?.parentId || null;
    while (curr && d < 32) {
      d++;
      curr = clusters.get(curr)?.parentId || null;
    }
    return d;
  };
  return Array.from(clusters.values()).sort((a, b) => depthOf(b.id) - depthOf(a.id));
}

export function computeParentClusterRect(
  childRects: BoxRect[],
  tabWidth: number,
  tabHeight: number
): BoxRect | null {
  if (childRects.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of childRects) {
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.width > maxX) maxX = r.x + r.width;
    if (r.y + r.height > maxY) maxY = r.y + r.height;
  }
  const x = minX - MANUAL_PKG_PAD_X;
  const y = minY - tabHeight - MANUAL_PKG_PAD_TOP;
  const width = Math.max(tabWidth + 32, (maxX - minX) + MANUAL_PKG_PAD_X * 2);
  const height = (maxY - minY) + tabHeight + MANUAL_PKG_PAD_TOP + MANUAL_PKG_PAD_BOTTOM;
  return { x: round1(x), y: round1(y), width: round1(width), height: round1(height) };
}

export function computeClusterEntityBox(cluster: {
  kind: string;
  rect: BoxRect;
  initialRect: BoxRect;
  tabHeight: number;
  moved: boolean;
}): { rect: BoxRect; moved: boolean } {
  const moved = cluster.moved
    || Math.abs(cluster.rect.x - cluster.initialRect.x) > 0.5
    || Math.abs(cluster.rect.y - cluster.initialRect.y) > 0.5
    || Math.abs(cluster.rect.width - cluster.initialRect.width) > 0.5
    || Math.abs(cluster.rect.height - cluster.initialRect.height) > 0.5;
  const rect: BoxRect = isTabbedClusterKind(cluster.kind)
    ? {
        x: cluster.rect.x,
        y: cluster.rect.y + cluster.tabHeight,
        width: cluster.rect.width,
        height: Math.max(20, cluster.rect.height - cluster.tabHeight)
      }
    : cluster.rect;
  return { rect, moved };
}

export function computeExpandedViewBox(
  initialViewBox: ParsedViewBox,
  nodeRects: BoxRect[],
  noteRects: BoxRect[],
  clusterRects: BoxRect[],
  pad = 28,
  waypointPoints: Iterable<Point> = []
): ParsedViewBox {
  let minX = initialViewBox.x;
  let minY = initialViewBox.y;
  let maxX = initialViewBox.x + initialViewBox.width;
  let maxY = initialViewBox.y + initialViewBox.height;

  for (const r of nodeRects) {
    minX = Math.min(minX, r.x - pad);
    minY = Math.min(minY, r.y - pad);
    maxX = Math.max(maxX, r.x + r.width + pad);
    maxY = Math.max(maxY, r.y + r.height + pad);
  }
  for (const r of noteRects) {
    minX = Math.min(minX, r.x - pad);
    minY = Math.min(minY, r.y - pad);
    maxX = Math.max(maxX, r.x + r.width + pad);
    maxY = Math.max(maxY, r.y + r.height + pad);
  }
  for (const r of clusterRects) {
    minX = Math.min(minX, r.x - pad);
    minY = Math.min(minY, r.y - pad);
    maxX = Math.max(maxX, r.x + r.width + pad);
    maxY = Math.max(maxY, r.y + r.height + pad);
  }
  for (const pt of waypointPoints) {
    minX = Math.min(minX, pt.x - pad);
    minY = Math.min(minY, pt.y - pad);
    maxX = Math.max(maxX, pt.x + pad);
    maxY = Math.max(maxY, pt.y + pad);
  }

  return {
    x: Math.floor(minX),
    y: Math.floor(minY),
    width: Math.ceil(maxX - minX),
    height: Math.ceil(maxY - minY)
  };
}

export function buildManualLayoutPayload(
  nodes: Iterable<ManualNodeData>,
  notes: Iterable<ManualNodeData>,
  clusters: Iterable<ManualClusterData>,
  waypointsByEdge: Map<string, Point[]>
): LucivoDiagramLayoutV1 | null {
  const nodeMap: Record<string, Point> = {};
  for (const n of nodes) {
    if (n.moved) {
      nodeMap[n.id] = { x: round1(n.cx), y: round1(n.cy) };
    }
  }
  for (const note of notes) {
    if (note.moved) {
      nodeMap[note.id] = { x: round1(note.cx), y: round1(note.cy) };
    }
  }
  for (const c of clusters) {
    if (c.isEmpty && c.moved) {
      nodeMap[c.id] = {
        x: round1(c.rect.x + c.rect.width / 2),
        y: round1(c.rect.y + c.rect.height / 2)
      };
    }
  }
  const edges: Record<string, LucivoEdgeLayoutV1> = {};
  for (const [key, wps] of waypointsByEdge.entries()) {
    if (wps.length > 0) {
      edges[key] = { waypoints: wps.map(p => ({ x: round1(p.x), y: round1(p.y) })) };
    }
  }
  if (Object.keys(nodeMap).length === 0 && Object.keys(edges).length === 0) return null;
  return {
    v: 1,
    diagram: 'plantuml-package',
    nodes: nodeMap,
    ...(Object.keys(edges).length > 0 ? { edges } : {})
  };
}

export function resolveExportLayoutFileName(
  layoutPath: string | undefined,
  documentFileName: string | undefined
): string {
  return layoutPath
    ? (layoutPath.split(/[\\/]/).pop() || deriveLucivoLayoutFileName(documentFileName))
    : deriveLucivoLayoutFileName(documentFileName);
}

export function translatePoints(points: Point[], dx: number, dy: number): Point[] {
  return points.map(p => ({ x: round1(p.x + dx), y: round1(p.y + dy) }));
}

export function translateWaypointAt(points: Point[], index: number, dx: number, dy: number): Point[] {
  return points.map((p, idx) =>
    idx === index ? { x: round1(p.x + dx), y: round1(p.y + dy) } : { ...p }
  );
}
