// Visualモードの舞台演出（ARC-STAGE-001〜010, DD-STAGE-010〜058, #488）。
// Visualモードに初めて入ったときに読み込み、高速モードの起動には影響させない（NFR-006）。
// 本体との統合は StageHost 契約（contract.ts）のみを経由し、暗黙グローバル参照やヘッダー DOM .click() を行わない。
import { escapeHtml } from '../utils/escape';
import { safePositiveDiv } from '../utils/safe-math';
import type {
  LucivoStageApi,
  StageAppearance,
  StageHost,
  StageShowStateSnapshot,
  StructurizrStageController
} from './contract';
import {
  FALLBACK_LIGHT_COLORS,
  FALLBACK_LIGHT_COLORS_DARK,
  flows,
  buildPlan,
  prefersReducedMotion,
  mountLights,
  unmountLights,
  resetLights,
  suspendLights,
  clearLightsSuspendedFlag,
  setLightsEnabled,
  isLightsEnabled,
  seekLights,
  getLightPlans,
  setStageLightsDeps
} from './stage-lights';
import { createStageOverview } from './stage-overview';
import { createStageMagnifier, MAGNIFIER_PRESETS } from './stage-magnifier';
import {
  AUTO_DWELL,
  SWIPE,
  clampSceneTarget,
  computeNextAction,
  computePrevAction,
  computeSceneDwellMs,
  classifySwipeDirection,
  computePageStageScale
} from './stage-show-math';

const SCENE_FIT = { maxScale: 2.4, bottomMargin: 108, minHeightRatio: 0.6, scrollRatio: 0.8 } as const;
const HUD_IDLE_MS = 2600;

interface StageRestoreState {
  appearance: StageAppearance;
  viewMode: string;
  isVisualMode: boolean;
  visualLayout: string;
  scrollTop: number;
  fullscreen: boolean;
}

interface StageShowRuntime {
  active: boolean;
  scenes: HTMLElement[];
  index: number;
  build: number;
  auto: boolean;
  autoLooped: boolean;
  timer: ReturnType<typeof setTimeout> | number;
  idleTimer: ReturnType<typeof setTimeout> | number;
  restore: StageRestoreState | null;
  hud: HTMLElement | null;
}

const fallbackHost: StageHost = {
  getSnapshot: () => ({
    appearance: typeof document !== 'undefined' && document.body?.dataset.appearance === 'dark' ? 'dark' : 'light',
    viewMode: 'split',
    isVisualMode: true,
    visualLayout: 'slide',
    infographicStyle: 'shapes'
  }),
  setVisualMode: () => {},
  setViewMode: () => {},
  setAppearance: () => {},
  restoreVisualLayout: () => {},
  enterShowView: () => {},
  restoreShowView: () => {},
  getPalette: () => {
    const dark = typeof document !== 'undefined' && document.body?.dataset.appearance === 'dark';
    return (dark ? FALLBACK_LIGHT_COLORS_DARK : FALLBACK_LIGHT_COLORS).shapes;
  },
  isDocumentEmpty: () => {
    const editor = typeof document !== 'undefined'
      ? (document.getElementById('markdown-editor') as HTMLTextAreaElement | null)
      : null;
    return !editor || editor.value.trim() === '';
  },
  updateSlabSplit: () => {},
  updateAllSlabSplits: () => {},
  clearSpotlight: () => {},
  flushPageFit: () => {},
  isModalOpen: () => false,
  setModalOpen: () => {},
  toast: () => {},
  lang: () => (typeof document !== 'undefined' && document.documentElement?.lang === 'en' ? 'en' : 'ja')
};

let host: StageHost = fallbackHost;

function configure(nextHost: StageHost): void {
  host = nextHost;
  setStageLightsDeps({
    getAppearance: () => host.getSnapshot().appearance,
    getPalette: () => host.getPalette()
  });
}
configure(fallbackHost);

const show: StageShowRuntime = {
  active: false,
  scenes: [],
  index: 0,
  build: 0,
  auto: false,
  autoLooped: false,
  timer: 0,
  idleTimer: 0,
  restore: null,
  hud: null
};
const curtain = { active: false };

const stageContainer = (): HTMLElement | null => document.getElementById('visual-stage-container');
const currentScene = (): HTMLElement | undefined => show.scenes[show.index];
const buildItems = (scene: HTMLElement | undefined): HTMLElement[] =>
  scene ? Array.from(scene.querySelectorAll<HTMLElement>('.vs-steps > li, .vs-points > li')) : [];

let magnifier: ReturnType<typeof createStageMagnifier>;
const overview = createStageOverview({
  show,
  curtain,
  stageContainer,
  currentScene,
  buildItems,
  updateHud,
  applyScene,
  setCurtain,
  toggleAuto,
  toggleShowAppearance,
  setMagnifier: on => magnifier && magnifier.setMagnifier(on)
});
const { ov, pointer } = overview;
magnifier = createStageMagnifier({
  show,
  ov,
  curtain,
  stageContainer,
  currentScene,
  isDarkAppearance: () => host.getSnapshot().appearance === 'dark',
  setPointer: overview.setPointer,
  updateHud
});

