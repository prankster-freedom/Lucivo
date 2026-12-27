/* ==========================================================================
   依存ゼロ・PlantUML ユースケース図特化レイアウトエンジン（DD-PLANTUML-012）
   ・DOM 非依存のテキスト幅計測・自動折り返し（CJK / ASCII 対応）
   ・LR / TB 方向、主/副アクター左右振り分け、コンテナネスト再帰レイアウト
   ・ユースケース間関係（include/extend 等）の層分けとエッジ端点クリップ
   ・ノート配置と全体バウンディングボックス正規化
   ========================================================================== */
import type {
  PlantUmlUseCaseModel,
  PositionedContainer,
  PositionedElement,
  UseCaseContainer,
  UseCaseElement,
  UseCaseLayout,
  UseCaseRelation
} from './types';
import {
  FONT_SIZE_TITLE,
  assignUseCaseLayers,
  classifyActors,
  estimateTextWidth,
  measureUseCaseElement,
  wrapText,
  type MeasuredUseCaseElement
} from './usecase-metrics';
import {
  computeUseCaseBounds,
  placeUseCaseNotes,
  routeUseCaseRelations
} from './usecase-routing';

export { estimateTextWidth, wrapText } from './usecase-metrics';

const CONTAINER_PAD_X = 28;
const CONTAINER_PAD_TOP = 38;
const CONTAINER_PAD_BOTTOM = 18;
const ITEM_GAP_Y = 14;
const ITEM_GAP_X = 48;
const COLUMN_GAP_LR = 112;
const ROW_GAP_TB = 68;
const ACTOR_COL_GAP_Y = 36;
const MARGIN = 24;

export interface SubtreeLayout {
  width: number;
  height: number;
  elements: PositionedElement[];
  containers: PositionedContainer[];
}

