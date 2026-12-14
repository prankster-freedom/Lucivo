// Web 版 JPEG XL オンデマンドフォールバックデコーダ（js/jxl-decoder.js → window.LucivoJxlDecoder）
// ネイティブで .jxl を描画できないブラウザ（Edge 等）で <img> の読み込みが失敗したときだけ遅延ロードされる。

import jxlDecoderFactory from '@jsquash/jxl/codec/dec/jxl_dec.js';
import { initEmscriptenModule } from '@jsquash/jxl/utils.js';
import { assetUrl } from '../ui/asset-url';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let decoderModulePromise: Promise<any> | null = null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getJxlDecoderModule(): Promise<any> {
  if (!decoderModulePromise) {
    decoderModulePromise = (async () => {
      const wasmUrl = new URL(assetUrl('js/pdf2md/jxl_dec.wasm'), document.baseURI).href;
      const response = await fetch(wasmUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch jxl_dec.wasm: HTTP ${response.status}`);
      }
      const wasmBytes = await response.arrayBuffer();
      const wasmModule = await WebAssembly.compile(wasmBytes);
      return initEmscriptenModule(jxlDecoderFactory, wasmModule, { locateFile: (p: string) => p });
    })().catch(err => {
      decoderModulePromise = null;
      throw err;
    });
  }
  return decoderModulePromise;
}

async function imageDataToPngBlobUrl(imageData: ImageData): Promise<string | null> {
  const canvas = document.createElement('canvas');
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(imageData, 0, 0);
  const blob = await new Promise<Blob | null>(resolve => {
    canvas.toBlob(result => resolve(result), 'image/png');
  });
  return blob ? URL.createObjectURL(blob) : null;
}

export async function decodeJxlBytesToBlobUrl(bytes: ArrayBuffer | Uint8Array): Promise<string | null> {
  const buffer = bytes instanceof Uint8Array
    ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    : bytes;
  const mod = await getJxlDecoderModule();
  const decoded: ImageData | null = mod.decode(buffer);
  if (!decoded || !decoded.width || !decoded.height) return null;
  return imageDataToPngBlobUrl(decoded);
}

export const LucivoJxlDecoder = {
  decodeJxlBytesToBlobUrl
};

if (typeof window !== 'undefined') {
  window.LucivoJxlDecoder = LucivoJxlDecoder;
}
