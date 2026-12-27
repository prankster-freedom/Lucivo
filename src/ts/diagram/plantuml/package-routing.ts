/* ==========================================================================
   PlantUML パッケージ図 ノート配置・関係線ルーティング・ラベル衝突回避（DD-PLANTUML-021, ARC-PLANTUML-002〜003）
   ・外周クリップと矩形交差判定（Liang-Barsky 線分判定・二次ベジェ評価）
   ・既存コンテナ・要素・他ノートとの衝突回避付きノート配置
   ・障害物回避カーブ＋多重エッジ分離による関係線ルーティング
   ・曲線 t 候補選択＋反復押し出しによるラベル衝突解消
   ========================================================================== */
import { safePositiveDiv } from '../../utils/safe-math';
import type { BoxRect } from './types';
import type {
  PackageNote,
  PackageRelation,
  PositionedPackageContainer,
  PositionedPackageElement,
  PositionedPackageNote,
  PositionedPackageRelation
} from './package-types';
import { measurePackageLines } from './package-grid';

export interface DiagramBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function clipRectPoint(rect: BoxRect, targetX: number, targetY: number): { x: number; y: number } {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const dx = targetX - cx;
  const dy = targetY - cy;
  if (Math.abs(dx) <= 1e-6 && Math.abs(dy) <= 1e-6) {
    return { x: cx, y: rect.y };
  }
  const hw = rect.width / 2;
  const hh = rect.height / 2;
  // safe-div: 同一式の Math.abs(dx) > 1e-6 で正値を確認済み
  const sx = Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : Infinity;
  // safe-div: 同一式の Math.abs(dy) > 1e-6 で正値を確認済み
  const sy = Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : Infinity;
  const t = Math.min(sx, sy);
  return {
    x: Math.round((cx + dx * t) * 10) / 10,
    y: Math.round((cy + dy * t) * 10) / 10
  };
}

export function boxesOverlap(a: BoxRect, b: BoxRect, pad = 6): boolean {
  return (
    a.x - pad < b.x + b.width
    && a.x + a.width + pad > b.x
    && a.y - pad < b.y + b.height
    && a.y + a.height + pad > b.y
  );
}

export function isTabbedPackageKind(kind: string): boolean {
  return kind === 'package' || kind === 'folder' || kind === 'namespace';
}

export function getEntityBodyBox(
  id: string,
  positionedContainerById: Map<string, PositionedPackageContainer>,
  entityBoxMap: Map<string, BoxRect>
): BoxRect | undefined {
  const pc = positionedContainerById.get(id);
  if (pc) {
    if (isTabbedPackageKind(pc.container.kind)) {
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
}

export function clipPackageEntityPoint(
  id: string,
  targetX: number,
  targetY: number,
  positionedContainerById: Map<string, PositionedPackageContainer>,
  entityBoxMap: Map<string, BoxRect>
): { x: number; y: number } {
  const body = getEntityBodyBox(id, positionedContainerById, entityBoxMap)!;
  const clipped = clipRectPoint(body, targetX, targetY);
  const pc = positionedContainerById.get(id);
  if (pc && isTabbedPackageKind(pc.container.kind)) {
    const tabW = Math.min(pc.width - 12, pc.tabWidth);
    if (Math.abs(clipped.y - body.y) < 0.6 && clipped.x <= pc.x + tabW) {
      return clipRectPoint({ x: pc.x, y: pc.y, width: pc.width, height: pc.height }, targetX, targetY);
    }
  }
  return clipped;
}

export function getEntityAncestors(
  entityId: string,
  parentOf: Map<string, string | null>
): Set<string> {
  const set = new Set<string>([entityId]);
  let curr: string | null = parentOf.get(entityId) ?? null;
  while (curr !== null && !set.has(curr)) {
    set.add(curr);
    curr = parentOf.get(curr) ?? null;
  }
  return set;
}

export function segHitsBox(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r: BoxRect,
  shrink = 2
): boolean {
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
      // safe-div: 直前の Math.abs(p) < 1e-9 ガードで |p| >= 1e-9 の非ゼロを確認済み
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
}

export function quadPoint(
  p1: { x: number; y: number },
  c: { x: number; y: number },
  p2: { x: number; y: number },
  t: number
): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * p1.x + 2 * u * t * c.x + t * t * p2.x,
    y: u * u * p1.y + 2 * u * t * c.y + t * t * p2.y
  };
}

