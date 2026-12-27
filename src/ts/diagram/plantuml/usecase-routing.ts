/* ==========================================================================
   PlantUML ユースケース図 接続点クリップ・ノート配置・関係線ルーティング（DD-PLANTUML-012）
   ・楕円・矩形境界の接続点クリップ
   ・全体バウンディングボックス算出
   ・ノート配置（重なり回避付き）と関係線カーブ・ラベル位置算出
   ========================================================================== */
import { safePositiveDiv } from '../../utils/safe-math';
import type {
  BoxRect,
  DiagramDirection,
  PositionedContainer,
  PositionedElement,
  PositionedNote,
  PositionedRelation,
  UseCaseNote,
  UseCaseRelation
} from './types';
import {
  FONT_SIZE_LABEL,
  FONT_SIZE_NOTE,
  LINE_HEIGHT_RATIO,
  NOTE_MAX_TEXT_W,
  estimateTextWidth,
  formatRelationLabel,
  wrapText
} from './usecase-metrics';

/**
 * 楕円・矩形の境界上の接続点を求める。
 */
export function clipPointToElement(
  el: PositionedElement,
  targetX: number,
  targetY: number
): { x: number; y: number } {
  const dx = targetX - el.cx;
  const dy = targetY - el.cy;
  if (Math.abs(dx) <= 0.001 && Math.abs(dy) <= 0.001) {
    return { x: el.cx, y: el.cy };
  }

  if (el.element.kind === 'usecase') {
    const rx = Math.max(1, el.width / 2 + 2);
    const ry = Math.max(1, el.height / 2 + 2);
    const denom = Math.hypot(safePositiveDiv(dx, rx, 0), safePositiveDiv(dy, ry, 0));
    const scale = safePositiveDiv(1, denom, 0);
    return {
      x: el.cx + dx * scale,
      y: el.cy + dy * scale
    };
  }

  // アクターはバウンディングボックスの辺へクリップ
  const hw = el.width / 2 + 4;
  const hh = el.height / 2 + 4;
  // safe-div: 同一式の Math.abs(dx) > 0.001 で正値を確認済み
  const tx = Math.abs(dx) > 0.001 ? hw / Math.abs(dx) : Infinity;
  // safe-div: 同一式の Math.abs(dy) > 0.001 で正値を確認済み
  const ty = Math.abs(dy) > 0.001 ? hh / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty);
  return {
    x: el.cx + dx * t,
    y: el.cy + dy * t
  };
}

export function clipPointToBox(box: BoxRect, targetX: number, targetY: number): { x: number; y: number } {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const dx = targetX - cx;
  const dy = targetY - cy;
  if (Math.abs(dx) <= 0.001 && Math.abs(dy) <= 0.001) return { x: cx, y: cy };
  const hw = box.width / 2;
  const hh = box.height / 2;
  // safe-div: 同一式の Math.abs(dx) > 0.001 で正値を確認済み
  const tx = Math.abs(dx) > 0.001 ? hw / Math.abs(dx) : Infinity;
  // safe-div: 同一式の Math.abs(dy) > 0.001 で正値を確認済み
  const ty = Math.abs(dy) > 0.001 ? hh / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty);
  return { x: cx + dx * t, y: cy + dy * t };
}

export function computeUseCaseBounds(
  placedElements: PositionedElement[],
  placedContainers: PositionedContainer[],
  placedNotes: PositionedNote[]
): BoxRect {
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
}

export function placeUseCaseNotes(
  notes: UseCaseNote[],
  placedElements: PositionedElement[],
  placedContainers: PositionedContainer[],
  elBoxMap: Map<string, PositionedElement>,
  containerBoxMap: Map<string, PositionedContainer>
): PositionedNote[] {
  const placedNotes: PositionedNote[] = [];

  for (const note of notes) {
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
      const bounds = computeUseCaseBounds(placedElements, placedContainers, placedNotes);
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

  return placedNotes;
}

export function routeUseCaseRelations(
  relations: UseCaseRelation[],
  direction: DiagramDirection,
  elBoxMap: Map<string, PositionedElement>,
  containerBoxMap: Map<string, PositionedContainer>
): PositionedRelation[] {
  const pairGroups = new Map<string, number>();
  const pairIndex = new Map<string, number>();
  for (const rel of relations) {
    const key = [rel.from, rel.to].sort().join('\0');
    pairGroups.set(key, (pairGroups.get(key) ?? 0) + 1);
  }

  const placedRelations: PositionedRelation[] = [];
  for (const rel of relations) {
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

    const isLrActorUseCase = direction === 'LR'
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
    const nx = safePositiveDiv(-dy, len, 0);
    const ny = safePositiveDiv(dx, len, 0);

    // 多重エッジまたは同一列で離れたユースケース同士はカーブで分離
    // 双方向エッジ（A -> B と B -> A）は p1/p2 が反転するため、多重エッジ時は正規化方向の法線で分離する
    let bend = 0;
    let bendNx = nx;
    let bendNy = ny;
    if (count > 1) {
      bend = (idx - (count - 1) / 2) * 34;
      const pairDirSign = rel.from <= rel.to ? 1 : -1;
      bendNx = nx * pairDirSign;
      bendNy = ny * pairDirSign;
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
    const cx = midX + bendNx * bend;
    const cy = midY + bendNy * bend;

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

  return placedRelations;
}