function isEn(): boolean {
  return host.lang() === 'en';
}

function buildHud(): HTMLElement {
  const en = isEn();
  const hud = document.createElement('div');
  hud.id = 'stage-hud';
  hud.className = 'stage-hud';
  hud.dataset.lang = en ? 'en' : 'ja';
  hud.innerHTML = `
    <div class="stage-sweep" aria-hidden="true"></div>
    <div class="stage-hint">${en
      ? '→ Next / ← Prev / [ ] Views / O Overview / L Pointer / M Magnifier / B·Q Curtain / A Auto / T Theme / ? Shortcuts / Esc Exit'
      : '→ 次へ ／ ← 戻る ／ [ ] ビュー切替 ／ O 一覧 ／ L ポインター ／ M 拡大鏡 ／ B・Q 幕間 ／ A 自動進行 ／ T 明暗 ／ ? ショートカット一覧 ／ Esc 終了'}</div>
    <div class="stage-pointer" aria-hidden="true"><span class="stage-pointer-dot"></span></div>
    <div class="stage-magnifier" aria-hidden="true"></div>
    <div class="stage-curtain" aria-hidden="true">
      <div class="stage-curtain-inner">
        <span class="stage-curtain-orbit" aria-hidden="true"></span>
        <p class="stage-curtain-eyebrow">Q &amp; A / STANDBY</p>
        <h2 class="stage-curtain-title"></h2>
        <p class="stage-curtain-sub">${en
          ? 'Click a chapter number to jump directly to that scene (Press B / Q / Esc to resume)'
          : '章番号を押すとそのシーンへ直接戻ります（B / Q / Esc で復帰）'}</p>
        <div class="stage-curtain-chapters" role="navigation" aria-label="${en ? 'Jump to chapter' : '章へ戻る'}"></div>
      </div>
    </div>
    <div class="stage-hud-bar">
      <span class="stage-hud-title"></span>
      <span class="stage-hud-count"></span>
      <div class="stage-c4-controls hidden" role="group" aria-label="${en ? 'Structurizr views' : 'Structurizr ビュー切替'}">
        <button type="button" data-stage-action="c4-prev" aria-label="${en ? 'Previous view' : '前のビュー'}">◀</button>
        <span class="stage-c4-label"></span>
        <button type="button" data-stage-action="c4-next" aria-label="${en ? 'Next view' : '次のビュー'}">▶</button>
      </div>
      <div class="stage-mag-controls hidden" role="group" aria-label="${en ? 'Magnifier presets' : '拡大鏡プリセット'}">
        <span class="stage-mag-label">${en ? 'Size' : '径'}</span>
        ${MAGNIFIER_PRESETS.diameterRatios.map((r, i) => `<button type="button" data-mag-size="${i}" aria-pressed="false">${Math.round(r * 100)}%</button>`).join('')}
        <span class="stage-mag-sep" aria-hidden="true"></span>
        <span class="stage-mag-label">${en ? 'Zoom' : '倍率'}</span>
        ${MAGNIFIER_PRESETS.zoomPresets.map((z, i) => `<button type="button" data-mag-zoom="${i}" aria-pressed="false">${z.toFixed(1)}x</button>`).join('')}
      </div>
      <div class="stage-hud-actions">
        <button type="button" data-stage-action="prev" aria-label="${en ? 'Previous' : '前へ'}">←</button>
        <button type="button" data-stage-action="next" aria-label="${en ? 'Next' : '次へ'}">→</button>
        <button type="button" data-stage-action="overview" aria-pressed="false">${en ? 'Overview' : '一覧'}</button>
        <button type="button" data-stage-action="pointer" aria-pressed="false">${en ? 'Pointer' : 'ポインター'}</button>
        <button type="button" data-stage-action="magnifier" aria-pressed="false">${en ? 'Magnifier' : '拡大鏡'}</button>
        <button type="button" data-stage-action="curtain" aria-pressed="false">${en ? 'Curtain' : '幕間'}</button>
        <button type="button" data-stage-action="auto" aria-pressed="false">${en ? 'Auto' : '自動進行'}</button>
        <button type="button" data-stage-action="exit">${en ? 'Exit' : '終了'}</button>
      </div>
    </div>
    <div class="stage-hud-rail" aria-hidden="true"><span class="stage-hud-fill"></span></div>`;
  hud.addEventListener('click', (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const magSizeBtn = target.closest<HTMLElement>('[data-mag-size]');
    if (magSizeBtn) {
      event.stopPropagation();
      magnifier.setSizeIndex(parseInt(magSizeBtn.dataset.magSize || '0', 10));
      return;
    }
    const magZoomBtn = target.closest<HTMLElement>('[data-mag-zoom]');
    if (magZoomBtn) {
      event.stopPropagation();
      magnifier.setZoomIndex(parseInt(magZoomBtn.dataset.magZoom || '0', 10));
      return;
    }
    const pill = target.closest<HTMLElement>('.stage-curtain-pill[data-curtain-scene]');
    if (pill) {
      event.stopPropagation();
      const idx = parseInt(pill.dataset.curtainScene || '', 10);
      setCurtain(false);
      if (!Number.isNaN(idx) && idx >= 0 && idx < show.scenes.length) {
        goToScene(idx, idx === show.index ? show.build : 'end');
      }
      return;
    }
    const action = target.closest<HTMLElement>('[data-stage-action]');
    if (!action) return;
    event.stopPropagation();
    const handlers: Record<string, (() => void) | undefined> = {
      prev,
      next: () => next(),
      auto: toggleAuto,
      exit: exitShow,
      overview: overview.toggleOverview,
      pointer: overview.togglePointer,
      magnifier: magnifier.toggleMagnifier,
      curtain: toggleCurtain,
      'c4-prev': () => { void stepStageC4View(-1); },
      'c4-next': () => { void stepStageC4View(1); }
    };
    handlers[action.dataset.stageAction || '']?.();
  });
  document.body.appendChild(hud);
  return hud;
}

