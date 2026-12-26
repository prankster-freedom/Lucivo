// @ts-nocheck
// 用途別 5 誌面とページ割り（FR-VISUAL-015, FR-VISUAL-018, FR-VISUAL-019, ARC-VISUAL-005〜011, DD-VISUAL-100〜116）
// Visualモードのページ区切り 4 用途（slide / a4-portrait-1col / a4-portrait-2col / a4-landscape-2col）で、
// 表紙と各章を用途別の基準幅・縦横比の箱（ページ）にし、収まらない章は段階的に詰め、最終段階でも収まらなければ続きのページに分ける。
// 冊子 2 段組み用途（a4-portrait-2col / a4-landscape-2col）では標準章本文を左段→右段の 2 列グリッドへ順次流し込み、最終ページは左右の高さを揃える。
// 計算後のスタイル（getComputedStyle）は読まない（TC-VISUAL-019）。余白は CSS（visual-page.css）と同じ定数で持つ。
import { state, normalizeVisualLayout, type VisualLayoutId } from './state';
import { t } from '../i18n';
import { isSkippedSlab, updateAllSlabSplits } from '../diagram/svg-postprocess';
import { fitTwoColMath } from '../markdown/math-and-headings';

// 用途別の段階 zoom と章下端余白（px。visual-page.css の --page-pad-y と同じ値。DD-VISUAL-101, DD-VISUAL-102）
const STEP_ZOOM_BY_LAYOUT: Readonly<Record<string, readonly number[]>> = {
  slide: [1, 1, 0.93, 0.86],
  'a4-portrait-1col': [1, 1, 0.92, 0.85],
  'a4-portrait-2col': [1, 1, 0.92, 0.85],
  'a4-landscape-2col': [1, 1, 0.92, 0.85]
};
const STEP_PAD_BOTTOM: Readonly<Record<string, readonly number[]>> = {
  slide: [32, 22, 22, 22],
  'a4-portrait-1col': [32, 22, 22, 22],
  'a4-portrait-2col': [32, 22, 22, 22],
  'a4-landscape-2col': [28, 20, 20, 20]
};
const STEP_MAX = 3;
// 段階ごとの本文の高さの目安（段階 0 に対する比）
const STEP_ESTIMATE = [1, 0.93, 0.86, 0.78];
// 図の表示枠の上下の余白（px。visual-page.css）
const VIEWPORT_PAD = 24;
// 図に残す高さの下限（本文の高さに対する比。DD-VISUAL-104）
const FIGURE_MIN_RATIO = 0.4;
// 1 コマで使う時間（ms。DD-VISUAL-106）
const FRAME_BUDGET = 12;
// 段落を行の途中で分けるとき、前後それぞれに残す最少の行数（孤立行を避ける。DD-VISUAL-104）
const SPLIT_MIN_LINES = 2;
// 画像を縮めてページ下に残すときの、元の高さに対する最小の比と最小の高さ（px。DD-VISUAL-104）
const IMAGE_MIN_KEEP = 0.6;
const IMAGE_MIN_PX = 48;
const TOLERANCE = 0.5;

const BODY_EXCLUDE = new Set(['H2']);
const BODY_EXCLUDE_CLASSES = ['front-matter', 'slab-actions', 'page-continued', 'vs-cover-texture', 'vs-watermark-num'];
const SUBHEADING_TAGS = new Set(['H3', 'H4', 'H5', 'H6']);
const TRANSPARENT_SELECTOR = '.vs-two-col-body, .exhibition-slab-body, .exhibition-slab-prose';

let pfSeq = 0;
let groupSeq = 0;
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
let passPageScaleActive = false;
let passPageScale: number | null = null;
// 一度でも段階変更・分割・2段グリッド化・追い込みを行ったページを追跡し、未加工スラブへの restoreGroup 走査を省く
const touchedPages = new WeakSet<HTMLElement>();
// 冊子で前の章のページへ追い込んだ章のスラブに付ける印（DD-VISUAL-117）
const TUCKED = 'is-pf-tucked';
// 追い込みを見直す章（決め直した章の先頭ページ）
const tuckDirty = new Set<HTMLElement>();

function activeLayoutAttr(): string {
  return document.documentElement.dataset.visualLayout || 'scroll';
}

function stepZoom(step: number): number {
  const arr = STEP_ZOOM_BY_LAYOUT[activeLayoutAttr()] || STEP_ZOOM_BY_LAYOUT.slide;
  return arr[Math.min(step, arr.length - 1)];
}

function padBottom(step: number): number {
  const arr = STEP_PAD_BOTTOM[activeLayoutAttr()] || STEP_PAD_BOTTOM.slide;
  return arr[Math.min(step, arr.length - 1)];
}

/* ==========================================================================
   用途と比率（DD-VISUAL-100）
   ========================================================================== */
// 実効レイアウト。ステージ発表中（html.is-stage-show）は常に 'slide' に切り替える（DTP-SHOW-020, DD-VISUAL-107）
export function effectiveLayout(): VisualLayoutId | null {
  if (!state.isVisualMode) return null;
  if (document.documentElement.classList.contains('is-stage-show')) return 'slide';
  return normalizeVisualLayout(state.visualLayout);
}

function ratioForLayout(layout: VisualLayoutId | null): '16:10' | '10:16' | null {
  if (!layout || layout === 'scroll') return null;
  if (layout === 'a4-portrait-1col' || layout === 'a4-portrait-2col') return '10:16';
  return '16:10';
}

export function resolvedPageRatio(): '16:10' | '10:16' {
  return ratioForLayout(effectiveLayout()) || '16:10';
}

export function isPageBoxActive(): boolean {
  return Boolean(document.documentElement.dataset.pageRatio);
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
    const host = (wrap.parentElement || wrap) as HTMLElement;
    host.style.setProperty('--page-layout-width', `${base}px`);
    host.style.setProperty('--page-layout-height', `${(base / ratioValue()).toFixed(2)}px`);
    host.style.setProperty('--page-width', `${base}px`);
    host.style.setProperty('--page-height', `${Math.round(base / ratioValue())}px`);
  }
  splitsDirty = true;
  return true;
}

/* ==========================================================================
   ページの要素
   ========================================================================== */
function getWrap(): HTMLElement | null {
  return document.querySelector('#visual-stage-container .exhibition-wrap');
}

function isPage(el: Element | null): el is HTMLElement {
  return Boolean(el && el.nodeType === 1 && (el.classList.contains('exhibition-slab') || el.classList.contains('exhibition-hero')));
}

function firstPageOf(el: HTMLElement): HTMLElement {
  let cur = el;
  while (cur.classList.contains('is-continuation') && isPage(cur.previousElementSibling)) cur = cur.previousElementSibling as HTMLElement;
  return cur;
}

function continuationsOf(first: HTMLElement): HTMLElement[] {
  const list = [];
  let next = first.nextElementSibling;
  while (isPage(next) && next.classList.contains('is-continuation')) {
    list.push(next as HTMLElement);
    next = next.nextElementSibling;
  }
  return list;
}

function isBodyChild(el: Element): boolean {
  if (BODY_EXCLUDE.has(el.tagName)) return false;
  return !BODY_EXCLUDE_CLASSES.some(c => el.classList.contains(c));
}

function bodyChildren(page: HTMLElement): HTMLElement[] {
  return Array.from(page.children).filter(isBodyChild) as HTMLElement[];
}

function pageScale(page: HTMLElement): number {
  const isTopPage = !page.classList.contains(TUCKED);
  if (passPageScaleActive && passPageScale !== null && isTopPage) {
    return passPageScale;
  }
  const w = page.offsetWidth;
  const k = w ? page.getBoundingClientRect().width / w : 1;
  if (passPageScaleActive && passPageScale === null && w && isTopPage) {
    passPageScale = k;
  }
  return k;
}

