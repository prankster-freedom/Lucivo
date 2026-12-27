/**
 * tests/helpers/quality-gate-criteria.cjs
 *
 * .claude/skills/test/references/metrics-criteria.md に定義したテストレベル別（L0〜L3）・横断指標の
 * 判定基準（OK / WARN / 要改善 / FAIL）を、tests/run-unit.cjs と tests/e2e.cjs で共有するためのヘルパー。
 *
 * 終了コード方針:
 * - FAIL（ハードゲート）: テスト不合格・フレーク・性能予算超過（ランナー側で exit 1）
 * - WARN / NEEDS_IMPROVEMENT（要改善）: カバレッジ・時間余裕・観点偏りの可視化（exit 0 維持）
 */
'use strict';

const STATUS = Object.freeze({
  OK: 'OK',
  WARN: 'WARN',
  NEEDS_IMPROVEMENT: 'NEEDS_IMPROVEMENT',
  FAIL: 'FAIL'
});

const STATUS_LABELS = Object.freeze({
  OK: 'OK',
  WARN: 'WARN',
  NEEDS_IMPROVEMENT: '要改善',
  FAIL: 'FAIL'
});

const STATUS_RANK = Object.freeze({
  OK: 0,
  WARN: 1,
  NEEDS_IMPROVEMENT: 2,
  FAIL: 3
});

const CRITERIA = Object.freeze({
  l1: Object.freeze({
    changedBranchOkPct: 80,
    changedBranchWarnPct: 60,
    overallBranchOkPct: 75,
    overallBranchWarnPct: 55,
    ratchetMaxDropPt: 1.0,
    hotspotMinBranches: 5
  }),
  l3: Object.freeze({
    suiteTimeWarnRatio: 0.8
  }),
  cross: Object.freeze({
    lowerGateWarnSec: 60
  })
});

function worstStatus(statuses) {
  let worst = STATUS.OK;
  for (const s of statuses) {
    if ((STATUS_RANK[s] ?? 0) > (STATUS_RANK[worst] ?? 0)) {
      worst = s;
    }
  }
  return worst;
}

function makeCheck({ id, label, level, actual, threshold, status, action }) {
  return {
    id,
    label,
    level,
    actual,
    threshold,
    status,
    statusLabel: STATUS_LABELS[status] || status,
    action
  };
}

function classifyBranchPct(pct, okMin, warnMin) {
  if (pct >= okMin) return STATUS.OK;
  if (pct >= warnMin) return STATUS.WARN;
  return STATUS.NEEDS_IMPROVEMENT;
}

/**
 * Unit / Integration テスト（tests/run-unit.cjs）の客観メトリクスを基準に照合して判定する。
 */
