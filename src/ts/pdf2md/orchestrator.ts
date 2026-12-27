// Stage 0: PDF to Markdown パイプライン Orchestrator（進捗管理・キャンセル・仮想ファイル構築、DD-PDF2MD-020）

import { evaluatePage, postProcessDocumentPages } from './evaluator';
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

    // PDF 読み込みと並行して WASM エンコーダを先読み・コンパイルする
    void this.encoder.warmup?.(defaultImageFormat).catch(() => {});

    const session = await this.parser.open(pdfData);
    const pendingEncodes: Array<Promise<void>> = [];
    const inFlight = new Set<Promise<void>>();
    try {
      throwIfAborted(options.signal);
      const totalDocPages = session.pageCount;
      const targetPages = resolveTargetPages(totalDocPages, options);
      if (Array.isArray(options.pages) && options.pages.length > 0 && targetPages.length === 0) {
        throw new RangeError(`No valid pages in range for document with ${totalDocPages} page(s).`);
      }
      const targetTotal = targetPages.length;

      const onAssetReady = options.onAssetReady;
      const resolvedPages: PageIr[] = [];
      const assetSlots: Array<VirtualFile | null> = [];
      const maxInFlight = Math.max(1, (this.encoder.concurrency ?? 1) + 1);
      let firstEncodeError: unknown = null;

      const scheduleEncode = (task: () => Promise<void>): Promise<void> => {
        const p = task().catch(err => {
          if (firstEncodeError === null) firstEncodeError = err;
        });
        pendingEncodes.push(p);
        inFlight.add(p);
        void p.finally(() => {
          inFlight.delete(p);
        });
        return p;
      };

      for (let i = 0; i < targetPages.length; i += 1) {
        if (firstEncodeError !== null) throw firstEncodeError;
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

        const rasterTargets: Array<{
          block: (typeof pageIr.blocks)[number];
          format: RasterImageFormat;
          slotIndex: number;
        }> = [];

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
              const svgFile: VirtualFile = {
                path: cleanPath,
                data: svgText,
                mimeType: 'image/svg+xml',
              };
              if (onAssetReady) {
                await onAssetReady(svgFile);
              } else {
                assetSlots.push(svgFile);
              }
              continue;
            }
          }

          const rasterFormat: RasterImageFormat =
            block.evaluation.preferred_format === 'webp'
              ? 'webp'
              : block.evaluation.preferred_format === 'jxl'
                ? 'jxl'
                : defaultImageFormat;
          const slotIndex = onAssetReady ? -1 : assetSlots.length;
          if (!onAssetReady) {
            assetSlots.push(null);
          }
          rasterTargets.push({ block, format: rasterFormat, slotIndex });
        }

        if (rasterTargets.length > 0) {
          const bboxes = rasterTargets.map(t => t.block.bbox);
          const bitmaps =
            rasterTargets.length > 1 && typeof session.renderRegions === 'function'
              ? await session.renderRegions(pageNum, bboxes, renderDpi, rawPage)
              : await (async () => {
                  const list = [];
                  for (const target of rasterTargets) {
                    throwIfAborted(options.signal);
                    list.push(await session.renderRegion(pageNum, target.block.bbox, renderDpi, rawPage));
                  }
                  return list;
                })();
          throwIfAborted(options.signal);

          for (let k = 0; k < rasterTargets.length; k += 1) {
            if (firstEncodeError !== null) throw firstEncodeError;
            while (inFlight.size >= maxInFlight) {
              await Promise.race(inFlight);
              throwIfAborted(options.signal);
              if (firstEncodeError !== null) throw firstEncodeError;
            }

            const { block, format: rasterFormat, slotIndex } = rasterTargets[k];
            const bitmap = bitmaps[k];
            const relPath = `./assets/${block.id}.${rasterFormat}`;
            const cleanPath = `assets/${block.id}.${rasterFormat}`;
            block.asset = {
              path: relPath,
              format: rasterFormat,
              width: bitmap.width,
              height: bitmap.height,
            };

            scheduleEncode(async () => {
              throwIfAborted(options.signal);
              const encoded = await this.encoder.encode(bitmap, rasterFormat, { lossless: true });
              const assetFile: VirtualFile = {
                path: cleanPath,
                data: encoded,
                mimeType: rasterFormat === 'jxl' ? 'image/jxl' : 'image/webp',
              };
              if (onAssetReady) {
                await onAssetReady(assetFile);
              } else {
                assetSlots[slotIndex] = assetFile;
              }
            });
          }
        }

        session.cleanupPage?.(pageNum);
        resolvedPages.push(pageIr);
      }

      if (pendingEncodes.length > 0) {
        await Promise.all(pendingEncodes);
      }
      if (firstEncodeError !== null) throw firstEncodeError;
      throwIfAborted(options.signal);

      const assetFiles: VirtualFile[] = assetSlots.filter((f): f is VirtualFile => f !== null);

      options.onProgress?.({
        phase: 'building',
        currentPage: targetTotal,
        totalPages: targetTotal,
      });

      postProcessDocumentPages(resolvedPages);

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
      for (const assetFile of assetFiles) {
        files.push(assetFile);
      }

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
      if (pendingEncodes.length > 0) {
        await Promise.allSettled(pendingEncodes);
      }
      await session.close();
    }
  }
}
