// VS Code 拡張の Markdown 差分プレビューホスト（ARC-DIFF-006, FR-DIFF-007）。
// Diff Editor / SCM / エクスプローラー複数選択の 2 URI から文書を読み込み、
// 専用 Webview パネル（lucivo.diffPreview）へ左右のテキストと画像基準 URL を一方向送信する。
const path = require('path');

const DIFF_VIEW_TYPE = 'lucivo.diffPreview';
const DIFF_UPDATE_DELAY_MS = 300;

function extractDiffUrisFromTabInput(tabInput) {
  if (!tabInput || typeof tabInput !== 'object') return null;
  if (!tabInput.original || !tabInput.modified) return null;
  return { original: tabInput.original, modified: tabInput.modified };
}

function uriKey(uri) {
  if (!uri) return '';
  if (typeof uri.toString === 'function') return uri.toString();
  return String(uri);
}

function diffPairKey(leftUri, rightUri) {
  return `${uriKey(leftUri)}\n${uriKey(rightUri)}`;
}

/**
 * tabGroups の中から、指定ドキュメント URI を original または modified に持つ差分タブを探す。
 * アクティブタブを最優先で返す。
 */
function findDiffTabForDocument(documentUri, tabGroups) {
  const targetKey = uriKey(documentUri);
  if (!targetKey || !tabGroups) return null;

  const groups = Array.isArray(tabGroups.all)
    ? tabGroups.all
    : (tabGroups.activeTabGroup ? [tabGroups.activeTabGroup] : []);

  let fallback = null;
  for (const group of groups) {
    if (!group || !Array.isArray(group.tabs)) continue;
    for (const tab of group.tabs) {
      const pair = extractDiffUrisFromTabInput(tab && tab.input);
      if (!pair) continue;
      if (uriKey(pair.original) !== targetKey && uriKey(pair.modified) !== targetKey) continue;
      const found = {
        tab,
        original: pair.original,
        modified: pair.modified,
        viewColumn: group.viewColumn
      };
      if (tab.isActive) return found;
      if (!fallback) fallback = found;
    }
  }
  return fallback;
}

/**
 * VS Code の差分エディター上でカスタムエディター（lucivo.customPreview）が選択されたとき、
 * 左右 2 つの resolveCustomTextEditor 呼び出し（または tabGroups 上の差分タブ）を検知して
 * 統合型 Lucivo Diff へ引き継ぐためのペア検知器。
 */
function createCustomDiffPairDetector(options = {}) {
  const windowMs = Number.isFinite(options.windowMs) ? options.windowMs : 600;
  const nowFn = typeof options.now === 'function' ? options.now : () => Date.now();
  const pending = [];
  const handledPairs = new Map();

  const prune = now => {
    for (let i = pending.length - 1; i >= 0; i--) {
      if (now - pending[i].ts > windowMs) pending.splice(i, 1);
    }
    for (const [k, ts] of handledPairs.entries()) {
      if (now - ts > windowMs * 2) handledPairs.delete(k);
    }
  };

  const orderPair = (a, b) => {
    const aIsFile = a.uri && a.uri.scheme === 'file';
    const bIsFile = b.uri && b.uri.scheme === 'file';
    if (!aIsFile && bIsFile) return { original: a, modified: b };
    if (aIsFile && !bIsFile) return { original: b, modified: a };
    return { original: a, modified: b };
  };

  const register = entry => {
    const now = nowFn();
    prune(now);

    const key = uriKey(entry.uri);
    if (!key) return null;

    // 1. tabGroups から直接差分タブが特定できた場合
    const fromTab = findDiffTabForDocument(entry.uri, entry.tabGroups);
    if (fromTab) {
      const pairKey = diffPairKey(fromTab.original, fromTab.modified);
      const alreadyHandled = handledPairs.has(pairKey);
      handledPairs.set(pairKey, now);
      return {
        original: fromTab.original,
        modified: fromTab.modified,
        viewColumn: fromTab.viewColumn ?? entry.viewColumn,
        tab: fromTab.tab,
        panels: entry.panel ? [entry.panel] : [],
        duplicate: alreadyHandled
      };
    }

    // 2. フォールバック: 同一 ViewColumn かつ短時間内に異なる URI で 2 回呼ばれた場合
    const matchIdx = pending.findIndex(item => (
      uriKey(item.uri) !== key
      && (item.viewColumn === entry.viewColumn || item.viewColumn == null || entry.viewColumn == null)
    ));
    if (matchIdx >= 0) {
      const other = pending.splice(matchIdx, 1)[0];
      const ordered = orderPair(other, entry);
      const pairKey = diffPairKey(ordered.original.uri, ordered.modified.uri);
      const alreadyHandled = handledPairs.has(pairKey);
      handledPairs.set(pairKey, now);
      const panels = [];
      if (ordered.original.panel) panels.push(ordered.original.panel);
      if (ordered.modified.panel) panels.push(ordered.modified.panel);
      return {
        original: ordered.original.uri,
        modified: ordered.modified.uri,
        viewColumn: ordered.modified.viewColumn ?? ordered.original.viewColumn,
        tab: null,
        panels,
        duplicate: alreadyHandled
      };
    }

    pending.push({
      uri: entry.uri,
      viewColumn: entry.viewColumn,
      panel: entry.panel || null,
      ts: now
    });
    return null;
  };

  const removePanel = panel => {
    if (!panel) return;
    for (let i = pending.length - 1; i >= 0; i--) {
      if (pending[i].panel === panel) pending.splice(i, 1);
    }
  };

  return { register, removePanel };
}

