// VS Code 拡張の差分プレビューホスト契約テスト（TC-DIFF-007, ARC-DIFF-006）。
const assert = require('assert');
const path = require('path');
const {
  DIFF_VIEW_TYPE,
  extractDiffUrisFromTabInput,
  formatDiffLabel,
  formatDiffSubLabel,
  computeDiffResourceRoots,
  buildDiffDocumentMessage,
  makeGitOriginalUri,
  resolveDiffUrisForCommand,
  LucivoDiffPreview
} = require('../vscode-extension/src/diff-host.cjs');

function makeUri(scheme, rawPath, query = '') {
  return {
    scheme,
    path: rawPath,
    fsPath: rawPath,
    query,
    with(changes) {
      return makeUri(
        changes.scheme ?? this.scheme,
        changes.path ?? this.path,
        changes.query ?? this.query
      );
    },
    toString() {
      return `${this.scheme}://${this.path}${this.query ? `?${this.query}` : ''}`;
    }
  };
}

async function run() {
  assert.strictEqual(DIFF_VIEW_TYPE, 'lucivo.diffPreview');

  // 1. Diff Editor タブからの URI 抽出
  const orig = makeUri('git', '/repo/doc.md', JSON.stringify({ path: '/repo/doc.md', ref: 'HEAD' }));
  const mod = makeUri('file', '/repo/doc.md');
  const pair = extractDiffUrisFromTabInput({ original: orig, modified: mod });
  assert.deepStrictEqual(pair, { original: orig, modified: mod });
  assert.strictEqual(extractDiffUrisFromTabInput({ uri: mod }), null, '通常テキストタブは null');
  assert.strictEqual(extractDiffUrisFromTabInput(null), null);

  // 2. ラベル・サブラベル整形
  assert.strictEqual(formatDiffLabel(mod), 'doc.md');
  assert.strictEqual(formatDiffLabel(makeUri('untitled', '/draft')), 'draft.md');
  assert.strictEqual(formatDiffSubLabel(orig), 'git:HEAD');
  assert.strictEqual(formatDiffSubLabel(makeUri('git', '/repo/doc.md', JSON.stringify({ ref: '~' }))), 'git:INDEX');
  assert.strictEqual(formatDiffSubLabel(makeUri('git', '/repo/doc.md', JSON.stringify({ ref: '418a2a2a5466' }))), 'git:418a2a2');
  assert.strictEqual(formatDiffSubLabel(mod), '');

  // 3. localResourceRoots の計算（重複排除・file スキームのみ親ディレクトリ追加）
  const appRoot = makeUri('file', '/ext/media/app');
  const cacheRoot = makeUri('file', '/cache/styles');
  const wsFolder = { uri: makeUri('file', '/repo') };
  const otherFile = makeUri('file', '/other/v2.md');
  const roots = computeDiffResourceRoots(appRoot, orig, otherFile, [wsFolder], cacheRoot);
  const rootStrs = roots.map(u => u.toString());
  assert.ok(rootStrs.includes('file:///ext/media/app'));
  assert.ok(rootStrs.includes('file:///cache/styles'));
  assert.ok(rootStrs.includes('file:///repo'));
  assert.ok(rootStrs.includes('file:///other'));
  assert.ok(!rootStrs.some(s => s.startsWith('git://')), 'git スキームの URI は許可ルートに含めない');

  // 4. メッセージ構築（CRLF 正規化）
  const msg = buildDiffDocumentMessage({
    leftUri: orig,
    rightUri: mod,
    leftText: '# A\r\nline1\r\n',
    rightText: '# A\nline2\n',
    leftBaseUrl: null,
    rightBaseUrl: 'https://webview/repo/doc.md',
    update: true,
    preserveScroll: true
  });
  assert.strictEqual(msg.type, 'diffDocument');
  assert.strictEqual(msg.left.text, '# A\nline1\n');
  assert.strictEqual(msg.right.text, '# A\nline2\n');
  assert.strictEqual(msg.left.subLabel, 'git:HEAD');
  assert.strictEqual(msg.right.baseUrl, 'https://webview/repo/doc.md');
  assert.strictEqual(msg.update, true);
  assert.strictEqual(msg.preserveScroll, true);

  // 5. makeGitOriginalUri / resolveDiffUrisForCommand
  const gitUri = makeGitOriginalUri(mod, 'HEAD');
  assert.strictEqual(gitUri.scheme, 'git');
  assert.strictEqual(JSON.parse(gitUri.query).ref, 'HEAD');

  const multiPicked = await resolveDiffUrisForCommand(mod, [mod, otherFile], { window: {}, l10n: { t: s => s } });
  assert.deepStrictEqual(multiPicked, { original: mod, modified: otherFile });

  const fromScm = await resolveDiffUrisForCommand({ resourceUri: mod }, [], { window: {}, l10n: { t: s => s } });
  assert.strictEqual(fromScm.original.scheme, 'git');
  assert.strictEqual(fromScm.modified, mod);

  const fromActiveTab = await resolveDiffUrisForCommand(undefined, [], {
    window: { tabGroups: { activeTabGroup: { activeTab: { input: { original: orig, modified: mod } } } } },
    l10n: { t: s => s }
  });
  assert.deepStrictEqual(fromActiveTab, { original: orig, modified: mod });

  // 6. LucivoDiffPreview のライフサイクル・片側欠落許容・openTextDiff・decodeJxl(side)
  const posted = [];
  const executedCommands = [];
  const decodedDocs = [];
  let messageHandler = null;
  let disposeHandler = null;

  const mockVscode = {
    Uri: {
      joinPath(base, ...segments) {
        return makeUri(base.scheme, path.posix.join(base.path, ...segments));
      }
    },
    ViewColumn: { Beside: 2 },
    workspace: {
      workspaceFolders: [wsFolder],
      async openTextDocument(uri) {
        if (uri.scheme === 'git') throw new Error('new file not in git');
        return { uri, getText: () => '# Updated\n' };
      }
    },
    window: {
      createWebviewPanel() {
        return {
          title: '',
          iconPath: null,
          webview: {
            options: {},
            html: '',
            asWebviewUri: uri => makeUri('https', `webview${uri.path}`),
            postMessage(payload) { posted.push(payload); },
            onDidReceiveMessage(fn) { messageHandler = fn; return { dispose() {} }; }
          },
          reveal() {},
          onDidDispose(fn) { disposeHandler = fn; return { dispose() {} }; }
        };
      },
      showWarningMessage() {}
    },
    commands: {
      async executeCommand(cmd, ...args) { executedCommands.push({ cmd, args }); }
    },
    l10n: { t: s => s }
  };

  const diffPreview = new LucivoDiffPreview({
    vscode: mockVscode,
    context: { extensionUri: makeUri('file', '/ext'), subscriptions: [] },
    stylePackCache: null,
    styleCacheRoot: cacheRoot,
    buildHtml: () => '<html></html>',
    handleStylePackMessage: async () => false,
    handleDecodeJxlMessage: async (_wv, doc, _root, m) => { decodedDocs.push({ doc, side: m.side }); }
  });

  const shown = await diffPreview.show(orig, mod, mockVscode.ViewColumn.Beside);
  assert.strictEqual(shown, true, '片側が Git に存在しなくても新規ファイルとして開ける');
  assert.ok(diffPreview.panel, 'Webview パネルが作成される');

  await messageHandler({ type: 'ready' });
  assert.strictEqual(posted.length, 1);
  assert.strictEqual(posted[0].type, 'diffDocument');
  assert.strictEqual(posted[0].left.text, '');
  assert.strictEqual(posted[0].left.subLabel, '(empty)');
  assert.strictEqual(posted[0].right.text, '# Updated\n');

  await messageHandler({ type: 'diffRendered', fileName: 'doc.md', sectionCount: 1, changeCount: 1 });
  assert.deepStrictEqual(diffPreview.lastRendered, { fileName: 'doc.md', sectionCount: 1, changeCount: 1 });

  await messageHandler({ type: 'openTextDiff' });
  assert.strictEqual(executedCommands.length, 1);
  assert.strictEqual(executedCommands[0].cmd, 'vscode.diff');

  await messageHandler({ type: 'decodeJxl', requestId: 1, side: 'right', src: 'a.jxl' });
  assert.strictEqual(decodedDocs.length, 1);
  assert.strictEqual(decodedDocs[0].doc.uri, mod);

  disposeHandler();
  assert.strictEqual(diffPreview.panel, null);

  console.log('ALL vscode-diff-host tests PASSED (TC-DIFF-007)');
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
