// Stage 2: テキスト抽出確実性判定・ブロック分割・読み順決定ロジック（DD-PDF2MD-030）

import {
  absorbVisualAndOverlappingTexts,
  consolidateDraftBlocks,
  filterSignificantVisuals,
  mergeCompositeVisuals,
  shouldFallbackToWholePage,
  type DraftBlock,
} from './evaluator-layout';
import {
  CHAPTER_PREFIX_RE,
  assembleClusterLineMetrics,
  classifyHeadingOrText,
  clusterTextLines,
  clusterTocPageLines,
  computeGarbledRatio,
  computeMathSymbolRatio,
  estimateBaseFontSize,
  getTocNumberDepth,
  isTocPageLines,
  normalizeExtractedContent,
  type CandidateTextCluster,
} from './evaluator-text';
import {
  bboxArea,
  mergeBBoxes,
  normalizeBBox,
  roundCoord,
} from './geometry';
import { safePositiveDiv } from '../utils/safe-math';
import type {
  BBox,
  IrBlock,
  PageIr,
  RasterImageFormat,
  RawPageData,
} from './types';

export {
  bboxArea,
  bboxIntersectionArea,
  bboxesOverlap,
  mergeBBoxes,
  normalizeBBox,
  roundCoord,
} from './geometry';
export { computeGarbledRatio, computeMathSymbolRatio } from './evaluator-text';
export {
  harmonizeTocPages,
  postProcessDocumentPages,
  removeRepeatedHeadersFooters,
} from './evaluator-postprocess';

export interface EvaluatorOptions {
  sourceName: string;
  defaultImageFormat: RasterImageFormat;
  enableSvgExtraction: boolean;
  /** 文字化け率の許容上限（超えた場合は garbled_text として画像化。既定 0.05） */
  maxGarbledRatio?: number;
  /** 数式・特殊記号比率の閾値（超えた場合は formula_or_symbol として画像化。既定 0.28） */
  maxMathSymbolRatio?: number;
}

export interface TextClusterEvaluationContext {
  pageWidth: number;
  pageHeight: number;
  baseFontSize: number;
  maxGarbled: number;
  maxMath: number;
  defaultImageFormat: RasterImageFormat;
  tocHasChapterTop: boolean;
  tocMinX: number;
}

export function formatBlockId(page: number, blockIndex: number): string {
  return `p${String(page).padStart(3, '0')}_b${String(blockIndex).padStart(3, '0')}`;
}

/**
 * 視覚領域に吸収されなかった単一テキストクラスタを評価し、DraftBlock を返す（空なら null）。
 */
export function evaluateTextCluster(
  cluster: CandidateTextCluster,
  ctx: TextClusterEvaluationContext
): DraftBlock | null {
  const bbox = normalizeBBox(cluster.bbox, ctx.pageWidth, ctx.pageHeight);
  const { lineTexts, joined, multiColumnRowCount, totalColumnGaps } =
    assembleClusterLineMetrics(cluster.lines);
  if (!joined) return null;

  const garbledRatio = computeGarbledRatio(joined);
  const hasToUnicode = cluster.lines.every(l => l.hasToUnicode);
  let maxLineFont = 0;
  for (const l of cluster.lines) {
    const fs = l.fontSize || ctx.baseFontSize;
    if (fs > maxLineFont) maxLineFont = fs;
  }
  if (maxLineFont <= 0) {
    maxLineFont = ctx.baseFontSize;
  }
  const primaryFontName = cluster.lines[0]?.fontName || 'unknown';
  const mathMetrics = computeMathSymbolRatio(joined);

  // 判定1: 文字化け・ToUnicode 欠損
  const hasNonAscii = /[^\x20-\x7e\s]/.test(joined);
  if (garbledRatio > ctx.maxGarbled || (!hasToUnicode && (garbledRatio > 0 || hasNonAscii))) {
    return {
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
        preferred_format: ctx.defaultImageFormat,
      },
    };
  }

  // 目次エントリの専用分類（表・数式誤検知を回避し、階層付き toc_item として出力）
  if (cluster.isTocEntry) {
    const titleText = (cluster.tocTitle || '').replace(/\s+/g, ' ').trim();
    const pageNum = (cluster.tocPageNum || '').replace(/\s+/g, ' ').trim();
    const formatted = titleText && pageNum ? `${titleText} ... ${pageNum}` : titleText || pageNum;
    if (!formatted) return null;

    const depth = getTocNumberDepth(titleText);
    let indentLevel = 0;
    let tocEmphasis = false;
    if (depth === 'chapter') {
      indentLevel = 0;
      tocEmphasis = true;
    } else if (typeof depth === 'number') {
      if (ctx.tocHasChapterTop) {
        indentLevel = Math.min(5, depth);
      } else {
        indentLevel = Math.min(5, Math.max(0, depth - 1));
        tocEmphasis = depth === 1;
      }
    } else if (Number.isFinite(ctx.tocMinX)) {
      const dx = Math.max(0, bbox[0] - ctx.tocMinX);
      indentLevel = Math.min(4, Math.floor(dx / 14));
      if (indentLevel === 0 && maxLineFont >= ctx.baseFontSize * 1.2) {
        tocEmphasis = true;
      }
    }

    return {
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
    };
  }

  // 判定2: 複雑な表・多段セル構造
  if (multiColumnRowCount >= 2 || totalColumnGaps >= 3) {
    return {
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
        preferred_format: ctx.defaultImageFormat,
      },
    };
  }

  // 判定3: 複雑な数式・特殊記号密集
  if (
    (mathMetrics.ratio >= ctx.maxMath && mathMetrics.operatorCount >= 1) ||
    mathMetrics.operatorCount >= 3
  ) {
    return {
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
        preferred_format: ctx.defaultImageFormat,
      },
    };
  }

  // 判定4: 確実に抽出可能なテキストブロック
  const evaluation = classifyHeadingOrText(joined, maxLineFont, ctx.baseFontSize, lineTexts.length);
  return {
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
  };
}

