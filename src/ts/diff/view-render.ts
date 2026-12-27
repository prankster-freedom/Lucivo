// 差分 UI のブロック・表・コード・フロントマター・図表・数式レンダリング補助
// （ARC-DIFF-001, ARC-DIFF-003, ARC-DIFF-004）。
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

export interface AlignedCodeRow {
  kind: 'equal' | 'pair' | 'delete' | 'insert';
  leftText?: string;
  rightText?: string;
  leftLineNo?: number;
  rightLineNo?: number;
}

/**
 * Myers 行差分列から、連続する delete 群と insert 群を横並びペアに揃え、
 * 左右の行番号を付与する純粋関数。
 */
export function alignCodeDiffOps(ops: readonly SeqDiffOp<string>[]): AlignedCodeRow[] {
  const rows: AlignedCodeRow[] = [];
  let leftNo = 1;
  let rightNo = 1;
  let pendingDel: Array<{ text: string; no: number }> = [];
  let pendingIns: Array<{ text: string; no: number }> = [];

  const flush = (): void => {
    const count = Math.max(pendingDel.length, pendingIns.length);
    for (let i = 0; i < count; i++) {
      const d = pendingDel[i];
      const ins = pendingIns[i];
      if (d && ins) {
        rows.push({ kind: 'pair', leftText: d.text, rightText: ins.text, leftLineNo: d.no, rightLineNo: ins.no });
      } else if (d) {
        rows.push({ kind: 'delete', leftText: d.text, leftLineNo: d.no });
      } else if (ins) {
        rows.push({ kind: 'insert', rightText: ins.text, rightLineNo: ins.no });
      }
    }
    pendingDel = [];
    pendingIns = [];
  };

  for (const op of ops) {
    if (op.kind === 'equal') {
      flush();
      rows.push({ kind: 'equal', leftText: op.value, rightText: op.value, leftLineNo: leftNo++, rightLineNo: rightNo++ });
    } else if (op.kind === 'delete') {
      pendingDel.push({ text: op.value, no: leftNo++ });
    } else {
      pendingIns.push({ text: op.value, no: rightNo++ });
    }
  }
  flush();
  return rows;
}

function renderSourceDiffDetails(
  host: DiffHost,
  ops: SeqDiffOp<string>[],
  lang: string,
  summaryText: string,
  chipText?: string
): HTMLDetailsElement {
  const details = el('details', 'diff-source-details');
  const summary = el('summary', 'diff-source-summary');
  if (chipText) {
    summary.appendChild(el('span', 'diff-change-chip is-modified', chipText));
  }
  summary.appendChild(el('span', 'diff-source-summary-label', summaryText));
  details.appendChild(summary);
  const pre = el('pre', 'diff-source-pre');
  const inner = el('div', 'diff-code-lines');
  for (const op of ops) {
    const lineEl = el('div', `diff-src-line is-${op.kind}`);
    const gutter = el('span', 'diff-src-gutter', op.kind === 'insert' ? '+' : op.kind === 'delete' ? '-' : ' ');
    const code = el('code', 'diff-src-code');
    code.innerHTML = host.highlightCode(op.value, lang || 'text');
    lineEl.append(gutter, code);
    inner.appendChild(lineEl);
  }
  pre.appendChild(inner);
  details.appendChild(pre);
  return details;
}

function createCodeLineEl(
  host: DiffHost,
  lineKind: 'equal' | 'delete' | 'insert',
  lineNo: number,
  text: string,
  lang: string
): { lineEl: HTMLElement; codeEl: HTMLElement } {
  const lineEl = el('div', `diff-code-line is-${lineKind}`);
  const noEl = el('span', 'diff-code-lineno', String(lineNo));
  const marker = lineKind === 'delete' ? '-' : lineKind === 'insert' ? '+' : ' ';
  const gutter = el('span', 'diff-code-gutter', marker);
  const codeEl = el('code', 'diff-code-text');
  codeEl.innerHTML = host.highlightCode(text, lang || 'text');
  lineEl.append(noEl, gutter, codeEl);
  return { lineEl, codeEl };
}

