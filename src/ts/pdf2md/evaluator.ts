// Stage 2: テキスト抽出確実性判定・ブロック分割・読み順決定ロジック（DD-PDF2MD-030）

import type {
  BBox,
  BlockEvaluation,
  ImageFormat,
  IrBlock,
  PageIr,
  ParserBlockMeta,
  RasterImageFormat,
  RawPageData,
  RawTextLine,
  RawVisualRegion,
} from './types';

export interface EvaluatorOptions {
  sourceName: string;
  defaultImageFormat: RasterImageFormat;
  enableSvgExtraction: boolean;
  /** 文字化け率の許容上限（超えた場合は garbled_text として画像化。既定 0.05） */
  maxGarbledRatio?: number;
  /** 数式・特殊記号比率の閾値（超えた場合は formula_or_symbol として画像化。既定 0.28） */
  maxMathSymbolRatio?: number;
}

const BULLET_PREFIX_RE = /^(?:[•●▪▫◦‣⁃・]|[-*+]\s+)\s*/u;
const ORDERED_PREFIX_RE = /^(?:([0-9０-９]{1,3})[.)．）]|[（(]([0-9０-９]{1,3})[)）])\s+/u;
const CHAPTER_PREFIX_RE =
  /^(?:(?:CHAPTER|PART|APPENDIX)\s+[0-9A-Za-z]+(?:[\s:：.-]|$)|第\s*[0-9０-９一二三四五六七八九十百]+\s*[章部編](?:[\s:：.-]|$))/iu;
const SECTION_NUM_RE = /^(?:第\s*[0-9０-９]+\s*[章節項条]|[0-9０-９]+(?:\.[0-9０-９]+)+\.?\s+)/u;
const MULTI_LEVEL_NUM_RE = /^([0-9０-９]+(?:\.[0-9０-９]+)+)\.?\s+/u;
const ANY_LEVEL_NUM_RE = /^([0-9０-９]+(?:\.[0-9０-９]+)*)\.?\s+/u;
const TOC_LEADER_RE =
  /^(.*?)\s*(?:(?:\.\s*){3,}|_{3,}|…{2,}|・{3,}|─{3,}|―{3,})\s*([A-Za-z]?\s*-?\s*\d{1,5}|[ivxlcdmIVXLCDM]{1,7})\s*$/u;
const TOC_SHORT_LEADER_TAIL_RE =
  /^(.*?)(?:\s*[.・…]{1,2}\s*|\s+|(?<=[)）]))(\d{1,5})\s*$/u;
const TOC_PAGE_NUM_ONLY_RE = /^(?:[A-Za-z]?\s*-?\s*\d{1,5}|[ivxlcdmIVXLCDM]{1,7})$/u;
const TOC_ENTRY_START_RE =
  /^(?:(?:CHAPTER|PART|SECTION|APPENDIX)\s+[0-9A-Za-z]+(?:[\s:：.-]|$)|第\s*[0-9０-９一二三四五六七八九十百]+\s*[章節部編]|[0-9０-９]+(?:\.[0-9０-９]+)*\.?\s+)/iu;
const CJK_CHAR_RE =
  /[\u3000-\u303f\u3040-\u309f\u30a0-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff01-\uff60]/u;

const HEADER_BAND_RATIO = 0.095;
const HEADER_EXTENDED_BAND_RATIO = 0.11;
const FOOTER_BAND_RATIO = 0.91;
const DECORATIVE_ONLY_LINE_RE = /^[_\-─―=.\s]+$/u;

