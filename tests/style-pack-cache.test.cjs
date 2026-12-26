'use strict';

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  OFFICIAL_BASE_URL,
  CANARY_BASE_URL,
  resolveStylePackBaseUrl,
  isAllowedPackFilePath,
  createStylePackCache
} = require('../vscode-extension/src/style-pack-cache.cjs');

function sha256(str) {
  return crypto.createHash('sha256').update(Buffer.from(str, 'utf8')).digest('hex');
}

function makeMockFetch(filesMap) {
  const requests = [];
  const fetchImpl = async url => {
    requests.push(url);
    const key = url.replace(/^https?:\/\/[^/]+\/(?:Lucivo\/(?:preview\/)?)?/, '');
    if (!(key in filesMap)) {
      return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    }
    const buf = Buffer.from(filesMap[key], 'utf8');
    return {
      ok: true,
      status: 200,
      arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
    };
  };
  return { fetchImpl, requests };
}

(async () => {
  // 1. URL resolution & path safety
  assert.strictEqual(resolveStylePackBaseUrl('miyabitones.lucivo'), OFFICIAL_BASE_URL);
  assert.strictEqual(resolveStylePackBaseUrl('miyabitones.lucivo', '1.14.0'), OFFICIAL_BASE_URL);
  assert.strictEqual(resolveStylePackBaseUrl('miyabitones.lucivo', '1.14.100000000'), OFFICIAL_BASE_URL);
  assert.strictEqual(resolveStylePackBaseUrl('miyabitones.lucivo', '1.13.1'), OFFICIAL_BASE_URL);
  assert.strictEqual(resolveStylePackBaseUrl('miyabitones.lucivo', '1.14.26360764'), CANARY_BASE_URL);
  assert.strictEqual(resolveStylePackBaseUrl('miyabitones.lucivo', '1.14.126360764'), CANARY_BASE_URL);
  assert.strictEqual(resolveStylePackBaseUrl('miyabitones.lucivo-canary'), CANARY_BASE_URL);
  assert.strictEqual(isAllowedPackFilePath('deco', 'css/styles/deco.css'), true);
  assert.strictEqual(isAllowedPackFilePath('deco', 'assets/styles/deco/motif.svg'), true);
  assert.strictEqual(isAllowedPackFilePath('deco', 'css/styles/swiss.css'), false);
  assert.strictEqual(isAllowedPackFilePath('deco', '../secret.txt'), false);
  assert.strictEqual(isAllowedPackFilePath('deco', '/etc/passwd'), false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lucivo-style-cache-test-'));
  try {
    const decoCss = '/* deco */' + 'a'.repeat(600 * 1024); // ~600KB
    const decoSvg = '<svg></svg>';
    const swissCss = '/* swiss */' + 'b'.repeat(600 * 1024); // ~600KB
    const synthCss = '/* synth */' + 'c'.repeat(600 * 1024); // ~600KB

    const manifest = {
      schemaVersion: 1,
      appVersion: '1.7.0',
      styles: {
        deco: {
          version: 'v-deco-1',
          css: 'css/styles/deco.css',
          totalBytes: Buffer.byteLength(decoCss) + Buffer.byteLength(decoSvg),
          files: [
            { path: 'css/styles/deco.css', bytes: Buffer.byteLength(decoCss), sha256: sha256(decoCss) },
            { path: 'assets/styles/deco/motif.svg', bytes: Buffer.byteLength(decoSvg), sha256: sha256(decoSvg) }
          ]
        },
        swiss: {
          version: 'v-swiss-1',
          css: 'css/styles/swiss.css',
          totalBytes: Buffer.byteLength(swissCss),
          files: [
            { path: 'css/styles/swiss.css', bytes: Buffer.byteLength(swissCss), sha256: sha256(swissCss) }
          ]
        },
        synthwave: {
          version: 'v-synth-1',
          css: 'css/styles/synthwave.css',
          totalBytes: Buffer.byteLength(synthCss),
          files: [
            { path: 'css/styles/synthwave.css', bytes: Buffer.byteLength(synthCss), sha256: sha256(synthCss) }
          ]
        }
      }
    };

    const filesMap = {
      'styles/manifest.json': JSON.stringify(manifest),
      'css/styles/deco.css': decoCss,
      'assets/styles/deco/motif.svg': decoSvg,
      'css/styles/swiss.css': swissCss,
      'css/styles/synthwave.css': synthCss
    };

    let clock = 1000;
    const { fetchImpl, requests } = makeMockFetch(filesMap);
    const cache = createStylePackCache({
      cacheDir: tmpDir,
      baseUrl: OFFICIAL_BASE_URL,
      fetchImpl,
      now: () => (clock += 100)
    });

    // 2. On-demand download of a single style
    const r1 = await cache.ensureStylePack('deco', { maxSizeMB: 50 });
    assert.strictEqual(r1.fromCache, false);
    assert.ok(fs.existsSync(r1.cssPath));
    assert.ok(fs.existsSync(path.join(tmpDir, 'assets', 'styles', 'deco', 'motif.svg')));

    // 3. Second call hits cache without re-downloading files
    const reqCountBefore = requests.length;
    const r2 = await cache.ensureStylePack('deco', { maxSizeMB: 50 });
    assert.strictEqual(r2.fromCache, true);
    assert.strictEqual(requests.length, reqCountBefore);

    // 4. LRU eviction when cache limit (1 MB) is exceeded
    await cache.ensureStylePack('swiss', { maxSizeMB: 1, protectedIds: ['swiss'] });
    const statusAfterEvict = cache.getStatus({ maxSizeMB: 1 });
    assert.deepStrictEqual(statusAfterEvict.cachedStyles.map(s => s.id), ['swiss']);
    assert.strictEqual(fs.existsSync(path.join(tmpDir, 'css', 'styles', 'deco.css')), false);

    // 5. Download all fails safely if cache limit is too small
    const tooSmall = await cache.downloadAllStyles({ maxSizeMB: 1 });
    assert.strictEqual(tooSmall.ok, false);
    assert.strictEqual(tooSmall.reason, 'cache-limit-too-small');

    // 6. Download all succeeds with sufficient limit (0 = unlimited)
    const allOk = await cache.downloadAllStyles({ maxSizeMB: 0 });
    assert.strictEqual(allOk.ok, true);
    assert.strictEqual(allOk.downloadedCount, 3);
    assert.strictEqual(cache.getStatus({ maxSizeMB: 0 }).cachedStyles.length, 3);

    // 7. Clear cache removes all entries
    cache.clearCache();
    assert.strictEqual(cache.getStatus({ maxSizeMB: 50 }).cachedStyles.length, 0);

    // 8. Checksum mismatch is rejected
    const badFiles = {
      ...filesMap,
      'css/styles/swiss.css': 'tampered-content'
    };
    const badCache = createStylePackCache({
      cacheDir: tmpDir,
      baseUrl: OFFICIAL_BASE_URL,
      fetchImpl: makeMockFetch(badFiles).fetchImpl
    });
    await assert.rejects(() => badCache.ensureStylePack('swiss'), /Checksum mismatch/);

    console.log('style-pack-cache.test.cjs OK');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
