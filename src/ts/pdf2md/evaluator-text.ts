// Stage 2 補助: テキスト品質計測・見出し/リスト/目次分類・行クラスタリング（DD-PDF2MD-030）

import { mergeBBoxes } from './geometry';
import type { BBox, BlockEvaluation, RawTextLine } from './types';
import { safePositiveDiv } from '../utils/safe-math';

export const BULLET_PREFIX_RE = /^(?:[•●▪▫◦‣⁃・]|[-*+]\s+)\s*/u;
export const ORDERED_PREFIX_RE = /^(?:([0-9０-９]{1,3})[.)．）]|[（(]([0-9０-９]{1,3})[)）])\s+/u;
export const CHAPTER_PREFIX_RE =
  /^(?:(?:CHAPTER|PART|APPENDIX)\s+[0-9A-Za-z]+(?:[\s:：.-]|$)|第\s*[0-9０-９一二三四五六七八九十百]+\s*[章部編](?:[\s:：.-]|$))/iu;
export const SECTION_NUM_RE = /^(?:第\s*[0-9０-９]+\s*[章節項条]|[0-9０-９]+(?:\.[0-9０-９]+)+\.?\s+)/u;
export const MULTI_LEVEL_NUM_RE = /^([0-9０-９]+(?:\.[0-9０-９]+)+)\.?\s+/u;
export const ANY_LEVEL_NUM_RE = /^([0-9０-９]+(?:\.[0-9０-９]+)*)\.?\s+/u;
export const TOC_LEADER_RE =
  /^(.*?)\s*(?:(?:\.\s*){3,}|_{3,}|…{2,}|・{3,}|─{3,}|―{3,})\s*([A-Za-z]?\s*-?\s*\d{1,5}|(?=[ivxlc])c{0,3}(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3}))\s*$/iu;
export const TOC_SHORT_LEADER_TAIL_RE =
  /^(.*?)(?:\s*[.・…]{1,2}\s*|\s+|(?<=[)）]))(\d{1,5})\s*$/u;
export const TOC_PAGE_NUM_ONLY_RE =
  /^(?:[A-Za-z]?\s*-?\s*\d{1,5}|(?=[ivxlc])c{0,3}(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3}))$/iu;
export const TOC_ENTRY_START_RE =
  /^(?:(?:CHAPTER|PART|SECTION|APPENDIX)\s+[0-9A-Za-z]+(?:[\s:：.-]|$)|第\s*[0-9０-９一二三四五六七八九十百]+\s*[章節部編]|[0-9０-９]+(?:\.[0-9０-９]+)*\.?\s+)/iu;
export const CJK_CHAR_RE =
  /[\u3000-\u303f\u3040-\u309f\u30a0-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff01-\uff60]/u;

export const HEADER_BAND_RATIO = 0.095;
export const HEADER_EXTENDED_BAND_RATIO = 0.11;
export const FOOTER_BAND_RATIO = 0.91;
export const DECORATIVE_ONLY_LINE_RE = /^[_\-─―=.\s]+$/u;

export interface CandidateTextCluster {
  lines: RawTextLine[];
  bbox: BBox;
  isTocEntry?: boolean;
  tocTitle?: string;
  tocPageNum?: string;
  tocComplete?: boolean;
}

export interface ClusterLineMetrics {
  lineTexts: string[];
  joined: string;
  multiColumnRowCount: number;
  totalColumnGaps: number;
}

