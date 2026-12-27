// @ts-nocheck
// ページ組版の DOM 計測・属性操作・スクロールアンカー・補助ユーティリティ（DD-VISUAL-101, DD-VISUAL-103, DD-VISUAL-115）
import {
  BODY_EXCLUDE,
  BODY_EXCLUDE_CLASSES,
  TOLERANCE,
  TUCKED,
  baseWidthForLayout,
  computeFigureMinArea,
  computeFigureRemainingHeight,
  isBookletLayout,
  isTwoColBookletLayout,
  padBottomForLayout,
  parseRatioValue,
  shouldCenterForLayout,
  stepZoomForLayout
} from './page-fit-geometry';
import { safePositiveDiv, toPositiveNumber } from '../utils/safe-math';

let pfSeq = 0;
let groupSeq = 0;
let passPageScaleActive = false;
let passPageScale: number | null = null;
// 一度でも段階変更・分割・2段グリッド化・追い込みを行ったページを追跡し、未加工スラブへの restoreGroup 走査を省く
export const touchedPages = new WeakSet<HTMLElement>();

export function nextPfId(): string {
  return String(++pfSeq);
}

export function nextGroupId(): string {
  return String(++groupSeq);
}

export function beginPageScalePass() {
  passPageScaleActive = true;
  passPageScale = null;
}

export function endPageScalePass() {
  passPageScaleActive = false;
  passPageScale = null;
}

export function resetPassPageScale() {
  passPageScale = null;
}

export function activeLayoutAttr(): string {
  return document.documentElement.dataset.visualLayout || 'scroll';
}

export function stepZoom(step: number): number {
  return stepZoomForLayout(activeLayoutAttr(), step);
}

export function padBottom(step: number): number {
  return padBottomForLayout(activeLayoutAttr(), step);
}

export function ratioValue(): number {
  return parseRatioValue(document.documentElement.dataset.pageRatio);
}

export function baseWidth(): number {
  return baseWidthForLayout(activeLayoutAttr());
}

export function isTwoColBooklet(): boolean {
  return isTwoColBookletLayout(activeLayoutAttr());
}

export function isBooklet(): boolean {
  return isBookletLayout(activeLayoutAttr());
}

export function isPageBoxActive(): boolean {
  return Boolean(document.documentElement.dataset.pageRatio);
}

let printQuery: MediaQueryList | null = null;
export function isPrinting(): boolean {
  if (!printQuery && typeof matchMedia === 'function') printQuery = matchMedia('print');
  return Boolean(printQuery && printQuery.matches);
}

export function usesPageLayout(wrap: HTMLElement): boolean {
  return isPageBoxActive() && !wrap.classList.contains('is-single-page');
}

export function fitWidthOf(wrap: HTMLElement): number {
  if (usesPageLayout(wrap)) return baseWidth();
  return wrap.clientWidth;
}

/* ==========================================================================
   ページの要素
   ========================================================================== */
export function getWrap(): HTMLElement | null {
  return document.querySelector('#visual-stage-container .exhibition-wrap');
}

export function isPage(el: Element | null): el is HTMLElement {
  return Boolean(el && el.nodeType === 1 && (el.classList.contains('exhibition-slab') || el.classList.contains('exhibition-hero')));
}

export function firstPageOf(el: HTMLElement): HTMLElement {
  let cur = el;
  while (cur.classList.contains('is-continuation') && isPage(cur.previousElementSibling)) cur = cur.previousElementSibling as HTMLElement;
  return cur;
}

export function continuationsOf(first: HTMLElement): HTMLElement[] {
  const list = [];
  let next = first.nextElementSibling;
  while (isPage(next) && next.classList.contains('is-continuation')) {
    list.push(next as HTMLElement);
    next = next.nextElementSibling;
  }
  return list;
}

export function isBodyChild(el: Element): boolean {
  if (BODY_EXCLUDE.has(el.tagName)) return false;
  return !BODY_EXCLUDE_CLASSES.some(c => el.classList.contains(c));
}

export function bodyChildren(page: HTMLElement): HTMLElement[] {
  return Array.from(page.children).filter(isBodyChild) as HTMLElement[];
}

export function isTucked(el: Element | null): el is HTMLElement {
  return Boolean(el && el.classList.contains(TUCKED));
}

export function tuckedIn(page: HTMLElement): HTMLElement[] {
  return Array.from(page.querySelectorAll(`:scope > .exhibition-slab.${TUCKED}`)) as HTMLElement[];
}

export function pageScale(page: HTMLElement): number {
  const isTopPage = !page.classList.contains(TUCKED);
  if (passPageScaleActive && passPageScale !== null && isTopPage) {
    return passPageScale;
  }
  const w = page.offsetWidth;
  const rawK = safePositiveDiv(page.getBoundingClientRect().width, w, 1);
  const k = Number.isFinite(rawK) && rawK > 0 ? rawK : 1;
  if (passPageScaleActive && passPageScale === null && w > 0 && Number.isFinite(rawK) && rawK > 0 && isTopPage) {
    passPageScale = k;
  }
  return k;
}

