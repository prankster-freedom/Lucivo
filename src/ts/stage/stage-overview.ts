import { safePositiveDiv } from '../utils/safe-math';
import { prefersReducedMotion, suspendLights } from './stage-lights';

/* ==========================================================================
   俯瞰（ライトテーブル。DTP-SHOW-070）と光のポインター（DTP-SHOW-080）
   ========================================================================== */
const OVERVIEW = { widthRatio: 0.88, heightRatio: 0.78, gapVw: 1.6, minScale: 0.12, maxCols: 6, zoomMs: 340 } as const;

export interface StageOverviewShowRef {
  active: boolean;
  scenes: HTMLElement[];
  index: number;
  build: number;
  auto: boolean;
  hud: HTMLElement | null;
}

export interface StageOverviewContext {
  show: StageOverviewShowRef;
  curtain: { active: boolean };
  stageContainer: () => HTMLElement | null;
  currentScene: () => HTMLElement | undefined;
  buildItems: (scene: HTMLElement | undefined) => HTMLElement[];
  updateHud: () => void;
  applyScene: (animate: boolean) => void;
  setCurtain: (on: boolean) => void;
  toggleAuto: () => void;
  toggleShowAppearance: () => void;
  setMagnifier?: (on: boolean) => void;
}

export function createStageOverview(ctx: StageOverviewContext) {
  const ov = { active: false, index: 0, busy: false };
  const pointer = { on: false, moved: false, x: 0, y: 0, frame: 0 };

  const overviewWrap = (): HTMLElement | null =>
    ctx.stageContainer()?.querySelector<HTMLElement>('.exhibition-wrap') ?? null;

  const overviewScale = (): number => {
    const wrap = overviewWrap();
    if (!wrap) return 0.2;
    return parseFloat(wrap.style.getPropertyValue(document.documentElement.dataset.pageRatio ? '--page-ov-s' : '--ov-s')) || 0.2;
  };

  function pageSize(): { w: number; h: number } | null {
    if (!document.documentElement.dataset.pageRatio) return null;
    // 画面で測って入れ物に書いたページの大きさ（page-fit.ts の updatePageSize）を使う。先頭のシーンは、別のシーンを出している間は
    // 隠れていて offsetWidth が 0 になり、縮小率が既定値に落ちて升目が画面からはみ出す（ページの幅の上限をなくした #500 で表に出た）
    const host = ctx.stageContainer();
    if (host) {
      const w = parseFloat(host.style.getPropertyValue('--page-width'));
      const h = parseFloat(host.style.getPropertyValue('--page-height'));
      if (w > 0 && h > 0) return { w, h };
    }
    const scene = ctx.show.scenes[0];
    return scene && scene.offsetWidth > 0 && scene.offsetHeight > 0 ? { w: scene.offsetWidth, h: scene.offsetHeight } : null;
  }

  // 画面の幅と高さの両方に収まる縮小率が最も大きくなる列の数（1〜6）を選ぶ。下限を下回る場合はスクロールで見せる
  function layoutOverview(): void {
    const wrap = overviewWrap();
    if (!wrap) return;
    const n = ctx.show.scenes.length;
    const gap = (window.innerWidth * OVERVIEW.gapVw) / 100;
    const fit = (cols: number): number => {
      const rows = Math.max(1, Math.ceil(safePositiveDiv(n, cols, 1)));
      const byWidth = safePositiveDiv(
        safePositiveDiv(window.innerWidth * OVERVIEW.widthRatio - gap * (cols - 1), cols, 0),
        window.innerWidth,
        0
      );
      const byHeight = safePositiveDiv(
        safePositiveDiv(window.innerHeight * OVERVIEW.heightRatio - gap * (rows - 1), rows, 0),
        window.innerHeight,
        0
      );
      return Math.min(byWidth, byHeight);
    };
    let cols = 1;
    for (let c = 2; c <= Math.min(n, OVERVIEW.maxCols); c++) {
      if (fit(c) > fit(cols)) cols = c;
    }
    wrap.style.setProperty('--ov-cols', String(cols));
    const s = Math.max(OVERVIEW.minScale, fit(cols));
    wrap.style.setProperty('--ov-s', s.toFixed(4));
    wrap.style.setProperty('--ov-gap', `${gap.toFixed(1)}px`);
    // 版面の比率のページ（DD-VISUAL-107）: 升目はページの大きさのまま、画面と同じ大きさの升目に収まるよう縮める
    const page = pageSize();
    if (page) {
      const pageScale = Math.min(safePositiveDiv(window.innerWidth, page.w, 1), safePositiveDiv(window.innerHeight, page.h, 1));
      wrap.style.setProperty('--page-ov-s', (s * pageScale).toFixed(4));
    }
  }

  function selectTile(index: number): void {
    ov.index = Math.max(0, Math.min(ctx.show.scenes.length - 1, index));
    ctx.show.scenes.forEach((scene, k) => scene.classList.toggle('is-ov-selected', k === ov.index));
    ctx.show.scenes[ov.index]?.scrollIntoView({ block: 'nearest' });
    ctx.updateHud();
  }

  // 全画面のシーンと一覧の縮小図の間を、transform の補間だけで動かす（toTile: 全画面 → 縮小図）
  function zoomTile(tile: HTMLElement | undefined, toTile: boolean): Promise<Animation | void> {
    if (!tile || prefersReducedMotion() || typeof tile.animate !== 'function') return Promise.resolve();
    tile.classList.add('is-ov-zooming');
    const rect = tile.getBoundingClientRect();
    let full = `translate(${-rect.left}px, ${-rect.top}px) scale(1)`;
    // 版面の比率のページ: 全画面は、舞台の中央に拡大したページの位置と大きさ（DD-VISUAL-107）
    const page = pageSize();
    if (page) {
      const s = Math.min(safePositiveDiv(window.innerWidth * 0.88, page.w, 1), safePositiveDiv(window.innerHeight * 0.85, page.h, 1));
      const left = (window.innerWidth - page.w * s) / 2;
      const top = window.innerHeight * 0.06 + (window.innerHeight * 0.85 - page.h * s) / 2;
      full = `translate(${left - rect.left}px, ${top - rect.top}px) scale(${s})`;
    }
    const small = `scale(${overviewScale()})`;
    const animation = tile.animate([{ transform: toTile ? full : small }, { transform: toTile ? small : full }], {
      duration: OVERVIEW.zoomMs,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: toTile ? 'none' : 'forwards'
    });
    return animation.finished.catch(() => {}).then(() => animation);
  }

  function openOverview(): void {
    if (!ctx.show.active || ov.active || ov.busy) return;
    if (ctx.curtain.active) ctx.setCurtain(false);
    if (ctx.show.auto) ctx.toggleAuto();
    setPointer(false);
    ctx.setMagnifier?.(false);
    ov.active = true;
    suspendLights(true, ctx.currentScene());
    layoutOverview();
    const container = ctx.stageContainer();
    if (container) container.scrollTop = 0;
    const wrap = overviewWrap();
    const scene = ctx.currentScene();
    wrap?.classList.add('is-ov-entering');
    scene?.classList.add('is-ov-zooming');
    document.documentElement.classList.add('is-stage-overview');
    ov.index = Math.max(0, Math.min(ctx.show.scenes.length - 1, ctx.show.index));
    ctx.show.scenes.forEach((s, k) => s.classList.toggle('is-ov-selected', k === ov.index));
    ctx.updateHud();
    void zoomTile(scene, true).then(() => {
      wrap?.classList.remove('is-ov-entering');
      scene?.classList.remove('is-ov-zooming');
    });
  }

  // 俯瞰を閉じて index のシーンを出す。build は項目の表示数（'end' は全部）
  function closeOverview(index: number, build: number | 'end'): void {
    ov.active = false;
    document.documentElement.classList.remove('is-stage-overview');
    ctx.show.scenes.forEach(scene => {
      scene.classList.remove('is-ov-selected', 'is-ov-zooming');
      scene.getAnimations().forEach(a => a.cancel());
    });
    overviewWrap()?.classList.remove('is-ov-entering');
    // 別のシーンへ入るときは、通常の転換（光の帯と下からの登場）を見せる。縮小図と全画面では図の収め方が違い、
    // そのまま切り替えると図の大きさが跳ねるため、登場の動きで吸収する。元のシーンへ戻るときは図が収まっているので出さない
    const changed = index !== ctx.show.index;
    ctx.show.index = index;
    ctx.show.build = build === 'end' ? ctx.buildItems(ctx.show.scenes[index]).length : build;
    ctx.applyScene(changed);
    const container = ctx.stageContainer();
    if (container) container.scrollTop = 0;
    suspendLights(false, ctx.currentScene());
  }

  // 一覧で選んだシーンへ、縮小図を全画面へ拡大して入る。一覧で見たままの姿（項目をすべて表示）で出す
  function openFromOverview(index: number): void {
    if (!ov.active || ov.busy) return;
    selectTile(index);
    ov.busy = true;
    void zoomTile(ctx.show.scenes[index], false).then(() => {
      ov.busy = false;
      closeOverview(index, index === ctx.show.index ? ctx.show.build : 'end');
    });
  }

  function toggleOverview(): void {
    if (ov.active) openFromOverview(ctx.show.index);
    else openOverview();
  }

  function onOverviewKey(event: KeyboardEvent): void {
    const wrap = overviewWrap();
    const cols = (wrap ? parseInt(wrap.style.getPropertyValue('--ov-cols'), 10) : 0) || 1;
    const actions: Record<string, (() => void) | undefined> = {
      ArrowRight: () => selectTile(ov.index + 1),
      ArrowLeft: () => selectTile(ov.index - 1),
      ArrowDown: () => selectTile(ov.index + cols),
      ArrowUp: () => selectTile(ov.index - cols),
      Home: () => selectTile(0),
      End: () => selectTile(ctx.show.scenes.length - 1),
      Enter: () => openFromOverview(ov.index),
      ' ': () => openFromOverview(ov.index),
      // 閉じるときは、俯瞰を開く前のシーンへ戻る
      Escape: () => openFromOverview(ctx.show.index),
      o: () => openFromOverview(ctx.show.index),
      O: () => openFromOverview(ctx.show.index),
      t: ctx.toggleShowAppearance,
      T: ctx.toggleShowAppearance
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    action();
  }

  // 位置の反映は 1 フレームに 1 回、CSS 変数と transform の書き換えだけで行い、レイアウトを読まない
  function paintPointer(): void {
    pointer.frame = 0;
    const layer = ctx.show.hud?.querySelector<HTMLElement>('.stage-pointer');
    if (!layer) return;
    layer.style.setProperty('--px', `${pointer.x}px`);
    layer.style.setProperty('--py', `${pointer.y}px`);
    const dot = layer.firstElementChild as HTMLElement | null;
    if (dot) dot.style.transform = `translate3d(${pointer.x}px, ${pointer.y}px, 0)`;
  }

  function onPointerMove(event: PointerEvent): void {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.moved = true;
    if (pointer.on && !pointer.frame) pointer.frame = requestAnimationFrame(paintPointer);
  }

  function setPointer(on: boolean): void {
    pointer.on = Boolean(on) && ctx.show.active && !ov.active && !ctx.curtain.active;
    if (pointer.on) ctx.setMagnifier?.(false);
    document.documentElement.classList.toggle('is-stage-pointer', pointer.on);
    if (pointer.on) {
      if (!pointer.moved) {
        pointer.x = window.innerWidth / 2;
        pointer.y = window.innerHeight / 2;
      }
      paintPointer();
    }
    ctx.updateHud();
  }

  function togglePointer(): void {
    setPointer(!pointer.on);
  }

  function clearOverviewProps(): void {
    const wrap = overviewWrap();
    if (wrap) ['--ov-cols', '--ov-s', '--ov-gap', '--page-ov-s'].forEach(name => wrap.style.removeProperty(name));
  }

  return {
    ov,
    pointer,
    layoutOverview,
    selectTile,
    openOverview,
    closeOverview,
    openFromOverview,
    toggleOverview,
    onOverviewKey,
    onPointerMove,
    setPointer,
    togglePointer,
    clearOverviewProps
  };
}
