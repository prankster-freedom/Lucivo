import { state, runtime } from './state';
import { showToast } from './toast';
import { onLangChange, t } from '../i18n';

// フロントマターの表示 ON / OFF。モードにかかわらず効き、モードを切り替えても状態を保つ（DD-MARKDOWN-083）
export function setupFrontMatterToggle(): void {
  const btn = document.getElementById('btn-front-matter');
  if (!btn) return;
  btn.addEventListener('click', () => {
    state.showFrontMatter = !state.showFrontMatter;
    btn.setAttribute('aria-pressed', String(state.showFrontMatter));
    btn.classList.toggle('is-active', state.showFrontMatter);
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
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const stage = (window as any).LucivoStage;
    if (stage?.toggleLights) {
      stage.toggleLights(state.signalLightsEnabled);
    }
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
    showToast(toggle.checked ? t('settings.ambientOnToast') : t('settings.ambientOffToast'));
  });
}
