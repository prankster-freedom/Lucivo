// @ts-nocheck
// 版面の比率とページ割り（FR-VISUAL-015, ARC-VISUAL-005〜009, DD-VISUAL-100〜106）
// Visualモードのページ単位で、表紙と各章を比率の箱（ページ）にし、収まらない章は段階的に詰め、
// 最後の段階でも収まらなければ、本文の切れ目で続きのページに分ける。
// ページの形はここで 1 回だけ決め、ステージ発表（一様な拡大）と印刷（1 対 1）は、その結果をそのまま使う。
// 計算後のスタイル（getComputedStyle）は読まない（TC-VISUAL-019）。余白は CSS（visual-page.css）と同じ定数で持つ。
import { state } from './state';
import { t } from '../i18n';
import { updateAllSlabSplits } from '../diagram/svg-postprocess';

// 段階ごとの本文の zoom と、章の下の余白（px。visual-page.css の --page-pad-y と同じ値。縦 10:16 は余白を詰める）
const STEP_ZOOM = [1, 1, 0.92, 0.84, 0.75];
const STEP_PAD_BOTTOM: Record<string, number[]> = {
  '16:10': [32, 22, 22, 22, 22],
  '10:16': [24, 18, 18, 18, 18]
};
function padBottom(step: number): number {
  return (STEP_PAD_BOTTOM[document.documentElement.dataset.pageRatio || '16:10'] || STEP_PAD_BOTTOM['16:10'])[step];
}
const STEP_MAX = STEP_ZOOM.length - 1;
// 段階ごとの本文の高さの目安（段階 0 に対する比。余白・行間を詰める分と zoom を合わせた見積もり）
const STEP_ESTIMATE = [1, 0.94, 0.87, 0.79, 0.71];
// 図の表示枠の上下の余白（px。visual-page.css）
const VIEWPORT_PAD = 24;
// 図に残す高さの下限（本文の高さに対する比。DD-VISUAL-104）
const FIGURE_MIN_RATIO = 0.4;
// 1 コマで使う時間（ms。DD-VISUAL-106）
const FRAME_BUDGET = 12;
const TOLERANCE = 0.5;

const BODY_EXCLUDE = new Set(['H2']);
const BODY_EXCLUDE_CLASSES = ['front-matter', 'slab-actions', 'page-continued', 'vs-cover-texture', 'vs-watermark-num'];
const SUBHEADING_TAGS = new Set(['H3', 'H4', 'H5', 'H6']);
const TRANSPARENT_SELECTOR = '.vs-two-col-body, .exhibition-slab-body, .exhibition-slab-prose';

let pfSeq = 0;
let groupSeq = 0;
const queue = new Set<HTMLElement>();
let frameScheduled = false;
let observedWrap: HTMLElement | null = null;
let lastWrapWidth = 0;
let resizeTimer = 0;
// 幅の変化を受けて、間引いた決め直しを待っている間は true（その間の flushPageFit で取りこぼさないように）
let resizePending = false;
let resizeObserver: ResizeObserver | null = null;
let portraitQuery: MediaQueryList | null = null;

/* ==========================================================================
   比率（DD-VISUAL-100）
   ========================================================================== */
// 選んだ比率から決まる比率。自動（auto）なら画面の向き（縦長は 10:16、横長は 16:10）で決める（DD-VISUAL-100）
export function resolvedPageRatio(): '16:10' | '10:16' {
  const choice = state.pageRatio || 'auto';
  if (choice === '16:10' || choice === '10:16') return choice;
  if (!portraitQuery && typeof matchMedia === 'function') portraitQuery = matchMedia('(orientation: portrait)');
  return portraitQuery && portraitQuery.matches ? '10:16' : '16:10';
}

// 実際に当てる比率。Visualモードのページ単位のときだけ
function effectiveRatio(): string | null {
  if (!state.isVisualMode || state.visualLayout !== 'page') return null;
  return resolvedPageRatio();
}

