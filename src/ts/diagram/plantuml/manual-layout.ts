/* ==========================================================================
   PlantUML パッケージ図 手動レイアウト DOM コントローラ（DD-PLANTUML-023〜024）
   ・layout-core（canvas-drag / geometry / persistence）を再利用
   ・要素ドラッグ移動、パッケージ見出しドラッグによる子孫一括移動・親枠追従伸縮
   ・エッジドラッグ＆ダブルクリックによる経由点追加・移動・削除
   ・二層永続化（' lucivo-layout: インラインコメント / 外部サイドカー JSON）
   ・編集時限定操作バー＆Expand モーダル双方向同期
   ========================================================================== */
import { downloadBlob } from '../../utils/download';
import { escapeHtml } from '../../utils/escape';
import { toFiniteNumber } from '../../utils/safe-math';
import type { BoxRect, LucivoDiagramLayoutV1, Point } from '../layout-core/types';
import {
  parseExternalLayoutBundle,
  parseExternalLayoutJson,
  parsePlantUmlInlineLayoutComment,
  serializeExternalLayoutBundle,
  upsertPlantUmlInlineLayoutComment
} from '../layout-core/persistence';
import { bindGenericCanvasDrag, clientPointToSvgPoint } from '../layout-core/canvas-drag';
import {
  buildManualLayoutPayload,
  resolveExportLayoutFileName,
  round1,
  translatePoints,
  translateWaypointAt
} from './manual-layout-math';
import {
  buildPkgSceneGraph,
  collectDescendantIds,
  copySceneStateToTarget,
  expandViewBoxToFit,
  recomputeClustersBottomUp,
  resetScenePositions,
  resolveDragTargetFromElement,
  updateNoteLinks,
  updateSceneEdgesAndHandles,
  type PkgSceneGraph
} from './manual-layout-scene';

export interface MountPlantUmlPackageLayoutOptions {
  frameEl: HTMLElement;
  viewportEl: HTMLElement;
  svgEl: SVGSVGElement;
  code: string;
  sessionKey: string;
  diagramIndex?: number;
  documentFileName?: string;
  diagramId?: string;
  layoutPath?: string;
  externalLayoutJson?: string;
  isVscode?: boolean;
  onApplyInlineMarkdown?: (originalCode: string, nextCode: string) => Promise<boolean> | boolean;
  onSvgMutated?: (svgEl: SVGSVGElement, isManual: boolean) => void;
}

function isEn(): boolean {
  return typeof document !== 'undefined' && document.documentElement.lang === 'en';
}

function uiText(ja: string, en: string): string {
  return isEn() ? en : ja;
}

export class PlantUmlPackageLayoutController {
  private readonly options: MountPlantUmlPackageLayoutOptions;
  private readonly primaryScene: PkgSceneGraph;
  private expandScene: PkgSceneGraph | null = null;
  private expandBarEl: HTMLElement | null = null;
  private readonly barEl: HTMLElement;
  private readonly waypointsByEdge = new Map<string, Point[]>();
  private hasManualLayout = false;
  private dirty = false;

  constructor(options: MountPlantUmlPackageLayoutOptions) {
    this.options = options;
    this.primaryScene = buildPkgSceneGraph(options.svgEl);
    this.barEl = this.ensureBarElement();

    const initialLayout = this.resolveInitialLayout();
    if (initialLayout) {
      this.applyLayoutToScene(this.primaryScene, initialLayout);
      this.hasManualLayout = true;
    } else {
      updateSceneEdgesAndHandles(this.primaryScene, this.waypointsByEdge, null);
    }

    this.bindSceneInteractions(this.primaryScene, false);
    this.renderActionBar(this.barEl);
  }

  private ensureBarElement(): HTMLElement {
    const existing = this.options.frameEl.querySelector<HTMLElement>(':scope > .lucivo-mermaid-layout-bar');
    if (existing) return existing;
    const bar = document.createElement('div');
    bar.className = 'lucivo-mermaid-layout-bar hidden';
    this.options.frameEl.insertBefore(bar, this.options.viewportEl);
    return bar;
  }

  private resolveInitialLayout(): LucivoDiagramLayoutV1 | null {
    const sessionEdit = sessionEdits.get(this.options.sessionKey);
    if (sessionEdit) return sessionEdit;

    if (this.options.externalLayoutJson) {
      const ext = parseExternalLayoutJson(this.options.externalLayoutJson, this.options.diagramId);
      if (ext) return ext;
    }

    const inline = parsePlantUmlInlineLayoutComment(this.options.code);
    if (inline) return inline;

    return null;
  }

