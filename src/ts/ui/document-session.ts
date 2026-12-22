// @ts-nocheck
import { normalizeText, isUtf8Family } from '../utils/text-decode';
import { showToast } from './toast';
import { t, resolveSampleFileName } from '../i18n';
import { fetchMarkdownFromUrl } from './url-loader';
import { hasBundledSamples, samplesRawUrl } from './sample-source';
import { assetUrl } from './asset-url';
import { clearWatchedFile } from './file-watch';
import { syncEditorHighlight } from './editor-highlight';
import { setEditorColorPickerDisabled } from './editor-color-picker';
import {
  state,
  setModalOpen,
  loadLibrary,
  APP_TITLE_SUFFIX,
  runtime
} from './state';

export const HEADER_MENUS = [
  ['btn-file-menu', 'file-menu'],
  ['btn-save-menu', 'save-menu'],
  ['btn-lang-menu', 'lang-menu'],
  ['btn-header-update', 'update-menu'],
  ['btn-mobile-file', 'mobile-file-menu'],
  ['btn-mobile-view', 'mobile-view-menu'],
  ['btn-present-menu', 'present-menu'],
  ['btn-more-menu', 'more-menu']
];

let folderListRenderer: (() => void) | null = null;

// document-session から folder-browser へ逆依存せずにフォルダ一覧を再描画するためのフック登録
export function setFolderListRenderer(fn: (() => void) | null): void {
  folderListRenderer = fn;
}

export function closeHeaderMenus(): void {
  HEADER_MENUS.forEach(([btnId, menuId]) => {
    document.getElementById(menuId)?.classList.add('hidden');
    document.getElementById(btnId)?.setAttribute('aria-expanded', 'false');
  });
  document.querySelectorAll('.file-menu-submenu').forEach(el => el.classList.add('hidden'));
  document.querySelectorAll('[data-submenu-toggle]').forEach(el => el.setAttribute('aria-expanded', 'false'));
}
// 既存の呼び出し（テストを含む）のための別名
export const closeFileMenu = closeHeaderMenus;

// 最後に読み込んだ（または保存した）時点から編集していれば、置き換える前に確認する
export function confirmDiscardEdits(fileName: string): boolean {
  const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement;
  if (editor.value === runtime.lastLoadedMarkdown) return true;
  return window.confirm(t('file.confirmDiscard', { name: fileName }));
}

