// 差分 UI のブロック・表・コード・図表・数式レンダリング補助（ARC-DIFF-001, ARC-DIFF-003, ARC-DIFF-004）。
// HTML 文字列への差分タグ直接注入は一切行わず、描画済み DOM のテキストノード分割でのみハイライトする。
import { escapeHtml } from '../utils/escape';
import type { DiffDiagramSlot, DiffHost, DiffInput } from './contract';
import { applyDomInlineDiff } from './dom-highlight';
import type { DiffBlockPair, DiffSectionResult } from './engine';
import { diffSequence, type SeqDiffOp } from './myers';
import type { DiffBlock } from './parser';
import type { DiffTableRowResult } from './table-diff';

export interface RenderPairsContext {
  host: DiffHost;
  input: DiffInput;
  diagramSlots: DiffDiagramSlot[];
  slotSeq: { value: number };
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  textContent?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (textContent !== undefined) node.textContent = textContent;
  return node;
}

export function statusBadgeLabel(host: DiffHost, status: DiffSectionResult['status'] | DiffBlockPair['status']): string {
  if (status === 'added') return `+ ${host.t('diff.statusAdded')}`;
  if (status === 'removed') return `- ${host.t('diff.statusRemoved')}`;
  if (status === 'modified') return `~ ${host.t('diff.statusModified')}`;
  if (status === 'moved') return `⇄ ${host.t('diff.statusMoved')}`;
  return host.t('diff.statusEqual');
}

function renderSourceDiffDetails(host: DiffHost, ops: SeqDiffOp<string>[], lang: string, summaryText: string): HTMLDetailsElement {
  const details = el('details', 'diff-source-details');
  const summary = el('summary', 'diff-source-summary', summaryText);
  details.appendChild(summary);
  const pre = el('pre', 'diff-source-pre');
  for (const op of ops) {
    const lineEl = el('div', `diff-src-line is-${op.kind}`);
    const gutter = el('span', 'diff-src-gutter', op.kind === 'insert' ? '+' : op.kind === 'delete' ? '-' : ' ');
    const code = el('code', 'diff-src-code');
    code.innerHTML = host.highlightCode(op.value, lang || 'text');
    lineEl.append(gutter, code);
    pre.appendChild(lineEl);
  }
  details.appendChild(pre);
  return details;
}

function renderCodeLineList(
  host: DiffHost,
  ops: SeqDiffOp<string>[],
  lang: string,
  side: 'left' | 'right'
): HTMLElement {
  const pre = el('pre', 'diff-code-block');
  for (const op of ops) {
    if (side === 'left' && op.kind === 'insert') {
      pre.appendChild(el('div', 'diff-code-line is-placeholder', '\u00A0'));
      continue;
    }
    if (side === 'right' && op.kind === 'delete') {
      pre.appendChild(el('div', 'diff-code-line is-placeholder', '\u00A0'));
      continue;
    }
    const lineEl = el('div', `diff-code-line is-${op.kind}`);
    const marker = op.kind === 'delete' ? '-' : op.kind === 'insert' ? '+' : ' ';
    const gutter = el('span', 'diff-code-gutter', marker);
    const code = el('code', 'diff-code-text');
    code.innerHTML = host.highlightCode(op.value, lang || 'text');
    lineEl.append(gutter, code);
    pre.appendChild(lineEl);
  }
  return pre;
}

function renderSingleCodeBlock(host: DiffHost, block: DiffBlock, status: 'added' | 'removed'): HTMLElement {
  const pre = el('pre', 'diff-code-block');
  const lines = (block.codeText ?? block.raw).split('\n');
  const kind = status === 'added' ? 'insert' : 'delete';
  for (const line of lines) {
    const lineEl = el('div', `diff-code-line is-${kind}`);
    const gutter = el('span', 'diff-code-gutter', kind === 'insert' ? '+' : '-');
    const code = el('code', 'diff-code-text');
    code.innerHTML = host.highlightCode(line, block.codeLang || 'text');
    lineEl.append(gutter, code);
    pre.appendChild(lineEl);
  }
  return pre;
}

function renderTableCellEl(
  tag: 'th' | 'td',
  row: DiffTableRowResult,
  colIdx: number,
  side: 'left' | 'right',
  baseUrl: string | null,
  host: DiffHost
): HTMLTableCellElement {
  const cell = row.cells[colIdx];
  const elCell = document.createElement(tag);
  if (!cell) return elCell;
  const raw = side === 'left' ? cell.leftRaw : cell.rightRaw;
  if (cell.status === 'modified') {
    elCell.className = side === 'left' ? 'diff-cell-del' : 'diff-cell-ins';
  }
  elCell.innerHTML = raw ? host.renderMarkdownFragment(raw, baseUrl) : '';
  return elCell;
}