function stepOf(page: HTMLElement): number {
  return Number(page.dataset.fitStep || 0);
}

function zoomOf(page: HTMLElement): number {
  const extra = Number(page.style.getPropertyValue('--page-zoom-extra') || 1);
  return stepZoom(stepOf(page)) * extra;
}

function applyStep(page: HTMLElement, step: number) {
  touchedPages.add(page);
  page.dataset.fitStep = String(step);
  page.style.removeProperty('--page-zoom-extra');
  page.style.setProperty('--page-zoom', String(stepZoom(step)));
}

// 章の内容の箱の下端（画面の座標）
function contentLimit(page: HTMLElement): number {
  const rect = page.getBoundingClientRect();
  const k = pageScale(page);
  return rect.top + (page.clientTop + page.clientHeight - padBottom(stepOf(page))) * k;
}

function overflowOf(page: HTMLElement): number {
  const kids = bodyChildren(page);
  if (!kids.length) return 0;
  const last = kids[kids.length - 1];
  return last.getBoundingClientRect().bottom - contentLimit(page);
}

/* ==========================================================================
   図の高さ（DD-VISUAL-103）
   ========================================================================== */
function topLevelChild(scope: HTMLElement, el: Element): HTMLElement | null {
  let cur = el;
  while (cur && cur.parentElement !== scope) cur = cur.parentElement;
  return cur as HTMLElement | null;
}

// 図ごとに、表示枠の高さの目安（--fit-area-height）を、版面の残りの高さで上書きする。
// 図も <img> も持たないページでは CSS 側で --page-body-height / --fit-area-height が参照されないため、
// 無駄な style 書き込みと直後の強制再レイアウトを行わない
function setFigureAreas(page: HTMLElement) {
  const firstVp = page.querySelector('.exhibition-viewport, .diagram-viewport');
  const hasImg = firstVp ? true : Boolean(page.querySelector('img'));
  if (!firstVp && !hasImg) return;
  const kids = bodyChildren(page);
  if (!kids.length) return;
  touchedPages.add(page);
  const k = pageScale(page);
  const z = zoomOf(page);
  const limit = contentLimit(page);
  const bodyTop = kids[0].getBoundingClientRect().top;
  const bodyH = Math.max(1, limit - bodyTop);
  const minArea = (bodyH * FIGURE_MIN_RATIO) / (k * z);
  if (page.querySelector('img')) {
    const bodyHeight = `${Math.round(bodyH / (k * z))}px`;
    if (page.style.getPropertyValue('--page-body-height') !== bodyHeight) {
      page.style.setProperty('--page-body-height', bodyHeight);
    }
  }
  if (!firstVp) return;
  const viewports = Array.from(page.querySelectorAll('.exhibition-viewport, .diagram-viewport')) as HTMLElement[];
  const minAreaPx = `${Math.round(minArea)}px`;
  for (const vp of viewports) {
    if (vp.style.getPropertyValue('--fit-area-height') !== minAreaPx) {
      vp.style.setProperty('--fit-area-height', minAreaPx);
    }
  }
  // 複数図ある章での Read/Write 交互実行を避けるため、先に全図の位置を計測してからまとめて書き込む
  const updates: { vp: HTMLElement; val: string }[] = [];
  for (const vp of viewports) {
    const colScope = (vp.closest('.pf-col') || page) as HTMLElement;
    const scopeKids = colScope === page ? kids : (Array.from(colScope.children) as HTMLElement[]);
    if (!scopeKids.length) continue;
    const scopeLast = scopeKids[scopeKids.length - 1];
    const top = topLevelChild(colScope, vp);
    if (!top) continue;
    const vpRect = vp.getBoundingClientRect();
    const card = vp.closest('.exhibition-diagram-card') || vp;
    const cardBottom = card.getBoundingClientRect().bottom;
    const after = Math.max(0, scopeLast.getBoundingClientRect().bottom - top.getBoundingClientRect().bottom);
    const chrome = 2 * VIEWPORT_PAD * k * z + Math.max(0, cardBottom - vpRect.bottom);
    const remaining = (limit - vpRect.top - chrome - after) / (k * z);
    updates.push({ vp, val: `${Math.round(Math.max(minArea, remaining))}px` });
  }
  for (const u of updates) {
    if (u.vp.style.getPropertyValue('--fit-area-height') !== u.val) {
      u.vp.style.setProperty('--fit-area-height', u.val);
    }
  }
}

function fits(page: HTMLElement): boolean {
  setFigureAreas(page);
  return overflowOf(page) <= TOLERANCE * pageScale(page);
}

/* ==========================================================================
   分ける（DD-VISUAL-104）
   ========================================================================== */
function ensureId(el: HTMLElement): string {
  if (!el.dataset.pfId) el.dataset.pfId = String(++pfSeq);
  return el.dataset.pfId;
}

function shallowClone(el: HTMLElement): HTMLElement {
  const id = ensureId(el);
  const clone = el.cloneNode(false) as HTMLElement;
  clone.removeAttribute('id');
  delete clone.dataset.pfId;
  clone.dataset.pfClone = id;
  return clone;
}

function isFigure(el: HTMLElement): boolean {
  return el.matches('.lucivo-slot, .exhibition-diagram-card, .vs-single-image-wrap, figure, .lucivo-math.has-math-plot')
    || Boolean(el.querySelector(':scope > .lucivo-slot, :scope > .exhibition-diagram-card'));
}

function isTextBlock(el: HTMLElement): boolean {
  if (el.tagName === 'P') return true;
  if (el.tagName === 'PRE') return Boolean(el.querySelector(':scope > code'));
  if (el.tagName === 'LI') return !el.querySelector(':scope > :is(ul, ol, p, pre, table, div, blockquote)');
  return false;
}

function descendInto(el: HTMLElement): { items: HTMLElement[]; clone: HTMLElement; target: HTMLElement } | null {
  if (el.tagName === 'UL' || el.tagName === 'OL' || el.tagName === 'DL') {
    const clone = shallowClone(el);
    return { items: Array.from(el.children) as HTMLElement[], clone, target: clone };
  }
  const table = el.tagName === 'TABLE' ? el : (el.classList.contains('table-container') ? el.querySelector(':scope > table') : null);
  if (table) {
    const tbody = table.querySelector(':scope > tbody') as HTMLElement | null;
    if (!tbody) return null;
    const clone = shallowClone(el);
    const tableClone = table === el ? clone : shallowClone(table as HTMLElement);
    if (tableClone !== clone) clone.appendChild(tableClone);
    const thead = table.querySelector(':scope > thead');
    if (thead) {
      const headClone = thead.cloneNode(true) as HTMLElement;
      headClone.dataset.pfDrop = '1';
      tableClone.appendChild(headClone);
    }
    const bodyClone = shallowClone(tbody);
    tableClone.appendChild(bodyClone);
    return { items: Array.from(tbody.children) as HTMLElement[], clone, target: bodyClone };
  }
  if (el.matches(TRANSPARENT_SELECTOR)) {
    const clone = shallowClone(el);
    return { items: (Array.from(el.children) as HTMLElement[]).filter(isBodyChild), clone, target: clone };
  }
  return null;
}