function evaluateUnitIntegrationReport({
  summary,
  aspectCounts = {},
  totalSec = 0,
  coverage = null,
  hasL2 = false,
  changedFiles = null
}) {
  const checks = [];
  const filesTotal = summary ? Number(summary.filesTotal || 0) : 0;
  const filesFailed = summary ? Number(summary.filesFailed || 0) : 0;
  const filesPassed = summary ? Number(summary.filesPassed || 0) : 0;

  checks.push(makeCheck({
    id: 'unit-pass',
    label: 'テスト合否',
    level: hasL2 ? 'L1/L2' : 'L1',
    actual: `合格 ${filesPassed}/${filesTotal}（不合格 ${filesFailed}）`,
    threshold: '不合格 0 件（ハードゲート）',
    status: filesFailed === 0 ? STATUS.OK : STATUS.FAIL,
    action: filesFailed === 0 ? 'なし' : '不合格テストの原因を切り分けて修正する'
  }));

  const secNum = Number(totalSec || 0);
  checks.push(makeCheck({
    id: 'lower-gate-time',
    label: '下位ゲート所要時間',
    level: '横断',
    actual: `${secNum.toFixed(2)}s`,
    threshold: `≤ ${CRITERIA.cross.lowerGateWarnSec}s`,
    status: secNum <= CRITERIA.cross.lowerGateWarnSec ? STATUS.OK : STATUS.WARN,
    action: secNum <= CRITERIA.cross.lowerGateWarnSec
      ? 'なし'
      : '重いテストの並列化・分離またはフィクスチャ軽量化を検討する'
  }));

  if (coverage && coverage.totals) {
    const t = coverage.totals;
    const branchPct = Number(t.branchPct || 0);
    const overallStatus = classifyBranchPct(
      branchPct,
      CRITERIA.l1.overallBranchOkPct,
      CRITERIA.l1.overallBranchWarnPct
    );
    checks.push(makeCheck({
      id: 'l1-overall-branch',
      label: '到達済み全体 Branch %',
      level: 'L1',
      actual: `${branchPct}% (${t.branchesCovered}/${t.branchesTotal}, ${t.instrumentedFiles}/${t.productFiles} files)`,
      threshold: `OK ≥ ${CRITERIA.l1.overallBranchOkPct}% / WARN ${CRITERIA.l1.overallBranchWarnPct}〜${CRITERIA.l1.overallBranchOkPct - 1}% / 要改善 < ${CRITERIA.l1.overallBranchWarnPct}%`,
      status: overallStatus,
      action: overallStatus === STATUS.OK
        ? 'なし'
        : '低カバレッジ上位または未到達ホットスポットの純粋ロジック切り出し＋L1 テスト拡充を計画する'
    }));

    if (Array.isArray(changedFiles) && changedFiles.length > 0 && Array.isArray(coverage.files)) {
      const changedSet = new Set(changedFiles.map(f => String(f).replace(/\\/g, '/')));
      const matched = coverage.files.filter(f => changedSet.has(f.file) && f.loaded && f.branchesTotal > 0);
      if (matched.length > 0) {
        const covered = matched.reduce((acc, f) => acc + f.branchesCovered, 0);
        const total = matched.reduce((acc, f) => acc + f.branchesTotal, 0);
        const changedPct = total > 0 ? +((covered / total) * 100).toFixed(1) : 100;
        const changedStatus = classifyBranchPct(
          changedPct,
          CRITERIA.l1.changedBranchOkPct,
          CRITERIA.l1.changedBranchWarnPct
        );
        checks.push(makeCheck({
          id: 'l1-changed-branch',
          label: '変更対象ファイル Branch %',
          level: 'L1',
          actual: `${changedPct}% (${covered}/${total}, ${matched.length} files)`,
          threshold: `OK ≥ ${CRITERIA.l1.changedBranchOkPct}% / WARN ${CRITERIA.l1.changedBranchWarnPct}〜${CRITERIA.l1.changedBranchOkPct - 1}% / 要改善 < ${CRITERIA.l1.changedBranchWarnPct}%`,
          status: changedStatus,
          action: changedStatus === STATUS.OK
            ? 'なし'
            : '変更ファイルの未到達分岐へ L1 テストを追加（除外対象は PR 本文へ根拠明記）'
        }));
      }
    }

    if (Array.isArray(coverage.lowBranchLoaded)) {
      const belowWarn = coverage.lowBranchLoaded.filter(f => f.branchPct < CRITERIA.l1.changedBranchWarnPct);
      const hotspotStatus = belowWarn.length === 0 ? STATUS.OK : STATUS.WARN;
      checks.push(makeCheck({
        id: 'l1-low-branch-hotspots',
        label: `低カバレッジ上位（分岐 ≥ ${CRITERIA.l1.hotspotMinBranches} 件・Branch < ${CRITERIA.l1.changedBranchWarnPct}%）`,
        level: 'L1',
        actual: `${belowWarn.length} 件`,
        threshold: '0 件（改善候補の可視化）',
        status: hotspotStatus,
        action: hotspotStatus === STATUS.OK
          ? 'なし'
          : '下位ファイルから優先度順に純粋ロジック分離・分岐テストを追加する'
      }));
    }
  }

  if (hasL2) {
    const ifBoundary = Number(aspectCounts['if-boundary'] || 0);
    const seqEx = Number(aspectCounts['sequence-exception'] || 0);
    const contract = Number(aspectCounts.contract || 0);
    const l2Balanced = (ifBoundary + seqEx) > 0 || contract === 0;
    checks.push(makeCheck({
      id: 'l2-aspect-balance',
      label: 'L2 異常系観点バランス',
      level: 'L2',
      actual: `I/F 境界 ${ifBoundary} / シーケンス例外 ${seqEx} / 契約 ${contract}`,
      threshold: '契約検証に対し I/F 境界またはシーケンス例外 ≥ 1 件',
      status: l2Balanced ? STATUS.OK : STATUS.WARN,
      action: l2Balanced
        ? 'なし'
        : '境界入力・順序逆転・重複・中断・部分失敗回復のケースを追加するか省略根拠を明記する'
    }));
  }

  const status = worstStatus(checks.map(c => c.status));
  return {
    status,
    statusLabel: STATUS_LABELS[status],
    hardGatePassed: status !== STATUS.FAIL,
    checks
  };
}

