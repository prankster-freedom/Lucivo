// @ts-nocheck
// ビュー制御・モード／スタイル／トーン／レイアウト切替・Split リサイザー・URL 状態同期（FR-WORKSPACE-001, FR-MERMAID-002, FR-WORKSPACE-004, FR-WORKSPACE-002, FR-WORKSPACE-007）
import { contrastRatio, hexToRgba, mixHex, pickContrastInk } from '../utils/color';
import { safePositiveDiv, toPositiveNumber } from '../utils/safe-math';
import { showToast } from './toast';
import { trackFeatureSelect, trackWebEvent } from './analytics';
import { parseDisplayStateParams, syncBrowserUrl } from './url-loader';
import { ensureStyleFont } from './style-fonts';
import { ensureStylePack, isStylePackLoaded, syncActiveStylePackAttr } from './style-packs';
import { assetUrl } from './asset-url';
import { setupMermaid } from '../diagram/mermaid-config';
import { updateAllSlabSplits } from '../diagram/svg-postprocess';
import {
  effectiveLayout,
  isPageBoxActive,
  requestPageFit,
  resumePageFit,
  updatePageMaxWidth,
  normalizePageScale,
  PAGE_SCALE_IDS,
  PAGE_SCALE_KEY,
  type PageScale
} from './page-fit';
import {
  VISUAL_STYLE_KEYS,
  VISUAL_THEMES,
  VISUAL_THEMES_DARK,
  COLOR_TONES,
  VISUAL_LAYOUT_IDS,
  getDefaultAppearance,
  normalizeVisualLayout,
  resolveVisualPalette,
  type VisualLayoutId,
  getToneEntry,
  getToneLabel,
  getLayoutLabel,
  getEffectiveVisualPalette,
  state,
  runtime
} from './state';
import { getLang, getPageLang, setLang, t } from '../i18n';

// モードの切替ボタンの選択状態と、スタイルバーの表示を揃える。
// スタイルバーは Visualモードの配色・装飾にしか効かないため、Visualモードのときだけ表示する（DD-WORKSPACE-070）
export function syncStageModeUi(isVisual: boolean) {
  document.getElementById('btn-mode-fast')?.classList.toggle('is-active', !isVisual);
  document.getElementById('btn-visual-mode')?.classList.toggle('is-active', isVisual);
  document.getElementById('style-bar')?.classList.toggle('is-hidden', !isVisual);
  if (!isVisual) {
    setStyleMenuOpen(false);
    setToneMenuOpen(false);
    setLayoutMenuOpen(false);
    setScaleMenuOpen(false);
    setViewMenuOpen(false);
  } else {
    syncStyleBarOverflow();
  }
}

export function applyToneToVisualStage(visContainer: Element | null) {
  const containerEl = visContainer as HTMLElement | null;
  const wrap = visContainer?.querySelector('.exhibition-wrap') as HTMLElement | null;
  if (!wrap || !containerEl) return;
  const activeLayout = effectiveLayout() ?? normalizeVisualLayout(state.visualLayout);
  wrap.classList.toggle('is-single-page', activeLayout === 'scroll');
  const hasCustomTone = Boolean(state.tone && state.tone !== 'default');
  wrap.classList.toggle('has-custom-tone', hasCustomTone);
  syncActiveStylePackAttr(wrap, state.infographicStyle);
  const palette = getEffectiveVisualPalette(state.infographicStyle, state.appearance);
  // 各アクセント色（c1〜c4）上の文字色を WCAG コントラスト比に基づいて自動設定する（#258, #260）
  palette.slice(0, 4).forEach((hex, idx) => {
    wrap.style.setProperty(`--vs-c${idx + 1}-ink`, pickContrastInk(hex));
  });
  if (state.tone && state.tone !== 'default') {
    const entry = getToneEntry(state.tone);
    const isDark = state.appearance === 'dark';
    const mode = isDark ? entry.dark : entry.light;
    containerEl.style.setProperty('--vs-stage-bg', mode.canvasBg);
    wrap.style.setProperty('--vs-c1', mode.c1);
    wrap.style.setProperty('--vs-c2', mode.c2);
    wrap.style.setProperty('--vs-c3', mode.c3);
    wrap.style.setProperty('--vs-c4', mode.c4);
    wrap.style.setProperty('--vs-glow', mode.glow);
    wrap.style.setProperty('--vs-slab-bg', mode.cardBg);
    wrap.style.setProperty(
      '--vs-card-bg',
      isDark ? mixHex(mode.cardBg, mode.canvasBg, 0.35) : mixHex(mode.cardBg, '#FFFFFF', 0.4)
    );
    wrap.style.setProperty('--vs-card-border', hexToRgba(mode.edge, isDark ? 0.42 : 0.24));
    wrap.style.setProperty('--vs-line', mode.edge);
  } else {
    containerEl.style.removeProperty('--vs-stage-bg');
    [
      '--vs-c1', '--vs-c2', '--vs-c3', '--vs-c4', '--vs-glow',
      '--vs-slab-bg', '--vs-card-bg', '--vs-card-border', '--vs-line'
    ].forEach(v => wrap.style.removeProperty(v));
  }
}