function splitText(el: HTMLElement, limit: number, target: HTMLElement): boolean {
  const host = el.tagName === 'PRE' ? el.querySelector(':scope > code') as HTMLElement : el;
  if (!host) return false;
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const charBottom = (node: Text, i: number): number => {
    range.setStart(node, i);
    range.setEnd(node, i + 1);
    const r = range.getBoundingClientRect();
    return r.height ? r.bottom : -Infinity;
  };
  let found: { node: Text; offset: number } | null = null;
  let seenBefore = false;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const len = node.data.length;
    if (!len) continue;
    range.selectNodeContents(node);
    const whole = range.getBoundingClientRect();
    if (!whole.height || whole.bottom <= limit) {
      if (node.data.trim()) seenBefore = true;
      continue;
    }
    let lo = 0;
    let hi = len - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (charBottom(node, mid) > limit) hi = mid;
      else lo = mid + 1;
    }
    if (charBottom(node, lo) <= limit) continue;
    if (el.tagName === 'PRE') {
      const nl = node.data.lastIndexOf('\n', lo - 1);
      lo = nl >= 0 ? nl + 1 : 0;
    }
    if (lo > 0 && node.data.slice(0, lo).trim()) seenBefore = true;
    found = { node, offset: lo };
    break;
  }
  if (!found || !seenBefore) return false;
  range.setStart(found.node, found.offset);
  range.setEnd(host, host.childNodes.length);
  const frag = range.extractContents();
  for (let part = frag.firstChild; part && part.nodeType === 1; part = part.firstChild) (part as HTMLElement).dataset.pfPart = '1';
  ensureId(el);
  let clone: HTMLElement;
  if (el.tagName === 'PRE') {
    clone = el.cloneNode(true) as HTMLElement;
    clone.removeAttribute('id');
    delete clone.dataset.pfId;
    const code = clone.querySelector(':scope > code') as HTMLElement;
    code.textContent = '';
    code.appendChild(frag);
  } else {
    clone = el.cloneNode(false) as HTMLElement;
    clone.removeAttribute('id');
    delete clone.dataset.pfId;
    clone.appendChild(frag);
    if (el.tagName === 'LI') clone.classList.add('is-pf-split-item');
  }
  clone.dataset.pfSplit = el.dataset.pfId;
  target.appendChild(clone);
  return true;
}

// 1 ページに収まる段落・リスト項目でも、行の途中で分ければページ下の空きを埋められるかを見る（DD-VISUAL-104）。
// 収まる側・送る側ともに SPLIT_MIN_LINES 行以上残るときだけ分け、1 行だけ取り残される組み（孤立行）を避ける
// 戻り値は splitText() に渡す分け目の高さ（収める最後の行の字面の下端）。分けないときは null。
// 行の箱は字面より行間の半分だけ下へ広がるため、字面の下端に行間の半分を足した位置が limit を超えない行までを収める
function lineSplitLimit(el: HTMLElement, rect: DOMRect, limit: number, minLines: number): number | null {
  if (el.tagName !== 'P' && el.tagName !== 'LI') return null;
  const range = document.createRange();
  range.selectNodeContents(el);
  const lines: { top: number; bottom: number }[] = [];
  const rects = range.getClientRects();
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (r.height <= 0 || r.width <= 0) continue;
    const mid = (r.top + r.bottom) / 2;
    const lastLine = lines.length ? lines[lines.length - 1] : null;
    let line = lastLine && mid >= lastLine.top && mid <= lastLine.bottom ? lastLine : null;
    if (!line && lines.length > 1) {
      line = lines.find(l => mid >= l.top && mid <= l.bottom) || null;
    }
    if (line) {
      if (r.top < line.top) line.top = r.top;
      if (r.bottom > line.bottom) line.bottom = r.bottom;
    } else {
      lines.push({ top: r.top, bottom: r.bottom });
    }
  }
  if (lines.length > 1) lines.sort((a, b) => a.top - b.top);
  const n = lines.length;
  if (n < minLines * 2) return null;
  const lineH = rect.height / n;
  let fit = 0;
  for (let i = 0; i < n; i++) {
    const half = Math.max(0, (lineH - (lines[i].bottom - lines[i].top)) / 2);
    if (lines[i].bottom + half > limit) break;
    fit = i + 1;
  }
  if (n - fit < minLines) fit = n - minLines;
  if (fit < minLines) return null;
  return lines[fit - 1].bottom + 0.5;
}

// 画像だけの要素（HTML の <img>、または文字を持たず画像 1 枚だけの段落）なら、その画像を返す
function soleImage(el: HTMLElement): HTMLImageElement | null {
  if (el.tagName === 'IMG') return el as HTMLImageElement;
  if (el.tagName !== 'P' || (el.textContent || '').trim()) return null;
  const imgs = el.querySelectorAll('img');
  return imgs.length === 1 ? imgs[0] as HTMLImageElement : null;
}

function clearImageFit(scope: HTMLElement) {
  scope.querySelectorAll('img[data-pf-img-fit]').forEach(n => {
    const img = n as HTMLImageElement;
    delete img.dataset.pfImgFit;
    ['width', 'height', 'max-height'].forEach(p => img.style.removeProperty(p));
    if (!img.getAttribute('style')) img.removeAttribute('style');
  });
}

// ページ下に残る高さへ画像を縮めて収める（DD-VISUAL-104）。画像を丸ごと次のページへ送ると前のページの下が大きく空くため、
// 元の高さの IMAGE_MIN_KEEP 以上で収まるときは縦横比を保って縮め、このページに残す
function fitImageInto(el: HTMLElement, limit: number): boolean {
  const img = soleImage(el);
  const page = el.closest('.exhibition-slab') as HTMLElement | null;
  if (!img || !page) return false;
  const ir = img.getBoundingClientRect();
  if (!ir.height || !ir.width) return false;
  const k = pageScale(page) || 1;
  const z = zoomOf(page) || 1;
  const room = limit - ir.top - 1;
  if (room < ir.height * IMAGE_MIN_KEEP || room < IMAGE_MIN_PX * k) return false;
  const s = Math.min(1, room / ir.height);
  img.dataset.pfImgFit = '1';
  img.style.setProperty('width', `${Math.floor((ir.width * s) / (k * z))}px`);
  img.style.setProperty('height', 'auto');
  img.style.setProperty('max-height', `${Math.floor(room / (k * z))}px`);
  if (el.getBoundingClientRect().bottom > limit + TOLERANCE) {
    delete img.dataset.pfImgFit;
    ['width', 'height', 'max-height'].forEach(p => img.style.removeProperty(p));
    return false;
  }
  return true;
}

function continueListNumbers(orig: HTMLElement, clone: HTMLElement) {
  const name = orig.classList.contains('vs-steps') ? 'vs-step'
    : orig.tagName === 'OL' ? 'vs-ol' : '';
  const startAttr = orig.tagName === 'OL' && !orig.dataset.pfCountBase ? Number(orig.getAttribute('start') || 1) - 1 : 0;
  const base = Number(orig.dataset.pfCountBase || startAttr);
  const kept = orig.querySelectorAll(':scope > li:not(.is-pf-split-item)').length;
  clone.dataset.pfCountBase = String(base + kept);
  if (orig.tagName === 'OL') clone.setAttribute('start', String(base + kept + 1));
  if (name) clone.style.setProperty('counter-reset', `${name} ${base + kept}`);
}

function moveFrom(items: HTMLElement[], start: number, target: HTMLElement) {
  for (let i = start; i < items.length; i++) target.appendChild(items[i]);
}

function splitIn(items: HTMLElement[], limit: number, target: HTMLElement, bodyH: number, fitImages = true): boolean {
  const idx = items.findIndex(el => el.getBoundingClientRect().bottom > limit + TOLERANCE);
  if (idx < 0) return false;
  const el = items[idx];
  const rect = el.getBoundingClientRect();
  const partFits = rect.top < limit - 8;
  if (partFits && fitImages && fitImageInto(el, limit)) {
    if (idx + 1 >= items.length) return false;
    moveFrom(items, idx + 1, target);
    return true;
  }
  if (partFits) {
    const sub = descendInto(el);
    if (sub && splitIn(sub.items, limit, sub.target, bodyH, fitImages)) {
      target.appendChild(sub.clone);
      if (el.tagName === 'OL' || el.tagName === 'UL') continueListNumbers(el, sub.clone);
      moveFrom(items, idx + 1, target);
      return true;
    }
    const tooTall = rect.height > bodyH - 1;
    const lineLimit = isTextBlock(el) ? lineSplitLimit(el, rect, limit, tooTall ? 1 : SPLIT_MIN_LINES) : null;
    const textLimit = el.tagName === 'PRE' ? limit : (lineLimit ?? (tooTall ? limit : null));
    if (isTextBlock(el) && textLimit !== null && splitText(el, textLimit, target)) {
      moveFrom(items, idx + 1, target);
      return true;
    }
  }
  let start = idx;
  if (isFigure(el) && limit - rect.top >= FIGURE_MIN_RATIO * bodyH) start = idx + 1;
  else if (start > 0 && SUBHEADING_TAGS.has(items[start - 1].tagName)) start--;
  if (start <= 0) start = idx === 0 && items.length > 1 ? 1 : 0;
  if (start <= 0 || start >= items.length) return false;
  moveFrom(items, start, target);
  return true;
}

