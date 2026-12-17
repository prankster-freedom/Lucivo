/* ==========================================================================
   Visual 7 スタイル造形プロファイルとクラスター装飾同期契約（ARC-MERMAID-009, DD-MERMAID-106）
   ・スタイルごとのノード/エッジ/クラスター造形を独立管理
   ・syncClusterDecorations() によりレイアウト伸縮層とスタイル装飾層を疎結合に保つ
   ========================================================================== */
// @ts-nocheck
import type { ClusterBoxRect } from '../core/contracts';
import {
  CIRCLE_DARK_TEXT_FILLS,
  getEffectiveVisualPalette,
  state
} from '../../ui/state';
import { getDiagramSpec, VISUAL_NODE_LABEL_WEIGHT } from '../mermaid-config';
import {
  createSvgElement,
  hasUserStyle,
  hasUserTextColor,
  styleSequenceDiagram
} from '../svg-postprocess';
import { resolveContrastTextColor } from './theme-tokens';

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
    const foH = fo ? parseFloat(fo.getAttribute('height') || '20') : 20;
    const isStateCluster = clusterEl.classList.contains('statediagram-cluster');
    if (isStateCluster) {
      const foW = fo ? parseFloat(fo.getAttribute('width') || '60') : 60;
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
function applyGroupedNodeShadow(svg: Element, targetNodes: Set<Element>, filterUrl: string) {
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

// スタイル 1: Pastel Shapes
export function decorateVisualShapes(svg, uid) {
  const shadowNodes = new Set<Element>();
  svg.querySelectorAll('g.node:not(.statediagram-cluster)').forEach((g, idx) => {
    const rect = g.querySelector('rect.basic, rect.label-container') || g.querySelector('rect');
    const polygon = g.querySelector('polygon');
    const text = (g.textContent || '').toLowerCase();

    g.querySelectorAll('foreignObject div, foreignObject span, foreignObject small, text, .nodeLabel, .stateLabel').forEach(el => {
      if (hasUserTextColor(el)) return;
      el.style.setProperty('color', '#1E293B', 'important');
      el.style.setProperty('fill', '#1E293B', 'important');
      el.style.setProperty('font-weight', String(VISUAL_NODE_LABEL_WEIGHT.shapes), 'important');
    });

    if (rect) {
      if (!hasUserStyle(rect, 'stroke')) {
        rect.style.setProperty('stroke', 'none', 'important');
      }
      shadowNodes.add(g);

      if (!hasUserStyle(rect, 'fill')) {
        if (idx === 0 || text.includes('client') || text.includes('start') || text.includes('standby')) {
          rect.setAttribute('rx', '9999');
          rect.setAttribute('ry', '9999');
          rect.style.setProperty('fill', '#FFFFFF', 'important');
        } else if (text.includes('terminal') || text.includes('landing') || text.includes('end') || text.includes('終了')) {
          rect.setAttribute('rx', '9999');
          rect.setAttribute('ry', '9999');
          rect.style.setProperty('fill', `url(#vis-g-lime-${uid})`, 'important');
        } else {
          rect.setAttribute('rx', '10');
          rect.setAttribute('ry', '10');
          rect.style.setProperty('fill', `url(#vis-g-amber-${uid})`, 'important');
        }
      }
    }

    if (polygon) {
      if (!hasUserStyle(polygon, 'stroke')) {
        polygon.style.setProperty('stroke', 'none', 'important');
      }
      shadowNodes.add(g);
      if (!hasUserStyle(polygon, 'fill')) {
        const points = polygon.getAttribute('points') || '';
        if (points.split(' ').length <= 5) {
          polygon.style.setProperty('fill', `url(#vis-g-aqua-${uid})`, 'important');
        } else {
          polygon.style.setProperty('fill', `url(#vis-g-coral-${uid})`, 'important');
        }
      }
    }
  });
  applyGroupedNodeShadow(svg, shadowNodes, `url(#vis-soft-shadow-${uid})`);

  const edgeColor = getDiagramSpec(true).edgeStroke;
  svg.querySelectorAll('.edgePath path.path, path.flowchart-link, path.transition').forEach(p => {
    if (!hasUserStyle(p, 'stroke')) {
      p.style.setProperty('stroke', edgeColor, 'important');
    }
    if (!hasUserStyle(p, 'stroke-width')) {
      p.style.setProperty('stroke-width', '2px', 'important');
    }
    p.style.setProperty('stroke-dasharray', 'none', 'important');
  });
  svg.querySelectorAll('marker path').forEach(m => {
    m.style.setProperty('fill', edgeColor, 'important');
    m.style.setProperty('stroke', edgeColor, 'important');
  });
}

// スタイル 2: 2-Tier Cards
export function decorateVisualCardNode(g: Element, _uid: string, capGradients: string[], stepLabel: (n: number) => string, nextIdx: () => number, shadowNodes?: Set<Element>) {
  const rect = g.querySelector('rect.basic, rect.label-container') || g.querySelector('rect');
  if (!rect) return;

  const styleCardLabels = () => {
    g.querySelectorAll('foreignObject div, foreignObject span, foreignObject small, text, .nodeLabel, .stateLabel').forEach((el: any) => {
      if (hasUserTextColor(el)) return;
      el.style.setProperty('color', '#0F172A', 'important');
      el.style.setProperty('fill', '#0F172A', 'important');
      el.style.setProperty('font-weight', String(VISUAL_NODE_LABEL_WEIGHT.cards), 'important');
    });
  };

  if (hasUserStyle(rect, 'fill') || hasUserStyle(rect, 'stroke')) {
    if (shadowNodes) shadowNodes.add(g);
    styleCardLabels();
    return;
  }

  const x = parseFloat(rect.getAttribute('x') || '0');
  const y = parseFloat(rect.getAttribute('y') || '0');
  const w = parseFloat(rect.getAttribute('width') || '0');
  const h = parseFloat(rect.getAttribute('height') || '0');
  if (w <= 10 || h <= 10) return;
  const idx = nextIdx();

  rect.setAttribute('rx', '12');
  rect.setAttribute('ry', '12');
  (rect as HTMLElement).style.setProperty('fill', '#FFFFFF', 'important');
  (rect as HTMLElement).style.setProperty('stroke', '#E2E8F0', 'important');
  (rect as HTMLElement).style.setProperty('stroke-width', '1.5px', 'important');
  if (shadowNodes) shadowNodes.add(g);

  const cap = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  cap.setAttribute('x', String(x));
  cap.setAttribute('y', String(y));
  cap.setAttribute('width', String(w));
  const capH = Math.min(24, h * 0.38);
  cap.setAttribute('height', String(capH));
  cap.setAttribute('rx', '12');
  cap.setAttribute('ry', '12');
  cap.style.setProperty('fill', capGradients[idx % capGradients.length], 'important');
  cap.style.setProperty('stroke', 'none', 'important');
  cap.style.setProperty('pointer-events', 'none');
  g.appendChild(cap);

  const label = g.querySelector(':scope > .label');
  if (label) label.setAttribute('transform', `${label.getAttribute('transform') || ''} translate(0, ${capH / 2})`.trim());

  const stepText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  stepText.setAttribute('x', String(x + 10));
  stepText.setAttribute('y', String(y + capH - 7));
  stepText.setAttribute('fill', '#FFFFFF');
  stepText.setAttribute('font-size', '11');
  stepText.setAttribute('font-weight', '800');
  stepText.setAttribute('font-family', '"Plus Jakarta Sans", sans-serif');
  stepText.textContent = stepLabel(idx);
  g.appendChild(stepText);
  styleCardLabels();
}

export function decorateVisualCards(svg, uid) {
  const capGradients = [
    `url(#vis-cap-coral-${uid})`,
    `url(#vis-cap-gold-${uid})`,
    `url(#vis-cap-violet-${uid})`,
    `url(#vis-cap-teal-${uid})`
  ];
  const stepLabel = (n: number): string => (n < 26 ? '' : stepLabel(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));
  let cardCount = 0;
  const nodePos = (g: Element) => {
    const m = /translate\(\s*([-\d.]+)[\s,]+([-\d.]+)\s*\)/.exec(g.getAttribute('transform') || '');
    return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]) } : { x: 0, y: 0 };
  };
  const orderedNodes = Array.from(svg.querySelectorAll('g.node:not(.statediagram-cluster)'))
    .map((g: any) => ({ g, pos: nodePos(g) }))
    .sort((a, b) => (a.pos.y - b.pos.y) || (a.pos.x - b.pos.x))
    .map(item => item.g);

  const shadowNodes = new Set<Element>();
  orderedNodes.forEach(g => decorateVisualCardNode(g, uid, capGradients, stepLabel, () => cardCount++, shadowNodes));
  applyGroupedNodeShadow(svg, shadowNodes, `url(#vis-card-shadow-${uid})`);

  const edgeColor = getDiagramSpec(true).edgeStroke;
  svg.querySelectorAll('.edgePath path.path, path.flowchart-link, path.transition').forEach(p => {
    if (!hasUserStyle(p, 'stroke')) p.style.setProperty('stroke', edgeColor, 'important');
    if (!hasUserStyle(p, 'stroke-width')) p.style.setProperty('stroke-width', '2px', 'important');
  });
}

