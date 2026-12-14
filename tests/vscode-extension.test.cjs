// VS Code 拡張版の HTML と包装を確かめる（TC-DELIVERY-025・026・031）。
// （vscode-extension/src/webview-html.cjs・channel.cjs、tools/build-html-pages.cjs、tools/build-vscode-extension.cjs、doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-014〜016）
// Webview の中の動き（TC-DELIVERY-027・028）は E2E、VS Code の実機（TC-DELIVERY-029・030）は npm run test:vscode で確かめる。
const assert = require('assert');
const { buildVscodePage, VSCODE_HEAD_MARKER, readTemplate } = require('../tools/build-html-pages.cjs');
const { buildWebviewHtml, VSCODE_HEAD_MARKER: EXT_MARKER } = require('../vscode-extension/src/webview-html.cjs');
const { stagedManifest, stagedNls, stagedReadme, vsixName, canaryExtensionVersion, STAGE_ITEMS } = require('../tools/build-vscode-extension.cjs');
const { conflictingExtensionId } = require('../vscode-extension/src/channel.cjs');
const Module = require('module');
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
  assert.deepStrictEqual(
    commands.sort(),
    ['lucivo.convertPdfToMarkdown', 'lucivo.showPreview', 'lucivo.showPreviewToSide'],
    'コマンドは 3 つ'
  );
  const customEditors = extPackage.contributes.customEditors || [];
  assert.strictEqual(customEditors.length, 1, 'カスタムエディターを 1 つ登録する');
  assert.strictEqual(customEditors[0].viewType, 'lucivo.customPreview');
  assert.strictEqual(customEditors[0].displayName, '%customEditor.displayName%');
  assert.strictEqual(customEditors[0].priority, 'option', '既定のテキストエディターを奪わず選択肢として出す');
  assert.deepStrictEqual(customEditors[0].selector, [{ filenamePattern: '*.md' }]);
  for (const item of ['out', 'media', 'images', 'README.md']) assert.ok(STAGE_ITEMS.includes(item), `${item} を包む`);
}

