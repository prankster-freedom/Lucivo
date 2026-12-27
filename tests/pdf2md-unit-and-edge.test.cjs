/**
 * tests/pdf2md-unit-and-edge.test.cjs
 *
 * PDF to Markdown コアモジュール群の L1 単体・境界・分岐・契約・シーケンス例外テスト（L1+L2）。
 * 対象: geometry / evaluator-text / evaluator-layout / evaluator-postprocess / evaluator /
 *       pdfjs-graphics / pdfjs-page-parser / pdfjs-canvas-renderer / pdfjs-adapter / orchestrator / node-entry
 * 実行: node tests/pdf2md-unit-and-edge.test.cjs
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadTsModule, ROOT } = require('./helpers/load-ts.cjs');
const { createSamplePdfBuffer } = require('./helpers/sample-pdf.cjs');

let passed = 0;
const asyncTests = [];

function test(name, fn) {
  try {
    const ret = fn();
    if (ret && typeof ret.then === 'function') {
      asyncTests.push({ name, promise: ret });
    } else {
      passed += 1;
    }
  } catch (err) {
    err.message = `[${name}] ${err.message}`;
    throw err;
  }
}

const geometry = loadTsModule('src/ts/pdf2md/geometry.ts');
const evalText = loadTsModule('src/ts/pdf2md/evaluator-text.ts');
const evalLayout = loadTsModule('src/ts/pdf2md/evaluator-layout.ts');
const evalPost = loadTsModule('src/ts/pdf2md/evaluator-postprocess.ts');
const evaluator = loadTsModule('src/ts/pdf2md/evaluator.ts');
const graphics = loadTsModule('src/ts/pdf2md/adapters/pdfjs-graphics.ts');
const pageParser = loadTsModule('src/ts/pdf2md/adapters/pdfjs-page-parser.ts');
const orchestratorMod = loadTsModule('src/ts/pdf2md/orchestrator.ts');

// =========================================================================
// 1. geometry.ts: 座標丸め・BBox 正規化境界・面積・重なり判定
// =========================================================================

test('geometry: normalizeBBox clamps out-of-bounds right/bottom edges within pageWidth/pageHeight (regression #1)', () => {
  // bbox[0] >= pageWidth, bbox[1] >= pageHeight
  const farRightBottom = geometry.normalizeBBox([600, 900, 620, 920], 595, 842);
  assert.deepStrictEqual(farRightBottom, [594, 841, 595, 842]);
  assert.ok(farRightBottom[2] <= 595 && farRightBottom[3] <= 842);
  assert.ok(farRightBottom[0] < farRightBottom[2] && farRightBottom[1] < farRightBottom[3]);

  // pageWidth - x0 < 1 の極薄境界
  const nearEdge = geometry.normalizeBBox([594.8, 841.6, 595, 842], 595, 842);
  assert.deepStrictEqual(nearEdge, [594, 841, 595, 842]);

  // 反転座標・負座標・極小ページサイズ
  assert.deepStrictEqual(geometry.normalizeBBox([100, 200, 10, 20], 595, 842), [10, 20, 100, 200]);
  assert.deepStrictEqual(geometry.normalizeBBox([-50, -30, -10, -5], 595, 842), [0, 0, 1, 1]);
  assert.deepStrictEqual(geometry.normalizeBBox([5, 5, 10, 10], 0.5, 0), [0, 0, 0.5, 0]);
});

test('geometry: mergeBBoxes / bboxArea / bboxIntersectionArea / bboxesOverlap edge cases', () => {
  assert.deepStrictEqual(geometry.mergeBBoxes([10.14, 20.16, 30, 40], [5, 25, 45.26, 35]), [5, 20.2, 45.3, 40]);
  assert.strictEqual(geometry.bboxArea([10, 20, 10, 40]), 0);
  assert.strictEqual(geometry.bboxArea([50, 50, 10, 10]), 0);
  assert.strictEqual(geometry.bboxArea([10, 20, 30, 50]), 600);

  // 接しているだけ（面積 0）vs 重なりあり
  assert.strictEqual(geometry.bboxIntersectionArea([0, 0, 10, 10], [10, 0, 20, 10]), 0);
  assert.strictEqual(geometry.bboxIntersectionArea([0, 0, 10, 10], [5, 5, 15, 15]), 25);

  // margin 境界（ちょうど margin 分離れた場合 overlap=true、margin+0.1 で false）
  assert.strictEqual(geometry.bboxesOverlap([0, 0, 10, 10], [12, 0, 20, 10], 2), true);
  assert.strictEqual(geometry.bboxesOverlap([0, 0, 10, 10], [12.1, 0, 20, 10], 2), false);
  assert.strictEqual(geometry.bboxesOverlap([0, 0, 10, 10], [10, 0, 20, 10], 0), true);
});

// =========================================================================
// 2. evaluator-text.ts: テキスト計測・クラスタリング・目次・見出し分類
// =========================================================================

test('evaluator-text: assembleClusterLineMetrics does not double-count multiColumnRowCount on single row (regression #2)', () => {
  const singleRowTwoFragments = [
    { text: 'ColA   ColB', bbox: [50, 100, 220, 112], fontSize: 10, fontName: 'F1', hasToUnicode: true, columnGaps: 1 },
    { text: 'ColC', bbox: [280, 101, 340, 113], fontSize: 10, fontName: 'F1', hasToUnicode: true, columnGaps: 0 }
  ];
  const m1 = evalText.assembleClusterLineMetrics(singleRowTwoFragments);
  assert.strictEqual(m1.lineTexts.length, 1);
  assert.strictEqual(m1.multiColumnRowCount, 1, '1行しかないため multiColumnRowCount は 1 を超えない');
  assert.strictEqual(m1.totalColumnGaps, 2);
  assert.strictEqual(m1.joined, 'ColA   ColB ColC');

  // 逆順（後半フラグメントに columnGaps=1 がある場合）でも 1 行として 1 カウント
  const singleRowSecondExplicit = [
    { text: 'ColA', bbox: [50, 100, 100, 112], fontSize: 10, fontName: 'F1', hasToUnicode: true, columnGaps: 0 },
    { text: 'ColB   ColC', bbox: [150, 100, 320, 112], fontSize: 10, fontName: 'F1', hasToUnicode: true, columnGaps: 1 }
  ];
  const m2 = evalText.assembleClusterLineMetrics(singleRowSecondExplicit);
  assert.strictEqual(m2.multiColumnRowCount, 1);
  assert.strictEqual(m2.totalColumnGaps, 2);

  // 1行2断片(explicitGaps=1) は evaluateTextCluster で誤って complex_table にならないこと
  const draft = evaluator.evaluateTextCluster(
    { lines: singleRowTwoFragments, bbox: [50, 100, 340, 113] },
    {
      pageWidth: 595,
      pageHeight: 842,
      baseFontSize: 10,
      maxGarbled: 0.05,
      maxMath: 0.28,
      defaultImageFormat: 'webp',
      tocHasChapterTop: false,
      tocMinX: 0
    }
  );
  assert.strictEqual(draft.evaluation.extraction_mode, 'text');
  assert.strictEqual(draft.evaluation.semantic_type, 'paragraph');

  // 2行とも multi-column の場合は multiColumnRowCount === 2
  const twoRows = [
    { text: 'K1   V1', bbox: [50, 100, 220, 112], fontSize: 10, fontName: 'F1', hasToUnicode: true, columnGaps: 1 },
    { text: 'K2   V2', bbox: [50, 120, 220, 132], fontSize: 10, fontName: 'F1', hasToUnicode: true, columnGaps: 1 }
  ];
  const m3 = evalText.assembleClusterLineMetrics(twoRows);
  assert.strictEqual(m3.lineTexts.length, 2);
  assert.strictEqual(m3.multiColumnRowCount, 2);
});

test('evaluator-text: digits, ordered list, CJK/ASCII joins, TOC depth, garbled & math ratios', () => {
  assert.strictEqual(evalText.toHalfWidthDigits('\uff11\uff12\uff13\uff10'), '1230');
  assert.deepStrictEqual(evalText.parseOrderedListPrefix('(12) Item'), { num: 12, stripped: 'Item' });
  assert.strictEqual(evalText.parseOrderedListPrefix('0. Zero invalid'), null);
  assert.strictEqual(evalText.parseOrderedListPrefix('plain text'), null);

  // CJK 連結 vs ASCII 連結 vs 空文字
  assert.strictEqual(evalText.joinTwoLineTexts('日本語', 'テスト'), '日本語テスト');
  assert.strictEqual(evalText.joinTwoLineTexts('Hello', 'World'), 'Hello World');
  assert.strictEqual(evalText.joinTwoLineTexts('   ', 'only'), 'only');
  assert.strictEqual(evalText.joinTwoLineTexts('only', '   '), 'only');
  assert.strictEqual(evalText.joinLinesNaturally(['  A  ', '', '  B  ', '日本', '語']), 'A B 日本語');

  // TOC depth
  assert.strictEqual(evalText.getTocNumberDepth('CHAPTER 2 Intro'), 'chapter');
  assert.strictEqual(evalText.getTocNumberDepth('第3章 設計'), 'chapter');
  assert.strictEqual(evalText.getTocNumberDepth('1.2.3 Details'), 3);
  assert.strictEqual(evalText.getTocNumberDepth('Preface'), null);

  // garbled ratio（空白除外、制御文字・U+FFFD・PUA・補助面 PUA を検知）
  assert.strictEqual(evalText.computeGarbledRatio('   \t\n\u3000'), 0);
  assert.strictEqual(evalText.computeGarbledRatio('AB\uFFFD\x01'), 0.5);
  assert.strictEqual(evalText.computeGarbledRatio('\uE000\u{F0000}XY'), 0.5);

  // math symbol ratio（ギリシャ文字は ratio 加算だが operatorCount は加算しない）
  assert.deepStrictEqual(evalText.computeMathSymbolRatio('   '), { ratio: 0, operatorCount: 0 });
  const greekOnly = evalText.computeMathSymbolRatio('\u03b1\u03b2\u03b3abc');
  assert.strictEqual(greekOnly.ratio, 0.5);
  assert.strictEqual(greekOnly.operatorCount, 0);
  const mathOps = evalText.computeMathSymbolRatio('\u2211\u222bxy');
  assert.strictEqual(mathOps.operatorCount, 2);
  assert.strictEqual(mathOps.ratio, 0.5);
});

test('evaluator-text: classifyHeadingOrText, adjustHeadingLevelBySectionNumber, estimateBaseFontSize, TOC clustering branches', () => {
  // baseFontSize fallback when all lines > 13.5
  assert.strictEqual(
    evalText.estimateBaseFontSize([{ text: 'Big', bbox: [0, 0, 100, 20], fontSize: 20, fontName: 'F1', hasToUnicode: true }]),
    10.5
  );

  // adjustHeadingLevelBySectionNumber clamps to H6
  assert.strictEqual(evalText.adjustHeadingLevelBySectionNumber('1.2.3.4.5.6 Deep', 2), 6);
  assert.strictEqual(evalText.adjustHeadingLevelBySectionNumber('Plain', 2), 2);

  // classifyHeadingOrText all branches
  assert.deepStrictEqual(evalText.classifyHeadingOrText('- bullet item', 11, 10.5, 1), {
    extraction_mode: 'text',
    semantic_type: 'list_item',
    list_ordered: false
  });
  assert.deepStrictEqual(evalText.classifyHeadingOrText('3. ordered item', 11, 10.5, 1), {
    extraction_mode: 'text',
    semantic_type: 'list_item',
    list_ordered: true,
    list_start: 3
  });
  // 大フォント番号付き行はリストではなく見出しになる
  assert.deepStrictEqual(evalText.classifyHeadingOrText('1.2 SubHeading', 15, 10.5, 1), {
    extraction_mode: 'text',
    semantic_type: 'heading',
    heading_level: 3
  });
  // CHAPTER 見出し（中フォント）
  assert.deepStrictEqual(evalText.classifyHeadingOrText('CHAPTER 1 Intro', 13, 10.5, 1), {
    extraction_mode: 'text',
    semantic_type: 'heading',
    heading_level: 1
  });
  // SECTION_NUM_RE 小見出し
  assert.deepStrictEqual(evalText.classifyHeadingOrText('2.1.1 Detail', 12, 10.5, 1), {
    extraction_mode: 'text',
    semantic_type: 'heading',
    heading_level: 4
  });
  // 4行以上は見出しにせず paragraph
  assert.deepStrictEqual(evalText.classifyHeadingOrText('Large text', 20, 10.5, 4), {
    extraction_mode: 'text',
    semantic_type: 'paragraph'
  });

  // normalizeExtractedContent branches
  assert.strictEqual(
    evalText.normalizeExtractedContent(['- first', 'line'], { extraction_mode: 'text', semantic_type: 'list_item', list_ordered: false }),
    'first line'
  );
  assert.strictEqual(
    evalText.normalizeExtractedContent(['2. second', 'line'], { extraction_mode: 'text', semantic_type: 'list_item', list_ordered: true, list_start: 2 }),
    'second line'
  );

  // TOC 継続行の一般英単語 "civil" がローマ数字ページ番号に誤判定されないこと
  const tocLines = [
    { text: 'Table of Contents', bbox: [70, 90, 260, 110], fontSize: 18, fontName: 'F1', hasToUnicode: true },
    { text: '1. Overview ........................................ 1', bbox: [70, 140, 520, 152], fontSize: 10, fontName: 'F1', hasToUnicode: true },
    { text: '2. Architecture of modern', bbox: [70, 160, 420, 172], fontSize: 10, fontName: 'F1', hasToUnicode: true },
    { text: 'civil', bbox: [85, 174, 120, 186], fontSize: 10, fontName: 'F1', hasToUnicode: true },
    { text: 'iv', bbox: [500, 188, 520, 200], fontSize: 10, fontName: 'F1', hasToUnicode: true },
    { text: '3. Long section title reaching the right margin here 42', bbox: [70, 210, 510, 222], fontSize: 10, fontName: 'F1', hasToUnicode: true }
  ];
  assert.strictEqual(evalText.isTocPageLines(tocLines, 842), false); // leaderCount=1 < 2
  const clusters = evalText.clusterTocPageLines(tocLines, 595, 842, 10);
  const entry2 = clusters.find(c => c.isTocEntry && (c.tocTitle || '').startsWith('2.'));
  assert.ok(entry2, '2. エントリが存在する');
  assert.strictEqual(entry2.tocTitle, '2. Architecture of modern civil');
  assert.strictEqual(entry2.tocPageNum, 'iv');
  const entry3 = clusters.find(c => c.isTocEntry && (c.tocTitle || '').startsWith('3.'));
  assert.ok(entry3 && entry3.tocPageNum === '42', '右端到達短リーダー行が抽出される');
});

// =========================================================================
// 3. evaluator-layout.ts: 視覚フィルタ・統合・吸収・全体フォールバック判定
// =========================================================================

test('evaluator-layout: filterSignificantVisuals & mergeCompositeVisuals boundaries', () => {
  const visuals = [
    { kind: 'raster', bbox: [10, 10, 21, 22] }, // w=11 < 12 -> 除外
    { kind: 'raster', bbox: [10, 10, 22, 22] }, // w=12, h=12 -> 採用
    { kind: 'vector', bbox: [50, 50, 73, 75], vectorPaths: [] }, // w=23 < 24 -> 除外
    { kind: 'vector', bbox: [50, 50, 74, 70], vectorPaths: [] }, // w=24, h=20 -> 採用
    {
      // 全面枠線（areaRatio>=0.92, pathCount=1）-> 除外
      kind: 'vector',
      bbox: [5, 5, 590, 837],
      vectorPaths: [{ bbox: [5, 5, 590, 837], commands: [{ op: 'M', coords: [5, 5] }], fillColor: '#ffffff' }]
    }
  ];
  const kept = evalLayout.filterSignificantVisuals(visuals, 595, 842);
  assert.strictEqual(kept.length, 2);

  // mergeCompositeVisuals: 異種（raster + vector）の横並び統合で kind='mixed'
  const merged = evalLayout.mergeCompositeVisuals(
    [
      { kind: 'raster', bbox: [50, 100, 150, 200] },
      { kind: 'vector', bbox: [185, 110, 280, 190] }, // xGap=35 <= 48, yOverlap > 0
      { kind: 'vector', bbox: [50, 500, 150, 600] } // 離れている -> 別領域
    ],
    595,
    842
  );
  assert.strictEqual(merged.length, 2);
  assert.strictEqual(merged[0].kind, 'mixed');
  assert.deepStrictEqual(merged[0].bbox, [50, 100, 280, 200]);
  assert.strictEqual(merged[1].kind, 'vector');
});

test('evaluator-layout: absorbVisualAndOverlappingTexts, consolidateDraftBlocks, shouldFallbackToWholePage', () => {
  const consumed = new Set();
  const textClusters = [
    { lines: [{ text: 'Label', bbox: [152, 120, 190, 132], fontSize: 10, fontName: 'F1', hasToUnicode: true }], bbox: [152, 120, 190, 132] },
    { lines: [{ text: 'Far body paragraph', bbox: [50, 400, 400, 415], fontSize: 10, fontName: 'F1', hasToUnicode: true }], bbox: [50, 400, 400, 415] }
  ];
  // 近傍短ラベルを吸収したベクター図 -> mixed + pending
  const block1 = evalLayout.absorbVisualAndOverlappingTexts(
    { kind: 'vector', bbox: [50, 100, 145, 200] },
    textClusters,
    consumed,
    595,
    842,
    'jxl',
    true
  );
  assert.strictEqual(consumed.has(0), true);
  assert.strictEqual(consumed.has(1), false);
  assert.strictEqual(block1.parser_meta.type, 'mixed');
  assert.strictEqual(block1.evaluation.ocr_status, 'pending');
  assert.strictEqual(block1.evaluation.preferred_format, 'jxl');

  // 巨大ラスタ（面積比 >= 0.4） -> scanned_image + pending
  const scanned = evalLayout.absorbVisualAndOverlappingTexts(
    { kind: 'raster', bbox: [20, 20, 500, 500] },
    [],
    new Set(),
    595,
    842,
    'webp',
    true
  );
  assert.strictEqual(scanned.evaluation.reason, 'scanned_image');
  assert.strictEqual(scanned.evaluation.ocr_status, 'pending');

  // consolidateDraftBlocks: 横並び画像同士 + 横並びテキスト吸収
  const drafts = [
    {
      bbox: [40, 100, 140, 200],
      parser_meta: { type: 'vector', has_tounicode: true, garbled_ratio: 0 },
      evaluation: { extraction_mode: 'image', ocr_status: 'optional', reason: 'vector_figure', preferred_format: 'svg' }
    },
    {
      bbox: [300, 120, 420, 180],
      parser_meta: { type: 'image', has_tounicode: true, garbled_ratio: 0 },
      evaluation: { extraction_mode: 'image', ocr_status: 'optional', reason: 'raster_figure', preferred_format: 'jxl' }
    },
    {
      bbox: [450, 130, 550, 160],
      parser_meta: { type: 'text', has_tounicode: true, garbled_ratio: 0 },
      evaluation: { extraction_mode: 'text', semantic_type: 'paragraph' },
      content: 'Side caption'
    }
  ];
  evalLayout.consolidateDraftBlocks(drafts, 595, 842, 'webp');
  assert.strictEqual(drafts.length, 1);
  assert.strictEqual(drafts[0].evaluation.reason, 'complex_layout');
  assert.strictEqual(drafts[0].evaluation.ocr_status, 'pending');
  assert.strictEqual(drafts[0].evaluation.preferred_format, 'webp');

  // shouldFallbackToWholePage: 1ブロック以下は常に false、5画像以上で true、2段組み本文+図で true
  assert.strictEqual(evalLayout.shouldFallbackToWholePage(drafts, 595, 842), false);
  const fiveImgs = Array.from({ length: 5 }, (_, i) => ({
    bbox: [50, 100 + i * 120, 120, 150 + i * 120],
    parser_meta: { type: 'text', has_tounicode: true, garbled_ratio: 0 },
    evaluation: { extraction_mode: 'image', ocr_status: 'pending', reason: 'formula_or_symbol', preferred_format: 'jxl' }
  }));
  assert.strictEqual(evalLayout.shouldFallbackToWholePage(fiveImgs, 595, 842), true);

  // ヘッダー帯の左右テキストは 2 段組み本文扱いしない
  assert.strictEqual(
    evalLayout.hasSideBySideBodyTextWithVisuals(
      [{ bbox: [50, 200, 300, 350], parser_meta: { type: 'image', has_tounicode: true, garbled_ratio: 0 }, evaluation: { extraction_mode: 'image', ocr_status: 'optional', reason: 'raster_figure', preferred_format: 'jxl' } }],
      [
        { bbox: [50, 30, 200, 45], parser_meta: { type: 'text', has_tounicode: true, garbled_ratio: 0 }, evaluation: { extraction_mode: 'text', semantic_type: 'paragraph' } },
        { bbox: [380, 30, 520, 45], parser_meta: { type: 'text', has_tounicode: true, garbled_ratio: 0 }, evaluation: { extraction_mode: 'text', semantic_type: 'paragraph' } }
      ],
      842
    ),
    false
  );
});

// =========================================================================
// 4. evaluator-postprocess.ts: ローマ数字厳密正規化・反復ヘッダ/フッタ・目次統一
// =========================================================================

test('evaluator-postprocess: normalizeHeaderFooterKey preserves English words and normalizes valid Roman numerals (regression #6)', () => {
  // 一般英単語はフッター・ヘッダーどちらでも # に置換されないこと
  const englishWords = ['mid', 'did', 'mix', 'dim', 'lid', 'civil', 'mild', 'div', 'vim', 'mill', 'civic', 'mimic', 'cm', 'cd', 'mm'];
  for (const word of englishWords) {
    assert.strictEqual(
      evalPost.normalizeHeaderFooterKey(`Report ${word}`, 'footer'),
      `Report ${word}`,
      `footer の "${word}" が誤置換されない`
    );
    assert.strictEqual(
      evalPost.normalizeHeaderFooterKey(`Report ${word}`, 'header'),
      `Report ${word}`,
      `header の "${word}" が誤置換されない`
    );
    assert.strictEqual(
      evalPost.normalizeHeaderFooterKey(word, 'footer'),
      word,
      `単独 footer の "${word}" が誤置換されない`
    );
  }

  // 不正なローマ数字列も置換されないこと
  for (const invalid of ['iiii', 'vv', 'vx', 'il', 'ic', 'ivx', 'xxxx']) {
    assert.strictEqual(evalPost.normalizeHeaderFooterKey(`Page ${invalid}`, 'footer'), `Page ${invalid}`);
  }

  // 正規のローマ数字ページ番号（1..399）は大小文字問わず # に正規化されること
  for (const roman of ['i', 'ii', 'iii', 'iv', 'v', 'ix', 'x', 'xiv', 'xix', 'xl', 'XLII', 'xcix', 'cccxcix']) {
    assert.strictEqual(evalPost.normalizeHeaderFooterKey(`Manual ${roman}`, 'footer'), 'Manual #');
    assert.strictEqual(evalPost.normalizeHeaderFooterKey(roman, 'footer'), '#');
    assert.strictEqual(evalPost.normalizeHeaderFooterKey(`Manual ${roman}`, 'header'), 'Manual #');
  }
  assert.strictEqual(evalPost.normalizeHeaderFooterKey('iv Manual Title', 'footer'), '# Manual Title');
  // 全角数字正規化
  assert.strictEqual(evalPost.normalizeHeaderFooterKey('Page \uff11\uff12', 'footer'), 'Page #');
});

test('evaluator-postprocess: removeRepeatedHeadersFooters & harmonizeTocPages edge cases', () => {
  // 1ページのみのドキュメントでは除去しない
  const singlePage = [
    {
      schema_version: '1.0',
      source_name: 'a.pdf',
      page: 1,
      page_size: { width: 595, height: 842 },
      blocks: [
        {
          id: 'p001_b001',
          bbox: [70, 790, 200, 805],
          reading_order: 1,
          parser_meta: { type: 'text', font_size: 10, has_tounicode: true, garbled_ratio: 0, line_count: 1 },
          evaluation: { extraction_mode: 'text', semantic_type: 'paragraph' },
          content: 'Footer 1'
        }
      ]
    }
  ];
  evalPost.removeRepeatedHeadersFooters(singlePage);
  assert.strictEqual(singlePage[0].blocks.length, 1);

  // 異なる一般英単語フッター（mid / did / mix）は別キーとなり誤除去されないこと
  const distinctFooterPages = ['mid', 'did', 'mix'].map((word, idx) => ({
    schema_version: '1.0',
    source_name: 'a.pdf',
    page: idx + 1,
    page_size: { width: 595, height: 842 },
    blocks: [
      {
        id: `p00${idx + 1}_b001`,
        bbox: [70, 790, 300, 805],
        reading_order: 1,
        parser_meta: { type: 'text', font_size: 10, has_tounicode: true, garbled_ratio: 0, line_count: 1 },
        evaluation: { extraction_mode: 'text', semantic_type: 'paragraph' },
        content: `Section ${word}`
      }
    ]
  }));
  evalPost.removeRepeatedHeadersFooters(distinctFooterPages);
  assert.strictEqual(distinctFooterPages[0].blocks.length, 1);
  assert.strictEqual(distinctFooterPages[1].blocks.length, 1);
  assert.strictEqual(distinctFooterPages[2].blocks.length, 1);

  // CHAPTER なしの目次ページでは 1. が indent_level=0 + toc_emphasis=true になる
  const noChapterToc = [
    {
      schema_version: '1.0',
      source_name: 'b.pdf',
      page: 1,
      page_size: { width: 595, height: 842 },
      blocks: [
        {
          id: 'p001_b001',
          bbox: [70, 120, 400, 132],
          reading_order: 1,
          parser_meta: { type: 'text', font_size: 11, has_tounicode: true, garbled_ratio: 0 },
          evaluation: { extraction_mode: 'text', semantic_type: 'toc_item', indent_level: 1 },
          content: '1. Intro ... 1'
        },
        {
          id: 'p001_b002',
          bbox: [90, 140, 400, 152],
          reading_order: 2,
          parser_meta: { type: 'text', font_size: 10, has_tounicode: true, garbled_ratio: 0 },
          evaluation: { extraction_mode: 'text', semantic_type: 'toc_item', indent_level: 2, toc_emphasis: true },
          content: '1.1 Scope ... 2'
        }
      ]
    }
  ];
  evalPost.harmonizeTocPages(noChapterToc);
  assert.strictEqual(noChapterToc[0].blocks[0].evaluation.indent_level, 0);
  assert.strictEqual(noChapterToc[0].blocks[0].evaluation.toc_emphasis, true);
  assert.strictEqual(noChapterToc[0].blocks[1].evaluation.indent_level, 1);
  assert.strictEqual(noChapterToc[0].blocks[1].evaluation.toc_emphasis, undefined);
});

// =========================================================================
// 5. evaluator.ts: 巨大クラスタのスタック保護・スキャンページ判定
// =========================================================================

test('evaluator: evaluateTextCluster handles huge clusters without RangeError stack overflow (regression #8)', () => {
  const hugeLines = [];
  for (let i = 0; i < 150000; i += 1) {
    hugeLines.push({
      text: 'x',
      bbox: [50, i * 12, 60, i * 12 + 10],
      fontSize: i === 149999 ? 12 : 10,
      fontName: 'F1',
      hasToUnicode: true
    });
  }
  const block = evaluator.evaluateTextCluster(
    { lines: hugeLines, bbox: [50, 0, 60, 800] },
    {
      pageWidth: 595,
      pageHeight: 842,
      baseFontSize: 10,
      maxGarbled: 0.05,
      maxMath: 0.28,
      defaultImageFormat: 'jxl',
      tocHasChapterTop: false,
      tocMinX: 0
    }
  );
  assert.ok(block !== null);
  assert.strictEqual(block.parser_meta.font_size, 12);
  assert.strictEqual(block.evaluation.extraction_mode, 'text');
});

test('evaluator: evaluatePage detects scanned page when large raster covers >=55% without clean text', () => {
  const ir = evaluator.evaluatePage(
    {
      page: 1,
      pageSize: { width: 595, height: 842 },
      textLines: [],
      visualRegions: [{ kind: 'raster', bbox: [10, 10, 580, 820] }],
      hasVisualContent: true
    },
    { sourceName: 'scan.pdf', defaultImageFormat: 'webp', enableSvgExtraction: true }
  );
  assert.strictEqual(ir.blocks.length, 1);
  assert.strictEqual(ir.blocks[0].evaluation.reason, 'scanned_image');
  assert.strictEqual(ir.blocks[0].parser_meta.type, 'image');
});

// =========================================================================
// 6. adapters/pdfjs-graphics.ts: 行列・色正規化・RGBA変換・DrawOps・ベクター統合
// =========================================================================

test('pdfjs-graphics: normalizeColorArg handles mixed 0..255 RGB channels and TypedArrays (regression #3)', () => {
  // Bug #3a: [0, 128, 1] の 1 が 255 に化けないこと
  assert.strictEqual(graphics.normalizeColorArg([0, 128, 1]), '#008001');
  assert.strictEqual(graphics.normalizeColorArg([255, 1, 0]), '#ff0100');
  // 0..1 正規化 RGB
  assert.strictEqual(graphics.normalizeColorArg([0, 0.5, 1]), '#0080ff');
  assert.strictEqual(graphics.normalizeColorArg([1, 1, 1]), '#ffffff');
  assert.strictEqual(graphics.normalizeColorArg([0, 0, 0]), '#000000');

  // Bug #3b: Uint8ClampedArray / Uint8Array / Float32Array / Array 単一引数
  assert.strictEqual(graphics.normalizeColorArg([new Uint8ClampedArray([0, 128, 1])]), '#008001');
  assert.strictEqual(graphics.normalizeColorArg([new Uint8ClampedArray([1, 1, 1])]), '#010101');
  assert.strictEqual(graphics.normalizeColorArg([new Uint8Array([16, 32, 48])]), '#102030');
  assert.strictEqual(graphics.normalizeColorArg([new Float32Array([0.5, 0, 1])]), '#8000ff');
  assert.strictEqual(graphics.normalizeColorArg([[0, 128, 1]]), '#008001');
  assert.strictEqual(graphics.normalizeColorArg([new Uint8ClampedArray([128])]), '#808080');

  // 文字列・グレースケール・空引数・NaN防御
  assert.strictEqual(graphics.normalizeColorArg(['#abcdef']), '#abcdef');
  assert.strictEqual(graphics.normalizeColorArg([0.5]), '#808080');
  assert.strictEqual(graphics.normalizeColorArg([200]), '#c8c8c8');
  assert.strictEqual(graphics.normalizeColorArg([]), '#000000');
  assert.strictEqual(graphics.normalizeColorArg([Number.NaN, 128, 0]), '#008000');
});

test('pdfjs-graphics: decodeDrawOpsSubPaths resets curX/curY to subpath start on closePath (regression #4)', () => {
  const id = [1, 0, 0, 1, 0, 0];
  // M(10, 20) -> L(100, 200) -> Z (curX=10, curY=20 に戻る) -> Q(40, 80, 70, 20)
  const drawData = [
    0, 10, 20,
    1, 100, 200,
    4,
    3, 40, 80, 70, 20
  ];
  const subPaths = graphics.decodeDrawOpsSubPaths(drawData, id, 595, 842, false);
  assert.strictEqual(subPaths.length, 1);
  const cmds = subPaths[0].commands;
  assert.strictEqual(cmds.length, 4);
  assert.strictEqual(cmds[2].op, 'Z');
  assert.strictEqual(cmds[3].op, 'C');
  // 期待: cp1 = (10, 20) + 2/3 * ((40, 80) - (10, 20)) = (30, 60)
  //       cp2 = (70, 20) + 2/3 * ((40, 80) - (70, 20)) = (50, 60)
  assert.strictEqual(cmds[3].coords[0], 30);
  assert.strictEqual(cmds[3].coords[1], 60);
  assert.strictEqual(cmds[3].coords[2], 50);
  assert.strictEqual(cmds[3].coords[3], 60);
  assert.strictEqual(cmds[3].coords[4], 70);
  assert.strictEqual(cmds[3].coords[5], 20);

  // splitSubPaths=true で moveTo ごとに分割 & 不正オペコード・途中終了で安全に打ち切り
  const multi = [0, 10, 10, 1, 50, 10, 0, 10, 100, 1, 50, 100, 99];
  const split = graphics.decodeDrawOpsSubPaths(multi, id, 595, 842, true);
  assert.strictEqual(split.length, 2);
  assert.deepStrictEqual(split[0].bbox, [10, 10, 50, 11]);
  assert.deepStrictEqual(split[1].bbox, [10, 100, 50, 101]);
});

test('pdfjs-graphics: convertPdfJsImageToRgba covers RGBA, RGB, 1bpp Grayscale, 8bpp Grayscale, and invalid inputs', () => {
  const kind = graphics.DEFAULT_PDF_IMAGE_KIND;
  assert.strictEqual(graphics.convertPdfJsImageToRgba(null), undefined);
  assert.strictEqual(graphics.convertPdfJsImageToRgba({ width: 0, height: 2, data: new Uint8Array(0) }), undefined);
  assert.strictEqual(graphics.convertPdfJsImageToRgba({ width: 2, height: 2 }), undefined);
  assert.strictEqual(graphics.convertPdfJsImageToRgba({ width: 2, height: 2, data: new Uint8Array(5) }), undefined);

  // RGBA_32BPP
  const rgba = graphics.convertPdfJsImageToRgba({
    width: 1,
    height: 1,
    kind: kind.RGBA_32BPP,
    data: new Uint8ClampedArray([10, 20, 30, 128])
  });
  assert.deepStrictEqual(Array.from(rgba.data), [10, 20, 30, 128]);

  // RGB_24BPP
  const rgb = graphics.convertPdfJsImageToRgba({
    width: 1,
    height: 1,
    kind: kind.RGB_24BPP,
    data: new Uint8Array([11, 22, 33])
  });
  assert.deepStrictEqual(Array.from(rgb.data), [11, 22, 33, 255]);

  // GRAYSCALE_1BPP (MSB first: 0b10000000 -> [255, 0])
  const gray1 = graphics.convertPdfJsImageToRgba({
    width: 2,
    height: 1,
    kind: kind.GRAYSCALE_1BPP,
    data: new Uint8Array([0x80])
  });
  assert.deepStrictEqual(Array.from(gray1.data), [255, 255, 255, 255, 0, 0, 0, 255]);

  // 8bpp grayscale (raw.length === pixelCount)
  const gray8 = graphics.convertPdfJsImageToRgba({
    width: 2,
    height: 1,
    data: new Uint8Array([64, 192])
  });
  assert.deepStrictEqual(Array.from(gray8.data), [64, 64, 64, 255, 192, 192, 192, 255]);
});

test('pdfjs-graphics: multiplyMatrix, projectUnitRect, clusterVectorPaths, header/footer & edge logo filters', () => {
  const m = graphics.multiplyMatrix([2, 0, 0, 3, 10, 20], [1, 0, 0, 1, 5, 7]);
  assert.deepStrictEqual(m, [2, 0, 0, 3, 20, 41]);
  assert.deepStrictEqual(graphics.projectUnitRect([100, 0, 0, -50, 50, 200], 595, 842), [50, 150, 150, 200]);

  assert.deepStrictEqual(graphics.clusterVectorPaths([]), []);
  const p1 = { bbox: [10, 10, 30, 30], commands: [{ op: 'M', coords: [10, 10] }] };
  const p2 = { bbox: [45, 10, 65, 30], commands: [{ op: 'M', coords: [45, 10] }] }; // margin 24 以内で結合
  const p3 = { bbox: [300, 300, 340, 340], commands: [{ op: 'M', coords: [300, 300] }] };
  assert.strictEqual(graphics.clusterVectorPaths([p1]).length, 1);
  const clustered = graphics.clusterVectorPaths([p1, p2, p3]);
  assert.strictEqual(clustered.length, 2);

  // ヘッダー・フッター細罫線フィルタ & 端部小ロゴフィルタ
  const filteredRules = graphics.filterHeaderFooterVectorRules(
    [
      { bbox: [40, 50, 540, 51], commands: [] }, // ヘッダー罫線 -> 除外
      { bbox: [40, 400, 540, 401], commands: [] } // 本文罫線 -> 保持
    ],
    595,
    842
  );
  assert.strictEqual(filteredRules.length, 1);

  const filteredLogos = graphics.filterEdgeLogoVectorRegions(
    [
      { kind: 'vector', bbox: [250, 790, 320, 810] }, // フッター小ロゴ -> 除外
      { kind: 'vector', bbox: [100, 300, 300, 450] } // 本文図 -> 保持
    ],
    595,
    842
  );
  assert.strictEqual(filteredLogos.length, 1);
});

// =========================================================================
// 7. adapters/pdfjs-page-parser.ts: テキスト投影・行統合・オペレータリスト走査
// =========================================================================

test('pdfjs-page-parser: projectTextContentItems & groupTextItemsIntoLines handle RTL order, spaces, and column gaps', () => {
  const viewport = { convertToViewportPoint: (x, y) => [x, 842 - y] };
  const lines = pageParser.extractTextLinesFromContent(
    {
      items: [
        { str: null }, // 非文字列は無視
        { str: '', hasEOL: false }, // 空非EOLは無視
        { str: 'Col2', transform: [10, 0, 0, 10, 200, 700], width: 24, fontName: 'F1', hasEOL: false },
        { str: 'World', transform: [10, 0, 0, 10, 90, 700], width: 30, fontName: 'F1', hasEOL: false },
        { str: 'Hello', transform: [10, 0, 0, 10, 50, 700], width: 30, fontName: 'F1', hasEOL: false },
        { str: 'NextLine', transform: [10, 0, 0, 10, 50, 680], width: 40, fontName: 'F1', hasEOL: true }
      ]
    },
    viewport,
    595,
    842
  );
  assert.strictEqual(lines.length, 2);
  assert.strictEqual(lines[0].text, 'Hello World   Col2');
  assert.strictEqual(lines[0].columnGaps, 1);
  assert.strictEqual(lines[1].text, 'NextLine');
  assert.strictEqual(lines[1].columnGaps, 0);
});

test('pdfjs-page-parser: extractVisualRegionsFromOperatorList handles state stack, colors, clips, images, and repeats', () => {
  const ops = {
    save: 10,
    restore: 11,
    transform: 12,
    setLineWidth: 2,
    setStrokeRGBColor: 58,
    setFillRGBColor: 59,
    setStrokeGray: 56,
    setFillGray: 57,
    setStrokeColor: 54,
    setFillColor: 55,
    setStrokeTransparent: 60,
    setFillTransparent: 61,
    showText: 44,
    showSpacedText: 45,
    nextLineShowText: 46,
    nextLineSetSpacingShowText: 47,
    shadingFill: 71,
    paintFormXObjectBegin: 74,
    paintFormXObjectEnd: 75,
    beginGroup: 76,
    endGroup: 77,
    paintImageXObject: 85,
    paintInlineImageXObject: 86,
    paintImageMaskXObject: 83,
    paintSolidColorImageMask: 89,
    paintImageXObjectRepeat: 88,
    paintImageMaskXObjectRepeat: 84,
    paintImageMaskXObjectGroup: 87,
    paintInlineImageXObjectGroup: 90,
    constructPath: 91,
    endPath: 29,
    stroke: 20,
    closeStroke: 21,
    fill: 22,
    eoFill: 23,
    fillStroke: 24,
    eoFillStroke: 25,
    closeFillStroke: 26,
    closeEOFillStroke: 27,
    clip: 28
  };

  const opList = {
    fnArray: [
      ops.restore, // 空スタック restore は安全無視
      ops.save,
      ops.setLineWidth,
      ops.setStrokeRGBColor,
      ops.setFillRGBColor,
      ops.constructPath, // clip のみ -> 無視されるべき
      ops.constructPath, // endPath -> 無視されるべき
      ops.constructPath, // fillStroke -> ベクター領域生成
      ops.setStrokeTransparent,
      ops.setFillTransparent,
      ops.restore,
      ops.paintFormXObjectBegin,
      ops.paintImageXObject,
      ops.paintFormXObjectEnd,
      ops.paintInlineImageXObject,
      ops.paintImageXObjectRepeat,
      ops.paintImageMaskXObjectRepeat,
      ops.paintImageMaskXObjectGroup,
      ops.paintInlineImageXObjectGroup,
      ops.beginGroup,
      ops.shadingFill,
      ops.endGroup
    ],
    argsArray: [
      [],
      [],
      [2],
      [0, 128, 1],
      [new Uint8ClampedArray([10, 20, 30])],
      [ops.clip, [[0, 0, 0, 1, 595, 842]]],
      [ops.endPath, [[0, 0, 0, 1, 100, 100]]],
      [ops.fillStroke, [[0, 100, 300, 1, 200, 300, 1, 200, 400, 4]]],
      [],
      [],
      [],
      [[100, 0, 0, 80, 50, 200]],
      ['img_1'],
      [],
      [{ width: 1, height: 1, kind: 2, data: new Uint8Array([255, 0, 0]) }],
      ['img_rep', 20, 20, [10, 10, 40, 10]],
      ['mask_rep', 15, 0, 0, 15, [10, 60]],
      [[{ transform: [30, 0, 0, 30, 200, 200] }]],
      [null, [{ transform: [25, 0, 0, 25, 300, 200] }]],
      [],
      [],
      []
    ]
  };

  const res = pageParser.extractVisualRegionsFromOperatorList(opList, {
    baseTransform: [1, 0, 0, 1, 0, 0],
    pageW: 595,
    pageH: 842,
    ops,
    shouldExtractRasterBitmap: true,
    resolveImageObj: id => (id === 'img_1' ? { width: 1, height: 1, kind: 3, data: new Uint8ClampedArray([1, 2, 3, 255]) } : null),
    hasInitialVisualContent: false
  });

  assert.strictEqual(res.hasVisualContent, true);
  const vectors = res.visualRegions.filter(r => r.kind === 'vector');
  const rasters = res.visualRegions.filter(r => r.kind === 'raster');
  assert.strictEqual(vectors.length, 1);
  assert.strictEqual(vectors[0].vectorPaths[0].strokeColor, '#008001');
  assert.strictEqual(vectors[0].vectorPaths[0].fillColor, '#0a141e');
  assert.strictEqual(rasters.length, 6);
  assert.ok(rasters[0].rasterImage && rasters[0].rasterImage.width === 1);
  assert.ok(rasters[1].rasterImage && rasters[1].rasterImage.data[0] === 255);
});

// =========================================================================
// 8. adapters/pdfjs-canvas-renderer.ts & pdfjs-adapter.ts: Canvas 境界・フォールバック
// =========================================================================

test('pdfjs-canvas-renderer: Node env & partial document stub without createElement', async () => {
  const noCanvasMod = loadTsModule('src/ts/pdf2md/adapters/pdfjs-canvas-renderer.ts', {
    globals: { OffscreenCanvas: undefined, document: undefined }
  });
  assert.strictEqual(noCanvasMod.canUseBrowserCanvas2D(), false);
  assert.strictEqual(noCanvasMod.createBrowserCanvas2D(32, 32), null);
  const factory = new noCanvasMod.WorkerSafeCanvasFactory();
  assert.throws(() => factory.create(0, 10), /Invalid canvas size/);
  assert.throws(() => factory.create(10, 10), /Canvas 2D context is not available/);

  const filterFactory = new noCanvasMod.WorkerSafeFilterFactory();
  assert.strictEqual(filterFactory.addFilter(), 'none');
  assert.strictEqual(filterFactory.addHCMFilter(), 'none');
  assert.strictEqual(filterFactory.addAlphaFilter(), 'none');
  assert.strictEqual(filterFactory.addLuminosityFilter(), 'none');
  assert.strictEqual(filterFactory.addHighlightHCMFilter(), 'none');
  filterFactory.destroy();

  // document が存在するが createElement がない場合も false
  const partialDocMod = loadTsModule('src/ts/pdf2md/adapters/pdfjs-canvas-renderer.ts', {
    globals: { OffscreenCanvas: undefined, document: {} }
  });
  assert.strictEqual(partialDocMod.canUseBrowserCanvas2D(), false);
  assert.strictEqual(partialDocMod.createBrowserCanvas2D(16, 16), null);

  // 空 bboxes のバッチ計画は Infinity を返さず fitsMaxDim=false
  const emptyPlan = noCanvasMod.computeBatchRegionRenderPlan([], 595, 842, 144);
  assert.strictEqual(emptyPlan.fitsMaxDim, false);
  assert.strictEqual(emptyPlan.uMinX, 0);
  assert.strictEqual(emptyPlan.unionPxW, 0);
});

test('pdfjs-canvas-renderer: renderBatchRegionsOnCanvas keeps slice bounds <= unionPxW/unionPxH (regression #5)', async () => {
  const getImageDataCalls = [];
  class MockOffscreenCanvas {
    constructor(width, height) {
      this.width = width;
      this.height = height;
    }
    getContext() {
      const self = this;
      return {
        fillStyle: '',
        fillRect() {},
        getImageData(sx, sy, sw, sh) {
          getImageDataCalls.push({ sx, sy, sw, sh, cw: self.width, ch: self.height });
          // 範囲外読み取りを厳格に検出
          if (sx < 0 || sy < 0 || sw <= 0 || sh <= 0 || sx + sw > self.width || sy + sh > self.height) {
            throw new RangeError(`getImageData out of bounds: (${sx},${sy},${sw},${sh}) vs (${self.width},${self.height})`);
          }
          return { width: sw, height: sh, data: new Uint8ClampedArray(sw * sh * 4) };
        }
      };
    }
  }

  const rendererMod = loadTsModule('src/ts/pdf2md/adapters/pdfjs-canvas-renderer.ts', {
    globals: { OffscreenCanvas: MockOffscreenCanvas, document: undefined }
  });

  const mockPage = {
    getViewport: opts => opts,
    render: () => ({ promise: Promise.resolve() })
  };

  // 右下隅に unionPxW - sx < 8 となる矩形（sx=96, unionPxW=100, sy=97, unionPxH=100）
  const edgePlan = {
    uMinX: 0,
    uMinY: 0,
    unionPxW: 100,
    unionPxH: 100,
    requestedScale: 1,
    fitsMaxDim: true,
    rects: [
      { ox: 0, oy: 0, pw: 40, ph: 30 },
      { ox: 96, oy: 97, pw: 4, ph: 3 }
    ]
  };
  const bitmaps = await rendererMod.renderBatchRegionsOnCanvas(mockPage, edgePlan);
  assert.ok(Array.isArray(bitmaps) && bitmaps.length === 2);
  assert.strictEqual(bitmaps[1].width, 4);
  assert.strictEqual(bitmaps[1].height, 3);
  assert.strictEqual(getImageDataCalls[1].sx + getImageDataCalls[1].sw, 100);
  assert.strictEqual(getImageDataCalls[1].sy + getImageDataCalls[1].sh, 100);

  // 単一描画 + render 例外時の null フォールバック + WorkerSafeCanvasFactory reset/destroy
  const singlePlan = rendererMod.computeSingleRegionRenderPlan([10, 20, 110, 120], 595, 842, 144);
  const singleBmp = await rendererMod.renderSingleRegionOnCanvas(mockPage, singlePlan);
  assert.ok(singleBmp && singleBmp.width === singlePlan.width);

  const failingPage = {
    getViewport: opts => opts,
    render: () => ({ promise: Promise.reject(new Error('render failed')) })
  };
  assert.strictEqual(await rendererMod.renderSingleRegionOnCanvas(failingPage, singlePlan), null);
  assert.strictEqual(await rendererMod.renderBatchRegionsOnCanvas(failingPage, edgePlan), null);

  const factory = new rendererMod.WorkerSafeCanvasFactory();
  const cObj = factory.create(10.2, 20.4);
  assert.strictEqual(cObj.canvas.width, 11);
  assert.strictEqual(cObj.canvas.height, 21);
  factory.reset(cObj, 30.1, 40.9);
  assert.strictEqual(cObj.canvas.width, 31);
  assert.strictEqual(cObj.canvas.height, 41);
  factory.destroy(cObj);
  assert.strictEqual(cObj.canvas, null);
  assert.strictEqual(cObj.context, null);
  factory.reset(cObj, 10, 10); // null 安全
  factory.destroy(cObj); // null 安全
});

test('pdfjs-canvas-renderer: falls back to document.createElement when OffscreenCanvas is unavailable', () => {
  const docMod = loadTsModule('src/ts/pdf2md/adapters/pdfjs-canvas-renderer.ts', {
    globals: {
      OffscreenCanvas: undefined,
      document: {
        createElement(tag) {
          assert.strictEqual(tag, 'canvas');
          return { width: 0, height: 0, getContext: () => ({ ok: true }) };
        }
      }
    }
  });
  assert.strictEqual(docMod.canUseBrowserCanvas2D(), true);
  const surface = docMod.createBrowserCanvas2D(24, 18);
  assert.ok(surface && surface.canvas.width === 24 && surface.canvas.height === 18);
});

test('pdfjs-adapter: open() does not fail when document exists without createElement (regression #7)', async () => {
  const adapterMod = loadTsModule('src/ts/pdf2md/adapters/pdfjs-adapter.ts', {
    globals: { OffscreenCanvas: undefined, document: {} }
  });
  const adapter = new adapterMod.PdfJsAdapter();
  const samplePdf = new Uint8Array(createSamplePdfBuffer());
  const session = await adapter.open(samplePdf);
  try {
    assert.strictEqual(session.pageCount, 2);
    const page1 = await session.parsePage(1);
    assert.ok(page1.textLines.length > 0);
  } finally {
    await session.close();
  }
});

// =========================================================================
// 9. orchestrator.ts: 名前正規化・シーケンス例外（キャンセル・空ページ・エラー回復・並列制限）
// =========================================================================

test('orchestrator: sanitizeBaseName edge cases', () => {
  assert.strictEqual(orchestratorMod.sanitizeBaseName('/path/to/My:Spec?.PDF'), 'My_Spec_');
  assert.strictEqual(orchestratorMod.sanitizeBaseName('C:\\dir\\a<b>c|d*e.pdf'), 'a_b_c_d_e');
  assert.strictEqual(orchestratorMod.sanitizeBaseName('.pdf'), 'document');
  assert.strictEqual(orchestratorMod.sanitizeBaseName('   '), 'document');
  assert.strictEqual(orchestratorMod.sanitizeBaseName('ctrl\x01name.pdf'), 'ctrl_name');
});

test('orchestrator: handles empty page list / 0-page document and closes session cleanly', async () => {
  let closed = false;
  const phases = [];
  const orch = new orchestratorMod.Pdf2MdOrchestrator({
    parser: {
      async open() {
        return {
          pageCount: 0,
          async parsePage() {
            throw new Error('should not parse');
          },
          async renderRegion() {
            throw new Error('should not render');
          },
          extractSvg() {
            return null;
          },
          async close() {
            closed = true;
          }
        };
      }
    },
    encoder: {
      async encode() {
        return new Uint8Array([1]);
      }
    }
  });

  const res = await orch.convert(new Uint8Array([1, 2, 3]), {
    sourceName: 'empty.pdf',
    includeMetadata: false,
    onProgress: p => phases.push(p.phase)
  });
  assert.strictEqual(closed, true);
  assert.strictEqual(res.metadata.total_pages, 0);
  assert.strictEqual(res.files.length, 1); // includeMetadata: false なので .md のみ
  assert.deepStrictEqual(phases, ['opening', 'building', 'done']);
});

test('orchestrator: abort during parser.open prioritizes AbortError over RangeError and closes session (regression #8)', async () => {
  const ctrl = new AbortController();
  let closed = false;
  const orch = new orchestratorMod.Pdf2MdOrchestrator({
    parser: {
      async open() {
        ctrl.abort();
        return {
          pageCount: 2,
          async parsePage() {
            throw new Error('should not run');
          },
          async renderRegion() {
            throw new Error('should not run');
          },
          extractSvg() {
            return null;
          },
          async close() {
            closed = true;
          }
        };
      }
    },
    encoder: {
      async encode() {
        return new Uint8Array([1]);
      }
    }
  });

  await assert.rejects(
    () => orch.convert(new Uint8Array([1]), { pages: [99], signal: ctrl.signal }),
    err => err && err.name === 'AbortError'
  );
  assert.strictEqual(closed, true, 'abort 時も必ず session.close() が呼ばれる');
});

test('orchestrator: propagates async encoder error, awaits pending encodes, and closes session', async () => {
  let closed = false;
  let cleanedPages = [];
  const orch = new orchestratorMod.Pdf2MdOrchestrator({
    parser: {
      async open() {
        return {
          pageCount: 2,
          async parsePage(pageNum) {
            return {
              page: pageNum,
              pageSize: { width: 595, height: 842 },
              textLines: [],
              visualRegions: [{ kind: 'raster', bbox: [50, 50, 200, 200] }],
              hasVisualContent: true
            };
          },
          async renderRegion() {
            return { width: 16, height: 16, data: new Uint8ClampedArray(16 * 16 * 4) };
          },
          extractSvg() {
            return null;
          },
          cleanupPage(p) {
            cleanedPages.push(p);
          },
          async close() {
            closed = true;
          }
        };
      }
    },
    encoder: {
      concurrency: 1,
      async warmup() {
        throw new Error('warmup failure is non-fatal');
      },
      async encode() {
        throw new Error('WASM encode boom');
      }
    }
  });

  await assert.rejects(
    () => orch.convert(new Uint8Array([1]), { sourceName: 'boom.pdf' }),
    /WASM encode boom/
  );
  assert.strictEqual(closed, true, 'エンコード例外時も session.close() が呼ばれる');
  assert.deepStrictEqual(cleanedPages, [1]);
});

test('orchestrator: uses batch renderRegions, falls back from null SVG to raster, and respects concurrency limit', async () => {
  let batchCalled = 0;
  let activeEncodes = 0;
  let maxActiveEncodes = 0;
  const streamed = [];
  const orch = new orchestratorMod.Pdf2MdOrchestrator({
    parser: {
      async open() {
        return {
          pageCount: 1,
          async parsePage() {
            return {
              page: 1,
              pageSize: { width: 595, height: 842 },
              textLines: [
                { text: 'Normal heading', bbox: [50, 40, 300, 65], fontSize: 18, fontName: 'F1', hasToUnicode: true },
                { text: '\u2211 \u222b \u2202x \u2200y \u221e', bbox: [50, 500, 220, 520], fontSize: 11, fontName: 'F1', hasToUnicode: true }
              ],
              // ベクター2点（1点目はSVG成功、2点目はSVG失敗→ラスタ化）+ 数式1点（ラスタ化）= SVG 1件 + ラスタ 2件
              visualRegions: [
                { kind: 'vector', bbox: [50, 100, 200, 180], vectorPaths: [{ bbox: [50, 100, 200, 180], commands: [{ op: 'M', coords: [50, 100] }] }] },
                { kind: 'vector', bbox: [50, 300, 200, 380], vectorPaths: [] }
              ],
              hasVisualContent: true
            };
          },
          async renderRegion() {
            throw new Error('batch renderRegions should be used for 2 raster targets');
          },
          async renderRegions(_pageNum, bboxes) {
            batchCalled += 1;
            return bboxes.map(() => ({ width: 20, height: 20, data: new Uint8ClampedArray(20 * 20 * 4) }));
          },
          extractSvg(_pageNum, bbox) {
            return bbox[1] < 200 ? '<svg></svg>' : null;
          },
          async close() {}
        };
      }
    },
    encoder: {
      concurrency: 1,
      async encode() {
        activeEncodes += 1;
        if (activeEncodes > maxActiveEncodes) maxActiveEncodes = activeEncodes;
        await new Promise(resolve => setTimeout(resolve, 5));
        activeEncodes -= 1;
        return new Uint8Array([0x52, 0x49, 0x46, 0x46]);
      }
    }
  });

  const res = await orch.convert(new Uint8Array([1]), {
    sourceName: 'multi.pdf',
    defaultImageFormat: 'webp',
    enableSvgExtraction: true,
    onAssetReady: async vf => {
      streamed.push(vf.path);
    }
  });
  assert.strictEqual(batchCalled, 1, '複数ラスタ対象は renderRegions で一括レンダリングされる');
  assert.ok(maxActiveEncodes <= 2, 'concurrency+1 上限内に収まる');
  assert.strictEqual(streamed.length, 3, 'SVG 1件 + WebP 2件が逐次出力される');
  assert.ok(streamed.some(p => p.endsWith('.svg')));
  assert.strictEqual(streamed.filter(p => p.endsWith('.webp')).length, 2);
  assert.strictEqual(res.files.length, 2, 'onAssetReady 使用時は md と metadata.json のみ');
});

// =========================================================================
// 10. adapters/pdfjs-adapter.ts: 失敗・空 PDF・不正ページ・バッチ/フォールバック・解放シーケンス
// =========================================================================

function createFakeCanvas2DGlobals(opts = {}) {
  const createSurface = (w, h) => {
    const width = Math.max(1, w || 1);
    const height = Math.max(1, h || 1);
    return {
      width,
      height,
      getContext(type) {
        if (type !== '2d') return null;
        if (opts.failGetContext) return null;
        return {
          save() {},
          restore() {},
          fillRect() {},
          clearRect() {},
          drawImage() {},
          getImageData(_x, _y, sw, sh) {
            const rw = Math.max(1, sw || width);
            const rh = Math.max(1, sh || height);
            return { data: new Uint8ClampedArray(rw * rh * 4), width: rw, height: rh };
          }
        };
      }
    };
  };
  return {
    OffscreenCanvas: function MockOffscreenCanvas(w, h) {
      return createSurface(w, h);
    },
    document: undefined
  };
}

function createSamplePdfWithRomanLabels() {
  const base = createSamplePdfBuffer().toString('ascii');
  // /Type /Catalog の直後に /PageLabels（ローマ数字 i, ii）を差し込んで xref を再構築
  const catalogTarget = '<< /Type /Catalog /Pages 2 0 R >>';
  const catalogWithLabels = '<< /Type /Catalog /Pages 2 0 R /PageLabels << /Nums [0 << /S /r >>] >> >>';
  const body = base.slice(0, base.indexOf('xref')).replace(catalogTarget, catalogWithLabels);
  const objMatches = [...body.matchAll(/^(\d+) 0 obj\n/gm)];
  const offsets = [0];
  for (const m of objMatches) offsets.push(m.index);
  const xrefOffset = Buffer.byteLength(body, 'ascii');
  let rebuilt = `${body}xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    rebuilt += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  rebuilt += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(rebuilt, 'ascii'));
}

test('pdfjs-adapter: getLoadedPdfObject resolves commonObjs (g_), objs, missing, and throws safely', () => {
  const adapterMod = loadTsModule('src/ts/pdf2md/adapters/pdfjs-adapter.ts');
  const page = {
    commonObjs: {
      has: id => id === 'g_img1',
      get: id => ({ id, kind: 'common' })
    },
    objs: {
      has: id => id === 'img2' || id === 'broken',
      get: id => {
        if (id === 'broken') throw new Error('corrupt obj');
        return { id, kind: 'local' };
      }
    }
  };
  assert.deepStrictEqual(adapterMod.getLoadedPdfObject(page, 'g_img1'), { id: 'g_img1', kind: 'common' });
  assert.deepStrictEqual(adapterMod.getLoadedPdfObject(page, 'img2'), { id: 'img2', kind: 'local' });
  assert.strictEqual(adapterMod.getLoadedPdfObject(page, 'missing'), null);
  assert.strictEqual(adapterMod.getLoadedPdfObject(page, 'broken'), null);
});

test('pdfjs-adapter: open() rejects on empty / invalid PDF and preserves caller Uint8Array', async () => {
  const adapterMod = loadTsModule('src/ts/pdf2md/adapters/pdfjs-adapter.ts');
  const adapter = new adapterMod.PdfJsAdapter({
    forceSoftwareRasterizer: true,
    cMapUrl: path.join(ROOT, 'node_modules', 'pdfjs-dist', 'cmaps') + '/',
    standardFontDataUrl: path.join(ROOT, 'node_modules', 'pdfjs-dist', 'standard_fonts') + '/'
  });

  await assert.rejects(() => adapter.open(new Uint8Array(0)), '空 PDF で reject すること');
  await assert.rejects(() => adapter.open(new Uint8Array([0x41, 0x42, 0x43])), '不正バイト列で reject すること');

  const samplePdf = new Uint8Array(createSamplePdfBuffer());
  const originalLen = samplePdf.byteLength;
  const session = await adapter.open(samplePdf);
  try {
    assert.strictEqual(samplePdf.byteLength, originalLen, '呼び出し元バッファが detach されないこと');
    assert.strictEqual(session.pageCount, 2);
    // 不正ページ番号（0 / 範囲外）は reject しキャッシュを汚さない
    await assert.rejects(() => session.parsePage(0));
    await assert.rejects(() => session.parsePage(99));

    const p1 = await session.parsePage(1);
    const p2 = await session.parsePage(2);
    assert.ok(p1.textLines.length > 0);
    assert.ok(p2.visualRegions.length > 0);

    // renderRegion: rawPage 省略時は内部で parsePage してソフトラスタライザへ到達
    const bmp1 = await session.renderRegion(1, [70, 200, 190, 280], 72);
    assert.ok(bmp1.width > 0 && bmp1.height > 0);

    // renderRegions: 空配列・1件・複数件（forceSoftwareRasterizer 経路）
    assert.deepStrictEqual(await session.renderRegions(1, [], 72, p1), []);
    const oneBmp = await session.renderRegions(1, [[70, 200, 130, 240]], 72, p1);
    assert.strictEqual(oneBmp.length, 1);
    const multiBmp = await session.renderRegions(
      1,
      [
        [70, 200, 130, 240],
        [140, 200, 200, 240]
      ],
      72,
      p1
    );
    assert.strictEqual(multiBmp.length, 2);

    // extractSvg: ベクター図形のある Page 2 で SVG を返し、空領域で null を返す
    const svg = session.extractSvg(2, [70, 150, 370, 370], p2);
    assert.ok(svg === null || svg.includes('<svg'));
    assert.strictEqual(session.extractSvg(1, [0, 0, 10, 10], p1), null);

    // cleanupPage: 存在するページ・存在しないページともに安全
    session.cleanupPage(1);
    session.cleanupPage(999);
  } finally {
    await session.close();
    // 二重 close() の冪等性
    await session.close();
  }
});

test('pdfjs-adapter: PdfJsDocumentSession batch Canvas render, fallback, cleanup error tolerance, and idempotent close', async () => {
  const adapterMod = loadTsModule('src/ts/pdf2md/adapters/pdfjs-adapter.ts', {
    globals: createFakeCanvas2DGlobals()
  });

  let getPageCalls = 0;
  let cleanupCalls = 0;
  let destroyCalls = 0;
  let failRenderOnce = false;

  const mockPage = {
    getViewport({ scale }) {
      return { width: 0, height: 0, scale, transform: null };
    },
    async getTextContent() {
      return { items: [] };
    },
    async getOperatorList() {
      return { fnArray: [], argsArray: [] };
    },
    render() {
      if (failRenderOnce) {
        return { promise: Promise.reject(new Error('canvas render failed')) };
      }
      return { promise: Promise.resolve() };
    },
    cleanup() {
      cleanupCalls += 1;
      throw new Error('cleanup boom');
    }
  };

  const mockDoc = {
    numPages: 0,
    async getPage() {
      getPageCalls += 1;
      return mockPage;
    },
    async destroy() {
      destroyCalls += 1;
    }
  };

  const session = new adapterMod.PdfJsDocumentSession(mockDoc, false);
  assert.strictEqual(session.pageCount, 0);

  // parsePage はデフォルトサイズ (595x842) とデフォルト transform へフォールバックしキャッシュする
  const parsed = await session.parsePage(1);
  assert.deepStrictEqual(parsed.pageSize, { width: 595, height: 842 });
  await session.parsePage(1);
  assert.strictEqual(getPageCalls, 1, '同一ページは pageCache から再利用されること');

  // 単一 Canvas レンダリング成功経路
  const singleCanvas = await session.renderRegion(1, [10, 10, 90, 70], 72, parsed);
  assert.ok(singleCanvas.width > 0 && singleCanvas.height > 0);

  // 複数バッチ Canvas レンダリング成功経路
  const batchCanvas = await session.renderRegions(
    1,
    [
      [10, 10, 70, 50],
      [90, 10, 150, 50]
    ],
    72,
    parsed
  );
  assert.strictEqual(batchCanvas.length, 2);

  // バッチ Canvas が失敗（null 返却）→ 個別 renderRegion → ソフトラスタライザへフォールバック
  failRenderOnce = true;
  const fallbackBatch = await session.renderRegions(
    1,
    [
      [10, 10, 70, 50],
      [90, 10, 150, 50]
    ],
    72,
    parsed
  );
  assert.strictEqual(fallbackBatch.length, 2);
  assert.ok(fallbackBatch[0].width > 0 && fallbackBatch[1].width > 0);

  // close() は page.cleanup() の例外を握りつぶして完了し、二重 close() で destroy() を 1 回だけ呼ぶ
  await session.close();
  await session.close();
  assert.strictEqual(cleanupCalls, 1, 'close() でキャッシュ済みページの cleanup() が呼ばれること');
  assert.strictEqual(destroyCalls, 1, '二重 close() でも doc.destroy() は 1 回のみ呼ばれること');
});

test('pdfjs-adapter: inspectPdfPageLabels handles plain PDF, distinct /PageLabels PDF, and invalid bytes', async () => {
  const adapterMod = loadTsModule('src/ts/pdf2md/adapters/pdfjs-adapter.ts');

  const plainInfo = await adapterMod.inspectPdfPageLabels(new Uint8Array(createSamplePdfBuffer()));
  assert.strictEqual(plainInfo.totalPages, 2);
  assert.strictEqual(plainInfo.hasDistinctPageLabels, false);
  assert.strictEqual(plainInfo.pageLabels, null);

  const romanInfo = await adapterMod.inspectPdfPageLabels(createSamplePdfWithRomanLabels());
  assert.strictEqual(romanInfo.totalPages, 2);
  assert.strictEqual(romanInfo.hasDistinctPageLabels, true);
  assert.deepStrictEqual(romanInfo.pageLabels, ['i', 'ii']);

  await assert.rejects(() => adapterMod.inspectPdfPageLabels(new Uint8Array([0, 1, 2])));
});

// =========================================================================
// 11. node-entry.ts: リソース解決・片側欠損/末尾区切り回帰・異常系・worker_threads シーケンス
// =========================================================================

test('node-entry: resolvePdfJsResourceDirs handles partial missing dirs & trailing slashes (regressions)', () => {
  const nodeEntry = loadTsModule('src/ts/pdf2md/node-entry.ts', {
    globals: { __dirname: path.join(ROOT, 'src', 'ts', 'pdf2md') }
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lucivo-pdf2md-res-'));
  try {
    // 1) cmaps のみ存在し standard_fonts が欠損 → standardFontDataUrl は node_modules へ独立フォールバック
    const customCmaps = path.join(tmpDir, 'cmaps');
    fs.mkdirSync(customCmaps, { recursive: true });
    const partial = nodeEntry.resolvePdfJsResourceDirs(tmpDir);
    assert.strictEqual(partial.cMapUrl, `${customCmaps}/`, '存在する cmaps は assetDir 側を採用');
    assert.ok(
      partial.standardFontDataUrl && partial.standardFontDataUrl.includes('pdfjs-dist'),
      '欠損した standard_fonts は node_modules/pdfjs-dist へ独立フォールバックすること'
    );
    assert.ok(!partial.cMapUrl.endsWith('//') && !partial.cMapUrl.endsWith('\\/'));

    // 2) 両方存在する場合、assetDir 側をそのまま末尾スラッシュ付きで返す
    const customFonts = path.join(tmpDir, 'standard_fonts');
    fs.mkdirSync(customFonts, { recursive: true });
    const both = nodeEntry.resolvePdfJsResourceDirs(tmpDir);
    assert.strictEqual(both.cMapUrl, `${customCmaps}/`);
    assert.strictEqual(both.standardFontDataUrl, `${customFonts}/`);

    // 3) resolveWasmFilePath: assetDir 直接配置ヒットと node_modules フォールバック
    const directWasm = path.join(tmpDir, 'webp_enc.wasm');
    fs.writeFileSync(directWasm, Buffer.from([0x00, 0x61, 0x73, 0x6d]));
    assert.strictEqual(nodeEntry.resolveWasmFilePath(tmpDir, 'webp_enc.wasm'), directWasm);
    assert.ok(nodeEntry.resolveWasmFilePath(tmpDir, 'jxl_enc.wasm').includes('@jsquash'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('node-entry: resolveDefaultAssetDir prefers bundled dir when webp_enc.wasm exists', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lucivo-pdf2md-bundled-'));
  try {
    const bundledPdf2Md = path.join(tmpDir, 'pdf2md');
    fs.mkdirSync(bundledPdf2Md, { recursive: true });
    fs.writeFileSync(path.join(bundledPdf2Md, 'webp_enc.wasm'), Buffer.from([0x00, 0x61, 0x73, 0x6d]));

    const nodeEntry = loadTsModule('src/ts/pdf2md/node-entry.ts', {
      globals: { __dirname: tmpDir }
    });
    assert.strictEqual(nodeEntry.resolveDefaultAssetDir(), bundledPdf2Md);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('node-entry: convertPdfBufferInNode & inspectPdfPageLabelsInNode error & abort handling', async () => {
  const nodeEntry = loadTsModule('src/ts/pdf2md/node-entry.ts', {
    globals: { __dirname: path.join(ROOT, 'src', 'ts', 'pdf2md') }
  });

  await assert.rejects(() => nodeEntry.convertPdfBufferInNode(new Uint8Array(0)), '空 PDF で reject すること');
  await assert.rejects(
    () => nodeEntry.inspectPdfPageLabelsInNode(new Uint8Array([0x01, 0x02])),
    '不正 PDF の inspectPdfPageLabelsInNode は reject すること'
  );

  // 事前キャンセル済み AbortSignal で AbortError を送出
  const ctrl = new AbortController();
  ctrl.abort();
  await assert.rejects(
    () => nodeEntry.convertPdfBufferInNode(new Uint8Array(createSamplePdfBuffer()), { signal: ctrl.signal }),
    err => err && err.name === 'AbortError'
  );
});

test('node-entry: setupNodeWorkerIfApplicable handles success, cancel, error, and main-thread no-op', async () => {
  const nodeEntry = loadTsModule('src/ts/pdf2md/node-entry.ts', {
    globals: { __dirname: path.join(ROOT, 'src', 'ts', 'pdf2md') }
  });

  // メインスレッド時は null（何もしない）
  assert.strictEqual(nodeEntry.setupNodeWorkerIfApplicable({ isMainThread: true }), null);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lucivo-pdf2md-worker-'));
  const samplePath = path.join(tmpDir, 'sample.pdf');
  fs.writeFileSync(samplePath, createSamplePdfBuffer());

  try {
    // 1) 正常変換シーケンス: progress + result メッセージ送信
    const okMessages = [];
    const okPromise = nodeEntry.setupNodeWorkerIfApplicable({
      isMainThread: false,
      parentPort: {
        on() {},
        postMessage(msg) { okMessages.push(msg); }
      },
      workerData: {
        lucivoPdf2MdWorker: true,
        pdfPath: samplePath,
        sourceName: 'sample.pdf',
        defaultImageFormat: 'webp',
        pages: [1]
      }
    });
    assert.ok(okPromise, 'ワーカー実行 Promise が返ること');
    await okPromise;
    assert.ok(okMessages.some(m => m.type === 'progress'), 'progress メッセージが送信されること');
    const resMsg = okMessages.find(m => m.type === 'result');
    assert.ok(resMsg && resMsg.result && typeof resMsg.result.markdown === 'string');

    // 2) cancel メッセージ受信で AbortError を error メッセージとして通知
    const cancelMessages = [];
    let onMessageHandler = null;
    const cancelPromise = nodeEntry.setupNodeWorkerIfApplicable({
      isMainThread: false,
      parentPort: {
        on(ev, fn) { if (ev === 'message') onMessageHandler = fn; },
        postMessage(msg) { cancelMessages.push(msg); }
      },
      workerData: {
        lucivoPdf2MdWorker: true,
        pdfPath: samplePath,
        sourceName: 'sample.pdf'
      }
    });
    assert.strictEqual(typeof onMessageHandler, 'function');
    onMessageHandler({ type: 'cancel' });
    await cancelPromise;
    const cancelErr = cancelMessages.find(m => m.type === 'error');
    assert.ok(cancelErr && cancelErr.name === 'AbortError', 'cancel 受信時に AbortError を通知すること');

    // 3) 存在しない PDF パスで error メッセージを通知
    const errMessages = [];
    const errPromise = nodeEntry.setupNodeWorkerIfApplicable({
      isMainThread: false,
      parentPort: {
        on() {},
        postMessage(msg) { errMessages.push(msg); }
      },
      workerData: {
        lucivoPdf2MdWorker: true,
        pdfPath: path.join(tmpDir, 'nonexistent.pdf'),
        sourceName: 'nonexistent.pdf'
      }
    });
    await errPromise;
    const failErr = errMessages.find(m => m.type === 'error');
    assert.ok(failErr && failErr.message.length > 0, '読込失敗時に error メッセージを通知すること');

    // 4) parentPort / workerData 欠落・無関係メッセージ・wt 例外時は安全にスキップ
    assert.strictEqual(nodeEntry.setupNodeWorkerIfApplicable({ isMainThread: false, parentPort: null }), null);
    assert.strictEqual(
      nodeEntry.setupNodeWorkerIfApplicable({ isMainThread: false, parentPort: { on() {} }, workerData: {} }),
      null
    );
    const noopMessages = [];
    let noopHandler = null;
    const noopPromise = nodeEntry.setupNodeWorkerIfApplicable({
      isMainThread: false,
      parentPort: {
        on(ev, fn) { if (ev === 'message') noopHandler = fn; },
        postMessage(msg) { noopMessages.push(msg); }
      },
      workerData: {
        lucivoPdf2MdWorker: true,
        pdfPath: samplePath,
        sourceName: 'sample.pdf',
        pages: [1]
      }
    });
    noopHandler(null);
    noopHandler({ type: 'ping' });
    await noopPromise;
    assert.ok(noopMessages.some(m => m.type === 'result'), 'defaultImageFormat 省略時と無関係メッセージ時も正常完了すること');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('pdfjs-adapter & node-entry: CanvasFactory branch, missing cleanup/destroy, and isolated fs fallback', async () => {
  // PdfJsAdapter: browser Canvas2D 利用可能時の CanvasFactory / FilterFactory 付与と、cleanup/destroy 未定義時の安全性
  const adapterMod = loadTsModule('src/ts/pdf2md/adapters/pdfjs-adapter.ts', {
    globals: createFakeCanvas2DGlobals()
  });
  assert.strictEqual(adapterMod.getLoadedPdfObject({}, 'g_none'), null);
  assert.strictEqual(adapterMod.getLoadedPdfObject({}, 'none'), null);

  const adapter = new adapterMod.PdfJsAdapter({ forceSoftwareRasterizer: false });
  const session = await adapter.open(new Uint8Array(createSamplePdfBuffer()));
  try {
    assert.strictEqual(session.pageCount, 2);
  } finally {
    await session.close();
  }

  const minimalSession = new adapterMod.PdfJsDocumentSession(
    {
      numPages: 1,
      async getPage() {
        return {
          getViewport() { return { width: 595, height: 842, transform: [1, 0, 0, -1, 0, 842] }; },
          async getTextContent() { return { items: [] }; },
          async getOperatorList() { return { fnArray: [], argsArray: [] }; }
        };
      }
    },
    true
  );
  await minimalSession.parsePage(1);
  minimalSession.cleanupPage(1);
  await minimalSession.close();

  // node-entry: node_modules が見つからない隔離ディレクトリでの findRepoRoot 終端 & 未存在リソースの undefined 返却
  const isolatedTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lucivo-isolated-'));
  try {
    const isolatedEntry = loadTsModule('src/ts/pdf2md/node-entry.ts', {
      globals: { __dirname: isolatedTmp }
    });
    const dirs = isolatedEntry.resolvePdfJsResourceDirs(isolatedTmp);
    assert.strictEqual(dirs.cMapUrl, undefined);
    assert.strictEqual(dirs.standardFontDataUrl, undefined);
    assert.strictEqual(isolatedEntry.resolveDefaultAssetDir(), path.join(isolatedTmp, 'pdf2md'));
  } finally {
    fs.rmSync(isolatedTmp, { recursive: true, force: true });
  }
});

(async () => {
  for (const item of asyncTests) {
    try {
      await item.promise;
      passed += 1;
    } catch (err) {
      err.message = `[${item.name}] ${err.message}`;
      throw err;
    }
  }
  console.log(`PASS: tests/pdf2md-unit-and-edge.test.cjs (${passed} tests)`);
})().catch(err => {
  console.error(err);
  process.exit(1);
});
