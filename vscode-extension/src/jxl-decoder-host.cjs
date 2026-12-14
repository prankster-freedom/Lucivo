// VS Code 拡張ホスト側 JPEG XL オンデマンドデコーダ（DD-PDF2MD-085）
// Webview の CSP を緩めずに .jxl 画像を表示するため、Extension Host（Node.js）側で
// @jsquash/jxl（jxl_dec.wasm）を遅延ロードしてデコードし、PNG の data URL として返す。
'use strict';

const fs = require('fs');
const path = require('path');
const url = require('url');
const zlib = require('zlib');

const MAX_JXL_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_CACHE_ENTRIES = 128;

// CRC-32 テーブル（PNG チャンク検証用）
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * RGBA ピクセル配列を無劣化 PNG バイナリへエンコードする（追加依存ゼロ）。
 */
function encodeRgbaToPng(rgba, width, height) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  const src = rgba instanceof Uint8Array || rgba instanceof Uint8ClampedArray
    ? Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength)
    : Buffer.from(rgba);

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // Filter type 0 (None)
    src.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const idat = zlib.deflateSync(raw, { level: 3 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function ensureImageDataGlobal() {
  if (typeof globalThis.ImageData === 'undefined') {
    globalThis.ImageData = class NodeImageData {
      constructor(dataOrWidth, widthOrHeight, maybeHeight) {
        if (typeof dataOrWidth === 'number') {
          this.width = dataOrWidth;
          this.height = widthOrHeight;
          this.data = new Uint8ClampedArray(this.width * this.height * 4);
        } else {
          this.data = dataOrWidth instanceof Uint8ClampedArray
            ? dataOrWidth
            : new Uint8ClampedArray(dataOrWidth);
          this.width = widthOrHeight;
          this.height = maybeHeight || Math.floor(this.data.length / (4 * widthOrHeight));
        }
      }
    };
  }
}

function resolveJxlDecWasmPath() {
  const candidates = [
    path.join(__dirname, 'pdf2md', 'jxl_dec.wasm'),
    path.resolve(__dirname, '..', 'out', 'pdf2md', 'jxl_dec.wasm'),
    path.resolve(__dirname, '..', '..', 'node_modules', '@jsquash', 'jxl', 'codec', 'dec', 'jxl_dec.wasm')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`jxl_dec.wasm が見つかりません (${candidates[0]})`);
}

let decoderPromise = null;

async function getJxlDecoder() {
  if (!decoderPromise) {
    decoderPromise = (async () => {
      ensureImageDataGlobal();
      const [jxlDecMod, utilsMod] = await Promise.all([
        import('@jsquash/jxl/codec/dec/jxl_dec.js'),
        import('@jsquash/jxl/utils.js')
      ]);
      const factory = jxlDecMod.default || jxlDecMod;
      const initEmscriptenModule = utilsMod.initEmscriptenModule;
      const wasmBytes = await fs.promises.readFile(resolveJxlDecWasmPath());
      const wasmModule = await WebAssembly.compile(wasmBytes);
      return initEmscriptenModule(factory, wasmModule);
    })().catch(err => {
      decoderPromise = null;
      throw err;
    });
  }
  return decoderPromise;
}

/**
 * JPEG XL バイナリをデコードして PNG の data URL を返す。
 */
async function decodeJxlBufferToPngDataUrl(jxlBuffer) {
  const mod = await getJxlDecoder();
  const ab = jxlBuffer instanceof Uint8Array
    ? jxlBuffer.buffer.slice(jxlBuffer.byteOffset, jxlBuffer.byteOffset + jxlBuffer.byteLength)
    : jxlBuffer;
  const decoded = mod.decode(ab);
  if (!decoded || !decoded.width || !decoded.height || !decoded.data) {
    return null;
  }
  const png = encodeRgbaToPng(decoded.data, decoded.width, decoded.height);
  return `data:image/png;base64,${png.toString('base64')}`;
}

function isPathInsideRoot(targetPath, rootPath) {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedRoot = path.resolve(rootPath);
  const a = process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget;
  const b = process.platform === 'win32' ? resolvedRoot.toLowerCase() : resolvedRoot;
  const rel = path.relative(b, a);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function stripQueryAndHash(raw) {
  const clean = String(raw || '').trim().split('#')[0].split('?')[0];
  try {
    return decodeURIComponent(clean);
  } catch (_) {
    return clean;
  }
}

/**
 * Webview からの .jxl 参照をローカルファイルパスへ解決し、許可ルート配下の .jxl に限定する。
 */
function resolveAllowedJxlPath({ rawSrc, src, documentFsPath, allowedRoots }) {
  if (!Array.isArray(allowedRoots) || allowedRoots.length === 0) return null;
  const candidate = String(rawSrc || src || '').trim();
  if (!candidate) return null;

  let resolved = null;
  if (/^file:\/\//i.test(candidate)) {
    try {
      resolved = url.fileURLToPath(candidate.split('#')[0].split('?')[0]);
    } catch (_) {
      return null;
    }
  } else if (/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
    // http(s): 等のスキーム付き URL はローカルファイルとしては解決しない
    return null;
  } else if (path.isAbsolute(candidate)) {
    resolved = path.resolve(stripQueryAndHash(candidate));
  } else if (documentFsPath) {
    const rel = stripQueryAndHash(candidate).replace(/\\/g, '/');
    resolved = path.resolve(path.dirname(documentFsPath), rel);
  }

  if (!resolved || !/\.jxl$/i.test(resolved)) return null;
  if (!allowedRoots.some(root => isPathInsideRoot(resolved, root))) {
    return null;
  }
  return resolved;
}

const fileDecodeCache = new Map();

async function decodeJxlFileToDataUrl(filePath) {
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_JXL_FILE_BYTES) {
    return null;
  }
  const key = `${filePath}|${stat.mtimeMs}|${stat.size}`;
  if (fileDecodeCache.has(key)) {
    return fileDecodeCache.get(key);
  }
  const buf = await fs.promises.readFile(filePath);
  const dataUrl = await decodeJxlBufferToPngDataUrl(buf);
  if (dataUrl) {
    if (fileDecodeCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = fileDecodeCache.keys().next().value;
      if (oldestKey !== undefined) fileDecodeCache.delete(oldestKey);
    }
    fileDecodeCache.set(key, dataUrl);
  }
  return dataUrl;
}

module.exports = {
  encodeRgbaToPng,
  decodeJxlBufferToPngDataUrl,
  resolveAllowedJxlPath,
  decodeJxlFileToDataUrl
};
