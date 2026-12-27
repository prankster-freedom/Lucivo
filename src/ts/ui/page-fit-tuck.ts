// @ts-nocheck
// 冊子の短い章の追い込み制御（DD-VISUAL-117, ARC-VISUAL-014）
import { TUCKED, mayTuckFit } from './page-fit-geometry';
import {
  bodyChildren,
  captureScrollAnchor,
  contentLimit,
  continuationsOf,
  firstPageOf,
  fits,
  isBooklet,
  isPage,
  isPageBoxActive,
  isTucked,
  isTwoColBooklet,
  restoreScrollAnchor,
  setFigureAreas,
  touchedPages,
  tuckedIn,
  zoomOf
} from './page-fit-dom';
import { restoreGroup } from './page-fit-split';
import { isEligibleTwoColSlab, layoutTuckedTwoCol } from './page-fit-twocol';

export interface TuckHooks {
  queue: Set<HTMLElement>;
  tuckDirty: Set<HTMLElement>;
  fitGroup: (first: HTMLElement) => void;
}

// 追い込んだ章を、after の直後（元の位置）へ戻し、単独の組みに戻して待ち行列に入れる
function untuck(slab: HTMLElement, after: Element, hooks: TuckHooks) {
  slab.classList.remove(TUCKED);
  after.after(slab);
  restoreGroup(slab, pages => releaseTuckedIn(pages, hooks));
  hooks.queue.add(slab);
  hooks.tuckDirty.add(slab);
}

// 追い込んだ章と、同じページでその後に追い込んだ章を、文書の順のまま戻す
export function untuckFrom(slab: HTMLElement, hooks: TuckHooks) {
  const recv = slab.parentElement as HTMLElement;
  const list = tuckedIn(recv);
  let anchor: Element = recv;
  list.slice(Math.max(0, list.indexOf(slab))).forEach(s => {
    untuck(s, anchor, hooks);
    anchor = s;
  });
}

// 章のページ（先頭と続き）に追い込んだ章を、文書の順のまま章の最後のページの直後へ戻す
export function releaseTuckedIn(pages: HTMLElement[], hooks: TuckHooks) {
  const last = pages[pages.length - 1];
  let anchor: Element = last;
  pages.forEach(page => {
    tuckedIn(page).forEach(slab => {
      untuck(slab, anchor, hooks);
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
  return mayTuckFit(free, head, body, zoomOf(recv), zoomOf(slab));
}

// 次の章を受けるページへ丸ごと移して収まるか確かめる。収まらなければ元へ戻して単独で決め直す
function tryTuck(recv: HTMLElement, slab: HTMLElement, hooks: TuckHooks): boolean {
  if (!mayFit(recv, slab)) return false;
  const release = (pages: HTMLElement[]) => releaseTuckedIn(pages, hooks);
  restoreGroup(slab, release);
  touchedPages.add(recv);
  touchedPages.add(slab);
  slab.classList.add(TUCKED);
  recv.insertBefore(slab, recv.querySelector(':scope > .slab-actions'));
  if (isTwoColBooklet() && isEligibleTwoColSlab(slab)) layoutTuckedTwoCol(recv, slab, release);
  if (fits(recv)) return true;
  slab.classList.remove(TUCKED);
  recv.after(slab);
  restoreGroup(slab, release);
  hooks.fitGroup(slab);
  setFigureAreas(recv);
  return false;
}

// 待ち行列の章をすべて決め終えた後、決め直した章の前後で追い込みを見直す（文書の順）
export function runTuckPass(wrap: HTMLElement, hooks: TuckHooks, manageAnchor = true): boolean {
  if (!hooks.tuckDirty.size) return false;
  const dirty = new Set(hooks.tuckDirty);
  hooks.tuckDirty.clear();
  if (!isBooklet() || !isPageBoxActive()) return false;
  const anchor = manageAnchor ? captureScrollAnchor(wrap) : null;
  let changed = false;
  const tops = Array.from(wrap.children).filter(isPage) as HTMLElement[];
  tops.forEach(page => {
    if (page.parentElement !== wrap || !canReceive(page)) return;
    const ownerDirty = dirty.has(firstPageOf(page));
    let cand = page.nextElementSibling;
    while (canTuck(cand)) {
      // 受ける章も次の章も決め直していなければ、前回の判定のまま
      if (!ownerDirty && !dirty.has(cand)) break;
      if (!tryTuck(page, cand, hooks)) break;
      changed = true;
      cand = page.nextElementSibling;
    }
  });
  if (changed && anchor) restoreScrollAnchor(anchor);
  return changed;
}

// 差分描画で DOM を差し替える前に、指定の章にかかわる追い込みを戻す（ARC-VISUAL-014）
export function releaseTuckedElement(el: HTMLElement | null, hooks: TuckHooks) {
  if (!el || !el.isConnected) return;
  if (isTucked(el)) {
    untuckFrom(el, hooks);
    return;
  }
  if (isPage(el) && !el.classList.contains('is-continuation')) {
    releaseTuckedIn([el, ...continuationsOf(el)], hooks);
  }
}
