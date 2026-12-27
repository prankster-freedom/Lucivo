// @ts-nocheck
// アプリケーションのエントリーポイント（イベント結線・起動初期化・グローバル公開）
import { escapeHtml } from './utils/escape';
import { downloadBlob } from './utils/download';
import { showToast } from './ui/toast';
import { assetUrl } from './ui/asset-url';
import { initI18n, applyStaticI18n, onLangChange, t, getSampleBaseFileName } from './i18n';
import { applyUpdateCheckState, setupUpdateCheck } from './ui/update-check';
import { registerEscapeHandler, registerShortcutAction, renderShortcutModalList, setupGlobalKeymap } from './ui/keymap';
import { setupDiagramPanZoom, findScrollParent } from './diagram/pan-zoom';
import { scalePickerHtml, setScaleMode, bindScaleMenus, type ScaleAction } from './diagram/scale-mode';
import {
  isModalOpen,
  setModalOpen,
  VISUAL_STYLE_KEYS,
  COLOR_TONES,
  getEffectiveVisualPalette,
  EMPTY_GUIDE_HTML,
  EXPORT_URLS,
  state,
  svgCache,
  fitCache,
  mathCache,
  runtime
} from './ui/state';
import {
  syncCssTokens,
  setupMermaid
} from './diagram/mermaid-config';
import {
  setupMarkedMath,
  setupMarkedHeadings
} from './markdown/math-and-headings';
import { setupMarkedBlocks } from './markdown/block-renderers';
import {
  ensureSlabVisibilityTracking,
  updateAllSlabSplits
} from './diagram/svg-postprocess';
import { isPageBoxActive, requestPageFit } from './ui/page-fit';
import { setupVisualStageInteractions } from './ui/slab-export';
import { enterStageShow } from './ui/stage-host';
import { setupSplitTermLinks } from './ui/split-term-links';
import { setupLocalImages, setJxlFallbackDecoder } from './markdown/local-images';
import { loadLibrary } from './ui/library-loader';
import { setupMarkedFootnotes } from './markdown/footnotes';
import { setupMarkedEmoji } from './markdown/emoji';
import {
  closeFileMenu,
  loadBundledSample,
  setupFormatter,
  resetToEmptyGuide,
  setFolderListRenderer
} from './ui/document-session';
import {
  setupFileMenu,
  setupFileDrop
} from './ui/file-menu';
import { extractMarkdownUrlFromLocation } from './ui/url-loader';
import { setupFileWatch } from './ui/file-watch';
import {
  SAMPLES_DIR,
  folderImageUrls,
  folderDirOf,
  resolveFolderPath,
  getFolderImageUrl
} from './ui/folder-store';
import {
  renderFolderList,
  updateRecentFolderMenu,
  setupDocumentLinks,
  setupFolder,
  loadMarkdownFromUrlParam
} from './ui/folder-browser';
import {
  setupFrontMatterToggle,
  setupAnimationToggle,
  setupAmbientEffectsToggle,
  setupAnalyticsOptOutToggle,
  setupStyleCacheSettings,
  setupAboutModal
} from './ui/display-settings';
import { takePresentFromUrl, startPendingPresent } from './ui/present-modes';
import { setupMuseumLightSetting } from './ui/museum-light-setting';
import { hasBundledSamples, sampleFileNameFromRawUrl } from './ui/sample-source';
import {
  PREVIEW_SCROLL_MARGIN,
  scrollBehavior,
  previewScrollTopOf,
  closeShortcutModal,
  toggleShortcutModal,
  scheduleFollow,
  followPreviewClick,
  handleEditorBeforeInput,
  handleEditorInputCaret,
  scrollSection
} from './ui/editor-follow';
import { setupEditorHighlight } from './ui/editor-highlight';
import { setupEditorColorPicker } from './ui/editor-color-picker';
import {
  renderToneSampleHtml,
  syncToneUi,
  setToneMenuOpen,
  selectTone,
  buildLayoutMenuItems,
  syncLayoutUi,
  setLayoutMenuOpen,
  syncStyleUi,
  syncStyleBarOverflow,
  setStyleMenuOpen,
  selectVisualLayout,
  buildScaleMenuItems,
  buildViewMenuItems,
  setViewMenuOpen,
  selectFromViewMenu,
  syncViewMenuUi,
  setScaleMenuOpen,
  selectPageScale,
  syncScaleUi,
  loadPageScale,
  toggleAppearance,
  setStageMode,
  selectInfographicStyle,
  setupViewModeControls,
  syncUrlFromState,
  applyInitialDisplayStateFromUrl
} from './ui/view-controls';
import { renderApp } from './ui/render-pipeline';
import { setupVscodeBridge } from './ui/vscode-bridge';
import { setupDiffUi, closeDiffView, refreshDiffLang, openMarkdownDiff } from './ui/diff-host';