function formatDiffLabel(uri) {
  if (!uri) return 'untitled.md';
  const rawPath = typeof uri.path === 'string' ? uri.path : '';
  const base = path.posix.basename(rawPath);
  if (uri.scheme === 'untitled') {
    return base ? (base.endsWith('.md') ? base : `${base}.md`) : 'untitled.md';
  }
  return base || 'untitled.md';
}

function formatDiffSubLabel(uri) {
  if (!uri) return '';
  if (uri.scheme === 'git') {
    if (typeof uri.query === 'string' && uri.query) {
      try {
        const parsed = JSON.parse(uri.query);
        if (parsed && typeof parsed.ref === 'string' && parsed.ref) {
          const ref = parsed.ref === '~' ? 'INDEX' : parsed.ref.slice(0, 7);
          return `git:${ref}`;
        }
      } catch (_) {
        // query が JSON でない場合は scheme 名をそのまま使う
      }
    }
    return 'git';
  }
  if (uri.scheme && uri.scheme !== 'file') {
    return uri.scheme;
  }
  return '';
}

function dirUri(uri) {
  return uri.with({ path: path.posix.dirname(uri.path) });
}

function computeDiffResourceRoots(appRoot, leftUri, rightUri, workspaceFolders, styleCacheRoot) {
  const roots = [];
  const seen = new Set();
  const pushUnique = uri => {
    if (!uri || typeof uri.toString !== 'function') return;
    const key = uri.toString();
    if (seen.has(key)) return;
    seen.add(key);
    roots.push(uri);
  };
  pushUnique(appRoot);
  if (styleCacheRoot) pushUnique(styleCacheRoot);
  for (const folder of workspaceFolders || []) {
    if (folder && folder.uri) pushUnique(folder.uri);
  }
  for (const sideUri of [leftUri, rightUri]) {
    if (sideUri && sideUri.scheme === 'file' && typeof sideUri.with === 'function') {
      pushUnique(dirUri(sideUri));
    }
  }
  return roots;
}

