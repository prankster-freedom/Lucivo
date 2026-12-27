// Stage 2 補助: ページ横断後処理（反復ヘッダー/フッター除去・目次階層統一、DD-PDF2MD-030）

import {
  FOOTER_BAND_RATIO,
  HEADER_BAND_RATIO,
  HEADER_EXTENDED_BAND_RATIO,
  TOC_ENTRY_START_RE,
  getTocNumberDepth,
  joinTwoLineTexts,
  toHalfWidthDigits,
} from './evaluator-text';
import type { PageIr } from './types';
import { safePositiveDiv, toPositiveNumber } from '../utils/safe-math';

// 前付けローマ数字ページ番号（1〜399）の厳密パターン（mid/did/mix/dim/lid/civil/mild 等を誤置換しない）
const STRICT_ROMAN_PAGE_NUM_SRC = '(?=[ivxlc])c{0,3}(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})';
const FOOTER_ROMAN_PAGE_RE = new RegExp(`(?:^|\\s)${STRICT_ROMAN_PAGE_NUM_SRC}(?=\\s|$)`, 'gi');
const HEADER_TRAILING_ROMAN_RE = new RegExp(`\\s${STRICT_ROMAN_PAGE_NUM_SRC}$`, 'i');

export function normalizeHeaderFooterKey(text: string, band: 'header' | 'footer'): string {
  let normalized = toHalfWidthDigits(text).replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
  if (band === 'footer') {
    // フッター末尾・単独のローマ数字ページ番号（i, ii, iii, iv, xl 等）を正規化
    normalized = normalized.replace(FOOTER_ROMAN_PAGE_RE, match =>
      match.startsWith(' ') ? ' #' : '#'
    );
  } else {
    normalized = normalized.replace(HEADER_TRAILING_ROMAN_RE, ' #');
  }
  return normalized.replace(/\s+/g, ' ').trim();
}

/**
 * 複数ページに反復出現するランニングヘッダー／フッターをページ横断で検出し除去する。
 */
export function removeRepeatedHeadersFooters(pages: PageIr[]): void {
  if (pages.length < 2) return;

  interface CandidateRef {
    pageIdx: number;
    blockIdx: number;
    band: 'header' | 'footer';
    y1Ratio: number;
    groupKey: string;
    slotKey: string;
    fontSize: number;
  }

  const candidates: CandidateRef[] = [];
  const groupPages = new Map<string, Set<number>>();
  const groupStrictHeader = new Map<string, boolean>();

  for (let pIdx = 0; pIdx < pages.length; pIdx += 1) {
    const pageIr = pages[pIdx];
    const pageH = toPositiveNumber(pageIr.page_size.height, 842);

    for (let bIdx = 0; bIdx < pageIr.blocks.length; bIdx += 1) {
      const block = pageIr.blocks[bIdx];
      if (block.evaluation.extraction_mode !== 'text') continue;
      if (block.evaluation.semantic_type === 'toc_item') continue;
      const content = (block.content || '').trim();
      if (!content || content.length > 120) continue;
      if ((block.parser_meta.line_count ?? 1) > 2) continue;

      const y0Ratio = safePositiveDiv(block.bbox[1], pageH, 0);
      const y1Ratio = safePositiveDiv(block.bbox[3], pageH, 0);
      let band: 'header' | 'footer' | null = null;
      if (y1Ratio <= HEADER_BAND_RATIO || (y0Ratio <= 0.08 && y1Ratio <= HEADER_EXTENDED_BAND_RATIO)) {
        band = 'header';
      } else if (y0Ratio >= FOOTER_BAND_RATIO) {
        band = 'footer';
      }
      if (!band) continue;

      const normKey = normalizeHeaderFooterKey(content, band);
      if (!normKey) continue;
      const yBucket = Math.round(y0Ratio * 40);
      const groupKey = `${band}:${yBucket}:${normKey}`;
      const fontSize = block.parser_meta.font_size ?? 10;
      const slotKey = `${band}:${Math.round(block.bbox[0] / 8)}:${Math.round(block.bbox[1] / 6)}:${Math.round(fontSize)}`;

      candidates.push({
        pageIdx: pIdx,
        blockIdx: bIdx,
        band,
        y1Ratio,
        groupKey,
        slotKey,
        fontSize,
      });

      let set = groupPages.get(groupKey);
      if (!set) {
        set = new Set<number>();
        groupPages.set(groupKey, set);
      }
      set.add(pIdx);
      if (band === 'header' && y1Ratio <= HEADER_BAND_RATIO) {
        groupStrictHeader.set(groupKey, true);
      }
    }
  }

  const repeatedGroupKeys = new Set<string>();
  for (const [groupKey, pageSet] of groupPages.entries()) {
    const sortedPages = Array.from(pageSet).sort((a, b) => a - b);
    const uniqueCount = sortedPages.length;
    if (uniqueCount < 2) continue;

    if (groupKey.startsWith('footer:')) {
      repeatedGroupKeys.add(groupKey);
      continue;
    }

    // ヘッダー帯は隣接・交互ページでの反復、または高頻度出現のみ除去し、各章冒頭の本文見出しを守る
    let adjacentPairs = 0;
    for (let i = 1; i < sortedPages.length; i += 1) {
      if (sortedPages[i] - sortedPages[i - 1] <= 2) {
        adjacentPairs += 1;
      }
    }
    const isStrict = Boolean(groupStrictHeader.get(groupKey));
    if (
      (adjacentPairs >= 1 && (isStrict || uniqueCount >= 3)) ||
      (uniqueCount >= 3 && safePositiveDiv(uniqueCount, pages.length, 0) >= 0.35)
    ) {
      repeatedGroupKeys.add(groupKey);
    }
  }

  // 反復確定した柱から「章柱・節柱スロット」を学習し、1 ページだけの節の柱も統一除去する
  const slotConfirmedPages = new Map<string, Set<number>>();
  for (const c of candidates) {
    if (!repeatedGroupKeys.has(c.groupKey)) continue;
    if (c.band !== 'header' || c.y1Ratio > HEADER_BAND_RATIO || c.fontSize > 12.5) continue;
    let set = slotConfirmedPages.get(c.slotKey);
    if (!set) {
      set = new Set<number>();
      slotConfirmedPages.set(c.slotKey, set);
    }
    set.add(c.pageIdx);
  }
  const confirmedHeaderSlots = new Set<string>();
  for (const [slotKey, pageSet] of slotConfirmedPages.entries()) {
    if (pageSet.size >= 3 && safePositiveDiv(pageSet.size, pages.length, 0) >= 0.2) {
      confirmedHeaderSlots.add(slotKey);
    }
  }

  const removeByPage = new Map<number, Set<number>>();
  for (const c of candidates) {
    const shouldRemove =
      repeatedGroupKeys.has(c.groupKey) ||
      (c.band === 'header' &&
        c.y1Ratio <= HEADER_BAND_RATIO &&
        c.fontSize <= 12.5 &&
        confirmedHeaderSlots.has(c.slotKey));
    if (!shouldRemove) continue;
    let set = removeByPage.get(c.pageIdx);
    if (!set) {
      set = new Set<number>();
      removeByPage.set(c.pageIdx, set);
    }
    set.add(c.blockIdx);
  }

  for (const [pIdx, removeIndices] of removeByPage.entries()) {
    const pageIr = pages[pIdx];
    pageIr.blocks = pageIr.blocks.filter((_, idx) => !removeIndices.has(idx));
  }
}

