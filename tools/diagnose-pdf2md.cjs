#!/usr/bin/env node
/**
 * tools/diagnose-pdf2md.cjs
 *
 * 任意の PDF に対して Lucivo の pdf2md パイプライン（PdfJsAdapter + evaluatePage）を実行し、
 * テキスト／画像ブロック集計、丸ごと画像化ページ一覧、指定ページのパス・フォント詳細、
 * およびサンプル変換出力を行うローカル診断 CLI。
 *
 * 使い方:
 *   node tools/diagnose-pdf2md.cjs <pdfPath> [options]
 *
 * オプション:
 *   --pages <spec>     対象ページ（例: "2, 7, 27-30"。未指定時は全ページ）
 *   --detail           各ページのテキスト行・ベクターパス・IR ブロック詳細を表示
 *   --whole-pages      テキスト 0 件で丸ごと画像化されたページの一覧を表示
 *   --fonts            各ページの pdf.js フォント属性（missingFile 等）を表示
 *   --convert <dir>    指定ディレクトリへ Markdown / metadata.json / assets を出力
 *   --format <fmt>     画像形式（webp | jxl。既定: webp）
 *   -h, --help         使い方を表示
 */
'use strict';

const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');

function printHelp() {
  console.log([
    'Usage: node tools/diagnose-pdf2md.cjs <pdfPath> [options]',
    '',
    'Options:',
    '  --pages <spec>     Target pages (e.g. "2,7,27-30"). Defaults to all pages.',
    '  --detail           Print text line samples, vector paths, and IR blocks per page.',
    '  --whole-pages      List pages rendered as a single whole-page image with 0 text blocks.',
    '  --fonts            Inspect pdf.js font object properties (name, missingFile, etc.).',
    '  --convert <dir>    Run full conversion and write output files to <dir>.',
    '  --format <fmt>     Image format for evaluation/conversion: webp | jxl (default: webp).',
    '  -h, --help         Show this help.'
  ].join('\n'));
}

function parseCliArgs(argv) {
  const opts = {
    pdfPath: null,
    pagesSpec: null,
    detail: false,
    wholePages: false,
    fonts: false,
    convertDir: null,
    format: 'webp',
    help: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--detail') {
      opts.detail = true;
    } else if (arg === '--whole-pages') {
      opts.wholePages = true;
    } else if (arg === '--fonts') {
      opts.fonts = true;
    } else if (arg === '--pages' && i + 1 < argv.length) {
      opts.pagesSpec = argv[++i];
    } else if (arg === '--convert' && i + 1 < argv.length) {
      opts.convertDir = argv[++i];
    } else if (arg === '--format' && i + 1 < argv.length) {
      const fmt = argv[++i];
      if (fmt !== 'webp' && fmt !== 'jxl') {
        throw new Error(`Invalid --format: ${fmt} (expected "webp" or "jxl")`);
      }
      opts.format = fmt;
    } else if (!arg.startsWith('-') && !opts.pdfPath) {
      opts.pdfPath = arg;
    } else {
      throw new Error(`Unknown or incomplete option: ${arg}`);
    }
  }
  return opts;
}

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

function resolvePageList(pdf2md, pagesSpec, totalPages) {
  if (!pagesSpec) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const parsed = pdf2md.parsePageRangeInput(pagesSpec, totalPages);
  if (!parsed.ok) {
    throw new Error(`Invalid --pages "${pagesSpec}": ${parsed.error}`);
  }
  return parsed.pages || Array.from({ length: totalPages }, (_, idx) => idx + 1);
}