function buildDiffDocumentMessage(params) {
  const leftLabel = params.leftLabel || formatDiffLabel(params.leftUri);
  const rightLabel = params.rightLabel || formatDiffLabel(params.rightUri);
  const leftSubLabel = params.leftSubLabel !== undefined ? params.leftSubLabel : formatDiffSubLabel(params.leftUri);
  const rightSubLabel = params.rightSubLabel !== undefined ? params.rightSubLabel : formatDiffSubLabel(params.rightUri);
  return {
    type: 'diffDocument',
    title: params.title || `${leftLabel} ↔ ${rightLabel}`,
    update: Boolean(params.update),
    preserveScroll: Boolean(params.preserveScroll),
    left: {
      text: String(params.leftText ?? '').replace(/\r\n?/g, '\n'),
      label: leftLabel,
      subLabel: leftSubLabel,
      baseUrl: params.leftBaseUrl || null
    },
    right: {
      text: String(params.rightText ?? '').replace(/\r\n?/g, '\n'),
      label: rightLabel,
      subLabel: rightSubLabel,
      baseUrl: params.rightBaseUrl || null
    }
  };
}

function isMarkdownUri(uri) {
  if (!uri || typeof uri.path !== 'string') return false;
  return /\.(?:md|markdown|mkd|mdx)$/i.test(uri.path);
}

function makeGitOriginalUri(fileUri, ref = 'HEAD') {
  if (!fileUri || fileUri.scheme !== 'file' || typeof fileUri.with !== 'function') return null;
  return fileUri.with({
    scheme: 'git',
    query: JSON.stringify({ path: fileUri.fsPath || fileUri.path, ref })
  });
}

async function resolveDiffUrisForCommand(arg, extraArgs, vscodeApi) {
  // 1. エクスプローラーで 2 ファイル複数選択された場合
  if (Array.isArray(extraArgs) && extraArgs.length >= 2) {
    const picked = extraArgs.filter(item => item && typeof item.path === 'string');
    if (picked.length >= 2) {
      return { original: picked[0], modified: picked[1] };
    }
  }

  // 2. SCM リソース状態コンテキストメニュー（resourceUri を持つ）
  if (arg && arg.resourceUri && typeof arg.resourceUri.path === 'string') {
    const modified = arg.resourceUri;
    const original = makeGitOriginalUri(modified, 'HEAD');
    if (original) return { original, modified };
  }

  // 3. アクティブな Diff Editor タブ
  const activeTab = vscodeApi.window && vscodeApi.window.tabGroups && vscodeApi.window.tabGroups.activeTabGroup
    ? vscodeApi.window.tabGroups.activeTabGroup.activeTab
    : null;
  const fromTab = activeTab ? extractDiffUrisFromTabInput(activeTab.input) : null;
  if (fromTab) return fromTab;

  // 4. 明示的に 1 ファイルだけ渡された場合 / 対話で 2 ファイル選ぶ場合
  if (vscodeApi.window && typeof vscodeApi.window.showOpenDialog === 'function') {
    const first = arg && typeof arg.path === 'string' && arg.scheme
      ? arg
      : null;
    if (first) {
      const pickedRight = await vscodeApi.window.showOpenDialog({
        canSelectFiles: true,
        canSelectFolders: false,
        canSelectMany: false,
        title: vscodeApi.l10n.t('Lucivo: Select a Markdown file to compare with "{0}"', formatDiffLabel(first)),
        filters: { Markdown: ['md', 'markdown', 'mkd', 'mdx'] }
      });
      if (pickedRight && pickedRight.length >= 1) {
        return { original: first, modified: pickedRight[0] };
      }
      return null;
    }
    const picked = await vscodeApi.window.showOpenDialog({
      canSelectFiles: true,
      canSelectFolders: false,
      canSelectMany: true,
      title: vscodeApi.l10n.t('Lucivo: Select 2 Markdown files to compare'),
      filters: { Markdown: ['md', 'markdown', 'mkd', 'mdx'] }
    });
    if (picked && picked.length >= 2) {
      return { original: picked[0], modified: picked[1] };
    }
  }
  return null;
}