export function stepOf(page: HTMLElement): number {
  return Number(page.dataset.fitStep || 0);
}

export function zoomOf(page: HTMLElement): number {
  const raw = page.style.getPropertyValue('--page-zoom-extra').trim();
  const parsed = raw ? Number(raw) : 1;
  const extra = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  return stepZoom(stepOf(page)) * extra;
}

export function applyStep(page: HTMLElement, step: number) {
  touchedPages.add(page);
  page.dataset.fitStep = String(step);
  page.style.removeProperty('--page-zoom-extra');
  page.style.setProperty('--page-zoom', String(stepZoom(step)));
}

// 章の内容の箱の下端（画面の座標）
export function contentLimit(page: HTMLElement): number {
  const rect = page.getBoundingClientRect();
  const k = pageScale(page);
  return rect.top + (page.clientTop + page.clientHeight - padBottom(stepOf(page))) * k;
}

export function overflowOf(page: HTMLElement): number {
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
export function setFigureAreas(page: HTMLElement) {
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
  const minArea = computeFigureMinArea(bodyH, k, z);
  if (page.querySelector('img')) {
    const bodyHeight = `${Math.round(safePositiveDiv(bodyH, k * z, bodyH))}px`;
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
    const targetH = computeFigureRemainingHeight(limit, vpRect.top, cardBottom, vpRect.bottom, after, k, z, minArea);
    updates.push({ vp, val: `${targetH}px` });
  }
  for (const u of updates) {
    if (u.vp.style.getPropertyValue('--fit-area-height') !== u.val) {
      u.vp.style.setProperty('--fit-area-height', u.val);
    }
  }
}

export function fits(page: HTMLElement): boolean {
  setFigureAreas(page);
  return overflowOf(page) <= TOLERANCE * pageScale(page);
}

// 画像だけの要素（HTML の <img>、または文字を持たず画像 1 枚だけの段落）なら、その画像を返す
export function soleImage(el: HTMLElement): HTMLImageElement | null {
  if (el.tagName === 'IMG') return el as HTMLImageElement;
  if (el.tagName !== 'P' || (el.textContent || '').trim()) return null;
  const imgs = el.querySelectorAll('img');
  return imgs.length === 1 ? (imgs[0] as HTMLImageElement) : null;
}

export function clearImageFit(scope: HTMLElement) {
  scope.querySelectorAll('img[data-pf-img-fit]').forEach(n => {
    const img = n as HTMLImageElement;
    delete img.dataset.pfImgFit;
    ['width', 'height', 'max-height'].forEach(p => img.style.removeProperty(p));
    if (!img.getAttribute('style')) img.removeAttribute('style');
  });
}

// 上下中央配置の対象か: 表紙・ステートメント型・リード型は全用途で中央、それ以外の章は slide のみ中央（冊子は上詰め。DTP-VTPL-150, DD-VISUAL-101）
export function shouldCenterPage(page: HTMLElement): boolean {
  const isSpecial =
    page.classList.contains('exhibition-hero')
    || page.classList.contains('vs-tpl-statement')
    || page.classList.contains('vs-tpl-lead');
  return shouldCenterForLayout(activeLayoutAttr(), isSpecial);
}

export function centerPage(page: HTMLElement) {
  if (!shouldCenterPage(page)) return;
  const kids = bodyChildren(page);
  if (!kids.length) return;
  const free = safePositiveDiv(
    contentLimit(page) - kids[kids.length - 1].getBoundingClientRect().bottom,
    pageScale(page),
    0
  );
  if (free > 1) page.style.setProperty('--page-center-pad', `${Math.round(free / 2)}px`);
}

/* ==========================================================================
   スクロール位置のアンカー保持（DD-VISUAL-115）
   ========================================================================== */
export type ScrollAnchor = { scroller: HTMLElement; page: HTMLElement; offset: number; top: number };

export function captureScrollAnchor(wrap: HTMLElement): ScrollAnchor | null {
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
  const k = toPositiveNumber(safePositiveDiv(foundRect.width, page.offsetWidth, 1), 1);
  return { scroller, page, offset: safePositiveDiv(top - foundRect.top, k, 0), top };
}

export function restoreScrollAnchor(anchor: ScrollAnchor) {
  if (!anchor.page.isConnected) return;
  const rect = anchor.page.getBoundingClientRect();
  const k = toPositiveNumber(safePositiveDiv(rect.width, anchor.page.offsetWidth, 1), 1);
  const delta = rect.top + anchor.offset * k - anchor.top;
  if (Math.abs(delta) >= 1) anchor.scroller.scrollTop += delta;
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
