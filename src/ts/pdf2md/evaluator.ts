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
const ORDERED_PREFIX_RE = /^(?:\d{1,3}[.)]|\(\d{1,3}\))\s+/u;
const SECTION_NUM_RE = /^(?:第\s*\d+\s*[章節項条]|\d+(?:\.\d+)+\s+)/u;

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

function clusterTextLines(lines: RawTextLine[]): CandidateTextCluster[] {
  const nonEmpty = lines.filter(l => l.text.trim().length > 0);
  const sorted = sortTextLines(nonEmpty);
  const clusters: CandidateTextCluster[] = [];

  for (const line of sorted) {
    const trimmed = line.text.trim();
    const startsNewList = BULLET_PREFIX_RE.test(trimmed) || ORDERED_PREFIX_RE.test(trimmed);
    const prev = clusters[clusters.length - 1];

    if (!prev) {
      clusters.push({ lines: [line], bbox: [...line.bbox] });
      continue;
    }

    const lastLine = prev.lines[prev.lines.length - 1];
    const verticalGap = line.bbox[1] - lastLine.bbox[3];
    const avgFont = (line.fontSize + lastLine.fontSize) / 2;
    const fontRatio = Math.max(line.fontSize, lastLine.fontSize) / Math.max(1, Math.min(line.fontSize, lastLine.fontSize));
    const sameRow = Math.abs(line.bbox[1] - lastLine.bbox[1]) <= Math.max(2, avgFont * 0.45);
    const closeVertically = verticalGap >= -avgFont * 0.4 && verticalGap <= avgFont * 0.95;
    const alignedHorizontally = Math.abs(line.bbox[0] - prev.bbox[0]) <= avgFont * 3.0;
    const isTableLikeContinuation =
      ((lastLine.columnGaps || 0) >= 1 || (line.columnGaps || 0) >= 1 || sameRow) &&
      verticalGap <= avgFont * 1.4;

    if (isTableLikeContinuation) {
      prev.lines.push(line);
      prev.bbox = mergeBBoxes(prev.bbox, line.bbox);
    } else if (
      !startsNewList &&
      !BULLET_PREFIX_RE.test(lastLine.text.trim()) &&
      !ORDERED_PREFIX_RE.test(lastLine.text.trim()) &&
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
  if (ORDERED_PREFIX_RE.test(trimmed) && fontSize < baseFontSize * 1.25) {
    return { extraction_mode: 'text', semantic_type: 'list_item', list_ordered: true };
  }
  if (lineCount <= 3 && trimmed.length <= 120) {
    if (fontSize >= Math.max(17.5, baseFontSize * 1.55)) {
      return { extraction_mode: 'text', semantic_type: 'heading', heading_level: 1 };
    }
    if (fontSize >= Math.max(13.8, baseFontSize * 1.26)) {
      return { extraction_mode: 'text', semantic_type: 'heading', heading_level: 2 };
    }
    if (fontSize >= baseFontSize * 1.13 && SECTION_NUM_RE.test(trimmed)) {
      return { extraction_mode: 'text', semantic_type: 'heading', heading_level: 3 };
    }
  }
  return { extraction_mode: 'text', semantic_type: 'paragraph' };
}

function normalizeExtractedContent(text: string, evaluation: BlockEvaluation): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (evaluation.extraction_mode !== 'text') return collapsed;
  if (evaluation.semantic_type === 'list_item') {
    if (evaluation.list_ordered) {
      return collapsed.replace(ORDERED_PREFIX_RE, '').trim();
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

  const textClusters = clusterTextLines(raw.textLines);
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
  const baseFontSize = estimateBaseFontSize(raw.textLines);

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
      content: normalizeExtractedContent(joined, evaluation),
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
