// Lucivo のブラウザ動作確認スクリプト（テスト仕様: doc/4.test_spec/）
// 使い方: node tests/e2e.cjs [スイート名またはTC-ID...]
// 出力: work/test/（結果 JSON と図の画像。git 管理外）
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const os = require('os');
const { OUT_DIR, SHOT_DIR, results, record, suiteContext } = require('./e2e/helpers.cjs');

const {
  testFileLoading,
  testUrlLoading,
  testTitleAndDrop,
  testLocalImages,
  testFolder,
  testSampleLinks,
  testEncoding,
  testAutoReload,
  testWebAnalytics
} = require('./e2e/file-loading.cjs');

const {
  testDiagramRendering,
  testEdgeStyle,
  testEditFollow,
  testSyntaxErrorCleanup,
  testDiagramLongLabel,
  testNodeLabelWrap,
  testDiagramUserStyles,
  testStyleBar,
  testDiagramPanZoom
} = require('./e2e/diagrams.cjs');
const { testStructurizr } = require('./e2e/structurizr.cjs');

const {
  testMarkdownTypography,
  testMathRendering,
  testFrontMatter,
  testTree,
  testFormatter,
  testFootnotes,
  testEmojiShortcodes
} = require('./e2e/markdown-math.cjs');

const {
  testVisualStageQuality,
  testVisualTemplates,
  testVisualBaseline,
  testCoverAndTables,
  testCalloutsGlossaryPrint,
  testDiagramScaleModes,
} = require('./e2e/visual-stage.cjs');

const {
  testSignalLight,
  testStageShow,
  testStageOverviewPointer
} = require('./e2e/stage-show.cjs');

const { testPageRatio } = require('./e2e/page-ratio.cjs');
const { testPageRatioPortrait } = require('./e2e/page-ratio-portrait.cjs');

const {
  testInteractionDetails,
  testStartupAndCache,
  testResponsiveAndWebUi,
  testOffline
} = require('./e2e/modes-and-ui.cjs');

const { testI18n, testLangPages } = require('./e2e/i18n.cjs');

