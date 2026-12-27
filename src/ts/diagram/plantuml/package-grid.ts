/* ==========================================================================
   PlantUML パッケージ図 寸法計測・トポロジカル層分け・グリッド配置（DD-PLANTUML-021, ARC-PLANTUML-002〜003）
   ・依存ゼロのテキスト幅計測と要素・タブ寸法計算
   ・サイクル耐性トポロジカルランク付け、バリセンター法による交差削減
   ・同一階層アイテムの均等チャンク分割と TB / LR 配置
   ========================================================================== */
import { safePositiveDiv } from '../../utils/safe-math';
import type { PackageContainer, PackageElement } from './package-types';

export const CANVAS_MARGIN = 36;
export const TITLE_HEIGHT = 36;
export const PKG_TAB_HEIGHT = 28;
export const PKG_PAD_X = 24;
export const PKG_PAD_TOP = 24;
export const PKG_PAD_BOTTOM = 24;
export const ITEM_GAP_X = 36;
export const ITEM_GAP_Y = 34;
export const MAX_ITEMS_PER_ROW = 4;

export const NODE_MIN_W = 128;
export const NODE_MIN_H = 48;
export const EMPTY_PKG_MIN_W = 148;
export const EMPTY_PKG_MIN_H = 76;

export interface MeasuredPackageElement {
  width: number;
  height: number;
  lines: string[];
}

export interface ChildPlacement {
  kind: 'container' | 'element';
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ContainerSubLayout {
  width: number;
  height: number;
  tabWidth: number;
  isEmpty: boolean;
  children: ChildPlacement[];
}

export interface SiblingItem {
  kind: 'container' | 'element';
  id: string;
  width: number;
  height: number;
  order: number;
}

export interface SiblingEdge {
  from: string;
  to: string;
  labelWidth?: number;
  labelHeight?: number;
}

/**
 * 依存ゼロの簡易テキスト幅計測（ASCII と全角/CJK を区別）。
 */
export function measurePackageTextWidth(text: string, fontSize = 13): number {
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

export function measurePackageLines(text: string, fontSize = 13): { lines: string[]; maxWidth: number } {
  const lines = (text || '').split('\n').map(l => l.trimEnd());
  let maxWidth = 0;
  for (const l of lines) {
    const w = measurePackageTextWidth(l, fontSize);
    if (w > maxWidth) maxWidth = w;
  }
  return { lines, maxWidth };
}

export function computeTabWidth(container: PackageContainer): number {
  const titleText = container.stereotype
    ? `${container.label} «${container.stereotype}»`
    : container.label;
  return Math.max(96, measurePackageTextWidth(titleText, 13) + 28);
}

export function measureElementBox(el: PackageElement): MeasuredPackageElement {
  const { lines, maxWidth } = measurePackageLines(el.label, 13);
  const stereoW = el.stereotype ? measurePackageTextWidth(`«${el.stereotype}»`, 11) : 0;
  const kindBadgeW = el.kind !== 'generic' ? measurePackageTextWidth(`«${el.kind}»`, 10.5) : 0;
  const contentW = Math.max(maxWidth, stereoW, kindBadgeW);
  const width = Math.max(NODE_MIN_W, contentW + 32);
  const hasTopTag = Boolean(el.stereotype || el.kind !== 'generic');
  const height = Math.max(NODE_MIN_H, (hasTopTag ? 18 : 0) + lines.length * 18 + 22);
  return { width, height, lines };
}

export function measureRelationLabelDims(label: string | undefined): { labelWidth: number; labelHeight: number } {
  if (!label) return { labelWidth: 0, labelHeight: 0 };
  const info = measurePackageLines(label, 11.5);
  return {
    labelWidth: info.lines.length > 0 ? info.maxWidth + 14 : 0,
    labelHeight: info.lines.length > 0 ? info.lines.length * 15 + 8 : 0
  };
}

/**
 * 同一階層のアイテム群を関係線に基づくトポロジカル層へ割り当てる。
 * 循環依存（サイクル）を含む場合も最小入次数・記述順でバックエッジを除去して段階的に層を分ける。
 */
export function assignTopologicalRanks(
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
export function buildAncestorLookup(
  containers: PackageContainer[],
  elements: PackageElement[]
): Map<string, string | null> {
  const parentOf = new Map<string, string | null>();
  for (const c of containers) parentOf.set(c.id, c.parentId);
  for (const e of elements) parentOf.set(e.id, e.containerId);
  return parentOf;
}

export function projectToDirectChild(
  entityId: string,
  targetParentId: string | null,
  parentOf: Map<string, string | null>
): string | null {
  let curr: string | null = entityId;
  const seen = new Set<string>();
  while (curr !== null && !seen.has(curr)) {
    seen.add(curr);
    const p: string | null = parentOf.get(curr) ?? null;
    if (p === targetParentId) return curr;
    curr = p;
  }
  return null;
}

/**
 * バリセンター法（上下スイープ）により各層内のアイテム順序を最適化し、エッジ交差を削減する。
 */
export function optimizeLayerOrders<T extends { id: string; order: number }>(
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
      scores.set(it.id, safePositiveDiv(sum, cnt, idx));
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
export function splitBalancedChunks<T extends { width: number; height: number }>(
  items: T[],
  direction: 'TB' | 'LR'
): T[][] {
  if (items.length <= 1) return [items];
  const maxSpan = direction === 'TB' ? 920 : 680;
  const gap = direction === 'TB' ? ITEM_GAP_X : ITEM_GAP_Y;
  const totalSpan = items.reduce((s, it) => s + (direction === 'TB' ? it.width : it.height), 0)
    + Math.max(0, items.length - 1) * gap;
  const chunksByCount = Math.ceil(items.length / MAX_ITEMS_PER_ROW);
  // safe-div: maxSpan は 920 または 680 の正定数
  const chunksBySpan = totalSpan > maxSpan ? Math.ceil(totalSpan / maxSpan) : 1;
  const numChunks = Math.min(items.length, Math.max(chunksByCount, chunksBySpan));
  if (numChunks <= 1) return [items];

  // safe-div: 直前の numChunks <= 1 で早期 return 済みのため 2 以上の整数
  const baseSize = Math.floor(items.length / numChunks);
  // safe-div: 直前の numChunks <= 1 で早期 return 済みのため 2 以上の整数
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

export function layoutSiblingItems(
  items: SiblingItem[],
  edges: SiblingEdge[],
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