function buildContinuation(page: HTMLElement): HTMLElement {
  const cont = document.createElement('section');
  cont.className = page.className;
  ['is-stage-focused', 'is-scene', 'is-scene-in', 'is-ov-selected', 'is-ov-zooming'].forEach(c => cont.classList.remove(c));
  cont.classList.add('is-continuation');
  if (page.dataset.stageId) cont.dataset.stageId = page.dataset.stageId;
  if (page.dataset.stageNo) cont.dataset.stageNo = page.dataset.stageNo;
  const h2 = page.querySelector(':scope > h2');
  if (h2) {
    const copy = h2.cloneNode(true) as HTMLElement;
    copy.removeAttribute('id');
    copy.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
    copy.removeAttribute('data-src-line');
    copy.querySelectorAll('[data-src-line]').forEach(n => n.removeAttribute('data-src-line'));
    cont.appendChild(copy);
  }
  return cont;
}

function finishContinuation(page: HTMLElement, cont: HTMLElement) {
  const actions = page.querySelector(':scope > .slab-actions');
  if (actions) cont.appendChild(actions.cloneNode(true));
}

function splitPage(page: HTMLElement): HTMLElement | null {
  const kids = bodyChildren(page);
  if (kids.length === 0) return null;
  const limit = contentLimit(page);
  const bodyH = Math.max(1, limit - kids[0].getBoundingClientRect().top);
  const cont = buildContinuation(page);
  if (!splitIn(kids, limit, cont, bodyH)) return null;
  finishContinuation(page, cont);
  page.after(cont);
  return cont;
}

function shrinkToFit(page: HTMLElement) {
  const kids = bodyChildren(page);
  if (!kids.length) return;
  let extra = 1;
  for (let round = 0; round < 4; round++) {
    const top = kids[0].getBoundingClientRect().top;
    const bottom = kids[kids.length - 1].getBoundingClientRect().bottom;
    const avail = contentLimit(page) - top;
    const used = bottom - top;
    if (used <= 0 || avail <= 0 || used <= avail + TOLERANCE * pageScale(page)) return;
    extra = Math.max(0.1, extra * (avail / used) * 0.97);
    page.style.setProperty('--page-zoom-extra', extra.toFixed(4));
    page.style.setProperty('--page-zoom', (stepZoom(stepOf(page)) * extra).toFixed(4));
    if (extra <= 0.1) return;
  }
}

/* ==========================================================================
   戻す（DD-VISUAL-105, DD-VISUAL-116）
   ========================================================================== */
type Aliases = Map<string, HTMLElement>;

function findOriginal(wrap: Element, id: string, aliases: Aliases): HTMLElement | null {
  const alias = aliases.get(id);
  if (alias && alias.isConnected) return alias;
  return wrap.querySelector(`[data-pf-id="${id}"]`);
}

function noteAlias(el: HTMLElement, orig: HTMLElement, aliases: Aliases) {
  if (el.dataset.pfId) aliases.set(el.dataset.pfId, orig);
}

function appendJoiningParts(parent: Node, node: ChildNode) {
  const el = node.nodeType === 1 ? node as HTMLElement : null;
  if (el && el.dataset.pfPart) {
    delete el.dataset.pfPart;
    const last = parent.lastChild as HTMLElement | null;
    if (last && last.nodeType === 1 && last.tagName === el.tagName && last.className === el.className) {
      Array.from(el.childNodes).forEach(n => appendJoiningParts(last, n));
      el.remove();
      return;
    }
  }
  parent.appendChild(node);
}

function mergeChildren(clone: HTMLElement, orig: HTMLElement, wrap: Element, aliases: Aliases) {
  Array.from(clone.childNodes).forEach(node => mergeNode(node, orig, wrap, aliases));
}

function mergeNode(node: ChildNode, parent: HTMLElement, wrap: Element, aliases: Aliases) {
  if (node.nodeType !== 1) {
    parent.appendChild(node);
    return;
  }
  const el = node as HTMLElement;
  if (el.dataset.pfDrop) {
    el.remove();
    return;
  }
  if (el.dataset.pfClone) {
    const orig = findOriginal(wrap, el.dataset.pfClone, aliases);
    if (orig) {
      noteAlias(el, orig, aliases);
      mergeChildren(el, orig, wrap, aliases);
      el.remove();
      return;
    }
  }
  if (el.dataset.pfSplit) {
    const orig = findOriginal(wrap, el.dataset.pfSplit, aliases);
    if (orig) {
      noteAlias(el, orig, aliases);
      const fromHost = el.tagName === 'PRE' ? el.querySelector(':scope > code') : el;
      const toHost = orig.tagName === 'PRE' ? orig.querySelector(':scope > code') : orig;
      if (fromHost && toHost) {
        Array.from(fromHost.childNodes).forEach(n => appendJoiningParts(toHost, n));
        toHost.normalize();
      }
      el.remove();
      return;
    }
  }
  parent.appendChild(el);
}

function clearPageMarks(page: HTMLElement) {
  page.querySelectorAll(':scope > h2 > .page-no-pill').forEach(n => n.remove());
  page.querySelectorAll(':scope > .page-continued').forEach(n => n.remove());
  ['fitStep', 'pageGroup', 'pageNo', 'pageCount'].forEach(k => delete page.dataset[k]);
  ['--page-zoom', '--page-zoom-extra', '--page-body-height', '--page-center-pad'].forEach(p => page.style.removeProperty(p));
  if (!page.getAttribute('style')) page.removeAttribute('style');
  page.querySelectorAll('.exhibition-viewport, .diagram-viewport').forEach(vp => (vp as HTMLElement).style.removeProperty('--fit-area-height'));
  clearImageFit(page);
}