/**
 * 複数ページにまたがる目次（toc_item）の階層統一とページ跨ぎ折り返しの結合を行う。
 */
export function harmonizeTocPages(pages: PageIr[]): void {
  // 1. ページをまたいだ目次項目の折り返し（前ページ末尾がページ番号なし＋次ページ先頭が継続行）を結合
  for (let i = 0; i + 1 < pages.length; i += 1) {
    const currBlocks = pages[i].blocks;
    const nextBlocks = pages[i + 1].blocks;
    if (currBlocks.length === 0 || nextBlocks.length === 0) continue;

    const lastBlock = currBlocks[currBlocks.length - 1];
    const firstNext = nextBlocks[0];
    if (
      lastBlock.evaluation.extraction_mode === 'text' &&
      lastBlock.evaluation.semantic_type === 'toc_item' &&
      firstNext.evaluation.extraction_mode === 'text' &&
      firstNext.evaluation.semantic_type === 'toc_item'
    ) {
      const prevContent = (lastBlock.content || '').trim();
      const nextContent = (firstNext.content || '').trim();
      const prevHasPageNum = /\s+\.\.\.\s+\S+$/.test(prevContent);
      if (!prevHasPageNum && nextContent && !TOC_ENTRY_START_RE.test(nextContent)) {
        lastBlock.content = joinTwoLineTexts(prevContent, nextContent);
        nextBlocks.shift();
      }
    }
  }

  // 2. 全目次ページ横断で CHAPTER トップレベルの有無を揃え、ページ間でインデントがずれないようにする
  let docHasChapterTop = false;
  for (const pageIr of pages) {
    for (const block of pageIr.blocks) {
      if (
        block.evaluation.extraction_mode === 'text' &&
        block.evaluation.semantic_type === 'toc_item' &&
        getTocNumberDepth(block.content || '') === 'chapter'
      ) {
        docHasChapterTop = true;
        break;
      }
    }
    if (docHasChapterTop) break;
  }

  for (const pageIr of pages) {
    for (const block of pageIr.blocks) {
      if (
        block.evaluation.extraction_mode !== 'text' ||
        block.evaluation.semantic_type !== 'toc_item'
      ) {
        continue;
      }
      const content = (block.content || '').trim();
      const depth = getTocNumberDepth(content);
      if (depth === 'chapter') {
        block.evaluation.indent_level = 0;
        block.evaluation.toc_emphasis = true;
      } else if (typeof depth === 'number') {
        if (docHasChapterTop) {
          block.evaluation.indent_level = Math.min(5, depth);
          delete block.evaluation.toc_emphasis;
        } else {
          block.evaluation.indent_level = Math.min(5, Math.max(0, depth - 1));
          if (depth === 1) {
            block.evaluation.toc_emphasis = true;
          } else {
            delete block.evaluation.toc_emphasis;
          }
        }
      }
    }
  }
}

/**
 * 全ページ分の PageIr 配列に対するドキュメント横断の後処理（反復ヘッダー／フッター除去・目次階層統一）。
 */
export function postProcessDocumentPages(pages: PageIr[]): void {
  removeRepeatedHeadersFooters(pages);
  harmonizeTocPages(pages);
}
