// 外部依存ゼロの汎用シーケンス差分（Myers O(ND)）およびインライントークン差分（ARC-DIFF-002）。
import { safePositiveDiv } from '../utils/safe-math';

export interface SeqDiffOp<T> {
  kind: 'equal' | 'delete' | 'insert';
  leftIndex?: number;
  rightIndex?: number;
  value: T;
}

export interface InlineDiffSegment {
  kind: 'equal' | 'delete' | 'insert';
  text: string;
}

export interface InlineDiffResult {
  left: InlineDiffSegment[];
  right: InlineDiffSegment[];
  hasChange: boolean;
}

// Myers 探索の編集距離上限。極端に大きく異なる入力でもブラウザを固まらせない
const MYERS_MAX_D = 1200;

interface EditPath {
  leftOffset: number;
  rightOffset: number;
  leftLen: number;
  rightLen: number;
}

function runMyersCore<T>(
  left: readonly T[],
  right: readonly T[],
  equals: (a: T, b: T) => boolean,
  offset: EditPath
): SeqDiffOp<T>[] {
  const n = offset.leftLen;
  const m = offset.rightLen;
  const maxD = Math.min(n + m, MYERS_MAX_D);
  const vSize = 2 * maxD + 3;
  const v = new Int32Array(vSize);
  const mid = maxD + 1;
  const trace: Int32Array[] = [];
  let foundD = -1;

  for (let d = 0; d <= maxD; d++) {
    trace.push(new Int32Array(v));
    for (let k = -d; k <= d; k += 2) {
      const kIdx = mid + k;
      let x: number;
      if (k === -d || (k !== d && v[kIdx - 1] < v[kIdx + 1])) {
        x = v[kIdx + 1];
      } else {
        x = v[kIdx - 1] + 1;
      }
      let y = x - k;
      while (x < n && y < m && equals(left[offset.leftOffset + x], right[offset.rightOffset + y])) {
        x++;
        y++;
      }
      v[kIdx] = x;
      if (x >= n && y >= m) {
        foundD = d;
        break;
      }
    }
    if (foundD >= 0) break;
  }

  if (foundD < 0) {
    // 編集距離上限超過時は安全に削除列＋追加列へフォールバックする
    const fallback: SeqDiffOp<T>[] = [];
    for (let i = 0; i < n; i++) {
      const li = offset.leftOffset + i;
      fallback.push({ kind: 'delete', leftIndex: li, value: left[li] });
    }
    for (let j = 0; j < m; j++) {
      const ri = offset.rightOffset + j;
      fallback.push({ kind: 'insert', rightIndex: ri, value: right[ri] });
    }
    return fallback;
  }

  const revOps: SeqDiffOp<T>[] = [];
  let x = n;
  let y = m;
  for (let d = foundD; d >= 0; d--) {
    const snap = trace[d];
    const k = x - y;
    const kIdx = mid + k;
    let prevK: number;
    if (d === 0) {
      prevK = 0;
    } else if (k === -d || (k !== d && snap[kIdx - 1] < snap[kIdx + 1])) {
      prevK = k + 1;
    } else {
      prevK = k - 1;
    }
    const prevX = d === 0 ? 0 : snap[mid + prevK];
    const prevY = d === 0 ? 0 : prevX - prevK;

    while (x > prevX && y > prevY) {
      x--;
      y--;
      const li = offset.leftOffset + x;
      const ri = offset.rightOffset + y;
      revOps.push({ kind: 'equal', leftIndex: li, rightIndex: ri, value: left[li] });
    }
    if (d > 0) {
      if (x === prevX) {
        y--;
        const ri = offset.rightOffset + y;
        revOps.push({ kind: 'insert', rightIndex: ri, value: right[ri] });
      } else {
        x--;
        const li = offset.leftOffset + x;
        revOps.push({ kind: 'delete', leftIndex: li, value: left[li] });
      }
    }
  }

  revOps.reverse();
  return revOps;
}

/**
 * 大規模配列で Myers が上限超過するのを避けるため、
 * 文字列キーが取れる場合は一意行アンカーで分割して局所 Myers を適用する。
 */