function buildWholePageFallbackIr(
  raw: RawPageData,
  options: EvaluatorOptions,
  pageWidth: number,
  pageHeight: number,
  allHaveUnicode: boolean,
  pageGarbled: number
): PageIr {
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
  const significantVisuals = filterSignificantVisuals(raw.visualRegions, pageWidth, pageHeight);

  // スキャンページ検知: ページ面積の 55% 以上を占めるラスタ画像があり、正常テキストがほぼ無い場合
  const largeRasters = significantVisuals.filter(
    v => v.kind === 'raster' && safePositiveDiv(bboxArea(v.bbox), pageArea, 0) >= 0.55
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

  const drafts: DraftBlock[] = [];

  // 0. 近接・横並びの視覚領域を先に統合し、図の端や部品が別画像に細切れになるのを防ぐ
  const compositeVisuals = mergeCompositeVisuals(significantVisuals, pageWidth, pageHeight);

  // 1. 視覚領域（ラスタ画像・ベクター図形）と、その内部・近傍テキストの統合評価
  for (const vis of compositeVisuals) {
    drafts.push(
      absorbVisualAndOverlappingTexts(
        vis,
        textClusters,
        consumedClusterIndices,
        pageWidth,
        pageHeight,
        options.defaultImageFormat,
        options.enableSvgExtraction
      )
    );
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
  const textCtx: TextClusterEvaluationContext = {
    pageWidth,
    pageHeight,
    baseFontSize,
    maxGarbled,
    maxMath,
    defaultImageFormat: options.defaultImageFormat,
    tocHasChapterTop,
    tocMinX,
  };

  textClusters.forEach((cluster, idx) => {
    if (consumedClusterIndices.has(idx)) return;
    const draft = evaluateTextCluster(cluster, textCtx);
    if (draft) {
      drafts.push(draft);
    }
  });

  // 2.5. 近接・横並びの画像ブロックを統合し、図の横に並ぶテキストも一体化する
  consolidateDraftBlocks(drafts, pageWidth, pageHeight, options.defaultImageFormat);

  // 2.6. 複雑レイアウト・スライド・多分割ページのページ丸ごと画像化フォールバック
  if (shouldFallbackToWholePage(drafts, pageWidth, pageHeight)) {
    return buildWholePageFallbackIr(raw, options, pageWidth, pageHeight, allHaveUnicode, pageGarbled);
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
    return buildWholePageFallbackIr(raw, options, pageWidth, pageHeight, allHaveUnicode, pageGarbled);
  }

  return {
    schema_version: '1.0',
    source_name: options.sourceName,
    page: raw.page,
    page_size: { width: roundCoord(pageWidth), height: roundCoord(pageHeight) },
    blocks,
  };
}
