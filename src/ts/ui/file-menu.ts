// @ts-nocheck
import { downloadBlob } from '../utils/download';
import { decodeMarkdown, normalizeText, isUtf8Family } from '../utils/text-decode';
import { showToast, updateStatus } from './toast';
import { getLang, setLang, t, resolveSampleFileName } from '../i18n';
import { registerEscapeHandler } from './keymap';
import { extractDroppedUrl, fetchMarkdownFromUrl } from './url-loader';
import { hasBundledSamples, samplesRawUrl } from './sample-source';
import { assetUrl } from './asset-url';
import { watchFile, clearWatchedFile } from './file-watch';
import { applyUpdateCheckState, checkForUpdate } from './update-check';
import { setupPresentModes } from './present-modes';
import {
  state,
  isModalOpen,
  setModalOpen,
  loadLibrary,
  APP_TITLE_SUFFIX,
  DROPPABLE_FILE_PATTERN,
  runtime
} from './state';
import {
  SAMPLES_DIR,
  BUNDLED_SAMPLES,
  renderFolderList,
  scanDirectoryHandle,
  makeHandleFolder,
  makeInputFolder,
  scanEntryDirectory,
  setOpenedFolder,
  openFolder,
  openFolderFromHandle,
  reopenRecentFolder,
  saveRecentFolderHandle,
  openFolderFile,
  loadMarkdownFromPublicUrl
} from './folder-browser';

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

export function closeHeaderMenus() {
  HEADER_MENUS.forEach(([btnId, menuId]) => {
    document.getElementById(menuId)?.classList.add('hidden');
    document.getElementById(btnId)?.setAttribute('aria-expanded', 'false');
  });
}
// 既存の呼び出し（テストを含む）のための別名
export const closeFileMenu = closeHeaderMenus;

// 最後に読み込んだ（または保存した）時点から編集していれば、置き換える前に確認する
export function confirmDiscardEdits(fileName) {
  const editor = document.getElementById('markdown-editor');
  if (editor.value === runtime.lastLoadedMarkdown) return true;
  return window.confirm(t('file.confirmDiscard', { name: fileName }));
}

