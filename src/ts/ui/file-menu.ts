// @ts-nocheck
import { downloadBlob } from '../utils/download';
import { decodeMarkdown, isUtf8Family } from '../utils/text-decode';
import { showToast } from './toast';
import { getLang, setLang, t } from '../i18n';
import { registerEscapeHandler } from './keymap';
import { extractDroppedUrl } from './url-loader';
import { watchFile } from './file-watch';
import { applyUpdateCheckState, checkForUpdate } from './update-check';
import { setupPresentModes } from './present-modes';
import { enterStageShow } from './stage-host';
import { trackFeatureSelect } from './analytics';
import { DROPPABLE_FILE_PATTERN, normalizeVisualLayout, runtime, state } from './state';
import { makeInputFolder, scanEntryDirectory } from './folder-store';
import {
  HEADER_MENUS,
  closeHeaderMenus,
  closeFileMenu,
  confirmDiscardEdits,
  prepareLoadedText,
  applyLoadedMarkdown,
  setEditorReadOnly,
  loadBundledSample
} from './document-session';
import {
  setOpenedFolder,
  openFolder,
  openFolderFromHandle,
  reopenRecentFolder,
  saveRecentFolderHandle,
  loadMarkdownFromPublicUrl
} from './folder-browser';

export { closeFileMenu, loadBundledSample };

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
    trackFeatureSelect('language', next);
    showToast(t('lang.toastSwitched'));
  });
  document.getElementById('menu-more-update')?.addEventListener('click', () => {
    closeHeaderMenus();
    checkForUpdate();
  });
  document.getElementById('menu-more-about')?.addEventListener('click', () => {
    closeHeaderMenus();
    document.getElementById('btn-open-about')?.click();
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
  document.querySelectorAll('[data-submenu-toggle]').forEach((btn: any) => {
    btn.onclick = (event: Event) => {
      event.stopPropagation();
      const targetId = btn.getAttribute('data-submenu-toggle');
      const submenu = targetId ? document.getElementById(targetId) : null;
      if (!submenu) return;
      const willOpen = submenu.classList.contains('hidden');
      submenu.classList.toggle('hidden', !willOpen);
      btn.setAttribute('aria-expanded', String(willOpen));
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
    const presentMode = target.getAttribute('data-empty-present');
    void loadBundledSample(fileName, { pushHistory: true, visualMode }).then(() => {
      if (presentMode === 'stage') void enterStageShow();
    });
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
      trackFeatureSelect('language', next);
      showToast(t('lang.toastSwitched'));
    };
  });
  document.getElementById('menu-print').onclick = async () => {
    closeHeaderMenus();
    trackFeatureSelect('print', state.isVisualMode ? normalizeVisualLayout(state.visualLayout) : 'fast');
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
    trackFeatureSelect('editor_lock', 'edit');
    document.getElementById('markdown-editor').focus();
  };
  document.getElementById('btn-edit-lock').onclick = () => {
    setEditorReadOnly(true);
    trackFeatureSelect('editor_lock', 'readonly');
  };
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
