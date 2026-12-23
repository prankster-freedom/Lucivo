// PDF 変換ページ範囲のパース・解決ヘルパー（純粋 TypeScript・外部依存なし）

import type { ConvertOptions } from './types';

export type PageRangeParseError = 'invalid_syntax' | 'reversed_range' | 'out_of_range';

export type PageRangeParseResult =
  | { ok: true; pages: number[] | null }
  | { ok: false; error: PageRangeParseError };

function normalizePageRangeText(raw: string): string {
  return raw
    .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[，、]/g, ',')
    .replace(/[－–—〜~]/g, '-')
    .trim();
}

/**
 * ページ範囲文字列（例: "1-3, 5, 8-10"）を 1 始まりの昇順・重複なし整数配列へパースする。
 * 空文字は null（全ページ）を返す。
 */
export function parsePageRangeInput(input: string, totalPages?: number): PageRangeParseResult {
  const normalized = normalizePageRangeText(input || '');
  if (!normalized) {
    return { ok: true, pages: null };
  }

  const pageSet = new Set<number>();
  const tokens = normalized.split(',');

  for (const rawToken of tokens) {
    const token = rawToken.trim();
    if (!token) {
      return { ok: false, error: 'invalid_syntax' };
    }

    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < 1) {
        return { ok: false, error: 'invalid_syntax' };
      }
      if (start > end) {
        return { ok: false, error: 'reversed_range' };
      }
      const clampedEnd = typeof totalPages === 'number' && totalPages >= 0 ? Math.min(end, totalPages) : end;
      if (typeof totalPages === 'number' && totalPages >= 0 && start > totalPages) {
        continue;
      }
      for (let p = start; p <= clampedEnd; p += 1) {
        pageSet.add(p);
      }
      continue;
    }

    const singleMatch = /^(\d+)$/.exec(token);
    if (singleMatch) {
      const page = Number(singleMatch[1]);
      if (!Number.isSafeInteger(page) || page < 1) {
        return { ok: false, error: 'invalid_syntax' };
      }
      if (typeof totalPages === 'number' && totalPages >= 0 && page > totalPages) {
        continue;
      }
      pageSet.add(page);
      continue;
    }

    return { ok: false, error: 'invalid_syntax' };
  }

  const pages = Array.from(pageSet).sort((a, b) => a - b);
  if (pages.length === 0) {
    return { ok: false, error: 'out_of_range' };
  }
  return { ok: true, pages };
}

/**
 * ConvertOptions の pages / pageRange から実際に変換する 1 始まりのページ番号一覧を決定する。
 */
export function resolveTargetPages(
  totalDocPages: number,
  options: Pick<ConvertOptions, 'pages' | 'pageRange'>
): number[] {
  if (Array.isArray(options.pages)) {
    const valid = new Set<number>();
    for (const p of options.pages) {
      if (Number.isInteger(p) && p >= 1 && p <= totalDocPages) {
        valid.add(p);
      }
    }
    return Array.from(valid).sort((a, b) => a - b);
  }

  const startPage = Math.max(1, options.pageRange?.start ?? 1);
  const endPage = Math.min(totalDocPages, options.pageRange?.end ?? totalDocPages);
  const result: number[] = [];
  for (let p = startPage; p <= endPage; p += 1) {
    result.push(p);
  }
  return result;
}