// スタイル 3: Vibrant Circles & Dots
export function decorateVisualCircles(svg, uid) {
  const circlePalette = ['#D45D53', '#7EA6BF', '#ECB674', '#7D9763', '#6D597A', '#3D464D'];
  const shadowNodes = new Set<Element>();

  svg.querySelectorAll('g.node:not(.statediagram-cluster)').forEach((g, idx) => {
    const rect = g.querySelector('rect.basic, rect.label-container') || g.querySelector('rect');
    const color = circlePalette[idx % circlePalette.length];

    if (rect) {
      rect.setAttribute('rx', '9999');
      rect.setAttribute('ry', '9999');
      if (!hasUserStyle(rect, 'fill')) {
        rect.style.setProperty('fill', color, 'important');
      }
      if (!hasUserStyle(rect, 'stroke')) {
        rect.style.setProperty('stroke', '#FFFFFF', 'important');
        rect.style.setProperty('stroke-width', '2.5px', 'important');
      }
      shadowNodes.add(g);
    }
    const polygon = g.querySelector('polygon');
    if (polygon) {
      if (!hasUserStyle(polygon, 'fill')) {
        polygon.style.setProperty('fill', color, 'important');
      }
      if (!hasUserStyle(polygon, 'stroke')) {
        polygon.style.setProperty('stroke', '#FFFFFF', 'important');
        polygon.style.setProperty('stroke-width', '2.5px', 'important');
      }
      shadowNodes.add(g);
    }

    const textColor = CIRCLE_DARK_TEXT_FILLS.includes(color) ? '#3B2A0E' : '#FFFFFF';
    g.querySelectorAll('foreignObject div, foreignObject span, foreignObject small, text, .nodeLabel, .stateLabel').forEach(el => {
      if (hasUserTextColor(el)) return;
      el.style.setProperty('color', textColor, 'important');
      el.style.setProperty('fill', textColor, 'important');
      el.style.setProperty('font-weight', String(VISUAL_NODE_LABEL_WEIGHT.circles), 'important');
    });
  });
  applyGroupedNodeShadow(svg, shadowNodes, `url(#vis-soft-shadow-${uid})`);

  svg.querySelectorAll('.edgePath path.path, path.flowchart-link, path.transition').forEach((p, idx) => {
    if (!hasUserStyle(p, 'stroke')) {
      const color = circlePalette[idx % circlePalette.length];
      p.style.setProperty('stroke', color, 'important');
      p.style.setProperty('stroke-width', '4px', 'important');
      p.style.setProperty('stroke-linecap', 'round', 'important');
      p.style.setProperty('stroke-dasharray', '0 9', 'important');
    }
  });
  svg.querySelectorAll('marker path').forEach(m => {
    m.style.setProperty('fill', '#7EA6BF', 'important');
  });
}