class LucivoDiffPreview {
  constructor(deps) {
    this.vscode = deps.vscode;
    this.context = deps.context;
    this.stylePackCache = deps.stylePackCache;
    this.styleCacheRoot = deps.styleCacheRoot;
    this.buildHtml = deps.buildHtml;
    this.handleStylePackMessage = deps.handleStylePackMessage;
    this.handleDecodeJxlMessage = deps.handleDecodeJxlMessage;
    this.appRoot = this.vscode.Uri.joinPath(this.context.extensionUri, 'media', 'app');
    this.panel = null;
    this.leftUri = null;
    this.rightUri = null;
    this.leftDoc = null;
    this.rightDoc = null;
    this.ready = false;
    this.timer = null;
    this.rootsKey = '';
    this.lastRendered = null;
    this.bypassPairs = new Map();
  }

  markBypassCustomDiff(leftUri, rightUri, durationMs = 4000) {
    const expireAt = Date.now() + durationMs;
    this.bypassPairs.set(diffPairKey(leftUri, rightUri), expireAt);
    this.bypassPairs.set(diffPairKey(rightUri, leftUri), expireAt);
  }

  shouldBypassCustomDiff(leftUri, rightUri) {
    const now = Date.now();
    for (const [k, exp] of this.bypassPairs.entries()) {
      if (exp <= now) this.bypassPairs.delete(k);
    }
    const exp = this.bypassPairs.get(diffPairKey(leftUri, rightUri));
    return Boolean(exp && exp > now);
  }

  async openDocuments(leftUri, rightUri) {
    const safeOpen = async uri => {
      try {
        return await this.vscode.workspace.openTextDocument(uri);
      } catch (_) {
        // 新規追加・削除ファイル等で片側が Git に存在しない場合は空テキストとして扱う
        return null;
      }
    };
    const [leftDoc, rightDoc] = await Promise.all([safeOpen(leftUri), safeOpen(rightUri)]);
    return { leftDoc, rightDoc };
  }

  async show(leftUri, rightUri, viewColumn) {
    if (!leftUri || !rightUri) return false;
    this.leftUri = leftUri;
    this.rightUri = rightUri;
    const { leftDoc, rightDoc } = await this.openDocuments(leftUri, rightUri);
    this.leftDoc = leftDoc;
    this.rightDoc = rightDoc;

    if (!leftDoc && !rightDoc) {
      this.vscode.window.showWarningMessage(
        this.vscode.l10n.t('Lucivo: Could not read either side of the diff.')
      );
      return false;
    }

    const roots = computeDiffResourceRoots(
      this.appRoot,
      leftUri,
      rightUri,
      this.vscode.workspace.workspaceFolders,
      this.styleCacheRoot
    );
    const title = `Lucivo Diff: ${formatDiffLabel(leftUri)} ↔ ${formatDiffLabel(rightUri)}`;

    if (this.panel) {
      this.panel.reveal(viewColumn, true);
      this.panel.title = title;
    } else {
      this.panel = this.vscode.window.createWebviewPanel(
        DIFF_VIEW_TYPE,
        title,
        { viewColumn: viewColumn || this.vscode.ViewColumn.Beside, preserveFocus: false },
        {
          enableScripts: true,
          retainContextWhenHidden: true,
          localResourceRoots: roots
        }
      );
      this.panel.iconPath = {
        light: this.vscode.Uri.joinPath(this.appRoot, 'assets', 'logos', 'light', 'favicon.svg'),
        dark: this.vscode.Uri.joinPath(this.appRoot, 'assets', 'logos', 'dark', 'favicon.svg')
      };
      this.panel.onDidDispose(() => this.dispose(), null, this.context.subscriptions);
      this.panel.webview.onDidReceiveMessage(msg => this.onMessage(msg), null, this.context.subscriptions);
      this.rootsKey = '';
    }

    const key = roots.map(u => u.toString()).join('\n');
    if (key !== this.rootsKey) {
      this.rootsKey = key;
      this.ready = false;
      this.panel.webview.options = { enableScripts: true, localResourceRoots: roots };
      this.panel.webview.html = this.buildHtml(this.panel.webview, this.appRoot);
      return true;
    }
    await this.postDiff(false, false);
    return true;
  }