  private applyLayoutToScene(scene: PkgSceneGraph, layout: LucivoDiagramLayoutV1): void {
    for (const [id, pt] of Object.entries(layout.nodes || {})) {
      const node = scene.nodes.get(id);
      if (node) {
        node.cx = pt.x;
        node.cy = pt.y;
        node.moved = true;
        node.el.setAttribute('transform', `translate(${round1(node.cx - node.width / 2)}, ${round1(node.cy - node.height / 2)})`);
        continue;
      }
      const note = scene.notes.get(id);
      if (note) {
        note.cx = pt.x;
        note.cy = pt.y;
        note.moved = true;
        note.el.setAttribute('transform', `translate(${round1(note.cx - note.width / 2)}, ${round1(note.cy - note.height / 2)})`);
        continue;
      }
      const cluster = scene.clusters.get(id);
      if (cluster && cluster.isEmpty) {
        cluster.rect = {
          x: round1(pt.x - cluster.rect.width / 2),
          y: round1(pt.y - cluster.rect.height / 2),
          width: cluster.rect.width,
          height: cluster.rect.height
        };
        cluster.moved = true;
      }
    }

    this.waypointsByEdge.clear();
    if (layout.edges) {
      for (const [key, edgeLayout] of Object.entries(layout.edges)) {
        if (edgeLayout.waypoints && edgeLayout.waypoints.length > 0) {
          this.waypointsByEdge.set(key, edgeLayout.waypoints.map(p => ({ x: p.x, y: p.y })));
        }
      }
    }

    recomputeClustersBottomUp(scene);
    updateSceneEdgesAndHandles(scene, this.waypointsByEdge, null);
    updateNoteLinks(scene);
    expandViewBoxToFit(scene, this.waypointsByEdge);
  }

  public getCurrentLayout(): LucivoDiagramLayoutV1 | null {
    return buildManualLayoutPayload(
      this.primaryScene.nodes.values(),
      this.primaryScene.notes.values(),
      this.primaryScene.clusters.values(),
      this.waypointsByEdge
    );
  }

  private syncSecondaryScene(sourceIsExpand: boolean): void {
    const layout = this.getCurrentLayout();
    const targetScene = sourceIsExpand ? this.primaryScene : this.expandScene;
    if (!targetScene) return;

    // 初期状態へ戻してから適用
    resetScenePositions(targetScene, this.waypointsByEdge);
    if (layout) {
      this.applyLayoutToScene(targetScene, layout);
    }
  }