export { PREVIEW_SCROLL_MARGIN, scrollBehavior, previewScrollTopOf };

function setupKeyboardShortcuts() {
  document.getElementById('shortcut-close-btn')?.addEventListener('click', closeShortcutModal);

  registerEscapeHandler('modals', 70, () => {
    if (isModalOpen('about-modal')) {
      setModalOpen('about-modal', false);
      return true;
    }
    if (isModalOpen('settings-modal')) {
      setModalOpen('settings-modal', false);
      return true;
    }
    if (isModalOpen('shortcut-modal')) {
      closeShortcutModal();
      return true;
    }
    if (isModalOpen('zoom-modal')) {
      document.getElementById('zoom-close-btn')?.click();
      return true;
    }
    if (isModalOpen('external-conflict-modal')) {
      document.getElementById('btn-close-external-conflict')?.click();
      return true;
    }
    return false;
  });

  // ] / [ はキーボードの左右の並び（右が次、左が前）で章を移る（FR-STAGE-008, DD-WORKSPACE-091）
  ['j', 'J', ']'].forEach(k => registerShortcutAction(k, () => scrollSection(1)));
  ['k', 'K', '['].forEach(k => registerShortcutAction(k, () => scrollSection(-1)));
  ['m', 'M'].forEach(k => registerShortcutAction(k, () => setStageMode(!state.isVisualMode)));
  ['1', '2', '3', '4', '5', '6', '7'].forEach((k, idx) => {
    registerShortcutAction(k, () => {
      const targetStyle = VISUAL_STYLE_KEYS[idx];
      if (targetStyle) selectInfographicStyle(targetStyle);
    });
  });
  ['p', 'P'].forEach(k => registerShortcutAction(k, () => document.getElementById('btn-stage-show')?.click()));
  registerShortcutAction('?', () => toggleShortcutModal());

  setupGlobalKeymap();
}