function restoreGroup(first: HTMLElement) {
  const next = first.nextElementSibling;
  const hasCont = isPage(next) && next.classList.contains('is-continuation');
  if (!touchedPages.has(first) && !hasCont && !first.dataset.fitStep && !first.dataset.pfTwoColWrap) {
    return;
  }
  // 追い込んだ章を先に元の位置へ戻す（受けるページの組みを戻すため。DD-VISUAL-117）
  releaseTuckedIn([first, ...continuationsOf(first)]);
  const wrap = first.parentElement;
  const conts = continuationsOf(first);
  const firstGrid = first.querySelector(':scope > .pf-two-col-grid') as HTMLElement | null;
  const hadTwoColWrap = Boolean(first.dataset.pfTwoColWrap);
  if (wrap && (conts.length || firstGrid || hadTwoColWrap)) {
    const aliases: Aliases = new Map();
    const tail = Array.from(first.querySelectorAll(':scope > .lucivo-footnotes, :scope > .slab-actions'));
    tail.forEach(el => el.remove());
    if (firstGrid) {
      const cols = Array.from(firstGrid.querySelectorAll(':scope > .pf-col')) as HTMLElement[];
      if (cols[0]) {
        while (cols[0].firstChild) firstGrid.before(cols[0].firstChild);
      }
      firstGrid.remove();
      for (let c = 1; c < cols.length; c++) {
        Array.from(cols[c].childNodes).forEach(node => mergeNode(node, first, wrap, aliases));
      }
    }
    conts.forEach(cont => {
      Array.from(cont.children).forEach(child => {
        const el = child as HTMLElement;
        if (!isBodyChild(el)) return;
        if (el.classList.contains('pf-two-col-grid')) {
          el.querySelectorAll(':scope > .pf-col').forEach(col => {
            Array.from(col.childNodes).forEach(node => mergeNode(node, first, wrap, aliases));
          });
          el.remove();
          return;
        }
        mergeNode(el, first, wrap, aliases);
      });
    });
    tail.forEach(el => {
      if (!el.isConnected) first.appendChild(el);
    });
    const actions = first.querySelector(':scope > .slab-actions');
    if (actions) first.appendChild(actions);
    conts.forEach(cont => {
      window.LucivoStage?.unmountLights(cont);
      cont.remove();
    });
    first.querySelectorAll('[data-pf-id]').forEach(n => delete (n as HTMLElement).dataset.pfId);
    first.querySelectorAll('.is-pf-split-item').forEach(n => n.classList.remove('is-pf-split-item'));
    if (firstGrid) {
      first.querySelectorAll('.lucivo-math[data-display="true"] .katex').forEach(k => {
        const kel = k as HTMLElement;
        kel.style.fontSize = '';
        if (!kel.getAttribute('style')) kel.removeAttribute('style');
      });
    }
    if (hadTwoColWrap) {
      delete first.dataset.pfTwoColWrap;
      const bodyNodes = bodyChildren(first).filter(el => !el.classList.contains('lucivo-footnotes'));
      if (bodyNodes.length > 0) {
        const colWrap = document.createElement('div');
        colWrap.className = 'vs-two-col-body';
        bodyNodes[0].before(colWrap);
        bodyNodes.forEach(n => colWrap.appendChild(n));
      }
    }
  }
  clearPageMarks(first);
  touchedPages.delete(first);
}

/* ==========================================================================
   冊子 2 段組みの順次組版とバランス（DD-VISUAL-116）
   ========================================================================== */
function isTwoColBooklet(): boolean {
  const l = activeLayoutAttr();
  return l === 'a4-portrait-2col' || l === 'a4-landscape-2col';
}

function isEligibleTwoColSlab(page: HTMLElement): boolean {
  return isTwoColBooklet()
    && page.classList.contains('exhibition-slab')
    && page.classList.contains('vs-tpl-standard')
    && !page.classList.contains('vs-svg-hero')
    && !page.querySelector(':scope > .vs-single-image-wrap, :scope > .vs-list-grid, .lucivo-structurizr-card');
}

// 段の幅を超える多列の表・横長の図版があるか（あれば 1 段組みへフォールバックする）
function hasWideContent(col: HTMLElement): boolean {
  const colW = col.clientWidth;
  const hasWideTable = Array.from(col.querySelectorAll('table')).some(tb => {
    const parentW = tb.parentElement ? tb.parentElement.clientWidth : colW;
    return parentW > 0 && tb.scrollWidth > parentW + 1;
  });
  if (hasWideTable) return true;
  return Array.from(col.querySelectorAll('.exhibition-viewport > svg, .diagram-viewport > svg')).some(svg => {
    const rw = Number((svg as SVGElement).dataset.readableWidth || 0);
    return colW > 0 && rw > colW + 1;
  });
}

function createTwoColGrid(): { grid: HTMLElement; colLeft: HTMLElement; colRight: HTMLElement } {
  const grid = document.createElement('div');
  grid.className = 'pf-two-col-grid';
  const colLeft = document.createElement('div');
  colLeft.className = 'pf-col';
  const colRight = document.createElement('div');
  colRight.className = 'pf-col';
  grid.append(colLeft, colRight);
  return { grid, colLeft, colRight };
}

function resetTwoColSinglePage(page: HTMLElement, grid: HTMLElement) {
  const [colLeft, colRight] = Array.from(grid.children) as [HTMLElement, HTMLElement];
  if (!colRight || !colRight.childNodes.length) return;
  clearImageFit(page);
  const aliases: Aliases = new Map();
  Array.from(colRight.childNodes).forEach(node => mergeNode(node, colLeft, page, aliases));
  colLeft.querySelectorAll('[data-pf-id]').forEach(n => delete (n as HTMLElement).dataset.pfId);
  colLeft.querySelectorAll('.is-pf-split-item').forEach(n => n.classList.remove('is-pf-split-item'));
}

// 1 ページ分の 2 段グリッドについて、左右バランス分割（収まらない場合はページ下端分割）を試し、収まれば true を返す
function balanceTwoColPage(page: HTMLElement, grid: HTMLElement): boolean {
  const [colLeft, colRight] = Array.from(grid.children) as [HTMLElement, HTMLElement];
  setFigureAreas(page);
  const k = pageScale(page) || 1;
  const fn = page.querySelector(':scope > .lucivo-footnotes') as HTMLElement | null;
  const fnReserve = fn ? (fn.getBoundingClientRect().height + 12 * k) : 0;
  const colLimit = contentLimit(page) - fnReserve;
  const colTop = grid.getBoundingClientRect().top;
  const bodyH = Math.max(1, colLimit - colTop);
  const leftKids = Array.from(colLeft.children) as HTMLElement[];
  if (!leftKids.length) return fits(page);
  const totalH = leftKids[leftKids.length - 1].getBoundingClientRect().bottom - colTop;
  if (totalH <= bodyH * 2.05) {
    if (totalH > 52 * k) {
      const balLimit = Math.min(colLimit, colTop + totalH * 0.54);
      splitIn(leftKids, balLimit, colRight, Math.max(1, balLimit - colTop), false);
      if (fits(page)) return true;
      resetTwoColSinglePage(page, grid);
    } else if (fits(page)) {
      return true;
    }
  }
  splitIn(Array.from(colLeft.children) as HTMLElement[], colLimit, colRight, bodyH);
  return fits(page);
}

