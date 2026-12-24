/**
 * tools/test-impact-map.cjs
 *
 * プロダクト領域（src/ts・src/css・tools）と各テストレベル（L0/L1/L2 単体テスト、L3 E2E スイート）
 * の対応関係を管理する単一正本（Single Source of Truth）。
 *
 * - tools/resolve-affected-suites.cjs が変更影響の自動算出に参照する
 * - tools/check-test-map.cjs が doc/2.ARCHITECTURE.md 3.5・tests/e2e.cjs・tests/*.test.cjs との整合を検証する
 */
'use strict';

const GATE_SUITES = ['testPresentModeGateWeb', 'testPresentModeGateStandalone'];

// 変更しても E2E を走らせないファイル（ドキュメント・単体テスト・配布物非依存ツール）。
// tools/check-ci-changes.cjs もこの一覧を共有する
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

// 変更時に全 E2E スイート実行（mode: 'all'）へ倒す共通基盤・安全対象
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

/**
 * Node 単体・結合テスト（tests/*.test.cjs）の正本登録表。
 * tests/*.test.cjs を追加・削除したらここを更新し、doc/2.ARCHITECTURE.md 3.5・doc/4.test_spec/README.md にも反映する。
 */
const UNIT_TEST_ENTRIES = [
  { file: 'tests/document-model.test.cjs', domain: 'MARKDOWN', level: 'L1+L2', target: 'src/ts/markdown/document-model.ts' },
  { file: 'tests/structurizr-core.test.cjs', domain: 'STRUCTURIZR', level: 'L1+L2', target: 'src/ts/diagram/structurizr/*' },
  { file: 'tests/plantuml-core.test.cjs', domain: 'PLANTUML', level: 'L1+L2', target: 'src/ts/diagram/plantuml/*' },
  { file: 'tests/gitgraph-core.test.cjs', domain: 'MERMAID', level: 'L1+L2', target: 'src/ts/diagram/gitgraph/*' },
  { file: 'tests/gitgraph-command.test.cjs', domain: 'MERMAID', level: 'L1+L2', target: 'src/ts/diagram/gitgraph/command-parser.ts' },
  { file: 'tests/mermaid-layout.test.cjs', domain: 'MERMAID', level: 'L1', target: 'src/ts/diagram/{core,layout-core}/*' },
  { file: 'tests/align-tables.test.cjs', domain: 'TOOLS', level: 'L1', target: 'agents-support-tools/md-table-align/align-tables.cjs' },
  { file: 'tests/analytics.test.cjs', domain: 'WORKSPACE', level: 'L0+L1', target: 'src/ts/ui/analytics.ts' },
  { file: 'tests/resolve-affected-suites.test.cjs', domain: 'TOOLS', level: 'L1', target: 'tools/resolve-affected-suites.cjs, tools/test-impact-map.cjs' },
  { file: 'tests/build-color-tone-tables.test.cjs', domain: 'DELIVERY', level: 'L1', target: 'tools/build-color-tone-tables.cjs' },
  { file: 'tests/url-loader.test.cjs', domain: 'FILEIO', level: 'L1', target: 'src/ts/ui/url-loader.ts' },
  { file: 'tests/build-html-pages.test.cjs', domain: 'I18N', level: 'L0+L1', target: 'tools/build-html-pages.cjs' },
  { file: 'tests/check-ci-changes.test.cjs', domain: 'TOOLS', level: 'L1', target: 'tools/check-ci-changes.cjs' },
  { file: 'tests/check-doc-quality.test.cjs', domain: 'DELIVERY', level: 'L1', target: 'tools/check-doc-quality.cjs' },
  { file: 'tests/check-traceability.test.cjs', domain: 'DELIVERY', level: 'L1', target: 'tools/check-traceability.cjs, tools/doc-id-refs.cjs' },
  { file: 'tests/check-test-map.test.cjs', domain: 'TOOLS', level: 'L1', target: 'tools/check-test-map.cjs, tools/test-impact-map.cjs' },
  { file: 'tests/third-party-licenses.test.cjs', domain: 'DELIVERY', level: 'L0', target: 'public/THIRD_PARTY_LICENSES.txt' },
  { file: 'tests/i18n.test.cjs', domain: 'I18N', level: 'L1', target: 'src/ts/i18n/*' },
  { file: 'tests/stage-host.test.cjs', domain: 'STAGE', level: 'L0+L2', target: 'src/ts/stage/*, src/ts/ui/stage-host.ts' },
  { file: 'tests/editor-features.test.cjs', domain: 'WORKSPACE', level: 'L1', target: 'src/ts/ui/{editor-highlight,editor-color-picker}.ts' },
  { file: 'tests/vscode-extension.test.cjs', domain: 'DELIVERY', level: 'L0+L2', target: 'vscode-extension/src/*.cjs, tools/build-vscode-extension.cjs' },
  { file: 'tests/style-pack-cache.test.cjs', domain: 'DELIVERY', level: 'L2', target: 'vscode-extension/src/style-pack-cache.cjs' },
  { file: 'tests/release-tools.test.cjs', domain: 'DELIVERY', level: 'L1+L2', target: 'tools/version.cjs, tools/release-body.cjs, src/ts/ui/update-check.ts' },
  { file: 'tests/pdf2md-core.test.cjs', domain: 'PDF2MD', level: 'L1+L2', target: 'src/ts/pdf2md/*' },
  { file: 'tests/text-decode-and-formatter.test.cjs', domain: 'FILEIO', level: 'L1+L2', target: 'src/ts/utils/text-decode.ts, src/ts/formatter/*' },
  { file: 'tests/markdown-extensions.test.cjs', domain: 'MARKDOWN', level: 'L0+L1+L2', target: 'src/ts/markdown/{front-matter,tree,footnotes,syntax-highlight,local-images}.ts' },
  { file: 'tests/plot-core.test.cjs', domain: 'VISUAL', level: 'L1', target: 'src/ts/math/plot-{parser,renderer}.ts' },
  { file: 'tests/themes-and-cache.test.cjs', domain: 'WORKSPACE', level: 'L1', target: 'src/ts/utils/color.ts, src/ts/ui/{themes,library-loader,keymap}.ts' },
  { file: 'tests/folder-logic.test.cjs', domain: 'FILEIO', level: 'L1', target: 'src/ts/ui/{folder-store,folder-search}.ts' },
  { file: 'tests/museum-walk-core.test.cjs', domain: 'PRESENTMODE', level: 'L1', target: 'src/ts/ui/museum-light-setting.ts, src/ts/modes/museum-walk/{layout,camera}.ts' }
];

