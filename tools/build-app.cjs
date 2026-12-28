const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const esbuild = require('esbuild');
const { buildSamplesData } = require('./build-samples-data.cjs');
const { writeHtmlPages } = require('./build-html-pages.cjs');
// 起動時の案内に表示し、更新の確認で比べる版（FR-WORKSPACE-009）。package.json の version を正とし、CI ビルド時は LUCIVO_VERSION_OVERRIDE で上書き可
const { version } = require('../package.json');
const appVersion = (process.env.LUCIVO_VERSION_OVERRIDE || '').trim() || version;

const isProd = process.argv.includes('--prod');
const ROOT_DIR = path.resolve(__dirname, '..');

// 配布先（doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-010・014）。web は public/ に出す（既定）。standalone は public/ を dist/ に写し、ビルドの出力だけを dist/ に上書きする。
// vscode（VS Code 拡張版の Webview）は vscode-extension/media/app/ に出し、スタイル別見出し書体・Structurizr C4 図を有効化する
const CHANNELS = ['web', 'standalone', 'vscode'];
const channelIndex = process.argv.indexOf('--channel');
const channel = channelIndex === -1 ? 'web' : process.argv[channelIndex + 1];
if (!CHANNELS.includes(channel)) {
  console.error('Unknown channel: ' + channel + ' (use ' + CHANNELS.join(', ') + ')');
  process.exit(1);
}
// public/ を写して作る配布先（web 以外）
const isPackaged = channel !== 'web';
// スタイル別見出し書体・Structurizr（C4 モデル）は Web 版と VS Code 拡張版で有効化し、スタンドアロン版（ZIP）は軽量性のため非同梱とする
const hasStyleFonts = channel === 'web' || channel === 'vscode';
const hasStructurizr = channel === 'web' || channel === 'vscode';
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const OUT_DIRS = {
  web: PUBLIC_DIR,
  standalone: path.join(ROOT_DIR, 'dist'),
  vscode: path.join(ROOT_DIR, 'vscode-extension', 'media', 'app')
};
const OUT_DIR = OUT_DIRS[channel];
// ビルドの出力（コミットしない。doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-001）の public/ からの相対パス（POSIX 区切り）。
// standalone は、これ以外のファイル（コミットするファイル）だけを public/ から写し、出力は dist/ にビルドで作る
// index.html・ja/・en/ は、ひな形 src/index.html から作る（ARC-DELIVERY-009）
const BUILD_OUTPUTS = ['index.html', 'ja', 'en', 'js', 'css/style.css', 'css/modes', 'css/styles', 'styles', 'samples/samples-data.js', 'vendor/style-fonts'];
// コミットするが、Web 版でしか使わないもの。standalone には写さない（OGP の画像。AST-147、ARC-DELIVERY-009）
const WEB_ONLY = ['assets/ogp'];
// VS Code 拡張版にはスタイルパックのアセットを同梱せず、選択時に動的ダウンロードする
const VSCODE_EXCLUDED = ['assets/styles'];
// Visual モードのデザインスタイル一覧（スタイルパックの分離ビルド対象）
const VISUAL_STYLE_IDS = [
  'glassmorphism', 'bento', 'neumorphism', 'cyberpunk', 'cottagecore',
  'pixel', 'minimalism', 'japandi', 'wabisabi',
  'shapes', 'cards', 'circles', 'editorial', 'swiss', 'synthwave', 'deco'
];
const VISUAL_STYLES_SRC_DIR = path.join(ROOT_DIR, 'src', 'css', 'visual-styles');
// 言語別のページの canonical・hreflang・noindex の出し分け（production（既定）/ preview。ARC-DELIVERY-009）
const pagesTarget = (process.env.LUCIVO_PAGES_TARGET || '').trim() || 'production';

// Web 版・VS Code 拡張版のスタイル別見出し書体（#218, #673, DTP-004）。配布サイズを抑えるため standalone（dist/・ZIP）には含めない
const STYLE_FONT_SPECS = [
  {
    id: 'circles',
    pkg: '@fontsource/m-plus-rounded-1c',
    cssFile: '800.css',
    family: 'M PLUS Rounded 1c',
    weightRange: '700 800'
  },
  {
    id: 'editorial',
    pkg: '@fontsource-variable/noto-serif-jp',
    cssFile: 'wght.css',
    family: 'Noto Serif JP',
    weightRange: null
  },
  // ミニマリズムの見出し・数字・ラベル（細字 300 と見出し 500 の 2 ウェイト。可変版がないためウェイトごとの CSS をつなぐ）
  {
    id: 'minimalism',
    pkg: '@fontsource/ibm-plex-sans-jp',
    cssFile: ['300.css', '500.css', '600.css'],
    family: 'IBM Plex Sans JP',
    weightRange: null
  }
];

