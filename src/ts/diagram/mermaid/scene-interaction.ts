/* ==========================================================================
   Mermaid SVG ドラッグ＆ダブルクリック操作バインディング（ARC-MERMAID-008, DD-MERMAID-102〜103）
   ・ノード／クラスター見出し／エッジ／経由点ハンドルのドラッグ処理とダブルクリック編集を担当
   ========================================================================== */
import { toFiniteNumber } from '../../utils/safe-math';
import type { Point } from '../layout-core/types';
import { bindGenericCanvasDrag, clientPointToSvgPoint } from '../layout-core/canvas-drag';
import {
  cloneEdgeWaypoints,
  findNearestWaypointIndex,
  insertWaypointAtNearestSegment,
  moveWaypointAt,
  removeWaypointAt,
  resolveClusterEdgeWaypoints,
  resolveTargetPositions,
  round1
} from './layout-state';
import {
  getEdgeEndpointsCenter,
  renderEdgeHandles,
  type SvgSceneGraph
} from './scene-graph';

export interface SceneInteractionBridge {
  getCurrentPositions(): Record<string, Point>;
  getCurrentEdgeWaypoints(): Record<string, Point[]>;
  getSelectedEdgeKey(): string | null;
  setSelectedEdgeKey(edgeKey: string | null): void;
  clearSelectedEdgeHandles(): void;
  previewScene(scene: SvgSceneGraph, positions: Record<string, Point>, edgeWaypoints: Record<string, Point[]>, isManual: boolean): void;
  restoreScene(scene: SvgSceneGraph): void;
  commitPositionsAndWaypoints(
    scene: SvgSceneGraph,
    isModal: boolean,
    nextPositions: Record<string, Point>,
    nextEdgeWaypoints: Record<string, Point[]>
  ): void;
}