// 図を舞台の残りの高さに収める。ただし文字の判読性の下限（NFR-005）より小さくはしない。収まらない分はスクロールする
function fitSceneDiagrams(scene: HTMLElement): void {
  scene.querySelectorAll('.exhibition-slab-split').forEach(slab => host.updateSlabSplit(slab));
  if (scene.classList.contains('exhibition-slab-split')) host.updateSlabSplit(scene);
  const stage = stageContainer();
  const stageStyle = stage ? getComputedStyle(stage) : null;
  const stageTopPad = stageStyle ? (parseFloat(stageStyle.paddingTop) || 0) : 0;
  const stageBottomPad = stageStyle ? (parseFloat(stageStyle.paddingBottom) || 0) : 0;
  const effectiveBottomMargin = Math.max(SCENE_FIT.bottomMargin, stageBottomPad + 16);
  scene.querySelectorAll<SVGSVGElement>('.exhibition-viewport > svg').forEach(svg => {
    const viewBox = svg.viewBox && svg.viewBox.baseVal;
    if (!viewBox || viewBox.width <= 0 || viewBox.height <= 0) return;
    const prevSvgH = svg.getBoundingClientRect().height;
    const chromeH = Math.max(0, scene.getBoundingClientRect().height - prevSvgH);
    svg.style.removeProperty('--scene-width');
    const svgHost = svg.parentElement as HTMLElement | null;
    if (!svgHost) return;
    const style = getComputedStyle(svgHost);
    const availableWidth = svgHost.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const top = svgHost.getBoundingClientRect().top + parseFloat(style.paddingTop);
    const remaining = window.innerHeight - top - parseFloat(style.paddingBottom) - effectiveBottomMargin;
    const byChrome = window.innerHeight - stageTopPad - effectiveBottomMargin - chromeH;
    const isSplit = Boolean(svg.closest('.exhibition-slab-split'));
    const availableHeight = isSplit
      ? Math.max(160, remaining)
      : Math.max(Math.min(remaining, byChrome), window.innerHeight * SCENE_FIT.minHeightRatio);
    // 文字の下限は設けず、図全体を舞台に収める（NFR-005）
    const scale = Math.min(
      safePositiveDiv(availableWidth, viewBox.width, 0),
      safePositiveDiv(availableHeight, viewBox.height, 0),
      SCENE_FIT.maxScale
    );
    svg.style.setProperty('--scene-width', `${Math.round(viewBox.width * scale)}px`);
  });
}

function applyBuild(scene: HTMLElement | undefined): void {
  const items = buildItems(scene);
  items.forEach((li, idx) => {
    li.classList.toggle('is-built', idx < show.build);
    li.classList.toggle('is-spotlight', idx === show.build - 1);
    li.parentElement?.classList.add('is-building');
  });
}

function getStageC4Controller(): StructurizrStageController | null {
  const c4 = window.LucivoStructurizr as { findControllerInScope?: (scope: Element | undefined) => StructurizrStageController | null } | undefined;
  if (!c4 || typeof c4.findControllerInScope !== 'function') return null;
  return c4.findControllerInScope(currentScene());
}

function syncStageC4Controls(): void {
  const { hud } = show;
  if (!hud) return;
  const ctrlBox = hud.querySelector('.stage-c4-controls');
  if (!ctrlBox) return;
  const ctrl = (!ov.active && !curtain.active) ? getStageC4Controller() : null;
  if (!ctrl) {
    ctrlBox.classList.add('hidden');
    return;
  }
  const summary = ctrl.getSummary();
  const labelEl = ctrlBox.querySelector('.stage-c4-label');
  if (labelEl) {
    labelEl.textContent = `${summary.title} (${summary.index + 1}/${summary.total})`;
  }
  ctrlBox.classList.remove('hidden');
}