  private bindSceneInteractions(scene: PkgSceneGraph, isExpand: boolean): void {
    let dragSnapshotNodes = new Map<string, Point>();
    let dragSnapshotEmptyClusters = new Map<string, BoxRect>();
    let dragSnapshotWaypoints = new Map<string, Point[]>();
    let activeEdgeKey: string | null = null;
    let activeWpIndex = -1;

    const copyPrimaryFromExpand = () => {
      if (!isExpand) return;
      copySceneStateToTarget(scene, this.primaryScene, this.waypointsByEdge);
    };

    bindGenericCanvasDrag(scene.svgEl, {
      resolveTarget: resolveDragTargetFromElement,

      onDragStart: (target, startSvg) => {
        dragSnapshotNodes = new Map();
        dragSnapshotEmptyClusters = new Map();
        dragSnapshotWaypoints = new Map();
        activeEdgeKey = null;
        activeWpIndex = -1;

        if (target.kind === 'node') {
          const n = scene.nodes.get(target.id);
          if (n) {
            dragSnapshotNodes.set(n.id, { x: n.cx, y: n.cy });
          } else {
            const note = scene.notes.get(target.id);
            if (note) dragSnapshotNodes.set(note.id, { x: note.cx, y: note.cy });
          }
        } else if (target.kind === 'cluster') {
          const desc = collectDescendantIds(scene, target.id);
          for (const nid of desc.nodeIds) {
            const n = scene.nodes.get(nid);
            if (n) dragSnapshotNodes.set(n.id, { x: n.cx, y: n.cy });
          }
          for (const ecid of desc.emptyClusterIds) {
            const ec = scene.clusters.get(ecid);
            if (ec) dragSnapshotEmptyClusters.set(ecid, { ...ec.rect });
          }
          for (const edge of scene.edges) {
            const wps = this.waypointsByEdge.get(edge.key);
            if (!wps || wps.length === 0) continue;
            const srcInside = desc.nodeIds.includes(edge.srcId) || desc.allClusterIds.has(edge.srcId);
            const dstInside = desc.nodeIds.includes(edge.dstId) || desc.allClusterIds.has(edge.dstId);
            if (srcInside && dstInside) {
              dragSnapshotWaypoints.set(edge.key, wps.map(p => ({ ...p })));
            }
          }
        } else if (target.kind === 'edge') {
          activeEdgeKey = target.id;
          const existing = this.waypointsByEdge.get(target.id) || [];
          const next = [...existing, { x: round1(startSvg.x), y: round1(startSvg.y) }];
          activeWpIndex = next.length - 1;
          this.waypointsByEdge.set(target.id, next);
          dragSnapshotWaypoints.set(target.id, next.map(p => ({ ...p })));
        } else if (target.kind === 'edge-handle') {
          activeEdgeKey = target.id;
          activeWpIndex = target.waypointIndex ?? 0;
          const existing = this.waypointsByEdge.get(target.id) || [];
          dragSnapshotWaypoints.set(target.id, existing.map(p => ({ ...p })));
        }
      },

      onDragMove: (target, deltaSvg) => {
        if (target.kind === 'node') {
          const n = scene.nodes.get(target.id);
          const orig = dragSnapshotNodes.get(target.id);
          if (n && orig) {
            n.cx = round1(orig.x + deltaSvg.x);
            n.cy = round1(orig.y + deltaSvg.y);
            n.moved = true;
            n.el.setAttribute('transform', `translate(${round1(n.cx - n.width / 2)}, ${round1(n.cy - n.height / 2)})`);
            recomputeClustersBottomUp(scene);
            updateSceneEdgesAndHandles(scene, this.waypointsByEdge, null);
            updateNoteLinks(scene);
            return;
          }
          const note = scene.notes.get(target.id);
          if (note && orig) {
            note.cx = round1(orig.x + deltaSvg.x);
            note.cy = round1(orig.y + deltaSvg.y);
            note.moved = true;
            note.el.setAttribute('transform', `translate(${round1(note.cx - note.width / 2)}, ${round1(note.cy - note.height / 2)})`);
            updateNoteLinks(scene);
          }
        } else if (target.kind === 'cluster') {
          for (const [nid, orig] of dragSnapshotNodes.entries()) {
            const n = scene.nodes.get(nid);
            if (!n) continue;
            n.cx = round1(orig.x + deltaSvg.x);
            n.cy = round1(orig.y + deltaSvg.y);
            n.moved = true;
            n.el.setAttribute('transform', `translate(${round1(n.cx - n.width / 2)}, ${round1(n.cy - n.height / 2)})`);
          }
          for (const [ecid, origRect] of dragSnapshotEmptyClusters.entries()) {
            const ec = scene.clusters.get(ecid);
            if (!ec) continue;
            ec.rect = {
              x: round1(origRect.x + deltaSvg.x),
              y: round1(origRect.y + deltaSvg.y),
              width: origRect.width,
              height: origRect.height
            };
            ec.moved = true;
          }
          for (const [ekey, origWps] of dragSnapshotWaypoints.entries()) {
            this.waypointsByEdge.set(ekey, translatePoints(origWps, deltaSvg.x, deltaSvg.y));
          }
          recomputeClustersBottomUp(scene);
          updateSceneEdgesAndHandles(scene, this.waypointsByEdge, null);
          updateNoteLinks(scene);
        } else if ((target.kind === 'edge' || target.kind === 'edge-handle') && activeEdgeKey && activeWpIndex >= 0) {
          const origWps = dragSnapshotWaypoints.get(activeEdgeKey);
          if (!origWps || !origWps[activeWpIndex]) return;
          const next = translateWaypointAt(origWps, activeWpIndex, deltaSvg.x, deltaSvg.y);
          this.waypointsByEdge.set(activeEdgeKey, next);
          updateSceneEdgesAndHandles(scene, this.waypointsByEdge, activeEdgeKey);
        }
      },

      onDragCommit: () => {
        expandViewBoxToFit(scene, this.waypointsByEdge);
        if (isExpand) {
          copyPrimaryFromExpand();
        } else {
          this.syncSecondaryScene(false);
        }
        this.markEdited();
      }
    });

    // ダブルクリックでエッジ経由点の追加・削除
    scene.svgEl.addEventListener('dblclick', (ev: MouseEvent) => {
      const rawTarget = ev.target as Element | null;
      if (!rawTarget) return;
      const handle = rawTarget.closest('[data-lucivo-edge-handle]');
      if (handle) {
        ev.preventDefault();
        ev.stopPropagation();
        const key = handle.getAttribute('data-lucivo-edge-handle') || '';
        const idx = Math.trunc(toFiniteNumber(handle.getAttribute('data-lucivo-wp-index'), -1));
        const wps = this.waypointsByEdge.get(key);
        if (wps && idx >= 0 && idx < wps.length) {
          wps.splice(idx, 1);
          if (wps.length === 0) this.waypointsByEdge.delete(key);
          updateSceneEdgesAndHandles(scene, this.waypointsByEdge, null);
          expandViewBoxToFit(scene, this.waypointsByEdge);
          if (isExpand) copyPrimaryFromExpand();
          else this.syncSecondaryScene(false);
          this.markEdited();
        }
        return;
      }

      const edgeHit = rawTarget.closest('[data-lucivo-edge-hit]');
      if (edgeHit) {
        ev.preventDefault();
        ev.stopPropagation();
        const key = edgeHit.getAttribute('data-lucivo-edge-hit') || '';
        const pt = clientPointToSvgPoint(scene.svgEl, { x: ev.clientX, y: ev.clientY });
        const wps = this.waypointsByEdge.get(key) || [];
        wps.push({ x: round1(pt.x), y: round1(pt.y) });
        this.waypointsByEdge.set(key, wps);
        updateSceneEdgesAndHandles(scene, this.waypointsByEdge, key);
        expandViewBoxToFit(scene, this.waypointsByEdge);
        if (isExpand) copyPrimaryFromExpand();
        else this.syncSecondaryScene(false);
        this.markEdited();
      }
    });
  }

