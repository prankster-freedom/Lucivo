// VS Code 拡張版（Webview）と拡張本体との受け渡し（FR-WORKSPACE-014、doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-014）。
// 文書は VS Code のエディタから一方向に受け取り、Lucivo 側では編集しない。
// 受け取る: { type: 'document', text, fileName, baseUrl }（baseUrl は文書そのものの Webview 用 URL。相対パスの画像の基準）、
//           { type: 'syncConfig', mode }（表示位置連動設定: 'cursor' | 'cursorAndScroll' | 'off'）、
//           { type: 'revealLine', line, source }（エディタのカーソル／スクロール行への追従指示）
// 送る: { type: 'ready' }（受け取る準備ができた）、{ type: 'rendered', fileName, headingCount }（描いた結果）、
//       { type: 'openLink', href }（文書の中の相対パスの .md へのリンク）、
//       { type: 'revealEditorLine', line }（プレビュークリック時のエディタ行移動指示）、
//       { type: 'stageShow', active }（ステージ発表モードの開始・終了）
import { applyLoadedMarkdown } from './document-session';
import { followPreviewLine, resolvePreviewClickTarget } from './editor-follow';
import { runtime, DROPPABLE_FILE_PATTERN } from './state';
import { applyBatchDisplayState } from './view-controls';
import { isRelativeSrc, setJxlFallbackDecoder } from '../markdown/local-images';
import { clearLoadedStylePacks, setVscodeStylePackRequester, type StylePackJxlUrls } from './style-packs';
import { openMarkdownDiff, setVscodeOpenTextDiffHandler } from './diff-host';

interface VsCodeApi {
  postMessage: (message: unknown) => void;
}

export interface VscodeDocumentMessage {
  type: 'document';
  text: string;
  fileName: string;
  baseUrl?: string | null;
}

export interface StyleCacheEntrySummary {
  id: string;
  version: string;
  totalBytes: number;
  lastUsedAt: number;
}

export interface StyleCacheStatus {
  totalBytes: number;
  maxBytes: number;
  maxSizeMB: number;
  cachedStyles: StyleCacheEntrySummary[];
}

export interface StyleDownloadAllResult {
  ok: boolean;
  reason?: string;
  requiredBytes?: number;
  maxBytes?: number;
  downloadedCount?: number;
  totalCount?: number;
  error?: string;
  status?: StyleCacheStatus;
}

declare const acquireVsCodeApi: (() => VsCodeApi) | undefined;

let vscodeApi: VsCodeApi | null = null;
let bridgeReqSeq = 0;
const pendingStylePacks = new Map<number, (res: { ok: boolean; cssUri?: string | null; jxlUrls?: StylePackJxlUrls | null; error?: string }) => void>();
const pendingCacheOps = new Map<number, (res: unknown) => void>();
const cacheStatusListeners = new Set<(status: StyleCacheStatus) => void>();

// 発表モードの開始・終了を拡張本体へ伝える（VS Code の Zen モード連動）
export function notifyVscodeStageShow(active: boolean): void {
  vscodeApi?.postMessage({ type: 'stageShow', active: Boolean(active) });
}

export function onVscodeStyleCacheStatus(listener: (status: StyleCacheStatus) => void): () => void {
  cacheStatusListeners.add(listener);
  return () => cacheStatusListeners.delete(listener);
}

function sendBridgeRequest<T>(payload: Record<string, unknown>, timeoutMs = 30000): Promise<T | null> {
  if (!vscodeApi) return Promise.resolve(null);
  return new Promise<T | null>(resolve => {
    const requestId = ++bridgeReqSeq;
    const timer = window.setTimeout(() => {
      if (pendingCacheOps.delete(requestId)) resolve(null);
    }, timeoutMs);
    pendingCacheOps.set(requestId, data => {
      window.clearTimeout(timer);
      resolve(data as T);
    });
    vscodeApi!.postMessage({ ...payload, requestId });
  });
}

export function requestVscodeStyleCacheStatus(): Promise<StyleCacheStatus | null> {
  return sendBridgeRequest<StyleCacheStatus>({ type: 'getStyleCacheStatus' }, 10000);
}

export function setVscodeStyleCacheMaxSize(maxSizeMB: number): Promise<StyleCacheStatus | null> {
  return sendBridgeRequest<StyleCacheStatus>({ type: 'setStyleCacheMaxSize', maxSizeMB }, 10000);
}

export function requestVscodeDownloadAllStyles(): Promise<StyleDownloadAllResult | null> {
  return sendBridgeRequest<StyleDownloadAllResult>({ type: 'downloadAllStyles' }, 120000);
}

export async function requestVscodeClearStyleCache(): Promise<StyleCacheStatus | null> {
  const status = await sendBridgeRequest<StyleCacheStatus>({ type: 'clearStyleCache' }, 10000);
  if (status) clearLoadedStylePacks();
  return status;
}