async function stepStageC4View(delta: number): Promise<boolean> {
  const ctrl = getStageC4Controller();
  if (!ctrl) return false;
  await ctrl.stepView(delta);
  const scene = currentScene();
  if (show.active && scene) {
    fitSceneDiagrams(scene);
    syncStageC4Controls();
    wakeHud();
  }
  return true;
}

function updateHud(): void {
  const { hud, scenes } = show;
  const index = ov.active ? ov.index : show.index;
  const scene = scenes[index];
  if (!hud || !scene) return;
  const heading = scene.querySelector('h2 span:last-child, h1');
  const titleEl = hud.querySelector('.stage-hud-title');
  const countEl = hud.querySelector('.stage-hud-count');
  const fillEl = hud.querySelector<HTMLElement>('.stage-hud-fill');
  if (titleEl) titleEl.textContent = heading?.textContent ? heading.textContent.trim() : '';
  if (countEl) countEl.textContent = `${String(index + 1).padStart(2, '0')} / ${String(scenes.length).padStart(2, '0')}`;
  if (fillEl) fillEl.style.transform = `scaleX(${scenes.length > 1 ? safePositiveDiv(index + 1, scenes.length, 1) : 1})`;
  const auto = hud.querySelector('[data-stage-action="auto"]');
  if (auto) {
    auto.setAttribute('aria-pressed', String(show.auto));
    auto.classList.toggle('is-active', show.auto);
  }
  const toggles: ReadonlyArray<readonly [string, boolean]> = [
    ['overview', ov.active],
    ['pointer', pointer.on],
    ['magnifier', magnifier.mag.on],
    ['curtain', curtain.active]
  ];
  toggles.forEach(([name, on]) => {
    const button = hud.querySelector(`[data-stage-action="${name}"]`);
    if (!button) return;
    button.setAttribute('aria-pressed', String(on));
    button.classList.toggle('is-active', on);
  });
  const magControls = hud.querySelector('.stage-mag-controls');
  if (magControls) {
    magControls.classList.toggle('hidden', !magnifier.mag.on);
    magControls.querySelectorAll<HTMLElement>('[data-mag-size]').forEach(btn => {
      const active = parseInt(btn.dataset.magSize || '', 10) === magnifier.mag.sizeIdx;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('is-active', active);
    });
    magControls.querySelectorAll<HTMLElement>('[data-mag-zoom]').forEach(btn => {
      const active = parseInt(btn.dataset.magZoom || '', 10) === magnifier.mag.zoomIdx;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('is-active', active);
    });
  }
  syncStageC4Controls();
  document.documentElement.classList.toggle('is-stage-ambient', Boolean(show.active && show.auto && show.autoLooped && show.index === 0));
}

function replaySceneEntrance(scene: HTMLElement): void {
  scene.classList.remove('is-scene-in');
  show.hud?.classList.remove('is-sweeping');
  void scene.offsetWidth;
  scene.classList.add('is-scene-in');
  show.hud?.classList.add('is-sweeping');
}

function applyScene(animate: boolean): void {
  const scene = currentScene();
  if (!scene) return;
  show.scenes.forEach(s => {
    s.classList.toggle('is-scene', s === scene);
    if (s !== scene) s.classList.remove('is-scene-in');
  });
  applyBuild(scene);
  const container = stageContainer();
  if (animate && container) container.scrollTop = 0;
  if (isPageMode()) updatePageStageScale();
  else fitSceneDiagrams(scene);
  if (animate) replaySceneEntrance(scene);
  updateHud();
  if (magnifier.mag.on) magnifier.refreshSnapshot();
  scheduleAuto();
}

function goToScene(index: number, build: number | 'end'): void {
  const target = clampSceneTarget(index, build, show.scenes.length, i => buildItems(show.scenes[i]).length);
  if (!target) return;
  show.index = target.index;
  show.build = target.build;
  applyScene(true);
}