export function layoutContainerSubtree(
  container: UseCaseContainer,
  depth: number,
  allContainers: UseCaseContainer[],
  allElements: UseCaseElement[],
  relations: UseCaseRelation[],
  direction: 'LR' | 'TB',
  measured: Map<string, MeasuredUseCaseElement>
): SubtreeLayout {
  const directElements = allElements
    .filter(el => el.containerId === container.id)
    .sort((a, b) => a.order - b.order);
  const childContainers = allContainers
    .filter(c => c.parentId === container.id)
    .sort((a, b) => a.order - b.order);

  const placedElements: PositionedElement[] = [];
  const placedContainers: PositionedContainer[] = [];

  const layers = assignUseCaseLayers(directElements.map(e => e.id), relations);
  const elMap = new Map(directElements.map(e => [e.id, e]));

  let innerW = 0;
  let innerH = 0;

  if (direction === 'LR') {
    let cursorX = CONTAINER_PAD_X;
    let maxColH = 0;

    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      const colW = Math.max(...layer.map(id => measured.get(id)!.width));
      let cursorY = CONTAINER_PAD_TOP;
      for (const id of layer) {
        const el = elMap.get(id)!;
        const m = measured.get(id)!;
        const x = cursorX + Math.round((colW - m.width) / 2);
        const y = cursorY;
        placedElements.push({
          element: el,
          x,
          y,
          width: m.width,
          height: m.height,
          cx: x + m.width / 2,
          cy: y + m.height / 2,
          lines: m.lines
        });
        cursorY += m.height + ITEM_GAP_Y;
      }
      const colH = cursorY - CONTAINER_PAD_TOP - ITEM_GAP_Y;
      maxColH = Math.max(maxColH, colH);
      cursorX += colW + (li < layers.length - 1 ? ITEM_GAP_X + 24 : 0);
    }

    // 子コンテナは直接要素の下（または直接要素がなければ先頭）に並べる
    let childY = layers.length > 0 ? CONTAINER_PAD_TOP + maxColH + ITEM_GAP_Y : CONTAINER_PAD_TOP;
    let maxChildW = 0;
    for (const child of childContainers) {
      const sub = layoutContainerSubtree(child, depth + 1, allContainers, allElements, relations, direction, measured);
      const offsetX = CONTAINER_PAD_X;
      const offsetY = childY;
      for (const pe of sub.elements) {
        placedElements.push({ ...pe, x: pe.x + offsetX, y: pe.y + offsetY, cx: pe.cx + offsetX, cy: pe.cy + offsetY });
      }
      for (const pc of sub.containers) {
        placedContainers.push({ ...pc, x: pc.x + offsetX, y: pc.y + offsetY });
      }
      maxChildW = Math.max(maxChildW, sub.width);
      childY += sub.height + ITEM_GAP_Y;
    }

    const elementsTotalW = layers.length > 0 ? cursorX - CONTAINER_PAD_X : 0;
    innerW = Math.max(elementsTotalW, maxChildW);
    innerH = childContainers.length > 0
      ? childY - CONTAINER_PAD_TOP - ITEM_GAP_Y
      : maxColH;
  } else {
    // TB モード: 層を縦に並べ、各層内を横に並べる
    let cursorY = CONTAINER_PAD_TOP;
    let maxRowW = 0;

    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      const rowH = Math.max(...layer.map(id => measured.get(id)!.height));
      let cursorX = CONTAINER_PAD_X;
      for (const id of layer) {
        const el = elMap.get(id)!;
        const m = measured.get(id)!;
        const x = cursorX;
        const y = cursorY + Math.round((rowH - m.height) / 2);
        placedElements.push({
          element: el,
          x,
          y,
          width: m.width,
          height: m.height,
          cx: x + m.width / 2,
          cy: y + m.height / 2,
          lines: m.lines
        });
        cursorX += m.width + ITEM_GAP_X;
      }
      const rowW = cursorX - CONTAINER_PAD_X - ITEM_GAP_X;
      maxRowW = Math.max(maxRowW, rowW);
      cursorY += rowH + (li < layers.length - 1 ? ITEM_GAP_Y + 18 : 0);
    }

    let childX = CONTAINER_PAD_X;
    let maxChildH = 0;
    const childStartY = layers.length > 0 ? cursorY + ITEM_GAP_Y : CONTAINER_PAD_TOP;
    for (const child of childContainers) {
      const sub = layoutContainerSubtree(child, depth + 1, allContainers, allElements, relations, direction, measured);
      for (const pe of sub.elements) {
        placedElements.push({ ...pe, x: pe.x + childX, y: pe.y + childStartY, cx: pe.cx + childX, cy: pe.cy + childStartY });
      }
      for (const pc of sub.containers) {
        placedContainers.push({ ...pc, x: pc.x + childX, y: pc.y + childStartY });
      }
      maxChildH = Math.max(maxChildH, sub.height);
      childX += sub.width + ITEM_GAP_X;
    }

    const childTotalW = childContainers.length > 0 ? childX - CONTAINER_PAD_X - ITEM_GAP_X : 0;
    innerW = Math.max(maxRowW, childTotalW);
    innerH = childContainers.length > 0
      ? (childStartY - CONTAINER_PAD_TOP) + maxChildH
      : (layers.length > 0 ? cursorY - CONTAINER_PAD_TOP : 0);
  }

  const titleW = estimateTextWidth(container.label, 14) + 32;
  const width = Math.max(200, innerW + CONTAINER_PAD_X * 2, titleW);
  const height = Math.max(100, innerH + CONTAINER_PAD_TOP + CONTAINER_PAD_BOTTOM);

  const selfPositioned: PositionedContainer = {
    container,
    depth,
    x: 0,
    y: 0,
    width,
    height
  };

  return {
    width,
    height,
    elements: placedElements,
    containers: [selfPositioned, ...placedContainers]
  };
}

