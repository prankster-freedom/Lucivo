/* ==========================================================================
   Visual スタイル共通 SVG 描画プリミティブとクラスター装飾同期契約
   （ARC-MERMAID-009, DD-MERMAID-106）
   ・syncClusterDecorations() によりレイアウト伸縮層とスタイル装飾層を疎結合に保つ
   ・影グループ化（#254）、ノード／ラベル／エッジ共通ペイント、マーカー縮尺補正を集約
   ========================================================================== */
// @ts-nocheck
import { toFiniteNumber, toPositiveNumber } from '../../utils/safe-math';
import type { ClusterBoxRect } from '../core/contracts';
import { hasUserStyle, hasUserTextColor } from '../svg-helpers';

/**
 * クラスター外接矩形が伸縮された際、スタイル固有の装飾（deco 内側金枠・左上ピルヘッダー等）を追従更新する契約（DD-MERMAID-106）。
 */
export function syncClusterDecorations(clusterEl: Element, rect: ClusterBoxRect): void {
  const outerRect = clusterEl.querySelector(':scope > rect.outer')
    || clusterEl.querySelector(':scope > rect:not(.deco-inner-frame):not(.vs-cluster-pill-bg)');
  if (outerRect) {
    outerRect.setAttribute('x', String(rect.x));
    outerRect.setAttribute('y', String(rect.y));
    outerRect.setAttribute('width', String(rect.width));
    outerRect.setAttribute('height', String(rect.height));
  }

  // アールデコ二重額縁（deco-inner-frame）の追従
  const decoInner = clusterEl.querySelector(':scope > rect.deco-inner-frame');
  if (decoInner && rect.width > 16 && rect.height > 16) {
    decoInner.setAttribute('x', String(rect.x + 4));
    decoInner.setAttribute('y', String(rect.y + 4));
    decoInner.setAttribute('width', String(rect.width - 8));
    decoInner.setAttribute('height', String(rect.height - 8));
  }

  // Japandi 鴨居ライン（jp-cluster-kamoi）の追従
  const jpKamoi = clusterEl.querySelector(':scope > line.jp-cluster-kamoi');
  if (jpKamoi && rect.width > 24) {
    jpKamoi.setAttribute('x1', String(rect.x + 10));
    jpKamoi.setAttribute('y1', String(rect.y + 4));
    jpKamoi.setAttribute('x2', String(rect.x + rect.width - 10));
    jpKamoi.setAttribute('y2', String(rect.y + 4));
  }

  // Cyberpunk HUD コーナーブラケット（cp-cluster-hud）の追従
  const cpHud = clusterEl.querySelector(':scope > path.cp-cluster-hud');
  if (cpHud && rect.width > 24 && rect.height > 24) {
    cpHud.setAttribute(
      'd',
      `M${rect.x + 4} ${rect.y + 14} V${rect.y + 4} H${rect.x + 14} M${rect.x + rect.width - 14} ${rect.y + rect.height - 4} H${rect.x + rect.width - 4} V${rect.y + rect.height - 14}`
    );
  }

  // 状態遷移図の複合状態内部矩形（rect.inner）の追従
  const stateInner = clusterEl.querySelector(':scope > rect.inner');
  if (stateInner) {
    const titleBand = 28;
    stateInner.setAttribute('x', String(rect.x));
    stateInner.setAttribute('y', String(rect.y + titleBand));
    stateInner.setAttribute('width', String(rect.width));
    stateInner.setAttribute('height', String(Math.max(24, rect.height - titleBand)));
  }

  // サブグラフ／複合状態の見出しラベル位置の追従
  const labelGroup = clusterEl.querySelector(':scope > .cluster-label');
  if (labelGroup) {
    const fo = labelGroup.querySelector('foreignObject');
    const foH = fo ? toPositiveNumber(fo.getAttribute('height'), 20) : 20;
    const isStateCluster = clusterEl.classList.contains('statediagram-cluster');
    if (isStateCluster) {
      const foW = fo ? toPositiveNumber(fo.getAttribute('width'), 60) : 60;
      labelGroup.setAttribute('transform', `translate(${rect.x + (rect.width - foW) / 2}, ${rect.y + 4})`);
    } else {
      const badgeX = rect.x + 14;
      const hasPill = Boolean(labelGroup.querySelector('rect'));
      const badgeY = hasPill ? rect.y - foH / 2 - 1 : rect.y + 8;
      labelGroup.setAttribute('transform', `translate(${badgeX}, ${badgeY})`);
    }
  }
}