// folderPath: フォルダから開いたときの、フォルダの中のパス（例: docs/a.md）。相対パスの画像の基準にする（DD-FILEIO-045）
// isSample: 同梱サンプルとして開いたとき。相対パスの画像とリンクは samples フォルダを基準にする（DD-FILEIO-053）
// encoding: ファイルから読んだときの文字コード（decodeMarkdown() の結果。同梱サンプルは UTF-8）（FR-FILEIO-005, DD-FILEIO-061）
// formatted: 読み込み時の整形の結果（FR-FILEIO-006）。整えたときは、読み込みの知らせに直した箇所の数を添える
export function applyLoadedMarkdown(rawText, fileName, folderPath = null, isSample = false, encoding = 'UTF-8', formatted = null, remoteUrl: string | null = null, remoteFetchUrl: string | null = null, opts: { preserveScroll?: boolean; silentToast?: boolean; keepWatch?: boolean; pushHistory?: boolean } = {}) {
  // 改行コードを LF にそろえる。そろえないと、textarea が LF に変えた内容と食い違い、編集していないのに破棄の確認が出る
  const text = normalizeText(String(rawText));
  if (!opts.keepWatch) clearWatchedFile();
  const scroller = document.getElementById('preview-scroll');
  const prevScrollTop = opts.preserveScroll && scroller ? scroller.scrollTop : 0;
  runtime.currentFileEncoding = encoding;
  runtime.currentRemoteUrl = remoteUrl;
  runtime.currentRemoteFetchUrl = remoteFetchUrl;
  document.getElementById('markdown-editor').value = text;
  runtime.lastLoadedMarkdown = text;
  runtime.currentFileName = fileName;
  runtime.currentFolderPath = folderPath;
  runtime.currentSampleFile = isSample ? fileName : null;
  document.getElementById('save-file-name').textContent = fileName;
  renderFolderList();
  // 印刷の「PDF として保存」は、ウィンドウのタイトルを既定のファイル名に使う（FR-WORKSPACE-006, DD-WORKSPACE-021）
  document.title = `${fileName}${APP_TITLE_SUFFIX}`;
  state.curveByIndex.clear();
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

// ファイルのバイト列を読み、文字コードを判定してから開く（FR-FILEIO-005, DD-FILEIO-060, FR-FILEIO-014, DD-FILEIO-090）
export async function loadMarkdownFile(file, fileHandle = null) {
  if (!confirmDiscardEdits(file.name)) return;
  let decoded;
  try {
    decoded = decodeMarkdown(await file.arrayBuffer());
  } catch (err) {
    console.error('Failed to read file:', err);
    showToast(t('file.readFailedToast', { name: file.name }));
    return;
  }
  const prepared = await prepareLoadedText(decoded.text);
  applyLoadedMarkdown(prepared.text, file.name, null, false, decoded.encoding, prepared.formatted);
  if (fileHandle && typeof fileHandle.getFile === 'function') {
    watchFile({
      getFile: () => fileHandle.getFile(),
      fileName: file.name,
      folderPath: null,
      lastModified: file.lastModified,
      size: file.size,
      onReload: async nextFile => {
        const nextDecoded = decodeMarkdown(await nextFile.arrayBuffer());
        const nextPrepared = await prepareLoadedText(nextDecoded.text);
        applyLoadedMarkdown(nextPrepared.text, nextFile.name, null, false, nextDecoded.encoding, nextPrepared.formatted, null, null, {
          preserveScroll: true,
          silentToast: true,
          keepWatch: true
        });
      }
    });
  }
}

async function openMarkdownFileWithPicker(input: HTMLInputElement) {
  if (typeof (window as any).showOpenFilePicker === 'function' && !runtime.preferFileInput) {
    try {
      const [handle] = await (window as any).showOpenFilePicker({
        multiple: false,
        types: [{ description: 'Markdown', accept: { 'text/markdown': ['.md', '.markdown'], 'text/plain': ['.txt'] } }]
      });
      if (!handle) return;
      const file = await handle.getFile();
      await loadMarkdownFile(file, handle);
      return;
    } catch (err: any) {
      if (err && err.name === 'AbortError') return;
      console.warn('showOpenFilePicker failed:', err);
      runtime.preferFileInput = true;
    }
  }
  input.click();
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
  runtime.currentFileName = null;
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

// 読み込み直後の閲覧中に誤って編集しないよう、エディタと、内容を変えるボタンをまとめて切り替える（DD-FILEIO-024）。
// 「閲覧 | 編集」の切り替えは、ファイルを読み込んだ後は表示したままにし、今の状態のほうを選択中にする（DD-FILEIO-025）
export function setEditorReadOnly(isReadOnly) {
  document.getElementById('markdown-editor').readOnly = isReadOnly;
  document.getElementById('editor-lock').classList.remove('hidden');
  for (const [id, active] of [['btn-edit-lock', isReadOnly], ['btn-edit-unlock', !isReadOnly]]) {
    const btn = document.getElementById(id);
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  document.getElementById('btn-test-err').disabled = isReadOnly;
}

// エディタの内容をダウンロードする。元のファイルは上書きしない（DD-FILEIO-023）
export function saveMarkdownFile() {
  const text = document.getElementById('markdown-editor').value;
  downloadBlob(text, runtime.currentFileName, 'text/markdown;charset=utf-8');
  runtime.lastLoadedMarkdown = text;
  // ブラウザは UTF-8 でしか書き出せないため、元の文字コードと違うときは知らせる（DD-FILEIO-061）
  showToast(isUtf8Family(runtime.currentFileEncoding)
    ? t('file.savedToast', { name: runtime.currentFileName })
    : t('file.savedUtf8Toast', { name: runtime.currentFileName, encoding: runtime.currentFileEncoding }));
}

export function setupMobileMenus() {
  document.getElementById('mobile-menu-open-markdown')?.addEventListener('click', () => document.getElementById('menu-open-markdown')?.click());
  document.getElementById('mobile-menu-open-folder')?.addEventListener('click', () => document.getElementById('menu-open-folder')?.click());
  document.getElementById('mobile-menu-open-recent-folder')?.addEventListener('click', () => document.getElementById('menu-open-recent-folder')?.click());
  document.getElementById('mobile-menu-save-markdown')?.addEventListener('click', () => document.getElementById('btn-save-markdown')?.click());
  document.getElementById('mobile-menu-print')?.addEventListener('click', () => document.getElementById('menu-print')?.click());
  document.querySelectorAll('[data-mobile-sample]').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-mobile-sample');
      if (targetId) document.getElementById(targetId)?.click();
    });
  });
  document.querySelectorAll('[data-mobile-view-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-mobile-view-mode');
      closeHeaderMenus();
      if (mode) (document.querySelector(`.view-mode-btn[data-view-mode="${mode}"]`) as HTMLElement | null)?.click();
    });
  });
  document.getElementById('menu-more-settings')?.addEventListener('click', () => {
    closeHeaderMenus();
    document.getElementById('btn-open-settings')?.click();
  });
  document.getElementById('menu-more-animation')?.addEventListener('click', () => {
    closeHeaderMenus();
    document.getElementById('btn-toggle-animation')?.click();
  });
  document.getElementById('menu-more-yaml')?.addEventListener('click', () => {
    closeHeaderMenus();
    document.getElementById('btn-front-matter')?.click();
  });
  document.getElementById('menu-more-theme')?.addEventListener('click', () => {
    closeHeaderMenus();
    document.getElementById('btn-theme-toggle')?.click();
  });
  document.getElementById('menu-more-language')?.addEventListener('click', () => {
    closeHeaderMenus();
    const next = getLang() === 'ja' ? 'en' : 'ja';
    setLang(next);
    showToast(t('lang.toastSwitched'));
  });
  document.getElementById('menu-more-update')?.addEventListener('click', () => {
    closeHeaderMenus();
    checkForUpdate();
  });
}

