/**
 * tests/resolve-affected-suites.test.cjs
 *
 * tools/resolve-affected-suites.cjs の単体テスト（Ref #336）。
 */
'use strict';

const assert = require('assert');
const { execFileSync } = require('child_process');
const path = require('path');
const {
  isPureDocFile,
  resolveSuitesByDomain,
  resolveAffectedSuites,
  resolveAffectedUnitTests,
  buildReverseDependencyGraph,
  DOC_PATTERNS
} = require('../tools/resolve-affected-suites.cjs');
const { isDocPath } = require('../tools/check-ci-changes.cjs');

const graph = buildReverseDependencyGraph();

// 1. 局所変更（folder-search.ts）-> 対象スイートのみ
{
  const res = resolveAffectedSuites(['src/ts/ui/folder-search.ts'], graph);
  assert.strictEqual(res.mode, 'partial', 'folder-search.ts should resolve to partial mode');
  assert.ok(res.suites.includes('testFolder'), 'should include testFolder');
  assert.ok(res.suites.includes('testSampleLinks'), 'should include testSampleLinks');
  assert.ok(res.suites.includes('testUrlLoading'), 'should include testUrlLoading');
  assert.ok(!res.suites.includes('testDiagramRendering'), 'should not include unrelated testDiagramRendering');
}

// 2. コア共通層（state.ts）-> mode: 'all'
{
  const res = resolveAffectedSuites(['src/ts/ui/state.ts'], graph);
  assert.strictEqual(res.mode, 'all', 'state.ts should fall back to all mode');
  assert.deepStrictEqual(res.suites, []);
}

// 3. 未知ファイル -> mode: 'all'
{
  const res = resolveAffectedSuites(['tools/some-unknown-script.cjs'], graph);
  assert.strictEqual(res.mode, 'all', 'unknown file should fall back to all mode');
}

// 4. 発表モード（museum-walk）-> testMuseumWalk + GATE_SUITES
{
  const res = resolveAffectedSuites(['src/ts/modes/museum-walk/camera.ts'], graph);
  assert.strictEqual(res.mode, 'partial');
  assert.ok(res.suites.includes('testMuseumWalk'));
  assert.ok(res.suites.includes('testPresentModeGateWeb'));
  assert.ok(res.suites.includes('testPresentModeGateStandalone'));
}

// 5. ドキュメントのみ混在時でもコード変更のみから絞り込める
{
  const res = resolveAffectedSuites(['README.md', 'src/ts/ui/analytics.ts'], graph);
  assert.strictEqual(res.mode, 'partial');
  assert.ok(res.suites.includes('testWebAnalytics'));
  assert.ok(!res.suites.includes('testDiagramRendering'));
}

// 6. カラートーンの書き出しの道具は、配布物に関係しないため、E2E の対象にしない（ドキュメントと同じ扱い）
{
  assert.ok(isDocPath('tools/build-color-tone-tables.cjs'), 'カラートーンの書き出しの道具は、ドキュメントとみなす');
  assert.ok(DOC_PATTERNS.some(re => re.test('tools/build-color-tone-tables.cjs')), 'check-ci-changes と resolve-affected-suites は同じ一覧を使う');
  // 配布物のビルドに使う道具は、これまでどおり、変更すると全スイートを走らせる
  assert.ok(!isDocPath('tools/build-app.cjs'), 'build-app.cjs はドキュメントではない');
  assert.strictEqual(resolveAffectedSuites(['tools/build-app.cjs'], graph).mode, 'all', 'build-app.cjs の変更は全スイート');
  // 道具だけを混ぜても、コードの変更から絞り込める（unknown-file として全スイートに倒れない）
  const res = resolveAffectedSuites(['tools/build-color-tone-tables.cjs', 'src/ts/ui/analytics.ts'], graph);
  assert.strictEqual(res.mode, 'partial');
  assert.ok(res.suites.includes('testWebAnalytics'));
  // 他の tools/ の道具は、これまでどおり未知のファイルとして全スイートに倒れる
  assert.strictEqual(resolveAffectedSuites(['tools/some-unknown-script.cjs'], graph).mode, 'all');
}

