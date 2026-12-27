/* ==========================================================================
   Visual モダン 9 スタイル造形プロファイルとオーナメント定義
   （ARC-MERMAID-009, DD-MERMAID-106）
   ・Glassmorphism / Bento / Neumorphism / Cyberpunk / Cottagecore /
     Pixel / Minimalism / Japandi / Wabi-Sabi
   ========================================================================== */
// @ts-nocheck
import { safeMod } from '../../utils/safe-math';
import {
  getEffectiveVisualPalette,
  state
} from '../../ui/state';
import { getDiagramSpec, VISUAL_NODE_LABEL_WEIGHT } from '../mermaid-config';
import { createSvgElement } from '../svg-helpers';
import { resolveContrastTextColor } from './theme-tokens';
import {
  applyGroupedNodeShadow,
  eachVisualNode,
  paintEdges,
  paintNodeLabels,
  paintNodeShapes
} from './style-primitives';

export type ModernStyleOrnamentKind =
  | 'glassmorphism'
  | 'bento'
  | 'neumorphism'
  | 'cyberpunk'
  | 'cottagecore'
  | 'pixel'
  | 'minimalism'
  | 'japandi'
  | 'wabisabi';

export interface ModernStyleNodeConfig {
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
  ornament?: ModernStyleOrnamentKind;
}

export const MODERN_STYLE_CONFIGS: Record<ModernStyleOrnamentKind, ModernStyleNodeConfig> = {
  glassmorphism: {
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
  },
  bento: {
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
  },
  neumorphism: {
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
  },
  cyberpunk: {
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
  },
  cottagecore: {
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
  },
  pixel: {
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
  },
  minimalism: {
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
  },
  japandi: {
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
  },
  wabisabi: {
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
  }
};

function decorateNodeOrnament(
  g: Element,
  rect: Element,
  kind: ModernStyleOrnamentKind,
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

export function decorateVisualModernProfile(svg, uid, cfg: ModernStyleNodeConfig): void {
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
    const stroke = palette[safeMod(idx, palette.length, 0)] || primary;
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
  decorateVisualModernProfile(svg, uid, MODERN_STYLE_CONFIGS.glassmorphism);
}

export function decorateVisualBento(svg, uid) {
  decorateVisualModernProfile(svg, uid, MODERN_STYLE_CONFIGS.bento);
}

export function decorateVisualNeumorphism(svg, uid) {
  decorateVisualModernProfile(svg, uid, MODERN_STYLE_CONFIGS.neumorphism);
}

export function decorateVisualCyberpunk(svg, uid) {
  decorateVisualModernProfile(svg, uid, MODERN_STYLE_CONFIGS.cyberpunk);
}

export function decorateVisualCottagecore(svg, uid) {
  decorateVisualModernProfile(svg, uid, MODERN_STYLE_CONFIGS.cottagecore);
}

export function decorateVisualPixel(svg, uid) {
  decorateVisualModernProfile(svg, uid, MODERN_STYLE_CONFIGS.pixel);
}

export function decorateVisualMinimalism(svg, uid) {
  decorateVisualModernProfile(svg, uid, MODERN_STYLE_CONFIGS.minimalism);
}

export function decorateVisualJapandi(svg, uid) {
  decorateVisualModernProfile(svg, uid, MODERN_STYLE_CONFIGS.japandi);
}

export function decorateVisualWabisabi(svg, uid) {
  decorateVisualModernProfile(svg, uid, MODERN_STYLE_CONFIGS.wabisabi);
}
