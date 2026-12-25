// Web 版 PDF to Markdown 非同期変換 Web Worker エントリー（js/pdf2md-worker.js、DD-PDF2MD-070）

import { inspectPdfPageLabels, PdfJsAdapter } from './adapters/pdfjs-adapter';
import { WasmImageEncoder, type WasmFileName } from './adapters/wasm-image-encoder';
import { WorkerPoolImageEncoder } from './adapters/worker-pool-encoder';
import { Pdf2MdOrchestrator } from './orchestrator';
import type { ConvertProgress, ConvertResult, IImageEncoder, PdfPageLabelsInfo, RasterImageFormat } from './types';

export interface WorkerConvertRequest {
  type: 'convert';
  requestId: number;
  pdfBytes: Uint8Array;
  sourceName: string;
  defaultImageFormat: RasterImageFormat;
  wasmBaseUrl: string;
  cMapUrl: string;
  standardFontDataUrl: string;
  pages?: number[];
  pageRange?: { start?: number; end?: number };
}

export interface WorkerInspectRequest {
  type: 'inspect';
  requestId: number;
  pdfBytes: Uint8Array;
}

export interface WorkerCancelRequest {
  type: 'cancel';
  requestId: number;
}

export type WorkerInboundMessage = WorkerConvertRequest | WorkerInspectRequest | WorkerCancelRequest;

export type WorkerOutboundMessage =
  | { type: 'progress'; requestId: number; progress: ConvertProgress }
  | { type: 'result'; requestId: number; result: ConvertResult }
  | { type: 'inspectResult'; requestId: number; info: PdfPageLabelsInfo }
  | { type: 'error'; requestId: number; name: string; message: string };

const activeControllers = new Map<number, AbortController>();
let cachedWasmBaseUrl = '';
let cachedEncoder: IImageEncoder | null = null;

function getOrCreateEncoder(wasmBaseUrl: string): IImageEncoder {
  if (cachedEncoder && cachedWasmBaseUrl === wasmBaseUrl) {
    return cachedEncoder;
  }
  cachedEncoder?.dispose?.();
  cachedWasmBaseUrl = wasmBaseUrl;
  const fallbackEncoder = new WasmImageEncoder(async (fileName: WasmFileName) => {
    const targetUrl = new URL(fileName, wasmBaseUrl).href;
    const response = await fetch(targetUrl);
    if (!response.ok) {
      throw new Error(`Failed to load WASM (${fileName}): HTTP ${response.status}`);
    }
    return response.arrayBuffer();
  });
  const encoderWorkerUrl = new URL('pdf2md-encoder-worker.js', wasmBaseUrl).href;
  cachedEncoder = new WorkerPoolImageEncoder({
    workerUrl: encoderWorkerUrl,
    wasmBaseUrl,
    fallbackEncoder,
  });
  return cachedEncoder;
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerInboundMessage>) => void) | null;
  postMessage: (message: WorkerOutboundMessage, transfer?: Transferable[]) => void;
};

workerScope.onmessage = async (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'cancel') {
    const ctrl = activeControllers.get(msg.requestId);
    if (ctrl) {
      ctrl.abort();
      activeControllers.delete(msg.requestId);
    }
    cachedEncoder?.dispose?.();
    cachedEncoder = null;
    cachedWasmBaseUrl = '';
    return;
  }

  if (msg.type === 'inspect') {
    try {
      const pdfBytes =
        msg.pdfBytes instanceof Uint8Array
          ? msg.pdfBytes
          : new Uint8Array(msg.pdfBytes as ArrayBuffer);
      const info = await inspectPdfPageLabels(pdfBytes);
      workerScope.postMessage({ type: 'inspectResult', requestId: msg.requestId, info });
    } catch (err: any) {
      workerScope.postMessage({
        type: 'error',
        requestId: msg.requestId,
        name: String(err?.name || 'Error'),
        message: String(err?.message || err || 'Unknown PDF inspect error'),
      });
    }
    return;
  }

  if (msg.type === 'convert') {
    const controller = new AbortController();
    activeControllers.set(msg.requestId, controller);
    try {
      const parser = new PdfJsAdapter({
        cMapUrl: msg.cMapUrl,
        standardFontDataUrl: msg.standardFontDataUrl,
      });
      const encoder = getOrCreateEncoder(msg.wasmBaseUrl);
      const orchestrator = new Pdf2MdOrchestrator({ parser, encoder });

      const pdfBytes =
        msg.pdfBytes instanceof Uint8Array
          ? msg.pdfBytes
          : new Uint8Array(msg.pdfBytes as ArrayBuffer);

      const result = await orchestrator.convert(pdfBytes, {
        sourceName: msg.sourceName,
        defaultImageFormat: msg.defaultImageFormat,
        pages: msg.pages,
        pageRange: msg.pageRange,
        signal: controller.signal,
        onProgress: progress => {
          workerScope.postMessage({
            type: 'progress',
            requestId: msg.requestId,
            progress,
          });
        },
      });

      const transfers: Transferable[] = [];
      for (const file of result.files) {
        if (file.data instanceof Uint8Array && file.data.buffer.byteLength > 0) {
          transfers.push(file.data.buffer);
        }
      }
      workerScope.postMessage({ type: 'result', requestId: msg.requestId, result }, transfers);
    } catch (err: any) {
      workerScope.postMessage({
        type: 'error',
        requestId: msg.requestId,
        name: String(err?.name || 'Error'),
        message: String(err?.message || err || 'Unknown PDF conversion error'),
      });
    } finally {
      activeControllers.delete(msg.requestId);
    }
  }
};
