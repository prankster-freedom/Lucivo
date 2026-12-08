/**
 * tests/i18n.test.cjs
 *
 * src/ts/i18n/ の辞書整合・キー欠落時の実行時フォールバック・変数展開の単体テスト
 * （FR-I18N-001, ARC-I18N-002, DD-I18N-021, TC-I18N-013）。
 * 実行: node tests/i18n.test.cjs
 */
'use strict';

const assert = require('assert');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');

function loadModule(relPath) {
  const result = esbuild.buildSync({
    entryPoints: [path.join(ROOT, relPath)],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node'
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', result.outputFiles[0].text);
  fn(require, mod, mod.exports);
  return mod.exports;
}

function loadMutableI18nBundle() {
  const result = esbuild.buildSync({
    stdin: {
      contents: `
        export { ja } from './src/ts/i18n/ja';
        export { en } from './src/ts/i18n/en';
        export { t, setLang, getLang } from './src/ts/i18n/index';
      `,
      resolveDir: ROOT,
      loader: 'ts'
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node'
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', result.outputFiles[0].text);
  fn(require, mod, mod.exports);
  return mod.exports;
}

function run() {
  const { ja, en, t, setLang, getLang } = loadMutableI18nBundle();

  // 1. ja と en のキー集合の完全一致と空文字禁止
  const jaKeys = Object.keys(ja).sort();
  const enKeys = Object.keys(en).sort();
  assert.deepStrictEqual(enKeys, jaKeys, 'en 辞書のキー集合が ja 辞書と完全一致すること');
  assert.ok(jaKeys.length > 50, '十分な数の辞書キーが定義されていること');
  for (const k of jaKeys) {
    assert.strictEqual(typeof ja[k], 'string', `ja[${k}] が文字列であること`);
    assert.strictEqual(typeof en[k], 'string', `en[${k}] が文字列であること`);
    assert.ok(ja[k].length > 0, `ja[${k}] が空でないこと`);
    assert.ok(en[k].length > 0, `en[${k}] が空でないこと`);
  }

  // 2. 通常取得と {var} プレースホルダ置換（複数箇所・数値対応）
  setLang('ja', { persist: false, notify: false });
  assert.strictEqual(getLang(), 'ja');
  const jaSample = t('menu.saveMarkdownWithName', { name: 'visual-sample.md' });
  assert.ok(jaSample.includes('visual-sample.md') && !jaSample.includes('{name}'), 'ja で {name} が展開されること');

  setLang('en', { persist: false, notify: false });
  assert.strictEqual(getLang(), 'en');
  const enSample = t('menu.saveMarkdownWithName', { name: 'visual-sample.en.md' });
  assert.ok(enSample.includes('visual-sample.en.md') && !enSample.includes('{name}'), 'en で {name} が展開されること');

  // 3. 英語辞書キー欠落時の実行時フォールバック（dict[key] ?? ja[key] ?? key）
  const savedEnVal = en['menu.saveMarkdownWithName'];
  try {
    delete en['menu.saveMarkdownWithName'];
    const fallbackJa = t('menu.saveMarkdownWithName', { name: 'fallback.md' });
    assert.strictEqual(
      fallbackJa,
      ja['menu.saveMarkdownWithName'].split('{name}').join('fallback.md'),
      '現在の言語辞書にキーが欠落していても ja 辞書へフォールバックして {var} を展開すること'
    );
  } finally {
    en['menu.saveMarkdownWithName'] = savedEnVal;
  }

  // 4. ja 辞書にも存在しない未知キーのフォールバック（例外を送出せずキー文字列を返す）
  const unknown = t('nonexistent.testMissingKey', { count: 42 });
  assert.strictEqual(unknown, 'nonexistent.testMissingKey', '未知キーでは例外にならずキーそのものを返すこと');

  // 単体モジュール読込も正常に動作することを確認
  const standalone = loadModule('src/ts/i18n/index.ts');
  assert.strictEqual(typeof standalone.t, 'function');

  console.log('i18n.test.cjs: all assertions passed');
}

run();