  async postDiff(update, preserveScroll) {
    if (!this.panel || !this.ready || !this.leftUri || !this.rightUri) return;
    const webview = this.panel.webview;
    const toBaseUrl = (uri, doc) => {
      if (!uri || !doc) return null;
      if (uri.scheme === 'file') {
        return webview.asWebviewUri(uri).toString();
      }
      if (uri.scheme === 'git' && typeof uri.query === 'string' && uri.query && this.vscode.Uri && typeof this.vscode.Uri.file === 'function') {
        try {
          const parsed = JSON.parse(uri.query);
          if (parsed && typeof parsed.path === 'string' && parsed.path) {
            return webview.asWebviewUri(this.vscode.Uri.file(parsed.path)).toString();
          }
        } catch (_) {
          // query が JSON でない場合は基準 URL なしにフォールバックする
        }
      }
      return null;
    };
    const msg = buildDiffDocumentMessage({
      leftUri: this.leftUri,
      rightUri: this.rightUri,
      leftText: this.leftDoc ? this.leftDoc.getText() : '',
      rightText: this.rightDoc ? this.rightDoc.getText() : '',
      leftBaseUrl: toBaseUrl(this.leftUri, this.leftDoc),
      rightBaseUrl: toBaseUrl(this.rightUri, this.rightDoc),
      leftSubLabel: this.leftDoc ? formatDiffSubLabel(this.leftUri) : '(empty)',
      rightSubLabel: this.rightDoc ? formatDiffSubLabel(this.rightUri) : '(empty)',
      update,
      preserveScroll
    });
    try {
      void webview.postMessage(msg);
    } catch (_) {
      // パネル破棄後の送信は無視する
    }
  }

  scheduleUpdate(document) {
    if (!this.panel || !document || !document.uri) return;
    const changed = document.uri.toString();
    const matchLeft = this.leftUri && this.leftUri.toString() === changed;
    const matchRight = this.rightUri && this.rightUri.toString() === changed;
    if (!matchLeft && !matchRight) return;
    if (matchLeft) this.leftDoc = document;
    if (matchRight) this.rightDoc = document;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.postDiff(true, true);
    }, DIFF_UPDATE_DELAY_MS);
  }

  async onMessage(message) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'ready') {
      this.ready = true;
      await this.postDiff(false, false);
      return;
    }
    if (message.type === 'diffRendered') {
      this.lastRendered = {
        fileName: String(message.fileName || ''),
        sectionCount: Number(message.sectionCount) || 0,
        changeCount: Number(message.changeCount) || 0
      };
      return;
    }
    if (message.type === 'openTextDiff' && this.leftUri && this.rightUri) {
      const title = `${formatDiffLabel(this.leftUri)} ↔ ${formatDiffLabel(this.rightUri)}`;
      this.markBypassCustomDiff(this.leftUri, this.rightUri);
      await this.vscode.commands.executeCommand('vscode.diff', this.leftUri, this.rightUri, title);
      return;
    }
    if (this.panel && this.stylePackCache && await this.handleStylePackMessage(this.panel.webview, this.stylePackCache, message)) {
      return;
    }
    if (message.type === 'decodeJxl' && this.panel) {
      const targetDoc = message.side === 'left' ? (this.leftDoc || this.rightDoc) : (this.rightDoc || this.leftDoc);
      await this.handleDecodeJxlMessage(this.panel.webview, targetDoc, this.appRoot, message);
    }
  }

  dispose() {
    clearTimeout(this.timer);
    this.panel = null;
    this.leftUri = null;
    this.rightUri = null;
    this.leftDoc = null;
    this.rightDoc = null;
    this.ready = false;
    this.rootsKey = '';
  }
}

module.exports = {
  DIFF_VIEW_TYPE,
  extractDiffUrisFromTabInput,
  findDiffTabForDocument,
  createCustomDiffPairDetector,
  formatDiffLabel,
  formatDiffSubLabel,
  computeDiffResourceRoots,
  buildDiffDocumentMessage,
  isMarkdownUri,
  makeGitOriginalUri,
  resolveDiffUrisForCommand,
  LucivoDiffPreview
};