function resolveTonePreviewSpec(
  toneId = 'default',
  appearance: string = state.appearance,
  style: string = state.infographicStyle
) {
  if (toneId && toneId !== 'default') {
    const entry = getToneEntry(toneId);
    return appearance === 'dark' ? entry.dark : entry.light;
  }
  const isDark = appearance === 'dark';
  const palette = resolveVisualPalette(style, appearance, 'default');
  const baseTheme = isDark ? VISUAL_THEMES_DARK[style] : VISUAL_THEMES[style];
  return {
    c1: palette[0] || '#2563EB',
    c2: palette[1] || '#0EA5E9',
    c3: palette[2] || '#10B981',
    c4: palette[3] || '#F59E0B',
    canvasBg: baseTheme?.canvasBg || (isDark ? '#0B101B' : '#FFFFFF'),
    cardBg: baseTheme?.clusterBg || (isDark ? '#161F30' : '#F8FAFC'),
    edge: isDark ? '#94A3B8' : '#475569',
    text: isDark ? '#F8FAFC' : '#0F172A',
    glow: palette[1] || palette[0] || '#38BDF8'
  };
}

function pickToneChipInk(bg: string, preferred: string): string {
  if (contrastRatio(bg, preferred) >= 4.5) return preferred;
  return pickContrastInk(bg, '#1E293B', '#F8FAFC');
}

export function renderToneSampleHtml(toneId = 'default', compact = false): string {
  const spec = resolveTonePreviewSpec(toneId);
  const items: Array<[string, string]> = compact
    ? [['A', spec.c1], ['B', spec.c2], ['C', spec.c3], ['D', spec.c4]]
    : [
        ['A', spec.c1],
        ['B', spec.c2],
        ['C', spec.c3],
        ['D', spec.c4],
        ['G', spec.canvasBg],
        ['H', spec.cardBg],
        ['I', spec.glow]
      ];
  const chips = items.map(([label, bg]) => {
    const fg = pickToneChipInk(bg, spec.text);
    return `<span class="tone-swatch-chip" style="background:${bg};color:${fg};border-color:${spec.edge};">${label}</span>`;
  }).join('');
  return `<span class="tone-swatch-strip${compact ? ' is-compact' : ''}" data-appearance="${state.appearance}" style="background:${spec.canvasBg};border-color:${hexToRgba(spec.edge, 0.55)};">${chips}</span>`;
}

export function syncToneUi() {
  const toneLabel = getToneLabel(state.tone);
  const labelEl = document.getElementById('active-tone-name');
  if (labelEl) labelEl.textContent = toneLabel;
  document.getElementById('btn-tone-menu')?.setAttribute('aria-label', `${t('styleBar.toneTitle')}: ${toneLabel}`);
  const swatchEl = document.getElementById('active-tone-swatches');
  if (swatchEl) {
    swatchEl.innerHTML = renderToneSampleHtml(state.tone, true);
  }
  document.querySelectorAll('#tone-menu .tone-menu-item').forEach(btn => {
    const toneId = btn.getAttribute('data-tone-id') || 'default';
    const active = toneId === state.tone;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
    const sw = btn.querySelector('.tone-swatches');
    if (sw) sw.innerHTML = renderToneSampleHtml(toneId, false);
    const lbl = btn.querySelector('.tone-menu-label');
    if (lbl) lbl.textContent = getToneLabel(toneId);
  });
}

