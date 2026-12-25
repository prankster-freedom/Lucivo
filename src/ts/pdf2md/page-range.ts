// PDF 変換ページ範囲のパース・解決ヘルパー（純粋 TypeScript・外部依存なし）

import type { ConvertOptions } from './types';

export type PageRangeParseError = 'invalid_syntax' | 'reversed_range' | 'out_of_range';

export type PageRangeParseResult =
  | { ok: true; pages: number[] | null }
  | { ok: false; error: PageRangeParseError };

function normalizePageRangeText(raw: string): string {
  return raw
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[，、]/g, ',')
    .replace(/[－–—〜~]/g, '-')
    .trim();
}

/**
 * PDF の /PageLabels 配列が物理ページ番号（1..N）と異なる独自のページ番号を持つかを判定する。
 */
export function hasDistinctPageLabels(
  pageLabels: readonly string[] | null | undefined,
  totalPages: number
): boolean {
  if (!Array.isArray(pageLabels) || pageLabels.length === 0 || totalPages <= 0) {
    return false;
  }
  const len = Math.min(pageLabels.length, totalPages);
  for (let i = 0; i < len; i += 1) {
    const label = String(pageLabels[i] ?? '').trim();
    if (label !== String(i + 1)) {
      return true;
    }
  }
  return false;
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

function findLabelPhysicalPage(
  normalizedLabels: readonly string[],
  target: string,
  fromIndex = 0
): number {
  const needle = target.toLowerCase();
  if (!needle) return -1;
  for (let i = Math.max(0, fromIndex); i < normalizedLabels.length; i += 1) {
    if (normalizedLabels[i] === needle) {
      return i + 1;
    }
  }
  return -1;
}

/**
 * PDF の /PageLabels（論理ページ番号）を基準にページ範囲文字列を 1 始まりの物理ページ配列へ解決する。
 * ローマ数字（i-x）や本文番号（1-100 → 物理 43-142 等）に対応する。空文字は null（全ページ）。
 */
export function parsePageRangeInputByLabels(
  input: string,
  pageLabels: readonly string[]
): PageRangeParseResult {
  const normalized = normalizePageRangeText(input || '');
  if (!normalized) {
    return { ok: true, pages: null };
  }

  const normalizedLabels = pageLabels.map(l => String(l ?? '').trim().toLowerCase());
  const pageSet = new Set<number>();
  const tokens = normalized.split(',');

  for (const rawToken of tokens) {
    const token = rawToken.trim();
    if (!token) {
      return { ok: false, error: 'invalid_syntax' };
    }

    // 1. ハイフンを含む単一ラベル（例: "A-1"）を含め、まず完全一致を確認
    const exactPage = findLabelPhysicalPage(normalizedLabels, token);
    if (exactPage >= 1) {
      pageSet.add(exactPage);
      continue;
    }

    // 2. 範囲指定（start - end）
    const rangeMatch = /^([^\s-]+)\s*-\s*([^\s-]+)$/.exec(token);
    if (rangeMatch) {
      const startLabel = rangeMatch[1];
      const endLabel = rangeMatch[2];
      const isBothNumeric = /^\d+$/.test(startLabel) && /^\d+$/.test(endLabel);
      if (isBothNumeric) {
        const sNum = Number(startLabel);
        const eNum = Number(endLabel);
        if (!Number.isSafeInteger(sNum) || !Number.isSafeInteger(eNum) || sNum < 1 || eNum < 1) {
          return { ok: false, error: 'invalid_syntax' };
        }
        if (sNum > eNum) {
          return { ok: false, error: 'reversed_range' };
        }
      }

      const startPhys = findLabelPhysicalPage(normalizedLabels, startLabel);
      let endPhys = startPhys >= 1
        ? findLabelPhysicalPage(normalizedLabels, endLabel, startPhys - 1)
        : findLabelPhysicalPage(normalizedLabels, endLabel);

      if (startPhys >= 1 && endPhys < 1) {
        // 先頭側に一致して逆順になっていないか確認
        const earlierEnd = findLabelPhysicalPage(normalizedLabels, endLabel);
        if (earlierEnd >= 1 && earlierEnd < startPhys) {
          return { ok: false, error: 'reversed_range' };
        }
        // 終了値が上限超過の純粋整数の場合は、startPhys 以降の最大数値ラベルまでクランプ
        if (/^\d+$/.test(endLabel)) {
          const endNum = Number(endLabel);
          let bestPhys = -1;
          for (let i = startPhys - 1; i < normalizedLabels.length; i += 1) {
            if (/^\d+$/.test(normalizedLabels[i]) && Number(normalizedLabels[i]) <= endNum) {
              bestPhys = i + 1;
            }
          }
          if (bestPhys >= startPhys) {
            endPhys = bestPhys;
          }
        }
      }

      if (startPhys >= 1 && endPhys >= 1) {
        if (startPhys > endPhys) {
          return { ok: false, error: 'reversed_range' };
        }
        for (let p = startPhys; p <= endPhys; p += 1) {
          pageSet.add(p);
        }
        continue;
      }

      // 構文自体は妥当だがラベルに存在しない場合
      if (/^[a-z0-9]+$/i.test(startLabel) && /^[a-z0-9]+$/i.test(endLabel)) {
        continue;
      }
      return { ok: false, error: 'invalid_syntax' };
    }

    // 3. 単一ラベル（存在しないが構文妥当な英数字）
    if (/^[a-z0-9]+$/i.test(token)) {
      if (/^\d+$/.test(token) && Number(token) < 1) {
        return { ok: false, error: 'invalid_syntax' };
      }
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
 * 昇順の物理ページ配列をコンパクトな範囲表現（例: "43-142"、"1, 3-5"）へ整形する。
 */
export function formatPhysicalPageSummary(pages: readonly number[]): string {
  if (!Array.isArray(pages) || pages.length === 0) return '';
  const sorted = Array.from(new Set(pages)).sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i += 1) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      parts.push(start === prev ? String(start) : `${start}-${prev}`);
      start = cur;
      prev = cur;
    }
  }
  parts.push(start === prev ? String(start) : `${start}-${prev}`);
  return parts.join(', ');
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