// 発表モードの登録表（doc/2.ARCHITECTURE.md 5.8 ARC-PRESENTMODE-001）。配布先で絞る（ARC-PRESENTMODE-002）:
// web は全部、standalone は stage: "all"（スタンドアロン版にも展開したもの）だけ。ビルドするモードも、本体に埋め込む表も、この絞った表で決める
const MODES_DIR = path.join(ROOT_DIR, 'src', 'ts', 'modes');
const ALL_MODES = require(path.join(MODES_DIR, 'modes.json'));
const MODES = ALL_MODES.filter(mode => !isPackaged || mode.stage === 'all');

// 本体と同じく起動時に読む部品（光の演出）。Visualモードに初めて入ったときに読み込む
const STAGE_MODE_ENTRIES = [
  { entry: path.join(ROOT_DIR, 'src', 'ts', 'stage', 'index.ts'), outfile: path.join(OUT_DIR, 'js', 'stage.js') },
  // 発表モード（src/ts/modes/<id>/index.ts → js/modes/<id>.js）。追加・廃止は登録表の行とフォルダで決まる
  ...MODES.map(({ id }) => ({
    entry: path.join(MODES_DIR, id, 'index.ts'),
    outfile: path.join(OUT_DIR, 'js', 'modes', `${id}.js`)
  }))
];

// 必要なときだけ読み込む部品（起動時には読み込まない。NFR-006）
const LAZY_ENTRIES = [
  // Markdown の整形（FR-FILEIO-006, DD-FILEIO-080）。markdownlint を同梱する
  { entry: path.join(ROOT_DIR, 'src', 'ts', 'formatter', 'index.ts'), outfile: path.join(OUT_DIR, 'js', 'formatter.js') },
  // 絵文字ショートコードの対応表（FR-MARKDOWN-009, DD-MARKDOWN-069〜071）。gemoji を同梱する
  { entry: path.join(ROOT_DIR, 'src', 'ts', 'emoji', 'index.ts'), outfile: path.join(OUT_DIR, 'js', 'emoji.js') },
  // Structurizr（C4 モデル）描画エンジン（FR-STRUCTURIZR-001, ARC-STRUCTURIZR-002）。Web 版・VS Code 拡張版でビルドし elkjs を同梱する
  ...(hasStructurizr
    ? [{ entry: path.join(ROOT_DIR, 'src', 'ts', 'diagram', 'structurizr', 'index.ts'), outfile: path.join(OUT_DIR, 'js', 'structurizr.js') }]
    : []),
  // PDF to Markdown Web クライアント・ワーカーおよび JXL デコーダ。Web 版のみビルドする（VS Code 拡張版は拡張ホスト側で実行）
  ...(channel === 'web'
    ? [
        { entry: path.join(ROOT_DIR, 'src', 'ts', 'pdf2md', 'web-client.ts'), outfile: path.join(OUT_DIR, 'js', 'pdf2md.js') },
        { entry: path.join(ROOT_DIR, 'src', 'ts', 'pdf2md', 'web-worker.ts'), outfile: path.join(OUT_DIR, 'js', 'pdf2md-worker.js') },
        { entry: path.join(ROOT_DIR, 'src', 'ts', 'pdf2md', 'encoder-worker.ts'), outfile: path.join(OUT_DIR, 'js', 'pdf2md', 'pdf2md-encoder-worker.js') },
        { entry: path.join(ROOT_DIR, 'src', 'ts', 'jxl', 'web-decoder.ts'), outfile: path.join(OUT_DIR, 'js', 'jxl-decoder.js') }
      ]
    : []),
  // PlantUML ユースケース図描画エンジン（FR-PLANTUML-001, ARC-PLANTUML-002）。依存ゼロのため Web 版・スタンドアロン版の双方でビルドする
  { entry: path.join(ROOT_DIR, 'src', 'ts', 'diagram', 'plantuml', 'index.ts'), outfile: path.join(OUT_DIR, 'js', 'plantuml.js') },
  // Mermaid 手動レイアウト調整・二層保存エンジン（FR-MERMAID-011, ARC-MERMAID-008）。依存ゼロのため全 3 チャネルでビルドする
  { entry: path.join(ROOT_DIR, 'src', 'ts', 'diagram', 'mermaid', 'index.ts'), outfile: path.join(OUT_DIR, 'js', 'mermaid-layout.js') },
  // 意味的 Markdown 差分エンジン & UI（FR-DIFF-001〜008, ARC-DIFF-001）。依存ゼロのため全 3 チャネルでビルドする
  { entry: path.join(ROOT_DIR, 'src', 'ts', 'diff', 'index.ts'), outfile: path.join(OUT_DIR, 'js', 'diff.js') }
];

