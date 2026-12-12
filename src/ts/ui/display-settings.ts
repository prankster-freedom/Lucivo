import { state, runtime, setModalOpen } from './state';
import { showToast } from './toast';
import { toggleStageLights } from './stage-host';
import { isAnalyticsOptedOut, setAnalyticsOptedOut, trackFeatureSelect } from './analytics';
import { APP_VERSION } from './update-check';
import { onLangChange, t } from '../i18n';

// フロントマターの表示 ON / OFF。モードにかかわらず効き、モードを切り替えても状態を保つ（DD-MARKDOWN-083）
export function setupFrontMatterToggle(): void {
  const btn = document.getElementById('btn-front-matter');
  if (!btn) return;
  btn.addEventListener('click', () => {
    state.showFrontMatter = !state.showFrontMatter;
    btn.setAttribute('aria-pressed', String(state.showFrontMatter));
    btn.classList.toggle('is-active', state.showFrontMatter);
    trackFeatureSelect('front_matter', state.showFrontMatter ? 'on' : 'off');
    runtime.renderApp();
  });
}

// フローのアニメーション（シグナル・ライト）の表示 ON / OFF（FR-STAGE-001, DD-STAGE-014, #79）
export function setupAnimationToggle(): void {
  const btn = document.getElementById('btn-toggle-animation');
  if (!btn) return;
  const syncAnimationToggleUi = () => {
    const enabled = state.signalLightsEnabled;
    document.documentElement.classList.toggle('is-animation-off', !enabled);
    btn.setAttribute('aria-pressed', String(enabled));
    btn.classList.toggle('is-active', enabled);
    btn.title = enabled
      ? t('tools.animationOnTitle')
      : t('tools.animationOffTitle');
    const icon = btn.querySelector('svg');
    if (icon) {
      icon.classList.toggle('text-amber-500', enabled);
      icon.classList.toggle('opacity-40', !enabled);
    }
  };
  syncAnimationToggleUi();
  onLangChange(syncAnimationToggleUi);
  btn.addEventListener('click', () => {
    state.signalLightsEnabled = !state.signalLightsEnabled;
    syncAnimationToggleUi();
    toggleStageLights(state.signalLightsEnabled);
    trackFeatureSelect('animation', state.signalLightsEnabled ? 'on' : 'off');
    showToast(state.signalLightsEnabled ? t('tools.animationOnToast') : t('tools.animationOffToast'));
  });
}

const AMBIENT_EFFECTS_KEY = 'lucivo:ambient-effects';

export function isAmbientEffectsEnabled(): boolean {
  try {
    return localStorage.getItem(AMBIENT_EFFECTS_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAmbientEffectsEnabled(enabled: boolean): void {
  state.ambientEffectsEnabled = Boolean(enabled);
  try {
    localStorage.setItem(AMBIENT_EFFECTS_KEY, state.ambientEffectsEnabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  document.documentElement.classList.toggle('has-ambient-effects', state.ambientEffectsEnabled);
  document.querySelectorAll('#visual-stage-container .exhibition-wrap').forEach(el => {
    el.classList.toggle('has-ambient-effects', state.ambientEffectsEnabled);
  });
}

// Visualモードの背景・前景演出（半透明・すりガラス・水・光・炎・日光のグラデーション＆有機的揺らぎ）ON / OFF（FR-VISUAL-013, DTP-VTPL-096, #202）
export function setupAmbientEffectsToggle(): void {
  const initial = isAmbientEffectsEnabled();
  state.ambientEffectsEnabled = initial;
  document.documentElement.classList.toggle('has-ambient-effects', initial);
  const toggle = document.getElementById('setting-ambient-effects') as HTMLInputElement | null;
  if (!toggle) return;
  toggle.checked = initial;
  toggle.addEventListener('change', () => {
    setAmbientEffectsEnabled(toggle.checked);
    trackFeatureSelect('ambient_effects', toggle.checked ? 'on' : 'off');
    showToast(toggle.checked ? t('settings.ambientOnToast') : t('settings.ambientOffToast'));
  });
}

// Web 版の利用状況計測（GTM / GA4）の説明表示とオプトアウト切替（FR-WORKSPACE-010, DD-WORKSPACE-050）。
// スタンドアロン版（file://）では計測コードがないため項目自体を表示しない。
export function setupAnalyticsOptOutToggle(): void {
  const section = document.getElementById('setting-analytics-section');
  if (!section) return;
  // VS Code 拡張版（Webview は file: ではない）も計測コードを持たないため、配布先でも判定する（ARC-DELIVERY-014）
  const isPackagedChannel = typeof __LUCIVO_CHANNEL__ !== 'undefined' && __LUCIVO_CHANNEL__ !== 'web';
  const isWeb = !isPackagedChannel && typeof window !== 'undefined' && window.location && window.location.protocol !== 'file:';
  section.hidden = !isWeb;
  if (!isWeb) return;

  const toggle = document.getElementById('setting-analytics-enabled') as HTMLInputElement | null;
  if (!toggle) return;
  const optedOut = isAnalyticsOptedOut();
  if (optedOut) setAnalyticsOptedOut(true);
  toggle.checked = !optedOut;
  toggle.addEventListener('change', () => {
    setAnalyticsOptedOut(!toggle.checked);
    showToast(toggle.checked ? t('settings.analyticsOnToast') : t('settings.analyticsOffToast'));
  });
}

// 「Lucivo について」モーダル（FR-WORKSPACE-011, DD-WORKSPACE-051）
export function setupAboutModal(): void {
  const versionEl = document.getElementById('about-version');
  if (versionEl) versionEl.textContent = APP_VERSION;

  document.getElementById('btn-open-about')?.addEventListener('click', () => {
    setModalOpen('settings-modal', false);
    setModalOpen('about-modal', true);
  });
  document.getElementById('btn-close-about')?.addEventListener('click', () => {
    setModalOpen('about-modal', false);
  });
  const modal = document.getElementById('about-modal');
  modal?.addEventListener('click', event => {
    if (event.target === modal) setModalOpen('about-modal', false);
  });
}
