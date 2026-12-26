// VS Code 拡張版のデザインスタイルパック動的ダウンロード＆LRUキャッシュ管理。
// vscode モジュールに依存しない純粋な Node.js モジュールとし、単体テストで検証できるようにする。
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { isCanaryId, isVscodePreReleaseVersion } = require('./channel.cjs');

const OFFICIAL_BASE_URL = 'https://prankster-freedom.github.io/Lucivo/';
const CANARY_BASE_URL = 'https://prankster-freedom.github.io/Lucivo/preview/';
const INDEX_FILE = 'cache-index.json';
const MANIFEST_REL = 'styles/manifest.json';
const STYLE_ID_RE = /^[a-z0-9-]+$/;
const DEFAULT_MAX_SIZE_MB = 50;
const MANIFEST_TTL_MS = 5 * 60 * 1000;

function resolveStylePackBaseUrl(extensionId, version) {
  return isCanaryId(extensionId) || isVscodePreReleaseVersion(version)
    ? CANARY_BASE_URL
    : OFFICIAL_BASE_URL;
}

function isAllowedPackFilePath(styleId, relPath) {
  if (typeof relPath !== 'string' || !relPath) return false;
  if (relPath.startsWith('/') || relPath.includes('\\') || relPath.includes('..')) return false;
  if (relPath === `css/styles/${styleId}.css`) return true;
  if (relPath.startsWith(`assets/styles/${styleId}/`)) return true;
  return false;
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function mbToBytes(maxSizeMB) {
  const n = Number(maxSizeMB);
  if (!Number.isFinite(n) || n <= 0) return 0; // 0 = 無制限
  return Math.round(n * 1024 * 1024);
}

function createStylePackCache({ cacheDir, baseUrl, fetchImpl = globalThis.fetch, now = () => Date.now() }) {
  if (!cacheDir) throw new Error('cacheDir is required');
  const normalizedBase = String(baseUrl || OFFICIAL_BASE_URL).replace(/\/?$/, '/');
  const indexPath = path.join(cacheDir, INDEX_FILE);
  const inflight = new Map();
  let cachedManifest = null;
  let manifestFetchedAt = 0;

  function ensureDir(dirPath) {
    fs.mkdirSync(dirPath, { recursive: true });
  }

  function readIndex() {
    try {
      if (!fs.existsSync(indexPath)) return { schemaVersion: 1, styles: {} };
      const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || !parsed.styles || typeof parsed.styles !== 'object') {
        return { schemaVersion: 1, styles: {} };
      }
      return { schemaVersion: 1, styles: { ...parsed.styles } };
    } catch (_) {
      return { schemaVersion: 1, styles: {} };
    }
  }

  function writeIndex(index) {
    ensureDir(cacheDir);
    const tmp = `${indexPath}.tmp.${process.pid}.${now()}`;
    fs.writeFileSync(tmp, JSON.stringify(index, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, indexPath);
  }

  function styleCssPath(styleId) {
    return path.join(cacheDir, 'css', 'styles', `${styleId}.css`);
  }

  function hasValidLocalFiles(styleId, entry) {
    if (!entry || !Array.isArray(entry.files) || entry.files.length === 0) return false;
    for (const rel of entry.files) {
      if (!isAllowedPackFilePath(styleId, rel)) return false;
      if (!fs.existsSync(path.join(cacheDir, ...rel.split('/')))) return false;
    }
    return fs.existsSync(styleCssPath(styleId));
  }

  function removeStyleFiles(styleId, entry) {
    const files = Array.isArray(entry?.files) ? entry.files : [`css/styles/${styleId}.css`];
    for (const rel of files) {
      if (!isAllowedPackFilePath(styleId, rel)) continue;
      const full = path.join(cacheDir, ...rel.split('/'));
      try {
        fs.rmSync(full, { force: true });
      } catch (_) {
        // ignore
      }
    }
    try {
      fs.rmSync(path.join(cacheDir, 'assets', 'styles', styleId), { recursive: true, force: true });
    } catch (_) {
      // ignore
    }
  }

  function totalCachedBytes(index) {
    return Object.values(index.styles).reduce((sum, entry) => sum + (Number(entry?.totalBytes) || 0), 0);
  }

  function enforceLimit(maxSizeMB = DEFAULT_MAX_SIZE_MB, protectedIds = []) {
    const maxBytes = mbToBytes(maxSizeMB);
    const index = readIndex();
    if (maxBytes <= 0) return { evicted: [], totalBytes: totalCachedBytes(index), maxBytes };

    const protectedSet = new Set(protectedIds);
    const evicted = [];
    let currentBytes = totalCachedBytes(index);
    if (currentBytes <= maxBytes) {
      return { evicted, totalBytes: currentBytes, maxBytes };
    }

    const candidates = Object.entries(index.styles)
      .filter(([id]) => !protectedSet.has(id))
      .sort((a, b) => (Number(a[1]?.lastUsedAt) || 0) - (Number(b[1]?.lastUsedAt) || 0));

    for (const [id, entry] of candidates) {
      if (currentBytes <= maxBytes) break;
      removeStyleFiles(id, entry);
      delete index.styles[id];
      evicted.push(id);
      currentBytes = totalCachedBytes(index);
    }

    if (evicted.length > 0) writeIndex(index);
    return { evicted, totalBytes: currentBytes, maxBytes };
  }

  async function fetchBuffer(relPath) {
    if (typeof fetchImpl !== 'function') {
      throw new Error('fetch is not available');
    }
    const url = `${normalizedBase}${relPath.replace(/^\//, '')}`;
    const res = await fetchImpl(url, { cache: 'no-cache' });
    if (!res || !res.ok) {
      throw new Error(`HTTP ${res ? res.status : 'ERR'} while fetching ${relPath}`);
    }
    const arrBuf = await res.arrayBuffer();
    return Buffer.from(arrBuf);
  }

  async function getManifest({ force = false } = {}) {
    if (!force && cachedManifest && now() - manifestFetchedAt < MANIFEST_TTL_MS) {
      return cachedManifest;
    }
    const buf = await fetchBuffer(MANIFEST_REL);
    const parsed = JSON.parse(buf.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || !parsed.styles || typeof parsed.styles !== 'object') {
      throw new Error('Invalid style pack manifest');
    }
    cachedManifest = parsed;
    manifestFetchedAt = now();
    return parsed;
  }

  async function downloadStyle(styleId, spec, maxSizeMB, protectedIds) {
    if (!spec || !Array.isArray(spec.files) || spec.files.length === 0) {
      throw new Error(`Style pack "${styleId}" has no files in manifest`);
    }
    const downloaded = [];
    for (const f of spec.files) {
      if (!isAllowedPackFilePath(styleId, f.path)) {
        throw new Error(`Disallowed file path in manifest: ${f.path}`);
      }
      const buf = await fetchBuffer(f.path);
      if (f.sha256 && sha256Buffer(buf) !== f.sha256) {
        throw new Error(`Checksum mismatch for ${f.path}`);
      }
      downloaded.push({ rel: f.path, buf });
    }

    ensureDir(cacheDir);
    for (const item of downloaded) {
      const dest = path.join(cacheDir, ...item.rel.split('/'));
      ensureDir(path.dirname(dest));
      const tmp = `${dest}.tmp.${process.pid}.${now()}`;
      fs.writeFileSync(tmp, item.buf);
      fs.renameSync(tmp, dest);
    }

    const index = readIndex();
    const totalBytes = downloaded.reduce((sum, item) => sum + item.buf.length, 0);
    index.styles[styleId] = {
      version: String(spec.version || ''),
      totalBytes,
      lastUsedAt: now(),
      files: downloaded.map(item => item.rel)
    };
    writeIndex(index);

    const protect = [...new Set([...(protectedIds || []), styleId])];
    enforceLimit(maxSizeMB, protect);
    return {
      styleId,
      cssPath: styleCssPath(styleId),
      fromCache: false,
      version: index.styles[styleId].version,
      totalBytes
    };
  }

  async function ensureStylePack(styleId, { maxSizeMB = DEFAULT_MAX_SIZE_MB, protectedIds = [] } = {}) {
    if (!STYLE_ID_RE.test(String(styleId || ''))) {
      throw new Error(`Invalid styleId: ${styleId}`);
    }
    if (inflight.has(styleId)) return inflight.get(styleId);

    const task = (async () => {
      const index = readIndex();
      const local = index.styles[styleId];
      const localOk = hasValidLocalFiles(styleId, local);

      let manifest = null;
      try {
        manifest = await getManifest();
      } catch (err) {
        if (localOk) {
          local.lastUsedAt = now();
          writeIndex(index);
          return {
            styleId,
            cssPath: styleCssPath(styleId),
            fromCache: true,
            offlineFallback: true,
            version: local.version,
            totalBytes: local.totalBytes
          };
        }
        throw err;
      }

      const spec = manifest.styles[styleId];
      if (!spec) {
        if (localOk) {
          local.lastUsedAt = now();
          writeIndex(index);
          return {
            styleId,
            cssPath: styleCssPath(styleId),
            fromCache: true,
            version: local.version,
            totalBytes: local.totalBytes
          };
        }
        throw new Error(`Style "${styleId}" not found in manifest`);
      }

      if (localOk && local.version === String(spec.version || '')) {
        local.lastUsedAt = now();
        writeIndex(index);
        return {
          styleId,
          cssPath: styleCssPath(styleId),
          fromCache: true,
          version: local.version,
          totalBytes: local.totalBytes
        };
      }

      return downloadStyle(styleId, spec, maxSizeMB, protectedIds);
    })();

    inflight.set(styleId, task);
    try {
      return await task;
    } finally {
      inflight.delete(styleId);
    }
  }

  async function downloadAllStyles({ maxSizeMB = DEFAULT_MAX_SIZE_MB, onProgress } = {}) {
    const manifest = await getManifest({ force: true });
    const styleIds = Object.keys(manifest.styles);
    const requiredBytes = styleIds.reduce((sum, id) => sum + (Number(manifest.styles[id]?.totalBytes) || 0), 0);
    const maxBytes = mbToBytes(maxSizeMB);
    if (maxBytes > 0 && requiredBytes > maxBytes) {
      return {
        ok: false,
        reason: 'cache-limit-too-small',
        requiredBytes,
        maxBytes,
        downloadedCount: 0,
        totalCount: styleIds.length
      };
    }

    let done = 0;
    const downloaded = [];
    for (const id of styleIds) {
      if (typeof onProgress === 'function') {
        onProgress({ current: done, total: styleIds.length, styleId: id });
      }
      await ensureStylePack(id, { maxSizeMB, protectedIds: styleIds });
      downloaded.push(id);
      done++;
      if (typeof onProgress === 'function') {
        onProgress({ current: done, total: styleIds.length, styleId: id });
      }
    }
    return {
      ok: true,
      downloadedCount: downloaded.length,
      totalCount: styleIds.length,
      requiredBytes,
      maxBytes
    };
  }

  function getStatus({ maxSizeMB = DEFAULT_MAX_SIZE_MB } = {}) {
    const index = readIndex();
    const cachedStyles = Object.entries(index.styles)
      .filter(([id, entry]) => hasValidLocalFiles(id, entry))
      .map(([id, entry]) => ({
        id,
        version: String(entry.version || ''),
        totalBytes: Number(entry.totalBytes) || 0,
        lastUsedAt: Number(entry.lastUsedAt) || 0
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
    const totalBytes = cachedStyles.reduce((sum, s) => sum + s.totalBytes, 0);
    const maxBytes = mbToBytes(maxSizeMB);
    return {
      totalBytes,
      maxBytes,
      maxSizeMB: Number.isFinite(Number(maxSizeMB)) && Number(maxSizeMB) >= 0 ? Number(maxSizeMB) : DEFAULT_MAX_SIZE_MB,
      cachedStyles
    };
  }

  function clearCache() {
    fs.rmSync(cacheDir, { recursive: true, force: true });
    cachedManifest = null;
    manifestFetchedAt = 0;
  }

  return {
    cacheDir,
    baseUrl: normalizedBase,
    ensureStylePack,
    downloadAllStyles,
    enforceLimit,
    getStatus,
    clearCache
  };
}

module.exports = {
  OFFICIAL_BASE_URL,
  CANARY_BASE_URL,
  DEFAULT_MAX_SIZE_MB,
  resolveStylePackBaseUrl,
  isAllowedPackFilePath,
  mbToBytes,
  createStylePackCache
};
