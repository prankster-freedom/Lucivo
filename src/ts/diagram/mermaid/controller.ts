/* ==========================================================================
   Mermaid 手動レイアウト DOM コントローラ（ARC-MERMAID-008〜009, DD-MERMAID-102〜106）
   ・4 図種独立アダプタを通じて SVG DOM の初期幾何スナップショットを抽出
   ・外部 JSON / インラインコメントの部分適用、ノード＆クラスター見出しドラッグ
   ・背面カード⇔Expand モーダル双方向同期、編集時限定操作バー、二層保存・リセット
   ========================================================================== */
import { downloadBlob } from '../../utils/download';
import type { ClusterBoxRect } from '../core/contracts';
import type {
  EdgeCurveKind,
  LucivoDiagramLayoutV1,
  MermaidDiagramAdapter,
  Point
} from '../layout-core/types';
import { resolveMermaidEditableKind, type MermaidEditableKind } from './stamp';
import { MERMAID_ADAPTERS } from './adapters/index';
import {
  buildDiagramExportLayout,
  buildInlineUpdatedCode,
  clearLayoutFromStores,
  clearMermaidLayoutSessionEdits,
  exportTargetBundleJson,
  filterApplicableInitialLayout,
  hasAnyManualChange,
  mergeExternalBundleIntoTarget,
  resolveBundleKey,
  resolveInitialLayout,
  resolveTargetLayoutFileName,
  saveLayoutToStores
} from './layout-state';
import {
  applyPositionsToScene,
  buildSceneGraph,
  defaultSyncClusterDecorations,
  renderEdgeHandles,
  syncEdgeHitPaths,
  syncModalSceneInitialGeometry,
  type SvgSceneGraph
} from './scene-graph';
import { bindMermaidSceneInteraction } from './scene-interaction';
import {
  clearActionBarElement,
  ensureActionBarElement,
  renderMermaidLayoutActionBar
} from './action-bar';

export { clearMermaidLayoutSessionEdits };

export interface MountMermaidLayoutOptions {
  frameEl: HTMLElement;
  viewportEl: HTMLElement;
  svgEl: SVGSVGElement;
  code: string;
  sessionKey: string;
  diagramIndex?: number;
  documentFileName?: string;
  curve?: EdgeCurveKind | null;
  diagramId?: string;
  layoutPath?: string;
  externalLayoutJson?: string;
  isVscode?: boolean;
  syncClusterDecorations?: (clusterEl: Element, rect: ClusterBoxRect) => void;
  onApplyInlineMarkdown?: (originalCode: string, nextCode: string) => Promise<boolean> | boolean;
  onSvgMutated?: (svgEl: SVGSVGElement, isManual: boolean) => void;
}

const controllersByFrame = new WeakMap<HTMLElement, MermaidLayoutController>();

export class MermaidLayoutController {
  readonly frameEl: HTMLElement;
  readonly viewportEl: HTMLElement;
  readonly kind: MermaidEditableKind;
  private readonly adapter: MermaidDiagramAdapter;
  private readonly code: string;
  private readonly sessionKey: string;
  private readonly curve: EdgeCurveKind;
  private readonly diagramId?: string;
  private readonly bundleKey: string;
  private readonly layoutPath?: string;
  private readonly targetFileName: string;
  private readonly isVscode: boolean;
  private readonly syncCluster: (clusterEl: Element, rect: ClusterBoxRect) => void;
  private readonly onApplyInlineMarkdown?: (originalCode: string, nextCode: string) => Promise<boolean> | boolean;
  private readonly onSvgMutated?: (svgEl: SVGSVGElement, isManual: boolean) => void;
  private readonly barEl: HTMLElement;
  private readonly cardScene: SvgSceneGraph;
  private modalScene: SvgSceneGraph | null = null;
  private modalBarHost: HTMLElement | null = null;
  private currentPositions: Record<string, Point> = {};
  private currentEdgeWaypoints: Record<string, Point[]> = {};
  private selectedEdgeKey: string | null = null;
  private hasManualLayout = false;