  private markEdited(): void {
    const layout = this.getCurrentLayout();
    this.dirty = true;
    this.hasManualLayout = Boolean(layout);
    if (layout) {
      sessionEdits.set(this.options.sessionKey, layout);
    } else {
      sessionEdits.delete(this.options.sessionKey);
    }
    this.renderActionBar(this.barEl);
    if (this.expandBarEl) this.renderActionBar(this.expandBarEl);
    this.options.onSvgMutated?.(this.primaryScene.svgEl, this.hasManualLayout);
  }

  public async applyInlineMarkdown(): Promise<boolean> {
    const layout = this.getCurrentLayout();
    const nextCode = upsertPlantUmlInlineLayoutComment(this.options.code, layout);
    if (!this.options.onApplyInlineMarkdown) return false;
    const ok = await this.options.onApplyInlineMarkdown(this.options.code, nextCode);
    if (ok) {
      this.options.code = nextCode;
      this.dirty = false;
      this.renderActionBar(this.barEl);
      if (this.expandBarEl) this.renderActionBar(this.expandBarEl);
    }
    return ok;
  }

  public exportLayoutJson(): void {
    const fileName = resolveExportLayoutFileName(this.options.layoutPath, this.options.documentFileName);

    const merged: Record<string, LucivoDiagramLayoutV1> = {
      ...parseExternalLayoutBundle(this.options.externalLayoutJson)
    };
    const key = this.options.diagramId || `diagram-${this.options.diagramIndex ?? 0}`;
    const current = this.getCurrentLayout();
    if (current) {
      merged[key] = current;
    }
    const json = serializeExternalLayoutBundle(merged);
    downloadBlob(json, fileName, 'application/json;charset=utf-8');
  }

  public resetLayout(): void {
    this.waypointsByEdge.clear();
    sessionEdits.delete(this.options.sessionKey);
    resetScenePositions(this.primaryScene, this.waypointsByEdge);
    if (this.expandScene) {
      resetScenePositions(this.expandScene, this.waypointsByEdge);
    }
    this.hasManualLayout = false;
    this.dirty = false;
    this.renderActionBar(this.barEl);
    if (this.expandBarEl) this.renderActionBar(this.expandBarEl);
    this.options.onSvgMutated?.(this.primaryScene.svgEl, false);
  }

