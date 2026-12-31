/* ==========================================================================
   Visual 7 スタイル（クラシック系）造形プロファイル（ARC-MERMAID-009, DD-MERMAID-106）
   ・スタイル 1〜7: Pastel Shapes / 2-Tier Cards / Vibrant Circles / Editorial Cream /
     Swiss Grid / Neon Horizon / Deco Gold
   ========================================================================== */
// @ts-nocheck
import { safeMod } from '../../utils/safe-math';
import {
  CIRCLE_DARK_TEXT_FILLS,
  getEffectiveVisualPalette,
  state
} from '../../ui/state';
import { getDiagramSpec, VISUAL_NODE_LABEL_WEIGHT } from '../mermaid-config';
import {
  createSvgElement,
  hasUserStyle,
  hasUserTextColor
} from '../svg-helpers';
import {
  applyGroupedNodeShadow,
  eachVisualNode,
  paintEdges,
  paintNodeLabels,
  paintNodeShapes
} from './style-primitives';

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
          rect.style.setProperty('fill', `url(#vis-g-sky-${uid})`, 'important');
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
        const points = (polygon.getAttribute('points') || '').trim();
        const pointCount = points ? points.split(/\s+/).length : 0;
        if (pointCount <= 5) {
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
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w <= 10 || h <= 10) return;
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
  const capFill = capGradients[safeMod(idx, capGradients.length, 0)];
  if (capFill) {
    cap.style.setProperty('fill', capFill, 'important');
  }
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
  // 鳩羽紫（4 色目）と深い紫（6 色目）が隣り合うと見分けにくいため、間に墨色を挟む
  const circlePalette = ['#D45D53', '#7EA6BF', '#ECB674', '#967B9E', '#3D464D', '#6D597A'];
  const shadowNodes = new Set<Element>();

  svg.querySelectorAll('g.node:not(.statediagram-cluster)').forEach((g, idx) => {
    const rect = g.querySelector('rect.basic, rect.label-container') || g.querySelector('rect');
    const color = circlePalette[safeMod(idx, circlePalette.length, 0)];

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
      const color = circlePalette[safeMod(idx, circlePalette.length, 0)];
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
