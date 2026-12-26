/**
 * tests/check-architecture-health.test.cjs
 *
 * tools/check-architecture-health.cjs の単体テスト。
 */
'use strict';

const assert = require('assert');
const {
  DOCUMENTED_CYCLE_ALLOWLIST,
  detectCycles,
  checkBoundaryViolations,
  analyzeArchitecture,
  formatHealthMarkdown
} = require('../tools/check-architecture-health.cjs');

// 1. 循環依存検出
{
  const cyclic = new Map([
    ['a.ts', new Set(['b.ts'])],
    ['b.ts', new Set(['c.ts'])],
    ['c.ts', new Set(['a.ts'])],
    ['d.ts', new Set()]
  ]);
  const cycles = detectCycles(cyclic);
  assert.strictEqual(cycles.length, 1);
  assert.deepStrictEqual(cycles[0], ['a.ts', 'b.ts', 'c.ts', 'a.ts']);

  const acyclic = new Map([
    ['a.ts', new Set(['b.ts'])],
    ['b.ts', new Set(['c.ts'])],
    ['c.ts', new Set()]
  ]);
  assert.deepStrictEqual(detectCycles(acyclic), []);
}

// 2. 境界違反・許可リスト判定
{
  const deps = new Map([
    ['src/ts/modes/foo/index.ts', new Set(['src/ts/ui/state.ts'])],
    ['src/ts/utils/helper.ts', new Set(['src/ts/diagram/scope.ts'])],
    ['src/ts/markdown/known.ts', new Set(['src/ts/ui/state.ts'])],
    ['src/ts/markdown/new-bad.ts', new Set(['src/ts/ui/view-controls.ts'])]
  ]);
  const allow = new Set(['src/ts/markdown/known.ts->src/ts/ui/state.ts']);
  const res = checkBoundaryViolations(deps, allow);
  assert.strictEqual(res.knownBaseline.length, 1);
  assert.strictEqual(res.violations.length, 3);
}

// 3. 許可リスト外の循環が新規循環として報告されること
{
  const report = analyzeArchitecture(undefined, { cycleAllowlist: new Set() });
  assert.strictEqual(report.cycles.length, DOCUMENTED_CYCLE_ALLOWLIST.size);
  assert.strictEqual(report.knownBaselineCycles.length, 0);
}

// 4. 実リポジトリの健全性（新規循環依存 0 件・既知ベースライン 3 件・新規境界違反 0 件）
{
  const report = analyzeArchitecture();
  assert.deepStrictEqual(report.cycles, [], `新規循環依存を検出: ${JSON.stringify(report.cycles)}`);
  assert.strictEqual(report.knownBaselineCycles.length, 3, '既知ベースライン循環依存の件数が一致すること');
  assert.deepStrictEqual(report.boundaryViolations, [], `新規境界違反を検出: ${JSON.stringify(report.boundaryViolations)}`);
  assert.ok(report.metrics.totalFiles >= 100);
  const md = formatHealthMarkdown(report);
  assert.ok(md.includes('アーキテクチャ健全性レポート'));
  assert.ok(md.includes('既知の循環依存'));
}

console.log('check-architecture-health.test.cjs: all assertions passed');
