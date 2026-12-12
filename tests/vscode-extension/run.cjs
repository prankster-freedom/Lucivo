// VS Code 拡張版の実機テストを起動する（テスト仕様: doc/4.test_spec/delivery.md TC-DELIVERY-029・030）。
// 使い方: npm run test:vscode（拡張をビルドしてから、VS Code（stable）を取得・起動してテストする）
// 画面のない Linux では xvfb-run -a npm run test:vscode とする。VS Code の取得には update.code.visualstudio.com への接続が要る
// 結果: work/test/vscode-extension.json
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runTests } = require('@vscode/test-electron');

const ROOT_DIR = path.resolve(__dirname, '../..');
const EXT_DIR = path.join(ROOT_DIR, 'dist-vscode');
const OUT_DIR = path.join(ROOT_DIR, 'work', 'test');

async function main() {
  if (!fs.existsSync(path.join(EXT_DIR, 'out', 'extension.js'))) {
    console.error('dist-vscode/ がありません。先に node tools/build-vscode-extension.cjs を実行してください。');
    process.exit(1);
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const resultFile = path.join(OUT_DIR, 'vscode-extension.json');
  fs.rmSync(resultFile, { force: true });
  // 利用者の設定や拡張に左右されないよう、使い捨ての設定フォルダで起動する
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lucivo-vscode-'));
  try {
    await runTests({
      version: process.env.LUCIVO_VSCODE_VERSION || 'stable',
      cachePath: path.join(ROOT_DIR, 'vscode-extension', '.vscode-test'),
      extensionDevelopmentPath: EXT_DIR,
      extensionTestsPath: path.join(__dirname, 'suite.cjs'),
      extensionTestsEnv: { LUCIVO_VSCODE_RESULT: resultFile },
      launchArgs: [
        path.join(__dirname, 'fixtures', 'docs'),
        '--disable-extensions',
        '--disable-workspace-trust',
        '--disable-gpu',
        '--no-sandbox',
        `--user-data-dir=${path.join(userDataDir, 'user-data')}`,
        // 既定ではカレントの .vscode-test/extensions を作るため、使い捨てのフォルダに置く
        `--extensions-dir=${path.join(userDataDir, 'extensions')}`
      ]
    });
  } finally {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error('VS Code 拡張のテストが失敗しました:', err.message || err);
  process.exit(1);
});
