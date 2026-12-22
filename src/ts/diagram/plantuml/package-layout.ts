/* ==========================================================================
   PlantUML パッケージ図 依存ゼロ自動レイアウト（DD-PLANTUML-021, ARC-PLANTUML-002〜003）
   ・ボトムアップ再帰で多段ネストパッケージの寸法と子配置を算出
   ・関係線に基づくトポロジカル層分け（TB / LR 両対応）
   ・外周クリップによる関係線端点・ラベル・ノート配置
   ========================================================================== */
import type { BoxRect } from './types';
import type {
  PackageContainer,
  PackageElement,
  PackageLayout,
  PackageNote,
  PackageRelation,
  PlantUmlPackageModel,
  PositionedPackageContainer,
  PositionedPackageElement,
  PositionedPackageNote,
  PositionedPackageRelation
} from './package-types';

const CANVAS_MARGIN = 36;
const TITLE_HEIGHT = 36;
const PKG_TAB_HEIGHT = 28;
const PKG_PAD_X = 24;
const PKG_PAD_TOP = 24;
const PKG_PAD_BOTTOM = 24;
const ITEM_GAP_X = 36;
const ITEM_GAP_Y = 34;
const MAX_ITEMS_PER_ROW = 4;

const NODE_MIN_W = 128;
const NODE_MIN_H = 48;
const EMPTY_PKG_MIN_W = 148;
const EMPTY_PKG_MIN_H = 76;

/**
 * 依存ゼロの簡易テキスト幅計測（ASCII と全角/CJK を区別）。
 */
function measureTextWidth(text: string, fontSize = 13): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) {
      units += 0.58;
    } else {
      units += 1.02;
    }
  }
  return Math.ceil(units * fontSize);
}

function measureLines(text: string, fontSize = 13): { lines: string[]; maxWidth: number } {
  const lines = (text || '').split('\n').map(l => l.trimEnd());
  let maxWidth = 0;
  for (const l of lines) {
    const w = measureTextWidth(l, fontSize);
    if (w > maxWidth) maxWidth = w;
  }
  return { lines, maxWidth };
}

function computeTabWidth(container: PackageContainer): number {
  const titleText = container.stereotype
    ? `${container.label} «${container.stereotype}»`
    : container.label;
  return Math.max(96, measureTextWidth(titleText, 13) + 28);
}

function measureElementBox(el: PackageElement): { width: number; height: number; lines: string[] } {
  const { lines, maxWidth } = measureLines(el.label, 13);
  const stereoW = el.stereotype ? measureTextWidth(`«${el.stereotype}»`, 11) : 0;
  const kindBadgeW = el.kind !== 'generic' ? measureTextWidth(`«${el.kind}»`, 10.5) : 0;
  const contentW = Math.max(maxWidth, stereoW, kindBadgeW);
  const width = Math.max(NODE_MIN_W, contentW + 32);
  const hasTopTag = Boolean(el.stereotype || el.kind !== 'generic');
  const height = Math.max(NODE_MIN_H, (hasTopTag ? 18 : 0) + lines.length * 18 + 22);
  return { width, height, lines };
}

interface ChildPlacement {
  kind: 'container' | 'element';
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ContainerSubLayout {
  width: number;
  height: number;
  tabWidth: number;
  isEmpty: boolean;
  children: ChildPlacement[];
}

/**
 * 同一階層のアイテム群を関係線に基づくトポロジカル層へ割り当てる。
 * 循環依存（サイクル）を含む場合も最小入次数・記述順でバックエッジを除去して段階的に層を分ける。
 */
function assignTopologicalRanks(
  itemIds: string[],
  edges: Array<{ from: string; to: string }>
): Map<string, number> {
  const idSet = new Set(itemIds);
  const adj = new Map<string, Set<string>>();
  const indeg = new Map<string, number>();
  for (const id of itemIds) {
    adj.set(id, new Set());
    indeg.set(id, 0);
  }
  for (const e of edges) {
    if (!idSet.has(e.from) || !idSet.has(e.to) || e.from === e.to) continue;
    const set = adj.get(e.from)!;
    if (!set.has(e.to)) {
      set.add(e.to);
      indeg.set(e.to, (indeg.get(e.to) || 0) + 1);
    }
  }

  const ranks = new Map<string, number>();
  const visited = new Set<string>();
  const queue: string[] = [];

  for (const id of itemIds) {
    if ((indeg.get(id) || 0) === 0) {
      queue.push(id);
      ranks.set(id, 0);
    }
  }

  const drainQueue = () => {
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (visited.has(curr)) continue;
      visited.add(curr);
      const currRank = ranks.get(curr) || 0;
      for (const next of adj.get(curr) || []) {
        if (visited.has(next)) continue; // バックエッジは無視
        const prevRank = ranks.get(next) || 0;
        if (currRank + 1 > prevRank) ranks.set(next, currRank + 1);
        const nextIndeg = (indeg.get(next) || 1) - 1;
        indeg.set(next, nextIndeg);
        if (nextIndeg <= 0) queue.push(next);
      }
    }
  };

  drainQueue();

  // サイクルに含まれる未訪問ノードは最小入次数（同率時は記述順）を起点に展開する
  while (visited.size < itemIds.length) {
    let pick: string | null = null;
    let bestIndeg = Infinity;
    for (const id of itemIds) {
      if (visited.has(id)) continue;
      const d = indeg.get(id) || 0;
      if (d < bestIndeg) {
        bestIndeg = d;
        pick = id;
      }
    }
    if (!pick) break;
    if (!ranks.has(pick)) ranks.set(pick, 0);
    queue.push(pick);
    drainQueue();
  }

  return ranks;
}

/**
 * 任意エンティティ ID から、指定コンテナ直下の子アイテム ID へ射影する。
 */
function buildAncestorLookup(
  containers: PackageContainer[],
  elements: PackageElement[]
): Map<string, string | null> {
  const parentOf = new Map<string, string | null>();
  for (const c of containers) parentOf.set(c.id, c.parentId);
  for (const e of elements) parentOf.set(e.id, e.containerId);
  return parentOf;
}

