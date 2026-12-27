/* ==========================================================================
   Lucivo C4 SVG 純粋レンダラー（ARC-STRUCTURIZR-001, ARC-STRUCTURIZR-005）
   入力は ResolvedView + ViewLayout + StructurizrStyles のみ。
   描画順（奥→手前）: <defs> -> g.layer-boundaries -> g.layer-edges -> g.layer-nodes
   ========================================================================== */
import { escapeHtml } from '../../../utils/escape';
import { safePositiveDiv } from '../../../utils/safe-math';
import type {
  BoxRect,
  EdgeLayout,
  Point,
  ResolvedBoundary,
  ResolvedNode,
  ResolvedView,
  StructurizrRelationship,
  StructurizrStyles,
  ViewLayout
} from '../types';
import {
  C4_FONT_FAMILY,
  EDGE_LABEL_FONT_SIZE,
  EDGE_TECH_FONT_SIZE,
  NODE_DESC_FONT_SIZE,
  NODE_META_FONT_SIZE,
  NODE_TITLE_FONT_SIZE,
  measureEdgeLabel,
  measureNodeBox,
  measureTextWidth
} from '../text-metrics';
import { resolveMergedElementStyle } from '../layout/elk-layout';
import { renderNodeShapeSvg } from './shapes';
import { resolveEdgePaint, resolveNodePaint, sanitizeCssColor } from './theme-adapter';

let svgInstanceSeq = 0;

