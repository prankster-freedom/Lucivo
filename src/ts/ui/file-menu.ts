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
import {
  DROPPABLE_FILE_PATTERN,
  loadLibrary,
  normalizeVisualLayout,
  runtime,
  setModalOpen,
  state
} from './state';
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
  closeFolder,
  openFolder,
  openFolderFromHandle,
  reopenRecentFolder,
  saveRecentFolderHandle,
  loadMarkdownFromPublicUrl,
  syncPdf2MdSaveMenuVisibility
} from './folder-browser';
import { openCompareModal, openLocalFilesDiff } from './diff-host';

export { closeFileMenu, loadBundledSample };

const PDF_FILE_PATTERN = /\.pdf$/i;
const PDF2MD_FORMAT_STORAGE_KEY = 'lucivo.pdf2mdFormat';

function isWebPdf2MdEnabled(): boolean {
  return typeof __LUCIVO_PDF2MD__ !== 'undefined' && Boolean(__LUCIVO_PDF2MD__);
}

function getSelectedPdf2MdFormat(): 'webp' | 'jxl' {
  try {
    const saved = localStorage.getItem(PDF2MD_FORMAT_STORAGE_KEY);
    if (saved === 'jxl' || saved === 'webp') return saved;
  } catch (_) {
    // storage 非対応環境では既定値を使用
  }
  return 'jxl';
}

function setSelectedPdf2MdFormat(format: 'webp' | 'jxl', notifyToast = false): void {
  try {
    localStorage.setItem(PDF2MD_FORMAT_STORAGE_KEY, format);
  } catch (_) {
    // ignore
  }
  document.querySelectorAll<HTMLButtonElement>('[data-pdf2md-format]').forEach(btn => {
    const isMatch = btn.getAttribute('data-pdf2md-format') === format;
    btn.classList.toggle('is-active', isMatch);
    btn.setAttribute('aria-pressed', String(isMatch));
  });
  if (notifyToast) {
    showToast(t('pdf2md.formatSwitchedToast', { format: format === 'jxl' ? 'JPEG XL (.jxl)' : 'WebP (.webp)' }));
  }
}

let activePdfRangeCancel: (() => void) | null = null;

interface PdfRangeDialogResult {
  pageRangeInput: string;
  pages?: number[];
}

