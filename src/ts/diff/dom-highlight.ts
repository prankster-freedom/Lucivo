// 構文非破壊の DOM テキストノード差分ハイライト（ARC-DIFF-003, NFR-003）。
// HTML 文字列へタグを注入せず、描画済み DOM のテキストノード分割（splitText）のみで <mark> を適用する。
import { diffInlineText, diffSequence, type InlineDiffSegment } from './myers';

export interface TextRange {
  start: number;
  end: number;
}

export interface TextNodeSlicePlan {
  nodeIndex: number;
  localStart: number;
  localEnd: number;
}

const EXCLUDED_SELECTOR = '.katex, .lucivo-math, svg, script, style, noscript, .mermaid-frame, .diagram-frame';

/**
 * インライン差分セグメント列から、対象側（delete または insert）の
 * 連結プレーンテキスト基準オフセット区間 [start, end) を算出する純粋関数。
 */
export function computeHighlightRanges(
  segments: readonly InlineDiffSegment[],
  targetKind: 'delete' | 'insert'
): TextRange[] {
  const ranges: TextRange[] = [];
  let cursor = 0;
  for (const seg of segments) {
    const len = seg.text.length;
    if (len === 0) continue;
    if (seg.kind === targetKind) {
      const prev = ranges[ranges.length - 1];
      if (prev && prev.end === cursor) {
        prev.end = cursor + len;
      } else {
        ranges.push({ start: cursor, end: cursor + len });
      }
    }
    cursor += len;
  }
  return ranges;
}

/**
 * テキストノードごとの文字長配列とハイライト区間から、
 * どのノードのどのローカル範囲を <mark> で包むべきかの計画を算出する純粋関数。
 */
export function planTextNodeSlices(
  nodeLengths: readonly number[],
  ranges: readonly TextRange[]
): TextNodeSlicePlan[] {
  if (nodeLengths.length === 0 || ranges.length === 0) return [];
  const slices: TextNodeSlicePlan[] = [];
  let nodeOffset = 0;
  let rangeIdx = 0;

  for (let i = 0; i < nodeLengths.length && rangeIdx < ranges.length; i++) {
    const len = nodeLengths[i];
    const nodeEnd = nodeOffset + len;
    while (rangeIdx < ranges.length && ranges[rangeIdx].end <= nodeOffset) {
      rangeIdx++;
    }
    let scanIdx = rangeIdx;
    while (scanIdx < ranges.length && ranges[scanIdx].start < nodeEnd) {
      const r = ranges[scanIdx];
      const localStart = Math.max(0, r.start - nodeOffset);
      const localEnd = Math.min(len, r.end - nodeOffset);
      if (localEnd > localStart) {
        slices.push({ nodeIndex: i, localStart, localEnd });
      }
      if (r.end <= nodeEnd) {
        scanIdx++;
      } else {
        break;
      }
    }
    nodeOffset = nodeEnd;
  }
  return slices;
}

function collectHighlightableTextNodes(root: HTMLElement): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest(EXCLUDED_SELECTOR)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let current: Node | null;
  while ((current = walker.nextNode()) !== null) {
    nodes.push(current as Text);
  }
  return nodes;
}

function applyRangesToNodes(nodes: Text[], ranges: readonly TextRange[], className: string): void {
  const lengths = nodes.map(n => n.nodeValue?.length ?? 0);
  const slices = planTextNodeSlices(lengths, ranges);
  // 同一ノード内の複数スライスを後ろから分割してオフセットずれを防ぐ
  for (let i = slices.length - 1; i >= 0; i--) {
    const slice = slices[i];
    const textNode = nodes[slice.nodeIndex];
    const rawLen = textNode.nodeValue?.length ?? 0;
    if (slice.localStart >= rawLen || slice.localEnd <= slice.localStart) continue;
    let target: Text = textNode;
    if (slice.localEnd < rawLen) {
      target.splitText(slice.localEnd);
    }
    if (slice.localStart > 0) {
      target = target.splitText(slice.localStart);
    }
    const content = target.nodeValue ?? '';
    const mark = document.createElement('mark');
    mark.className = /^\s+$/.test(content) ? `${className} is-ws-only` : className;
    target.parentNode?.insertBefore(mark, target);
    mark.appendChild(target);
  }
}

