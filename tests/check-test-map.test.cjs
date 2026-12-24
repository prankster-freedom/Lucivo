/**
 * tests/check-test-map.test.cjs
 *
 * tools/check-test-map.cjs と tools/test-impact-map.cjs の単体テスト。
 */
'use strict';

const assert = require('assert');
const { checkTestMap, extractAdsSection35 } = require('../tools/check-test-map.cjs');
const { resolveAffectedUnitTests } = require('../tools/resolve-affected-suites.cjs');

// 1. 現在のリポジトリ全体でテスト依存マップ整合が 0 エラーであること
{
  const res = checkTestMap();
  assert.deepStrictEqual(res.errors, [], `テスト依存マップに不整合があります:\n${res.errors.join('\n')}`);
  assert.ok(res.stats.unitTests >= 24, `単体テスト数が期待未満: ${res.stats.unitTests}`);
  assert.ok(res.stats.e2eSuites >= 70, `E2E スイート数が期待未満: ${res.stats.e2eSuites}`);
}

// 2. extractAdsSection35 の切り出し確認
{
  const md = [
    '## 3. 構成',
    '### 3.4 配布物',
    'aaa',
    '### 3.5 テスト構成と依存マップ',
    'tests/i18n.test.cjs testI18n',
    '## 4. モジュラリティ',
    'tests/should-not-match.test.cjs'
  ].join('\n');
  const sec = extractAdsSection35(md);
  assert.ok(sec.includes('tests/i18n.test.cjs'));
  assert.ok(!sec.includes('should-not-match'));
}

// 3. resolveAffectedUnitTests の動作確認
{
  const puml = resolveAffectedUnitTests(['src/ts/diagram/plantuml/parser.ts']);
  assert.strictEqual(puml.mode, 'partial');
  assert.deepStrictEqual(puml.tests, ['tests/plantuml-core.test.cjs']);

  const directUnit = resolveAffectedUnitTests(['tests/i18n.test.cjs']);
  assert.strictEqual(directUnit.mode, 'partial');
  assert.deepStrictEqual(directUnit.tests, ['tests/i18n.test.cjs']);

  const core = resolveAffectedUnitTests(['src/ts/app.ts']);
  assert.strictEqual(core.mode, 'all');
  assert.ok(core.tests.length >= 24);
}

console.log('check-test-map.test.cjs: all assertions passed');
