/**
 * tools/quality-patrol-brief.cjs
 *
 * Track 4 定期・巡回内部品質チェックの前処理ツール（AI トークン 0）。
 * 指定パートのファイル統計・関連テスト・対応文書・チェック観点を短いブリーフへ要約する。
 *
 * 使い方:
 *   node tools/quality-patrol-brief.cjs --list
 *   node tools/quality-patrol-brief.cjs --part 1
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { PATROL_PARTS, UNIT_TEST_ENTRIES } = require('./test-impact-map.cjs');
const { resolveSuitesByDomain } = require('./resolve-affected-suites.cjs');
const { buildImportGraph } = require('./check-architecture-health.cjs');

const ROOT_DIR = path.resolve(__dirname, '..');

function walkFiles(dir, exts, out = [], rootDir = ROOT_DIR) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkFiles(full, exts, out, rootDir);
    } else if (ent.isFile() && exts.some(ext => ent.name.endsWith(ext))) {
      out.push(path.relative(rootDir, full).replace(/\\/g, '/'));
    }
  }
  return out;
}

function collectCandidateSources(rootDir = ROOT_DIR) {
  return [
    ...walkFiles(path.join(rootDir, 'src', 'ts'), ['.ts'], [], rootDir).filter(f => !f.endsWith('.d.ts') || f === 'src/ts/globals.d.ts'),
    ...walkFiles(path.join(rootDir, 'src', 'css'), ['.css'], [], rootDir),
    ...walkFiles(path.join(rootDir, 'vscode-extension', 'src'), ['.cjs'], [], rootDir),
    ...walkFiles(path.join(rootDir, 'tools'), ['.cjs'], [], rootDir)
  ].sort();
}

function countLines(rootDir, relPath) {
  const full = path.join(rootDir, relPath);
  if (!fs.existsSync(full)) return 0;
  return fs.readFileSync(full, 'utf8').split(/\r?\n/).length;
}

function getPartDetails(partId, rootDir = ROOT_DIR, graph = null) {
  const part = PATROL_PARTS.find(p => p.id === partId);
  if (!part) return null;

  const allSources = collectCandidateSources(rootDir);
  const sources = allSources.filter(f => part.sourceMatchers.some(re => re.test(f)));
  const importGraph = graph || buildImportGraph(rootDir);

  const fileStats = sources.map(f => {
    const loc = countLines(rootDir, f);
    const fanOut = importGraph.deps.has(f) ? importGraph.deps.get(f).size : 0;
    const fanIn = importGraph.revDeps.has(f) ? importGraph.revDeps.get(f).size : 0;
    return { file: f, loc, fanIn, fanOut, score: loc + fanOut * 40 + fanIn * 15 };
  }).sort((a, b) => b.score - a.score || b.loc - a.loc);

  const totalLoc = fileStats.reduce((sum, s) => sum + s.loc, 0);
  const unitTests = UNIT_TEST_ENTRIES
    .filter(e => part.domains.includes(e.domain))
    .map(e => e.file);
  const e2eSuites = resolveSuitesByDomain(part.domains);

  return {
    part,
    sources,
    fileStats,
    totalLoc,
    unitTests,
    e2eSuites,
    docs: part.docPaths.filter(d => fs.existsSync(path.join(rootDir, d)))
  };
}

function formatPartsList(rootDir = ROOT_DIR) {
  const graph = buildImportGraph(rootDir);
  const lines = [
    '## Track 4 巡回内部品質チェック — 9 パート一覧',
    '',
    '| Part | 対象領域 | ソース数 | 総行数 | 単体/結合 | E2E スイート | 対応文書 |',
    '| ---: | :------- | -------: | -----: | --------: | -----------: | -------: |'
  ];
  for (const p of PATROL_PARTS) {
    const d = getPartDetails(p.id, rootDir, graph);
    lines.push(`| ${p.id} | ${p.name} | ${d.sources.length} | ${d.totalLoc} | ${d.unitTests.length} | ${d.e2eSuites.length} | ${d.docs.length} |`);
  }
  lines.push('');
  return lines.join('\n');
}

function formatPartBrief(partId, rootDir = ROOT_DIR) {
  const d = getPartDetails(partId, rootDir);
  if (!d) return null;
  const topFiles = d.fileStats.slice(0, 12);

  const lines = [
    `# Track 4 巡回ブリーフ — Part ${d.part.id}: ${d.part.name}`,
    '',
    `- 対象ドメイン: ${d.part.domains.map(x => `\`${x}\``).join(', ')}`,
    `- 規模: ソース ${d.sources.length} ファイル / 総行数 ${d.totalLoc} 行 / 単体・結合 ${d.unitTests.length} 本 / E2E ${d.e2eSuites.length} スイート`,
    '',
    '## 優先確認ファイル（行数・結合度スコア上位 最大 12 件）',
    '',
    '| ファイル | 行数 | fan-in | fan-out |',
    '| :------- | ---: | -----: | ------: |'
  ];
  for (const f of topFiles) {
    lines.push(`| \`${f.file}\` | ${f.loc} | ${f.fanIn} | ${f.fanOut} |`);
  }
  lines.push('', '## 対応テスト', '');
  lines.push(`- L1/L2: ${d.unitTests.length ? d.unitTests.map(t => `\`${t}\``).join(', ') : 'なし（移管候補確認）'}`);
  lines.push(`- L3 E2E: ${d.e2eSuites.length ? d.e2eSuites.map(s => `\`${s}\``).join(', ') : 'なし'}`);
  lines.push('', '## 対応ドキュメント', '');
  for (const doc of d.docs) {
    lines.push(`- \`${doc}\``);
  }
  lines.push(
    '',
    '## 重点点検チェックリスト（低トークン・上位優先ファイルに絞って実施）',
    '',
    '- [ ] **SQuaRE（ISO/IEC 25010）内部品質**: 保守性（モジュール性・再利用性・解析性・修正性・試験性）、信頼性（異常系・状態回復）、性能効率性',
    '- [ ] **SOLID 原則 / Balanced Coupling**: 単一責任（SRP）・依存逆転（DIP）・インターフェース分離（ISP）・不要な結合強度や重複コード',
    '- [ ] **テストレベル配置**: E2E に留まっている純粋ロジック・契約検証の L1/L2 移管候補、フレーク要因',
    '- [ ] **文書意味品質**: 上記ソースと SRS / DD / TestSpec の仕様・根拠・前提の乖離や陳腐化',
    ''
  );
  return lines.join('\n');
}

function parseCli(argv) {
  const opts = { list: false, part: 0 };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--list') opts.list = true;
    else if (argv[i] === '--part' && argv[i + 1]) {
      opts.part = Number.parseInt(argv[i + 1], 10) || 0;
      i += 1;
    } else if (argv[i].startsWith('--part=')) {
      opts.part = Number.parseInt(argv[i].slice('--part='.length), 10) || 0;
    }
  }
  return opts;
}

function main() {
  const opts = parseCli(process.argv.slice(2));
  if (opts.list) {
    console.log(formatPartsList(ROOT_DIR));
    return;
  }
  if (!opts.part) {
    console.error('Usage: node tools/quality-patrol-brief.cjs --list | --part <1..9>');
    process.exit(2);
  }
  const brief = formatPartBrief(opts.part, ROOT_DIR);
  if (!brief) {
    console.error(`存在しないパート番号です: ${opts.part}（1〜${PATROL_PARTS.length}）`);
    process.exit(2);
  }
  console.log(brief);
}

if (require.main === module) {
  main();
}

module.exports = {
  collectCandidateSources,
  getPartDetails,
  formatPartsList,
  formatPartBrief
};