export function placeActorColumn(
  actors: UseCaseElement[],
  colX: number,
  colW: number,
  totalH: number,
  relations: UseCaseRelation[],
  centerCyMap: Map<string, number>,
  measured: Map<string, MeasuredUseCaseElement>
): PositionedElement[] {
  if (actors.length === 0) return [];
  const gap = ACTOR_COL_GAP_Y;
  const entries = actors.map(a => {
    const m = measured.get(a.id)!;
    const connectedYs: number[] = [];
    for (const rel of relations) {
      if (rel.from === a.id && centerCyMap.has(rel.to)) connectedYs.push(centerCyMap.get(rel.to)!);
      else if (rel.to === a.id && centerCyMap.has(rel.from)) connectedYs.push(centerCyMap.get(rel.from)!);
    }
    const desiredCy = connectedYs.length > 0
      // safe-div: 直前の connectedYs.length > 0 で正の整数であることを確認済み
      ? connectedYs.reduce((s, v) => s + v, 0) / connectedYs.length
      : totalH / 2;
    return { actor: a, m, desiredCy, y: Math.round(desiredCy - m.height / 2) };
  });
  entries.sort((a, b) => a.desiredCy - b.desiredCy || a.actor.order - b.actor.order);

  // 重なりを解消（上から下へ押し広げ、下端超過分を上へ戻す）
  for (let i = 1; i < entries.length; i++) {
    const minY = entries[i - 1].y + entries[i - 1].m.height + gap;
    if (entries[i].y < minY) entries[i].y = minY;
  }
  const last = entries[entries.length - 1];
  if (last.y + last.m.height > totalH) {
    const overflow = last.y + last.m.height - totalH;
    for (const e of entries) e.y -= overflow;
    if (entries[0].y < 0) {
      const shift = -entries[0].y;
      for (const e of entries) e.y += shift;
    }
  }

  return entries.map(e => {
    const x = colX + Math.round((colW - e.m.width) / 2);
    return {
      element: e.actor,
      x,
      y: e.y,
      width: e.m.width,
      height: e.m.height,
      cx: x + e.m.width / 2,
      cy: e.y + e.m.height / 2,
      lines: e.m.lines
    };
  });
}

