/**
 * tools/check-scheduled-gate.cjs
 *
 * Track 2（定期フルリグレッション）・Track 3（定期アーキテクチャ健全性計測）の
 * 日次変更規模ゲート判定スクリプト。
 *
 * 「前回実際に実行成功した回（スキップ回を除く）」以降の累積差分規模・重要領域変更・
 * 経過日数から、本日実行すべきかどうかを判定する。
 */
'use strict';

const fs = require('fs');
const { execFileSync } = require('child_process');
const { FORCE_ALL_EXACT, FORCE_ALL_PATTERNS } = require('./test-impact-map.cjs');
const { isPureDocFile, isDocFile } = require('./resolve-affected-suites.cjs');

const TRACK_THRESHOLDS = {
  regression: {
    workflowFile: 'scheduled-regression.yml',
    executionJobName: 'full-regression',
    minCodeFiles: 5,
    minChangedLines: 200,
    triggerOnCore: true,
    triggerOnStructural: false,
    ignoreNonE2E: true,
    maxDaysWithCommits: 14,
    maxDaysIdle: 30
  },
  quality: {
    workflowFile: 'scheduled-quality.yml',
    executionJobName: 'architecture-health',
    minCodeFiles: 3,
    minChangedLines: 100,
    triggerOnCore: false,
    triggerOnStructural: true,
    ignoreNonE2E: false,
    maxDaysWithCommits: 14,
    maxDaysIdle: 30
  }
};

function isCoreFile(filePath) {
  const norm = String(filePath || '').replace(/\\/g, '/');
  if (FORCE_ALL_EXACT.has(norm)) return true;
  if (FORCE_ALL_PATTERNS.some(re => re.test(norm))) return true;
  if (norm === 'package.json' || norm.startsWith('.github/workflows/')) return true;
  return false;
}

function isStructuralTarget(filePath) {
  const norm = String(filePath || '').replace(/\\/g, '/');
  return norm.startsWith('src/') || norm.startsWith('vscode-extension/src/') || norm.startsWith('tools/');
}

function parseNumstatOutput(output, { ignoreNonE2E = false } = {}) {
  let codeFiles = 0;
  let changedLines = 0;
  let coreTouched = false;
  const files = [];

  for (const rawLine of String(output || '').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const added = parts[0] === '-' ? 0 : (Number.parseInt(parts[0], 10) || 0);
    const deleted = parts[1] === '-' ? 0 : (Number.parseInt(parts[1], 10) || 0);
    const filePath = parts[parts.length - 1].replace(/\\/g, '/');
    files.push(filePath);

    if (isCoreFile(filePath)) coreTouched = true;
    // Track 2 (regression) は push/PR で検証済みの単体テスト・非配布ツールのみの変更で無駄にフル E2E を発火させない
    if (ignoreNonE2E ? isDocFile(filePath) : isPureDocFile(filePath)) continue;
    codeFiles += 1;
    if (filePath !== 'package-lock.json') {
      changedLines += added + deleted;
    }
  }

  return { codeFiles, changedLines, coreTouched, files };
}

function parseNameStatusOutput(output) {
  let structuralChange = false;
  for (const rawLine of String(output || '').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split('\t');
    if (parts.length < 2) continue;
    const status = parts[0];
    const targetPaths = parts.slice(1).map(p => p.replace(/\\/g, '/'));
    if (targetPaths.includes('package.json')) {
      structuralChange = true;
      continue;
    }
    if (/^(A|D|R)/.test(status) && targetPaths.some(isStructuralTarget)) {
      structuralChange = true;
    }
  }
  return { structuralChange };
}

function computeDiffStats(baseSha, headSha = 'HEAD', daysSinceLast = 0, { ignoreNonE2E = false } = {}) {
  const commitsRaw = execFileSync('git', ['rev-list', '--count', `${baseSha}..${headSha}`], {
    encoding: 'utf8'
  }).trim();
  const commits = Number.parseInt(commitsRaw, 10) || 0;

  const numstatOut = execFileSync('git', ['diff', '--numstat', baseSha, headSha], {
    encoding: 'utf8'
  });
  const nameStatusOut = execFileSync('git', ['diff', '--name-status', baseSha, headSha], {
    encoding: 'utf8'
  });

  const num = parseNumstatOutput(numstatOut, { ignoreNonE2E });
  const ns = parseNameStatusOutput(nameStatusOut);

  return {
    commits,
    codeFiles: num.codeFiles,
    changedLines: num.changedLines,
    coreTouched: num.coreTouched,
    structuralChange: ns.structuralChange,
    daysSinceLast: +Number(daysSinceLast || 0).toFixed(2)
  };
}