const PDF2MD_PACKAGES = ['pdfjs-dist', '@jsquash/webp', '@jsquash/jxl'];

function formatPdf2MdLicenseText(headerNote) {
  const modulesDir = path.join(ROOT_DIR, 'node_modules');
  const sections = [];
  for (const pkgName of PDF2MD_PACKAGES) {
    const pkgDir = path.join(modulesDir, pkgName);
    if (!fs.existsSync(pkgDir)) continue;
    const pkgJson = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
    const licenseFile = fs.readdirSync(pkgDir).find(f => /^LICENSE/i.test(f));
    if (licenseFile) {
      const body = fs.readFileSync(path.join(pkgDir, licenseFile), 'utf8').trim();
      sections.push(`${'='.repeat(72)}\n${pkgName} ${pkgJson.version}\n${'='.repeat(72)}\n\n${body}\n`);
    }
  }
  return `${headerNote}\n\n${sections.join('\n')}`;
}

function buildPdf2MdWebAssets() {
  const modulesDir = path.join(ROOT_DIR, 'node_modules');
  const pdf2mdDir = path.join(OUT_DIR, 'js', 'pdf2md');
  const stampPath = path.join(pdf2mdDir, '.stamp');
  const licensePath = path.join(OUT_DIR, 'js', 'PDF2MD_LICENSES.txt');

  const versions = PDF2MD_PACKAGES.map(pkgName => {
    const pkgJsonPath = path.join(modulesDir, pkgName, 'package.json');
    if (!fs.existsSync(pkgJsonPath)) return `${pkgName}@missing`;
    const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    return `${pkgName}@${pkgJson.version}`;
  }).join('|') + '|v2';

  const hasAssets =
    fs.existsSync(path.join(pdf2mdDir, 'webp_enc.wasm')) &&
    fs.existsSync(path.join(pdf2mdDir, 'jxl_enc.wasm')) &&
    fs.existsSync(path.join(pdf2mdDir, 'jxl_dec.wasm')) &&
    fs.existsSync(path.join(pdf2mdDir, 'cmaps')) &&
    fs.existsSync(path.join(pdf2mdDir, 'standard_fonts')) &&
    fs.existsSync(licensePath);

  if (hasAssets && fs.existsSync(stampPath) && fs.readFileSync(stampPath, 'utf8').trim() === versions) {
    return;
  }

  fs.rmSync(pdf2mdDir, { recursive: true, force: true });
  fs.mkdirSync(pdf2mdDir, { recursive: true });

  fs.copyFileSync(
    path.join(modulesDir, '@jsquash', 'webp', 'codec', 'enc', 'webp_enc.wasm'),
    path.join(pdf2mdDir, 'webp_enc.wasm')
  );
  fs.copyFileSync(
    path.join(modulesDir, '@jsquash', 'jxl', 'codec', 'enc', 'jxl_enc.wasm'),
    path.join(pdf2mdDir, 'jxl_enc.wasm')
  );
  fs.copyFileSync(
    path.join(modulesDir, '@jsquash', 'jxl', 'codec', 'dec', 'jxl_dec.wasm'),
    path.join(pdf2mdDir, 'jxl_dec.wasm')
  );
  fs.cpSync(path.join(modulesDir, 'pdfjs-dist', 'cmaps'), path.join(pdf2mdDir, 'cmaps'), { recursive: true });
  fs.cpSync(
    path.join(modulesDir, 'pdfjs-dist', 'standard_fonts'),
    path.join(pdf2mdDir, 'standard_fonts'),
    { recursive: true }
  );
  fs.writeFileSync(
    licensePath,
    formatPdf2MdLicenseText(
      'Lucivo Web 版の PDF to Markdown 変換機能（js/pdf2md*.js）および JPEG XL フォールバックデコーダ（js/jxl-decoder.js）に同梱している第三者ソフトウェアのライセンスです。'
    ),
    'utf8'
  );
  fs.writeFileSync(stampPath, versions + '\n', 'utf8');
}

