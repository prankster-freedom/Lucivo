// Stage 2 補助: 視覚領域統合・ドラフトブロック統合・ページ全体画像化判定（DD-PDF2MD-030）

import {
  bboxArea,
  bboxIntersectionArea,
  bboxesOverlap,
  mergeBBoxes,
  normalizeBBox,
} from './geometry';
import { computeGarbledRatio, type CandidateTextCluster } from './evaluator-text';
import { safePositiveDiv } from '../utils/safe-math';
import type {
  BBox,
  BlockEvaluation,
  ImageFormat,
  ParserBlockMeta,
  RasterImageFormat,
  RawVisualRegion,
} from './types';

export interface DraftBlock {
  bbox: BBox;
  parser_meta: ParserBlockMeta;
  evaluation: BlockEvaluation;
  content?: string;
}

export interface CompositeVisual {
  kind: 'raster' | 'vector' | 'mixed';
  bbox: BBox;
}

/**
 * 装飾用の極小ベクター線（罫線1本やページ外周枠のみ）や極小ラスタ画像を除外する。
 */
export function filterSignificantVisuals(
  visualRegions: RawVisualRegion[],
  pageWidth: number,
  pageHeight: number
): RawVisualRegion[] {
  const pageArea = Math.max(1, pageWidth * pageHeight);
  return visualRegions.filter(v => {
    const w = v.bbox[2] - v.bbox[0];
    const h = v.bbox[3] - v.bbox[1];
    if (v.kind === 'raster') {
      return w >= 12 && h >= 12;
    }
    // ベクター図形は一定の幅・高さを持ち、ページ外周の単なる枠線（パス数が極少）でないものを対象とする
    const areaRatio = safePositiveDiv(bboxArea(v.bbox), pageArea, 0);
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
}

/**
 * 近接・横並びの視覚領域を先に統合し、図の端や部品が別画像に細切れになるのを防ぐ。
 */
export function mergeCompositeVisuals(
  significantVisuals: RawVisualRegion[],
  pageWidth: number,
  pageHeight: number
): CompositeVisual[] {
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
  return compositeVisuals;
}

/**
 * 1 つの視覚領域と、その内部・近傍のテキストクラスタを統合評価して DraftBlock を生成する。
 */
export function absorbVisualAndOverlappingTexts(
  vis: CompositeVisual,
  textClusters: CandidateTextCluster[],
  consumedClusterIndices: Set<number>,
  pageWidth: number,
  pageHeight: number,
  defaultImageFormat: RasterImageFormat,
  enableSvgExtraction: boolean
): DraftBlock {
  const pageArea = Math.max(1, pageWidth * pageHeight);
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
        safePositiveDiv(inter, tcArea, 0) >= 0.25 ||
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
    const preferredFormat: ImageFormat = enableSvgExtraction ? 'svg' : defaultImageFormat;
    return {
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
    };
  }

  // ラスタ図版、または図形とテキストが重なる複合図解（ラベル欠落防止のため一体画像化）
  const isScannedLike = vis.kind === 'raster' && safePositiveDiv(bboxArea(mergedBox), pageArea, 0) >= 0.4;
  return {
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
      preferred_format: defaultImageFormat,
    },
  };
}

/**
 * 近接・横並びの画像ブロックを統合し、図の横に並ぶテキストも一体化する（配列を破壊的更新）。
 */
export function consolidateDraftBlocks(
  drafts: DraftBlock[],
  pageWidth: number,
  pageHeight: number,
  defaultImageFormat: RasterImageFormat
): void {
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
            evalA.preferred_format = defaultImageFormat;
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
            evalI.preferred_format = defaultImageFormat;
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
}

export function hasSideBySideBodyTextWithVisuals(
  imageDrafts: DraftBlock[],
  textDrafts: DraftBlock[],
  pageHeight: number
): boolean {
  if (imageDrafts.length < 1 || textDrafts.length < 2) return false;
  // ページ上下のランニングヘッダー／フッター帯（左右に章名・シリーズ名・ページ番号が並ぶ領域）は 2 段組み本文判定から除外する
  const headerBandY = pageHeight * 0.14;
  const footerBandY = pageHeight * 0.86;
  const bodyTextDrafts = textDrafts.filter(
    d => d.bbox[3] > headerBandY && d.bbox[1] < footerBandY
  );
  for (let i = 0; i < bodyTextDrafts.length; i += 1) {
    for (let j = i + 1; j < bodyTextDrafts.length; j += 1) {
      const a = bodyTextDrafts[i].bbox;
      const b = bodyTextDrafts[j].bbox;
      const yOverlap = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      const minH = Math.max(1, Math.min(a[3] - a[1], b[3] - b[1]));
      const disjointX = a[2] < b[0] || b[2] < a[0];
      if (disjointX && yOverlap >= minH * 0.5) {
        return true;
      }
    }
  }
  return false;
}

/**
 * 複雑レイアウト・スライド・多分割ページのページ丸ごと画像化フォールバック要否を判定する。
 */
export function shouldFallbackToWholePage(
  drafts: DraftBlock[],
  pageWidth: number,
  pageHeight: number
): boolean {
  if (drafts.length <= 1) return false;
  const pageArea = Math.max(1, pageWidth * pageHeight);
  const imageDrafts = drafts.filter(d => d.evaluation.extraction_mode === 'image');
  const textDrafts = drafts.filter(d => d.evaluation.extraction_mode === 'text');
  const visualOrMixedImages = imageDrafts.filter(d => d.parser_meta.type !== 'text');
  const totalImageArea = imageDrafts.reduce((sum, d) => sum + bboxArea(d.bbox), 0);
  const contentBBox = drafts.reduce<BBox>((acc, d) => mergeBBoxes(acc, d.bbox), drafts[0].bbox);
  const contentArea = Math.max(1, bboxArea(contentBBox));

  const hasSideBySideTextWithVisuals = hasSideBySideBodyTextWithVisuals(
    imageDrafts,
    textDrafts,
    pageHeight
  );
  const isLandscapeSlide =
    pageWidth > pageHeight &&
    (imageDrafts.length >= 2 ||
      (imageDrafts.length >= 1 && safePositiveDiv(totalImageArea, pageArea, 0) >= 0.25));

  return (
    imageDrafts.length >= 5 ||
    visualOrMixedImages.length >= 3 ||
    (imageDrafts.length >= 2 &&
      (safePositiveDiv(totalImageArea, pageArea, 0) >= 0.42 ||
        (safePositiveDiv(contentArea, pageArea, 0) >= 0.35 &&
          safePositiveDiv(totalImageArea, contentArea, 0) >= 0.65))) ||
    hasSideBySideTextWithVisuals ||
    isLandscapeSlide
  );
}
