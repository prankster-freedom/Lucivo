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

// 純粋ドキュメント（L0 Static のみ実行し、L1/L2/L3 をスキップしてよいファイル）
const PURE_DOC_PATTERNS = [
  /^doc\//,
  /^\.claude\//,
  /^\.agent\//,
  /^\.github\/(?!workflows\/)/,
  /^[^/]+\.md$/
];

// E2E（L3）のみスキップし、L0〜L2（単体・結合）は実行するファイル（単体テスト・配布物非依存ツール）
const E2E_SKIP_ONLY_PATTERNS = [
  /^tests\/[^/]+\.test\.cjs$/,
  /^tests\/helpers\//,
  /^tests\/run-unit\.cjs$/,
  /^tools\/build-color-tone-tables\.cjs$/,
  /^tools\/check-(?:control-chars|doc-quality|traceability|test-map|modes|tones|scheduled-gate|architecture-health|safe-division)\.cjs$/,
  /^tools\/quality-patrol-brief\.cjs$/,
  /^tools\/doc-id-refs\.cjs$/,
  /^tools\/(?:version|release-body)\.cjs$/,
  /^agents-support-tools\//
];

// 変更しても E2E を走らせないファイル（互換用: PURE_DOC_PATTERNS + E2E_SKIP_ONLY_PATTERNS）。
// tools/check-ci-changes.cjs もこの一覧を共有する
const DOC_PATTERNS = [
  ...PURE_DOC_PATTERNS,
  ...E2E_SKIP_ONLY_PATTERNS
];

// 昇格ゲート（canary → main / * → maintenance/*）で影響スイートと併走する主要スモーク（2 エンジン共通）
const SMOKE_SUITES = [
  'testFileLoading',
  'testMarkdownTypography',
  'testVisualLayoutAndFonts',
  'testOffline',
  'testVscodeWebview',
  'testPresentModeGateWeb',
  'testPresentModeGateStandalone'
];