function isExcludedRel(rel, list) {
  return list.some(prefix => rel === prefix || rel.startsWith(`${prefix}/`));
}

function copyPublicToStandalone() {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.cpSync(PUBLIC_DIR, OUT_DIR, {
    recursive: true,
    filter: src => {
      const rel = path.relative(PUBLIC_DIR, src).split(path.sep).join('/');
      if (isExcludedRel(rel, BUILD_OUTPUTS) || isExcludedRel(rel, WEB_ONLY)) return false;
      if (channel === 'vscode' && isExcludedRel(rel, VSCODE_EXCLUDED)) return false;
      return true;
    }
  });
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function collectFilesRecursive(dir, baseDir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full, baseDir));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).split(path.sep).join('/');
      results.push({ full, rel });
    }
  }
  return results.sort((a, b) => a.rel.localeCompare(b.rel));
}

// デザインスタイルごとの CSS（src/css/visual-styles/<id>.css → css/styles/<id>.css）と
// マニフェスト（styles/manifest.json）を出力する。VS Code 拡張版には同梱しない（動的ダウンロード用）
async function buildStylePacks() {
  const stylesCssOutDir = path.join(OUT_DIR, 'css', 'styles');
  const manifestDir = path.join(OUT_DIR, 'styles');
  fs.rmSync(stylesCssOutDir, { recursive: true, force: true });
  fs.rmSync(manifestDir, { recursive: true, force: true });
  if (channel === 'vscode') return;

  fs.mkdirSync(stylesCssOutDir, { recursive: true });
  fs.mkdirSync(manifestDir, { recursive: true });

  await Promise.all(VISUAL_STYLE_IDS.map(id => {
    const entry = path.join(VISUAL_STYLES_SRC_DIR, `${id}.css`);
    if (!fs.existsSync(entry)) return Promise.resolve();
    return esbuild.build({
      entryPoints: [entry],
      outfile: path.join(stylesCssOutDir, `${id}.css`),
      bundle: true,
      sourcemap: !isProd ? 'inline' : false,
      minify: isProd,
      charset: 'utf8',
      legalComments: 'inline'
    });
  }));

  const styles = {};
  for (const id of VISUAL_STYLE_IDS) {
    const files = [];
    const cssRel = `css/styles/${id}.css`;
    const cssFull = path.join(OUT_DIR, cssRel);
    if (fs.existsSync(cssFull)) {
      const buf = fs.readFileSync(cssFull);
      files.push({ path: cssRel, bytes: buf.length, sha256: sha256Buffer(buf) });
    }
    const assetsDir = path.join(OUT_DIR, 'assets', 'styles', id);
    for (const item of collectFilesRecursive(assetsDir, OUT_DIR)) {
      const buf = fs.readFileSync(item.full);
      files.push({ path: item.rel, bytes: buf.length, sha256: sha256Buffer(buf) });
    }
    const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
    const versionHash = sha256Buffer(
      Buffer.from(files.map(f => `${f.path}:${f.sha256}`).join('\n'), 'utf8')
    ).slice(0, 12);
    styles[id] = {
      version: versionHash,
      css: cssRel,
      totalBytes,
      files
    };
  }

  const manifest = {
    schemaVersion: 1,
    appVersion,
    styles
  };
  fs.writeFileSync(path.join(manifestDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
}

// 廃止したモードの出力が残って紛れ込まないように、モードの出力のフォルダを書き込む前に空にする（ARC-DELIVERY-006）
function cleanModeOutputs() {
  fs.rmSync(path.join(OUT_DIR, 'js', 'modes'), { recursive: true, force: true });
  fs.rmSync(path.join(OUT_DIR, 'css', 'modes'), { recursive: true, force: true });
}

// Web 版専用のスタイル別見出し書体を public/vendor/style-fonts/ へ生成する（#218）。
// パッケージの版が変わっていなければコピーを省略してビルド時間を保つ
function buildStyleFonts() {
  const modulesDir = path.join(ROOT_DIR, 'node_modules');
  const outDir = path.join(OUT_DIR, 'vendor', 'style-fonts');
  const filesDir = path.join(outDir, 'files');
  const stampPath = path.join(outDir, '.stamp');

  const stamp = STYLE_FONT_SPECS.map(spec => {
    const pkgJson = JSON.parse(fs.readFileSync(path.join(modulesDir, spec.pkg, 'package.json'), 'utf8'));
    return `${spec.id}:${spec.pkg}@${pkgJson.version}:${spec.cssFile}:${spec.weightRange || ''}`;
  }).join('|') + '|v1';

  const allCssExist = STYLE_FONT_SPECS.every(spec => fs.existsSync(path.join(outDir, `${spec.id}.css`)));
  if (allCssExist && fs.existsSync(stampPath) && fs.readFileSync(stampPath, 'utf8').trim() === stamp) {
    return;
  }

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(filesDir, { recursive: true });

  const notices = [];
  for (const spec of STYLE_FONT_SPECS) {
    const pkgDir = path.join(modulesDir, spec.pkg);
    const pkgJson = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
    let css = [].concat(spec.cssFile).map(file => fs.readFileSync(path.join(pkgDir, file), 'utf8')).join('\n');
    // woff2 のみ配信し、古い woff フォールバック参照を除く
    css = css.replace(/,\s*url\(\.\/files\/[^)]+\.woff\)\s*format\('woff'\)/g, '');
    css = css.replace(/font-family:\s*'[^']+';/g, `font-family: '${spec.family}';`);
    if (spec.weightRange) {
      css = css.replace(/font-weight:\s*\d+;/g, `font-weight: ${spec.weightRange};`);
    }
    for (const [, name] of css.matchAll(/url\(\.\/files\/([^)]+\.woff2)\)/g)) {
      fs.copyFileSync(path.join(pkgDir, 'files', name), path.join(filesDir, name));
    }
    fs.writeFileSync(path.join(outDir, `${spec.id}.css`), css, 'utf8');

    const licenseFile = fs.readdirSync(pkgDir).find(f => /^LICENSE/i.test(f));
    if (licenseFile) {
      const body = fs.readFileSync(path.join(pkgDir, licenseFile), 'utf8').trim();
      notices.push(`${'='.repeat(72)}\n${spec.pkg} ${pkgJson.version}\n${'='.repeat(72)}\n\n${body}\n`);
    }
  }
  fs.writeFileSync(
    path.join(outDir, 'THIRD_PARTY_LICENSES.txt'),
    `Lucivo のスタイル別見出し書体に同梱している第三者フォントのライセンスです。\n\n${notices.join('\n')}`,
    'utf8'
  );
  fs.writeFileSync(stampPath, stamp + '\n', 'utf8');
}

