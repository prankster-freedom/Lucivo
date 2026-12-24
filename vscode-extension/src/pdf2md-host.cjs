// VS Code 拡張ホスト側 PDF to Markdown 変換ランナー（worker_threads 実行・ローカル FS 出力、DD-PDF2MD-080）
'use strict';

const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');

function resolvePdf2MdWorkerScript() {
  const sameDir = path.join(__dirname, 'pdf2md-node.js');
  if (fs.existsSync(sameDir)) return sameDir;
  const outDir = path.resolve(__dirname, '..', 'out', 'pdf2md-node.js');
  if (fs.existsSync(outDir)) return outDir;
  throw new Error(`pdf2md-node.js が見つかりません (${sameDir})`);
}

function sanitizeDirBaseName(filePath) {
  const base = path.basename(filePath, path.extname(filePath));
  let out = '';
  for (let i = 0; i < base.length; i += 1) {
    const ch = base[i];
    const code = ch.charCodeAt(0);
    if (code < 0x20 || '<>:"/\\|?*'.includes(ch)) {
      out += '_';
    } else {
      out += ch;
    }
  }
  return out.trim() || 'document';
}

function chooseUniqueOutputDir(parentDir, baseName) {
  const firstCandidate = path.join(parentDir, `${baseName}_md`);
  if (!fs.existsSync(firstCandidate)) return firstCandidate;
  for (let i = 2; i < 1000; i += 1) {
    const candidate = path.join(parentDir, `${baseName}_md_${i}`);
    if (!fs.existsSync(candidate)) return candidate;
  }
  return path.join(parentDir, `${baseName}_md_${Date.now()}`);
}

function parsePageRangeInput(input) {
  const normalized = String(input || '')
    .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[，、]/g, ',')
    .replace(/[－–—〜~]/g, '-')
    .trim();
  if (!normalized) {
    return { ok: true, pages: null };
  }
  const pageSet = new Set();
  for (const rawToken of normalized.split(',')) {
    const token = rawToken.trim();
    if (!token) return { ok: false, error: 'invalid_syntax' };
    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < 1) {
        return { ok: false, error: 'invalid_syntax' };
      }
      if (start > end) return { ok: false, error: 'reversed_range' };
      for (let p = start; p <= end; p += 1) pageSet.add(p);
      continue;
    }
    const singleMatch = /^(\d+)$/.exec(token);
    if (singleMatch) {
      const page = Number(singleMatch[1]);
      if (!Number.isSafeInteger(page) || page < 1) return { ok: false, error: 'invalid_syntax' };
      pageSet.add(page);
      continue;
    }
    return { ok: false, error: 'invalid_syntax' };
  }
  const pages = Array.from(pageSet).sort((a, b) => a - b);
  return pages.length > 0 ? { ok: true, pages } : { ok: false, error: 'out_of_range' };
}

/**
 * PDF ファイルを worker_threads で変換し、出力フォルダへ Markdown・metadata.json・assets/* を書き出す。
 */