// 読み込み直後の閲覧中に誤って編集しないよう、エディタと、内容を変えるボタンをまとめて切り替える（DD-FILEIO-024）。
// 「閲覧 | 編集」の切り替えは、ファイルを読み込んだ後は表示したままにし、今の状態のほうを選択中にする（DD-FILEIO-025）
export function setEditorReadOnly(isReadOnly: boolean): void {
  const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement;
  editor.readOnly = isReadOnly;
  document.getElementById('editor-lock')?.classList.remove('hidden');
  for (const [id, active] of [['btn-edit-lock', isReadOnly], ['btn-edit-unlock', !isReadOnly]] as const) {
    const btn = document.getElementById(id);
    if (btn) {
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }
  const errBtn = document.getElementById('btn-test-err') as HTMLButtonElement | null;
  if (errBtn) errBtn.disabled = isReadOnly;
  setEditorColorPickerDisabled(isReadOnly);
}

// folderPath: フォルダから開いたときの、フォルダの中のパス（例: docs/a.md）。相対パスの画像の基準にする（DD-FILEIO-045）
// isSample: 同梱サンプルとして開いたとき。相対パスの画像とリンクは samples フォルダを基準にする（DD-FILEIO-053）
// encoding: ファイルから読んだときの文字コード（decodeMarkdown() の結果。同梱サンプルは UTF-8）（FR-FILEIO-005, DD-FILEIO-061）
// formatted: 読み込み時の整形の結果（FR-FILEIO-006）。整えたときは、読み込みの知らせに直した箇所の数を添える
export function applyLoadedMarkdown(
  rawText,
  fileName,
  folderPath = null,
  isSample = false,
  encoding = 'UTF-8',
  formatted = null,
  remoteUrl: string | null = null,
  remoteFetchUrl: string | null = null,
  opts: { preserveScroll?: boolean; silentToast?: boolean; keepWatch?: boolean; pushHistory?: boolean } = {}
) {
  // 改行コードを LF にそろえる。そろえないと、textarea が LF に変えた内容と食い違い、編集していないのに破棄の確認が出る
  const text = normalizeText(String(rawText));
  if (!opts.keepWatch) clearWatchedFile();
  const scroller = document.getElementById('preview-scroll');
  const prevScrollTop = opts.preserveScroll && scroller ? scroller.scrollTop : 0;
  runtime.currentFileEncoding = encoding;
  runtime.currentRemoteUrl = remoteUrl;
  runtime.currentRemoteFetchUrl = remoteFetchUrl;
  document.getElementById('markdown-editor').value = text;
  syncEditorHighlight(true);
  runtime.lastLoadedMarkdown = text;
  runtime.currentFileName = fileName;
  runtime.currentFolderPath = folderPath;
  runtime.currentSampleFile = isSample ? fileName : null;
  document.getElementById('save-file-name').textContent = fileName;
  folderListRenderer?.();
  // 印刷の「PDF として保存」は、ウィンドウのタイトルを既定のファイル名に使う（FR-WORKSPACE-006, DD-WORKSPACE-021）
  document.title = `${fileName}${APP_TITLE_SUFFIX}`;
  state.curveByIndex.clear();
  state.gitGraphOptsByIndex.clear();
  window.LucivoMermaidLayout?.clearSessionEdits?.();
  window.LucivoPlantUml?.clearSessionEdits?.();
  state.gitGraphStepByIndex.clear();
  setEditorReadOnly(true);
  clearTimeout(runtime.renderDebounceTimer);
  runtime.renderApp();
  runtime.syncUrlFromState(Boolean(opts.pushHistory));
  if (scroller) {
    scroller.scrollTop = opts.preserveScroll ? prevScrollTop : 0;
    if (opts.preserveScroll && prevScrollTop > 0) {
      requestAnimationFrame(() => { scroller.scrollTop = prevScrollTop; });
    }
  }
  runtime.followedKey = null;
  if (opts.silentToast) return;
  // UTF-8 以外で読んだときは、何として読んだかと、保存すると UTF-8 になることを知らせる（DD-FILEIO-061）
  const formatNote = formatted && formatted.changed ? t('file.formatNote', { summary: formatSummary(formatted) }) : '';
  showToast(isUtf8Family(encoding)
    ? t('file.loadedToast', { name: fileName, formatNote })
    : t('file.loadedEncodingToast', { name: fileName, encoding, formatNote }));
}

/* ==========================================================================
   Markdown の整形（FR-FILEIO-006, DD-FILEIO-080〜084）
   ========================================================================== */
// 読み込み時に整えるかどうか。既定は整える。ブラウザに覚えられないとき（プライベートの窓など）も既定のまま動く
export const FORMAT_ON_LOAD_KEY = 'lucivo.formatOnLoad';
export let formatOnLoadFallback = true;

export function isFormatOnLoadEnabled() {
  try {
    const saved = localStorage.getItem(FORMAT_ON_LOAD_KEY);
    return saved === null ? formatOnLoadFallback : saved === '1';
  } catch (_) {
    return formatOnLoadFallback;
  }
}

export function setFormatOnLoadEnabled(enabled) {
  formatOnLoadFallback = enabled;
  try { localStorage.setItem(FORMAT_ON_LOAD_KEY, enabled ? '1' : '0'); } catch (_) {}
}

export function formatSummary(result) {
  const parts = [];
  if (result.fixes > 0) parts.push(t('file.formatFixes', { count: result.fixes }));
  if (result.tables > 0) parts.push(t('file.formatTables', { count: result.tables }));
  return parts.length ? parts.join(t('file.formatJoin')) : t('file.formatWhitespace');
}

// 文書を整える。整形の部品を読み込めないとき・失敗したときは、元の文書のまま返す（読み込みは止めない）
export async function formatMarkdown(text) {
  if (!(await loadLibrary('formatter')) || !window.LucivoFormatter) return null;
  try {
    return window.LucivoFormatter.format(text);
  } catch (err) {
    console.error('Failed to format markdown:', err);
    return null;
  }
}

// 利用者が開いた文書（ファイル・フォルダ・URL）を、読み込む前に整える。同梱サンプルは整えない（DD-FILEIO-083）
export async function prepareLoadedText(rawText) {
  const text = normalizeText(String(rawText));
  if (!isFormatOnLoadEnabled()) return { text, formatted: null };
  const result = await formatMarkdown(text);
  return result ? { text: result.text, formatted: result } : { text, formatted: null };
}

// 設定の「今の文書を整える」。整えた内容は保存していない編集として扱う（DD-FILEIO-084）
export async function formatCurrentDocument() {
  const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement;
  const result = await formatMarkdown(editor.value);
  if (!result) {
    showToast(t('file.formatFailedToast'));
    return;
  }
  if (!result.changed) {
    showToast(t('file.formatNoChangeToast'));
    return;
  }
  editor.value = result.text;
  clearTimeout(runtime.renderDebounceTimer);
  runtime.renderApp();
  showToast(t('file.formatAppliedToast', { summary: formatSummary(result) }));
}

export function setupFormatter() {
  const toggle = document.getElementById('setting-format-on-load') as HTMLInputElement | null;
  if (toggle) {
    toggle.checked = isFormatOnLoadEnabled();
    toggle.addEventListener('change', () => {
      setFormatOnLoadEnabled(toggle.checked);
      showToast(toggle.checked ? t('file.formatOnLoadOnToast') : t('file.formatOnLoadOffToast'));
    });
  }
  document.getElementById('btn-format-now')?.addEventListener('click', () => {
    setModalOpen('settings-modal', false);
    formatCurrentDocument();
  });
}

async function fetchOrLoadSampleText(targetFileName: string): Promise<string | null> {
  if (window.location.protocol !== 'file:') {
    try {
      const res = await fetch(assetUrl(`samples/${encodeURIComponent(targetFileName)}`));
      if (res.ok) return await res.text();
    } catch (_) {
      // fetch 失敗時は samples-data.js にフォールバックする
    }
  }
  if (await loadLibrary('samples') && window.LUCIVO_SAMPLES && typeof window.LUCIVO_SAMPLES[targetFileName] === 'string') {
    return window.LUCIVO_SAMPLES[targetFileName];
  }
  return null;
}

// Web 版は、GitHub 上のサンプルを公開 URL として読み込む（FR-FILEIO-015, ARC-DELIVERY-007）。取得できなければ null
async function fetchWebSample(targetFileName: string): Promise<{ text: string; url: string } | null> {
  const url = samplesRawUrl(targetFileName);
  try {
    const { buffer } = await fetchMarkdownFromUrl(new URL(url));
    return { text: new TextDecoder('utf-8').decode(buffer), url };
  } catch (_) {
    return null;
  }
}

// ブラウザの「戻る」で起動画面へ戻る（サンプル・URL 読み込み後の履歴復元）
export function resetToEmptyGuide() {
  clearWatchedFile();
  runtime.currentFileEncoding = 'UTF-8';
  runtime.currentRemoteUrl = null;
  runtime.currentRemoteFetchUrl = null;
  runtime.currentFileName = 'untitled.md';
  runtime.currentFolderPath = null;
  runtime.currentSampleFile = null;
  runtime.lastLoadedMarkdown = '';
  const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement | null;
  if (editor) {
    editor.value = '';
    editor.readOnly = false;
  }
  document.getElementById('editor-lock')?.classList.add('hidden');
  const saveName = document.getElementById('save-file-name');
  if (saveName) saveName.textContent = 'untitled.md';
  document.title = 'Lucivo Markdown Presenter — Exhibition-Grade Markdown Viewer';
  state.curveByIndex.clear();
  state.gitGraphOptsByIndex.clear();
  window.LucivoMermaidLayout?.clearSessionEdits?.();
  window.LucivoPlantUml?.clearSessionEdits?.();
  state.gitGraphStepByIndex.clear();
  if (state.isVisualMode) (document.getElementById('btn-mode-fast') as HTMLElement | null)?.click();
  runtime.renderApp();
}

// 開くメニュー・起動画面から同梱サンプルをワンクリックで読み込む（DD-FILEIO-021, FR-I18N-003, FR-FILEIO-015）
export async function loadBundledSample(fileName, opts: { silentToast?: boolean; pushHistory?: boolean; visualMode?: boolean } = {}) {
  const resolvedName = resolveSampleFileName(fileName);
  if (!confirmDiscardEdits(resolvedName)) return false;
  if (!hasBundledSamples()) {
    let actualName = resolvedName;
    let web = await fetchWebSample(resolvedName);
    // 英語版サンプルが未配置の場合は日本語版へ安全にフォールバックする
    if (web === null && resolvedName !== fileName) {
      actualName = fileName;
      web = await fetchWebSample(fileName);
    }
    if (web === null) {
      showToast(t('file.readFailedToast', { name: resolvedName }));
      return false;
    }
    applyLoadedMarkdown(web.text, actualName, null, false, 'UTF-8', null, web.url, web.url, { silentToast: opts.silentToast, pushHistory: opts.pushHistory });
    if (opts.visualMode && !state.isVisualMode) (document.getElementById('btn-visual-mode') as HTMLElement | null)?.click();
    return true;
  }
  let actualName = resolvedName;
  let text = await fetchOrLoadSampleText(resolvedName);
  // 英語版サンプルが未配置の場合は日本語版へ安全にフォールバックする
  if (text === null && resolvedName !== fileName) {
    actualName = fileName;
    text = await fetchOrLoadSampleText(fileName);
  }
  if (text === null) {
    showToast(t('file.readFailedToast', { name: resolvedName }));
    return false;
  }
  applyLoadedMarkdown(text, actualName, null, true, 'UTF-8', null, null, null, { silentToast: opts.silentToast, pushHistory: opts.pushHistory });
  if (opts.visualMode && !state.isVisualMode) (document.getElementById('btn-visual-mode') as HTMLElement | null)?.click();
  return true;
}
