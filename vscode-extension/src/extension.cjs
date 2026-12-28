// Lucivo for VS Code の拡張本体（FR-WORKSPACE-014、doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-014、#585・#586）。
// 開いている Markdown を、Webview の中の Lucivo（スタンドアロン版と同じ機能）で表示する。
// - コマンド起動パネル（lucivo.preview）: プレビューは 1 枚で、表示中の Markdown のエディタに追従する（VS Code → Lucivo の一方向）
// - カスタムエディター（lucivo.customPreview）: 「テキスト エディター ∨」や既定ビューアー設定からタブ単位で Lucivo 表示する
// - 発表モード連動: Webview からの stageShow 通知を受けて VS Code の Zen モード（全画面）を自動切替する
const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildWebviewHtml } = require('./webview-html.cjs');
const { createStageZenController } = require('./stage-zen.cjs');
const { convertPdfViaWebview } = require('./pdf2md-webview-host.cjs');
const {
  createStylePackCache,
  resolveStylePackBaseUrl,
  DEFAULT_MAX_SIZE_MB
} = require('./style-pack-cache.cjs');
const {
  resolveAllowedJxlPath,
  decodeJxlFileToDataUrl,
  decodeJxlBufferToPngDataUrl
} = require('./jxl-decoder-host.cjs');
const {
  findMermaidBlockReplacement,
  handleApplyDiagramLayoutMessage: handleApplyDiagramLayoutMessageCore
} = require('./diagram-layout-host.cjs');
const {
  createEditorSyncController,
  normalizeSyncScrollMode,
  DEFAULT_SYNC_SCROLL_MODE
} = require('./editor-sync-host.cjs');
const {
  DIFF_VIEW_TYPE,
  LucivoDiffPreview,
  createCustomDiffPairDetector,
  findDiffTabForDocument,
  resolveDiffUrisForCommand
} = require('./diff-host.cjs');

const VIEW_TYPE = 'lucivo.preview';
const CUSTOM_VIEW_TYPE = 'lucivo.customPreview';
// 打鍵のたびに描き直さず、書き換えが止まってから送る
const UPDATE_DELAY_MS = 300;
const SELECTION_SYNC_DELAY_MS = 30;
const SCROLL_SYNC_DELAY_MS = 80;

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

function getStyleCacheMaxSizeMB() {
  const cfg = vscode.workspace && typeof vscode.workspace.getConfiguration === 'function'
    ? vscode.workspace.getConfiguration('lucivo')
    : null;
  const val = cfg ? Number(cfg.get('styleCacheMaxSizeMB', DEFAULT_MAX_SIZE_MB)) : DEFAULT_MAX_SIZE_MB;
  return Number.isFinite(val) && val >= 0 ? val : DEFAULT_MAX_SIZE_MB;
}

function getSyncScrollMode() {
  const cfg = vscode.workspace && typeof vscode.workspace.getConfiguration === 'function'
    ? vscode.workspace.getConfiguration('lucivo')
    : null;
  const raw = cfg ? cfg.get('syncScroll', DEFAULT_SYNC_SCROLL_MODE) : DEFAULT_SYNC_SCROLL_MODE;
  return normalizeSyncScrollMode(raw);
}

// 拡張の同梱ファイル・スタイルキャッシュに加えて、ワークスペースと文書のフォルダの画像を読めるようにする
function resourceRoots(appRoot, document, styleCacheRoot) {
  const roots = [appRoot];
  if (styleCacheRoot) roots.push(styleCacheRoot);
  roots.push(...(vscode.workspace.workspaceFolders || []).map(folder => folder.uri));
  if (document && document.uri.scheme !== 'untitled') roots.push(dirUri(document.uri));
  return roots;
}

function buildHtml(webview, appRoot) {
  const template = fs.readFileSync(vscode.Uri.joinPath(appRoot, 'index.html').fsPath, 'utf8');
  return buildWebviewHtml(template, {
    baseUri: webview.asWebviewUri(appRoot).toString(),
    cspSource: webview.cspSource
  });
}

function postDocumentToWebview(webview, document) {
  webview.postMessage({
    type: 'document',
    text: document.getText().replace(/\r\n?/g, '\n'),
    fileName: displayName(document),
    // 文書そのものの Webview 用 URL。Lucivo は、これを基準に相対パスの画像を解決する
    baseUrl: document.uri.scheme === 'untitled' ? null : webview.asWebviewUri(document.uri).toString()
  });
}