async function inspectFonts(pdfBytes, pageNumbers, cMapDir, stdFontDir) {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { WorkerMessageHandler } = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  if (!globalThis.pdfjsWorker) {
    globalThis.pdfjsWorker = { WorkerMessageHandler };
  }
  const doc = await pdfjsLib.getDocument({
    data: new Uint8Array(pdfBytes),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    useWorkerFetch: false,
    cMapUrl: cMapDir,
    cMapPacked: true,
    standardFontDataUrl: stdFontDir,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS
  }).promise;

  try {
    for (const p of pageNumbers) {
      const page = await doc.getPage(p);
      await page.getOperatorList();
      const tc = await page.getTextContent({ includeMarkedContent: false });
      const fontNames = [...new Set((tc.items || []).map(it => it.fontName).filter(Boolean))];
      console.log(`\n[Fonts] Page ${p} (${fontNames.length}):`);
      for (const fn of fontNames) {
        let fo = null;
        try {
          if (fn.startsWith('g_') && page.commonObjs.has(fn)) {
            fo = page.commonObjs.get(fn);
          } else if (page.objs.has(fn)) {
            fo = page.objs.get(fn);
          }
        } catch {
          fo = null;
        }
        console.log(
          `  ${fn}:`,
          fo
            ? {
                name: fo.name,
                loadedName: fo.loadedName,
                missingFile: Boolean(fo.missingFile),
                isType3Font: Boolean(fo.isType3Font)
              }
            : 'NOT_LOADED'
        );
      }
      page.cleanup();
    }
  } finally {
    await doc.destroy();
  }
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help || !opts.pdfPath) {
    printHelp();
    process.exit(opts.help ? 0 : 1);
  }

  const resolvedPdfPath = path.resolve(opts.pdfPath);
  if (!fs.existsSync(resolvedPdfPath)) {
    throw new Error(`PDF file not found: ${resolvedPdfPath}`);
  }

  const pdf2md = loadPdf2MdNodeModule();
  const pdfBytes = new Uint8Array(fs.readFileSync(resolvedPdfPath));
  const sourceName = path.basename(resolvedPdfPath);
  const cMapDir = path.join(ROOT, 'node_modules', 'pdfjs-dist', 'cmaps').replace(/\\/g, '/') + '/';
  const stdFontDir =
    path.join(ROOT, 'node_modules', 'pdfjs-dist', 'standard_fonts').replace(/\\/g, '/') + '/';

  const adapter = new pdf2md.PdfJsAdapter({
    cMapUrl: cMapDir,
    standardFontDataUrl: stdFontDir,
    forceSoftwareRasterizer: true
  });

  const session = await adapter.open(pdfBytes);
  const targetPages = resolvePageList(pdf2md, opts.pagesSpec, session.pageCount);

  let totalText = 0;
  let totalImg = 0;
  let pagesWithText = 0;
  const reasons = {};
  const wholePages = [];

  try {
    for (const p of targetPages) {
      const raw = await session.parsePage(p);
      const ir = pdf2md.evaluatePage(raw, {
        sourceName,
        defaultImageFormat: opts.format,
        enableSvgExtraction: true
      });
      session.cleanupPage(p);

      const texts = ir.blocks.filter(b => b.evaluation.extraction_mode === 'text');
      const imgs = ir.blocks.filter(b => b.evaluation.extraction_mode === 'image');
      totalText += texts.length;
      totalImg += imgs.length;
      if (texts.length > 0) pagesWithText += 1;
      if (texts.length === 0 && imgs.length === 1) {
        wholePages.push({
          page: p,
          reason: imgs[0].evaluation.reason,
          bbox: imgs[0].bbox,
          rawTexts: raw.textLines.length,
          rawVisuals: raw.visualRegions.length
        });
      }
      for (const img of imgs) {
        const r = img.evaluation.reason;
        reasons[r] = (reasons[r] || 0) + 1;
      }

      if (opts.detail) {
        console.log(`\n=== Page ${p} (${raw.pageSize.width}x${raw.pageSize.height}) ===`);
        console.log(
          `raw: textLines=${raw.textLines.length}, visualRegions=${raw.visualRegions.length}`
        );
        raw.textLines.slice(0, 6).forEach((ln, idx) => {
          const gr = pdf2md.computeGarbledRatio(ln.text);
          console.log(
            `  txt[${idx}] y=${ln.bbox[1]}..${ln.bbox[3]} x=${ln.bbox[0]}..${ln.bbox[2]} fs=${ln.fontSize} garble=${gr} ${JSON.stringify(ln.text.slice(0, 60))}`
          );
        });
        raw.visualRegions.forEach((v, idx) => {
          const w = Math.round((v.bbox[2] - v.bbox[0]) * 10) / 10;
          const h = Math.round((v.bbox[3] - v.bbox[1]) * 10) / 10;
          const pc = v.vectorPaths ? v.vectorPaths.length : 0;
          console.log(
            `  vis[${idx}] kind=${v.kind} bbox=[${v.bbox.join(',')}] (${w}x${h}) paths=${pc}`
          );
        });
        console.log(
          `  IR: text=${texts.length}, image=${imgs.length} ->`,
          ir.blocks.map(
            b =>
              `${b.id}:${b.evaluation.extraction_mode}(${b.evaluation.extraction_mode === 'image' ? b.evaluation.reason : b.evaluation.semantic_type})[${b.bbox.join(',')}]`
          )
        );
      }
    }
  } finally {
    await session.close();
  }

  console.log(`\n=== Summary: ${sourceName} (${targetPages.length}/${session.pageCount} pages) ===`);
  console.log(
    JSON.stringify(
      {
        text_blocks: totalText,
        image_blocks: totalImg,
        pages_with_text: pagesWithText,
        whole_page_image_pages: wholePages.length,
        image_reasons: reasons
      },
      null,
      2
    )
  );

  if (opts.wholePages) {
    console.log(`\n=== Whole-page image pages (${wholePages.length}) ===`);
    for (const wp of wholePages) {
      console.log(
        `  p.${wp.page}: ${wp.reason} bbox=[${wp.bbox.join(',')}] rawTexts=${wp.rawTexts} rawVisuals=${wp.rawVisuals}`
      );
    }
  }

  if (opts.fonts) {
    await inspectFonts(pdfBytes, targetPages, cMapDir, stdFontDir);
  }

  if (opts.convertDir) {
    const outDir = path.resolve(opts.convertDir);
    const res = await pdf2md.convertPdfBufferInNode(pdfBytes, {
      sourceName,
      defaultImageFormat: opts.format,
      pages: opts.pagesSpec ? targetPages : undefined
    });
    await fs.promises.mkdir(outDir, { recursive: true });
    for (const vf of res.files) {
      const dest = path.join(outDir, vf.path);
      await fs.promises.mkdir(path.dirname(dest), { recursive: true });
      if (typeof vf.text === 'string') {
        await fs.promises.writeFile(dest, vf.text, 'utf8');
      } else if (vf.data) {
        await fs.promises.writeFile(dest, vf.data);
      }
    }
    console.log(`\nConverted ${res.metadata.total_pages} page(s) to ${outDir}`);
  }
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