export function isPageBoxActive(): boolean {
  return Boolean(document.documentElement.dataset.pageRatio);
}

// <html data-page-ratio> を、今の状態に合わせる。変わったら true
export function syncPageRatio(): boolean {
  // 印刷の間は、用紙の向き（A4 縦）で画面の向きの問い合わせが変わっても、画面で決めた比率を保つ（DD-VISUAL-108）
  if (isPrinting()) return false;
  const root = document.documentElement;
  const next = effectiveRatio();
  const prev = root.dataset.pageRatio || null;
  if (next === prev) return false;
  if (next) root.dataset.pageRatio = next;
  else delete root.dataset.pageRatio;
  // 比率が変わるとページの幅が変わる。ウィンドウの大きさは変わらないため、2 段組み・ワイドテーブル・数式の判定を、次に決める前に決め直す
  splitsDirty = true;
  return true;
}
let splitsDirty = false;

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

// 図の表示枠の外側のスケール（変換の倍率）。ステージ発表の拡大の間も比で測れるようにする
function pageScale(page: HTMLElement): number {
  const w = page.offsetWidth;
  return w ? page.getBoundingClientRect().width / w : 1;
}

function stepOf(page: HTMLElement): number {
  return Number(page.dataset.fitStep || 0);
}

function zoomOf(page: HTMLElement): number {
  const extra = Number(page.style.getPropertyValue('--page-zoom-extra') || 1);
  return STEP_ZOOM[stepOf(page)] * extra;
}

