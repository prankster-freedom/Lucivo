// Lucivo のブラウザ動作確認スクリプト（テスト仕様: doc/4.test_spec/）
// 使い方: node tests/e2e.cjs [--browser=chromium|webkit] [--webkit-suites-only] [--out-dir=<path>] [--domain=<DOMAINS>] [--affected <base> [head]] [--list] [スイート名またはTC-ID...]
// 出力: work/test/（結果 JSON と図の画像。git 管理外）
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execSync } = require('child_process');
const { resolveAffectedSuites, resolveSuitesByDomain } = require('../tools/resolve-affected-suites.cjs');
const {
  evaluateE2eReport,
  renderEvaluationMarkdown
} = require('./helpers/quality-gate-criteria.cjs');

function parseCliArgs(argv) {
  const opts = {
    listOnly: false,
    browser: null,
    webkitSuitesOnly: false,
    outDir: null,
    domains: null,
    affected: null,
    positional: []
  };
  const skip = new Set();
  for (let i = 0; i < argv.length; i += 1) {
    if (skip.has(i)) continue;
    const arg = argv[i];
    if (arg === '--list') {
      opts.listOnly = true;
    } else if (arg === '--webkit-suites-only') {
      opts.webkitSuitesOnly = true;
    } else if (arg.startsWith('--browser=')) {
      opts.browser = arg.slice('--browser='.length).trim();
    } else if (arg.startsWith('--out-dir=')) {
      opts.outDir = arg.slice('--out-dir='.length).trim();
    } else if (arg.startsWith('--domain=')) {
      opts.domains = arg.slice('--domain='.length).split(',').map(s => s.trim()).filter(Boolean);
    } else if (arg === '--affected') {
      const base = argv[i + 1];
      if (!base || base.startsWith('--')) {
        console.error('Usage: node tests/e2e.cjs --affected <base> [head]');
        process.exit(2);
      }
      skip.add(i + 1);
      let head = 'HEAD';
      if (argv[i + 2] && !argv[i + 2].startsWith('--')) {
        head = argv[i + 2];
        skip.add(i + 2);
      }
      opts.affected = { base, head };
    } else if (!arg.startsWith('--')) {
      opts.positional.push(arg);
    }
  }
  return opts;
}

const CLI_OPTS = parseCliArgs(process.argv.slice(2));
if (CLI_OPTS.browser) process.env.E2E_BROWSER = CLI_OPTS.browser;
if (CLI_OPTS.webkitSuitesOnly) process.env.E2E_WEBKIT_SUITES_ONLY = '1';
if (CLI_OPTS.outDir) process.env.E2E_OUT_DIR = CLI_OPTS.outDir;
if (CLI_OPTS.listOnly) process.env.E2E_LIST_ONLY = '1';

const { OUT_DIR, SHOT_DIR, E2E_BROWSER, isWebKit, chromium, webkit, results, record, suiteContext } = require('./e2e/helpers.cjs');

const {
  testEditFollow,
  testStyleBar,
  testStyleDefaultAppearance,
  testWebAnalytics,
  testResponsiveAndWebUi,
  testInteractionDetails,
  testEditorHighlightAndColorPicker
} = require('./e2e/workspace.cjs');

const {
  testFileLoading,
  testTitleAndDrop,
  testEncoding,
  testAutoReload
} = require('./e2e/file-io/loading-and-save.cjs');
const { testFolder, testSampleLinks } = require('./e2e/file-io/folder-and-search.cjs');
const { testUrlLoading, testFormatter } = require('./e2e/file-io/url-and-formatter.cjs');
const { testUrlHistory } = require('./e2e/file-io/url-history.cjs');

const {
  testMarkdownTypography,
  testMathRendering,
  testFrontMatter,
  testTree,
  testFootnotes,
  testEmojiShortcodes,
  testLocalImages
} = require('./e2e/markdown.cjs');

const {
  testDiagramRendering,
  testSyntaxErrorCleanup,
  testDiagramLongLabel,
  testNodeLabelWrap,
  testDiagramUserStyles
} = require('./e2e/mermaid/rendering.cjs');
const {
  testEdgeStyle,
  testDiagramPanZoom,
  testVisualStageQuality,
  testDiagramScaleModes,
  testGitGraphRendering,
  testGitCommandGraphPlayer,
  testMermaidManualLayout
} = require('./e2e/mermaid/controls-and-layout.cjs');

const { testStructurizr } = require('./e2e/structurizr.cjs');
const { testPlantUml } = require('./e2e/plantuml.cjs');

const { testVisualTemplates } = require('./e2e/visual/templates.cjs');
const { testCoverAndTables, testVisualTones, testVisualLayoutAndFonts } = require('./e2e/visual/cover-and-tables.cjs');
const { testCalloutsGlossaryPrint, testVisualBaseline } = require('./e2e/visual/print-and-callouts.cjs');
const { testPageRatio } = require('./e2e/visual/page-ratio.cjs');
const { testPageRatioPortrait } = require('./e2e/visual/page-ratio-portrait.cjs');
const { testPageScale, testFitWidthAlways } = require('./e2e/visual/page-scale.cjs');
const { testPageLayoutConstant, testModeStateTransitions } = require('./e2e/visual/page-layout.cjs');
const { testPageFill, testSlowImageRefit } = require('./e2e/visual/page-fill.cjs');
const { testPageTuck } = require('./e2e/visual/page-tuck.cjs');
const { testPrintBrandLink } = require('./e2e/visual/print-brand.cjs');

