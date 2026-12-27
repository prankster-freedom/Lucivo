// 文書全体の階層差分（章対応・移動検知・ブロックアラインメント・表/コード詳細差分）（ARC-DIFF-002）。
import { computeTextSimilarity, diffSequence, type SeqDiffOp } from './myers';
import {
  normalizeLineEndings,
  parseMarkdownForDiff,
  type DiffBlock,
  type DiffSection
} from './parser';
import { computeTableDiff, type DiffTableResult } from './table-diff';

export interface DiffOptions {
  ignoreFormatting: boolean;
}

export interface DiffBlockPair {
  id: string;
  status: 'equal' | 'modified' | 'added' | 'removed';
  left: DiffBlock | null;
  right: DiffBlock | null;
  tableDiff?: DiffTableResult;
  codeLineDiff?: SeqDiffOp<string>[];
}

export interface DiffSectionResult {
  id: string;
  status: 'equal' | 'modified' | 'added' | 'removed' | 'moved';
  movedFromIndex?: number;
  leftHeading: string;
  rightHeading: string;
  headingDepth: number;
  pairs: DiffBlockPair[];
  changeCount: number;
}

export interface DiffSummary {
  totalSections: number;
  changedSections: number;
  addedBlocks: number;
  removedBlocks: number;
  modifiedBlocks: number;
  totalChanges: number;
}

export interface DiffDocumentResult {
  sections: DiffSectionResult[];
  summary: DiffSummary;
  formattingOnlyDiff: boolean;
  hasSemanticDiff: boolean;
}

function blockKey(block: DiffBlock, ignoreFormatting: boolean): string {
  return ignoreFormatting ? block.semanticKey : block.strictKey;
}

function sectionFingerprint(section: DiffSection, ignoreFormatting: boolean): string {
  return ignoreFormatting ? section.semanticFingerprint : section.strictFingerprint;
}

function buildModifiedPair(
  id: string,
  left: DiffBlock,
  right: DiffBlock,
  ignoreFormatting: boolean
): DiffBlockPair {
  const pair: DiffBlockPair = { id, status: 'modified', left, right };
  if (left.kind === 'table' && right.kind === 'table' && left.table && right.table) {
    pair.tableDiff = computeTableDiff(left.table, right.table, ignoreFormatting);
  } else if (
    (left.kind === 'code' || left.kind === 'diagram' || left.kind === 'frontmatter')
    && (right.kind === 'code' || right.kind === 'diagram' || right.kind === 'frontmatter')
  ) {
    const leftLines = (left.kind === 'frontmatter' ? left.plainText : (left.codeText ?? left.raw)).split('\n');
    const rightLines = (right.kind === 'frontmatter' ? right.plainText : (right.codeText ?? right.raw)).split('\n');
    pair.codeLineDiff = diffSequence(leftLines, rightLines, (a, b) => a === b, s => s);
  }
  return pair;
}

function pairDeletedAndInsertedBlocks(
  deleted: DiffBlock[],
  inserted: DiffBlock[],
  ignoreFormatting: boolean,
  nextId: () => string
): DiffBlockPair[] {
  const usedInsert = new Set<number>();
  const pairs: DiffBlockPair[] = [];

  for (const dBlk of deleted) {
    let bestIdx = -1;
    let bestScore = -1;
    for (let j = 0; j < inserted.length; j++) {
      if (usedInsert.has(j)) continue;
      const iBlk = inserted[j];
      if (dBlk.kind !== iBlk.kind) continue;
      if (dBlk.kind === 'diagram' && iBlk.kind === 'diagram' && dBlk.diagramKind !== iBlk.diagramKind) continue;
      // 同種ブロックは最低限ペア候補とする（特に表・図・見出し・単一変更段落）
      let score = computeTextSimilarity(dBlk.plainText, iBlk.plainText);
      if (dBlk.kind === 'table' || dBlk.kind === 'diagram' || dBlk.kind === 'math' || dBlk.kind === 'frontmatter') {
        score = Math.max(score, 0.5);
      } else if (deleted.length === 1 && inserted.length === 1) {
        score = Math.max(score, 0.5);
      }
      if (score >= 0.25 && score > bestScore) {
        bestScore = score;
        bestIdx = j;
      }
    }
    if (bestIdx >= 0) {
      usedInsert.add(bestIdx);
      pairs.push(buildModifiedPair(nextId(), dBlk, inserted[bestIdx], ignoreFormatting));
    } else {
      pairs.push({ id: nextId(), status: 'removed', left: dBlk, right: null });
    }
  }

  for (let j = 0; j < inserted.length; j++) {
    if (usedInsert.has(j)) continue;
    pairs.push({ id: nextId(), status: 'added', left: null, right: inserted[j] });
  }

  return pairs;
}