function setupEventListeners() {
  const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement;
  editor.addEventListener('beforeinput', (e: InputEvent) => {
    handleEditorBeforeInput(editor, e);
  });
  editor.addEventListener('input', (e: Event) => {
    handleEditorInputCaret(editor, e as InputEvent);
    clearTimeout(runtime.renderDebounceTimer);
    const debounceMs = Math.min(250, Math.max(120, Math.round(runtime.lastRenderMs * 4)));
    runtime.renderDebounceTimer = setTimeout(() => {
      runtime.isInputRender = true;
      renderApp();
    }, debounceMs);
    scheduleFollow();
  });
  editor.addEventListener('click', scheduleFollow);
  editor.addEventListener('keyup', scheduleFollow);
  document.getElementById('preview-scroll')?.addEventListener('click', followPreviewClick);

  setupEditorHighlight();
  setupEditorColorPicker();
  setupViewModeControls();

  let resizeRafId = 0;
  window.addEventListener('resize', () => {
    if (!state.isVisualMode || resizeRafId) return;
    if (document.documentElement.classList.contains('is-stage-show') || isPageBoxActive()) return;
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = 0;
      if (state.isVisualMode && !document.documentElement.classList.contains('is-stage-show') && !isPageBoxActive()) {
        updateAllSlabSplits(document.getElementById('visual-stage-container'));
      }
    });
  });

  const btnFast = document.getElementById('btn-mode-fast');
  const btnVisual = document.getElementById('btn-visual-mode');
  if (btnFast) btnFast.onclick = () => setStageMode(false);
  if (btnVisual) btnVisual.onclick = () => setStageMode(!state.isVisualMode);

  document.getElementById('btn-stage-show').onclick = () => {
    void enterStageShow();
  };

  document.querySelectorAll('.info-style-btn').forEach((btn: any) => {
    btn.onclick = () => selectInfographicStyle(btn.getAttribute('data-info-style'));
  });
  const mobileStyleBtn = document.getElementById('btn-mobile-style');
  const mobileStyleMenu = document.getElementById('mobile-style-menu');
  if (mobileStyleMenu) {
    mobileStyleMenu.querySelectorAll('[data-mobile-style]').forEach((item: any) => {
      item.onclick = () => {
        const style = item.getAttribute('data-mobile-style');
        setStyleMenuOpen(false);
        if (style) selectInfographicStyle(style);
      };
    });
  }
  if (mobileStyleBtn && mobileStyleMenu) {
    mobileStyleBtn.onclick = e => {
      e.stopPropagation();
      setStyleMenuOpen(mobileStyleMenu.classList.contains('hidden'));
    };
    document.addEventListener('click', e => {
      if (!mobileStyleMenu.classList.contains('hidden') && !mobileStyleMenu.contains(e.target as Node) && !mobileStyleBtn.contains(e.target as Node)) {
        setStyleMenuOpen(false);
      }
    });
    registerEscapeHandler('mobile-style-menu', 91, () => {
      if (mobileStyleMenu.classList.contains('hidden')) return false;
      setStyleMenuOpen(false);
      mobileStyleBtn.focus();
      return true;
    });
  }
  syncStyleUi();
  const styleBarEl = document.getElementById('style-bar');
  if (styleBarEl && typeof ResizeObserver !== 'undefined') {
    const styleBarRo = new ResizeObserver(() => syncStyleBarOverflow());
    styleBarRo.observe(styleBarEl);
  }
  window.addEventListener('resize', () => syncStyleBarOverflow(), { passive: true });

  const toneBtn = document.getElementById('btn-tone-menu');
  const toneMenu = document.getElementById('tone-menu');
  if (toneMenu) {
    toneMenu.innerHTML = COLOR_TONES.map(t => {
      return `<button type="button" role="menuitemradio" aria-checked="false" data-tone-id="${t.id}" class="tone-menu-item">`
        + `<span class="tone-swatches" aria-hidden="true">${renderToneSampleHtml(t.id, false)}</span>`
        + `<span class="tone-menu-label">${escapeHtml(t.label)}</span>`
        + `</button>`;
    }).join('');
    toneMenu.querySelectorAll('.tone-menu-item').forEach((item: any) => {
      item.onclick = () => selectTone(item.getAttribute('data-tone-id'));
    });
  }
  if (toneBtn && toneMenu) {
    toneBtn.onclick = e => {
      e.stopPropagation();
      const willOpen = toneMenu.classList.contains('hidden');
      if (willOpen) setLayoutMenuOpen(false);
      setToneMenuOpen(willOpen);
    };
    document.addEventListener('click', e => {
      if (!toneMenu.classList.contains('hidden') && !toneMenu.contains(e.target as Node) && !toneBtn.contains(e.target as Node)) {
        setToneMenuOpen(false);
      }
    });
    registerEscapeHandler('tone-menu', 90, () => {
      if (toneMenu.classList.contains('hidden')) return false;
      setToneMenuOpen(false);
      toneBtn.focus();
      return true;
    });
  }
  syncToneUi();

  const layoutBtn = document.getElementById('btn-layout-menu');
  const layoutMenu = document.getElementById('layout-menu');
  if (layoutMenu) {
    layoutMenu.innerHTML = buildLayoutMenuItems();
    layoutMenu.querySelectorAll('.tone-menu-item').forEach((item: any) => {
      item.onclick = () => selectVisualLayout(item.getAttribute('data-layout-id'));
    });
  }
  if (layoutBtn && layoutMenu) {
    layoutBtn.onclick = e => {
      e.stopPropagation();
      const willOpen = layoutMenu.classList.contains('hidden');
      setLayoutMenuOpen(willOpen);
    };
    document.addEventListener('click', e => {
      if (!layoutMenu.classList.contains('hidden') && !layoutMenu.contains(e.target as Node) && !layoutBtn.contains(e.target as Node)) {
        setLayoutMenuOpen(false);
      }
    });
    registerEscapeHandler('layout-menu', 89, () => {
      if (layoutMenu.classList.contains('hidden')) return false;
      setLayoutMenuOpen(false);
      layoutBtn.focus();
      return true;
    });
  }
  syncLayoutUi();

  // ページ区切り 4 用途の表示倍率（FR-VISUAL-018, DD-VISUAL-113, #500）。保存した倍率を読んでから、ボタンとメニューを組む
  loadPageScale();
  const scaleBtn = document.getElementById('btn-scale-menu');
  const scaleMenu = document.getElementById('scale-menu');
  if (scaleBtn && scaleMenu) {
    scaleMenu.innerHTML = buildScaleMenuItems();
    scaleMenu.querySelectorAll('.tone-menu-item').forEach((item: any) => {
      item.onclick = () => selectPageScale(item.getAttribute('data-scale-id'));
    });
    scaleBtn.onclick = e => {
      e.stopPropagation();
      setScaleMenuOpen(scaleMenu.classList.contains('hidden'));
    };
    document.addEventListener('click', e => {
      if (!scaleMenu.classList.contains('hidden') && !scaleMenu.contains(e.target as Node) && !scaleBtn.contains(e.target as Node)) {
        setScaleMenuOpen(false);
      }
    });
    registerEscapeHandler('scale-menu', 87, () => {
      if (scaleMenu.classList.contains('hidden')) return false;
      setScaleMenuOpen(false);
      scaleBtn.focus();
      return true;
    });
  }
  // 幅が狭いときの、誌面・比率・倍率をまとめたメニュー（FR-VISUAL-018, #502）
  const viewBtn = document.getElementById('btn-view-menu');
  const viewMenu = document.getElementById('view-menu');
  if (viewBtn && viewMenu) {
    viewMenu.innerHTML = buildViewMenuItems();
    viewMenu.querySelectorAll('.tone-menu-item').forEach((item: any) => {
      item.onclick = () => selectFromViewMenu(item.getAttribute('data-view-kind'), item.getAttribute('data-view-id'));
    });
    viewBtn.onclick = e => {
      e.stopPropagation();
      setViewMenuOpen(viewMenu.classList.contains('hidden'));
    };
    document.addEventListener('click', e => {
      if (!viewMenu.classList.contains('hidden') && !viewMenu.contains(e.target as Node) && !viewBtn.contains(e.target as Node)) {
        setViewMenuOpen(false);
      }
    });
    registerEscapeHandler('view-menu', 86, () => {
      if (viewMenu.classList.contains('hidden')) return false;
      setViewMenuOpen(false);
      viewBtn.focus();
      return true;
    });
  }
  syncScaleUi();
  syncViewMenuUi();

  const btnTheme = document.getElementById('btn-theme-toggle');
  btnTheme.onclick = () => toggleAppearance();

  document.getElementById('btn-open-settings').onclick = () => setModalOpen('settings-modal', true);
  document.getElementById('btn-close-settings').onclick = () => setModalOpen('settings-modal', false);
  // Expand の画面の倍率の部品（DD-MERMAID-064）。部品は図のカードと同じ HTML を入れる
  bindScaleMenus();
  const zoomPicker = document.getElementById('zoom-scale-picker');
  if (zoomPicker) {
    zoomPicker.innerHTML = scalePickerHtml('');
    zoomPicker.addEventListener('click', event => {
      const btn = (event.target as Element).closest('.scale-btn');
      if (!btn) return;
      setScaleMode(document.getElementById('zoom-canvas'), zoomPicker, btn.getAttribute('data-action') as ScaleAction);
    });
  }
  document.getElementById('zoom-close-btn').onclick = () => {
    setModalOpen('zoom-modal', false);
    document.getElementById('zoom-canvas').innerHTML = '';
  };

  const exportHtmlBtn = document.getElementById('btn-export-html');
  if (exportHtmlBtn) exportHtmlBtn.onclick = () => {
    // 言語別のページ（/ja/・/en/）では参照が ../ から始まるため、このページから見たパスで引く（ARC-DELIVERY-009）
    const fullHtml = Object.entries(EXPORT_URLS).reduce(
      (html, [local, url]) => html.split(assetUrl(local)).join(url),
      document.documentElement.outerHTML
    );
    downloadBlob(fullHtml, 'lucivo-architecture-export.html', 'text/html');
    showToast(t('export.htmlToast'));
  };

  document.getElementById('btn-test-cache').onclick = () => {
    const t0 = performance.now();
    renderApp();
    showToast(t('test.cacheToast', { ms: (performance.now() - t0).toFixed(1) }));
  };

  document.getElementById('btn-test-err').onclick = () => {
    editor.value += '\n\n```mermaid\nflowchart TD\nBROKEN_NODE -->\n```\n';
    renderApp();
  };
}