async function openRelativeLink(document, href) {
  if (!document || typeof href !== 'string') return;
  // 文書の中の相対パスの .md を、文書のフォルダを基準にエディタで開く
  const [pathPart] = href.split('#');
  let relative;
  try {
    relative = decodeURIComponent(pathPart.split('?')[0]);
  } catch (_) {
    relative = pathPart;
  }
  const target = vscode.Uri.joinPath(dirUri(document.uri), relative);
  try {
    const doc = await vscode.workspace.openTextDocument(target);
    const editorColumn = vscode.window.visibleTextEditors.find(e => e.document === document)?.viewColumn;
    await vscode.window.showTextDocument(doc, { viewColumn: editorColumn || vscode.ViewColumn.One });
  } catch (_) {
    vscode.window.showWarningMessage(vscode.l10n.t('Lucivo: Could not open {0}', relative));
  }
}

async function handleDecodeJxlMessage(webview, document, appRoot, message) {
  const requestId = Number(message.requestId);
  if (!Number.isFinite(requestId)) return;
  const reply = dataUrl => {
    try {
      void webview.postMessage({ type: 'jxlDecoded', requestId, dataUrl: dataUrl || null });
    } catch (_) {
      // パネル破棄後の返信は無視する
    }
  };
  try {
    const src = typeof message.src === 'string' ? message.src : '';
    const rawSrc = typeof message.rawSrc === 'string' ? message.rawSrc : '';
    const dataMatch = /^data:image\/jxl;base64,(.+)$/i.exec(src.trim());
    if (dataMatch) {
      const buf = Buffer.from(dataMatch[1], 'base64');
      reply(await decodeJxlBufferToPngDataUrl(buf));
      return;
    }
    if (!document) {
      reply(null);
      return;
    }
    const allowedRoots = resourceRoots(appRoot, document)
      .filter(uri => uri && uri.scheme === 'file')
      .map(uri => uri.fsPath);
    const resolved = resolveAllowedJxlPath({
      rawSrc,
      src,
      documentFsPath: document.uri && document.uri.scheme === 'file' ? document.uri.fsPath : null,
      allowedRoots
    });
    if (!resolved) {
      reply(null);
      return;
    }
    reply(await decodeJxlFileToDataUrl(resolved));
  } catch (_) {
    reply(null);
  }
}

async function handleStylePackMessage(webview, stylePackCache, message) {
  const reqId = Number(message.requestId);
  const safePost = payload => {
    try {
      void webview.postMessage(payload);
    } catch (_) {
      // パネル破棄後の返信は無視する
    }
  };
  if (message.type === 'ensureStylePack') {
    const styleId = typeof message.styleId === 'string' ? message.styleId : '';
    try {
      const res = await stylePackCache.ensureStylePack(styleId, {
        maxSizeMB: getStyleCacheMaxSizeMB(),
        protectedIds: [styleId]
      });
      const cssUri = webview.asWebviewUri(vscode.Uri.file(res.cssPath)).toString();
      const styleAssetsDir = path.join(path.dirname(path.dirname(path.dirname(res.cssPath))), 'assets', 'styles', styleId);
      const backdropJxl = path.join(styleAssetsDir, 'backdrop.jxl');
      const surfaceJxl = path.join(styleAssetsDir, 'surface.jxl');
      const jxlUrls = {
        backdrop: fs.existsSync(backdropJxl) ? await decodeJxlFileToDataUrl(backdropJxl).catch(() => null) : null,
        surface: fs.existsSync(surfaceJxl) ? await decodeJxlFileToDataUrl(surfaceJxl).catch(() => null) : null
      };
      safePost({ type: 'stylePackReady', requestId: reqId, styleId, ok: true, cssUri, jxlUrls, fromCache: res.fromCache });
      safePost({ type: 'styleCacheStatus', status: stylePackCache.getStatus({ maxSizeMB: getStyleCacheMaxSizeMB() }) });
    } catch (err) {
      safePost({
        type: 'stylePackReady',
        requestId: reqId,
        styleId,
        ok: false,
        cssUri: null,
        error: String(err && err.message ? err.message : err)
      });
    }
    return true;
  }
  if (message.type === 'getStyleCacheStatus') {
    safePost({
      type: 'styleCacheStatus',
      requestId: reqId,
      status: stylePackCache.getStatus({ maxSizeMB: getStyleCacheMaxSizeMB() })
    });
    return true;
  }
  if (message.type === 'setStyleCacheMaxSize') {
    const raw = Number(message.maxSizeMB);
    const maxSizeMB = Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : DEFAULT_MAX_SIZE_MB;
    const cfg = vscode.workspace && typeof vscode.workspace.getConfiguration === 'function'
      ? vscode.workspace.getConfiguration('lucivo')
      : null;
    if (cfg && typeof cfg.update === 'function') {
      await cfg.update('styleCacheMaxSizeMB', maxSizeMB, vscode.ConfigurationTarget.Global);
    }
    stylePackCache.enforceLimit(maxSizeMB, []);
    safePost({
      type: 'styleCacheStatus',
      requestId: reqId,
      status: stylePackCache.getStatus({ maxSizeMB })
    });
    return true;
  }
  if (message.type === 'downloadAllStyles') {
    try {
      const maxSizeMB = getStyleCacheMaxSizeMB();
      const result = await stylePackCache.downloadAllStyles({ maxSizeMB });
      safePost({
        type: 'downloadAllStylesResult',
        requestId: reqId,
        ...result,
        status: stylePackCache.getStatus({ maxSizeMB })
      });
    } catch (err) {
      safePost({
        type: 'downloadAllStylesResult',
        requestId: reqId,
        ok: false,
        error: String(err && err.message ? err.message : err),
        status: stylePackCache.getStatus({ maxSizeMB: getStyleCacheMaxSizeMB() })
      });
    }
    return true;
  }
  if (message.type === 'clearStyleCache') {
    stylePackCache.clearCache();
    safePost({
      type: 'styleCacheStatus',
      requestId: reqId,
      status: stylePackCache.getStatus({ maxSizeMB: getStyleCacheMaxSizeMB() })
    });
    return true;
  }
  return false;
}

