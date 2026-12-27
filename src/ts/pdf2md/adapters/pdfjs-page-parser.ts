// Stage 1 補助: PDF.js テキスト行抽出・オペレータリスト走査（DD-PDF2MD-040）

import { mergeBBoxes, normalizeBBox, roundCoord } from '../geometry';
import type { BBox, RawTextLine, RawVisualRegion, RgbaBitmap, VectorPathSpec } from '../types';
import {
  DEFAULT_PDF_IMAGE_KIND,
  clusterVectorPaths,
  convertPdfJsImageToRgba,
  decodeDrawOpsSubPaths,
  filterEdgeLogoVectorRegions,
  filterHeaderFooterVectorRules,
  multiplyMatrix,
  normalizeColorArg,
  projectUnitRect,
  type Matrix2D,
  type PdfImageKind,
} from './pdfjs-graphics';

export interface ProjectedTextItem {
  str: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  fontSize: number;
  fontName: string;
  hasEOL: boolean;
}

export interface GraphicsState {
  ctm: Matrix2D;
  strokeColor: string;
  fillColor: string;
  lineWidth: number;
}

export type PdfOperatorMap = Record<string, number>;

export interface OperatorListParseOptions {
  baseTransform: Matrix2D;
  pageW: number;
  pageH: number;
  ops: PdfOperatorMap;
  imageKind?: PdfImageKind;
  shouldExtractRasterBitmap: boolean;
  resolveImageObj?: (objId: string) => any;
  hasInitialVisualContent: boolean;
}

export interface OperatorListParseResult {
  visualRegions: RawVisualRegion[];
  hasVisualContent: boolean;
}

export function projectTextContentItems(
  items: any[],
  convertToViewportPoint: (x: number, y: number) => [number, number]
): ProjectedTextItem[] {
  const rawItems: ProjectedTextItem[] = [];
  for (const item of items || []) {
    if (typeof item.str !== 'string') continue;
    if (item.str.length === 0 && !item.hasEOL) continue;
    const tr: number[] = item.transform || [10, 0, 0, 10, 0, 0];
    const fontSize = Math.max(
      4,
      Math.hypot(tr[2], tr[3]) || Math.hypot(tr[0], tr[1]) || Number(item.height) || 10
    );
    const [vx, vy] = convertToViewportPoint(tr[4], tr[5]);
    const advW = Math.max(fontSize * 0.4, Math.abs(Number(item.width) || item.str.length * fontSize * 0.5));
    const yTop = vy - fontSize * 0.85;
    const yBottom = vy + fontSize * 0.2;
    rawItems.push({
      str: item.str,
      x0: vx,
      y0: Math.min(yTop, yBottom),
      x1: vx + advW,
      y1: Math.max(yTop, yBottom),
      fontSize,
      fontName: String(item.fontName || 'default'),
      hasEOL: Boolean(item.hasEOL),
    });
  }
  return rawItems;
}