function projectToDirectChild(
  entityId: string,
  targetParentId: string | null,
  parentOf: Map<string, string | null>
): string | null {
  let curr: string | null = entityId;
  const seen = new Set<string>();
  while (curr !== null && !seen.has(curr)) {
    seen.add(curr);
    const p = parentOf.get(curr) ?? null;
    if (p === targetParentId) return curr;
    curr = p;
  }
  return null;
}

/**
 * バリセンター法（上下スイープ）により各層内のアイテム順序を最適化し、エッジ交差を削減する。
 */
function optimizeLayerOrders<T extends { id: string; order: number }>(
  sortedRanks: number[],
  byRank: Map<number, T[]>,
  edges: Array<{ from: string; to: string }>
): void {
  if (sortedRanks.length <= 1 || edges.length === 0) return;

  const rankOf = new Map<string, number>();
  for (const r of sortedRanks) {
    for (const it of byRank.get(r)!) rankOf.set(it.id, r);
  }

  const upNeighbors = new Map<string, string[]>();
  const downNeighbors = new Map<string, string[]>();
  for (const e of edges) {
    const rf = rankOf.get(e.from);
    const rt = rankOf.get(e.to);
    if (rf === undefined || rt === undefined || rf === rt) continue;
    if (rf < rt) {
      const dn = downNeighbors.get(e.from) || [];
      dn.push(e.to);
      downNeighbors.set(e.from, dn);
      const up = upNeighbors.get(e.to) || [];
      up.push(e.from);
      upNeighbors.set(e.to, up);
    } else {
      const dn = downNeighbors.get(e.to) || [];
      dn.push(e.from);
      downNeighbors.set(e.to, dn);
      const up = upNeighbors.get(e.from) || [];
      up.push(e.to);
      upNeighbors.set(e.from, up);
    }
  }

  const indexOf = () => {
    const pos = new Map<string, number>();
    for (const r of sortedRanks) {
      const arr = byRank.get(r)!;
      arr.forEach((it, idx) => pos.set(it.id, idx));
    }
    return pos;
  };

  const sortLayerByNeighbors = (layer: T[], neighborMap: Map<string, string[]>, pos: Map<string, number>) => {
    const scores = new Map<string, number>();
    layer.forEach((it, idx) => {
      const nbs = neighborMap.get(it.id);
      if (!nbs || nbs.length === 0) {
        scores.set(it.id, idx);
        return;
      }
      let sum = 0;
      let cnt = 0;
      for (const nb of nbs) {
        const p = pos.get(nb);
        if (p !== undefined) {
          sum += p;
          cnt++;
        }
      }
      scores.set(it.id, cnt > 0 ? sum / cnt : idx);
    });
    layer.sort((a, b) => {
      const sa = scores.get(a.id) ?? 0;
      const sb = scores.get(b.id) ?? 0;
      if (Math.abs(sa - sb) > 1e-6) return sa - sb;
      return a.order - b.order;
    });
  };

  for (let pass = 0; pass < 4; pass++) {
    // Down-sweep
    for (let i = 1; i < sortedRanks.length; i++) {
      const pos = indexOf();
      sortLayerByNeighbors(byRank.get(sortedRanks[i])!, upNeighbors, pos);
    }
    // Up-sweep
    for (let i = sortedRanks.length - 2; i >= 0; i--) {
      const pos = indexOf();
      sortLayerByNeighbors(byRank.get(sortedRanks[i])!, downNeighbors, pos);
    }
  }
}

/**
 * 同一層のアイテム列を、件数と幅のバランスを考慮して均等に複数行／複数列へ分割する。
 */
function splitBalancedChunks<T extends { width: number; height: number }>(
  items: T[],
  direction: 'TB' | 'LR'
): T[][] {
  if (items.length <= 1) return [items];
  const maxSpan = direction === 'TB' ? 920 : 680;
  const gap = direction === 'TB' ? ITEM_GAP_X : ITEM_GAP_Y;
  const totalSpan = items.reduce((s, it) => s + (direction === 'TB' ? it.width : it.height), 0)
    + Math.max(0, items.length - 1) * gap;
  const chunksByCount = Math.ceil(items.length / MAX_ITEMS_PER_ROW);
  const chunksBySpan = totalSpan > maxSpan ? Math.ceil(totalSpan / maxSpan) : 1;
  const numChunks = Math.min(items.length, Math.max(chunksByCount, chunksBySpan));
  if (numChunks <= 1) return [items];

  const baseSize = Math.floor(items.length / numChunks);
  const remainder = items.length % numChunks;
  const result: T[][] = [];
  let offset = 0;
  for (let i = 0; i < numChunks; i++) {
    const size = baseSize + (i < remainder ? 1 : 0);
    result.push(items.slice(offset, offset + size));
    offset += size;
  }
  return result;
}