class LucivoPreview {
  constructor(context, stageZen, stylePackCache, styleCacheRoot, editorSync) {
    this.context = context;
    this.stageZen = stageZen;
    this.stylePackCache = stylePackCache;
    this.styleCacheRoot = styleCacheRoot;
    this.editorSync = editorSync;
    this.appRoot = vscode.Uri.joinPath(context.extensionUri, 'media', 'app');
    this.panel = null;
    this.document = null;
    this.ready = false;
    this.timer = null;
    this.syncTimer = null;
    this.rootsKey = '';
    // Webview が最後に描いた結果（{ fileName, headingCount }）
    this.lastRendered = null;
  }

  show(document, viewColumn) {
    if (this.panel) {
      this.panel.reveal(viewColumn, true);
    } else {
      this.panel = vscode.window.createWebviewPanel(VIEW_TYPE, 'Lucivo', { viewColumn, preserveFocus: true }, {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: resourceRoots(this.appRoot, document, this.styleCacheRoot)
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
    const roots = resourceRoots(this.appRoot, document, this.styleCacheRoot);
    const key = roots.map(uri => uri.toString()).join('\n');
    if (key !== this.rootsKey) {
      // 読めるフォルダが変わったときは、Webview を作り直して読み込み直す（準備ができたら文書を送る）
      this.rootsKey = key;
      this.ready = false;
      this.panel.webview.options = { enableScripts: true, localResourceRoots: roots };
      this.panel.webview.html = buildHtml(this.panel.webview, this.appRoot);
      return;
    }
    this.postDocument();
  }

  postSyncConfig() {
    if (!this.panel || !this.ready || !this.editorSync) return;
    try {
      void this.panel.webview.postMessage({ type: 'syncConfig', mode: this.editorSync.getSyncMode() });
    } catch (_) {
      // パネル破棄後の送信は無視する
    }
  }

  postDocument() {
    if (!this.panel || !this.ready || !this.document) return;
    postDocumentToWebview(this.panel.webview, this.document);
  }

  scheduleRevealLine(document, line, source) {
    if (!this.panel || !this.ready || !this.document || !document || !this.editorSync) return;
    const uriKey = document.uri.toString();
    if (uriKey !== this.document.uri.toString()) return;
    const allowed = source === 'scroll'
      ? this.editorSync.shouldForwardVisibleRange(uriKey)
      : this.editorSync.shouldForwardSelection(uriKey);
    if (!allowed) return;
    const delay = source === 'scroll' ? SCROLL_SYNC_DELAY_MS : SELECTION_SYNC_DELAY_MS;
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => {
      if (!this.panel || !this.ready || !this.document || this.document.uri.toString() !== uriKey) return;
      try {
        void this.panel.webview.postMessage({ type: 'revealLine', line, source });
      } catch (_) {
        // パネル破棄後の送信は無視する
      }
    }, delay);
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
      this.postSyncConfig();
      this.postDocument();
      return;
    }
    if (message.type === 'rendered') {
      this.lastRendered = { fileName: String(message.fileName || ''), headingCount: Number(message.headingCount) || 0 };
      return;
    }
    if (message.type === 'revealEditorLine' && this.editorSync && this.document) {
      this.editorSync.handleRevealEditorLine(this.document, message.line, vscode);
      return;
    }
    if (message.type === 'stageShow') {
      await this.stageZen.setActive(VIEW_TYPE, Boolean(message.active));
      return;
    }
    if (this.panel && this.stylePackCache && await handleStylePackMessage(this.panel.webview, this.stylePackCache, message)) {
      return;
    }
    if (message.type === 'decodeJxl' && this.panel) {
      await handleDecodeJxlMessage(this.panel.webview, this.document, this.appRoot, message);
      return;
    }
    if (message.type === 'applyDiagramLayout' && this.panel) {
      await handleApplyDiagramLayoutMessage(this.panel.webview, this.document, message);
      return;
    }
    if (message.type === 'openLink' && typeof message.href === 'string' && this.document) {
      await openRelativeLink(this.document, message.href);
    }
  }

  dispose() {
    clearTimeout(this.timer);
    clearTimeout(this.syncTimer);
    this.panel = null;
    this.document = null;
    this.ready = false;
    this.rootsKey = '';
    void this.stageZen.release(VIEW_TYPE);
  }
}

class LucivoCustomEditorProvider {
  constructor(context, stageZen, stylePackCache, styleCacheRoot, editorSync, diffPreview) {
    this.context = context;
    this.stageZen = stageZen;
    this.stylePackCache = stylePackCache;
    this.styleCacheRoot = styleCacheRoot;
    this.editorSync = editorSync;
    this.diffPreview = diffPreview || null;
    this.diffPairDetector = createCustomDiffPairDetector();
    this.appRoot = vscode.Uri.joinPath(context.extensionUri, 'media', 'app');
    this.seq = 0;
    this.lastRendered = null;
    this.activeSyncSenders = new Set();
  }

