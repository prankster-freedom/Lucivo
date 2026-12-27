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
  resolveAffectedUnitTests,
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

function resolveUnitPlanForPolicy({ policy, pureDocs, files, reverseGraph }) {
  if (pureDocs) {
    return { unit: false, unitMode: 'skip', unitTests: [] };
  }
  // main / maintenance 昇格や ci:full-e2e、差分取得不能時は安全のため L1/L2 全件実行
  if (policy.tier !== 'canary-feature' || policy.e2eStrategy === 'full' || !Array.isArray(files)) {
    return { unit: true, unitMode: 'full', unitTests: [] };
  }
  const resolved = resolveAffectedUnitTests(files, {}, reverseGraph);
  if (resolved.mode === 'all') {
    return { unit: true, unitMode: 'full', unitTests: [] };
  }
  if (resolved.mode === 'partial') {
    return { unit: true, unitMode: 'affected', unitTests: resolved.tests };
  }
  return { unit: false, unitMode: 'skip', unitTests: [] };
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
      unitMode: 'full',
      unitTests: [],
      e2e: true,
      e2eMode: 'full',
      suites: [],
      webkit: policy.webkitStrategy !== 'skip',
      webkitSuites: [],
      reason: 'missing-base-or-head'
    };
  }

  let files = Array.isArray(changedFiles) ? changedFiles : null;
  if (!files && base && head) {
    try {
      files = listDiffFiles(base, head);
    } catch (err) {
      console.warn(`Failed to list diff files: ${err.message}`);
      files = null;
    }
  }

  const pureDocs = typeof allPureDocs === 'boolean'
    ? allPureDocs
    : (Array.isArray(files) ? files.every(isPureDocPath) : areAllFilesPureDocs(base, head));
  const unitPlan = resolveUnitPlanForPolicy({ policy, pureDocs, files, reverseGraph });

  const overallDocsOnly = typeof allDocsOrVersion === 'boolean'
    ? allDocsOrVersion
    : (Array.isArray(changedFiles) ? changedFiles.every(isDocPath) : areAllFilesDocsOrVersion(base, head));

  if (overallDocsOnly) {
    return {
      tier: policy.tier,
      unit: unitPlan.unit,
      unitMode: unitPlan.unitMode,
      unitTests: unitPlan.unitTests,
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
          unit: unitPlan.unit,
          unitMode: unitPlan.unitMode,
          unitTests: unitPlan.unitTests,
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

  if (!Array.isArray(files)) {
    return {
      tier: policy.tier,
      unit: true,
      unitMode: 'full',
      unitTests: [],
      e2e: true,
      e2eMode: 'full',
      suites: [],
      webkit: policy.webkitStrategy !== 'skip',
      webkitSuites: [],
      reason: 'diff-failed-fallback-full'
    };
  }

  const resolved = resolveAffectedSuites(files, reverseGraph);
  if (policy.e2eStrategy === 'full' || resolved.mode === 'all') {
    const webkit = policy.webkitStrategy !== 'skip';
    return {
      tier: policy.tier,
      unit: unitPlan.unit,
      unitMode: unitPlan.unitMode,
      unitTests: unitPlan.unitTests,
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
    unit: unitPlan.unit,
    unitMode: unitPlan.unitMode,
    unitTests: unitPlan.unitTests,
    e2e: true,
    e2eMode: policy.includeSmoke ? 'affected-with-smoke' : 'affected',
    suites: mergedSuites,
    webkit,
    webkitSuites: webkit ? mergedSuites.slice() : [],
    reason: policy.includeSmoke ? 'affected-with-smoke' : resolved.reason
  };
}

function formatPlanSummary(plan, baseRef, headRef) {
  const unitText = !plan.unit
    ? 'SKIP'
    : (plan.unitMode === 'affected' ? `affected（${plan.unitTests.length} 本）` : 'full（全件）');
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
    `| L1/L2（unit-integration） | \`${plan.unit ? 'RUN' : 'SKIP'}\`（${unitText}） |`,
    `| L3 Chromium（test） | \`${plan.e2eMode}\`（${suitesText}） |`,
    `| L3 WebKit（test-webkit） | \`${plan.webkit ? 'RUN' : 'SKIP'}\`（${webkitText}） |`,
    `| 判定根拠 | \`${plan.reason}\` |`,
    ''
  ].join('\n');
}

function commitExists(sha) {
  if (!sha || /^0+$/.test(sha)) return false;
  try {
    execSync(`git cat-file -e "${sha}^{commit}"`, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function resolvePushBaseSha(before, head = 'HEAD') {
  if (commitExists(before) && before !== head) return before;
  for (const ref of ['origin/canary', 'origin/main']) {
    try {
      const mb = execSync(`git merge-base "${ref}" "${head}"`, {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'ignore']
      }).trim();
      if (mb && mb !== head) return mb;
    } catch {
      // 次の候補へ
    }
  }
  try {
    const parent = execSync(`git rev-parse "${head}^"`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore']
    }).trim();
    if (parent && parent !== head) return parent;
  } catch {
    // 初回コミット等
  }
  return '';
}

async function hasOpenPrForBranch({ repo, refName, token, fetchImpl = fetch }) {
  if (!repo || !refName || !token) return false;
  const owner = repo.split('/')[0];
  if (!owner) return false;
  try {
    const url = `https://api.github.com/repos/${repo}/pulls?state=open&head=${encodeURIComponent(`${owner}:${refName}`)}&per_page=1`;
    const res = await fetchImpl(url, {
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${token}`,
        'User-Agent': 'lucivo-push-unit-plan'
      }
    });
    if (!res.ok) {
      console.warn(`pulls API returned HTTP ${res.status}`);
      return false;
    }
    const pulls = await res.json();
    return Array.isArray(pulls) && pulls.length > 0;
  } catch (err) {
    console.warn(`Failed to check open PRs: ${err.message}`);
    return false;
  }
}

/**
 * push イベント（unit-push.yml）向けに、影響する L1/L2 単体・結合テストの実行計画を判定する。
 */
async function evaluatePushUnitPlan({
  before = '',
  head = 'HEAD',
  refName = '',
  repo = '',
  token = '',
  changedFiles = null,
  hasOpenPrFn = null,
  resolveBaseFn = null,
  reverseGraph = null
}) {
  const isFeatureBranch = /^(?:feature|fix)\//.test(String(refName || ''));
  if (isFeatureBranch) {
    const checker = hasOpenPrFn || hasOpenPrForBranch;
    const hasPr = await checker({ repo, refName, token });
    if (hasPr) {
      return {
        run: false,
        mode: 'skip',
        base: '',
        head,
        tests: [],
        reason: 'open-pr-handled-by-e2e-workflow'
      };
    }
  }

  let base = '';
  let files = Array.isArray(changedFiles) ? changedFiles : null;
  if (!files) {
    base = (resolveBaseFn || resolvePushBaseSha)(before, head);
    if (!base) {
      return {
        run: true,
        mode: 'full',
        base: '',
        head,
        tests: [],
        reason: 'base-unavailable-fallback-full'
      };
    }
    try {
      files = listDiffFiles(base, head);
    } catch (err) {
      console.warn(`Failed to list push diff files: ${err.message}`);
      return {
        run: true,
        mode: 'full',
        base,
        head,
        tests: [],
        reason: 'diff-failed-fallback-full'
      };
    }
  } else {
    base = before && !/^0+$/.test(before) ? before : '';
  }

  if (files.length === 0) {
    return {
      run: false,
      mode: 'skip',
      base,
      head,
      tests: [],
      reason: 'no-changed-files'
    };
  }

  const resolved = resolveAffectedUnitTests(files, {}, reverseGraph);
  if (resolved.mode === 'none') {
    return {
      run: false,
      mode: 'skip',
      base,
      head,
      tests: [],
      reason: 'no-affected-unit-tests'
    };
  }
  if (resolved.mode === 'all') {
    return {
      run: true,
      mode: 'full',
      base,
      head,
      tests: resolved.tests,
      reason: 'unit-force-all'
    };
  }
  return {
    run: true,
    mode: 'affected',
    base,
    head,
    tests: resolved.tests,
    reason: 'affected-unit-tests-resolved'
  };
}

function formatPushUnitSummary(plan, refName) {
  const modeText = !plan.run
    ? 'SKIP'
    : (plan.mode === 'affected' ? `affected（${plan.tests.length} 本）` : 'full（全件）');
  return [
    '## Push 影響単体・結合テスト計画（Affected Unit Tests）',
    '',
    '| 項目 | 値 |',
    '| :--- | :-- |',
    `| ブランチ | \`${refName || '-'}\` |`,
    `| 比較範囲 | \`${plan.base ? plan.base.slice(0, 7) : '-'}\`..\`${String(plan.head || '').slice(0, 7)}\` |`,
    `| 実行判定 | \`${plan.run ? 'RUN' : 'SKIP'}\`（${modeText}） |`,
    `| 判定根拠 | \`${plan.reason}\` |`,
    ''
  ].join('\n');
}

async function runPushUnitCli() {
  const before = process.env.BEFORE || '';
  const head = process.env.HEAD || process.env.GITHUB_SHA || 'HEAD';
  const refName = process.env.REF_NAME || process.env.GITHUB_REF_NAME || '';
  const repo = process.env.GITHUB_REPOSITORY || '';
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

  const plan = await evaluatePushUnitPlan({ before, head, refName, repo, token });
  const summary = formatPushUnitSummary(plan, refName);
  console.log(summary);
  console.log(`PushUnitPlan: run=${plan.run} mode=${plan.mode} tests=${plan.tests.length} (${plan.reason})`);

  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      [
        `run=${plan.run}`,
        `mode=${plan.mode}`,
        `base=${plan.base}`,
        `head=${plan.head}`,
        `reason=${plan.reason}`
      ].join('\n') + '\n'
    );
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
  }
}

async function main() {
  if (process.argv.includes('--push-unit')) {
    await runPushUnitCli();
    return;
  }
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
  console.log(`Result: tier=${plan.tier} unit=${plan.unit} unit_mode=${plan.unitMode} e2e=${plan.e2e} e2e_mode=${plan.e2eMode} webkit=${plan.webkit} (${plan.reason})`);

  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      [
        `tier=${plan.tier}`,
        `unit=${plan.unit}`,
        `unit_mode=${plan.unitMode}`,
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
      const fallback = process.argv.includes('--push-unit')
        ? 'run=true\nmode=full\nbase=\nhead=HEAD\nreason=error-fallback\n'
        : 'tier=error-fallback\nunit=true\nunit_mode=full\ne2e=true\ne2e_mode=full\nsuites=\nwebkit=true\nwebkit_suites=\nreason=error-fallback\n';
      fs.appendFileSync(process.env.GITHUB_OUTPUT, fallback);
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
  formatPlanSummary,
  resolvePushBaseSha,
  hasOpenPrForBranch,
  evaluatePushUnitPlan,
  formatPushUnitSummary
};