export async function requestVscodeApplyDiagramLayout(
  originalCode: string,
  nextCode: string
): Promise<{ ok: boolean; reason?: string } | null> {
  return sendBridgeRequest<{ ok: boolean; reason?: string }>(
    { type: 'applyDiagramLayout', originalCode, nextCode },
    10000
  );
}

// 同じ文書の書き換えは、読んでいた位置を保ったまま描き直す。別の文書に替わったら先頭から表示する
export function applyVscodeDocument(message: VscodeDocumentMessage): void {
  const text = String(message.text ?? '');
  const fileName = String(message.fileName || 'untitled.md');
  const baseUrl = message.baseUrl ? String(message.baseUrl) : null;
  const sameDocument = runtime.currentFileName === fileName && runtime.currentRemoteFetchUrl === baseUrl;
  if (sameDocument && runtime.lastLoadedMarkdown === text) return;
  applyLoadedMarkdown(text, fileName, null, false, 'UTF-8', null, null, baseUrl, {
    preserveScroll: sameDocument,
    silentToast: true
  });
}

export function setupVscodeBridge(): void {
  if (typeof acquireVsCodeApi !== 'function') return;
  const vscode = acquireVsCodeApi();
  vscodeApi = vscode;
  let jxlReqSeq = 0;
  let syncScrollMode: 'cursor' | 'cursorAndScroll' | 'off' = 'cursor';
  const pendingJxl = new Map<number, (url: string | null) => void>();

  setVscodeStylePackRequester(styleId => new Promise(resolve => {
    const requestId = ++bridgeReqSeq;
    const timer = window.setTimeout(() => {
      if (pendingStylePacks.delete(requestId)) resolve({ ok: false, error: 'timeout' });
    }, 30000);
    pendingStylePacks.set(requestId, res => {
      window.clearTimeout(timer);
      resolve(res);
    });
    vscode.postMessage({ type: 'ensureStylePack', requestId, styleId });
  }));

  setVscodeOpenTextDiffHandler(() => {
    vscode.postMessage({ type: 'openTextDiff' });
  });

  // VS Code Webview（Electron）は .jxl ネイティブ描画に非対応のため、読み込み失敗時に拡張ホストへデコードを依頼する
  setJxlFallbackDecoder(({ img, src, originalSrc }) => new Promise<string | null>(resolve => {
    const requestId = ++jxlReqSeq;
    const timer = window.setTimeout(() => {
      if (pendingJxl.delete(requestId)) resolve(null);
    }, 15000);
    pendingJxl.set(requestId, url => {
      window.clearTimeout(timer);
      resolve(url);
    });
    const paneCell = img?.closest?.('.diff-pane-cell');
    const side = paneCell?.classList.contains('is-left')
      ? 'left'
      : paneCell?.classList.contains('is-right')
        ? 'right'
        : undefined;
    vscode.postMessage({
      type: 'decodeJxl',
      requestId,
      rawSrc: originalSrc,
      src,
      ...(side ? { side } : {})
    });
  }));

  window.addEventListener('message', event => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'jxlDecoded') {
      const resolver = pendingJxl.get(Number(data.requestId));
      if (resolver) {
        pendingJxl.delete(Number(data.requestId));
        resolver(typeof data.dataUrl === 'string' && data.dataUrl ? data.dataUrl : null);
      }
      return;
    }
    if (data.type === 'stylePackReady') {
      const resolver = pendingStylePacks.get(Number(data.requestId));
      if (resolver) {
        pendingStylePacks.delete(Number(data.requestId));
        resolver({
          ok: Boolean(data.ok),
          cssUri: typeof data.cssUri === 'string' ? data.cssUri : null,
          jxlUrls: data.jxlUrls && typeof data.jxlUrls === 'object' ? data.jxlUrls : null,
          error: typeof data.error === 'string' ? data.error : undefined
        });
      }
      return;
    }
    if (data.type === 'styleCacheStatus') {
      const reqId = Number(data.requestId);
      const status = data.status as StyleCacheStatus | undefined;
      if (status) {
        cacheStatusListeners.forEach(fn => fn(status));
      }
      if (Number.isFinite(reqId)) {
        const resolver = pendingCacheOps.get(reqId);
        if (resolver) {
          pendingCacheOps.delete(reqId);
          resolver(status ?? null);
        }
      }
      return;
    }
    if (data.type === 'downloadAllStylesResult') {
      const reqId = Number(data.requestId);
      if (data.status) {
        cacheStatusListeners.forEach(fn => fn(data.status as StyleCacheStatus));
      }
      if (Number.isFinite(reqId)) {
        const resolver = pendingCacheOps.get(reqId);
        if (resolver) {
          pendingCacheOps.delete(reqId);
          resolver(data);
        }
      }
      return;
    }
    if (data.type === 'applyDiagramLayoutResult') {
      const reqId = Number(data.requestId);
      if (Number.isFinite(reqId)) {
        const resolver = pendingCacheOps.get(reqId);
        if (resolver) {
          pendingCacheOps.delete(reqId);
          resolver({ ok: Boolean(data.ok), reason: typeof data.reason === 'string' ? data.reason : undefined });
        }
      }
      return;
    }
    if (data.type === 'syncConfig') {
      syncScrollMode = data.mode === 'cursorAndScroll' || data.mode === 'off' ? data.mode : 'cursor';
      return;
    }
    if (data.type === 'revealLine') {
      if (syncScrollMode === 'off') return;
      const line = Number(data.line);
      if (!Number.isFinite(line)) return;
      // エディタ連動は即時スクロールとし、文書描画直後のレイアウト確定に伴う smooth スクロール中断を防ぐ（#690）
      followPreviewLine(Math.max(0, Math.floor(line)), { force: Boolean(data.force), behavior: 'auto' });
      return;
    }
    if (data.type === 'diffDocument') {
      document.documentElement.classList.add('is-vscode-diff-panel');
      const left = data.left && typeof data.left === 'object' ? data.left : {};
      const right = data.right && typeof data.right === 'object' ? data.right : {};
      const title = typeof data.title === 'string' ? data.title : undefined;
      void openMarkdownDiff({
        sourceKind: 'vscode',
        title,
        left: {
          text: String(left.text ?? ''),
          label: String(left.label || 'left.md'),
          subLabel: typeof left.subLabel === 'string' ? left.subLabel : undefined,
          baseUrl: left.baseUrl ? String(left.baseUrl) : null
        },
        right: {
          text: String(right.text ?? ''),
          label: String(right.label || 'right.md'),
          subLabel: typeof right.subLabel === 'string' ? right.subLabel : undefined,
          baseUrl: right.baseUrl ? String(right.baseUrl) : null
        }
      }, { update: Boolean(data.update), preserveScroll: Boolean(data.preserveScroll) }).then(() => {
        requestAnimationFrame(() => {
          vscode.postMessage({
            type: 'diffRendered',
            fileName: String(right.label || left.label || ''),
            sectionCount: document.querySelectorAll('#diff-overlay [data-diff-section-id]:not([data-diff-section-id$="-r"])').length,
            changeCount: document.querySelectorAll('#diff-overlay [data-diff-change="1"]').length
          });
        });
      });
      return;
    }
    if (data.type !== 'document') return;
    document.documentElement.classList.remove('is-vscode-diff-panel');
    applyVscodeDocument(data as VscodeDocumentMessage);
    // 描いた結果（文書名と見出しの数）を返す。拡張は表示の状態を把握し、拡張のテストで確かめる
    requestAnimationFrame(() => {
      vscode.postMessage({
        type: 'rendered',
        fileName: runtime.currentFileName,
        headingCount: document.querySelectorAll('#preview-scroll h1, #preview-scroll h2, #preview-scroll h3').length
      });
    });
  });

  // 文書は VS Code のエディタで書くため、Lucivo 側はプレビューだけ（既定: Visualモード・縦スクロール）を出す
  // message リスナー登録後に呼ぶことで、初回スタイルパック取得の応答を取りこぼさないようにする
  applyBatchDisplayState({
    viewMode: 'canvas',
    isVisualMode: true,
    visualLayout: 'scroll',
    skipUrlSync: true
  });

  // 文書の中の相対パスの .md へのリンクは、VS Code のエディタで開く（開くとプレビューも追従する）。
  // 既存のリンクの処理（folder-browser.ts）より先に受け取るため、キャプチャの段階で止める
  const previewScroller = document.getElementById('preview-scroll');
  previewScroller?.addEventListener('click', event => {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!link || event.button !== 0) return;
    const href = link.getAttribute('href') || '';
    if (!isRelativeSrc(href)) return;
    if (!DROPPABLE_FILE_PATTERN.test(href.split('#')[0].split('?')[0])) return;
    event.preventDefault();
    event.stopPropagation();
    vscode.postMessage({ type: 'openLink', href });
  }, true);

  // プレビューのシングルクリック位置に対応する見出し行へ VS Code のテキストエディタを合わせる（#653）
  previewScroller?.addEventListener('click', event => {
    if (event.button !== 0 || syncScrollMode === 'off') return;
    const resolved = resolvePreviewClickTarget(event);
    if (!resolved) return;
    runtime.followedKey = resolved.key;
    vscode.postMessage({ type: 'revealEditorLine', line: resolved.targetLine });
  });

  vscode.postMessage({ type: 'ready' });
}
