// @ts-nocheck
// 用途別 5 誌面とページ割り（FR-VISUAL-015, FR-VISUAL-018, FR-VISUAL-019, ARC-VISUAL-005〜011, DD-VISUAL-100〜116）
// Visualモードのページ区切り 4 用途（slide / a4-portrait-1col / a4-portrait-2col / a4-landscape-2col）で、
// 表紙と各章を用途別の基準幅・縦横比の箱（ページ）にし、収まらない章は段階的に詰め、最終段階でも収まらなければ続きのページに分ける。
// 冊子 2 段組み用途（a4-portrait-2col / a4-landscape-2col）では標準章本文を左段→右段の 2 列グリッドへ順次流し込み、最終ページは左右の高さを揃える。
// 計算後のスタイル（getComputedStyle）は読まない（TC-VISUAL-019）。余白は CSS（visual-page.css）と同じ定数で持つ。
import { state, normalizeVisualLayout, type VisualLayoutId } from './state';
import { isSkippedSlab, updateAllSlabSplits } from '../diagram/svg-postprocess';
import { safePositiveDiv } from '../utils/safe-math';
import {
  FRAME_BUDGET,
  PAGE_BASE_WIDTH,
  PAGE_SCALE_IDS,
  PAGE_SCALE_KEY,
  STEP_MAX,
  TOLERANCE,
  type PageScale,
  computePageLayout,
  computePageWidth,
  computePrintZoom,
  computeViewportDistance,
  estimateStartStep,
  normalizePageScale,
  ratioForLayout
} from './page-fit-geometry';
import {
  applyStep,
  baseWidth,
  beginPageScalePass,
  bodyChildren,
  captureScrollAnchor,
  centerPage,
  contentLimit,
  endPageScalePass,
  firstPageOf,
  fitWidthOf,
  fits,
  fullCodeText,
  getWrap,
  isBooklet,
  isPage,
  isPageBoxActive,
  isPrinting,
  isTucked,
  overflowOf,
  pageScale,
  ratioValue,
  removePageWithContinuations,
  resetPassPageScale,
  restoreScrollAnchor,
  touchedPages,
  usesPageLayout
} from './page-fit-dom';
import {
  addPill,
  finalizeGroup,
  restoreGroup,
  shrinkToFit,
  splitPage
} from './page-fit-split';
import { isEligibleTwoColSlab, tryFitTwoColGroup } from './page-fit-twocol';
import {
  type TuckHooks,
  releaseTuckedElement,
  releaseTuckedIn,
  runTuckPass,
  untuckFrom
} from './page-fit-tuck';

export {
  PAGE_BASE_WIDTH,
  PAGE_SCALE_IDS,
  PAGE_SCALE_KEY,
  type PageScale,
  computePageLayout,
  computePageWidth,
  fullCodeText,
  isPageBoxActive,
  normalizePageScale,
  removePageWithContinuations
};

const queue = new Set<HTMLElement>();
let frameScheduled = false;
let frameId = 0;
let observedWrap: HTMLElement | null = null;
let lastWrapWidth = 0;
let resizeTimer = 0;
let resizePending = false;
let resizeObserver: ResizeObserver | null = null;
let splitsDirty = false;
let deferredWhileHidden = false;
let needsMaxWidthSync = false;
let scrollerObserver: ResizeObserver | null = null;
let observedScroller: Element | null = null;
// 追い込みを見直す章（決め直した章の先頭ページ）
const tuckDirty = new Set<HTMLElement>();

const tuckHooks: TuckHooks = {
  queue,
  tuckDirty,
  fitGroup
};

const onReleaseTucked = (pages: HTMLElement[]) => releaseTuckedIn(pages, tuckHooks);

/* ==========================================================================
   用途と比率（DD-VISUAL-100）
   ========================================================================== */
// 実効レイアウト。ステージ発表中（html.is-stage-show）は常に 'slide' に切り替える（DTP-SHOW-020, DD-VISUAL-107）
export function effectiveLayout(): VisualLayoutId | null {
  if (!state.isVisualMode) return null;
  if (document.documentElement.classList.contains('is-stage-show')) return 'slide';
  return normalizeVisualLayout(state.visualLayout);
}

export function resolvedPageRatio(): '16:10' | '10:16' {
  return ratioForLayout(effectiveLayout()) || '16:10';
}

