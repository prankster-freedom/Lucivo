/**
 * tests/run-unit.cjs
 *
 * L0/L1/L2 Node 単体・結合テスト（tests/*.test.cjs）の共通ランナー。
 * 使い方:
 *   node tests/run-unit.cjs                         # 全単体・結合テストを並列実行
 *   node tests/run-unit.cjs --stage=L0              # 排他 Fail-Fast ステージ実行（L0 / L1 / L2）
 *   node tests/run-unit.cjs --level=L2              # 指定レベルを含むテストを実行（包含）
 *   node tests/run-unit.cjs --domain=MARKDOWN       # 指定ドメインのみ部分実行
 *   node tests/run-unit.cjs --affected main HEAD    # 変更影響のあるテストのみ（--stage等と併用可）
 *   node tests/run-unit.cjs --list --stage=L1       # 実行せずに一覧表示
 *   node tests/run-unit.cjs themes plot             # 名前に一致するファイルのみ部分実行
 */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execSync } = require('child_process');
const {
  UNIT_TEST_ENTRIES,
  normalizeLevelToken,
  getUnitTestStage,
  hasUnitTestLevel
} = require('../tools/test-impact-map.cjs');
const { resolveAffectedUnitTests } = require('../tools/resolve-affected-suites.cjs');
const { aggregateV8Coverage } = require('./helpers/v8-coverage-report.cjs');
const {
  evaluateUnitIntegrationReport,
  renderEvaluationMarkdown
} = require('./helpers/quality-gate-criteria.cjs');

const ROOT = path.resolve(__dirname, '..');
const TESTS_DIR = path.join(ROOT, 'tests');

function discoverUnitTests() {
  return fs.readdirSync(TESTS_DIR)
    .filter(name => name.endsWith('.test.cjs'))
    .sort()
    .map(name => `tests/${name}`);
}

function parseListOption(argv, prefix) {
  const arg = argv.find(a => a.startsWith(prefix));
  if (!arg) return null;
  return arg.slice(prefix.length).split(',').map(s => s.trim()).filter(Boolean);
}

function parseValueOption(argv, prefix) {
  const arg = argv.find(a => a.startsWith(prefix));
  if (!arg) return null;
  return arg.slice(prefix.length).trim() || null;
}

function parseArgs(argv) {
  const opts = {
    listOnly: argv.includes('--list'),
    coverage: argv.includes('--coverage'),
    reportDir: parseValueOption(argv, '--report-dir=') || process.env.UNIT_REPORT_DIR || null,
    stage: null,
    level: null,
    domains: null,
    affected: null,
    keywords: []
  };
  if (opts.coverage && !opts.reportDir) {
    opts.reportDir = 'work/unit-integration';
  }

  const rawStages = parseListOption(argv, '--stage=');
  if (rawStages) {
    opts.stage = rawStages.map(normalizeLevelToken);
    if (opts.stage.some(v => !v)) {
      console.error(`不正な --stage 指定です: ${rawStages.join(',')}（L0/L1/L2 または static/unit/integration）`);
      process.exit(2);
    }
  }

  const rawLevels = parseListOption(argv, '--level=');
  if (rawLevels) {
    opts.level = rawLevels.map(normalizeLevelToken);
    if (opts.level.some(v => !v)) {
      console.error(`不正な --level 指定です: ${rawLevels.join(',')}（L0/L1/L2 または static/unit/integration）`);
      process.exit(2);
    }
  }

  const rawDomains = parseListOption(argv, '--domain=');
  if (rawDomains) {
    opts.domains = rawDomains.map(d => d.toUpperCase());
  }

  const skipIndices = new Set();
  const affectedIdx = argv.indexOf('--affected');
  if (affectedIdx >= 0) {
    const base = argv[affectedIdx + 1];
    if (!base || base.startsWith('--')) {
      console.error('Usage: node tests/run-unit.cjs --affected <base> [head]');
      process.exit(2);
    }
    skipIndices.add(affectedIdx);
    skipIndices.add(affectedIdx + 1);
    let head = 'HEAD';
    if (argv[affectedIdx + 2] && !argv[affectedIdx + 2].startsWith('--')) {
      head = argv[affectedIdx + 2];
      skipIndices.add(affectedIdx + 2);
    }
    opts.affected = { base, head };
  }

  for (let i = 0; i < argv.length; i += 1) {
    if (skipIndices.has(i) || argv[i].startsWith('--')) continue;
    opts.keywords.push(argv[i].toLowerCase());
  }

  return opts;
}