  private renderActionBar(barEl: HTMLElement): void {
    if (!this.hasManualLayout && !this.dirty) {
      barEl.innerHTML = '';
      barEl.classList.add('hidden');
      return;
    }
    barEl.classList.remove('hidden');

    const badgeLabel = uiText('手動レイアウト', 'Manual layout');
    const applyLabel = this.options.isVscode
      ? uiText('エディタに反映', 'Apply to editor')
      : uiText('Markdown に反映', 'Apply to Markdown');
    const saveJsonLabel = uiText('JSON 保存', 'Save JSON');
    const resetLabel = uiText('配置リセット', 'Reset layout');

    barEl.innerHTML = [
      `<span class="mermaid-layout-badge">${escapeHtml(badgeLabel)}</span>`,
      `<button type="button" class="tool-btn mermaid-layout-apply-btn">${escapeHtml(applyLabel)}</button>`,
      `<button type="button" class="tool-btn mermaid-layout-json-btn">${escapeHtml(saveJsonLabel)}</button>`,
      `<button type="button" class="tool-btn mermaid-layout-reset-btn">${escapeHtml(resetLabel)}</button>`
    ].join('');

    barEl.querySelector('.mermaid-layout-apply-btn')?.addEventListener('click', () => {
      void this.applyInlineMarkdown();
    });
    barEl.querySelector('.mermaid-layout-json-btn')?.addEventListener('click', () => {
      this.exportLayoutJson();
    });
    barEl.querySelector('.mermaid-layout-reset-btn')?.addEventListener('click', () => {
      this.resetLayout();
    });
  }

  public mountExpandModal(
    zoomBarEl: HTMLElement,
    zoomCanvasEl: HTMLElement,
    onReady?: (svgEl: SVGSVGElement) => void
  ): void {
    this.expandBarEl = zoomBarEl;
    zoomCanvasEl.innerHTML = this.primaryScene.svgEl.outerHTML;
    const zoomSvg = zoomCanvasEl.querySelector<SVGSVGElement>(':scope > svg');
    if (!zoomSvg) return;

    // 初期状態スナップショットを primary から引き継ぐ
    zoomSvg.removeAttribute('data-lucivo-drag-bound');
    const expandScene = buildPkgSceneGraph(zoomSvg);
    // initialCx/Cy と initialRect を primaryScene の初期値で揃える
    for (const [id, pn] of this.primaryScene.nodes.entries()) {
      const en = expandScene.nodes.get(id);
      if (en) {
        en.initialCx = pn.initialCx;
        en.initialCy = pn.initialCy;
        en.moved = pn.moved;
      }
    }
    for (const [id, pnote] of this.primaryScene.notes.entries()) {
      const enote = expandScene.notes.get(id);
      if (enote) {
        enote.initialCx = pnote.initialCx;
        enote.initialCy = pnote.initialCy;
        enote.moved = pnote.moved;
      }
    }
    for (const [id, pc] of this.primaryScene.clusters.entries()) {
      const ec = expandScene.clusters.get(id);
      if (ec) {
        ec.initialRect = { ...pc.initialRect };
        ec.moved = pc.moved;
      }
    }
    const primaryEdgeByKey = new Map(this.primaryScene.edges.map(e => [e.key, e]));
    for (const ee of expandScene.edges) {
      const pe = primaryEdgeByKey.get(ee.key);
      if (pe) {
        ee.initialD = pe.initialD;
        ee.initialLabelTransform = pe.initialLabelTransform;
      }
    }
    expandScene.initialViewBox = { ...this.primaryScene.initialViewBox };
    this.expandScene = expandScene;
    this.bindSceneInteractions(expandScene, true);
    this.renderActionBar(zoomBarEl);
    onReady?.(zoomSvg);
  }
}

const sessionEdits = new Map<string, LucivoDiagramLayoutV1>();
const controllerByFrame = new WeakMap<HTMLElement, PlantUmlPackageLayoutController>();

export function mountPlantUmlPackageManualLayout(
  options: MountPlantUmlPackageLayoutOptions
): PlantUmlPackageLayoutController {
  const ctrl = new PlantUmlPackageLayoutController(options);
  controllerByFrame.set(options.frameEl, ctrl);
  return ctrl;
}

export function getPlantUmlControllerForFrame(frameEl: HTMLElement): PlantUmlPackageLayoutController | null {
  return controllerByFrame.get(frameEl) || null;
}

export function clearPlantUmlSessionEdits(): void {
  sessionEdits.clear();
}
