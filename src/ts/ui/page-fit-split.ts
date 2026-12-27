// @ts-nocheck
// ページ分割・縮小フィット・続きページ生成・グループ復元（DD-VISUAL-104, DD-VISUAL-105, DD-VISUAL-116）
import { t } from '../i18n';
import { toFiniteNumber } from '../utils/safe-math';
import {
  SPLIT_MIN_LINES,
  SUBHEADING_TAGS,
  TOLERANCE,
  TRANSPARENT_SELECTOR,
  computeImageFitDimensions,
  computeLineSplitLimit,
  computeShrinkZoomExtra,
  computeSplitStartIndex
} from './page-fit-geometry';
import {
  bodyChildren,
  clearImageFit,
  contentLimit,
  continuationsOf,
  isBodyChild,
  isPage,
  nextGroupId,
  nextPfId,
  pageScale,
  soleImage,
  stepOf,
  stepZoom,
  touchedPages,
  zoomOf
} from './page-fit-dom';

/* ==========================================================================
   分ける（DD-VISUAL-104）
   ========================================================================== */
function ensureId(el: HTMLElement): string {
  if (!el.dataset.pfId) el.dataset.pfId = nextPfId();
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
      const nl = lo > 0 ? node.data.lastIndexOf('\n', lo - 1) : -1;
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

// 1 ページに収まる段落・リスト項目でも、行の途中で分ければページ下の空きを埋められるかを見る（DD-VISUAL-104）
function lineSplitLimit(el: HTMLElement, rect: DOMRect, limit: number, minLines: number, scale = 1): number | null {
  if (el.tagName !== 'P' && el.tagName !== 'LI') return null;
  const range = document.createRange();
  range.selectNodeContents(el);
  return computeLineSplitLimit(range.getClientRects(), rect.height, limit, minLines, scale);
}

// ページ下に残る高さへ画像を縮めて収める（DD-VISUAL-104）。画像を丸ごと次のページへ送ると前のページの下が大きく空くため、
// 元の高さの IMAGE_MIN_KEEP 以上で収まるときは縦横比を保って縮め、このページに残す
function fitImageInto(el: HTMLElement, limit: number): boolean {
  const img = soleImage(el);
  const page = el.closest('.exhibition-slab') as HTMLElement | null;
  if (!img || !page) return false;
  const k = pageScale(page) || 1;
  const ir = img.getBoundingClientRect();
  const dims = computeImageFitDimensions(ir.width, ir.height, ir.top, limit, k, zoomOf(page));
  if (!dims) return false;
  img.dataset.pfImgFit = '1';
  img.style.setProperty('width', `${dims.widthPx}px`);
  img.style.setProperty('height', 'auto');
  img.style.setProperty('max-height', `${dims.maxHeightPx}px`);
  if (el.getBoundingClientRect().bottom > limit + TOLERANCE * k) {
    delete img.dataset.pfImgFit;
    ['width', 'height', 'max-height'].forEach(p => img.style.removeProperty(p));
    return false;
  }
  return true;
}

function continueListNumbers(orig: HTMLElement, clone: HTMLElement) {
  const name = orig.classList.contains('vs-steps') ? 'vs-step'
    : orig.tagName === 'OL' ? 'vs-ol' : '';
  const startAttr = orig.tagName === 'OL' && !orig.dataset.pfCountBase ? toFiniteNumber(orig.getAttribute('start'), 1) - 1 : 0;
  const base = Number(orig.dataset.pfCountBase || startAttr);
  const kept = orig.querySelectorAll(':scope > li:not(.is-pf-split-item)').length;
  clone.dataset.pfCountBase = String(base + kept);
  if (orig.tagName === 'OL') clone.setAttribute('start', String(base + kept + 1));
  if (name) clone.style.setProperty('counter-reset', `${name} ${base + kept}`);
}

export function moveFrom(items: HTMLElement[], start: number, target: HTMLElement) {
  for (let i = start; i < items.length; i++) target.appendChild(items[i]);
}

export function splitIn(items: HTMLElement[], limit: number, target: HTMLElement, bodyH: number, fitImages = true, scale = 1): boolean {
  const k = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const tol = TOLERANCE * k;
  const idx = items.findIndex(el => el.getBoundingClientRect().bottom > limit + tol);
  if (idx < 0) return false;
  const el = items[idx];
  const rect = el.getBoundingClientRect();
  const partFits = rect.top < limit - 8 * k;
  if (partFits && fitImages && fitImageInto(el, limit)) {
    if (idx + 1 >= items.length) return false;
    moveFrom(items, idx + 1, target);
    return true;
  }
  if (partFits) {
    const sub = descendInto(el);
    if (sub && splitIn(sub.items, limit, sub.target, bodyH, fitImages, k)) {
      target.appendChild(sub.clone);
      if (el.tagName === 'OL' || el.tagName === 'UL') continueListNumbers(el, sub.clone);
      moveFrom(items, idx + 1, target);
      return true;
    }
    const tooTall = rect.height > bodyH - k;
    const lineLimit = isTextBlock(el) ? lineSplitLimit(el, rect, limit, tooTall ? 1 : SPLIT_MIN_LINES, k) : null;
    const textLimit = el.tagName === 'PRE' ? limit : (lineLimit ?? (tooTall ? limit : null));
    if (isTextBlock(el) && textLimit !== null && splitText(el, textLimit, target)) {
      moveFrom(items, idx + 1, target);
      return true;
    }
  }
  const prevIsSubheading = idx > 0 && SUBHEADING_TAGS.has(items[idx - 1].tagName);
  const start = computeSplitStartIndex(idx, items.length, isFigure(el), limit, rect.top, bodyH, prevIsSubheading);
  if (start <= 0 || start >= items.length) return false;
  moveFrom(items, start, target);
  return true;
}

export function buildContinuation(page: HTMLElement): HTMLElement {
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

export function finishContinuation(page: HTMLElement, cont: HTMLElement) {
  const actions = page.querySelector(':scope > .slab-actions');
  if (actions) cont.appendChild(actions.cloneNode(true));
}

export function splitPage(page: HTMLElement): HTMLElement | null {
  const kids = bodyChildren(page);
  if (kids.length === 0) return null;
  const limit = contentLimit(page);
  const bodyH = Math.max(1, limit - kids[0].getBoundingClientRect().top);
  const cont = buildContinuation(page);
  if (!splitIn(kids, limit, cont, bodyH, true, pageScale(page))) return null;
  finishContinuation(page, cont);
  page.after(cont);
  return cont;
}

export function shrinkToFit(page: HTMLElement) {
  const kids = bodyChildren(page);
  if (!kids.length) return;
  let extra = 1;
  for (let round = 0; round < 4; round++) {
    const top = kids[0].getBoundingClientRect().top;
    const bottom = kids[kids.length - 1].getBoundingClientRect().bottom;
    const avail = contentLimit(page) - top;
    const used = bottom - top;
    if (used <= 0 || avail <= 0 || used <= avail + TOLERANCE * pageScale(page)) return;
    extra = computeShrinkZoomExtra(extra, avail, used);
    page.style.setProperty('--page-zoom-extra', extra.toFixed(4));
    page.style.setProperty('--page-zoom', (stepZoom(stepOf(page)) * extra).toFixed(4));
    if (extra <= 0.1) return;
  }
}

export function addPill(page: HTMLElement) {
  const h2 = page.querySelector(':scope > h2');
  if (!h2 || h2.querySelector(':scope > .page-no-pill')) return;
  const pill = document.createElement('small');
  pill.className = 'page-no-pill';
  pill.textContent = '1 / 1';
  h2.appendChild(pill);
}

export function finalizeGroup(pages: HTMLElement[]) {
  if (pages.length < 2) return;
  const group = nextGroupId();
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

/* ==========================================================================
   戻す（DD-VISUAL-105, DD-VISUAL-116）
   ========================================================================== */
export type Aliases = Map<string, HTMLElement>;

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

export function mergeNode(node: ChildNode, parent: HTMLElement, wrap: Element, aliases: Aliases) {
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

export function restoreGroup(first: HTMLElement, onReleaseTucked?: (pages: HTMLElement[]) => void) {
  const next = first.nextElementSibling;
  const hasCont = isPage(next) && next.classList.contains('is-continuation');
  if (!touchedPages.has(first) && !hasCont && !first.dataset.fitStep && !first.dataset.pfTwoColWrap) {
    return;
  }
  // 追い込んだ章を先に元の位置へ戻す（受けるページの組みを戻すため。DD-VISUAL-117）
  if (onReleaseTucked) {
    onReleaseTucked([first, ...continuationsOf(first)]);
  }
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
