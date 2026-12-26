/**
 * tools/check-ci-changes.cjs
 *
 * GitHub Actions (e2e.yml) でブランチ別・テストレベル別の実行計画（CI プラン）を判定するスクリプト。
 *
 * 判定ルール:
 * 1. L1/L2 (unit): PR 全体 (BASE..HEAD) が純粋ドキュメント（PURE_DOC_PATTERNS）のみなら SKIP (unit=false)
 * 2. L3 (e2e / webkit):
 *    - PR 全体 (BASE..HEAD) がドキュメント・単体テスト・非配布ツール・版番号のみなら SKIP
 *    - 直前 push (BEFORE..HEAD) の増分が同上であり、直前コミットの必須 E2E チェックが成功していれば SKIP
 *    - それ以外は BASE_REF（canary / main / maintenance/*）と PR ラベルに応じて計画を決める
 *      - canary: Chromium 影響部分（WebKit は ci:webkit / ci:full-e2e 指定時のみ）
 *      - main / maintenance/*: 影響部分＋主要スモークの 2 エンジン（共通基盤・ci:full-e2e 時は全件）
 */

'use strict';

const { execSync } = require('child_process');
const fs = require('fs');
const {
  resolveAffectedSuites,
  isPureDocFile,
  isDocFile,
  PURE_DOC_PATTERNS,
  DOC_PATTERNS,
  SMOKE_SUITES
} = require('./resolve-affected-suites.cjs');

const REQUIRED_E2E_CHECK_NAMES = ['test', 'test-webkit'];

function isPureDocPath(filePath) {
  return isPureDocFile(filePath);
}

function isDocPath(filePath) {
  return isDocFile(filePath);
}

function isPackageVersionOnlyDiff(fromCommit, toCommit, filePath) {
  try {
    const diff = execSync(`git diff -U0 "${fromCommit}" "${toCommit}" -- "${filePath}"`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore']
    });
    const lines = diff
      .split('\n')
      .map(l => l.trim())
      .filter(l => (l.startsWith('+') || l.startsWith('-')) && !l.startsWith('+++') && !l.startsWith('---'));

    if (lines.length === 0) return true; // 差分なし
    return lines.every(l => /^[+-]\s*"version":\s*"[^"]+",?$/.test(l));
  } catch {
    return false;
  }
}

function listDiffFiles(fromCommit, toCommit) {
  const output = execSync(`git diff --name-only "${fromCommit}" "${toCommit}"`, {
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'ignore']
  });
  return output.split('\n').map(f => f.trim()).filter(Boolean);
}

function areAllFilesPureDocs(fromCommit, toCommit) {
  try {
    const files = listDiffFiles(fromCommit, toCommit);
    if (files.length === 0) return true;
    return files.every(isPureDocPath);
  } catch {
    return false;
  }
}

function areAllFilesDocsOrVersion(fromCommit, toCommit) {
  try {
    const files = listDiffFiles(fromCommit, toCommit);
    if (files.length === 0) return true;

    for (const file of files) {
      if (isDocPath(file)) continue;
      if (file === 'package.json' || file === 'package-lock.json') {
        if (isPackageVersionOnlyDiff(fromCommit, toCommit, file)) continue;
        return false;
      }
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isCheckRunsAllPassed(checkRuns, requiredNames = REQUIRED_E2E_CHECK_NAMES) {
  if (!Array.isArray(checkRuns)) return false;
  return requiredNames.every(name => {
    const run = checkRuns.find(r => r.name === name);
    return Boolean(run && run.status === 'completed' && run.conclusion === 'success');
  });
}

async function checkPreviousCommitTestSuccess(repo, commitSha, token, requiredNames = REQUIRED_E2E_CHECK_NAMES) {
  if (!repo || !commitSha || !token) {
    return false;
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/commits/${commitSha}/check-runs`, {
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${token}`,
        'User-Agent': 'lucivo-ci-changes-check'
      }
    });
    if (!res.ok) {
      console.warn(`check-runs API returned HTTP ${res.status}`);
      return false;
    }
    const data = await res.json();
    const checkRuns = data.check_runs || [];
    for (const name of requiredNames) {
      const run = checkRuns.find(r => r.name === name);
      if (!run) {
        console.log(`Previous commit ${commitSha.slice(0, 7)} has no '${name}' check-run.`);
      } else {
        console.log(`Previous commit ${commitSha.slice(0, 7)} '${name}' status: ${run.status}, conclusion: ${run.conclusion}`);
      }
    }
    return isCheckRunsAllPassed(checkRuns, requiredNames);
  } catch (err) {
    console.warn(`Failed to fetch check-runs: ${err.message}`);
    return false;
  }
}

