// PDF to Markdown 並列画像エンコード専用 Web Worker（js/pdf2md/pdf2md-encoder-worker.js、DD-PDF2MD-050）

import { WasmImageEncoder, type WasmFileName } from './adapters/wasm-image-encoder';
import type { EncodeOptions, RasterImageFormat } from './types';

export type EncoderWorkerInboundMessage =
  | {
      type: 'warmup';
      format: RasterImageFormat;
      wasmBaseUrl: string;
    }
  | {
      type: 'encode';
      jobId: number;
      width: number;
      height: number;
      data: Uint8ClampedArray;
      format: RasterImageFormat;
      options?: EncodeOptions;
      wasmBaseUrl: string;
    };

export type EncoderWorkerOutboundMessage =
  | {
      type: 'encoded';
      jobId: number;
      bytes: Uint8Array;
    }
  | {
      type: 'error';
      jobId: number;
      message: string;
    };

let cachedWasmBaseUrl = '';
let cachedEncoder: WasmImageEncoder | null = null;

function getOrCreateEncoder(wasmBaseUrl: string): WasmImageEncoder {
  if (cachedEncoder && cachedWasmBaseUrl === wasmBaseUrl) {
    return cachedEncoder;
  }
  cachedWasmBaseUrl = wasmBaseUrl;
  cachedEncoder = new WasmImageEncoder(async (fileName: WasmFileName) => {
    const targetUrl = new URL(fileName, wasmBaseUrl).href;
    const response = await fetch(targetUrl);
    if (!response.ok) {
      throw new Error(`Failed to load WASM (${fileName}): HTTP ${response.status}`);
    }
    return response.arrayBuffer();
  });
  return cachedEncoder;
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<EncoderWorkerInboundMessage>) => void) | null;
  postMessage: (message: EncoderWorkerOutboundMessage, transfer?: Transferable[]) => void;
};

workerScope.onmessage = async (event: MessageEvent<EncoderWorkerInboundMessage>) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'warmup') {
    try {
      const encoder = getOrCreateEncoder(msg.wasmBaseUrl);
      await encoder.warmup(msg.format);
    } catch {
      // warmup 失敗は実エンコード時に再試行・通知する
    }
    return;
  }

  if (msg.type === 'encode') {
    try {
      const encoder = getOrCreateEncoder(msg.wasmBaseUrl);
      const data =
        msg.data instanceof Uint8ClampedArray
          ? msg.data
          : new Uint8ClampedArray(msg.data as ArrayBuffer);
      const bytes = await encoder.encode(
        { width: msg.width, height: msg.height, data },
        msg.format,
        msg.options
      );
      const transfer: Transferable[] =
        bytes.buffer.byteLength > 0 ? [bytes.buffer] : [];
      workerScope.postMessage({ type: 'encoded', jobId: msg.jobId, bytes }, transfer);
    } catch (err: any) {
      workerScope.postMessage({
        type: 'error',
        jobId: msg.jobId,
        message: String(err?.message || err || 'Image encoding failed in worker'),
      });
    }
  }
};
