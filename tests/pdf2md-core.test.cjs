/**
 * tests/pdf2md-core.test.cjs
 *
 * PDF to Markdown 変換コアパイプライン・WASM 画像エンコーダ・PDF.js アダプタ・配布境界の単体テスト
 * （FR-PDF2MD-001〜007, ARC-PDF2MD-001〜006, DD-PDF2MD-010〜080, TC-PDF2MD-010〜014）。
 * 実行: node tests/pdf2md-core.test.cjs
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { createSamplePdfBuffer } = require('./helpers/sample-pdf.cjs');

const ROOT = path.join(__dirname, '..');

function loadPdf2MdNodeModule() {
  const built = esbuild.buildSync({
    entryPoints: [path.join(ROOT, 'src', 'ts', 'pdf2md', 'node-entry.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: ['node20'],
    write: false
  });
  const code = built.outputFiles[0].text;
  const mod = { exports: {} };
  const fakeDir = path.join(ROOT, 'src', 'ts', 'pdf2md');
  const fakeFile = path.join(fakeDir, 'node-entry.js');
  const fn = new Function('module', 'exports', 'require', '__dirname', '__filename', code);
  fn(mod, mod.exports, require, fakeDir, fakeFile);
  return mod.exports;
}

(async () => {
  const pdf2md = loadPdf2MdNodeModule();

  // TC-PDF2MD-010: IR v1.0 スキーマと Evaluator のテキスト確実性判定・文字化け検知・読み順分類
  {
    const rawPage = {
      page: 1,
      pageSize: { width: 595, height: 842 },
      textLines: [
        // 読み順逆順で入力しても座標順に整列されることを確認
        {
          text: '1. 番号付きリスト項目',
          bbox: [72, 180, 320, 194],
          fontSize: 11,
          fontName: 'F1',
          hasToUnicode: true
        },
        {
          text: '第1章 概要と目的',
          bbox: [72, 60, 360, 84],
          fontSize: 20,
          fontName: 'F1',
          hasToUnicode: true
        },
        {
          text: '確実にテキスト抽出できる通常の本文段落です。',
          bbox: [72, 110, 480, 124],
          fontSize: 11,
          fontName: 'F1',
          hasToUnicode: true
        },
        {
          text: '文字化け領域 \uFFFD\uFFFD\uE001\uE002',
          bbox: [72, 240, 420, 260],
          fontSize: 11,
          fontName: 'F2',
          hasToUnicode: false
        },
        {
          text: '∑ ∫ ∂x ∀y ∈ ℝ ∞ ≠ ≤ ≥',
          bbox: [72, 300, 350, 320],
          fontSize: 11,
          fontName: 'F3',
          hasToUnicode: true
        },
        {
          text: '項目A   値1   備考1',
          bbox: [72, 370, 500, 384],
          fontSize: 10.5,
          fontName: 'F1',
          hasToUnicode: true,
          columnGaps: 2
        },
        {
          text: '項目B   値2   備考2',
          bbox: [72, 388, 500, 402],
          fontSize: 10.5,
          fontName: 'F1',
          hasToUnicode: true,
          columnGaps: 2
        }
      ],
      visualRegions: [
        {
          kind: 'vector',
          bbox: [100, 460, 380, 580],
          vectorPaths: [
            {
              bbox: [100, 460, 380, 580],
              commands: [
                { op: 'M', coords: [100, 460] },
                { op: 'L', coords: [380, 460] },
                { op: 'L', coords: [380, 580] },
                { op: 'Z', coords: [] }
              ],
              strokeColor: '#2563eb',
              fillColor: '#eff6ff',
              lineWidth: 2
            }
          ]
        }
      ]
    };

    const pageIr = pdf2md.evaluatePage(rawPage, {
      sourceName: 'spec.pdf',
      defaultImageFormat: 'webp',
      enableSvgExtraction: true
    });

    assert.strictEqual(pageIr.schema_version, '1.0');
    assert.strictEqual(pageIr.source_name, 'spec.pdf');
    assert.strictEqual(pageIr.blocks.length, 7);

    // 1. 見出し L1
    assert.strictEqual(pageIr.blocks[0].id, 'p001_b001');
    assert.strictEqual(pageIr.blocks[0].evaluation.extraction_mode, 'text');
    assert.strictEqual(pageIr.blocks[0].evaluation.semantic_type, 'heading');
    assert.strictEqual(pageIr.blocks[0].evaluation.heading_level, 1);
    assert.strictEqual(pageIr.blocks[0].content, '第1章 概要と目的');

    // 2. 段落
    assert.strictEqual(pageIr.blocks[1].evaluation.extraction_mode, 'text');
    assert.strictEqual(pageIr.blocks[1].evaluation.semantic_type, 'paragraph');

    // 3. 番号付きリスト
    assert.strictEqual(pageIr.blocks[2].evaluation.extraction_mode, 'text');
    assert.strictEqual(pageIr.blocks[2].evaluation.semantic_type, 'list_item');
    assert.strictEqual(pageIr.blocks[2].evaluation.list_ordered, true);
    assert.strictEqual(pageIr.blocks[2].content, '番号付きリスト項目');

    // 4. 文字化けフォールバック
    assert.strictEqual(pageIr.blocks[3].evaluation.extraction_mode, 'image');
    assert.strictEqual(pageIr.blocks[3].evaluation.ocr_status, 'pending');
    assert.strictEqual(pageIr.blocks[3].evaluation.reason, 'garbled_text');
    assert.strictEqual(pageIr.blocks[3].evaluation.preferred_format, 'webp');

    // 5. 数式・特殊記号フォールバック
    assert.strictEqual(pageIr.blocks[4].evaluation.extraction_mode, 'image');
    assert.strictEqual(pageIr.blocks[4].evaluation.ocr_status, 'pending');
    assert.strictEqual(pageIr.blocks[4].evaluation.reason, 'formula_or_symbol');

    // 6. 複雑表フォールバック
    assert.strictEqual(pageIr.blocks[5].evaluation.extraction_mode, 'image');
    assert.strictEqual(pageIr.blocks[5].evaluation.ocr_status, 'pending');
    assert.strictEqual(pageIr.blocks[5].evaluation.reason, 'complex_table');

    // 7. 純粋ベクター図形 SVG
    assert.strictEqual(pageIr.blocks[6].evaluation.extraction_mode, 'image');
    assert.strictEqual(pageIr.blocks[6].evaluation.ocr_status, 'optional');
    assert.strictEqual(pageIr.blocks[6].evaluation.reason, 'vector_figure');
    assert.strictEqual(pageIr.blocks[6].evaluation.preferred_format, 'svg');

    // 7b. 近接・横並びの図形部品と周辺ラベルは細切れにせず 1 枚の画像へ統合される
    const fragmentedDiagramIr = pdf2md.evaluatePage({
      page: 2,
      pageSize: { width: 595, height: 842 },
      textLines: [
        { text: '図解タイトル', bbox: [72, 60, 260, 84], fontSize: 18, fontName: 'F1', hasToUnicode: true },
        { text: 'ノードA', bbox: [90, 210, 140, 224], fontSize: 10, fontName: 'F1', hasToUnicode: true },
        { text: 'ノードB', bbox: [240, 210, 290, 224], fontSize: 10, fontName: 'F1', hasToUnicode: true }
      ],
      visualRegions: [
        { kind: 'vector', bbox: [80, 190, 160, 250] },
        { kind: 'vector', bbox: [190, 190, 310, 250] }
      ]
    }, {
      sourceName: 'diagram.pdf',
      defaultImageFormat: 'jxl',
      enableSvgExtraction: true
    });
    const diagImages = fragmentedDiagramIr.blocks.filter(b => b.evaluation.extraction_mode === 'image');
    assert.strictEqual(diagImages.length, 1, '近接・横並びの図形部品とラベルは 1 枚の画像に統合される');
    assert.strictEqual(diagImages[0].evaluation.preferred_format, 'jxl');

    // 7c. 横長スライドや複数図版が混在する複雑ページはページ丸ごと 1 枚画像（complex_layout）にフォールバックする
    const slideIr = pdf2md.evaluatePage({
      page: 3,
      pageSize: { width: 960, height: 540 },
      textLines: [
        { text: 'システム全体構成', bbox: [40, 30, 360, 60], fontSize: 22, fontName: 'F1', hasToUnicode: true },
        { text: '左カラムの説明文です。', bbox: [40, 120, 420, 140], fontSize: 11, fontName: 'F1', hasToUnicode: true },
        { text: '右カラムの説明文です。', bbox: [500, 120, 880, 140], fontSize: 11, fontName: 'F1', hasToUnicode: true }
      ],
      visualRegions: [
        { kind: 'raster', bbox: [40, 200, 420, 460] },
        { kind: 'raster', bbox: [500, 200, 880, 460] }
      ]
    }, {
      sourceName: 'slide.pdf',
      defaultImageFormat: 'jxl',
      enableSvgExtraction: true
    });
    assert.strictEqual(slideIr.blocks.length, 1, '複雑な横長スライドはページ丸ごと 1 枚画像にフォールバックする');
    assert.strictEqual(slideIr.blocks[0].evaluation.extraction_mode, 'image');
    assert.strictEqual(slideIr.blocks[0].evaluation.reason, 'complex_layout');
    assert.deepStrictEqual(slideIr.blocks[0].bbox, [0, 0, 960, 540]);
  }

  // TC-PDF2MD-011: Markdown Builder の構文出力・OCR 連携 <img> 属性・metadata.json 出力
  {
    const sampleIrPages = [
      {
        schema_version: '1.0',
        source_name: 'test.pdf',
        page: 1,
        page_size: { width: 595, height: 842 },
        blocks: [
          {
            id: 'p001_b001',
            bbox: [72, 50, 520, 80],
            reading_order: 1,
            parser_meta: { type: 'text', font_size: 20, has_tounicode: true, garbled_ratio: 0 },
            evaluation: { extraction_mode: 'text', semantic_type: 'heading', heading_level: 1 },
            content: '第1章 概要'
          },
          {
            id: 'p001_b002',
            bbox: [72, 100, 400, 115],
            reading_order: 2,
            parser_meta: { type: 'text', font_size: 11, has_tounicode: true, garbled_ratio: 0 },
            evaluation: { extraction_mode: 'text', semantic_type: 'list_item', list_ordered: false },
            content: '箇条書きA'
          },
          {
            id: 'p001_b003',
            bbox: [72, 140, 520, 310],
            reading_order: 3,
            parser_meta: { type: 'text', has_tounicode: false, garbled_ratio: 0.45 },
            evaluation: {
              extraction_mode: 'image',
              ocr_status: 'pending',
              reason: 'garbled_text',
              preferred_format: 'jxl'
            },
            asset: {
              path: './assets/p001_b003.jxl',
              format: 'jxl',
              width: 900,
              height: 340
            }
          }
        ]
      }
    ];

    const { markdown, metadata } = pdf2md.buildMarkdownAndMetadata(sampleIrPages, {
      sourceName: 'test.pdf',
      markdownFileName: 'test.md',
      defaultImageFormat: 'jxl'
    });

    assert.ok(markdown.startsWith('# 第1章 概要\n\n- 箇条書きA\n\n<img '), 'FR-FILEIO-006 準拠の空行整形');
    assert.ok(markdown.includes('src="./assets/p001_b003.jxl"'));
    assert.ok(markdown.includes('data-ocr-status="pending"'));
    assert.ok(markdown.includes('data-reason="garbled_text"'));
    assert.ok(markdown.includes('data-page="1"'));
    assert.ok(markdown.includes('data-bbox="72,140,520,310"'));
    assert.ok(markdown.endsWith('\n'));

    assert.strictEqual(metadata.summary.text_blocks, 2);
    assert.strictEqual(metadata.summary.image_blocks, 1);
    assert.strictEqual(metadata.summary.ocr_pending_blocks, 1);
    assert.strictEqual(metadata.ocr_targets.length, 1);
    assert.strictEqual(metadata.ocr_targets[0].path, './assets/p001_b003.jxl');
  }

  // TC-PDF2MD-012: WASM Image Encoder（Lossless WebP / JPEG XL）とベクター SVG 抽出
  {
    const w = 16;
    const h = 16;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      rgba[i * 4] = (i * 13) & 0xff;
      rgba[i * 4 + 1] = (i * 7) & 0xff;
      rgba[i * 4 + 2] = 200;
      rgba[i * 4 + 3] = 255;
    }

    const encoder = new pdf2md.WasmImageEncoder(async fileName => {
      const wasmPath =
        fileName === 'webp_enc.wasm'
          ? path.join(ROOT, 'node_modules', '@jsquash', 'webp', 'codec', 'enc', 'webp_enc.wasm')
          : path.join(ROOT, 'node_modules', '@jsquash', 'jxl', 'codec', 'enc', 'jxl_enc.wasm');
      return fs.promises.readFile(wasmPath);
    });

    const webpBytes = await encoder.encode({ width: w, height: h, data: rgba }, 'webp', { lossless: true });
    assert.ok(webpBytes instanceof Uint8Array && webpBytes.byteLength > 20);
    // RIFF....WEBP シグネチャ確認
    assert.strictEqual(Buffer.from(webpBytes.subarray(0, 4)).toString('ascii'), 'RIFF');
    assert.strictEqual(Buffer.from(webpBytes.subarray(8, 12)).toString('ascii'), 'WEBP');

    const jxlBytes = await encoder.encode({ width: w, height: h, data: rgba }, 'jxl', { lossless: true });
    assert.ok(jxlBytes instanceof Uint8Array && jxlBytes.byteLength > 10);
    // JPEG XL codestream (0xFF 0x0A) または container box シグネチャ確認
    const isCodestream = jxlBytes[0] === 0xff && jxlBytes[1] === 0x0a;
    const isContainer =
      jxlBytes[0] === 0x00 &&
      jxlBytes[1] === 0x00 &&
      jxlBytes[2] === 0x00 &&
      jxlBytes[3] === 0x0c &&
      jxlBytes[4] === 0x4a &&
      jxlBytes[5] === 0x58 &&
      jxlBytes[6] === 0x4c &&
      jxlBytes[7] === 0x20;
    assert.ok(isCodestream || isContainer, '正規の JPEG XL バイナリヘッダを持つ');

    const svg = pdf2md.extractVectorRegionSvg([90, 100, 310, 220], {
      page: 1,
      pageSize: { width: 595, height: 842 },
      textLines: [],
      visualRegions: [
        {
          kind: 'vector',
          bbox: [90, 100, 310, 220],
          vectorPaths: [
            {
              bbox: [90, 100, 310, 220],
              commands: [
                { op: 'M', coords: [90, 100] },
                { op: 'L', coords: [310, 220] }
              ],
              strokeColor: '#1e293b',
              fillColor: 'none',
              lineWidth: 2
            }
          ]
        }
      ]
    });
    assert.ok(svg && svg.startsWith('<svg ') && svg.includes('viewBox='), '有効なベクター SVG を生成');
  }

  // TC-PDF2MD-013: Orchestrator + PDF.js Adapter による実 PDF 変換・進捗・キャンセル・ZIP 生成
  {
    const samplePdf = new Uint8Array(createSamplePdfBuffer());
    const progressEvents = [];
    const result = await pdf2md.convertPdfBufferInNode(samplePdf, {
      sourceName: 'sample-report.pdf',
      onProgress: p => progressEvents.push(p)
    });

    assert.strictEqual(result.markdownPath, 'sample-report.md');
    assert.strictEqual(result.metadata.total_pages, 2);
    assert.ok(result.markdown.includes('# Chapter 1 Overview'), '1ページ目の見出しを抽出');
    assert.ok(result.markdown.includes('Reliable embedded text paragraph'), '1ページ目の本文を抽出');
    assert.ok(result.markdown.includes('- First reliable list item'), '箇条書きを抽出');
    assert.ok(result.markdown.includes('## Section 2 Architecture Diagram'), '2ページ目の見出しを抽出');
    assert.ok(result.markdown.includes('.jxl"'), '既定では1ページ目のラスタ画像を JPEG XL で切り出し');
    assert.ok(result.markdown.includes('.svg"'), '2ページ目の純粋ベクター図を SVG で切り出し');
    assert.ok(progressEvents.some(p => p.phase === 'parsing' && p.totalPages === 2), '進捗通知が発火');

    const webpResult = await pdf2md.convertPdfBufferInNode(samplePdf, {
      sourceName: 'sample-report.pdf',
      defaultImageFormat: 'webp'
    });
    assert.ok(webpResult.markdown.includes('.webp"'), 'defaultImageFormat: webp 指定時は可逆 WebP で切り出し');

    // ZIP パッケージ生成とエントリ検証
    const zipBytes = pdf2md.buildZipArchive(result.files);
    assert.strictEqual(zipBytes[0], 0x50); // 'P'
    assert.strictEqual(zipBytes[1], 0x4b); // 'K'
    const entries = pdf2md.readStoredZipEntries(zipBytes);
    const paths = entries.map(e => e.path);
    assert.ok(paths.includes('sample-report.md'));
    assert.ok(paths.includes('metadata.json'));
    assert.ok(paths.some(p => p.startsWith('assets/') && p.endsWith('.jxl')));
    assert.ok(paths.some(p => p.startsWith('assets/') && p.endsWith('.svg')));

    // キャンセル（AbortController）動作確認
    const abortCtrl = new AbortController();
    abortCtrl.abort();
    await assert.rejects(
      () =>
        pdf2md.convertPdfBufferInNode(samplePdf, {
          sourceName: 'aborted.pdf',
          signal: abortCtrl.signal
        }),
      err => err && err.name === 'AbortError'
    );

    // ページ範囲パース（空欄・単一・範囲・カンマ区切り・全角正規化・異常入力）
    assert.deepStrictEqual(pdf2md.parsePageRangeInput(''), { ok: true, pages: null });
    assert.deepStrictEqual(pdf2md.parsePageRangeInput('  '), { ok: true, pages: null });
    assert.deepStrictEqual(pdf2md.parsePageRangeInput('2'), { ok: true, pages: [2] });
    assert.deepStrictEqual(pdf2md.parsePageRangeInput('3, 1-2, 2, 5'), { ok: true, pages: [1, 2, 3, 5] });
    assert.deepStrictEqual(pdf2md.parsePageRangeInput('１〜２、４', 3), { ok: true, pages: [1, 2] });
    assert.deepStrictEqual(pdf2md.parsePageRangeInput('5-3'), { ok: false, error: 'reversed_range' });
    assert.deepStrictEqual(pdf2md.parsePageRangeInput('abc'), { ok: false, error: 'invalid_syntax' });
    assert.deepStrictEqual(pdf2md.parsePageRangeInput('0-2'), { ok: false, error: 'invalid_syntax' });
    assert.deepStrictEqual(pdf2md.parsePageRangeInput('10-12', 5), { ok: false, error: 'out_of_range' });

    // ページ指定変換（2ページ目のみ）
    const page2Only = await pdf2md.convertPdfBufferInNode(samplePdf, {
      sourceName: 'sample-report.pdf',
      pages: [2]
    });
    assert.strictEqual(page2Only.metadata.total_pages, 1);
    assert.strictEqual(page2Only.metadata.pages[0].page, 2);
    assert.ok(!page2Only.markdown.includes('# Chapter 1 Overview'), '1ページ目は含めない');
    assert.ok(page2Only.markdown.includes('## Section 2 Architecture Diagram'), '2ページ目のみ抽出');
    assert.ok(page2Only.markdown.includes('data-page="2"'), '元のページ番号 data-page=2 を維持');
    assert.ok(page2Only.files.some(f => f.path.startsWith('assets/p002_') && f.path.endsWith('.svg')));

    // 範囲外ページのみ指定した場合は RangeError
    await assert.rejects(
      () =>
        pdf2md.convertPdfBufferInNode(samplePdf, {
          sourceName: 'sample-report.pdf',
          pages: [99]
        }),
      err => err && err.name === 'RangeError'
    );
  }

  // TC-PDF2MD-014: 提供チャネル境界・常駐 app.js 非混入・第三者ライセンス定義の確認
  {
    const appMeta = esbuild.buildSync({
      entryPoints: [path.join(ROOT, 'src', 'ts', 'app.ts')],
      bundle: true,
      format: 'iife',
      metafile: true,
      write: false,
      define: {
        __LUCIVO_VERSION__: '"1.4.0"',
        __LUCIVO_CHANNEL__: '"web"',
        __LUCIVO_PRESENT_MODES__: '[]',
        __LUCIVO_STYLE_FONTS__: 'true',
        __LUCIVO_STRUCTURIZR__: 'true',
        __LUCIVO_PDF2MD__: 'true',
        __LUCIVO_BUNDLED_SAMPLES__: 'false',
        __LUCIVO_SAMPLES_REF__: '"main"'
      }
    });
    const appInputs = Object.keys(appMeta.metafile.inputs);
    assert.ok(
      !appInputs.some(p => p.includes('pdfjs-dist') || p.includes('@jsquash') || p.includes('src/ts/pdf2md/')),
      '常駐 app.js に pdfjs-dist / @jsquash / pdf2md コアが一切混入しない（NFR-006）'
    );

    const buildAppSrc = fs.readFileSync(path.join(ROOT, 'tools', 'build-app.cjs'), 'utf8');
    assert.ok(buildAppSrc.includes("__LUCIVO_PDF2MD__: JSON.stringify(channel === 'web')"));
    assert.ok(buildAppSrc.includes('PDF2MD_LICENSES.txt'));

    for (const pkg of ['pdfjs-dist', '@jsquash/webp', '@jsquash/jxl']) {
      const pkgJson = JSON.parse(
        fs.readFileSync(path.join(ROOT, 'node_modules', pkg, 'package.json'), 'utf8')
      );
      assert.strictEqual(pkgJson.license, 'Apache-2.0', `${pkg} が MIT 互換の Apache-2.0 である`);
    }
  }

  // TC-PDF2MD-015: ページ欠落防止（全面ベクター保持・非白紙救済・Form XObject / clip パス・ストリーミング出力）
  {
    // 1. 単純な外周枠（1パス・areaRatio>=0.92）は除外しつつ、パス多数の全面ベクター図面は保持される
    const densePaths = Array.from({ length: 8 }, (_, idx) => ({
      bbox: [10, 10 + idx * 100, 585, 90 + idx * 100],
      commands: [
        { op: 'M', coords: [10, 10 + idx * 100] },
        { op: 'L', coords: [585, 90 + idx * 100] }
      ],
      strokeColor: '#000000',
      fillColor: 'none',
      lineWidth: 1
    }));
    const denseVectorIr = pdf2md.evaluatePage(
      {
        page: 21,
        pageSize: { width: 595, height: 842 },
        textLines: [],
        visualRegions: [{ kind: 'vector', bbox: [5, 5, 590, 837], vectorPaths: densePaths }],
        hasVisualContent: true
      },
      { sourceName: 'manual.pdf', defaultImageFormat: 'jxl', enableSvgExtraction: true }
    );
    assert.strictEqual(denseVectorIr.blocks.length, 1, 'パス多数の全面ベクター図面が除外されない');

    const simpleFrameOnlyIr = pdf2md.evaluatePage(
      {
        page: 22,
        pageSize: { width: 595, height: 842 },
        textLines: [],
        visualRegions: [{ kind: 'vector', bbox: [0, 0, 595, 842], vectorPaths: [densePaths[0]] }],
        hasVisualContent: false
      },
      { sourceName: 'manual.pdf', defaultImageFormat: 'jxl', enableSvgExtraction: true }
    );
    assert.strictEqual(simpleFrameOnlyIr.blocks.length, 0, '外周枠のみで非白紙フラグ偽のページは空のまま');

    // 2. 描画命令がある非白紙ページが blocks=[] になった場合、ページ丸ごとフォールバック画像で救済される
    const rescuedIr = pdf2md.evaluatePage(
      {
        page: 23,
        pageSize: { width: 595, height: 842 },
        textLines: [],
        visualRegions: [],
        hasVisualContent: true
      },
      { sourceName: 'manual.pdf', defaultImageFormat: 'jxl', enableSvgExtraction: true }
    );
    assert.strictEqual(rescuedIr.blocks.length, 1, '非白紙ページはフォールバック画像 1 ブロックで救済される');
    assert.strictEqual(rescuedIr.blocks[0].evaluation.extraction_mode, 'image');
    assert.strictEqual(rescuedIr.blocks[0].evaluation.reason, 'complex_layout');
    assert.strictEqual(rescuedIr.blocks[0].evaluation.ocr_status, 'pending');

    // 3. Form XObject（/Matrix で配置された画像）+ 全面クリッピングパス（W n）を含む PDF が欠落しない
    const imgHex = 'ff8040'.repeat(4) + '>';
    const formStream = 'q 1 0 0 1 0 0 cm /Im1 Do Q';
    const pageContent = 'q 0 0 595 842 re W n /Fm1 Do Q';
    const objs = [
      '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
      '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
      '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Fm1 4 0 R >> >> /Contents 6 0 R >>\nendobj\n',
      `4 0 obj\n<< /Type /XObject /Subtype /Form /BBox [0 0 1 1] /Matrix [220 0 0 140 80 500] /Resources << /XObject << /Im1 5 0 R >> >> /Length ${Buffer.byteLength(formStream, 'ascii')} >>\nstream\n${formStream}\nendstream\nendobj\n`,
      `5 0 obj\n<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length ${Buffer.byteLength(imgHex, 'ascii')} >>\nstream\n${imgHex}\nendstream\nendobj\n`,
      `6 0 obj\n<< /Length ${Buffer.byteLength(pageContent, 'ascii')} >>\nstream\n${pageContent}\nendstream\nendobj\n`
    ];
    let formPdfStr = '%PDF-1.4\n';
    const formOffsets = [0];
    for (const o of objs) {
      formOffsets.push(Buffer.byteLength(formPdfStr, 'ascii'));
      formPdfStr += o;
    }
    const formXref = Buffer.byteLength(formPdfStr, 'ascii');
    formPdfStr += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objs.length; i += 1) {
      formPdfStr += `${String(formOffsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    formPdfStr += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${formXref}\n%%EOF\n`;
    const formPdfRes = await pdf2md.convertPdfBufferInNode(Buffer.from(formPdfStr, 'ascii'), {
      sourceName: 'form-xobject.pdf',
      defaultImageFormat: 'webp'
    });
    assert.strictEqual(formPdfRes.metadata.total_pages, 1);
    assert.ok(
      formPdfRes.metadata.pages[0].blocks.length >= 1,
      'Form XObject + 全面 clip パス内の画像が欠落せず抽出される'
    );
    assert.ok(formPdfRes.markdown.includes('<img src="./assets/p001_b001.webp"'));

    // 4. onAssetReady ストリーミング出力フック（アセットが逐次コールバックされ result.files に残らない）
    const samplePdf = createSamplePdfBuffer();
    const streamedAssets = [];
    const streamedRes = await pdf2md.convertPdfBufferInNode(samplePdf, {
      sourceName: 'streamed.pdf',
      onAssetReady: async vf => {
        streamedAssets.push(vf.path);
      }
    });
    assert.ok(streamedAssets.some(p => p.startsWith('assets/') && p.endsWith('.jxl')));
    assert.ok(streamedAssets.some(p => p.startsWith('assets/') && p.endsWith('.svg')));
    assert.deepStrictEqual(
      streamedRes.files.map(f => f.path).sort(),
      ['metadata.json', 'streamed.md'],
      'onAssetReady 指定時は result.files にアセット本体を溜め込まない'
    );

    // 5. VS Code ホストの単一ファイル逐次書き出し（パストラバーサル拒否確認含む）
    const os = require('os');
    const {
      writeSingleVirtualFile,
      parsePageRangeInputByLabels: hostParseByLabels,
      validatePageRangeInputSyntax: hostValidateSyntax,
      formatPhysicalPageSummary: hostFormatSummary
    } = require('../vscode-extension/src/pdf2md-host.cjs');
    const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'lucivo-pdf2md-stream-'));
    try {
      const written = await writeSingleVirtualFile(tmpDir, {
        path: 'assets/p001_b001.svg',
        text: '<svg></svg>',
        mimeType: 'image/svg+xml'
      });
      assert.strictEqual(await fs.promises.readFile(written, 'utf8'), '<svg></svg>');
      await assert.rejects(
        () => writeSingleVirtualFile(tmpDir, { path: '../escape.txt', text: 'ng' }),
        /Invalid virtual file path/
      );
    } finally {
      await fs.promises.rm(tmpDir, { recursive: true, force: true });
    }

    // 6. /PageLabels（文書内ページ番号）の判定・解決・物理ページ要約フォーマット
    assert.strictEqual(pdf2md.hasDistinctPageLabels(null, 10), false);
    assert.strictEqual(pdf2md.hasDistinctPageLabels(['1', '2', '3'], 3), false);
    const manualLabels = ['', '', 'i', 'ii', 'iii', 'iv', '1', '2', '3', '4', '5'];
    assert.strictEqual(pdf2md.hasDistinctPageLabels(manualLabels, manualLabels.length), true);

    // 本文 "1-3" → 物理ページ 7, 8, 9（前付け 6 ページ分オフセット）
    const bodyRange = pdf2md.parsePageRangeInputByLabels('1-3', manualLabels);
    assert.deepStrictEqual(bodyRange, { ok: true, pages: [7, 8, 9] });
    assert.strictEqual(pdf2md.formatPhysicalPageSummary(bodyRange.pages), '7-9');

    // ローマ数字 "ii-iv, 5" → 物理ページ 4, 5, 6, 11
    const mixedRange = pdf2md.parsePageRangeInputByLabels('ii-iv, 5', manualLabels);
    assert.deepStrictEqual(mixedRange, { ok: true, pages: [4, 5, 6, 11] });
    assert.strictEqual(pdf2md.formatPhysicalPageSummary(mixedRange.pages), '4-6, 11');

    // 上限超過クランプ（"4-100" → 物理 10-11）、逆順エラー（"5-2"）、範囲外（"99"）
    assert.deepStrictEqual(pdf2md.parsePageRangeInputByLabels('4-100', manualLabels), { ok: true, pages: [10, 11] });
    assert.deepStrictEqual(pdf2md.parsePageRangeInputByLabels('5-2', manualLabels), { ok: false, error: 'reversed_range' });
    assert.deepStrictEqual(pdf2md.parsePageRangeInputByLabels('99', manualLabels), { ok: false, error: 'out_of_range' });

    // VS Code ホスト側ヘルパーの一致確認
    assert.deepStrictEqual(hostParseByLabels('1-3', manualLabels), { ok: true, pages: [7, 8, 9] });
    assert.strictEqual(hostFormatSummary([7, 8, 9]), '7-9');
    assert.deepStrictEqual(hostValidateSyntax('i-iv, 1-100'), { ok: true });
    assert.deepStrictEqual(hostValidateSyntax('10-5'), { ok: false, error: 'reversed_range' });

    // /PageLabels なしの通常 PDF では hasDistinctPageLabels=false
    const plainInfo = await pdf2md.inspectPdfPageLabelsInNode(samplePdf);
    assert.strictEqual(plainInfo.totalPages, 2);
    assert.strictEqual(plainInfo.hasDistinctPageLabels, false);
    assert.strictEqual(plainInfo.pageLabels, null);

    // 7. ランニングヘッダー左右テキスト + 本文テキスト + 図 1 点のページがページ丸ごと画像化されない（#642）
    const manualPageIr = pdf2md.evaluatePage(
      {
        page: 99,
        pageSize: { width: 595, height: 842 },
        textLines: [
          { text: 'CHAPTER 3: 動作モード', bbox: [70, 48, 220, 62], fontSize: 10, fontName: 'F1', hasToUnicode: true },
          { text: 'MB9D560 Series', bbox: [420, 48, 525, 62], fontSize: 10, fontName: 'F1', hasToUnicode: true },
          { text: '3. 動作説明', bbox: [70, 120, 240, 138], fontSize: 16, fontName: 'F1', hasToUnicode: true },
          { text: 'モード制御部の動作について示します。', bbox: [70, 420, 480, 434], fontSize: 11, fontName: 'F1', hasToUnicode: true }
        ],
        visualRegions: [
          {
            kind: 'vector',
            bbox: [90, 170, 500, 340],
            vectorPaths: [
              {
                bbox: [90, 170, 500, 340],
                commands: [
                  { op: 'M', coords: [90, 170] },
                  { op: 'L', coords: [500, 340] }
                ],
                strokeColor: '#000000',
                fillColor: 'none',
                lineWidth: 1
              }
            ]
          }
        ],
        hasVisualContent: true
      },
      { sourceName: 'HM_MB9D560.pdf', defaultImageFormat: 'jxl', enableSvgExtraction: true }
    );
    assert.ok(
      manualPageIr.blocks.some(b => b.evaluation.extraction_mode === 'text' && (b.content || '').includes('モード制御部の動作')),
      'ヘッダー左右テキストがあっても本文テキストがページ丸ごと画像化へ巻き込まれない'
    );
    assert.ok(
      manualPageIr.blocks.some(b => b.evaluation.extraction_mode === 'image'),
      '図表ブロック自体は切り出し画像として保持される'
    );

    // 8. 余白付き単純ページ外周枠（塗りなし・面積比約72%）は除外され、内部テキストが抽出される
    const framedNoticeIr = pdf2md.evaluatePage(
      {
        page: 2,
        pageSize: { width: 595, height: 842 },
        textLines: [
          { text: 'ご注意書き', bbox: [260, 58, 335, 71], fontSize: 12, fontName: 'F1', hasToUnicode: true },
          { text: '本資料に記載されている内容は予告なく変更することがあります。', bbox: [70, 92, 520, 102], fontSize: 9, fontName: 'F1', hasToUnicode: true }
        ],
        visualRegions: [
          {
            kind: 'vector',
            bbox: [60, 42, 534, 805],
            vectorPaths: [
              {
                bbox: [60, 42, 534, 805],
                commands: [
                  { op: 'M', coords: [60, 42] },
                  { op: 'L', coords: [534, 42] },
                  { op: 'L', coords: [534, 805] },
                  { op: 'L', coords: [60, 805] },
                  { op: 'Z', coords: [] }
                ],
                strokeColor: '#000000',
                fillColor: 'none',
                lineWidth: 1
              }
            ]
          }
        ],
        hasVisualContent: true
      },
      { sourceName: 'manual.pdf', defaultImageFormat: 'webp', enableSvgExtraction: true }
    );
    assert.strictEqual(
      framedNoticeIr.blocks.filter(b => b.evaluation.extraction_mode === 'image').length,
      0,
      '余白付き単純ページ外周枠（塗りなし）は図形として画像化されない'
    );
    assert.ok(
      framedNoticeIr.blocks.some(b => b.evaluation.extraction_mode === 'text' && (b.content || '').includes('ご注意書き')),
      '外周枠内のテキストが正常に抽出される'
    );

    // 9. 1つのストロークパスにまとめられたヘッダー・フッター水平罫線、フッター小ロゴ、
    //    および同一行でX降順出現するテキストを含む実 PDF が過剰に画像化されない
    const combinedRulesStream = [
      // 1つの constructPath (S) にヘッダー横線 (y=792 PDF = y=50 top) とフッター横線 (y=56 PDF = y=786 top)
      '0.09 0.22 0.62 RG 1 w 48 792 m 547 792 l 48 56 m 547 56 l S',
      // フッター帯の小規模ベクターロゴ (y=36..48 PDF = y=794..806 top)
      '0.09 0.22 0.62 rg 260 36 72 12 re f',
      // 本文テキスト
      '0 g BT /F1 16 Tf 50 680 Td (1. Overview) Tj ET',
      '0 g BT /F1 11 Tf 50 640 Td (This body paragraph must stay as text.) Tj ET',
      // 同一行でX降順に出現するヘッダー文字列 ("M32C")
      '0 g BT /F1 10 Tf 78 804 Td (C) Tj ET',
      '0 g BT /F1 10 Tf 71 804 Td (2) Tj ET',
      '0 g BT /F1 10 Tf 64 804 Td (3) Tj ET',
      '0 g BT /F1 10 Tf 54 804 Td (M) Tj ET'
    ].join('\n');
    const ruleObjs = [
      '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
      '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
      '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
      '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
      `5 0 obj\n<< /Length ${Buffer.byteLength(combinedRulesStream, 'ascii')} >>\nstream\n${combinedRulesStream}\nendstream\nendobj\n`
    ];
    let rulePdfStr = '%PDF-1.4\n';
    const ruleOffsets = [0];
    for (const o of ruleObjs) {
      ruleOffsets.push(Buffer.byteLength(rulePdfStr, 'ascii'));
      rulePdfStr += o;
    }
    const ruleXref = Buffer.byteLength(rulePdfStr, 'ascii');
    rulePdfStr += `xref\n0 ${ruleObjs.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= ruleObjs.length; i += 1) {
      rulePdfStr += `${String(ruleOffsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    rulePdfStr += `trailer\n<< /Size ${ruleObjs.length + 1} /Root 1 0 R >>\nstartxref\n${ruleXref}\n%%EOF\n`;
    const rulePdfRes = await pdf2md.convertPdfBufferInNode(Buffer.from(rulePdfStr, 'ascii'), {
      sourceName: 'manual-rules.pdf',
      defaultImageFormat: 'webp'
    });
    assert.strictEqual(
      rulePdfRes.metadata.summary.image_blocks,
      0,
      'ヘッダー・フッターまとめ罫線とフッター小ロゴが誤って画像化されない'
    );
    assert.ok(
      rulePdfRes.markdown.includes('This body paragraph must stay as text.'),
      'まとめ罫線の間の本文テキストがそのまま抽出される'
    );
    assert.ok(
      rulePdfRes.markdown.includes('M32C') || rulePdfRes.markdown.includes('M 3 2 C'),
      'X降順出現の同一行テキストが左から右の順序で統合される'
    );
  }

  // TC-PDF2MD-017: 目次階層化・折り返し結合・番号付きリスト開始番号維持・見出し階層補正・反復ヘッダー/フッター除去
  {
    // 1. 目次ページ（CHAPTER + 1. + 1.1. + 1.1.1. + 2行折り返し + ページ跨ぎ + 中間ページ階層統一）
    const tocPage1 = pdf2md.evaluatePage(
      {
        page: 5,
        pageSize: { width: 595, height: 842 },
        textLines: [
          { text: 'MB9D560 Series', bbox: [400, 44, 524, 61], fontSize: 16, fontName: 'F1', hasToUnicode: true },
          { text: '目次', bbox: [71, 85, 107, 104], fontSize: 18, fontName: 'F1', hasToUnicode: true },
          { text: 'CHAPTER 4: リセット........................................... 63', bbox: [71, 121, 524, 133], fontSize: 11, fontName: 'F1', hasToUnicode: true },
          { text: '1. 概要 ...................................................... 64', bbox: [93, 140, 524, 151], fontSize: 10.6, fontName: 'F1', hasToUnicode: true },
          { text: '3. 動作説明 .................................................. 69', bbox: [93, 158, 524, 169], fontSize: 10.6, fontName: 'F1', hasToUnicode: true },
          { text: '3.1. リセット要因 ............................................ 70', bbox: [116, 174, 524, 184], fontSize: 10, fontName: 'F1', hasToUnicode: true },
          { text: '3.1.1. パワーオンリセット .................................... 71', bbox: [130, 188, 524, 198], fontSize: 9.5, fontName: 'F1', hasToUnicode: true },
          { text: '4.7. ウォッチドッグリセット監視起動 CPU 選択レジスタ (SYSC_WRBOOTCPUSEL)', bbox: [116, 204, 520, 214], fontSize: 10, fontName: 'F1', hasToUnicode: true },
          { text: '............................................................. 120', bbox: [146, 216, 524, 226], fontSize: 10, fontName: 'F1', hasToUnicode: true },
          { text: '6.49. 現在値バッファレジスタ(MVAIDUTHB)/現在値', bbox: [116, 760, 520, 770], fontSize: 10, fontName: 'F1', hasToUnicode: true },
          { text: 'MN708-00001-1v0-J FUJITSU SEMICONDUCTOR LIMITED iii', bbox: [71, 788, 524, 799], fontSize: 10, fontName: 'F1', hasToUnicode: true }
        ],
        visualRegions: []
      },
      { sourceName: 'manual.pdf', defaultImageFormat: 'webp', enableSvgExtraction: true }
    );
    const tocPage2 = pdf2md.evaluatePage(
      {
        page: 6,
        pageSize: { width: 595, height: 842 },
        textLines: [
          { text: 'MB9D560 Series', bbox: [400, 44, 524, 61], fontSize: 16, fontName: 'F1', hasToUnicode: true },
          { text: 'しきい値レジスタ(MVAIDUTH) ................................. 2916', bbox: [130, 74, 524, 84], fontSize: 10, fontName: 'F1', hasToUnicode: true },
          { text: '3.1.8. ソフトウェアウォッチドッグ ............................ 78', bbox: [130, 90, 524, 100], fontSize: 9.5, fontName: 'F1', hasToUnicode: true },
          { text: '_______', bbox: [112, 102, 140, 107], fontSize: 5, fontName: 'F1', hasToUnicode: true },
          { text: '4. レジスタ一覧 ............................................. 103', bbox: [93, 112, 524, 123], fontSize: 10.6, fontName: 'F1', hasToUnicode: true },
          { text: 'MN708-00001-1v0-J FUJITSU SEMICONDUCTOR LIMITED iv', bbox: [71, 788, 524, 799], fontSize: 10, fontName: 'F1', hasToUnicode: true }
        ],
        visualRegions: []
      },
      { sourceName: 'manual.pdf', defaultImageFormat: 'webp', enableSvgExtraction: true }
    );
    const bodyPage1 = pdf2md.evaluatePage(
      {
        page: 43,
        pageSize: { width: 595, height: 842 },
        textLines: [
          { text: 'CHAPTER 1: 概要', bbox: [71, 39, 156, 49], fontSize: 10, fontName: 'F1', hasToUnicode: true },
          { text: 'MB9D560 Series', bbox: [400, 44, 524, 61], fontSize: 16, fontName: 'F1', hasToUnicode: true },
          { text: 'CHAPTER 1: 概要', bbox: [71, 82, 233, 101], fontSize: 18, fontName: 'F1', hasToUnicode: true },
          { text: '１． 最初のリスト項目の 1 行目であり、', bbox: [71, 140, 480, 151], fontSize: 10.5, fontName: 'F1', hasToUnicode: true },
          { text: '２行目に折り返された継続テキストです。', bbox: [86, 154, 420, 165], fontSize: 10.5, fontName: 'F1', hasToUnicode: true },
          { text: '途中に挟まる説明段落です。', bbox: [71, 190, 320, 201], fontSize: 10.5, fontName: 'F1', hasToUnicode: true },
          { text: '4. 途切れた後の番号維持リスト', bbox: [71, 220, 360, 231], fontSize: 10.5, fontName: 'F1', hasToUnicode: true },
          { text: 'MN708-00001-1v0-J FUJITSU SEMICONDUCTOR LIMITED 1', bbox: [71, 788, 524, 799], fontSize: 10, fontName: 'F1', hasToUnicode: true }
        ],
        visualRegions: []
      },
      { sourceName: 'manual.pdf', defaultImageFormat: 'webp', enableSvgExtraction: true }
    );
    const bodyPage2 = pdf2md.evaluatePage(
      {
        page: 44,
        pageSize: { width: 595, height: 842 },
        textLines: [
          { text: 'CHAPTER 1: 概要', bbox: [71, 39, 156, 49], fontSize: 10, fontName: 'F1', hasToUnicode: true },
          { text: '1. 概要', bbox: [71, 53, 105, 63], fontSize: 10, fontName: 'F1', hasToUnicode: true },
          { text: 'MB9D560 Series', bbox: [400, 44, 524, 61], fontSize: 16, fontName: 'F1', hasToUnicode: true },
          { text: '1. 概要', bbox: [71, 78, 131, 95], fontSize: 16, fontName: 'F1', hasToUnicode: true },
          { text: '1.1. 機能概要', bbox: [71, 120, 178, 137], fontSize: 16, fontName: 'F1', hasToUnicode: true },
          { text: '1.1.1. 詳細仕様', bbox: [71, 160, 198, 177], fontSize: 16, fontName: 'F1', hasToUnicode: true },
          { text: '32 ビットマ', bbox: [71, 200, 150, 211], fontSize: 11, fontName: 'F1', hasToUnicode: true },
          { text: 'イクロコントローラです。', bbox: [71, 214, 240, 225], fontSize: 11, fontName: 'F1', hasToUnicode: true },
          { text: 'MN708-00001-1v0-J FUJITSU SEMICONDUCTOR LIMITED 2', bbox: [71, 788, 524, 799], fontSize: 10, fontName: 'F1', hasToUnicode: true }
        ],
        visualRegions: []
      },
      { sourceName: 'manual.pdf', defaultImageFormat: 'webp', enableSvgExtraction: true }
    );
    const bodyPage3 = pdf2md.evaluatePage(
      {
        page: 45,
        pageSize: { width: 595, height: 842 },
        textLines: [
          { text: 'CHAPTER 1: 概要', bbox: [71, 39, 156, 49], fontSize: 10, fontName: 'F1', hasToUnicode: true },
          { text: '1. 概要', bbox: [71, 53, 105, 63], fontSize: 10, fontName: 'F1', hasToUnicode: true },
          { text: 'MB9D560 Series', bbox: [400, 44, 524, 61], fontSize: 16, fontName: 'F1', hasToUnicode: true },
          { text: '次ページの本文です。', bbox: [71, 110, 240, 121], fontSize: 11, fontName: 'F1', hasToUnicode: true },
          { text: 'MN708-00001-1v0-J FUJITSU SEMICONDUCTOR LIMITED 3', bbox: [71, 788, 524, 799], fontSize: 10, fontName: 'F1', hasToUnicode: true }
        ],
        visualRegions: []
      },
      { sourceName: 'manual.pdf', defaultImageFormat: 'webp', enableSvgExtraction: true }
    );

    const docPages = [tocPage1, tocPage2, bodyPage1, bodyPage2, bodyPage3];
    pdf2md.postProcessDocumentPages(docPages);
    const { markdown } = pdf2md.buildMarkdownAndMetadata(docPages, {
      sourceName: 'manual.pdf',
      markdownFileName: 'manual.md',
      defaultImageFormat: 'webp'
    });

    // 反復ヘッダー・フッターが除去されていること（本文見出し ## 1. 概要 は残る）
    assert.ok(!markdown.includes('MB9D560 Series'), '毎ページのランニングヘッダーが自動除去される');
    assert.ok(!markdown.includes('FUJITSU SEMICONDUCTOR LIMITED'), '毎ページのランニングフッターが自動除去される');
    assert.strictEqual(
      (markdown.match(/CHAPTER 1: 概要/g) || []).length,
      1,
      '章柱の CHAPTER 1: 概要 は除去され、本文の # CHAPTER 1: 概要 だけが残る'
    );

    // 目次が案 A の階層リスト・CommonMark エスケープ・折り返し結合・装飾除去で出力されること
    assert.ok(markdown.includes('- **CHAPTER 4: リセット** ... 63'), '目次の CHAPTER が強調トップ階層になる');
    assert.ok(markdown.includes('  - 1\\. 概要 ... 64'), '目次の 1. 項目が CommonMark ネスト <ol> 回避でエスケープされる');
    assert.ok(markdown.includes('    - 3.1. リセット要因 ... 70\n      - 3.1.1. パワーオンリセット ... 71'), '目次小項目が 1 段落に潰れず階層改行される');
    assert.ok(
      markdown.includes('    - 4.7. ウォッチドッグリセット監視起動 CPU 選択レジスタ (SYSC_WRBOOTCPUSEL) ... 120'),
      '目次 2 行目のリーダー・ページ番号が親項目に結合される'
    );
    assert.ok(
      markdown.includes('    - 6.49. 現在値バッファレジスタ(MVAIDUTHB)/現在値しきい値レジスタ(MVAIDUTH) ... 2916'),
      'ページ跨ぎの目次折り返しが結合される'
    );
    assert.ok(
      markdown.includes('      - 3.1.8. ソフトウェアウォッチドッグ ... 78\n  - 4\\. レジスタ一覧 ... 103'),
      'CHAPTER を含まない中間目次ページでも階層インデントが統一され、装飾記号のみ行が除外される'
    );

    // 番号付きリストの折り返し結合・開始番号維持
    assert.ok(
      markdown.includes('1. 最初のリスト項目の 1 行目であり、２行目に折り返された継続テキストです。'),
      '全角番号付きリストの 2 行折り返しが 1 項目に結合される'
    );
    assert.ok(markdown.includes('\n\n4. 途切れた後の番号維持リスト'), '段落を挟んだ後でも元の番号 4. が維持される');

    // 本文見出しの階層補正と CJK 改行結合
    assert.ok(markdown.includes('# CHAPTER 1: 概要'), '章扉が H1 になる');
    assert.ok(markdown.includes('## 1. 概要'), '本文の 1. 見出しが除去されず H2 で残る');
    assert.ok(markdown.includes('### 1.1. 機能概要'), '同フォントサイズでも 1.1. が H3 に補正される');
    assert.ok(markdown.includes('#### 1.1.1. 詳細仕様'), '同フォントサイズでも 1.1.1. が H4 に補正される');
    assert.ok(markdown.includes('32 ビットマイクロコントローラです。'), 'CJK 改行連結で不要な半角スペースが入らない');
  }

  console.log('pdf2md-core tests passed (TC-PDF2MD-010〜014, 017)');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