function parsePrLabels(raw) {
  if (Array.isArray(raw)) {
    return raw.map(v => (typeof v === 'string' ? v : v && v.name ? v.name : '')).map(s => s.trim().toLowerCase()).filter(Boolean);
  }
  if (!raw) return [];
  const text = String(raw).trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsePrLabels(parsed);
    } catch {
      // カンマ区切りとしてフォールバック
    }
  }
  return text.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}

function getBranchTestPolicy(baseRef, headRef, prLabels) {
  const labels = new Set(parsePrLabels(prLabels));
  const hasFull = labels.has('ci:full-e2e');
  const hasWebkit = labels.has('ci:webkit');
  const base = String(baseRef || '').trim();

  if (base === 'canary') {
    return {
      tier: 'canary-feature',
      e2eStrategy: hasFull ? 'full' : 'affected',
      includeSmoke: false,
      webkitStrategy: hasFull ? 'full' : (hasWebkit ? 'affected' : 'skip'),
      requiredPrevChecks: hasWebkit || hasFull ? ['test', 'test-webkit'] : ['test']
    };
  }

  if (base === 'main') {
    return {
      tier: 'main-promotion',
      e2eStrategy: hasFull ? 'full' : 'affected-with-smoke',
      includeSmoke: true,
      webkitStrategy: hasFull ? 'full' : 'affected-with-smoke',
      requiredPrevChecks: ['test', 'test-webkit']
    };
  }

  if (base.startsWith('maintenance/')) {
    return {
      tier: 'maintenance',
      e2eStrategy: hasFull ? 'full' : 'affected-with-smoke',
      includeSmoke: true,
      webkitStrategy: hasFull ? 'full' : 'affected-with-smoke',
      requiredPrevChecks: ['test', 'test-webkit']
    };
  }

  return {
    tier: 'fallback-full',
    e2eStrategy: 'full',
    includeSmoke: true,
    webkitStrategy: 'full',
    requiredPrevChecks: ['test', 'test-webkit']
  };
}

async function evaluateE2E({ base, head, before, repo, token, requiredNames }) {
  if (!base || !head) {
    console.log('BASE or HEAD not specified. Defaulting to e2e=true');
    return { e2e: true, reason: 'missing-base-or-head' };
  }

  // 1. PR 全体の差分チェック (BASE..HEAD)
  console.log(`Checking overall PR changes (${base.slice(0, 7)}..${head.slice(0, 7)})...`);
  if (areAllFilesDocsOrVersion(base, head)) {
    return { e2e: false, reason: 'overall-docs-or-version-only' };
  }

  // 2. 増分差分チェック (BEFORE..HEAD)
  const isZeroSha = !before || /^0+$/.test(before);
  if (!isZeroSha && before !== head) {
    console.log(`Checking incremental changes (${before.slice(0, 7)}..${head.slice(0, 7)})...`);
    if (areAllFilesDocsOrVersion(before, head)) {
      console.log('Incremental changes are docs/version-only. Checking previous commit test result...');
      const prevSuccess = await checkPreviousCommitTestSuccess(repo, before, token, requiredNames);
      if (prevSuccess) {
        return { e2e: false, reason: 'incremental-docs-only-and-prev-test-passed' };
      } else {
        console.log('Previous commit test was not successful or not found. E2E test required.');
        return { e2e: true, reason: 'prev-test-not-successful' };
      }
    }
  }

  return { e2e: true, reason: 'code-changes-present' };
}