export function countCurveObstacleHits(
  p1: { x: number; y: number },
  c: { x: number; y: number },
  p2: { x: number; y: number },
  curved: boolean,
  obstacles: BoxRect[]
): number {
  if (obstacles.length === 0) return 0;
  const steps = curved ? 14 : 6;
  let hits = 0;
  for (const obs of obstacles) {
    let prev = p1;
    let hit = false;
    for (let s = 1; s <= steps; s++) {
      // safe-div: steps は 14 または 6 の正定数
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
}

export function placePackageNotes(
  notes: PackageNote[],
  entityBoxMap: Map<string, BoxRect>,
  solidBoxes: BoxRect[],
  diagramBounds: DiagramBounds,
  initialFloatingOffsetY: number
): PositionedPackageNote[] {
  const { minX: diagramMinX, minY: diagramMinY, maxX: diagramMaxX, maxY: diagramMaxY } = diagramBounds;
  const positionedNotes: PositionedPackageNote[] = [];
  const noteBoxes: BoxRect[] = [];
  let floatingOffsetY = initialFloatingOffsetY;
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

  for (const note of notes) {
    const { lines, maxWidth } = measurePackageLines(note.text, 12);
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

  return positionedNotes;
}

export function routePackageRelations(
  relations: PackageRelation[],
  positionedContainers: PositionedPackageContainer[],
  positionedElements: PositionedPackageElement[],
  entityBoxMap: Map<string, BoxRect>,
  parentOf: Map<string, string | null>,
  diagramBounds: DiagramBounds
): PositionedPackageRelation[] {
  const { minX: diagramMinX, minY: diagramMinY, maxX: diagramMaxX, maxY: diagramMaxY } = diagramBounds;
  const positionedContainerById = new Map<string, PositionedPackageContainer>(
    positionedContainers.map(pc => [pc.container.id, pc])
  );

  const allNamedBoxes: Array<{ id: string; rect: BoxRect }> = [
    ...positionedContainers.map(pc => ({ id: pc.container.id, rect: { x: pc.x, y: pc.y, width: pc.width, height: pc.height } })),
    ...positionedElements.map(pe => ({ id: pe.element.id, rect: { x: pe.x, y: pe.y, width: pe.width, height: pe.height } }))
  ];

  // 関係線レイアウト（障害物回避カーブ＋多重エッジ分離）
  const pairCount = new Map<string, number>();
  const pairSeen = new Map<string, number>();
  for (const rel of relations) {
    const k = [rel.from, rel.to].sort().join('::');
    pairCount.set(k, (pairCount.get(k) || 0) + 1);
  }

  const positionedRelations: PositionedPackageRelation[] = [];
  let routeSideCounter = 0;

  for (const rel of relations) {
    const fromBox = getEntityBodyBox(rel.from, positionedContainerById, entityBoxMap);
    const toBox = getEntityBodyBox(rel.to, positionedContainerById, entityBoxMap);
    if (!fromBox || !toBox) continue;

    const fromCx = fromBox.x + fromBox.width / 2;
    const fromCy = fromBox.y + fromBox.height / 2;
    const toCx = toBox.x + toBox.width / 2;
    const toCy = toBox.y + toBox.height / 2;

    let p1 = clipPackageEntityPoint(rel.from, toCx, toCy, positionedContainerById, entityBoxMap);
    let p2 = clipPackageEntityPoint(rel.to, fromCx, fromCy, positionedContainerById, entityBoxMap);

    const k = [rel.from, rel.to].sort().join('::');
    const totalForPair = pairCount.get(k) || 1;
    const idxForPair = pairSeen.get(k) || 0;
    pairSeen.set(k, idxForPair + 1);

    const labelInfo = rel.label ? measurePackageLines(rel.label, 11.5) : { lines: [], maxWidth: 0 };
    const labelWidth = labelInfo.lines.length > 0 ? labelInfo.maxWidth + 14 : 0;
    const labelHeight = labelInfo.lines.length > 0 ? labelInfo.lines.length * 15 + 8 : 0;

    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = safePositiveDiv(-dy, len, 0);
    const ny = safePositiveDiv(dx, len, 0);

    const pairDirSign = rel.from <= rel.to ? 1 : -1;
    const pairNx = nx * pairDirSign;
    const pairNy = ny * pairDirSign;
    const offsetIndex = idxForPair - (totalForPair - 1) / 2;
    let curved = totalForPair > 1;
    const pairStep = Math.max(46, labelHeight + 24);
    let cx = Math.round((midX + pairNx * (curved ? offsetIndex * pairStep : 0)) * 10) / 10;
    let cy = Math.round((midY + pairNy * (curved ? offsetIndex * pairStep : 0)) * 10) / 10;

    // 端点およびその祖先以外のボックスを障害物として収集
    const ignored = new Set<string>([
      ...getEntityAncestors(rel.from, parentOf),
      ...getEntityAncestors(rel.to, parentOf)
    ]);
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
        const np1 = clipPackageEntityPoint(rel.from, cand.x, cand.y, positionedContainerById, entityBoxMap);
        const np2 = clipPackageEntityPoint(rel.to, cand.x, cand.y, positionedContainerById, entityBoxMap);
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

  return positionedRelations;
}

export function resolvePackageLabelCollisions(
  positionedRelations: PositionedPackageRelation[],
  positionedElements: PositionedPackageElement[]
): void {
  // エッジラベル衝突回避（ラベル同士＆ラベル vs ノード矩形の重なり解消）
  const leafNodeBoxes: BoxRect[] = positionedElements.map(pe => ({
    x: pe.x,
    y: pe.y,
    width: pe.width,
    height: pe.height
  }));

  const labeledRels = positionedRelations.filter(pr => pr.labelWidth > 0 && pr.labelHeight > 0);
  if (labeledRels.length === 0) return;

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
