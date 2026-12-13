// 本体側の StageHost 契約実装と js/stage.js 遅延ロード窓口（ARC-STAGE-001, ARC-STAGE-010, DD-STAGE-015, #488）
import type { LucivoStageApi, StageAppearance, StageHost, StageRestoreTarget } from '../stage/contract';
import { getLang } from '../i18n';
import { updateSlabSplit, updateAllSlabSplits } from '../diagram/svg-postprocess';
import { clearVisualStageSpotlight } from './slab-export';
import { flushPageFit } from './page-fit';
import { showToast } from './toast';
import {
  getEffectiveVisualPalette,
  isModalOpen,
  loadLibrary,
  normalizeVisualLayout,
  runtime,
  setModalOpen,
  state
} from './state';
import { applyBatchDisplayState, setAppearance, setStageMode } from './view-controls';
import { runWithoutFeatureTracking, trackWebEvent } from './analytics';
import { notifyVscodeStageShow } from './vscode-bridge';

const stageHost: StageHost = {
  getSnapshot() {
    return {
      appearance: state.appearance === 'dark' ? 'dark' : 'light',
      viewMode: state.viewMode,
      isVisualMode: Boolean(state.isVisualMode),
      visualLayout: state.visualLayout || 'slide',
      infographicStyle: state.infographicStyle || 'shapes'
    };
  },
  setVisualMode(isVisual: boolean) {
    runWithoutFeatureTracking(() => setStageMode(isVisual));
  },
  setViewMode(mode: string) {
    if (state.viewMode === mode) return;
    if (runtime.applyViewModeFn) {
      runtime.applyViewModeFn(mode);
    } else {
      state.viewMode = mode;
    }
  },
  setAppearance(appearance: StageAppearance) {
    setAppearance(appearance);
  },
  restoreVisualLayout(layout: string) {
    const normalized = normalizeVisualLayout(layout);
    if (state.visualLayout !== normalized) {
      state.visualLayout = normalized;
    }
  },
  enterShowView() {
    runWithoutFeatureTracking(() => {
      applyBatchDisplayState({
        isVisualMode: true,
        viewMode: 'canvas',
        appearance: 'dark',
        skipUrlSync: true
      });
    });
  },
  restoreShowView(target: StageRestoreTarget) {
    runWithoutFeatureTracking(() => {
      applyBatchDisplayState({
        visualLayout: target.visualLayout || 'slide',
        isVisualMode: target.isVisualMode,
        viewMode: target.viewMode,
        appearance: target.appearance
      });
    });
  },
  getPalette() {
    return getEffectiveVisualPalette(state.infographicStyle, state.appearance);
  },
  isDocumentEmpty() {
    const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement | null;
    return !editor || editor.value.trim() === '';
  },
  updateSlabSplit(slab: Element) {
    updateSlabSplit(slab);
  },
  updateAllSlabSplits(container: HTMLElement | null) {
    updateAllSlabSplits(container);
  },
  clearSpotlight(container: HTMLElement | null) {
    clearVisualStageSpotlight(container);
  },
  flushPageFit() {
    flushPageFit();
  },
  isModalOpen(id: string) {
    return isModalOpen(id);
  },
  setModalOpen(id: string, open: boolean) {
    setModalOpen(id, open);
  },
  toast(message: string) {
    showToast(message);
  },
  lang() {
    return getLang();
  },
  onShowStateChange(active: boolean) {
    notifyVscodeStageShow(active);
  }
};

let configuredInstance: LucivoStageApi | null = null;

export function getLoadedStage(): LucivoStageApi | null {
  const stage = window.LucivoStage;
  if (!stage) return null;
  if (configuredInstance !== stage) {
    stage.configure(stageHost);
    configuredInstance = stage;
  }
  return stage;
}

export async function ensureStageLoaded(): Promise<LucivoStageApi | null> {
  const ok = await loadLibrary('stage');
  if (!ok) return null;
  return getLoadedStage();
}

export function mountStageWithHost(container: HTMLElement): void {
  if (!state.isVisualMode) return;
  void ensureStageLoaded().then(stage => {
    if (stage && state.isVisualMode && container.isConnected) {
      stage.toggleLights(state.signalLightsEnabled);
      stage.mount(container);
    }
  });
}

export async function enterStageShow(): Promise<void> {
  const stage = await ensureStageLoaded();
  if (!stage) return;
  stage.toggleLights(state.signalLightsEnabled);
  trackWebEvent('present_mode_select', { present_mode: 'stage-show' });
  stage.enterShow();
}

export function resetStageLights(): void {
  getLoadedStage()?.resetLights();
}

export function unmountStageLights(root: Element | null): void {
  getLoadedStage()?.unmountLights(root);
}

export function mountStageLights(root: HTMLElement): void {
  if (!state.isVisualMode) return;
  getLoadedStage()?.mountLights(root);
}

export function toggleStageLights(enabled: boolean): void {
  getLoadedStage()?.toggleLights(enabled);
}