// <html data-visual-layout>・<html data-page-ratio>・.is-single-page を今の状態に合わせる。変わったら true
export function syncPageRatio(): boolean {
  if (isPrinting()) return false;
  const root = document.documentElement;
  const nextLayout = effectiveLayout();
  const nextRatio = ratioForLayout(nextLayout);
  const prevLayout = root.dataset.visualLayout || null;
  const prevRatio = root.dataset.pageRatio || null;
  const wrap = getWrap();
  if (wrap) wrap.classList.toggle('is-single-page', nextLayout === 'scroll');
  if (nextLayout === prevLayout && nextRatio === prevRatio) return false;
  if (nextLayout) root.dataset.visualLayout = nextLayout;
  else delete root.dataset.visualLayout;
  if (nextRatio) root.dataset.pageRatio = nextRatio;
  else delete root.dataset.pageRatio;
  if (nextLayout && nextRatio && wrap) {
    const base = baseWidth();
    const ratio = ratioValue();
    const pageH = safePositiveDiv(base, ratio, base);
    const host = (wrap.parentElement || wrap) as HTMLElement;
    host.style.setProperty('--page-layout-width', `${base}px`);
    host.style.setProperty('--page-layout-height', `${pageH.toFixed(2)}px`);
    host.style.setProperty('--page-width', `${base}px`);
    host.style.setProperty('--page-height', `${Math.round(pageH)}px`);
  }
  splitsDirty = true;
  return true;
}

/* ==========================================================================
   1 つの章を決める
   ========================================================================== */
// 読み込み中の画像は高さが決まらないため、読み込み（または失敗）を待ってその章を決め直す（DD-VISUAL-106）。
// 決め直さないと、後から高さを得た画像でページの箱からあふれ、overflow: clip で切れて見えなくなる
const watchedImages = new WeakSet<HTMLImageElement>();
function watchPendingImages(first: HTMLElement) {
  first.querySelectorAll('img').forEach(node => {
    const img = node as HTMLImageElement;
    if (img.complete || watchedImages.has(img)) return;
    watchedImages.add(img);
    const done = () => {
      watchedImages.delete(img);
      if (img.isConnected && isPageBoxActive()) requestPageFit(img);
    };
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
  });
}

function fitGroup(first: HTMLElement) {
  if (!first.isConnected) return;
  // 追い込んだ章を単独で決め直すときは、先に元の位置へ戻す（DD-VISUAL-117）
  if (isTucked(first)) untuckFrom(first, tuckHooks);
  if (!isPageBoxActive() || first.classList.contains('vs-endcard')) {
    restoreGroup(first, onReleaseTucked);
    return;
  }
  if (!first.offsetWidth) return;
  restoreGroup(first, onReleaseTucked);
  touchedPages.add(first);
  watchPendingImages(first);
  if (isEligibleTwoColSlab(first) && tryFitTwoColGroup(first, onReleaseTucked)) {
    return;
  }
  applyStep(first, 0);
  if (fits(first)) {
    centerPage(first);
    return;
  }
  let start = STEP_MAX;
  const kids = bodyChildren(first);
  if (kids.length) {
    const top = kids[0].getBoundingClientRect().top;
    const used = kids[kids.length - 1].getBoundingClientRect().bottom - top;
    const avail = contentLimit(first) - top;
    start = estimateStartStep(avail, used, 1);
  }
  for (let step = start; step <= STEP_MAX; step++) {
    applyStep(first, step);
    if (fits(first)) {
      if (step === start && step > 1) {
        applyStep(first, step - 1);
        if (!fits(first)) {
          applyStep(first, step);
          fits(first);
        }
      }
      centerPage(first);
      return;
    }
  }
  const pages = [first];
  let pilled = false;
  let guard = 0;
  for (let i = 0; i < pages.length && guard < 80; guard++) {
    const page = pages[i];
    if (fits(page)) {
      i++;
      continue;
    }
    if (!pilled && page.classList.contains('exhibition-slab') && page.querySelector(':scope > h2')) {
      addPill(page);
      pilled = true;
      if (fits(page)) {
        i++;
        continue;
      }
    }
    const cont = page.classList.contains('exhibition-slab') ? splitPage(page) : null;
    if (!cont) {
      shrinkToFit(page);
      i++;
      continue;
    }
    applyStep(cont, STEP_MAX);
    pages.splice(i + 1, 0, cont);
  }
  if (pages.length < 2) {
    pages[0].querySelectorAll(':scope > h2 > .page-no-pill').forEach(n => n.remove());
  }
  finalizeGroup(pages);
  pages.forEach(page => {
    if (overflowOf(page) > TOLERANCE * pageScale(page)) shrinkToFit(page);
  });
  if (pages.length === 1) centerPage(pages[0]);
}

