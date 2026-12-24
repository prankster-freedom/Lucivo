/**
 * tests/helpers/load-ts.cjs
 *
 * Node 単体テストから src/ts/*.ts をインメモリで CommonJS 変換して読み込む共通ヘルパー。
 */
'use strict';

const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '../..');

/**
 * 指定した TypeScript エントリーを esbuild でインメモリバンドルし、モジュール exports を返す。
 * @param {string} relPath リポジトリルートからの相対パス（例: 'src/ts/utils/text-decode.ts'）
 * @param {object} [opts]
 * @param {Record<string, any>} [opts.globals] 評価時に差し込むグローバル変数
 * @param {Record<string, string>} [opts.define] esbuild define 置換
 */
function loadTsModule(relPath, opts = {}) {
  const entry = path.resolve(ROOT, relPath);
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
  const mod = { exports: {} };
  const globals = opts.globals || {};
  const argNames = ['module', 'exports', 'require', ...Object.keys(globals)];
  const argValues = [mod, mod.exports, require, ...Object.values(globals)];
  const fn = new Function(...argNames, code);
  fn(...argValues);
  return mod.exports;
}

module.exports = { loadTsModule, ROOT };
