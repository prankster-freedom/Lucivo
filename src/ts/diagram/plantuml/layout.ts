/* ==========================================================================
   依存ゼロ・PlantUML ユースケース図特化レイアウトエンジン（DD-PLANTUML-012）
   ・DOM 非依存のテキスト幅計測・自動折り返し（CJK / ASCII 対応）
   ・LR / TB 方向、主/副アクター左右振り分け、コンテナネスト再帰レイアウト
   ・ユースケース間関係（include/extend 等）の層分けとエッジ端点クリップ
   ・ノート配置と全体バウンディングボックス正規化
   ========================================================================== */
import type {
  BoxRect,
  PlantUmlUseCaseModel,
  PositionedContainer,
  PositionedElement,
  PositionedNote,
  PositionedRelation,
  UseCaseContainer,
  UseCaseElement,
  UseCaseLayout,
  UseCaseRelation
} from './types';

const FONT_SIZE_UC = 14;
const FONT_SIZE_ACTOR = 14;
const FONT_SIZE_LABEL = 12;
const FONT_SIZE_NOTE = 12.5;
const FONT_SIZE_TITLE = 18;
const LINE_HEIGHT_RATIO = 1.32;

const ACTOR_ICON_W = 42;
const ACTOR_ICON_H = 54;
const UC_MAX_TEXT_W = 300;
const NOTE_MAX_TEXT_W = 210;
const LABEL_MAX_TEXT_W = 170;

const CONTAINER_PAD_X = 28;
const CONTAINER_PAD_TOP = 38;
const CONTAINER_PAD_BOTTOM = 18;
const ITEM_GAP_Y = 14;
const ITEM_GAP_X = 48;
const COLUMN_GAP_LR = 112;
const ROW_GAP_TB = 68;
const MARGIN = 24;

function isWideChar(code: number): boolean {
  return (
    (code >= 0x2e80 && code <= 0x9fff)
    || (code >= 0xf900 && code <= 0xfaff)
    || (code >= 0xff00 && code <= 0xffef)
    || (code >= 0x3000 && code <= 0x30ff)
    || (code >= 0xac00 && code <= 0xd7af)
  );
}

export function estimateTextWidth(text: string, fontSize: number): number {
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (isWideChar(code)) {
      width += fontSize * 0.98;
    } else if (code === 32) {
      width += fontSize * 0.34;
    } else if ('ijlI1.,:;|!'.includes(text[i])) {
      width += fontSize * 0.34;
    } else if ('mwMW@#%&'.includes(text[i])) {
      width += fontSize * 0.82;
    } else {
      width += fontSize * 0.58;
    }
  }
  return Math.ceil(width);
}

