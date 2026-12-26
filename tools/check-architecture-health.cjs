/**
 * tools/check-architecture-health.cjs
 *
 * Track 3 アーキテクチャ健全性計測スクリプト。
 * 1. src/ts 静的 import グラフの循環依存検出（0 件必須）
 * 2. ドメイン/層境界の逸脱検出（文書化済みベースラインを除く新規違反を検知）
 * 3. dist/（存在時）の WEB_ONLY 資産非混入チェック（ARC-DELIVERY-010）
 * 4. ドメイン別規模・結合度（fan-in / fan-out）・肥大ファイル一覧
 * 5. 任意の依存版遅延レポート（--report-deps）
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const TS_ROOT = path.join(ROOT_DIR, 'src', 'ts');

// doc/2.ARCHITECTURE.md 4.4 Risk 4 等で把握済みの既存参照（新規逸脱と区別するため明示管理）
const DOCUMENTED_BOUNDARY_ALLOWLIST = new Set([
  'src/ts/markdown/callouts.ts->src/ts/ui/state.ts',
  'src/ts/markdown/emoji.ts->src/ts/ui/state.ts',
  'src/ts/markdown/block-renderers.ts->src/ts/ui/state.ts',
  'src/ts/markdown/block-renderers.ts->src/ts/diagram/svg-postprocess.ts',
  'src/ts/markdown/document-model.ts->src/ts/diagram/core/registry.ts',
  'src/ts/markdown/document-model.ts->src/ts/diagram/core/contracts.ts',
  'src/ts/markdown/document-model.ts->src/ts/diagram/plantuml/detector.ts',
  'src/ts/markdown/document-model.ts->src/ts/diagram/plantuml/sequence-converter.ts',
  'src/ts/markdown/math-and-headings.ts->src/ts/math/plot.ts',
  'src/ts/markdown/math-and-headings.ts->src/ts/ui/state.ts'
]);

// 既存 main 上の既知循環依存（新規循環のみ --strict で停止し、Track 3 / Track 4 Part 4 で解消対象として可視化する）
const DOCUMENTED_CYCLE_ALLOWLIST = new Set([
  'src/ts/diagram/svg-layout-fixes.ts->src/ts/diagram/svg-postprocess.ts->src/ts/diagram/svg-layout-fixes.ts',
  'src/ts/diagram/styles/diagram-decorators.ts->src/ts/diagram/styles/style-profiles.ts->src/ts/diagram/svg-postprocess.ts->src/ts/diagram/svg-visual-styles.ts->src/ts/diagram/styles/diagram-decorators.ts',
  'src/ts/diagram/styles/diagram-decorators.ts->src/ts/diagram/svg-postprocess.ts->src/ts/diagram/svg-visual-styles.ts->src/ts/diagram/styles/diagram-decorators.ts'
]);

const WEB_ONLY_DIST_PATHS = [
  'dist/js/structurizr.js',
  'dist/js/pdf2md.js',
  'dist/assets/ogp'
];

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

function walkTsFiles(dir, out = [], rootDir = ROOT_DIR) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkTsFiles(full, out, rootDir);
    } else if (ent.isFile() && ent.name.endsWith('.ts') && !ent.name.endsWith('.d.ts')) {
      out.push(toPosix(path.relative(rootDir, full)));
    }
  }
  return out;
}

function resolveImportTarget(fromFile, specifier, rootDir = ROOT_DIR) {
  if (!specifier.startsWith('.')) return null;
  const fromDir = path.posix.dirname(fromFile);
  let target = path.posix.normalize(path.posix.join(fromDir, specifier));
  target = target.replace(/\.js$/, '');
  const candidates = [target, `${target}.ts`, `${target}/index.ts`];
  for (const cand of candidates) {
    const full = path.join(rootDir, cand);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return cand;
    }
  }
  return null;
}

function buildImportGraph(rootDir = ROOT_DIR) {
  const tsDir = path.join(rootDir, 'src', 'ts');
  const files = walkTsFiles(tsDir, [], rootDir).sort();
  const deps = new Map();
  const revDeps = new Map();
  const locMap = new Map();

  for (const f of files) {
    deps.set(f, new Set());
    revDeps.set(f, new Set());
  }

  const importRe = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  for (const file of files) {
    const content = fs.readFileSync(path.join(rootDir, file), 'utf8');
    locMap.set(file, content.split(/\r?\n/).length);
    importRe.lastIndex = 0;
    let m;
    while ((m = importRe.exec(content)) !== null) {
      const target = resolveImportTarget(file, m[1], rootDir);
      if (target && deps.has(target)) {
        deps.get(file).add(target);
        revDeps.get(target).add(file);
      }
    }
  }

  return { files, deps, revDeps, locMap };
}

function detectCycles(depsMap) {
  const state = new Map(); // 0/undefined=unvisited, 1=visiting, 2=done
  const stack = [];
  const cycles = [];
  const seenKeys = new Set();

  function dfs(node) {
    state.set(node, 1);
    stack.push(node);
    const nexts = Array.from(depsMap.get(node) || []).sort();
    for (const nxt of nexts) {
      const st = state.get(nxt) || 0;
      if (st === 1) {
        const idx = stack.indexOf(nxt);
        const cycle = stack.slice(idx);
        const minNode = [...cycle].sort()[0];
        const minIdx = cycle.indexOf(minNode);
        const rotated = [...cycle.slice(minIdx), ...cycle.slice(0, minIdx)];
        const key = rotated.join('->');
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          cycles.push([...rotated, rotated[0]]);
        }
      } else if (st === 0) {
        dfs(nxt);
      }
    }
    stack.pop();
    state.set(node, 2);
  }

  for (const node of Array.from(depsMap.keys()).sort()) {
    if ((state.get(node) || 0) === 0) dfs(node);
  }
  return cycles;
}

function checkBoundaryViolations(depsMap, allowlist = DOCUMENTED_BOUNDARY_ALLOWLIST) {
  const violations = [];
  const knownBaseline = [];

  for (const [from, targets] of depsMap.entries()) {
    for (const to of targets) {
      const edge = `${from}->${to}`;
      let rule = null;

      if (from.startsWith('src/ts/modes/') && to.startsWith('src/ts/ui/')) {
        rule = 'modes-no-ui-import';
      } else if (from.startsWith('src/ts/utils/') && (to.startsWith('src/ts/ui/') || to.startsWith('src/ts/diagram/') || to.startsWith('src/ts/markdown/') || to.startsWith('src/ts/math/') || to.startsWith('src/ts/modes/') || to.startsWith('src/ts/stage/'))) {
        rule = 'utils-no-domain-import';
      } else if (from.startsWith('src/ts/markdown/') && (to.startsWith('src/ts/ui/') || to.startsWith('src/ts/diagram/') || to.startsWith('src/ts/math/'))) {
        rule = 'markdown-no-core-ui-import';
      }

      if (!rule) continue;
      if (allowlist.has(edge)) {
        knownBaseline.push({ rule, from, to });
      } else {
        violations.push({ rule, from, to });
      }
    }
  }

  return { violations, knownBaseline };
}

function checkDistWebOnlyLeaks(rootDir = ROOT_DIR) {
  const distDir = path.join(rootDir, 'dist');
  if (!fs.existsSync(distDir)) {
    return { checked: false, leaks: [] };
  }
  const leaks = WEB_ONLY_DIST_PATHS.filter(rel => fs.existsSync(path.join(rootDir, rel)));
  return { checked: true, leaks };
}

function classifyDomainGroup(relPath) {
  const p = toPosix(relPath);
  if (p.startsWith('src/ts/diagram/structurizr/')) return 'STRUCTURIZR';
  if (p.startsWith('src/ts/diagram/plantuml/')) return 'PLANTUML';
  if (p.startsWith('src/ts/diagram/')) return 'MERMAID';
  if (p.startsWith('src/ts/pdf2md/')) return 'PDF2MD';
  if (p.startsWith('src/ts/markdown/') || p.startsWith('src/ts/emoji/') || p.startsWith('src/ts/jxl/')) return 'MARKDOWN';
  if (p.startsWith('src/ts/stage/')) return 'STAGE';
  if (p.startsWith('src/ts/modes/')) return 'PRESENTMODE';
  if (p.startsWith('src/ts/i18n/')) return 'I18N';
  if (p.startsWith('src/ts/math/')) return 'VISUAL';
  if (p.startsWith('src/ts/formatter/') || p.startsWith('src/ts/utils/')) return 'FILEIO/UTILS';
  if (p.startsWith('src/ts/ui/')) return 'UI';
  return 'CORE';
}

function computeMetrics({ files, deps, revDeps, locMap }) {
  const byGroup = new Map();
  const hotspots = [];

  for (const f of files) {
    const loc = locMap.get(f) || 0;
    const fanOut = (deps.get(f) || new Set()).size;
    const fanIn = (revDeps.get(f) || new Set()).size;
    const group = classifyDomainGroup(f);

    if (!byGroup.has(group)) {
      byGroup.set(group, { group, fileCount: 0, totalLoc: 0, maxLoc: 0, maxLocFile: '', maxFanIn: 0, maxFanOut: 0 });
    }
    const g = byGroup.get(group);
    g.fileCount += 1;
    g.totalLoc += loc;
    if (loc > g.maxLoc) {
      g.maxLoc = loc;
      g.maxLocFile = f;
    }
    if (fanIn > g.maxFanIn) g.maxFanIn = fanIn;
    if (fanOut > g.maxFanOut) g.maxFanOut = fanOut;

    if (loc > 500 || fanOut >= 10) {
      hotspots.push({ file: f, loc, fanIn, fanOut });
    }
  }

  hotspots.sort((a, b) => b.loc - a.loc || b.fanOut - a.fanOut);
  const groups = Array.from(byGroup.values()).sort((a, b) => b.totalLoc - a.totalLoc);
  return { totalFiles: files.length, groups, hotspots };
}

function collectOutdatedDeps(rootDir = ROOT_DIR) {
  try {
    const out = execFileSync('npm', ['outdated', '--json'], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    });
    return out.trim() ? JSON.parse(out) : {};
  } catch (err) {
    // npm outdated は更新ありのとき終了コード 1 を返す
    const stdout = err && err.stdout ? String(err.stdout).trim() : '';
    if (stdout.startsWith('{')) {
      try {
        return JSON.parse(stdout);
      } catch {
        return null;
      }
    }
    return null;
  }
}

function analyzeArchitecture(rootDir = ROOT_DIR, options = {}) {
  const graph = buildImportGraph(rootDir);
  const allCycles = detectCycles(graph.deps);
  const cycleAllowlist = options.cycleAllowlist || DOCUMENTED_CYCLE_ALLOWLIST;
  const cycles = [];
  const knownBaselineCycles = [];
  for (const cycle of allCycles) {
    if (cycleAllowlist.has(cycle.join('->'))) {
      knownBaselineCycles.push(cycle);
    } else {
      cycles.push(cycle);
    }
  }
  const boundary = checkBoundaryViolations(graph.deps, options.allowlist || DOCUMENTED_BOUNDARY_ALLOWLIST);
  const distCheck = checkDistWebOnlyLeaks(rootDir);
  const metrics = computeMetrics(graph);
  const outdated = options.reportDeps ? collectOutdatedDeps(rootDir) : null;

  return {
    measuredAt: new Date().toISOString(),
    cycles,
    knownBaselineCycles,
    boundaryViolations: boundary.violations,
    knownBaselineEdges: boundary.knownBaseline,
    distCheck,
    metrics,
    outdated
  };
}

function formatHealthMarkdown(report) {
  const knownCycleCount = Array.isArray(report.knownBaselineCycles) ? report.knownBaselineCycles.length : 0;
  const lines = [
    '## アーキテクチャ健全性レポート（Track 3）',
    '',
    `- 検査対象: \`src/ts/\` **${report.metrics.totalFiles}** ファイル`,
    `- 新規循環依存: **${report.cycles.length}** 件（既知ベースライン: ${knownCycleCount} 件）`,
    `- 新規境界違反: **${report.boundaryViolations.length}** 件（既知ベースライン Risk 4 等: ${report.knownBaselineEdges.length} 件）`,
    `- スタンドアロン \`dist/\` WEB_ONLY 漏れ: ${report.distCheck.checked ? `**${report.distCheck.leaks.length}** 件` : '未ビルド（スキップ）'}`,
    ''
  ];

  if (report.cycles.length > 0) {
    lines.push('### 新規循環依存（要修正）', '');
    for (const c of report.cycles) lines.push(`- ${c.join(' → ')}`);
    lines.push('');
  }
  if (knownCycleCount > 0) {
    lines.push('### 既知の循環依存（解消候補・Track 3 / Track 4 Part 4）', '');
    for (const c of report.knownBaselineCycles) lines.push(`- ${c.join(' → ')}`);
    lines.push('');
  }
  if (report.boundaryViolations.length > 0) {
    lines.push('### 新規境界違反（要修正）', '');
    for (const v of report.boundaryViolations) lines.push(`- \`${v.rule}\`: \`${v.from}\` → \`${v.to}\``);
    lines.push('');
  }
  if (report.distCheck.leaks.length > 0) {
    lines.push('### dist/ WEB_ONLY 資産漏れ（要修正）', '');
    for (const l of report.distCheck.leaks) lines.push(`- \`${l}\``);
    lines.push('');
  }

  lines.push(
    '### ドメイン別サイズ・結合度',
    '',
    '| グループ | ファイル数 | 総行数 | 最大行数 | 最大 fan-in | 最大 fan-out |',
    '| :------- | ---------: | -----: | -------: | ----------: | -----------: |'
  );
  for (const g of report.metrics.groups) {
    lines.push(`| \`${g.group}\` | ${g.fileCount} | ${g.totalLoc} | ${g.maxLoc} | ${g.maxFanIn} | ${g.maxFanOut} |`);
  }
  lines.push('');

  lines.push('### 肥大化・高結合ホットスポット（500 行超または fan-out 10 以上、上位 10 件）', '');
  if (report.metrics.hotspots.length === 0) {
    lines.push('該当なし。', '');
  } else {
    lines.push('| ファイル | 行数 | fan-in | fan-out |', '| :------- | ---: | -----: | ------: |');
    for (const h of report.metrics.hotspots.slice(0, 10)) {
      lines.push(`| \`${h.file}\` | ${h.loc} | ${h.fanIn} | ${h.fanOut} |`);
    }
    lines.push('');
  }

  if (report.outdated && typeof report.outdated === 'object') {
    const entries = Object.entries(report.outdated);
    lines.push(`### 依存パッケージ更新状況（参考: ${entries.length} 件）`, '');
    if (entries.length === 0) {
      lines.push('すべて最新です。', '');
    } else {
      lines.push('| パッケージ | 現在版 | Wanted | 最新版 |', '| :--------- | :----- | :----- | :----- |');
      for (const [pkg, info] of entries.slice(0, 20)) {
        lines.push(`| \`${pkg}\` | ${info.current || '-'} | ${info.wanted || '-'} | ${info.latest || '-'} |`);
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}

function parseCli(argv) {
  const opts = { strict: false, json: false, reportDeps: false, out: '' };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--strict') opts.strict = true;
    else if (argv[i] === '--json') opts.json = true;
    else if (argv[i] === '--report-deps') opts.reportDeps = true;
    else if (argv[i] === '--out' && argv[i + 1]) {
      opts.out = argv[i + 1];
      i += 1;
    }
  }
  return opts;
}

function main() {
  const opts = parseCli(process.argv.slice(2));
  const report = analyzeArchitecture(ROOT_DIR, { reportDeps: opts.reportDeps });

  if (opts.out) {
    const outPath = path.resolve(ROOT_DIR, opts.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  }

  const md = formatHealthMarkdown(report);
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(md);
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
  }

  const hardErrors = report.cycles.length + report.boundaryViolations.length + report.distCheck.leaks.length;
  if (opts.strict && hardErrors > 0) {
    console.error(`アーキテクチャ健全性チェックで重大違反 ${hardErrors} 件を検出しました`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  DOCUMENTED_BOUNDARY_ALLOWLIST,
  DOCUMENTED_CYCLE_ALLOWLIST,
  WEB_ONLY_DIST_PATHS,
  buildImportGraph,
  detectCycles,
  checkBoundaryViolations,
  checkDistWebOnlyLeaks,
  analyzeArchitecture,
  formatHealthMarkdown
};
