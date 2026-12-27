// ステージ信号光の純粋計算ロジック（DOM・Canvas 非依存）。
// stage-lights.ts から分離し、L1 単体テストでグラフ探索・シーケンス時刻・コメット区間・点灯判定を検証する。
import { isPositiveNumber, safePositiveDiv, toPositiveNumber } from '../utils/safe-math';
import type { StageLightEdge, StageLightPlan } from './contract';

export interface NodeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CometSpan {
  travelled: number;
  step: number;
  first: number;
  last: number;
  strength: number;
}

export const LIGHT_TIMING = {
  speed: 230,
  sequenceGap: 0.08,
  pulse: 0.8,
  nodeReach: 16
} as const;

export function nearestNode(rects: ReadonlyArray<NodeRect>, x: number, y: number, nodeReach: number = LIGHT_TIMING.nodeReach): number {
  let best = -1;
  let bestDistance = nodeReach;
  rects.forEach((r, i) => {
    const dx = Math.max(r.x - x, 0, x - r.x - r.w);
    const dy = Math.max(r.y - y, 0, y - r.y - r.h);
    const distance = Math.hypot(dx, dy);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
    }
  });
  return best;
}

// 根のノードを起点に、光が結線を伝わって届く順に出発の時刻を決める（最短到達時間）。
// 閉路で起点のない結線は、残った結線の先頭を起点にする。閉路の戻りの結線は流すが、届いたノードからは再び伝わらない
export function scheduleGraph(edges: StageLightEdge[], speed: number = LIGHT_TIMING.speed): Map<number, number> {
  const safeSpeed = toPositiveNumber(speed, LIGHT_TIMING.speed);
  const targets = new Set(edges.map(e => e.to));
  const arrival = new Map<number, number>();
  const depth = new Map<number, number>();
  edges.forEach(e => {
    if (e.from >= 0 && !targets.has(e.from)) {
      arrival.set(e.from, 0);
      depth.set(e.from, 0);
    }
  });
  const pending = new Set(edges);
  while (pending.size) {
    let next: StageLightEdge | null = null;
    let nextStart = Infinity;
    pending.forEach(e => {
      const start = e.from < 0 ? 0 : arrival.get(e.from);
      if (start !== undefined && start < nextStart) {
        next = e;
        nextStart = start;
      }
    });
    if (!next) {
      const seed = pending.values().next().value!;
      arrival.set(seed.from, 0);
      depth.set(seed.from, 0);
      continue;
    }
    const chosen: StageLightEdge = next;
    pending.delete(chosen);
    chosen.start = nextStart;
    chosen.depth = chosen.from < 0 ? 0 : (depth.get(chosen.from) ?? 0);
    const reached = nextStart + safePositiveDiv(chosen.length, safeSpeed, 0);
    const prevArrival = arrival.get(chosen.to);
    if (chosen.to >= 0 && (prevArrival === undefined || prevArrival > reached)) {
      arrival.set(chosen.to, reached);
      depth.set(chosen.to, chosen.depth + 1);
    }
  }
  return arrival;
}

export function scheduleSequence(
  edges: StageLightEdge[],
  speed: number = LIGHT_TIMING.speed,
  sequenceGap: number = LIGHT_TIMING.sequenceGap
): void {
  const safeSpeed = toPositiveNumber(speed, LIGHT_TIMING.speed);
  let clock = 0;
  edges.forEach((e, i) => {
    e.start = clock;
    e.depth = i;
    clock += safePositiveDiv(e.length, safeSpeed, 0) + sequenceGap;
  });
}

// 光の現在位置。走っていないとき、または不正寸法（0/負数/非有限）のときは null
export function cometSpan(e: StageLightEdge, t: number): CometSpan | null {
  if (!isPositiveNumber(e.length) || !isPositiveNumber(e.count) || !isPositiveNumber(e.tail) || !isPositiveNumber(e.speed)) return null;
  const travelled = (t - e.start) * e.speed;
  if (travelled <= 0 || travelled - e.tail >= e.length) return null;
  const step = safePositiveDiv(e.length, e.count, 0);
  if (step <= 0) return null;
  return {
    travelled,
    step,
    first: Math.ceil(safePositiveDiv(Math.max(0, travelled - e.tail), step, 0)),
    last: Math.floor(safePositiveDiv(Math.min(travelled, e.length), step, 0)),
    // 終点に着いた後は、尾がノードに吸い込まれるように弱まる
    strength: travelled > e.length ? 1 - safePositiveDiv(travelled - e.length, e.tail, 1) : 1
  };
}

export function isLit(plan: StageLightPlan, t: number, pulseDuration: number = LIGHT_TIMING.pulse): boolean {
  return plan.edges.some(e => t > e.start && (t - e.start) * e.speed - e.tail < e.length)
    || plan.pulses.some(p => t >= p.time && t < p.time + pulseDuration);
}