export function bindMermaidSceneInteraction(
  scene: SvgSceneGraph,
  isModal: boolean,
  bridge: SceneInteractionBridge
): void {
  let baseSnapshot: Record<string, Point> = {};
  let baseEdgesSnapshot: Record<string, Point[]> = {};
  let activeEdgeKey: string | null = null;
  let activeWaypointIdx = -1;

  const edgeKeySet = new Set(scene.edges.map(e => e.key));

  bindGenericCanvasDrag(scene.svgEl, {
    resolveTarget: rawTarget => {
      const handleEl = rawTarget.closest('[data-lucivo-edge-handle]');
      const handleKey = handleEl?.getAttribute('data-lucivo-edge-handle');
      if (handleKey && edgeKeySet.has(handleKey)) {
        const wpIdx = parseInt(handleEl?.getAttribute('data-lucivo-wp-index') || '0', 10);
        return { kind: 'edge-handle', id: handleKey, waypointIndex: Number.isFinite(wpIdx) ? wpIdx : 0 };
      }
      const clusterDrag = rawTarget.closest('[data-lucivo-cluster-drag]');
      const cid = clusterDrag?.getAttribute('data-lucivo-cluster-drag');
      if (cid && scene.clusters.has(cid)) {
        return { kind: 'cluster', id: cid };
      }
      const nodeEl = rawTarget.closest('g.node[data-lucivo-node-id]');
      const nid = nodeEl?.getAttribute('data-lucivo-node-id');
      if (nid && scene.nodes.has(nid)) {
        return { kind: 'node', id: nid };
      }
      const edgeHit = rawTarget.closest('[data-lucivo-edge-hit]');
      const ekey = edgeHit?.getAttribute('data-lucivo-edge-hit');
      if (ekey && edgeKeySet.has(ekey)) {
        return { kind: 'edge', id: ekey };
      }
      if (bridge.getSelectedEdgeKey()) {
        bridge.clearSelectedEdgeHandles();
      }
      return null;
    },
    onDragStart: (target, startSvg) => {
      baseSnapshot = {};
      for (const n of scene.nodes.values()) {
        baseSnapshot[n.id] = { x: n.cx, y: n.cy };
      }
      baseEdgesSnapshot = cloneEdgeWaypoints(bridge.getCurrentEdgeWaypoints());
      activeEdgeKey = null;
      activeWaypointIdx = -1;

      if (target.kind === 'edge-handle') {
        activeEdgeKey = target.id;
        activeWaypointIdx = target.waypointIndex ?? 0;
        bridge.setSelectedEdgeKey(target.id);
        renderEdgeHandles(scene, bridge.getSelectedEdgeKey(), baseEdgesSnapshot);
      } else if (target.kind === 'edge') {
        activeEdgeKey = target.id;
        bridge.setSelectedEdgeKey(target.id);
        const existing = baseEdgesSnapshot[target.id] || [];
        // 既存経由点の近く（36px以内）を掴んだ場合はそれを移動、そうでなければ新経由点を挿入
        const nearestIdx = findNearestWaypointIndex(existing, startSvg, 36);
        if (nearestIdx >= 0) {
          activeWaypointIdx = nearestIdx;
        } else {
          const endpoints = getEdgeEndpointsCenter(scene, target.id);
          const inserted = endpoints
            ? insertWaypointAtNearestSegment(endpoints.srcPt, endpoints.dstPt, existing, startSvg)
            : { next: [...existing, { x: round1(startSvg.x), y: round1(startSvg.y) }], index: existing.length };
          baseEdgesSnapshot[target.id] = inserted.next;
          activeWaypointIdx = inserted.index;
        }
        renderEdgeHandles(scene, bridge.getSelectedEdgeKey(), baseEdgesSnapshot);
      }
    },
    onDragMove: (target, delta) => {
      if ((target.kind === 'edge' || target.kind === 'edge-handle') && activeEdgeKey && activeWaypointIdx >= 0) {
        const nextEdges = moveWaypointAt(baseEdgesSnapshot, activeEdgeKey, activeWaypointIdx, delta);
        bridge.previewScene(scene, baseSnapshot, nextEdges, true);
        renderEdgeHandles(scene, bridge.getSelectedEdgeKey(), nextEdges);
        return;
      }
      const nextPos = resolveTargetPositions(scene.nodes, scene.clusters, target, baseSnapshot, delta);
      const nextEdges = target.kind === 'cluster'
        ? resolveClusterEdgeWaypoints(scene.clusters, scene.edges, target.id, baseEdgesSnapshot, delta)
        : baseEdgesSnapshot;
      bridge.previewScene(scene, nextPos, nextEdges, true);
      renderEdgeHandles(scene, bridge.getSelectedEdgeKey(), nextEdges);
    },
    onDragCancel: () => {
      bridge.restoreScene(scene);
    },
    onDragCommit: (target, delta) => {
      if ((target.kind === 'edge' || target.kind === 'edge-handle') && activeEdgeKey && activeWaypointIdx >= 0) {
        const nextEdges = moveWaypointAt(baseEdgesSnapshot, activeEdgeKey, activeWaypointIdx, delta);
        bridge.commitPositionsAndWaypoints(scene, isModal, bridge.getCurrentPositions(), nextEdges);
        return;
      }
      const nextPositions = resolveTargetPositions(scene.nodes, scene.clusters, target, baseSnapshot, delta);
      const nextEdges = target.kind === 'cluster'
        ? resolveClusterEdgeWaypoints(scene.clusters, scene.edges, target.id, baseEdgesSnapshot, delta)
        : bridge.getCurrentEdgeWaypoints();
      bridge.commitPositionsAndWaypoints(scene, isModal, nextPositions, nextEdges);
    }
  });

  // エッジのダブルクリックで経由点追加、経由点ハンドルのダブルクリックで削除
  scene.svgEl.addEventListener('dblclick', (ev: MouseEvent) => {
    if (
      document.documentElement.classList.contains('is-stage-show')
      || document.body.classList.contains('stage-active')
      || scene.svgEl.closest('#stage-overlay')
    ) {
      return;
    }
    const rawTarget = ev.target as Element | null;
    if (!rawTarget) return;

    const handleEl = rawTarget.closest('[data-lucivo-edge-handle]');
    if (handleEl) {
      ev.stopPropagation();
      ev.preventDefault();
      const ekey = handleEl.getAttribute('data-lucivo-edge-handle');
      const idx = Math.trunc(toFiniteNumber(handleEl.getAttribute('data-lucivo-wp-index'), -1));
      if (!ekey || idx < 0) return;
      const result = removeWaypointAt(bridge.getCurrentEdgeWaypoints(), ekey, idx);
      if (!result.removed) return;
      if (result.becameEmpty && bridge.getSelectedEdgeKey() === ekey) {
        bridge.setSelectedEdgeKey(null);
      }
      bridge.commitPositionsAndWaypoints(scene, isModal, bridge.getCurrentPositions(), result.nextEdges);
      return;
    }

    const edgeHit = rawTarget.closest('[data-lucivo-edge-hit]');
    if (edgeHit) {
      ev.stopPropagation();
      ev.preventDefault();
      const ekey = edgeHit.getAttribute('data-lucivo-edge-hit');
      if (!ekey || !edgeKeySet.has(ekey)) return;
      const clickSvg = clientPointToSvgPoint(scene.svgEl, { x: ev.clientX, y: ev.clientY });
      const nextEdges = cloneEdgeWaypoints(bridge.getCurrentEdgeWaypoints());
      const existing = nextEdges[ekey] || [];
      const endpoints = getEdgeEndpointsCenter(scene, ekey);
      const inserted = endpoints
        ? insertWaypointAtNearestSegment(endpoints.srcPt, endpoints.dstPt, existing, clickSvg)
        : { next: [...existing, { x: round1(clickSvg.x), y: round1(clickSvg.y) }], index: existing.length };
      nextEdges[ekey] = inserted.next;
      bridge.setSelectedEdgeKey(ekey);
      bridge.commitPositionsAndWaypoints(scene, isModal, bridge.getCurrentPositions(), nextEdges);
    }
  });
}