  broadcastSyncConfig() {
    for (const send of this.activeSyncSenders) send();
  }

  redirectToSemanticDiff(detected, fallbackColumn) {
    if (!this.diffPreview || !detected) return false;
    if (this.diffPreview.shouldBypassCustomDiff(detected.original, detected.modified)) {
      return false;
    }
    const targetColumn = detected.viewColumn || fallbackColumn || vscode.ViewColumn.Active;
    if (!detected.duplicate) {
      void this.diffPreview.show(detected.original, detected.modified, targetColumn);
    }
    if (detected.tab && vscode.window.tabGroups && typeof vscode.window.tabGroups.close === 'function') {
      void Promise.resolve(vscode.window.tabGroups.close(detected.tab, true)).catch(() => {});
    } else if (Array.isArray(detected.panels)) {
      setTimeout(() => {
        for (const p of detected.panels) {
          try { p.dispose(); } catch (_) { /* 既に破棄済み */ }
        }
      }, 0);
    }
    return true;
  }

  resolveCustomTextEditor(document, webviewPanel) {
    const panelId = `${CUSTOM_VIEW_TYPE}:${++this.seq}`;
    let ready = false;
    let timer = null;
    let syncTimer = null;
    let diffCheckTimer = null;
    const docUriKey = document.uri.toString();

    if (this.diffPreview) {
      const detected = this.diffPairDetector.register({
        uri: document.uri,
        viewColumn: webviewPanel.viewColumn,
        panel: webviewPanel,
        tabGroups: vscode.window.tabGroups
      });
      if (detected && this.redirectToSemanticDiff(detected, webviewPanel.viewColumn)) {
        return;
      }
      // VS Code が tabGroups へ差分タブを反映するタイミング差を吸収するため次ティックでも再確認する
      diffCheckTimer = setTimeout(() => {
        diffCheckTimer = null;
        const fromTab = findDiffTabForDocument(document.uri, vscode.window.tabGroups);
        if (!fromTab) return;
        const lateDetected = this.diffPairDetector.register({
          uri: document.uri,
          viewColumn: fromTab.viewColumn ?? webviewPanel.viewColumn,
          panel: webviewPanel,
          tabGroups: vscode.window.tabGroups
        });
        if (lateDetected) {
          this.redirectToSemanticDiff(lateDetected, webviewPanel.viewColumn);
        }
      }, 20);
    }

    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: resourceRoots(this.appRoot, document, this.styleCacheRoot)
    };
    webviewPanel.webview.html = buildHtml(webviewPanel.webview, this.appRoot);