// 7. サブフォルダ配下の E2E テスト変更でも対象スイートのみを解決できる
{
  const res = resolveAffectedSuites(['tests/e2e/mermaid/rendering.cjs'], graph);
  assert.strictEqual(res.mode, 'partial');
  assert.ok(res.suites.includes('testDiagramRendering'));
  assert.ok(res.suites.includes('testSyntaxErrorCleanup'));
  assert.ok(!res.suites.includes('testFileLoading'));
}

// 8. diagram 配下の細分化: plantuml / structurizr / gitgraph 変更で無関係な testDiagramRendering を巻き込まず本命を漏らさない
{
  const puml = resolveAffectedSuites(['src/ts/diagram/plantuml/parser.ts'], graph);
  assert.strictEqual(puml.mode, 'partial');
  assert.deepStrictEqual(puml.suites, ['testPlantUml']);

  const gg = resolveAffectedSuites(['src/ts/diagram/gitgraph/engine.ts'], graph);
  assert.strictEqual(gg.mode, 'partial');
  assert.ok(gg.suites.includes('testGitGraphRendering'));
  assert.ok(gg.suites.includes('testGitCommandGraphPlayer'));
  assert.ok(!gg.suites.includes('testDiagramRendering'));

  const c4 = resolveAffectedSuites(['src/ts/diagram/structurizr/parser.ts'], graph);
  assert.strictEqual(c4.mode, 'partial');
  assert.deepStrictEqual(c4.suites, ['testStructurizr']);
}

// 9. コア UI・CSS の偽陰性防止（visual-page.css / vscode-bridge / stage-host / file-watch / document-session）
{
  const pageCss = resolveAffectedSuites(['src/css/visual-page.css'], graph);
  assert.strictEqual(pageCss.mode, 'partial');
  assert.ok(pageCss.suites.includes('testPageRatio'));
  assert.ok(pageCss.suites.includes('testPageRatioPortrait'));
  assert.ok(pageCss.suites.includes('testPageScale'));
  assert.ok(pageCss.suites.includes('testPageTuck'));

  const vscode = resolveAffectedSuites(['src/ts/ui/vscode-bridge.ts'], graph);
  assert.strictEqual(vscode.mode, 'partial');
  assert.ok(vscode.suites.includes('testVscodeWebview'));

  const stageHost = resolveAffectedSuites(['src/ts/ui/stage-host.ts'], graph);
  assert.strictEqual(stageHost.mode, 'partial');
  assert.ok(stageHost.suites.includes('testStageShow'));
  assert.ok(stageHost.suites.includes('testSignalLight'));

  const fw = resolveAffectedSuites(['src/ts/ui/file-watch.ts'], graph);
  assert.strictEqual(fw.mode, 'partial');
  assert.ok(fw.suites.includes('testAutoReload'));
}

// 10. 単体テスト（tests/*.test.cjs）のみの変更は lint で検証されるため E2E 対象外（DOC_PATTERNS）
{
  assert.ok(isDocPath('tests/plantuml-core.test.cjs'), 'tests/*.test.cjs は E2E 対象外');
  const mixed = resolveAffectedSuites(['tests/plantuml-core.test.cjs', 'src/ts/ui/analytics.ts'], graph);
  assert.strictEqual(mixed.mode, 'partial');
  assert.deepStrictEqual(mixed.suites, ['testWebAnalytics']);
}

// 11. 未マップの TS モジュールがコアハブ（app.ts 等）に逆依存する場合は安全に全実行へ倒す
{
  const mockGraph = new Map([
    ['src/ts/ui/unmapped-helper.ts', new Set(['src/ts/app.ts', 'src/ts/ui/present-modes.ts'])],
    ['src/ts/app.ts', new Set()],
    ['src/ts/ui/present-modes.ts', new Set()]
  ]);
  const res = resolveAffectedSuites(['src/ts/ui/unmapped-helper.ts'], mockGraph);
  assert.strictEqual(res.mode, 'all');
  assert.ok(res.reason.startsWith('reaches-core:'));
}

