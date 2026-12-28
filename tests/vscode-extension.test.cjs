// VS Code 拡張版の HTML と包装を確かめる（TC-DELIVERY-025・026・031）。
// （vscode-extension/src/webview-html.cjs・channel.cjs、tools/build-html-pages.cjs、tools/build-vscode-extension.cjs、doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-014〜016）
// Webview の中の動き（TC-DELIVERY-027・028）は E2E、VS Code の実機（TC-DELIVERY-029・030）は npm run test:vscode で確かめる。
const assert = require('assert');
const { buildVscodePage, VSCODE_HEAD_MARKER, readTemplate } = require('../tools/build-html-pages.cjs');
const { buildWebviewHtml, VSCODE_HEAD_MARKER: EXT_MARKER } = require('../vscode-extension/src/webview-html.cjs');
const {
  stagedManifest,
  stagedNls,
  stagedReadme,
  vsixName,
  canaryExtensionVersion,
  vscodePreReleaseVersion,
  STAGE_ITEMS
} = require('../tools/build-vscode-extension.cjs');
const { vscodeVersion } = require('../tools/version.cjs');
const { isCanaryId, isVscodePreReleaseVersion } = require('../vscode-extension/src/channel.cjs');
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

// TC-DELIVERY-026: 包装の manifest。版は本体の package.json から PATCH 圧縮した版にそろえ、Marketplace の必須項目を持つ
{
  const manifest = stagedManifest();
  assert.strictEqual(manifest.version, vscodeVersion(rootPackage.version), '拡張の版は本体の PATCH 圧縮版と一致する');
  assert.strictEqual(stagedManifest('9.8.700000000').version, '9.8.700000000', '指定した版を入れる');
  assert.strictEqual(vsixName('1.2.3'), 'Lucivo-vscode-v1.2.3.vsix', '.vsix の名前');
  assert.ok(manifest.publisher && manifest.name && manifest.engines && manifest.engines.vscode, 'publisher・name・engines.vscode がある');
  assert.ok(manifest.repository && manifest.license === 'MIT' && manifest.icon === 'images/icon.png', 'repository・license・icon がある');
  assert.strictEqual(manifest.main, './out/extension.js', '入口はまとめた拡張本体');
  const commands = extPackage.contributes.commands.map(c => c.command);
  assert.deepStrictEqual(
    commands.sort(),
    [
      'lucivo.clearStyleCache',
      'lucivo.convertPdfToMarkdown',
      'lucivo.downloadAllStyles',
      'lucivo.showDiffPreview',
      'lucivo.showDiffPreviewToSide',
      'lucivo.showPreview',
      'lucivo.showPreviewToSide'
    ],
    'コマンドは 7 つ'
  );
  const explorerCmds = (extPackage.contributes.menus['explorer/context'] || []).map(m => m.command);
  assert.ok(!explorerCmds.includes('lucivo.compareMarkdownFiles'), 'エクスプローラーに独自比較メニューを出さない');
  assert.ok(
    extPackage.contributes.configuration &&
      extPackage.contributes.configuration.properties &&
      extPackage.contributes.configuration.properties['lucivo.styleCacheMaxSizeMB'],
    'スタイルキャッシュ上限サイズの設定項目がある'
  );
  const customEditors = extPackage.contributes.customEditors || [];
  assert.strictEqual(customEditors.length, 1, 'カスタムエディターを 1 つ登録する');
  assert.strictEqual(customEditors[0].viewType, 'lucivo.customPreview');
  assert.strictEqual(customEditors[0].displayName, '%customEditor.displayName%');
  assert.strictEqual(customEditors[0].priority, 'option', '既定のテキストエディターを奪わず選択肢として出す');
  assert.deepStrictEqual(customEditors[0].selector, [{ filenamePattern: '*.md' }]);
  for (const item of ['out', 'media', 'images', 'README.md']) assert.ok(STAGE_ITEMS.includes(item), `${item} を包む`);
}

