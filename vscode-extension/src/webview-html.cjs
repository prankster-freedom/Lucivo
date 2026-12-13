// VS Code 拡張版の Webview に出す HTML を組み立てる（doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-014）。
// ひな形は tools/build-app.cjs --channel vscode が書く media/app/index.html。差し込み位置の印を、
// アセットの基準（<base>）と Content Security Policy に置き換える。vscode モジュールに依存しない純関数とし、単体テストで確かめる
const VSCODE_HEAD_MARKER = '<!-- LUCIVO_VSCODE_HEAD -->';

const escapeAttr = value => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// cspSource: webview.cspSource（拡張の同梱ファイルと、localResourceRoots の中のファイルを指す）。
// 文書の画像は https: の公開画像もそのまま表示する。スクリプトは同梱ファイルと、ひな形の中の小さなインラインスクリプトだけを許す
function buildCsp(cspSource) {
  return [
    "default-src 'none'",
    `img-src ${cspSource} https: data: blob:`,
    `media-src ${cspSource} https: data: blob:`,
    `font-src ${cspSource} data:`,
    `style-src ${cspSource} 'unsafe-inline'`,
    `script-src ${cspSource} 'unsafe-inline'`,
    `connect-src ${cspSource} https:`,
    'worker-src blob:'
  ].join('; ');
}

// baseUri: media/app/ の Webview 用 URL（末尾の / はあってもなくてもよい）
function buildWebviewHtml(template, { baseUri, cspSource }) {
  if (!template.includes(VSCODE_HEAD_MARKER)) {
    throw new Error('media/app/index.html に差し込み位置の印がありません。tools/build-app.cjs --channel vscode でビルドしてください');
  }
  const base = String(baseUri).replace(/\/?$/, '/');
  const head = [
    `<meta http-equiv="Content-Security-Policy" content="${escapeAttr(buildCsp(cspSource))}" />`,
    `<base href="${escapeAttr(base)}" />`
  ].join('\n  ');
  return template.replace(VSCODE_HEAD_MARKER, head);
}

module.exports = { buildWebviewHtml, buildCsp, VSCODE_HEAD_MARKER };