const { testSignalLight, testSignalLightDpr } = require('./e2e/stage/signal-lights.cjs');
const { testStageShow, testStageOverviewPointer } = require('./e2e/stage/show-and-pointer.cjs');

const { testI18n, testLangPages } = require('./e2e/i18n.cjs');
const { testOffline } = require('./e2e/delivery.cjs');
const { testVscodeWebview } = require('./e2e/vscode-webview.cjs');
const { testPdf2Md } = require('./e2e/pdf2md.cjs');
const { testDiff } = require('./e2e/diff.cjs');

const { testStartupAndCache } = require('./e2e/performance/startup-and-cache.cjs');
const { testPerfBudget } = require('./e2e/performance/budget.cjs');
const { testPerfOptimizations } = require('./e2e/performance/optimizations.cjs');

// 発表モードのテスト（tests/e2e/modes/<id>.cjs）は、フォルダから自動で集める（doc/2.ARCHITECTURE.md 5.8 ARC-PRESENTMODE-008）。
// 共通の品質の関門（present-modes.cjs。ARC-PRESENTMODE-007）は、登録表の全モードを回す
const MODES_TEST_DIR = path.join(__dirname, 'e2e', 'modes');
const MODE_SUITES = (fs.existsSync(MODES_TEST_DIR) ? fs.readdirSync(MODES_TEST_DIR) : [])
  .filter(name => name.endsWith('.cjs'))
  .sort()
  .flatMap(name => require(`./e2e/modes/${name}`).suites);
const { suites: GATE_SUITES } = require('./e2e/present-modes.cjs');

