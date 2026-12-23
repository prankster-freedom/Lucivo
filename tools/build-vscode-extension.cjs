// VS Code 拡張版（Lucivo for VS Code）を組み立てる（doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-014・015）。
// 使い方: node tools/build-vscode-extension.cjs [--package]
//   1. Lucivo 本体を vscode の配布先でビルドする（vscode-extension/media/app/。機能の選び方はスタンドアロン版と同じ）
//   2. 拡張本体（vscode-extension/src/extension.cjs）を vscode-extension/out/extension.js にまとめる
//   3. dist-vscode/ に、版（本体の package.json の version）を入れた manifest と同梱ファイルをそろえる
//   4. --package のとき、dist-vscode/ から Lucivo-vscode-vX.Y.Z.vsix をリポジトリ直下に作る（@vscode/vsce）
// --canary のときは別の拡張（Lucivo Canary。ARC-DELIVERY-016）として包む: 拡張 ID の name に -canary を付け、表示名に Canary を付け、
//   版は LUCIVO_VERSION_OVERRIDE（X.Y.P-canary (build id: <run_id>)）の X.Y.P にし、Lucivo-canary-vscode-vX.Y.P.vsix を作る
// dist-vscode/・media/・out/・*.vsix はビルドの出力で、コミットしない
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const esbuild = require('esbuild');

const ROOT_DIR = path.resolve(__dirname, '..');
const EXT_DIR = path.join(ROOT_DIR, 'vscode-extension');
const STAGE_DIR = path.join(ROOT_DIR, 'dist-vscode');
// 拡張の版は本体と同じ（版を 1 か所で管理する。AGENTS.repo.md 4 章）
const { version } = require('../package.json');
// 拡張に入れるファイル（vscode-extension/ からの相対パス）。リポジトリ直下の LICENSE は別に写す
const STAGE_ITEMS = ['README.md', 'package.nls.json', 'package.nls.ja.json', 'l10n', 'images', 'out', 'media'];

const CANARY_SUFFIX = '-canary';

function vsixName(ver = version, { canary = false } = {}) {
  return canary ? `Lucivo-canary-vscode-v${ver}.vsix` : `Lucivo-vscode-v${ver}.vsix`;
}

// Canary の拡張の版。表示の版（X.Y.P-canary (build id: <run_id>)）の X.Y.P で、Marketplace の版と一致させる（release スキル versioning.md）
function canaryExtensionVersion(label) {
  const m = /^(\d+\.\d+\.\d+)-canary\b/.exec((label || '').trim());
  if (!m) throw new Error(`Canary の版の表記ではありません（LUCIVO_VERSION_OVERRIDE）: ${label}`);
  return m[1];
}

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, { stdio: 'inherit', ...opts });
  if (result.status !== 0) {
    throw new Error(`${path.basename(cmd)} ${args.join(' ')} が失敗しました（終了コード ${result.status}）`);
  }
}

// 本体の package.json の版を入れた manifest を作る。リリースの作業で書き換えるのは本体の package.json だけにする
function stagedManifest(ver = version, { canary = false } = {}) {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'package.json'), 'utf8'));
  manifest.version = ver;
  if (canary) {
    manifest.name = `${manifest.name}${CANARY_SUFFIX}`;
    manifest.preview = true;
  }
  return manifest;
}

// 表示名と説明の文字列（package.nls*.json）。Canary は表示名・説明に検証用である旨を付け、正式版と見分けられるようにする
function stagedNls(file, { canary = false } = {}) {
  const nls = JSON.parse(fs.readFileSync(path.join(EXT_DIR, file), 'utf8'));
  if (canary) {
    nls.displayName = `${nls.displayName} Canary`;
    const prefix = file.endsWith('.ja.json')
      ? '[Canary 検証用・正式版と同時有効化不可] '
      : '[Canary verification build — do not enable with the official extension] ';
    nls.description = `${prefix}${nls.description}`;
  }
  return nls;
}

// 同梱 README.md。Canary は検索結果から開いた利用者が正式版と取り違えないよう、冒頭に日英の注意書きを差し込む
function stagedReadme({ canary = false } = {}) {
  const readme = fs.readFileSync(path.join(EXT_DIR, 'README.md'), 'utf8');
  if (!canary) return readme;
  const notice = [
    '> **Note (Lucivo Canary)**: This is the Canary verification build (`miyabitones.lucivo-canary`). For regular work, install the official **Lucivo Markdown Presenter** (`miyabitones.lucivo`). Do not enable both extensions at the same time.',
    '>',
    '> **注意（Lucivo Canary）**: これはリリース前の変更を検証するための Canary 版（`miyabitones.lucivo-canary`）です。普段の利用には正式版の **Lucivo Markdown Presenter**（`miyabitones.lucivo`）をお使いください。正式版と同時に有効にしないでください。',
    '',
    ''
  ].join('\n');
  return `${notice}${readme}`;
}

