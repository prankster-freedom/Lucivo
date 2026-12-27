// 表の行・セル単位の差分比較（ARC-DIFF-002, FR-DIFF-004）。
import { computeTextSimilarity, diffSequence } from './myers';
import { normalizeProseText, type DiffTableData } from './parser';

export interface DiffCellResult {
  status: 'equal' | 'modified' | 'added' | 'removed';
  leftRaw: string;
  rightRaw: string;
  leftText: string;
  rightText: string;
}

export interface DiffTableRowResult {
  status: 'equal' | 'modified' | 'added' | 'removed';
  cells: DiffCellResult[];
}

export interface DiffTableResult {
  hasChange: boolean;
  headerRow: DiffTableRowResult;
  bodyRows: DiffTableRowResult[];
  changedCellCount: number;
  addedRowCount: number;
  removedRowCount: number;
}

function cellCompareKey(value: string, ignoreFormatting: boolean): string {
  return ignoreFormatting ? normalizeProseText(value) : value;
}

function padRow(row: readonly string[], width: number): string[] {
  const padded = row.slice(0, width);
  while (padded.length < width) padded.push('');
  return padded;
}

function rowCompareKey(row: readonly string[], ignoreFormatting: boolean): string {
  return JSON.stringify(row.map(c => cellCompareKey(c, ignoreFormatting)));
}

function buildRowComparison(
  leftRow: readonly string[],
  rightRow: readonly string[],
  width: number,
  ignoreFormatting: boolean
): { row: DiffTableRowResult; changedCells: number } {
  const l = padRow(leftRow, width);
  const r = padRow(rightRow, width);
  let changedCells = 0;
  const cells: DiffCellResult[] = [];
  for (let c = 0; c < width; c++) {
    const lk = cellCompareKey(l[c], ignoreFormatting);
    const rk = cellCompareKey(r[c], ignoreFormatting);
    const same = lk === rk;
    if (!same) changedCells++;
    cells.push({
      status: same ? 'equal' : 'modified',
      leftRaw: l[c],
      rightRaw: r[c],
      leftText: normalizeProseText(l[c]),
      rightText: normalizeProseText(r[c])
    });
  }
  return {
    row: { status: changedCells > 0 ? 'modified' : 'equal', cells },
    changedCells
  };
}

function singleSideRow(row: readonly string[], width: number, side: 'added' | 'removed'): DiffTableRowResult {
  const padded = padRow(row, width);
  return {
    status: side,
    cells: padded.map(val => ({
      status: side,
      leftRaw: side === 'removed' ? val : '',
      rightRaw: side === 'added' ? val : '',
      leftText: side === 'removed' ? normalizeProseText(val) : '',
      rightText: side === 'added' ? normalizeProseText(val) : ''
    }))
  };
}

function pairDeletedAndInsertedRows(
  deleted: string[][],
  inserted: string[][],
  width: number,
  ignoreFormatting: boolean
): { bodyRows: DiffTableRowResult[]; changedCells: number; addedRows: number; removedRows: number } {
  const usedInsert = new Set<number>();
  const bodyRows: DiffTableRowResult[] = [];
  let changedCells = 0;
  let removedRows = 0;

  for (const dRow of deleted) {
    const dKeyCol = cellCompareKey(dRow[0] || '', ignoreFormatting);
    const dAll = dRow.map(c => cellCompareKey(c, ignoreFormatting)).join(' ');
    let bestIdx = -1;
    let bestScore = -1;

    for (let j = 0; j < inserted.length; j++) {
      if (usedInsert.has(j)) continue;
      const iRow = inserted[j];
      const iKeyCol = cellCompareKey(iRow[0] || '', ignoreFormatting);
      const iAll = iRow.map(c => cellCompareKey(c, ignoreFormatting)).join(' ');
      let score = computeTextSimilarity(dAll, iAll);
      if (dKeyCol !== '' && dKeyCol === iKeyCol) {
        score = Math.max(score, 0.8);
      }
      if (score >= 0.35 && score > bestScore) {
        bestScore = score;
        bestIdx = j;
      }
    }

    if (bestIdx >= 0) {
      usedInsert.add(bestIdx);
      const paired = buildRowComparison(dRow, inserted[bestIdx], width, ignoreFormatting);
      bodyRows.push(paired.row);
      changedCells += paired.changedCells;
    } else {
      bodyRows.push(singleSideRow(dRow, width, 'removed'));
      removedRows++;
    }
  }

  let addedRows = 0;
  for (let j = 0; j < inserted.length; j++) {
    if (usedInsert.has(j)) continue;
    bodyRows.push(singleSideRow(inserted[j], width, 'added'));
    addedRows++;
  }

  return { bodyRows, changedCells, addedRows, removedRows };
}

