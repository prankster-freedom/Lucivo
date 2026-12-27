/**
 * tools/resolve-affected-suites.cjs
 *
 * 変更されたファイル一覧、tools/test-impact-map.cjs（単一正本）、
 * および src/ts の静的 import 逆依存グラフから、
 * 実行すべき E2E テストスイートおよび単体テストを算出する（Ref #336）。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const {
  GATE_SUITES,
  PURE_DOC_PATTERNS,
  DOC_PATTERNS,
  SMOKE_SUITES,
  FORCE_ALL_EXACT,
  FORCE_ALL_PATTERNS,
  UNIT_FORCE_ALL_EXACT,
  UNIT_FORCE_ALL_PATTERNS,
  UNIT_TEST_EXEMPT_FILES,
  UNIT_TEST_ENTRIES,
  normalizeLevelToken,
  getUnitTestStage,
  hasUnitTestLevel,
  createDirectSuiteMap
} = require('./test-impact-map.cjs');

const ROOT_DIR = path.resolve(__dirname, '..');
const TS_ROOT = path.join(ROOT_DIR, 'src', 'ts');
const MODES_DIR = path.join(ROOT_DIR, 'tests', 'e2e', 'modes');

const MAX_AFFECTED_MODULES = 10;

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

function isPureDocFile(filePath) {
  return PURE_DOC_PATTERNS.some(re => re.test(toPosix(filePath)));
}

function isDocFile(filePath) {
  return DOC_PATTERNS.some(re => re.test(toPosix(filePath)));
}

function splitTopLevelComma(spec) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of String(spec || '')) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function expandBraces(pattern) {
  const m = pattern.match(/\{([^{}]+)\}/);
  if (!m) return [pattern];
  const alts = m[1].split(',').map(s => s.trim()).filter(Boolean);
  return alts.flatMap(alt => expandBraces(pattern.slice(0, m.index) + alt + pattern.slice(m.index + m[0].length)));
}

function matchesUnitTarget(normFile, targetSpec) {
  const tokens = splitTopLevelComma(targetSpec);
  for (const tok of tokens) {
    for (const expanded of expandBraces(tok)) {
      const escaped = expanded
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*');
      if (new RegExp(`^${escaped}$`).test(normFile)) return true;
    }
  }
  return false;
}

function extractSuiteNamesFromSource(filePath) {
  if (!fs.existsSync(filePath)) return [];
  try {
    const src = fs.readFileSync(filePath, 'utf8');
    const names = new Set();
    const suiteObjRe = /\{\s*name:\s*['"]([^'"]+)['"]/g;
    let m;
    while ((m = suiteObjRe.exec(src)) !== null) {
      names.add(m[1]);
    }
    const fnRe = /async\s+function\s+(test[A-Za-z0-9_]+)\s*\(/g;
    while ((m = fnRe.exec(src)) !== null) {
      names.add(m[1]);
    }
    return Array.from(names);
  } catch {
    return [];
  }
}

function getModeSuitesById(modeId) {
  return extractSuiteNamesFromSource(path.join(MODES_DIR, `${modeId}.cjs`));
}

function getAllModeSuites() {
  if (!fs.existsSync(MODES_DIR)) return [];
  return fs.readdirSync(MODES_DIR)
    .filter(name => name.endsWith('.cjs'))
    .sort()
    .flatMap(name => getModeSuitesById(name.replace(/\.cjs$/, '')));
}

const DIRECT_SUITE_MAP = createDirectSuiteMap({ getAllModeSuites, getModeSuitesById });

function getDirectSuitesForFile(filePath) {
  const norm = toPosix(filePath);

  const modeSrcMatch = norm.match(/^src\/ts\/modes\/([^/]+)\//);
  if (modeSrcMatch) {
    const modeSuites = getModeSuitesById(modeSrcMatch[1]);
    return [...modeSuites, ...GATE_SUITES];
  }

  const modeTestMatch = norm.match(/^tests\/e2e\/modes\/([^/]+)\.cjs$/);
  if (modeTestMatch) {
    const modeSuites = getModeSuitesById(modeTestMatch[1]);
    return [...modeSuites, ...GATE_SUITES];
  }

  const e2eFileMatch = norm.match(/^tests\/e2e\/(.+)\.cjs$/);
  if (e2eFileMatch) {
    const exported = extractSuiteNamesFromSource(path.join(ROOT_DIR, norm));
    if (exported.length > 0) return exported;
  }

  const matched = [];
  for (const entry of DIRECT_SUITE_MAP) {
    if (entry.match.test(norm)) {
      matched.push(...entry.suites());
    }
  }
  return matched;
}

function getDirectUnitTestsForFile(filePath) {
  const norm = toPosix(filePath);
  if (/^tests\/[^/]+\.test\.cjs$/.test(norm)) {
    return [norm];
  }
  const matched = [];
  for (const entry of DIRECT_SUITE_MAP) {
    if (entry.match.test(norm) && Array.isArray(entry.unitTests)) {
      matched.push(...entry.unitTests);
    }
  }
  for (const u of UNIT_TEST_ENTRIES) {
    if (matchesUnitTarget(norm, u.target)) {
      matched.push(u.file);
    }
  }
  return Array.from(new Set(matched));
}

function walkTsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkTsFiles(full, out);
    } else if (ent.isFile() && ent.name.endsWith('.ts') && !ent.name.endsWith('.d.ts')) {
      out.push(toPosix(path.relative(ROOT_DIR, full)));
    }
  }
  return out;
}

function resolveImportTarget(fromFile, specifier) {
  if (!specifier.startsWith('.')) return null;
  const fromDir = path.posix.dirname(fromFile);
  let target = path.posix.normalize(path.posix.join(fromDir, specifier));
  target = target.replace(/\.js$/, '');
  const candidates = [
    target,
    `${target}.ts`,
    `${target}/index.ts`
  ];
  for (const cand of candidates) {
    if (fs.existsSync(path.join(ROOT_DIR, cand)) && fs.statSync(path.join(ROOT_DIR, cand)).isFile()) {
      return cand;
    }
  }
  return null;
}

/**
 * src/ts 以下の静的 import から逆依存グラフ (module -> Set<importer>) を構築する。
 */
