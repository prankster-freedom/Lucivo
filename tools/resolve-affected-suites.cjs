/**
 * tools/resolve-affected-suites.cjs
 *
 * 変更されたファイル一覧と src/ts の静的 import 逆依存グラフから、
 * 実行すべき E2E テストスイートを算出する（Ref #336）。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const TS_ROOT = path.join(ROOT_DIR, 'src', 'ts');
const MODES_DIR = path.join(ROOT_DIR, 'tests', 'e2e', 'modes');

const GATE_SUITES = ['testPresentModeGateWeb', 'testPresentModeGateStandalone'];

// 変更しても E2E を走らせないファイル（ドキュメント・単体テスト・配布物非依存ツール）。check-ci-changes.cjs もこの一覧を使う
// - tools/build-color-tone-tables.cjs: カラートーンの文書（doc/0.DTP/assets/color-tones/）を書き出す道具で、配布物のビルドには使わない。
//   名前が tools/build-*.cjs に当たるが、全スイートの対象にしない。変更の確認は、tests/build-color-tone-tables.test.cjs（npm run lint の test:unit）で行う
// - tests/*.test.cjs / tests/helpers/*: Node 単体テスト群は lint ジョブの npm run test:unit で常時検証されるため、単体テストのみの変更で E2E を全実行しない
const DOC_PATTERNS = [
  /^doc\//,
  /^\.claude\//,
  /^\.agent\//,
  /^\.github\/(?!workflows\/)/,
  /^[^/]+\.md$/,
  /^tools\/build-color-tone-tables\.cjs$/,
  /^tests\/[^/]+\.test\.cjs$/,
  /^tests\/helpers\//
];

// 変更時に全スイート実行（mode: 'all'）へ倒す安全対象
const FORCE_ALL_EXACT = new Set([
  'src/index.html',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  '.github/workflows/e2e.yml',
  'tests/e2e/helpers.cjs',
  'tests/e2e.cjs',
  'src/ts/app.ts',
  'src/ts/ui/state.ts',
  'src/ts/ui/render-pipeline.ts',
  'src/ts/ui/fragment-renderer.ts',
  'src/css/tokens.css',
  'src/css/style.css'
]);

const FORCE_ALL_PATTERNS = [
  /^tools\/build-.*\.cjs$/
];

const MERMAID_RENDER_SUITES = [
  'testDiagramRendering',
  'testEdgeStyle',
  'testDiagramScaleModes',
  'testVisualStageQuality',
  'testSyntaxErrorCleanup',
  'testDiagramLongLabel',
  'testNodeLabelWrap',
  'testDiagramUserStyles',
  'testDiagramPanZoom',
  'testMermaidManualLayout'
];

const PAGE_LAYOUT_SUITES = [
  'testPageRatio',
  'testPageRatioPortrait',
  'testPageScale',
  'testPageLayoutConstant',
  'testModeStateTransitions',
  'testPageFill',
  'testSlowImageRefit',
  'testPageTuck',
  'testFitWidthAlways',
  'testPrintBrandLink'
];

const VISUAL_CORE_SUITES = [
  'testVisualStageQuality',
  'testVisualTemplates',
  'testVisualBaseline',
  'testCoverAndTables',
  'testVisualTones',
  'testVisualLayoutAndFonts',
  'testCalloutsGlossaryPrint'
];

const STAGE_SUITES = [
  'testSignalLight',
  'testSignalLightDpr',
  'testStageShow',
  'testStageOverviewPointer'
];

// エントリー・機能モジュールとスイートの直接マッピング
const DIRECT_SUITE_MAP = [
  {
    match: /^src\/ts\/ui\/present-modes\.ts$|^src\/ts\/modes\/modes\.json$|^tests\/e2e\/present-modes\.cjs$/,
    suites: () => [...getAllModeSuites(), ...GATE_SUITES]
  },
  {
    match: /^src\/ts\/ui\/museum-light-setting\.ts$/,
    suites: () => [...getModeSuitesById('museum-walk'), ...GATE_SUITES]
  },
  {
    match: /^src\/ts\/stage\/|^src\/ts\/ui\/stage-host\.ts$|^src\/css\/visual-stage\.css$/,
    suites: () => [...STAGE_SUITES]
  },
  {
    match: /^src\/ts\/formatter\//,
    suites: () => ['testFormatter', 'testFileLoading', 'testUrlLoading']
  },
  {
    match: /^src\/ts\/pdf2md\//,
    suites: () => ['testPdf2Md']
  },
  {
    match: /^src\/ts\/emoji\/|^src\/ts\/markdown\/emoji\.ts$/,
    suites: () => ['testEmojiShortcodes']
  },
  {
    match: /^src\/ts\/math\/|^src\/ts\/markdown\/math-and-headings\.ts$/,
    suites: () => ['testMathRendering', 'testCoverAndTables']
  },
  {
    match: /^src\/ts\/markdown\/footnotes\.ts$/,
    suites: () => ['testFootnotes', 'testPerfOptimizations']
  },
  {
    match: /^src\/ts\/markdown\/front-matter\.ts$/,
    suites: () => ['testFrontMatter', 'testCoverAndTables']
  },
  {
    match: /^src\/ts\/markdown\/tree\.ts$/,
    suites: () => ['testTree']
  },
  {
    match: /^src\/ts\/markdown\/local-images\.ts$|^src\/ts\/jxl\//,
    suites: () => ['testLocalImages', 'testFolder', 'testSampleLinks', 'testVscodeWebview']
  },
  {
    match: /^src\/ts\/markdown\/(?:syntax-highlight|block-renderers|callouts)\.ts$/,
    suites: () => ['testMarkdownTypography', 'testCoverAndTables', 'testCalloutsGlossaryPrint', 'testPerfOptimizations']
  },
  {
    match: /^src\/ts\/markdown\/document-model\.ts$/,
    suites: () => ['testMarkdownTypography', 'testEditFollow', 'testStartupAndCache', 'testPerfBudget', 'testPerfOptimizations']
  },
  {
    match: /^src\/ts\/ui\/(?:folder-search|folder-browser|folder-store)\.ts$/,
    suites: () => ['testFolder', 'testSampleLinks', 'testUrlLoading']
  },
  {
    match: /^src\/ts\/ui\/(?:file-menu|document-session)\.ts$/,
    suites: () => ['testFileLoading', 'testTitleAndDrop', 'testEncoding', 'testAutoReload', 'testFolder', 'testSampleLinks', 'testUrlLoading', 'testUrlHistory', 'testFormatter']
  },
  {
    match: /^src\/ts\/utils\/text-decode\.ts$/,
    suites: () => ['testEncoding', 'testFileLoading', 'testFolder']
  },
  {
    match: /^src\/ts\/ui\/file-watch\.ts$/,
    suites: () => ['testAutoReload']
  },
  {
    match: /^src\/ts\/ui\/analytics\.ts$/,
    suites: () => ['testWebAnalytics']
  },
  {
    match: /^src\/ts\/ui\/url-loader\.ts$/,
    suites: () => ['testUrlLoading', 'testUrlHistory', 'testCoverAndTables', 'testVisualLayoutAndFonts']
  },
  {
    match: /^src\/ts\/ui\/editor-follow\.ts$/,
    suites: () => ['testEditFollow', 'testStartupAndCache', 'testPerfOptimizations']
  },
  {
    match: /^src\/ts\/ui\/(?:editor-highlight|editor-color-picker)\.ts$/,
    suites: () => ['testEditorHighlightAndColorPicker']
  },
  {
    match: /^src\/ts\/ui\/vscode-bridge\.ts$|^src\/css\/channel-vscode\.css$/,
    suites: () => ['testVscodeWebview']
  },
  {
    match: /^src\/ts\/ui\/display-settings\.ts$/,
    suites: () => ['testFrontMatter', 'testSignalLight', 'testVisualTemplates', 'testCoverAndTables']
  },
  {
    match: /^src\/ts\/ui\/split-term-links\.ts$/,
    suites: () => ['testVisualLayoutAndFonts']
  },
  {
    match: /^src\/ts\/ui\/(?:view-controls|themes|style-packs)\.ts$/,
    suites: () => ['testStyleBar', 'testStyleDefaultAppearance', 'testResponsiveAndWebUi', 'testInteractionDetails', ...VISUAL_CORE_SUITES, ...PAGE_LAYOUT_SUITES, ...MERMAID_RENDER_SUITES]
  },
  {
    match: /^src\/ts\/ui\/style-fonts\.ts$/,
    suites: () => ['testVisualLayoutAndFonts', 'testVisualBaseline', 'testOffline']
  },
  {
    match: /^src\/ts\/ui\/page-fit\.ts$|^src\/css\/visual-page\.css$/,
    suites: () => [...PAGE_LAYOUT_SUITES, 'testVisualLayoutAndFonts', 'testCalloutsGlossaryPrint', 'testStageShow']
  },
  {
    match: /^src\/ts\/diagram\/structurizr\//,
    suites: () => ['testStructurizr']
  },
  {
    match: /^src\/ts\/diagram\/plantuml\//,
    suites: () => ['testPlantUml']
  },
  {
    match: /^src\/ts\/diagram\/gitgraph\//,
    suites: () => ['testGitGraphRendering', 'testGitCommandGraphPlayer']
  },
  {
    match: /^src\/ts\/diagram\/(?:layout-core|mermaid)\//,
    suites: () => ['testMermaidManualLayout', 'testPlantUml']
  },
  {
    match: /^src\/ts\/diagram\/core\//,
    suites: () => [...MERMAID_RENDER_SUITES, 'testStructurizr', 'testPlantUml', 'testGitGraphRendering', 'testGitCommandGraphPlayer']
  },
  {
    match: /^src\/ts\/diagram\/(?:mermaid-config|scope|scale-mode|pan-zoom|svg-.*)\.ts$|^src\/ts\/diagram\/styles\//,
    suites: () => [...MERMAID_RENDER_SUITES]
  },
  {
    match: /^src\/css\/diagrams\.css$/,
    suites: () => [...MERMAID_RENDER_SUITES, 'testStructurizr', 'testPlantUml', 'testGitGraphRendering', 'testGitCommandGraphPlayer']
  },
  {
    match: /^src\/ts\/ui\/(?:visual-stage|slab-export)\.ts$|^src\/css\/visual-(?:base|templates|themes|widgets)\.css$|^src\/css\/visual-styles\/|^src\/css\/print\.css$/,
    suites: () => [...VISUAL_CORE_SUITES, ...PAGE_LAYOUT_SUITES]
  },
  {
    match: /^src\/css\/(?:shell|components)\.css$/,
    suites: () => ['testResponsiveAndWebUi', 'testInteractionDetails', 'testStyleBar', 'testFileLoading', 'testFolder', 'testPdf2Md', 'testI18n']
  },
  {
    match: /^src\/css\/typography\.css$/,
    suites: () => ['testMarkdownTypography', 'testMathRendering', 'testFrontMatter', 'testTree', 'testFootnotes', 'testCalloutsGlossaryPrint']
  },
  {
    match: /^src\/ts\/i18n\//,
    suites: () => ['testI18n', 'testLangPages', 'testResponsiveAndWebUi']
  }
];

const MAX_AFFECTED_MODULES = 10;

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

function isDocFile(filePath) {
  return DOC_PATTERNS.some(re => re.test(filePath));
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

/**
 * 変更ファイル一覧から影響を受けるスイートを算出する。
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
  DOC_PATTERNS,
  DIRECT_SUITE_MAP,
  GATE_SUITES,
  MAX_AFFECTED_MODULES,
  buildReverseDependencyGraph,
  resolveAffectedSuites
};