// 差分描画で DOM を差し替える前に、指定の章にかかわる追い込みを戻す（ARC-VISUAL-014）
export function releaseTucked(el: HTMLElement | null) {
  releaseTuckedElement(el, tuckHooks);
}

/* ==========================================================================
   待ち行列と表示サイズ制御（DD-VISUAL-101, DD-VISUAL-106, DD-VISUAL-108, DD-VISUAL-115）
   ========================================================================== */
function setPendingFlag(on: boolean) {
  const root = document.documentElement;
  if (on) root.dataset.pageFit = 'pending';
  else delete root.dataset.pageFit;
}

function updatePageSize(wrap: HTMLElement) {
  if (!isPageBoxActive()) return;
  const sample = wrap.querySelector(':scope > .exhibition-slab:not(.vs-endcard), :scope > .exhibition-hero') as HTMLElement | null;
  if (!sample || sample.offsetWidth <= 0 || sample.offsetHeight <= 0) return;
  const host = (wrap.parentElement || wrap) as HTMLElement;
  host.style.setProperty('--page-width', `${sample.offsetWidth}px`);
  host.style.setProperty('--page-height', `${sample.offsetHeight}px`);
  const zoom = computePrintZoom(document.documentElement.dataset.pageRatio, sample.offsetWidth, sample.offsetHeight);
  host.style.setProperty('--page-print-zoom', zoom.toFixed(4));
}

function applyPageLayout(wrap: HTMLElement | null) {
  if (!wrap || !usesPageLayout(wrap) || document.documentElement.classList.contains('is-stage-show') || isPrinting()) return;
  const visible = wrap.clientWidth;
  if (!visible) return;
  const { width, scale } = computePageLayout(visible, baseWidth());
  const host = (wrap.parentElement || wrap) as HTMLElement;
  const nextScale = scale.toFixed(5);
  const nextW = `${width}px`;
  const nextH = `${safePositiveDiv(width, ratioValue(), width).toFixed(2)}px`;
  const prevScale = host.style.getPropertyValue('--page-view-scale');
  if (
    prevScale === nextScale
    && host.style.getPropertyValue('--page-layout-width') === nextW
    && host.style.getPropertyValue('--page-layout-height') === nextH
  ) {
    return;
  }
  resetPassPageScale();
  const anchor = prevScale && prevScale !== nextScale ? captureScrollAnchor(wrap) : null;
  if (host.style.getPropertyValue('--page-layout-width') !== nextW) host.style.setProperty('--page-layout-width', nextW);
  if (host.style.getPropertyValue('--page-layout-height') !== nextH) host.style.setProperty('--page-layout-height', nextH);
  if (prevScale !== nextScale) host.style.setProperty('--page-view-scale', nextScale);
  if (anchor) restoreScrollAnchor(anchor);
}

export function updatePageMaxWidth() {
  if (document.documentElement.classList.contains('is-stage-show') || isPrinting()) return;
  needsMaxWidthSync = false;
  const scale = normalizePageScale(state.pageScale);
  if (document.documentElement.dataset.pageScale !== scale) document.documentElement.dataset.pageScale = scale;
  const scroller = document.getElementById('preview-scroll');
  const host = document.getElementById('visual-stage-container');
  if (!scroller || !host) return;
  const areaH = scroller.getBoundingClientRect().height;
  const width = computePageWidth(scale, ratioValue(), areaH);
  if (!width) return;
  const next = `${width}px`;
  if (host.style.getPropertyValue('--page-target-width') !== next) host.style.setProperty('--page-target-width', next);
  applyPageLayout(getWrap());
}

function observeScroller() {
  const scroller = document.getElementById('preview-scroll');
  if (!scroller || scroller === observedScroller || typeof ResizeObserver !== 'function') return;
  if (!scrollerObserver) scrollerObserver = new ResizeObserver(() => updatePageMaxWidth());
  if (observedScroller) scrollerObserver.unobserve(observedScroller);
  observedScroller = scroller;
  scrollerObserver.observe(scroller);
}