export function setToneMenuOpen(open: boolean) {
  const btn = document.getElementById('btn-tone-menu');
  const menu = document.getElementById('tone-menu');
  if (!btn || !menu) return;
  if (open) {
    setStyleMenuOpen(false);
    setLayoutMenuOpen(false);
    setScaleMenuOpen(false);
    setViewMenuOpen(false);
    const rect = btn.getBoundingClientRect();
    const top = Math.round(rect.bottom + 6);
    const menuWidth = Math.min(368, Math.max(240, window.innerWidth - 16));
    menu.style.top = `${top}px`;
    menu.style.left = `${Math.max(8, Math.round(Math.min(rect.left, window.innerWidth - menuWidth - 8)))}px`;
    menu.style.maxHeight = `${Math.max(160, Math.min(440, Math.round(window.innerHeight - top - 16)))}px`;
  }
  menu.classList.toggle('hidden', !open);
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

export function selectTone(toneId: string) {
  const toneEntry = getToneEntry(toneId);
  state.tone = toneEntry.id;
  setToneMenuOpen(false);
  syncToneUi();
  setupMermaid();
  runtime.renderApp();
  syncUrlFromState();
  trackWebEvent('tone_select', {
    tone: toneEntry.id,
    tone_id: toneEntry.analyticsId,
    appearance: state.appearance
  });
  showToast(t('toast.toneApplied', { label: getToneLabel(toneEntry.id) }));
}

// 5 つの誌面用途アイコン（FR-VISUAL-015, DTP-VTPL-150, DD-VISUAL-111）
const LAYOUT_ICONS: Record<VisualLayoutId, string> = {
  slide: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="1.6" y="3.5" width="12.8" height="8" rx="1.2" stroke="currentColor" stroke-width="1.4" fill="currentColor" fill-opacity="0.14"/><path d="M4.2 6.2h5.2M4.2 8.6h7.6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  scroll: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2.8" y="2.2" width="10.4" height="11.6" rx="1.4" stroke="currentColor" stroke-width="1.4" fill="currentColor" fill-opacity="0.14"/><path d="M5.2 5.4h5.6M5.2 8h5.6M5.2 10.6h3.6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
  'a4-portrait-1col': '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="3.8" y="1.6" width="8.4" height="12.8" rx="1.2" stroke="currentColor" stroke-width="1.4" fill="currentColor" fill-opacity="0.14"/><path d="M5.7 4.8h4.6M5.7 7.2h4.6M5.7 9.6h4.6M5.7 12h3" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/></svg>',
  'a4-portrait-2col': '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="3.4" y="1.6" width="9.2" height="12.8" rx="1.2" stroke="currentColor" stroke-width="1.4" fill="currentColor" fill-opacity="0.14"/><path d="M5.1 4.8h2.2M5.1 7.2h2.2M5.1 9.6h2.2M5.1 12h2.2M8.7 4.8h2.2M8.7 7.2h2.2M8.7 9.6h2.2M8.7 12h2.2" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/></svg>',
  'a4-landscape-2col': '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="1.5" y="3.3" width="13" height="8.4" rx="1.2" stroke="currentColor" stroke-width="1.4" fill="currentColor" fill-opacity="0.14"/><path d="M3.6 5.9h3.4M3.6 7.8h3.4M3.6 9.7h3.4M9 5.9h3.4M9 7.8h3.4M9 9.7h3.4" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/></svg>'
};

export function buildLayoutMenuItems(): string {
  return VISUAL_LAYOUT_IDS.map(id =>
    `<button type="button" role="menuitemradio" aria-checked="false" data-layout-id="${id}" class="tone-menu-item">`
    + `${LAYOUT_ICONS[id]}<span class="tone-menu-label">${getLayoutLabel(id)}</span>`
    + `</button>`
  ).join('');
}

export function syncLayoutUi() {
  const cur = normalizeVisualLayout(state.visualLayout);
  const layoutLabel = getLayoutLabel(cur);
  const labelEl = document.getElementById('active-layout-name');
  if (labelEl) labelEl.textContent = layoutLabel;
  const iconEl = document.getElementById('active-layout-icon');
  if (iconEl) iconEl.innerHTML = LAYOUT_ICONS[cur];
  const btn = document.getElementById('btn-layout-menu');
  if (btn) {
    btn.setAttribute('aria-label', `${t('styleBar.layoutTitle')}: ${layoutLabel}`);
    btn.dataset.layout = cur;
  }
  document.querySelectorAll('#layout-menu .tone-menu-item').forEach(item => {
    const layoutId = normalizeVisualLayout(item.getAttribute('data-layout-id'));
    const active = layoutId === cur;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-checked', active ? 'true' : 'false');
    const lbl = item.querySelector('.tone-menu-label');
    if (lbl) lbl.textContent = getLayoutLabel(layoutId);
  });
  syncScaleUi();
}

// ページ区切り 4 用途の表示倍率（FR-VISUAL-018, DD-VISUAL-113, #500）。縦スクロール以外のときだけ出す
const SCALE_ICONS: Record<PageScale, string> = {
  fit: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><rect x="5" y="5.5" width="6" height="5" rx="0.8" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.1"/></svg>',
  width: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.8 3v10M14.2 3v10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M4.4 8h7.2M6 6.2L4.2 8L6 9.8M10 6.2L11.8 8L10 9.8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  height: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 1.8h10M3 14.2h10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M8 4.4v7.2M6.2 6L8 4.2L9.8 6M6.2 10L8 11.8L9.8 10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
const SCALE_NAME_KEYS: Record<PageScale, string> = { fit: 'scale.nameFit', width: 'scale.nameWidth', height: 'scale.nameHeight' };

export function getScaleLabel(id: string): string {
  return t(`scale.${normalizePageScale(id)}`);
}

// 倍率の切り替え: ページ区切り 4 用途のときだけ出す
export function syncScaleUi() {
  syncViewMenuUi();
  const btn = document.getElementById('btn-scale-menu');
  if (!btn) return;
  const isScroll = normalizeVisualLayout(state.visualLayout) === 'scroll';
  btn.classList.toggle('hidden', isScroll);
  const choice = normalizePageScale(state.pageScale);
  const nameEl = document.getElementById('active-scale-name');
  if (nameEl) nameEl.textContent = t(SCALE_NAME_KEYS[choice]);
  const iconEl = document.getElementById('active-scale-icon');
  if (iconEl) iconEl.innerHTML = SCALE_ICONS[choice];
  btn.setAttribute('aria-label', `${t('styleBar.scaleTitle')}: ${getScaleLabel(choice)}`);
  btn.dataset.scale = choice;
  document.querySelectorAll('#scale-menu .tone-menu-item').forEach(item => {
    const id = normalizePageScale(item.getAttribute('data-scale-id'));
    const active = id === choice;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-checked', active ? 'true' : 'false');
    const lbl = item.querySelector('.tone-menu-label');
    if (lbl) lbl.textContent = getScaleLabel(id);
  });
}

export function buildScaleMenuItems(): string {
  return PAGE_SCALE_IDS.map(id =>
    `<button type="button" role="menuitemradio" aria-checked="false" data-scale-id="${id}" class="tone-menu-item">`
    + `${SCALE_ICONS[id]}<span class="tone-menu-label">${getScaleLabel(id)}</span>`
    + `</button>`
  ).join('');
}

export function setScaleMenuOpen(open: boolean) {
  const btn = document.getElementById('btn-scale-menu');
  const menu = document.getElementById('scale-menu');
  if (!btn || !menu) return;
  if (open) {
    setStyleMenuOpen(false);
    setToneMenuOpen(false);
    setLayoutMenuOpen(false);
    setViewMenuOpen(false);
    syncScaleUi();
    const rect = btn.getBoundingClientRect();
    menu.style.top = `${Math.round(rect.bottom + 6)}px`;
    menu.style.left = `${Math.max(8, Math.round(Math.min(rect.left, window.innerWidth - 236)))}px`;
  }
  menu.classList.toggle('hidden', !open);
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

// 選んだ倍率を保存し、ページの表示幅のみ一様拡縮で即時更新する（組み自体は変えない: FR-VISUAL-019）
export function selectPageScale(id: string) {
  const next = normalizePageScale(id);
  state.pageScale = next;
  try {
    if (next === 'fit') localStorage.removeItem(PAGE_SCALE_KEY);
    else localStorage.setItem(PAGE_SCALE_KEY, next);
  } catch {
    // 保存できない環境では、保存を省略する
  }
  setScaleMenuOpen(false);
  syncScaleUi();
  updatePageMaxWidth();
  trackFeatureSelect('page_scale', next);
  showToast(t('toast.scaleApplied', { label: getScaleLabel(next) }));
}

// 起動時に、保存した倍率を読む。未保存・不正な値・保存できない環境は Fit
export function loadPageScale() {
  try {
    state.pageScale = normalizePageScale(localStorage.getItem(PAGE_SCALE_KEY));
  } catch {
    state.pageScale = 'fit';
  }
}

// 幅が狭いとき（640px 未満）の、誌面・表示倍率を 1 つにまとめたメニュー（FR-VISUAL-018, DD-VISUAL-113, #502）。
// スタイルバーに 2 つのボタンが横スクロールなしで収まらないため、幅が狭いときだけ 1 つのボタンにまとめる（出し分けは shell.css）。
const VIEW_MENU_ICON = '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="5.5" cy="4.5" r="1.4" fill="var(--panel-bg)" stroke="currentColor" stroke-width="1.2"/><circle cx="10.5" cy="8" r="1.4" fill="var(--panel-bg)" stroke="currentColor" stroke-width="1.2"/><circle cx="6.5" cy="11.5" r="1.4" fill="var(--panel-bg)" stroke="currentColor" stroke-width="1.2"/></svg>';

function viewMenuItem(kind: 'layout' | 'scale', id: string, icon: string, label: string): string {
  return `<button type="button" role="menuitemradio" aria-checked="false" data-view-kind="${kind}" data-view-id="${id}" class="tone-menu-item">${icon}<span class="tone-menu-label">${label}</span></button>`;
}

export function buildViewMenuItems(): string {
  const heading = (key: string, kind: string) => `<div class="tone-menu-heading" data-view-section="${kind}" data-i18n="${key}">${t(key)}</div>`;
  return [
    heading('view.sectionLayout', 'layout'),
    ...VISUAL_LAYOUT_IDS.map(id => viewMenuItem('layout', id, LAYOUT_ICONS[id], getLayoutLabel(id))),
    heading('view.sectionScale', 'scale'),
    ...PAGE_SCALE_IDS.map(id => viewMenuItem('scale', id, SCALE_ICONS[id], getScaleLabel(id)))
  ].join('');
}

// ボタンとメニューの表示を今の状態に合わせる。縦スクロールでは表示倍率の節を隠す
export function syncViewMenuUi() {
  const btn = document.getElementById('btn-view-menu');
  const menu = document.getElementById('view-menu');
  if (!btn || !menu) return;
  const curLayout = normalizeVisualLayout(state.visualLayout);
  const isScroll = curLayout === 'scroll';
  const iconEl = document.getElementById('active-view-icon');
  if (iconEl && !iconEl.innerHTML) iconEl.innerHTML = VIEW_MENU_ICON;
  const current = [getLayoutLabel(curLayout)];
  if (!isScroll) current.push(getScaleLabel(state.pageScale));
  btn.setAttribute('aria-label', `${t('styleBar.viewTitle')}: ${current.join(' / ')}`);
  menu.querySelectorAll('[data-view-section]').forEach(el => {
    const kind = el.getAttribute('data-view-section');
    el.classList.toggle('hidden', isScroll && kind !== 'layout');
    const label = t(kind === 'layout' ? 'view.sectionLayout' : 'view.sectionScale');
    el.textContent = label;
  });
  menu.querySelectorAll('.tone-menu-item').forEach(item => {
    const kind = item.getAttribute('data-view-kind');
    const id = item.getAttribute('data-view-id') || '';
    const active = kind === 'layout'
      ? id === curLayout
      : id === normalizePageScale(state.pageScale);
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-checked', active ? 'true' : 'false');
    item.classList.toggle('hidden', isScroll && kind !== 'layout');
    const lbl = item.querySelector('.tone-menu-label');
    if (lbl) lbl.textContent = kind === 'layout' ? getLayoutLabel(id) : getScaleLabel(id);
  });
}

export function setViewMenuOpen(open: boolean) {
  const btn = document.getElementById('btn-view-menu');
  const menu = document.getElementById('view-menu');
  if (!btn || !menu) return;
  if (open) {
    setStyleMenuOpen(false);
    setToneMenuOpen(false);
    setLayoutMenuOpen(false);
    setScaleMenuOpen(false);
    syncViewMenuUi();
    const rect = btn.getBoundingClientRect();
    menu.style.top = `${Math.round(rect.bottom + 6)}px`;
    menu.style.left = `${Math.max(8, Math.round(Math.min(rect.left, window.innerWidth - 236)))}px`;
    menu.style.maxHeight = `${Math.max(160, Math.round(window.innerHeight - rect.bottom - 20))}px`;
  }
  menu.classList.toggle('hidden', !open);
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

// 選んだ項目を、それぞれの選択と同じ処理で反映する。メニューは選んだら閉じる
export function selectFromViewMenu(kind: string, id: string) {
  setViewMenuOpen(false);
  if (kind === 'layout') selectVisualLayout(id);
  else if (kind === 'scale') selectPageScale(id);
}

export function setLayoutMenuOpen(open: boolean) {
  const btn = document.getElementById('btn-layout-menu');
  const menu = document.getElementById('layout-menu');
  if (!btn || !menu) return;
  if (open) {
    setStyleMenuOpen(false);
    setToneMenuOpen(false);
    setScaleMenuOpen(false);
    setViewMenuOpen(false);
    syncLayoutUi();
    const rect = btn.getBoundingClientRect();
    menu.style.top = `${Math.round(rect.bottom + 6)}px`;
    menu.style.left = `${Math.max(8, Math.round(Math.min(rect.left, window.innerWidth - 244)))}px`;
  }
  menu.classList.toggle('hidden', !open);
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

// 画面幅に応じてピルボタンを右端から段階的に折りたたみ、収まらないスタイルをドロップダウンメニューへ収容する
export function syncStyleBarOverflow() {
  const bar = document.getElementById('style-bar');
  const stylesGroup = document.getElementById('style-bar-styles');
  const pillContainer = document.getElementById('style-pill-container');
  const triggerBtn = document.getElementById('btn-mobile-style');
  if (!bar || !stylesGroup || !pillContainer || !triggerBtn) return;

  const buttons = Array.from(pillContainer.querySelectorAll('.info-style-btn')) as HTMLElement[];
  if (buttons.length === 0) return;

  // 1024px 未満（lg 未満）はピルコンテナ自体が hidden なので、トリガーボタンに選択中スタイルを表示
  const isDesktop = window.innerWidth >= 1024;
  if (!isDesktop || bar.classList.contains('is-hidden')) {
    pillContainer.classList.remove('!hidden');
    buttons.forEach(b => b.classList.remove('is-style-overflow'));
    triggerBtn.classList.remove('is-overflow-hidden', 'is-active-collapsed');
    updateStyleTriggerLabel(false);
    return;
  }

  // 一旦全ボタンとトリガーを表示して実測する
  pillContainer.classList.remove('!hidden');
  buttons.forEach(b => b.classList.remove('is-style-overflow'));
  triggerBtn.classList.remove('is-overflow-hidden');

  const labelSpan = stylesGroup.querySelector('[data-i18n="styleBar.designStyle"]') as HTMLElement | null;
  const labelW = labelSpan ? labelSpan.offsetWidth + 8 : 0;
  const triggerReserve = Math.max(triggerBtn.offsetWidth, 88) + 12;
  const groupW = stylesGroup.clientWidth;
  if (groupW <= 0) return;

  // 全ボタンがトリガー無しで収まるか確認
  const pillPad = 12;
  const widths = buttons.map(b => b.offsetWidth + 2);
  const totalAll = widths.reduce((sum, w) => sum + w, pillPad);

  if (totalAll + labelW <= groupW) {
    triggerBtn.classList.add('is-overflow-hidden');
    triggerBtn.classList.remove('is-active-collapsed');
    return;
  }

  // 収まらない場合は先頭から収まる分だけ残し、残りを段階的に折りたたむ
  const budget = Math.max(0, groupW - labelW - triggerReserve);
  let used = pillPad;
  let visibleCount = 0;
  let activeCollapsed = false;

  for (let i = 0; i < buttons.length; i++) {
    const btn = buttons[i];
    if (used + widths[i] <= budget) {
      used += widths[i];
      visibleCount++;
    } else {
      btn.classList.add('is-style-overflow');
      if (btn.getAttribute('data-info-style') === state.infographicStyle) {
        activeCollapsed = true;
      }
    }
  }

  // 1つも入らない場合はピルコンテナを空にせずトリガーに集約する
  pillContainer.classList.toggle('!hidden', visibleCount === 0);
  triggerBtn.classList.toggle('is-active-collapsed', activeCollapsed);
  updateStyleTriggerLabel(visibleCount > 0 && !activeCollapsed);
}

function updateStyleTriggerLabel(showMoreLabel: boolean) {
  const style = state.infographicStyle;
  const activeBtn = document.querySelector(`.info-style-btn[data-info-style="${style}"]`);
  const iconWrap = document.getElementById('mobile-style-icon');
  const nameEl = document.getElementById('mobile-style-name');
  const label = t(`style.${style}`);

  if (showMoreLabel) {
    if (iconWrap) iconWrap.innerHTML = '';
    if (nameEl) {
      nameEl.setAttribute('data-i18n', 'styleBar.moreStyles');
      nameEl.textContent = t('styleBar.moreStyles');
    }
  } else {
    const srcSvg = activeBtn?.querySelector('svg');
    if (iconWrap && srcSvg) iconWrap.innerHTML = srcSvg.outerHTML;
    if (nameEl) {
      nameEl.setAttribute('data-i18n', `style.${style}`);
      nameEl.textContent = label;
    }
  }
  document.getElementById('btn-mobile-style')?.setAttribute('aria-label', `${t('styleBar.styleTitle')}: ${label}`);
}

export function syncStyleUi() {
  const style = state.infographicStyle;
  document.querySelectorAll('.info-style-btn').forEach(b => {
    b.classList.toggle('is-active', b.getAttribute('data-info-style') === style);
  });
  document.querySelectorAll('#mobile-style-menu [data-mobile-style]').forEach(btn => {
    const active = btn.getAttribute('data-mobile-style') === style;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
  });
  updateStyleTriggerLabel(false);
  syncStyleBarOverflow();
}

export function setStyleMenuOpen(open: boolean) {
  const btn = document.getElementById('btn-mobile-style');
  const menu = document.getElementById('mobile-style-menu');
  if (!btn || !menu) return;
  if (open) {
    setToneMenuOpen(false);
    setLayoutMenuOpen(false);
    setScaleMenuOpen(false);
    setViewMenuOpen(false);
    const rect = btn.getBoundingClientRect();
    const top = Math.round(rect.bottom + 6);
    menu.style.top = `${top}px`;
    menu.style.left = `${Math.max(8, Math.round(Math.min(rect.left, window.innerWidth - 236)))}px`;
    menu.style.maxHeight = `${Math.max(180, Math.min(460, Math.round(window.innerHeight - top - 16)))}px`;
  }
  menu.classList.toggle('hidden', !open);
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

export function selectVisualLayout(layoutId: string) {
  const next = normalizeVisualLayout(layoutId);
  state.visualLayout = next;
  setLayoutMenuOpen(false);
  syncLayoutUi();
  applyToneToVisualStage(document.getElementById('visual-stage-container'));
  requestPageFit('all');
  syncUrlFromState();
  trackFeatureSelect('visual_layout', next);
  showToast(t('toast.layoutApplied', { label: getLayoutLabel(next) }));
}

function syncAppearanceUi() {
  document.body.setAttribute('data-appearance', state.appearance);
  const appFavicon = document.getElementById('app-favicon');
  if (appFavicon) {
    appFavicon.setAttribute('href', assetUrl(state.appearance === 'dark' ? 'assets/logos/dark/favicon.svg' : 'assets/logos/light/favicon.svg'));
  }
  document.getElementById('icon-sun')?.classList.toggle('hidden', state.appearance === 'dark');
  document.getElementById('icon-moon')?.classList.toggle('hidden', state.appearance !== 'dark');
  syncToneUi();
  setupMermaid();
}

function applyViewModePanes(mode: string) {
  state.viewMode = mode;
  document.querySelectorAll('.view-mode-btn').forEach(b => {
    b.classList.toggle('is-active', b.getAttribute('data-view-mode') === mode);
  });
  const mobileLabel = document.getElementById('mobile-view-label');
  if (mobileLabel) {
    mobileLabel.textContent = mode === 'canvas' ? 'Canvas' : mode === 'editor' ? 'Code' : 'Split';
  }

  const paneEditor = document.getElementById('pane-editor');
  const panePreview = document.getElementById('pane-preview');
  const resizer = document.getElementById('split-resizer');
  if (!paneEditor || !panePreview) return;

  if (mode === 'split') {
    paneEditor.classList.remove('hidden');
    panePreview.classList.remove('hidden');
    resizer?.classList.remove('hidden');
    paneEditor.className = 'is-split w-full lg:w-[40%] h-[42%] lg:h-full flex flex-col border-b lg:border-b-0 lg:border-r shrink-0 z-10';
  } else if (mode === 'canvas') {
    paneEditor.classList.add('hidden');
    panePreview.classList.remove('hidden');
    resizer?.classList.add('hidden');
  } else if (mode === 'editor') {
    paneEditor.classList.remove('hidden');
    panePreview.classList.add('hidden');
    resizer?.classList.add('hidden');
    paneEditor.className = 'w-full h-full flex flex-col shrink-0 z-10';
  }
}

// ステージ発表や発表モードの開始・終了時に、isVisualMode / viewMode / appearance / visualLayout を先にまとめて更新し、
// renderApp() の二重実行や中間レイアウトでの無駄な全章組版を防ぐ
export function applyBatchDisplayState(target: {
  isVisualMode?: boolean;
  viewMode?: string;
  appearance?: 'light' | 'dark';
  visualLayout?: string;
  skipUrlSync?: boolean;
}) {
  const nextIsVisual = target.isVisualMode !== undefined ? Boolean(target.isVisualMode) : Boolean(state.isVisualMode);
  const nextViewMode = target.viewMode !== undefined ? target.viewMode : state.viewMode;
  const nextAppearance = target.appearance !== undefined ? target.appearance : state.appearance;
  const nextLayout = target.visualLayout !== undefined ? normalizeVisualLayout(target.visualLayout) : normalizeVisualLayout(state.visualLayout);

  const modeChanged = Boolean(state.isVisualMode) !== nextIsVisual;
  const viewChanged = state.viewMode !== nextViewMode;
  const appearanceChanged = state.appearance !== nextAppearance;
  const layoutChanged = normalizeVisualLayout(state.visualLayout) !== nextLayout;

  if (layoutChanged) {
    state.visualLayout = nextLayout;
    syncLayoutUi();
  }
  if (modeChanged) {
    state.isVisualMode = nextIsVisual;
    syncStageModeUi(nextIsVisual);
  }
  if (state.isVisualMode) {
    void ensureStyleFont(state.infographicStyle);
    if (modeChanged || !isStylePackLoaded(state.infographicStyle)) {
      ensureStylePackWithReflow(state.infographicStyle);
    }
  }
  if (viewChanged) {
    applyViewModePanes(nextViewMode);
  }
  if (appearanceChanged) {
    state.appearance = nextAppearance;
    syncAppearanceUi();
  }

  if (modeChanged || appearanceChanged) {
    runtime.renderApp();
  } else if (state.isVisualMode) {
    const visContainer = document.getElementById('visual-stage-container');
    const isStageShow = document.documentElement.classList.contains('is-stage-show');
    const effectiveChanged = (isStageShow && state.visualLayout === 'scroll') || (!isStageShow && document.documentElement.dataset.visualLayout !== normalizeVisualLayout(state.visualLayout));
    if (layoutChanged || effectiveChanged) {
      applyToneToVisualStage(visContainer);
      requestPageFit('all');
    } else if (viewChanged && state.viewMode !== 'editor') {
      if (!isPageBoxActive() && !isStageShow) {
        updateAllSlabSplits(visContainer);
      }
      resumePageFit();
    }
  }

  if (!target.skipUrlSync) {
    syncUrlFromState();
  }
}

function ensureStylePackWithReflow(style: string) {
  const alreadyLoaded = isStylePackLoaded(style);
  void ensureStylePack(style).then(ok => {
    if (!ok || alreadyLoaded) return;
    if (state.isVisualMode && state.infographicStyle === style) {
      if (!isPageBoxActive()) {
        updateAllSlabSplits(document.getElementById('visual-stage-container'));
      }
      requestPageFit('all');
    }
  });
}

export function setAppearance(next: 'light' | 'dark') {
  if (state.appearance === next) return;
  state.appearance = next;
  syncAppearanceUi();
  runtime.renderApp();
  syncUrlFromState();
  if (window.LucivoDiff?.isOpen()) window.LucivoDiff.refreshTheme();
}

export function toggleAppearance() {
  const next = state.appearance === 'light' ? 'dark' : 'light';
  setAppearance(next);
  trackFeatureSelect('appearance', next);
}

export function setStageMode(isVisual: boolean) {
  if (state.isVisualMode === isVisual) return;
  state.isVisualMode = isVisual;
  syncStageModeUi(isVisual);
  if (isVisual) {
    showToast(t('toast.visualModeOn'));
  } else {
    showToast(t('toast.fastModeOn'));
  }
  runtime.renderApp();
  syncUrlFromState();
  trackFeatureSelect('stage_mode', isVisual ? 'visual' : 'fast');
  if (isVisual) {
    void ensureStyleFont(state.infographicStyle);
    ensureStylePackWithReflow(state.infographicStyle);
  }
}

export function selectInfographicStyle(style: string) {
  state.infographicStyle = style;
  syncStyleUi();
  // スタイルごとの既定の外観（Light / Dark）に切り替える。後から手動で切り替えた外観は次のスタイル選択まで保つ
  const defaultAppearance = getDefaultAppearance(style);
  if (state.appearance !== defaultAppearance) {
    state.appearance = defaultAppearance;
    syncAppearanceUi();
  }
  // スタイルバーは Visualモードのときだけ表示する。高速モードから選べるのはキーボードの 1〜7 だけで、
  // その場合は Visualモードに切り替えて適用する（FR-STAGE-008）
  if (!state.isVisualMode) {
    state.isVisualMode = true;
    syncStageModeUi(true);
  }
  syncToneUi();
  runtime.renderApp();
  syncUrlFromState();
  trackWebEvent('design_style_select', { design_style: style });
  void ensureStyleFont(style);
  ensureStylePackWithReflow(style);
  const activeBtn = document.querySelector(`.info-style-btn[data-info-style="${style}"]`);
  showToast(t('toast.styleApplied', { label: activeBtn ? activeBtn.textContent.trim() : style }));
}

function setupSplitResizer(applySplitRatio: (pct: number, persist?: boolean) => number) {
  const resizer = document.getElementById('split-resizer');
  if (!resizer) return;
  let dragging = false;
  let dragHorizontal = true;
  let dragOrigin = 0;
  let dragTotal = 0;
  let pendingX = 0;
  let pendingY = 0;
  let dragRaf = 0;

  const captureDragBounds = () => {
    const paneEditor = document.getElementById('pane-editor');
    const panePreview = document.getElementById('pane-preview');
    if (!paneEditor || !panePreview) return false;
    const edRect = paneEditor.getBoundingClientRect();
    const pvRect = panePreview.getBoundingClientRect();
    dragHorizontal = window.innerWidth >= 1024;
    if (dragHorizontal) {
      dragOrigin = edRect.left;
      dragTotal = pvRect.right - edRect.left;
    } else {
      dragOrigin = edRect.top;
      dragTotal = pvRect.bottom - edRect.top;
    }
    return dragTotal > 0;
  };

  const flushDragMove = () => {
    dragRaf = 0;
    if (!dragging || !(dragTotal > 0)) return;
    const pos = dragHorizontal ? pendingX : pendingY;
    applySplitRatio(safePositiveDiv(pos - dragOrigin, dragTotal, 0.4) * 100);
  };

  resizer.addEventListener('pointerdown', (e: PointerEvent) => {
    if (state.viewMode !== 'split' || !captureDragBounds()) return;
    e.preventDefault();
    dragging = true;
    resizer.classList.add('is-dragging');
    document.body.classList.add('is-split-dragging');
    resizer.setPointerCapture(e.pointerId);
  });
  resizer.addEventListener('pointermove', (e: PointerEvent) => {
    if (!dragging) return;
    pendingX = e.clientX;
    pendingY = e.clientY;
    if (!dragRaf) dragRaf = requestAnimationFrame(flushDragMove);
  });
  const endDrag = () => {
    if (!dragging) return;
    if (dragRaf) {
      cancelAnimationFrame(dragRaf);
      flushDragMove();
    }
    dragging = false;
    resizer.classList.remove('is-dragging');
    document.body.classList.remove('is-split-dragging');
    if (state.isVisualMode && !isPageBoxActive()) {
      updateAllSlabSplits(document.getElementById('visual-stage-container'));
    }
  };
  resizer.addEventListener('pointerup', endDrag);
  resizer.addEventListener('pointercancel', endDrag);
  resizer.addEventListener('keydown', (e: KeyboardEvent) => {
    if (state.viewMode !== 'split') return;
    const step = e.shiftKey ? 5 : 2;
    const delta = (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ? -step : (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? step : 0;
    if (!delta) return;
    e.preventDefault();
    const rawPct = document.getElementById('pane-editor')?.style.getPropertyValue('--split-editor-pct')?.trim().replace(/%$/, '');
    const cur = toPositiveNumber(rawPct, 40);
    applySplitRatio(cur + delta);
    if (state.isVisualMode && !isPageBoxActive()) {
      updateAllSlabSplits(document.getElementById('visual-stage-container'));
    }
  });
}

export function setupViewModeControls() {
  const SPLIT_RATIO_KEY = 'lucivo:splitRatio';
  const clampSplitPct = (pct: number) => Math.min(80, Math.max(20, Math.round(pct * 10) / 10));

  const applySplitRatio = (pct: number, persist = true) => {
    const clamped = clampSplitPct(pct);
    const paneEditor = document.getElementById('pane-editor');
    if (paneEditor) paneEditor.style.setProperty('--split-editor-pct', `${clamped}%`);
    if (persist) {
      try { localStorage.setItem(SPLIT_RATIO_KEY, String(clamped)); } catch (_) {}
    }
    return clamped;
  };

  const setViewMode = (mode: string) => {
    applyViewModePanes(mode);
    if (state.isVisualMode && mode !== 'editor') {
      if (!isPageBoxActive() && !document.documentElement.classList.contains('is-stage-show')) {
        updateAllSlabSplits(document.getElementById('visual-stage-container'));
      }
      resumePageFit();
    }
    syncUrlFromState();
  };
  runtime.applyViewModeFn = setViewMode;

  try {
    const savedRatio = Number(localStorage.getItem(SPLIT_RATIO_KEY));
    if (Number.isFinite(savedRatio) && savedRatio >= 20 && savedRatio <= 80) {
      applySplitRatio(savedRatio, false);
    }
  } catch (_) {}

  document.querySelectorAll('.view-mode-btn').forEach((btn: any) => {
    btn.onclick = () => {
      const mode = btn.getAttribute('data-view-mode');
      if (mode) {
        setViewMode(mode);
        trackFeatureSelect('view_mode', mode);
      }
    };
  });

  setupSplitResizer(applySplitRatio);
  const isVscode = typeof __LUCIVO_CHANNEL__ !== 'undefined' && __LUCIVO_CHANNEL__ === 'vscode';
  setViewMode(isVscode || window.innerWidth < 1024 ? 'canvas' : 'split');
}

export function syncUrlFromState(push = false) {
  if (!runtime.urlSyncReady) return;
  if (document.documentElement.classList.contains('is-stage-show')) return;
  // 人へリンクを共有した際に画面幅の違いで view=canvas 等が落ちないよう、既定値は常に 'split' 基準とする（#307）
  syncBrowserUrl({ ...state, lang: getLang(), pageLang: getPageLang() }, runtime.currentRemoteUrl, 'split', push);
}

export function applyInitialDisplayStateFromUrl() {
  const isVscode = typeof __LUCIVO_CHANNEL__ !== 'undefined' && __LUCIVO_CHANNEL__ === 'vscode';
  const params = parseDisplayStateParams(
    window.location.search,
    window.location.hash,
    VISUAL_STYLE_KEYS,
    COLOR_TONES.map(t => t.id)
  );
  if (params.lang) {
    setLang(params.lang, { persist: false, notify: false });
  }
  if (params.appearance) {
    state.appearance = params.appearance;
    document.body.setAttribute('data-appearance', state.appearance);
    const appFavicon = document.getElementById('app-favicon');
    if (appFavicon) appFavicon.setAttribute('href', assetUrl(state.appearance === 'dark' ? 'assets/logos/dark/favicon.svg' : 'assets/logos/light/favicon.svg'));
    document.getElementById('icon-sun')?.classList.toggle('hidden', state.appearance === 'dark');
    document.getElementById('icon-moon')?.classList.toggle('hidden', state.appearance !== 'dark');
  }
  if (params.infographicStyle) {
    state.infographicStyle = params.infographicStyle;
    syncStyleUi();
  }
  if (typeof params.isVisualMode === 'boolean') {
    state.isVisualMode = params.isVisualMode;
  } else {
    state.isVisualMode = true;
  }
  syncStageModeUi(state.isVisualMode);
  if (state.isVisualMode) {
    void ensureStyleFont(state.infographicStyle);
    ensureStylePackWithReflow(state.infographicStyle);
  }
  if (params.tone) {
    state.tone = params.tone;
  }
  state.visualLayout = params.visualLayout || 'scroll';
  syncLayoutUi();
  if (params.appearance || params.infographicStyle || params.tone) {
    syncToneUi();
  }
  if (params.viewMode && runtime.applyViewModeFn) {
    runtime.applyViewModeFn(params.viewMode);
  }
}