  constructor(options: MountMermaidLayoutOptions, kind: MermaidEditableKind) {
    this.frameEl = options.frameEl;
    this.viewportEl = options.viewportEl;
    this.kind = kind;
    this.adapter = MERMAID_ADAPTERS[kind];
    this.code = options.code;
    this.sessionKey = options.sessionKey;
    this.curve = options.curve || this.adapter.defaultCurve;
    this.diagramId = options.diagramId;
    this.bundleKey = resolveBundleKey(options.diagramId, options.diagramIndex);
    this.layoutPath = options.layoutPath;
    this.targetFileName = resolveTargetLayoutFileName(this.layoutPath, options.documentFileName);
    this.isVscode = Boolean(options.isVscode);
    this.syncCluster = options.syncClusterDecorations || defaultSyncClusterDecorations;
    this.onApplyInlineMarkdown = options.onApplyInlineMarkdown;
    this.onSvgMutated = options.onSvgMutated;

    this.cardScene = buildSceneGraph(options.svgEl, this.adapter);
    this.barEl = ensureActionBarElement(this.frameEl, this.viewportEl);

    const targetBundle = mergeExternalBundleIntoTarget(this.targetFileName, options.externalLayoutJson);
    const initial = resolveInitialLayout(this.sessionKey, options.externalLayoutJson, this.bundleKey, this.code);

    const knownNodeIds = new Set(this.cardScene.nodes.keys());
    const knownEdgeKeys = new Set(this.cardScene.edges.map(e => e.key));
    const applied = filterApplicableInitialLayout(initial, knownNodeIds, knownEdgeKeys);
    this.currentPositions = applied.positions;
    this.currentEdgeWaypoints = applied.edgeWaypoints;
    this.hasManualLayout = applied.hasManualLayout;

    if (this.hasManualLayout) {
      applyPositionsToScene(this.cardScene, this.currentPositions, this.currentEdgeWaypoints, this.curve, this.syncCluster, true);
      targetBundle.set(this.bundleKey, this.buildExportLayout());
    } else {
      syncEdgeHitPaths(this.cardScene);
      this.cardScene.svgEl.setAttribute('data-lucivo-layout-source', 'auto');
      this.cardScene.svgEl.classList.add('lucivo-mermaid-editable');
    }
    this.bindScene(this.cardScene, false);
    this.renderActionBar(this.barEl);
  }

  private buildExportLayout(): LucivoDiagramLayoutV1 {
    return buildDiagramExportLayout(this.kind, this.cardScene.nodes.values(), this.currentEdgeWaypoints);
  }

  private commitCurrentState(sourceScene: SvgSceneGraph, isModal: boolean): void {
    this.hasManualLayout = hasAnyManualChange(this.cardScene.nodes, this.currentPositions, this.currentEdgeWaypoints);

    if (this.hasManualLayout) {
      saveLayoutToStores(this.sessionKey, this.targetFileName, this.bundleKey, this.buildExportLayout());
    } else {
      clearLayoutFromStores(this.sessionKey, this.targetFileName, this.bundleKey);
    }

    // カードと Expand モーダルを双方向同期
    applyPositionsToScene(
      this.cardScene,
      this.currentPositions,
      this.currentEdgeWaypoints,
      this.curve,
      this.syncCluster,
      this.hasManualLayout
    );
    renderEdgeHandles(this.cardScene, this.selectedEdgeKey, this.currentEdgeWaypoints);
    if (this.modalScene && this.modalScene.svgEl.isConnected) {
      applyPositionsToScene(
        this.modalScene,
        this.currentPositions,
        this.currentEdgeWaypoints,
        this.curve,
        this.syncCluster,
        this.hasManualLayout
      );
      renderEdgeHandles(this.modalScene, this.selectedEdgeKey, this.currentEdgeWaypoints);
    }
    this.renderActionBar(this.barEl);
    if (this.modalBarHost && this.modalBarHost.isConnected) {
      this.renderActionBar(this.modalBarHost);
    }
    this.onSvgMutated?.(isModal ? this.cardScene.svgEl : sourceScene.svgEl, this.hasManualLayout);
  }

  private bindScene(scene: SvgSceneGraph, isModal: boolean): void {
    bindMermaidSceneInteraction(scene, isModal, {
      getCurrentPositions: () => this.currentPositions,
      getCurrentEdgeWaypoints: () => this.currentEdgeWaypoints,
      getSelectedEdgeKey: () => this.selectedEdgeKey,
      setSelectedEdgeKey: edgeKey => {
        this.selectedEdgeKey = edgeKey;
      },
      clearSelectedEdgeHandles: () => {
        this.selectedEdgeKey = null;
        renderEdgeHandles(this.cardScene, null, this.currentEdgeWaypoints);
        if (this.modalScene && this.modalScene.svgEl.isConnected) {
          renderEdgeHandles(this.modalScene, null, this.currentEdgeWaypoints);
        }
      },
      previewScene: (targetScene, positions, edgeWaypoints, isManual) => {
        applyPositionsToScene(targetScene, positions, edgeWaypoints, this.curve, this.syncCluster, isManual);
      },
      restoreScene: targetScene => {
        applyPositionsToScene(targetScene, this.currentPositions, this.currentEdgeWaypoints, this.curve, this.syncCluster, this.hasManualLayout);
        renderEdgeHandles(targetScene, this.selectedEdgeKey, this.currentEdgeWaypoints);
      },
      commitPositionsAndWaypoints: (targetScene, modalFlag, nextPositions, nextEdgeWaypoints) => {
        this.currentPositions = nextPositions;
        this.currentEdgeWaypoints = nextEdgeWaypoints;
        this.commitCurrentState(targetScene, modalFlag);
      }
    });
  }