const { testPerfBudget, testPerfOptimizations } = require('./e2e/perf-budget.cjs');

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
  { name: 'testFileLoading', tcPrefix: ['TC-FILE-001', 'TC-FILE-002', 'TC-FILE-003', 'TC-FILE-004', 'TC-FILE-005', 'TC-FILE-006', 'TC-FILE-007', 'TC-FILE-008', 'TC-FILE-011', 'TC-FILE-012', 'TC-FILE-013', 'TC-FILE-014', 'TC-FILE-015', 'TC-FILE-034'], fn: testFileLoading },
  { name: 'testUrlLoading', tcPrefix: ['TC-FILE-035', 'TC-FILE-041', 'TC-FILE-042', 'TC-FILE-043', 'TC-FILE-044', 'TC-FILE-045', 'TC-FILE-047', 'TC-FILE-050', 'TC-FILE-051', 'TC-FILE-052'], fn: testUrlLoading },
  { name: 'testAutoReload', tcPrefix: ['TC-FILE-046'], fn: testAutoReload },
  { name: 'testWebAnalytics', tcPrefix: ['TC-FILE-048'], fn: testWebAnalytics },
  { name: 'testI18n', tcPrefix: ['TC-I18N-001', 'TC-I18N-002', 'TC-I18N-003', 'TC-I18N-004'], fn: testI18n },
  // Web 版の言語別のページ（/ja/・/en/）と、ルート・?lang= の転送（FR-I18N-001, ARC-DELIVERY-009）
  { name: 'testLangPages', tcPrefix: ['TC-I18N-005', 'TC-I18N-006', 'TC-I18N-007', 'TC-I18N-008', 'TC-I18N-009'], fn: testLangPages },
  { name: 'testTitleAndDrop', tcPrefix: ['TC-FILE-017', 'TC-FILE-018', 'TC-FILE-019', 'TC-FILE-032', 'TC-FILE-033'], fn: testTitleAndDrop },
  { name: 'testSampleLinks', tcPrefix: ['TC-FILE-028'], fn: testSampleLinks },
  { name: 'testEncoding', tcPrefix: ['TC-FILE-029', 'TC-FILE-030', 'TC-FILE-031'], fn: testEncoding },
  { name: 'testFootnotes', tcPrefix: ['TC-MD-020'], fn: testFootnotes },
  { name: 'testEmojiShortcodes', tcPrefix: ['TC-MD-021'], fn: testEmojiShortcodes },
  { name: 'testFormatter', tcPrefix: ['TC-FILE-036', 'TC-FILE-037', 'TC-FILE-038', 'TC-FILE-039', 'TC-FILE-040'], fn: testFormatter },
  ...MODE_SUITES,
  ...GATE_SUITES,
  { name: 'testFolder', tcPrefix:['TC-FILE-021', 'TC-FILE-022', 'TC-FILE-023', 'TC-FILE-024', 'TC-FILE-025', 'TC-FILE-027', 'TC-FILE-049'], fn: testFolder },
  // 10 モード × 全図のスクリーンショット（TC-DIAG-005）を撮るため、直列でローカル約 90 秒、並列（workers=3）では約 210 秒かかる。CI の揺らぎを見込んで既定より長くする
  { name: 'testDiagramRendering', tcPrefix: ['TC-DIAG-'], fn: testDiagramRendering, timeoutMs: 360000 },
  { name: 'testMarkdownTypography', tcPrefix: ['TC-MD-001', 'TC-MD-002', 'TC-MD-003', 'TC-MD-004', 'TC-MD-005', 'TC-MD-006', 'TC-MD-007', 'TC-MD-008', 'TC-MD-009', 'TC-MD-010', 'TC-MD-011', 'TC-MD-022', 'TC-MD-023'], fn: testMarkdownTypography },
  { name: 'testLocalImages', tcPrefix: ['TC-MD-013', 'TC-MD-014', 'TC-MD-015'], fn: testLocalImages },
  { name: 'testTree', tcPrefix: ['TC-MD-017', 'TC-MD-018', 'TC-MD-019'], fn: testTree },
  { name: 'testMathRendering', tcPrefix: ['TC-MATH-'], fn: testMathRendering },
  { name: 'testFrontMatter', tcPrefix: ['TC-FM-'], fn: testFrontMatter },
  { name: 'testEdgeStyle', tcPrefix: ['TC-EDGE-'], fn: testEdgeStyle },
  { name: 'testDiagramScaleModes', tcPrefix: ['TC-DIAG-039', 'TC-DIAG-040'], fn: testDiagramScaleModes },
  { name: 'testVisualStageQuality', tcPrefix: ['TC-STAGE-', 'TC-DIAG-021', 'TC-DIAG-032', 'TC-DIAG-033', 'TC-DIAG-034', 'TC-DIAG-035', 'TC-DIAG-036', 'TC-DIAG-038'], fn: testVisualStageQuality },
  { name: 'testVisualTemplates', tcPrefix: ['TC-VTPL-001', 'TC-VTPL-002', 'TC-VTPL-003', 'TC-VTPL-004', 'TC-VTPL-005', 'TC-VTPL-006', 'TC-VTPL-007', 'TC-VTPL-008', 'TC-VTPL-009', 'TC-VTPL-010', 'TC-VTPL-011', 'TC-VTPL-012', 'TC-VTPL-013', 'TC-VTPL-014'], fn: testVisualTemplates, timeoutMs: 150000 },
  { name: 'testVisualBaseline', tcPrefix: ['TC-VTPL-041'], fn: testVisualBaseline, timeoutMs: 150000 },
  { name: 'testCoverAndTables', tcPrefix: ['TC-VTPL-015', 'TC-VTPL-016', 'TC-VTPL-018', 'TC-VTPL-019', 'TC-VTPL-020', 'TC-VTPL-024', 'TC-VTPL-025', 'TC-VTPL-026', 'TC-VTPL-027', 'TC-VTPL-030', 'TC-VTPL-031', 'TC-VTPL-032', 'TC-VTPL-033', 'TC-VTPL-034', 'TC-VTPL-035', 'TC-VTPL-036', 'TC-VTPL-038', 'TC-VTPL-039'], fn: testCoverAndTables, timeoutMs: 150000 },
  { name: 'testSignalLight', tcPrefix: ['TC-LIGHT-'], fn: testSignalLight, serial: true },
  { name: 'testStageShow', tcPrefix: ['TC-SHOW-001', 'TC-SHOW-002', 'TC-SHOW-003', 'TC-SHOW-004', 'TC-SHOW-005', 'TC-SHOW-006', 'TC-SHOW-007', 'TC-SHOW-026', 'TC-SHOW-027'], fn: testStageShow, timeoutMs: 180000 },
  { name: 'testStageOverviewPointer', tcPrefix: ['TC-SHOW-008', 'TC-SHOW-009', 'TC-SHOW-010', 'TC-SHOW-011', 'TC-SHOW-012', 'TC-SHOW-013', 'TC-SHOW-014', 'TC-SHOW-025', 'TC-SHOW-028', 'TC-SHOW-029'], fn: testStageOverviewPointer },
  // 版面の比率とページ割り（FR-VISUAL-015, #438）。同梱サンプル 6 本の全ページのゲラを撮るため、既定より長くする
  { name: 'testPageRatio', tcPrefix: ['TC-VTPL-042', 'TC-VTPL-043', 'TC-VTPL-044', 'TC-VTPL-045', 'TC-VTPL-046', 'TC-VTPL-047', 'TC-VTPL-048', 'TC-VTPL-049'], fn: testPageRatio, timeoutMs: 240000 },
  // 縦 10:16 の版面と、比率の選び方（#438 の 7c）
  { name: 'testPageRatioPortrait', tcPrefix: ['TC-VTPL-050', 'TC-VTPL-051', 'TC-VTPL-052', 'TC-VTPL-053', 'TC-VTPL-054'], fn: testPageRatioPortrait, timeoutMs: 180000 },
  { name: 'testCalloutsGlossaryPrint', tcPrefix: ['TC-MD-012', 'TC-VTPL-021', 'TC-VTPL-022', 'TC-VTPL-028', 'TC-VTPL-029', 'TC-VTPL-037'], fn: testCalloutsGlossaryPrint },
  { name: 'testEditFollow', tcPrefix: ['TC-DIAG-022', 'TC-DIAG-023'], fn: testEditFollow },
  { name: 'testStyleBar', tcPrefix: ['TC-DIAG-024'], fn: testStyleBar },
  { name: 'testSyntaxErrorCleanup', tcPrefix: ['TC-DIAG-025'], fn: testSyntaxErrorCleanup },
  { name: 'testDiagramLongLabel', tcPrefix: ['TC-DIAG-029'], fn: testDiagramLongLabel },
  { name: 'testNodeLabelWrap', tcPrefix: ['TC-DIAG-037'], fn: testNodeLabelWrap },
  { name: 'testDiagramUserStyles', tcPrefix: ['TC-DIAG-030'], fn: testDiagramUserStyles },
  { name: 'testDiagramPanZoom', tcPrefix: ['TC-DIAG-026', 'TC-DIAG-027', 'TC-DIAG-028'], fn: testDiagramPanZoom },
  { name: 'testStructurizr', tcPrefix: ['TC-DIAG-043', 'TC-DIAG-044', 'TC-DIAG-045', 'TC-DIAG-046', 'TC-DIAG-047'], fn: testStructurizr },
  // 時間を測るスイートと、アニメーションの終わりを決め打ちの時間で待つスイート（testStageShow、testMuseumWalk）は serial: true にし、
  // 並列の分が終わった後に 1 つずつ流す（他のスイートの負荷で値が乱れたり、アニメーションが待ち時間内に終わらなかったりしないようにする）
  { name: 'testStartupAndCache', tcPrefix: ['TC-CACHE-', 'TC-PERF-001', 'TC-PERF-002', 'TC-PERF-003', 'TC-PERF-004', 'TC-PERF-005', 'TC-PERF-006', 'TC-PERF-007'], fn: testStartupAndCache, serial: true },
  { name: 'testPerfBudget', tcPrefix: ['TC-PERF-008'], fn: testPerfBudget, timeoutMs: 120000, serial: true },
  { name: 'testPerfOptimizations', tcPrefix: ['TC-PERF-009', 'TC-PERF-010', 'TC-PERF-011', 'TC-PERF-012', 'TC-PERF-013', 'TC-PERF-014', 'TC-PERF-015', 'TC-PERF-017'], fn: testPerfOptimizations, serial: true },
  { name: 'testResponsiveAndWebUi', tcPrefix: ['TC-UI-001', 'TC-UI-002', 'TC-UI-003', 'TC-UI-004'], fn: testResponsiveAndWebUi },
  { name: 'testInteractionDetails', tcPrefix: ['TC-UI-005'], fn: testInteractionDetails },
  { name: 'testOffline', tcPrefix: ['TC-OFF-'], fn: testOffline }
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
// 既定は CPU の数から 1 を引いた数（上限 3）。1 つはブラウザの描画と Node の処理のために残す
const DEFAULT_MAX_WORKERS = 3;
function resolveWorkers() {
  const fromEnv = Number.parseInt(process.env.E2E_WORKERS || '', 10);
  if (Number.isInteger(fromEnv) && fromEnv >= 1) return fromEnv;
  return Math.max(1, Math.min(DEFAULT_MAX_WORKERS, os.cpus().length - 1));
}

