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
  PlantUmlPackageModel,
  PositionedPackageContainer,
  PositionedPackageElement
} from './package-types';
import {
  CANVAS_MARGIN,
  EMPTY_PKG_MIN_H,
  EMPTY_PKG_MIN_W,
  PKG_PAD_BOTTOM,
  PKG_PAD_TOP,
  PKG_PAD_X,
  PKG_TAB_HEIGHT,
  TITLE_HEIGHT,
  buildAncestorLookup,
  computeTabWidth,
  layoutSiblingItems,
  measureElementBox,
  measurePackageTextWidth,
  measureRelationLabelDims,
  projectToDirectChild,
  type ContainerSubLayout,
  type MeasuredPackageElement,
  type SiblingEdge,
  type SiblingItem
} from './package-grid';
import {
  placePackageNotes,
  quadPoint,
  resolvePackageLabelCollisions,
  routePackageRelations,
  type DiagramBounds
} from './package-routing';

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

  const elementBoxes = new Map<string, MeasuredPackageElement>();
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

    const items: SiblingItem[] = [];
    for (const cc of childConts) {
      const sub = computeSubLayout(cc);
      items.push({ kind: 'container', id: cc.id, width: sub.width, height: sub.height, order: cc.order });
    }
    for (const ce of childElems) {
      const box = elementBoxes.get(ce.id)!;
      items.push({ kind: 'element', id: ce.id, width: box.width, height: box.height, order: ce.order });
    }

    const localEdges: SiblingEdge[] = [];
    for (const rel of model.relations) {
      const fromChild = projectToDirectChild(rel.from, container.id, parentOf);
      const toChild = projectToDirectChild(rel.to, container.id, parentOf);
      if (fromChild && toChild && fromChild !== toChild) {
        const dims = measureRelationLabelDims(rel.label);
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
  const rootItems: SiblingItem[] = [];
  for (const c of childContainersByParent.get(null) || []) {
    const sub = subLayouts.get(c.id)!;
    rootItems.push({ kind: 'container', id: c.id, width: sub.width, height: sub.height, order: c.order });
  }
  for (const e of childElementsByParent.get(null) || []) {
    const box = elementBoxes.get(e.id)!;
    rootItems.push({ kind: 'element', id: e.id, width: box.width, height: box.height, order: e.order });
  }

  const rootEdges: SiblingEdge[] = [];
  for (const rel of model.relations) {
    const fromRoot = projectToDirectChild(rel.from, null, parentOf);
    const toRoot = projectToDirectChild(rel.to, null, parentOf);
    if (fromRoot && toRoot && fromRoot !== toRoot) {
      const dims = measureRelationLabelDims(rel.label);
      rootEdges.push({ from: fromRoot, to: toRoot, ...dims });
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
  const diagramBounds: DiagramBounds = {
    minX: diagramMinX,
    minY: diagramMinY,
    maxX: diagramMaxX,
    maxY: diagramMaxY
  };

  const positionedNotes = placePackageNotes(
    model.notes,
    entityBoxMap,
    solidBoxes,
    diagramBounds,
    CANVAS_MARGIN + titleOffset
  );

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
    diagramBounds.minX += dx;
    diagramBounds.maxX += dx;
    diagramBounds.minY += dy;
    diagramBounds.maxY += dy;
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

  // 関係線レイアウトとエッジラベル衝突回避
  const positionedRelations = routePackageRelations(
    model.relations,
    positionedContainers,
    positionedElements,
    entityBoxMap,
    parentOf,
    diagramBounds
  );
  resolvePackageLabelCollisions(positionedRelations, positionedElements);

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

  const titleWidth = titleLines.length > 0 ? Math.max(...titleLines.map(l => measurePackageTextWidth(l, 16))) + CANVAS_MARGIN * 2 : 0;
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
