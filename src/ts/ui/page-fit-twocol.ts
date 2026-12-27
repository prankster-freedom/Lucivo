// @ts-nocheck
// 冊子 2 段組みの順次組版・左右バランス・追い込み章 2 段整形（DD-VISUAL-116, DD-VISUAL-117）
import { fitTwoColMath } from '../markdown/math-and-headings';
import { STEP_MAX, TOLERANCE, estimateStartStep } from './page-fit-geometry';
import {
  applyStep,
  bodyChildren,
  clearImageFit,
  contentLimit,
  fits,
  isTwoColBooklet,
  overflowOf,
  pageScale,
  setFigureAreas
} from './page-fit-dom';
import {
  type Aliases,
  addPill,
  buildContinuation,
  finalizeGroup,
  finishContinuation,
  mergeNode,
  moveFrom,
  restoreGroup,
  shrinkToFit,
  splitIn
} from './page-fit-split';

export function isEligibleTwoColSlab(page: HTMLElement): boolean {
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
      splitIn(leftKids, balLimit, colRight, Math.max(1, balLimit - colTop), false, k);
      if (fits(page)) return true;
      resetTwoColSinglePage(page, grid);
    } else if (fits(page)) {
      return true;
    }
  }
  splitIn(Array.from(colLeft.children) as HTMLElement[], colLimit, colRight, bodyH, true, k);
  return fits(page);
}

// 2 段組み対象の標準章を組み、段幅を超えるワイド表・図版があれば false を返して 1 段組みへフォールバックする
export function tryFitTwoColGroup(first: HTMLElement, onReleaseTucked?: (pages: HTMLElement[]) => void): boolean {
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
    restoreGroup(first, onReleaseTucked);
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

  const startStep = estimateStartStep(avail0, used1Col0, 1.92);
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
        splitIn(Array.from(colLeft.children) as HTMLElement[], lim, colRight, Math.max(1, lim - grid.getBoundingClientRect().top), true, pageScale(page));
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
    const k = pageScale(page) || 1;
    const rKids = Array.from(colRight.children) as HTMLElement[];
    const rBodyH = Math.max(1, limit - colRight.getBoundingClientRect().top);
    if (!splitIn(rKids, limit, cGrid.colLeft, rBodyH, true, k)) {
      // 右段の最後の画像を縮めて収めたとき（fitImageInto）は、送るものがない
      if (rKids[rKids.length - 1].getBoundingClientRect().bottom <= limit + TOLERANCE * k) {
        if (overflowOf(page) > TOLERANCE * k) shrinkToFit(page);
        i++;
        continue;
      }
      moveFrom(rKids, 0, cGrid.colLeft);
    }
    if (overflowOf(page) > TOLERANCE * k) {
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

// 追い込んだ章の本文を、改めて左右 2 段でそろえる（段の幅を超える表・図があれば 1 段のまま）
export function layoutTuckedTwoCol(recv: HTMLElement, slab: HTMLElement, onReleaseTucked?: (pages: HTMLElement[]) => void) {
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
    restoreGroup(slab, onReleaseTucked);
    return;
  }
  setFigureAreas(recv);
  const k = pageScale(recv) || 1;
  const leftKids = Array.from(colLeft.children) as HTMLElement[];
  const colTop = grid.getBoundingClientRect().top;
  const totalH = leftKids[leftKids.length - 1].getBoundingClientRect().bottom - colTop;
  if (totalH > 52 * k) {
    const balLimit = colTop + totalH * 0.54;
    splitIn(leftKids, balLimit, colRight, Math.max(1, balLimit - colTop), false, k);
  }
}