// 2 段組み対象の標準章を組み、段幅を超えるワイド表・図版があれば false を返して 1 段組みへフォールバックする
function tryFitTwoColGroup(first: HTMLElement): boolean {
  const origWrap = first.querySelector(':scope > .vs-two-col-body') as HTMLElement | null;
  if (origWrap) {
    while (origWrap.firstChild) origWrap.before(origWrap.firstChild);
    origWrap.remove();
    first.dataset.pfTwoColWrap = '1';
  }
  const items = bodyChildren(first).filter(el => !el.classList.contains('lucivo-footnotes'));
  if (!items.length) return false;

  const { grid: firstGrid, colLeft: firstLeft } = createTwoColGrid();
  items[0].before(firstGrid);
  items.forEach(el => firstLeft.appendChild(el));

  applyStep(first, 0);
  fitTwoColMath(first);

  if (hasWideContent(firstLeft)) {
    restoreGroup(first);
    return false;
  }

  // 1 ページ収容判定（段階 0 → 見積もり段階〜STEP_MAX）
  const k0 = pageScale(first) || 1;
  const fn0 = first.querySelector(':scope > .lucivo-footnotes') as HTMLElement | null;
  const fnH0 = fn0 ? (fn0.getBoundingClientRect().height + 12 * k0) : 0;
  const colTop0 = firstGrid.getBoundingClientRect().top;
  const avail0 = Math.max(1, contentLimit(first) - fnH0 - colTop0);
  const leftKids0 = Array.from(firstLeft.children) as HTMLElement[];
  const used1Col0 = leftKids0[leftKids0.length - 1].getBoundingClientRect().bottom - colTop0;

  if (used1Col0 <= avail0 * 2.02 && balanceTwoColPage(first, firstGrid)) {
    return true;
  }
  resetTwoColSinglePage(first, firstGrid);

  const ratio = used1Col0 > 0 ? (avail0 * 1.92) / used1Col0 : 0;
  const found = STEP_ESTIMATE.findIndex((f, s) => s > 0 && f <= ratio);
  const startStep = found > 0 ? found : STEP_MAX;
  for (let step = startStep; step <= STEP_MAX; step++) {
    applyStep(first, step);
    if (balanceTwoColPage(first, firstGrid)) {
      if (step === startStep && step > 1) {
        resetTwoColSinglePage(first, firstGrid);
        applyStep(first, step - 1);
        if (!balanceTwoColPage(first, firstGrid)) {
          resetTwoColSinglePage(first, firstGrid);
          applyStep(first, step);
          balanceTwoColPage(first, firstGrid);
        }
      }
      return true;
    }
    resetTwoColSinglePage(first, firstGrid);
  }

  // 最終段階でも 1 ページに収まらないため、左段 → 右段 → 続きページの左段へ分割する
  const detachedFn = first.querySelector(':scope > .lucivo-footnotes') as HTMLElement | null;
  if (detachedFn) detachedFn.remove();
  applyStep(first, STEP_MAX);
  if (first.querySelector(':scope > h2')) addPill(first);

  const pages = [first];
  for (let i = 0, guard = 0; i < pages.length && guard < 80; guard++) {
    const page = pages[i];
    const grid = page.querySelector(':scope > .pf-two-col-grid') as HTMLElement;
    const [colLeft, colRight] = Array.from(grid.children) as [HTMLElement, HTMLElement];

    if (balanceTwoColPage(page, grid)) {
      if (detachedFn) {
        page.insertBefore(detachedFn, page.querySelector(':scope > .slab-actions'));
        if (fits(page)) {
          i++;
          continue;
        }
        resetTwoColSinglePage(page, grid);
        if (balanceTwoColPage(page, grid)) {
          i++;
          continue;
        }
        detachedFn.remove();
        resetTwoColSinglePage(page, grid);
        const lim = contentLimit(page);
        splitIn(Array.from(colLeft.children) as HTMLElement[], lim, colRight, Math.max(1, lim - grid.getBoundingClientRect().top));
      } else {
        i++;
        continue;
      }
    }

    if (colRight.children.length === 0) {
      shrinkToFit(page);
      i++;
      continue;
    }

    const cont = buildContinuation(page);
    const cGrid = createTwoColGrid();
    cont.appendChild(cGrid.grid);
    const limit = contentLimit(page);
    const rKids = Array.from(colRight.children) as HTMLElement[];
    const rBodyH = Math.max(1, limit - colRight.getBoundingClientRect().top);
    if (!splitIn(rKids, limit, cGrid.colLeft, rBodyH)) {
      // 右段の最後の画像を縮めて収めたとき（fitImageInto）は、送るものがない
      if (rKids[rKids.length - 1].getBoundingClientRect().bottom <= limit + TOLERANCE) {
        if (overflowOf(page) > TOLERANCE * pageScale(page)) shrinkToFit(page);
        i++;
        continue;
      }
      moveFrom(rKids, 0, cGrid.colLeft);
    }
    if (overflowOf(page) > TOLERANCE * pageScale(page)) {
      shrinkToFit(page);
    }
    finishContinuation(page, cont);
    page.after(cont);
    applyStep(cont, STEP_MAX);
    fitTwoColMath(cont);
    pages.splice(i + 1, 0, cont);
    i++;
  }

  if (detachedFn && !detachedFn.isConnected) {
    const last = pages[pages.length - 1];
    last.insertBefore(detachedFn, last.querySelector(':scope > .slab-actions'));
  }
  if (pages.length < 2) {
    pages[0].querySelectorAll(':scope > h2 > .page-no-pill').forEach(n => n.remove());
  }
  finalizeGroup(pages);
  pages.forEach(page => {
    if (overflowOf(page) > TOLERANCE * pageScale(page)) shrinkToFit(page);
  });
  return true;
}

/* ==========================================================================
   1 つの章を決める
   ========================================================================== */
function addPill(page: HTMLElement) {
  const h2 = page.querySelector(':scope > h2');
  if (!h2 || h2.querySelector(':scope > .page-no-pill')) return;
  const pill = document.createElement('small');
  pill.className = 'page-no-pill';
  pill.textContent = '1 / 1';
  h2.appendChild(pill);
}

function finalizeGroup(pages: HTMLElement[]) {
  if (pages.length < 2) return;
  const group = String(++groupSeq);
  pages.forEach((page, i) => {
    page.dataset.pageGroup = group;
    page.dataset.pageNo = String(i + 1);
    page.dataset.pageCount = String(pages.length);
    const pill = page.querySelector(':scope > h2 > .page-no-pill');
    if (pill) pill.textContent = `${i + 1} / ${pages.length}`;
    if (i < pages.length - 1) {
      const more = document.createElement('span');
      more.className = 'page-continued';
      more.setAttribute('aria-hidden', 'true');
      more.textContent = t('page.continued');
      page.appendChild(more);
    }
  });
  // 脚注は最後のページに置く
  const last = pages[pages.length - 1];
  pages.slice(0, -1).forEach(page => {
    const fn = page.querySelector(':scope > .lucivo-footnotes');
    if (fn) last.insertBefore(fn, last.querySelector(':scope > .slab-actions'));
  });
}

// 上下中央配置の対象か: 表紙・ステートメント型・リード型は全用途で中央、それ以外の章は slide のみ中央（冊子は上詰め。DTP-VTPL-150, DD-VISUAL-101）
function shouldCenterPage(page: HTMLElement): boolean {
  if (
    page.classList.contains('exhibition-hero')
    || page.classList.contains('vs-tpl-statement')
    || page.classList.contains('vs-tpl-lead')
  ) {
    return true;
  }
  return activeLayoutAttr() === 'slide';
}