async function evaluateCiPlan({
  base,
  head,
  before,
  baseRef,
  headRef,
  prLabels,
  repo,
  token,
  changedFiles,
  allDocsOrVersion,
  allPureDocs,
  incrementalDocsOrVersion,
  checkPrevFn,
  reverseGraph
}) {
  const policy = getBranchTestPolicy(baseRef, headRef, prLabels);

  if ((!base || !head) && !Array.isArray(changedFiles)) {
    return {
      tier: policy.tier,
      unit: true,
      e2e: true,
      e2eMode: 'full',
      suites: [],
      webkit: policy.webkitStrategy !== 'skip',
      webkitSuites: [],
      reason: 'missing-base-or-head'
    };
  }

  const pureDocs = typeof allPureDocs === 'boolean'
    ? allPureDocs
    : (Array.isArray(changedFiles) ? changedFiles.every(isPureDocPath) : areAllFilesPureDocs(base, head));
  const unit = !pureDocs;

  const overallDocsOnly = typeof allDocsOrVersion === 'boolean'
    ? allDocsOrVersion
    : (Array.isArray(changedFiles) ? changedFiles.every(isDocPath) : areAllFilesDocsOrVersion(base, head));

  if (overallDocsOnly) {
    return {
      tier: policy.tier,
      unit,
      e2e: false,
      e2eMode: 'skip',
      suites: [],
      webkit: false,
      webkitSuites: [],
      reason: pureDocs ? 'overall-pure-docs-only' : 'overall-docs-or-version-only'
    };
  }

  const isZeroSha = !before || /^0+$/.test(before);
  if ((!isZeroSha && before !== head) || typeof incrementalDocsOrVersion === 'boolean') {
    const incDocsOnly = typeof incrementalDocsOrVersion === 'boolean'
      ? incrementalDocsOrVersion
      : areAllFilesDocsOrVersion(before, head);
    if (incDocsOnly) {
      const checker = checkPrevFn || checkPreviousCommitTestSuccess;
      const prevOk = await checker(repo, before, token, policy.requiredPrevChecks);
      if (prevOk) {
        return {
          tier: policy.tier,
          unit,
          e2e: false,
          e2eMode: 'skip',
          suites: [],
          webkit: false,
          webkitSuites: [],
          reason: 'incremental-docs-only-and-prev-test-passed'
        };
      }
    }
  }

  let files = changedFiles;
  if (!Array.isArray(files)) {
    try {
      files = listDiffFiles(base, head);
    } catch (err) {
      console.warn(`Failed to list diff files, falling back to full E2E: ${err.message}`);
      return {
        tier: policy.tier,
        unit: true,
        e2e: true,
        e2eMode: 'full',
        suites: [],
        webkit: policy.webkitStrategy !== 'skip',
        webkitSuites: [],
        reason: 'diff-failed-fallback-full'
      };
    }
  }

  const resolved = resolveAffectedSuites(files, reverseGraph);
  if (policy.e2eStrategy === 'full' || resolved.mode === 'all') {
    const webkit = policy.webkitStrategy !== 'skip';
    return {
      tier: policy.tier,
      unit,
      e2e: true,
      e2eMode: 'full',
      suites: [],
      webkit,
      webkitSuites: [],
      reason: policy.e2eStrategy === 'full' ? `policy-full:${policy.tier}` : resolved.reason
    };
  }

  const mergedSuites = policy.includeSmoke
    ? Array.from(new Set([...resolved.suites, ...SMOKE_SUITES]))
    : resolved.suites.slice();
  const webkit = policy.webkitStrategy !== 'skip';

  return {
    tier: policy.tier,
    unit,
    e2e: true,
    e2eMode: policy.includeSmoke ? 'affected-with-smoke' : 'affected',
    suites: mergedSuites,
    webkit,
    webkitSuites: webkit ? mergedSuites.slice() : [],
    reason: policy.includeSmoke ? 'affected-with-smoke' : resolved.reason
  };
}

