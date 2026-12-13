// Lucivo for VS Code の拡張本体（FR-WORKSPACE-014、doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-014）。
// 開いている Markdown を、Webview の中の Lucivo（スタンドアロン版と同じ機能）で表示する。
// プレビューは 1 枚で、表示中の Markdown のエディタに追従し、書き換えを少し待ってから送る（VS Code → Lucivo の一方向）
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { buildWebviewHtml } = require('./webview-html.cjs');
const { conflictingExtensionId } = require('./channel.cjs');

const VIEW_TYPE = 'lucivo.preview';
// 打鍵のたびに描き直さず、書き換えが止まってから送る
const UPDATE_DELAY_MS = 300;

function isMarkdown(document) {
  return Boolean(document) && document.languageId === 'markdown';
}

function displayName(document) {
  if (document.uri.scheme === 'untitled') return `${path.basename(document.uri.path) || 'untitled'}.md`;
  return path.basename(document.uri.path) || 'untitled.md';
}

function dirUri(uri) {
  return uri.with({ path: path.posix.dirname(uri.path) });
}

class LucivoPreview {
  constructor(context) {
    this.context = context;
    this.appRoot = vscode.Uri.joinPath(context.extensionUri, 'media', 'app');
    this.panel = null;
    this.document = null;
    this.ready = false;
    this.timer = null;
    this.rootsKey = '';
    // Webview が最後に描いた結果（{ fileName, headingCount }）
    this.lastRendered = null;
  }

  // 拡張の同梱ファイルに加えて、ワークスペースと文書のフォルダの画像を読めるようにする
  resourceRoots(document) {
    const roots = [this.appRoot, ...(vscode.workspace.workspaceFolders || []).map(folder => folder.uri)];
    if (document && document.uri.scheme !== 'untitled') roots.push(dirUri(document.uri));
    return roots;
  }

  show(document, viewColumn) {
    if (this.panel) {
      this.panel.reveal(viewColumn, true);
    } else {
      this.panel = vscode.window.createWebviewPanel(VIEW_TYPE, 'Lucivo', { viewColumn, preserveFocus: true }, {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: this.resourceRoots(document)
      });
      this.panel.iconPath = {
        light: vscode.Uri.joinPath(this.appRoot, 'assets', 'logos', 'light', 'favicon.svg'),
        dark: vscode.Uri.joinPath(this.appRoot, 'assets', 'logos', 'dark', 'favicon.svg')
      };
      this.panel.onDidDispose(() => this.dispose(), null, this.context.subscriptions);
      this.panel.webview.onDidReceiveMessage(message => this.onMessage(message), null, this.context.subscriptions);
      this.rootsKey = '';
    }
    this.setDocument(document);
  }

  setDocument(document) {
    if (!this.panel || !document) return;
    this.document = document;
    this.panel.title = `Lucivo: ${displayName(document)}`;
    const roots = this.resourceRoots(document);
    const key = roots.map(uri => uri.toString()).join('\n');
    if (key !== this.rootsKey) {
      // 読めるフォルダが変わったときは、Webview を作り直して読み込み直す（準備ができたら文書を送る）
      this.rootsKey = key;
      this.ready = false;
      this.panel.webview.options = { enableScripts: true, localResourceRoots: roots };
      this.panel.webview.html = this.html();
      return;
    }
    this.postDocument();
  }

  html() {
    const webview = this.panel.webview;
    const template = fs.readFileSync(vscode.Uri.joinPath(this.appRoot, 'index.html').fsPath, 'utf8');
    return buildWebviewHtml(template, {
      baseUri: webview.asWebviewUri(this.appRoot).toString(),
      cspSource: webview.cspSource
    });
  }

  postDocument() {
    if (!this.panel || !this.ready || !this.document) return;
    const document = this.document;
    this.panel.webview.postMessage({
      type: 'document',
      text: document.getText().replace(/\r\n?/g, '\n'),
      fileName: displayName(document),
      // 文書そのものの Webview 用 URL。Lucivo は、これを基準に相対パスの画像を解決する
      baseUrl: document.uri.scheme === 'untitled' ? null : this.panel.webview.asWebviewUri(document.uri).toString()
    });
  }

  scheduleUpdate(document) {
    if (!this.panel || !this.document || document.uri.toString() !== this.document.uri.toString()) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.postDocument(), UPDATE_DELAY_MS);
  }

  async onMessage(message) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'ready') {
      this.ready = true;
      this.postDocument();
      return;
    }
    if (message.type === 'rendered') {
      this.lastRendered = { fileName: String(message.fileName || ''), headingCount: Number(message.headingCount) || 0 };
      return;
    }
    if (message.type === 'openLink' && typeof message.href === 'string' && this.document) {
      // 文書の中の相対パスの .md を、文書のフォルダを基準にエディタで開く
      const [pathPart] = message.href.split('#');
      let relative;
      try {
        relative = decodeURIComponent(pathPart.split('?')[0]);
      } catch (_) {
        relative = pathPart;
      }
      const target = vscode.Uri.joinPath(dirUri(this.document.uri), relative);
      try {
        const doc = await vscode.workspace.openTextDocument(target);
        const editorColumn = vscode.window.visibleTextEditors.find(e => e.document === this.document)?.viewColumn;
        await vscode.window.showTextDocument(doc, { viewColumn: editorColumn || vscode.ViewColumn.One });
      } catch (_) {
        vscode.window.showWarningMessage(vscode.l10n.t('Lucivo: Could not open {0}', relative));
      }
    }
  }

  dispose() {
    clearTimeout(this.timer);
    this.panel = null;
    this.document = null;
    this.ready = false;
    this.rootsKey = '';
  }
}

function activate(context) {
  // Canary は正式版と同時に有効にしない前提。コマンド登録の重複例外を起こさず正式版を優先させるため、警告して中断する（FR-WORKSPACE-015）
  const conflicting = conflictingExtensionId(context.extension.id);
  if (conflicting && vscode.extensions.getExtension(conflicting)) {
    vscode.window.showWarningMessage(vscode.l10n.t('Lucivo Canary: The official Lucivo extension is also enabled. Disable one of them, because their commands conflict.'));
    return { preview: null };
  }

  const preview = new LucivoPreview(context);

  const targetDocument = async uri => {
    if (uri instanceof vscode.Uri) return vscode.workspace.openTextDocument(uri);
    const editor = vscode.window.activeTextEditor;
    return editor && isMarkdown(editor.document) ? editor.document : null;
  };

  const open = sideBySide => async uri => {
    const document = await targetDocument(uri);
    if (!document) {
      vscode.window.showInformationMessage(vscode.l10n.t('Lucivo: Open a Markdown file first.'));
      return;
    }
    const active = vscode.window.activeTextEditor?.viewColumn;
    preview.show(document, sideBySide ? vscode.ViewColumn.Beside : (active || vscode.ViewColumn.Active));
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('lucivo.showPreviewToSide', open(true)),
    vscode.commands.registerCommand('lucivo.showPreview', open(false)),
    vscode.workspace.onDidChangeTextDocument(event => preview.scheduleUpdate(event.document)),
    vscode.window.onDidChangeActiveTextEditor(editor => {
      if (preview.panel && editor && isMarkdown(editor.document)) preview.setDocument(editor.document);
    })
  );

  // 拡張のテスト（vscode-extension/test/）から、プレビューの状態を確かめるための入口
  return { preview };
}

function deactivate() {}

module.exports = { activate, deactivate };
