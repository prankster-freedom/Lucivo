/**
 * tests/run-unit.cjs
 *
 * L0/L1/L2 Node 単体・結合テスト（tests/*.test.cjs）の共通ランナー。
 * 使い方:
 *   node tests/run-unit.cjs                        # 全単体テストを並列実行
 *   node tests/run-unit.cjs themes plot            # 名前に一致するファイルのみ部分実行
 *   node tests/run-unit.cjs --domain=MARKDOWN      # 指定ドメインのみ部分実行
 *   node tests/run-unit.cjs --affected main HEAD   # 変更影響のある単体テストのみ部分実行
 */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execSync } = require('child_process');
const { UNIT_TEST_ENTRIES } = require('../tools/test-impact-map.cjs');
const { resolveAffectedUnitTests } = require('../tools/resolve-affected-suites.cjs');

const ROOT = path.resolve(__dirname, '..');
const TESTS_DIR = path.join(ROOT, 'tests');

function discoverUnitTests() {
  return fs.readdirSync(TESTS_DIR)
    .filter(name => name.endsWith('.test.cjs'))
    .sort()
    .map(name => `tests/${name}`);
}

function selectTests(argv) {
  const all = discoverUnitTests();
  if (argv.length === 0) return all;

  const affectedIdx = argv.indexOf('--affected');
  if (affectedIdx >= 0) {
    const base = argv[affectedIdx + 1];
    const head = argv[affectedIdx + 2] || 'HEAD';
    if (!base) {
      console.error('Usage: node tests/run-unit.cjs --affected <base> [head]');
      process.exit(2);
    }
    const diffOut = execSync(`git diff --name-only "${base}" "${head}"`, { cwd: ROOT, encoding: 'utf8' });
    const files = diffOut.split('\n').map(s => s.trim()).filter(Boolean);
    const res = resolveAffectedUnitTests(files);
    console.log(`Unit affected selection: mode=${res.mode} (${res.tests.length} files)`);
    return res.tests;
  }

  const domainArg = argv.find(a => a.startsWith('--domain='));
  const domainFilter = domainArg ? domainArg.slice('--domain='.length).toUpperCase().split(',').filter(Boolean) : null;
  const keywords = argv.filter(a => !a.startsWith('--')).map(s => s.toLowerCase());

  const domainMap = new Map(UNIT_TEST_ENTRIES.map(e => [e.file, e.domain]));
  return all.filter(file => {
    if (domainFilter && !domainFilter.includes(domainMap.get(file) || '')) return false;
    if (keywords.length > 0 && !keywords.some(k => file.toLowerCase().includes(k))) return false;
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
  const selected = selectTests(process.argv.slice(2));
  if (selected.length === 0) {
    if (process.argv.includes('--affected')) {
      console.log('Unit/Integration: 影響対象の単体テストなし（0 件）');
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
  console.log(`\nUnit/Integration: ${selected.length - failed}/${selected.length} passed in ${totalSec}s (workers=${workers})`);
  if (failed > 0) process.exit(1);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