export function setupFileMenu() {
  const input = document.getElementById('file-input') as HTMLInputElement;

  HEADER_MENUS.forEach(([btnId, menuId]) => {
    const btn = document.getElementById(btnId);
    const menu = document.getElementById(menuId);
    if (!btn || !menu) return;
    btn.onclick = event => {
      event.stopPropagation();
      const willOpen = menu.classList.contains('hidden');
      closeHeaderMenus();
      menu.classList.toggle('hidden', !willOpen);
      btn.setAttribute('aria-expanded', String(willOpen));
    };
  });
  const fileMenu = document.getElementById('file-menu');
  document.getElementById('menu-open-markdown').onclick = () => {
    closeHeaderMenus();
    void openMarkdownFileWithPicker(input);
  };
  document.getElementById('menu-open-folder').onclick = () => {
    closeHeaderMenus();
    openFolder();
  };
  document.getElementById('menu-open-recent-folder').onclick = () => {
    closeHeaderMenus();
    reopenRecentFolder();
  };
  fileMenu.querySelectorAll('[data-sample-file]').forEach((btn: any) => {
    btn.onclick = () => {
      const fileName = btn.getAttribute('data-sample-file');
      closeHeaderMenus();
      if (fileName) loadBundledSample(fileName);
    };
  });
  // 起動画面（.empty-guide）の同梱サンプルのカード（FR-FILEIO-001, FR-I18N-003）。href はコピーや別タブのためで、通常のクリックはアプリ内で読み込む。
  // 発表モードで開始するカード（data-empty-present）は、href のとおりに移動する（FR-STAGE-009）
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target.closest('[data-empty-sample]') : null;
    if (!target) return;
    const mouse = event as MouseEvent;
    if (mouse.button !== 0 || mouse.ctrlKey || mouse.metaKey || mouse.shiftKey || mouse.altKey) return;
    const fileName = target.getAttribute('data-empty-sample');
    if (!fileName) return;
    event.preventDefault();
    const visualMode = target.getAttribute('data-empty-mode') === 'visual';
    void loadBundledSample(fileName, { pushHistory: true, visualMode });
  });
  // 起動画面（.empty-guide）の公開 URL 貼り付けフォーム（FR-FILEIO-013, #373）
  document.addEventListener('submit', event => {
    const form = event.target instanceof Element ? event.target.closest('[data-empty-url-form]') : null;
    if (!form) return;
    event.preventDefault();
    const urlInput = form.querySelector<HTMLInputElement>('[data-empty-url-input]');
    const submitBtn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    const rawUrl = (urlInput?.value || '').trim();
    if (!rawUrl) {
      showToast(t('url.invalidUrl'), 4000);
      urlInput?.focus();
      return;
    }
    if (submitBtn?.disabled) return;
    if (submitBtn) submitBtn.disabled = true;
    void loadMarkdownFromPublicUrl(rawUrl, { pushHistory: true }).finally(() => {
      if (submitBtn) submitBtn.disabled = false;
    });
  });
  // 言語切り替えメニュー（FR-I18N-001）
  document.querySelectorAll('#lang-menu [data-lang-option]').forEach((btn: any) => {
    btn.onclick = () => {
      const next = btn.getAttribute('data-lang-option') === 'en' ? 'en' : 'ja';
      closeHeaderMenus();
      setLang(next);
      showToast(t('lang.toastSwitched'));
    };
  });
  document.getElementById('menu-print').onclick = async () => {
    closeHeaderMenus();
    if (window.LucivoStructurizr && typeof window.LucivoStructurizr.ensureAllViewsRendered === 'function') {
      try {
        await window.LucivoStructurizr.ensureAllViewsRendered();
      } catch (err) {
        console.warn('Structurizr print pre-render failed:', err);
      }
    }
    window.print();
  };
  document.getElementById('btn-save-markdown').onclick = () => {
    closeHeaderMenus();
    saveMarkdownFile();
  };
  document.getElementById('menu-check-update')?.addEventListener('click', () => {
    closeHeaderMenus();
  });
  document.getElementById('menu-present-stage')?.addEventListener('click', () => {
    closeHeaderMenus();
    document.getElementById('btn-stage-show')?.click();
  });
  setupPresentModes(closeHeaderMenus);
  setupMobileMenus();
  document.getElementById('btn-edit-unlock').onclick = () => {
    setEditorReadOnly(false);
    document.getElementById('markdown-editor').focus();
  };
  document.getElementById('btn-edit-lock').onclick = () => setEditorReadOnly(true);
  input.onchange = () => {
    const file = input.files && input.files[0];
    input.value = '';
    if (file) loadMarkdownFile(file);
  };
  document.addEventListener('click', event => {
    if (!HEADER_MENUS.some(([, menuId]) => document.getElementById(menuId)?.contains(event.target as Node))) closeHeaderMenus();
  });
  registerEscapeHandler('header-menus', 80, () => {
    closeHeaderMenus();
    return false;
  });
}