export function wrapText(text: string, maxWidth: number, fontSize: number): string[] {
  const paragraphs = text.split('\n');
  const out: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    if (estimateTextWidth(trimmed, fontSize) <= maxWidth) {
      out.push(trimmed);
      continue;
    }

    // 2 行に収まる長さの場合は均等分割して 1〜2 文字の寡婦行を防ぐ
    const totalW = estimateTextWidth(trimmed, fontSize);
    if (totalW <= maxWidth * 1.85) {
      const targetW = totalW / 2;
      let bestIdx = -1;
      let bestScore = Infinity;
      let accW = 0;
      for (let k = 0; k < trimmed.length - 1; k++) {
        accW += estimateTextWidth(trimmed[k], fontSize);
        const leftLen = k + 1;
        const rightLen = trimmed.length - leftLen;
        if (leftLen < 3 || rightLen < 3) continue;
        const ch = trimmed[k];
        const nextCh = trimmed[k + 1];
        // スペースや記号の直後を優先して区切る
        const isBreakChar = ch === ' ' || ch === '・' || ch === '／' || ch === '/' || ch === '、' || ch === '（' || nextCh === '（';
        const dist = Math.abs(accW - targetW);
        const score = isBreakChar ? dist * 0.45 : dist;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = nextCh === '（' ? k + 1 : k + 1;
        }
      }
      if (bestIdx > 0) {
        const line1 = trimmed.slice(0, bestIdx).trim();
        const line2 = trimmed.slice(bestIdx).trim();
        if (line1 && line2) {
          out.push(line1, line2);
          continue;
        }
      }
    }

    let current = '';
    let i = 0;
    while (i < trimmed.length) {
      const ch = trimmed[i];
      // 英語の単語はスペース単位で折り返す
      if (!isWideChar(ch.charCodeAt(0)) && ch !== ' ') {
        let j = i;
        while (j < trimmed.length && trimmed[j] !== ' ' && !isWideChar(trimmed.charCodeAt(j))) {
          j++;
        }
        const word = trimmed.slice(i, j);
        const candidate = current ? current + word : word;
        if (current && estimateTextWidth(candidate, fontSize) > maxWidth) {
          out.push(current.trimEnd());
          current = word;
        } else {
          current = candidate;
        }
        i = j;
        continue;
      }

      const candidate = current + ch;
      if (current && estimateTextWidth(candidate, fontSize) > maxWidth) {
        out.push(current.trimEnd());
        current = ch === ' ' ? '' : ch;
      } else {
        current = candidate;
      }
      i++;
    }
    if (current.trim()) out.push(current.trimEnd());
  }

  return out.length > 0 ? out : [''];
}

function measureElement(el: UseCaseElement): { width: number; height: number; lines: string[] } {
  if (el.kind === 'actor') {
    const lines = wrapText(el.label, 140, FONT_SIZE_ACTOR);
    const maxLineW = Math.max(...lines.map(l => estimateTextWidth(l, FONT_SIZE_ACTOR)), ACTOR_ICON_W);
    const stereoH = el.stereotype ? 16 : 0;
    const textH = lines.length * Math.ceil(FONT_SIZE_ACTOR * LINE_HEIGHT_RATIO);
    return {
      width: Math.max(76, maxLineW + 16),
      height: ACTOR_ICON_H + 10 + stereoH + textH,
      lines
    };
  }

  const lines = wrapText(el.label, UC_MAX_TEXT_W, FONT_SIZE_UC);
  const maxLineW = Math.max(...lines.map(l => estimateTextWidth(l, FONT_SIZE_UC)), 64);
  const stereoW = el.stereotype ? estimateTextWidth(`«${el.stereotype}»`, 11) : 0;
  const contentW = Math.max(maxLineW, stereoW);
  const stereoH = el.stereotype ? 16 : 0;
  const contentH = lines.length * Math.ceil(FONT_SIZE_UC * LINE_HEIGHT_RATIO) + stereoH;

  // 楕円の内接矩形に収まるよう横方向をゆとり取り、縦方向はスリムに抑えて全体の縦長化を防ぐ
  const width = Math.max(148, Math.ceil(contentW * 1.18 + 48));
  const height = Math.max(44, Math.ceil(contentH * 1.15 + 18));
  return { width, height, lines };
}

function formatRelationLabel(raw: string | undefined): string[] {
  if (!raw) return [];
  const formatted = raw.replace(/<<([^>]+)>>/g, '«$1»');
  return wrapText(formatted, LABEL_MAX_TEXT_W, FONT_SIZE_LABEL);
}

/**
 * コンテナ内のユースケース群を、ユースケース間関係（include/extend 等）に基づき
 * トポロジカル層（列または行）へ分割する。
 */