async function build() {
  const start = Date.now();
  console.log(`Building app (${channel}, ${isProd ? 'production' : 'development'})...`);
  if (isPackaged) copyPublicToStandalone();
  if (hasStyleFonts) buildStyleFonts();
  if (channel === 'web') buildPdf2MdWebAssets();
  cleanModeOutputs();
  // web は言語別のページと転送用のページ、standalone は計測のスニペットを除いた 1 つの index.html（ARC-DELIVERY-009、NFR-008）
  writeHtmlPages(OUT_DIR, channel, pagesTarget);

  const commonJsOptions = {
    bundle: true,
    format: 'iife',
    target: ['es2020'],
    sourcemap: !isProd ? 'inline' : false,
    minify: isProd,
    charset: 'utf8',
    legalComments: 'inline'
  };

  // Build main app + mode-specific stage scripts in parallel
  await Promise.all([
    esbuild.build({
      ...commonJsOptions,
      entryPoints: [path.join(ROOT_DIR, 'src', 'ts', 'app.ts')],
      outfile: path.join(OUT_DIR, 'js', 'app.js'),
      define: {
        __LUCIVO_VERSION__: JSON.stringify(appVersion),
        // 配布先（web / standalone / vscode）。vscode のときだけ VS Code との受け渡しを動かす（ARC-DELIVERY-014）
        __LUCIVO_CHANNEL__: JSON.stringify(channel),
        // この配布先で発表のドロップダウンに出すモード（stage は配布先で決まったあとは要らない）
        __LUCIVO_PRESENT_MODES__: JSON.stringify(MODES.map(({ id, label, labelEn }) => ({ id, label, labelEn }))),
        // Web 版・VS Code 拡張版でスタイル別の見出し書体を遅延読み込みする（#218, #673）
        __LUCIVO_STYLE_FONTS__: JSON.stringify(hasStyleFonts),
        // Web 版・VS Code 拡張版で Structurizr（C4 モデル）描画を有効化する（FR-STRUCTURIZR-001, ARC-STRUCTURIZR-002, #673）
        __LUCIVO_STRUCTURIZR__: JSON.stringify(hasStructurizr),
        // Web 版のみ PDF to Markdown 変換機能を有効化する（FR-PDF2MD-004〜007, ARC-PDF2MD-005）
        __LUCIVO_PDF2MD__: JSON.stringify(channel === 'web'),
        // standalone だけがサンプルを同梱する。Web 版は GitHub 上のサンプルを読む（ARC-DELIVERY-007）
        __LUCIVO_BUNDLED_SAMPLES__: JSON.stringify(isPackaged),
        __LUCIVO_SAMPLES_REF__: JSON.stringify((process.env.LUCIVO_SAMPLES_REF || '').trim() || 'main')
      }
    }),
    ...STAGE_MODE_ENTRIES.map(({ entry, outfile }) =>
      esbuild.build({
        ...commonJsOptions,
        entryPoints: [entry],
        outfile
      })
    ),
    ...LAZY_ENTRIES.map(({ entry, outfile }) =>
      esbuild.build({
        ...commonJsOptions,
        platform: 'browser',
        // 同梱するライブラリ（markdownlint の文字幅の判定など）は、ゼロ幅接合子などの見えない文字を
        // そのまま含む。出力では ASCII 以外をエスケープで書き、npm run lint の見えない文字の検査に合わせる
        charset: 'ascii',
        // Emscripten 生成の ESM グルー（@jsquash/* 等）が IIFE 化後も基準 URL を解決できるようにする
        define: {
          'import.meta.url': 'self.location.href'
        },
        entryPoints: [entry],
        outfile
      })
    )
  ]);

  // Build CSS
  await esbuild.build({
    entryPoints: [path.join(ROOT_DIR, 'src', 'css', 'style.css')],
    outfile: path.join(OUT_DIR, 'css', 'style.css'),
    bundle: true,
    sourcemap: !isProd ? 'inline' : false,
    minify: isProd,
    charset: 'utf8',
    legalComments: 'inline'
  });

  // 発表モードの CSS（src/ts/modes/<id>/style.css → css/modes/<id>.css）。本体の CSS には含めず、モードを選んだときに読み込む
  await Promise.all(MODES.map(({ id }) =>
    esbuild.build({
      entryPoints: [path.join(MODES_DIR, id, 'style.css')],
      outfile: path.join(OUT_DIR, 'css', 'modes', `${id}.css`),
      bundle: true,
      sourcemap: !isProd ? 'inline' : false,
      minify: isProd,
      charset: 'utf8',
      legalComments: 'inline'
    })
  ));

  // デザインスタイルの分離パック（css/styles/<id>.css + styles/manifest.json）。vscode には同梱しない
  await buildStylePacks();

  // file:// 直開き用の同梱サンプルのデータ（コミットしない出力）。Web 版は同梱しないため、前回のビルドの残りも消す
  if (isPackaged) {
    buildSamplesData(OUT_DIR);
  } else {
    fs.rmSync(path.join(OUT_DIR, 'samples', 'samples-data.js'), { force: true });
  }

  // Structurizr 描画バンドル（js/structurizr.js）に同梱する elkjs のライセンス表記を出力する（ARC-STRUCTURIZR-002）
  if (hasStructurizr) {
    const elkDir = path.join(ROOT_DIR, 'node_modules', 'elkjs');
    if (fs.existsSync(elkDir)) {
      const elkPkg = JSON.parse(fs.readFileSync(path.join(elkDir, 'package.json'), 'utf8'));
      const elkLicenseFile = fs.readdirSync(elkDir).find(f => /^LICENSE/i.test(f));
      if (elkLicenseFile) {
        const body = fs.readFileSync(path.join(elkDir, elkLicenseFile), 'utf8').trim();
        fs.writeFileSync(
          path.join(OUT_DIR, 'js', 'STRUCTURIZR_LICENSES.txt'),
          `Lucivo の Structurizr 描画エンジン（js/structurizr.js）に同梱している第三者ソフトウェアのライセンスです。\n\n${'='.repeat(72)}\nelkjs ${elkPkg.version}\n${'='.repeat(72)}\n\n${body}\n`,
          'utf8'
        );
      }
    }
  }

  const duration = Date.now() - start;
  console.log(`App build completed in ${duration}ms.`);
}

build().catch(err => {
  console.error('Build failed:', err);
  process.exit(1);
});