// 1 つのスイートが例外・タイムアウトで止まっても、残りのスイートは実行する（失敗が後続のテストの結果を隠さないようにする）
async function runSuite(suite, browser) {
  const startedAt = Date.now();
  await suiteContext.run(suite.name, async () => {
    try {
      await runWithTimeout(() => suite.fn(browser), suite.timeoutMs || SUITE_TIMEOUT_MS, suite.name);
    } catch (e) {
      record(`RUNTIME ${suite.name}`, false, e.stack);
    }
  });
  // 上限（timeoutMs）を見直すための所要時間
  console.log(`SUITE ${suite.name} ${((Date.now() - startedAt) / 1000).toFixed(1)}s / ${((suite.timeoutMs || SUITE_TIMEOUT_MS) / 1000).toFixed(0)}s`);
}

(async () => {
  const filters = process.argv.slice(2).map(s => s.toLowerCase());
  const selected = filters.length === 0
    ? SUITES
    : SUITES.filter(s => filters.some(f =>
      s.name.toLowerCase().includes(f) ||
      s.tcPrefix.some(p => p.toLowerCase().includes(f) || f.startsWith(p.toLowerCase()))
    ));
  if (selected.length === 0) {
    console.error(`No test suite matched filter: ${process.argv.slice(2).join(', ')}`);
    process.exitCode = 1;
    return;
  }
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const workers = resolveWorkers();
  const parallel = selected.filter(s => !s.serial);
  const serial = selected.filter(s => s.serial);
  console.log(`E2E: ${parallel.length} suites in parallel (workers=${workers}), then ${serial.length} serial suites`);
  const runStartedAt = Date.now();
  const browser = await chromium.launch();
  // 既存の日本語前提 E2E が英語環境（CI の ubuntu-latest 等）で揺れないよう、明示指定がないコンテキストの既定ロケールを ja-JP にそろえる
  const origNewContext = browser.newContext.bind(browser);
  browser.newContext = (opts = {}) => origNewContext({ locale: 'ja-JP', ...opts });
  const origNewPage = browser.newPage.bind(browser);
  browser.newPage = (opts = {}) => origNewPage({ locale: 'ja-JP', ...opts });
  try {
    // 上限（timeoutMs）の長いスイートほど所要時間も長いため、先に始めて全体の終わりを早める。同じ上限の中では登録順を保つ
    const queue = parallel
      .map((suite, index) => ({ suite, index }))
      .sort((a, b) => ((b.suite.timeoutMs || SUITE_TIMEOUT_MS) - (a.suite.timeoutMs || SUITE_TIMEOUT_MS)) || (a.index - b.index))
      .map(item => item.suite);
    await Promise.all(Array.from({ length: Math.min(workers, queue.length) }, async () => {
      while (queue.length > 0) await runSuite(queue.shift(), browser);
    }));
    for (const suite of serial) await runSuite(suite, browser);
  } finally {
    await browser.close();
  }
  console.log(`E2E total ${((Date.now() - runStartedAt) / 1000).toFixed(1)}s`);
  // 並列で流すと記録の順番が実行のたびに変わるため、スイートの登録順に並べ直して書き出す（差分を比べやすくする）
  const suiteOrder = new Map(selected.map((s, i) => [s.name, i]));
  results.sort((a, b) => (suiteOrder.get(a.suite) ?? Infinity) - (suiteOrder.get(b.suite) ?? Infinity));
  for (const r of results) delete r.suite;
  const resultsPath = path.join(OUT_DIR, 'results.json');
  let mergedResults = results;
  if (filters.length > 0 && fs.existsSync(resultsPath)) {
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
  const failed = results.filter(r => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exitCode = failed ? 1 : 0;
})();