async function convertPdfFileToDirectory(pdfFilePath, options = {}) {
  const workerScript = resolvePdf2MdWorkerScript();
  const assetDir = path.join(path.dirname(workerScript), 'pdf2md');
  const sourceName = path.basename(pdfFilePath);
  const baseName = sanitizeDirBaseName(pdfFilePath);
  const outputDir = options.outputDir || chooseUniqueOutputDir(path.dirname(pdfFilePath), baseName);
  const defaultImageFormat = options.defaultImageFormat === 'webp' ? 'webp' : 'jxl';
  const pages = Array.isArray(options.pages) ? options.pages : undefined;
  const pageRange = options.pageRange && typeof options.pageRange === 'object' ? options.pageRange : undefined;

  const result = await new Promise((resolve, reject) => {
    const worker = new Worker(workerScript, {
      workerData: {
        lucivoPdf2MdWorker: true,
        pdfPath: pdfFilePath,
        sourceName,
        defaultImageFormat,
        assetDir,
        pages,
        pageRange
      }
    });

    let settled = false;
    let cancelSub = null;
    if (options.cancellationToken && typeof options.cancellationToken.onCancellationRequested === 'function') {
      cancelSub = options.cancellationToken.onCancellationRequested(() => {
        if (settled) return;
        settled = true;
        void worker.terminate();
        const abortErr = new Error('Cancelled');
        abortErr.name = 'AbortError';
        reject(abortErr);
      });
    }

    const cleanup = () => {
      if (cancelSub && typeof cancelSub.dispose === 'function') {
        cancelSub.dispose();
      }
    };

    worker.on('message', msg => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'progress' && typeof options.onProgress === 'function') {
        options.onProgress(msg.progress);
      } else if (msg.type === 'result' && !settled) {
        settled = true;
        cleanup();
        void worker.terminate();
        resolve(msg.result);
      } else if (msg.type === 'error' && !settled) {
        settled = true;
        cleanup();
        void worker.terminate();
        const err = new Error(msg.message || 'PDF conversion failed');
        err.name = msg.name || 'Error';
        reject(err);
      }
    });

    worker.on('error', err => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    });

    worker.on('exit', code => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`PDF conversion worker exited unexpectedly (code ${code})`));
    });
  });

  return writeVirtualFilesToDirectory(outputDir, result);
}

function resolveSafeOutputPath(outputDir, virtualPath) {
  const rel = String(virtualPath || '').replace(/^\.?\//, '');
  const targetPath = path.resolve(outputDir, rel);
  // パストラバーサル防止ガード
  const relToOut = path.relative(outputDir, targetPath);
  if (relToOut.startsWith('..') || path.isAbsolute(relToOut)) {
    throw new Error(`Invalid virtual file path: ${virtualPath}`);
  }
  return targetPath;
}

function writeFilePayload(targetPath, vf) {
  if (typeof vf.text === 'string') {
    return fs.promises.writeFile(targetPath, vf.text, 'utf8');
  }
  if (typeof vf.dataBase64 === 'string') {
    return fs.promises.writeFile(targetPath, Buffer.from(vf.dataBase64, 'base64'));
  }
  if (typeof vf.data === 'string') {
    return fs.promises.writeFile(targetPath, vf.data, 'utf8');
  }
  return fs.promises.writeFile(targetPath, Buffer.from(vf.data));
}

async function writeSingleVirtualFile(outputDir, vf) {
  const targetPath = resolveSafeOutputPath(outputDir, vf.path);
  await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
  await writeFilePayload(targetPath, vf);
  return targetPath;
}

async function writeVirtualFilesToDirectory(outputDir, result) {
  await fs.promises.mkdir(outputDir, { recursive: true });
  const prepared = [];
  const dirsToCreate = new Set();
  for (const vf of result.files) {
    const targetPath = resolveSafeOutputPath(outputDir, vf.path);
    const dir = path.dirname(targetPath);
    if (dir !== outputDir) dirsToCreate.add(dir);
    prepared.push({ vf, targetPath });
  }
  await Promise.all(Array.from(dirsToCreate).map(dir => fs.promises.mkdir(dir, { recursive: true })));

  // 数百ページ・大量画像出力時のファイルディスクリプタ枯渇（EMFILE）を防ぐため同時書き込み数を制限する
  const maxConcurrency = 32;
  for (let i = 0; i < prepared.length; i += maxConcurrency) {
    const batch = prepared.slice(i, i + maxConcurrency);
    await Promise.all(batch.map(({ vf, targetPath }) => writeFilePayload(targetPath, vf)));
  }

  const markdownFilePath = resolveSafeOutputPath(outputDir, result.markdownPath);
  return {
    outputDir,
    markdownFilePath,
    metadata: result.metadata
  };
}

module.exports = {
  convertPdfFileToDirectory,
  writeSingleVirtualFile,
  writeVirtualFilesToDirectory,
  sanitizeDirBaseName,
  chooseUniqueOutputDir,
  parsePageRangeInput
};
