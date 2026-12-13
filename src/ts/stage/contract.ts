// STAGE ドメイン（js/stage.js）と本体（js/app.js）の境界契約（ARC-STAGE-010, DD-STAGE-015, #488）
// 別バンドル（High Distance）かつ高揮発領域（Core Subdomain）のため、暗黙の window.* 参照や
// ヘッダー UI ボタンの DOM .click() を廃し、型付きの StageHost / LucivoStageApi 契約のみで統合する。

export type StageAppearance = 'light' | 'dark';
export type StageLang = 'ja' | 'en';

export interface StageViewSnapshot {
  appearance: StageAppearance;
  viewMode: string;
  isVisualMode: boolean;
  visualLayout: string;
  infographicStyle: string;
}

export interface StageRestoreTarget {
  appearance: StageAppearance;
  viewMode: string;
  isVisualMode: boolean;
  visualLayout: string;
}

export interface StageHost {
  getSnapshot(): StageViewSnapshot;
  setVisualMode(isVisual: boolean): void;
  setViewMode(mode: string): void;
  setAppearance(appearance: StageAppearance): void;
  restoreVisualLayout(layout: string): void;
  enterShowView(): void;
  restoreShowView(target: StageRestoreTarget): void;
  getPalette(): string[];
  isDocumentEmpty(): boolean;
  updateSlabSplit(slab: Element): void;
  updateAllSlabSplits(container: HTMLElement | null): void;
  clearSpotlight(container: HTMLElement | null): void;
  flushPageFit(): void;
  isModalOpen(id: string): boolean;
  setModalOpen(id: string, open: boolean): void;
  toast(message: string): void;
  lang(): StageLang;
  onShowStateChange?(active: boolean): void;
}

export interface StageLightEdge {
  points: Float32Array;
  count: number;
  length: number;
  from: number;
  to: number;
  start: number;
  depth: number;
  speed: number;
  tail: number;
  color: string;
}

export interface StageLightPulse {
  time: number;
  color: string;
  rect: { x: number; y: number; w: number; h: number };
  ignition?: boolean;
}

export interface StageLightPlan {
  edges: StageLightEdge[];
  pulses: StageLightPulse[];
  cycle: number;
}

export interface StageLightPlanSnapshot {
  type: string | null;
  plan: StageLightPlan | null;
  active: boolean;
  svg: SVGSVGElement;
  back: HTMLCanvasElement;
  front: HTMLCanvasElement;
}

export interface StageShowStateSnapshot {
  active: boolean;
  index: number;
  build: number;
  auto: boolean;
  autoLooped: boolean;
  scenes: number;
  overview: boolean;
  selected: number;
  pointer: boolean;
  magnifier: boolean;
  magnifierSize: number;
  magnifierZoom: number;
  magnifierFallback: boolean;
  magnifierFallbackReason: string;
  curtain: boolean;
}

export interface LucivoStageApi {
  configure(host: StageHost): void;
  mount(container: ParentNode): void;
  mountLights(root: ParentNode): void;
  unmountLights(root: Element | null): void;
  resetLights(): void;
  enterShow(): void;
  exitShow(): void;
  toggleLights(enabled?: boolean): boolean;
  isLightsEnabled(): boolean;
  seekLights(timeSec: number | null): void;
  lightPlans(): StageLightPlanSnapshot[];
  showState(): StageShowStateSnapshot;
}

export interface StructurizrStageController {
  getSummary(): { title: string; index: number; total: number };
  stepView(delta: number): Promise<void>;
}
