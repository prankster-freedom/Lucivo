// VS Code 拡張版の HTML と包装を確かめる（TC-DELIVERY-025・026）。
// （vscode-extension/src/webview-html.cjs、tools/build-html-pages.cjs、tools/build-vscode-extension.cjs、doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-014・015）
// Webview の中の動き（TC-DELIVERY-027・028）は E2E、VS Code の実機（TC-DELIVERY-029・030）は npm run test:vscode で確かめる。
const assert = require('assert');
const { buildVscodePage, VSCODE_HEAD_MARKER, readTemplate } = require('../tools/build-html-pages.cjs');
const { buildWebviewHtml, VSCODE_HEAD_MARKER: EXT_MARKER } = require('../vscode-extension/src/webview-html.cjs');
const { stagedManifest, vsixName, STAGE_ITEMS } = require('../tools/build-vscode-extension.cjs');
const rootPackage = require('../package.json');
const extPackage = require('../vscode-extension/package.json');

const template = readTemplate();

// TC-DELIVERY-025: Webview の HTML。差し込み位置の印を <base>・CSP に置き換え、計測を含まない
{
  assert.strictEqual(VSCODE_HEAD_MARKER, EXT_MARKER, 'ビルドと拡張で差し込み位置の印が同じ');
  const page = buildVscodePage(template);
  assert.ok(page.includes('<html lang="ja" data-channel="vscode">'), 'vscode の配布先の印を <html> に付ける');
  assert.ok(page.includes(VSCODE_HEAD_MARKER), '差し込み位置の印がある');
  assert.ok(page.indexOf(VSCODE_HEAD_MARKER) < page.indexOf('<link'), '差し込み位置は、アセットの参照より前');
  assert.ok(!page.includes('LUCIVO_WEB_ANALYTICS_START') && !page.includes('GTM-KMQ3KLNT'), '計測を含まない（NFR-008）');
  assert.ok(page.includes('src="./js/app.js"'), '参照は ./ のまま（<base> で解決する）');

  const cspSource = 'https://file+.vscode-resource.vscode-cdn.net';
  const html = buildWebviewHtml(page, { baseUri: `${cspSource}/ext/media/app`, cspSource });
  assert.ok(!html.includes(VSCODE_HEAD_MARKER), '印は置き換えて残さない');
  assert.ok(html.includes(`<base href="${cspSource}/ext/media/app/" />`), '<base> は末尾を / にそろえる');
  const csp = (html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  assert.ok(csp.includes("default-src 'none'"), 'CSP は既定ですべて拒む');
  assert.ok(csp.includes(`script-src ${cspSource} 'unsafe-inline'`) && !csp.includes("'unsafe-eval'"), 'スクリプトは同梱ファイルとインラインだけ（eval は許さない）');
  assert.ok(/img-src [^;]*https:/.test(csp), '文書の https: の画像を表示できる');
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script'), 'CSP はスクリプトより前');
  assert.throws(() => buildWebviewHtml('<html></html>', { baseUri: 'x', cspSource: 'y' }), /差し込み位置/, '印のないひな形は誤りにする');
}

// TC-DELIVERY-026: 包装の manifest。版は本体の package.json にそろえ、Marketplace の必須項目を持つ
{
  const manifest = stagedManifest();
  assert.strictEqual(manifest.version, rootPackage.version, '拡張の版は本体と同じ');
  assert.strictEqual(stagedManifest('9.8.7').version, '9.8.7', '指定した版を入れる');
  assert.strictEqual(vsixName('1.2.3'), 'Lucivo-vscode-v1.2.3.vsix', '.vsix の名前');
  assert.ok(manifest.publisher && manifest.name && manifest.engines && manifest.engines.vscode, 'publisher・name・engines.vscode がある');
  assert.ok(manifest.repository && manifest.license === 'MIT' && manifest.icon === 'images/icon.png', 'repository・license・icon がある');
  assert.strictEqual(manifest.main, './out/extension.js', '入口はまとめた拡張本体');
  const commands = extPackage.contributes.commands.map(c => c.command);
  assert.deepStrictEqual(commands.sort(), ['lucivo.showPreview', 'lucivo.showPreviewToSide'], 'コマンドは 2 つ');
  for (const item of ['out', 'media', 'images', 'README.md']) assert.ok(STAGE_ITEMS.includes(item), `${item} を包む`);
}

console.log('vscode-extension tests passed (TC-DELIVERY-025, TC-DELIVERY-026)');