function evaluateScheduledGate({ track, force = false, hasLastRun = false, stats = null, thresholds = null }) {
  const cfg = thresholds || TRACK_THRESHOLDS[track];
  if (!cfg) {
    throw new Error(`未知のトラック指定です: ${track}（regression / quality）`);
  }

  if (force) {
    return { shouldRun: true, reason: 'manual-force', stats, thresholds: cfg };
  }
  if (!hasLastRun) {
    return { shouldRun: true, reason: 'no-previous-executed-run', stats, thresholds: cfg };
  }

  const s = stats || {
    commits: 0,
    codeFiles: 0,
    changedLines: 0,
    coreTouched: false,
    structuralChange: false,
    daysSinceLast: 0
  };

  if (s.daysSinceLast >= cfg.maxDaysIdle) {
    return { shouldRun: true, reason: 'max-idle-interval-reached', stats: s, thresholds: cfg };
  }
  if (s.commits === 0) {
    return { shouldRun: false, reason: 'no-new-commits', stats: s, thresholds: cfg };
  }
  if (s.daysSinceLast >= cfg.maxDaysWithCommits) {
    return { shouldRun: true, reason: 'max-interval-with-commits', stats: s, thresholds: cfg };
  }
  if (cfg.triggerOnCore && s.coreTouched) {
    return { shouldRun: true, reason: 'core-files-touched', stats: s, thresholds: cfg };
  }
  if (cfg.triggerOnStructural && s.structuralChange) {
    return { shouldRun: true, reason: 'structural-change-detected', stats: s, thresholds: cfg };
  }
  if (s.codeFiles >= cfg.minCodeFiles) {
    return { shouldRun: true, reason: 'code-files-threshold-exceeded', stats: s, thresholds: cfg };
  }
  if (s.changedLines >= cfg.minChangedLines) {
    return { shouldRun: true, reason: 'changed-lines-threshold-exceeded', stats: s, thresholds: cfg };
  }
  return { shouldRun: false, reason: 'below-change-scale-threshold', stats: s, thresholds: cfg };
}

/**
 * 直近の完了実行の中から、スキップではなく実際に executionJobName が success で完了した最新回を返す。
 */
async function findLastExecutedRun({ repo, token, workflowFile, executionJobName, branch = 'main', fetchImpl = fetch }) {
  if (!repo || !token) return null;
  const headers = {
    'Accept': 'application/vnd.github+json',
    'Authorization': `Bearer ${token}`,
    'User-Agent': 'lucivo-scheduled-gate'
  };

  const runsUrl = `https://api.github.com/repos/${repo}/actions/workflows/${workflowFile}/runs?branch=${encodeURIComponent(branch)}&status=completed&per_page=20`;
  const runsRes = await fetchImpl(runsUrl, { headers });
  if (!runsRes.ok) {
    console.warn(`workflow runs API returned HTTP ${runsRes.status}`);
    return null;
  }
  const runsData = await runsRes.json();
  const runs = Array.isArray(runsData.workflow_runs) ? runsData.workflow_runs : [];

  for (const run of runs) {
    const jobsUrl = `https://api.github.com/repos/${repo}/actions/runs/${run.id}/jobs?per_page=50`;
    const jobsRes = await fetchImpl(jobsUrl, { headers });
    if (!jobsRes.ok) continue;
    const jobsData = await jobsRes.json();
    const jobs = Array.isArray(jobsData.jobs) ? jobsData.jobs : [];
    const targetJob = jobs.find(j => j.name === executionJobName);
    if (targetJob && targetJob.status === 'completed' && targetJob.conclusion === 'success') {
      return {
        runId: run.id,
        headSha: run.head_sha,
        completedAt: targetJob.completed_at || run.updated_at || run.created_at
      };
    }
  }
  return null;
}

function formatGateSummary(track, result, lastSha) {
  const s = result.stats || {};
  const th = result.thresholds;
  return [
    `## 日次変更規模ゲート判定（Track: \`${track}\`）`,
    '',
    '| 項目 | 実績 | 閾値 |',
    '| :--- | ---: | :--- |',
    `| 判定 | **${result.shouldRun ? 'RUN' : 'SKIP'}** (\`${result.reason}\`) | — |`,
    `| 比較起点 SHA | \`${lastSha ? lastSha.slice(0, 7) : 'なし'}\` | 前回実実行成功回 |`,
    `| 新規コミット数 | ${s.commits ?? '—'} | > 0 |`,
    `| 変更コードファイル数 | ${s.codeFiles ?? '—'} | >= ${th.minCodeFiles} |`,
    `| 変更行数（lock 除く） | ${s.changedLines ?? '—'} | >= ${th.minChangedLines} |`,
    `| 共通基盤変更 | ${s.coreTouched ? 'あり' : 'なし'} | ${th.triggerOnCore ? 'ありで即実行' : '対象外'} |`,
    `| 構造変更（追加/削除/移動/package.json） | ${s.structuralChange ? 'あり' : 'なし'} | ${th.triggerOnStructural ? 'ありで即実行' : '対象外'} |`,
    `| 前回実実行からの経過日数 | ${s.daysSinceLast ?? '—'} 日 | 変更あり >= ${th.maxDaysWithCommits} 日 / 無変更 >= ${th.maxDaysIdle} 日 |`,
    ''
  ].join('\n');
}

