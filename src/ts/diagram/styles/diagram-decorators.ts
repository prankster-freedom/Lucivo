/* ==========================================================================
   図種別 Visual 装飾ディスパッチャ（ARC-MERMAID-002, ARC-MERMAID-009, DD-MERMAID-106）
   ========================================================================== */
// @ts-nocheck
import {
  NODE_DECORATED_TYPES,
  getEffectiveVisualPalette,
  state
} from '../../ui/state';
import { getDiagramSpec } from '../mermaid-config';
import { hasUserStyle, hasUserTextColor } from '../svg-postprocess';
import { addVisualDefs, resolveContrastTextColor } from './theme-tokens';
import {
  decorateVisualGlassmorphism,
  decorateVisualBento,
  decorateVisualNeumorphism,
  decorateVisualCyberpunk,
  decorateVisualCottagecore,
  decorateVisualPixel,
  decorateVisualMinimalism,
  decorateVisualJapandi,
  decorateVisualWabisabi,
  decorateVisualShapes,
  decorateVisualCards,
  decorateVisualCircles,
  decorateVisualEditorial,
  decorateVisualSwiss,
  decorateVisualSynthwave,
  decorateVisualDeco,
  decorateVisualSequence,
  fixMarkerScale
} from './style-profiles';

const STYLE_DECORATORS = {
  glassmorphism: decorateVisualGlassmorphism,
  bento: decorateVisualBento,
  neumorphism: decorateVisualNeumorphism,
  cyberpunk: decorateVisualCyberpunk,
  cottagecore: decorateVisualCottagecore,
  pixel: decorateVisualPixel,
  minimalism: decorateVisualMinimalism,
  japandi: decorateVisualJapandi,
  wabisabi: decorateVisualWabisabi,
  shapes: decorateVisualShapes,
  cards: decorateVisualCards,
  circles: decorateVisualCircles,
  editorial: decorateVisualEditorial,
  swiss: decorateVisualSwiss,
  synthwave: decorateVisualSynthwave,
  deco: decorateVisualDeco
};

function decorateMindmapRoot(svg: Element, styleMode: string): void {
  const base = getEffectiveVisualPalette(styleMode, state.appearance)[0];
  const textColor = resolveContrastTextColor(base);
  svg.querySelectorAll('.section-root').forEach(root => {
    root.querySelectorAll('rect, path, circle, polygon, ellipse').forEach(shape => {
      if (hasUserStyle(shape, 'fill')) return;
      (shape as HTMLElement).style.setProperty('fill', base, 'important');
    });
    root.querySelectorAll('.nodeLabel, .nodeLabel *, text, tspan').forEach(label => {
      if (hasUserTextColor(label)) return;
      (label as HTMLElement).style.setProperty('color', textColor, 'important');
      (label as HTMLElement).style.setProperty('fill', textColor, 'important');
    });
  });
}

export function decorateVisualSvg(svg: Element, diagramType: string): void {
  const styleMode = state.infographicStyle;
  const visualSpec = getDiagramSpec(true);
  const uid = addVisualDefs(svg);

  if (diagramType === 'sequence') {
    decorateVisualSequence(svg, styleMode, visualSpec, uid);
    return;
  }
  if (diagramType === 'mindmap' && state.appearance !== 'dark') {
    decorateMindmapRoot(svg, styleMode);
  }
  if (!NODE_DECORATED_TYPES.includes(diagramType)) return;

  const frost = state.appearance === 'dark' ? 'rgba(15, 23, 42, 0.55)' : 'rgba(255, 255, 255, 0.65)';
  svg.querySelectorAll('g.cluster, g.statediagram-cluster').forEach(cluster => {
    const outerRect = cluster.querySelector('rect.outer') || cluster.querySelector('rect');
    if (outerRect) {
      outerRect.setAttribute('rx', '18');
      outerRect.setAttribute('ry', '18');
      (outerRect as HTMLElement).style.setProperty('fill', frost, 'important');
      (outerRect as HTMLElement).style.setProperty('stroke', visualSpec.clusterBorder, 'important');
      (outerRect as HTMLElement).style.setProperty('stroke-width', '2px', 'important');
    }
  });

  const decorate = STYLE_DECORATORS[styleMode];
  if (decorate) decorate(svg, uid);

  fixMarkerScale(svg);
}
