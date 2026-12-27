// ステージ発表モードの純粋な状態遷移・境界計算ロジック（DOM 非依存）。
// stage/index.ts から分離し、L1 単体テストでシーン遷移・スワイプ判定・滞在時間・ページ倍率を検証する。
import { isPositiveNumber } from '../utils/safe-math';

export const AUTO_DWELL = { scene: 7000, build: 2400, afterLight: 800 } as const;
export const SWIPE = { minDx: 50, ratio: 1.5, clickGuardMs: 600 } as const;

export function clampSceneTarget(
  index: number,
  build: number | 'end',
  sceneCount: number,
  buildItemCount: (clampedIndex: number) => number
): { index: number; build: number } | null {
  if (sceneCount <= 0) return null;
  const safeIndex = Number.isFinite(index) ? Math.trunc(index) : 0;
  const clampedIndex = Math.max(0, Math.min(sceneCount - 1, safeIndex));
  const maxBuild = Math.max(0, buildItemCount(clampedIndex));
  if (build === 'end') {
    return { index: clampedIndex, build: maxBuild };
  }
  const safeBuild = Number.isFinite(build) ? Math.trunc(build) : 0;
  return { index: clampedIndex, build: Math.max(0, Math.min(maxBuild, safeBuild)) };
}

export type ShowStepAction =
  | { type: 'build'; build: number }
  | { type: 'scroll'; direction: 1 | -1 }
  | { type: 'scene'; index: number; build: number | 'end'; autoLooped: boolean }
  | { type: 'noop' };

export function computeNextAction(params: {
  build: number;
  buildCount: number;
  canScrollForward: boolean;
  index: number;
  sceneCount: number;
  loop: boolean;
}): ShowStepAction {
  if (params.build < params.buildCount) {
    return { type: 'build', build: params.build + 1 };
  }
  if (params.canScrollForward) {
    return { type: 'scroll', direction: 1 };
  }
  if (params.index < params.sceneCount - 1) {
    return { type: 'scene', index: params.index + 1, build: 0, autoLooped: false };
  }
  if (params.loop && params.sceneCount > 0) {
    return { type: 'scene', index: 0, build: 0, autoLooped: true };
  }
  return { type: 'noop' };
}

export function computePrevAction(params: {
  build: number;
  canScrollBackward: boolean;
  index: number;
}): ShowStepAction {
  if (params.build > 0) {
    return { type: 'build', build: params.build - 1 };
  }
  if (params.canScrollBackward) {
    return { type: 'scroll', direction: -1 };
  }
  if (params.index > 0) {
    return { type: 'scene', index: params.index - 1, build: 'end', autoLooped: false };
  }
  return { type: 'noop' };
}

export function computeSceneDwellMs(params: {
  hasScene: boolean;
  build: number;
  buildCount: number;
  lightCycleSeconds: ReadonlyArray<number>;
}): number {
  if (!params.hasScene) return AUTO_DWELL.scene;
  if (params.build < params.buildCount) return AUTO_DWELL.build;
  const cycles = params.lightCycleSeconds.map(sec => (sec > 0 ? sec * 1000 + AUTO_DWELL.afterLight : 0));
  return Math.max(AUTO_DWELL.scene, ...cycles);
}

export function classifySwipeDirection(dx: number, dy: number): 'next' | 'prev' | null {
  if (Math.abs(dx) < SWIPE.minDx || Math.abs(dx) < Math.abs(dy) * SWIPE.ratio) return null;
  return dx < 0 ? 'next' : 'prev';
}

export function computePageStageScale(
  sceneW: number,
  sceneH: number,
  viewportW: number,
  viewportH: number
): number | null {
  if (!isPositiveNumber(sceneW) || !isPositiveNumber(sceneH) || !isPositiveNumber(viewportW) || !isPositiveNumber(viewportH)) return null;
  // safe-div: 直前の isPositiveNumber により sceneW, sceneH が正の有限値であることを保証済み
  return Math.min((viewportW * 0.88) / sceneW, (viewportH * 0.85) / sceneH);
}