function parseCli(argv) {
  const opts = { track: '', force: false, baseSha: '', daysSince: null };
  for (const arg of argv) {
    if (arg.startsWith('--track=')) opts.track = arg.slice('--track='.length).trim();
    else if (arg === '--force') opts.force = true;
    else if (arg.startsWith('--base-sha=')) opts.baseSha = arg.slice('--base-sha='.length).trim();
    else if (arg.startsWith('--days-since=')) opts.daysSince = Number.parseFloat(arg.slice('--days-since='.length));
  }
  return opts;
}

async function main() {
  const opts = parseCli(process.argv.slice(2));
  const track = opts.track || process.env.TRACK || '';
  const cfg = TRACK_THRESHOLDS[track];
  if (!cfg) {
    console.error('Usage: node tools/check-scheduled-gate.cjs --track=regression|quality [--force] [--base-sha=<sha>] [--days-since=<n>]');
    process.exit(2);
  }
  const force = opts.force || process.env.FORCE_RUN === 'true';
  const repo = process.env.GITHUB_REPOSITORY || '';
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

  let lastRun = null;
  if (opts.baseSha) {
    lastRun = {
      headSha: opts.baseSha,
      completedAt: null,
      daysSinceLast: Number.isFinite(opts.daysSince) ? opts.daysSince : 0
    };
  } else if (!force) {
    lastRun = await findLastExecutedRun({
      repo,
      token,
      workflowFile: cfg.workflowFile,
      executionJobName: cfg.executionJobName
    });
  }

  let result;
  if (force) {
    result = evaluateScheduledGate({ track, force: true, hasLastRun: Boolean(lastRun), thresholds: cfg });
  } else if (!lastRun) {
    result = evaluateScheduledGate({ track, force: false, hasLastRun: false, thresholds: cfg });
  } else {
    let daysSinceLast = 0;
    if (Number.isFinite(lastRun.daysSinceLast)) {
      daysSinceLast = lastRun.daysSinceLast;
    } else if (lastRun.completedAt) {
      daysSinceLast = Math.max(0, (Date.now() - Date.parse(lastRun.completedAt)) / 86400000);
    }
    try {
      const stats = computeDiffStats(lastRun.headSha, 'HEAD', daysSinceLast, {
        ignoreNonE2E: Boolean(cfg.ignoreNonE2E)
      });
      result = evaluateScheduledGate({ track, force: false, hasLastRun: true, stats, thresholds: cfg });
    } catch (err) {
      console.warn(`Failed to compute diff from ${lastRun.headSha}: ${err.message}`);
      result = {
        shouldRun: true,
        reason: 'diff-error-fallback',
        stats: { daysSinceLast: +daysSinceLast.toFixed(2) },
        thresholds: cfg
      };
    }
  }

  const summary = formatGateSummary(track, result, lastRun ? lastRun.headSha : '');
  console.log(summary);
  console.log(`Result: should_run=${result.shouldRun} (${result.reason})`);

  if (process.env.GITHUB_OUTPUT) {
    const s = result.stats || {};
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      [
        `should_run=${result.shouldRun}`,
        `reason=${result.reason}`,
        `last_sha=${lastRun ? lastRun.headSha : ''}`,
        `commits=${s.commits ?? 0}`,
        `code_files=${s.codeFiles ?? 0}`,
        `changed_lines=${s.changedLines ?? 0}`,
        `days_since_last=${s.daysSinceLast ?? 0}`
      ].join('\n') + '\n'
    );
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error('Unexpected error in check-scheduled-gate:', err);
    if (process.env.GITHUB_OUTPUT) {
      fs.appendFileSync(process.env.GITHUB_OUTPUT, 'should_run=true\nreason=unexpected-error-fallback\n');
    }
    process.exit(0);
  });
}

module.exports = {
  TRACK_THRESHOLDS,
  parseNumstatOutput,
  parseNameStatusOutput,
  evaluateScheduledGate,
  findLastExecutedRun,
  formatGateSummary
};
