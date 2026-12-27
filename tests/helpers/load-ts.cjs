/**
 * tests/helpers/load-ts.cjs
 *
 * Node 単体テストから src/ts/*.ts をインメモリで CommonJS 変換して読み込む共通ヘルパー。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '../..');

/**
 * 指定した TypeScript エントリーを esbuild でバンドルし、モジュール exports を返す。
 * 環境変数 LUCIVO_COVERAGE_DIR が設定されている場合はソースマップ付きの一時バンドル経由で
 * 実行し、NODE_V8_COVERAGE による分岐・関数・行カバレッジ計測を有効にする。
 * @param {string} relPath リポジトリルートからの相対パス（例: 'src/ts/utils/text-decode.ts'）
 * @param {object} [opts]
 * @param {Record<string, any>} [opts.globals] 評価時に差し込むグローバル変数
 * @param {Record<string, string>} [opts.define] esbuild define 置換
 */
function loadTsModule(relPath, opts = {}) {
  const entry = path.resolve(ROOT, relPath);
  const covDir = process.env.LUCIVO_COVERAGE_DIR;
  const globals = opts.globals || {};
  const argNames = ['module', 'exports', 'require', ...Object.keys(globals)];
  const mod = { exports: {} };
  const argValues = [mod, mod.exports, require, ...Object.values(globals)];

  if (!covDir) {
    const built = esbuild.buildSync({
      entryPoints: [entry],
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'es2022',
      write: false,
      define: {
        __LUCIVO_VERSION__: '"dev-test"',
        ...(opts.define || {})
      }
    });
    const code = built.outputFiles[0].text;
    const fn = new Function(...argNames, code);
    fn(...argValues);
    return mod.exports;
  }

  const bundlesDir = path.join(covDir, 'bundles');
  fs.mkdirSync(bundlesDir, { recursive: true });
  const keyHash = crypto
    .createHash('sha1')
    .update(JSON.stringify({ relPath, define: opts.define || {}, argNames }))
    .digest('hex')
    .slice(0, 12);
  const safeName = relPath.replace(/[^a-zA-Z0-9._-]+/g, '_');
  const bundlePath = path.join(bundlesDir, `${safeName}-${keyHash}.cjs`);
  const mapPath = `${bundlePath}.map`;
  const metaPath = `${bundlePath}.meta.json`;
  const prefix = `(function(${argNames.join(',')}){`;

  if (!fs.existsSync(bundlePath) || !fs.existsSync(mapPath)) {
    const built = esbuild.buildSync({
      entryPoints: [entry],
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'es2022',
      sourcemap: 'external',
      outfile: bundlePath,
      write: false,
      define: {
        __LUCIVO_VERSION__: '"dev-test"',
        ...(opts.define || {})
      }
    });
    const jsOut = built.outputFiles.find(f => !f.path.endsWith('.map'));
    const mapOut = built.outputFiles.find(f => f.path.endsWith('.map'));
    const wrappedCode = `${prefix}${jsOut.text}\n})`;
    const suffix = `.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    fs.writeFileSync(`${bundlePath}${suffix}`, wrappedCode, 'utf8');
    fs.renameSync(`${bundlePath}${suffix}`, bundlePath);
    if (mapOut) {
      fs.writeFileSync(`${mapPath}${suffix}`, mapOut.text, 'utf8');
      fs.renameSync(`${mapPath}${suffix}`, mapPath);
    }
    fs.writeFileSync(`${metaPath}${suffix}`, JSON.stringify({ prefixLen: prefix.length }), 'utf8');
    fs.renameSync(`${metaPath}${suffix}`, metaPath);
  }

  const wrappedCode = fs.readFileSync(bundlePath, 'utf8');
  const fn = vm.runInThisContext(wrappedCode, { filename: bundlePath });
  fn(...argValues);
  return mod.exports;
}

module.exports = { loadTsModule, ROOT };