function highlightInlineMathDiff(leftEl: HTMLElement, rightEl: HTMLElement): boolean {
  const leftMaths = Array.from(leftEl.querySelectorAll<HTMLElement>('.lucivo-math'));
  const rightMaths = Array.from(rightEl.querySelectorAll<HTMLElement>('.lucivo-math'));
  if (leftMaths.length === 0 && rightMaths.length === 0) return false;

  const keyOf = (el: HTMLElement): string =>
    (el.getAttribute('data-tex') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const leftKeys = leftMaths.map(keyOf);
  const rightKeys = rightMaths.map(keyOf);
  const ops = diffSequence(leftKeys, rightKeys, (a, b) => a === b, s => s);

  let changed = false;
  for (const op of ops) {
    if (op.kind === 'delete' && op.leftIndex !== undefined) {
      leftMaths[op.leftIndex]?.classList.add('diff-math-del');
      changed = true;
    } else if (op.kind === 'insert' && op.rightIndex !== undefined) {
      rightMaths[op.rightIndex]?.classList.add('diff-math-ins');
      changed = true;
    }
  }
  return changed;
}

function highlightTaskCheckboxDiff(leftEl: HTMLElement, rightEl: HTMLElement): boolean {
  const collectTasks = (root: HTMLElement): Array<{ li: HTMLElement; input: HTMLInputElement; checked: boolean; text: string }> => {
    const items: Array<{ li: HTMLElement; input: HTMLInputElement; checked: boolean; text: string }> = [];
    root.querySelectorAll<HTMLInputElement>('li > input[type="checkbox"]').forEach(input => {
      const li = input.parentElement;
      if (!li) return;
      const text = (li.textContent ?? '').replace(/\s+/g, ' ').trim();
      items.push({ li, input, checked: input.checked, text });
    });
    return items;
  };

  const leftTasks = collectTasks(leftEl);
  const rightTasks = collectTasks(rightEl);
  if (leftTasks.length === 0 || rightTasks.length === 0) return false;

  let changed = false;
  const usedRight = new Set<number>();
  for (let i = 0; i < leftTasks.length; i++) {
    const lt = leftTasks[i];
    let matchIdx = -1;
    // 同テキスト優先、なければ同インデックス
    for (let j = 0; j < rightTasks.length; j++) {
      if (usedRight.has(j)) continue;
      if (rightTasks[j].text === lt.text && lt.text !== '') {
        matchIdx = j;
        break;
      }
    }
    if (matchIdx < 0 && i < rightTasks.length && !usedRight.has(i)) {
      matchIdx = i;
    }
    if (matchIdx >= 0) {
      usedRight.add(matchIdx);
      const rt = rightTasks[matchIdx];
      if (lt.checked !== rt.checked) {
        lt.li.classList.add('diff-task-changed-del');
        lt.input.classList.add('diff-task-checkbox-del');
        rt.li.classList.add('diff-task-changed-ins');
        rt.input.classList.add('diff-task-checkbox-ins');
        changed = true;
      }
    }
  }
  return changed;
}

export interface DomInlineDiffOptions {
  /** true のとき空白・改行のみの差はマークせず false（見た目差なし）を返す（既定 true） */
  ignoreWhitespaceOnly?: boolean;
}

/**
 * 描画済み左右 DOM 要素のテキストノードのみを比較・分割してインライン差分を強調する。
 * インライン数式（.lucivo-math）やタスクリストのチェック状態変化も DOM 非破壊で強調する。
 * 既存の <code> / <strong> / <a> / <td> などの DOM 構造とサニタイズ結果を 100% 保全する。
 */
export function applyDomInlineDiff(
  leftEl: HTMLElement | null,
  rightEl: HTMLElement | null,
  options?: DomInlineDiffOptions
): boolean {
  if (!leftEl || !rightEl) return false;
  let changed = highlightInlineMathDiff(leftEl, rightEl);
  if (highlightTaskCheckboxDiff(leftEl, rightEl)) changed = true;

  const leftNodes = collectHighlightableTextNodes(leftEl);
  const rightNodes = collectHighlightableTextNodes(rightEl);
  const leftText = leftNodes.map(n => n.nodeValue ?? '').join('');
  const rightText = rightNodes.map(n => n.nodeValue ?? '').join('');
  if (leftText === rightText) return changed;

  const ignoreWsOnly = options?.ignoreWhitespaceOnly !== false;
  if (ignoreWsOnly && leftText.replace(/\s+/g, ' ').trim() === rightText.replace(/\s+/g, ' ').trim()) {
    return changed;
  }

  const diff = diffInlineText(leftText, rightText);
  if (!diff.hasChange) return changed;

  const leftRanges = computeHighlightRanges(diff.left, 'delete');
  const rightRanges = computeHighlightRanges(diff.right, 'insert');
  applyRangesToNodes(leftNodes, leftRanges, 'diff-inline-del');
  applyRangesToNodes(rightNodes, rightRanges, 'diff-inline-ins');
  return true;
}