export function layoutPlantUmlUseCase(model: PlantUmlUseCaseModel): UseCaseLayout {
  const measured = new Map<string, MeasuredUseCaseElement>();
  for (const el of model.elements) {
    measured.set(el.id, measureUseCaseElement(el));
  }

  const topContainers = model.containers
    .filter(c => c.parentId === null)
    .sort((a, b) => a.order - b.order);

  const freeActors = model.elements
    .filter(e => e.containerId === null && e.kind === 'actor')
    .sort((a, b) => a.order - b.order);

  const freeUseCases = model.elements
    .filter(e => e.containerId === null && e.kind === 'usecase')
    .sort((a, b) => a.order - b.order);

  const placedElements: PositionedElement[] = [];
  const placedContainers: PositionedContainer[] = [];

  // 1. 中央エリア（トップレベルコンテナ + 境界外ユースケース）のサブレイアウトを構築
  const centerElements: PositionedElement[] = [];
  const centerContainers: PositionedContainer[] = [];
  let centerW = 0;
  let centerH = 0;

  if (model.direction === 'LR') {
    let cursorY = 0;
    for (const c of topContainers) {
      const sub = layoutContainerSubtree(c, 0, model.containers, model.elements, model.relations, 'LR', measured);
      for (const pe of sub.elements) {
        centerElements.push({ ...pe, y: pe.y + cursorY, cy: pe.cy + cursorY });
      }
      for (const pc of sub.containers) {
        centerContainers.push({ ...pc, y: pc.y + cursorY });
      }
      centerW = Math.max(centerW, sub.width);
      cursorY += sub.height + ITEM_GAP_Y;
    }

    if (freeUseCases.length > 0) {
      const layers = assignUseCaseLayers(freeUseCases.map(e => e.id), model.relations);
      const elMap = new Map(freeUseCases.map(e => [e.id, e]));
      let lx = 0;
      let freeMaxH = 0;
      for (let li = 0; li < layers.length; li++) {
        const layer = layers[li];
        const colW = Math.max(...layer.map(id => measured.get(id)!.width));
        let ly = cursorY;
        for (const id of layer) {
          const el = elMap.get(id)!;
          const m = measured.get(id)!;
          const x = lx + Math.round((colW - m.width) / 2);
          centerElements.push({
            element: el,
            x,
            y: ly,
            width: m.width,
            height: m.height,
            cx: x + m.width / 2,
            cy: ly + m.height / 2,
            lines: m.lines
          });
          ly += m.height + ITEM_GAP_Y;
        }
        freeMaxH = Math.max(freeMaxH, ly - cursorY - ITEM_GAP_Y);
        lx += colW + (li < layers.length - 1 ? ITEM_GAP_X + 24 : 0);
      }
      centerW = Math.max(centerW, lx);
      cursorY += freeMaxH + ITEM_GAP_Y;
    }
    centerH = cursorY > 0 ? cursorY - ITEM_GAP_Y : 0;

    // 2. 主アクター（左）・副アクター（右）を接続先ユースケースの重心（Barycenter）に沿って配置
    const { primary, secondary } = classifyActors(freeActors, model.relations);

    const primaryColW = primary.length > 0 ? Math.max(...primary.map(a => measured.get(a.id)!.width)) : 0;
    const primaryTotalH = primary.length > 0
      ? primary.reduce((sum, a) => sum + measured.get(a.id)!.height, 0) + ACTOR_COL_GAP_Y * (primary.length - 1)
      : 0;
    const secondaryTotalH = secondary.length > 0
      ? secondary.reduce((sum, a) => sum + measured.get(a.id)!.height, 0) + ACTOR_COL_GAP_Y * (secondary.length - 1)
      : 0;
    const totalH = Math.max(centerH, primaryTotalH, secondaryTotalH);

    // 中央エリアを先に確定
    const centerOffsetX = primary.length > 0 ? primaryColW + COLUMN_GAP_LR : 0;
    const centerOffsetY = Math.round((totalH - centerH) / 2);
    const centerCyMap = new Map<string, number>();
    for (const pe of centerElements) {
      const shifted: PositionedElement = {
        ...pe,
        x: pe.x + centerOffsetX,
        y: pe.y + centerOffsetY,
        cx: pe.cx + centerOffsetX,
        cy: pe.cy + centerOffsetY
      };
      placedElements.push(shifted);
      centerCyMap.set(pe.element.id, shifted.cy);
    }
    for (const pc of centerContainers) {
      placedContainers.push({
        ...pc,
        x: pc.x + centerOffsetX,
        y: pc.y + centerOffsetY
      });
    }

    placedElements.push(
      ...placeActorColumn(primary, 0, primaryColW, totalH, model.relations, centerCyMap, measured)
    );
    if (secondary.length > 0) {
      const secColW = Math.max(...secondary.map(a => measured.get(a.id)!.width));
      const secOffsetX = centerOffsetX + centerW + (centerW > 0 ? COLUMN_GAP_LR : 0);
      placedElements.push(
        ...placeActorColumn(secondary, secOffsetX, secColW, totalH, model.relations, centerCyMap, measured)
      );
    }
  } else {
    // TB モード: 上段にアクター、下段にコンテナ＋境界外ユースケース
    let cursorX = 0;
    for (const c of topContainers) {
      const sub = layoutContainerSubtree(c, 0, model.containers, model.elements, model.relations, 'TB', measured);
      for (const pe of sub.elements) {
        centerElements.push({ ...pe, x: pe.x + cursorX, cx: pe.cx + cursorX });
      }
      for (const pc of sub.containers) {
        centerContainers.push({ ...pc, x: pc.x + cursorX });
      }
      centerH = Math.max(centerH, sub.height);
      cursorX += sub.width + ITEM_GAP_X;
    }

    if (freeUseCases.length > 0) {
      const layers = assignUseCaseLayers(freeUseCases.map(e => e.id), model.relations);
      const elMap = new Map(freeUseCases.map(e => [e.id, e]));
      let ly = 0;
      let freeMaxW = 0;
      for (let li = 0; li < layers.length; li++) {
        const layer = layers[li];
        const rowH = Math.max(...layer.map(id => measured.get(id)!.height));
        let lx = cursorX;
        for (const id of layer) {
          const el = elMap.get(id)!;
          const m = measured.get(id)!;
          const y = ly + Math.round((rowH - m.height) / 2);
          centerElements.push({
            element: el,
            x: lx,
            y,
            width: m.width,
            height: m.height,
            cx: lx + m.width / 2,
            cy: y + m.height / 2,
            lines: m.lines
          });
          lx += m.width + ITEM_GAP_X;
        }
        freeMaxW = Math.max(freeMaxW, lx - cursorX - ITEM_GAP_X);
        ly += rowH + (li < layers.length - 1 ? ITEM_GAP_Y + 18 : 0);
      }
      centerH = Math.max(centerH, ly);
      cursorX += freeMaxW + ITEM_GAP_X;
    }
    centerW = cursorX > 0 ? cursorX - ITEM_GAP_X : 0;

    const actorTotalW = freeActors.length > 0
      ? freeActors.reduce((sum, a) => sum + measured.get(a.id)!.width, 0) + ITEM_GAP_X * (freeActors.length - 1)
      : 0;
    const actorMaxH = freeActors.length > 0
      ? Math.max(...freeActors.map(a => measured.get(a.id)!.height))
      : 0;
    const totalW = Math.max(centerW, actorTotalW);

    if (freeActors.length > 0) {
      let ax = Math.round((totalW - actorTotalW) / 2);
      for (const a of freeActors) {
        const m = measured.get(a.id)!;
        const y = Math.round((actorMaxH - m.height) / 2);
        placedElements.push({
          element: a,
          x: ax,
          y,
          width: m.width,
          height: m.height,
          cx: ax + m.width / 2,
          cy: y + m.height / 2,
          lines: m.lines
        });
        ax += m.width + ITEM_GAP_X;
      }
    }

    const centerOffsetX = Math.round((totalW - centerW) / 2);
    const centerOffsetY = freeActors.length > 0 ? actorMaxH + ROW_GAP_TB : 0;
    for (const pe of centerElements) {
      placedElements.push({
        ...pe,
        x: pe.x + centerOffsetX,
        y: pe.y + centerOffsetY,
        cx: pe.cx + centerOffsetX,
        cy: pe.cy + centerOffsetY
      });
    }
    for (const pc of centerContainers) {
      placedContainers.push({
        ...pc,
        x: pc.x + centerOffsetX,
        y: pc.y + centerOffsetY
      });
    }
  }

  // 3. ノート配置
  const elBoxMap = new Map(placedElements.map(pe => [pe.element.id, pe]));
  const containerBoxMap = new Map(placedContainers.map(pc => [pc.container.id, pc]));
  const placedNotes = placeUseCaseNotes(
    model.notes,
    placedElements,
    placedContainers,
    elBoxMap,
    containerBoxMap
  );

  // 4. タイトル領域の計算と全座標の正規化（minX = MARGIN, minY = MARGIN + titleOffset）
  const titleLines = model.title ? wrapText(model.title, 560, FONT_SIZE_TITLE) : [];
  const titleBlockH = titleLines.length > 0
    ? titleLines.length * Math.ceil(FONT_SIZE_TITLE * 1.35) + 22
    : 0;

  const bounds = computeUseCaseBounds(placedElements, placedContainers, placedNotes);
  const shiftX = MARGIN - bounds.x;
  const shiftY = MARGIN + titleBlockH - bounds.y;

  for (const pe of placedElements) {
    pe.x += shiftX;
    pe.y += shiftY;
    pe.cx += shiftX;
    pe.cy += shiftY;
  }
  for (const pc of placedContainers) {
    pc.x += shiftX;
    pc.y += shiftY;
  }
  for (const pn of placedNotes) {
    pn.x += shiftX;
    pn.y += shiftY;
    if (pn.anchorX !== undefined) pn.anchorX += shiftX;
    if (pn.anchorY !== undefined) pn.anchorY += shiftY;
  }

  // 5. 関係線の端点・カーブ・ラベル位置を算出
  const placedRelations = routeUseCaseRelations(
    model.relations,
    model.direction,
    elBoxMap,
    containerBoxMap
  );

  const titleW = titleLines.length > 0
    ? Math.max(...titleLines.map(l => estimateTextWidth(l, FONT_SIZE_TITLE))) + MARGIN * 2
    : 0;
  const totalWidth = Math.max(320, Math.ceil(bounds.width + MARGIN * 2), titleW);
  const totalHeight = Math.max(180, Math.ceil(bounds.height + titleBlockH + MARGIN * 2));

  return {
    width: totalWidth,
    height: totalHeight,
    titleY: titleLines.length > 0 ? MARGIN + FONT_SIZE_TITLE : undefined,
    titleLines,
    elements: placedElements,
    containers: placedContainers,
    relations: placedRelations,
    notes: placedNotes
  };
}