// 画面に収まらない章は、次の章へ進む前に残りをスクロールで見せる。動かしたら true を返す
function scrollScene(direction: number): boolean {
  const stage = stageContainer();
  if (!stage) return false;
  const room = direction > 0 ? stage.scrollHeight - stage.clientHeight - stage.scrollTop : stage.scrollTop;
  if (room <= 4) return false;
  stage.scrollBy({ top: direction * stage.clientHeight * SCENE_FIT.scrollRatio, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  return true;
}

function next(loop = false): void {
  const items = buildItems(currentScene());
  const action = computeNextAction({
    build: show.build,
    buildCount: items.length,
    canScrollForward: show.build >= items.length && scrollScene(1),
    index: show.index,
    sceneCount: show.scenes.length,
    loop
  });
  if (action.type === 'build') {
    show.build = action.build;
    applyBuild(currentScene());
    scheduleAuto();
  } else if (action.type === 'scroll') {
    scheduleAuto();
  } else if (action.type === 'scene') {
    show.autoLooped = action.autoLooped;
    goToScene(action.index, action.build);
  }
}

function prev(): void {
  show.autoLooped = false;
  const action = computePrevAction({
    build: show.build,
    canScrollBackward: show.build <= 0 && scrollScene(-1),
    index: show.index
  });
  if (action.type === 'build') {
    show.build = action.build;
    applyBuild(currentScene());
    scheduleAuto();
  } else if (action.type === 'scroll') {
    scheduleAuto();
  } else if (action.type === 'scene') {
    goToScene(action.index, action.build);
  }
}

function sceneDwell(scene: HTMLElement | undefined): number {
  if (!scene) return AUTO_DWELL.scene;
  const items = buildItems(scene);
  if (show.build < items.length) return AUTO_DWELL.build;
  // 図のある章は、光が図を一巡してから次へ進む
  const lightCycleSeconds = Array.from(scene.querySelectorAll<SVGSVGElement>('.exhibition-viewport > svg')).map(svg => {
    const flow = flows.get(svg);
    if (flow && !flow.plan && svg.getScreenCTM()) buildPlan(flow);
    return flow && flow.plan ? flow.plan.cycle : 0;
  });
  return computeSceneDwellMs({ hasScene: true, build: show.build, buildCount: items.length, lightCycleSeconds });
}

function scheduleAuto(): void {
  clearTimeout(show.timer);
  if (!show.active || !show.auto) return;
  show.timer = setTimeout(() => next(true), sceneDwell(currentScene()));
}

function toggleAuto(): void {
  show.auto = !show.auto;
  if (!show.auto) show.autoLooped = false;
  updateHud();
  scheduleAuto();
}

function renderCurtainChapters(): void {
  if (!show.hud) return;
  const firstHeading = show.scenes[0]?.querySelector('h1, h2 span:last-child');
  const titleEl = show.hud.querySelector('.stage-curtain-title');
  if (titleEl) titleEl.textContent = firstHeading?.textContent ? firstHeading.textContent.trim() : 'Lucivo Presentation';
  const nav = show.hud.querySelector('.stage-curtain-chapters');
  if (!nav) return;
  nav.innerHTML = show.scenes.map((scene, idx) => {
    const heading = scene.querySelector('h2 span:last-child, h1');
    const label = heading?.textContent ? heading.textContent.trim() : `Scene ${idx}`;
    const no = String(idx).padStart(2, '0');
    const activeClass = idx === show.index ? ' is-current' : '';
    return `<button type="button" class="stage-curtain-pill${activeClass}" data-curtain-scene="${idx}" title="${escapeHtml(label)}"><span class="stage-curtain-pill-no">${no}</span><span class="stage-curtain-pill-label">${escapeHtml(label)}</span></button>`;
  }).join('');
}

function setCurtain(on: boolean): void {
  const willActive = Boolean(on) && show.active;
  if (willActive === curtain.active) return;
  if (willActive) {
    if (ov.active) overview.closeOverview(show.index, show.build);
    if (show.auto) toggleAuto();
    overview.setPointer(false);
    magnifier.setMagnifier(false);
    curtain.active = true;
    suspendLights(true, currentScene());
    renderCurtainChapters();
    document.documentElement.classList.add('is-stage-curtain');
    show.hud?.querySelector('.stage-curtain')?.setAttribute('aria-hidden', 'false');
  } else {
    curtain.active = false;
    document.documentElement.classList.remove('is-stage-curtain');
    show.hud?.querySelector('.stage-curtain')?.setAttribute('aria-hidden', 'true');
    if (!ov.active) suspendLights(false, currentScene());
  }
  updateHud();
}

function toggleCurtain(): void {
  setCurtain(!curtain.active);
}

function wakeHud(): void {
  document.documentElement.classList.remove('is-stage-idle');
  clearTimeout(show.idleTimer);
  show.idleTimer = setTimeout(() => document.documentElement.classList.add('is-stage-idle'), HUD_IDLE_MS);
}

function isEditableFocused(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
}

function onShowKey(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (isEditableFocused()) return;
  if (host.isModalOpen('shortcut-modal')) {
    if (event.key === 'Escape' || event.key === '?') {
      event.preventDefault();
      event.stopPropagation();
      host.setModalOpen('shortcut-modal', false);
    }
    return;
  }
  if (event.key === '?') {
    event.preventDefault();
    event.stopPropagation();
    host.setModalOpen('shortcut-modal', true);
    return;
  }
  if (curtain.active) {
    if (['b', 'B', 'q', 'Q', 'Escape'].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      setCurtain(false);
    } else if (event.key === 't' || event.key === 'T') {
      event.preventDefault();
      event.stopPropagation();
      toggleShowAppearance();
    } else if (event.key === 'o' || event.key === 'O') {
      event.preventDefault();
      event.stopPropagation();
      setCurtain(false);
      overview.openOverview();
    }
    return;
  }
  if (ov.active) {
    overview.onOverviewKey(event);
    return;
  }
  // Structurizr ビュー切替ショートカット（[ / ] および補助 Shift+ArrowLeft / Shift+ArrowRight。ARC-STRUCTURIZR-006）
  if (event.key === '[' || (event.shiftKey && event.key === 'ArrowLeft')) {
    if (getStageC4Controller()) {
      event.preventDefault();
      event.stopPropagation();
      void stepStageC4View(-1);
      return;
    }
  }
  if (event.key === ']' || (event.shiftKey && event.key === 'ArrowRight')) {
    if (getStageC4Controller()) {
      event.preventDefault();
      event.stopPropagation();
      void stepStageC4View(1);
      return;
    }
  }
  if (magnifier.mag.on && (event.key === '1' || event.key === '2' || event.key === '3')) {
    event.preventDefault();
    event.stopPropagation();
    magnifier.setSizeIndex(parseInt(event.key, 10) - 1);
    return;
  }
  const actions: Record<string, (() => void) | undefined> = {
    ArrowRight: () => next(),
    ArrowDown: () => next(),
    PageDown: () => next(),
    ' ': () => next(),
    Enter: () => next(),
    ArrowLeft: prev,
    ArrowUp: prev,
    PageUp: prev,
    Backspace: prev,
    Home: () => { show.autoLooped = false; goToScene(0, 0); },
    End: () => { show.autoLooped = false; goToScene(show.scenes.length - 1, 'end'); },
    a: toggleAuto,
    A: toggleAuto,
    t: toggleShowAppearance,
    T: toggleShowAppearance,
    o: overview.toggleOverview,
    O: overview.toggleOverview,
    l: overview.togglePointer,
    L: overview.togglePointer,
    m: magnifier.toggleMagnifier,
    M: magnifier.toggleMagnifier,
    b: toggleCurtain,
    B: toggleCurtain,
    q: toggleCurtain,
    Q: toggleCurtain,
    Escape: exitShow
  };
  const action = actions[event.key];
  if (!action) return;
  event.preventDefault();
  event.stopPropagation();
  action();
}

// スマホの左右スワイプで送り戻す（FR-STAGE-002、DD-STAGE-046）。左スワイプで次、右スワイプで前
const swipe = { x: 0, y: 0, tracking: false, guardUntil: 0 };

// 横にスクロールする内容（表など）の上で始めた指の動きは、その内容のスクロールに任せる
function inHorizontalScroller(target: Element | null): boolean {
  const stage = stageContainer();
  for (let el = target; el && el !== stage; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

function onShowTouchStart(event: TouchEvent): void {
  const target = event.target instanceof Element ? event.target : null;
  swipe.tracking = event.touches.length === 1 && !ov.active && !curtain.active
    && !(target && target.closest('a, button, select, .lucivo-structurizr-bar, .c4-drilldown-badge')) && !inHorizontalScroller(target);
  if (!swipe.tracking) return;
  swipe.x = event.touches[0].clientX;
  swipe.y = event.touches[0].clientY;
}

function onShowTouchEnd(event: TouchEvent): void {
  if (!swipe.tracking) return;
  swipe.tracking = false;
  const touch = event.changedTouches[0];
  if (!touch) return;
  const dir = classifySwipeDirection(touch.clientX - swipe.x, touch.clientY - swipe.y);
  if (!dir) return;
  // スワイプの後に届くクリックで、もう 1 枚送らないようにする
  swipe.guardUntil = performance.now() + SWIPE.clickGuardMs;
  if (dir === 'next') next();
  else prev();
}

function onShowTouchCancel(): void {
  swipe.tracking = false;
}

function onShowClick(event: MouseEvent): void {
  if (performance.now() < swipe.guardUntil) {
    swipe.guardUntil = 0;
    event.stopPropagation();
    event.preventDefault();
    return;
  }
  const target = event.target instanceof Element ? event.target : null;
  if (ov.active) {
    event.stopPropagation();
    event.preventDefault();
    const tile = target ? show.scenes.find(scene => scene.contains(target)) : undefined;
    if (tile) overview.openFromOverview(show.scenes.indexOf(tile));
    return;
  }
  if (target?.closest('a, button, select, .lucivo-structurizr-bar, .c4-drilldown-badge')) return;
  event.stopPropagation();
  next();
}

function getFullscreenElement(): Element | null {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function onFullscreenChange(): void {
  if (getFullscreenElement()) {
    if (show.active && show.restore) show.restore.fullscreen = true;
  } else if (show.active && show.restore?.fullscreen) {
    exitShow();
  }
}

function toggleShowAppearance(): void {
  const nextAppearance: StageAppearance = host.getSnapshot().appearance === 'dark' ? 'light' : 'dark';
  host.setAppearance(nextAppearance);
}

// 版面の比率のページ（DD-VISUAL-107）があるか。あるときは、ページの組みを一様に拡大して見せる
function isPageMode(): boolean {
  return Boolean(document.documentElement.dataset.pageRatio);
}

// ページを画面に合わせる倍率。舞台の余白（上 6vh・下 9vh・左右 6vw）を引いた大きさに収める
function updatePageStageScale(): void {
  const container = stageContainer();
  const wrap = container?.querySelector<HTMLElement>('.exhibition-wrap');
  const scene = currentScene();
  if (!wrap || !scene || !isPageMode()) return;
  const scale = computePageStageScale(scene.offsetWidth, scene.offsetHeight, window.innerWidth, window.innerHeight);
  if (scale === null) return;
  wrap.style.setProperty('--page-stage-scale', scale.toFixed(4));
}

function collectScenes(): HTMLElement[] {
  // ページ割りの待ち行列を処理しきってから、続きのページを含めてシーンを集める（ARC-VISUAL-009）
  host.flushPageFit();
  const wrap = stageContainer()?.querySelector('.exhibition-wrap');
  return wrap ? Array.from(wrap.querySelectorAll<HTMLElement>(':scope > .exhibition-hero, :scope > .exhibition-slab')) : [];
}

// 発表中に明暗を切り替えると図の DOM が作り直されるため、シーンを取り直す
function refreshScenes(): void {
  show.scenes = collectScenes();
  show.index = Math.min(show.index, Math.max(0, show.scenes.length - 1));
  applyScene(false);
  if (ov.active && show.scenes.length) {
    overview.layoutOverview();
    overview.selectTile(ov.index);
  }
}

function enterShow(): void {
  if (show.active) return;
  if (host.isDocumentEmpty()) {
    host.toast(isEn() ? 'No chapters to present' : '発表する章がありません');
    return;
  }
  const scroller = document.getElementById('preview-scroll');
  const snap = host.getSnapshot();
  show.restore = {
    appearance: snap.appearance,
    viewMode: snap.viewMode,
    isVisualMode: snap.isVisualMode,
    visualLayout: snap.visualLayout,
    scrollTop: scroller ? scroller.scrollTop : 0,
    fullscreen: false
  };
  // どの誌面用途を閲覧中でも、ステージ発表中は実効レイアウトを slide（16:10）に切り替えて組版する（DTP-SHOW-020, DD-VISUAL-107）。
  // 先に is-stage-show を付与したうえで Visual + Canvas + Dark へ一括遷移し、二重 renderApp() と旧レイアウトでの無駄な組版を防ぐ
  document.documentElement.classList.add('is-stage-show');
  host.enterShowView();
  show.scenes = collectScenes();
  if (!show.scenes.length) {
    document.documentElement.classList.remove('is-stage-show');
    restoreView();
    host.flushPageFit();
    host.toast(isEn() ? 'No chapters to present' : '発表する章がありません');
    return;
  }
  const container = stageContainer();
  host.clearSpotlight(container);
  show.active = true;
  show.index = 0;
  show.build = 0;
  show.auto = false;
  show.autoLooped = false;
  curtain.active = false;
  const curLang = isEn() ? 'en' : 'ja';
  if (show.hud && show.hud.dataset.lang !== curLang) {
    show.hud.remove();
    show.hud = null;
  }
  show.hud = show.hud || buildHud();
  document.addEventListener('keydown', onShowKey, true);
  document.addEventListener('mousemove', wakeHud);
  document.addEventListener('pointermove', overview.onPointerMove);
  document.addEventListener('pointermove', magnifier.onPointerMove);
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);
  container?.addEventListener('click', onShowClick, true);
  container?.addEventListener('touchstart', onShowTouchStart, { capture: true, passive: true });
  container?.addEventListener('touchend', onShowTouchEnd, { capture: true, passive: true });
  container?.addEventListener('touchcancel', onShowTouchCancel, { capture: true, passive: true });
  swipe.tracking = false;
  swipe.guardUntil = 0;
  window.addEventListener('resize', refitScene);
  document.addEventListener('lucivo:pagefit', onPageFit);
  wakeHud();
  applyScene(true);

  const fullscreen = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
  if (fullscreen) {
    fullscreen.then(
      () => { if (show.restore) show.restore.fullscreen = true; },
      () => {}
    );
  }
  host.onShowStateChange?.(true);
}

function refitScene(): void {
  const scene = currentScene();
  if (!show.active || !scene) return;
  if (ov.active) overview.layoutOverview();
  else if (isPageMode()) updatePageStageScale();
  else fitSceneDiagrams(scene);
  if (magnifier.mag.on) magnifier.refreshSnapshot();
}

// 発表中にページ割りが決め直されたら（明暗の切り替えで作り直したときなど）、続きのページを含めてシーンを取り直す
function onPageFit(): void {
  if (show.active) refreshScenes();
}

function restoreView(): void {
  if (!show.restore) return;
  const { appearance, viewMode, isVisualMode, visualLayout } = show.restore;
  host.restoreShowView({ appearance, viewMode, isVisualMode, visualLayout });
}

function exitShow(): void {
  if (!show.active) return;
  const lastScene = currentScene();
  const lastIndex = show.index;
  if (curtain.active) {
    curtain.active = false;
    document.documentElement.classList.remove('is-stage-curtain');
    show.hud?.querySelector('.stage-curtain')?.setAttribute('aria-hidden', 'true');
    clearLightsSuspendedFlag();
  }
  if (ov.active) {
    ov.active = false;
    ov.busy = false;
    document.documentElement.classList.remove('is-stage-overview');
    overview.clearOverviewProps();
    clearLightsSuspendedFlag();
  }
  overview.setPointer(false);
  magnifier.setMagnifier(false);
  show.active = false;
  show.auto = false;
  show.autoLooped = false;
  clearTimeout(show.timer);
  clearTimeout(show.idleTimer);
  document.documentElement.classList.remove('is-stage-show', 'is-stage-idle', 'is-stage-ambient', 'is-stage-curtain', 'is-stage-magnifier');
  document.removeEventListener('keydown', onShowKey, true);
  document.removeEventListener('mousemove', wakeHud);
  document.removeEventListener('pointermove', overview.onPointerMove);
  document.removeEventListener('pointermove', magnifier.onPointerMove);
  document.removeEventListener('fullscreenchange', onFullscreenChange);
  document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
  const container = stageContainer();
  container?.removeEventListener('click', onShowClick, true);
  container?.removeEventListener('touchstart', onShowTouchStart, true);
  container?.removeEventListener('touchend', onShowTouchEnd, true);
  container?.removeEventListener('touchcancel', onShowTouchCancel, true);
  window.removeEventListener('resize', refitScene);
  document.removeEventListener('lucivo:pagefit', onPageFit);
  if (getFullscreenElement() && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  host.onShowStateChange?.(false);

  show.scenes.forEach(scene => {
    scene.classList.remove('is-scene', 'is-scene-in', 'is-ov-selected', 'is-ov-zooming');
    scene.getAnimations().forEach(a => a.cancel());
    buildItems(scene).forEach(li => {
      li.classList.remove('is-built', 'is-spotlight');
      li.parentElement?.classList.remove('is-building');
    });
    scene.querySelectorAll<SVGSVGElement>('.exhibition-viewport > svg').forEach(svg => svg.style.removeProperty('--scene-width'));
  });
  restoreView();
  const afterSnap = host.getSnapshot();
  if (afterSnap.viewMode === 'editor') return;
  // 発表を終えた章を、通常の表示でも見える位置に出す（Visual 時は collectScenes 内で flushPageFit を 1 回だけ行う）
  const target: Element | undefined = afterSnap.isVisualMode
    ? (collectScenes()[lastIndex] || lastScene)
    : (() => {
        const std = document.getElementById('standard-doc-container');
        const h2s = std ? Array.from(std.querySelectorAll('h2')) : [];
        return h2s[Math.max(0, lastIndex - 1)] || h2s[0];
      })();
  if (target && target.isConnected) target.scrollIntoView({ block: 'start' });
  if (afterSnap.isVisualMode && !isPageMode()) {
    host.updateAllSlabSplits(stageContainer());
  }
}

function mount(container: ParentNode): void {
  mountLights(container);
  if (show.active) refreshScenes();
}

const stageApi: LucivoStageApi = {
  configure,
  mount,
  mountLights,
  unmountLights,
  resetLights,
  enterShow,
  exitShow,
  toggleLights(enabled?: boolean): boolean {
    if (typeof enabled === 'boolean') {
      setLightsEnabled(enabled, show.active, currentScene());
    } else {
      setLightsEnabled(!isLightsEnabled(), show.active, currentScene());
    }
    return isLightsEnabled();
  },
  isLightsEnabled,
  // 確認用: t 秒の時点の光で止める（null で再開）。テストとゲラの撮影で使う
  seekLights,
  lightPlans: getLightPlans,
  showState: (): StageShowStateSnapshot => ({
    active: show.active,
    index: show.index,
    build: show.build,
    auto: show.auto,
    autoLooped: Boolean(show.autoLooped),
    scenes: show.scenes.length,
    overview: ov.active,
    selected: ov.index,
    pointer: pointer.on,
    magnifier: magnifier.mag.on,
    magnifierSize: magnifier.mag.sizeIdx,
    magnifierZoom: magnifier.mag.zoomIdx,
    magnifierFallback: magnifier.mag.fallback,
    magnifierFallbackReason: magnifier.mag.fallbackReason,
    curtain: curtain.active
  })
};

if (typeof window !== 'undefined') {
  window.LucivoStage = stageApi;
}

export { stageApi };