function buildReverseDependencyGraph() {
  const files = walkTsFiles(TS_ROOT);
  const importedBy = new Map();
  for (const f of files) {
    importedBy.set(f, new Set());
  }

  const importRe = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  for (const file of files) {
    const content = fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');
    let m;
    importRe.lastIndex = 0;
    while ((m = importRe.exec(content)) !== null) {
      const target = resolveImportTarget(file, m[1]);
      if (target) {
        if (!importedBy.has(target)) importedBy.set(target, new Set());
        importedBy.get(target).add(file);
      }
    }
  }
  return importedBy;
}

function isForceAllFile(norm) {
  if (FORCE_ALL_EXACT.has(norm)) return true;
  return FORCE_ALL_PATTERNS.some(re => re.test(norm));
}

function isUnitForceAllFile(norm) {
  if (isForceAllFile(norm)) return true;
  if (UNIT_FORCE_ALL_EXACT.has(norm)) return true;
  return UNIT_FORCE_ALL_PATTERNS.some(re => re.test(norm));
}

function isUnitTestExemptFile(norm) {
  return UNIT_TEST_EXEMPT_FILES.some(rule => rule.match.test(norm));
}

function filterUnitEntriesByOptions(entries, options = {}) {
  const stageFilter = options.stage
    ? (Array.isArray(options.stage) ? options.stage : String(options.stage).split(','))
      .map(normalizeLevelToken)
      .filter(Boolean)
    : null;
  const levelFilter = options.level
    ? (Array.isArray(options.level) ? options.level : String(options.level).split(','))
      .map(normalizeLevelToken)
      .filter(Boolean)
    : null;
  return entries.filter(entry => {
    if (stageFilter && stageFilter.length > 0 && !stageFilter.includes(getUnitTestStage(entry.level))) {
      return false;
    }
    if (levelFilter && levelFilter.length > 0 && !levelFilter.some(lv => hasUnitTestLevel(entry.level, lv))) {
      return false;
    }
    return true;
  });
}

