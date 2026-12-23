// Stage 0: PDF to Markdown パイプライン Orchestrator（進捗管理・キャンセル・仮想ファイル構築、DD-PDF2MD-020）

import { evaluatePage } from './evaluator';
import { buildMarkdownAndMetadata } from './markdown-builder';
import { resolveTargetPages } from './page-range';
import type {
  ConvertOptions,
  ConvertResult,
  IImageEncoder,
  IPdfParser,
  PageIr,
  RasterImageFormat,
  VirtualFile,
} from './types';

export function sanitizeBaseName(sourceName: string): string {
  const withoutDir = sourceName.replace(/^.*[/\\]/, '');
  const withoutExt = withoutDir.replace(/\.pdf$/i, '');
  let out = '';
  for (let i = 0; i < withoutExt.length; i += 1) {
    const ch = withoutExt[i];
    const code = ch.charCodeAt(0);
    if (code < 0x20 || '<>:"/\\|?*'.includes(ch)) {
      out += '_';
    } else {
      out += ch;
    }
  }
  return out.trim() || 'document';
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error('PDF conversion was aborted.');
    err.name = 'AbortError';
    throw err;
  }
}

export interface OrchestratorDeps {
  parser: IPdfParser;
  encoder: IImageEncoder;
}

export class Pdf2MdOrchestrator {
  private readonly parser: IPdfParser;
  private readonly encoder: IImageEncoder;

  constructor(deps: OrchestratorDeps) {
    this.parser = deps.parser;
    this.encoder = deps.encoder;
  }

  async convert(pdfData: Uint8Array, options: ConvertOptions = {}): Promise<ConvertResult> {
    const sourceName = options.sourceName || 'input.pdf';
    const baseName = options.baseName || sanitizeBaseName(sourceName);
    const markdownPath = `${baseName}.md`;
    const defaultImageFormat: RasterImageFormat = options.defaultImageFormat || 'jxl';
    const enableSvgExtraction = options.enableSvgExtraction !== false;
    const renderDpi = options.renderDpi ?? 144;
    const includeMetadata = options.includeMetadata !== false;

    throwIfAborted(options.signal);
    options.onProgress?.({ phase: 'opening', currentPage: 0, totalPages: 0 });

    const session = await this.parser.open(pdfData);
    try {
      const totalDocPages = session.pageCount;
      const targetPages = resolveTargetPages(totalDocPages, options);
      if (Array.isArray(options.pages) && options.pages.length > 0 && targetPages.length === 0) {
        throw new RangeError(`No valid pages in range for document with ${totalDocPages} page(s).`);
      }
      const targetTotal = targetPages.length;

      const resolvedPages: PageIr[] = [];
      const assetFiles: VirtualFile[] = [];

      for (let i = 0; i < targetPages.length; i += 1) {
        const pageNum = targetPages[i];
        throwIfAborted(options.signal);
        const progressIndex = i + 1;
        options.onProgress?.({
          phase: 'parsing',
          currentPage: progressIndex,
          totalPages: targetTotal,
        });

        const rawPage = await session.parsePage(pageNum);
        throwIfAborted(options.signal);

        const pageIr = evaluatePage(rawPage, {
          sourceName,
          defaultImageFormat,
          enableSvgExtraction,
        });

        options.onProgress?.({
          phase: 'encoding',
          currentPage: progressIndex,
          totalPages: targetTotal,
        });

        for (const block of pageIr.blocks) {
          if (block.evaluation.extraction_mode !== 'image') continue;
          throwIfAborted(options.signal);

          if (block.evaluation.preferred_format === 'svg') {
            const svgText = session.extractSvg(pageNum, block.bbox, rawPage);
            if (svgText) {
              const relPath = `./assets/${block.id}.svg`;
              const cleanPath = `assets/${block.id}.svg`;
              const ptW = Math.max(16, Math.round(block.bbox[2] - block.bbox[0]));
              const ptH = Math.max(16, Math.round(block.bbox[3] - block.bbox[1]));
              block.asset = {
                path: relPath,
                format: 'svg',
                width: ptW,
                height: ptH,
              };
              assetFiles.push({
                path: cleanPath,
                data: svgText,
                mimeType: 'image/svg+xml',
              });
              continue;
            }
          }

          // ラスタ切り出し（JPEG XL または可逆 WebP）
          const rasterFormat: RasterImageFormat =
            block.evaluation.preferred_format === 'webp'
              ? 'webp'
              : block.evaluation.preferred_format === 'jxl'
                ? 'jxl'
                : defaultImageFormat;
          const bitmap = await session.renderRegion(pageNum, block.bbox, renderDpi, rawPage);
          throwIfAborted(options.signal);

          const encoded = await this.encoder.encode(bitmap, rasterFormat, { lossless: true });
          const relPath = `./assets/${block.id}.${rasterFormat}`;
          const cleanPath = `assets/${block.id}.${rasterFormat}`;
          block.asset = {
            path: relPath,
            format: rasterFormat,
            width: bitmap.width,
            height: bitmap.height,
          };
          assetFiles.push({
            path: cleanPath,
            data: encoded,
            mimeType: rasterFormat === 'jxl' ? 'image/jxl' : 'image/webp',
          });
        }

        resolvedPages.push(pageIr);
      }

      throwIfAborted(options.signal);
      options.onProgress?.({
        phase: 'building',
        currentPage: targetTotal,
        totalPages: targetTotal,
      });

      const { markdown, metadata } = buildMarkdownAndMetadata(resolvedPages, {
        sourceName,
        markdownFileName: markdownPath,
        defaultImageFormat,
      });

      const files: VirtualFile[] = [
        {
          path: markdownPath,
          data: markdown,
          mimeType: 'text/markdown',
        },
      ];
      if (includeMetadata) {
        files.push({
          path: 'metadata.json',
          data: `${JSON.stringify(metadata, null, 2)}\n`,
          mimeType: 'application/json',
        });
      }
      files.push(...assetFiles);

      options.onProgress?.({
        phase: 'done',
        currentPage: targetTotal,
        totalPages: targetTotal,
      });

      return {
        markdownPath,
        markdown,
        metadata,
        files,
      };
    } finally {
      await session.close();
    }
  }
}