// TC-DELIVERY-031: 単一拡張 ID プレリリース版の包装と版番号によるプレリリース判定
{
  const label = '1.4.261213032-canary (build id: 42)';
  const fileVer = canaryExtensionVersion(label);
  assert.strictEqual(fileVer, '1.4.261213032', 'ファイル名用の版は表示の版の X.Y.P');
  assert.throws(() => canaryExtensionVersion('1.4.0 (build id: 42)'), /Canary/, 'Canary でない表記は誤り');
  assert.throws(() => canaryExtensionVersion(''), /Canary/, '表記がなければ誤り');

  const manifestVer = vscodePreReleaseVersion('1.4.26347032');
  assert.strictEqual(manifestVer, '1.4.26347032', 'manifest 用の版は X.Y.(Z * 10^8 + YYDDDttt)');
  assert.throws(() => vscodePreReleaseVersion(''), /LUCIVO_VSCODE_VERSION/, '未指定は誤り');
  assert.throws(() => vscodePreReleaseVersion('1.4.26347032-canary'), /X\.Y\.Z/, 'サフィックス付きは誤り');

  const manifest = stagedManifest(manifestVer);
  assert.strictEqual(manifest.name, extPackage.name, '単一拡張 ID のため name は正式版と共通');
  assert.strictEqual(manifest.preview, undefined, '--pre-release 運用のため preview は付けない');
  assert.strictEqual(manifest.version, manifestVer);
  assert.strictEqual(manifest.publisher, extPackage.publisher, 'publisher は正式版と同じ');
  for (const file of ['package.nls.json', 'package.nls.ja.json']) {
    const nls = stagedNls(file);
    assert.ok(nls.displayName && !nls.displayName.endsWith('Canary'), `${file} の表示名は単一拡張として共通`);
    assert.ok(nls['customEditor.displayName'], `${file} にカスタムエディターの表示名がある`);
    assert.ok(nls['command.convertPdfToMarkdown'], `${file} に PDF 変換コマンドの表示名がある`);
    assert.ok(nls['command.showDiffPreviewToSide'], `${file} に差分プレビュー（横）コマンドの表示名がある`);
    assert.ok(nls['command.showDiffPreview'], `${file} に差分プレビューコマンドの表示名がある`);
  }
  const officialReadme = stagedReadme({ canary: false });
  const canaryReadme = stagedReadme({ canary: true });
  assert.ok(!officialReadme.includes('Pre-Release'), '正式版の README にプレリリース注意書きは入れない');
  assert.ok(canaryReadme.startsWith('> **Note (Pre-Release)**') && canaryReadme.includes('miyabitones.lucivo'), 'プレリリースの README 冒頭に日英の注意書きを入れる');
  assert.strictEqual(vsixName(fileVer, { canary: true }), 'Lucivo-canary-vscode-v1.4.261213032.vsix', 'Canary の .vsix の名前');

  assert.strictEqual(isVscodePreReleaseVersion('1.4.26347032'), true, 'Z = 0 のプレリリース版を判定する');
  assert.strictEqual(isVscodePreReleaseVersion('1.4.126347032'), true, 'Z = 1 のプレリリース版を判定する');
  assert.strictEqual(isVscodePreReleaseVersion('1.4.0'), false, 'Z = 0 の正式版は false');
  assert.strictEqual(isVscodePreReleaseVersion('1.4.100000000'), false, 'Z = 1 の正式版は false');
  assert.strictEqual(isVscodePreReleaseVersion('1.13.1'), false, '旧未圧縮の正式版を誤認しない');
  assert.strictEqual(isVscodePreReleaseVersion('0.0.0-dev'), false, '開発版文字列は false');
  assert.strictEqual(isCanaryId('miyabitones.lucivo-canary'), true, '旧 -canary ID の後方互換判定');
  assert.strictEqual(isCanaryId('miyabitones.lucivo'), false);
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

    // TC-PDF2MD-015: VS Code 拡張ホスト側 .jxl デコード・PNG 変換・許可ルート境界検証（DD-PDF2MD-085）
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const {
      encodeRgbaToPng,
      decodeJxlBufferToPngDataUrl,
      resolveAllowedJxlPath,
      decodeJxlFileToDataUrl
    } = require('../vscode-extension/src/jxl-decoder-host.cjs');

    // 1. RGBA -> PNG エンコードのマジックバイト確認
    const sampleRgba = new Uint8ClampedArray([
      255, 0, 0, 255,   0, 255, 0, 255,
      0, 0, 255, 255,   255, 255, 255, 255
    ]);
    const rawPng = encodeRgbaToPng(sampleRgba, 2, 2);
    assert.deepStrictEqual(
      Array.from(rawPng.subarray(0, 8)),
      [137, 80, 78, 71, 13, 10, 26, 10],
      'PNG シグネチャが正しい'
    );

    // 2. パス解決と許可ルート境界検証
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lucivo-jxl-test-'));
    try {
      const docPath = path.join(tmpRoot, 'docs', 'sample.md');
      const assetPath = path.join(tmpRoot, 'docs', 'assets', 'fig.jxl');
      fs.mkdirSync(path.dirname(assetPath), { recursive: true });

      assert.strictEqual(
        resolveAllowedJxlPath({ rawSrc: './assets/fig.jxl', documentFsPath: docPath, allowedRoots: [tmpRoot] }),
        assetPath,
        '許可ルート内の相対 .jxl パスを解決できる'
      );
      assert.strictEqual(
        resolveAllowedJxlPath({ rawSrc: '../../../outside.jxl', documentFsPath: docPath, allowedRoots: [tmpRoot] }),
        null,
        '許可ルート外へのパストラバーサルを拒否する'
      );
      assert.strictEqual(
        resolveAllowedJxlPath({ rawSrc: './assets/fig.png', documentFsPath: docPath, allowedRoots: [tmpRoot] }),
        null,
        '.jxl 以外の拡張子を拒否する'
      );
      assert.strictEqual(
        resolveAllowedJxlPath({ rawSrc: 'https://example.com/a.jxl', documentFsPath: docPath, allowedRoots: [tmpRoot] }),
        null,
        'リモート URL はローカルファイルとして解決しない'
      );

      // 3. 実 .jxl バイナリのエンコード → デコード往復検証
      const [jxlEncMod, jxlMetaMod, webpUtilsMod] = await Promise.all([
        import('@jsquash/jxl/codec/enc/jxl_enc.js'),
        import('@jsquash/jxl/meta.js'),
        import('@jsquash/webp/utils.js')
      ]);
      const encWasmBytes = fs.readFileSync(
        path.resolve(__dirname, '..', 'node_modules', '@jsquash', 'jxl', 'codec', 'enc', 'jxl_enc.wasm')
      );
      const encWasmMod = await WebAssembly.compile(encWasmBytes);
      const enc = await webpUtilsMod.initEmscriptenModule(jxlEncMod.default || jxlEncMod, encWasmMod);
      const jxlBytes = enc.encode(sampleRgba, 2, 2, { ...jxlMetaMod.defaultOptions, lossless: true, effort: 1 });
      assert.ok(jxlBytes && jxlBytes.byteLength > 0, 'テスト用 .jxl バイナリを生成できる');

      const dataUrl = await decodeJxlBufferToPngDataUrl(new Uint8Array(jxlBytes));
      assert.ok(typeof dataUrl === 'string' && dataUrl.startsWith('data:image/png;base64,'), '.jxl を PNG data URL へデコードできる');
      const decodedPng = Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
      assert.deepStrictEqual(Array.from(decodedPng.subarray(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);

      // 4. ファイル読み込み＋キャッシュ動作
      fs.writeFileSync(assetPath, Buffer.from(jxlBytes));
      const fromFile1 = await decodeJxlFileToDataUrl(assetPath);
      const fromFile2 = await decodeJxlFileToDataUrl(assetPath);
      assert.strictEqual(fromFile1, fromFile2, '同一ファイル再要求時はキャッシュから同じ data URL を返す');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }

    // TC-PDF2MD-016: VS Code 変換専用 Webview の CSP 生成と base64 仮想ファイル書き出し・境界検証（DD-PDF2MD-086）
    const { buildPdf2MdRunnerHtml } = require('../vscode-extension/src/pdf2md-webview-host.cjs');
    const { writeVirtualFilesToDirectory } = require('../vscode-extension/src/pdf2md-host.cjs');
    const runnerCspSource = 'https://file+.vscode-resource.vscode-cdn.net';
    const runnerHtml = buildPdf2MdRunnerHtml({
      scriptUri: `${runnerCspSource}/ext/out/pdf2md/pdf2md-webview.js`,
      cspSource: runnerCspSource,
      title: 'Lucivo: Converting demo.pdf…'
    });
    const runnerCsp = (runnerHtml.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
    assert.ok(runnerCsp.includes("default-src 'none'"), '変換専用 Webview の CSP は既定拒否');
    assert.ok(runnerCsp.includes(`script-src ${runnerCspSource} 'wasm-unsafe-eval'`), 'WASM 実行のみ許可');
    assert.ok(runnerCsp.includes(`worker-src ${runnerCspSource} blob:`), '並列エンコード Worker を許可');
    assert.ok(!runnerCsp.includes("'unsafe-eval'"), 'unsafe-eval は許可しない');

    const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'lucivo-pdf2md-out-'));
    try {
      const sampleBin = Buffer.from([0x00, 0x01, 0x02, 0xff]);
      const written = await writeVirtualFilesToDirectory(tmpOut, {
        markdownPath: 'demo.md',
        metadata: { totalPages: 1 },
        files: [
          { path: 'demo.md', text: '# Hello\n', mimeType: 'text/markdown' },
          { path: 'assets/p001_b001.jxl', dataBase64: sampleBin.toString('base64'), mimeType: 'image/jxl' }
        ]
      });
      assert.strictEqual(fs.readFileSync(written.markdownFilePath, 'utf8'), '# Hello\n');
      assert.deepStrictEqual(
        fs.readFileSync(path.join(tmpOut, 'assets', 'p001_b001.jxl')),
        sampleBin,
        'base64 バイナリが欠損なく書き出される'
      );
      await assert.rejects(
        () => writeVirtualFilesToDirectory(tmpOut, {
          markdownPath: 'demo.md',
          metadata: {},
          files: [{ path: '../escape.txt', text: 'bad', mimeType: 'text/plain' }]
        }),
        /Invalid virtual file path/,
        'パストラバーサルを拒否する'
      );
    } finally {
      fs.rmSync(tmpOut, { recursive: true, force: true });
    }

    // TC-MERMAID-079: VS Code 拡張ホスト側での Mermaid レイアウト安全書き戻し（FR-MERMAID-011, DD-MERMAID-106）
    const {
      findMermaidBlockReplacement,
      handleApplyDiagramLayoutMessage
    } = require('../vscode-extension/src/diagram-layout-host.cjs');

    const sampleMd = [
      '# Sample',
      '',
      '```mermaid',
      'flowchart TD',
      '  A --> B',
      '```',
      '',
      '```mermaid',
      'flowchart LR',
      '  C --> D',
      '```'
    ].join('\n');

    const nextBlock = 'flowchart TD\n  A --> B\n%% lucivo-layout: {"v":1,"nodes":{"A":{"x":10,"y":20}}}';
    const found = findMermaidBlockReplacement(sampleMd, 'flowchart TD\n  A --> B', nextBlock);
    assert.ok(found, '対象 Mermaid ブロックの範囲を特定できる');
    const appliedMd = sampleMd.slice(0, found.startOffset) + found.replacementText + sampleMd.slice(found.endOffset);
    assert.ok(appliedMd.includes('%% lucivo-layout:'), '対象ブロックへレイアウトコメントが挿入される');
    assert.ok(appliedMd.includes('C --> D'), '他の Mermaid ブロックは維持される');

    // WorkspaceEdit 適用と成功応答の検証
    const posted = [];
    const appliedEdits = [];
    const mockVscode = {
      Range: class Range {
        constructor(start, end) { this.start = start; this.end = end; }
      },
      WorkspaceEdit: class WorkspaceEdit {
        constructor() { this.ops = []; }
        replace(uri, range, text) { this.ops.push({ uri, range, text }); }
      },
      workspace: {
        async applyEdit(edit) {
          appliedEdits.push(edit);
          return true;
        }
      }
    };
    const mockDoc = {
      uri: 'file:///demo.md',
      getText: () => sampleMd,
      positionAt: offset => ({ offset })
    };
    const mockWebview = {
      postMessage: msg => posted.push(msg)
    };

    const okApply = await handleApplyDiagramLayoutMessage(
      mockWebview,
      mockDoc,
      { requestId: 1, originalCode: 'flowchart TD\n  A --> B', nextCode: nextBlock },
      mockVscode
    );
    assert.strictEqual(okApply, true);
    assert.strictEqual(appliedEdits.length, 1);
    assert.strictEqual(appliedEdits[0].ops[0].text, `${nextBlock}\n`);
    assert.deepStrictEqual(posted[0], { type: 'applyDiagramLayoutResult', requestId: 1, ok: true });

    // 該当ブロック不一致時は編集を行わず安全に失敗応答を返す
    const ngApply = await handleApplyDiagramLayoutMessage(
      mockWebview,
      mockDoc,
      { requestId: 2, originalCode: 'flowchart TD\n  MISSING --> Z', nextCode: 'flowchart TD\n  Z --> Z' },
      mockVscode
    );
    assert.strictEqual(ngApply, false);
    assert.strictEqual(appliedEdits.length, 1, '不一致時は WorkspaceEdit を発行しない');
    assert.deepStrictEqual(posted[1], {
      type: 'applyDiagramLayoutResult',
      requestId: 2,
      ok: false,
      reason: 'block-not-found'
    });

    // TC-DELIVERY-037: VS Code 拡張ホスト側の表示位置連動設定・転送判定・逆方向移動と呼び返し抑止（#653）
    {
      const syncProp = extPackage.contributes.configuration.properties['lucivo.syncScroll'];
      assert.ok(syncProp, 'lucivo.syncScroll 設定項目がある');
      assert.strictEqual(syncProp.default, 'cursor', '既定はカーソル移動連動のみ');
      assert.deepStrictEqual(syncProp.enum, ['cursor', 'cursorAndScroll', 'off']);
      for (const file of ['package.nls.json', 'package.nls.ja.json']) {
        const nls = stagedNls(file);
        assert.ok(nls['config.syncScroll'], `${file} に config.syncScroll がある`);
        assert.ok(nls['config.syncScroll.cursor'], `${file} に config.syncScroll.cursor がある`);
        assert.ok(nls['config.syncScroll.cursorAndScroll'], `${file} に config.syncScroll.cursorAndScroll がある`);
        assert.ok(nls['config.syncScroll.off'], `${file} に config.syncScroll.off がある`);
      }

      const {
        normalizeSyncScrollMode,
        createEditorSyncController
      } = require('../vscode-extension/src/editor-sync-host.cjs');

      assert.strictEqual(normalizeSyncScrollMode('cursor'), 'cursor');
      assert.strictEqual(normalizeSyncScrollMode('cursorAndScroll'), 'cursorAndScroll');
      assert.strictEqual(normalizeSyncScrollMode('off'), 'off');
      assert.strictEqual(normalizeSyncScrollMode('invalid'), 'cursor');
      assert.strictEqual(normalizeSyncScrollMode(undefined), 'cursor');

      let currentMode = 'cursor';
      let currentTime = 1000;
      const syncCtrl = createEditorSyncController({
        getSyncMode: () => currentMode,
        now: () => currentTime,
        suppressMs: 400
      });
      const uriKey = 'file:///demo.md';

      // 既定（cursor）: カーソル移動は転送、ホイールスクロールは転送しない
      assert.strictEqual(syncCtrl.shouldForwardSelection(uriKey), true);
      assert.strictEqual(syncCtrl.shouldForwardVisibleRange(uriKey), false);

      // cursorAndScroll: 両方転送
      currentMode = 'cursorAndScroll';
      assert.strictEqual(syncCtrl.shouldForwardSelection(uriKey), true);
      assert.strictEqual(syncCtrl.shouldForwardVisibleRange(uriKey), true);

      // off: 両方転送しない
      currentMode = 'off';
      assert.strictEqual(syncCtrl.shouldForwardSelection(uriKey), false);
      assert.strictEqual(syncCtrl.shouldForwardVisibleRange(uriKey), false);

      // 逆方向移動（プレビュー → エディタ）と呼び返し抑止
      const revealed = [];
      const mockEditor = {
        document: { uri: { toString: () => uriKey }, lineCount: 20 },
        selection: null,
        revealRange(range, revealType) { revealed.push({ range, revealType }); }
      };
      const mockSyncVscode = {
        Position: class Position {
          constructor(line, character) { this.line = line; this.character = character; }
        },
        Selection: class Selection {
          constructor(anchor, active) { this.anchor = anchor; this.active = active; }
        },
        Range: class Range {
          constructor(start, end) { this.start = start; this.end = end; }
        },
        TextEditorRevealType: { AtTop: 3 },
        window: { visibleTextEditors: [mockEditor] }
      };

      // off のときは移動しない
      assert.strictEqual(syncCtrl.handleRevealEditorLine(mockEditor.document, 10, mockSyncVscode), false);
      assert.strictEqual(revealed.length, 0);

      // cursor モードで逆方向移動（行番号は [0, lineCount-1] にクランプ）
      currentMode = 'cursor';
      assert.strictEqual(syncCtrl.handleRevealEditorLine(mockEditor.document, 99, mockSyncVscode), true);
      assert.strictEqual(mockEditor.selection.active.line, 19);
      assert.strictEqual(revealed.length, 1);
      assert.strictEqual(revealed[0].range.start.line, 19);
      assert.strictEqual(revealed[0].revealType, 3);

      // 抑止期間（400ms 未満）はエディタ→プレビューへの呼び返しを抑止し、経過後に解除される
      assert.strictEqual(syncCtrl.shouldForwardSelection(uriKey), false);
      currentTime += 399;
      assert.strictEqual(syncCtrl.shouldForwardSelection(uriKey), false);
      currentTime += 1;
      assert.strictEqual(syncCtrl.shouldForwardSelection(uriKey), true);
    }

    console.log('vscode-extension tests passed (TC-DELIVERY-025, TC-DELIVERY-026, TC-DELIVERY-031, TC-DELIVERY-035, TC-DELIVERY-037, TC-PDF2MD-015, TC-PDF2MD-016, TC-MERMAID-079)');
  })().catch(err => {
    console.error(err);
    process.exit(1);
  });
}