export function groupTextItemsIntoLines(
  rawItems: ProjectedTextItem[],
  pageW: number,
  pageH: number
): RawTextLine[] {
  // 同一行内で右→左（X降順）に出現するテキストが1文字ずつ分割されないよう、Y帯ごとに行内X昇順へ整列する
  const orderedItems = [...rawItems];
  orderedItems.sort((a, b) => {
    const tol = Math.max(2.5, Math.min(a.fontSize, b.fontSize) * 0.45);
    if (Math.abs(a.y0 - b.y0) <= tol) {
      return a.x0 - b.x0;
    }
    return a.y0 - b.y0;
  });

  // Y座標が近い連続アイテムを行にまとめる
  const textLines: RawTextLine[] = [];
  let currentLine: {
    parts: string[];
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    lastX1: number;
    fontSize: number;
    fontName: string;
    columnGaps: number;
  } | null = null;

  const flushCurrentLine = (): void => {
    if (!currentLine) return;
    const fullText = currentLine.parts.join('');
    if (fullText.trim().length > 0) {
      // 非埋め込み標準フォント（例: Adobe-Japan1 CID フォント）では fontObj.missingFile が true になるが、
      // PDF.js の CMap により Unicode 文字列は正常抽出されるため、missingFile は ToUnicode 欠損とみなさない。
      // 実際の文字化けは Evaluator 側の computeGarbledRatio で判定する。
      textLines.push({
        text: fullText,
        bbox: normalizeBBox(
          [currentLine.x0, currentLine.y0, currentLine.x1, currentLine.y1],
          pageW,
          pageH
        ),
        fontSize: roundCoord(currentLine.fontSize),
        fontName: currentLine.fontName,
        hasToUnicode: true,
        columnGaps: currentLine.columnGaps,
      });
    }
    currentLine = null;
  };

  for (const it of orderedItems) {
    if (!currentLine) {
      if (it.str.length > 0) {
        currentLine = {
          parts: [it.str],
          x0: it.x0,
          y0: it.y0,
          x1: it.x1,
          y1: it.y1,
          lastX1: it.x1,
          fontSize: it.fontSize,
          fontName: it.fontName,
          columnGaps: 0,
        };
      }
      continue;
    }

    const sameRow = Math.abs(it.y0 - currentLine.y0) <= Math.max(2.5, currentLine.fontSize * 0.45);
    const gap = it.x0 - currentLine.lastX1;

    if (sameRow && gap >= -currentLine.fontSize * 0.8) {
      if (gap > currentLine.fontSize * 2.5) {
        currentLine.columnGaps += 1;
        currentLine.parts.push('   ', it.str);
      } else if (
        gap > currentLine.fontSize * 0.22 &&
        !currentLine.parts[currentLine.parts.length - 1]?.endsWith(' ') &&
        !it.str.startsWith(' ')
      ) {
        currentLine.parts.push(' ', it.str);
      } else {
        currentLine.parts.push(it.str);
      }
      currentLine.x0 = Math.min(currentLine.x0, it.x0);
      currentLine.y0 = Math.min(currentLine.y0, it.y0);
      currentLine.x1 = Math.max(currentLine.x1, it.x1);
      currentLine.y1 = Math.max(currentLine.y1, it.y1);
      currentLine.lastX1 = Math.max(currentLine.lastX1, it.x1);
      currentLine.fontSize = Math.max(currentLine.fontSize, it.fontSize);
    } else {
      flushCurrentLine();
      if (it.str.length > 0) {
        currentLine = {
          parts: [it.str],
          x0: it.x0,
          y0: it.y0,
          x1: it.x1,
          y1: it.y1,
          lastX1: it.x1,
          fontSize: it.fontSize,
          fontName: it.fontName,
          columnGaps: 0,
        };
      }
    }
  }
  flushCurrentLine();

  return textLines;
}

export function extractTextLinesFromContent(
  textContent: { items?: any[] },
  viewport: { convertToViewportPoint(x: number, y: number): [number, number] },
  pageW: number,
  pageH: number
): RawTextLine[] {
  const rawItems = projectTextContentItems(textContent.items || [], (x, y) =>
    viewport.convertToViewportPoint(x, y)
  );
  return groupTextItemsIntoLines(rawItems, pageW, pageH);
}

/**
 * オペレータリスト走査（埋め込みラスタ画像 & ベクター図形パス抽出）。
 */
