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

function normalizeRangeText(input) {
  return String(input || '')
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[，、]/g, ',')
    .replace(/[－–—〜~]/g, '-')
    .trim();
}

function parsePageRangeInput(input, totalPages) {
  const normalized = normalizeRangeText(input);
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
      const clampedEnd = typeof totalPages === 'number' && totalPages >= 0 ? Math.min(end, totalPages) : end;
      if (typeof totalPages === 'number' && totalPages >= 0 && start > totalPages) continue;
      for (let p = start; p <= clampedEnd; p += 1) pageSet.add(p);
      continue;
    }
    const singleMatch = /^(\d+)$/.exec(token);
    if (singleMatch) {
      const page = Number(singleMatch[1]);
      if (!Number.isSafeInteger(page) || page < 1) return { ok: false, error: 'invalid_syntax' };
      if (typeof totalPages === 'number' && totalPages >= 0 && page > totalPages) continue;
      pageSet.add(page);
      continue;
    }
    return { ok: false, error: 'invalid_syntax' };
  }
  const pages = Array.from(pageSet).sort((a, b) => a - b);
  return pages.length > 0 ? { ok: true, pages } : { ok: false, error: 'out_of_range' };
}

function findLabelPhysicalPage(normalizedLabels, target, fromIndex = 0) {
  const needle = String(target || '').toLowerCase();
  if (!needle) return -1;
  for (let i = Math.max(0, fromIndex); i < normalizedLabels.length; i += 1) {
    if (normalizedLabels[i] === needle) return i + 1;
  }
  return -1;
}

function parsePageRangeInputByLabels(input, pageLabels) {
  const normalized = normalizeRangeText(input);
  if (!normalized) return { ok: true, pages: null };
  const normalizedLabels = pageLabels.map(l => String(l ?? '').trim().toLowerCase());
  const pageSet = new Set();

  for (const rawToken of normalized.split(',')) {
    const token = rawToken.trim();
    if (!token) return { ok: false, error: 'invalid_syntax' };

    const exact = findLabelPhysicalPage(normalizedLabels, token);
    if (exact >= 1) {
      pageSet.add(exact);
      continue;
    }

    const rangeMatch = /^([^\s-]+)\s*-\s*([^\s-]+)$/.exec(token);
    if (rangeMatch) {
      const startLabel = rangeMatch[1];
      const endLabel = rangeMatch[2];
      if (/^\d+$/.test(startLabel) && /^\d+$/.test(endLabel)) {
        const sNum = Number(startLabel);
        const eNum = Number(endLabel);
        if (!Number.isSafeInteger(sNum) || !Number.isSafeInteger(eNum) || sNum < 1 || eNum < 1) {
          return { ok: false, error: 'invalid_syntax' };
        }
        if (sNum > eNum) return { ok: false, error: 'reversed_range' };
      }
      const startPhys = findLabelPhysicalPage(normalizedLabels, startLabel);
      let endPhys = startPhys >= 1
        ? findLabelPhysicalPage(normalizedLabels, endLabel, startPhys - 1)
        : findLabelPhysicalPage(normalizedLabels, endLabel);
      if (startPhys >= 1 && endPhys < 1) {
        const earlierEnd = findLabelPhysicalPage(normalizedLabels, endLabel);
        if (earlierEnd >= 1 && earlierEnd < startPhys) {
          return { ok: false, error: 'reversed_range' };
        }
        if (/^\d+$/.test(endLabel)) {
          const endNum = Number(endLabel);
          let bestPhys = -1;
          for (let i = startPhys - 1; i < normalizedLabels.length; i += 1) {
            if (/^\d+$/.test(normalizedLabels[i]) && Number(normalizedLabels[i]) <= endNum) {
              bestPhys = i + 1;
            }
          }
          if (bestPhys >= startPhys) endPhys = bestPhys;
        }
      }
      if (startPhys >= 1 && endPhys >= 1) {
        if (startPhys > endPhys) return { ok: false, error: 'reversed_range' };
        for (let p = startPhys; p <= endPhys; p += 1) pageSet.add(p);
        continue;
      }
      if (/^[a-z0-9]+$/i.test(startLabel) && /^[a-z0-9]+$/i.test(endLabel)) continue;
      return { ok: false, error: 'invalid_syntax' };
    }

    if (/^[a-z0-9]+$/i.test(token)) {
      if (/^\d+$/.test(token) && Number(token) < 1) return { ok: false, error: 'invalid_syntax' };
      continue;
    }
    return { ok: false, error: 'invalid_syntax' };
  }

  const pages = Array.from(pageSet).sort((a, b) => a - b);
  return pages.length > 0 ? { ok: true, pages } : { ok: false, error: 'out_of_range' };
}

function validatePageRangeInputSyntax(input) {
  const normalized = normalizeRangeText(input);
  if (!normalized) return { ok: true };
  for (const rawToken of normalized.split(',')) {
    const token = rawToken.trim();
    if (!token) return { ok: false, error: 'invalid_syntax' };
    const rangeMatch = /^([^\s-]+)\s*-\s*([^\s-]+)$/.exec(token);
    if (rangeMatch) {
      const a = rangeMatch[1];
      const b = rangeMatch[2];
      if (!/^[a-z0-9]+$/i.test(a) || !/^[a-z0-9]+$/i.test(b)) {
        return { ok: false, error: 'invalid_syntax' };
      }
      if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
        const s = Number(a);
        const e = Number(b);
        if (s < 1 || e < 1) return { ok: false, error: 'invalid_syntax' };
        if (s > e) return { ok: false, error: 'reversed_range' };
      }
      continue;
    }
    if (/^[a-z0-9]+$/i.test(token)) {
      if (/^\d+$/.test(token) && Number(token) < 1) return { ok: false, error: 'invalid_syntax' };
      continue;
    }
    return { ok: false, error: 'invalid_syntax' };
  }
  return { ok: true };
}

function formatPhysicalPageSummary(pages) {
  if (!Array.isArray(pages) || pages.length === 0) return '';
  const sorted = Array.from(new Set(pages)).sort((a, b) => a - b);
  const parts = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i += 1) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      parts.push(start === prev ? String(start) : `${start}-${prev}`);
      start = cur;
      prev = cur;
    }
  }
  parts.push(start === prev ? String(start) : `${start}-${prev}`);
  return parts.join(', ');
}

async function inspectPdfPageLabelsFromFile(pdfFilePath) {
  try {
    const workerScript = resolvePdf2MdWorkerScript();
    const mod = require(workerScript);
    if (!mod || typeof mod.inspectPdfPageLabelsInNode !== 'function') {
      return null;
    }
    const rawBuf = await fs.promises.readFile(pdfFilePath);
    const pdfBytes = new Uint8Array(rawBuf.buffer, rawBuf.byteOffset, rawBuf.byteLength);
    return await mod.inspectPdfPageLabelsInNode(pdfBytes);
  } catch {
    return null;
  }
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
  parsePageRangeInput,
  parsePageRangeInputByLabels,
  validatePageRangeInputSyntax,
  formatPhysicalPageSummary,
  inspectPdfPageLabelsFromFile
};