function renderModifiedTableSide(
  pair: DiffBlockPair,
  side: 'left' | 'right',
  ctx: RenderPairsContext
): { tableWrap: HTMLElement; modifiedPairs: Array<{ col: number; row: number; cellEl: HTMLTableCellElement }> } {
  const wrap = el('div', 'diff-table-wrap');
  const table = el('table', 'diff-table');
  const tableDiff = pair.tableDiff!;
  const baseUrl = side === 'left' ? (ctx.input.left.baseUrl ?? null) : (ctx.input.right.baseUrl ?? null);
  const modifiedPairs: Array<{ col: number; row: number; cellEl: HTMLTableCellElement }> = [];

  const thead = document.createElement('thead');
  const hTr = document.createElement('tr');
  tableDiff.headerRow.cells.forEach((cell, cIdx) => {
    const th = renderTableCellEl('th', tableDiff.headerRow, cIdx, side, baseUrl, ctx.host);
    if (cell.status === 'modified') modifiedPairs.push({ row: -1, col: cIdx, cellEl: th });
    hTr.appendChild(th);
  });
  thead.appendChild(hTr);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  tableDiff.bodyRows.forEach((row, rIdx) => {
    const tr = document.createElement('tr');
    const isPlaceholder = (side === 'left' && row.status === 'added') || (side === 'right' && row.status === 'removed');
    if (isPlaceholder) {
      tr.className = 'diff-table-row-placeholder';
      row.cells.forEach(() => {
        const td = document.createElement('td');
        td.textContent = '\u00A0';
        tr.appendChild(td);
      });
    } else {
      if (row.status === 'added') tr.className = 'diff-table-row-added';
      else if (row.status === 'removed') tr.className = 'diff-table-row-removed';
      row.cells.forEach((cell, cIdx) => {
        const td = renderTableCellEl('td', row, cIdx, side, baseUrl, ctx.host);
        if (cell.status === 'modified') modifiedPairs.push({ row: rIdx, col: cIdx, cellEl: td });
        tr.appendChild(td);
      });
    }
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  wrap.appendChild(table);
  return { tableWrap: wrap, modifiedPairs };
}

function createDiagramSlotEl(block: DiffBlock, side: 'left' | 'right', ctx: RenderPairsContext): HTMLElement {
  const id = `diff-diag-${ctx.slotSeq.value++}`;
  const wrap = el('div', 'diff-diagram-card');
  const head = el('div', 'diff-diagram-head');
  const kindLabel = block.diagramKind ? block.diagramKind.toUpperCase() : 'DIAGRAM';
  head.appendChild(el('span', 'diff-diagram-kind', kindLabel));
  wrap.appendChild(head);
  const slotEl = el('div', 'diff-diagram-slot');
  slotEl.dataset.diffDiagramId = id;
  slotEl.textContent = ctx.host.t('diff.renderingDiagram');
  wrap.appendChild(slotEl);

  if (block.diagramKind) {
    ctx.diagramSlots.push({
      id,
      side,
      kind: block.diagramKind,
      code: block.codeText ?? block.plainText,
      ...block.diagramMeta
    });
  }
  return wrap;
}

function renderBlockSide(block: DiffBlock | null, side: 'left' | 'right', pair: DiffBlockPair, ctx: RenderPairsContext): HTMLElement {
  const cell = el('div', `diff-pane-cell is-${side}`);
  if (!block) {
    cell.classList.add('is-empty');
    return cell;
  }

  const baseUrl = side === 'left' ? (ctx.input.left.baseUrl ?? null) : (ctx.input.right.baseUrl ?? null);
  if (block.kind === 'diagram') {
    cell.appendChild(createDiagramSlotEl(block, side, ctx));
    return cell;
  }
  if (block.kind === 'code') {
    if (pair.status === 'added' || pair.status === 'removed') {
      cell.appendChild(renderSingleCodeBlock(ctx.host, block, pair.status));
    } else if (pair.status === 'modified' && pair.codeLineDiff) {
      cell.appendChild(renderCodeLineList(ctx.host, pair.codeLineDiff, block.codeLang || '', side));
    } else {
      const pre = el('pre', 'diff-code-block');
      const code = el('code', 'diff-code-text');
      code.innerHTML = ctx.host.highlightCode(block.codeText ?? block.raw, block.codeLang || 'text');
      pre.appendChild(code);
      cell.appendChild(pre);
    }
    return cell;
  }

  const content = el('div', 'diff-md-content prose-doc');
  content.innerHTML = ctx.host.renderMarkdownFragment(block.raw, baseUrl);
  cell.appendChild(content);
  return cell;
}

export function renderBlockPairRow(pair: DiffBlockPair, ctx: RenderPairsContext): HTMLElement {
  const wrapper = el('div', `diff-pair-group is-${pair.status}`);
  wrapper.dataset.diffPairId = pair.id;
  if (pair.status !== 'equal') {
    wrapper.dataset.diffChange = '1';
  }

  const row = el('div', `diff-pair-row is-${pair.status}`);
  if (pair.status === 'modified' && pair.tableDiff) {
    const leftSide = el('div', 'diff-pane-cell is-left');
    const rightSide = el('div', 'diff-pane-cell is-right');
    const lTbl = renderModifiedTableSide(pair, 'left', ctx);
    const rTbl = renderModifiedTableSide(pair, 'right', ctx);
    leftSide.appendChild(lTbl.tableWrap);
    rightSide.appendChild(rTbl.tableWrap);
    row.append(leftSide, rightSide);
    // 変更セル同士を構文非破壊のテキストノード分割でインライン強調する
    const rMap = new Map<string, HTMLTableCellElement>();
    for (const item of rTbl.modifiedPairs) rMap.set(`${item.row}:${item.col}`, item.cellEl);
    for (const item of lTbl.modifiedPairs) {
      const mate = rMap.get(`${item.row}:${item.col}`);
      if (mate) applyDomInlineDiff(item.cellEl, mate);
    }
    wrapper.appendChild(row);
    return wrapper;
  }

  const leftCell = renderBlockSide(pair.left, 'left', pair, ctx);
  const rightCell = renderBlockSide(pair.right, 'right', pair, ctx);
  row.append(leftCell, rightCell);

  if (pair.status === 'modified') {
    const lKind = pair.left?.kind;
    const rKind = pair.right?.kind;
    if (lKind !== 'diagram' && lKind !== 'code' && lKind !== 'math' && rKind !== 'diagram' && rKind !== 'code' && rKind !== 'math') {
      const lContent = leftCell.querySelector<HTMLElement>('.diff-md-content');
      const rContent = rightCell.querySelector<HTMLElement>('.diff-md-content');
      if (lContent && rContent) {
        applyDomInlineDiff(lContent, rContent);
      }
    }
  }
  wrapper.appendChild(row);

  // 図表・数式の変更時は折りたたみソース差分を添える（FR-DIFF-004）
  if (pair.status === 'modified' && pair.left && pair.right) {
    if (pair.left.kind === 'diagram' || pair.right.kind === 'diagram') {
      const ops = pair.codeLineDiff ?? diffSequence(
        (pair.left.codeText ?? pair.left.raw).split('\n'),
        (pair.right.codeText ?? pair.right.raw).split('\n'),
        (a, b) => a === b,
        s => s
      );
      const badgeBar = el('div', 'diff-meta-strip');
      badgeBar.appendChild(el('span', 'diff-change-chip is-modified', `~ ${ctx.host.t('diff.diagramChanged')}`));
      wrapper.appendChild(badgeBar);
      wrapper.appendChild(renderSourceDiffDetails(ctx.host, ops, pair.right.codeLang || 'text', ctx.host.t('diff.showSourceDiff')));
    } else if (pair.left.kind === 'math' || pair.right.kind === 'math') {
      const ops = diffSequence(pair.left.raw.split('\n'), pair.right.raw.split('\n'), (a, b) => a === b, s => s);
      const badgeBar = el('div', 'diff-meta-strip');
      badgeBar.appendChild(el('span', 'diff-change-chip is-modified', `~ ${ctx.host.t('diff.mathChanged')}`));
      wrapper.appendChild(badgeBar);
      wrapper.appendChild(renderSourceDiffDetails(ctx.host, ops, 'text', ctx.host.t('diff.showSourceDiff')));
    }
  }

  return wrapper;
}

export function renderFileSelectorHtml(input: DiffInput): string {
  if (!input.files || input.files.length <= 1) return '';
  const options = input.files.map(f => {
    const selected = f.path === input.activeFilePath ? ' selected' : '';
    const marker = f.status === 'added' ? '+' : f.status === 'removed' ? '-' : f.status === 'renamed' ? 'R' : '~';
    const counts = (typeof f.additions === 'number' || typeof f.deletions === 'number')
      ? ` (+${f.additions ?? 0}/-${f.deletions ?? 0})`
      : '';
    return `<option value="${escapeHtml(f.path)}"${selected}>[${marker}] ${escapeHtml(f.path)}${escapeHtml(counts)}</option>`;
  }).join('');
  return options;
}
