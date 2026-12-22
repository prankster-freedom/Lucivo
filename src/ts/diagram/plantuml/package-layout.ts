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
  const queue: string[] = [];
  for (const id of itemIds) {
    if ((indeg.get(id) || 0) === 0) {
      queue.push(id);
      ranks.set(id, 0);
    }
  }

  const visited = new Set<string>();
  while (queue.length > 0) {
    const curr = queue.shift()!;
    visited.add(curr);
    const currRank = ranks.get(curr) || 0;
    for (const next of adj.get(curr) || []) {
      const prevRank = ranks.get(next) || 0;
      if (currRank + 1 > prevRank) ranks.set(next, currRank + 1);
      const nextIndeg = (indeg.get(next) || 1) - 1;
      indeg.set(next, nextIndeg);
      if (nextIndeg === 0) queue.push(next);
    }
  }

  // サイクルに含まれる未訪問ノードは順次に割り当て
  for (const id of itemIds) {
    if (!visited.has(id) && !ranks.has(id)) {
      ranks.set(id, 0);
    }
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

function layoutSiblingItems(
  items: Array<{ kind: 'container' | 'element'; id: string; width: number; height: number; order: number }>,
  edges: Array<{ from: string; to: string }>,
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
  const placements: ChildPlacement[] = [];

  if (direction === 'TB') {
    // 各層を水平行に配置（多い場合は MAX_ITEMS_PER_ROW で折り返し）
    const rows: Array<typeof ordered> = [];
    for (const r of sortedRanks) {
      const rowItems = byRank.get(r)!;
      for (let i = 0; i < rowItems.length; i += MAX_ITEMS_PER_ROW) {
        rows.push(rowItems.slice(i, i + MAX_ITEMS_PER_ROW));
      }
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
      curY += rowH + ITEM_GAP_Y;
    });
    const totalH = Math.max(0, curY - ITEM_GAP_Y);
    return { width: totalW, height: totalH, placements };
  }

  // LR: 各層を縦カラムに配置
  const cols: Array<typeof ordered> = [];
  for (const r of sortedRanks) {
    const colItems = byRank.get(r)!;
    for (let i = 0; i < colItems.length; i += MAX_ITEMS_PER_ROW) {
      cols.push(colItems.slice(i, i + MAX_ITEMS_PER_ROW));
    }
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
    curX += colW + ITEM_GAP_X;
  });
  const totalW = Math.max(0, curX - ITEM_GAP_X);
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

    const localEdges: Array<{ from: string; to: string }> = [];
    for (const rel of model.relations) {
      const fromChild = projectToDirectChild(rel.from, container.id, parentOf);
      const toChild = projectToDirectChild(rel.to, container.id, parentOf);
      if (fromChild && toChild && fromChild !== toChild) {
        localEdges.push({ from: fromChild, to: toChild });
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

  const rootEdges: Array<{ from: string; to: string }> = [];
  for (const rel of model.relations) {
    const fromRoot = projectToDirectChild(rel.from, null, parentOf);
    const toRoot = projectToDirectChild(rel.to, null, parentOf);
    if (fromRoot && toRoot && fromRoot !== toRoot) {
      rootEdges.push({ from: fromRoot, to: toRoot });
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

  // ノート配置
  const entityBoxMap = new Map<string, BoxRect>();
  for (const pc of positionedContainers) {
    entityBoxMap.set(pc.container.id, { x: pc.x, y: pc.y, width: pc.width, height: pc.height });
  }
  for (const pe of positionedElements) {
    entityBoxMap.set(pe.element.id, { x: pe.x, y: pe.y, width: pe.width, height: pe.height });
  }

  const positionedNotes: PositionedPackageNote[] = [];
  let floatingOffsetY = CANVAS_MARGIN + titleOffset;
  const noteBaseRight = CANVAS_MARGIN + rootArranged.width + 28;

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
      anchorX = targetBox.x + targetBox.width / 2;
      anchorY = targetBox.y + targetBox.height / 2;
      if (note.position === 'right') {
        nx = targetBox.x + targetBox.width + 26;
        ny = targetBox.y + Math.round((targetBox.height - h) / 2);
        anchorX = targetBox.x + targetBox.width;
      } else if (note.position === 'left') {
        nx = targetBox.x - w - 26;
        ny = targetBox.y + Math.round((targetBox.height - h) / 2);
        anchorX = targetBox.x;
      } else if (note.position === 'top') {
        nx = targetBox.x + Math.round((targetBox.width - w) / 2);
        ny = targetBox.y - h - 24;
        anchorY = targetBox.y;
      } else {
        nx = targetBox.x + Math.round((targetBox.width - w) / 2);
        ny = targetBox.y + targetBox.height + 24;
        anchorY = targetBox.y + targetBox.height;
      }
    } else {
      floatingOffsetY += h + 16;
    }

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
  let minX = CANVAS_MARGIN;
  let minY = CANVAS_MARGIN;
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

  const shiftX = minX < CANVAS_MARGIN ? CANVAS_MARGIN - minX : 0;
  const shiftY = minY < CANVAS_MARGIN + titleOffset ? (CANVAS_MARGIN + titleOffset) - minY : 0;
  if (shiftX > 0 || shiftY > 0) {
    for (const pc of positionedContainers) {
      pc.x += shiftX;
      pc.y += shiftY;
    }
    for (const pe of positionedElements) {
      pe.x += shiftX;
      pe.y += shiftY;
      pe.cx += shiftX;
      pe.cy += shiftY;
    }
    for (const pn of positionedNotes) {
      pn.x += shiftX;
      pn.y += shiftY;
      if (pn.anchorX !== undefined) pn.anchorX += shiftX;
      if (pn.anchorY !== undefined) pn.anchorY += shiftY;
    }
    entityBoxMap.clear();
    for (const pc of positionedContainers) {
      entityBoxMap.set(pc.container.id, { x: pc.x, y: pc.y, width: pc.width, height: pc.height });
    }
    for (const pe of positionedElements) {
      entityBoxMap.set(pe.element.id, { x: pe.x, y: pe.y, width: pe.width, height: pe.height });
    }
  }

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

  // 関係線レイアウト
  const pairCount = new Map<string, number>();
  const pairSeen = new Map<string, number>();
  for (const rel of model.relations) {
    const k = [rel.from, rel.to].sort().join('::');
    pairCount.set(k, (pairCount.get(k) || 0) + 1);
  }

  const positionedRelations: PositionedPackageRelation[] = [];
  for (const rel of model.relations) {
    const fromBox = getBodyBox(rel.from);
    const toBox = getBodyBox(rel.to);
    if (!fromBox || !toBox) continue;

    const fromCx = fromBox.x + fromBox.width / 2;
    const fromCy = fromBox.y + fromBox.height / 2;
    const toCx = toBox.x + toBox.width / 2;
    const toCy = toBox.y + toBox.height / 2;

    const p1 = clipEntityPoint(rel.from, toCx, toCy);
    const p2 = clipEntityPoint(rel.to, fromCx, fromCy);

    const k = [rel.from, rel.to].sort().join('::');
    const totalForPair = pairCount.get(k) || 1;
    const idxForPair = pairSeen.get(k) || 0;
    pairSeen.set(k, idxForPair + 1);

    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy) || 1;
    const offsetIndex = idxForPair - (totalForPair - 1) / 2;
    const curved = totalForPair > 1;
    const curveOffset = curved ? offsetIndex * 28 : 0;
    const nx = -dy / len;
    const ny = dx / len;
    const cx = Math.round((midX + nx * curveOffset) * 10) / 10;
    const cy = Math.round((midY + ny * curveOffset) * 10) / 10;

    const labelInfo = rel.label ? measureLines(rel.label, 11.5) : { lines: [], maxWidth: 0 };
    const labelWidth = labelInfo.lines.length > 0 ? labelInfo.maxWidth + 14 : 0;
    const labelHeight = labelInfo.lines.length > 0 ? labelInfo.lines.length * 15 + 8 : 0;

    positionedRelations.push({
      relation: rel,
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      cx,
      cy,
      labelX: curved ? cx : Math.round(midX * 10) / 10,
      labelY: curved ? cy : Math.round(midY * 10) / 10,
      labelLines: labelInfo.lines,
      labelWidth,
      labelHeight,
      curved
    });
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
