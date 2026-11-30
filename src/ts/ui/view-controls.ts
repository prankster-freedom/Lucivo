// @ts-nocheck
// ビュー制御・モード／スタイル／トーン／レイアウト切替・Split リサイザー・URL 状態同期（FR-WORKSPACE-001, FR-MERMAID-002, FR-WORKSPACE-004, FR-WORKSPACE-002, FR-WORKSPACE-007）
import { hexToRgba, mixHex, pickContrastInk } from '../utils/color';
import { showToast } from './toast';
import { trackWebEvent } from './analytics';
import { parseDisplayStateParams, syncBrowserUrl } from './url-loader';
import { ensureStyleFont } from './style-fonts';
import { assetUrl } from './asset-url';
import { setupMermaid } from '../diagram/mermaid-config';
import { updateAllSlabSplits } from '../diagram/svg-postprocess';
import { requestPageFit, resolvedPageRatio, normalizePageScale, PAGE_SCALE_IDS, PAGE_SCALE_KEY, type PageScale } from './page-fit';
import {
  VISUAL_STYLE_KEYS,
  COLOR_TONES,
  VISUAL_LAYOUTS,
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
  }
}

export function applyToneToVisualStage(visContainer: Element | null) {
  const containerEl = visContainer as HTMLElement | null;
  const wrap = visContainer?.querySelector('.exhibition-wrap') as HTMLElement | null;
  if (!wrap || !containerEl) return;
  wrap.classList.toggle('is-single-page', state.visualLayout === 'single');
  const hasCustomTone = Boolean(state.tone && state.tone !== 'default');
  wrap.classList.toggle('has-custom-tone', hasCustomTone);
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

export function renderSwatchDotsHtml(colors: string[]) {
  return colors.slice(0, 4).map(c => `<span class="tone-swatch-dot" style="background:${c};"></span>`).join('');
}

export function syncToneUi() {
  const toneLabel = getToneLabel(state.tone);
  const labelEl = document.getElementById('active-tone-name');
  if (labelEl) labelEl.textContent = toneLabel;
  document.getElementById('btn-tone-menu')?.setAttribute('aria-label', `${t('styleBar.toneTitle')}: ${toneLabel}`);
  const swatchEl = document.getElementById('active-tone-swatches');
  if (swatchEl) {
    const colors = getEffectiveVisualPalette(state.infographicStyle, state.appearance);
    swatchEl.innerHTML = renderSwatchDotsHtml(colors);
  }
  document.querySelectorAll('#tone-menu .tone-menu-item').forEach(btn => {
    const toneId = btn.getAttribute('data-tone-id') || 'default';
    const active = toneId === state.tone;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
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
    setRatioMenuOpen(false);
    setScaleMenuOpen(false);
    setViewMenuOpen(false);
    const rect = btn.getBoundingClientRect();
    const top = Math.round(rect.bottom + 6);
    menu.style.top = `${top}px`;
    menu.style.left = `${Math.max(8, Math.round(Math.min(rect.left, window.innerWidth - 260)))}px`;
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

const LAYOUT_ICONS: Record<'page' | 'single', string> = {
  page: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="1.8" y="3" width="5.4" height="10" rx="1.2" stroke="currentColor" stroke-width="1.4"/><rect x="8.8" y="3" width="5.4" height="10" rx="1.2" stroke="currentColor" stroke-width="1.4" fill="currentColor" fill-opacity="0.14"/></svg>',
  single: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2.8" y="2.2" width="10.4" height="11.6" rx="1.4" stroke="currentColor" stroke-width="1.4" fill="currentColor" fill-opacity="0.14"/><path d="M5.2 5.5h5.6M5.2 8h5.6M5.2 10.5h3.6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>'
};

export function syncLayoutUi() {
  const layoutLabel = getLayoutLabel(state.visualLayout);
  const labelEl = document.getElementById('active-layout-name');
  if (labelEl) labelEl.textContent = layoutLabel;
  const iconEl = document.getElementById('active-layout-icon');
  if (iconEl) iconEl.innerHTML = LAYOUT_ICONS[state.visualLayout === 'single' ? 'single' : 'page'];
  document.getElementById('btn-layout-menu')?.setAttribute('aria-label', `${t('styleBar.layoutTitle')}: ${layoutLabel}`);
  document.querySelectorAll('#layout-menu .tone-menu-item').forEach(btn => {
    const layoutId = btn.getAttribute('data-layout-id') || 'page';
    const active = layoutId === state.visualLayout;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
    const lbl = btn.querySelector('.tone-menu-label');
    if (lbl) lbl.textContent = getLayoutLabel(layoutId);
  });
  syncRatioUi();
}

// ページの比率（FR-VISUAL-015, DTP-VTPL-150, DD-VISUAL-111）: 小さな横長・縦長の版面のアイコン。自動は 2 つを重ねる
export const PAGE_RATIO_IDS = ['auto', '16:10', '10:16'] as const;
type PageRatioId = typeof PAGE_RATIO_IDS[number];
const RATIO_ICONS: Record<PageRatioId, string> = {
  auto: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="1.5" y="5.2" width="9.6" height="6" rx="1" stroke="currentColor" stroke-width="1.3"/><rect x="8.6" y="2.2" width="5.9" height="9.4" rx="1" stroke="currentColor" stroke-width="1.3" fill="currentColor" fill-opacity="0.16"/><path d="M3.2 14h9.6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="1.2 1.8"/></svg>',
  '16:10': '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="1.6" y="3.5" width="12.8" height="8" rx="1.2" stroke="currentColor" stroke-width="1.4" fill="currentColor" fill-opacity="0.14"/></svg>',
  '10:16': '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="4" y="1.6" width="8" height="12.8" rx="1.2" stroke="currentColor" stroke-width="1.4" fill="currentColor" fill-opacity="0.14"/></svg>'
};

export function getRatioLabel(id: string): string {
  if (id === '16:10' || id === '10:16') return t(`ratio.${id}`);
  return t('ratio.auto');
}

// 比率の切り替え: ページ単位のときだけ出す。自動のときは、今の実際の比率をアイコンと読み上げで示す
export function syncRatioUi() {
  const btn = document.getElementById('btn-ratio-menu');
  if (!btn) return;
  btn.classList.toggle('hidden', state.visualLayout === 'single');
  const choice = (PAGE_RATIO_IDS as readonly string[]).includes(state.pageRatio) ? state.pageRatio as PageRatioId : 'auto';
  const now = resolvedPageRatio();
  const label = choice === 'auto' ? t('ratio.autoNow', { label: getRatioLabel(now) }) : getRatioLabel(choice);
  const nameEl = document.getElementById('active-ratio-name');
  if (nameEl) nameEl.textContent = choice === 'auto' ? getRatioLabel('auto') : getRatioLabel(choice);
  const iconEl = document.getElementById('active-ratio-icon');
  if (iconEl) iconEl.innerHTML = RATIO_ICONS[now];
  btn.setAttribute('aria-label', `${t('styleBar.ratioTitle')}: ${label}`);
  btn.dataset.ratio = choice;
  document.querySelectorAll('#ratio-menu .tone-menu-item').forEach(item => {
    const id = item.getAttribute('data-ratio-id') || 'auto';
    const active = id === choice;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-checked', active ? 'true' : 'false');
    const lbl = item.querySelector('.tone-menu-label');
    if (lbl) lbl.textContent = id === 'auto' ? t('ratio.autoNow', { label: getRatioLabel(now) }) : getRatioLabel(id);
  });
  syncScaleUi();
}

export function buildRatioMenuItems(): string {
  return PAGE_RATIO_IDS.map(id =>
    `<button type="button" role="menuitemradio" aria-checked="false" data-ratio-id="${id}" class="tone-menu-item">`
    + `${RATIO_ICONS[id]}<span class="tone-menu-label">${getRatioLabel(id)}</span>`
    + `</button>`
  ).join('');
}

export function setRatioMenuOpen(open: boolean) {
  const btn = document.getElementById('btn-ratio-menu');
  const menu = document.getElementById('ratio-menu');
  if (!btn || !menu) return;
  if (open) {
    setStyleMenuOpen(false);
    setToneMenuOpen(false);
    setLayoutMenuOpen(false);
    setScaleMenuOpen(false);
    syncRatioUi();
    const rect = btn.getBoundingClientRect();
    menu.style.top = `${Math.round(rect.bottom + 6)}px`;
    menu.style.left = `${Math.max(8, Math.round(Math.min(rect.left, window.innerWidth - 236)))}px`;
  }
  menu.classList.toggle('hidden', !open);
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

export function selectPageRatio(id: string) {
  const next = (PAGE_RATIO_IDS as readonly string[]).includes(id) ? id as PageRatioId : 'auto';
  state.pageRatio = next;
  setRatioMenuOpen(false);
  syncRatioUi();
  requestPageFit('all');
  syncUrlFromState();
  showToast(t('toast.ratioApplied', { label: next === 'auto' ? t('ratio.autoNow', { label: getRatioLabel(resolvedPageRatio()) }) : getRatioLabel(next) }));
}

// ページ単位の表示倍率（FR-VISUAL-018, DD-VISUAL-113, #500）。誌面の比率の切り替えと同じ形式のボタンとメニュー。ページ単位のときだけ出す
const SCALE_ICONS: Record<PageScale, string> = {
  fit: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><rect x="5" y="5.5" width="6" height="5" rx="0.8" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.1"/></svg>',
  width: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.8 3v10M14.2 3v10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M4.4 8h7.2M6 6.2L4.2 8L6 9.8M10 6.2L11.8 8L10 9.8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  height: '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 1.8h10M3 14.2h10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M8 4.4v7.2M6.2 6L8 4.2L9.8 6M6.2 10L8 11.8L9.8 10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
const SCALE_NAME_KEYS: Record<PageScale, string> = { fit: 'scale.nameFit', width: 'scale.nameWidth', height: 'scale.nameHeight' };

export function getScaleLabel(id: string): string {
  return t(`scale.${normalizePageScale(id)}`);
}

// 倍率の切り替え: ページ単位のときだけ出す
export function syncScaleUi() {
  syncViewMenuUi();
  const btn = document.getElementById('btn-scale-menu');
  if (!btn) return;
  btn.classList.toggle('hidden', state.visualLayout === 'single');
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
    setRatioMenuOpen(false);
    syncScaleUi();
    const rect = btn.getBoundingClientRect();
    menu.style.top = `${Math.round(rect.bottom + 6)}px`;
    menu.style.left = `${Math.max(8, Math.round(Math.min(rect.left, window.innerWidth - 236)))}px`;
  }
  menu.classList.toggle('hidden', !open);
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

// 選んだ倍率を保存し、ページの幅を決め直す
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
  requestPageFit('all');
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

// 幅が狭いとき（640px 未満）の、誌面・ページの比率・表示倍率を 1 つにまとめたメニュー（FR-VISUAL-018, DD-VISUAL-113, #502）。
// スタイルバーに 3 つのボタンが横スクロールなしで収まらないため、幅が狭いときだけ、3 つを 1 つのボタンにまとめる（ボタンの出し分けは shell.css）。
const VIEW_MENU_ICON = '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="5.5" cy="4.5" r="1.4" fill="var(--panel-bg)" stroke="currentColor" stroke-width="1.2"/><circle cx="10.5" cy="8" r="1.4" fill="var(--panel-bg)" stroke="currentColor" stroke-width="1.2"/><circle cx="6.5" cy="11.5" r="1.4" fill="var(--panel-bg)" stroke="currentColor" stroke-width="1.2"/></svg>';

function viewMenuItem(kind: 'layout' | 'ratio' | 'scale', id: string, label: string): string {
  return `<button type="button" role="menuitemradio" aria-checked="false" data-view-kind="${kind}" data-view-id="${id}" class="tone-menu-item"><span class="tone-menu-label">${label}</span></button>`;
}

export function buildViewMenuItems(): string {
  const heading = (key: string, kind: string) => `<div class="tone-menu-heading" data-view-section="${kind}" data-i18n="${key}">${t(key)}</div>`;
  return [
    heading('view.sectionLayout', 'layout'),
    ...['page', 'single'].map(id => viewMenuItem('layout', id, getLayoutLabel(id))),
    heading('view.sectionRatio', 'ratio'),
    ...PAGE_RATIO_IDS.map(id => viewMenuItem('ratio', id, getRatioLabel(id))),
    heading('view.sectionScale', 'scale'),
    ...PAGE_SCALE_IDS.map(id => viewMenuItem('scale', id, getScaleLabel(id)))
  ].join('');
}

// ボタンとメニューの表示を、今の状態に合わせる。シングルページでは、比率と倍率の節を隠す
export function syncViewMenuUi() {
  const btn = document.getElementById('btn-view-menu');
  const menu = document.getElementById('view-menu');
  if (!btn || !menu) return;
  const single = state.visualLayout === 'single';
  const iconEl = document.getElementById('active-view-icon');
  if (iconEl && !iconEl.innerHTML) iconEl.innerHTML = VIEW_MENU_ICON;
  const current = [getLayoutLabel(state.visualLayout)];
  if (!single) current.push(getRatioLabel(state.pageRatio), getScaleLabel(state.pageScale));
  btn.setAttribute('aria-label', `${t('styleBar.viewTitle')}: ${current.join(' / ')}`);
  menu.querySelectorAll('[data-view-section]').forEach(el => {
    const kind = el.getAttribute('data-view-section');
    el.classList.toggle('hidden', single && kind !== 'layout');
    const label = t(`view.section${kind === 'layout' ? 'Layout' : kind === 'ratio' ? 'Ratio' : 'Scale'}`);
    el.textContent = label;
  });
  menu.querySelectorAll('.tone-menu-item').forEach(item => {
    const kind = item.getAttribute('data-view-kind');
    const id = item.getAttribute('data-view-id') || '';
    const active = kind === 'layout' ? id === state.visualLayout
      : kind === 'ratio' ? id === ((PAGE_RATIO_IDS as readonly string[]).includes(state.pageRatio) ? state.pageRatio : 'auto')
        : id === normalizePageScale(state.pageScale);
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-checked', active ? 'true' : 'false');
    item.classList.toggle('hidden', single && kind !== 'layout');
    const lbl = item.querySelector('.tone-menu-label');
    if (lbl) lbl.textContent = kind === 'layout' ? getLayoutLabel(id) : kind === 'ratio' ? getRatioLabel(id) : getScaleLabel(id);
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
    setRatioMenuOpen(false);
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
  else if (kind === 'ratio') selectPageRatio(id);
  else if (kind === 'scale') selectPageScale(id);
}

export function setLayoutMenuOpen(open: boolean) {
  const btn = document.getElementById('btn-layout-menu');
  const menu = document.getElementById('layout-menu');
  if (!btn || !menu) return;
  if (open) {
    setStyleMenuOpen(false);
    setToneMenuOpen(false);
    setRatioMenuOpen(false);
    setScaleMenuOpen(false);
    const rect = btn.getBoundingClientRect();
    menu.style.top = `${Math.round(rect.bottom + 6)}px`;
    menu.style.left = `${Math.max(8, Math.round(Math.min(rect.left, window.innerWidth - 236)))}px`;
  }
  menu.classList.toggle('hidden', !open);
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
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
  const activeBtn = document.querySelector(`.info-style-btn[data-info-style="${style}"]`);
  const iconWrap = document.getElementById('mobile-style-icon');
  const srcSvg = activeBtn?.querySelector('svg');
  if (iconWrap && srcSvg) iconWrap.innerHTML = srcSvg.outerHTML;
  const label = t(`style.${style}`);
  const nameEl = document.getElementById('mobile-style-name');
  if (nameEl) {
    nameEl.setAttribute('data-i18n', `style.${style}`);
    nameEl.textContent = label;
  }
  document.getElementById('btn-mobile-style')?.setAttribute('aria-label', `${t('styleBar.styleTitle')}: ${label}`);
}

export function setStyleMenuOpen(open: boolean) {
  const btn = document.getElementById('btn-mobile-style');
  const menu = document.getElementById('mobile-style-menu');
  if (!btn || !menu) return;
  if (open) {
    setToneMenuOpen(false);
    setLayoutMenuOpen(false);
    setRatioMenuOpen(false);
    const rect = btn.getBoundingClientRect();
    menu.style.top = `${Math.round(rect.bottom + 6)}px`;
    menu.style.left = `${Math.max(8, Math.round(Math.min(rect.left, window.innerWidth - 236)))}px`;
  }
  menu.classList.toggle('hidden', !open);
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

export function selectVisualLayout(layoutId: string) {
  const next = layoutId === 'single' ? 'single' : 'page';
  state.visualLayout = next;
  setLayoutMenuOpen(false);
  syncLayoutUi();
  applyToneToVisualStage(document.getElementById('visual-stage-container'));
  if (state.isVisualMode) {
    updateAllSlabSplits(document.getElementById('visual-stage-container'));
  }
  requestPageFit('all');
  syncUrlFromState();
  showToast(t('toast.layoutApplied', { label: getLayoutLabel(next) }));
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
  if (isVisual) void ensureStyleFont(state.infographicStyle);
}

export function selectInfographicStyle(style: string) {
  state.infographicStyle = style;
  syncStyleUi();
  // スタイルバーは Visualモードのときだけ表示する。高速モードから選べるのはキーボードの 1〜4 だけで、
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
  const activeBtn = document.querySelector(`.info-style-btn[data-info-style="${style}"]`);
  showToast(t('toast.styleApplied', { label: activeBtn ? activeBtn.textContent.trim() : style }));
}

function setupSplitResizer(applySplitRatio: (pct: number, persist?: boolean) => number) {
  const resizer = document.getElementById('split-resizer');
  if (!resizer) return;
  let dragging = false;
  const updateFromClientPos = (clientX: number, clientY: number) => {
    const paneEditor = document.getElementById('pane-editor');
    const panePreview = document.getElementById('pane-preview');
    if (!paneEditor || !panePreview) return;
    const edRect = paneEditor.getBoundingClientRect();
    const pvRect = panePreview.getBoundingClientRect();
    if (window.innerWidth >= 1024) {
      const total = pvRect.right - edRect.left;
      if (total > 0) applySplitRatio(((clientX - edRect.left) / total) * 100);
    } else {
      const total = pvRect.bottom - edRect.top;
      if (total > 0) applySplitRatio(((clientY - edRect.top) / total) * 100);
    }
  };
  resizer.addEventListener('pointerdown', (e: PointerEvent) => {
    if (state.viewMode !== 'split') return;
    e.preventDefault();
    dragging = true;
    resizer.classList.add('is-dragging');
    document.body.classList.add('is-split-dragging');
    resizer.setPointerCapture(e.pointerId);
  });
  resizer.addEventListener('pointermove', (e: PointerEvent) => {
    if (dragging) updateFromClientPos(e.clientX, e.clientY);
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    resizer.classList.remove('is-dragging');
    document.body.classList.remove('is-split-dragging');
    if (state.isVisualMode) updateAllSlabSplits(document.getElementById('visual-stage-container'));
  };
  resizer.addEventListener('pointerup', endDrag);
  resizer.addEventListener('pointercancel', endDrag);
  resizer.addEventListener('keydown', (e: KeyboardEvent) => {
    if (state.viewMode !== 'split') return;
    const step = e.shiftKey ? 5 : 2;
    const delta = (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ? -step : (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? step : 0;
    if (!delta) return;
    e.preventDefault();
    const cur = parseFloat(document.getElementById('pane-editor')?.style.getPropertyValue('--split-editor-pct') || '40') || 40;
    applySplitRatio(cur + delta);
    if (state.isVisualMode) updateAllSlabSplits(document.getElementById('visual-stage-container'));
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
    if (state.isVisualMode && mode !== 'editor') {
      updateAllSlabSplits(document.getElementById('visual-stage-container'));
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
      if (mode) setViewMode(mode);
    };
  });

  setupSplitResizer(applySplitRatio);
  setViewMode(window.innerWidth < 1024 ? 'canvas' : 'split');
}

export function syncUrlFromState(push = false) {
  if (!runtime.urlSyncReady) return;
  if (document.documentElement.classList.contains('is-stage-show')) return;
  // 人へリンクを共有した際に画面幅の違いで view=canvas 等が落ちないよう、既定値は常に 'split' 基準とする（#307）
  syncBrowserUrl({ ...state, lang: getLang(), pageLang: getPageLang() }, runtime.currentRemoteUrl, 'split', push);
}

export function applyInitialDisplayStateFromUrl() {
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
    if (appFavicon) appFavicon.setAttribute('href', assetUrl(`assets/logos/${state.appearance}/favicon.svg`));
    document.getElementById('icon-sun')?.classList.toggle('hidden', state.appearance === 'dark');
    document.getElementById('icon-moon')?.classList.toggle('hidden', state.appearance !== 'dark');
  }
  if (params.infographicStyle) {
    state.infographicStyle = params.infographicStyle;
    syncStyleUi();
  }
  if (typeof params.isVisualMode === 'boolean') {
    state.isVisualMode = params.isVisualMode;
    syncStageModeUi(state.isVisualMode);
    if (state.isVisualMode) void ensureStyleFont(state.infographicStyle);
  }
  if (params.tone) {
    state.tone = params.tone;
  }
  if (params.visualLayout) {
    state.visualLayout = params.visualLayout;
    syncLayoutUi();
  }
  if (params.pageRatio) {
    state.pageRatio = params.pageRatio;
    syncRatioUi();
  }
  if (params.appearance || params.infographicStyle || params.tone) {
    syncToneUi();
  }
  if (params.viewMode && runtime.applyViewModeFn) {
    runtime.applyViewModeFn(params.viewMode);
  }
}