// スタイル 4: Editorial Cream
export function decorateVisualEditorial(svg, uid) {
  const shadowNodes = new Set<Element>();
  svg.querySelectorAll('g.node:not(.statediagram-cluster)').forEach((g, idx) => {
    const rect = g.querySelector('rect.basic, rect.label-container') || g.querySelector('rect');
    const text = (g.textContent || '').toLowerCase();
    if (rect && parseFloat(rect.getAttribute('height') || 0) <= 10) return;

    if (rect) {
      if (!hasUserStyle(rect, 'fill') && !hasUserStyle(rect, 'stroke')) {
        if (idx === 0 || text.includes('start') || text.includes('client')) {
          rect.setAttribute('rx', '9999');
          rect.setAttribute('ry', '9999');
          rect.style.setProperty('fill', '#FFFFFF', 'important');
          rect.style.setProperty('stroke', '#E29578', 'important');
          rect.style.setProperty('stroke-width', '3px', 'important');
        } else if (text.includes('type') || text.includes('terminat') || text.includes('landing') || text.includes('docking')) {
          rect.setAttribute('rx', '8');
          rect.setAttribute('ry', '8');
          rect.style.setProperty('fill', '#D68C8C', 'important');
          rect.style.setProperty('stroke', 'none', 'important');
          g.querySelectorAll('foreignObject div, foreignObject span, text').forEach(el => {
            if (hasUserTextColor(el)) return;
            el.style.setProperty('color', '#FFFFFF', 'important');
            el.style.setProperty('fill', '#FFFFFF', 'important');
          });
          return;
        } else {
          rect.setAttribute('rx', '9999');
          rect.setAttribute('ry', '9999');
          rect.style.setProperty('fill', '#FFFFFF', 'important');
          rect.style.setProperty('stroke', 'none', 'important');
          shadowNodes.add(g);
        }
      } else {
        if (!hasUserStyle(rect, 'fill')) {
          rect.style.setProperty('fill', '#FFFFFF', 'important');
        }
        if (!hasUserStyle(rect, 'stroke')) {
          rect.style.setProperty('stroke', 'none', 'important');
        }
        shadowNodes.add(g);
      }
    }

    g.querySelectorAll('foreignObject div, foreignObject span, foreignObject small, text, .nodeLabel, .stateLabel').forEach(el => {
      if (hasUserTextColor(el)) return;
      el.style.setProperty('color', '#2B2D42', 'important');
      el.style.setProperty('fill', '#2B2D42', 'important');
      el.style.setProperty('font-weight', String(VISUAL_NODE_LABEL_WEIGHT.editorial), 'important');
    });
  });
  applyGroupedNodeShadow(svg, shadowNodes, `url(#vis-soft-shadow-${uid})`);

  svg.querySelectorAll('.edgePath path.path, path.flowchart-link, path.transition').forEach(p => {
    if (!hasUserStyle(p, 'stroke')) {
      p.style.setProperty('stroke', '#8FA876', 'important');
      p.style.setProperty('stroke-width', '3.5px', 'important');
      p.style.setProperty('stroke-dasharray', 'none', 'important');
    }
  });
  svg.querySelectorAll('marker path').forEach(m => {
    m.style.setProperty('fill', '#8FA876', 'important');
    m.style.setProperty('stroke', '#8FA876', 'important');
  });
}

function eachVisualNode(svg, fn: (g: Element, shape: Element | null, idx: number) => void) {
  let idx = 0;
  svg.querySelectorAll('g.node:not(.statediagram-cluster)').forEach(g => {
    const shape = g.querySelector('rect.basic, rect.label-container') || g.querySelector('rect') || g.querySelector('polygon, path.basic, circle, ellipse');
    if (shape && shape.tagName === 'rect' && parseFloat(shape.getAttribute('height') || '99') <= 10) return;
    fn(g, shape, idx++);
  });
}

function paintNodeLabels(g: Element, color: string, weight: number) {
  g.querySelectorAll('foreignObject div, foreignObject span, foreignObject small, text, .nodeLabel, .stateLabel').forEach(el => {
    if (hasUserTextColor(el)) return;
    el.style.setProperty('color', color, 'important');
    el.style.setProperty('fill', color, 'important');
    el.style.setProperty('font-weight', String(weight), 'important');
  });
}