export function toHalfWidthDigits(text: string): string {
  return text.replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

export function parseOrderedListPrefix(text: string): { num: number; stripped: string } | null {
  const match = text.match(ORDERED_PREFIX_RE);
  if (!match) return null;
  const rawNum = match[1] || match[2];
  if (!rawNum) return null;
  const num = Number.parseInt(toHalfWidthDigits(rawNum), 10);
  if (!Number.isFinite(num) || num <= 0) return null;
  return { num, stripped: text.slice(match[0].length).trim() };
}

export function joinTwoLineTexts(prev: string, next: string): string {
  const left = prev.trimEnd();
  const right = next.trimStart();
  if (!left) return right;
  if (!right) return left;
  const lastChar = left[left.length - 1];
  const firstChar = right[0];
  if (CJK_CHAR_RE.test(lastChar) && CJK_CHAR_RE.test(firstChar)) {
    return `${left}${right}`;
  }
  return `${left} ${right}`;
}

export function joinLinesNaturally(lines: string[]): string {
  const out: string[] = [];
  let lastChar = '';
  for (const raw of lines) {
    const part = raw.replace(/\s+/g, ' ').trim();
    if (!part) continue;
    if (lastChar) {
      if (!(CJK_CHAR_RE.test(lastChar) && CJK_CHAR_RE.test(part[0]))) {
        out.push(' ');
      }
    }
    out.push(part);
    lastChar = part[part.length - 1];
  }
  return out.join('');
}

export function getTocNumberDepth(text: string): 'chapter' | number | null {
  const trimmed = text.trim();
  if (CHAPTER_PREFIX_RE.test(trimmed)) return 'chapter';
  const numMatch = trimmed.match(ANY_LEVEL_NUM_RE);
  if (!numMatch) return null;
  const segments = toHalfWidthDigits(numMatch[1]).split('.');
  return segments.length;
}

/**
 * 文字列内の文字化け兆候（U+FFFD、制御文字、私用領域 PUA、未定義コード）の比率を算出する。
 */
export function computeGarbledRatio(text: string): number {
  let total = 0;
  let garbled = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    if (cp === 0x20 || cp === 0x09 || cp === 0x0a || cp === 0x0d || cp === 0x3000) continue;
    total += 1;
    const isControl = (cp >= 0x00 && cp <= 0x1f) || (cp >= 0x7f && cp <= 0x9f);
    const isReplacement = cp === 0xfffd || cp === 0xfffe || cp === 0xffff;
    const isPua =
      (cp >= 0xe000 && cp <= 0xf8ff) ||
      (cp >= 0xf0000 && cp <= 0xffffd) ||
      (cp >= 0x100000 && cp <= 0x10fffd);
    if (isControl || isReplacement || isPua) {
      garbled += 1;
    }
  }
  if (total === 0) return 0;
  // safe-div: total は直前で total === 0 を除外済みの正整数
  return Math.round((garbled / total) * 1000) / 1000;
}

/**
 * 複雑な数式・化学式・特殊数学記号の密度を算出する。
 */
export function computeMathSymbolRatio(text: string): { ratio: number; operatorCount: number } {
  let total = 0;
  let mathChars = 0;
  let operatorCount = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp === undefined || cp <= 0x20 || cp === 0x3000) continue;
    total += 1;
    const isMathBlock =
      (cp >= 0x2200 && cp <= 0x22ff) || // 数学記号 ∀∂∃∑∫√∞≠≤≥
      (cp >= 0x2a00 && cp <= 0x2aff) || // 補助数学記号
      (cp >= 0x27c0 && cp <= 0x27ef) ||
      (cp >= 0x2980 && cp <= 0x29ff) ||
      (cp >= 0x1d400 && cp <= 0x1d7ff); // 数学用英数字記号
    const isGreekOrSubSup =
      (cp >= 0x0370 && cp <= 0x03ff) ||
      (cp >= 0x2070 && cp <= 0x209f);
    if (isMathBlock) {
      mathChars += 1;
      operatorCount += 1;
    } else if (isGreekOrSubSup) {
      mathChars += 1;
    }
  }
  if (total === 0) return { ratio: 0, operatorCount: 0 };
  return {
    // safe-div: total は直前で total === 0 を除外済みの正整数
    ratio: Math.round((mathChars / total) * 1000) / 1000,
    operatorCount,
  };
}

export function sortTextLines(lines: RawTextLine[]): RawTextLine[] {
  return [...lines].sort((a, b) => {
    const ay = a.bbox[1];
    const by = b.bbox[1];
    const tol = Math.max(2, Math.min(a.fontSize, b.fontSize) * 0.45);
    if (Math.abs(ay - by) <= tol) {
      return a.bbox[0] - b.bbox[0];
    }
    return ay - by;
  });
}

export function getPageVerticalBand(bbox: BBox, pageHeight: number): 'header' | 'body' | 'footer' {
  if (bbox[3] <= pageHeight * HEADER_BAND_RATIO) return 'header';
  if (bbox[1] >= pageHeight * FOOTER_BAND_RATIO) return 'footer';
  return 'body';
}

export function isTocPageLines(lines: RawTextLine[], pageHeight: number): boolean {
  const bodyLines = lines.filter(l => {
    const t = l.text.trim();
    return t.length > 0 && getPageVerticalBand(l.bbox, pageHeight) === 'body';
  });
  if (bodyLines.length < 2) return false;
  let leaderCount = 0;
  for (const ln of bodyLines) {
    if (TOC_LEADER_RE.test(ln.text.trim())) {
      leaderCount += 1;
    }
  }
  // safe-div: bodyLines.length は直前で >= 2 を検証済み
  return leaderCount >= 3 || (leaderCount >= 2 && leaderCount / bodyLines.length >= 0.35);
}