export async function handleDroppedDataTransfer(dt: DataTransfer) {
  // ブラウザは、drop の処理の中で最初に await した後、dataTransfer の中身（items・files）を読めなくする。
  // そのため、待つ前に、必要なものをすべて同期で取り出しておく（#69）。
  const items = Array.from(dt.items || []).filter(item => item.kind === 'file');
  const droppedFiles = Array.from(dt.files || []);
  const droppedUriList = typeof dt.getData === 'function' ? (dt.getData('text/uri-list') || '') : '';
  const droppedPlain = typeof dt.getData === 'function' ? (dt.getData('text/plain') || '') : '';
  const handlePromises = items.map((item: any) => {
    if (typeof item.getAsFileSystemHandle !== 'function') return Promise.resolve(null);
    try {
      return item.getAsFileSystemHandle().catch(() => null);
    } catch (_) {
      return Promise.resolve(null);
    }
  });
  const entries = items.map((item: any) => {
    if (typeof item.webkitGetAsEntry !== 'function') return null;
    try {
      return item.webkitGetAsEntry();
    } catch (_) {
      return null;
    }
  });

  let dirHandle = null;
  let fallbackDirEntry = null;
  const handles = await Promise.all(handlePromises);
  for (let i = 0; i < items.length; i++) {
    const handle = handles[i];
    if (handle && handle.kind === 'directory') {
      dirHandle = handle;
      break;
    }
    const entry = entries[i];
    if (!handle && entry && entry.isDirectory) {
      fallbackDirEntry = entry;
      break;
    }
  }

  if (dirHandle) {
    await openFolderFromHandle(dirHandle);
    saveRecentFolderHandle(dirHandle);
    return;
  }

  if (fallbackDirEntry) {
    try {
      const files = await scanEntryDirectory(fallbackDirEntry);
      setOpenedFolder(makeInputFolder(files));
    } catch (err) {
      console.error('Failed to read dropped folder entry:', err);
      showToast(t('file.readFailedToast', { name: fallbackDirEntry.name }));
    }
    return;
  }

  const fileIdx = droppedFiles.findIndex(f => DROPPABLE_FILE_PATTERN.test(f.name));
  const file = fileIdx >= 0 ? droppedFiles[fileIdx] : null;
  if (!file) {
    if (droppedFiles.length === 0 && items.length === 0) {
      const droppedUrl = extractDroppedUrl(droppedUriList, droppedPlain);
      if (droppedUrl) {
        await loadMarkdownFromPublicUrl(droppedUrl, { pushHistory: true });
        return;
      }
      showToast(t('drop.invalidWithUrlToast'));
      return;
    }
    showToast(t('drop.invalidFileToast'));
    return;
  }
  const matchedHandle = handles.find(h => h && h.kind === 'file' && h.name === file.name) || null;
  loadMarkdownFile(file, matchedHandle);
}

