/**
 * tests/check-scheduled-gate.test.cjs
 *
 * tools/check-scheduled-gate.cjs の単体テスト。
 */
'use strict';

const assert = require('assert');
const {
  TRACK_THRESHOLDS,
  parseNumstatOutput,
  parseNameStatusOutput,
  evaluateScheduledGate,
  findLastExecutedRun
} = require('../tools/check-scheduled-gate.cjs');

async function runTests() {
  // 1. parseNumstatOutput: 純粋文書・lock 除外・共通基盤検知・regression の E2E 非対象除外
  {
    const sample = [
      '10\t2\tdoc/1.SRS.md',
      '500\t300\tpackage-lock.json',
      '30\t10\tsrc/ts/ui/analytics.ts',
      '80\t20\ttests/i18n.test.cjs',
      '5\t0\tpackage.json'
    ].join('\n');
    const parsedQuality = parseNumstatOutput(sample, { ignoreNonE2E: false });
    assert.strictEqual(parsedQuality.codeFiles, 4, 'quality では tests/*.test.cjs もコード変更として数える');
    assert.strictEqual(parsedQuality.changedLines, 145, 'package-lock.json の行数は除外する');
    assert.strictEqual(parsedQuality.coreTouched, true, 'package.json は coreTouched');

    const parsedRegression = parseNumstatOutput(sample, { ignoreNonE2E: true });
    assert.strictEqual(parsedRegression.codeFiles, 3, 'regression では push/PR で検証済みの tests/*.test.cjs を除外する');
    assert.strictEqual(parsedRegression.changedLines, 45, 'regression では tests/*.test.cjs の行数を除外する');
  }

  // 2. parseNameStatusOutput: 構造変更検知
  {
    assert.strictEqual(parseNameStatusOutput('M\tsrc/ts/ui/analytics.ts').structuralChange, false);
    assert.strictEqual(parseNameStatusOutput('A\tsrc/ts/ui/new-feature.ts').structuralChange, true);
    assert.strictEqual(parseNameStatusOutput('R100\tsrc/ts/a.ts\tsrc/ts/b.ts').structuralChange, true);
    assert.strictEqual(parseNameStatusOutput('M\tpackage.json').structuralChange, true);
    assert.strictEqual(parseNameStatusOutput('A\tdoc/new-note.md').structuralChange, false);
  }

  // 3. evaluateScheduledGate: regression の全分岐
  {
    assert.strictEqual(evaluateScheduledGate({ track: 'regression', force: true, hasLastRun: true }).reason, 'manual-force');
    assert.strictEqual(evaluateScheduledGate({ track: 'regression', force: false, hasLastRun: false }).reason, 'no-previous-executed-run');

    const baseStats = { commits: 1, codeFiles: 2, changedLines: 50, coreTouched: false, structuralChange: false, daysSinceLast: 1 };
    assert.strictEqual(evaluateScheduledGate({ track: 'regression', hasLastRun: true, stats: baseStats }).shouldRun, false);
    assert.strictEqual(evaluateScheduledGate({ track: 'regression', hasLastRun: true, stats: { ...baseStats, commits: 0, daysSinceLast: 5 } }).reason, 'no-new-commits');
    assert.strictEqual(evaluateScheduledGate({ track: 'regression', hasLastRun: true, stats: { ...baseStats, commits: 0, daysSinceLast: 30 } }).reason, 'max-idle-interval-reached');
    assert.strictEqual(evaluateScheduledGate({ track: 'regression', hasLastRun: true, stats: { ...baseStats, daysSinceLast: 14 } }).reason, 'max-interval-with-commits');
    assert.strictEqual(evaluateScheduledGate({ track: 'regression', hasLastRun: true, stats: { ...baseStats, coreTouched: true } }).reason, 'core-files-touched');
    assert.strictEqual(evaluateScheduledGate({ track: 'regression', hasLastRun: true, stats: { ...baseStats, codeFiles: TRACK_THRESHOLDS.regression.minCodeFiles } }).reason, 'code-files-threshold-exceeded');
    assert.strictEqual(evaluateScheduledGate({ track: 'regression', hasLastRun: true, stats: { ...baseStats, changedLines: TRACK_THRESHOLDS.regression.minChangedLines } }).reason, 'changed-lines-threshold-exceeded');
  }

  // 4. evaluateScheduledGate: quality の構造変更・閾値分岐
  {
    const baseStats = { commits: 1, codeFiles: 1, changedLines: 40, coreTouched: false, structuralChange: false, daysSinceLast: 2 };
    assert.strictEqual(evaluateScheduledGate({ track: 'quality', hasLastRun: true, stats: baseStats }).shouldRun, false);
    assert.strictEqual(evaluateScheduledGate({ track: 'quality', hasLastRun: true, stats: { ...baseStats, structuralChange: true } }).reason, 'structural-change-detected');
    assert.strictEqual(evaluateScheduledGate({ track: 'quality', hasLastRun: true, stats: { ...baseStats, codeFiles: TRACK_THRESHOLDS.quality.minCodeFiles } }).reason, 'code-files-threshold-exceeded');
    assert.strictEqual(evaluateScheduledGate({ track: 'quality', hasLastRun: true, stats: { ...baseStats, changedLines: TRACK_THRESHOLDS.quality.minChangedLines } }).reason, 'changed-lines-threshold-exceeded');
  }

  // 5. findLastExecutedRun: skipped の実行は無視し、実実行 success の最新回を選ぶ
  {
    const mockFetch = async url => {
      if (url.includes('/actions/workflows/')) {
        return {
          ok: true,
          json: async () => ({
            workflow_runs: [
              { id: 103, head_sha: 'ccc', updated_at: '2026-12-26T00:00:00Z' },
              { id: 102, head_sha: 'bbb', updated_at: '2026-12-25T00:00:00Z' },
              { id: 101, head_sha: 'aaa', updated_at: '2026-12-24T00:00:00Z' }
            ]
          })
        };
      }
      if (url.includes('/runs/103/jobs')) {
        return { ok: true, json: async () => ({ jobs: [{ name: 'full-regression', status: 'completed', conclusion: 'skipped' }] }) };
      }
      if (url.includes('/runs/102/jobs')) {
        return { ok: true, json: async () => ({ jobs: [{ name: 'full-regression', status: 'completed', conclusion: 'failure' }] }) };
      }
      if (url.includes('/runs/101/jobs')) {
        return { ok: true, json: async () => ({ jobs: [{ name: 'full-regression', status: 'completed', conclusion: 'success', completed_at: '2026-12-24T01:00:00Z' }] }) };
      }
      return { ok: false, status: 404 };
    };
    const found = await findLastExecutedRun({
      repo: 'owner/repo',
      token: 'dummy',
      workflowFile: 'scheduled-regression.yml',
      executionJobName: 'full-regression',
      fetchImpl: mockFetch
    });
    assert.ok(found, 'success の回を返す');
    assert.strictEqual(found.runId, 101);
    assert.strictEqual(found.headSha, 'aaa');
  }

  console.log('check-scheduled-gate.test.cjs: all assertions passed');
}

runTests().catch(err => {
  console.error(err);
  process.exit(1);
});
