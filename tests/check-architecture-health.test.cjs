/**
 * tests/check-architecture-health.test.cjs
 *
 * tools/check-architecture-health.cjs の単体テスト。
 */
'use strict';

const assert = require('assert');
const {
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

// 3. 実リポジトリの健全性（循環依存 0 件・新規境界違反 0 件）
{
  const report = analyzeArchitecture();
  assert.deepStrictEqual(report.cycles, [], `循環依存を検出: ${JSON.stringify(report.cycles)}`);
  assert.deepStrictEqual(report.boundaryViolations, [], `新規境界違反を検出: ${JSON.stringify(report.boundaryViolations)}`);
  assert.ok(report.metrics.totalFiles >= 100);
  const md = formatHealthMarkdown(report);
  assert.ok(md.includes('アーキテクチャ健全性レポート'));
  assert.ok(md.includes('循環依存: **0** 件'));
}

console.log('check-architecture-health.test.cjs: all assertions passed');
