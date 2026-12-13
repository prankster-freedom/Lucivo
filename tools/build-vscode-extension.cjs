// VS Code 拡張版（Lucivo for VS Code）を組み立てる（doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-014・015）。
// 使い方: node tools/build-vscode-extension.cjs [--package]
//   1. Lucivo 本体を vscode の配布先でビルドする（vscode-extension/media/app/。機能の選び方はスタンドアロン版と同じ）
//   2. 拡張本体（vscode-extension/src/extension.cjs）を vscode-extension/out/extension.js にまとめる
//   3. dist-vscode/ に、版（本体の package.json の version）を入れた manifest と同梱ファイルをそろえる
//   4. --package のとき、dist-vscode/ から Lucivo-vscode-vX.Y.Z.vsix をリポジトリ直下に作る（@vscode/vsce）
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

function vsixName(ver = version) {
  return `Lucivo-vscode-v${ver}.vsix`;
}

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, { stdio: 'inherit', ...opts });
  if (result.status !== 0) {
    throw new Error(`${path.basename(cmd)} ${args.join(' ')} が失敗しました（終了コード ${result.status}）`);
  }
}

// 本体の package.json の版を入れた manifest を作る。リリースの作業で書き換えるのは本体の package.json だけにする
function stagedManifest(ver = version) {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'package.json'), 'utf8'));
  manifest.version = ver;
  return manifest;
}

async function buildExtension() {
  await esbuild.build({
    entryPoints: [path.join(EXT_DIR, 'src', 'extension.cjs')],
    outfile: path.join(EXT_DIR, 'out', 'extension.js'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: ['node20'],
    external: ['vscode'],
    minify: true,
    charset: 'utf8',
    legalComments: 'inline'
  });
}

function stage() {
  fs.rmSync(STAGE_DIR, { recursive: true, force: true });
  fs.mkdirSync(STAGE_DIR, { recursive: true });
  for (const item of STAGE_ITEMS) {
    fs.cpSync(path.join(EXT_DIR, item), path.join(STAGE_DIR, item), { recursive: true });
  }
  fs.copyFileSync(path.join(ROOT_DIR, 'LICENSE'), path.join(STAGE_DIR, 'LICENSE'));
  fs.writeFileSync(path.join(STAGE_DIR, 'package.json'), JSON.stringify(stagedManifest(), null, 2) + '\n', 'utf8');
}

function packageVsix() {
  const vsce = path.join(ROOT_DIR, 'node_modules', '@vscode', 'vsce', 'vsce');
  const out = path.join(ROOT_DIR, vsixName());
  run(process.execPath, [vsce, 'package', '--no-dependencies', '--out', out], { cwd: STAGE_DIR });
  return out;
}

async function main() {
  const start = Date.now();
  // 1. 本体（版の表記は LUCIVO_VERSION_OVERRIDE をそのまま引き継ぐ）
  run(process.execPath, [path.join(ROOT_DIR, 'tools', 'build-app.cjs'), '--prod', '--channel', 'vscode'], { cwd: ROOT_DIR });
  // 2. 拡張本体
  await buildExtension();
  // 3. 包装の準備
  stage();
  // 4. .vsix
  if (process.argv.includes('--package')) {
    const out = packageVsix();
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

module.exports = { vsixName, stagedManifest, STAGE_ITEMS };
