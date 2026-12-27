/**
 * tests/quality-gate-criteria.test.cjs
 *
 * tests/helpers/quality-gate-criteria.cjs（#667 客観メトリクス判定基準）の単体テスト。
 */
'use strict';

const assert = require('assert');
const {
  STATUS,
  STATUS_LABELS,
  CRITERIA,
  worstStatus,
  evaluateUnitIntegrationReport,
  evaluateE2eReport,
  renderEvaluationMarkdown
} = require('./helpers/quality-gate-criteria.cjs');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

test('worstStatus: FAIL > NEEDS_IMPROVEMENT > WARN > OK の優先順位で集約する', () => {
  assert.strictEqual(worstStatus([]), STATUS.OK);
  assert.strictEqual(worstStatus([STATUS.OK, STATUS.OK]), STATUS.OK);
  assert.strictEqual(worstStatus([STATUS.OK, STATUS.WARN]), STATUS.WARN);
  assert.strictEqual(worstStatus([STATUS.WARN, STATUS.NEEDS_IMPROVEMENT]), STATUS.NEEDS_IMPROVEMENT);
  assert.strictEqual(worstStatus([STATUS.NEEDS_IMPROVEMENT, STATUS.FAIL, STATUS.OK]), STATUS.FAIL);
});

test('evaluateUnitIntegrationReport: すべて基準内なら OK・ハードゲート通過', () => {
  const res = evaluateUnitIntegrationReport({
    summary: { filesTotal: 10, filesPassed: 10, filesFailed: 0 },
    aspectCounts: { branch: 8, boundary: 8, 'if-boundary': 3, 'sequence-exception': 2, contract: 4 },
    totalSec: 12.5,
    hasL2: true,
    coverage: {
      totals: { branchPct: 78.2, branchesCovered: 782, branchesTotal: 1000, instrumentedFiles: 120, productFiles: 200 },
      files: [{ file: 'src/ts/i18n/index.ts', loaded: true, branchesCovered: 32, branchesTotal: 40 }],
      lowBranchLoaded: []
    },
    changedFiles: ['src/ts/i18n/index.ts']
  });
  assert.strictEqual(res.status, STATUS.OK);
  assert.strictEqual(res.statusLabel, STATUS_LABELS.OK);
  assert.strictEqual(res.hardGatePassed, true);
  assert.strictEqual(res.checks.find(c => c.id === 'l1-changed-branch').status, STATUS.OK);
  assert.strictEqual(res.checks.find(c => c.id === 'l2-aspect-balance').status, STATUS.OK);
});

test('evaluateUnitIntegrationReport: テスト不合格は FAIL・ハードゲート停止', () => {
  const res = evaluateUnitIntegrationReport({
    summary: { filesTotal: 5, filesPassed: 4, filesFailed: 1 },
    totalSec: 3.1
  });
  assert.strictEqual(res.status, STATUS.FAIL);
  assert.strictEqual(res.hardGatePassed, false);
  assert.strictEqual(res.checks.find(c => c.id === 'unit-pass').status, STATUS.FAIL);
});

test('evaluateUnitIntegrationReport: L1 Branch % 境界値（75 / 74.9 / 55 / 54.9）と変更ファイル（80 / 60 / 59.9）', () => {
  const mkCov = (overallPct, changedCov, changedTot) => ({
    totals: { branchPct: overallPct, branchesCovered: 50, branchesTotal: 100, instrumentedFiles: 10, productFiles: 20 },
    files: [{ file: 'src/ts/a.ts', loaded: true, branchesCovered: changedCov, branchesTotal: changedTot }],
    lowBranchLoaded: []
  });

  const rWarn = evaluateUnitIntegrationReport({
    summary: { filesTotal: 1, filesPassed: 1, filesFailed: 0 },
    totalSec: 1,
    coverage: mkCov(74.9, 60, 100),
    changedFiles: ['src/ts/a.ts']
  });
  assert.strictEqual(rWarn.checks.find(c => c.id === 'l1-overall-branch').status, STATUS.WARN);
  assert.strictEqual(rWarn.checks.find(c => c.id === 'l1-changed-branch').status, STATUS.WARN);
  assert.strictEqual(rWarn.status, STATUS.WARN);
  assert.strictEqual(rWarn.hardGatePassed, true);

  const rNeed = evaluateUnitIntegrationReport({
    summary: { filesTotal: 1, filesPassed: 1, filesFailed: 0 },
    totalSec: 1,
    coverage: mkCov(54.9, 59, 100),
    changedFiles: ['src/ts/a.ts']
  });
  assert.strictEqual(rNeed.checks.find(c => c.id === 'l1-overall-branch').status, STATUS.NEEDS_IMPROVEMENT);
  assert.strictEqual(rNeed.checks.find(c => c.id === 'l1-changed-branch').status, STATUS.NEEDS_IMPROVEMENT);
  assert.strictEqual(rNeed.status, STATUS.NEEDS_IMPROVEMENT);
  assert.strictEqual(rNeed.statusLabel, '要改善');
  assert.strictEqual(rNeed.hardGatePassed, true);
});