export function clusterTocPageLines(
  lines: RawTextLine[],
  pageWidth: number,
  pageHeight: number,
  baseFontSize: number
): CandidateTextCluster[] {
  const nonEmpty = lines.filter(l => l.text.trim().length > 0);
  const sorted = sortTextLines(nonEmpty);
  const clusters: CandidateTextCluster[] = [];

  for (const line of sorted) {
    const trimmed = line.text.trim();
    const leaderMatch = trimmed.match(TOC_LEADER_RE);
    const band = getPageVerticalBand(line.bbox, pageHeight);

    // ヘッダー・フッター帯は独立クラスタに保ち、目次行と混ぜない
    // ただし明確な目次リーダー行や下端の目次項目開始行（次ページへ折り返す行）は目次として扱う
    if (
      (band === 'header' && !leaderMatch) ||
      (band === 'footer' && !leaderMatch && !TOC_ENTRY_START_RE.test(trimmed))
    ) {
      clusters.push({ lines: [line], bbox: [...line.bbox] });
      continue;
    }

    // 負論理オーバーバーや罫線相当の記号のみ行（"_______" 等）は目次項目にしない
    if (!leaderMatch && DECORATIVE_ONLY_LINE_RE.test(trimmed)) {
      continue;
    }

    // ページ先頭付近の大フォント見出し（「目次」「Table of Contents」等）は通常見出しとして扱う
    if (
      !leaderMatch &&
      line.bbox[1] <= pageHeight * 0.25 &&
      line.fontSize >= Math.max(14, baseFontSize * 1.3) &&
      trimmed.length <= 40 &&
      !TOC_ENTRY_START_RE.test(trimmed)
    ) {
      clusters.push({ lines: [line], bbox: [...line.bbox] });
      continue;
    }

    // 長いタイトルでリーダーが 0〜2 文字しか入らなかった右端到達行もページ番号付き目次行として認識する
    const shortTailMatch =
      !leaderMatch && line.bbox[2] >= pageWidth * 0.78 && trimmed.length >= 20
        ? trimmed.match(TOC_SHORT_LEADER_TAIL_RE)
        : null;
    const effectiveMatch = leaderMatch || shortTailMatch;

    const prev = clusters[clusters.length - 1];
    const canContinuePrev = Boolean(prev && prev.isTocEntry && !prev.tocComplete);

    if (canContinuePrev && prev) {
      const lastLine = prev.lines[prev.lines.length - 1];
      const avgFont = (line.fontSize + lastLine.fontSize) / 2;
      const verticalGap = line.bbox[1] - lastLine.bbox[3];

      if (effectiveMatch) {
        const titlePart = effectiveMatch[1].trim();
        const pageNum = effectiveMatch[2].trim();
        if (!titlePart || !TOC_ENTRY_START_RE.test(titlePart)) {
          prev.lines.push(line);
          prev.bbox = mergeBBoxes(prev.bbox, line.bbox);
          if (titlePart) {
            prev.tocTitle = joinTwoLineTexts(prev.tocTitle || '', titlePart);
          }
          prev.tocPageNum = pageNum;
          prev.tocComplete = true;
          continue;
        }
      } else if (TOC_PAGE_NUM_ONLY_RE.test(trimmed) && verticalGap <= avgFont * 1.8) {
        prev.lines.push(line);
        prev.bbox = mergeBBoxes(prev.bbox, line.bbox);
        prev.tocPageNum = trimmed;
        prev.tocComplete = true;
        continue;
      } else if (
        !TOC_ENTRY_START_RE.test(trimmed) &&
        verticalGap >= -avgFont * 0.4 &&
        verticalGap <= avgFont * 1.3
      ) {
        prev.lines.push(line);
        prev.bbox = mergeBBoxes(prev.bbox, line.bbox);
        prev.tocTitle = joinTwoLineTexts(prev.tocTitle || '', trimmed);
        continue;
      }
    }

    // リーダーのみ行（"..... 120"）が直前の未完以外の直後に来た場合も、直前 TOC にページ番号が無ければ結合
    if (leaderMatch && !leaderMatch[1].trim() && prev && prev.isTocEntry && !prev.tocPageNum) {
      prev.lines.push(line);
      prev.bbox = mergeBBoxes(prev.bbox, line.bbox);
      prev.tocPageNum = leaderMatch[2].trim();
      prev.tocComplete = true;
      continue;
    }

    if (effectiveMatch) {
      clusters.push({
        lines: [line],
        bbox: [...line.bbox],
        isTocEntry: true,
        tocTitle: effectiveMatch[1].trim(),
        tocPageNum: effectiveMatch[2].trim(),
        tocComplete: true,
      });
    } else {
      clusters.push({
        lines: [line],
        bbox: [...line.bbox],
        isTocEntry: true,
        tocTitle: trimmed,
        tocPageNum: '',
        tocComplete: false,
      });
    }
  }

  return clusters;
}

