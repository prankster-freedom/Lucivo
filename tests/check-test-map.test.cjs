/**
 * tests/check-test-map.test.cjs
 *
 * tools/check-test-map.cjs と tools/test-impact-map.cjs の単体テスト。
 */
'use strict';

const assert = require('assert');
const { checkTestMap, extractAdsSection35 } = require('../tools/check-test-map.cjs');
const { resolveAffectedUnitTests } = require('../tools/resolve-affected-suites.cjs');
const { UNIT_TEST_ENTRIES, getUnitTestStage } = require('../tools/test-impact-map.cjs');

// 1. 現在のリポジトリ全体でテスト依存マップ整合・ソース網羅性が 0 エラーであること
{
  const res = checkTestMap();
  assert.deepStrictEqual(res.errors, [], `テスト依存マップに不整合があります:\n${res.errors.join('\n')}`);
  assert.ok(res.stats.unitTests >= 24, `単体テスト数が期待未満: ${res.stats.unitTests}`);
  assert.ok(res.stats.e2eSuites >= 70, `E2E スイート数が期待未満: ${res.stats.e2eSuites}`);
  assert.ok(res.stats.sourceFiles >= 200, `検査ソースファイル数が期待未満: ${res.stats.sourceFiles}`);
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
  assert.deepStrictEqual(puml.tests, ['tests/plantuml-core.test.cjs', 'tests/plantuml-layout-and-math.test.cjs']);

  const directUnit = resolveAffectedUnitTests(['tests/i18n.test.cjs']);
  assert.strictEqual(directUnit.mode, 'partial');
  assert.deepStrictEqual(directUnit.tests, ['tests/i18n.test.cjs']);

  const core = resolveAffectedUnitTests(['src/ts/app.ts']);
  assert.strictEqual(core.mode, 'all');
  assert.ok(core.tests.length >= 24);
}

// 4. getUnitTestStage による L0/L1/L2 排他分割の網羅性確認
{
  const counts = { L0: 0, L1: 0, L2: 0 };
  for (const entry of UNIT_TEST_ENTRIES) {
    const stage = getUnitTestStage(entry.level);
    assert.ok(stage === 'L0' || stage === 'L1' || stage === 'L2', `不正なステージ: ${stage} (${entry.file})`);
    counts[stage] += 1;
  }
  assert.strictEqual(counts.L0 + counts.L1 + counts.L2, UNIT_TEST_ENTRIES.length, '全テストが重複なく 1 ステージに属すること');
  assert.ok(counts.L0 >= 1 && counts.L1 >= 1 && counts.L2 >= 1, 'L0/L1/L2 の各ステージにテストが存在すること');
}

console.log('check-test-map.test.cjs: all assertions passed');