function buildEdgePath(points: Point[], routing: 'Direct' | 'Orthogonal' | 'Curved'): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (routing === 'Direct' || points.length === 2) {
    const first = points[0];
    const last = points[points.length - 1];
    return `M ${first.x} ${first.y} L ${last.x} ${last.y}`;
  }
  if (routing === 'Curved') {
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length - 1; i++) {
      const curr = points[i];
      const next = points[i + 1];
      const midX = (curr.x + next.x) / 2;
      const midY = (curr.y + next.y) / 2;
      d += ` Q ${curr.x} ${curr.y} ${midX} ${midY}`;
    }
    const last = points[points.length - 1];
    d += ` L ${last.x} ${last.y}`;
    return d;
  }
  // Orthogonal: 角をわずかに丸めて視認性を高める
  const radius = 8;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    const r = Math.min(radius, len1 / 2, len2 / 2);
    if (r < 1) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }
    const p1x = curr.x - safePositiveDiv(v1x, len1, 0) * r;
    const p1y = curr.y - safePositiveDiv(v1y, len1, 0) * r;
    const p2x = curr.x + safePositiveDiv(v2x, len2, 0) * r;
    const p2y = curr.y + safePositiveDiv(v2y, len2, 0) * r;
    d += ` L ${p1x.toFixed(1)} ${p1y.toFixed(1)} Q ${curr.x} ${curr.y} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

function midpointOnPolyline(points: Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  let total = 0;
  const segs: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    segs.push(len);
    total += len;
  }
  let target = total / 2;
  for (let i = 0; i < segs.length; i++) {
    if (target <= segs[i] || i === segs.length - 1) {
      const ratio = safePositiveDiv(target, segs[i], 0.5);
      return {
        x: Math.round(points[i].x + (points[i + 1].x - points[i].x) * ratio),
        y: Math.round(points[i].y + (points[i + 1].y - points[i].y) * ratio)
      };
    }
    target -= segs[i];
  }
  return points[0];
}

function formatInstancesLabel(instances: string): string {
  const trimmed = instances.trim();
  return /^[0-9]+$/.test(trimmed) ? `×${trimmed}` : trimmed;
}

function renderInstancesBadge(instances: string | undefined, rect: BoxRect, strokeColor: string, textColor: string): string {
  if (!instances || !instances.trim() || instances.trim() === '1') return '';
  const text = formatInstancesLabel(instances);
  const badgeW = Math.max(24, Math.ceil(measureTextWidth(text, 10, true) + 12));
  const badgeH = 18;
  const bx = rect.x + rect.width - badgeW - 10;
  const by = rect.y + 8;
  const cx = Math.round((bx + badgeW / 2) * 10) / 10;
  return [
    `<g class="c4-instances-badge" data-instances="${escapeHtml(instances.trim())}">`,
    `<rect x="${bx}" y="${by}" width="${badgeW}" height="${badgeH}" rx="9" ry="9" fill="var(--c4-edge-label-bg, #FFFFFF)" stroke="${strokeColor}" stroke-width="1" />`,
    `<text x="${cx}" y="${by + 12.5}" text-anchor="middle" font-size="10" font-weight="700" font-family="${C4_FONT_FAMILY}" fill="${textColor}">${escapeHtml(text)}</text>`,
    '</g>'
  ].join('');
}

function renderBoundary(boundary: ResolvedBoundary, rect: BoxRect, styles: StructurizrStyles): string {
  if (boundary.kind === 'deploymentNode') {
    const merged: { background?: string; stroke?: string; color?: string; border?: 'solid' | 'dashed' | 'dotted' } = {};
    if (boundary.element) {
      for (const s of styles.elements) {
        if (s.tag.toLowerCase() === 'element') continue;
        if (boundary.element.tags.some(t => t.toLowerCase() === s.tag.toLowerCase())) {
          Object.assign(merged, s);
        }
      }
    }
    const fill = sanitizeCssColor(merged.background) || 'var(--c4-deployment-bg, rgba(248, 250, 252, 0.85))';
    const stroke = sanitizeCssColor(merged.stroke) || 'var(--c4-deployment-stroke, #64748B)';
    const textFill = sanitizeCssColor(merged.color) || 'var(--c4-deployment-text, #1E293B)';
    const subFill = sanitizeCssColor(merged.color) || 'var(--c4-deployment-sub, #475569)';
    const dashAttr = merged.border === 'dashed'
      ? ' stroke-dasharray="6 4"'
      : merged.border === 'dotted'
        ? ' stroke-dasharray="2 4"'
        : '';

    const labelX = rect.x + 14;
    const labelY = rect.y + rect.height - (boundary.sublabel ? 25 : 13);
    const subSvg = boundary.sublabel
      ? `<text x="${labelX}" y="${labelY + 14}" class="c4-boundary-sub" font-size="10.5" font-family="${C4_FONT_FAMILY}" fill="${subFill}">${escapeHtml(boundary.sublabel)}</text>`
      : '';
    const instBadge = renderInstancesBadge(boundary.instances, rect, stroke, textFill);

    return [
      `<g class="c4-boundary c4-boundary-deployment" data-boundary-id="${escapeHtml(boundary.id)}" data-element-id="${escapeHtml(boundary.id)}">`,
      `<rect x="${rect.x}" y="${rect.y}" width="${rect.width}" height="${rect.height}" rx="10" ry="10" fill="${fill}" stroke="${stroke}" stroke-width="1.6"${dashAttr} />`,
      `<text x="${labelX}" y="${labelY}" class="c4-boundary-label" font-size="12.5" font-weight="700" font-family="${C4_FONT_FAMILY}" fill="${textFill}">${escapeHtml(boundary.label)}</text>`,
      subSvg,
      instBadge,
      '</g>'
    ].join('');
  }

  const isScope = boundary.kind === 'scope';
  const strokeDash = isScope ? '7 5' : '4 4';
  const cls = isScope ? 'c4-boundary c4-boundary-scope' : 'c4-boundary c4-boundary-group';
  const labelX = rect.x + 12;
  const labelY = isScope ? rect.y + rect.height - (boundary.sublabel ? 24 : 12) : rect.y + 20;
  const subSvg = isScope && boundary.sublabel
    ? `<text x="${labelX}" y="${labelY + 14}" class="c4-boundary-sub" font-size="10.5" font-family="${C4_FONT_FAMILY}" fill="var(--c4-boundary-sub, #64748B)">${escapeHtml(boundary.sublabel)}</text>`
    : '';
  return [
    `<g class="${cls}" data-boundary-id="${escapeHtml(boundary.id)}">`,
    `<rect x="${rect.x}" y="${rect.y}" width="${rect.width}" height="${rect.height}" rx="12" ry="12" fill="var(--c4-boundary-bg, rgba(148, 163, 184, 0.06))" stroke="var(--c4-boundary-stroke, #94A3B8)" stroke-width="1.5" stroke-dasharray="${strokeDash}" />`,
    `<text x="${labelX}" y="${labelY}" class="c4-boundary-label" font-size="12" font-weight="700" font-family="${C4_FONT_FAMILY}" fill="var(--c4-boundary-text, #334155)">${escapeHtml(boundary.label)}</text>`,
    subSvg,
    '</g>'
  ].join('');
}

function renderEdge(
  rel: StructurizrRelationship,
  edgeLayout: EdgeLayout | undefined,
  layout: ViewLayout,
  styles: StructurizrStyles,
  markerId: string
): string {
  let points = edgeLayout?.points || [];
  if (points.length < 2) {
    const src = layout.nodes[rel.sourceId];
    const dst = layout.nodes[rel.destinationId];
    if (!src || !dst) return '';
    points = [
      { x: Math.round(src.x + src.width / 2), y: Math.round(src.y + src.height / 2) },
      { x: Math.round(dst.x + dst.width / 2), y: Math.round(dst.y + dst.height / 2) }
    ];
  }
  const paint = resolveEdgePaint(rel, styles);
  const pathD = buildEdgePath(points, paint.routing);
  const dashAttr = paint.dashed ? ' stroke-dasharray="5 4"' : '';
  const measured = measureEdgeLabel(rel);

  let labelSvg = '';
  if (measured) {
    const pos = edgeLayout?.labelPosition || midpointOnPolyline(points);
    const badge = measured.stepBadge;
    const hasCustomEdgeColor = !paint.stroke.startsWith('var(');
    const badgeBg = hasCustomEdgeColor ? paint.stroke : 'var(--c4-step-badge-bg, #1168BD)';
    const badgeText = hasCustomEdgeColor ? '#FFFFFF' : 'var(--c4-step-badge-text, #FFFFFF)';

    if (badge && measured.lines.length === 0 && !measured.techLine) {
      const bx = Math.round(pos.x - badge.width / 2);
      const by = Math.round(pos.y - badge.height / 2);
      labelSvg = [
        '<g class="c4-edge-label c4-edge-label-step-only">',
        `<g class="c4-step-badge" data-step-order="${escapeHtml(badge.text)}">`,
        `<rect x="${bx}" y="${by}" width="${badge.width}" height="${badge.height}" rx="9" ry="9" fill="${badgeBg}" stroke="var(--c4-edge-label-bg, #FFFFFF)" stroke-width="2" />`,
        `<text x="${pos.x}" y="${by + 12.5}" text-anchor="middle" font-size="10.5" font-weight="700" font-family="${C4_FONT_FAMILY}" fill="${badgeText}">${escapeHtml(badge.text)}</text>`,
        '</g>',
        '</g>'
      ].join('');
    } else {
      const lx = Math.round(pos.x - measured.width / 2);
      const ly = Math.round(pos.y - measured.height / 2);
      const textEls: string[] = [];
      let badgeSvg = '';
      let textCenterX = pos.x;

      if (badge) {
        const bx = lx + 7;
        const by = Math.round(pos.y - badge.height / 2);
        const badgeCx = Math.round((bx + badge.width / 2) * 10) / 10;
        badgeSvg = [
          `<g class="c4-step-badge" data-step-order="${escapeHtml(badge.text)}">`,
          `<rect x="${bx}" y="${by}" width="${badge.width}" height="${badge.height}" rx="9" ry="9" fill="${badgeBg}" />`,
          `<text x="${badgeCx}" y="${by + 12.5}" text-anchor="middle" font-size="10.5" font-weight="700" font-family="${C4_FONT_FAMILY}" fill="${badgeText}">${escapeHtml(badge.text)}</text>`,
          '</g>'
        ].join('');
        const textAreaLeft = bx + badge.width + 6;
        const textAreaRight = lx + measured.width - 8;
        textCenterX = Math.round((textAreaLeft + textAreaRight) / 2);
      }

      const totalTextH = measured.lines.length * 14 + (measured.techLine ? 13 : 0);
      let ty = badge ? Math.round(pos.y - totalTextH / 2) + 11 : ly + 15;
      for (const line of measured.lines) {
        textEls.push(
          `<text x="${textCenterX}" y="${ty}" text-anchor="middle" font-size="${EDGE_LABEL_FONT_SIZE}" font-family="${C4_FONT_FAMILY}" fill="var(--c4-edge-label-text, #1E293B)">${escapeHtml(line)}</text>`
        );
        ty += 14;
      }
      if (measured.techLine) {
        textEls.push(
          `<text x="${textCenterX}" y="${ty}" text-anchor="middle" font-size="${EDGE_TECH_FONT_SIZE}" font-family="${C4_FONT_FAMILY}" fill="var(--c4-edge-label-sub, #475569)">${escapeHtml(measured.techLine)}</text>`
        );
      }
      labelSvg = [
        '<g class="c4-edge-label">',
        `<rect x="${lx}" y="${ly}" width="${measured.width}" height="${measured.height}" rx="6" ry="6" fill="var(--c4-edge-label-bg, #FFFFFF)" stroke="var(--c4-edge-label-border, #CBD5E1)" stroke-width="1" />`,
        badgeSvg,
        ...textEls,
        '</g>'
      ].join('');
    }
  }

  return [
    `<g class="c4-edge${rel.implied ? ' c4-edge-implied' : ''}" data-edge-id="${escapeHtml(rel.id)}">`,
    `<path d="${pathD}" fill="none" stroke="${paint.stroke}" stroke-width="${paint.strokeWidth}"${dashAttr} stroke-linecap="round" stroke-linejoin="round" marker-end="url(#${markerId})" />`,
    labelSvg,
    '</g>'
  ].join('');
}

function renderNode(node: ResolvedNode, rect: BoxRect, styles: StructurizrStyles): string {
  const paint = resolveNodePaint(node, styles);
  const merged = resolveMergedElementStyle(node, styles);
  const measured = measureNodeBox(node, paint.shape, merged);
  const shapeSvg = renderNodeShapeSvg(paint.shape, rect, paint);

  const isFramelessPerson = paint.shape === 'Person';
  const titleColor = isFramelessPerson ? 'var(--c4-edge-label-text, #1E293B)' : paint.textColor;
  const metaColor = isFramelessPerson ? 'var(--c4-boundary-sub, #64748B)' : paint.textColor;
  const descColor = isFramelessPerson ? 'var(--c4-edge-label-sub, #475569)' : paint.textColor;

  const cx = Math.round(rect.x + rect.width / 2);
  let ty = rect.y + measured.topOffset + 14;
  const textParts: string[] = [];

  for (const line of measured.titleLines) {
    textParts.push(
      `<text x="${cx}" y="${ty}" text-anchor="middle" font-size="${NODE_TITLE_FONT_SIZE}" font-weight="700" font-family="${C4_FONT_FAMILY}" fill="${titleColor}">${escapeHtml(line)}</text>`
    );
    ty += 18;
  }

  textParts.push(
    `<text x="${cx}" y="${ty}" text-anchor="middle" font-size="${NODE_META_FONT_SIZE}" font-family="${C4_FONT_FAMILY}" fill="${metaColor}"${isFramelessPerson ? '' : ' opacity="0.86"'}>${escapeHtml(measured.metaLine)}</text>`
  );
  ty += 16;

  if (measured.descLines.length > 0) {
    ty += 6;
    for (const line of measured.descLines) {
      textParts.push(
        `<text x="${cx}" y="${ty}" text-anchor="middle" font-size="${NODE_DESC_FONT_SIZE}" font-family="${C4_FONT_FAMILY}" fill="${descColor}"${isFramelessPerson ? '' : ' opacity="0.92"'}>${escapeHtml(line)}</text>`
      );
      ty += 15;
    }
  }

  let drillBadgeSvg = '';
  if (node.drillDownViewKey) {
    const bx = rect.x + rect.width - 24;
    const by = rect.y + rect.height - 24;
    drillBadgeSvg = [
      `<g class="c4-drilldown-badge" data-drilldown-view="${escapeHtml(node.drillDownViewKey)}" role="button" tabindex="0">`,
      `<title>${escapeHtml(`Drill down to ${node.drillDownViewKey}`)}</title>`,
      `<rect x="${bx}" y="${by}" width="18" height="18" rx="5" fill="rgba(15, 23, 42, 0.28)" stroke="${paint.textColor}" stroke-width="1" stroke-opacity="0.7" />`,
      `<circle cx="${bx + 8}" cy="${by + 8}" r="3.8" fill="none" stroke="${paint.textColor}" stroke-width="1.35" />`,
      `<line x1="${bx + 11}" y1="${by + 11}" x2="${bx + 14.5}" y2="${by + 14.5}" stroke="${paint.textColor}" stroke-width="1.4" stroke-linecap="round" />`,
      `<line x1="${bx + 8}" y1="${by + 6.2}" x2="${bx + 8}" y2="${by + 9.8}" stroke="${paint.textColor}" stroke-width="1.2" stroke-linecap="round" />`,
      `<line x1="${bx + 6.2}" y1="${by + 8}" x2="${bx + 9.8}" y2="${by + 8}" stroke="${paint.textColor}" stroke-width="1.2" stroke-linecap="round" />`,
      '</g>'
    ].join('');
  }

  const instBadgeSvg = renderInstancesBadge(node.element.instances, rect, paint.stroke, titleColor);
  const drillAttr = node.drillDownViewKey
    ? ` data-drilldown-view="${escapeHtml(node.drillDownViewKey)}"`
    : '';

  return [
    `<g class="c4-node ${paint.roleClass}${node.drillDownViewKey ? ' has-drilldown' : ''}" data-element-id="${escapeHtml(node.element.id)}" style="color: ${paint.textColor};"${drillAttr}>`,
    shapeSvg,
    ...textParts,
    instBadgeSvg,
    drillBadgeSvg,
    '</g>'
  ].join('');
}

function renderSvgLayersMarkup(
  view: ResolvedView,
  layout: ViewLayout,
  styles: StructurizrStyles,
  arrowId: string
): { boundaryMarkup: string; edgeMarkup: string; nodeMarkup: string; width: number; height: number } {
  const boundaryMarkup = view.boundaries
    .map(b => {
      const rect = layout.nodes[b.id];
      return rect ? renderBoundary(b, rect, styles) : '';
    })
    .join('');

  const edgeMarkup = view.edges
    .map(rel => renderEdge(rel, layout.edges[rel.id], layout, styles, arrowId))
    .join('');

  const nodeMarkup = view.nodes
    .map(node => {
      const rect = layout.nodes[node.element.id];
      return rect ? renderNode(node, rect, styles) : '';
    })
    .join('');

  return {
    boundaryMarkup,
    edgeMarkup,
    nodeMarkup,
    width: Math.max(240, Math.ceil(layout.width)),
    height: Math.max(140, Math.ceil(layout.height))
  };
}

export function renderStructurizrSvg(
  view: ResolvedView,
  layout: ViewLayout,
  styles: StructurizrStyles
): string {
  const uid = `c4svg-${++svgInstanceSeq}`;
  const arrowId = `${uid}-arrow`;
  const shadowId = `${uid}-shadow`;
  const { boundaryMarkup, edgeMarkup, nodeMarkup, width, height } = renderSvgLayersMarkup(
    view,
    layout,
    styles,
    arrowId
  );

  return [
    `<svg class="lucivo-c4-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(view.title)}" data-c4-view-key="${escapeHtml(view.spec.key)}" data-c4-layout-source="${layout.source}">`,
    '<defs>',
    `<marker id="${arrowId}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">`,
    '<path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="var(--c4-edge-stroke, #64748B)" />',
    '</marker>',
    `<filter id="${shadowId}" x="-6%" y="-6%" width="112%" height="116%">`,
    '<feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#0F172A" flood-opacity="0.12" />',
    '</filter>',
    '</defs>',
    `<g class="layer-boundaries">${boundaryMarkup}</g>`,
    `<g class="layer-edges">${edgeMarkup}</g>`,
    `<g class="layer-nodes" filter="url(#${shadowId})">${nodeMarkup}</g>`,
    '</svg>'
  ].join('');
}

/**
 * 既存の <svg> ルート要素（Fit 倍率や --zoom-width 等の属性・クラス）を壊さずに
 * 内部 3 レイヤーと viewBox・data-c4-layout-source をインプレース更新する（DD-STRUCTURIZR-023）。
 */
export function updateStructurizrSvgInPlace(
  svgEl: SVGSVGElement,
  view: ResolvedView,
  layout: ViewLayout,
  styles: StructurizrStyles,
  draggingElementId?: string
): void {
  const markerEl = svgEl.querySelector('defs marker');
  const arrowId = markerEl?.id || 'c4svg-arrow';
  const { boundaryMarkup, edgeMarkup, nodeMarkup, width, height } = renderSvgLayersMarkup(
    view,
    layout,
    styles,
    arrowId
  );

  svgEl.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svgEl.setAttribute('data-c4-layout-source', layout.source);

  const bLayer = svgEl.querySelector(':scope > g.layer-boundaries');
  const eLayer = svgEl.querySelector(':scope > g.layer-edges');
  const nLayer = svgEl.querySelector(':scope > g.layer-nodes');
  if (bLayer) bLayer.innerHTML = boundaryMarkup;
  if (eLayer) eLayer.innerHTML = edgeMarkup;
  if (nLayer) {
    nLayer.innerHTML = nodeMarkup;
    if (draggingElementId) {
      nLayer.querySelectorAll('.c4-node[data-element-id]').forEach(el => {
        if (el.getAttribute('data-element-id') === draggingElementId) {
          el.classList.add('is-dragging');
        }
      });
    }
  }
}