// TC-DELIVERY-031: Canary の拡張の包装と、同時に有効にしてはいけない正式版の ID
{
  const label = '1.4.261213032-canary (build id: 42)';
  const ver = canaryExtensionVersion(label);
  assert.strictEqual(ver, '1.4.261213032', '版は表示の版の X.Y.P（Marketplace の版と一致）');
  assert.throws(() => canaryExtensionVersion('1.4.0 (build id: 42)'), /Canary/, 'Canary でない表記は誤り');
  assert.throws(() => canaryExtensionVersion(''), /Canary/, '表記がなければ誤り');
  const manifest = stagedManifest(ver, { canary: true });
  assert.strictEqual(manifest.name, `${extPackage.name}-canary`, '拡張 ID の name に -canary を付ける');
  assert.strictEqual(manifest.preview, true, 'Canary は Marketplace の Preview バッジを有効にする');
  assert.strictEqual(manifest.version, ver);
  assert.strictEqual(manifest.publisher, extPackage.publisher, 'publisher は正式版と同じ');
  assert.strictEqual(stagedManifest(ver).name, extPackage.name, '正式版の name は変えない');
  assert.strictEqual(stagedManifest(ver).preview, undefined, '正式版に preview は付けない');
  for (const file of ['package.nls.json', 'package.nls.ja.json']) {
    const official = stagedNls(file);
    const canaryNls = stagedNls(file, { canary: true });
    assert.strictEqual(canaryNls.displayName, `${official.displayName} Canary`, `${file} の表示名の末尾に Canary`);
    assert.ok(canaryNls.description.includes('Canary') && canaryNls.description !== official.description, `${file} の説明文にも Canary の注意を付ける`);
    assert.ok(official['customEditor.displayName'] && canaryNls['customEditor.displayName'], `${file} にカスタムエディターの表示名がある`);
    assert.ok(official['command.convertPdfToMarkdown'] && canaryNls['command.convertPdfToMarkdown'], `${file} に PDF 変換コマンドの表示名がある`);
  }
  const officialReadme = stagedReadme({ canary: false });
  const canaryReadme = stagedReadme({ canary: true });
  assert.ok(!officialReadme.includes('miyabitones.lucivo-canary'), '正式版の README に Canary の注意書きは入れない');
  assert.ok(canaryReadme.startsWith('> **Note (Lucivo Canary)**') && canaryReadme.includes('miyabitones.lucivo'), 'Canary の README 冒頭に日英の注意書きを入れる');
  assert.strictEqual(vsixName(ver, { canary: true }), 'Lucivo-canary-vscode-v1.4.261213032.vsix', 'Canary の .vsix の名前');
  const officialId = `${extPackage.publisher}.${extPackage.name}`;
  assert.strictEqual(conflictingExtensionId(`${officialId}-canary`), officialId, 'Canary からは正式版の ID');
  assert.strictEqual(conflictingExtensionId(officialId), null, '正式版は警告しない');
  assert.strictEqual(conflictingExtensionId(undefined), null, 'ID がなければ null');

  // Canary の起動時に正式版が有効なら、警告を出してコマンド・カスタムエディター登録の前に中断する
  const warnings = [];
  const registered = [];
  const origLoad = Module._load;
  Module._load = (req, parent, isMain) => {
    if (req === 'vscode') {
      return {
        extensions: { getExtension: id => (id === officialId ? { id } : undefined) },
        window: {
          showWarningMessage: msg => warnings.push(msg),
          onDidChangeActiveTextEditor: () => ({ dispose() {} }),
          registerCustomEditorProvider: id => { registered.push(id); return { dispose() {} }; }
        },
        commands: { registerCommand: id => { registered.push(id); return { dispose() {} }; } },
        workspace: { onDidChangeTextDocument: () => ({ dispose() {} }) },
        l10n: { t: msg => msg }
      };
    }
    return origLoad(req, parent, isMain);
  };
  try {
    delete require.cache[require.resolve('../vscode-extension/src/extension.cjs')];
    const ext = require('../vscode-extension/src/extension.cjs');
    const res = ext.activate({ extension: { id: `${officialId}-canary` }, subscriptions: [] });
    assert.strictEqual(warnings.length, 1, '競合の警告を 1 回出す');
    assert.strictEqual(registered.length, 0, '正式版のコマンド・カスタムエディター登録を妨げないよう中断する');
    assert.strictEqual(res.preview, null);
    assert.strictEqual(res.customEditorProvider, null);
  } finally {
    Module._load = origLoad;
    delete require.cache[require.resolve('../vscode-extension/src/extension.cjs')];
  }
}

// TC-DELIVERY-035: 発表モードと VS Code Zen モードの連動制御（重複通知・複数パネル・パネル破棄）
{
  const { createStageZenController } = require('../vscode-extension/src/stage-zen.cjs');
  const executed = [];
  const zen = createStageZenController(async cmd => { executed.push(cmd); });

  (async () => {
    // 未開始状態で終了通知が来てもトグルしない
    await zen.setActive('preview', false);
    assert.strictEqual(executed.length, 0);
    assert.strictEqual(zen.isZenEntered(), false);

    // 発表開始で 1 回トグル、重複通知ではトグルしない
    await zen.setActive('preview', true);
    await zen.setActive('preview', true);
    assert.deepStrictEqual(executed, ['workbench.action.toggleZenMode']);
    assert.strictEqual(zen.isZenEntered(), true);

    // 別パネルが同時に発表開始しても追加トグルしない
    await zen.setActive('custom:1', true);
    assert.strictEqual(executed.length, 1);
    assert.strictEqual(zen.activeCount(), 2);

    // 片方が終了しても、もう片方が発表中なら Zen モードを維持する
    await zen.setActive('preview', false);
    assert.strictEqual(executed.length, 1);
    assert.strictEqual(zen.isZenEntered(), true);

    // 最後のパネルが破棄（release）されたら Zen モードを解除して元に戻す
    await zen.release('custom:1');
    assert.deepStrictEqual(executed, ['workbench.action.toggleZenMode', 'workbench.action.toggleZenMode']);
    assert.strictEqual(zen.isZenEntered(), false);
    assert.strictEqual(zen.activeCount(), 0);

    // 解除後の重複 release でもトグルしない
    await zen.release('custom:1');
    assert.strictEqual(executed.length, 2);

    console.log('vscode-extension tests passed (TC-DELIVERY-025, TC-DELIVERY-026, TC-DELIVERY-031, TC-DELIVERY-035)');
  })().catch(err => {
    console.error(err);
    process.exit(1);
  });
}