test('evaluateUnitIntegrationReport: 下位ゲート時間超過・低カバレッジ上位・L2 観点偏りで WARN', () => {
  const res = evaluateUnitIntegrationReport({
    summary: { filesTotal: 3, filesPassed: 3, filesFailed: 0 },
    aspectCounts: { contract: 2, 'if-boundary': 0, 'sequence-exception': 0 },
    totalSec: CRITERIA.cross.lowerGateWarnSec + 0.5,
    hasL2: true,
    coverage: {
      totals: { branchPct: 80, branchesCovered: 80, branchesTotal: 100, instrumentedFiles: 10, productFiles: 10 },
      lowBranchLoaded: [{ file: 'src/ts/x.ts', branchPct: 25, branchesTotal: 12 }]
    }
  });
  assert.strictEqual(res.status, STATUS.WARN);
  assert.strictEqual(res.checks.find(c => c.id === 'lower-gate-time').status, STATUS.WARN);
  assert.strictEqual(res.checks.find(c => c.id === 'l1-low-branch-hotspots').status, STATUS.WARN);
  assert.strictEqual(res.checks.find(c => c.id === 'l2-aspect-balance').status, STATUS.WARN);
});

test('evaluateE2eReport: 正常時は OK、遅延スイート・要件欠落で WARN、失敗・フレークで FAIL', () => {
  const okRes = evaluateE2eReport({
    passed: 20,
    failed: 0,
    flakyCount: 0,
    byFeature: [{ domain: 'VISUAL', requirementSuites: 2 }],
    suiteStats: [{ name: 'testVisual', durationSec: 30, limitSec: 90 }]
  });
  assert.strictEqual(okRes.status, STATUS.OK);
  assert.strictEqual(okRes.hardGatePassed, true);

  const warnRes = evaluateE2eReport({
    passed: 20,
    failed: 0,
    flakyCount: 0,
    byFeature: [{ domain: 'PERF', requirementSuites: 0 }],
    suiteStats: [{ name: 'testHeavy', durationSec: 72, limitSec: 90 }]
  });
  assert.strictEqual(warnRes.status, STATUS.WARN);
  assert.strictEqual(warnRes.checks.find(c => c.id === 'e2e-suite-time').status, STATUS.WARN);
  assert.strictEqual(warnRes.checks.find(c => c.id === 'e2e-feature-requirements').status, STATUS.WARN);
  assert.strictEqual(warnRes.hardGatePassed, true);

  const flakyRes = evaluateE2eReport({
    passed: 20,
    failed: 0,
    flakyCount: 1,
    byFeature: [{ domain: 'VISUAL', requirementSuites: 1 }],
    suiteStats: [{ name: 'testVisual', durationSec: 10, limitSec: 90 }]
  });
  assert.strictEqual(flakyRes.status, STATUS.FAIL);
  assert.strictEqual(flakyRes.hardGatePassed, false);
});

test('renderEvaluationMarkdown: 判定サマリー表を Markdown 形式で出力する', () => {
  const ev = evaluateE2eReport({ passed: 5, failed: 0, byFeature: [], suiteStats: [] });
  const md = renderEvaluationMarkdown(ev).join('\n');
  assert.ok(md.includes('## 判定サマリー（客観メトリクス基準）'));
  assert.ok(md.includes('総合判定: **OK**'));
  assert.ok(md.includes('| 項目 | レベル | 実測値 | 基準 | 判定 | 推奨アクション |'));
});

console.log(`quality-gate-criteria.test.cjs: OK (${passed} tests)`);