function centerPage(page: HTMLElement) {
  if (!shouldCenterPage(page)) return;
  const kids = bodyChildren(page);
  if (!kids.length) return;
  const free = (contentLimit(page) - kids[kids.length - 1].getBoundingClientRect().bottom) / pageScale(page);
  if (free > 1) page.style.setProperty('--page-center-pad', `${Math.round(free / 2)}px`);
}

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
  if (isTucked(first)) untuckFrom(first);
  if (!isPageBoxActive() || first.classList.contains('vs-endcard')) {
    restoreGroup(first);
    return;
  }
  if (!first.offsetWidth) return;
  restoreGroup(first);
  touchedPages.add(first);
  watchPendingImages(first);
  if (isEligibleTwoColSlab(first) && tryFitTwoColGroup(first)) {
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
    const ratio = used > 0 ? avail / used : 0;
    const found = STEP_ESTIMATE.findIndex((f, s) => s > 0 && f <= ratio);
    start = found > 0 ? found : STEP_MAX;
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

/* ==========================================================================
   冊子の短い章の追い込み（DD-VISUAL-117）
   ========================================================================== */
function isBooklet(): boolean {
  const l = activeLayoutAttr();
  return l === 'a4-portrait-1col' || l === 'a4-portrait-2col' || l === 'a4-landscape-2col';
}

function isTucked(el: Element | null): el is HTMLElement {
  return Boolean(el && el.classList.contains(TUCKED));
}

function tuckedIn(page: HTMLElement): HTMLElement[] {
  return Array.from(page.querySelectorAll(`:scope > .exhibition-slab.${TUCKED}`)) as HTMLElement[];
}

// 追い込んだ章を、after の直後（元の位置）へ戻し、単独の組みに戻して待ち行列に入れる
function untuck(slab: HTMLElement, after: Element) {
  slab.classList.remove(TUCKED);
  after.after(slab);
  restoreGroup(slab);
  queue.add(slab);
  tuckDirty.add(slab);
}

// 追い込んだ章と、同じページでその後に追い込んだ章を、文書の順のまま戻す
function untuckFrom(slab: HTMLElement) {
  const recv = slab.parentElement as HTMLElement;
  const list = tuckedIn(recv);
  let anchor: Element = recv;
  list.slice(Math.max(0, list.indexOf(slab))).forEach(s => {
    untuck(s, anchor);
    anchor = s;
  });
}

// 章のページ（先頭と続き）に追い込んだ章を、文書の順のまま章の最後のページの直後へ戻す
function releaseTuckedIn(pages: HTMLElement[]) {
  const last = pages[pages.length - 1];
  let anchor: Element = last;
  pages.forEach(page => {
    tuckedIn(page).forEach(slab => {
      untuck(slab, anchor);
      anchor = slab;
    });
  });
}

// 受けるページになれるか: 冊子の上詰めの章の最後のページで、収めるために縮めていないもの
function canReceive(page: HTMLElement): boolean {
  if (!page.classList.contains('exhibition-slab')) return false;
  if (['vs-endcard', 'vs-tpl-statement', 'vs-tpl-lead', TUCKED].some(c => page.classList.contains(c))) return false;
  const next = page.nextElementSibling;
  if (isPage(next) && next.classList.contains('is-continuation')) return false;
  return !page.style.getPropertyValue('--page-zoom-extra') && !page.style.getPropertyValue('--page-center-pad');
}

// 追い込める章か: 1 ページで収まった標準型の章
function canTuck(el: Element | null): el is HTMLElement {
  if (!isPage(el) || !el.classList.contains('exhibition-slab')) return false;
  if (!el.classList.contains('vs-tpl-standard')) return false;
  if (['vs-endcard', 'vs-svg-hero', 'is-continuation', TUCKED].some(c => el.classList.contains(c))) return false;
  if (!el.querySelector(':scope > h2')) return false;
  const next = el.nextElementSibling;
  if (isPage(next) && next.classList.contains('is-continuation')) return false;
  return !el.style.getPropertyValue('--page-zoom-extra');
}

// 受けるページの残りに入りそうか（測った高さからの見積もり。最後は fits() で確かめる）
function mayFit(recv: HTMLElement, slab: HTMLElement): boolean {
  const kids = bodyChildren(recv);
  const own = bodyChildren(slab);
  const h2 = slab.querySelector(':scope > h2');
  if (!kids.length || !own.length || !h2) return false;
  const free = contentLimit(recv) - kids[kids.length - 1].getBoundingClientRect().bottom;
  const head = own[0].getBoundingClientRect().top - h2.getBoundingClientRect().top;
  const body = own[own.length - 1].getBoundingClientRect().bottom - own[0].getBoundingClientRect().top;
  // 見出しの上のアキ（約 2 行）は、見出しの高さで見込む
  return free > 0 && head * 2 + body * (zoomOf(recv) / zoomOf(slab)) <= free * 1.05;
}

// 追い込んだ章の本文を、改めて左右 2 段でそろえる（段の幅を超える表・図があれば 1 段のまま）
function layoutTuckedTwoCol(recv: HTMLElement, slab: HTMLElement) {
  const origWrap = slab.querySelector(':scope > .vs-two-col-body') as HTMLElement | null;
  if (origWrap) {
    while (origWrap.firstChild) origWrap.before(origWrap.firstChild);
    origWrap.remove();
    slab.dataset.pfTwoColWrap = '1';
  }
  const items = bodyChildren(slab).filter(el => !el.classList.contains('lucivo-footnotes'));
  if (!items.length) return;
  const { grid, colLeft, colRight } = createTwoColGrid();
  items[0].before(grid);
  items.forEach(el => colLeft.appendChild(el));
  fitTwoColMath(slab);
  if (hasWideContent(colLeft)) {
    restoreGroup(slab);
    return;
  }
  setFigureAreas(recv);
  const leftKids = Array.from(colLeft.children) as HTMLElement[];
  const colTop = grid.getBoundingClientRect().top;
  const totalH = leftKids[leftKids.length - 1].getBoundingClientRect().bottom - colTop;
  if (totalH > 52 * (pageScale(recv) || 1)) {
    const balLimit = colTop + totalH * 0.54;
    splitIn(leftKids, balLimit, colRight, Math.max(1, balLimit - colTop), false);
  }
}

// 次の章を受けるページへ丸ごと移して収まるか確かめる。収まらなければ元へ戻して単独で決め直す
function tryTuck(recv: HTMLElement, slab: HTMLElement): boolean {
  if (!mayFit(recv, slab)) return false;
  restoreGroup(slab);
  touchedPages.add(recv);
  touchedPages.add(slab);
  slab.classList.add(TUCKED);
  recv.insertBefore(slab, recv.querySelector(':scope > .slab-actions'));
  if (isTwoColBooklet() && isEligibleTwoColSlab(slab)) layoutTuckedTwoCol(recv, slab);
  if (fits(recv)) return true;
  slab.classList.remove(TUCKED);
  recv.after(slab);
  restoreGroup(slab);
  fitGroup(slab);
  setFigureAreas(recv);
  return false;
}

// 待ち行列の章をすべて決め終えた後、決め直した章の前後で追い込みを見直す（文書の順）
function runTuckPass(wrap: HTMLElement) {
  if (!tuckDirty.size) return;
  const dirty = new Set(tuckDirty);
  tuckDirty.clear();
  if (!isBooklet() || !isPageBoxActive()) return;
  const anchor = captureScrollAnchor(wrap);
  let changed = false;
  const tops = Array.from(wrap.children).filter(isPage) as HTMLElement[];
  tops.forEach(page => {
    if (page.parentElement !== wrap || !canReceive(page)) return;
    const ownerDirty = dirty.has(firstPageOf(page));
    let cand = page.nextElementSibling;
    while (canTuck(cand)) {
      // 受ける章も次の章も決め直していなければ、前回の判定のまま
      if (!ownerDirty && !dirty.has(cand)) break;
      if (!tryTuck(page, cand)) break;
      changed = true;
      cand = page.nextElementSibling;
    }
  });
  if (changed && anchor) restoreScrollAnchor(anchor);
}

// 差分描画で DOM を差し替える前に、指定の章にかかわる追い込みを戻す（ARC-VISUAL-014）
export function releaseTucked(el: HTMLElement | null) {
  if (!el || !el.isConnected) return;
  if (isTucked(el)) {
    untuckFrom(el);
    return;
  }
  if (isPage(el) && !el.classList.contains('is-continuation')) releaseTuckedIn([el, ...continuationsOf(el)]);
}

/* ==========================================================================
   待ち行列（DD-VISUAL-106）
   ========================================================================== */
function setPendingFlag(on: boolean) {
  const root = document.documentElement;
  if (on) root.dataset.pageFit = 'pending';
  else delete root.dataset.pageFit;
}

function updatePageSize(wrap: HTMLElement) {
  if (!isPageBoxActive()) return;
  const sample = wrap.querySelector(':scope > .exhibition-slab:not(.vs-endcard), :scope > .exhibition-hero') as HTMLElement | null;
  if (!sample || !sample.offsetWidth) return;
  const host = (wrap.parentElement || wrap) as HTMLElement;
  host.style.setProperty('--page-width', `${sample.offsetWidth}px`);
  host.style.setProperty('--page-height', `${sample.offsetHeight}px`);
  // 印刷: 版面（16:10 は A4 横の 277 × 172mm、10:16 は A4 縦の 173 × 276mm）に収める倍率（DD-VISUAL-108）
  const mm = 96 / 25.4;
  const [areaW, areaH] = document.documentElement.dataset.pageRatio === '10:16' ? [173, 276] : [277, 172];
  const zoom = Math.min(areaW * mm / sample.offsetWidth, areaH * mm / sample.offsetHeight) * 0.995;
  host.style.setProperty('--page-print-zoom', zoom.toFixed(4));
}

/* ==========================================================================
   ページの大きさの上限（#455, DD-VISUAL-101）
   ========================================================================== */
const PAGE_VIEW_MARGIN = 16;
const PAGE_MIN_WIDTH = 240;
let scrollerObserver: ResizeObserver | null = null;
let observedScroller: Element | null = null;

function ratioValue(): number {
  const [w, h] = (document.documentElement.dataset.pageRatio || '16:10').split(':').map(Number);
  return w && h ? w / h : 1.6;
}

export type PageScale = 'fit' | 'width' | 'height';
export const PAGE_SCALE_IDS: readonly PageScale[] = ['fit', 'width', 'height'];
export const PAGE_SCALE_KEY = 'lucivo-page-scale';

export function normalizePageScale(value: unknown): PageScale {
  return (PAGE_SCALE_IDS as readonly unknown[]).includes(value) ? value as PageScale : 'fit';
}

export function computePageWidth(scale: PageScale, ratio: number, areaH: number): number {
  if (!areaH) return 0;
  const w = scale === 'height' ? areaH * ratio : (areaH - PAGE_VIEW_MARGIN * 2) * ratio;
  return Math.max(PAGE_MIN_WIDTH, Math.floor(w));
}

/* ==========================================================================
   画面の大きさによらない一様拡縮（#503, #519, FR-VISUAL-019, DD-VISUAL-115）
   ========================================================================== */
// 用途ごとの基準幅（px）。縮小下限によるリフローは行わず、PC・タブレット・スマホ・印刷でページ割りを 100% 一致させる
export const PAGE_BASE_WIDTH: Readonly<Record<string, number>> = {
  slide: 992,
  'a4-portrait-1col': 760,
  'a4-portrait-2col': 760,
  'a4-landscape-2col': 1152
};

export function computePageLayout(visible: number, base: number): { width: number; scale: number } {
  if (!visible || !base) return { width: base, scale: 1 };
  return { width: base, scale: visible / base };
}

function baseWidth(): number {
  return PAGE_BASE_WIDTH[activeLayoutAttr()] || PAGE_BASE_WIDTH.slide;
}

function usesPageLayout(wrap: HTMLElement): boolean {
  return isPageBoxActive() && !wrap.classList.contains('is-single-page');
}

function fitWidthOf(wrap: HTMLElement): number {
  if (usesPageLayout(wrap)) return baseWidth();
  return wrap.clientWidth;
}

function applyPageLayout(wrap: HTMLElement | null) {
  if (!wrap || !usesPageLayout(wrap) || document.documentElement.classList.contains('is-stage-show') || isPrinting()) return;
  const visible = wrap.clientWidth;
  if (!visible) return;
  const { width, scale } = computePageLayout(visible, baseWidth());
  const host = (wrap.parentElement || wrap) as HTMLElement;
  const nextScale = scale.toFixed(5);
  const nextW = `${width}px`;
  const nextH = `${(width / ratioValue()).toFixed(2)}px`;
  const prevScale = host.style.getPropertyValue('--page-view-scale');
  if (
    prevScale === nextScale
    && host.style.getPropertyValue('--page-layout-width') === nextW
    && host.style.getPropertyValue('--page-layout-height') === nextH
  ) {
    return;
  }
  passPageScale = null;
  const anchor = prevScale && prevScale !== nextScale ? captureScrollAnchor(wrap) : null;
  if (host.style.getPropertyValue('--page-layout-width') !== nextW) host.style.setProperty('--page-layout-width', nextW);
  if (host.style.getPropertyValue('--page-layout-height') !== nextH) host.style.setProperty('--page-layout-height', nextH);
  if (prevScale !== nextScale) host.style.setProperty('--page-view-scale', nextScale);
  if (anchor) restoreScrollAnchor(anchor);
}

type ScrollAnchor = { scroller: HTMLElement; page: HTMLElement; offset: number; top: number };

function captureScrollAnchor(wrap: HTMLElement): ScrollAnchor | null {
  const scroller = document.getElementById('preview-scroll');
  if (!scroller || !scroller.scrollTop) return null;
  const top = scroller.getBoundingClientRect().top;
  const pages: HTMLElement[] = [];
  for (let i = 0; i < wrap.children.length; i++) {
    const el = wrap.children[i];
    if (isPage(el)) pages.push(el);
  }
  if (!pages.length) return null;
  // ページは縦方向に単調増加で並ぶため、二分探索で可視上端にかかる最初のページを O(log N) で特定する
  let lo = 0;
  let hi = pages.length - 1;
  let foundIdx = -1;
  let foundRect: DOMRect | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const r = pages[mid].getBoundingClientRect();
    if (r.bottom > top) {
      foundIdx = mid;
      foundRect = r;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  if (foundIdx < 0 || !foundRect) return null;
  const page = pages[foundIdx];
  const k = (page.offsetWidth ? foundRect.width / page.offsetWidth : 1) || 1;
  return { scroller, page, offset: (top - foundRect.top) / k, top };
}

function restoreScrollAnchor(anchor: ScrollAnchor) {
  if (!anchor.page.isConnected) return;
  const rect = anchor.page.getBoundingClientRect();
  const k = (anchor.page.offsetWidth ? rect.width / anchor.page.offsetWidth : 1) || 1;
  const delta = rect.top + anchor.offset * k - anchor.top;
  if (Math.abs(delta) >= 1) anchor.scroller.scrollTop += delta;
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

let printQuery: MediaQueryList | null = null;
function isPrinting(): boolean {
  if (!printQuery && typeof matchMedia === 'function') printQuery = matchMedia('print');
  return Boolean(printQuery && printQuery.matches);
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
  if (r.bottom < 0) return -r.bottom;
  if (r.top > window.innerHeight) return r.top - window.innerHeight;
  return 0;
}

// 用途が変わった後の最初の決め直し: 分けたページと 2 段グリッドを元に戻してから、図・表・数式の段組み判定を決め直す（DD-VISUAL-106）
function refreshSplitsIfNeeded(wrap: HTMLElement | null) {
  if (!splitsDirty || !wrap) return;
  splitsDirty = false;
  if (!state.isVisualMode) return;
  Array.from(wrap.children).forEach(el => {
    if (isPage(el) && !el.classList.contains('is-continuation')) restoreGroup(el as HTMLElement);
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
  if (measuringHidden) wrap.classList.add('is-page-measuring');
  passPageScaleActive = true;
  passPageScale = null;
  try {
    fitItems(budget);
    if (wrap && !queue.size) runTuckPass(wrap);
  } finally {
    passPageScaleActive = false;
    passPageScale = null;
    if (measuringHidden) wrap.classList.remove('is-page-measuring');
  }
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

export function removePageWithContinuations(el: HTMLElement) {
  continuationsOf(el).forEach(cont => {
    window.LucivoStage?.unmountLights(cont);
    cont.remove();
  });
  el.remove();
}

export function fullCodeText(pre: HTMLElement): string {
  const wrap = pre.closest('.exhibition-wrap');
  const own = pre.querySelector('code')?.textContent || '';
  if (!wrap || (!pre.dataset.pfId && !pre.dataset.pfSplit)) return own;
  let root = pre;
  while (root.dataset.pfSplit) {
    const prev = wrap.querySelector(`pre[data-pf-id="${root.dataset.pfSplit}"]`) as HTMLElement | null;
    if (!prev) break;
    root = prev;
  }
  const parts = [root];
  for (let cur = root; cur.dataset.pfId;) {
    const next = wrap.querySelector(`pre[data-pf-split="${cur.dataset.pfId}"]`) as HTMLElement | null;
    if (!next) break;
    parts.push(next);
    cur = next;
  }
  return parts.map(p => p.querySelector('code')?.textContent || '').join('');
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