function findUniqueAnchor<T>(
  left: readonly T[],
  right: readonly T[],
  leftStart: number,
  leftLen: number,
  rightStart: number,
  rightLen: number,
  keyOf: (item: T) => string
): { leftIdx: number; rightIdx: number } | null {
  const leftCounts = new Map<string, { count: number; idx: number }>();
  for (let i = 0; i < leftLen; i++) {
    const k = keyOf(left[leftStart + i]);
    const entry = leftCounts.get(k);
    if (!entry) leftCounts.set(k, { count: 1, idx: i });
    else entry.count++;
  }
  const rightCounts = new Map<string, { count: number; idx: number }>();
  for (let j = 0; j < rightLen; j++) {
    const k = keyOf(right[rightStart + j]);
    const entry = rightCounts.get(k);
    if (!entry) rightCounts.set(k, { count: 1, idx: j });
    else entry.count++;
  }
  const anchors: Array<{ li: number; ri: number }> = [];
  for (const [k, lInfo] of leftCounts.entries()) {
    if (lInfo.count !== 1) continue;
    const rInfo = rightCounts.get(k);
    if (!rInfo || rInfo.count !== 1) continue;
    anchors.push({ li: lInfo.idx, ri: rInfo.idx });
  }
  if (anchors.length === 0) return null;
  // 中央に最も近い一意アンカーを選ぶ（バランスよく分割するため）
  const targetL = leftLen / 2;
  let best = anchors[0];
  let bestDist = Math.abs(best.li - targetL);
  for (let i = 1; i < anchors.length; i++) {
    const dist = Math.abs(anchors[i].li - targetL);
    if (dist < bestDist) {
      best = anchors[i];
      bestDist = dist;
    }
  }
  return { leftIdx: best.li, rightIdx: best.ri };
}

function diffRange<T>(
  left: readonly T[],
  right: readonly T[],
  leftStart: number,
  leftLen: number,
  rightStart: number,
  rightLen: number,
  equals: (a: T, b: T) => boolean,
  keyOf?: (item: T) => string
): SeqDiffOp<T>[] {
  // 前後共通プレフィックス・サフィックスを O(N) で除外
  let prefix = 0;
  const maxPrefix = Math.min(leftLen, rightLen);
  while (prefix < maxPrefix && equals(left[leftStart + prefix], right[rightStart + prefix])) {
    prefix++;
  }
  let suffix = 0;
  const maxSuffix = Math.min(leftLen - prefix, rightLen - prefix);
  while (
    suffix < maxSuffix
    && equals(left[leftStart + leftLen - 1 - suffix], right[rightStart + rightLen - 1 - suffix])
  ) {
    suffix++;
  }

  const ops: SeqDiffOp<T>[] = [];
  for (let i = 0; i < prefix; i++) {
    const li = leftStart + i;
    const ri = rightStart + i;
    ops.push({ kind: 'equal', leftIndex: li, rightIndex: ri, value: left[li] });
  }

  const midLeftStart = leftStart + prefix;
  const midRightStart = rightStart + prefix;
  const midLeftLen = leftLen - prefix - suffix;
  const midRightLen = rightLen - prefix - suffix;

  if (midLeftLen === 0) {
    for (let j = 0; j < midRightLen; j++) {
      const ri = midRightStart + j;
      ops.push({ kind: 'insert', rightIndex: ri, value: right[ri] });
    }
  } else if (midRightLen === 0) {
    for (let i = 0; i < midLeftLen; i++) {
      const li = midLeftStart + i;
      ops.push({ kind: 'delete', leftIndex: li, value: left[li] });
    }
  } else if (keyOf && midLeftLen + midRightLen > 240) {
    const anchor = findUniqueAnchor(left, right, midLeftStart, midLeftLen, midRightStart, midRightLen, keyOf);
    if (anchor) {
      ops.push(...diffRange(left, right, midLeftStart, anchor.leftIdx, midRightStart, anchor.rightIdx, equals, keyOf));
      const aLi = midLeftStart + anchor.leftIdx;
      const aRi = midRightStart + anchor.rightIdx;
      ops.push({ kind: 'equal', leftIndex: aLi, rightIndex: aRi, value: left[aLi] });
      ops.push(
        ...diffRange(
          left,
          right,
          aLi + 1,
          midLeftLen - anchor.leftIdx - 1,
          aRi + 1,
          midRightLen - anchor.rightIdx - 1,
          equals,
          keyOf
        )
      );
    } else {
      ops.push(...runMyersCore(left, right, equals, {
        leftOffset: midLeftStart,
        rightOffset: midRightStart,
        leftLen: midLeftLen,
        rightLen: midRightLen
      }));
    }
  } else {
    ops.push(...runMyersCore(left, right, equals, {
      leftOffset: midLeftStart,
      rightOffset: midRightStart,
      leftLen: midLeftLen,
      rightLen: midRightLen
    }));
  }

  for (let s = suffix; s > 0; s--) {
    const li = leftStart + leftLen - s;
    const ri = rightStart + rightLen - s;
    ops.push({ kind: 'equal', leftIndex: li, rightIndex: ri, value: left[li] });
  }
  return ops;
}