  private renderActionBar(hostEl: HTMLElement): void {
    renderMermaidLayoutActionBar(hostEl, this.hasManualLayout, this.isVscode, {
      onReset: () => this.resetLayout(),
      onExport: () => this.downloadLayoutJson(),
      onApply: () => {
        void this.applyToMarkdown();
      }
    });
  }

  resetLayout(): void {
    this.currentPositions = {};
    this.currentEdgeWaypoints = {};
    this.selectedEdgeKey = null;
    this.hasManualLayout = false;
    clearLayoutFromStores(this.sessionKey, this.targetFileName, this.bundleKey);
    applyPositionsToScene(this.cardScene, this.currentPositions, this.currentEdgeWaypoints, this.curve, this.syncCluster, false);
    renderEdgeHandles(this.cardScene, null, this.currentEdgeWaypoints);
    if (this.modalScene && this.modalScene.svgEl.isConnected) {
      applyPositionsToScene(this.modalScene, this.currentPositions, this.currentEdgeWaypoints, this.curve, this.syncCluster, false);
      renderEdgeHandles(this.modalScene, null, this.currentEdgeWaypoints);
    }
    this.renderActionBar(this.barEl);
    if (this.modalBarHost && this.modalBarHost.isConnected) {
      this.renderActionBar(this.modalBarHost);
    }
    this.onSvgMutated?.(this.cardScene.svgEl, false);
  }

  exportLayoutJson(): string {
    return exportTargetBundleJson(
      this.targetFileName,
      this.bundleKey,
      this.hasManualLayout ? this.buildExportLayout() : null
    );
  }

  downloadLayoutJson(): void {
    const json = this.exportLayoutJson();
    downloadBlob(json, this.targetFileName, 'application/json;charset=utf-8');
  }

  async applyToMarkdown(): Promise<boolean> {
    if (!this.onApplyInlineMarkdown) return false;
    const nextCode = buildInlineUpdatedCode(this.code, this.buildExportLayout());
    return Boolean(await this.onApplyInlineMarkdown(this.code, nextCode));
  }

  mountExpandModal(
    modalBarHost: HTMLElement,
    zoomCanvas: HTMLElement,
    onSvgUpdated?: (svgEl: SVGSVGElement) => void
  ): void {
    zoomCanvas.innerHTML = this.cardScene.svgEl.outerHTML;
    const modalSvg = zoomCanvas.querySelector('svg') as SVGSVGElement | null;
    if (!modalSvg) return;
    modalSvg.removeAttribute('data-lucivo-drag-bound');
    this.modalScene = buildSceneGraph(modalSvg, this.adapter);
    syncModalSceneInitialGeometry(this.cardScene, this.modalScene);
    this.modalBarHost = modalBarHost;
    syncEdgeHitPaths(this.modalScene);
    renderEdgeHandles(this.modalScene, this.selectedEdgeKey, this.currentEdgeWaypoints);
    this.bindScene(this.modalScene, true);
    this.renderActionBar(modalBarHost);
    onSvgUpdated?.(modalSvg);
  }
}

export function mountMermaidLayoutBlock(options: MountMermaidLayoutOptions): MermaidLayoutController | null {
  const kind = resolveMermaidEditableKind(options.svgEl.getAttribute('aria-roledescription'))
    || (options.svgEl.getAttribute('data-lucivo-mermaid-kind') as MermaidEditableKind | null);
  if (!kind || !MERMAID_ADAPTERS[kind]) {
    clearActionBarElement(options.frameEl);
    return null;
  }
  const ctrl = new MermaidLayoutController(options, kind);
  controllersByFrame.set(options.frameEl, ctrl);
  return ctrl;
}

export function getMermaidLayoutController(frameEl: HTMLElement | null): MermaidLayoutController | null {
  if (!frameEl) return null;
  return controllersByFrame.get(frameEl) || null;
}