const PDF2MD_PACKAGES = ['pdfjs-dist', '@jsquash/webp', '@jsquash/jxl'];

function buildPdf2MdNodeAssets(outDir) {
  const modulesDir = path.join(ROOT_DIR, 'node_modules');
  const pdf2mdDir = path.join(outDir, 'pdf2md');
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
  fs.writeFileSync(
    path.join(pdf2mdDir, 'PDF2MD_LICENSES.txt'),
    `Lucivo VS Code 拡張版の PDF to Markdown 変換機能（out/pdf2md-node.js）に同梱している第三者ソフトウェアのライセンスです。\n\n${sections.join('\n')}`,
    'utf8'
  );
}

async function buildExtension() {
  const outDir = path.join(EXT_DIR, 'out');
  await Promise.all([
    esbuild.build({
      entryPoints: [path.join(EXT_DIR, 'src', 'extension.cjs')],
      outfile: path.join(outDir, 'extension.js'),
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: ['node20'],
      external: ['vscode', './pdf2md-node.js'],
      minify: true,
      charset: 'utf8',
      legalComments: 'inline'
    }),
    esbuild.build({
      entryPoints: [path.join(ROOT_DIR, 'src', 'ts', 'pdf2md', 'node-entry.ts')],
      outfile: path.join(outDir, 'pdf2md-node.js'),
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: ['node20'],
      minify: true,
      charset: 'utf8',
      legalComments: 'inline'
    })
  ]);
  buildPdf2MdNodeAssets(outDir);
  await Promise.all([
    esbuild.build({
      entryPoints: [path.join(ROOT_DIR, 'src', 'ts', 'pdf2md', 'vscode-webview-entry.ts')],
      outfile: path.join(outDir, 'pdf2md', 'pdf2md-webview.js'),
      bundle: true,
      platform: 'browser',
      format: 'iife',
      target: ['es2022'],
      minify: true,
      charset: 'utf8',
      legalComments: 'inline'
    }),
    esbuild.build({
      entryPoints: [path.join(ROOT_DIR, 'src', 'ts', 'pdf2md', 'encoder-worker.ts')],
      outfile: path.join(outDir, 'pdf2md', 'pdf2md-encoder-worker.js'),
      bundle: true,
      platform: 'browser',
      format: 'iife',
      target: ['es2022'],
      minify: true,
      charset: 'utf8',
      legalComments: 'inline'
    })
  ]);
}

function stage(ver, opts) {
  fs.rmSync(STAGE_DIR, { recursive: true, force: true });
  fs.mkdirSync(STAGE_DIR, { recursive: true });
  for (const item of STAGE_ITEMS) {
    fs.cpSync(path.join(EXT_DIR, item), path.join(STAGE_DIR, item), { recursive: true });
  }
  fs.copyFileSync(path.join(ROOT_DIR, 'LICENSE'), path.join(STAGE_DIR, 'LICENSE'));
  fs.writeFileSync(path.join(STAGE_DIR, 'README.md'), stagedReadme(opts), 'utf8');
  fs.writeFileSync(path.join(STAGE_DIR, 'package.json'), JSON.stringify(stagedManifest(ver, opts), null, 2) + '\n', 'utf8');
  for (const file of ['package.nls.json', 'package.nls.ja.json']) {
    fs.writeFileSync(path.join(STAGE_DIR, file), JSON.stringify(stagedNls(file, opts), null, 2) + '\n', 'utf8');
  }
}

function packageVsix(ver, opts) {
  const vsce = path.join(ROOT_DIR, 'node_modules', '@vscode', 'vsce', 'vsce');
  const out = path.join(ROOT_DIR, vsixName(ver, opts));
  run(process.execPath, [vsce, 'package', '--no-dependencies', '--out', out], { cwd: STAGE_DIR });
  return out;
}

async function main() {
  const start = Date.now();
  const canary = process.argv.includes('--canary');
  const ver = canary ? canaryExtensionVersion(process.env.LUCIVO_VERSION_OVERRIDE) : version;
  // 1. 本体（版の表記は LUCIVO_VERSION_OVERRIDE をそのまま引き継ぐ）
  run(process.execPath, [path.join(ROOT_DIR, 'tools', 'build-app.cjs'), '--prod', '--channel', 'vscode'], { cwd: ROOT_DIR });
  // 2. 拡張本体
  await buildExtension();
  // 3. 包装の準備
  stage(ver, { canary });
  // 4. .vsix
  if (process.argv.includes('--package')) {
    const out = packageVsix(ver, { canary });
    console.log(`VS Code extension packaged: ${path.relative(ROOT_DIR, out)}`);
  }
  console.log(`VS Code extension build completed in ${Date.now() - start}ms.`);
}

if (require.main === module) {
  main().catch(err => {
    console.error('Build failed:', err.message || err);
    process.exit(1);
  });
}

module.exports = { vsixName, stagedManifest, stagedNls, stagedReadme, canaryExtensionVersion, STAGE_ITEMS };