/**
 * E2E テスト（tests/e2e.cjs）の客観メトリクスを基準に照合して判定する。
 */
function evaluateE2eReport({
  passed = 0,
  failed = 0,
  byFeature = [],
  suiteStats = [],
  flakyCount = 0
}) {
  const checks = [];
  const total = Number(passed) + Number(failed);

  checks.push(makeCheck({
    id: 'e2e-pass',
    label: 'E2E テスト合否・性能予算',
    level: 'L3',
    actual: `合格 ${passed}/${total}（不合格 ${failed}）`,
    threshold: '不合格 0 件（ハードゲート）',
    status: failed === 0 ? STATUS.OK : STATUS.FAIL,
    action: failed === 0 ? 'なし' : '原因を切り分け (1) 製品修正 / (2) テスト修正 / (3) L1・L2 移管を実施する'
  }));

  checks.push(makeCheck({
    id: 'e2e-flaky',
    label: 'フレーク件数',
    level: 'L3',
    actual: `${flakyCount} 件`,
    threshold: '0 件（リトライ合格扱いを禁止）',
    status: flakyCount === 0 ? STATUS.OK : STATUS.FAIL,
    action: flakyCount === 0 ? 'なし' : '非決定要因（待機・並列競合・状態汚染）を特定し修正する'
  }));

  const slowSuites = (suiteStats || []).filter(
    s => Number(s.limitSec) > 0 && (Number(s.durationSec) / Number(s.limitSec)) >= CRITERIA.l3.suiteTimeWarnRatio
  );
  checks.push(makeCheck({
    id: 'e2e-suite-time',
    label: 'スイート実行時間上限比',
    level: 'L3',
    actual: slowSuites.length === 0
      ? `上限 ${Math.round(CRITERIA.l3.suiteTimeWarnRatio * 100)}% 超 0 件`
      : `${slowSuites.length} 件（${slowSuites.slice(0, 3).map(s => `${s.name} ${s.durationSec}s/${s.limitSec}s`).join(', ')}）`,
    threshold: `全スイート上限の < ${Math.round(CRITERIA.l3.suiteTimeWarnRatio * 100)}%`,
    status: slowSuites.length === 0 ? STATUS.OK : STATUS.WARN,
    action: slowSuites.length === 0
      ? 'なし'
      : 'スイート分割・並列化、または L1/L2 責務重複の下位移管を検討する'
  }));

  const missingReq = (byFeature || []).filter(f => Number(f.requirementSuites || 0) === 0);
  checks.push(makeCheck({
    id: 'e2e-feature-requirements',
    label: 'Feature 別要件ベース充足',
    level: 'L3',
    actual: missingReq.length === 0
      ? `全 ${byFeature.length} ドメイン充足`
      : `欠落 ${missingReq.length} ドメイン（${missingReq.map(f => f.domain).join(', ')}）`,
    threshold: '対象 Feature に要件ベース ≥ 1 件',
    status: missingReq.length === 0 ? STATUS.OK : STATUS.WARN,
    action: missingReq.length === 0
      ? 'なし'
      : '対象 Feature の主要シナリオ E2E を追加するか省略根拠を明記する'
  }));

  const status = worstStatus(checks.map(c => c.status));
  return {
    status,
    statusLabel: STATUS_LABELS[status],
    hardGatePassed: status !== STATUS.FAIL,
    checks
  };
}

/**
 * 判定結果を summary.md 冒頭用の Markdown セクションへ整形する。
 */
function renderEvaluationMarkdown(evaluation) {
  const lines = [
    '## 判定サマリー（客観メトリクス基準）',
    '',
    `- 総合判定: **${evaluation.statusLabel}**（ハードゲート: ${evaluation.hardGatePassed ? '通過' : '停止'}）`,
    '',
    '| 項目 | レベル | 実測値 | 基準 | 判定 | 推奨アクション |',
    '| :--- | :----- | :----- | :--- | :--- | :------------- |'
  ];
  for (const c of evaluation.checks) {
    lines.push(`| ${c.label} | ${c.level} | ${c.actual} | ${c.threshold} | **${c.statusLabel}** | ${c.action} |`);
  }
  lines.push('');
  return lines;
}

module.exports = {
  STATUS,
  STATUS_LABELS,
  CRITERIA,
  worstStatus,
  evaluateUnitIntegrationReport,
  evaluateE2eReport,
  renderEvaluationMarkdown
};
