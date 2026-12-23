// Stage 3b: @jsquash/webp・@jsquash/jxl (WASM) を用いた Image Encoder Adapter（DD-PDF2MD-050）

import jxlModuleFactory from '@jsquash/jxl/codec/enc/jxl_enc.js';
import { defaultOptions as jxlDefaults } from '@jsquash/jxl/meta.js';
import webpModuleFactory from '@jsquash/webp/codec/enc/webp_enc.js';
import { defaultOptions as webpDefaults } from '@jsquash/webp/meta.js';
import { initEmscriptenModule } from '@jsquash/webp/utils.js';
import type { EncodeOptions, IImageEncoder, RasterImageFormat, RgbaBitmap } from '../types';

export type WasmFileName = 'webp_enc.wasm' | 'jxl_enc.wasm';
export type WasmBinaryLoader = (fileName: WasmFileName) => Promise<ArrayBuffer | Uint8Array>;

export class WasmImageEncoder implements IImageEncoder {
  private readonly loadWasmBytes: WasmBinaryLoader;
  private webpInstancePromise: Promise<any> | null = null;
  private jxlInstancePromise: Promise<any> | null = null;

  constructor(loadWasmBytes: WasmBinaryLoader) {
    this.loadWasmBytes = loadWasmBytes;
  }

  private async getWebpModule(): Promise<any> {
    if (!this.webpInstancePromise) {
      this.webpInstancePromise = (async () => {
        const bytes = await this.loadWasmBytes('webp_enc.wasm');
        const wasmModule = await WebAssembly.compile(bytes as BufferSource);
        return initEmscriptenModule(webpModuleFactory, wasmModule, { locateFile: (p: string) => p });
      })();
    }
    return this.webpInstancePromise;
  }

  private async getJxlModule(): Promise<any> {
    if (!this.jxlInstancePromise) {
      this.jxlInstancePromise = (async () => {
        const bytes = await this.loadWasmBytes('jxl_enc.wasm');
        const wasmModule = await WebAssembly.compile(bytes as BufferSource);
        return initEmscriptenModule(jxlModuleFactory, wasmModule, { locateFile: (p: string) => p });
      })();
    }
    return this.jxlInstancePromise;
  }

  async warmup(format: RasterImageFormat): Promise<void> {
    if (format === 'webp') {
      await this.getWebpModule();
    } else {
      await this.getJxlModule();
    }
  }

  async encode(
    bitmap: RgbaBitmap,
    format: RasterImageFormat,
    options: EncodeOptions = {}
  ): Promise<Uint8Array> {
    const lossless = options.lossless !== false; // 既定で文字劣化ゼロの可逆圧縮（Lossless）
    if (format === 'webp') {
      const mod = await this.getWebpModule();
      const webpOpts = {
        ...webpDefaults,
        lossless: lossless ? 1 : 0,
        quality: options.quality ?? (lossless ? 50 : 85),
        method: options.method ?? (lossless ? 2 : 4),
        exact: lossless ? 1 : 0,
      };
      const result = mod.encode(bitmap.data, bitmap.width, bitmap.height, webpOpts);
      if (!result) {
        throw new Error('WebP WASM encoding failed.');
      }
      return new Uint8Array(result.buffer, result.byteOffset, result.byteLength).slice();
    }

    const mod = await this.getJxlModule();
    const jxlOpts = {
      ...jxlDefaults,
      effort: options.effort ?? 2,
      lossless,
      quality: lossless ? 100 : (options.quality ?? 85),
      lossyModular: false,
      lossyPalette: false,
    };
    const result = mod.encode(bitmap.data, bitmap.width, bitmap.height, jxlOpts);
    if (!result) {
      throw new Error('JPEG XL WASM encoding failed.');
    }
    return new Uint8Array(result.buffer, result.byteOffset, result.byteLength).slice();
  }
}