function assignUseCaseLayers(
  ids: string[],
  relations: UseCaseRelation[]
): string[][] {
  if (ids.length === 0) return [];
  const idSet = new Set(ids);
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  const orderMap = new Map<string, number>();

  ids.forEach((id, idx) => {
    inDegree.set(id, 0);
    outgoing.set(id, []);
    orderMap.set(id, idx);
  });

  for (const rel of relations) {
    if (!idSet.has(rel.from) || !idSet.has(rel.to) || rel.from === rel.to) continue;
    // 有向関係は from -> to へ層を進める
    if (rel.endHead !== 'none' && rel.startHead === 'none') {
      outgoing.get(rel.from)!.push(rel.to);
      inDegree.set(rel.to, (inDegree.get(rel.to) ?? 0) + 1);
    } else if (rel.startHead !== 'none' && rel.endHead === 'none') {
      outgoing.get(rel.to)!.push(rel.from);
      inDegree.set(rel.from, (inDegree.get(rel.from) ?? 0) + 1);
    }
  }

  const layerOf = new Map<string, number>();
  const queue: string[] = ids.filter(id => (inDegree.get(id) ?? 0) === 0);
  const visited = new Set<string>();

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const curLayer = layerOf.get(cur) ?? 0;
    for (const next of outgoing.get(cur) ?? []) {
      const nextLayer = Math.max(layerOf.get(next) ?? 0, curLayer + 1);
      layerOf.set(next, nextLayer);
      const deg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, deg);
      if (deg <= 0 && !visited.has(next)) {
        queue.push(next);
      }
    }
  }

  // 循環を含む残余ノードは層 0 へ
  for (const id of ids) {
    if (!layerOf.has(id)) layerOf.set(id, 0);
  }

  const maxLayer = Math.max(...Array.from(layerOf.values()), 0);
  const layers: string[][] = Array.from({ length: maxLayer + 1 }, () => []);
  for (const id of ids) {
    layers[layerOf.get(id) ?? 0].push(id);
  }
  for (const layer of layers) {
    layer.sort((a, b) => (orderMap.get(a) ?? 0) - (orderMap.get(b) ?? 0));
  }
  return layers.filter(l => l.length > 0);
}

interface SubtreeLayout {
  width: number;
  height: number;
  elements: PositionedElement[];
  containers: PositionedContainer[];
}

function layoutContainerSubtree(
  container: UseCaseContainer,
  depth: number,
  allContainers: UseCaseContainer[],
  allElements: UseCaseElement[],
  relations: UseCaseRelation[],
  direction: 'LR' | 'TB',
  measured: Map<string, { width: number; height: number; lines: string[] }>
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

/**
 * 外部アクターを主アクター（左側）と副アクター（右側）に振り分ける。
 */
function classifyActors(
  actors: UseCaseElement[],
  relations: UseCaseRelation[]
): { primary: UseCaseElement[]; secondary: UseCaseElement[] } {
  const actorIds = new Set(actors.map(a => a.id));
  const primary: UseCaseElement[] = [];
  const secondary: UseCaseElement[] = [];

  for (const actor of actors) {
    let outgoingToNonActor = 0;
    let incomingFromNonActor = 0;
    let forcedRight = false;

    for (const rel of relations) {
      if (rel.from === actor.id && !actorIds.has(rel.to)) {
        if (rel.directionHint === 'left') forcedRight = true;
        else outgoingToNonActor++;
      } else if (rel.to === actor.id && !actorIds.has(rel.from)) {
        if (rel.directionHint === 'right') forcedRight = true;
        if (rel.endHead !== 'none' && rel.startHead === 'none') {
          incomingFromNonActor++;
        } else {
          outgoingToNonActor++;
        }
      }
    }

    // ユースケースから矢印を受けるのみの副アクター、または明示的に右指定のアクターを右側へ
    if (forcedRight || (incomingFromNonActor > 0 && outgoingToNonActor === 0)) {
      secondary.push(actor);
    } else {
      primary.push(actor);
    }
  }

  return { primary, secondary };
}

/**
 * 楕円・矩形の境界上の接続点を求める。
 */
function clipPointToElement(
  el: PositionedElement,
  targetX: number,
  targetY: number
): { x: number; y: number } {
  const dx = targetX - el.cx;
  const dy = targetY - el.cy;
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
    return { x: el.cx, y: el.cy };
  }

  if (el.element.kind === 'usecase') {
    const rx = el.width / 2 + 2;
    const ry = el.height / 2 + 2;
    const scale = 1 / Math.sqrt((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry));
    return {
      x: el.cx + dx * scale,
      y: el.cy + dy * scale
    };
  }

  // アクターはバウンディングボックスの辺へクリップ
  const hw = el.width / 2 + 4;
  const hh = el.height / 2 + 4;
  const tx = Math.abs(dx) > 0.001 ? hw / Math.abs(dx) : Infinity;
  const ty = Math.abs(dy) > 0.001 ? hh / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty);
  return {
    x: el.cx + dx * t,
    y: el.cy + dy * t
  };
}