function renderAlignedCodePair(
  host: DiffHost,
  ops: readonly SeqDiffOp<string>[],
  lang: string
): { leftPre: HTMLElement; rightPre: HTMLElement } {
  const aligned = alignCodeDiffOps(ops);
  const leftPre = el('pre', 'diff-code-block');
  const rightPre = el('pre', 'diff-code-block');
  const leftInner = el('div', 'diff-code-lines');
  const rightInner = el('div', 'diff-code-lines');

  for (const row of aligned) {
    if (row.kind === 'equal') {
      leftInner.appendChild(createCodeLineEl(host, 'equal', row.leftLineNo!, row.leftText!, lang).lineEl);
      rightInner.appendChild(createCodeLineEl(host, 'equal', row.rightLineNo!, row.rightText!, lang).lineEl);
    } else if (row.kind === 'pair') {
      const lLine = createCodeLineEl(host, 'delete', row.leftLineNo!, row.leftText!, lang);
      const rLine = createCodeLineEl(host, 'insert', row.rightLineNo!, row.rightText!, lang);
      // シンタックスハイライトの <span> を壊さず行内の変更箇所だけ強調する
      applyDomInlineDiff(lLine.codeEl, rLine.codeEl, { ignoreWhitespaceOnly: false });
      leftInner.appendChild(lLine.lineEl);
      rightInner.appendChild(rLine.lineEl);
    } else if (row.kind === 'delete') {
      leftInner.appendChild(createCodeLineEl(host, 'delete', row.leftLineNo!, row.leftText!, lang).lineEl);
      rightInner.appendChild(el('div', 'diff-code-line is-placeholder', '\u00A0'));
    } else {
      leftInner.appendChild(el('div', 'diff-code-line is-placeholder', '\u00A0'));
      rightInner.appendChild(createCodeLineEl(host, 'insert', row.rightLineNo!, row.rightText!, lang).lineEl);
    }
  }

  leftPre.appendChild(leftInner);
  rightPre.appendChild(rightInner);
  return { leftPre, rightPre };
}

function renderSingleCodeBlock(host: DiffHost, block: DiffBlock, status: 'added' | 'removed' | 'equal'): HTMLElement {
  const pre = el('pre', 'diff-code-block');
  const inner = el('div', 'diff-code-lines');
  const text = block.kind === 'frontmatter' ? block.plainText : (block.codeText ?? block.raw);
  const lang = block.kind === 'frontmatter' ? 'yaml' : (block.codeLang || 'text');
  const lines = text.split('\n');
  const kind = status === 'added' ? 'insert' : status === 'removed' ? 'delete' : 'equal';
  lines.forEach((line, idx) => {
    inner.appendChild(createCodeLineEl(host, kind, idx + 1, line, lang).lineEl);
  });
  pre.appendChild(inner);
  return pre;
}