function alignBlockLists(
  leftBlocks: readonly DiffBlock[],
  rightBlocks: readonly DiffBlock[],
  ignoreFormatting: boolean,
  nextId: () => string
): DiffBlockPair[] {
  const leftKeys = leftBlocks.map(b => blockKey(b, ignoreFormatting));
  const rightKeys = rightBlocks.map(b => blockKey(b, ignoreFormatting));
  const ops = diffSequence(leftKeys, rightKeys, (a, b) => a === b, s => s);

  const pairs: DiffBlockPair[] = [];
  let pendingDel: DiffBlock[] = [];
  let pendingIns: DiffBlock[] = [];

  const flush = (): void => {
    if (pendingDel.length === 0 && pendingIns.length === 0) return;
    if (pendingDel.length === 0) {
      for (const blk of pendingIns) {
        pairs.push({ id: nextId(), status: 'added', left: null, right: blk });
      }
    } else if (pendingIns.length === 0) {
      for (const blk of pendingDel) {
        pairs.push({ id: nextId(), status: 'removed', left: blk, right: null });
      }
    } else {
      pairs.push(...pairDeletedAndInsertedBlocks(pendingDel, pendingIns, ignoreFormatting, nextId));
    }
    pendingDel = [];
    pendingIns = [];
  };

  for (const op of ops) {
    if (op.kind === 'equal' && op.leftIndex !== undefined && op.rightIndex !== undefined) {
      flush();
      pairs.push({
        id: nextId(),
        status: 'equal',
        left: leftBlocks[op.leftIndex],
        right: rightBlocks[op.rightIndex]
      });
    } else if (op.kind === 'delete' && op.leftIndex !== undefined) {
      pendingDel.push(leftBlocks[op.leftIndex]);
    } else if (op.kind === 'insert' && op.rightIndex !== undefined) {
      pendingIns.push(rightBlocks[op.rightIndex]);
    }
  }
  flush();
  return pairs;
}

function sectionBlocksOf(sec: DiffSection): DiffBlock[] {
  return sec.heading ? [sec.heading, ...sec.blocks] : sec.blocks;
}

function headingMatchKey(sec: DiffSection, ignoreFormatting: boolean): string {
  if (!sec.heading) return '__preamble__';
  return blockKey(sec.heading, ignoreFormatting);
}

/**
 * 2 つの Markdown 文書を章・ブロック・表セル・コード行の階層構造で比較する。
 */
