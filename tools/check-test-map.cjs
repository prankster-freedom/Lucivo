/**
 * tools/check-test-map.cjs
 *
 * テスト構成・依存マップの整合性を検証する L0 静的検査ツール。
 * 以下を自動検査し、ADS・マニフェスト・実テストファイル間の乖離（腐敗）を防ぐ:
 *  1. 実在する全 tests/*.test.cjs が tools/test-impact-map.cjs (UNIT_TEST_ENTRIES)・
 *     package.json (test:unit)・doc/2.ARCHITECTURE.md 3.5・doc/4.test_spec/README.md に登録されていること
 *  2. tests/e2e.cjs（＋tests/e2e/modes/*.cjs・tests/e2e/present-modes.cjs）に登録された全 E2E スイートが
 *     tools/test-impact-map.cjs のマッピングから到達可能であり、未登録の架空スイート名を含まないこと
 *  3. doc/2.ARCHITECTURE.md 3.5 に記載された tests/*.test.cjs および E2E スイート名が実在し、
 *     すべての E2E スイートまたはスイートグループが網羅されていること
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { UNIT_TEST_ENTRIES, GATE_SUITES, createDirectSuiteMap } = require('./test-impact-map.cjs');

const ROOT = path.resolve(__dirname, '..');

function listDiskUnitTests(rootDir = ROOT) {
  const testsDir = path.join(rootDir, 'tests');
  return fs.readdirSync(testsDir)
    .filter(name => name.endsWith('.test.cjs'))
    .sort()
    .map(name => `tests/${name}`);
}

function extractE2ESuites(rootDir = ROOT) {
  const suites = new Set();
  const addFromFile = filePath => {
    if (!fs.existsSync(filePath)) return;
    const src = fs.readFileSync(filePath, 'utf8');
    const re = /\{\s*name:\s*['"](test[A-Za-z0-9_]+)['"]/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      suites.add(m[1]);
    }
  };
  addFromFile(path.join(rootDir, 'tests', 'e2e.cjs'));
  addFromFile(path.join(rootDir, 'tests', 'e2e', 'present-modes.cjs'));
  const modesDir = path.join(rootDir, 'tests', 'e2e', 'modes');
  if (fs.existsSync(modesDir)) {
    for (const name of fs.readdirSync(modesDir).filter(n => n.endsWith('.cjs')).sort()) {
      addFromFile(path.join(modesDir, name));
    }
  }
  return suites;
}

function extractModeSuites(rootDir = ROOT) {
  const byMode = new Map();
  const modesDir = path.join(rootDir, 'tests', 'e2e', 'modes');
  if (!fs.existsSync(modesDir)) return byMode;
  for (const name of fs.readdirSync(modesDir).filter(n => n.endsWith('.cjs')).sort()) {
    const modeId = name.replace(/\.cjs$/, '');
    const src = fs.readFileSync(path.join(modesDir, name), 'utf8');
    const list = [];
    const re = /\{\s*name:\s*['"](test[A-Za-z0-9_]+)['"]/g;
    let m;
    while ((m = re.exec(src)) !== null) list.push(m[1]);
    byMode.set(modeId, list);
  }
  return byMode;
}

function extractAdsSection35(adsText) {
  const startMatch = adsText.match(/^### 3\.5\s+/m);
  if (!startMatch) return null;
  const start = startMatch.index;
  const rest = adsText.slice(start + startMatch[0].length);
  const nextSection = rest.search(/^##\s+/m);
  return nextSection >= 0 ? adsText.slice(start, start + startMatch[0].length + nextSection) : adsText.slice(start);
}

function checkTestMap(rootDir = ROOT) {
  const errors = [];

  // 1. 実在する単体テストと登録先の一致検査
  const diskUnitTests = listDiskUnitTests(rootDir);
  const diskUnitSet = new Set(diskUnitTests);
  const mapUnitSet = new Set(UNIT_TEST_ENTRIES.map(e => e.file));

  for (const f of diskUnitTests) {
    if (!mapUnitSet.has(f)) {
      errors.push(`[unit-unmapped] ${f} が tools/test-impact-map.cjs (UNIT_TEST_ENTRIES) に未登録です`);
    }
  }
  for (const f of mapUnitSet) {
    if (!diskUnitSet.has(f)) {
      errors.push(`[unit-missing-file] tools/test-impact-map.cjs の ${f} が実在しません`);
    }
  }

  // package.json の test:unit（ランナー経由の場合は自動検出のため個別列挙チェックをスキップ）
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const unitCmd = String((pkg.scripts && pkg.scripts['test:unit']) || '');
  if (!unitCmd.includes('tests/run-unit.cjs')) {
    for (const f of diskUnitTests) {
      if (!unitCmd.includes(f)) {
        errors.push(`[unit-not-in-npm] ${f} が package.json の test:unit に含まれていません`);
      }
    }
  }

  // doc/4.test_spec/README.md の単体テスト記載検査
  const testSpecReadmePath = path.join(rootDir, 'doc', '4.test_spec', 'README.md');
  if (fs.existsSync(testSpecReadmePath)) {
    const readmeText = fs.readFileSync(testSpecReadmePath, 'utf8');
    for (const f of diskUnitTests) {
      if (!readmeText.includes(f)) {
        errors.push(`[unit-missing-readme] ${f} が doc/4.test_spec/README.md に未記載です`);
      }
    }
  }

  // 2. E2E スイートと test-impact-map.cjs の一致検査
  const registeredSuites = extractE2ESuites(rootDir);
  const modeSuitesMap = extractModeSuites(rootDir);
  const allModeSuites = Array.from(modeSuitesMap.values()).flat();
  const directRules = createDirectSuiteMap({
    getAllModeSuites: () => allModeSuites,
    getModeSuitesById: id => modeSuitesMap.get(id) || []
  });

  const mappedSuites = new Set();
  for (const rule of directRules) {
    for (const s of rule.suites()) {
      mappedSuites.add(s);
      if (!registeredSuites.has(s)) {
        errors.push(`[e2e-unknown-in-map] tools/test-impact-map.cjs (${rule.id}) のスイート ${s} が tests/e2e.cjs に実在しません`);
      }
    }
    for (const u of rule.unitTests || []) {
      if (!diskUnitSet.has(u)) {
        errors.push(`[unit-unknown-in-rule] tools/test-impact-map.cjs (${rule.id}) の単体テスト ${u} が実在しません`);
      }
    }
  }
  for (const s of GATE_SUITES) mappedSuites.add(s);

  for (const s of registeredSuites) {
    if (!mappedSuites.has(s)) {
      errors.push(`[e2e-unmapped] E2E スイート ${s} が tools/test-impact-map.cjs のどのルールからも参照されていません`);
    }
  }

  // 3. doc/2.ARCHITECTURE.md 3.5 の整合検査
  const adsPath = path.join(rootDir, 'doc', '2.ARCHITECTURE.md');
  if (fs.existsSync(adsPath)) {
    const adsText = fs.readFileSync(adsPath, 'utf8');
    const sec35 = extractAdsSection35(adsText);
    if (!sec35) {
      errors.push('[ads-missing-35] doc/2.ARCHITECTURE.md に ### 3.5（プロダクト・テスト依存・責務マップ）がありません');
    } else {
      // 3.5 に記載された tests/*.test.cjs の実在と網羅性
      const unitMentionRe = /tests\/[a-z0-9-]+\.test\.cjs/g;
      const mentionedUnits = new Set(sec35.match(unitMentionRe) || []);
      for (const f of mentionedUnits) {
        if (!diskUnitSet.has(f)) {
          errors.push(`[ads-unknown-unit] doc/2.ARCHITECTURE.md 3.5 に実在しない単体テスト ${f} が記載されています`);
        }
      }
      for (const f of diskUnitTests) {
        if (!mentionedUnits.has(f)) {
          errors.push(`[ads-missing-unit] 単体テスト ${f} が doc/2.ARCHITECTURE.md 3.5 に未記載です`);
        }
      }

      // 3.5 に記載された testXxx スイート名の実在性
      const suiteMentionRe = /\btest[A-Z][A-Za-z0-9_]*\b/g;
      const mentionedSuites = new Set(sec35.match(suiteMentionRe) || []);
      for (const s of mentionedSuites) {
        if (!registeredSuites.has(s)) {
          errors.push(`[ads-unknown-suite] doc/2.ARCHITECTURE.md 3.5 に実在しない E2E スイート ${s} が記載されています`);
        }
      }
      for (const s of registeredSuites) {
        if (!mentionedSuites.has(s)) {
          errors.push(`[ads-missing-suite] E2E スイート ${s} が doc/2.ARCHITECTURE.md 3.5 に未記載です`);
        }
      }
    }
  }

  return {
    errors,
    stats: {
      unitTests: diskUnitTests.length,
      e2eSuites: registeredSuites.size,
      impactRules: directRules.length
    }
  };
}

if (require.main === module) {
  const { errors, stats } = checkTestMap(ROOT);
  if (errors.length > 0) {
    for (const err of errors) console.error(err);
    console.error(`テスト依存マップ不整合 ${errors.length} 件`);
    process.exit(1);
  }
  console.log(`テスト依存マップ整合 OK（単体テスト: ${stats.unitTests} 件, E2E スイート: ${stats.e2eSuites} 件, 影響ルール: ${stats.impactRules} 件）`);
}

module.exports = {
  listDiskUnitTests,
  extractE2ESuites,
  extractAdsSection35,
  checkTestMap
};