function toHalfWidthDigits(text: string): string {
  return text.replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

function parseOrderedListPrefix(text: string): { num: number; stripped: string } | null {
  const match = text.match(ORDERED_PREFIX_RE);
  if (!match) return null;
  const rawNum = match[1] || match[2];
  if (!rawNum) return null;
  const num = Number.parseInt(toHalfWidthDigits(rawNum), 10);
  if (!Number.isFinite(num) || num <= 0) return null;
  return { num, stripped: text.slice(match[0].length).trim() };
}

function joinTwoLineTexts(prev: string, next: string): string {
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

function joinLinesNaturally(lines: string[]): string {
  let acc = '';
  for (const raw of lines) {
    const part = raw.replace(/\s+/g, ' ').trim();
    if (!part) continue;
    acc = acc ? joinTwoLineTexts(acc, part) : part;
  }
  return acc;
}

function getTocNumberDepth(text: string): 'chapter' | number | null {
  const trimmed = text.trim();
  if (CHAPTER_PREFIX_RE.test(trimmed)) return 'chapter';
  const numMatch = trimmed.match(ANY_LEVEL_NUM_RE);
  if (!numMatch) return null;
  const segments = toHalfWidthDigits(numMatch[1]).split('.');
  return segments.length;
}

export function roundCoord(n: number): number {
  return Math.round(n * 10) / 10;
}

export function normalizeBBox(bbox: BBox, pageWidth: number, pageHeight: number): BBox {
  const x0 = Math.max(0, Math.min(pageWidth, Math.min(bbox[0], bbox[2])));
  const y0 = Math.max(0, Math.min(pageHeight, Math.min(bbox[1], bbox[3])));
  const x1 = Math.max(x0 + 1, Math.min(pageWidth, Math.max(bbox[0], bbox[2])));
  const y1 = Math.max(y0 + 1, Math.min(pageHeight, Math.max(bbox[1], bbox[3])));
  return [roundCoord(x0), roundCoord(y0), roundCoord(x1), roundCoord(y1)];
}

export function mergeBBoxes(a: BBox, b: BBox): BBox {
  return [
    roundCoord(Math.min(a[0], b[0])),
    roundCoord(Math.min(a[1], b[1])),
    roundCoord(Math.max(a[2], b[2])),
    roundCoord(Math.max(a[3], b[3])),
  ];
}

export function bboxArea(b: BBox): number {
  return Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
}

export function bboxIntersectionArea(a: BBox, b: BBox): number {
  const ix0 = Math.max(a[0], b[0]);
  const iy0 = Math.max(a[1], b[1]);
  const ix1 = Math.min(a[2], b[2]);
  const iy1 = Math.min(a[3], b[3]);
  if (ix1 <= ix0 || iy1 <= iy0) return 0;
  return (ix1 - ix0) * (iy1 - iy0);
}

export function bboxesOverlap(a: BBox, b: BBox, margin = 2): boolean {
  return !(
    a[2] + margin < b[0] ||
    b[2] + margin < a[0] ||
    a[3] + margin < b[1] ||
    b[3] + margin < a[1]
  );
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
    ratio: Math.round((mathChars / total) * 1000) / 1000,
    operatorCount,
  };
}

interface CandidateTextCluster {
  lines: RawTextLine[];
  bbox: BBox;
  isTocEntry?: boolean;
  tocTitle?: string;
  tocPageNum?: string;
  tocComplete?: boolean;
}

function sortTextLines(lines: RawTextLine[]): RawTextLine[] {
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

function getPageVerticalBand(bbox: BBox, pageHeight: number): 'header' | 'body' | 'footer' {
  if (bbox[3] <= pageHeight * HEADER_BAND_RATIO) return 'header';
  if (bbox[1] >= pageHeight * FOOTER_BAND_RATIO) return 'footer';
  return 'body';
}

function isTocPageLines(lines: RawTextLine[], pageHeight: number): boolean {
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
  return leaderCount >= 3 || (leaderCount >= 2 && leaderCount / bodyLines.length >= 0.35);
}

function clusterTocPageLines(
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

function clusterTextLines(lines: RawTextLine[], pageHeight: number): CandidateTextCluster[] {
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
    const fontRatio = Math.max(line.fontSize, lastLine.fontSize) / Math.max(1, Math.min(line.fontSize, lastLine.fontSize));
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

function estimateBaseFontSize(lines: RawTextLine[]): number {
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

function formatBlockId(page: number, blockIndex: number): string {
  return `p${String(page).padStart(3, '0')}_b${String(blockIndex).padStart(3, '0')}`;
}

function adjustHeadingLevelBySectionNumber(
  text: string,
  baseLevel: 1 | 2 | 3 | 4 | 5 | 6
): 1 | 2 | 3 | 4 | 5 | 6 {
  const multiMatch = text.match(MULTI_LEVEL_NUM_RE);
  if (!multiMatch) return baseLevel;
  const depth = toHalfWidthDigits(multiMatch[1]).split('.').length;
  const target = Math.min(6, Math.max(baseLevel, depth + 1));
  return target as 1 | 2 | 3 | 4 | 5 | 6;
}

function classifyHeadingOrText(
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

function normalizeExtractedContent(lineTexts: string[], evaluation: BlockEvaluation): string {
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

/**
 * 1 ページ分の生解析結果（RawPageData）を評価し、IR v1.0 の PageIr を生成する。
 */
export function evaluatePage(raw: RawPageData, options: EvaluatorOptions): PageIr {
  const maxGarbled = options.maxGarbledRatio ?? 0.05;
  const maxMath = options.maxMathSymbolRatio ?? 0.28;
  const pageWidth = raw.pageSize.width || 595;
  const pageHeight = raw.pageSize.height || 842;
  const pageArea = Math.max(1, pageWidth * pageHeight);

  // 装飾用の極小ベクター線（罫線1本やページ外周枠のみ）を除外する
  const significantVisuals: RawVisualRegion[] = raw.visualRegions.filter(v => {
    const w = v.bbox[2] - v.bbox[0];
    const h = v.bbox[3] - v.bbox[1];
    if (v.kind === 'raster') {
      return w >= 12 && h >= 12;
    }
    // ベクター図形は一定の幅・高さを持ち、ページ外周の単なる枠線（パス数が極少）でないものを対象とする
    const areaRatio = bboxArea(v.bbox) / pageArea;
    const paths = v.vectorPaths ?? [];
    const pathCount = paths.length;
    const allUnfilled = pathCount > 0 && paths.every(p => p.fillColor === 'none');
    const isSimplePageFrame =
      pathCount > 0 &&
      pathCount <= 4 &&
      (areaRatio >= 0.92 ||
        (allUnfilled && areaRatio >= 0.6 && w >= pageWidth * 0.7 && h >= pageHeight * 0.7));
    return w >= 24 && h >= 20 && !isSimplePageFrame;
  });

  // スキャンページ検知: ページ面積の 55% 以上を占めるラスタ画像があり、正常テキストがほぼ無い場合
  const largeRasters = significantVisuals.filter(
    v => v.kind === 'raster' && bboxArea(v.bbox) / pageArea >= 0.55
  );
  const allJoinedText = raw.textLines.map(l => l.text).join(' ').trim();
  const pageGarbled = computeGarbledRatio(allJoinedText);
  const allHaveUnicode = raw.textLines.every(l => l.hasToUnicode);
  if (largeRasters.length > 0 && (allJoinedText.length === 0 || pageGarbled > maxGarbled || !allHaveUnicode)) {
    const fullBBox = normalizeBBox(
      largeRasters.reduce<BBox>((acc, r) => mergeBBoxes(acc, r.bbox), largeRasters[0].bbox),
      pageWidth,
      pageHeight
    );
    return {
      schema_version: '1.0',
      source_name: options.sourceName,
      page: raw.page,
      page_size: { width: roundCoord(pageWidth), height: roundCoord(pageHeight) },
      blocks: [
        {
          id: formatBlockId(raw.page, 1),
          bbox: fullBBox,
          reading_order: 1,
          parser_meta: {
            type: allJoinedText.length > 0 ? 'mixed' : 'image',
            has_tounicode: allHaveUnicode,
            garbled_ratio: pageGarbled,
          },
          evaluation: {
            extraction_mode: 'image',
            ocr_status: 'pending',
            reason: 'scanned_image',
            preferred_format: options.defaultImageFormat,
          },
        },
      ],
    };
  }

  const baseFontSize = estimateBaseFontSize(raw.textLines);
  const tocPage = isTocPageLines(raw.textLines, pageHeight);
  const textClusters = tocPage
    ? clusterTocPageLines(raw.textLines, pageWidth, pageHeight, baseFontSize)
    : clusterTextLines(raw.textLines, pageHeight);
  const consumedClusterIndices = new Set<number>();

  interface DraftBlock {
    bbox: BBox;
    parser_meta: ParserBlockMeta;
    evaluation: BlockEvaluation;
    content?: string;
  }

  const drafts: DraftBlock[] = [];

  // 0. 近接・横並びの視覚領域を先に統合し、図の端や部品が別画像に細切れになるのを防ぐ
  interface CompositeVisual {
    kind: 'raster' | 'vector' | 'mixed';
    bbox: BBox;
  }
  const compositeVisuals: CompositeVisual[] = significantVisuals.map(v => ({
    kind: v.kind,
    bbox: normalizeBBox(v.bbox, pageWidth, pageHeight),
  }));
  let visualMerged = true;
  while (visualMerged) {
    visualMerged = false;
    for (let i = 0; i < compositeVisuals.length; i += 1) {
      for (let j = i + 1; j < compositeVisuals.length; j += 1) {
        const a = compositeVisuals[i].bbox;
        const b = compositeVisuals[j].bbox;
        const yOverlap = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
        const yGap = Math.max(a[1] - b[3], b[1] - a[3]);
        const xGap = Math.max(a[0] - b[2], b[0] - a[2]);
        const closeBox = bboxesOverlap(a, b, 24);
        const sideBySide = (yOverlap > 0 || yGap <= 16) && xGap <= 48;
        if (closeBox || sideBySide) {
          compositeVisuals[i].bbox = normalizeBBox(mergeBBoxes(a, b), pageWidth, pageHeight);
          if (compositeVisuals[i].kind !== compositeVisuals[j].kind) {
            compositeVisuals[i].kind = 'mixed';
          }
          compositeVisuals.splice(j, 1);
          visualMerged = true;
          break;
        }
      }
      if (visualMerged) break;
    }
  }

  // 1. 視覚領域（ラスタ画像・ベクター図形）と、その内部・近傍テキストの統合評価
  for (const vis of compositeVisuals) {
    let mergedBox = normalizeBBox(vis.bbox, pageWidth, pageHeight);
    const overlappingTexts: CandidateTextCluster[] = [];

    let absorbed = true;
    while (absorbed) {
      absorbed = false;
      textClusters.forEach((tc, idx) => {
        if (consumedClusterIndices.has(idx)) return;
        const inter = bboxIntersectionArea(mergedBox, tc.bbox);
        const tcArea = Math.max(1, bboxArea(tc.bbox));
        const tcText = tc.lines.map(l => l.text.trim()).join(' ');
        const tcWidth = tc.bbox[2] - tc.bbox[0];
        const isShortLabel = tcText.length <= 48 && tcWidth <= pageWidth * 0.45;
        if (
          inter / tcArea >= 0.25 ||
          bboxesOverlap(mergedBox, tc.bbox, 6) ||
          (isShortLabel && bboxesOverlap(mergedBox, tc.bbox, 14))
        ) {
          consumedClusterIndices.add(idx);
          overlappingTexts.push(tc);
          mergedBox = normalizeBBox(mergeBBoxes(mergedBox, tc.bbox), pageWidth, pageHeight);
          absorbed = true;
        }
      });
    }

    const hasOverlappingText = overlappingTexts.length > 0;
    const combinedText = overlappingTexts.flatMap(c => c.lines.map(l => l.text)).join(' ');
    const garbledRatio = hasOverlappingText ? computeGarbledRatio(combinedText) : 0;
    const hasToUnicode = hasOverlappingText
      ? overlappingTexts.every(c => c.lines.every(l => l.hasToUnicode))
      : true;

    if (vis.kind === 'vector' && !hasOverlappingText) {
      const preferredFormat: ImageFormat = options.enableSvgExtraction
        ? 'svg'
        : options.defaultImageFormat;
      drafts.push({
        bbox: mergedBox,
        parser_meta: {
          type: 'vector',
          has_tounicode: true,
          garbled_ratio: 0,
        },
        evaluation: {
          extraction_mode: 'image',
          ocr_status: 'optional',
          reason: 'vector_figure',
          preferred_format: preferredFormat,
        },
      });
    } else {
      // ラスタ図版、または図形とテキストが重なる複合図解（ラベル欠落防止のため一体画像化）
      const isScannedLike = vis.kind === 'raster' && bboxArea(mergedBox) / pageArea >= 0.4;
      drafts.push({
        bbox: mergedBox,
        parser_meta: {
          type: hasOverlappingText || vis.kind === 'mixed' ? 'mixed' : 'image',
          has_tounicode: hasToUnicode,
          garbled_ratio: garbledRatio,
        },
        evaluation: {
          extraction_mode: 'image',
          ocr_status: hasOverlappingText || isScannedLike ? 'pending' : 'optional',
          reason: isScannedLike
            ? 'scanned_image'
            : vis.kind === 'vector'
              ? 'vector_figure'
              : vis.kind === 'mixed'
                ? 'complex_layout'
                : 'raster_figure',
          preferred_format: options.defaultImageFormat,
        },
      });
    }
  }

  // 2. 残りのテキストクラスタの確実性評価
  const tocHasChapterTop =
    tocPage &&
    textClusters.some(
      c => c.isTocEntry && CHAPTER_PREFIX_RE.test((c.tocTitle || '').trim())
    );
  const tocMinX = tocPage
    ? textClusters
        .filter(c => c.isTocEntry)
        .reduce((min, c) => Math.min(min, c.bbox[0]), Infinity)
    : 0;

  textClusters.forEach((cluster, idx) => {
    if (consumedClusterIndices.has(idx)) return;
    const bbox = normalizeBBox(cluster.bbox, pageWidth, pageHeight);

    // 同一行の水平連結（微妙な分割アイテムを空白で繋ぐ）と改行連結
    const lineTexts: string[] = [];
    let currentY: number | null = null;
    let currentRowParts: string[] = [];
    let multiColumnRowCount = 0;
    let totalColumnGaps = 0;

    for (const ln of cluster.lines) {
      const explicitGaps = ln.columnGaps || 0;
      totalColumnGaps += explicitGaps;
      if (currentY !== null && Math.abs(ln.bbox[1] - currentY) <= Math.max(2, ln.fontSize * 0.45)) {
        currentRowParts.push(ln.text.trim());
        totalColumnGaps += 1;
      } else {
        if (currentRowParts.length > 0) {
          if (currentRowParts.length >= 2) multiColumnRowCount += 1;
          lineTexts.push(currentRowParts.join(' '));
        }
        currentY = ln.bbox[1];
        currentRowParts = [ln.text.trim()];
        if (explicitGaps >= 1) multiColumnRowCount += 1;
      }
    }
    if (currentRowParts.length > 0) {
      if (currentRowParts.length >= 2) multiColumnRowCount += 1;
      lineTexts.push(currentRowParts.join(' '));
    }

    const joined = lineTexts.join('\n').trim();
    if (!joined) return;

    const garbledRatio = computeGarbledRatio(joined);
    const hasToUnicode = cluster.lines.every(l => l.hasToUnicode);
    const maxLineFont = Math.max(...cluster.lines.map(l => l.fontSize || baseFontSize));
    const primaryFontName = cluster.lines[0]?.fontName || 'unknown';
    const mathMetrics = computeMathSymbolRatio(joined);

    // 判定1: 文字化け・ToUnicode 欠損
    const hasNonAscii = /[^\x20-\x7e\s]/.test(joined);
    if (garbledRatio > maxGarbled || (!hasToUnicode && (garbledRatio > 0 || hasNonAscii))) {
      drafts.push({
        bbox,
        parser_meta: {
          type: 'text',
          font_size: roundCoord(maxLineFont),
          font_name: primaryFontName,
          has_tounicode: hasToUnicode,
          garbled_ratio: garbledRatio,
          line_count: lineTexts.length,
        },
        evaluation: {
          extraction_mode: 'image',
          ocr_status: 'pending',
          reason: 'garbled_text',
          preferred_format: options.defaultImageFormat,
        },
      });
      return;
    }

    // 目次エントリの専用分類（表・数式誤検知を回避し、階層付き toc_item として出力）
    if (cluster.isTocEntry) {
      const titleText = (cluster.tocTitle || '').replace(/\s+/g, ' ').trim();
      const pageNum = (cluster.tocPageNum || '').replace(/\s+/g, ' ').trim();
      const formatted = titleText && pageNum ? `${titleText} ... ${pageNum}` : titleText || pageNum;
      if (!formatted) return;

      const depth = getTocNumberDepth(titleText);
      let indentLevel = 0;
      let tocEmphasis = false;
      if (depth === 'chapter') {
        indentLevel = 0;
        tocEmphasis = true;
      } else if (typeof depth === 'number') {
        if (tocHasChapterTop) {
          indentLevel = Math.min(5, depth);
        } else {
          indentLevel = Math.min(5, Math.max(0, depth - 1));
          tocEmphasis = depth === 1;
        }
      } else if (Number.isFinite(tocMinX)) {
        const dx = Math.max(0, bbox[0] - tocMinX);
        indentLevel = Math.min(4, Math.floor(dx / 14));
        if (indentLevel === 0 && maxLineFont >= baseFontSize * 1.2) {
          tocEmphasis = true;
        }
      }

      drafts.push({
        bbox,
        parser_meta: {
          type: 'text',
          font_size: roundCoord(maxLineFont),
          font_name: primaryFontName,
          has_tounicode: hasToUnicode,
          garbled_ratio: garbledRatio,
          line_count: lineTexts.length,
        },
        evaluation: {
          extraction_mode: 'text',
          semantic_type: 'toc_item',
          indent_level: indentLevel,
          ...(tocEmphasis ? { toc_emphasis: true } : {}),
        },
        content: formatted,
      });
      return;
    }

    // 判定2: 複雑な表・多段セル構造
    if (multiColumnRowCount >= 2 || totalColumnGaps >= 3) {
      drafts.push({
        bbox,
        parser_meta: {
          type: 'text',
          font_size: roundCoord(maxLineFont),
          font_name: primaryFontName,
          has_tounicode: hasToUnicode,
          garbled_ratio: garbledRatio,
          column_gaps: totalColumnGaps,
          line_count: lineTexts.length,
        },
        evaluation: {
          extraction_mode: 'image',
          ocr_status: 'pending',
          reason: 'complex_table',
          preferred_format: options.defaultImageFormat,
        },
      });
      return;
    }

    // 判定3: 複雑な数式・特殊記号密集
    if (
      (mathMetrics.ratio >= maxMath && mathMetrics.operatorCount >= 1) ||
      mathMetrics.operatorCount >= 3
    ) {
      drafts.push({
        bbox,
        parser_meta: {
          type: 'text',
          font_size: roundCoord(maxLineFont),
          font_name: primaryFontName,
          has_tounicode: hasToUnicode,
          garbled_ratio: garbledRatio,
          math_symbol_ratio: mathMetrics.ratio,
          line_count: lineTexts.length,
        },
        evaluation: {
          extraction_mode: 'image',
          ocr_status: 'pending',
          reason: 'formula_or_symbol',
          preferred_format: options.defaultImageFormat,
        },
      });
      return;
    }

    // 判定4: 確実に抽出可能なテキストブロック
    const evaluation = classifyHeadingOrText(joined, maxLineFont, baseFontSize, lineTexts.length);
    drafts.push({
      bbox,
      parser_meta: {
        type: 'text',
        font_size: roundCoord(maxLineFont),
        font_name: primaryFontName,
        has_tounicode: hasToUnicode,
        garbled_ratio: garbledRatio,
        line_count: lineTexts.length,
      },
      evaluation,
      content: normalizeExtractedContent(lineTexts, evaluation),
    });
  });

  // 2.5. 近接・横並びの画像ブロックを統合し、図の横に並ぶテキストも一体化する
  let consolidated = true;
  while (consolidated) {
    consolidated = false;

    // 2.5a. 近接または同一水平帯（横並び）にある画像ブロック同士を 1 つに統合
    for (let i = 0; i < drafts.length; i += 1) {
      if (drafts[i].evaluation.extraction_mode !== 'image') continue;
      for (let j = i + 1; j < drafts.length; j += 1) {
        if (drafts[j].evaluation.extraction_mode !== 'image') continue;
        const a = drafts[i].bbox;
        const b = drafts[j].bbox;
        const yOverlap = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
        const closeImages = bboxesOverlap(a, b, 28);
        const sideBySideImages = yOverlap > 0;
        if (closeImages || sideBySideImages) {
          drafts[i].bbox = normalizeBBox(mergeBBoxes(a, b), pageWidth, pageHeight);
          const evalA = drafts[i].evaluation;
          const evalB = drafts[j].evaluation;
          if (evalA.extraction_mode === 'image' && evalB.extraction_mode === 'image') {
            evalA.ocr_status =
              evalA.ocr_status === 'pending' || evalB.ocr_status === 'pending'
                ? 'pending'
                : 'optional';
            evalA.preferred_format = options.defaultImageFormat;
            if (evalA.reason !== evalB.reason) {
              evalA.reason = 'complex_layout';
            }
          }
          drafts[i].parser_meta = {
            type: 'mixed',
            has_tounicode: drafts[i].parser_meta.has_tounicode && drafts[j].parser_meta.has_tounicode,
            garbled_ratio: Math.max(drafts[i].parser_meta.garbled_ratio, drafts[j].parser_meta.garbled_ratio),
          };
          drafts.splice(j, 1);
          consolidated = true;
          break;
        }
      }
      if (consolidated) break;
    }

    if (consolidated) continue;

    // 2.5b. 画像ブロックと重なる・または横並びのテキストブロックを画像へ吸収し、2D レイアウト崩れを防ぐ
    for (let i = 0; i < drafts.length; i += 1) {
      if (drafts[i].evaluation.extraction_mode !== 'image') continue;
      for (let j = 0; j < drafts.length; j += 1) {
        if (i === j || drafts[j].evaluation.extraction_mode !== 'text') continue;
        const imgBox = drafts[i].bbox;
        const txtBox = drafts[j].bbox;
        const yOverlap = Math.min(imgBox[3], txtBox[3]) - Math.max(imgBox[1], txtBox[1]);
        const minH = Math.max(1, Math.min(imgBox[3] - imgBox[1], txtBox[3] - txtBox[1]));
        const overlapsImg = bboxesOverlap(imgBox, txtBox, 4);
        const sideBySideWithImg = yOverlap >= minH * 0.45;
        if (overlapsImg || sideBySideWithImg) {
          drafts[i].bbox = normalizeBBox(mergeBBoxes(imgBox, txtBox), pageWidth, pageHeight);
          const evalI = drafts[i].evaluation;
          if (evalI.extraction_mode === 'image') {
            evalI.ocr_status = 'pending';
            evalI.preferred_format = options.defaultImageFormat;
            if (evalI.reason === 'vector_figure' || evalI.reason === 'raster_figure') {
              evalI.reason = 'complex_layout';
            }
          }
          drafts[i].parser_meta = {
            type: 'mixed',
            has_tounicode: drafts[i].parser_meta.has_tounicode && drafts[j].parser_meta.has_tounicode,
            garbled_ratio: Math.max(drafts[i].parser_meta.garbled_ratio, drafts[j].parser_meta.garbled_ratio),
          };
          drafts.splice(j, 1);
          consolidated = true;
          break;
        }
      }
      if (consolidated) break;
    }
  }

  // 2.6. 複雑レイアウト・スライド・多分割ページのページ丸ごと画像化フォールバック
  const imageDrafts = drafts.filter(d => d.evaluation.extraction_mode === 'image');
  const textDrafts = drafts.filter(d => d.evaluation.extraction_mode === 'text');
  const visualOrMixedImages = imageDrafts.filter(d => d.parser_meta.type !== 'text');
  const totalImageArea = imageDrafts.reduce((sum, d) => sum + bboxArea(d.bbox), 0);
  const contentBBox = drafts.length > 0
    ? drafts.reduce<BBox>((acc, d) => mergeBBoxes(acc, d.bbox), drafts[0].bbox)
    : null;
  const contentArea = contentBBox ? Math.max(1, bboxArea(contentBBox)) : pageArea;

  let hasSideBySideTextWithVisuals = false;
  if (imageDrafts.length >= 1 && textDrafts.length >= 2) {
    // ページ上下のランニングヘッダー／フッター帯（左右に章名・シリーズ名・ページ番号が並ぶ領域）は 2 段組み本文判定から除外する
    const headerBandY = pageHeight * 0.14;
    const footerBandY = pageHeight * 0.86;
    const bodyTextDrafts = textDrafts.filter(
      d => d.bbox[3] > headerBandY && d.bbox[1] < footerBandY
    );
    for (let i = 0; i < bodyTextDrafts.length && !hasSideBySideTextWithVisuals; i += 1) {
      for (let j = i + 1; j < bodyTextDrafts.length; j += 1) {
        const a = bodyTextDrafts[i].bbox;
        const b = bodyTextDrafts[j].bbox;
        const yOverlap = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
        const minH = Math.max(1, Math.min(a[3] - a[1], b[3] - b[1]));
        const disjointX = a[2] < b[0] || b[2] < a[0];
        if (disjointX && yOverlap >= minH * 0.5) {
          hasSideBySideTextWithVisuals = true;
          break;
        }
      }
    }
  }

  const isLandscapeSlide = pageWidth > pageHeight && (
    imageDrafts.length >= 2 ||
    (imageDrafts.length >= 1 && totalImageArea / pageArea >= 0.25)
  );
  const shouldFallbackWholePage =
    imageDrafts.length >= 5 ||
    visualOrMixedImages.length >= 3 ||
    (imageDrafts.length >= 2 && (
      totalImageArea / pageArea >= 0.42 ||
      (contentArea / pageArea >= 0.35 && totalImageArea / contentArea >= 0.65)
    )) ||
    hasSideBySideTextWithVisuals ||
    isLandscapeSlide;

  if (shouldFallbackWholePage && drafts.length > 1) {
    return {
      schema_version: '1.0',
      source_name: options.sourceName,
      page: raw.page,
      page_size: { width: roundCoord(pageWidth), height: roundCoord(pageHeight) },
      blocks: [
        {
          id: formatBlockId(raw.page, 1),
          bbox: [0, 0, roundCoord(pageWidth), roundCoord(pageHeight)],
          reading_order: 1,
          parser_meta: {
            type: 'mixed',
            has_tounicode: allHaveUnicode,
            garbled_ratio: pageGarbled,
          },
          evaluation: {
            extraction_mode: 'image',
            ocr_status: 'pending',
            reason: 'complex_layout',
            preferred_format: options.defaultImageFormat,
          },
        },
      ],
    };
  }

  // 3. 読み順ソート（上→下、ほぼ同じ高さなら左→右）と ID 採番
  drafts.sort((a, b) => {
    const dy = a.bbox[1] - b.bbox[1];
    if (Math.abs(dy) <= 8) {
      return a.bbox[0] - b.bbox[0];
    }
    return dy;
  });

  const blocks: IrBlock[] = drafts.map((d, index) => ({
    id: formatBlockId(raw.page, index + 1),
    bbox: d.bbox,
    reading_order: index + 1,
    parser_meta: d.parser_meta,
    evaluation: d.evaluation,
    ...(d.content !== undefined ? { content: d.content } : {}),
  }));

  if (blocks.length === 0 && raw.hasVisualContent) {
    return {
      schema_version: '1.0',
      source_name: options.sourceName,
      page: raw.page,
      page_size: { width: roundCoord(pageWidth), height: roundCoord(pageHeight) },
      blocks: [
        {
          id: formatBlockId(raw.page, 1),
          bbox: [0, 0, roundCoord(pageWidth), roundCoord(pageHeight)],
          reading_order: 1,
          parser_meta: {
            type: 'mixed',
            has_tounicode: allHaveUnicode,
            garbled_ratio: pageGarbled,
          },
          evaluation: {
            extraction_mode: 'image',
            ocr_status: 'pending',
            reason: 'complex_layout',
            preferred_format: options.defaultImageFormat,
          },
        },
      ],
    };
  }

  return {
    schema_version: '1.0',
    source_name: options.sourceName,
    page: raw.page,
    page_size: { width: roundCoord(pageWidth), height: roundCoord(pageHeight) },
    blocks,
  };
}

function normalizeHeaderFooterKey(text: string, band: 'header' | 'footer'): string {
  let normalized = toHalfWidthDigits(text).replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
  if (band === 'footer') {
    // フッター末尾・単独のローマ数字ページ番号（i, ii, iii, iv, xl 等）を正規化
    normalized = normalized.replace(/(?:^|\s)[ivxlcdm]{1,7}(?=\s|$)/gi, match =>
      match.startsWith(' ') ? ' #' : '#'
    );
  } else {
    normalized = normalized.replace(/\s[ivxlcdm]{1,7}$/i, ' #');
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
    const pageH = pageIr.page_size.height || 842;

    for (let bIdx = 0; bIdx < pageIr.blocks.length; bIdx += 1) {
      const block = pageIr.blocks[bIdx];
      if (block.evaluation.extraction_mode !== 'text') continue;
      if (block.evaluation.semantic_type === 'toc_item') continue;
      const content = (block.content || '').trim();
      if (!content || content.length > 120) continue;
      if ((block.parser_meta.line_count ?? 1) > 2) continue;

      const y0Ratio = block.bbox[1] / pageH;
      const y1Ratio = block.bbox[3] / pageH;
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
      (uniqueCount >= 3 && uniqueCount / pages.length >= 0.35)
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
    if (pageSet.size >= 3 && pageSet.size / pages.length >= 0.2) {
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