function layoutSiblingItems(
  items: Array<{ kind: 'container' | 'element'; id: string; width: number; height: number; order: number }>,
  edges: Array<{ from: string; to: string; labelWidth?: number; labelHeight?: number }>,
  direction: 'TB' | 'LR'
): { width: number; height: number; placements: ChildPlacement[] } {
  if (items.length === 0) {
    return { width: 0, height: 0, placements: [] };
  }

  const ordered = [...items].sort((a, b) => a.order - b.order);
  const ranks = assignTopologicalRanks(ordered.map(it => it.id), edges);

  const byRank = new Map<number, typeof ordered>();
  for (const item of ordered) {
    const r = ranks.get(item.id) || 0;
    const arr = byRank.get(r) || [];
    arr.push(item);
    byRank.set(r, arr);
  }

  const sortedRanks = Array.from(byRank.keys()).sort((a, b) => a - b);
  optimizeLayerOrders(sortedRanks, byRank, edges);

  // ラベル付きエッジの存在に応じて層間ギャップを動的に確保する
  let maxLabelW = 0;
  let maxLabelH = 0;
  for (const e of edges) {
    if (e.labelWidth && e.labelWidth > maxLabelW) maxLabelW = e.labelWidth;
    if (e.labelHeight && e.labelHeight > maxLabelH) maxLabelH = e.labelHeight;
  }
  const layerGapY = maxLabelH > 0 ? Math.max(ITEM_GAP_Y, Math.min(96, maxLabelH + 34)) : ITEM_GAP_Y;
  const layerGapX = maxLabelW > 0 ? Math.max(ITEM_GAP_X, Math.min(148, Math.round(maxLabelW * 0.65) + 30)) : ITEM_GAP_X;

  const placements: ChildPlacement[] = [];

  if (direction === 'TB') {
    const rows: Array<typeof ordered> = [];
    for (const r of sortedRanks) {
      const rowItems = byRank.get(r)!;
      rows.push(...splitBalancedChunks(rowItems, 'TB'));
    }

    const rowDims = rows.map(row => {
      const w = row.reduce((sum, it) => sum + it.width, 0) + Math.max(0, row.length - 1) * ITEM_GAP_X;
      const h = Math.max(...row.map(it => it.height));
      return { w, h };
    });
    const totalW = Math.max(...rowDims.map(d => d.w));
    let curY = 0;
    rows.forEach((row, rIdx) => {
      const { w: rowW, h: rowH } = rowDims[rIdx];
      let curX = Math.round((totalW - rowW) / 2);
      for (const it of row) {
        placements.push({
          kind: it.kind,
          id: it.id,
          x: curX,
          y: curY + Math.round((rowH - it.height) / 2),
          width: it.width,
          height: it.height
        });
        curX += it.width + ITEM_GAP_X;
      }
      curY += rowH + layerGapY;
    });
    const totalH = Math.max(0, curY - layerGapY);
    return { width: totalW, height: totalH, placements };
  }

  // LR: 各層を縦カラムに配置
  const cols: Array<typeof ordered> = [];
  for (const r of sortedRanks) {
    const colItems = byRank.get(r)!;
    cols.push(...splitBalancedChunks(colItems, 'LR'));
  }
  const colDims = cols.map(col => {
    const w = Math.max(...col.map(it => it.width));
    const h = col.reduce((sum, it) => sum + it.height, 0) + Math.max(0, col.length - 1) * ITEM_GAP_Y;
    return { w, h };
  });
  const totalH = Math.max(...colDims.map(d => d.h));
  let curX = 0;
  cols.forEach((col, cIdx) => {
    const { w: colW, h: colH } = colDims[cIdx];
    let curY = Math.round((totalH - colH) / 2);
    for (const it of col) {
      placements.push({
        kind: it.kind,
        id: it.id,
        x: curX + Math.round((colW - it.width) / 2),
        y: curY,
        width: it.width,
        height: it.height
      });
      curY += it.height + ITEM_GAP_Y;
    }
    curX += colW + layerGapX;
  });
  const totalW = Math.max(0, curX - layerGapX);
  return { width: totalW, height: totalH, placements };
}

function clipRectPoint(rect: BoxRect, targetX: number, targetY: number): { x: number; y: number } {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const dx = targetX - cx;
  const dy = targetY - cy;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
    return { x: cx, y: rect.y };
  }
  const hw = rect.width / 2;
  const hh = rect.height / 2;
  const sx = Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : Infinity;
  const sy = Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : Infinity;
  const t = Math.min(sx, sy);
  return {
    x: Math.round((cx + dx * t) * 10) / 10,
    y: Math.round((cy + dy * t) * 10) / 10
  };
}

/**
 * PlantUML パッケージ図モデルから全要素・パッケージ・関係線・ノートの座標を計算する（DD-PLANTUML-021）。
 */