// 12. 純文書判定と非配布ツールの E2E スキップ・単体テスト紐付け
{
  assert.strictEqual(isPureDocFile('doc/1.SRS.md'), true);
  assert.strictEqual(isPureDocFile('tools/version.cjs'), false);
  assert.strictEqual(isDocPath('tools/version.cjs'), true);
  assert.strictEqual(isDocPath('tools/check-doc-quality.cjs'), true);
  assert.strictEqual(isDocPath('tools/check-scheduled-gate.cjs'), true);
  assert.strictEqual(resolveAffectedSuites(['tools/version.cjs'], graph).reason, 'no-code-files');
  assert.deepStrictEqual(resolveAffectedUnitTests(['tools/version.cjs']).tests, ['tests/release-tools.test.cjs']);
  assert.deepStrictEqual(resolveAffectedUnitTests(['tools/check-doc-quality.cjs']).tests, ['tests/check-doc-quality.test.cjs']);
  assert.deepStrictEqual(resolveAffectedUnitTests(['tools/check-scheduled-gate.cjs']).tests, ['tests/check-scheduled-gate.test.cjs']);
}

// 13. stage / level フィルタとドメイン別スイート解決
{
  const l1Only = resolveAffectedUnitTests(['src/ts/diagram/plantuml/parser.ts'], { stage: 'L1' });
  assert.strictEqual(l1Only.mode, 'none');
  const l2Stage = resolveAffectedUnitTests(['src/ts/diagram/plantuml/parser.ts'], { stage: 'L2' });
  assert.deepStrictEqual(l2Stage.tests, ['tests/plantuml-core.test.cjs', 'tests/plantuml-layout-and-math.test.cjs']);
  const l1Inclusive = resolveAffectedUnitTests(['src/ts/diagram/plantuml/parser.ts'], { level: 'L1' });
  assert.deepStrictEqual(l1Inclusive.tests, ['tests/plantuml-core.test.cjs', 'tests/plantuml-layout-and-math.test.cjs']);
  assert.deepStrictEqual(resolveSuitesByDomain('PLANTUML'), ['testPlantUml']);
}

// 14. tests/e2e.cjs --list --domain=PLANTUML がビルドなしでも動作すること
{
  const out = execFileSync(process.execPath, [path.resolve(__dirname, 'e2e.cjs'), '--list', '--domain=PLANTUML'], {
    encoding: 'utf8'
  });
  assert.ok(out.includes('testPlantUml'), `testPlantUml が含まれること: ${out}`);
}

// 15. 回帰テスト (#668): matchesUnitTarget のブレース内カンマ分割と逆依存伝播
{
  const layout = resolveAffectedUnitTests(['src/ts/modes/museum-walk/layout.ts'], {}, graph);
  assert.strictEqual(layout.mode, 'partial');
  assert.deepStrictEqual(layout.tests, ['tests/museum-walk-core.test.cjs']);

  const camera = resolveAffectedUnitTests(['src/ts/modes/museum-walk/camera.ts'], {}, graph);
  assert.strictEqual(camera.mode, 'partial');
  assert.deepStrictEqual(camera.tests, ['tests/museum-walk-core.test.cjs']);

  // outline.ts は layout.ts に import されるため逆依存グラフ経由で museum-walk-core へ到達する
  const outline = resolveAffectedUnitTests(['src/ts/modes/museum-walk/outline.ts'], {}, graph);
  assert.strictEqual(outline.mode, 'partial');
  assert.deepStrictEqual(outline.tests, ['tests/museum-walk-core.test.cjs']);

  // escape.ts / hash.ts は共通ユーティリティとして全単体テストへ波及する
  assert.strictEqual(resolveAffectedUnitTests(['src/ts/utils/escape.ts'], {}, graph).mode, 'all');
  assert.strictEqual(resolveAffectedUnitTests(['src/ts/utils/hash.ts'], {}, graph).mode, 'all');
}

// 16. UNIT_FORCE_ALL (#668): 単体テストランナー・ヘルパー変更は L1/L2 全件だが E2E 全件には波及させない
{
  assert.strictEqual(resolveAffectedUnitTests(['tests/run-unit.cjs']).mode, 'all');
  assert.strictEqual(resolveAffectedUnitTests(['tests/helpers/quality-gate-criteria.cjs']).mode, 'all');
  assert.strictEqual(isDocPath('tests/run-unit.cjs'), true);
  assert.strictEqual(isDocPath('tests/helpers/quality-gate-criteria.cjs'), true);
}

console.log('resolve-affected-suites.test.cjs: all assertions passed');