function clipPointToBox(box: BoxRect, targetX: number, targetY: number): { x: number; y: number } {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const dx = targetX - cx;
  const dy = targetY - cy;
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return { x: cx, y: cy };
  const hw = box.width / 2;
  const hh = box.height / 2;
  const tx = Math.abs(dx) > 0.001 ? hw / Math.abs(dx) : Infinity;
  const ty = Math.abs(dy) > 0.001 ? hh / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty);
  return { x: cx + dx * t, y: cy + dy * t };
}

export function layoutPlantUmlUseCase(model: PlantUmlUseCaseModel): UseCaseLayout {
  const measured = new Map<string, { width: number; height: number; lines: string[] }>();
  for (const el of model.elements) {
    measured.set(el.id, measureElement(el));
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
      ? primary.reduce((sum, a) => sum + measured.get(a.id)!.height, 0) + 32 * (primary.length - 1)
      : 0;
    const secondaryTotalH = secondary.length > 0
      ? secondary.reduce((sum, a) => sum + measured.get(a.id)!.height, 0) + 32 * (secondary.length - 1)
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

    const placeActorColumn = (actors: UseCaseElement[], colX: number, colW: number) => {
      if (actors.length === 0) return;
      const gap = 36;
      const entries = actors.map(a => {
        const m = measured.get(a.id)!;
        const connectedYs: number[] = [];
        for (const rel of model.relations) {
          if (rel.from === a.id && centerCyMap.has(rel.to)) connectedYs.push(centerCyMap.get(rel.to)!);
          else if (rel.to === a.id && centerCyMap.has(rel.from)) connectedYs.push(centerCyMap.get(rel.from)!);
        }
        const desiredCy = connectedYs.length > 0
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

      for (const e of entries) {
        const x = colX + Math.round((colW - e.m.width) / 2);
        placedElements.push({
          element: e.actor,
          x,
          y: e.y,
          width: e.m.width,
          height: e.m.height,
          cx: x + e.m.width / 2,
          cy: e.y + e.m.height / 2,
          lines: e.m.lines
        });
      }
    };

    placeActorColumn(primary, 0, primaryColW);
    if (secondary.length > 0) {
      const secColW = Math.max(...secondary.map(a => measured.get(a.id)!.width));
      const secOffsetX = centerOffsetX + centerW + (centerW > 0 ? COLUMN_GAP_LR : 0);
      placeActorColumn(secondary, secOffsetX, secColW);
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
  const placedNotes: PositionedNote[] = [];

  const getCurrentBounds = (): BoxRect => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const item of [...placedElements, ...placedContainers, ...placedNotes]) {
      minX = Math.min(minX, item.x);
      minY = Math.min(minY, item.y);
      maxX = Math.max(maxX, item.x + item.width);
      maxY = Math.max(maxY, item.y + item.height);
    }
    if (!Number.isFinite(minX)) return { x: 0, y: 0, width: 200, height: 120 };
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  };

  for (const note of model.notes) {
    const lines = wrapText(note.text, NOTE_MAX_TEXT_W, FONT_SIZE_NOTE);
    const textW = Math.max(...lines.map(l => estimateTextWidth(l, FONT_SIZE_NOTE)), 60);
    const nw = textW + 28;
    const nh = lines.length * Math.ceil(FONT_SIZE_NOTE * LINE_HEIGHT_RATIO) + 20;

    const targetEl = note.targetId ? elBoxMap.get(note.targetId) : undefined;
    const targetCont = note.targetId ? containerBoxMap.get(note.targetId) : undefined;
    const targetBox: BoxRect | undefined = targetEl ?? targetCont;

    if (targetBox) {
      const gap = 34;
      let nx = targetBox.x + targetBox.width + gap;
      let ny = targetBox.y + (targetBox.height - nh) / 2;
      if (note.position === 'left') {
        nx = targetBox.x - nw - gap;
      } else if (note.position === 'top') {
        nx = targetBox.x + (targetBox.width - nw) / 2;
        ny = targetBox.y - nh - gap;
      } else if (note.position === 'bottom') {
        nx = targetBox.x + (targetBox.width - nw) / 2;
        ny = targetBox.y + targetBox.height + gap;
      }

      // 既に置かれたノートと重なる場合は下へずらす
      for (const prev of placedNotes) {
        const overlapX = nx < prev.x + prev.width + 12 && nx + nw + 12 > prev.x;
        const overlapY = ny < prev.y + prev.height + 12 && ny + nh + 12 > prev.y;
        if (overlapX && overlapY) {
          ny = prev.y + prev.height + 14;
        }
      }

      const anchor = clipPointToBox(targetBox, nx + nw / 2, ny + nh / 2);
      placedNotes.push({
        note,
        x: Math.round(nx),
        y: Math.round(ny),
        width: nw,
        height: nh,
        lines,
        anchorX: Math.round(anchor.x),
        anchorY: Math.round(anchor.y)
      });
    } else {
      const bounds = getCurrentBounds();
      placedNotes.push({
        note,
        x: Math.round(bounds.x + bounds.width + 32),
        y: Math.round(bounds.y),
        width: nw,
        height: nh,
        lines
      });
    }
  }

  // 4. タイトル領域の計算と全座標の正規化（minX = MARGIN, minY = MARGIN + titleOffset）
  const titleLines = model.title ? wrapText(model.title, 560, FONT_SIZE_TITLE) : [];
  const titleBlockH = titleLines.length > 0
    ? titleLines.length * Math.ceil(FONT_SIZE_TITLE * 1.35) + 22
    : 0;

  const bounds = getCurrentBounds();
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
  const pairGroups = new Map<string, number>();
  const pairIndex = new Map<string, number>();
  for (const rel of model.relations) {
    const key = [rel.from, rel.to].sort().join('\0');
    pairGroups.set(key, (pairGroups.get(key) ?? 0) + 1);
  }

  const placedRelations: PositionedRelation[] = [];
  for (const rel of model.relations) {
    const fromEl = elBoxMap.get(rel.from);
    const toEl = elBoxMap.get(rel.to);
    const fromCont = containerBoxMap.get(rel.from);
    const toCont = containerBoxMap.get(rel.to);

    if ((!fromEl && !fromCont) || (!toEl && !toCont)) continue;

    const fromCenter = fromEl
      ? { x: fromEl.cx, y: fromEl.cy }
      : { x: fromCont!.x + fromCont!.width / 2, y: fromCont!.y + fromCont!.height / 2 };
    const toCenter = toEl
      ? { x: toEl.cx, y: toEl.cy }
      : { x: toCont!.x + toCont!.width / 2, y: toCont!.y + toCont!.height / 2 };

    const isLrActorUseCase = model.direction === 'LR'
      && fromEl && toEl
      && fromEl.element.kind !== toEl.element.kind
      && Math.abs(toCenter.x - fromCenter.x) > 40;

    let p1: { x: number; y: number };
    let p2: { x: number; y: number };
    if (isLrActorUseCase && fromEl && toEl) {
      const leftToRight = fromEl.cx < toEl.cx;
      // 楕円は左右端、アクターは胴体左右から水平に接続し他楕円へのめり込みを防ぐ
      const actorPortY = (el: PositionedElement) => el.y + 28;
      p1 = fromEl.element.kind === 'actor'
        ? { x: leftToRight ? fromEl.cx + 22 : fromEl.cx - 22, y: actorPortY(fromEl) }
        : { x: leftToRight ? fromEl.x + fromEl.width + 2 : fromEl.x - 2, y: fromEl.cy };
      p2 = toEl.element.kind === 'actor'
        ? { x: leftToRight ? toEl.cx - 22 : toEl.cx + 22, y: actorPortY(toEl) }
        : { x: leftToRight ? toEl.x - 2 : toEl.x + toEl.width + 2, y: toEl.cy };
    } else {
      p1 = fromEl
        ? clipPointToElement(fromEl, toCenter.x, toCenter.y)
        : clipPointToBox(fromCont!, toCenter.x, toCenter.y);
      p2 = toEl
        ? clipPointToElement(toEl, fromCenter.x, fromCenter.y)
        : clipPointToBox(toCont!, fromCenter.x, fromCenter.y);
    }

    const key = [rel.from, rel.to].sort().join('\0');
    const count = pairGroups.get(key) ?? 1;
    const idx = pairIndex.get(key) ?? 0;
    pairIndex.set(key, idx + 1);

    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    // 多重エッジまたは同一列で離れたユースケース同士はカーブで分離
    let bend = 0;
    if (count > 1) {
      bend = (idx - (count - 1) / 2) * 34;
    } else if (
      fromEl && toEl
      && fromEl.element.kind === 'usecase'
      && toEl.element.kind === 'usecase'
      && Math.abs(fromEl.cx - toEl.cx) < 20
      && Math.abs(fromEl.cy - toEl.cy) > 100
    ) {
      bend = 42;
    }

    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    const cx = midX + nx * bend;
    const cy = midY + ny * bend;

    // LR モードのアクター ⇔ ユースケース間は滑らかな S 字 3 次ベジェ曲線で描画
    let c1x: number | undefined;
    let c1y: number | undefined;
    let c2x: number | undefined;
    let c2y: number | undefined;
    let labelX = 0.25 * p1.x + 0.5 * cx + 0.25 * p2.x;
    let labelY = 0.25 * p1.y + 0.5 * cy + 0.25 * p2.y;
    let curved = Math.abs(bend) > 0.5;

    if (isLrActorUseCase && count === 1 && Math.abs(dy) > 8) {
      c1x = Math.round((p1.x + dx * 0.46) * 10) / 10;
      c1y = Math.round(p1.y * 10) / 10;
      c2x = Math.round((p2.x - dx * 0.46) * 10) / 10;
      c2y = Math.round(p2.y * 10) / 10;
      labelX = 0.125 * p1.x + 0.375 * c1x + 0.375 * c2x + 0.125 * p2.x;
      labelY = 0.125 * p1.y + 0.375 * c1y + 0.375 * c2y + 0.125 * p2.y;
      curved = true;
    }

    const labelLines = formatRelationLabel(rel.label);
    const labelWidth = labelLines.length > 0
      ? Math.max(...labelLines.map(l => estimateTextWidth(l, FONT_SIZE_LABEL))) + 14
      : 0;
    const labelHeight = labelLines.length > 0
      ? labelLines.length * Math.ceil(FONT_SIZE_LABEL * 1.3) + 8
      : 0;

    placedRelations.push({
      relation: rel,
      x1: Math.round(p1.x * 10) / 10,
      y1: Math.round(p1.y * 10) / 10,
      x2: Math.round(p2.x * 10) / 10,
      y2: Math.round(p2.y * 10) / 10,
      cx: Math.round(cx * 10) / 10,
      cy: Math.round(cy * 10) / 10,
      c1x,
      c1y,
      c2x,
      c2y,
      labelX: Math.round(labelX * 10) / 10,
      labelY: Math.round(labelY * 10) / 10,
      labelLines,
      labelWidth,
      labelHeight,
      curved
    });
  }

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