// 影を個々のノードではなく親グループ（g.nodes 等）に 1 回だけ適用し、SVG フィルターの合成負荷を抑える（#254）
export function applyGroupedNodeShadow(svg: Element, targetNodes: Set<Element>, filterUrl: string): void {
  if (!targetNodes.size) return;
  const nodesLayer = svg.querySelector('g.nodes');
  if (nodesLayer) {
    const directChildren = Array.from(nodesLayer.children);
    const allDirectAreTargets = directChildren.length > 0 && directChildren.every(ch => targetNodes.has(ch));
    if (allDirectAreTargets) {
      nodesLayer.setAttribute('filter', filterUrl);
      return;
    }
    const inLayer = Array.from(targetNodes).filter(n => n.parentElement === nodesLayer);
    if (inLayer.length > 0) {
      const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      group.setAttribute('class', 'vis-shadow-group');
      group.setAttribute('filter', filterUrl);
      nodesLayer.appendChild(group);
      inLayer.forEach(n => group.appendChild(n));
    }
    targetNodes.forEach(n => {
      if (n.parentElement !== nodesLayer && n.parentElement?.getAttribute('class') !== 'vis-shadow-group') {
        n.setAttribute('filter', filterUrl);
      }
    });
    return;
  }
  targetNodes.forEach(n => n.setAttribute('filter', filterUrl));
}

export function eachVisualNode(svg: Element, fn: (g: Element, shape: Element | null, idx: number) => void): void {
  let idx = 0;
  svg.querySelectorAll('g.node:not(.statediagram-cluster)').forEach(g => {
    const shape = g.querySelector('rect.basic, rect.label-container') || g.querySelector('rect') || g.querySelector('polygon, path.basic, circle, ellipse');
    if (shape && shape.tagName === 'rect' && toFiniteNumber(shape.getAttribute('height'), 99) <= 10) return;
    fn(g, shape, idx++);
  });
}

export function paintNodeLabels(g: Element, color: string, weight: number): void {
  g.querySelectorAll('foreignObject div, foreignObject span, foreignObject small, text, .nodeLabel, .stateLabel').forEach(el => {
    if (hasUserTextColor(el)) return;
    el.style.setProperty('color', color, 'important');
    el.style.setProperty('fill', color, 'important');
    el.style.setProperty('font-weight', String(weight), 'important');
  });
}

export function paintNodeShapes(g: Element, fill: string, stroke: string, strokeWidth: string, radius: string | null): void {
  g.querySelectorAll('rect, polygon, path.basic, circle, ellipse').forEach(shape => {
    if (shape.closest('foreignObject')) return;
    if (radius !== null && shape.tagName === 'rect') {
      shape.setAttribute('rx', radius);
      shape.setAttribute('ry', radius);
    }
    if (!hasUserStyle(shape, 'fill')) shape.style.setProperty('fill', fill, 'important');
    if (!hasUserStyle(shape, 'stroke')) {
      shape.style.setProperty('stroke', stroke, 'important');
      shape.style.setProperty('stroke-width', strokeWidth, 'important');
    }
  });
}

export function paintEdges(svg: Element, color: string, width: string, extra: Record<string, string> = {}): void {
  svg.querySelectorAll('.edgePath path.path, path.flowchart-link, path.transition').forEach(p => {
    if (hasUserStyle(p, 'stroke')) return;
    p.style.setProperty('stroke', color, 'important');
    p.style.setProperty('stroke-width', width, 'important');
    Object.entries(extra).forEach(([k, v]) => p.style.setProperty(k, v, 'important'));
  });
  svg.querySelectorAll('marker path').forEach(m => {
    m.style.setProperty('fill', color, 'important');
    m.style.setProperty('stroke', color, 'important');
  });
}

export function fixMarkerScale(svg: Element): void {
  const scale = 1.6;
  svg.querySelectorAll('marker').forEach(marker => {
    if (marker.getAttribute('markerUnits') === 'userSpaceOnUse') return;
    const w = toPositiveNumber(marker.getAttribute('markerWidth'), 3);
    const h = toPositiveNumber(marker.getAttribute('markerHeight'), 3);
    if (!marker.getAttribute('viewBox')) marker.setAttribute('viewBox', `0 0 ${w} ${h}`);
    marker.setAttribute('markerUnits', 'userSpaceOnUse');
    marker.setAttribute('markerWidth', String(w * scale));
    marker.setAttribute('markerHeight', String(h * scale));
  });
}
