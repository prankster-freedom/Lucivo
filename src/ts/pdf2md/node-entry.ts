// Node.js / VS Code Extension Host 用 PDF to Markdown エントリー（out/pdf2md-node.js、DD-PDF2MD-080）

import { inspectPdfPageLabels, PdfJsAdapter } from './adapters/pdfjs-adapter';
import { WasmImageEncoder, type WasmFileName } from './adapters/wasm-image-encoder';
import { Pdf2MdOrchestrator } from './orchestrator';
import type { ConvertOptions, ConvertResult, PdfPageLabelsInfo, RasterImageFormat } from './types';

export * from './index';

declare const require: (id: string) => any;
declare const process: any;
declare const __dirname: string;

// Node 20 初期マイナー版向けの process.getBuiltinModule ポリフィル（pdfjs-dist 互換）
if (typeof process !== 'undefined' && typeof process.getBuiltinModule !== 'function') {
  process.getBuiltinModule = (id: string) => require(id);
}

export interface NodeConvertOptions extends ConvertOptions {
  /** webp_enc.wasm / jxl_enc.wasm / cmaps / standard_fonts を格納したディレクトリパス */
  assetDir?: string;
}

function findRepoRoot(startDir: string): string {
  const path = require('path');
  const fs = require('fs');
  let dir = startDir;
  for (let i = 0; i < 6; i += 1) {
    if (fs.existsSync(path.join(dir, 'node_modules', 'pdfjs-dist'))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.resolve(startDir, '..', '..');
}

function resolveDefaultAssetDir(): string {
  const path = require('path');
  const fs = require('fs');
  const bundledDir = path.join(__dirname, 'pdf2md');
  if (fs.existsSync(path.join(bundledDir, 'webp_enc.wasm'))) {
    return bundledDir;
  }
  // 単体テスト等でリポジトリルートから直接実行される場合のフォールバック
  const repoRoot = findRepoRoot(__dirname);
  const publicBuiltDir = path.join(repoRoot, 'public', 'js', 'pdf2md');
  if (fs.existsSync(path.join(publicBuiltDir, 'webp_enc.wasm'))) {
    return publicBuiltDir;
  }
  return bundledDir;
}

function resolveWasmFilePath(assetDir: string, fileName: WasmFileName): string {
  const path = require('path');
  const fs = require('fs');
  const direct = path.join(assetDir, fileName);
  if (fs.existsSync(direct)) return direct;
  const repoRoot = findRepoRoot(__dirname);
  if (fileName === 'webp_enc.wasm') {
    return path.join(repoRoot, 'node_modules', '@jsquash', 'webp', 'codec', 'enc', 'webp_enc.wasm');
  }
  return path.join(repoRoot, 'node_modules', '@jsquash', 'jxl', 'codec', 'enc', 'jxl_enc.wasm');
}

function resolvePdfJsResourceDirs(assetDir: string): { cMapUrl?: string; standardFontDataUrl?: string } {
  const path = require('path');
  const fs = require('fs');
  const ensureSlash = (p: string): string => (p.endsWith('/') ? p : `${p}/`);

  let cmapsDir = path.join(assetDir, 'cmaps');
  let fontsDir = path.join(assetDir, 'standard_fonts');
  if (!fs.existsSync(cmapsDir)) {
    const nmPdfJs = path.join(findRepoRoot(__dirname), 'node_modules', 'pdfjs-dist');
    cmapsDir = path.join(nmPdfJs, 'cmaps');
    fontsDir = path.join(nmPdfJs, 'standard_fonts');
  }

  return {
    cMapUrl: fs.existsSync(cmapsDir) ? ensureSlash(cmapsDir) : undefined,
    standardFontDataUrl: fs.existsSync(fontsDir) ? ensureSlash(fontsDir) : undefined,
  };
}

const encoderCache = new Map<string, WasmImageEncoder>();

function getNodeWasmEncoder(assetDir: string): WasmImageEncoder {
  let enc = encoderCache.get(assetDir);
  if (!enc) {
    const fs = require('fs');
    enc = new WasmImageEncoder(async (fileName: WasmFileName) => {
      const filePath = resolveWasmFilePath(assetDir, fileName);
      const buf = await fs.promises.readFile(filePath);
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    });
    encoderCache.set(assetDir, enc);
  }
  return enc;
}

export async function inspectPdfPageLabelsInNode(
  pdfData: Uint8Array
): Promise<PdfPageLabelsInfo> {
  return inspectPdfPageLabels(pdfData);
}

export async function convertPdfBufferInNode(
  pdfData: Uint8Array,
  options: NodeConvertOptions = {}
): Promise<ConvertResult> {
  const assetDir = options.assetDir || resolveDefaultAssetDir();
  const { cMapUrl, standardFontDataUrl } = resolvePdfJsResourceDirs(assetDir);
  const parser = new PdfJsAdapter({
    cMapUrl,
    standardFontDataUrl,
    forceSoftwareRasterizer: true,
  });
  const encoder = getNodeWasmEncoder(assetDir);
  const orchestrator = new Pdf2MdOrchestrator({ parser, encoder });
  return orchestrator.convert(pdfData, options);
}

// worker_threads で起動された場合のワーカーエントリ処理
(function setupNodeWorkerIfApplicable() {
  try {
    const wt = require('worker_threads');
    if (wt && !wt.isMainThread && wt.parentPort && wt.workerData?.lucivoPdf2MdWorker) {
      const parentPort = wt.parentPort;
      const controller = new AbortController();

      parentPort.on('message', (msg: any) => {
        if (msg && msg.type === 'cancel') {
          controller.abort();
        }
      });

      const { pdfPath, sourceName, defaultImageFormat, assetDir, pages, pageRange } = wt.workerData as {
        pdfPath: string;
        sourceName: string;
        defaultImageFormat?: RasterImageFormat;
        assetDir?: string;
        pages?: number[];
        pageRange?: { start?: number; end?: number };
      };

      void (async () => {
        try {
          const fs = require('fs');
          const rawBuf = await fs.promises.readFile(pdfPath);
          const pdfBytes = new Uint8Array(rawBuf.buffer, rawBuf.byteOffset, rawBuf.byteLength);
          const result = await convertPdfBufferInNode(pdfBytes, {
            sourceName,
            defaultImageFormat: defaultImageFormat || 'jxl',
            assetDir,
            pages,
            pageRange,
            signal: controller.signal,
            onProgress: progress => {
              parentPort.postMessage({ type: 'progress', progress });
            },
          });
          parentPort.postMessage({ type: 'result', result });
        } catch (err: any) {
          parentPort.postMessage({
            type: 'error',
            name: String(err?.name || 'Error'),
            message: String(err?.message || err || 'Unknown error'),
          });
        }
      })();
    }
  } catch {
    // browser や worker_threads 非対応環境では何もしない
  }
})();