function observeWrap(wrap: HTMLElement | null) {
  if (wrap === observedWrap) return;
  if (resizeObserver && observedWrap) resizeObserver.unobserve(observedWrap);
  observedWrap = wrap;
  lastWrapWidth = wrap ? fitWidthOf(wrap) : 0;
  if (!wrap || typeof ResizeObserver !== 'function') return;
  if (!resizeObserver) {
    resizeObserver = new ResizeObserver(() => {
      if (document.documentElement.classList.contains('is-stage-show') || isPrinting()) return;
      applyPageLayout(observedWrap);
      const w = observedWrap && observedWrap.clientWidth ? fitWidthOf(observedWrap) : 0;
      if (!w || Math.abs(w - lastWrapWidth) < 1) return;
      lastWrapWidth = w;
      clearTimeout(resizeTimer);
      resizePending = true;
      resizeTimer = window.setTimeout(() => {
        resizePending = false;
        requestPageFit('all');
      }, 150);
    });
  }
  resizeObserver.observe(wrap);
}

function distanceToViewport(el: HTMLElement): number {
  if (isSkippedSlab(el)) return 1e9;
  const r = el.getBoundingClientRect();
  return computeViewportDistance(r.top, r.bottom, window.innerHeight);
}

// 用途が変わった後の最初の決め直し: 分けたページと 2 段グリッドを元に戻してから、図・表・数式の段組み判定を決め直す（DD-VISUAL-106）
function refreshSplitsIfNeeded(wrap: HTMLElement | null) {
  if (!splitsDirty || !wrap) return;
  splitsDirty = false;
  if (!state.isVisualMode) return;
  Array.from(wrap.children).forEach(el => {
    if (isPage(el) && !el.classList.contains('is-continuation')) restoreGroup(el as HTMLElement, onReleaseTucked);
  });
  updateAllSlabSplits(wrap.parentElement, true);
}

function isPreviewHidden(wrap: HTMLElement | null): boolean {
  return Boolean(wrap && !wrap.clientWidth && !document.documentElement.classList.contains('is-stage-show') && !isPrinting());
}

function processQueue(budget: number) {
  const wrap = getWrap();
  if (isPreviewHidden(wrap)) {
    deferredWhileHidden = true;
    return;
  }
  if (needsMaxWidthSync) {
    updatePageMaxWidth();
  }
  refreshSplitsIfNeeded(wrap);
  applyPageLayout(wrap);
  if (wrap) updatePageSize(wrap);
  const measuringHidden = Boolean(wrap && document.documentElement.classList.contains('is-stage-show'));
  if (wrap && !measuringHidden && !isPrinting() && lastWrapWidth && Math.abs(fitWidthOf(wrap) - lastWrapWidth) >= 1) {
    Array.from(wrap.children).forEach(el => {
      if (isPage(el) && !el.classList.contains('is-continuation')) queue.add(el as HTMLElement);
    });
  }
  const unscaleWrap = Boolean(wrap && usesPageLayout(wrap) && !measuringHidden && !isPrinting());
  const tuckAnchor = unscaleWrap && wrap && isBooklet() ? captureScrollAnchor(wrap) : null;
  if (measuringHidden && wrap) wrap.classList.add('is-page-measuring');
  if (unscaleWrap && wrap) wrap.classList.add('is-pf-unscaled');
  beginPageScalePass();
  let tuckedChanged = false;
  try {
    fitItems(budget);
    if (wrap && !queue.size) tuckedChanged = runTuckPass(wrap, tuckHooks, !unscaleWrap);
  } finally {
    endPageScalePass();
    if (unscaleWrap && wrap) wrap.classList.remove('is-pf-unscaled');
    if (measuringHidden && wrap) wrap.classList.remove('is-page-measuring');
  }
  if (tuckedChanged && tuckAnchor) restoreScrollAnchor(tuckAnchor);
  if (wrap) {
    updatePageSize(wrap);
    if (!measuringHidden && !isPrinting()) lastWrapWidth = fitWidthOf(wrap);
  }
}

function fitItems(budget: number) {
  const t0 = performance.now();
  let done = 0;
  // 決め直しで元へ戻した追い込みの章（DD-VISUAL-117）は待ち行列に足されるため、空になるまで回す
  while (queue.size) {
    let items = Array.from(queue).filter(el => el.isConnected);
    queue.clear();
    if (budget !== Infinity && items.length > 1) {
      const scored = items.map((el, idx) => ({ el, dist: distanceToViewport(el), idx }));
      scored.sort((a, b) => (a.dist - b.dist) || (a.idx - b.idx));
      items = scored.map(s => s.el);
    }
    let i = 0;
    for (; i < items.length; i++) {
      if (budget !== Infinity && done > 0 && performance.now() - t0 > budget) break;
      fitGroup(items[i]);
      tuckDirty.add(items[i]);
      done++;
    }
    if (i < items.length) {
      for (; i < items.length; i++) queue.add(items[i]);
      return;
    }
  }
}