export function layoutPlantUmlPackage(model: PlantUmlPackageModel): PackageLayout {
  const parentOf = buildAncestorLookup(model.containers, model.elements);
  const childContainersByParent = new Map<string | null, PackageContainer[]>();
  const childElementsByParent = new Map<string | null, PackageElement[]>();

  for (const c of model.containers) {
    const arr = childContainersByParent.get(c.parentId) || [];
    arr.push(c);
    childContainersByParent.set(c.parentId, arr);
  }
  for (const e of model.elements) {
    const arr = childElementsByParent.get(e.containerId) || [];
    arr.push(e);
    childElementsByParent.set(e.containerId, arr);
  }

  const elementBoxes = new Map<string, { width: number; height: number; lines: string[] }>();
  for (const e of model.elements) {
    elementBoxes.set(e.id, measureElementBox(e));
  }

  const subLayouts = new Map<string, ContainerSubLayout>();

  const computeSubLayout = (container: PackageContainer): ContainerSubLayout => {
    const cached = subLayouts.get(container.id);
    if (cached) return cached;

    const childConts = childContainersByParent.get(container.id) || [];
    const childElems = childElementsByParent.get(container.id) || [];
    const tabWidth = computeTabWidth(container);

    if (childConts.length === 0 && childElems.length === 0) {
      const emptyLayout: ContainerSubLayout = {
        width: Math.max(EMPTY_PKG_MIN_W, tabWidth + 28),
        height: EMPTY_PKG_MIN_H,
        tabWidth,
        isEmpty: true,
        children: []
      };
      subLayouts.set(container.id, emptyLayout);
      return emptyLayout;
    }

    const items: Array<{ kind: 'container' | 'element'; id: string; width: number; height: number; order: number }> = [];
    for (const cc of childConts) {
      const sub = computeSubLayout(cc);
      items.push({ kind: 'container', id: cc.id, width: sub.width, height: sub.height, order: cc.order });
    }
    for (const ce of childElems) {
      const box = elementBoxes.get(ce.id)!;
      items.push({ kind: 'element', id: ce.id, width: box.width, height: box.height, order: ce.order });
    }

    const measureRelLabel = (rel: PackageRelation) => {
      if (!rel.label) return { labelWidth: 0, labelHeight: 0 };
      const info = measureLines(rel.label, 11.5);
      return {
        labelWidth: info.lines.length > 0 ? info.maxWidth + 14 : 0,
        labelHeight: info.lines.length > 0 ? info.lines.length * 15 + 8 : 0
      };
    };

    const localEdges: Array<{ from: string; to: string; labelWidth?: number; labelHeight?: number }> = [];
    for (const rel of model.relations) {
      const fromChild = projectToDirectChild(rel.from, container.id, parentOf);
      const toChild = projectToDirectChild(rel.to, container.id, parentOf);
      if (fromChild && toChild && fromChild !== toChild) {
        const dims = measureRelLabel(rel);
        localEdges.push({ from: fromChild, to: toChild, ...dims });
      }
    }

    const arranged = layoutSiblingItems(items, localEdges, model.direction);
    const width = Math.max(tabWidth + 32, arranged.width + PKG_PAD_X * 2);
    const height = PKG_TAB_HEIGHT + PKG_PAD_TOP + arranged.height + PKG_PAD_BOTTOM;

    const result: ContainerSubLayout = {
      width,
      height,
      tabWidth,
      isEmpty: false,
      children: arranged.placements
    };
    subLayouts.set(container.id, result);
    return result;
  };

  for (const c of model.containers) {
    computeSubLayout(c);
  }

  // ルートレベル（parentId === null）の配置
  const rootItems: Array<{ kind: 'container' | 'element'; id: string; width: number; height: number; order: number }> = [];
  for (const c of childContainersByParent.get(null) || []) {
    const sub = subLayouts.get(c.id)!;
    rootItems.push({ kind: 'container', id: c.id, width: sub.width, height: sub.height, order: c.order });
  }
  for (const e of childElementsByParent.get(null) || []) {
    const box = elementBoxes.get(e.id)!;
    rootItems.push({ kind: 'element', id: e.id, width: box.width, height: box.height, order: e.order });
  }

  const rootEdges: Array<{ from: string; to: string; labelWidth?: number; labelHeight?: number }> = [];
  for (const rel of model.relations) {
    const fromRoot = projectToDirectChild(rel.from, null, parentOf);
    const toRoot = projectToDirectChild(rel.to, null, parentOf);
    if (fromRoot && toRoot && fromRoot !== toRoot) {
      const info = rel.label ? measureLines(rel.label, 11.5) : { lines: [], maxWidth: 0 };
      rootEdges.push({
        from: fromRoot,
        to: toRoot,
        labelWidth: info.lines.length > 0 ? info.maxWidth + 14 : 0,
        labelHeight: info.lines.length > 0 ? info.lines.length * 15 + 8 : 0
      });
    }
  }

  const rootArranged = layoutSiblingItems(rootItems, rootEdges, model.direction);
  const titleLines = model.title ? model.title.split('\n').map(l => l.trim()).filter(Boolean) : [];
  const titleOffset = titleLines.length > 0 ? TITLE_HEIGHT + (titleLines.length - 1) * 20 : 0;

  const positionedContainers: PositionedPackageContainer[] = [];
  const positionedElements: PositionedPackageElement[] = [];
  const containerById = new Map(model.containers.map(c => [c.id, c]));
  const elementById = new Map(model.elements.map(e => [e.id, e]));

  const placeContainerTree = (containerId: string, absX: number, absY: number, depth: number) => {
    const container = containerById.get(containerId)!;
    const sub = subLayouts.get(containerId)!;
    positionedContainers.push({
      container,
      x: absX,
      y: absY,
      width: sub.width,
      height: sub.height,
      depth,
      tabWidth: Math.min(sub.width - 16, sub.tabWidth),
      tabHeight: PKG_TAB_HEIGHT,
      isEmpty: sub.isEmpty
    });

    const contentOffsetX = absX + PKG_PAD_X;
    const contentOffsetY = absY + PKG_TAB_HEIGHT + PKG_PAD_TOP;
    for (const child of sub.children) {
      if (child.kind === 'container') {
        placeContainerTree(child.id, contentOffsetX + child.x, contentOffsetY + child.y, depth + 1);
      } else {
        const el = elementById.get(child.id)!;
        const box = elementBoxes.get(child.id)!;
        const ex = contentOffsetX + child.x;
        const ey = contentOffsetY + child.y;
        positionedElements.push({
          element: el,
          x: ex,
          y: ey,
          width: box.width,
          height: box.height,
          lines: box.lines,
          cx: ex + box.width / 2,
          cy: ey + box.height / 2
        });
      }
    }
  };

  for (const item of rootArranged.placements) {
    const absX = CANVAS_MARGIN + item.x;
    const absY = CANVAS_MARGIN + titleOffset + item.y;
    if (item.kind === 'container') {
      placeContainerTree(item.id, absX, absY, 0);
    } else {
      const el = elementById.get(item.id)!;
      const box = elementBoxes.get(item.id)!;
      positionedElements.push({
        element: el,
        x: absX,
        y: absY,
        width: box.width,
        height: box.height,
        lines: box.lines,
        cx: absX + box.width / 2,
        cy: absY + box.height / 2
      });
    }
  }

  // ノート配置（既存コンテナ・要素・他ノートとの衝突回避付き）
  const entityBoxMap = new Map<string, BoxRect>();
  for (const pc of positionedContainers) {
    entityBoxMap.set(pc.container.id, { x: pc.x, y: pc.y, width: pc.width, height: pc.height });
  }
  for (const pe of positionedElements) {
    entityBoxMap.set(pe.element.id, { x: pe.x, y: pe.y, width: pe.width, height: pe.height });
  }

  const boxesOverlap = (a: BoxRect, b: BoxRect, pad = 6): boolean => (
    a.x - pad < b.x + b.width
    && a.x + a.width + pad > b.x
    && a.y - pad < b.y + b.height
    && a.y + a.height + pad > b.y
  );

  const solidBoxes: BoxRect[] = [
    ...positionedContainers.map(pc => ({ x: pc.x, y: pc.y, width: pc.width, height: pc.height })),
    ...positionedElements.map(pe => ({ x: pe.x, y: pe.y, width: pe.width, height: pe.height }))
  ];
  let diagramMinX = CANVAS_MARGIN;
  let diagramMinY = CANVAS_MARGIN + titleOffset;
  let diagramMaxX = CANVAS_MARGIN + rootArranged.width;
  let diagramMaxY = CANVAS_MARGIN + titleOffset + rootArranged.height;
  for (const b of solidBoxes) {
    diagramMinX = Math.min(diagramMinX, b.x);
    diagramMinY = Math.min(diagramMinY, b.y);
    diagramMaxX = Math.max(diagramMaxX, b.x + b.width);
    diagramMaxY = Math.max(diagramMaxY, b.y + b.height);
  }

  const positionedNotes: PositionedPackageNote[] = [];
  const noteBoxes: BoxRect[] = [];
  let floatingOffsetY = CANVAS_MARGIN + titleOffset;
  const noteBaseRight = diagramMaxX + 28;

  const isNoteFree = (cand: BoxRect): boolean => {
    for (const b of solidBoxes) {
      if (boxesOverlap(cand, b, 8)) return false;
    }
    for (const nb of noteBoxes) {
      if (boxesOverlap(cand, nb, 8)) return false;
    }
    return true;
  };

  for (const note of model.notes) {
    const { lines, maxWidth } = measureLines(note.text, 12);
    const w = Math.max(120, maxWidth + 24);
    const h = Math.max(38, lines.length * 17 + 18);
    const targetBox = note.targetId ? entityBoxMap.get(note.targetId) : undefined;
    let nx = noteBaseRight;
    let ny = floatingOffsetY;
    let anchorX: number | undefined;
    let anchorY: number | undefined;

    if (targetBox) {
      const candidateFor = (pos: 'right' | 'left' | 'top' | 'bottom', dist: number): BoxRect => {
        if (pos === 'right') {
          return { x: targetBox.x + targetBox.width + dist, y: targetBox.y + Math.round((targetBox.height - h) / 2), width: w, height: h };
        }
        if (pos === 'left') {
          return { x: targetBox.x - w - dist, y: targetBox.y + Math.round((targetBox.height - h) / 2), width: w, height: h };
        }
        if (pos === 'top') {
          return { x: targetBox.x + Math.round((targetBox.width - w) / 2), y: targetBox.y - h - dist, width: w, height: h };
        }
        return { x: targetBox.x + Math.round((targetBox.width - w) / 2), y: targetBox.y + targetBox.height + dist, width: w, height: h };
      };

      const pref = (note.position === 'left' || note.position === 'top' || note.position === 'bottom') ? note.position : 'right';
      const fallbackOrder: Array<'right' | 'left' | 'top' | 'bottom'> = [
        pref,
        ...(['right', 'left', 'top', 'bottom'] as const).filter(p => p !== pref)
      ];

      let chosen: BoxRect | null = null;
      // 1. 希望方向（近接）→ 他方向（近接）
      for (const dir of fallbackOrder) {
        const c = candidateFor(dir, 26);
        if (isNoteFree(c)) {
          chosen = c;
          break;
        }
      }
      // 2. キャンバス外周（希望方向優先で右・左・上・下）へ退避
      if (!chosen) {
        const perimeterCandidates: BoxRect[] = [];
        for (const dir of fallbackOrder) {
          if (dir === 'right') {
            perimeterCandidates.push({ x: diagramMaxX + 28, y: targetBox.y + Math.round((targetBox.height - h) / 2), width: w, height: h });
            for (let step = 1; step <= 6; step++) {
              perimeterCandidates.push({ x: diagramMaxX + 28, y: targetBox.y + step * (h + 14), width: w, height: h });
              perimeterCandidates.push({ x: diagramMaxX + 28, y: targetBox.y - step * (h + 14), width: w, height: h });
            }
          } else if (dir === 'left') {
            perimeterCandidates.push({ x: diagramMinX - w - 28, y: targetBox.y + Math.round((targetBox.height - h) / 2), width: w, height: h });
            for (let step = 1; step <= 6; step++) {
              perimeterCandidates.push({ x: diagramMinX - w - 28, y: targetBox.y + step * (h + 14), width: w, height: h });
              perimeterCandidates.push({ x: diagramMinX - w - 28, y: targetBox.y - step * (h + 14), width: w, height: h });
            }
          } else if (dir === 'top') {
            perimeterCandidates.push({ x: targetBox.x + Math.round((targetBox.width - w) / 2), y: diagramMinY - h - 26, width: w, height: h });
          } else {
            perimeterCandidates.push({ x: targetBox.x + Math.round((targetBox.width - w) / 2), y: diagramMaxY + 26, width: w, height: h });
          }
        }
        for (const c of perimeterCandidates) {
          if (isNoteFree(c)) {
            chosen = c;
            break;
          }
        }
      }
      if (!chosen) {
        chosen = { x: diagramMaxX + 28, y: floatingOffsetY, width: w, height: h };
        floatingOffsetY += h + 16;
      }
      nx = chosen.x;
      ny = chosen.y;
      const clipped = clipRectPoint(targetBox, nx + w / 2, ny + h / 2);
      anchorX = clipped.x;
      anchorY = clipped.y;
    } else {
      let cand: BoxRect = { x: noteBaseRight, y: floatingOffsetY, width: w, height: h };
      let guard = 0;
      while (!isNoteFree(cand) && guard < 20) {
        floatingOffsetY += h + 16;
        cand = { x: noteBaseRight, y: floatingOffsetY, width: w, height: h };
        guard++;
      }
      nx = cand.x;
      ny = cand.y;
      floatingOffsetY = ny + h + 16;
    }

    noteBoxes.push({ x: nx, y: ny, width: w, height: h });
    positionedNotes.push({
      note,
      x: nx,
      y: ny,
      width: w,
      height: h,
      lines,
      anchorX,
      anchorY
    });
  }

  // 左端・上端がはみ出した場合（left / top ノート等）は全体を正座標へシフト
  const shiftAll = (dx: number, dy: number) => {
    if (dx === 0 && dy === 0) return;
    for (const pc of positionedContainers) {
      pc.x += dx;
      pc.y += dy;
    }
    for (const pe of positionedElements) {
      pe.x += dx;
      pe.y += dy;
      pe.cx += dx;
      pe.cy += dy;
    }
    for (const pn of positionedNotes) {
      pn.x += dx;
      pn.y += dy;
      if (pn.anchorX !== undefined) pn.anchorX += dx;
      if (pn.anchorY !== undefined) pn.anchorY += dy;
    }
    entityBoxMap.clear();
    for (const pc of positionedContainers) {
      entityBoxMap.set(pc.container.id, { x: pc.x, y: pc.y, width: pc.width, height: pc.height });
    }
    for (const pe of positionedElements) {
      entityBoxMap.set(pe.element.id, { x: pe.x, y: pe.y, width: pe.width, height: pe.height });
    }
  };

  let minX = CANVAS_MARGIN;
  let minY = CANVAS_MARGIN + titleOffset;
  for (const pc of positionedContainers) {
    if (pc.x < minX) minX = pc.x;
    if (pc.y < minY) minY = pc.y;
  }
  for (const pe of positionedElements) {
    if (pe.x < minX) minX = pe.x;
    if (pe.y < minY) minY = pe.y;
  }
  for (const pn of positionedNotes) {
    if (pn.x < minX) minX = pn.x;
    if (pn.y < minY) minY = pn.y;
  }
  shiftAll(
    minX < CANVAS_MARGIN ? CANVAS_MARGIN - minX : 0,
    minY < CANVAS_MARGIN + titleOffset ? (CANVAS_MARGIN + titleOffset) - minY : 0
  );

  const positionedContainerById = new Map<string, PositionedPackageContainer>(
    positionedContainers.map(pc => [pc.container.id, pc])
  );
  const isTabbedKind = (kind: string): boolean =>
    kind === 'package' || kind === 'folder' || kind === 'namespace';

  const getBodyBox = (id: string): BoxRect | undefined => {
    const pc = positionedContainerById.get(id);
    if (pc) {
      if (isTabbedKind(pc.container.kind)) {
        return {
          x: pc.x,
          y: pc.y + pc.tabHeight,
          width: pc.width,
          height: Math.max(20, pc.height - pc.tabHeight)
        };
      }
      return { x: pc.x, y: pc.y, width: pc.width, height: pc.height };
    }
    return entityBoxMap.get(id);
  };

  const clipEntityPoint = (id: string, targetX: number, targetY: number): { x: number; y: number } => {
    const body = getBodyBox(id)!;
    const clipped = clipRectPoint(body, targetX, targetY);
    const pc = positionedContainerById.get(id);
    if (pc && isTabbedKind(pc.container.kind)) {
      const tabW = Math.min(pc.width - 12, pc.tabWidth);
      if (Math.abs(clipped.y - body.y) < 0.6 && clipped.x <= pc.x + tabW) {
        return clipRectPoint({ x: pc.x, y: pc.y, width: pc.width, height: pc.height }, targetX, targetY);
      }
    }
    return clipped;
  };

  const getAncestors = (entityId: string): Set<string> => {
    const set = new Set<string>([entityId]);
    let curr: string | null = parentOf.get(entityId) ?? null;
    while (curr !== null && !set.has(curr)) {
      set.add(curr);
      curr = parentOf.get(curr) ?? null;
    }
    return set;
  };

  const segHitsBox = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    r: BoxRect,
    shrink = 2
  ): boolean => {
    const minBx = r.x + shrink;
    const maxBx = r.x + r.width - shrink;
    const minBy = r.y + shrink;
    const maxBy = r.y + r.height - shrink;
    if (minBx >= maxBx || minBy >= maxBy) return false;
    const dx = x2 - x1;
    const dy = y2 - y1;
    let t0 = 0;
    let t1 = 1;
    const checks: Array<[number, number]> = [
      [-dx, x1 - minBx],
      [dx, maxBx - x1],
      [-dy, y1 - minBy],
      [dy, maxBy - y1]
    ];
    for (const [p, q] of checks) {
      if (Math.abs(p) < 1e-9) {
        if (q < 0) return false;
      } else {
        const t = q / p;
        if (p < 0) {
          if (t > t1) return false;
          if (t > t0) t0 = t;
        } else {
          if (t < t0) return false;
          if (t < t1) t1 = t;
        }
      }
    }
    return t0 <= t1;
  };

  const quadPoint = (
    p1: { x: number; y: number },
    c: { x: number; y: number },
    p2: { x: number; y: number },
    t: number
  ): { x: number; y: number } => {
    const u = 1 - t;
    return {
      x: u * u * p1.x + 2 * u * t * c.x + t * t * p2.x,
      y: u * u * p1.y + 2 * u * t * c.y + t * t * p2.y
    };
  };

  const countCurveObstacleHits = (
    p1: { x: number; y: number },
    c: { x: number; y: number },
    p2: { x: number; y: number },
    curved: boolean,
    obstacles: BoxRect[]
  ): number => {
    if (obstacles.length === 0) return 0;
    const steps = curved ? 14 : 6;
    let hits = 0;
    for (const obs of obstacles) {
      let prev = p1;
      let hit = false;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const curr = curved
          ? quadPoint(p1, c, p2, t)
          : { x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t };
        if (s > 1 && s < steps && segHitsBox(prev.x, prev.y, curr.x, curr.y, obs, 2)) {
          hit = true;
          break;
        }
        prev = curr;
      }
      if (hit) hits++;
    }
    return hits;
  };

  const allNamedBoxes: Array<{ id: string; rect: BoxRect }> = [
    ...positionedContainers.map(pc => ({ id: pc.container.id, rect: { x: pc.x, y: pc.y, width: pc.width, height: pc.height } })),
    ...positionedElements.map(pe => ({ id: pe.element.id, rect: { x: pe.x, y: pe.y, width: pe.width, height: pe.height } }))
  ];

  // 関係線レイアウト（障害物回避カーブ＋多重エッジ分離）
  const pairCount = new Map<string, number>();
  const pairSeen = new Map<string, number>();
  for (const rel of model.relations) {
    const k = [rel.from, rel.to].sort().join('::');
    pairCount.set(k, (pairCount.get(k) || 0) + 1);
  }

  const positionedRelations: PositionedPackageRelation[] = [];
  let routeSideCounter = 0;

  for (const rel of model.relations) {
    const fromBox = getBodyBox(rel.from);
    const toBox = getBodyBox(rel.to);
    if (!fromBox || !toBox) continue;

    const fromCx = fromBox.x + fromBox.width / 2;
    const fromCy = fromBox.y + fromBox.height / 2;
    const toCx = toBox.x + toBox.width / 2;
    const toCy = toBox.y + toBox.height / 2;

    let p1 = clipEntityPoint(rel.from, toCx, toCy);
    let p2 = clipEntityPoint(rel.to, fromCx, fromCy);

    const k = [rel.from, rel.to].sort().join('::');
    const totalForPair = pairCount.get(k) || 1;
    const idxForPair = pairSeen.get(k) || 0;
    pairSeen.set(k, idxForPair + 1);

    const labelInfo = rel.label ? measureLines(rel.label, 11.5) : { lines: [], maxWidth: 0 };
    const labelWidth = labelInfo.lines.length > 0 ? labelInfo.maxWidth + 14 : 0;
    const labelHeight = labelInfo.lines.length > 0 ? labelInfo.lines.length * 15 + 8 : 0;

    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    const offsetIndex = idxForPair - (totalForPair - 1) / 2;
    let curved = totalForPair > 1;
    const pairStep = Math.max(46, labelHeight + 24);
    let cx = Math.round((midX + nx * (curved ? offsetIndex * pairStep : 0)) * 10) / 10;
    let cy = Math.round((midY + ny * (curved ? offsetIndex * pairStep : 0)) * 10) / 10;

    // 端点およびその祖先以外のボックスを障害物として収集
    const ignored = new Set<string>([...getAncestors(rel.from), ...getAncestors(rel.to)]);
    const obstacles = allNamedBoxes.filter(b => !ignored.has(b.id)).map(b => b.rect);

    const initialHits = countCurveObstacleHits(p1, { x: cx, y: cy }, p2, curved, obstacles);
    if (initialHits > 0) {
      // 障害物に当たらない最短の二次ベジェ制御点を探索する
      const hitBoxes = obstacles.filter(obs => countCurveObstacleHits(p1, { x: cx, y: cy }, p2, curved, [obs]) > 0);
      let obsMinX = Infinity;
      let obsMaxX = -Infinity;
      let obsMinY = Infinity;
      let obsMaxY = -Infinity;
      for (const hb of hitBoxes) {
        obsMinX = Math.min(obsMinX, hb.x);
        obsMaxX = Math.max(obsMaxX, hb.x + hb.width);
        obsMinY = Math.min(obsMinY, hb.y);
        obsMaxY = Math.max(obsMaxY, hb.y + hb.height);
      }

      const candidates: Array<{ x: number; y: number }> = [];
      const signPref = routeSideCounter % 2 === 0 ? 1 : -1;
      for (const mag of [56, 96, 140, 195, 260, 340, 440]) {
        candidates.push({ x: midX + nx * mag * signPref, y: midY + ny * mag * signPref });
        candidates.push({ x: midX - nx * mag * signPref, y: midY - ny * mag * signPref });
      }
      // 障害物群の外周を回り込む明示候補（2倍の振れ幅で二次ベジェ頂点を障害物外へ出す）
      if (Number.isFinite(obsMinX)) {
        const margin = 28 + (routeSideCounter % 3) * 14;
        candidates.push({ x: 2 * (obsMinX - margin) - midX, y: midY });
        candidates.push({ x: 2 * (obsMaxX + margin) - midX, y: midY });
        candidates.push({ x: midX, y: 2 * (obsMinY - margin) - midY });
        candidates.push({ x: midX, y: 2 * (obsMaxY + margin) - midY });
      }
      // キャンバス全体の左右・上下外側レーンも最終候補に追加（複数段階の張り出しで中段の角も確実に回避）
      for (const scale of [2.0, 2.8, 3.6]) {
        const outerMargin = 34 + (routeSideCounter % 4) * 18;
        const leftX = diagramMinX - outerMargin;
        const rightX = diagramMaxX + outerMargin;
        const topY = diagramMinY - outerMargin;
        const bottomY = diagramMaxY + outerMargin;
        candidates.push({ x: scale * leftX - (scale - 1) * midX, y: midY });
        candidates.push({ x: scale * rightX - (scale - 1) * midX, y: midY });
        candidates.push({ x: midX, y: scale * topY - (scale - 1) * midY });
        candidates.push({ x: midX, y: scale * bottomY - (scale - 1) * midY });
      }

      let bestCand: { x: number; y: number; p1: { x: number; y: number }; p2: { x: number; y: number }; hits: number; cost: number } | null = null;
      for (const cand of candidates) {
        const np1 = clipEntityPoint(rel.from, cand.x, cand.y);
        const np2 = clipEntityPoint(rel.to, cand.x, cand.y);
        const hits = countCurveObstacleHits(np1, cand, np2, true, obstacles);
        const dist = Math.hypot(cand.x - midX, cand.y - midY);
        const cost = hits * 10000 + dist;
        if (!bestCand || cost < bestCand.cost) {
          bestCand = { x: cand.x, y: cand.y, p1: np1, p2: np2, hits, cost };
          if (hits === 0 && dist <= 160) break;
        }
      }

      if (bestCand && bestCand.hits < initialHits) {
        curved = true;
        cx = Math.round(bestCand.x * 10) / 10;
        cy = Math.round(bestCand.y * 10) / 10;
        p1 = bestCand.p1;
        p2 = bestCand.p2;
        routeSideCounter++;
      }
    }

    // 二次ベジェ曲線上の真の中点（t=0.5）をラベル初期位置とする
    const curveMid = curved ? quadPoint(p1, { x: cx, y: cy }, p2, 0.5) : { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };

    positionedRelations.push({
      relation: rel,
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      cx,
      cy,
      labelX: Math.round(curveMid.x * 10) / 10,
      labelY: Math.round(curveMid.y * 10) / 10,
      labelLines: labelInfo.lines,
      labelWidth,
      labelHeight,
      curved
    });
  }

  // エッジラベル衝突回避（ラベル同士＆ラベル vs ノード矩形の重なり解消）
  const leafNodeBoxes: BoxRect[] = positionedElements.map(pe => ({
    x: pe.x,
    y: pe.y,
    width: pe.width,
    height: pe.height
  }));

  const labeledRels = positionedRelations.filter(pr => pr.labelWidth > 0 && pr.labelHeight > 0);
  if (labeledRels.length > 0) {
    // 1. まず曲線上の複数 t 候補からノード・既存確定ラベルと重なりにくい位置を選ぶ
    const placedLabels: BoxRect[] = [];
    for (const pr of labeledRels) {
      const p1 = { x: pr.x1, y: pr.y1 };
      const c = { x: pr.cx, y: pr.cy };
      const p2 = { x: pr.x2, y: pr.y2 };
      let bestPt = { x: pr.labelX, y: pr.labelY };
      let bestScore = Infinity;
      for (const t of [0.5, 0.38, 0.62, 0.3, 0.7, 0.22, 0.78]) {
        const pt = pr.curved
          ? quadPoint(p1, c, p2, t)
          : { x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t };
        const rect: BoxRect = { x: pt.x - pr.labelWidth / 2, y: pt.y - pr.labelHeight / 2, width: pr.labelWidth, height: pr.labelHeight };
        let penalty = Math.abs(t - 0.5) * 10;
        for (const nb of leafNodeBoxes) {
          if (boxesOverlap(rect, nb, 3)) penalty += 500;
        }
        for (const pl of placedLabels) {
          if (boxesOverlap(rect, pl, 4)) penalty += 400;
        }
        if (penalty < bestScore) {
          bestScore = penalty;
          bestPt = pt;
          if (penalty < 5) break;
        }
      }
      pr.labelX = Math.round(bestPt.x * 10) / 10;
      pr.labelY = Math.round(bestPt.y * 10) / 10;
      placedLabels.push({ x: pr.labelX - pr.labelWidth / 2, y: pr.labelY - pr.labelHeight / 2, width: pr.labelWidth, height: pr.labelHeight });
    }

    // 2. 反復押し出し（ラベル同士＆ラベル vs ノード矩形）
    const gap = 6;
    for (let iter = 0; iter < 22; iter++) {
      let moved = false;
      for (let i = 0; i < labeledRels.length; i++) {
        for (let j = i + 1; j < labeledRels.length; j++) {
          const a = labeledRels[i];
          const b = labeledRels[j];
          const dx = b.labelX - a.labelX;
          const dy = b.labelY - a.labelY;
          const minDx = (a.labelWidth + b.labelWidth) / 2 + gap;
          const minDy = (a.labelHeight + b.labelHeight) / 2 + gap;
          if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
            const pushX = minDx - Math.abs(dx);
            const pushY = minDy - Math.abs(dy);
            if (pushY <= pushX * 1.25) {
              const sign = dy === 0 ? 1 : (dy > 0 ? 1 : -1);
              const delta = Math.ceil(pushY / 2);
              a.labelY -= sign * delta;
              b.labelY += sign * delta;
            } else {
              const sign = dx === 0 ? 1 : (dx > 0 ? 1 : -1);
              const delta = Math.ceil(pushX / 2);
              a.labelX -= sign * delta;
              b.labelX += sign * delta;
            }
            moved = true;
          }
        }
      }
      for (const a of labeledRels) {
        for (const nb of leafNodeBoxes) {
          const ncx = nb.x + nb.width / 2;
          const ncy = nb.y + nb.height / 2;
          const dx = a.labelX - ncx;
          const dy = a.labelY - ncy;
          const minDx = (a.labelWidth + nb.width) / 2 + gap;
          const minDy = (a.labelHeight + nb.height) / 2 + gap;
          if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
            const pushX = minDx - Math.abs(dx);
            const pushY = minDy - Math.abs(dy);
            if (pushY <= pushX) {
              a.labelY += (dy >= 0 ? 1 : -1) * Math.ceil(pushY);
            } else {
              a.labelX += (dx >= 0 ? 1 : -1) * Math.ceil(pushX);
            }
            moved = true;
          }
        }
      }
      if (!moved) break;
    }
  }

  // 曲線や押し出し後ラベルが左・上にはみ出した場合は全体を正座標へ再シフト
  let finalMinX = CANVAS_MARGIN;
  let finalMinY = CANVAS_MARGIN + titleOffset;
  for (const pr of positionedRelations) {
    if (pr.curved) {
      const mid = quadPoint({ x: pr.x1, y: pr.y1 }, { x: pr.cx, y: pr.cy }, { x: pr.x2, y: pr.y2 }, 0.5);
      finalMinX = Math.min(finalMinX, mid.x - 10);
      finalMinY = Math.min(finalMinY, mid.y - 10);
    }
    if (pr.labelWidth > 0) {
      finalMinX = Math.min(finalMinX, pr.labelX - pr.labelWidth / 2);
      finalMinY = Math.min(finalMinY, pr.labelY - pr.labelHeight / 2);
    }
  }
  const extraShiftX = finalMinX < CANVAS_MARGIN ? Math.ceil(CANVAS_MARGIN - finalMinX) : 0;
  const extraShiftY = finalMinY < CANVAS_MARGIN + titleOffset ? Math.ceil((CANVAS_MARGIN + titleOffset) - finalMinY) : 0;
  if (extraShiftX > 0 || extraShiftY > 0) {
    shiftAll(extraShiftX, extraShiftY);
    for (const pr of positionedRelations) {
      pr.x1 += extraShiftX;
      pr.y1 += extraShiftY;
      pr.x2 += extraShiftX;
      pr.y2 += extraShiftY;
      pr.cx += extraShiftX;
      pr.cy += extraShiftY;
      pr.labelX += extraShiftX;
      pr.labelY += extraShiftY;
    }
  }

  // 全体キャンバス寸法
  let maxX = 280;
  let maxY = 160;
  for (const pc of positionedContainers) {
    maxX = Math.max(maxX, pc.x + pc.width);
    maxY = Math.max(maxY, pc.y + pc.height);
  }
  for (const pe of positionedElements) {
    maxX = Math.max(maxX, pe.x + pe.width);
    maxY = Math.max(maxY, pe.y + pe.height);
  }
  for (const pn of positionedNotes) {
    maxX = Math.max(maxX, pn.x + pn.width);
    maxY = Math.max(maxY, pn.y + pn.height);
  }
  for (const pr of positionedRelations) {
    if (pr.curved) {
      const mid = quadPoint({ x: pr.x1, y: pr.y1 }, { x: pr.cx, y: pr.cy }, { x: pr.x2, y: pr.y2 }, 0.5);
      maxX = Math.max(maxX, mid.x + 12);
      maxY = Math.max(maxY, mid.y + 12);
    }
    if (pr.labelWidth > 0) {
      maxX = Math.max(maxX, pr.labelX + pr.labelWidth / 2);
      maxY = Math.max(maxY, pr.labelY + pr.labelHeight / 2);
    }
  }

  const titleWidth = titleLines.length > 0 ? Math.max(...titleLines.map(l => measureTextWidth(l, 16))) + CANVAS_MARGIN * 2 : 0;
  const width = Math.ceil(Math.max(maxX + CANVAS_MARGIN, titleWidth));
  const height = Math.ceil(maxY + CANVAS_MARGIN);

  return {
    width,
    height,
    ...(titleLines.length > 0 ? { titleY: 28 } : {}),
    titleLines,
    containers: positionedContainers,
    elements: positionedElements,
    relations: positionedRelations,
    notes: positionedNotes
  };
}