/**
 * ドメイン名一覧から対応する E2E スイート名を解決する。
 * @param {string[]|string} domains
 * @returns {string[]}
 */
function resolveSuitesByDomain(domains) {
  const list = (Array.isArray(domains) ? domains : String(domains || '').split(','))
    .map(d => d.trim().toUpperCase())
    .filter(Boolean);
  if (list.length === 0) return [];
  const selected = new Set();
  for (const entry of DIRECT_SUITE_MAP) {
    if (list.includes(entry.domain)) {
      for (const s of entry.suites()) selected.add(s);
    }
  }
  if (list.includes('PRESENTMODE')) {
    for (const s of getAllModeSuites()) selected.add(s);
    for (const s of GATE_SUITES) selected.add(s);
  }
  return Array.from(selected);
}

/**
 * 変更ファイル一覧から影響を受ける単体テスト（L0/L1/L2）を算出する。
 * 直接マッピングのない src/ts モジュール（明示除外対象を除く）は逆依存グラフを辿り、
 * 利用元モジュールの単体テストへ伝播させる（共通基盤到達時は全件実行）。
 * @param {string[]} changedFiles
 * @param {{ stage?: string|string[], level?: string|string[] }} [options]
 * @param {Map<string, Set<string>>} [reverseGraph]
 * @returns {{ mode: 'all'|'partial'|'none', tests: string[] }}
 */
function resolveAffectedUnitTests(changedFiles, options = {}, reverseGraph) {
  const normFiles = changedFiles.map(toPosix).filter(Boolean);
  if (normFiles.length === 0) return { mode: 'none', tests: [] };
  const entryMap = new Map(UNIT_TEST_ENTRIES.map(e => [e.file, e]));
  const selected = new Set();
  let graph = reverseGraph || null;

  for (const file of normFiles) {
    if (isUnitForceAllFile(file)) {
      return {
        mode: 'all',
        tests: filterUnitEntriesByOptions(UNIT_TEST_ENTRIES, options).map(e => e.file)
      };
    }
    const direct = getDirectUnitTestsForFile(file);
    if (direct.length > 0) {
      for (const u of direct) selected.add(u);
      continue;
    }

    // 直接単体テストがない src/ts モジュールは、明示的な単体テスト除外対象を除き逆依存グラフを辿る
    if (/^src\/ts\/.*\.ts$/.test(file) && !file.endsWith('.d.ts') && !isUnitTestExemptFile(file)) {
      if (!graph) graph = buildReverseDependencyGraph();
      const visited = new Set([file]);
      const queue = [file];
      while (queue.length > 0) {
        const cur = queue.shift();
        const importers = graph.get(cur);
        if (!importers) continue;
        for (const imp of importers) {
          if (isUnitForceAllFile(imp)) {
            return {
              mode: 'all',
              tests: filterUnitEntriesByOptions(UNIT_TEST_ENTRIES, options).map(e => e.file)
            };
          }
          if (!visited.has(imp)) {
            visited.add(imp);
            queue.push(imp);
          }
        }
      }
      for (const mod of visited) {
        if (mod === file) continue;
        for (const u of getDirectUnitTestsForFile(mod)) {
          selected.add(u);
        }
      }
    }
  }

  if (selected.size === 0) return { mode: 'none', tests: [] };
  const matchedEntries = Array.from(selected)
    .map(file => entryMap.get(file) || { file, level: 'L1' });
  const filtered = filterUnitEntriesByOptions(matchedEntries, options).map(e => e.file);
  if (filtered.length === 0) return { mode: 'none', tests: [] };
  return { mode: 'partial', tests: filtered };
}

/**
 * 変更ファイル一覧から影響を受ける E2E スイートを算出する。
 * @param {string[]} changedFiles
 * @param {Map<string, Set<string>>} [reverseGraph]
 * @returns {{ mode: 'all'|'partial', suites: string[], reason: string }}
 */