runtime.renderApp = renderApp;
runtime.syncUrlFromState = syncUrlFromState;

window.addEventListener('DOMContentLoaded', () => {
  const pendingPresent = takePresentFromUrl();
  initI18n();
  setupEventListeners();
  applyInitialDisplayStateFromUrl();
  applyStaticI18n();
  runtime.urlSyncReady = true;
  setupVisualStageInteractions();
  setupSplitTermLinks();
  setupKeyboardShortcuts();
  setFolderListRenderer(renderFolderList);
  setupFileMenu();
  setupFileDrop();
  setupFileWatch();
  setupFolder();
  setupUpdateCheck();
  setupDiagramPanZoom();
  ensureSlabVisibilityTracking(document.getElementById('visual-stage-container'));
  setupLocalImages({
    samplesDir: SAMPLES_DIR,
    getOpenedFolder: () => runtime.openedFolder,
    getCurrentFolderPath: () => runtime.currentFolderPath,
    getCurrentSampleFile: () => runtime.currentSampleFile,
    getCurrentRemoteFetchUrl: () => runtime.currentRemoteFetchUrl,
    hasRawHtmlBlocks: () => runtime.rawHtmlBlocks,
    getCachedImageUrl: (folderPath) => {
      const cached = folderImageUrls.get(folderPath);
      return typeof cached === 'string' ? cached : null;
    },
    getFolderImageUrl: (folder, folderPath) => getFolderImageUrl(folder as any, folderPath),
    folderDirOf,
    resolveFolderPath,
    onImageDecoded: (img) => {
      if (isPageBoxActive()) requestPageFit(img);
    }
  });
  if (__LUCIVO_CHANNEL__ === 'web') {
    const remoteJxlCache = new Map<string, Promise<string | null>>();
    setJxlFallbackDecoder(async ({ src, folderSrc }) => {
      const loaded = await loadLibrary('jxlDecoder');
      if (!loaded || !window.LucivoJxlDecoder) return null;

      if (folderSrc) {
        const folder = runtime.openedFolder;
        if (!folder || typeof folder.getFile !== 'function') return null;
        const file = await folder.getFile(folderSrc);
        if (!file || typeof file.arrayBuffer !== 'function') return null;
        const bytes = await file.arrayBuffer();
        const decodedUrl = await window.LucivoJxlDecoder.decodeJxlBytesToBlobUrl(bytes);
        if (!decodedUrl) return null;
        if (folder !== runtime.openedFolder) {
          URL.revokeObjectURL(decodedUrl);
          return null;
        }
        const prev = folderImageUrls.get(folderSrc);
        if (typeof prev === 'string' && prev !== decodedUrl) {
          URL.revokeObjectURL(prev);
        }
        folderImageUrls.set(folderSrc, decodedUrl);
        return decodedUrl;
      }

      if (!src) return null;
      if (!remoteJxlCache.has(src)) {
        remoteJxlCache.set(src, (async () => {
          const res = await fetch(src);
          if (!res.ok) return null;
          const bytes = await res.arrayBuffer();
          return window.LucivoJxlDecoder!.decodeJxlBytesToBlobUrl(bytes);
        })().catch(() => null));
      }
      return remoteJxlCache.get(src) ?? null;
    });
  }
  setupFrontMatterToggle();
  setupAnimationToggle();
  setupAmbientEffectsToggle();
  setupAnalyticsOptOutToggle();
  setupStyleCacheSettings();
  setupAboutModal();
  setupMuseumLightSetting();
  setupFormatter();
  setupDiffUi();
  setupDocumentLinks();
  syncCssTokens();
  setupMarkedMath();
  setupMarkedHeadings();
  setupMarkedBlocks();
  setupMarkedFootnotes();
  setupMarkedEmoji();
  setupMermaid();
  syncStyleUi();
  syncToneUi();
  syncLayoutUi();
  onLangChange(() => {
    applyStaticI18n();
    renderShortcutModalList();
    syncStyleUi();
    syncToneUi();
    syncLayoutUi();
    const zoomPicker = document.getElementById('zoom-scale-picker');
    if (zoomPicker) zoomPicker.innerHTML = scalePickerHtml('');
    applyUpdateCheckState();
    updateRecentFolderMenu();
    renderFolderList();
    refreshDiffLang();
    syncUrlFromState();
    const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement | null;
    const isUnmodified = Boolean(editor && editor.value === runtime.lastLoadedMarkdown);
    const sampleName = runtime.currentSampleFile
      || (hasBundledSamples() ? null : sampleFileNameFromRawUrl(runtime.currentRemoteUrl));
    if (sampleName && isUnmodified) {
      void loadBundledSample(getSampleBaseFileName(sampleName), { silentToast: true });
    } else {
      renderApp();
    }
  });
  renderApp();
  // VS Code 拡張版だけ、文書を VS Code のエディタから受け取る（ARC-DELIVERY-014）。他の配布先ではビルド時に取り除かれる
  if (typeof __LUCIVO_CHANNEL__ !== 'undefined' && __LUCIVO_CHANNEL__ === 'vscode') setupVscodeBridge();
  // present は最初の文書の読み込みで URL から取り除かれるため、先に読み取っておく（FR-STAGE-009）
  void loadMarkdownFromUrlParam().then(() => startPendingPresent(pendingPresent));

  // サンプルカード等から pushState で開いたあと、ブラウザの「戻る」ボタンで起動画面・前文書へ戻れるようにする
  window.addEventListener('popstate', () => {
    runtime.urlSyncReady = false;
    try {
      applyInitialDisplayStateFromUrl();
      const rawUrl = extractMarkdownUrlFromLocation(window.location.search, window.location.hash);
      if (rawUrl) {
        void loadMarkdownFromUrlParam().finally(() => { runtime.urlSyncReady = true; });
      } else {
        closeDiffView();
        resetToEmptyGuide();
        runtime.urlSyncReady = true;
      }
    } catch (_) {
      runtime.urlSyncReady = true;
    }
  });
});