/**
 * 変更影響ルール（モジュール/CSS パス → L1/L2 単体テスト + L3 E2E スイート）。
 * helpers は resolve-affected-suites.cjs から getAllModeSuites / getModeSuitesById を注入する。
 */
function createDirectSuiteMap({ getAllModeSuites, getModeSuitesById }) {
  return [
    {
      id: 'present-modes-host',
      domain: 'PRESENTMODE',
      match: /^src\/ts\/ui\/present-modes\.ts$|^src\/ts\/modes\/modes\.json$|^tests\/e2e\/present-modes\.cjs$/,
      unitTests: [],
      suites: () => [...getAllModeSuites(), ...GATE_SUITES]
    },
    {
      id: 'museum-light-setting',
      domain: 'PRESENTMODE',
      match: /^src\/ts\/ui\/museum-light-setting\.ts$/,
      unitTests: ['tests/museum-walk-core.test.cjs'],
      suites: () => [...getModeSuitesById('museum-walk'), ...GATE_SUITES]
    },
    {
      id: 'stage-core',
      domain: 'STAGE',
      match: /^src\/ts\/stage\/|^src\/ts\/ui\/stage-host\.ts$|^src\/css\/visual-stage\.css$/,
      unitTests: ['tests/stage-host.test.cjs'],
      suites: () => [...STAGE_SUITES]
    },
    {
      id: 'formatter',
      domain: 'FILEIO',
      match: /^src\/ts\/formatter\//,
      unitTests: ['tests/text-decode-and-formatter.test.cjs', 'tests/third-party-licenses.test.cjs'],
      suites: () => ['testFormatter', 'testFileLoading', 'testUrlLoading']
    },
    {
      id: 'pdf2md',
      domain: 'PDF2MD',
      match: /^src\/ts\/pdf2md\//,
      unitTests: ['tests/pdf2md-core.test.cjs', 'tests/vscode-extension.test.cjs'],
      suites: () => ['testPdf2Md']
    },
    {
      id: 'emoji',
      domain: 'MARKDOWN',
      match: /^src\/ts\/emoji\/|^src\/ts\/markdown\/emoji\.ts$/,
      unitTests: [],
      suites: () => ['testEmojiShortcodes']
    },
    {
      id: 'math-and-plot',
      domain: 'VISUAL',
      match: /^src\/ts\/math\/|^src\/ts\/markdown\/math-and-headings\.ts$/,
      unitTests: ['tests/plot-core.test.cjs'],
      suites: () => ['testMathRendering', 'testCoverAndTables']
    },
    {
      id: 'footnotes',
      domain: 'MARKDOWN',
      match: /^src\/ts\/markdown\/footnotes\.ts$/,
      unitTests: ['tests/markdown-extensions.test.cjs'],
      suites: () => ['testFootnotes', 'testPerfOptimizations']
    },
    {
      id: 'front-matter',
      domain: 'MARKDOWN',
      match: /^src\/ts\/markdown\/front-matter\.ts$/,
      unitTests: ['tests/markdown-extensions.test.cjs'],
      suites: () => ['testFrontMatter', 'testCoverAndTables']
    },
    {
      id: 'tree',
      domain: 'MARKDOWN',
      match: /^src\/ts\/markdown\/tree\.ts$/,
      unitTests: ['tests/markdown-extensions.test.cjs', 'tests/document-model.test.cjs'],
      suites: () => ['testTree']
    },
    {
      id: 'local-images-jxl',
      domain: 'MARKDOWN',
      match: /^src\/ts\/markdown\/local-images\.ts$|^src\/ts\/jxl\//,
      unitTests: ['tests/markdown-extensions.test.cjs', 'tests/vscode-extension.test.cjs'],
      suites: () => ['testLocalImages', 'testFolder', 'testSampleLinks', 'testVscodeWebview']
    },
    {
      id: 'markdown-blocks',
      domain: 'MARKDOWN',
      match: /^src\/ts\/markdown\/(?:syntax-highlight|block-renderers|callouts)\.ts$/,
      unitTests: ['tests/markdown-extensions.test.cjs'],
      suites: () => ['testMarkdownTypography', 'testCoverAndTables', 'testCalloutsGlossaryPrint', 'testPerfOptimizations']
    },
    {
      id: 'document-model',
      domain: 'MARKDOWN',
      match: /^src\/ts\/markdown\/document-model\.ts$/,
      unitTests: ['tests/document-model.test.cjs'],
      suites: () => ['testMarkdownTypography', 'testEditFollow', 'testStartupAndCache', 'testPerfBudget', 'testPerfOptimizations']
    },
    {
      id: 'folder-browser-search',
      domain: 'FILEIO',
      match: /^src\/ts\/ui\/(?:folder-search|folder-browser|folder-store)\.ts$/,
      unitTests: ['tests/folder-logic.test.cjs'],
      suites: () => ['testFolder', 'testSampleLinks', 'testUrlLoading']
    },
    {
      id: 'file-menu-session',
      domain: 'FILEIO',
      match: /^src\/ts\/ui\/(?:file-menu|document-session)\.ts$/,
      unitTests: ['tests/text-decode-and-formatter.test.cjs'],
      suites: () => ['testFileLoading', 'testTitleAndDrop', 'testEncoding', 'testAutoReload', 'testFolder', 'testSampleLinks', 'testUrlLoading', 'testUrlHistory', 'testFormatter', 'testVscodeWebview']
    },
    {
      id: 'text-decode',
      domain: 'FILEIO',
      match: /^src\/ts\/utils\/text-decode\.ts$/,
      unitTests: ['tests/text-decode-and-formatter.test.cjs'],
      suites: () => ['testEncoding', 'testFileLoading', 'testFolder']
    },
    {
      id: 'file-watch',
      domain: 'FILEIO',
      match: /^src\/ts\/ui\/file-watch\.ts$/,
      unitTests: [],
      suites: () => ['testAutoReload']
    },
    {
      id: 'analytics',
      domain: 'WORKSPACE',
      match: /^src\/ts\/ui\/analytics\.ts$/,
      unitTests: ['tests/analytics.test.cjs'],
      suites: () => ['testWebAnalytics']
    },
    {
      id: 'url-loader',
      domain: 'FILEIO',
      match: /^src\/ts\/ui\/url-loader\.ts$/,
      unitTests: ['tests/url-loader.test.cjs'],
      suites: () => ['testUrlLoading', 'testUrlHistory', 'testCoverAndTables', 'testVisualLayoutAndFonts']
    },
    {
      id: 'editor-follow',
      domain: 'WORKSPACE',
      match: /^src\/ts\/ui\/editor-follow\.ts$/,
      unitTests: [],
      suites: () => ['testEditFollow', 'testStartupAndCache', 'testPerfOptimizations']
    },
    {
      id: 'editor-highlight-color',
      domain: 'WORKSPACE',
      match: /^src\/ts\/ui\/(?:editor-highlight|editor-color-picker)\.ts$/,
      unitTests: ['tests/editor-features.test.cjs'],
      suites: () => ['testEditorHighlightAndColorPicker']
    },
    {
      id: 'keymap',
      domain: 'WORKSPACE',
      match: /^src\/ts\/ui\/keymap\.ts$/,
      unitTests: ['tests/themes-and-cache.test.cjs'],
      suites: () => ['testVisualLayoutAndFonts', 'testInteractionDetails', 'testStyleBar', 'testEditFollow']
    },
    {
      id: 'library-loader-cache',
      domain: 'WORKSPACE',
      match: /^src\/ts\/ui\/(?:library-loader|empty-guide|sample-source|asset-url|update-check|toast)\.ts$/,
      unitTests: ['tests/themes-and-cache.test.cjs', 'tests/release-tools.test.cjs'],
      suites: () => ['testStartupAndCache', 'testOffline', 'testFileLoading', 'testUrlLoading', 'testSampleLinks', 'testI18n']
    },
    {
      id: 'vscode-bridge',
      domain: 'DELIVERY',
      match: /^src\/ts\/ui\/vscode-bridge\.ts$|^src\/css\/channel-vscode\.css$|^vscode-extension\/src\//,
      unitTests: ['tests/vscode-extension.test.cjs', 'tests/style-pack-cache.test.cjs'],
      suites: () => ['testVscodeWebview']
    },
    {
      id: 'display-settings',
      domain: 'WORKSPACE',
      match: /^src\/ts\/ui\/display-settings\.ts$/,
      unitTests: [],
      suites: () => ['testFrontMatter', 'testSignalLight', 'testVisualTemplates', 'testCoverAndTables']
    },
    {
      id: 'split-term-links',
      domain: 'MERMAID',
      match: /^src\/ts\/ui\/split-term-links\.ts$/,
      unitTests: [],
      suites: () => ['testVisualLayoutAndFonts']
    },
    {
      id: 'view-controls-themes',
      domain: 'WORKSPACE',
      match: /^src\/ts\/ui\/(?:view-controls|themes|style-packs)\.ts$/,
      unitTests: ['tests/analytics.test.cjs', 'tests/build-color-tone-tables.test.cjs'],
      suites: () => ['testStyleBar', 'testStyleDefaultAppearance', 'testResponsiveAndWebUi', 'testInteractionDetails', ...VISUAL_CORE_SUITES, ...PAGE_LAYOUT_SUITES, ...MERMAID_RENDER_SUITES]
    },
    {
      id: 'style-fonts',
      domain: 'VISUAL',
      match: /^src\/ts\/ui\/style-fonts\.ts$/,
      unitTests: [],
      suites: () => ['testVisualLayoutAndFonts', 'testVisualBaseline', 'testOffline']
    },
    {
      id: 'page-fit',
      domain: 'VISUAL',
      match: /^src\/ts\/ui\/page-fit\.ts$|^src\/css\/visual-page\.css$/,
      unitTests: [],
      suites: () => [...PAGE_LAYOUT_SUITES, 'testVisualLayoutAndFonts', 'testCalloutsGlossaryPrint', 'testStageShow']
    },
    {
      id: 'structurizr',
      domain: 'STRUCTURIZR',
      match: /^src\/ts\/diagram\/structurizr\//,
      unitTests: ['tests/structurizr-core.test.cjs'],
      suites: () => ['testStructurizr']
    },
    {
      id: 'plantuml',
      domain: 'PLANTUML',
      match: /^src\/ts\/diagram\/plantuml\//,
      unitTests: ['tests/plantuml-core.test.cjs'],
      suites: () => ['testPlantUml']
    },
    {
      id: 'gitgraph',
      domain: 'MERMAID',
      match: /^src\/ts\/diagram\/gitgraph\//,
      unitTests: ['tests/gitgraph-core.test.cjs', 'tests/gitgraph-command.test.cjs'],
      suites: () => ['testGitGraphRendering', 'testGitCommandGraphPlayer']
    },
    {
      id: 'diagram-layout-core',
      domain: 'MERMAID',
      match: /^src\/ts\/diagram\/(?:layout-core|mermaid)\//,
      unitTests: ['tests/mermaid-layout.test.cjs', 'tests/plantuml-core.test.cjs'],
      suites: () => ['testMermaidManualLayout', 'testPlantUml']
    },
    {
      id: 'diagram-core-registry',
      domain: 'MERMAID',
      match: /^src\/ts\/diagram\/core\//,
      unitTests: ['tests/mermaid-layout.test.cjs', 'tests/document-model.test.cjs'],
      suites: () => [...MERMAID_RENDER_SUITES, 'testStructurizr', 'testPlantUml', 'testGitGraphRendering', 'testGitCommandGraphPlayer']
    },
    {
      id: 'mermaid-rendering',
      domain: 'MERMAID',
      match: /^src\/ts\/diagram\/(?:mermaid-config|scope|scale-mode|pan-zoom|svg-.*)\.ts$|^src\/ts\/diagram\/styles\//,
      unitTests: [],
      suites: () => [...MERMAID_RENDER_SUITES]
    },
    {
      id: 'diagrams-css',
      domain: 'MERMAID',
      match: /^src\/css\/diagrams\.css$/,
      unitTests: [],
      suites: () => [...MERMAID_RENDER_SUITES, 'testStructurizr', 'testPlantUml', 'testGitGraphRendering', 'testGitCommandGraphPlayer']
    },
    {
      id: 'visual-stage-css',
      domain: 'VISUAL',
      match: /^src\/ts\/ui\/(?:visual-stage|slab-export)\.ts$|^src\/css\/visual-(?:base|templates|themes|widgets)\.css$|^src\/css\/visual-styles\/|^src\/css\/print\.css$/,
      unitTests: [],
      suites: () => [...VISUAL_CORE_SUITES, ...PAGE_LAYOUT_SUITES]
    },
    {
      id: 'shell-components-css',
      domain: 'WORKSPACE',
      match: /^src\/css\/(?:shell|components)\.css$/,
      unitTests: [],
      suites: () => ['testResponsiveAndWebUi', 'testInteractionDetails', 'testStyleBar', 'testFileLoading', 'testFolder', 'testPdf2Md', 'testI18n']
    },
    {
      id: 'typography-css',
      domain: 'MARKDOWN',
      match: /^src\/css\/typography\.css$/,
      unitTests: [],
      suites: () => ['testMarkdownTypography', 'testMathRendering', 'testFrontMatter', 'testTree', 'testFootnotes', 'testCalloutsGlossaryPrint']
    },
    {
      id: 'i18n',
      domain: 'I18N',
      match: /^src\/ts\/i18n\//,
      unitTests: ['tests/i18n.test.cjs'],
      suites: () => ['testI18n', 'testLangPages', 'testResponsiveAndWebUi']
    }
  ];
}

module.exports = {
  GATE_SUITES,
  DOC_PATTERNS,
  FORCE_ALL_EXACT,
  FORCE_ALL_PATTERNS,
  MERMAID_RENDER_SUITES,
  PAGE_LAYOUT_SUITES,
  VISUAL_CORE_SUITES,
  STAGE_SUITES,
  UNIT_TEST_ENTRIES,
  createDirectSuiteMap
};