export function extractVisualRegionsFromOperatorList(
  opList: { fnArray?: number[]; argsArray?: any[][] },
  options: OperatorListParseOptions
): OperatorListParseResult {
  const { baseTransform, pageW, pageH, ops, shouldExtractRasterBitmap, resolveImageObj } = options;
  const imageKind = options.imageKind ?? DEFAULT_PDF_IMAGE_KIND;

  let state: GraphicsState = {
    ctm: [...baseTransform] as Matrix2D,
    strokeColor: '#000000',
    fillColor: '#000000',
    lineWidth: 1,
  };
  const stateStack: GraphicsState[] = [];
  const rasterRegions: RawVisualRegion[] = [];
  const vectorPaths: VectorPathSpec[] = [];
  let hasVisualContent = options.hasInitialVisualContent;

  const pushState = (): void => {
    stateStack.push({
      ctm: [...state.ctm] as Matrix2D,
      strokeColor: state.strokeColor,
      fillColor: state.fillColor,
      lineWidth: state.lineWidth,
    });
  };

  const popState = (): void => {
    const prev = stateStack.pop();
    if (prev) state = prev;
  };

  const fnArray: number[] = opList.fnArray || [];
  const argsArray: any[][] = opList.argsArray || [];

  for (let i = 0; i < fnArray.length; i += 1) {
    const fn = fnArray[i];
    const args = argsArray[i] || [];

    if (fn === ops.save) {
      pushState();
    } else if (fn === ops.restore) {
      popState();
    } else if (fn === ops.paintFormXObjectBegin) {
      pushState();
      const matrix = args[0];
      if (matrix && matrix.length >= 6) {
        state.ctm = multiplyMatrix(state.ctm, [
          Number(matrix[0]),
          Number(matrix[1]),
          Number(matrix[2]),
          Number(matrix[3]),
          Number(matrix[4]),
          Number(matrix[5]),
        ]);
      }
    } else if (fn === ops.paintFormXObjectEnd) {
      popState();
    } else if (fn === ops.beginGroup) {
      pushState();
    } else if (fn === ops.endGroup) {
      popState();
    } else if (fn === ops.transform && args.length >= 6) {
      state.ctm = multiplyMatrix(state.ctm, [
        Number(args[0]),
        Number(args[1]),
        Number(args[2]),
        Number(args[3]),
        Number(args[4]),
        Number(args[5]),
      ]);
    } else if (fn === ops.setLineWidth && typeof args[0] === 'number') {
      const scaleApprox = Math.hypot(state.ctm[0], state.ctm[1]) || 1;
      state.lineWidth = Math.max(0.5, Number(args[0]) * scaleApprox);
    } else if (fn === ops.setStrokeRGBColor || fn === ops.setStrokeGray || fn === ops.setStrokeColor) {
      state.strokeColor = normalizeColorArg(args);
    } else if (fn === ops.setFillRGBColor || fn === ops.setFillGray || fn === ops.setFillColor) {
      state.fillColor = normalizeColorArg(args);
    } else if (fn === ops.setStrokeTransparent) {
      state.strokeColor = 'none';
    } else if (fn === ops.setFillTransparent) {
      state.fillColor = 'none';
    } else if (
      fn === ops.showText ||
      fn === ops.showSpacedText ||
      fn === ops.nextLineShowText ||
      fn === ops.nextLineSetSpacingShowText ||
      fn === ops.shadingFill
    ) {
      hasVisualContent = true;
    } else if (
      fn === ops.paintImageXObject ||
      fn === ops.paintInlineImageXObject ||
      fn === ops.paintImageMaskXObject ||
      fn === ops.paintSolidColorImageMask
    ) {
      hasVisualContent = true;
      // PDF 画像空間の単位矩形 [0,0]-[1,1] を CTM でページ座標へ投影
      const bbox = projectUnitRect(state.ctm, pageW, pageH);

      let rasterImage: RgbaBitmap | undefined;
      if (fn !== ops.paintSolidColorImageMask && shouldExtractRasterBitmap) {
        let imgObj: any = null;
        if (fn === ops.paintInlineImageXObject) {
          imgObj = args[0];
        } else if (typeof args[0] === 'string' && resolveImageObj) {
          imgObj = resolveImageObj(args[0]);
        }
        rasterImage = convertPdfJsImageToRgba(imgObj, imageKind);
      }
      rasterRegions.push({
        kind: 'raster',
        bbox,
        ...(rasterImage ? { rasterImage } : {}),
      });
    } else if (fn === ops.paintImageXObjectRepeat && args.length >= 4) {
      hasVisualContent = true;
      const scaleX = Number(args[1]) || 1;
      const scaleY = Number(args[2]) || 1;
      const positions = args[3];
      if (positions && typeof positions.length === 'number' && positions.length >= 2) {
        let combined: BBox | null = null;
        for (let p = 0; p + 1 < positions.length; p += 2) {
          const tileCtm = multiplyMatrix(state.ctm, [
            scaleX,
            0,
            0,
            scaleY,
            Number(positions[p]),
            Number(positions[p + 1]),
          ]);
          const box = projectUnitRect(tileCtm, pageW, pageH);
          combined = combined ? mergeBBoxes(combined, box) : box;
        }
        if (combined) {
          rasterRegions.push({ kind: 'raster', bbox: combined });
        }
      }
    } else if (fn === ops.paintImageMaskXObjectRepeat && args.length >= 6) {
      hasVisualContent = true;
      const scaleX = Number(args[1]) || 1;
      const skewX = Number(args[2]) || 0;
      const skewY = Number(args[3]) || 0;
      const scaleY = Number(args[4]) || 1;
      const positions = args[5];
      if (positions && typeof positions.length === 'number' && positions.length >= 2) {
        let combined: BBox | null = null;
        for (let p = 0; p + 1 < positions.length; p += 2) {
          const tileCtm = multiplyMatrix(state.ctm, [
            scaleX,
            skewX,
            skewY,
            scaleY,
            Number(positions[p]),
            Number(positions[p + 1]),
          ]);
          const box = projectUnitRect(tileCtm, pageW, pageH);
          combined = combined ? mergeBBoxes(combined, box) : box;
        }
        if (combined) {
          rasterRegions.push({ kind: 'raster', bbox: combined });
        }
      }
    } else if (fn === ops.paintImageMaskXObjectGroup && Array.isArray(args[0])) {
      hasVisualContent = true;
      let combined: BBox | null = null;
      for (const item of args[0]) {
        const tr = item?.transform;
        const tileCtm =
          tr && tr.length >= 6
            ? multiplyMatrix(state.ctm, [
                Number(tr[0]),
                Number(tr[1]),
                Number(tr[2]),
                Number(tr[3]),
                Number(tr[4]),
                Number(tr[5]),
              ])
            : state.ctm;
        const box = projectUnitRect(tileCtm, pageW, pageH);
        combined = combined ? mergeBBoxes(combined, box) : box;
      }
      if (combined) {
        rasterRegions.push({ kind: 'raster', bbox: combined });
      }
    } else if (fn === ops.paintInlineImageXObjectGroup && Array.isArray(args[1])) {
      hasVisualContent = true;
      let combined: BBox | null = null;
      for (const entry of args[1]) {
        const tr = entry?.transform;
        const tileCtm =
          tr && tr.length >= 6
            ? multiplyMatrix(state.ctm, [
                Number(tr[0]),
                Number(tr[1]),
                Number(tr[2]),
                Number(tr[3]),
                Number(tr[4]),
                Number(tr[5]),
              ])
            : state.ctm;
        const box = projectUnitRect(tileCtm, pageW, pageH);
        combined = combined ? mergeBBoxes(combined, box) : box;
      }
      if (combined) {
        rasterRegions.push({ kind: 'raster', bbox: combined });
      }
    } else if (fn === ops.constructPath && args.length >= 2) {
      const finishOp = Number(args[0]);
      if (finishOp === ops.endPath) continue;
      const hasStroke =
        finishOp === ops.stroke ||
        finishOp === ops.closeStroke ||
        finishOp === ops.fillStroke ||
        finishOp === ops.eoFillStroke ||
        finishOp === ops.closeFillStroke ||
        finishOp === ops.closeEOFillStroke;
      const hasFill =
        finishOp === ops.fill ||
        finishOp === ops.eoFill ||
        finishOp === ops.fillStroke ||
        finishOp === ops.eoFillStroke ||
        finishOp === ops.closeFillStroke ||
        finishOp === ops.closeEOFillStroke;
      // 描画を伴わないクリッピングパス（clip / eoClip 等）はベクター図形へ混ぜない
      if (!hasStroke && !hasFill) continue;

      const dataContainer = args[1];
      const drawBuf = Array.isArray(dataContainer) ? dataContainer[0] : dataContainer;
      if (!drawBuf || typeof drawBuf.length !== 'number') continue;

      // ストローク専用パス（塗りなし）は独立した線分（例: ヘッダー罫線とフッター罫線のまとめ描画）が
      // 1 つの constructPath に入ることがあるため moveTo 単位でサブパス分割して正確な bbox を得る
      const subPaths = decodeDrawOpsSubPaths(drawBuf, state.ctm, pageW, pageH, hasStroke && !hasFill);
      if (subPaths.length === 0) continue;

      const strokeColor = hasStroke ? state.strokeColor : 'none';
      const fillColor = hasFill ? state.fillColor : 'none';
      if (strokeColor !== 'none' || fillColor !== 'none') {
        hasVisualContent = true;
      }

      for (const decoded of subPaths) {
        vectorPaths.push({
          bbox: decoded.bbox,
          commands: decoded.commands,
          strokeColor,
          fillColor,
          lineWidth: state.lineWidth,
        });
      }
    }
  }

  const figureVectorPaths = filterHeaderFooterVectorRules(vectorPaths, pageW, pageH);
  const vectorRegions = filterEdgeLogoVectorRegions(
    clusterVectorPaths(figureVectorPaths),
    pageW,
    pageH
  );

  return {
    visualRegions: [...rasterRegions, ...vectorRegions],
    hasVisualContent,
  };
}