function selectTests(opts) {
  const all = discoverUnitTests();
  const entryMap = new Map(UNIT_TEST_ENTRIES.map(e => [e.file, e]));
  let candidates = all;

  if (opts.affected) {
    const diffOut = execSync(`git diff --name-only "${opts.affected.base}" "${opts.affected.head}"`, {
      cwd: ROOT,
      encoding: 'utf8'
    });
    const files = diffOut.split('\n').map(s => s.trim()).filter(Boolean);
    opts.changedFiles = files;
    const res = resolveAffectedUnitTests(files, { stage: opts.stage, level: opts.level });
    console.log(`Unit affected selection: mode=${res.mode} (${res.tests.length} files)`);
    candidates = res.tests;
  }

  return candidates.filter(file => {
    const entry = entryMap.get(file);
    const levelStr = entry ? entry.level : 'L1';
    const domain = entry ? entry.domain : '';
    if (opts.stage && opts.stage.length > 0 && !opts.stage.includes(getUnitTestStage(levelStr))) return false;
    if (opts.level && opts.level.length > 0 && !opts.level.some(lv => hasUnitTestLevel(levelStr, lv))) return false;
    if (opts.domains && opts.domains.length > 0 && !opts.domains.includes(domain)) return false;
    if (opts.keywords.length > 0 && !opts.keywords.some(k => file.toLowerCase().includes(k))) return false;
    return true;
  });
}

