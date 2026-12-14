// PDF2MD 用 WASM / PDF.js サブモジュール型宣言

declare module '@jsquash/webp/codec/enc/webp_enc.js' {
  const factory: (options?: Record<string, unknown>) => Promise<any>;
  export default factory;
}

declare module '@jsquash/webp/meta.js' {
  export const defaultOptions: Record<string, unknown>;
}

declare module '@jsquash/webp/utils.js' {
  export function initEmscriptenModule(
    moduleFactory: (options?: Record<string, unknown>) => Promise<any>,
    wasmModule?: WebAssembly.Module,
    moduleOptionOverrides?: Record<string, unknown>
  ): Promise<any>;
}

declare module '@jsquash/jxl/codec/enc/jxl_enc.js' {
  const factory: (options?: Record<string, unknown>) => Promise<any>;
  export default factory;
}

declare module '@jsquash/jxl/codec/dec/jxl_dec.js' {
  const factory: (options?: Record<string, unknown>) => Promise<any>;
  export default factory;
}

declare module '@jsquash/jxl/utils.js' {
  export function initEmscriptenModule(
    moduleFactory: (options?: Record<string, unknown>) => Promise<any>,
    wasmModule?: WebAssembly.Module,
    moduleOptionOverrides?: Record<string, unknown>
  ): Promise<any>;
}

declare module '@jsquash/jxl/meta.js' {
  export const defaultOptions: Record<string, unknown>;
}

declare module 'pdfjs-dist/legacy/build/pdf.mjs' {
  export const OPS: Record<string, number>;
  export const ImageKind: {
    GRAYSCALE_1BPP: number;
    RGB_24BPP: number;
    RGBA_32BPP: number;
  };
  export const VerbosityLevel: {
    ERRORS: number;
    WARNINGS: number;
    INFOS: number;
  };
  export function getDocument(params: Record<string, unknown>): {
    promise: Promise<any>;
    destroy?: () => Promise<void>;
  };
}

declare module 'pdfjs-dist/legacy/build/pdf.worker.mjs' {
  export const WorkerMessageHandler: unknown;
}
