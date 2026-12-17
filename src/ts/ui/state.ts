import {
  findToneEntry,
  resolveVisualPalette,
  buildDarkSectionScale,
  buildLightSectionScale,
  buildLightPieScale,
  buildLightQuadrantScale,
  resolveToneLabel,
  resolveLayoutLabel,
  type ColorToneSpec,
  type VisualLayoutId
} from './themes';

export * from './themes';
export * from './empty-guide';
export * from './library-loader';

export const APP_TITLE_SUFFIX = ' - Lucivo';
export const DROPPABLE_FILE_PATTERN = /\.(md|markdown|txt)$/i;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DynamicRecord = Record<string, any>;

export interface CaretState {
  pos: number;
  line: number;
  length: number;
  dirty: boolean;
}

export interface PendingEditState {
  type: string;
  start: number;
  deletedNewlines: number;
}

export interface FollowIndexEntry {
  line: number;
  el: HTMLElement;
}

export interface RuntimeState {
  // 描画パイプライン状態
  renderDebounceTimer: ReturnType<typeof setTimeout> | null;
  renderGeneration: number;
  lastRenderMs: number;
  prevStdCache: DynamicRecord | null;
  stdPendingGeneration: number;
  prevVisCache: DynamicRecord | null;
  prevDocModel: DynamicRecord | null;
  visPendingGeneration: number;
  lastMermaidSources: string[];
  isInputRender: boolean;
  rawHtmlBlocks: boolean;
  // ファイル／フォルダ／公開 URL セッション状態
  lastLoadedMarkdown: string;
  currentFileName: string;
  currentFileEncoding: string;
  openedFolder: DynamicRecord | null;
  currentFolderPath: string | null;
  currentSampleFile: string | null;
  preferFolderInput: boolean;
  preferFileInput: boolean;
  recentFolderHandle: DynamicRecord | null;
  currentRemoteUrl: string | null;
  currentRemoteFetchUrl: string | null;
  // エディタ追従状態
  followedKey: string | number | null;
  followFrame: number;
  followIndex: FollowIndexEntry[];
  caretState: CaretState;
  pendingEdit: PendingEditState | null;
  lastNavTargetTop: number | null;
  lastNavTime: number;
  // URL 同期・遅延結合コールバック
  urlSyncReady: boolean;
  applyViewModeFn: ((mode: string) => void) | null;
  renderApp: () => void;
  syncUrlFromState: (pushHistory?: boolean) => void;
}

export const runtime: RuntimeState = {
  renderDebounceTimer: null,
  renderGeneration: 0,
  lastRenderMs: 30,
  prevStdCache: null,
  stdPendingGeneration: 0,
  prevVisCache: null,
  prevDocModel: null,
  visPendingGeneration: 0,
  lastMermaidSources: [],
  isInputRender: false,
  rawHtmlBlocks: false,
  lastLoadedMarkdown: '',
  currentFileName: 'untitled.md',
  currentFileEncoding: 'UTF-8',
  openedFolder: null,
  currentFolderPath: null,
  currentSampleFile: null,
  preferFolderInput: false,
  preferFileInput: false,
  recentFolderHandle: null,
  currentRemoteUrl: null,
  currentRemoteFetchUrl: null,
  followedKey: null,
  followFrame: 0,
  followIndex: [],
  caretState: { pos: 0, line: 0, length: -1, dirty: true },
  pendingEdit: null,
  lastNavTargetTop: null,
  lastNavTime: 0,
  urlSyncReady: false,
  applyViewModeFn: null,
  renderApp: () => {},
  syncUrlFromState: () => {}
};

export interface AppState {
  appearance: string;
  palette: string;
  tone: string;
  viewMode: string;
  isVisualMode: boolean;
  infographicStyle: string;
  visualLayout: VisualLayoutId;
  // ページ区切り 4 用途の表示倍率（FR-VISUAL-018, #500）
  pageScale: 'fit' | 'width' | 'height';
  showFrontMatter: boolean;
  signalLightsEnabled: boolean;
  ambientEffectsEnabled: boolean;
  // 図の番号 → 矢印の形状（'smooth' / 'step' / 'straight'）。画面の表示の間だけ保持する（DD-MERMAID-082）
  curveByIndex: Map<number, string>;
  // 図の番号 → Git グラフ表示切替（HEAD / コミット ID / 孤立コミット）（#561, #562）
  gitGraphOptsByIndex: Map<number, { showHead: boolean; showCommitId: boolean; showOrphans?: boolean }>;
  // 図の番号 → Git コマンド列グラフの現在ステップ（#562）
  gitGraphStepByIndex: Map<number, number>;
}

const isVscodeChannel = typeof __LUCIVO_CHANNEL__ !== 'undefined' && __LUCIVO_CHANNEL__ === 'vscode';

export const state: AppState = {
  appearance: 'light',
  palette: 'cobalt',
  tone: 'default',
  viewMode: isVscodeChannel ? 'canvas' : 'split',
  isVisualMode: isVscodeChannel,
  infographicStyle: 'japandi',
  visualLayout: isVscodeChannel ? 'scroll' : 'slide',
  pageScale: 'fit',
  showFrontMatter: false,
  signalLightsEnabled: true,
  ambientEffectsEnabled: false,
  curveByIndex: new Map<number, string>(),
  gitGraphOptsByIndex: new Map<number, { showHead: boolean; showCommitId: boolean; showOrphans?: boolean }>(),
  gitGraphStepByIndex: new Map<number, number>()
};

export function resolveModal(idOrEl: string | HTMLElement | null): HTMLElement | null {
  return typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
}

export function isModalOpen(idOrEl: string | HTMLElement | null): boolean {
  const modal = resolveModal(idOrEl);
  return Boolean(modal && !modal.classList.contains('hidden'));
}

export function setModalOpen(idOrEl: string | HTMLElement | null, open: boolean): void {
  const modal = resolveModal(idOrEl);
  if (!modal) return;
  modal.classList.toggle('hidden', !open);
  modal.classList.toggle('flex', Boolean(open));
}

// themes.ts の純粋関数に対する既存互換ラッパー（循環依存を避けるため state.ts 側で既定引数を補う）
export function getToneEntry(toneId = state.tone): ColorToneSpec {
  return findToneEntry(toneId);
}

export function getEffectiveVisualPalette(style: string, appearance = state.appearance): string[] {
  return resolveVisualPalette(style, appearance, state.tone);
}

export function darkSectionScale(): Record<string, string> {
  return buildDarkSectionScale(state.tone);
}

export function lightSectionScale(style: string): Record<string, string> {
  return buildLightSectionScale(style, state.tone);
}

export function lightPieScale(style: string): Record<string, string> {
  return buildLightPieScale(style, state.tone);
}

export function lightQuadrantScale(style: string): Record<string, string> {
  return buildLightQuadrantScale(style, state.tone);
}

export function getToneLabel(toneId = state.tone): string {
  return resolveToneLabel(toneId);
}

export function getLayoutLabel(layoutId: string = state.visualLayout): string {
  return resolveLayoutLabel(layoutId);
}