export function computeDocumentDiff(
  leftMarkdown: string,
  rightMarkdown: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  lex: (body: string) => any[],
  options: Partial<DiffOptions> = {}
): DiffDocumentResult {
  const ignoreFormatting = options.ignoreFormatting !== false;
  const leftDoc = parseMarkdownForDiff(leftMarkdown, lex);
  const rightDoc = parseMarkdownForDiff(rightMarkdown, lex);

  let pairSeq = 0;
  const nextId = () => `pair-${pairSeq++}`;

  const leftHeadingKeys = leftDoc.sections.map(s => headingMatchKey(s, ignoreFormatting));
  const rightHeadingKeys = rightDoc.sections.map(s => headingMatchKey(s, ignoreFormatting));
  const sectionOps = diffSequence(leftHeadingKeys, rightHeadingKeys, (a, b) => a === b, s => s);

  const rawSections: Array<{
    status: DiffSectionResult['status'];
    left: DiffSection | null;
    right: DiffSection | null;
    movedFromIndex?: number;
  }> = [];

  for (const op of sectionOps) {
    if (op.kind === 'equal' && op.leftIndex !== undefined && op.rightIndex !== undefined) {
      const lSec = leftDoc.sections[op.leftIndex];
      const rSec = rightDoc.sections[op.rightIndex];
      const identical = sectionFingerprint(lSec, ignoreFormatting) === sectionFingerprint(rSec, ignoreFormatting);
      rawSections.push({
        status: identical ? 'equal' : 'modified',
        left: lSec,
        right: rSec
      });
    } else if (op.kind === 'delete' && op.leftIndex !== undefined) {
      rawSections.push({ status: 'removed', left: leftDoc.sections[op.leftIndex], right: null });
    } else if (op.kind === 'insert' && op.rightIndex !== undefined) {
      rawSections.push({ status: 'added', left: null, right: rightDoc.sections[op.rightIndex] });
    }
  }

  // 削除章と追加章の間で見出し一致または高い本文類似度があれば「移動（moved）」として対応付ける
  const removedIndices = rawSections
    .map((s, idx) => (s.status === 'removed' ? idx : -1))
    .filter(idx => idx >= 0);
  const addedIndices = rawSections
    .map((s, idx) => (s.status === 'added' ? idx : -1))
    .filter(idx => idx >= 0);
  const consumedRemoved = new Set<number>();

  for (const addIdx of addedIndices) {
    const addSec = rawSections[addIdx].right;
    if (!addSec || !addSec.heading) continue;
    let bestRemIdx = -1;
    let bestScore = -1;
    for (const remIdx of removedIndices) {
      if (consumedRemoved.has(remIdx)) continue;
      const remSec = rawSections[remIdx].left;
      if (!remSec || !remSec.heading) continue;
      const sameHeading = headingMatchKey(remSec, ignoreFormatting) === headingMatchKey(addSec, ignoreFormatting);
      const sim = computeTextSimilarity(remSec.plainText, addSec.plainText);
      const score = sameHeading ? 1 : sim;
      if ((sameHeading || sim >= 0.6) && score > bestScore) {
        bestScore = score;
        bestRemIdx = remIdx;
      }
    }
    if (bestRemIdx >= 0) {
      consumedRemoved.add(bestRemIdx);
      const remSec = rawSections[bestRemIdx].left!;
      // 見出しのない冒頭（フロントマター等）を除いた見出し順で元位置を示す
      const headingOrdinal = leftDoc.sections
        .slice(0, remSec.index)
        .filter(s => Boolean(s.heading)).length;
      rawSections[addIdx] = {
        status: 'moved',
        left: remSec,
        right: addSec,
        movedFromIndex: headingOrdinal
      };
    }
  }

  const sections: DiffSectionResult[] = [];
  let addedBlocks = 0;
  let removedBlocks = 0;
  let modifiedBlocks = 0;
  let changedSections = 0;

  for (let i = 0; i < rawSections.length; i++) {
    if (consumedRemoved.has(i)) continue;
    const entry = rawSections[i];
    const leftBlocks = entry.left ? sectionBlocksOf(entry.left) : [];
    const rightBlocks = entry.right ? sectionBlocksOf(entry.right) : [];
    const pairs = entry.status === 'equal'
      ? leftBlocks.map((b, idx) => ({ id: nextId(), status: 'equal' as const, left: b, right: rightBlocks[idx] ?? null }))
      : alignBlockLists(leftBlocks, rightBlocks, ignoreFormatting, nextId);

    let changeCount = 0;
    for (const p of pairs) {
      if (p.status === 'added') {
        addedBlocks++;
        changeCount++;
      } else if (p.status === 'removed') {
        removedBlocks++;
        changeCount++;
      } else if (p.status === 'modified') {
        modifiedBlocks++;
        changeCount++;
      }
    }
    if (entry.status === 'moved' && changeCount === 0) {
      // 内容同一の章移動も変更ありセクションとして数える
      changeCount = 1;
    }
    if (changeCount > 0 || entry.status !== 'equal') changedSections++;

    sections.push({
      id: `diff-sec-${sections.length}`,
      status: entry.status,
      ...(entry.movedFromIndex !== undefined ? { movedFromIndex: entry.movedFromIndex } : {}),
      leftHeading: entry.left ? entry.left.headingText : '',
      rightHeading: entry.right ? entry.right.headingText : '',
      headingDepth: entry.right?.headingDepth || entry.left?.headingDepth || 0,
      pairs,
      changeCount
    });
  }

  const totalChanges = addedBlocks + removedBlocks + modifiedBlocks;
  const rawDiffers = normalizeLineEndings(leftMarkdown) !== normalizeLineEndings(rightMarkdown);
  const formattingOnlyDiff = ignoreFormatting && totalChanges === 0 && rawDiffers;
  const hasSemanticDiff = totalChanges > 0;

  return {
    sections,
    summary: {
      totalSections: sections.length,
      changedSections,
      addedBlocks,
      removedBlocks,
      modifiedBlocks,
      totalChanges
    },
    formattingOnlyDiff,
    hasSemanticDiff
  };
}