// E2E テストハーネス専用のグローバル検証フック（stage.js 等のプロダクトバンドルからは参照しない。ARC-STAGE-010）
(window as any).state = state;
(window as any).renderApp = renderApp;
(window as any).closeFileMenu = closeFileMenu;
(window as any).openMarkdownDiff = openMarkdownDiff;

Object.defineProperty(window, 'openedFolder', {
  get() { return runtime.openedFolder; },
  set(val) { runtime.openedFolder = val; },
  configurable: true
});

Object.defineProperty(window, 'currentSampleFile', {
  get() { return runtime.currentSampleFile; },
  set(val) { runtime.currentSampleFile = val; },
  configurable: true
});

Object.defineProperty(window, 'lastLoadedMarkdown', {
  get() { return runtime.lastLoadedMarkdown; },
  set(val) { runtime.lastLoadedMarkdown = val; },
  configurable: true
});

Object.defineProperty(window, 'preferFolderInput', {
  get() { return runtime.preferFolderInput; },
  set(val) { runtime.preferFolderInput = val; },
  configurable: true
});

(window as any).findScrollParent = findScrollParent;
(window as any).fitCache = fitCache;
(window as any).mathCache = mathCache;
(window as any).svgCache = svgCache;
(window as any).EMPTY_GUIDE_HTML = EMPTY_GUIDE_HTML;
