/**
 * tests/check-ci-changes.test.cjs
 * 
 * tools/check-ci-changes.cjs の単体テスト。
 */

'use strict';

const assert = require('assert');
const { execFileSync } = require('child_process');
const {
  isPureDocPath,
  isDocPath,
  isPackageVersionOnlyDiff,
  areAllFilesDocsOrVersion,
  isCheckRunsAllPassed,
  parsePrLabels,
  getBranchTestPolicy,
  evaluateE2E,
  evaluateCiPlan
} = require('../tools/check-ci-changes.cjs');
const { SMOKE_SUITES } = require('../tools/resolve-affected-suites.cjs');

function isShallowRepository() {
  try {
    return execFileSync('git', ['rev-parse', '--is-shallow-repository'], { encoding: 'utf8' }).trim() === 'true';
  } catch {
    return false;
  }
}

async function runTests() {
  console.log('Testing isPureDocPath / isDocPath...');
  assert.strictEqual(isPureDocPath('doc/1.SRS.md'), true);
  assert.strictEqual(isPureDocPath('README.md'), true);
  assert.strictEqual(isPureDocPath('tests/check-doc-quality.test.cjs'), false);
  assert.strictEqual(isPureDocPath('tools/version.cjs'), false);
  assert.strictEqual(isDocPath('doc/1.SRS.md'), true);
  assert.strictEqual(isDocPath('doc/0.DTP/README.md'), true);
  assert.strictEqual(isDocPath('.claude/skills/commit/SKILL.md'), true);
  assert.strictEqual(isDocPath('.agent/rules/agents.md'), true);
  assert.strictEqual(isDocPath('.github/copilot-instructions.md'), true);
  assert.strictEqual(isDocPath('README.md'), true);
  assert.strictEqual(isDocPath('AGENTS.md'), true);
  assert.strictEqual(isDocPath('AGENTS.repo.md'), true);
  assert.strictEqual(isDocPath('tools/version.cjs'), true);
  assert.strictEqual(isDocPath('tools/check-doc-quality.cjs'), true);
  assert.strictEqual(isDocPath('tools/check-scheduled-gate.cjs'), true);
  assert.strictEqual(isDocPath('src/ts/app.ts'), false);
  assert.strictEqual(isDocPath('public/js/app.js'), false);
  assert.strictEqual(isDocPath('tools/build-app.cjs'), false);
  assert.strictEqual(isDocPath('.github/workflows/e2e.yml'), false);
  console.log('  -> isPureDocPath / isDocPath passed.');

  console.log('Testing isCheckRunsAllPassed...');
  assert.strictEqual(isCheckRunsAllPassed([
    { name: 'test', status: 'completed', conclusion: 'success' },
    { name: 'test-webkit', status: 'completed', conclusion: 'success' }
  ]), true);
  assert.strictEqual(isCheckRunsAllPassed([
    { name: 'test', status: 'completed', conclusion: 'success' }
  ]), false);
  assert.strictEqual(isCheckRunsAllPassed([
    { name: 'test', status: 'completed', conclusion: 'success' }
  ], ['test']), true);
  assert.strictEqual(isCheckRunsAllPassed([
    { name: 'test', status: 'completed', conclusion: 'success' },
    { name: 'test-webkit', status: 'completed', conclusion: 'failure' }
  ]), false);
  console.log('  -> isCheckRunsAllPassed passed.');

  console.log('Testing parsePrLabels / getBranchTestPolicy / evaluateCiPlan...');
  assert.deepStrictEqual(parsePrLabels('["ci:webkit","UI"]'), ['ci:webkit', 'ui']);
  assert.deepStrictEqual(parsePrLabels('ci:full-e2e, bug'), ['ci:full-e2e', 'bug']);
  assert.deepStrictEqual(parsePrLabels(''), []);

  assert.strictEqual(getBranchTestPolicy('canary', 'feature/a', []).tier, 'canary-feature');
  assert.strictEqual(getBranchTestPolicy('canary', 'feature/a', []).webkitStrategy, 'skip');
  assert.strictEqual(getBranchTestPolicy('canary', 'feature/a', ['ci:webkit']).webkitStrategy, 'affected');
  assert.strictEqual(getBranchTestPolicy('canary', 'feature/a', ['ci:full-e2e']).e2eStrategy, 'full');
  assert.strictEqual(getBranchTestPolicy('main', 'canary', []).tier, 'main-promotion');
  assert.strictEqual(getBranchTestPolicy('main', 'canary', []).e2eStrategy, 'affected-with-smoke');
  assert.strictEqual(getBranchTestPolicy('maintenance/v1.13', 'fix/sec', []).tier, 'maintenance');

  const emptyGraph = new Map();
  // canary: 局所変更 -> Chromium 影響部分、WebKit スキップ
  const canaryLocal = await evaluateCiPlan({
    baseRef: 'canary',
    changedFiles: ['src/ts/diagram/plantuml/parser.ts'],
    reverseGraph: emptyGraph
  });
  assert.strictEqual(canaryLocal.tier, 'canary-feature');
  assert.strictEqual(canaryLocal.unit, true);
  assert.strictEqual(canaryLocal.e2e, true);
  assert.strictEqual(canaryLocal.e2eMode, 'affected');
  assert.deepStrictEqual(canaryLocal.suites, ['testPlantUml']);
  assert.strictEqual(canaryLocal.webkit, false);

  // canary + ci:webkit -> 影響部分のみ WebKit 実行
  const canaryWebkit = await evaluateCiPlan({
    baseRef: 'canary',
    prLabels: '["ci:webkit"]',
    changedFiles: ['src/ts/diagram/plantuml/parser.ts'],
    reverseGraph: emptyGraph
  });
  assert.strictEqual(canaryWebkit.webkit, true);
  assert.deepStrictEqual(canaryWebkit.webkitSuites, ['testPlantUml']);

  // canary + ci:full-e2e -> 2 エンジン全件
  const canaryFull = await evaluateCiPlan({
    baseRef: 'canary',
    prLabels: '["ci:full-e2e"]',
    changedFiles: ['src/ts/diagram/plantuml/parser.ts'],
    reverseGraph: emptyGraph
  });
  assert.strictEqual(canaryFull.e2eMode, 'full');
  assert.deepStrictEqual(canaryFull.suites, []);
  assert.strictEqual(canaryFull.webkit, true);
  assert.deepStrictEqual(canaryFull.webkitSuites, []);

  // main: 局所変更 -> 影響部分＋主要スモークの 2 エンジン
  const mainLocal = await evaluateCiPlan({
    baseRef: 'main',
    changedFiles: ['src/ts/diagram/plantuml/parser.ts'],
    reverseGraph: emptyGraph
  });
  assert.strictEqual(mainLocal.e2eMode, 'affected-with-smoke');
  assert.ok(mainLocal.suites.includes('testPlantUml'));
  for (const s of SMOKE_SUITES) assert.ok(mainLocal.suites.includes(s), `main 昇格はスモーク ${s} を含む`);
  assert.strictEqual(mainLocal.webkit, true);
  assert.deepStrictEqual(mainLocal.webkitSuites, mainLocal.suites);

  // main: 共通基盤変更 -> 2 エンジン全件
  const mainCore = await evaluateCiPlan({
    baseRef: 'main',
    changedFiles: ['src/ts/app.ts'],
    reverseGraph: emptyGraph
  });
  assert.strictEqual(mainCore.e2eMode, 'full');
  assert.strictEqual(mainCore.webkit, true);
  assert.deepStrictEqual(mainCore.suites, []);

  // main: 純文書 -> L1/L2 も L3 もスキップ
  const mainPureDocs = await evaluateCiPlan({
    baseRef: 'main',
    changedFiles: ['doc/1.SRS.md', 'README.md'],
    reverseGraph: emptyGraph
  });
  assert.strictEqual(mainPureDocs.unit, false);
  assert.strictEqual(mainPureDocs.e2e, false);
  assert.strictEqual(mainPureDocs.webkit, false);

  // main: release 版番号のみ -> L1/L2 実行、L3 スキップ
  const mainRelease = await evaluateCiPlan({
    baseRef: 'main',
    headRef: 'release/v1.14.0',
    allPureDocs: false,
    allDocsOrVersion: true,
    changedFiles: ['package.json', 'README.md'],
    reverseGraph: emptyGraph
  });
  assert.strictEqual(mainRelease.unit, true);
  assert.strictEqual(mainRelease.e2e, false);
  assert.strictEqual(mainRelease.webkit, false);

  // maintenance/v1.13: コード変更 -> affected-with-smoke 2 エンジン、release スキップ
  const maintCode = await evaluateCiPlan({
    baseRef: 'maintenance/v1.13',
    changedFiles: ['src/ts/ui/analytics.ts'],
    reverseGraph: emptyGraph
  });
  assert.strictEqual(maintCode.tier, 'maintenance');
  assert.strictEqual(maintCode.e2eMode, 'affected-with-smoke');
  assert.strictEqual(maintCode.webkit, true);
  const maintRelease = await evaluateCiPlan({
    baseRef: 'maintenance/v1.13',
    headRef: 'release/v1.13.1',
    allPureDocs: false,
    allDocsOrVersion: true,
    changedFiles: ['package.json'],
    reverseGraph: emptyGraph
  });
  assert.strictEqual(maintRelease.unit, true);
  assert.strictEqual(maintRelease.e2e, false);

  // 単体テストのみ -> L1/L2 実行、L3 スキップ
  const unitOnly = await evaluateCiPlan({
    baseRef: 'canary',
    changedFiles: ['tests/plantuml-core.test.cjs'],
    reverseGraph: emptyGraph
  });
  assert.strictEqual(unitOnly.unit, true);
  assert.strictEqual(unitOnly.e2e, false);

  // 増分文書のみ + 直前成功 -> L3 スキップ、直前失敗 -> L3 実行
  const incPass = await evaluateCiPlan({
    baseRef: 'canary',
    before: 'abc1234',
    head: 'def5678',
    allPureDocs: false,
    allDocsOrVersion: false,
    incrementalDocsOrVersion: true,
    changedFiles: ['src/ts/diagram/plantuml/parser.ts', 'README.md'],
    checkPrevFn: async () => true,
    reverseGraph: emptyGraph
  });
  assert.strictEqual(incPass.e2e, false);
  assert.strictEqual(incPass.unitMode, 'affected');
  assert.strictEqual(incPass.reason, 'incremental-docs-only-and-prev-test-passed');

  const incFail = await evaluateCiPlan({
    baseRef: 'canary',
    before: 'abc1234',
    head: 'def5678',
    allPureDocs: false,
    allDocsOrVersion: false,
    incrementalDocsOrVersion: true,
    changedFiles: ['src/ts/diagram/plantuml/parser.ts', 'README.md'],
    checkPrevFn: async () => false,
    reverseGraph: emptyGraph
  });
  assert.strictEqual(incFail.e2e, true);
  assert.deepStrictEqual(incFail.suites, ['testPlantUml']);

  // canary PR: unitMode の判定（局所 -> affected、共通基盤 -> full、DOM 除外のみ -> skip）
  assert.strictEqual(canaryLocal.unitMode, 'affected');
  assert.deepStrictEqual(canaryLocal.unitTests, ['tests/plantuml-core.test.cjs', 'tests/plantuml-layout-and-math.test.cjs']);
  assert.strictEqual(canaryFull.unitMode, 'full');
  assert.strictEqual(mainLocal.unitMode, 'full');
  assert.strictEqual(mainPureDocs.unitMode, 'skip');
  assert.strictEqual(unitOnly.unitMode, 'affected');

  const canaryExemptOnly = await evaluateCiPlan({
    baseRef: 'canary',
    changedFiles: ['src/ts/ui/file-watch.ts'],
    reverseGraph: emptyGraph
  });
  assert.strictEqual(canaryExemptOnly.unit, false);
  assert.strictEqual(canaryExemptOnly.unitMode, 'skip');
  assert.strictEqual(canaryExemptOnly.e2e, true);
  console.log('  -> evaluateCiPlan passed.');

  console.log('Testing evaluatePushUnitPlan...');
  const { evaluatePushUnitPlan } = require('../tools/check-ci-changes.cjs');
  // feature/* に OPEN PR あり -> 重複回避でスキップ
  const pushOpenPr = await evaluatePushUnitPlan({
    before: 'aaa1111',
    head: 'bbb2222',
    refName: 'feature/my-work',
    changedFiles: ['src/ts/diagram/plantuml/parser.ts'],
    hasOpenPrFn: async () => true,
    reverseGraph: emptyGraph
  });
  assert.strictEqual(pushOpenPr.run, false);
  assert.strictEqual(pushOpenPr.mode, 'skip');
  assert.strictEqual(pushOpenPr.reason, 'open-pr-handled-by-e2e-workflow');

  // feature/* に OPEN PR なし -> 影響単体テストのみ実行
  const pushAffected = await evaluatePushUnitPlan({
    before: 'aaa1111',
    head: 'bbb2222',
    refName: 'feature/my-work',
    changedFiles: ['src/ts/diagram/plantuml/parser.ts'],
    hasOpenPrFn: async () => false,
    reverseGraph: emptyGraph
  });
  assert.strictEqual(pushAffected.run, true);
  assert.strictEqual(pushAffected.mode, 'affected');
  assert.deepStrictEqual(pushAffected.tests, ['tests/plantuml-core.test.cjs', 'tests/plantuml-layout-and-math.test.cjs']);

  // canary への統合 push -> OPEN PR 確認をせずそのまま影響単体テストを実行
  let prCheckedOnCanary = false;
  const pushCanary = await evaluatePushUnitPlan({
    before: 'aaa1111',
    head: 'bbb2222',
    refName: 'canary',
    changedFiles: ['src/ts/i18n/index.ts'],
    hasOpenPrFn: async () => { prCheckedOnCanary = true; return true; },
    reverseGraph: emptyGraph
  });
  assert.strictEqual(prCheckedOnCanary, false);
  assert.strictEqual(pushCanary.run, true);
  assert.strictEqual(pushCanary.mode, 'affected');

  // 共通基盤・テスト基盤変更 -> full 実行
  const pushCore = await evaluatePushUnitPlan({
    before: 'aaa1111',
    head: 'bbb2222',
    refName: 'feature/core',
    changedFiles: ['tests/run-unit.cjs'],
    hasOpenPrFn: async () => false,
    reverseGraph: emptyGraph
  });
  assert.strictEqual(pushCore.run, true);
  assert.strictEqual(pushCore.mode, 'full');

  // 純文書・影響なし -> skip
  const pushDocs = await evaluatePushUnitPlan({
    before: 'aaa1111',
    head: 'bbb2222',
    refName: 'feature/docs',
    changedFiles: ['doc/1.SRS.md'],
    hasOpenPrFn: async () => false,
    reverseGraph: emptyGraph
  });
  assert.strictEqual(pushDocs.run, false);
  assert.strictEqual(pushDocs.mode, 'skip');

  // base 解決不可 -> 安全側で full 実行
  const pushNoBase = await evaluatePushUnitPlan({
    before: '',
    head: 'bbb2222',
    refName: 'canary',
    resolveBaseFn: () => '',
    reverseGraph: emptyGraph
  });
  assert.strictEqual(pushNoBase.run, true);
  assert.strictEqual(pushNoBase.mode, 'full');
  console.log('  -> evaluatePushUnitPlan passed.');

  // 以降は過去のコミット（f56470a・e0a099d など）を参照する。浅いクローン（shallow clone）では
  // それらが存在せず失敗するため、CI の外（手元・AI のクラウド環境など）では履歴に依存するテストを省略する。
  // CI（fetch-depth: 0）で浅いクローンになっているのは設定の誤りなので、省略せず失敗させる。
  if (isShallowRepository()) {
    if (process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true') {
      throw new Error('Shallow clone in CI: set fetch-depth: 0 in the workflow (history-dependent tests cannot run).');
    }
    console.log('Skipping history-dependent tests: shallow clone detected (use fetch-depth: 0 or git fetch --unshallow).');
    console.log('All tests passed successfully!');
    return;
  }

  console.log('Testing isPackageVersionOnlyDiff with past release commit f56470a...');
  const isPkgVer = isPackageVersionOnlyDiff('f56470a~1', 'f56470a', 'package.json');
  assert.strictEqual(isPkgVer, true);
  const isLockVer = isPackageVersionOnlyDiff('f56470a~1', 'f56470a', 'package-lock.json');
  assert.strictEqual(isLockVer, true);
  console.log('  -> isPackageVersionOnlyDiff passed.');

  console.log('Testing areAllFilesDocsOrVersion with release commit f56470a...');
  const isReleaseOnly = areAllFilesDocsOrVersion('f56470a~1', 'f56470a');
  assert.strictEqual(isReleaseOnly, true, 'Release commit should be recognized as docs/version-only');
  console.log('  -> areAllFilesDocsOrVersion passed.');

  console.log('Testing evaluateE2E on overall docs-only commit (commit fe44698)...');
  const resultDocs = await evaluateE2E({
    base: 'fe44698~1',
    head: 'fe44698'
  });
  assert.strictEqual(resultDocs.e2e, false);
  assert.strictEqual(resultDocs.reason, 'overall-docs-or-version-only');
  console.log('  -> evaluateE2E overall docs-only passed.');

  console.log('All tests passed successfully!');
}

runTests().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