function applyStep(page: HTMLElement, step: number) {
  page.dataset.fitStep = String(step);
  page.style.removeProperty('--page-zoom-extra');
  page.style.setProperty('--page-zoom', String(STEP_ZOOM[step]));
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
function topLevelChild(page: HTMLElement, el: Element): HTMLElement | null {
  let cur = el;
  while (cur && cur.parentElement !== page) cur = cur.parentElement;
  return cur as HTMLElement | null;
}

// 図ごとに、表示枠の高さの目安（--fit-area-height）を、版面の残りの高さで上書きする
function setFigureAreas(page: HTMLElement) {
  const viewports = Array.from(page.querySelectorAll('.exhibition-viewport, .diagram-viewport')) as HTMLElement[];
  const kids = bodyChildren(page);
  if (!kids.length) return;
  const k = pageScale(page);
  const z = zoomOf(page);
  const limit = contentLimit(page);
  const bodyTop = kids[0].getBoundingClientRect().top;
  const bodyH = Math.max(1, limit - bodyTop);
  const minArea = (bodyH * FIGURE_MIN_RATIO) / (k * z);
  // 書き込むと次の読み取りで組み直しが走るため、値が変わるときだけ書く
  const bodyHeight = `${Math.round(bodyH / (k * z))}px`;
  if (page.style.getPropertyValue('--page-body-height') !== bodyHeight) page.style.setProperty('--page-body-height', bodyHeight);
  if (!viewports.length) return;
  viewports.forEach(vp => vp.style.setProperty('--fit-area-height', `${Math.round(minArea)}px`));
  const last = kids[kids.length - 1];
  viewports.forEach(vp => {
    const top = topLevelChild(page, vp);
    if (!top) return;
    const vpRect = vp.getBoundingClientRect();
    const card = vp.closest('.exhibition-diagram-card') || vp;
    const cardBottom = card.getBoundingClientRect().bottom;
    const after = Math.max(0, last.getBoundingClientRect().bottom - top.getBoundingClientRect().bottom);
    const chrome = 2 * VIEWPORT_PAD * k * z + Math.max(0, cardBottom - vpRect.bottom);
    const remaining = (limit - vpRect.top - chrome - after) / (k * z);
    vp.style.setProperty('--fit-area-height', `${Math.round(Math.max(minArea, remaining))}px`);
  });
}

function fits(page: HTMLElement): boolean {
  setFigureAreas(page);
  // 許容差は組みの px で持ち、画面の拡縮（#503）で判定が変わらないよう、画面の px に直して比べる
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

// 入れ物の中の項目と、複製を受ける要素を返す。分けられない要素は null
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

// 文字ごとの位置を測り、下端を超える最初の文字（あふれる行の先頭）で、文の後ろを取り出す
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
    // コードは行の先頭（改行の直後）まで戻す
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
  // 切れ目を含んでいた要素（コードの色分けの span など）は、後ろ半分の複製になる。戻すときに元の要素へつなげ直すため印を付ける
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

// 続きのリストの番号を、前のページの項目の数から続ける（カードの 01、手順の丸、番号付きリスト）
function continueListNumbers(orig: HTMLElement, clone: HTMLElement) {
  const name = orig.classList.contains('vs-points') ? 'vs-point'
    : orig.classList.contains('vs-steps') ? 'vs-step'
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

// items の中で分ける。分けたら true（移した要素は target へ）
function splitIn(items: HTMLElement[], limit: number, target: HTMLElement, bodyH: number): boolean {
  const idx = items.findIndex(el => el.getBoundingClientRect().bottom > limit + TOLERANCE);
  if (idx < 0) return false;
  const el = items[idx];
  const rect = el.getBoundingClientRect();
  const partFits = rect.top < limit - 8;
  if (partFits) {
    const sub = descendInto(el);
    if (sub && splitIn(sub.items, limit, sub.target, bodyH)) {
      target.appendChild(sub.clone);
      if (el.tagName === 'OL' || el.tagName === 'UL') continueListNumbers(el, sub.clone);
      moveFrom(items, idx + 1, target);
      return true;
    }
    // 段落・項目の文は、それだけで 1 ページに収まらないときだけ行の切れ目で分ける（収まるなら、丸ごと次のページへ送る）。
    // コードブロックは、行の間をいつでも切れ目にする（DTP-VTPL-150）
    const tooTall = rect.height > bodyH - 1;
    if (isTextBlock(el) && (el.tagName === 'PRE' || tooTall) && splitText(el, limit, target)) {
      moveFrom(items, idx + 1, target);
      return true;
    }
  }
  let start = idx;
  if (isFigure(el) && limit - rect.top >= FIGURE_MIN_RATIO * bodyH) start = idx + 1;
  else if (start > 0 && SUBHEADING_TAGS.has(items[start - 1].tagName)) start--;
  // 先頭の要素が、それだけで 1 ページより大きく分けられないときは、その要素だけをこのページに残し（版面に縮めて収める）、
  // 後ろの要素を次のページへ送る（後ろまで抱えたまま縮めると、ページの全体が読めない大きさになる）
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
  if (page.dataset.stageNo) cont.dataset.stageNo = page.dataset.stageNo;
  const h2 = page.querySelector(':scope > h2');
  if (h2) {
    const copy = h2.cloneNode(true) as HTMLElement;
    copy.removeAttribute('id');
    copy.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
    // 題の複製は、エディタとの追従の対象にしない（元の行の番号は、差分の描画で元の題だけが更新される）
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

// 分けられない要素が 1 ページより大きいときは、その本文を内容の箱に収まるまで縮める（DTP-VTPL-150）
// zoom を変えると折り返しが変わり、高さは倍率に比例しないため、収まるまで測り直して縮める（最大 4 回）
function shrinkToFit(page: HTMLElement) {
  const kids = bodyChildren(page);
  if (!kids.length) return;
  let extra = 1;
  for (let round = 0; round < 4; round++) {
    const top = kids[0].getBoundingClientRect().top;
    const bottom = kids[kids.length - 1].getBoundingClientRect().bottom;
    const avail = contentLimit(page) - top;
    const used = bottom - top;
    if (used <= 0 || avail <= 0 || used <= avail + TOLERANCE) return;
    extra = Math.max(0.1, extra * (avail / used) * 0.97);
    page.style.setProperty('--page-zoom-extra', extra.toFixed(4));
    page.style.setProperty('--page-zoom', (STEP_ZOOM[stepOf(page)] * extra).toFixed(4));
    if (extra <= 0.1) return;
  }
}

/* ==========================================================================
   戻す（DD-VISUAL-105）
   ========================================================================== */
// 戻した複製の ID から、中身を戻した先の元の要素を引く（複製が、さらに次のページへ複製されているときに、その先の複製が元をたどれるように）
type Aliases = Map<string, HTMLElement>;

function findOriginal(wrap: Element, id: string, aliases: Aliases): HTMLElement | null {
  const alias = aliases.get(id);
  if (alias && alias.isConnected) return alias;
  return wrap.querySelector(`[data-pf-id="${id}"]`);
}

function noteAlias(el: HTMLElement, orig: HTMLElement, aliases: Aliases) {
  if (el.dataset.pfId) aliases.set(el.dataset.pfId, orig);
}

// 文の続きを元の要素の末尾へ戻す。分けたときに後ろ半分の複製になった要素（data-pf-part）は、元の要素の最後の子へつなげ直し、
// 分ける前と同じ DOM に戻す（要素が 2 つに分かれたままだと、次に決め直すときの切れ目が変わる）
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
  // 空になった style 属性は消し、決め直した後の DOM を、描き直した DOM と同じにする（TC-PERFORMANCE-013）
  if (!page.getAttribute('style')) page.removeAttribute('style');
  page.querySelectorAll('.exhibition-viewport, .diagram-viewport').forEach(vp => (vp as HTMLElement).style.removeProperty('--fit-area-height'));
}

function restoreGroup(first: HTMLElement) {
  const wrap = first.parentElement;
  const conts = continuationsOf(first);
  if (wrap && conts.length) {
    // 前のページから順に、各要素を元の要素（なければ最初のページ）の末尾へ戻す。ページの並びは本文の並びと同じため、
    // 前から末尾へ足していけば元の並びになる。複製は、前のページの要素だけでなく、さらに前のページの要素を指すこともある
    // （同じページを続けて分けたとき）ため、後ろから 1 つ前のページへ戻す方法では並びが崩れる
    const aliases: Aliases = new Map();
    conts.forEach(cont => {
      Array.from(cont.children).forEach(child => {
        const el = child as HTMLElement;
        if (!isBodyChild(el)) return;
        mergeNode(el, first, wrap, aliases);
      });
    });
    conts.forEach(cont => {
      if (window.LucivoStage && typeof window.LucivoStage.unmountLights === 'function') window.LucivoStage.unmountLights(cont);
      cont.remove();
    });
    first.querySelectorAll('[data-pf-id]').forEach(n => delete (n as HTMLElement).dataset.pfId);
    first.querySelectorAll('.is-pf-split-item').forEach(n => n.classList.remove('is-pf-split-item'));
  }
  clearPageMarks(first);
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

// 背の低いページは、空きの半分を本文の上に置いて、残りの高さの上下中央にする（DTP-VTPL-150）
function centerPage(page: HTMLElement) {
  const kids = bodyChildren(page);
  if (!kids.length) return;
  const free = (contentLimit(page) - kids[kids.length - 1].getBoundingClientRect().bottom) / pageScale(page);
  if (free > 1) page.style.setProperty('--page-center-pad', `${Math.round(free / 2)}px`);
}

function fitGroup(first: HTMLElement) {
  if (!first.isConnected) return;
  restoreGroup(first);
  if (!isPageBoxActive() || first.classList.contains('vs-endcard') || !first.offsetWidth) return;
  // 段階 0 で測った高さの比から、収まりそうな段階を見積もって始める（1 段ずつ試すと、段階ごとに組み直しが走るため）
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
      // 見積もりが詰めすぎていないか、1 つ前の段階でも確かめる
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
  // 印の文字（1 / 1 → 10 / 11 など）が広がると、題の折り返しが増えて本文を押し下げることがある。最後に測り直して収める
  pages.forEach(page => {
    if (overflowOf(page) > TOLERANCE) shrinkToFit(page);
  });
  // 分けた章のページは上から詰めて置く（中央に置くと、ページの末尾で切れた本文の上に空きができる）
  if (pages.length === 1) centerPage(pages[0]);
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
  // 発表中に作り直された .exhibition-wrap も同じ幅で組むよう、外側の入れ物に書く
  const host = (wrap.parentElement || wrap) as HTMLElement;
  host.style.setProperty('--page-width', `${sample.offsetWidth}px`);
  host.style.setProperty('--page-height', `${sample.offsetHeight}px`);
  // 印刷: 版面（16:10 は A4 横の 277 × 172mm、10:16 は A4 縦の 173 × 276mm）に収める倍率（DD-VISUAL-108）。
  // 高さは、端数で次の用紙にあふれないよう 1mm 引く
  const mm = 96 / 25.4;
  const [areaW, areaH] = document.documentElement.dataset.pageRatio === '10:16' ? [173, 276] : [277, 172];
  const zoom = Math.min(areaW * mm / sample.offsetWidth, areaH * mm / sample.offsetHeight) * 0.995;
  host.style.setProperty('--page-print-zoom', zoom.toFixed(4));
}

/* ==========================================================================
   ページの大きさの上限（#455, DD-VISUAL-101）
   ========================================================================== */
// 表示枠の上下に残す余白（px）と、ページの幅の下限（px）
const PAGE_VIEW_MARGIN = 16;
const PAGE_MIN_WIDTH = 240;
let scrollerObserver: ResizeObserver | null = null;
let observedScroller: Element | null = null;

function ratioValue(): number {
  const [w, h] = (document.documentElement.dataset.pageRatio || '16:10').split(':').map(Number);
  return w && h ? w / h : 1.6;
}

// 表示倍率（FR-VISUAL-018, DD-VISUAL-113, #500）。図の倍率（Fit / 1:n / n:1、FR-MERMAID-004）と同じ考え方で、
// ページ単位のページの幅を、Canvas エリア（#preview-scroll）の大きさとページの比率から決める。
//   fit   : ページの全体が表示枠に収まる最大の幅（枠の幅と、枠の高さに比率を掛けた幅の小さいほう）。枠の余白を残す
//   width : ページの幅が Canvas エリアの幅にちょうど合う（コンテナの余白は CSS で 0 にする）
//   height: ページの高さが Canvas エリアの高さにちょうど合う幅。エリアより広いときは横にスクロールする
export type PageScale = 'fit' | 'width' | 'height';
export const PAGE_SCALE_IDS: readonly PageScale[] = ['fit', 'width', 'height'];
export const PAGE_SCALE_KEY = 'lucivo-page-scale';

export function normalizePageScale(value: unknown): PageScale {
  return (PAGE_SCALE_IDS as readonly unknown[]).includes(value) ? value as PageScale : 'fit';
}

// ページの幅（px）を、選んだ倍率と枠の大きさから求める。枠の大きさが測れないときは 0。
// width は CSS だけで決める（コンテナの幅 100%）ため、ここでは求めない。fit は、高さから決めた幅を CSS の max-width: 100% が
// コンテナの幅（余白を除く）に抑える。コンテナの余白を読むための getComputedStyle は使わない（NFR-006, ARC-PERFORMANCE）
export function computePageWidth(scale: PageScale, ratio: number, areaH: number): number {
  if (!areaH) return 0;
  const w = scale === 'height' ? areaH * ratio : (areaH - PAGE_VIEW_MARGIN * 2) * ratio;
  return Math.max(PAGE_MIN_WIDTH, Math.floor(w));
}

/* ==========================================================================
   画面の大きさによらない組み（#503, FR-VISUAL-019, DD-VISUAL-115）
   ========================================================================== */
// ページは基準の幅で組み、表示の幅まで transform で一様に拡大・縮小する。1 ページに入る文字数・詰め方・分け方が、
// 画面の解像度によらずそろう。基準の幅は、16:10 がこれまでの幅の上限（62rem）、10:16 がスマホの縦持ちの幅
export const PAGE_BASE_WIDTH: Readonly<Record<string, number>> = { '16:10': 992, '10:16': 390 };
// 縮小の下限（16px の文字が 12.8px）。これより狭い表示では、倍率を下限に保ち、組みの幅を表示の幅に合わせて狭める。上限は設けない
export const PAGE_VIEW_SCALE_MIN = 0.8;

// 表示の幅（px）から、組みの幅（px）と倍率を求める。組みの幅 × 倍率 = 表示の幅
export function computePageLayout(visible: number, base: number): { width: number; scale: number } {
  if (!visible || !base) return { width: base, scale: 1 };
  if (visible >= base * PAGE_VIEW_SCALE_MIN) return { width: base, scale: visible / base };
  const width = Math.max(1, Math.round(visible / PAGE_VIEW_SCALE_MIN));
  return { width, scale: visible / width };
}

function baseWidth(): number {
  return PAGE_BASE_WIDTH[document.documentElement.dataset.pageRatio || '16:10'] || PAGE_BASE_WIDTH['16:10'];
}

function usesPageLayout(wrap: HTMLElement): boolean {
  return isPageBoxActive() && !wrap.classList.contains('is-single-page');
}

// 章を組む幅。ページの箱では組みの幅、シングルページでは .exhibition-wrap の幅。これが変わったときだけ、詰め方と分け方を決め直す
function fitWidthOf(wrap: HTMLElement): number {
  const w = wrap.clientWidth;
  return usesPageLayout(wrap) ? computePageLayout(w, baseWidth()).width : w;
}

// 組みの幅・高さと倍率を、外側の入れ物（#visual-stage-container）に書く。発表と印刷の間は、画面で決めた組みを保つため書き換えない
function applyPageLayout(wrap: HTMLElement | null) {
  if (!wrap || !usesPageLayout(wrap) || document.documentElement.classList.contains('is-stage-show') || isPrinting()) return;
  const visible = wrap.clientWidth;
  if (!visible) return;
  const { width, scale } = computePageLayout(visible, baseWidth());
  const host = (wrap.parentElement || wrap) as HTMLElement;
  const nextScale = scale.toFixed(5);
  const prevScale = host.style.getPropertyValue('--page-view-scale');
  // 倍率が変わると、ページの見た目の高さが変わる。transform はブラウザのスクロールの位置の補正（scroll anchoring）の
  // 対象にならないため、表示枠の上端にあるページの中の位置（組みの px）を保つようスクロールを直す
  const anchor = prevScale && prevScale !== nextScale ? captureScrollAnchor(wrap) : null;
  const values: [string, string][] = [
    ['--page-layout-width', `${width}px`],
    ['--page-layout-height', `${(width / ratioValue()).toFixed(2)}px`],
    ['--page-view-scale', nextScale]
  ];
  values.forEach(([name, value]) => {
    if (host.style.getPropertyValue(name) !== value) host.style.setProperty(name, value);
  });
  if (anchor) restoreScrollAnchor(anchor);
}

type ScrollAnchor = { scroller: HTMLElement; page: HTMLElement; offset: number; top: number };

// 表示枠の上端に重なる（または上端より下の最初の）ページと、上端からページの上端までの距離（組みの px）
function captureScrollAnchor(wrap: HTMLElement): ScrollAnchor | null {
  const scroller = document.getElementById('preview-scroll');
  if (!scroller || !scroller.scrollTop) return null;
  const top = scroller.getBoundingClientRect().top;
  const page = Array.from(wrap.children).find(el => isPage(el) && el.getBoundingClientRect().bottom > top) as HTMLElement | undefined;
  if (!page) return null;
  const rect = page.getBoundingClientRect();
  const k = pageScale(page) || 1;
  return { scroller, page, offset: (top - rect.top) / k, top };
}

function restoreScrollAnchor(anchor: ScrollAnchor) {
  if (!anchor.page.isConnected) return;
  const rect = anchor.page.getBoundingClientRect();
  const delta = rect.top + anchor.offset * pageScale(anchor.page) - anchor.top;
  if (Math.abs(delta) >= 1) anchor.scroller.scrollTop += delta;
}

// 1 ページの幅を --page-target-width に書き、<html data-page-scale> を今の倍率に合わせる。
// 表示枠の大きさは CSS から参照できないため、ここで測る。発表と印刷の間は、画面で決めたページの幅を保つため書き換えない
export function updatePageMaxWidth() {
  if (document.documentElement.classList.contains('is-stage-show') || isPrinting()) return;
  const scale = normalizePageScale(state.pageScale);
  if (document.documentElement.dataset.pageScale !== scale) document.documentElement.dataset.pageScale = scale;
  const scroller = document.getElementById('preview-scroll');
  const host = document.getElementById('visual-stage-container');
  if (!scroller || !host) return;
  // 高さは、横スクロールバーを含む外側の高さで測る（横にはみ出すとバーが出て内側の高さが縮み、幅が揺れるのを避ける）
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
      // ステージ発表の間は、ページの幅を --page-width で保つ。俯瞰の格子で .exhibition-wrap の幅が変わっても、決め直さない。
      // 印刷の間も、印刷の版面で組んだ幅で決め直さない（画面で決めたページを 1 対 1 で刷る。DD-VISUAL-108）
      if (document.documentElement.classList.contains('is-stage-show') || isPrinting()) return;
      // 表示の幅だけが変わり、組みの幅が変わらないときは、倍率を書き換えるだけで、決め直さない（#503）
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
  const r = el.getBoundingClientRect();
  if (r.bottom < 0) return -r.bottom;
  if (r.top > window.innerHeight) return r.top - window.innerHeight;
  return 0;
}

// 比率が変わった後の最初の決め直し: 分けたページを元に戻し、詰める前の組み（初めて描いたときと同じ）で、
// 2 段組み・ワイドテーブル・数式の判定を決め直す（DD-VISUAL-106）。分けたままや詰めたままで測ると、初めて開いたときと判定が食い違う
function refreshSplitsIfNeeded(wrap: HTMLElement | null) {
  if (!splitsDirty || !wrap) return;
  splitsDirty = false;
  if (!state.isVisualMode) return;
  Array.from(wrap.children).forEach(el => {
    if (isPage(el) && !el.classList.contains('is-continuation')) restoreGroup(el as HTMLElement);
  });
  updateAllSlabSplits(wrap.parentElement, true);
}

function processQueue(budget: number) {
  const wrap = getWrap();
  refreshSplitsIfNeeded(wrap);
  applyPageLayout(wrap);
  if (wrap) updatePageSize(wrap);
  // ステージ発表の間は、今のシーン以外のページが隠れていて測れないため、測る間だけ見えない形で組む
  const measuringHidden = Boolean(wrap && document.documentElement.classList.contains('is-stage-show'));
  // 組みの幅が、前に決めたときから変わっていたら、すべての章を決め直す。一部の章だけを決めたあとに lastWrapWidth を進めると、
  // 後から届く幅の変化の知らせ（ResizeObserver）が「変化なし」と見なし、前の幅で決めた章が残るため（#503）
  if (wrap && !measuringHidden && !isPrinting() && lastWrapWidth && Math.abs(fitWidthOf(wrap) - lastWrapWidth) >= 1) {
    Array.from(wrap.children).forEach(el => {
      if (isPage(el) && !el.classList.contains('is-continuation')) queue.add(el as HTMLElement);
    });
  }
  if (measuringHidden) wrap.classList.add('is-page-measuring');
  try {
    fitItems(budget);
  } finally {
    if (measuringHidden) wrap.classList.remove('is-page-measuring');
  }
  if (wrap) {
    updatePageSize(wrap);
    // 今の幅で決めたので、同じ幅の変化の知らせ（ResizeObserver）では決め直さない
    if (!measuringHidden && !isPrinting()) lastWrapWidth = fitWidthOf(wrap);
  }
}

function fitItems(budget: number) {
  const t0 = performance.now();
  const items = Array.from(queue).filter(el => el.isConnected);
  queue.clear();
  if (budget !== Infinity) items.sort((a, b) => distanceToViewport(a) - distanceToViewport(b));
  let i = 0;
  for (; i < items.length; i++) {
    if (budget !== Infinity && i > 0 && performance.now() - t0 > budget) break;
    fitGroup(items[i]);
  }
  for (; i < items.length; i++) queue.add(items[i]);
}

function runFrame() {
  frameScheduled = false;
  processQueue(FRAME_BUDGET);
  if (queue.size) scheduleFrame();
  else {
    setPendingFlag(false);
    document.dispatchEvent(new CustomEvent('lucivo:pagefit'));
  }
}

function scheduleFrame() {
  if (frameScheduled) return;
  frameScheduled = true;
  setPendingFlag(true);
  requestAnimationFrame(runFrame);
}

// 章を決め直す。'all' はすべての章。要素を渡すと、その要素を含む章
export function requestPageFit(scope: 'all' | Element | Element[] | null) {
  installPageFit();
  if (syncPageRatio() && scope !== null) scope = 'all';
  // ページの幅の上限を先に決める（変われば .exhibition-wrap の幅が変わり、幅の変化として決め直す）
  observeScroller();
  updatePageMaxWidth();
  const wrap = getWrap();
  observeWrap(wrap);
  if (!wrap) return;
  if (scope === 'all') {
    Array.from(wrap.children).forEach(el => {
      if (isPage(el) && !el.classList.contains('is-continuation')) queue.add(el as HTMLElement);
    });
  } else if (scope) {
    (Array.isArray(scope) ? scope : [scope]).forEach(el => {
      const page = el && (el as Element).closest ? (el as Element).closest('.exhibition-slab, .exhibition-hero') as HTMLElement | null : null;
      if (page && page.parentElement === wrap) queue.add(firstPageOf(page));
    });
  }
  if (queue.size) scheduleFrame();
}

// 待ち行列を同期で処理しきる（ステージ発表に入る前と印刷の前）
export function flushPageFit() {
  syncPageRatio();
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
  if (!queue.size) return;
  processQueue(Infinity);
  setPendingFlag(false);
  document.dispatchEvent(new CustomEvent('lucivo:pagefit'));
}

// 差分の描画で章を消すとき、続きのページも消す
export function removePageWithContinuations(el: HTMLElement) {
  continuationsOf(el).forEach(cont => {
    if (window.LucivoStage && typeof window.LucivoStage.unmountLights === 'function') window.LucivoStage.unmountLights(cont);
    cont.remove();
  });
  el.remove();
}

// コードのコピー: 分けたコードは、同じ元の要素の部分をつなげて写す（DD-VISUAL-105）
export function fullCodeText(pre: HTMLElement): string {
  const wrap = pre.closest('.exhibition-wrap');
  const own = pre.querySelector('code')?.textContent || '';
  if (!wrap || (!pre.dataset.pfId && !pre.dataset.pfSplit)) return own;
  // 3 ページ以上に分けたコードは、続きの部分がさらに分けられ、前の部分を指す鎖になる。先頭までさかのぼってから順にたどる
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
  if (typeof matchMedia === 'function') {
    portraitQuery = matchMedia('(orientation: portrait)');
    const onChange = () => {
      if (!isPrinting()) requestPageFit('all');
    };
    if (portraitQuery.addEventListener) portraitQuery.addEventListener('change', onChange);
  }
  if (document.fonts && document.fonts.addEventListener) {
    document.fonts.addEventListener('loadingdone', () => requestPageFit('all'));
  }
  window.addEventListener('beforeprint', () => flushPageFit());
  window.LucivoPageFit = { flush: flushPageFit, request: requestPageFit, isActive: isPageBoxActive };
}