    const postSyncConfig = () => {
      if (!ready || !this.editorSync) return;
      try {
        void webviewPanel.webview.postMessage({ type: 'syncConfig', mode: this.editorSync.getSyncMode() });
      } catch (_) {
        // パネル破棄後の送信は無視する
      }
    };
    this.activeSyncSenders.add(postSyncConfig);

    const post = () => {
      if (!ready) return;
      postDocumentToWebview(webviewPanel.webview, document);
    };

    const scheduleRevealLine = (line, source) => {
      if (!ready || !this.editorSync) return;
      const allowed = source === 'scroll'
        ? this.editorSync.shouldForwardVisibleRange(docUriKey)
        : this.editorSync.shouldForwardSelection(docUriKey);
      if (!allowed) return;
      const delay = source === 'scroll' ? SCROLL_SYNC_DELAY_MS : SELECTION_SYNC_DELAY_MS;
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        if (!ready) return;
        try {
          void webviewPanel.webview.postMessage({ type: 'revealLine', line, source });
        } catch (_) {
          // パネル破棄後の送信は無視する
        }
      }, delay);
    };

    const changeSub = vscode.workspace.onDidChangeTextDocument(event => {
      if (event.document.uri.toString() !== docUriKey) return;
      clearTimeout(timer);
      timer = setTimeout(post, UPDATE_DELAY_MS);
    });

    const selectionSub = typeof vscode.window.onDidChangeTextEditorSelection === 'function'
      ? vscode.window.onDidChangeTextEditorSelection(event => {
        if (!event || !event.textEditor || !event.textEditor.document) return;
        if (event.textEditor.document.uri.toString() !== docUriKey) return;
        const activeLine = event.selections && event.selections[0] ? event.selections[0].active.line : null;
        if (Number.isFinite(activeLine)) scheduleRevealLine(activeLine, 'selection');
      })
      : null;

    const visibleRangeSub = typeof vscode.window.onDidChangeTextEditorVisibleRanges === 'function'
      ? vscode.window.onDidChangeTextEditorVisibleRanges(event => {
        if (!event || !event.textEditor || !event.textEditor.document) return;
        if (event.textEditor.document.uri.toString() !== docUriKey) return;
        const startLine = event.visibleRanges && event.visibleRanges[0] ? event.visibleRanges[0].start.line : null;
        if (Number.isFinite(startLine)) scheduleRevealLine(startLine, 'scroll');
      })
      : null;

    const msgSub = webviewPanel.webview.onDidReceiveMessage(async message => {
      if (!message || typeof message !== 'object') return;
      if (message.type === 'ready') {
        ready = true;
        postSyncConfig();
        post();
        return;
      }
      if (message.type === 'rendered') {
        this.lastRendered = { fileName: String(message.fileName || ''), headingCount: Number(message.headingCount) || 0 };
        return;
      }
      if (message.type === 'revealEditorLine' && this.editorSync) {
        this.editorSync.handleRevealEditorLine(document, message.line, vscode);
        return;
      }
      if (message.type === 'stageShow') {
        await this.stageZen.setActive(panelId, Boolean(message.active));
        return;
      }
      if (this.stylePackCache && await handleStylePackMessage(webviewPanel.webview, this.stylePackCache, message)) {
        return;
      }
      if (message.type === 'decodeJxl') {
        await handleDecodeJxlMessage(webviewPanel.webview, document, this.appRoot, message);
        return;
      }
      if (message.type === 'applyDiagramLayout') {
        await handleApplyDiagramLayoutMessage(webviewPanel.webview, document, message);
        return;
      }
      if (message.type === 'openLink' && typeof message.href === 'string') {
        await openRelativeLink(document, message.href);
      }
    });

    webviewPanel.onDidDispose(() => {
      clearTimeout(timer);
      clearTimeout(syncTimer);
      clearTimeout(diffCheckTimer);
      this.diffPairDetector.removePanel(webviewPanel);
      this.activeSyncSenders.delete(postSyncConfig);
      changeSub.dispose();
      if (selectionSub) selectionSub.dispose();
      if (visibleRangeSub) visibleRangeSub.dispose();
      msgSub.dispose();
      void this.stageZen.release(panelId);
    });
  }
}