function wrapFrontMatterCard(host: DiffHost, bodyEl: HTMLElement): HTMLElement {
  const card = el('div', 'diff-fm-card');
  card.appendChild(el('div', 'diff-fm-head', host.t('diff.frontMatter')));
  card.appendChild(bodyEl);
  return card;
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
  const wrap = el('div', 'diff-table-wrap prose-doc');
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

function attachSidePill(cell: HTMLElement, side: 'left' | 'right', host: DiffHost, showPill: boolean): void {
  if (!showPill) return;
  const pill = el('div', `diff-side-pill is-${side}`, side === 'left' ? host.t('diff.sideBefore') : host.t('diff.sideAfter'));
  cell.prepend(pill);
}

function renderBlockSide(block: DiffBlock | null, side: 'left' | 'right', pair: DiffBlockPair, ctx: RenderPairsContext): HTMLElement {
  const cell = el('div', `diff-pane-cell is-${side}`);
  if (!block) {
    cell.classList.add('is-empty');
    return cell;
  }

  const baseUrl = side === 'left' ? (ctx.input.left.baseUrl ?? null) : (ctx.input.right.baseUrl ?? null);
  if (block.kind === 'frontmatter') {
    const singleStatus = pair.status === 'added' || pair.status === 'removed' ? pair.status : 'equal';
    cell.appendChild(wrapFrontMatterCard(ctx.host, renderSingleCodeBlock(ctx.host, block, singleStatus)));
    attachSidePill(cell, side, ctx.host, pair.status !== 'equal');
    return cell;
  }
  if (block.kind === 'diagram') {
    cell.appendChild(createDiagramSlotEl(block, side, ctx));
    attachSidePill(cell, side, ctx.host, pair.status !== 'equal');
    return cell;
  }
  if (block.kind === 'code') {
    const singleStatus = pair.status === 'added' || pair.status === 'removed' ? pair.status : 'equal';
    cell.appendChild(renderSingleCodeBlock(ctx.host, block, singleStatus));
    attachSidePill(cell, side, ctx.host, pair.status !== 'equal');
    return cell;
  }

  const content = el('div', 'diff-md-content prose-doc');
  content.innerHTML = ctx.host.renderMarkdownFragment(block.raw, baseUrl);
  cell.appendChild(content);
  attachSidePill(cell, side, ctx.host, pair.status !== 'equal');
  return cell;
}

export function renderBlockPairRow(
  pair: DiffBlockPair,
  ctx: RenderPairsContext,
  sectionChip?: { status: DiffSectionResult['status']; changeCount: number }
): HTMLElement {
  const isHeadingPair = pair.left?.kind === 'heading' || pair.right?.kind === 'heading';
  const wrapper = el('div', `diff-pair-group is-${pair.status}${isHeadingPair ? ' is-heading-pair' : ''}`);
  wrapper.dataset.diffPairId = pair.id;
  if (pair.status !== 'equal') {
    wrapper.dataset.diffChange = '1';
  }

  const isTableModified = pair.status === 'modified' && Boolean(pair.tableDiff);
  if (isTableModified && pair.tableDiff) {
    const isFmtOnlyTable = !pair.tableDiff.hasChange;
    const row = el(
      'div',
      `diff-pair-row is-modified is-table-diff is-structured-diff${isFmtOnlyTable ? ' is-format-only-pair' : ''}`
    );
    const leftSide = el('div', 'diff-pane-cell is-left');
    const rightSide = el('div', 'diff-pane-cell is-right');
    const lTbl = renderModifiedTableSide(pair, 'left', ctx);
    const rTbl = renderModifiedTableSide(pair, 'right', ctx);
    leftSide.appendChild(lTbl.tableWrap);
    rightSide.appendChild(rTbl.tableWrap);
    attachSidePill(leftSide, 'left', ctx.host, true);
    attachSidePill(rightSide, 'right', ctx.host, true);
    row.append(leftSide, rightSide);
    // 変更セル同士を構文非破壊のテキストノード分割でインライン強調する
    const rMap = new Map<string, HTMLTableCellElement>();
    for (const item of rTbl.modifiedPairs) rMap.set(`${item.row}:${item.col}`, item.cellEl);
    for (const item of lTbl.modifiedPairs) {
      const mate = rMap.get(`${item.row}:${item.col}`);
      if (mate) applyDomInlineDiff(item.cellEl, mate);
    }
    wrapper.appendChild(row);

    // 厳密比較でセル内容に差がなく体裁（パディングや区切り線長）だけ異なる場合はソース差分を添える
    if (isFmtOnlyTable && pair.left && pair.right) {
      const ops = diffSequence(pair.left.raw.split('\n'), pair.right.raw.split('\n'), (a, b) => a === b, s => s);
      wrapper.appendChild(
        renderSourceDiffDetails(
          ctx.host,
          ops,
          'markdown',
          ctx.host.t('diff.showSourceDiff'),
          `~ ${ctx.host.t('diff.formatOnlyBlock')}`
        )
      );
    }
    return wrapper;
  }

  // コードブロック・YAML フロントマターの変更ペアは並列行ペアリング＋行内文字ハイライトで描画する
  const isCodeOrFmModified = pair.status === 'modified'
    && Boolean(pair.codeLineDiff)
    && pair.left && pair.right
    && ((pair.left.kind === 'code' && pair.right.kind === 'code')
      || (pair.left.kind === 'frontmatter' && pair.right.kind === 'frontmatter'));
  if (isCodeOrFmModified && pair.left && pair.right && pair.codeLineDiff) {
    const isFm = pair.left.kind === 'frontmatter';
    const lang = isFm ? 'yaml' : (pair.right.codeLang || pair.left.codeLang || 'text');
    const row = el('div', `diff-pair-row is-modified is-structured-diff ${isFm ? 'is-fm-diff' : 'is-code-diff'}`);
    const leftSide = el('div', 'diff-pane-cell is-left');
    const rightSide = el('div', 'diff-pane-cell is-right');
    const { leftPre, rightPre } = renderAlignedCodePair(ctx.host, pair.codeLineDiff, lang);
    leftSide.appendChild(isFm ? wrapFrontMatterCard(ctx.host, leftPre) : leftPre);
    rightSide.appendChild(isFm ? wrapFrontMatterCard(ctx.host, rightPre) : rightPre);
    attachSidePill(leftSide, 'left', ctx.host, true);
    attachSidePill(rightSide, 'right', ctx.host, true);
    row.append(leftSide, rightSide);
    wrapper.appendChild(row);
    return wrapper;
  }

  const isDiagramModified = pair.status === 'modified'
    && (pair.left?.kind === 'diagram' || pair.right?.kind === 'diagram');
  const row = el(
    'div',
    `diff-pair-row is-${pair.status}${isDiagramModified ? ' is-structured-diff is-diagram-diff' : ''}`
  );
  const leftCell = renderBlockSide(pair.left, 'left', pair, ctx);
  const rightCell = renderBlockSide(pair.right, 'right', pair, ctx);
  row.append(leftCell, rightCell);

  // セクション変更チップを見出し行の右端へ控えめに配置（見出し重複バナーの代替）
  if (sectionChip && sectionChip.status !== 'equal') {
    const chip = el('span', `diff-change-chip is-${sectionChip.status} diff-heading-status-chip`);
    const baseText = statusBadgeLabel(ctx.host, sectionChip.status);
    chip.textContent = sectionChip.status === 'modified' && sectionChip.changeCount > 0
      ? `${baseText} (${sectionChip.changeCount})`
      : baseText;
    const hostCell = rightCell.classList.contains('is-empty') ? leftCell : rightCell;
    hostCell.classList.add('has-heading-chip');
    hostCell.appendChild(chip);
  }

  let hasVisualInlineDiff = true;
  if (pair.status === 'modified') {
    const lKind = pair.left?.kind;
    const rKind = pair.right?.kind;
    if (
      lKind !== 'diagram' && lKind !== 'code' && lKind !== 'math' && lKind !== 'frontmatter'
      && rKind !== 'diagram' && rKind !== 'code' && rKind !== 'math' && rKind !== 'frontmatter'
    ) {
      const lContent = leftCell.querySelector<HTMLElement>('.diff-md-content');
      const rContent = rightCell.querySelector<HTMLElement>('.diff-md-content');
      if (lContent && rContent) {
        hasVisualInlineDiff = applyDomInlineDiff(lContent, rContent);
      }
    }
  }
  wrapper.appendChild(row);

  // 図表・数式・厳密比較の体裁のみ差分のときは1段フッターで折りたたみソース差分を添える（FR-DIFF-004）
  if (pair.status === 'modified' && pair.left && pair.right) {
    if (isDiagramModified) {
      const ops = pair.codeLineDiff ?? diffSequence(
        (pair.left.codeText ?? pair.left.raw).split('\n'),
        (pair.right.codeText ?? pair.right.raw).split('\n'),
        (a, b) => a === b,
        s => s
      );
      wrapper.appendChild(
        renderSourceDiffDetails(
          ctx.host,
          ops,
          pair.right.codeLang || 'text',
          ctx.host.t('diff.showSourceDiff'),
          `~ ${ctx.host.t('diff.diagramChanged')}`
        )
      );
    } else if (pair.left.kind === 'math' || pair.right.kind === 'math') {
      const ops = diffSequence(pair.left.raw.split('\n'), pair.right.raw.split('\n'), (a, b) => a === b, s => s);
      wrapper.appendChild(
        renderSourceDiffDetails(
          ctx.host,
          ops,
          'text',
          ctx.host.t('diff.showSourceDiff'),
          `~ ${ctx.host.t('diff.mathChanged')}`
        )
      );
    } else if (
      !hasVisualInlineDiff
      && pair.left.kind !== 'code'
      && pair.left.kind !== 'frontmatter'
      && pair.left.raw !== pair.right.raw
    ) {
      row.classList.add('is-format-only-pair');
      const ops = diffSequence(pair.left.raw.split('\n'), pair.right.raw.split('\n'), (a, b) => a === b, s => s);
      wrapper.appendChild(
        renderSourceDiffDetails(
          ctx.host,
          ops,
          'markdown',
          ctx.host.t('diff.showSourceDiff'),
          `~ ${ctx.host.t('diff.formatOnlyBlock')}`
        )
      );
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
