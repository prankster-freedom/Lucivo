// 構文非破壊の DOM テキストノード差分ハイライト（ARC-DIFF-003, NFR-003）。
// HTML 文字列へタグを注入せず、描画済み DOM のテキストノード分割（splitText）のみで <mark> を適用する。
import { diffInlineText, type InlineDiffSegment } from './myers';

export interface TextRange {
  start: number;
  end: number;
}

export interface TextNodeSlicePlan {
  nodeIndex: number;
  localStart: number;
  localEnd: number;
}

const EXCLUDED_SELECTOR = '.katex, svg, script, style, noscript, .mermaid-frame, .diagram-frame';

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
    const mark = document.createElement('mark');
    mark.className = className;
    target.parentNode?.insertBefore(mark, target);
    mark.appendChild(target);
  }
}

/**
 * 描画済み左右 DOM 要素のテキストノードのみを比較・分割してインライン差分を強調する。
 * 既存の <code> / <strong> / <a> / <td> などの DOM 構造とサニタイズ結果を 100% 保全する。
 */
export function applyDomInlineDiff(leftEl: HTMLElement | null, rightEl: HTMLElement | null): boolean {
  if (!leftEl || !rightEl) return false;
  const leftNodes = collectHighlightableTextNodes(leftEl);
  const rightNodes = collectHighlightableTextNodes(rightEl);
  const leftText = leftNodes.map(n => n.nodeValue ?? '').join('');
  const rightText = rightNodes.map(n => n.nodeValue ?? '').join('');
  if (leftText === rightText) return false;

  const diff = diffInlineText(leftText, rightText);
  if (!diff.hasChange) return false;

  const leftRanges = computeHighlightRanges(diff.left, 'delete');
  const rightRanges = computeHighlightRanges(diff.right, 'insert');
  applyRangesToNodes(leftNodes, leftRanges, 'diff-inline-del');
  applyRangesToNodes(rightNodes, rightRanges, 'diff-inline-ins');
  return true;
}