export function clusterTextLines(lines: RawTextLine[], pageHeight: number): CandidateTextCluster[] {
  const nonEmpty = lines.filter(l => l.text.trim().length > 0);
  const sorted = sortTextLines(nonEmpty);
  const clusters: CandidateTextCluster[] = [];

  for (const line of sorted) {
    const trimmed = line.text.trim();
    const startsNewList = BULLET_PREFIX_RE.test(trimmed) || ORDERED_PREFIX_RE.test(trimmed);
    const startsNewSection = CHAPTER_PREFIX_RE.test(trimmed) || SECTION_NUM_RE.test(trimmed);
    const prev = clusters[clusters.length - 1];

    if (!prev) {
      clusters.push({ lines: [line], bbox: [...line.bbox] });
      continue;
    }

    const lastLine = prev.lines[prev.lines.length - 1];
    const firstLine = prev.lines[0];
    const prevBand = getPageVerticalBand(lastLine.bbox, pageHeight);
    const currBand = getPageVerticalBand(line.bbox, pageHeight);
    if (prevBand !== currBand) {
      clusters.push({ lines: [line], bbox: [...line.bbox] });
      continue;
    }

    const verticalGap = line.bbox[1] - lastLine.bbox[3];
    const avgFont = (line.fontSize + lastLine.fontSize) / 2;
    const fontRatio = safePositiveDiv(
      Math.max(line.fontSize, lastLine.fontSize),
      Math.max(1, Math.min(line.fontSize, lastLine.fontSize)),
      1
    );
    const sameRow = Math.abs(line.bbox[1] - lastLine.bbox[1]) <= Math.max(2, avgFont * 0.45);
    const closeVertically = verticalGap >= -avgFont * 0.4 && verticalGap <= avgFont * 0.95;
    const alignedHorizontally = Math.abs(line.bbox[0] - prev.bbox[0]) <= avgFont * 3.0;
    const prevIsList =
      BULLET_PREFIX_RE.test(firstLine.text.trim()) || ORDERED_PREFIX_RE.test(firstLine.text.trim());
    const prevIsSection =
      CHAPTER_PREFIX_RE.test(firstLine.text.trim()) || SECTION_NUM_RE.test(firstLine.text.trim());
    const isTableLikeContinuation =
      ((lastLine.columnGaps || 0) >= 1 || (line.columnGaps || 0) >= 1 || sameRow) &&
      verticalGap <= avgFont * 1.4 &&
      !startsNewList &&
      !startsNewSection;

    // 複数行に折り返された箇条書き／番号付きリストの継続行を親リスト項目へ結合する
    const isListContinuation =
      prevIsList &&
      !startsNewList &&
      !startsNewSection &&
      fontRatio <= 1.12 &&
      avgFont < 15 &&
      closeVertically &&
      line.bbox[0] >= firstLine.bbox[0] - avgFont * 1.8 &&
      line.bbox[0] <= firstLine.bbox[0] + avgFont * 4.5;

    if (isTableLikeContinuation || isListContinuation) {
      prev.lines.push(line);
      prev.bbox = mergeBBoxes(prev.bbox, line.bbox);
    } else if (
      !startsNewList &&
      !startsNewSection &&
      !prevIsList &&
      !prevIsSection &&
      fontRatio <= 1.12 &&
      avgFont < 15 &&
      closeVertically &&
      alignedHorizontally
    ) {
      prev.lines.push(line);
      prev.bbox = mergeBBoxes(prev.bbox, line.bbox);
    } else {
      clusters.push({ lines: [line], bbox: [...line.bbox] });
    }
  }
  return clusters;
}