function promptPdfPageRange(
  file: File,
  loadPromise: Promise<boolean>
): Promise<PdfRangeDialogResult | null> {
  const modal = document.getElementById('pdf2md-range-modal');
  const fileNameEl = document.getElementById('pdf2md-range-filename');
  const inputEl = document.getElementById('pdf2md-range-input') as HTMLInputElement | null;
  const modeBoxEl = document.getElementById('pdf2md-range-mode-box');
  const modeLabelRadio = document.getElementById('pdf2md-mode-label') as HTMLInputElement | null;
  const modePhysicalRadio = document.getElementById('pdf2md-mode-physical') as HTMLInputElement | null;
  const previewEl = document.getElementById('pdf2md-range-preview');
  const errorEl = document.getElementById('pdf2md-range-error');
  const startBtn = document.getElementById('pdf2md-range-start-btn');
  const cancelBtn = document.getElementById('pdf2md-range-cancel-btn');

  if (!modal || !inputEl || !startBtn || !cancelBtn) {
    return Promise.resolve({ pageRangeInput: '' });
  }

  if (activePdfRangeCancel) {
    activePdfRangeCancel();
  }

  if (fileNameEl) fileNameEl.textContent = file.name;
  inputEl.value = '';
  setSelectedPdf2MdFormat(getSelectedPdf2MdFormat(), false);
  if (modeLabelRadio) modeLabelRadio.checked = true;
  if (modePhysicalRadio) modePhysicalRadio.checked = false;
  modeBoxEl?.classList.add('hidden');
  if (previewEl) {
    previewEl.textContent = '';
    previewEl.classList.add('hidden');
  }
  if (errorEl) {
    errorEl.textContent = '';
    errorEl.classList.add('hidden');
  }
  setModalOpen('pdf2md-range-modal', true);
  setTimeout(() => inputEl.focus(), 0);

  return new Promise<PdfRangeDialogResult | null>(resolve => {
    let settled = false;
    let submitting = false;
    let labelsInfo: { totalPages: number; pageLabels: string[] | null; hasDistinctPageLabels: boolean } | null = null;

    const getSelectedMode = (): 'label' | 'physical' =>
      modePhysicalRadio?.checked ? 'physical' : 'label';

    const updatePreview = (): void => {
      if (!previewEl) return;
      const rawValue = inputEl.value.trim();
      if (!rawValue || !labelsInfo || !labelsInfo.hasDistinctPageLabels || !window.LucivoPdf2Md) {
        previewEl.textContent = '';
        previewEl.classList.add('hidden');
        return;
      }
      const mode = getSelectedMode();
      const parsed =
        mode === 'label' && labelsInfo.pageLabels && typeof window.LucivoPdf2Md.parsePageRangeInputByLabels === 'function'
          ? window.LucivoPdf2Md.parsePageRangeInputByLabels(rawValue, labelsInfo.pageLabels)
          : window.LucivoPdf2Md.parsePageRangeInput(rawValue, labelsInfo.totalPages);
      if (parsed.ok && parsed.pages && parsed.pages.length > 0) {
        const rangeText =
          typeof window.LucivoPdf2Md.formatPhysicalPageSummary === 'function'
            ? window.LucivoPdf2Md.formatPhysicalPageSummary(parsed.pages)
            : `${parsed.pages[0]}-${parsed.pages[parsed.pages.length - 1]}`;
        previewEl.textContent = t('pdf2md.pageRangePreview', {
          range: rangeText,
          count: parsed.pages.length,
          total: labelsInfo.totalPages
        });
        previewEl.classList.remove('hidden');
      } else {
        previewEl.textContent = '';
        previewEl.classList.add('hidden');
      }
    };

    const inspectPromise = loadPromise
      .then(loaded => {
        if (settled || !loaded || !window.LucivoPdf2Md?.inspectPdfFileInWeb) return null;
        return window.LucivoPdf2Md.inspectPdfFileInWeb(file);
      })
      .then(info => {
        if (settled || !info) return info;
        labelsInfo = info;
        if (info.hasDistinctPageLabels) {
          modeBoxEl?.classList.remove('hidden');
          updatePreview();
        }
        return info;
      })
      .catch(() => null);

    const cleanup = (): void => {
      activePdfRangeCancel = null;
      startBtn.removeEventListener('click', onStart);
      cancelBtn.removeEventListener('click', onCancel);
      inputEl.removeEventListener('keydown', onKeyDown);
      inputEl.removeEventListener('input', onInput);
      modeLabelRadio?.removeEventListener('change', onModeChange);
      modePhysicalRadio?.removeEventListener('change', onModeChange);
    };

    const finish = (value: PdfRangeDialogResult | null): void => {
      if (settled) return;
      settled = true;
      cleanup();
      setModalOpen('pdf2md-range-modal', false);
      resolve(value);
    };

    const clearError = (): void => {
      if (errorEl && !errorEl.classList.contains('hidden')) {
        errorEl.textContent = '';
        errorEl.classList.add('hidden');
      }
    };

    const onInput = (): void => {
      clearError();
      updatePreview();
    };

    const onModeChange = (): void => {
      clearError();
      updatePreview();
    };

    const onCancel = (): void => finish(null);

    const onStart = async (): Promise<void> => {
      if (settled || submitting) return;
      const rawValue = inputEl.value.trim();
      if (!rawValue) {
        finish({ pageRangeInput: '' });
        return;
      }
      submitting = true;
      try {
        const loaded = await loadPromise;
        if (settled) return;
        if (!loaded || !window.LucivoPdf2Md) {
          finish({ pageRangeInput: rawValue });
          return;
        }
        if (!labelsInfo) {
          await inspectPromise;
          if (settled) return;
        }
        const useLabelMode =
          Boolean(labelsInfo?.hasDistinctPageLabels && labelsInfo.pageLabels) &&
          getSelectedMode() === 'label';
        const parsed = useLabelMode && typeof window.LucivoPdf2Md.parsePageRangeInputByLabels === 'function'
          ? window.LucivoPdf2Md.parsePageRangeInputByLabels(rawValue, labelsInfo!.pageLabels!)
          : typeof window.LucivoPdf2Md.parsePageRangeInput === 'function'
            ? window.LucivoPdf2Md.parsePageRangeInput(rawValue, labelsInfo?.totalPages)
            : { ok: true, pages: null };
        if (!parsed.ok) {
          const msgKey =
            parsed.error === 'reversed_range'
              ? 'pdf2md.pageRangeReversedToast'
              : parsed.error === 'out_of_range'
                ? 'pdf2md.pageRangeOutOfRangeToast'
                : 'pdf2md.pageRangeInvalidToast';
          if (errorEl) {
            errorEl.textContent = t(msgKey, { name: file.name });
            errorEl.classList.remove('hidden');
          }
          inputEl.focus();
          return;
        }
        finish({ pageRangeInput: rawValue, pages: parsed.pages ?? undefined });
      } finally {
        submitting = false;
      }
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Enter') {
        event.preventDefault();
        void onStart();
      }
    };

    activePdfRangeCancel = onCancel;
    startBtn.addEventListener('click', onStart);
    cancelBtn.addEventListener('click', onCancel);
    inputEl.addEventListener('keydown', onKeyDown);
    inputEl.addEventListener('input', onInput);
    modeLabelRadio?.addEventListener('change', onModeChange);
    modePhysicalRadio?.addEventListener('change', onModeChange);
  });
}

