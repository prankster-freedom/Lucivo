'use strict';
// GitHub Release の本文を作る（release.yml・canary-release.yml から呼ぶ。doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-004・016）。
//
// 使い方:
//   正式版: node tools/release-body.cjs <版> <タグ> <owner/repo> <出力先>
//           release-notes.md（必須）・release-notes.en.md（任意）から該当の版の節を取り出し、配布ファイルの案内を付ける。
//           該当の版の節がなければ終了コード 1（ビルドの前に、リリースノートの書き忘れを止める）
//   Canary: node tools/release-body.cjs <版> <タグ> <owner/repo> <出力先> --canary <表示の版> <コミット> [--with-vscode]
const fs = require('node:fs');

const WEB_URL = 'https://prankster-freedom.github.io/Lucivo/';
const PREVIEW_URL = 'https://prankster-freedom.github.io/Lucivo/preview/';

/** 正式版の配布ファイル名（ARC-DELIVERY-004・015） */
function officialFiles(version) {
  return { zip: `Lucivo-v${version}.zip`, vsix: `Lucivo-vscode-v${version}.vsix` };
}

/** Canary の配布ファイル名（ARC-DELIVERY-016） */
function canaryFiles(version) {
  return { zip: `Lucivo-canary-v${version}.zip`, vsix: `Lucivo-canary-vscode-v${version}.vsix` };
}

/** リリースノートから、見出し「## <版>」で始まる節を次の「## 」の前まで取り出す。なければ null。
 * 版の直後に数字や「.」が続く見出し（1.2.1 に対する 1.2.10 など）には一致させない */
function extractSection(notes, version) {
  const escaped = version.replace(/\./g, '\\.');
  const re = new RegExp(`(^##\\s+${escaped}(?![\\d.])(?:[^\\n]*)\\n[\\s\\S]*?)(?=^##\\s+|(?![\\s\\S]))`, 'm');
  const m = notes.match(re);
  return m ? m[1].trim() : null;
}

function buildOfficialBody({ version, tag, repo, notesJa, notesEn }) {
  const sectionJa = extractSection(notesJa, version);
  if (!sectionJa) throw new Error(`release-notes.md に ${version} の節がありません。`);
  const sectionEn = notesEn ? extractSection(notesEn, version) : null;
  const { zip, vsix } = officialFiles(version);
  const dlUrl = `https://github.com/${repo}/releases/download/${tag}/${zip}`;
  const headerEn = [
    '## How to Use the Standalone Edition (ZIP)',
    '',
    `- Download and extract [**${zip}**](${dlUrl}), then open \`index.html\` in your browser.`,
    `- Note: \`Source code (zip / tar.gz)\` below is the full developer repository. Please download **\`${zip}\`**.`,
    `- Web Edition (no installation required, full feature set): ${WEB_URL}`,
    '- The Standalone Edition runs completely offline without internet access (Web-only presentation modes such as Museum Walk are excluded).',
    `- VS Code Edition: install "Lucivo Markdown Presenter" from the VS Code Marketplace / Open VSX, or download **${vsix}** below and run "Extensions: Install from VSIX...". Supports style-specific heading fonts, Structurizr C4 diagrams, and PDF to Markdown conversion in addition to Standalone features.`,
    ''
  ].join('\n');
  const headerJa = [
    '## スタンドアロン版（ZIP）の使い方',
    '',
    `- [**${zip}**](${dlUrl}) をダウンロードして展開し、\`index.html\` をブラウザで開いてください。`,
    `- ※ 下部の \`Source code (zip / tar.gz)\` は仕様書やテストを含む開発者向けリポジトリ全体です。利用者は必ず **\`${zip}\`** を選んでください。`,
    `- Web 版（インストール不要。最新の機能をすべて使えます）: ${WEB_URL}`,
    '- スタンドアロン版は、Web 版限定の発表機能（ミュージアム・ウォーク）を省く代わりに、インターネットに接続せずに使えます。',
    `- VS Code 拡張版: VS Code Marketplace・Open VSX で「Lucivo Markdown Presenter」を入れるか、下の **${vsix}** を「拡張機能: VSIX からのインストール...」で入れてください。スタンドアロン版の機能に加え、スタイル別見出し書体・Structurizr C4 モデル図描画・PDF からの Markdown 変換にも対応しています。`,
    ''
  ].join('\n');
  const parts = [headerEn];
  if (sectionEn) parts.push(sectionEn, '');
  parts.push('---', '', headerJa, sectionJa, '');
  return parts.join('\n');
}

function buildCanaryBody({ version, label, sha, includeVscode = false }) {
  const { zip, vsix } = canaryFiles(version);
  const enLines = [
    '## About this build',
    '',
    `Lucivo Canary \`${label}\`, built from commit ${sha} for verification. It is replaced every time a new Canary is built. Use the official release for regular work.`,
    '',
    `- Standalone Edition: \`${zip}\``
  ];
  if (includeVscode) {
    enLines.push(`- VS Code extension (Pre-Release): \`${vsix}\` (also published to Marketplace / Open VSX via "Switch to Pre-Release Version").`);
  }
  enLines.push(`- Web Edition: ${PREVIEW_URL}`, '');

  const jaLines = [
    '## このビルドについて',
    '',
    `Lucivo Canary \`${label}\` は、コミット ${sha} から作った検証用のビルドです。新しい Canary を作るたびに置き換わります。普段の利用には正式版をお使いください。`,
    '',
    `- スタンドアロン版: \`${zip}\``
  ];
  if (includeVscode) {
    jaLines.push(`- VS Code 拡張版（プレリリース）: \`${vsix}\`（Marketplace・Open VSX では「プレリリース バージョンへ切り替え」から導入できます）。`);
  }
  jaLines.push(`- Web 版: ${PREVIEW_URL}`, '');

  return [...enLines, '---', '', ...jaLines].join('\n');
}

function main(argv) {
  const [version, tag, repo, out] = argv;
  if (!version || !tag || !repo || !out) throw new Error('使い方: node tools/release-body.cjs <版> <タグ> <owner/repo> <出力先> [--canary <表示の版> <コミット> [--with-vscode]]');
  const ci = argv.indexOf('--canary');
  let body;
  if (ci >= 0) {
    const label = argv[ci + 1];
    const sha = argv[ci + 2];
    if (!label || !sha) throw new Error('--canary には表示の版とコミットを渡してください。');
    const includeVscode = argv.includes('--with-vscode');
    body = buildCanaryBody({ version, label, sha, includeVscode });
  } else {
    const notesJa = fs.readFileSync('release-notes.md', 'utf8');
    const notesEn = fs.existsSync('release-notes.en.md') ? fs.readFileSync('release-notes.en.md', 'utf8') : '';
    body = buildOfficialBody({ version, tag, repo, notesJa, notesEn });
  }
  fs.writeFileSync(out, body, 'utf8');
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

module.exports = { extractSection, buildOfficialBody, buildCanaryBody, officialFiles, canaryFiles };