/**
 * 2 つの表構造を行・セル単位で比較する。
 */
export function computeTableDiff(
  left: DiffTableData,
  right: DiffTableData,
  ignoreFormatting = true
): DiffTableResult {
  const maxWidth = Math.max(
    left.headers.length,
    right.headers.length,
    ...left.rows.map(r => r.length),
    ...right.rows.map(r => r.length),
    0
  );

  const headerCmp = buildRowComparison(left.headers, right.headers, maxWidth, ignoreFormatting);
  const leftKeys = left.rows.map(r => rowCompareKey(r, ignoreFormatting));
  const rightKeys = right.rows.map(r => rowCompareKey(r, ignoreFormatting));
  const ops = diffSequence(leftKeys, rightKeys, (a, b) => a === b, s => s);

  const bodyRows: DiffTableRowResult[] = [];
  let changedCellCount = headerCmp.changedCells;
  let addedRowCount = 0;
  let removedRowCount = 0;

  let pendingDel: string[][] = [];
  let pendingIns: string[][] = [];

  const flushPending = (): void => {
    if (pendingDel.length === 0 && pendingIns.length === 0) return;
    if (pendingDel.length === 0) {
      for (const r of pendingIns) {
        bodyRows.push(singleSideRow(r, maxWidth, 'added'));
        addedRowCount++;
      }
    } else if (pendingIns.length === 0) {
      for (const r of pendingDel) {
        bodyRows.push(singleSideRow(r, maxWidth, 'removed'));
        removedRowCount++;
      }
    } else {
      const paired = pairDeletedAndInsertedRows(pendingDel, pendingIns, maxWidth, ignoreFormatting);
      bodyRows.push(...paired.bodyRows);
      changedCellCount += paired.changedCells;
      addedRowCount += paired.addedRows;
      removedRowCount += paired.removedRows;
    }
    pendingDel = [];
    pendingIns = [];
  };

  for (const op of ops) {
    if (op.kind === 'equal' && op.leftIndex !== undefined && op.rightIndex !== undefined) {
      flushPending();
      const lRow = padRow(left.rows[op.leftIndex], maxWidth);
      const rRow = padRow(right.rows[op.rightIndex], maxWidth);
      bodyRows.push({
        status: 'equal',
        cells: lRow.map((lv, idx) => ({
          status: 'equal',
          leftRaw: lv,
          rightRaw: rRow[idx],
          leftText: normalizeProseText(lv),
          rightText: normalizeProseText(rRow[idx])
        }))
      });
    } else if (op.kind === 'delete' && op.leftIndex !== undefined) {
      pendingDel.push(left.rows[op.leftIndex]);
    } else if (op.kind === 'insert' && op.rightIndex !== undefined) {
      pendingIns.push(right.rows[op.rightIndex]);
    }
  }
  flushPending();

  const hasChange = changedCellCount > 0 || addedRowCount > 0 || removedRowCount > 0;
  return {
    hasChange,
    headerRow: headerCmp.row,
    bodyRows,
    changedCellCount,
    addedRowCount,
    removedRowCount
  };
}