function activate(context) {
  const styleCacheDir = context.globalStorageUri && context.globalStorageUri.fsPath
    ? path.join(context.globalStorageUri.fsPath, 'style-packs')
    : path.join(os.tmpdir(), 'lucivo-style-packs');
  const styleCacheRoot = vscode.Uri && typeof vscode.Uri.file === 'function'
    ? vscode.Uri.file(styleCacheDir)
    : null;
  const extVersion = context.extension && context.extension.packageJSON
    ? context.extension.packageJSON.version
    : '';
  const stylePackCache = createStylePackCache({
    cacheDir: styleCacheDir,
    baseUrl: resolveStylePackBaseUrl(context.extension.id, extVersion)
  });

  const stageZen = createStageZenController(command => vscode.commands.executeCommand(command));
  const editorSync = createEditorSyncController({ getSyncMode: getSyncScrollMode });
  const preview = new LucivoPreview(context, stageZen, stylePackCache, styleCacheRoot, editorSync);
  const diffPreview = new LucivoDiffPreview({
    vscode,
    context,
    stylePackCache,
    styleCacheRoot,
    buildHtml,
    handleStylePackMessage,
    handleDecodeJxlMessage
  });
  const customEditorProvider = new LucivoCustomEditorProvider(
    context,
    stageZen,
    stylePackCache,
    styleCacheRoot,
    editorSync,
    diffPreview
  );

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

  const openDiff = sideBySide => async (arg, extraArgs) => {
    const pair = await resolveDiffUrisForCommand(arg, extraArgs, vscode);
    if (!pair) {
      vscode.window.showInformationMessage(
        vscode.l10n.t('Lucivo: Open a Markdown diff editor or select two Markdown files.')
      );
      return;
    }
    const active = vscode.window.activeTextEditor?.viewColumn;
    await diffPreview.show(
      pair.original,
      pair.modified,
      sideBySide ? vscode.ViewColumn.Beside : (active || vscode.ViewColumn.Active)
    );
  };

  const downloadAllStylesCommand = async () => {
    const maxSizeMB = getStyleCacheMaxSizeMB();
    try {
      const res = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: vscode.l10n.t('Lucivo: Downloading all design styles…'),
          cancellable: false
        },
        async progressReporter => stylePackCache.downloadAllStyles({
          maxSizeMB,
          onProgress: p => {
            if (p && p.total > 0) {
              progressReporter.report({
                message: `${p.current}/${p.total} (${p.styleId})`
              });
            }
          }
        })
      );
      if (res.ok) {
        vscode.window.showInformationMessage(
          vscode.l10n.t('Lucivo: Downloaded all {0} design styles.', String(res.downloadedCount))
        );
      } else if (res.reason === 'cache-limit-too-small') {
        vscode.window.showWarningMessage(
          vscode.l10n.t('Lucivo: Style cache limit ({0} MB) is too small to download all styles. Increase lucivo.styleCacheMaxSizeMB in settings.', String(maxSizeMB))
        );
      }
      return res;
    } catch (err) {
      vscode.window.showErrorMessage(
        vscode.l10n.t('Lucivo: Failed to download design styles ({0})', String(err && err.message ? err.message : err))
      );
      return null;
    }
  };

  const clearStyleCacheCommand = () => {
    stylePackCache.clearCache();
    vscode.window.showInformationMessage(vscode.l10n.t('Lucivo: Cleared design style cache.'));
  };

  const convertPdf = async (uri, options = {}) => {
    let targetUri = uri instanceof vscode.Uri ? uri : null;
    if (!targetUri) {
      const activeUri = vscode.window.activeTextEditor?.document?.uri;
      if (activeUri && activeUri.scheme === 'file' && /\.pdf$/i.test(activeUri.fsPath)) {
        targetUri = activeUri;
      }
    }
    if (!targetUri) {
      const picked = await vscode.window.showOpenDialog({
        canSelectFiles: true,
        canSelectFolders: false,
        canSelectMany: false,
        filters: { PDF: ['pdf'] }
      });
      if (!picked || picked.length === 0) return null;
      targetUri = picked[0];
    }

    const {
      parsePageRangeInput,
      parsePageRangeInputByLabels,
      validatePageRangeInputSyntax,
      formatPhysicalPageSummary,
      inspectPdfPageLabelsFromFile
    } = require('./pdf2md-host.cjs');
    let pages = Array.isArray(options?.pages) ? options.pages : undefined;
    let pageRange = options?.pageRange && typeof options.pageRange === 'object' ? options.pageRange : undefined;

    if (!pages && typeof options?.pageRange === 'string') {
      const parsed = parsePageRangeInput(options.pageRange);
      if (!parsed.ok) {
        vscode.window.showErrorMessage(
          vscode.l10n.t('Lucivo: Invalid page range format (e.g. 1-3, 5).')
        );
        return null;
      }
      pages = parsed.pages ?? undefined;
    } else if (!pages && !pageRange && options?.skipPagePrompt !== true) {
      const input = await vscode.window.showInputBox({
        prompt: vscode.l10n.t('Pages to convert (leave empty for all pages, e.g. 1-3, 5)'),
        placeHolder: vscode.l10n.t('All pages (e.g. 1-3, 5)'),
        validateInput: value => {
          const check = validatePageRangeInputSyntax(value);
          if (check.ok) return null;
          if (check.error === 'reversed_range') {
            return vscode.l10n.t('Page range start must be less than or equal to end (e.g. 1-3).');
          }
          return vscode.l10n.t('Invalid page range format (e.g. 1-3, 5).');
        }
      });
      if (input === undefined) return null;
      const trimmedInput = input.trim();
      if (trimmedInput) {
        const labelsInfo = await inspectPdfPageLabelsFromFile(targetUri.fsPath);
        if (labelsInfo && labelsInfo.hasDistinctPageLabels && Array.isArray(labelsInfo.pageLabels)) {
          const byLabel = parsePageRangeInputByLabels(trimmedInput, labelsInfo.pageLabels);
          const byPhysical = parsePageRangeInput(trimmedInput, labelsInfo.totalPages);
          const pickItems = [];
          if (byLabel.ok && byLabel.pages && byLabel.pages.length > 0) {
            pickItems.push({
              label: vscode.l10n.t('Document page numbers (as shown in PDF viewer)'),
              description: vscode.l10n.t(
                'Physical pages {0} ({1}/{2} pages)',
                formatPhysicalPageSummary(byLabel.pages),
                String(byLabel.pages.length),
                String(labelsInfo.totalPages)
              ),
              pages: byLabel.pages
            });
          }
          if (byPhysical.ok && byPhysical.pages && byPhysical.pages.length > 0) {
            pickItems.push({
              label: vscode.l10n.t('Physical PDF page index (from page 1)'),
              description: vscode.l10n.t(
                'Physical pages {0} ({1}/{2} pages)',
                formatPhysicalPageSummary(byPhysical.pages),
                String(byPhysical.pages.length),
                String(labelsInfo.totalPages)
              ),
              pages: byPhysical.pages
            });
          }
          if (pickItems.length === 0) {
            vscode.window.showErrorMessage(
              vscode.l10n.t('Lucivo: The specified page range is out of bounds for "{0}".', path.basename(targetUri.fsPath))
            );
            return null;
          }
          const picked = await vscode.window.showQuickPick(pickItems, {
            placeHolder: vscode.l10n.t('Select which page numbering basis to use for "{0}"', trimmedInput)
          });
          if (!picked) return null;
          pages = picked.pages;
        } else {
          const parsed = parsePageRangeInput(trimmedInput, labelsInfo?.totalPages);
          if (!parsed.ok) {
            vscode.window.showErrorMessage(
              parsed.error === 'out_of_range'
                ? vscode.l10n.t('Lucivo: The specified page range is out of bounds for "{0}".', path.basename(targetUri.fsPath))
                : vscode.l10n.t('Lucivo: Invalid page range format (e.g. 1-3, 5).')
            );
            return null;
          }
          if (parsed.pages) {
            pages = parsed.pages;
          }
        }
      }
    }

    try {
      const converted = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: vscode.l10n.t('Lucivo: Converting PDF "{0}" to Markdown…', path.basename(targetUri.fsPath)),
          cancellable: true
        },
        async (progressReporter, token) => {
          let lastPage = 0;
          const configuredFormat = vscode.workspace
            .getConfiguration('lucivo')
            .get('pdf2mdImageFormat', 'jxl');
          const resolvedImageFormat =
            options && options.defaultImageFormat
              ? options.defaultImageFormat
              : (configuredFormat === 'webp' ? 'webp' : 'jxl');
          return convertPdfViaWebview(vscode, context, targetUri.fsPath, {
            outputDir: options && options.outputDir,
            defaultImageFormat: resolvedImageFormat,
            pages,
            pageRange,
            cancellationToken: token,
            onProgress: p => {
              if (p && p.totalPages > 0 && p.currentPage >= lastPage) {
                const delta = ((p.currentPage - lastPage) / p.totalPages) * 100;
                lastPage = p.currentPage;
                progressReporter.report({
                  increment: delta > 0 ? delta : 0,
                  message: `${p.currentPage}/${p.totalPages}`
                });
              }
            }
          });
        }
      );

      const mdUri = vscode.Uri.file(converted.markdownFilePath);
      const doc = await vscode.workspace.openTextDocument(mdUri);
      await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.One });
      preview.show(doc, vscode.ViewColumn.Beside);
      return converted;
    } catch (err) {
      if (err && err.name === 'AbortError') return null;
      vscode.window.showErrorMessage(
        vscode.l10n.t('Lucivo: Failed to convert PDF "{0}" ({1})', path.basename(targetUri.fsPath), String(err && err.message ? err.message : err))
      );
      throw err;
    }
  };

  const disposables = [
    vscode.commands.registerCommand('lucivo.showPreviewToSide', open(true)),
    vscode.commands.registerCommand('lucivo.showPreview', open(false)),
    vscode.commands.registerCommand('lucivo.showDiffPreviewToSide', openDiff(true)),
    vscode.commands.registerCommand('lucivo.showDiffPreview', openDiff(false)),
    vscode.commands.registerCommand('lucivo.convertPdfToMarkdown', convertPdf),
    vscode.commands.registerCommand('lucivo.downloadAllStyles', downloadAllStylesCommand),
    vscode.commands.registerCommand('lucivo.clearStyleCache', clearStyleCacheCommand),
    vscode.window.registerCustomEditorProvider(CUSTOM_VIEW_TYPE, customEditorProvider, {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: false
    }),
    vscode.workspace.onDidChangeTextDocument(event => {
      preview.scheduleUpdate(event.document);
      diffPreview.scheduleUpdate(event.document);
    }),
    vscode.window.onDidChangeActiveTextEditor(editor => {
      if (preview.panel && editor && isMarkdown(editor.document)) preview.setDocument(editor.document);
    })
  ];
  if (typeof vscode.window.onDidChangeTextEditorSelection === 'function') {
    disposables.push(
      vscode.window.onDidChangeTextEditorSelection(event => {
        if (!preview.panel || !event || !event.textEditor || !isMarkdown(event.textEditor.document)) return;
        const activeLine = event.selections && event.selections[0] ? event.selections[0].active.line : null;
        if (Number.isFinite(activeLine)) preview.scheduleRevealLine(event.textEditor.document, activeLine, 'selection');
      })
    );
  }
  if (typeof vscode.window.onDidChangeTextEditorVisibleRanges === 'function') {
    disposables.push(
      vscode.window.onDidChangeTextEditorVisibleRanges(event => {
        if (!preview.panel || !event || !event.textEditor || !isMarkdown(event.textEditor.document)) return;
        const startLine = event.visibleRanges && event.visibleRanges[0] ? event.visibleRanges[0].start.line : null;
        if (Number.isFinite(startLine)) preview.scheduleRevealLine(event.textEditor.document, startLine, 'scroll');
      })
    );
  }
  if (typeof vscode.workspace.onDidChangeConfiguration === 'function') {
    disposables.push(
      vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration('lucivo.styleCacheMaxSizeMB')) {
          stylePackCache.enforceLimit(getStyleCacheMaxSizeMB(), []);
        }
        if (event.affectsConfiguration('lucivo.syncScroll')) {
          preview.postSyncConfig();
          customEditorProvider.broadcastSyncConfig();
        }
      })
    );
  }
  context.subscriptions.push(...disposables);

  // 拡張のテスト（tests/vscode-extension/）から、プレビューの状態を確かめるための入口
  return { preview, diffPreview, customEditorProvider, stageZen, stylePackCache, editorSync };
}

function handleApplyDiagramLayoutMessage(webview, document, message) {
  return handleApplyDiagramLayoutMessageCore(webview, document, message, vscode);
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
  VIEW_TYPE,
  DIFF_VIEW_TYPE,
  CUSTOM_VIEW_TYPE,
  findMermaidBlockReplacement,
  handleApplyDiagramLayoutMessage
};