// 変更時に全 E2E スイート実行（mode: 'all'）へ倒す共通基盤・安全対象
const FORCE_ALL_EXACT = new Set([
  'src/index.html',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  '.github/workflows/e2e.yml',
  'tools/check-ci-changes.cjs',
  'tools/resolve-affected-suites.cjs',
  'tools/test-impact-map.cjs',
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
  /^tools\/build-.*\.cjs$/,
  /^src\/ts\/ui\/render-pipeline-[^/]+\.ts$/
];

// L1/L2 単体・結合テスト基盤の変更（全 L1/L2 は実行するが、L3 E2E 全件までは波及させない）
const UNIT_FORCE_ALL_EXACT = new Set([
  'tests/run-unit.cjs'
]);

const UNIT_FORCE_ALL_PATTERNS = [
  /^tests\/helpers\//
];

// L1/L2 単体テストを持たないことを明示管理するファイル群（L0 静的検査・L3 E2E・開発専用補助ツール）。
// tools/check-test-map.cjs が全ソースファイルのマップ漏れを検証する際に参照し、
// #669 等で L1 テストを追加したファイルはここから外して単体テストへ紐付ける。
const UNIT_TEST_EXEMPT_FILES = [
  { match: /^src\/ts\/emoji\/index\.ts$/, reason: '絵文字辞書データ・L3 testEmojiShortcodes 対象' },
  { match: /^src\/ts\/markdown\/emoji\.ts$/, reason: 'DOM/Markdown 絵文字変換・L3 testEmojiShortcodes 対象' },
  { match: /^src\/ts\/modes\/museum-walk\/(?:figure|index|input)\.ts$/, reason: '3D 描画/入力 DOM アダプタ（L3 museum-walk スイート対象・#669 で純粋ロジック分離候補）' },
  { match: /^src\/ts\/ui\/(?:display-settings|editor-follow|file-watch|present-modes|slab-export|split-term-links|style-fonts)\.ts$/, reason: 'DOM 操作中心モジュール（L3 E2E 対象・#669 で純粋ロジック分離候補）' },
  { match: /^tools\/check-(?:control-chars|modes|tones)\.cjs$/, reason: 'L0 静的検証スクリプト本体（npm run test:static で毎回実行）' },
  { match: /^tools\/(?:bench-long-doc|capture-readme-shots|capture-sample-thumbs|color-museum-art|color-museum-exhibit|diagnose-pdf2md|report-perf-budget|update-visual-baseline)\.cjs$/, reason: 'ベンチマーク・画像撮影・診断等の開発補助スクリプト（配布物非依存）' }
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
  { file: 'tests/i18n.test.cjs', domain: 'I18N', level: 'L1', target: 'src/ts/i18n/*', aspects: ['branch', 'boundary', 'state-transition'] },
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
  { file: 'tests/museum-walk-core.test.cjs', domain: 'PRESENTMODE', level: 'L1', target: 'src/ts/ui/museum-light-setting.ts, src/ts/modes/museum-walk/{layout,camera,world,world-math}.ts', aspects: ['branch', 'boundary', 'state-transition'] },
  { file: 'tests/check-scheduled-gate.test.cjs', domain: 'TOOLS', level: 'L1', target: 'tools/check-scheduled-gate.cjs' },
  { file: 'tests/check-architecture-health.test.cjs', domain: 'TOOLS', level: 'L1', target: 'tools/check-architecture-health.cjs' },
  { file: 'tests/quality-patrol-brief.test.cjs', domain: 'TOOLS', level: 'L1', target: 'tools/quality-patrol-brief.cjs' },
  { file: 'tests/page-fit-geometry.test.cjs', domain: 'VISUAL', level: 'L1', target: 'src/ts/ui/page-fit-{geometry,dom,split}.ts', aspects: ['branch', 'boundary', 'state-transition'] },
  { file: 'tests/render-pipeline-plan.test.cjs', domain: 'WORKSPACE', level: 'L1+L2', target: 'src/ts/ui/render-pipeline-{plan,interactions,diagrams}.ts', aspects: ['branch', 'boundary', 'if-boundary', 'sequence-exception', 'contract'] },
  { file: 'tests/pdf2md-unit-and-edge.test.cjs', domain: 'PDF2MD', level: 'L1+L2', target: 'src/ts/pdf2md/{geometry,evaluator-*,orchestrator,adapters/pdfjs-*}.ts', aspects: ['branch', 'boundary', 'if-boundary', 'sequence-exception', 'contract'] },
  { file: 'tests/structurizr-edge-and-boundary.test.cjs', domain: 'STRUCTURIZR', level: 'L1+L2', target: 'src/ts/diagram/structurizr/{parser-*,view-resolver*,deployment-view-resolver,expression,renderer/shapes}.ts', aspects: ['branch', 'boundary', 'if-boundary', 'sequence-exception', 'contract'] },
  { file: 'tests/plantuml-layout-and-math.test.cjs', domain: 'PLANTUML', level: 'L1+L2', target: 'src/ts/diagram/plantuml/{usecase-*,package-*,manual-layout*,layout}.ts', aspects: ['branch', 'boundary', 'if-boundary', 'sequence-exception'] },
  { file: 'tests/mermaid-state-and-styles.test.cjs', domain: 'MERMAID', level: 'L1+L2', target: 'src/ts/diagram/mermaid/{layout-state,action-bar,scene-graph}.ts, src/ts/diagram/styles/*', aspects: ['branch', 'boundary', 'if-boundary', 'sequence-exception', 'contract'] },
  { file: 'tests/quality-gate-criteria.test.cjs', domain: 'TOOLS', level: 'L1', target: 'tests/helpers/quality-gate-criteria.cjs', aspects: ['branch', 'boundary'] },
  { file: 'tests/ui-visual-and-assets.test.cjs', domain: 'VISUAL', level: 'L1', target: 'src/ts/ui/visual-stage.ts, src/ts/ui/asset-url.ts', aspects: ['branch', 'boundary'] },
  { file: 'tests/safe-math.test.cjs', domain: 'WORKSPACE', level: 'L1', target: 'src/ts/utils/safe-math.ts', aspects: ['branch', 'boundary'] },
  { file: 'tests/check-safe-division.test.cjs', domain: 'TOOLS', level: 'L1', target: 'tools/check-safe-division.cjs', aspects: ['branch', 'boundary'] },
  { file: 'tests/diff-engine.test.cjs', domain: 'DIFF', level: 'L1', target: 'src/ts/diff/*', aspects: ['branch', 'boundary'] },
  { file: 'tests/github-diff-url.test.cjs', domain: 'DIFF', level: 'L1', target: 'src/ts/ui/github-diff-url.ts', aspects: ['branch', 'boundary'] },
  { file: 'tests/vscode-diff-host.test.cjs', domain: 'DIFF', level: 'L2', target: 'vscode-extension/src/diff-host.cjs', aspects: ['branch', 'contract'] }
];

const LEVEL_ALIAS_MAP = {
  l0: 'L0',
  static: 'L0',
  l1: 'L1',
  unit: 'L1',
  l2: 'L2',
  integration: 'L2'
};

const LEVEL_ORDER = ['L0', 'L1', 'L2'];

function normalizeLevelToken(token) {
  const key = String(token || '').trim().toLowerCase();
  return LEVEL_ALIAS_MAP[key] || null;
}

function parseUnitTestLevels(levelStr) {
  const parts = String(levelStr || '').split(/[+,]/).map(normalizeLevelToken).filter(Boolean);
  return Array.from(new Set(parts));
}

/**
 * 排他的 Fail-Fast 実行ステージ（L0 / L1 / L2）を返す。
 * 複数レベルを含むファイル（例: L1+L2）は最も上位のステージに 1 回だけ配分し、二重実行を防ぐ。
 */
function getUnitTestStage(levelStr) {
  const levels = parseUnitTestLevels(levelStr);
  for (let i = LEVEL_ORDER.length - 1; i >= 0; i -= 1) {
    if (levels.includes(LEVEL_ORDER[i])) return LEVEL_ORDER[i];
  }
  return 'L1';
}

function hasUnitTestLevel(levelStr, level) {
  const norm = normalizeLevelToken(level);
  if (!norm) return false;
  return parseUnitTestLevels(levelStr).includes(norm);
}

/**
 * Track 4 定期・巡回内部品質チェック用の 9 パート定義。
 * 各パートがソースと対応文書を均等に担当する。
 */
const PATROL_PARTS = [
  {
    id: 1,
    name: 'WORKSPACE + I18N',
    domains: ['WORKSPACE', 'I18N'],
    sourceMatchers: [
      /^src\/ts\/app\.ts$/,
      /^src\/ts\/globals\.d\.ts$/,
      /^src\/ts\/ui\/(?:state|render-pipeline(?:-[^/]+)?|fragment-renderer|view-controls|themes|style-packs|keymap|editor-.*|analytics|library-loader|empty-guide|sample-source|asset-url|update-check|toast|display-settings)\.ts$/,
      /^src\/ts\/i18n\//,
      /^src\/css\/(?:tokens|style|shell|components)\.css$/
    ],
    docPaths: [
      'doc/1.SRS/features/workspace.md',
      'doc/3.sw_design_notes/features/workspace.md',
      'doc/4.test_spec/workspace.md',
      'doc/1.SRS/features/i18n.md',
      'doc/3.sw_design_notes/features/i18n.md',
      'doc/4.test_spec/i18n.md'
    ]
  },
  {
    id: 2,
    name: 'FILEIO + DELIVERY + DIFF',
    domains: ['FILEIO', 'DELIVERY', 'DIFF', 'TOOLS'],
    sourceMatchers: [
      /^src\/ts\/ui\/(?:file-menu|document-session|file-watch|folder-.*|url-loader|vscode-bridge|diff-host|github-diff-url)\.ts$/,
      /^src\/ts\/diff\//,
      /^src\/css\/diff\.css$/,
      /^src\/ts\/formatter\//,
      /^src\/ts\/utils\//,
      /^src\/css\/channel-vscode\.css$/,
      /^vscode-extension\/src\//,
      /^tools\//
    ],
    docPaths: [
      'doc/1.SRS/features/file-io.md',
      'doc/3.sw_design_notes/features/file-io.md',
      'doc/4.test_spec/file-io.md',
      'doc/1.SRS/features/diff.md',
      'doc/3.sw_design_notes/features/diff.md',
      'doc/4.test_spec/diff.md',
      'doc/3.sw_design_notes/features/delivery.md',
      'doc/4.test_spec/delivery.md'
    ]
  },
  {
    id: 3,
    name: 'MARKDOWN + PERFORMANCE',
    domains: ['MARKDOWN', 'PERFORMANCE'],
    sourceMatchers: [
      /^src\/ts\/markdown\//,
      /^src\/ts\/emoji\//,
      /^src\/ts\/jxl\//,
      /^src\/css\/typography\.css$/
    ],
    docPaths: [
      'doc/1.SRS/features/markdown.md',
      'doc/3.sw_design_notes/features/markdown.md',
      'doc/4.test_spec/markdown.md',
      'doc/4.test_spec/performance.md'
    ]
  },
  {
    id: 4,
    name: 'MERMAID（描画・装飾・GitGraph）',
    domains: ['MERMAID'],
    sourceMatchers: [
      /^src\/ts\/diagram\/(?:core|styles|gitgraph)\//,
      /^src\/ts\/diagram\/(?:mermaid-config|scope|scale-mode|pan-zoom|svg-.*)\.ts$/,
      /^src\/ts\/ui\/split-term-links\.ts$/,
      /^src\/css\/diagrams\.css$/
    ],
    docPaths: [
      'doc/1.SRS/features/mermaid.md',
      'doc/3.sw_design_notes/features/mermaid.md',
      'doc/3.sw_design_notes/features/mermaid/rendering.md',
      'doc/3.sw_design_notes/features/mermaid/styles.md',
      'doc/3.sw_design_notes/features/mermaid/edge-style.md',
      'doc/3.sw_design_notes/features/mermaid/scale-and-columns.md',
      'doc/4.test_spec/mermaid.md'
    ]
  },
  {
    id: 5,
    name: 'MERMAID（手動配置）+ PLANTUML',
    domains: ['MERMAID', 'PLANTUML'],
    sourceMatchers: [
      /^src\/ts\/diagram\/(?:layout-core|mermaid|plantuml)\//
    ],
    docPaths: [
      'doc/3.sw_design_notes/features/mermaid/manual-layout.md',
      'doc/1.SRS/features/plantuml.md',
      'doc/3.sw_design_notes/features/plantuml.md',
      'doc/4.test_spec/plantuml.md'
    ]
  },
  {
    id: 6,
    name: 'STRUCTURIZR',
    domains: ['STRUCTURIZR'],
    sourceMatchers: [
      /^src\/ts\/diagram\/structurizr\//
    ],
    docPaths: [
      'doc/1.SRS/features/structurizr.md',
      'doc/3.sw_design_notes/features/structurizr.md',
      'doc/4.test_spec/structurizr.md'
    ]
  },
  {
    id: 7,
    name: 'VISUAL',
    domains: ['VISUAL'],
    sourceMatchers: [
      /^src\/ts\/ui\/(?:visual-stage|slab-export|style-fonts|page-fit(?:-[^/]+)?)\.ts$/,
      /^src\/ts\/math\//,
      /^src\/css\/visual-(?:base|templates|themes|widgets|page)\.css$/,
      /^src\/css\/visual-styles\//,
      /^src\/css\/print\.css$/
    ],
    docPaths: [
      'doc/1.SRS/features/visual.md',
      'doc/3.sw_design_notes/features/visual.md',
      'doc/3.sw_design_notes/features/visual/cover-and-tables.md',
      'doc/3.sw_design_notes/features/visual/page-fit.md',
      'doc/3.sw_design_notes/features/visual/templates.md',
      'doc/3.sw_design_notes/features/visual/math-plot.md',
      'doc/3.sw_design_notes/features/visual/export-and-print.md',
      'doc/4.test_spec/visual.md'
    ]
  },
  {
    id: 8,
    name: 'STAGE + PRESENTMODE',
    domains: ['STAGE', 'PRESENTMODE'],
    sourceMatchers: [
      /^src\/ts\/stage\//,
      /^src\/ts\/ui\/(?:stage-host|present-modes|museum-light-setting)\.ts$/,
      /^src\/ts\/modes\//,
      /^src\/css\/visual-stage\.css$/
    ],
    docPaths: [
      'doc/1.SRS/features/stage.md',
      'doc/3.sw_design_notes/features/stage.md',
      'doc/4.test_spec/stage.md',
      'doc/1.SRS/features/modes/README.md',
      'doc/3.sw_design_notes/features/modes/README.md',
      'doc/4.test_spec/modes/README.md',
      'doc/4.test_spec/modes/museum-walk.md'
    ]
  },
  {
    id: 9,
    name: 'PDF2MD',
    domains: ['PDF2MD'],
    sourceMatchers: [
      /^src\/ts\/pdf2md\//
    ],
    docPaths: [
      'doc/1.SRS/features/pdf2md.md',
      'doc/3.sw_design_notes/features/pdf2md.md',
      'doc/4.test_spec/pdf2md.md'
    ]
  }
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
      unitTests: ['tests/pdf2md-core.test.cjs', 'tests/pdf2md-unit-and-edge.test.cjs', 'tests/vscode-extension.test.cjs'],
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
      suites: () => ['testFolder', 'testSampleLinks', 'testUrlLoading', 'testDiff']
    },
    {
      id: 'file-menu-session',
      domain: 'FILEIO',
      match: /^src\/ts\/ui\/(?:file-menu|document-session)\.ts$/,
      unitTests: ['tests/text-decode-and-formatter.test.cjs'],
      suites: () => ['testFileLoading', 'testTitleAndDrop', 'testEncoding', 'testAutoReload', 'testFolder', 'testSampleLinks', 'testUrlLoading', 'testUrlHistory', 'testFormatter', 'testVscodeWebview', 'testDiff']
    },
    {
      id: 'text-decode',
      domain: 'FILEIO',
      match: /^src\/ts\/utils\/text-decode\.ts$/,
      unitTests: ['tests/text-decode-and-formatter.test.cjs'],
      suites: () => ['testEncoding', 'testFileLoading', 'testFolder']
    },
    {
      id: 'safe-math',
      domain: 'WORKSPACE',
      match: /^src\/ts\/utils\/safe-math\.ts$/,
      unitTests: ['tests/safe-math.test.cjs'],
      suites: () => ['testPageScale', 'testVisualLayoutAndFonts']
    },
    {
      id: 'check-safe-division',
      domain: 'TOOLS',
      match: /^tools\/check-safe-division\.cjs$/,
      unitTests: ['tests/check-safe-division.test.cjs'],
      suites: () => []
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
      unitTests: ['tests/vscode-extension.test.cjs', 'tests/style-pack-cache.test.cjs', 'tests/vscode-diff-host.test.cjs'],
      suites: () => ['testVscodeWebview']
    },
    {
      id: 'diff',
      domain: 'DIFF',
      match: /^src\/ts\/diff\/|^src\/ts\/ui\/(?:diff-host|github-diff-url)\.ts$|^src\/css\/diff\.css$/,
      unitTests: ['tests/diff-engine.test.cjs', 'tests/github-diff-url.test.cjs'],
      suites: () => ['testDiff']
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
      match: /^src\/ts\/ui\/page-fit(?:-[^/]+)?\.ts$|^src\/css\/visual-page\.css$/,
      unitTests: ['tests/page-fit-geometry.test.cjs'],
      suites: () => [...PAGE_LAYOUT_SUITES, 'testVisualLayoutAndFonts', 'testCalloutsGlossaryPrint', 'testStageShow']
    },
    {
      id: 'structurizr',
      domain: 'STRUCTURIZR',
      match: /^src\/ts\/diagram\/structurizr\//,
      unitTests: ['tests/structurizr-core.test.cjs', 'tests/structurizr-edge-and-boundary.test.cjs'],
      suites: () => ['testStructurizr']
    },
    {
      id: 'plantuml',
      domain: 'PLANTUML',
      match: /^src\/ts\/diagram\/plantuml\//,
      unitTests: ['tests/plantuml-core.test.cjs', 'tests/plantuml-layout-and-math.test.cjs'],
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
      unitTests: ['tests/mermaid-layout.test.cjs', 'tests/mermaid-state-and-styles.test.cjs', 'tests/plantuml-core.test.cjs', 'tests/plantuml-layout-and-math.test.cjs'],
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
      unitTests: ['tests/mermaid-state-and-styles.test.cjs'],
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
  PURE_DOC_PATTERNS,
  E2E_SKIP_ONLY_PATTERNS,
  DOC_PATTERNS,
  SMOKE_SUITES,
  FORCE_ALL_EXACT,
  FORCE_ALL_PATTERNS,
  UNIT_FORCE_ALL_EXACT,
  UNIT_FORCE_ALL_PATTERNS,
  UNIT_TEST_EXEMPT_FILES,
  MERMAID_RENDER_SUITES,
  PAGE_LAYOUT_SUITES,
  VISUAL_CORE_SUITES,
  STAGE_SUITES,
  UNIT_TEST_ENTRIES,
  PATROL_PARTS,
  normalizeLevelToken,
  parseUnitTestLevels,
  getUnitTestStage,
  hasUnitTestLevel,
  createDirectSuiteMap
};