/**
 * 任意配列の最短編集スクリプトを算出する。
 */
export function diffSequence<T>(
  left: readonly T[],
  right: readonly T[],
  equals: (a: T, b: T) => boolean = (a, b) => a === b,
  keyOf?: (item: T) => string
): SeqDiffOp<T>[] {
  if (left.length === 0 && right.length === 0) return [];
  return diffRange(left, right, 0, left.length, 0, right.length, equals, keyOf);
}

/**
 * 日本語・英語混在文を見やすく比較するためのインライントークン分割。
 * 英数字識別子は単語単位、空白は塊単位、日本語文字・記号は 1 コードポイント単位で分割する。
 */
export function tokenizeInlineText(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/[A-Za-z0-9_.-]+|\s+|[\uD800-\uDBFF][\uDC00-\uDFFF]|[\s\S]/g);
  return matches || [];
}

function appendSegment(target: InlineDiffSegment[], kind: InlineDiffSegment['kind'], text: string): void {
  if (!text) return;
  const last = target[target.length - 1];
  if (last && last.kind === kind) {
    last.text += text;
  } else {
    target.push({ kind, text });
  }
}

/**
 * 2 つのテキストのインライン差分セグメントを算出する。
 */
export function diffInlineText(leftText: string, rightText: string): InlineDiffResult {
  if (leftText === rightText) {
    return {
      left: leftText ? [{ kind: 'equal', text: leftText }] : [],
      right: rightText ? [{ kind: 'equal', text: rightText }] : [],
      hasChange: false
    };
  }
  const leftTokens = tokenizeInlineText(leftText);
  const rightTokens = tokenizeInlineText(rightText);
  const ops = diffSequence(leftTokens, rightTokens, (a, b) => a === b, s => s);

  const left: InlineDiffSegment[] = [];
  const right: InlineDiffSegment[] = [];
  let hasChange = false;
  for (const op of ops) {
    if (op.kind === 'equal') {
      appendSegment(left, 'equal', op.value);
      appendSegment(right, 'equal', op.value);
    } else if (op.kind === 'delete') {
      hasChange = true;
      appendSegment(left, 'delete', op.value);
    } else {
      hasChange = true;
      appendSegment(right, 'insert', op.value);
    }
  }
  return { left, right, hasChange };
}

/**
 * 2 つのテキストの類似度（Dice 係数, 0〜1）を算出する。
 */
export function computeTextSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const tokensA = tokenizeInlineText(a).filter(tok => tok.trim().length > 0);
  const tokensB = tokenizeInlineText(b).filter(tok => tok.trim().length > 0);
  if (tokensA.length === 0 && tokensB.length === 0) return 1;
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const counts = new Map<string, number>();
  for (const tok of tokensA) {
    counts.set(tok, (counts.get(tok) || 0) + 1);
  }
  let overlap = 0;
  for (const tok of tokensB) {
    const c = counts.get(tok) || 0;
    if (c > 0) {
      overlap++;
      counts.set(tok, c - 1);
    }
  }
  return safePositiveDiv(2 * overlap, tokensA.length + tokensB.length, 0);
}
