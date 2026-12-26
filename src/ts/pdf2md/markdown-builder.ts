// Stage 4: 軽量 Markdown Builder および metadata.json 生成（DD-PDF2MD-060）

import type {
  ConvertSummaryMetadata,
  FallbackReason,
  IrBlock,
  OcrTargetEntry,
  PageIr,
  RasterImageFormat,
} from './types';

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeMarkdownHeadingText(text: string): string {
  return text.replace(/^#+\s*/, '').replace(/\r?\n+/g, ' ').trim();
}

function buildAltText(page: number, blockOrder: number, reason: FallbackReason, ocrStatus: string): string {
  if (reason === 'vector_figure' || reason === 'raster_figure') {
    return `Page ${page} Figure ${blockOrder}`;
  }
  const suffix = ocrStatus === 'pending' ? ' (OCR Pending)' : '';
  return `Page ${page} Block ${blockOrder}${suffix}`;
}

function renderImageTag(page: number, block: IrBlock): string {
  if (block.evaluation.extraction_mode !== 'image' || !block.asset) {
    return '';
  }
  const { ocr_status, reason } = block.evaluation;
  const alt = buildAltText(page, block.reading_order, reason, ocr_status);
  const bboxStr = block.bbox.map(n => Math.round(n)).join(',');
  return (
    `<img src="${escapeHtmlAttr(block.asset.path)}" ` +
    `alt="${escapeHtmlAttr(alt)}" ` +
    `data-ocr-status="${escapeHtmlAttr(ocr_status)}" ` +
    `data-reason="${escapeHtmlAttr(reason)}" ` +
    `data-page="${page}" ` +
    `data-bbox="${escapeHtmlAttr(bboxStr)}" />`
  );
}

function escapeTocListPrefix(text: string): string {
  // CommonMark では "- 1. foo" がネストした <ol> になるため "1\. foo" にエスケープする
  return text.replace(/^(\d{1,3})\.(\s+)/, '$1\\.$2');
}

function formatTocItemContent(content: string, emphasis: boolean): string {
  const trimmed = content.trim();
  if (!emphasis) {
    return escapeTocListPrefix(trimmed);
  }
  const leaderMatch = trimmed.match(/^(.*?)(\s+\.\.\.\s+\S.*)$/);
  if (leaderMatch) {
    const title = leaderMatch[1].trim();
    const tail = leaderMatch[2];
    if (title) {
      return `**${title}**${tail}`;
    }
  }
  return `**${trimmed}**`;
}

/**
 * 解決済み PageIr 配列から FR-FILEIO-006 の整形規則に準拠した Markdown 文字列と metadata.json 用データを構築する。
 */
export function buildMarkdownAndMetadata(
  pages: PageIr[],
  options: {
    sourceName: string;
    markdownFileName: string;
    defaultImageFormat: RasterImageFormat;
  }
): { markdown: string; metadata: ConvertSummaryMetadata } {
  const sections: string[] = [];
  let textBlocks = 0;
  let imageBlocks = 0;
  let ocrPendingBlocks = 0;
  let ocrOptionalBlocks = 0;
  const ocrTargets: OcrTargetEntry[] = [];

  let activeListBuffer: string[] = [];
  let activeListKind: 'ordered' | 'unordered' | 'toc' | null = null;
  let orderedCounter = 1;

  const flushList = (): void => {
    if (activeListBuffer.length > 0) {
      sections.push(activeListBuffer.join('\n'));
      activeListBuffer = [];
      activeListKind = null;
      orderedCounter = 1;
    }
  };

  for (const pageIr of pages) {
    for (const block of pageIr.blocks) {
      if (block.evaluation.extraction_mode === 'text') {
        textBlocks += 1;
        const content = (block.content || '').trim();
        if (!content) continue;

        if (block.evaluation.semantic_type === 'toc_item') {
          if (activeListKind !== null && activeListKind !== 'toc') {
            flushList();
          }
          activeListKind = 'toc';
          const indentLevel = Math.min(5, Math.max(0, block.evaluation.indent_level ?? 0));
          const indent = '  '.repeat(indentLevel);
          const formatted = formatTocItemContent(content, Boolean(block.evaluation.toc_emphasis));
          activeListBuffer.push(`${indent}- ${formatted}`);
        } else if (block.evaluation.semantic_type === 'list_item') {
          const isOrdered = Boolean(block.evaluation.list_ordered);
          const nextKind = isOrdered ? 'ordered' : 'unordered';
          if (activeListKind !== null && activeListKind !== nextKind) {
            flushList();
          }
          activeListKind = nextKind;
          if (isOrdered) {
            const explicitStart = block.evaluation.list_start;
            if (typeof explicitStart === 'number' && Number.isFinite(explicitStart) && explicitStart > 0) {
              orderedCounter = explicitStart;
            }
            activeListBuffer.push(`${orderedCounter}. ${content}`);
            orderedCounter += 1;
          } else {
            const indentLevel = Math.min(5, Math.max(0, block.evaluation.indent_level ?? 0));
            const indent = '  '.repeat(indentLevel);
            activeListBuffer.push(`${indent}- ${content}`);
          }
        } else {
          flushList();
          if (block.evaluation.semantic_type === 'heading') {
            const level = block.evaluation.heading_level || 2;
            const hashes = '#'.repeat(Math.min(6, Math.max(1, level)));
            sections.push(`${hashes} ${escapeMarkdownHeadingText(content)}`);
          } else {
            sections.push(content);
          }
        }
      } else if (block.asset) {
        flushList();
        imageBlocks += 1;
        if (block.evaluation.ocr_status === 'pending') {
          ocrPendingBlocks += 1;
        } else {
          ocrOptionalBlocks += 1;
        }
        ocrTargets.push({
          id: block.id,
          page: pageIr.page,
          path: block.asset.path,
          format: block.asset.format,
          ocr_status: block.evaluation.ocr_status,
          reason: block.evaluation.reason,
          bbox: block.bbox,
        });
        const tag = renderImageTag(pageIr.page, block);
        if (tag) {
          sections.push(tag);
        }
      }
    }
    // 目次リストは複数ページにまたがって連続するためフラッシュしない
    if (activeListKind !== 'toc') {
      flushList();
    }
  }
  flushList();

  const body = sections.join('\n\n').trim();
  const markdown = body.length > 0 ? `${body}\n` : '';

  const metadata: ConvertSummaryMetadata = {
    schema_version: '1.0',
    source_name: options.sourceName,
    markdown_file: options.markdownFileName,
    total_pages: pages.length,
    default_image_format: options.defaultImageFormat,
    summary: {
      text_blocks: textBlocks,
      image_blocks: imageBlocks,
      ocr_pending_blocks: ocrPendingBlocks,
      ocr_optional_blocks: ocrOptionalBlocks,
    },
    ocr_targets: ocrTargets,
    pages,
  };

  return { markdown, metadata };
}