function runFrame() {
  frameScheduled = false;
  processQueue(FRAME_BUDGET);
  if (queue.size && !isPreviewHidden(getWrap())) scheduleFrame();
  else {
    if (queue.size) deferredWhileHidden = true;
    setPendingFlag(false);
    document.dispatchEvent(new CustomEvent('lucivo:pagefit'));
  }
}

function scheduleFrame() {
  if (frameScheduled) return;
  frameScheduled = true;
  setPendingFlag(true);
  frameId = requestAnimationFrame(runFrame);
}

export function requestPageFit(scope: 'all' | Element | Element[] | null) {
  installPageFit();
  const ratioChanged = syncPageRatio();
  if (ratioChanged && scope !== null) scope = 'all';
  observeScroller();
  const scale = normalizePageScale(state.pageScale);
  if (document.documentElement.dataset.pageScale !== scale) document.documentElement.dataset.pageScale = scale;
  const wrap = getWrap();
  observeWrap(wrap);
  if (!wrap) return;
  if (scope === 'all') {
    Array.from(wrap.children).forEach(el => {
      if (isPage(el) && !el.classList.contains('is-continuation')) queue.add(el as HTMLElement);
    });
  } else if (scope) {
    (Array.isArray(scope) ? scope : [scope]).forEach(el => {
      let page = el && (el as Element).closest ? (el as Element).closest('.exhibition-slab, .exhibition-hero') as HTMLElement | null : null;
      // 追い込んだ章の中の依頼は、受けるページの章へ振り替える（DD-VISUAL-117）
      if (isTucked(page) && isPage(page.parentElement)) page = page.parentElement;
      if (page && page.parentElement === wrap) queue.add(firstPageOf(page));
    });
  }
  if (queue.size) {
    // クリックイベント内で <html> 属性を書き換えた直後の同期強制リフローを避け、次フレームの processQueue（または flushPageFit）で計測する
    needsMaxWidthSync = true;
    if (isPreviewHidden(wrap)) {
      deferredWhileHidden = true;
      setPendingFlag(false);
    } else {
      deferredWhileHidden = false;
      scheduleFrame();
    }
  } else if (scope !== null && isPageBoxActive()) {
    updatePageMaxWidth();
  }
}

// 非表示ビュー（Code）中に保留した組版を、プレビュー復帰時に再開する（DD-VISUAL-106）
export function resumePageFit() {
  const wrap = getWrap();
  if (!wrap || isPreviewHidden(wrap)) return;
  updatePageMaxWidth();
  if (!deferredWhileHidden && !splitsDirty && !queue.size) return;
  deferredWhileHidden = false;
  if (splitsDirty) {
    Array.from(wrap.children).forEach(el => {
      if (isPage(el) && !el.classList.contains('is-continuation')) queue.add(el as HTMLElement);
    });
  }
  if (queue.size) scheduleFrame();
}

// 待ち行列を同期で処理しきる（ステージ発表の前後と印刷の前）
export function flushPageFit() {
  deferredWhileHidden = false;
  if (syncPageRatio()) {
    requestPageFit('all');
  }
  if (needsMaxWidthSync) {
    updatePageMaxWidth();
  }
  const wrap = getWrap();
  if (resizePending) {
    clearTimeout(resizeTimer);
    resizePending = false;
    requestPageFit('all');
  }
  if (wrap && !document.documentElement.classList.contains('is-stage-show') && !isPrinting() && Math.abs(fitWidthOf(wrap) - lastWrapWidth) >= 1) {
    lastWrapWidth = fitWidthOf(wrap);
    requestPageFit('all');
  }
  if (frameScheduled) {
    cancelAnimationFrame(frameId);
    frameScheduled = false;
  }
  if (!queue.size) {
    setPendingFlag(false);
    return;
  }
  processQueue(Infinity);
  setPendingFlag(false);
  document.dispatchEvent(new CustomEvent('lucivo:pagefit'));
}

let installed = false;
export function installPageFit() {
  if (installed) return;
  installed = true;
  if (document.fonts && document.fonts.addEventListener) {
    document.fonts.addEventListener('loadingdone', () => requestPageFit('all'));
  }
  window.addEventListener('beforeprint', () => flushPageFit());
  window.LucivoPageFit = { flush: flushPageFit, request: requestPageFit, isActive: isPageBoxActive };
}
