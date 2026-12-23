// VS Code 拡張版 PDF to Markdown 変換用 Webview ランナー（out/pdf2md/pdf2md-webview.js、DD-PDF2MD-086）
// Chromium の実 Canvas 2D で pdfjs-dist の page.render() を実行し、日本語・埋め込みフォント・数式を含め
// Web 版と同一品質で .jxl / .webp / .svg を切り出す。

import { PdfJsAdapter } from './adapters/pdfjs-adapter';
import { WasmImageEncoder, type WasmFileName } from './adapters/wasm-image-encoder';
import { Pdf2MdOrchestrator } from './orchestrator';
import type { ConvertProgress, RasterImageFormat } from './types';

interface VsCodeApi {
  postMessage: (message: unknown) => void;
}

interface ConvertRequestMessage {
  type: 'convert';
  pdfUrl: string;
  sourceName: string;
  defaultImageFormat: RasterImageFormat;
  wasmBaseUrl: string;
  cMapUrl: string;
  standardFontDataUrl: string;
  pages?: number[];
  pageRange?: { start?: number; end?: number };
}

declare const acquireVsCodeApi: () => VsCodeApi;

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    let str = '';
    for (let j = 0; j < slice.length; j += 1) {
      str += String.fromCharCode(slice[j]);
    }
    parts.push(str);
  }
  return btoa(parts.join(''));
}

function setStatusText(text: string): void {
  const el = document.getElementById('status');
  if (el) el.textContent = text;
}

const vscode = acquireVsCodeApi();
let activeController: AbortController | null = null;

window.addEventListener('message', async event => {
  const msg = event.data as ConvertRequestMessage | { type: 'cancel' } | null;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'cancel') {
    activeController?.abort();
    return;
  }

  if (msg.type !== 'convert') return;

  const controller = new AbortController();
  activeController = controller;

  try {
    setStatusText(`Loading ${msg.sourceName}…`);
    const pdfRes = await fetch(msg.pdfUrl);
    if (!pdfRes.ok) {
      throw new Error(`Failed to fetch PDF: HTTP ${pdfRes.status}`);
    }
    const pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());

    const parser = new PdfJsAdapter({
      cMapUrl: msg.cMapUrl,
      standardFontDataUrl: msg.standardFontDataUrl,
    });
    const encoder = new WasmImageEncoder(async (fileName: WasmFileName) => {
      const targetUrl = new URL(fileName, msg.wasmBaseUrl).href;
      const res = await fetch(targetUrl);
      if (!res.ok) {
        throw new Error(`Failed to fetch WASM (${fileName}): HTTP ${res.status}`);
      }
      return res.arrayBuffer();
    });

    const orchestrator = new Pdf2MdOrchestrator({ parser, encoder });
    const result = await orchestrator.convert(pdfBytes, {
      sourceName: msg.sourceName,
      defaultImageFormat: msg.defaultImageFormat === 'webp' ? 'webp' : 'jxl',
      pages: msg.pages,
      pageRange: msg.pageRange,
      signal: controller.signal,
      onProgress: (progress: ConvertProgress) => {
        if (progress.totalPages > 0) {
          setStatusText(`Converting ${msg.sourceName} (${progress.currentPage} / ${progress.totalPages})…`);
        }
        vscode.postMessage({ type: 'progress', progress });
      },
    });

    const serializedFiles = result.files.map(vf => (
      typeof vf.data === 'string'
        ? { path: vf.path, text: vf.data, mimeType: vf.mimeType }
        : { path: vf.path, dataBase64: uint8ToBase64(vf.data), mimeType: vf.mimeType }
    ));

    vscode.postMessage({
      type: 'result',
      result: {
        markdownPath: result.markdownPath,
        metadata: result.metadata,
        files: serializedFiles,
      },
    });
  } catch (err: any) {
    vscode.postMessage({
      type: 'error',
      name: String(err?.name || 'Error'),
      message: String(err?.message || err || 'Unknown PDF conversion error'),
    });
  } finally {
    if (activeController === controller) {
      activeController = null;
    }
  }
});

vscode.postMessage({ type: 'ready' });