function paintNodeShapes(g: Element, fill: string, stroke: string, strokeWidth: string, radius: string | null) {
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

function paintEdges(svg, color: string, width: string, extra: Record<string, string> = {}) {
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

// スタイル 5: Swiss Grid
export function decorateVisualSwiss(svg, _uid) {
  const isDark = state.appearance === 'dark';
  const hasCustomTone = Boolean(state.tone && state.tone !== 'default');
  const palette = getEffectiveVisualPalette('swiss', state.appearance);
  const ink = hasCustomTone ? palette[1] : (isDark ? '#F2F2F2' : '#1A1A1A');
  const red = hasCustomTone ? palette[0] : (isDark ? '#FF5A4E' : '#D52B1E');
  const paper = isDark ? '#161616' : '#FFFFFF';
  const labelInk = isDark ? '#F2F2F2' : '#1A1A1A';
  svg.querySelectorAll('g.cluster rect, g.statediagram-cluster rect').forEach(r => {
    r.setAttribute('rx', '0');
    r.setAttribute('ry', '0');
    r.style.setProperty('stroke', ink, 'important');
    r.style.setProperty('stroke-width', '2px', 'important');
  });
  eachVisualNode(svg, (g, _shape, idx) => {
    if (idx === 0) {
      paintNodeShapes(g, red, red, '2px', '0');
      paintNodeLabels(g, '#FFFFFF', VISUAL_NODE_LABEL_WEIGHT.swiss);
    } else {
      paintNodeShapes(g, paper, ink, '2px', '0');
      paintNodeLabels(g, labelInk, VISUAL_NODE_LABEL_WEIGHT.swiss);
    }
  });
  paintEdges(svg, ink, '2.25px', { 'stroke-dasharray': 'none', 'stroke-linecap': 'square' });
}

// スタイル 6: Neon Horizon
export function decorateVisualSynthwave(svg, uid) {
  const isDark = state.appearance === 'dark';
  const hasCustomTone = Boolean(state.tone && state.tone !== 'default');
  const palette = getEffectiveVisualPalette('synthwave', state.appearance);
  const neon = hasCustomTone
    ? [palette[0], palette[2], palette[1], palette[3]]
    : (isDark ? ['#FF4FD8', '#22E1FF', '#B48CFF', '#FFB347'] : ['#D6249F', '#0E8FB0', '#7B2FF7', '#F2702A']);
  const nodeFill = isDark ? '#14082E' : '#1C0F3A';
  const defs = svg.querySelector('defs');
  defs?.insertAdjacentHTML('beforeend', `
    <filter id="vis-neon-glow-${uid}" x="-30%" y="-40%" width="160%" height="180%">
      <feDropShadow dx="0" dy="0" stdDeviation="${isDark ? 4.5 : 3}" flood-color="${neon[0]}" flood-opacity="${isDark ? 0.8 : 0.45}" />
    </filter>`);

  svg.querySelectorAll('g.cluster, g.statediagram-cluster').forEach(cluster => {
    const outerRect = cluster.querySelector('rect.outer') || cluster.querySelector('rect');
    if (!outerRect) return;
    outerRect.setAttribute('rx', '0');
    outerRect.setAttribute('ry', '0');
    outerRect.style.setProperty('stroke', neon[1], 'important');
    outerRect.style.setProperty('stroke-width', '1.8px', 'important');
    outerRect.style.setProperty('stroke-dasharray', '8 4', 'important');
  });

  const glowNodes = new Set<Element>();
  eachVisualNode(svg, (g, _shape, idx) => {
    const accent = neon[idx % 2 === 0 ? 0 : 1];
    const barColor = neon[idx % 2 === 0 ? 1 : 0];
    paintNodeShapes(g, nodeFill, accent, '2.25px', '0');
    paintNodeLabels(g, '#FFFFFF', VISUAL_NODE_LABEL_WEIGHT.synthwave);
    const rect = g.querySelector('rect.basic, rect.label-container') || g.querySelector('rect');
    if (rect && !rect.closest('foreignObject') && !g.querySelector('line.sw-node-laser')) {
      const x = parseFloat(rect.getAttribute('x') || '0');
      const y = parseFloat(rect.getAttribute('y') || '0');
      const w = parseFloat(rect.getAttribute('width') || '0');
      if (w > 12) {
        const laser = createSvgElement('line', {
          class: 'sw-node-laser',
          x1: String(x + 2),
          y1: String(y + 3),
          x2: String(x + w - 2),
          y2: String(y + 3),
          stroke: barColor,
          'stroke-width': '2',
          'stroke-opacity': '0.9',
          'pointer-events': 'none'
        });
        rect.insertAdjacentElement('afterend', laser);
      }
    }
    glowNodes.add(g);
  });
  applyGroupedNodeShadow(svg, glowNodes, `url(#vis-neon-glow-${uid})`);
  paintEdges(svg, neon[1], '2.5px', { 'stroke-dasharray': 'none', 'stroke-linecap': 'square' });
}

// スタイル 7: Deco Gold
export function decorateVisualDeco(svg, uid) {
  const isDark = state.appearance === 'dark';
  const hasCustomTone = Boolean(state.tone && state.tone !== 'default');
  const palette = getEffectiveVisualPalette('deco', state.appearance);
  const primary = hasCustomTone ? palette[0] : (isDark ? '#243352' : '#1B2A4A');
  const gold = hasCustomTone ? palette[1] : (isDark ? '#E3C06B' : '#B08D3C');
  const cardBg = isDark ? '#141922' : '#FFFDF6';
  const cardText = isDark ? '#F5EFE0' : '#1B2A4A';

  svg.querySelectorAll('g.cluster, g.statediagram-cluster').forEach(cluster => {
    const outerRect = cluster.querySelector('rect.outer') || cluster.querySelector('rect');
    if (!outerRect) return;
    outerRect.setAttribute('rx', '0');
    outerRect.setAttribute('ry', '0');
    outerRect.style.setProperty('stroke', gold, 'important');
    outerRect.style.setProperty('stroke-width', '2px', 'important');
    const x = parseFloat(outerRect.getAttribute('x') || '0');
    const y = parseFloat(outerRect.getAttribute('y') || '0');
    const w = parseFloat(outerRect.getAttribute('width') || '0');
    const h = parseFloat(outerRect.getAttribute('height') || '0');
    if (w > 16 && h > 16 && !cluster.querySelector('rect.deco-inner-frame')) {
      const inner = createSvgElement('rect', {
        class: 'deco-inner-frame',
        x: String(x + 4),
        y: String(y + 4),
        width: String(w - 8),
        height: String(h - 8),
        rx: '0',
        ry: '0',
        fill: 'none',
        stroke: gold,
        'stroke-width': '0.9',
        'stroke-opacity': '0.6',
        'pointer-events': 'none'
      });
      outerRect.insertAdjacentElement('afterend', inner);
    }
  });

  const shadowNodes = new Set<Element>();
  eachVisualNode(svg, (g, _shape, idx) => {
    if (idx === 0) {
      paintNodeShapes(g, primary, gold, '2.25px', '0');
      paintNodeLabels(g, '#F7E9C4', VISUAL_NODE_LABEL_WEIGHT.deco);
    } else {
      paintNodeShapes(g, cardBg, gold, '1.75px', '0');
      paintNodeLabels(g, cardText, VISUAL_NODE_LABEL_WEIGHT.deco);
    }
    const rect = g.querySelector('rect.basic, rect.label-container') || g.querySelector('rect');
    if (rect && !rect.closest('foreignObject') && !g.querySelector('rect.deco-node-inset')) {
      const x = parseFloat(rect.getAttribute('x') || '0');
      const y = parseFloat(rect.getAttribute('y') || '0');
      const w = parseFloat(rect.getAttribute('width') || '0');
      const h = parseFloat(rect.getAttribute('height') || '0');
      if (w > 14 && h > 14) {
        const inset = createSvgElement('rect', {
          class: 'deco-node-inset',
          x: String(x + 3.5),
          y: String(y + 3.5),
          width: String(w - 7),
          height: String(h - 7),
          rx: '0',
          ry: '0',
          fill: 'none',
          stroke: gold,
          'stroke-width': '0.85',
          'stroke-opacity': idx === 0 ? '0.85' : '0.55',
          'pointer-events': 'none'
        });
        rect.insertAdjacentElement('afterend', inset);
      }
    }
    shadowNodes.add(g);
  });
  applyGroupedNodeShadow(svg, shadowNodes, `url(#vis-card-shadow-${uid})`);
  paintEdges(svg, isDark ? gold : primary, '1.75px', { 'stroke-dasharray': 'none', 'stroke-linecap': 'square' });
}

interface ModernStyleNodeConfig {
  styleId: string;
  rx: string;
  strokeWidth: string;
  clusterRx: string;
  clusterDash?: string;
  shadow: boolean;
  highlightFirst?: boolean;
  darkNodeFill?: string;
  lightNodeFill?: string;
  darkClusterFill?: string;
  lightClusterFill?: string;
  ornament?: 'glassmorphism' | 'bento' | 'neumorphism' | 'cyberpunk' | 'cottagecore' | 'pixel' | 'minimalism' | 'japandi' | 'wabisabi';
}

function decorateNodeOrnament(
  g: Element,
  rect: Element,
  kind: NonNullable<ModernStyleNodeConfig['ornament']>,
  stroke: string,
  secondary: string,
  isDark: boolean,
  isFirstHighlighted: boolean
): void {
  const x = parseFloat(rect.getAttribute('x') || '0');
  const y = parseFloat(rect.getAttribute('y') || '0');
  const w = parseFloat(rect.getAttribute('width') || '0');
  const h = parseFloat(rect.getAttribute('height') || '0');
  if (w < 18 || h < 16) return;

  if (kind === 'japandi' && !g.querySelector('line.jp-node-joinery')) {
    const bar = createSvgElement('line', {
      class: 'jp-node-joinery',
      x1: String(x + 8),
      y1: String(y + 3.5),
      x2: String(x + w - 8),
      y2: String(y + 3.5),
      stroke: isFirstHighlighted ? 'rgba(255,255,255,0.65)' : secondary,
      'stroke-width': '2',
      'stroke-opacity': '0.78',
      'pointer-events': 'none'
    });
    rect.insertAdjacentElement('afterend', bar);
  } else if (kind === 'wabisabi' && !g.querySelector('path.ws-node-kintsugi')) {
    const kintsugi = createSvgElement('path', {
      class: 'ws-node-kintsugi',
      d: `M${x + w - 16} ${y + 1.5} L${x + w - 9} ${y + 7} L${x + w - 1.5} ${y + 9}`,
      fill: 'none',
      stroke: isFirstHighlighted ? 'rgba(255,255,255,0.72)' : secondary,
      'stroke-width': '1.5',
      'stroke-linecap': 'round',
      'stroke-opacity': '0.82',
      'pointer-events': 'none'
    });
    rect.insertAdjacentElement('afterend', kintsugi);
  } else if (kind === 'minimalism' && !g.querySelector('line.mn-node-index')) {
    const rule = createSvgElement('line', {
      class: 'mn-node-index',
      x1: String(x + 1),
      y1: String(y + 3),
      x2: String(x + Math.min(20, w - 4)),
      y2: String(y + 3),
      stroke,
      'stroke-width': '2.2',
      'pointer-events': 'none'
    });
    rect.insertAdjacentElement('afterend', rule);
  } else if (kind === 'glassmorphism' && !g.querySelector('line.gm-node-specular')) {
    const spec = createSvgElement('line', {
      class: 'gm-node-specular',
      x1: String(x + 9),
      y1: String(y + 2.5),
      x2: String(x + w - 9),
      y2: String(y + 2.5),
      stroke: '#FFFFFF',
      'stroke-width': '1.6',
      'stroke-linecap': 'round',
      'stroke-opacity': isDark ? '0.52' : '0.9',
      'pointer-events': 'none'
    });
    rect.insertAdjacentElement('afterend', spec);
  } else if (kind === 'bento' && !g.querySelector('rect.bento-node-chip')) {
    const chip = createSvgElement('rect', {
      class: 'bento-node-chip',
      x: String(x + 7),
      y: String(y + 4.5),
      width: '14',
      height: '3.5',
      rx: '1.75',
      ry: '1.75',
      fill: isFirstHighlighted ? 'rgba(255,255,255,0.78)' : stroke,
      'fill-opacity': '0.88',
      'pointer-events': 'none'
    });
    rect.insertAdjacentElement('afterend', chip);
  } else if (kind === 'neumorphism' && !g.querySelector('rect.nm-node-bevel')) {
    const bevel = createSvgElement('rect', {
      class: 'nm-node-bevel',
      x: String(x + 2.5),
      y: String(y + 2.5),
      width: String(w - 5),
      height: String(h - 5),
      rx: '13',
      ry: '13',
      fill: 'none',
      stroke: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.82)',
      'stroke-width': '1.2',
      'pointer-events': 'none'
    });
    rect.insertAdjacentElement('afterend', bevel);
  } else if (kind === 'cyberpunk' && !g.querySelector('path.cp-node-hud')) {
    const br = createSvgElement('path', {
      class: 'cp-node-hud',
      d: `M${x + 3} ${y + 10} V${y + 3} H${x + 11} M${x + w - 11} ${y + h - 3} H${x + w - 3} V${y + h - 10}`,
      fill: 'none',
      stroke: isFirstHighlighted ? '#FFFFFF' : secondary,
      'stroke-width': '1.8',
      'pointer-events': 'none'
    });
    rect.insertAdjacentElement('afterend', br);
  } else if (kind === 'cottagecore' && !g.querySelector('rect.cc-node-stitch')) {
    const stitch = createSvgElement('rect', {
      class: 'cc-node-stitch',
      x: String(x + 3.5),
      y: String(y + 3.5),
      width: String(w - 7),
      height: String(h - 7),
      rx: '10',
      ry: '10',
      fill: 'none',
      stroke: isFirstHighlighted ? 'rgba(255,255,255,0.68)' : stroke,
      'stroke-width': '1',
      'stroke-dasharray': '3 2.5',
      'stroke-opacity': '0.72',
      'pointer-events': 'none'
    });
    rect.insertAdjacentElement('afterend', stitch);
  } else if (kind === 'pixel' && !g.querySelector('rect.px-node-shadow')) {
    // SVG filter を使わない整数ピクセル・ハードオフセット影（NO_SHADOW_STYLES 契約維持）
    const hardShadow = createSvgElement('rect', {
      class: 'px-node-shadow',
      x: String(x + 3.5),
      y: String(y + 3.5),
      width: String(w),
      height: String(h),
      rx: '0',
      ry: '0',
      fill: isDark ? '#07070D' : '#2B2B2B',
      'fill-opacity': isDark ? '0.85' : '0.78',
      'pointer-events': 'none'
    });
    rect.insertAdjacentElement('beforebegin', hardShadow);
  }
}

function decorateVisualModernProfile(svg, uid, cfg: ModernStyleNodeConfig) {
  const isDark = state.appearance === 'dark';
  const palette = getEffectiveVisualPalette(cfg.styleId, state.appearance);
  const primary = palette[0];
  const secondary = palette[1] || primary;
  const cardBg = isDark ? (cfg.darkNodeFill || '#1E2430') : (cfg.lightNodeFill || '#FFFFFF');
  const cardText = resolveContrastTextColor(cardBg);
  const firstText = resolveContrastTextColor(primary);

  svg.querySelectorAll('g.cluster, g.statediagram-cluster').forEach(cluster => {
    const outerRect = cluster.querySelector('rect.outer') || cluster.querySelector('rect');
    if (outerRect) {
      outerRect.setAttribute('rx', cfg.clusterRx);
      outerRect.setAttribute('ry', cfg.clusterRx);
      outerRect.style.setProperty('fill', isDark ? (cfg.darkClusterFill || 'rgba(20, 24, 34, 0.55)') : (cfg.lightClusterFill || 'rgba(255, 255, 255, 0.72)'), 'important');
      outerRect.style.setProperty('stroke', secondary, 'important');
      outerRect.style.setProperty('stroke-width', cfg.strokeWidth, 'important');
      if (cfg.clusterDash) outerRect.style.setProperty('stroke-dasharray', cfg.clusterDash, 'important');

      const cx = parseFloat(outerRect.getAttribute('x') || '0');
      const cy = parseFloat(outerRect.getAttribute('y') || '0');
      const cw = parseFloat(outerRect.getAttribute('width') || '0');
      const ch = parseFloat(outerRect.getAttribute('height') || '0');
      if (cfg.ornament === 'japandi' && cw > 24 && !cluster.querySelector('line.jp-cluster-kamoi')) {
        const kamoi = createSvgElement('line', {
          class: 'jp-cluster-kamoi',
          x1: String(cx + 10),
          y1: String(cy + 4),
          x2: String(cx + cw - 10),
          y2: String(cy + 4),
          stroke: secondary,
          'stroke-width': '2',
          'stroke-opacity': '0.65',
          'pointer-events': 'none'
        });
        outerRect.insertAdjacentElement('afterend', kamoi);
      } else if (cfg.ornament === 'cyberpunk' && cw > 24 && ch > 24 && !cluster.querySelector('path.cp-cluster-hud')) {
        const hud = createSvgElement('path', {
          class: 'cp-cluster-hud',
          d: `M${cx + 4} ${cy + 14} V${cy + 4} H${cx + 14} M${cx + cw - 14} ${cy + ch - 4} H${cx + cw - 4} V${cy + ch - 14}`,
          fill: 'none',
          stroke: primary,
          'stroke-width': '2',
          'pointer-events': 'none'
        });
        outerRect.insertAdjacentElement('afterend', hud);
      }
    }
  });

  const shadowNodes = new Set<Element>();
  const weight = VISUAL_NODE_LABEL_WEIGHT[cfg.styleId] || 600;
  eachVisualNode(svg, (g, _shape, idx) => {
    const stroke = palette[idx % palette.length];
    const isFirstHighlighted = Boolean(cfg.highlightFirst && idx === 0);
    if (isFirstHighlighted) {
      paintNodeShapes(g, primary, stroke, cfg.strokeWidth, cfg.rx);
      paintNodeLabels(g, firstText, weight);
    } else {
      paintNodeShapes(g, cardBg, stroke, cfg.strokeWidth, cfg.rx);
      paintNodeLabels(g, cardText, weight);
    }
    if (cfg.ornament) {
      const rect = g.querySelector('rect.basic, rect.label-container') || g.querySelector('rect');
      if (rect && !rect.closest('foreignObject')) {
        decorateNodeOrnament(g, rect, cfg.ornament, stroke, secondary, isDark, isFirstHighlighted);
      }
    }
    if (cfg.shadow) shadowNodes.add(g);
  });
  if (cfg.shadow) {
    applyGroupedNodeShadow(svg, shadowNodes, `url(#vis-card-shadow-${uid})`);
  }
  const edgeColor = isDark ? getDiagramSpec(true).edgeStroke : secondary;
  const edgeAttrs = cfg.ornament === 'pixel' || cfg.ornament === 'cyberpunk' || cfg.ornament === 'minimalism'
    ? { 'stroke-dasharray': 'none', 'stroke-linecap': 'square' }
    : { 'stroke-dasharray': 'none' };
  paintEdges(svg, edgeColor, cfg.ornament === 'minimalism' ? '1.35px' : cfg.ornament === 'pixel' ? '2.25px' : '1.75px', edgeAttrs);
}

export function decorateVisualGlassmorphism(svg, uid) {
  decorateVisualModernProfile(svg, uid, {
    styleId: 'glassmorphism',
    rx: '14',
    strokeWidth: '1.75px',
    clusterRx: '18',
    shadow: true,
    lightNodeFill: '#F8FAFF',
    darkNodeFill: '#1B2242',
    lightClusterFill: 'rgba(255, 255, 255, 0.58)',
    darkClusterFill: 'rgba(23, 28, 54, 0.62)',
    ornament: 'glassmorphism'
  });
}

export function decorateVisualBento(svg, uid) {
  decorateVisualModernProfile(svg, uid, {
    styleId: 'bento',
    rx: '14',
    strokeWidth: '1.65px',
    clusterRx: '18',
    shadow: false,
    highlightFirst: true,
    lightNodeFill: '#FFFFFF',
    darkNodeFill: '#1E1E24',
    lightClusterFill: '#F5F5F7',
    darkClusterFill: '#16161A',
    ornament: 'bento'
  });
}

export function decorateVisualNeumorphism(svg, uid) {
  decorateVisualModernProfile(svg, uid, {
    styleId: 'neumorphism',
    rx: '16',
    strokeWidth: '1.4px',
    clusterRx: '20',
    shadow: true,
    lightNodeFill: '#E0E5EC',
    darkNodeFill: '#23272F',
    lightClusterFill: '#E6EAF0',
    darkClusterFill: '#1E222A',
    ornament: 'neumorphism'
  });
}

export function decorateVisualCyberpunk(svg, uid) {
  decorateVisualModernProfile(svg, uid, {
    styleId: 'cyberpunk',
    rx: '0',
    strokeWidth: '2.25px',
    clusterRx: '0',
    clusterDash: '10 4',
    shadow: false,
    highlightFirst: true,
    lightNodeFill: '#F5FBFC',
    darkNodeFill: '#0E1529',
    lightClusterFill: 'rgba(237, 247, 250, 0.84)',
    darkClusterFill: 'rgba(10, 16, 32, 0.82)',
    ornament: 'cyberpunk'
  });
}

export function decorateVisualCottagecore(svg, uid) {
  decorateVisualModernProfile(svg, uid, {
    styleId: 'cottagecore',
    rx: '14',
    strokeWidth: '1.75px',
    clusterRx: '18',
    clusterDash: '5 3',
    shadow: true,
    lightNodeFill: '#FFFDF7',
    darkNodeFill: '#29241C',
    lightClusterFill: '#FBF6EA',
    darkClusterFill: 'rgba(37, 33, 26, 0.72)',
    ornament: 'cottagecore'
  });
}

export function decorateVisualPixel(svg, uid) {
  decorateVisualModernProfile(svg, uid, {
    styleId: 'pixel',
    rx: '0',
    strokeWidth: '2.5px',
    clusterRx: '0',
    clusterDash: '4 4',
    shadow: false,
    highlightFirst: true,
    lightNodeFill: '#FFFFFF',
    darkNodeFill: '#1C1C2A',
    lightClusterFill: '#F7F4E8',
    darkClusterFill: '#151520',
    ornament: 'pixel'
  });
}

export function decorateVisualMinimalism(svg, uid) {
  decorateVisualModernProfile(svg, uid, {
    styleId: 'minimalism',
    rx: '0',
    strokeWidth: '1.15px',
    clusterRx: '0',
    shadow: false,
    lightNodeFill: '#FFFFFF',
    darkNodeFill: '#141417',
    lightClusterFill: '#FAFAFA',
    darkClusterFill: '#101012',
    ornament: 'minimalism'
  });
}

export function decorateVisualJapandi(svg, uid) {
  decorateVisualModernProfile(svg, uid, {
    styleId: 'japandi',
    rx: '6',
    strokeWidth: '1.5px',
    clusterRx: '8',
    shadow: false,
    highlightFirst: true,
    lightNodeFill: '#FCFBF8',
    darkNodeFill: '#24231E',
    lightClusterFill: '#F6F3EC',
    darkClusterFill: 'rgba(34, 33, 29, 0.76)',
    ornament: 'japandi'
  });
}

export function decorateVisualWabisabi(svg, uid) {
  decorateVisualModernProfile(svg, uid, {
    styleId: 'wabisabi',
    rx: '8',
    strokeWidth: '1.5px',
    clusterRx: '10',
    clusterDash: '10 4 3 4',
    shadow: false,
    highlightFirst: true,
    lightNodeFill: '#FAF7F1',
    darkNodeFill: '#221F1B',
    lightClusterFill: '#F4EFE6',
    darkClusterFill: 'rgba(33, 30, 26, 0.76)',
    ornament: 'wabisabi'
  });
}

export function fixMarkerScale(svg) {
  const scale = 1.6;
  svg.querySelectorAll('marker').forEach(marker => {
    if (marker.getAttribute('markerUnits') === 'userSpaceOnUse') return;
    const w = parseFloat(marker.getAttribute('markerWidth') || 3);
    const h = parseFloat(marker.getAttribute('markerHeight') || 3);
    if (!marker.getAttribute('viewBox')) marker.setAttribute('viewBox', `0 0 ${w} ${h}`);
    marker.setAttribute('markerUnits', 'userSpaceOnUse');
    marker.setAttribute('markerWidth', String(w * scale));
    marker.setAttribute('markerHeight', String(h * scale));
  });
}

export function decorateVisualSequence(svg, styleMode, visualSpec, uid) {
  const actorOrder = [];
  svg.querySelectorAll('rect.actor').forEach(rect => {
    const name = rect.getAttribute('name') || '';
    if (!actorOrder.includes(name)) actorOrder.push(name);
    const idx = actorOrder.indexOf(name);
    rect.setAttribute('rx', '10');
    rect.setAttribute('ry', '10');
    rect.setAttribute('filter', `url(#vis-soft-shadow-${uid})`);
    if (styleMode === 'shapes') {
      rect.style.setProperty('fill', `url(#vis-g-amber-${uid})`, 'important');
      rect.style.setProperty('stroke', 'none', 'important');
    } else if (styleMode === 'circles') {
      rect.style.setProperty('fill', ['#7EA6BF', '#D45D53', '#7D9763', '#ECB674'][idx % 4], 'important');
      rect.style.setProperty('stroke', '#FFFFFF', 'important');
      rect.style.setProperty('stroke-width', '2px', 'important');
    } else if (styleMode === 'swiss' || styleMode === 'pixel' || styleMode === 'minimalism') {
      rect.setAttribute('rx', '0');
      rect.setAttribute('ry', '0');
      rect.removeAttribute('filter');
      rect.style.setProperty('fill', '#FFFFFF', 'important');
      rect.style.setProperty('stroke', visualSpec.nodeStroke, 'important');
      rect.style.setProperty('stroke-width', styleMode === 'minimalism' ? '1.15px' : styleMode === 'pixel' ? '2.5px' : '2px', 'important');
    } else if (styleMode === 'synthwave' || styleMode === 'cyberpunk') {
      rect.setAttribute('rx', styleMode === 'cyberpunk' ? '0' : '6');
      rect.setAttribute('ry', styleMode === 'cyberpunk' ? '0' : '6');
      rect.style.setProperty('fill', styleMode === 'cyberpunk' ? '#0E1529' : '#1C0F3A', 'important');
      rect.style.setProperty('stroke', styleMode === 'cyberpunk' ? ['#00F0FF', '#FF2A85'][idx % 2] : ['#D6249F', '#0E8FB0'][idx % 2], 'important');
      rect.style.setProperty('stroke-width', '2.5px', 'important');
    } else if (styleMode === 'deco') {
      rect.setAttribute('rx', '2');
      rect.setAttribute('ry', '2');
      rect.style.setProperty('fill', '#FFFDF6', 'important');
      rect.style.setProperty('stroke', '#B08D3C', 'important');
      rect.style.setProperty('stroke-width', '1.75px', 'important');
    } else if (styleMode === 'cottagecore') {
      rect.setAttribute('rx', '14');
      rect.setAttribute('ry', '14');
      rect.style.setProperty('fill', visualSpec.nodeBg || '#FFFDF7', 'important');
      rect.style.setProperty('stroke', visualSpec.nodeStroke, 'important');
      rect.style.setProperty('stroke-width', '1.75px', 'important');
      rect.style.setProperty('stroke-dasharray', '4 2.5', 'important');
    } else if (styleMode === 'japandi' || styleMode === 'wabisabi' || styleMode === 'bento') {
      const rx = styleMode === 'bento' ? '12' : styleMode === 'wabisabi' ? '8' : '6';
      rect.setAttribute('rx', rx);
      rect.setAttribute('ry', rx);
      rect.removeAttribute('filter');
      rect.style.setProperty('fill', visualSpec.nodeBg || '#FFFFFF', 'important');
      rect.style.setProperty('stroke', visualSpec.nodeStroke, 'important');
      rect.style.setProperty('stroke-width', '1.6px', 'important');
    } else {
      rect.style.setProperty('fill', visualSpec.nodeBg || '#FFFFFF', 'important');
      rect.style.setProperty('stroke', visualSpec.nodeStroke, 'important');
      rect.style.setProperty('stroke-width', '1.5px', 'important');
    }
  });
  svg.querySelectorAll('text.actor, text.actor tspan').forEach(el => {
    if (el.closest('.actor-man')) return;
    const onDarkBox = styleMode === 'circles' || styleMode === 'synthwave' || styleMode === 'cyberpunk';
    el.style.setProperty('fill', onDarkBox ? '#FFFFFF' : (styleMode === 'deco' ? '#1B2A4A' : '#1E293B'), 'important');
    if (onDarkBox) el.style.setProperty('font-weight', '700', 'important');
  });
  const isDark = state.appearance === 'dark';
  styleSequenceDiagram(svg, {
    lifeline: visualSpec.lifeline,
    activationBg: visualSpec.activationBg,
    activationBorder: visualSpec.activationBorder,
    signal: visualSpec.edgeStroke,
    numberText: isDark ? '#0F172A' : '#FFFFFF',
    messageText: visualSpec.nodeText
  });
}