function resolveAffectedSuites(changedFiles, reverseGraph) {
  const graph = reverseGraph || buildReverseDependencyGraph();
  const nonDocFiles = changedFiles.map(toPosix).filter(f => f && !isDocFile(f));

  if (nonDocFiles.length === 0) {
    return { mode: 'all', suites: [], reason: 'no-code-files' };
  }

  for (const f of nonDocFiles) {
    if (isForceAllFile(f)) {
      return { mode: 'all', suites: [], reason: `force-all:${f}` };
    }
  }

  const selectedSuites = new Set();

  for (const file of nonDocFiles) {
    const direct = getDirectSuitesForFile(file);
    for (const s of direct) selectedSuites.add(s);

    const isTsModule = /^src\/ts\/.*\.ts$/.test(file);
    if (!isTsModule) {
      if (direct.length === 0) {
        return { mode: 'all', suites: [], reason: `unknown-file:${file}` };
      }
      continue;
    }

    // 直接マッピングがあるモジュールは、そのモジュールが責任を持つ影響スイートを明示宣言済みのため
    // コアハブ（app.ts / render-pipeline.ts / view-controls.ts 等）経由の過剰波及（wide-impact 等）を防ぐ
    if (direct.length > 0) {
      continue;
    }

    // 直接マッピングのない TS 補助モジュールは逆依存グラフを BFS で辿り、到達先の直接マッピングを集める。
    // コア基盤（FORCE_ALL_EXACT）へ到達した場合は部分実行で取りこぼすリスクがあるため全実行へ倒す
    const visited = new Set([file]);
    const queue = [file];
    while (queue.length > 0) {
      const cur = queue.shift();
      const importers = graph.get(cur);
      if (!importers) continue;
      for (const imp of importers) {
        if (isForceAllFile(imp)) {
          return { mode: 'all', suites: [], reason: `reaches-core:${file}->${imp}` };
        }
        if (!visited.has(imp)) {
          visited.add(imp);
          if (visited.size >= MAX_AFFECTED_MODULES) {
            return { mode: 'all', suites: [], reason: `wide-impact:${file}` };
          }
          queue.push(imp);
        }
      }
    }

    let anyMappedInSubgraph = false;
    for (const mod of visited) {
      for (const s of getDirectSuitesForFile(mod)) {
        selectedSuites.add(s);
        anyMappedInSubgraph = true;
      }
    }

    if (!anyMappedInSubgraph) {
      return { mode: 'all', suites: [], reason: `unmapped-ts:${file}` };
    }
  }

  if (selectedSuites.size === 0) {
    return { mode: 'all', suites: [], reason: 'empty-selection' };
  }

  return {
    mode: 'partial',
    suites: Array.from(selectedSuites),
    reason: 'affected-suites-resolved'
  };
}

if (require.main === module) {
  const base = process.argv[2];
  const head = process.argv[3] || 'HEAD';
  if (!base) {
    console.error('Usage: node tools/resolve-affected-suites.cjs <base> [head]');
    process.exit(1);
  }
  const out = execSync(`git diff --name-only "${base}" "${head}"`, { encoding: 'utf8' });
  const files = out.split('\n').map(s => s.trim()).filter(Boolean);
  const result = resolveAffectedSuites(files);
  console.log(JSON.stringify(result, null, 2));
}

module.exports = {
  PURE_DOC_PATTERNS,
  DOC_PATTERNS,
  SMOKE_SUITES,
  DIRECT_SUITE_MAP,
  GATE_SUITES,
  MAX_AFFECTED_MODULES,
  isPureDocFile,
  isDocFile,
  isUnitForceAllFile,
  isUnitTestExemptFile,
  splitTopLevelComma,
  matchesUnitTarget,
  buildReverseDependencyGraph,
  resolveSuitesByDomain,
  resolveAffectedSuites,
  resolveAffectedUnitTests
};