// スイートの既定の上限。止まったスイートを打ち切るためのもので、正常な実行の所要時間より十分に長くする
const SUITE_TIMEOUT_MS = 90000;
const SUITES = [
  { name: 'testFileLoading', tcPrefix: ['TC-FILEIO-010', 'TC-FILEIO-011', 'TC-FILEIO-012', 'TC-FILEIO-013', 'TC-FILEIO-014', 'TC-FILEIO-015', 'TC-FILEIO-016', 'TC-FILEIO-017', 'TC-FILEIO-020', 'TC-FILEIO-021', 'TC-FILEIO-022', 'TC-FILEIO-023', 'TC-WORKSPACE-032', 'TC-WORKSPACE-033'], fn: testFileLoading },
  { name: 'testUrlLoading', tcPrefix: ['TC-FILEIO-048', 'TC-FILEIO-050', 'TC-FILEIO-051', 'TC-FILEIO-052', 'TC-FILEIO-053', 'TC-FILEIO-054', 'TC-FILEIO-055', 'TC-WORKSPACE-030', 'TC-WORKSPACE-031', 'TC-STAGE-048'], fn: testUrlLoading, timeoutMs: 150000 },
  { name: 'testAutoReload', tcPrefix: ['TC-FILEIO-038'], fn: testAutoReload },
  { name: 'testWebAnalytics', tcPrefix: ['TC-WORKSPACE-040', 'TC-WORKSPACE-043'], fn: testWebAnalytics },
  { name: 'testEditorHighlightAndColorPicker', tcPrefix: ['TC-WORKSPACE-045'], fn: testEditorHighlightAndColorPicker },
  { name: 'testI18n', tcPrefix: ['TC-I18N-001', 'TC-I18N-002', 'TC-I18N-003', 'TC-I18N-004'], fn: testI18n, timeoutMs: 150000 },
  // Web 版の言語別のページ（/ja/・/en/）と、ルート・?lang= の転送（FR-I18N-001, ARC-DELIVERY-009）
  { name: 'testLangPages', tcPrefix: ['TC-I18N-005', 'TC-I18N-006', 'TC-I18N-007', 'TC-I18N-008', 'TC-I18N-009'], fn: testLangPages, timeoutMs: 150000 },
  { name: 'testTitleAndDrop', tcPrefix: ['TC-WORKSPACE-025', 'TC-FILEIO-025', 'TC-FILEIO-026', 'TC-FILEIO-028', 'TC-FILEIO-029'], fn: testTitleAndDrop },
  { name: 'testUrlHistory', tcPrefix: ['TC-FILEIO-057'], fn: testUrlHistory },
  { name: 'testSampleLinks', tcPrefix: ['TC-FILEIO-046'], fn: testSampleLinks },
  { name: 'testEncoding', tcPrefix: ['TC-FILEIO-030', 'TC-FILEIO-031', 'TC-FILEIO-032'], fn: testEncoding },
  { name: 'testFootnotes', tcPrefix: ['TC-MARKDOWN-027'], fn: testFootnotes },
  { name: 'testEmojiShortcodes', tcPrefix: ['TC-MARKDOWN-028'], fn: testEmojiShortcodes },
  { name: 'testFitWidthAlways', tcPrefix: ['TC-MARKDOWN-061', 'TC-MARKDOWN-062'], fn: testFitWidthAlways },
  { name: 'testPrintBrandLink', tcPrefix: ['TC-VISUAL-072'], fn: testPrintBrandLink },
  { name: 'testPageScale', tcPrefix: ['TC-VISUAL-069', 'TC-VISUAL-070', 'TC-VISUAL-071'], fn: testPageScale },
  { name: 'testPageLayoutConstant', tcPrefix: ['TC-VISUAL-073'], fn: testPageLayoutConstant, timeoutMs: 180000 },
  { name: 'testModeStateTransitions', tcPrefix: ['TC-VISUAL-075'], fn: testModeStateTransitions, timeoutMs: 120000 },
  { name: 'testPageFill', tcPrefix: ['TC-VISUAL-076'], fn: testPageFill },
  { name: 'testSlowImageRefit', tcPrefix: ['TC-VISUAL-077'], fn: testSlowImageRefit },
  { name: 'testPageTuck', tcPrefix: ['TC-VISUAL-078'], fn: testPageTuck, timeoutMs: 120000 },
  { name: 'testFormatter', tcPrefix: ['TC-FILEIO-033', 'TC-FILEIO-034', 'TC-FILEIO-035', 'TC-FILEIO-036', 'TC-FILEIO-037'], fn: testFormatter },
  ...MODE_SUITES,
  ...GATE_SUITES,
  { name: 'testFolder', tcPrefix: ['TC-FILEIO-019', 'TC-FILEIO-040', 'TC-FILEIO-041', 'TC-FILEIO-042', 'TC-FILEIO-043', 'TC-FILEIO-045', 'TC-FILEIO-047'], fn: testFolder },
  // 16 モード × 全図のスクリーンショット（TC-MERMAID-012）を撮るため、並列実行では CI で約 310 秒以上かかる。CI の揺らぎを見込んで既定より長くする
  { name: 'testDiagramRendering', tcPrefix: ['TC-MERMAID-010', 'TC-MERMAID-011', 'TC-MERMAID-012', 'TC-MERMAID-013', 'TC-MERMAID-014', 'TC-MERMAID-020', 'TC-MERMAID-021', 'TC-MERMAID-022', 'TC-MERMAID-032', 'TC-MERMAID-033', 'TC-MERMAID-040', 'TC-MERMAID-041', 'TC-MERMAID-042', 'TC-WORKSPACE-010', 'TC-WORKSPACE-011', 'TC-WORKSPACE-012'], fn: testDiagramRendering, timeoutMs: 1200000 },
  { name: 'testMarkdownTypography', tcPrefix: ['TC-MARKDOWN-010', 'TC-MARKDOWN-011', 'TC-MARKDOWN-012', 'TC-MARKDOWN-013', 'TC-MARKDOWN-014', 'TC-MARKDOWN-015', 'TC-MARKDOWN-016', 'TC-MARKDOWN-017', 'TC-MARKDOWN-018', 'TC-MARKDOWN-019', 'TC-MARKDOWN-020', 'TC-MARKDOWN-022', 'TC-MARKDOWN-023'], fn: testMarkdownTypography, timeoutMs: 150000 },
  { name: 'testLocalImages', tcPrefix: ['TC-MARKDOWN-030', 'TC-MARKDOWN-031', 'TC-MARKDOWN-032'], fn: testLocalImages },
  { name: 'testTree', tcPrefix: ['TC-MARKDOWN-024', 'TC-MARKDOWN-025', 'TC-MARKDOWN-026'], fn: testTree },
  { name: 'testMathRendering', tcPrefix: ['TC-MARKDOWN-040', 'TC-MARKDOWN-041', 'TC-MARKDOWN-042', 'TC-MARKDOWN-043', 'TC-MARKDOWN-045'], fn: testMathRendering },
  { name: 'testFrontMatter', tcPrefix: ['TC-MARKDOWN-050', 'TC-MARKDOWN-051', 'TC-MARKDOWN-052', 'TC-MARKDOWN-053', 'TC-MARKDOWN-054'], fn: testFrontMatter },
  { name: 'testEdgeStyle', tcPrefix: ['TC-MERMAID-060', 'TC-MERMAID-061', 'TC-MERMAID-062', 'TC-MERMAID-063', 'TC-MERMAID-065', 'TC-MERMAID-066'], fn: testEdgeStyle },
  { name: 'testGitGraphRendering', tcPrefix: ['TC-MERMAID-071'], fn: testGitGraphRendering },
  { name: 'testGitCommandGraphPlayer', tcPrefix: ['TC-MERMAID-073'], fn: testGitCommandGraphPlayer },
  { name: 'testMermaidManualLayout', tcPrefix: ['TC-MERMAID-075', 'TC-MERMAID-076', 'TC-MERMAID-077', 'TC-MERMAID-078'], fn: testMermaidManualLayout },
  { name: 'testDiagramScaleModes', tcPrefix: ['TC-MERMAID-044', 'TC-MERMAID-045'], fn: testDiagramScaleModes },
  { name: 'testVisualStageQuality', tcPrefix: ['TC-MERMAID-016', 'TC-MERMAID-017', 'TC-MERMAID-023', 'TC-MERMAID-024', 'TC-MERMAID-027', 'TC-MERMAID-028', 'TC-MERMAID-029', 'TC-MERMAID-030', 'TC-MERMAID-043', 'TC-MERMAID-049', 'TC-MERMAID-050', 'TC-MERMAID-051'], fn: testVisualStageQuality, timeoutMs: 360000 },
  { name: 'testVisualTemplates', tcPrefix: ['TC-VISUAL-010', 'TC-VISUAL-011', 'TC-VISUAL-012', 'TC-VISUAL-013', 'TC-VISUAL-014', 'TC-VISUAL-015', 'TC-VISUAL-016', 'TC-VISUAL-017', 'TC-VISUAL-018', 'TC-VISUAL-019', 'TC-VISUAL-020', 'TC-VISUAL-021', 'TC-VISUAL-022', 'TC-VISUAL-023'], fn: testVisualTemplates, timeoutMs: 360000 },
  { name: 'testVisualBaseline', tcPrefix: ['TC-VISUAL-026'], fn: testVisualBaseline, timeoutMs: 300000 },
  { name: 'testCoverAndTables', tcPrefix: ['TC-VISUAL-030', 'TC-VISUAL-031', 'TC-VISUAL-032', 'TC-VISUAL-033', 'TC-VISUAL-034', 'TC-VISUAL-036', 'TC-VISUAL-037', 'TC-VISUAL-038', 'TC-VISUAL-039', 'TC-VISUAL-040', 'TC-VISUAL-041', 'TC-VISUAL-042', 'TC-VISUAL-043', 'TC-VISUAL-045', 'TC-VISUAL-047'], fn: testCoverAndTables, timeoutMs: 150000 },
  { name: 'testVisualTones', tcPrefix: ['TC-VISUAL-024', 'TC-VISUAL-079'], fn: testVisualTones, timeoutMs: 240000 },
  { name: 'testVisualLayoutAndFonts', tcPrefix: ['TC-VISUAL-025', 'TC-VISUAL-044', 'TC-VISUAL-050', 'TC-WORKSPACE-036'], fn: testVisualLayoutAndFonts, timeoutMs: 150000 },
  { name: 'testSignalLight', tcPrefix: ['TC-STAGE-01', 'TC-STAGE-020', 'TC-STAGE-021'], fn: testSignalLight, serial: true, timeoutMs: 240000 },
  { name: 'testSignalLightDpr', tcPrefix: ['TC-STAGE-022'], fn: testSignalLightDpr },
  { name: 'testStageShow', tcPrefix: ['TC-STAGE-030', 'TC-STAGE-031', 'TC-STAGE-032', 'TC-STAGE-033', 'TC-STAGE-034', 'TC-STAGE-035', 'TC-STAGE-036', 'TC-STAGE-037', 'TC-STAGE-038', 'TC-STAGE-044', 'TC-STAGE-045'], fn: testStageShow, timeoutMs: 180000, serial: true },
  { name: 'testStageOverviewPointer', tcPrefix: ['TC-STAGE-039', 'TC-STAGE-040', 'TC-STAGE-041', 'TC-STAGE-042', 'TC-STAGE-043', 'TC-STAGE-046', 'TC-STAGE-047', 'TC-WORKSPACE-035'], fn: testStageOverviewPointer, timeoutMs: 180000 },
  // 誌面用途（スライド・縦スクロール・A4 冊子）とページ割り（FR-VISUAL-015, #438, #519）。同梱サンプル 6 本の全ページのゲラを撮るため、既定より長くする
  { name: 'testPageRatio', tcPrefix: ['TC-VISUAL-051', 'TC-VISUAL-052', 'TC-VISUAL-053', 'TC-VISUAL-054', 'TC-VISUAL-055', 'TC-VISUAL-056', 'TC-VISUAL-057', 'TC-VISUAL-058'], fn: testPageRatio, timeoutMs: 240000 },
  // A4 冊子（1段・2段）、5種の誌面用途メニュー・URL 同期、ステージ発表連動（#438, #519）
  { name: 'testPageRatioPortrait', tcPrefix: ['TC-VISUAL-059', 'TC-VISUAL-060', 'TC-VISUAL-061', 'TC-VISUAL-062', 'TC-VISUAL-063', 'TC-VISUAL-074'], fn: testPageRatioPortrait, timeoutMs: 180000 },
  { name: 'testCalloutsGlossaryPrint', tcPrefix: ['TC-MARKDOWN-021', 'TC-VISUAL-035', 'TC-VISUAL-064', 'TC-VISUAL-066', 'TC-VISUAL-067', 'TC-VISUAL-068'], fn: testCalloutsGlossaryPrint },
  { name: 'testEditFollow', tcPrefix: ['TC-WORKSPACE-013', 'TC-WORKSPACE-014', 'TC-WORKSPACE-015'], fn: testEditFollow },
  { name: 'testStyleBar', tcPrefix: ['TC-WORKSPACE-020', 'TC-WORKSPACE-021'], fn: testStyleBar },
  { name: 'testStyleDefaultAppearance', tcPrefix: ['TC-WORKSPACE-046'], fn: testStyleDefaultAppearance },
  { name: 'testSyntaxErrorCleanup', tcPrefix: ['TC-MERMAID-015'], fn: testSyntaxErrorCleanup },
  { name: 'testDiagramLongLabel', tcPrefix: ['TC-MERMAID-018'], fn: testDiagramLongLabel },
  { name: 'testNodeLabelWrap', tcPrefix: ['TC-MERMAID-031'], fn: testNodeLabelWrap },
  { name: 'testDiagramUserStyles', tcPrefix: ['TC-MERMAID-019', 'TC-MERMAID-026'], fn: testDiagramUserStyles },
  { name: 'testDiagramPanZoom', tcPrefix: ['TC-MERMAID-046', 'TC-MERMAID-047', 'TC-MERMAID-048'], fn: testDiagramPanZoom },
  { name: 'testStructurizr', tcPrefix: ['TC-STRUCTURIZR-01', 'TC-STRUCTURIZR-03'], fn: testStructurizr },
  { name: 'testPlantUml', tcPrefix: ['TC-PLANTUML-01'], fn: testPlantUml },
  { name: 'testDiff', tcPrefix: ['TC-DIFF-010', 'TC-DIFF-011', 'TC-DIFF-012', 'TC-DIFF-013', 'TC-DIFF-014', 'TC-DIFF-015', 'TC-DIFF-016'], fn: testDiff, timeoutMs: 150000 },
  // 時間を測るスイートと、アニメーションの終わりを決め打ちの時間で待つスイート（testStageShow、testMuseumWalk）は serial: true にし、
  // 並列の分が終わった後に 1 つずつ流す（他のスイートの負荷で値が乱れたり、アニメーションが待ち時間内に終わらなかったりしないようにする）
  { name: 'testStartupAndCache', tcPrefix: ['TC-PERFORMANCE-001', 'TC-PERFORMANCE-002', 'TC-PERFORMANCE-003', 'TC-PERFORMANCE-004', 'TC-PERFORMANCE-005', 'TC-PERFORMANCE-006', 'TC-PERFORMANCE-007'], fn: testStartupAndCache, serial: true },
  { name: 'testPerfBudget', tcPrefix: ['TC-PERFORMANCE-008'], fn: testPerfBudget, timeoutMs: 300000, serial: true },
  { name: 'testPerfOptimizations', tcPrefix: ['TC-PERFORMANCE-009', 'TC-PERFORMANCE-010', 'TC-PERFORMANCE-011', 'TC-PERFORMANCE-012', 'TC-PERFORMANCE-013', 'TC-PERFORMANCE-014', 'TC-PERFORMANCE-015', 'TC-PERFORMANCE-017', 'TC-PERFORMANCE-018'], fn: testPerfOptimizations, serial: true, timeoutMs: 180000 },
  { name: 'testResponsiveAndWebUi', tcPrefix: ['TC-WORKSPACE-016', 'TC-WORKSPACE-022', 'TC-WORKSPACE-023', 'TC-WORKSPACE-034'], fn: testResponsiveAndWebUi },
  { name: 'testInteractionDetails', tcPrefix: ['TC-WORKSPACE-024'], fn: testInteractionDetails },
  { name: 'testOffline', tcPrefix: ['TC-DELIVERY-01'], fn: testOffline },
  // VS Code 拡張版の Webview（FR-WORKSPACE-014, ARC-DELIVERY-014）。実機の確認は npm run test:vscode
  { name: 'testVscodeWebview', tcPrefix: ['TC-DELIVERY-027', 'TC-DELIVERY-028'], fn: testVscodeWebview },
  { name: 'testPdf2Md', tcPrefix: ['TC-PDF2MD-020', 'TC-PDF2MD-021', 'TC-PDF2MD-022'], fn: testPdf2Md, timeoutMs: 120000 }
];

