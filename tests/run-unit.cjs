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

function parseArgs(argv) {
  const opts = {
    listOnly: argv.includes('--list'),
    stage: null,
    level: null,
    domains: null,
    affected: null,
    keywords: []
  };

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

function runOne(relFile) {
  return new Promise(resolve => {
    const started = Date.now();
    const child = spawn(process.execPath, [path.join(ROOT, relFile)], {
      cwd: ROOT,
      env: process.env,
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

  const startedAt = Date.now();
  const queue = selected.slice();
  const results = new Map();

  await Promise.all(Array.from({ length: workers }, async () => {
    while (queue.length > 0) {
      const f = queue.shift();
      const res = await runOne(f);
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
  console.log(`\nUnit/Integration${stageLabel}: ${selected.length - failed}/${selected.length} passed in ${totalSec}s (workers=${workers})`);
  if (failed > 0) process.exit(1);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