function extractTestCaseStats(stdout) {
  const text = String(stdout || '');
  // node:test のサマリー ("# pass N" / "# tests N") または 独自ランナー ("OK (N tests)" / "N passed") を集計
  const nodePass = text.match(/^# pass\s+(\d+)/m);
  const nodeFail = text.match(/^# fail\s+(\d+)/m);
  if (nodePass) {
    return {
      casesPassed: Number.parseInt(nodePass[1], 10),
      casesFailed: nodeFail ? Number.parseInt(nodeFail[1], 10) : 0
    };
  }
  const okParens = text.match(/\((\d+)\s*(?:tests?|cases?|assertions?|checks?|件)\b/i);
  if (okParens) {
    return { casesPassed: Number.parseInt(okParens[1], 10), casesFailed: 0 };
  }
  const passedCount = text.match(/(\d+)\s*\/\s*(\d+)\s*passed/i);
  if (passedCount) {
    const p = Number.parseInt(passedCount[1], 10);
    const t = Number.parseInt(passedCount[2], 10);
    return { casesPassed: p, casesFailed: Math.max(0, t - p) };
  }
  const okLines = text.split(/\r?\n/).filter(l => /^\s*(?:ok\s+\d+|✓|PASS\b|\[PASS\])/.test(l)).length;
  if (okLines > 0) {
    return { casesPassed: okLines, casesFailed: 0 };
  }
  return { casesPassed: null, casesFailed: null };
}

function inferAspects(entry, stage) {
  if (entry && Array.isArray(entry.aspects) && entry.aspects.length > 0) {
    return entry.aspects;
  }
  if (stage === 'L2') return ['contract', 'if-boundary'];
  if (stage === 'L0') return ['static'];
  return ['branch', 'boundary'];
}

function runOne(relFile, extraEnv = {}) {
  return new Promise(resolve => {
    const started = Date.now();
    const child = spawn(process.execPath, [path.join(ROOT, relFile)], {
      cwd: ROOT,
      env: { ...process.env, ...extraEnv },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('close', code => {
      resolve({
        file: relFile,
        ok: code === 0,
        code: code ?? 1,
        durationMs: Date.now() - started,
        stdout: stdout.trim(),
        stderr: stderr.trim()
      });
    });
  });
}

function writeReportArtifacts({ reportDir, stageLabel, selected, results, entryMap, totalSec, workers, coverage, changedFiles }) {
  const absReportDir = path.resolve(ROOT, reportDir);
  fs.mkdirSync(absReportDir, { recursive: true });

  const fileRows = [];
  const byDomain = new Map();
  const aspectCounts = {
    branch: 0,
    boundary: 0,
    'state-transition': 0,
    'if-boundary': 0,
    'sequence-exception': 0,
    contract: 0,
    static: 0
  };
  let passedFiles = 0;
  let failedFiles = 0;
  let totalReportedCases = 0;
  let hasL2 = false;

  for (const f of selected) {
    const r = results.get(f);
    const e = entryMap.get(f);
    const stage = getUnitTestStage(e ? e.level : 'L1');
    if (stage === 'L2') hasL2 = true;
    const domain = e ? e.domain : 'OTHER';
    const aspects = inferAspects(e, stage);
    const stats = extractTestCaseStats(r.stdout);
    if (stats.casesPassed !== null) totalReportedCases += stats.casesPassed;
    if (r.ok) passedFiles += 1;
    else failedFiles += 1;
    for (const a of aspects) {
      aspectCounts[a] = (aspectCounts[a] || 0) + 1;
    }

    fileRows.push({
      file: f,
      stage,
      level: e ? e.level : 'L1',
      domain,
      aspects,
      ok: r.ok,
      durationMs: r.durationMs,
      casesPassed: stats.casesPassed,
      casesFailed: stats.casesFailed,
      target: e ? e.target : ''
    });

    if (!byDomain.has(domain)) {
      byDomain.set(domain, { domain, files: 0, passed: 0, failed: 0, durationMs: 0, aspects: new Set() });
    }
    const d = byDomain.get(domain);
    d.files += 1;
    if (r.ok) d.passed += 1;
    else d.failed += 1;
    d.durationMs += r.durationMs;
    for (const a of aspects) d.aspects.add(a);
  }

  const domainRows = Array.from(byDomain.values())
    .map(d => ({ ...d, aspects: Array.from(d.aspects).sort() }))
    .sort((a, b) => a.domain.localeCompare(b.domain));

  const summary = {
    filesTotal: selected.length,
    filesPassed: passedFiles,
    filesFailed: failedFiles,
    reportedCases: totalReportedCases
  };

  const evaluation = evaluateUnitIntegrationReport({
    summary,
    aspectCounts,
    totalSec: Number(totalSec),
    coverage,
    hasL2,
    changedFiles
  });

  const reportObj = {
    generatedAt: new Date().toISOString(),
    stageLabel: stageLabel.trim() || 'ALL',
    workers,
    totalSec: Number(totalSec),
    evaluation,
    summary,
    aspectCounts,
    byDomain: domainRows,
    files: fileRows,
    coverage: coverage ? {
      totals: coverage.totals,
      byDomain: coverage.byDomain,
      lowBranchLoaded: coverage.lowBranchLoaded
    } : null
  };

  fs.writeFileSync(path.join(absReportDir, 'report.json'), JSON.stringify(reportObj, null, 2) + '\n', 'utf8');

  const lines = [
    `# Unit / Integration テスト客観サマリー${stageLabel}`,
    '',
    `- 結果: ファイル合格 **${passedFiles}/${selected.length}**（不合格 ${failedFiles}） / 検出ケース数集計 ${totalReportedCases}+ / 所要時間 ${totalSec}s (workers=${workers})`,
    `- 設計技法カバー（ファイル数）: 分岐網羅 \`${aspectCounts.branch}\` / 境界値 \`${aspectCounts.boundary}\` / 状態遷移 \`${aspectCounts['state-transition']}\` / I/F 境界 \`${aspectCounts['if-boundary']}\` / シーケンス例外 \`${aspectCounts['sequence-exception']}\` / 契約 \`${aspectCounts.contract}\``,
    '',
    ...renderEvaluationMarkdown(evaluation)
  ];

  if (coverage) {
    const t = coverage.totals;
    lines.push(
      '## V8 カバレッジ計測（`src/ts/**` 対象）',
      '',
      `- 計測対象到達ファイル: **${t.instrumentedFiles} / ${t.productFiles}**`,
      `- **分岐カバレッジ（Branch）**: **${t.branchPct}%** (${t.branchesCovered} / ${t.branchesTotal})`,
      `- **関数カバレッジ（Function）**: **${t.functionPct}%** (${t.functionsCovered} / ${t.functionsTotal})`,
      `- **行カバレッジ（Line）**: **${t.linePct}%** (${t.linesCovered} / ${t.linesTotal})`,
      '',
      '### ドメイン別カバレッジ（実行到達ファイル内訳）',
      '',
      '| ドメイン | 到達 / 総ファイル | Branch % | Function % | Line % |',
      '| :------- | ----------------: | -------: | ---------: | -----: |'
    );
    for (const d of coverage.byDomain) {
      lines.push(`| \`${d.domain}\` | ${d.loadedFiles} / ${d.totalFiles} | ${d.loadedFiles ? `${d.branchPct}%` : '-'} | ${d.loadedFiles ? `${d.functionPct}%` : '-'} | ${d.loadedFiles ? `${d.linePct}%` : '-'} |`);
    }
    if (coverage.lowBranchLoaded.length > 0) {
      lines.push(
        '',
        '### 分岐カバレッジ優先改善候補（到達済み・分岐 5 件以上の下位）',
        '',
        '| ファイル | ドメイン | Branch % | 到達 / 総分岐 | 行数 |',
        '| :------- | :------- | -------: | ------------: | ---: |'
      );
      for (const f of coverage.lowBranchLoaded.slice(0, 10)) {
        lines.push(`| \`${f.file}\` | \`${f.domain}\` | ${f.branchPct}% | ${f.branchesCovered}/${f.branchesTotal} | ${f.loc} |`);
      }
    }
    lines.push('');
  }

  lines.push(
    '## ドメイン別テスト実行・観点内訳',
    '',
    '| ドメイン | 合格 / 総ファイル | 実行時間 | 適用設計技法 |',
    '| :------- | ----------------: | -------: | :----------- |'
  );
  for (const d of domainRows) {
    lines.push(`| \`${d.domain}\` | ${d.passed} / ${d.files} | ${(d.durationMs / 1000).toFixed(2)}s | ${d.aspects.map(a => `\`${a}\``).join(', ')} |`);
  }

  const failedRows = fileRows.filter(r => !r.ok);
  if (failedRows.length > 0) {
    lines.push('', '## 不合格ファイル', '');
    for (const fr of failedRows) {
      lines.push(`- \`${fr.file}\` (${fr.domain}, ${fr.stage})`);
    }
  }
  lines.push('');

  fs.writeFileSync(path.join(absReportDir, 'summary.md'), lines.join('\n'), 'utf8');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const selected = selectTests(opts);
  const entryMap = new Map(UNIT_TEST_ENTRIES.map(e => [e.file, e]));

  if (opts.listOnly) {
    for (const f of selected) {
      const e = entryMap.get(f);
      const stage = getUnitTestStage(e ? e.level : 'L1');
      console.log(`${stage}\t${e ? e.level : 'L1'}\t${e ? e.domain : '-'}\t${f}`);
    }
    console.log(`Total: ${selected.length}`);
    return;
  }

  if (selected.length === 0) {
    if (opts.affected) {
      console.log('Unit/Integration: 影響対象のテストなし（0 件）');
      return;
    }
    console.error(`条件に一致する単体テストが見つかりません: ${process.argv.slice(2).join(' ')}`);
    process.exit(1);
  }

  const envWorkers = Number.parseInt(process.env.UNIT_WORKERS || '', 10);
  const workers = Number.isInteger(envWorkers) && envWorkers >= 1
    ? envWorkers
    : Math.max(1, Math.min(4, os.cpus().length, selected.length));

  const extraEnv = {};
  let covTmpRoot = null;
  if (opts.coverage) {
    const absReportDir = path.resolve(ROOT, opts.reportDir);
    covTmpRoot = path.join(absReportDir, '_v8tmp');
    fs.rmSync(covTmpRoot, { recursive: true, force: true });
    fs.mkdirSync(path.join(covTmpRoot, 'v8'), { recursive: true });
    fs.mkdirSync(path.join(covTmpRoot, 'bundles'), { recursive: true });
    extraEnv.NODE_V8_COVERAGE = path.join(covTmpRoot, 'v8');
    extraEnv.LUCIVO_COVERAGE_DIR = covTmpRoot;
  }

  const startedAt = Date.now();
  const queue = selected.slice();
  const results = new Map();

  await Promise.all(Array.from({ length: workers }, async () => {
    while (queue.length > 0) {
      const f = queue.shift();
      const res = await runOne(f, extraEnv);
      results.set(f, res);
    }
  }));

  let failed = 0;
  for (const f of selected) {
    const r = results.get(f);
    const sec = (r.durationMs / 1000).toFixed(2);
    if (r.ok) {
      console.log(`PASS ${f} (${sec}s)`);
    } else {
      failed += 1;
      console.error(`FAIL ${f} (exit=${r.code}, ${sec}s)`);
      if (r.stdout) console.error(r.stdout);
      if (r.stderr) console.error(r.stderr);
    }
  }

  const totalSec = ((Date.now() - startedAt) / 1000).toFixed(2);
  const stageLabel = opts.stage ? ` [${opts.stage.join(',')}]` : (opts.level ? ` [level=${opts.level.join(',')}]` : '');

  let coverage = null;
  if (opts.coverage && covTmpRoot) {
    coverage = aggregateV8Coverage({
      v8RawDir: path.join(covTmpRoot, 'v8'),
      bundlesDir: path.join(covTmpRoot, 'bundles'),
      rootDir: ROOT
    });
    fs.rmSync(covTmpRoot, { recursive: true, force: true });
    const t = coverage.totals;
    console.log(`Coverage${stageLabel}: Branch ${t.branchPct}% (${t.branchesCovered}/${t.branchesTotal}) | Function ${t.functionPct}% | Line ${t.linePct}% (${t.instrumentedFiles}/${t.productFiles} files)`);
  }

  if (opts.reportDir) {
    writeReportArtifacts({
      reportDir: opts.reportDir,
      stageLabel,
      selected,
      results,
      entryMap,
      totalSec,
      workers,
      coverage,
      changedFiles: opts.changedFiles || null
    });
  }

  console.log(`\nUnit/Integration${stageLabel}: ${selected.length - failed}/${selected.length} passed in ${totalSec}s (workers=${workers})`);
  if (failed > 0) process.exit(1);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