function runWithTimeout(fn, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Suite timeout (${ms}ms): ${label}`)), ms);
    Promise.resolve(fn()).then(
      val => { clearTimeout(timer); resolve(val); },
      err => { clearTimeout(timer); reject(err); }
    );
  });
}

// 同時に流すスイートの数。E2E_WORKERS で指定する（1 なら従来どおり直列）。
// 既定は CPU の数から 1 を引いた数（上限 3、ソフトウェア描画の WebKit は上限 2）。1 つはブラウザの描画と Node の処理のために残す
const DEFAULT_MAX_WORKERS = 3;
function resolveWorkers() {
  const fromEnv = Number.parseInt(process.env.E2E_WORKERS || '', 10);
  if (Number.isInteger(fromEnv) && fromEnv >= 1) return fromEnv;
  const maxWorkers = isWebKit ? 2 : DEFAULT_MAX_WORKERS;
  return Math.max(1, Math.min(maxWorkers, os.cpus().length - 1));
}

// 1 つのスイートが例外・タイムアウトで止まっても、残りのスイートは実行する（失敗が後続のテストの結果を隠さないようにする）
function suiteTimeoutMs(suite) {
  const base = suite.timeoutMs || SUITE_TIMEOUT_MS;
  return isWebKit ? Math.round(base * 1.5) : base;
}

async function runSuite(suite, browser) {
  const startedAt = Date.now();
  const limitMs = suiteTimeoutMs(suite);
  await suiteContext.run(suite.name, async () => {
    try {
      await runWithTimeout(() => suite.fn(browser), limitMs, suite.name);
    } catch (e) {
      record(`RUNTIME ${suite.name}`, false, e.stack);
    }
  });
  // 上限（timeoutMs）を見直すための所要時間
  console.log(`SUITE ${suite.name} ${((Date.now() - startedAt) / 1000).toFixed(1)}s / ${(limitMs / 1000).toFixed(0)}s`);
}

// CI の test-webkit ジョブで回す主要スイート群（#395, ARC-DELIVERY-013）。
// Chromium 専用の page.pdf()・CDP マルチタッチ・ピクセル基準画像比較・CPU 時間予算計測・3D rAF 連続描画負荷スイートを除いた全機能領域を検証する
const WEBKIT_SUITE_NAMES = new Set([
  'testFileLoading',
  'testUrlLoading',
  'testAutoReload',
  'testWebAnalytics',
  'testI18n',
  'testLangPages',
  'testTitleAndDrop',
  'testUrlHistory',
  'testSampleLinks',
  'testEncoding',
  'testFootnotes',
  'testEmojiShortcodes',
  'testFitWidthAlways',
  'testPageScale',
  'testFormatter',
  'testPresentModeGateWeb',
  'testPresentModeGateStandalone',
  'testFolder',
  'testMarkdownTypography',
  'testLocalImages',
  'testTree',
  'testMathRendering',
  'testFrontMatter',
  'testEdgeStyle',
  'testGitGraphRendering',
  'testGitCommandGraphPlayer',
  'testDiagramScaleModes',
  'testVisualStageQuality',
  'testVisualTemplates',
  'testCoverAndTables',
  'testVisualTones',
  'testVisualLayoutAndFonts',
  'testSignalLight',
  'testSignalLightDpr',
  'testStageShow',
  'testStageOverviewPointer',
  'testEditFollow',
  'testStyleBar',
  'testStyleDefaultAppearance',
  'testSyntaxErrorCleanup',
  'testDiagramLongLabel',
  'testNodeLabelWrap',
  'testDiagramUserStyles',
  'testDiagramPanZoom',
  'testStructurizr',
  'testResponsiveAndWebUi',
  'testInteractionDetails',
  'testOffline',
  'testPdf2Md',
  'testDiff'
]);

(async () => {
  const webkitOnly = isWebKit && process.env.E2E_WEBKIT_SUITES_ONLY === '1';
  let activeFilters = CLI_OPTS.positional.map(s => s.toLowerCase());
  let filterModeLabel = CLI_OPTS.positional.join(', ');

  if (CLI_OPTS.affected) {
    const diffOut = execSync(`git diff --name-only "${CLI_OPTS.affected.base}" "${CLI_OPTS.affected.head}"`, {
      cwd: path.resolve(__dirname, '..'),
      encoding: 'utf8'
    });
    const changed = diffOut.split('\n').map(s => s.trim()).filter(Boolean);
    const resolved = resolveAffectedSuites(changed);
    console.log(`E2E affected selection: mode=${resolved.mode} (${resolved.reason})`);
    if (resolved.reason === 'no-code-files') {
      console.log('E2E: 影響対象のコード変更なし（スキップ）');
      process.exitCode = 0;
      return;
    }
    if (resolved.mode === 'partial' && resolved.suites.length > 0) {
      const affectedLower = resolved.suites.map(s => s.toLowerCase());
      activeFilters = Array.from(new Set([...activeFilters, ...affectedLower]));
      filterModeLabel = `--affected(${resolved.suites.join(', ')})`;
    }
  }

  if (CLI_OPTS.domains && CLI_OPTS.domains.length > 0) {
    const domainSuites = resolveSuitesByDomain(CLI_OPTS.domains).map(s => s.toLowerCase());
    if (domainSuites.length === 0) {
      console.error(`No test suite mapped for domain: ${CLI_OPTS.domains.join(', ')}`);
      process.exitCode = 1;
      return;
    }
    activeFilters = Array.from(new Set([...activeFilters, ...domainSuites]));
    filterModeLabel = filterModeLabel ? `${filterModeLabel} + --domain(${CLI_OPTS.domains.join(',')})` : `--domain(${CLI_OPTS.domains.join(',')})`;
  }

  const matched = activeFilters.length === 0
    ? SUITES
    : SUITES.filter(s => activeFilters.some(f =>
      s.name.toLowerCase().includes(f) ||
      s.tcPrefix.some(p => p.toLowerCase().includes(f) || f.startsWith(p.toLowerCase()))
    ));
  if (matched.length === 0) {
    console.error(`No test suite matched filter: ${filterModeLabel || process.argv.slice(2).join(', ')}`);
    process.exitCode = 1;
    return;
  }
  const selected = webkitOnly ? matched.filter(s => WEBKIT_SUITE_NAMES.has(s.name)) : matched;
  if (CLI_OPTS.listOnly) {
    for (const s of selected) {
      console.log(`${s.serial ? 'serial' : 'parallel'}\t${s.name}\t${s.tcPrefix.join(',')}`);
    }
    console.log(`Total (${E2E_BROWSER}${webkitOnly ? '/webkit-only' : ''}): ${selected.length}`);
    return;
  }
  if (selected.length === 0) {
    console.log(`E2E (${E2E_BROWSER}): 影響スイートはすべて Chromium 専用のためスキップします`);
    process.exitCode = 0;
    return;
  }
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const workers = resolveWorkers();
  const parallel = selected.filter(s => !s.serial);
  const serial = selected.filter(s => s.serial);
  console.log(`E2E (${E2E_BROWSER}): ${parallel.length} suites in parallel (workers=${workers}), then ${serial.length} serial suites`);
  const runStartedAt = Date.now();
  const browserType = isWebKit ? webkit : chromium;
  // 既存の日本語前提 E2E が英語環境（CI の ubuntu-latest 等）で揺れないよう、明示指定がないコンテキストの既定ロケールを ja-JP にそろえる。
  // また Linux の Headless WebKit はウィンドウマネージャを持たず、requestFullscreen() が通ると Esc キーが WebCore 側で消費されたまま
  // 全画面解除が完了しないため、E2E ハーネス側で全画面 API を無効化してアプリ側の非全画面経路（Esc keydown）を通す
  const disableHeadlessWebKitFullscreen = () => {
    Element.prototype.requestFullscreen = undefined;
    Element.prototype.webkitRequestFullscreen = undefined;
  };
  // E2E 実行中に GTM / GA4 へ実通信が飛ばないよう、全コンテキストで外部計測エンドポイントを遮断する（アプリ側許可リストと二段構え）
  const blockExternalAnalytics = async (ctx) => {
    await ctx.route(
      url => /(^|\.)(googletagmanager\.com|google-analytics\.com|analytics\.google\.com)$/.test(url.hostname),
      route => route.fulfill({ status: 204, body: '' })
    );
  };
  const launchConfiguredBrowser = async () => {
    const b = await browserType.launch();
    const origNewContext = b.newContext.bind(b);
    b.newContext = async (opts = {}) => {
      const ctx = await origNewContext({ locale: 'ja-JP', ...opts });
      await blockExternalAnalytics(ctx);
      if (isWebKit) await ctx.addInitScript(disableHeadlessWebKitFullscreen);
      return ctx;
    };
    const origNewPage = b.newPage.bind(b);
    b.newPage = async (opts = {}) => {
      const p = await origNewPage({ locale: 'ja-JP', ...opts });
      await blockExternalAnalytics(p.context());
      if (isWebKit) await p.context().addInitScript(disableHeadlessWebKitFullscreen);
      return p;
    };
    return b;
  };

  // 上限（timeoutMs）の長いスイートほど所要時間も長いため、先に始めて全体の終わりを早める。同じ上限の中では登録順を保つ
  const sortedParallel = parallel
    .map((suite, index) => ({ suite, index }))
    .sort((a, b) => (suiteTimeoutMs(b.suite) - suiteTimeoutMs(a.suite)) || (a.index - b.index))
    .map(item => item.suite);

  const suiteStats = [];
  const runSuiteTracked = async (suite, browser) => {
    const t0 = Date.now();
    await runSuite(suite, browser);
    const slice = results.filter(r => r.suite === suite.name);
    suiteStats.push({
      name: suite.name,
      durationSec: +((Date.now() - t0) / 1000).toFixed(1),
      limitSec: Math.round(suiteTimeoutMs(suite) / 1000),
      passed: slice.filter(r => r.ok).length,
      failed: slice.filter(r => !r.ok).length,
      serial: Boolean(suite.serial)
    });
  };

  if (isWebKit) {
    // Linux の Headless WebKit（WPE MiniBrowser）は単一ブラウザプロセス上で複数スイートを並走させると、
    // 大量スクリーンショットや片側コンテキスト終了時に残存ページの rAF / IPC がストールし、Cairo / JSC メモリも蓄積する。
    // そのため並列ワーカー数は保ったまま、1 スイートごとに独立したブラウザプロセスを起動・解放する
    const queue = sortedParallel.slice();
    const runIsolatedWebKitSuite = async suite => {
      const browser = await launchConfiguredBrowser();
      try {
        await runSuiteTracked(suite, browser);
      } finally {
        await browser.close().catch(() => {});
      }
    };
    await Promise.all(Array.from({ length: Math.min(workers, queue.length) }, async () => {
      while (queue.length > 0) await runIsolatedWebKitSuite(queue.shift());
    }));
    for (const suite of serial) {
      await runIsolatedWebKitSuite(suite);
    }
  } else {
    const browser = await launchConfiguredBrowser();
    try {
      const queue = sortedParallel.slice();
      await Promise.all(Array.from({ length: Math.min(workers, queue.length) }, async () => {
        while (queue.length > 0) await runSuiteTracked(queue.shift(), browser);
      }));
      for (const suite of serial) await runSuiteTracked(suite, browser);
    } finally {
      await browser.close();
    }
  }
  const totalSec = ((Date.now() - runStartedAt) / 1000).toFixed(1);
  console.log(`E2E total ${totalSec}s`);
  // 並列で流すと記録の順番が実行のたびに変わるため、スイートの登録順に並べ直して書き出す（差分を比べやすくする）
  const suiteOrder = new Map(selected.map((s, i) => [s.name, i]));
  results.sort((a, b) => (suiteOrder.get(a.suite) ?? Infinity) - (suiteOrder.get(b.suite) ?? Infinity));
  const failedItems = results.filter(r => !r.ok).map(r => ({ id: r.id, suite: r.suite || '-', detail: String(r.detail || '') }));
  for (const r of results) delete r.suite;
  const resultsPath = path.join(OUT_DIR, 'results.json');
  let mergedResults = results;
  if (activeFilters.length > 0 && fs.existsSync(resultsPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(resultsPath, 'utf8'));
      if (Array.isArray(prev)) {
        const updatedMap = new Map(results.map(r => [r.id, r]));
        mergedResults = prev.map(r => updatedMap.has(r.id) ? updatedMap.get(r.id) : r);
        const existingIds = new Set(prev.map(r => r.id));
        for (const r of results) {
          if (!existingIds.has(r.id)) mergedResults.push(r);
        }
      }
    } catch (_) {
      // 前回の結果が壊れていて読めないときは、今回の結果だけを書き出す
    }
  }
  fs.writeFileSync(resultsPath, JSON.stringify(mergedResults, null, 2));

  // Feature（ドメイン）別・設計技法区分別（要件ベース / 境界値 / 高負荷・性能）の客観メトリクスを集計する
  function inferSuiteDomain(suite) {
    const firstTc = (suite.tcPrefix && suite.tcPrefix[0]) || '';
    const m = firstTc.match(/^TC-([A-Z0-9]+)-/);
    if (m) return m[1];
    if (/PresentMode|MuseumWalk/i.test(suite.name)) return 'PRESENTMODE';
    return 'OTHER';
  }
  const BOUNDARY_SUITES = new Set([
    'testDiagramLongLabel', 'testNodeLabelWrap', 'testSyntaxErrorCleanup',
    'testPageRatio', 'testPageRatioPortrait', 'testPageScale', 'testPageLayoutConstant',
    'testPageFill', 'testPageTuck', 'testFitWidthAlways', 'testEncoding',
    'testSignalLightDpr', 'testDiagramScaleModes', 'testResponsiveAndWebUi', 'testSlowImageRefit'
  ]);
  const LOAD_SUITES = new Set([
    'testStartupAndCache', 'testPerfBudget', 'testPerfOptimizations'
  ]);
  function inferSuiteCategories(suite) {
    const cats = ['requirement'];
    if (BOUNDARY_SUITES.has(suite.name)) cats.push('boundary');
    if (LOAD_SUITES.has(suite.name)) cats.push('load');
    return cats;
  }

  const suiteMetaMap = new Map(selected.map(s => [s.name, {
    domain: inferSuiteDomain(s),
    categories: inferSuiteCategories(s)
  }]));
  const featureStatsMap = new Map();
  for (const s of suiteStats) {
    const meta = suiteMetaMap.get(s.name) || { domain: 'OTHER', categories: ['requirement'] };
    if (!featureStatsMap.has(meta.domain)) {
      featureStatsMap.set(meta.domain, {
        domain: meta.domain,
        suites: 0,
        requirementSuites: 0,
        boundarySuites: 0,
        loadSuites: 0,
        passed: 0,
        failed: 0,
        durationSec: 0
      });
    }
    const f = featureStatsMap.get(meta.domain);
    f.suites += 1;
    if (meta.categories.includes('requirement')) f.requirementSuites += 1;
    if (meta.categories.includes('boundary')) f.boundarySuites += 1;
    if (meta.categories.includes('load')) f.loadSuites += 1;
    f.passed += s.passed;
    f.failed += s.failed;
    f.durationSec = +(f.durationSec + s.durationSec).toFixed(1);
  }
  const featureRows = Array.from(featureStatsMap.values()).sort((a, b) => a.domain.localeCompare(b.domain));

  // レビュー容易性向上のため、レベル別集計・判定サマリー・Feature別観点内訳・失敗診断・遅いスイート上位を summary.md / metrics.json へ自動出力する
  const failed = failedItems.length;
  const passed = results.length - failed;
  const slowTop = [...suiteStats].sort((a, b) => b.durationSec - a.durationSec).slice(0, 10);
  const evaluation = evaluateE2eReport({
    passed,
    failed,
    byFeature: featureRows,
    suiteStats,
    flakyCount: 0
  });
  const metricsObj = {
    generatedAt: new Date().toISOString(),
    browser: E2E_BROWSER,
    filter: activeFilters.length ? filterModeLabel : 'all',
    suitesExecuted: selected.length,
    workers,
    totalSec: Number(totalSec),
    evaluation,
    passed,
    failed,
    byFeature: featureRows,
    slowTop
  };
  fs.writeFileSync(path.join(OUT_DIR, 'metrics.json'), JSON.stringify(metricsObj, null, 2) + '\n');

  const summaryLines = [
    `# E2E テストサマリー（${E2E_BROWSER}）`,
    '',
    `- 実行対象: ${activeFilters.length ? filterModeLabel : '全スイート'}（${selected.length} スイート / workers=${workers} / E2E_CAPTURE_SHOTS=${process.env.E2E_CAPTURE_SHOTS === '1' ? '1' : '0'}）`,
    `- 結果: 合格 ${passed} 件 / 不合格 ${failed} 件 / 所要時間 ${totalSec}s`,
    '',
    ...renderEvaluationMarkdown(evaluation),
    '## Feature（ドメイン）別テスト観点カバレッジ（客観指標）',
    '',
    '| Feature / ドメイン | スイート数 | 要件ベース | 境界値 | 高負荷・性能 | TC 合格/不合格 | 所要時間 |',
    '| :----------------- | ---------: | ---------: | -----: | -----------: | -------------: | -------: |'
  ];
  for (const f of featureRows) {
    summaryLines.push(`| \`${f.domain}\` | ${f.suites} | ${f.requirementSuites} | ${f.boundarySuites} | ${f.loadSuites} | ${f.passed}/${f.failed} | ${f.durationSec}s |`);
  }
  summaryLines.push('', '## 不合格診断', '');
  if (failedItems.length === 0) {
    summaryLines.push('不合格なし。');
  } else {
    summaryLines.push('| TC ID | スイート | 診断詳細 |', '| :---- | :------- | :------- |');
    for (const item of failedItems) {
      summaryLines.push(`| \`${item.id}\` | \`${item.suite}\` | ${item.detail.replace(/\r?\n/g, ' ').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').slice(0, 300)} |`);
    }
  }
  summaryLines.push('', '## 所要時間上位スイート（最大 10 件）', '', '| スイート | 実行時間 | 上限 | 区分 | 合格/不合格 |', '| :------- | :------- | :--- | :--- | :---------- |');
  for (const s of slowTop) {
    summaryLines.push(`| \`${s.name}\` | ${s.durationSec}s | ${s.limitSec}s | ${s.serial ? 'serial' : 'parallel'} | ${s.passed}/${s.failed} |`);
  }
  fs.writeFileSync(path.join(OUT_DIR, 'summary.md'), summaryLines.join('\n') + '\n');

  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exitCode = failed ? 1 : 0;
})();
