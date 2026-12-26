// VS Code 拡張ホスト側でのテキストエディタ ⇔ Lucivo プレビュー表示位置連動制御（#653）。
// 設定 lucivo.syncScroll（'cursor' | 'cursorAndScroll' | 'off'）に従い、
// 正方向（エディタ → プレビュー）の転送可否と、逆方向（プレビュー → エディタ）移動時の呼び返し抑止を管理する。

const DEFAULT_SYNC_SCROLL_MODE = 'cursor';
const VALID_SYNC_SCROLL_MODES = new Set(['cursor', 'cursorAndScroll', 'off']);
const DEFAULT_SUPPRESS_MS = 400;

function normalizeSyncScrollMode(raw) {
  return typeof raw === 'string' && VALID_SYNC_SCROLL_MODES.has(raw) ? raw : DEFAULT_SYNC_SCROLL_MODE;
}

function createEditorSyncController(options = {}) {
  const getSyncMode = typeof options.getSyncMode === 'function'
    ? () => normalizeSyncScrollMode(options.getSyncMode())
    : () => DEFAULT_SYNC_SCROLL_MODE;
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  const suppressMs = Number.isFinite(Number(options.suppressMs)) && Number(options.suppressMs) >= 0
    ? Number(options.suppressMs)
    : DEFAULT_SUPPRESS_MS;
  const suppressedUntil = new Map();

  function isSuppressed(uriKey) {
    if (!uriKey) return false;
    const until = suppressedUntil.get(uriKey);
    if (until === undefined) return false;
    if (now() < until) return true;
    suppressedUntil.delete(uriKey);
    return false;
  }

  function shouldForwardSelection(uriKey) {
    const mode = getSyncMode();
    if (mode === 'off') return false;
    return !isSuppressed(uriKey);
  }

  function shouldForwardVisibleRange(uriKey) {
    const mode = getSyncMode();
    if (mode !== 'cursorAndScroll') return false;
    return !isSuppressed(uriKey);
  }

  function handleRevealEditorLine(document, rawLine, vscodeApi) {
    if (getSyncMode() === 'off') return false;
    if (!document || !document.uri || !vscodeApi || !vscodeApi.window) return false;
    const parsedLine = Number(rawLine);
    if (!Number.isFinite(parsedLine)) return false;

    const uriKey = document.uri.toString();
    const visibleEditors = Array.isArray(vscodeApi.window.visibleTextEditors)
      ? vscodeApi.window.visibleTextEditors
      : [];
    const editor = visibleEditors.find(e => e && e.document && e.document.uri && e.document.uri.toString() === uriKey);
    if (!editor) return false;

    const maxLine = Number.isFinite(document.lineCount) && document.lineCount > 0 ? document.lineCount - 1 : 0;
    const targetLine = Math.max(0, Math.min(maxLine, Math.floor(parsedLine)));

    suppressedUntil.set(uriKey, now() + suppressMs);

    const pos = new vscodeApi.Position(targetLine, 0);
    editor.selection = new vscodeApi.Selection(pos, pos);
    const range = new vscodeApi.Range(pos, pos);
    const revealType = vscodeApi.TextEditorRevealType ? vscodeApi.TextEditorRevealType.AtTop : 3;
    editor.revealRange(range, revealType);
    return true;
  }

  return {
    getSyncMode,
    isSuppressed,
    shouldForwardSelection,
    shouldForwardVisibleRange,
    handleRevealEditorLine
  };
}

module.exports = {
  DEFAULT_SYNC_SCROLL_MODE,
  DEFAULT_SUPPRESS_MS,
  normalizeSyncScrollMode,
  createEditorSyncController
};