// ウィンドウのどこにファイルやフォルダを落としても開く（FR-FILEIO-004, DD-FILEIO-030）。ドラッグ中だけ、受け付けの表示（#drop-overlay）を重ねる
export function setupFileDrop() {
  const overlay = document.getElementById('drop-overlay');
  let depth = 0;
  const hasDroppable = (event: DragEvent) => {
    const types = Array.from((event.dataTransfer && event.dataTransfer.types) || []);
    return types.includes('Files') || types.includes('text/uri-list');
  };
  const setShown = (shown: boolean) => {
    overlay.classList.toggle('is-shown', shown);
    overlay.setAttribute('aria-hidden', String(!shown));
  };

  window.addEventListener('dragenter', event => {
    if (!hasDroppable(event)) return;
    event.preventDefault();
    depth += 1;
    setShown(true);
  });
  window.addEventListener('dragover', event => {
    if (!hasDroppable(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', event => {
    if (!hasDroppable(event)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) setShown(false);
  });
  window.addEventListener('drop', async event => {
    if (!hasDroppable(event)) return;
    event.preventDefault();
    depth = 0;
    setShown(false);
    if (event.dataTransfer) await handleDroppedDataTransfer(event.dataTransfer);
  });
}

/* ==========================================================================
   フォルダを開く（FR-FILEIO-002、FR-FILEIO-009、FR-FILEIO-010, DD-FILEIO-040〜045、DD-FILEIO-050、DD-FILEIO-018、DD-FILEIO-019）
   ========================================================================== */