export async function convertAndOpenPdfFile(file: File): Promise<void> {
  if (!isWebPdf2MdEnabled()) return;
  const loadPromise = loadLibrary('pdf2md');
  const rangeResult = await promptPdfPageRange(file, loadPromise);
  if (rangeResult === null) return;
  if (!confirmDiscardEdits(file.name)) return;
  const loaded = await loadPromise;
  if (!loaded || !window.LucivoPdf2Md) {
    showToast(t('pdf2md.loadFailedToast'));
    return;
  }
  const format = getSelectedPdf2MdFormat();
  trackFeatureSelect('pdf2md_convert', format);
  await window.LucivoPdf2Md.convertPdfFileInWeb(file, format, {
    t,
    showToast,
    setModalOpen,
    setOpenedFolder,
    applyLoadedMarkdown,
    getCurrentMarkdown: () => (document.getElementById('markdown-editor') as HTMLTextAreaElement)?.value || '',
    downloadBlob
  }, { pageRangeInput: rangeResult.pageRangeInput, pages: rangeResult.pages });
  syncPdf2MdSaveMenuVisibility();
}

export function saveConvertedPdfZip(): void {
  if (!isWebPdf2MdEnabled() || !window.LucivoPdf2Md) return;
  const ok = window.LucivoPdf2Md.saveVirtualPdfFolderZip(runtime.openedFolder, {
    getCurrentMarkdown: () => (document.getElementById('markdown-editor') as HTMLTextAreaElement)?.value || '',
    downloadBlob,
    showToast,
    t
  });
  if (ok) {
    runtime.lastLoadedMarkdown = (document.getElementById('markdown-editor') as HTMLTextAreaElement)?.value || '';
  }
}