export function assembleClusterLineMetrics(lines: RawTextLine[]): ClusterLineMetrics {
  // 同一行の水平連結（微妙な分割アイテムを空白で繋ぐ）と改行連結
  const lineTexts: string[] = [];
  let currentY: number | null = null;
  let currentRowParts: string[] = [];
  let currentRowHasExplicitGap = false;
  let multiColumnRowCount = 0;
  let totalColumnGaps = 0;

  const flushRow = (): void => {
    if (currentRowParts.length === 0) return;
    if (currentRowParts.length >= 2 || currentRowHasExplicitGap) {
      multiColumnRowCount += 1;
    }
    lineTexts.push(currentRowParts.join(' '));
  };

  for (const ln of lines) {
    const explicitGaps = ln.columnGaps || 0;
    totalColumnGaps += explicitGaps;
    if (currentY !== null && Math.abs(ln.bbox[1] - currentY) <= Math.max(2, ln.fontSize * 0.45)) {
      currentRowParts.push(ln.text.trim());
      if (explicitGaps >= 1) currentRowHasExplicitGap = true;
      totalColumnGaps += 1;
    } else {
      flushRow();
      currentY = ln.bbox[1];
      currentRowParts = [ln.text.trim()];
      currentRowHasExplicitGap = explicitGaps >= 1;
    }
  }
  flushRow();

  return {
    lineTexts,
    joined: lineTexts.join('\n').trim(),
    multiColumnRowCount,
    totalColumnGaps,
  };
}

export function estimateBaseFontSize(lines: RawTextLine[]): number {
  const bodyLines = lines.filter(l => (l.fontSize || 10.5) <= 13.5);
  if (bodyLines.length === 0) return 10.5;
  const sizes: number[] = [];
  for (const l of bodyLines) {
    const weight = Math.max(1, Math.min(40, l.text.trim().length));
    for (let i = 0; i < weight; i += 1) {
      sizes.push(l.fontSize || 10.5);
    }
  }
  sizes.sort((a, b) => a - b);
  return sizes[Math.floor(sizes.length * 0.45)] || 10.5;
}

export function adjustHeadingLevelBySectionNumber(
  text: string,
  baseLevel: 1 | 2 | 3 | 4 | 5 | 6
): 1 | 2 | 3 | 4 | 5 | 6 {
  const multiMatch = text.match(MULTI_LEVEL_NUM_RE);
  if (!multiMatch) return baseLevel;
  const depth = toHalfWidthDigits(multiMatch[1]).split('.').length;
  const target = Math.min(6, Math.max(baseLevel, depth + 1));
  return target as 1 | 2 | 3 | 4 | 5 | 6;
}

export function classifyHeadingOrText(
  text: string,
  fontSize: number,
  baseFontSize: number,
  lineCount: number
): BlockEvaluation {
  const trimmed = text.trim();
  if (BULLET_PREFIX_RE.test(trimmed)) {
    return { extraction_mode: 'text', semantic_type: 'list_item', list_ordered: false };
  }
  const orderedPrefix = parseOrderedListPrefix(trimmed);
  if (orderedPrefix && fontSize < baseFontSize * 1.25) {
    return {
      extraction_mode: 'text',
      semantic_type: 'list_item',
      list_ordered: true,
      list_start: orderedPrefix.num,
    };
  }
  if (lineCount <= 3 && trimmed.length <= 120) {
    if (fontSize >= Math.max(17.5, baseFontSize * 1.55)) {
      return {
        extraction_mode: 'text',
        semantic_type: 'heading',
        heading_level: adjustHeadingLevelBySectionNumber(trimmed, 1),
      };
    }
    if (CHAPTER_PREFIX_RE.test(trimmed) && lineCount <= 2 && fontSize >= baseFontSize * 1.15) {
      return { extraction_mode: 'text', semantic_type: 'heading', heading_level: 1 };
    }
    if (fontSize >= Math.max(13.8, baseFontSize * 1.26)) {
      return {
        extraction_mode: 'text',
        semantic_type: 'heading',
        heading_level: adjustHeadingLevelBySectionNumber(trimmed, 2),
      };
    }
    if (fontSize >= baseFontSize * 1.13 && SECTION_NUM_RE.test(trimmed)) {
      return {
        extraction_mode: 'text',
        semantic_type: 'heading',
        heading_level: adjustHeadingLevelBySectionNumber(trimmed, 3),
      };
    }
  }
  return { extraction_mode: 'text', semantic_type: 'paragraph' };
}

export function normalizeExtractedContent(lineTexts: string[], evaluation: BlockEvaluation): string {
  const collapsed = joinLinesNaturally(lineTexts);
  if (evaluation.extraction_mode !== 'text') return collapsed;
  if (evaluation.semantic_type === 'list_item') {
    if (evaluation.list_ordered) {
      const parsed = parseOrderedListPrefix(collapsed);
      return parsed ? parsed.stripped : collapsed.replace(ORDERED_PREFIX_RE, '').trim();
    }
    return collapsed.replace(BULLET_PREFIX_RE, '').trim();
  }
  return collapsed;
}