function formatPlanSummary(plan, baseRef, headRef) {
  const suitesText = plan.e2e
    ? (plan.suites.length > 0 ? `${plan.suites.length} スイート` : '全スイート')
    : 'スキップ';
  const webkitText = plan.webkit
    ? (plan.webkitSuites.length > 0 ? `${plan.webkitSuites.length} スイート` : '全対象スイート')
    : 'スキップ';
  return [
    '## CI テスト実行計画（Track 1）',
    '',
    '| 項目 | 値 |',
    '| :--- | :-- |',
    `| ブランチ遷移 | \`${headRef || '-'}\` → \`${baseRef || '-'}\` |`,
    `| ゲート区分 | \`${plan.tier}\` |`,
    `| L1/L2（unit-integration） | \`${plan.unit ? 'RUN' : 'SKIP'}\` |`,
    `| L3 Chromium（test） | \`${plan.e2eMode}\`（${suitesText}） |`,
    `| L3 WebKit（test-webkit） | \`${plan.webkit ? 'RUN' : 'SKIP'}\`（${webkitText}） |`,
    `| 判定根拠 | \`${plan.reason}\` |`,
    ''
  ].join('\n');
}

async function main() {
  const base = process.env.BASE || process.argv[2];
  const head = process.env.HEAD || process.env.GITHUB_SHA || process.argv[3] || 'HEAD';
  const before = process.env.BEFORE || process.argv[4] || '';
  const baseRef = process.env.BASE_REF || '';
  const headRef = process.env.HEAD_REF || '';
  const prLabels = process.env.PR_LABELS || '';
  const repo = process.env.GITHUB_REPOSITORY || process.argv[5] || '';
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

  const plan = await evaluateCiPlan({
    base,
    head,
    before,
    baseRef,
    headRef,
    prLabels,
    repo,
    token
  });

  const suitesOutput = plan.suites.join(' ');
  const webkitSuitesOutput = plan.webkitSuites.join(' ');
  const summary = formatPlanSummary(plan, baseRef, headRef);
  console.log(summary);
  console.log(`Result: tier=${plan.tier} unit=${plan.unit} e2e=${plan.e2e} e2e_mode=${plan.e2eMode} webkit=${plan.webkit} (${plan.reason})`);

  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      [
        `tier=${plan.tier}`,
        `unit=${plan.unit}`,
        `e2e=${plan.e2e}`,
        `e2e_mode=${plan.e2eMode}`,
        `suites=${suitesOutput}`,
        `webkit=${plan.webkit}`,
        `webkit_suites=${webkitSuitesOutput}`,
        `reason=${plan.reason}`
      ].join('\n') + '\n'
    );
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error('Unexpected error in check-ci-changes:', err);
    if (process.env.GITHUB_OUTPUT) {
      fs.appendFileSync(
        process.env.GITHUB_OUTPUT,
        'tier=error-fallback\nunit=true\ne2e=true\ne2e_mode=full\nsuites=\nwebkit=true\nwebkit_suites=\nreason=error-fallback\n'
      );
    }
    process.exit(0); // 判定失敗時もワークフロー自体を落とさず安全側に倒す
  });
}

module.exports = {
  PURE_DOC_PATTERNS,
  DOC_PATTERNS,
  REQUIRED_E2E_CHECK_NAMES,
  isPureDocPath,
  isDocPath,
  isPackageVersionOnlyDiff,
  areAllFilesPureDocs,
  areAllFilesDocsOrVersion,
  isCheckRunsAllPassed,
  checkPreviousCommitTestSuccess,
  parsePrLabels,
  getBranchTestPolicy,
  evaluateE2E,
  evaluateCiPlan,
  formatPlanSummary
};