// ファイルのバイト列を読み、文字コードを判定してから開く（FR-FILEIO-005, DD-FILEIO-060, FR-FILEIO-014, DD-FILEIO-090）
export async function loadMarkdownFile(file, fileHandle = null) {
  if (!confirmDiscardEdits(file.name)) return;
  if (runtime.openedFolder && runtime.openedFolder.isPdf2MdVirtual) {
    closeFolder();
  }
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
  document.getElementById('mobile-menu-open-pdf')?.addEventListener('click', () => document.getElementById('menu-open-pdf')?.click());
  document.getElementById('mobile-menu-compare-files')?.addEventListener('click', () => document.getElementById('menu-compare-files')?.click());
  document.getElementById('mobile-menu-save-markdown')?.addEventListener('click', () => document.getElementById('btn-save-markdown')?.click());
  document.getElementById('mobile-menu-save-pdf2md-zip')?.addEventListener('click', () => document.getElementById('btn-save-pdf2md-zip')?.click());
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
  const pdfInput = document.getElementById('pdf-input') as HTMLInputElement | null;

  if (isWebPdf2MdEnabled()) {
    document.getElementById('menu-open-pdf')?.classList.remove('hidden');
    document.getElementById('mobile-menu-open-pdf')?.classList.remove('hidden');
    document.getElementById('pdf2md-format-row')?.classList.remove('hidden');
    const dropNote = document.querySelector('#drop-overlay .drop-overlay-note');
    if (dropNote) {
      dropNote.setAttribute('data-i18n', 'drop.noteWeb');
      dropNote.textContent = t('drop.noteWeb');
    }
    setSelectedPdf2MdFormat(getSelectedPdf2MdFormat(), false);
  }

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
  document.getElementById('menu-open-pdf')?.addEventListener('click', () => {
    closeHeaderMenus();
    if (pdfInput) pdfInput.click();
  });
  document.getElementById('menu-compare-files')?.addEventListener('click', () => {
    closeHeaderMenus();
    openCompareModal();
  });
  document.querySelectorAll<HTMLButtonElement>('[data-pdf2md-format]').forEach(btn => {
    btn.onclick = event => {
      event.stopPropagation();
      const fmt = btn.getAttribute('data-pdf2md-format') === 'jxl' ? 'jxl' : 'webp';
      setSelectedPdf2MdFormat(fmt, true);
    };
  });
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
  document.getElementById('btn-save-pdf2md-zip')?.addEventListener('click', () => {
    closeHeaderMenus();
    saveConvertedPdfZip();
  });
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
  if (pdfInput) {
    pdfInput.onchange = () => {
      const file = pdfInput.files && pdfInput.files[0];
      pdfInput.value = '';
      if (file) void convertAndOpenPdfFile(file);
    };
  }
  document.addEventListener('click', event => {
    if (!HEADER_MENUS.some(([, menuId]) => document.getElementById(menuId)?.contains(event.target as Node))) closeHeaderMenus();
  });
  registerEscapeHandler('header-menus', 80, () => {
    closeHeaderMenus();
    return false;
  });
  registerEscapeHandler('pdf2md-range-modal', 96, () => {
    if (activePdfRangeCancel) {
      activePdfRangeCancel();
      return true;
    }
    return false;
  });
  registerEscapeHandler('pdf2md-modal', 95, () => {
    const modal = document.getElementById('pdf2md-modal');
    if (modal && !modal.classList.contains('hidden')) {
      window.LucivoPdf2Md?.cancelActivePdfConversion?.();
      return true;
    }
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

  const mdFiles = droppedFiles.filter(f => DROPPABLE_FILE_PATTERN.test(f.name));
  if (mdFiles.length === 2) {
    await openLocalFilesDiff(mdFiles[0], mdFiles[1]);
    return;
  }
  const file = mdFiles.length > 0 ? mdFiles[0] : null;
  if (!file) {
    if (isWebPdf2MdEnabled()) {
      const pdfFile = droppedFiles.find(f => PDF_FILE_PATTERN.test(f.name));
      if (pdfFile) {
        await convertAndOpenPdfFile(pdfFile);
        return;
      }
    }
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
