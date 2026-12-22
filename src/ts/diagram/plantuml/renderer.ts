/* ==========================================================================
   PlantUML ユースケース図 SVG レンダラー & 配色エクスポート（DD-PLANTUML-013）
   ・UML 標準シェイプ（スティックフィギュア・楕円・角丸境界・付箋ノート・矢印）
   ・--puml-* CSS 変数で高速/Visual・Light/Dark・トーン配色に自動連動
   ・SVG / PNG 書き出し時は getComputedStyle() で CSS 変数を実色へインライン展開
   ========================================================================== */
import { escapeHtml } from '../../utils/escape';
import type {
  PlantUmlUseCaseModel,
  PositionedContainer,
  PositionedElement,
  PositionedNote,
  PositionedRelation,
  UseCaseLayout
} from './types';

const VALID_CSS_COLOR_RE = /^(?:#[0-9a-fA-F]{3,8}|(?:rgb|hsl)a?\([^;{}<>]+\)|[a-zA-Z]{3,24})$/;

export function sanitizeCssColor(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  return VALID_CSS_COLOR_RE.test(trimmed) ? trimmed : undefined;
}

function renderMultilineText(
  lines: string[],
  x: number,
  startY: number,
  lineHeight: number,
  attrs: string
): string {
  const tspans = lines
    .map((line, idx) => `<tspan x="${x}" dy="${idx === 0 ? 0 : lineHeight}">${escapeHtml(line)}</tspan>`)
    .join('');
  return `<text x="${x}" y="${startY}" ${attrs}>${tspans}</text>`;
}

function renderContainer(pc: PositionedContainer): string {
  const c = pc.container;
  const customFill = sanitizeCssColor(c.color);
  const fill = customFill || 'var(--puml-boundary-bg, rgba(148, 163, 184, 0.08))';
  const stroke = 'var(--puml-boundary-stroke, #64748B)';
  const titleColor = 'var(--puml-boundary-title, #1E293B)';
  const isPackage = c.kind === 'package';

  const parts: string[] = [];
  parts.push(`<g class="puml-container puml-container-${c.kind}" data-container-id="${escapeHtml(c.id)}">`);

  if (isPackage) {
    // パッケージはタブ付きフォルダ風フレーム
    const tabW = Math.min(pc.width - 24, Math.max(96, c.label.length * 11 + 28));
    const tabH = 26;
    parts.push(
      `<path d="M ${pc.x} ${pc.y + tabH} L ${pc.x} ${pc.y + 6} Q ${pc.x} ${pc.y} ${pc.x + 6} ${pc.y} L ${pc.x + tabW - 6} ${pc.y} Q ${pc.x + tabW} ${pc.y} ${pc.x + tabW} ${pc.y + 6} L ${pc.x + tabW} ${pc.y + tabH} Z" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`
    );
    parts.push(
      `<rect x="${pc.x}" y="${pc.y + tabH}" width="${pc.width}" height="${pc.height - tabH}" rx="8" ry="8" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`
    );
    parts.push(
      `<text x="${pc.x + 12}" y="${pc.y + 17}" fill="${titleColor}" font-size="13" font-weight="700" class="puml-container-title">${escapeHtml(c.label)}</text>`
    );
  } else {
    parts.push(
      `<rect x="${pc.x}" y="${pc.y}" width="${pc.width}" height="${pc.height}" rx="12" ry="12" fill="${fill}" stroke="${stroke}" stroke-width="1.75"/>`
    );
    const labelText = c.stereotype ? `${c.label} «${c.stereotype}»` : c.label;
    parts.push(
      `<text x="${pc.x + 16}" y="${pc.y + 24}" fill="${titleColor}" font-size="14.5" font-weight="700" class="puml-container-title">${escapeHtml(labelText)}</text>`
    );
  }

  parts.push('</g>');
  return parts.join('');
}

function renderActor(pe: PositionedElement): string {
  const el = pe.element;
  const customStroke = sanitizeCssColor(el.color);
  const stroke = customStroke || 'var(--puml-actor-stroke, #0F172A)';
  const fill = 'var(--puml-actor-fill, #FFFFFF)';
  const textColor = 'var(--puml-actor-text, #0F172A)';

  const cx = pe.cx;
  const headR = 9;
  const headCy = pe.y + 11;
  const neckY = headCy + headR;
  const armY = neckY + 9;
  const hipY = neckY + 23;
  const footY = neckY + 36;

  const parts: string[] = [];
  parts.push(`<g class="puml-actor" data-element-id="${escapeHtml(el.id)}">`);
  // スティックフィギュア
  parts.push(`<circle cx="${cx}" cy="${headCy}" r="${headR}" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/>`);
  parts.push(`<line x1="${cx}" y1="${neckY}" x2="${cx}" y2="${hipY}" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"/>`);
  parts.push(`<line x1="${cx - 14}" y1="${armY}" x2="${cx + 14}" y2="${armY}" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"/>`);
  parts.push(`<line x1="${cx}" y1="${hipY}" x2="${cx - 12}" y2="${footY}" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"/>`);
  parts.push(`<line x1="${cx}" y1="${hipY}" x2="${cx + 12}" y2="${footY}" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"/>`);

  let textStartY = footY + 19;
  if (el.stereotype) {
    parts.push(
      `<text x="${cx}" y="${textStartY}" text-anchor="middle" fill="${textColor}" font-size="11.5" font-style="italic" opacity="0.82">«${escapeHtml(el.stereotype)}»</text>`
    );
    textStartY += 16;
  }
  parts.push(
    renderMultilineText(
      pe.lines,
      cx,
      textStartY,
      19,
      `text-anchor="middle" fill="${textColor}" font-size="14" font-weight="700" class="puml-actor-label"`
    )
  );
  parts.push('</g>');
  return parts.join('');
}

function renderUseCase(pe: PositionedElement): string {
  const el = pe.element;
  const customFill = sanitizeCssColor(el.color);
  const fill = customFill || 'var(--puml-uc-bg, #F8FAFC)';
  const stroke = 'var(--puml-uc-stroke, #3B82F6)';
  const textColor = 'var(--puml-uc-text, #0F172A)';

  const rx = Math.round((pe.width / 2) * 10) / 10;
  const ry = Math.round((pe.height / 2) * 10) / 10;
  const lineHeight = 19;
  const stereoOffset = el.stereotype ? 15 : 0;
  const totalTextH = pe.lines.length * lineHeight + stereoOffset;
  let startY = Math.round(pe.cy - totalTextH / 2 + 14);

  const parts: string[] = [];
  parts.push(`<g class="puml-usecase" data-element-id="${escapeHtml(el.id)}">`);
  parts.push(
    `<ellipse cx="${pe.cx}" cy="${pe.cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`
  );
  if (el.stereotype) {
    parts.push(
      `<text x="${pe.cx}" y="${startY}" text-anchor="middle" fill="${textColor}" font-size="11.5" font-style="italic" opacity="0.78">«${escapeHtml(el.stereotype)}»</text>`
    );
    startY += 16;
  }
  parts.push(
    renderMultilineText(
      pe.lines,
      pe.cx,
      startY,
      lineHeight,
      `text-anchor="middle" fill="${textColor}" font-size="14" font-weight="600" class="puml-usecase-label"`
    )
  );
  parts.push('</g>');
  return parts.join('');
}

function renderNote(pn: PositionedNote): string {
  const fill = 'var(--puml-note-bg, #FEF9C3)';
  const stroke = 'var(--puml-note-stroke, #CA8A04)';
  const textColor = 'var(--puml-note-text, #422006)';
  const fold = 12;
  const x = pn.x;
  const y = pn.y;
  const w = pn.width;
  const h = pn.height;

  const parts: string[] = [];
  parts.push(`<g class="puml-note" data-note-id="${escapeHtml(pn.note.id)}">`);

  if (pn.anchorX !== undefined && pn.anchorY !== undefined) {
    const ncx = x + w / 2;
    const ncy = y + h / 2;
    parts.push(
      `<line x1="${pn.anchorX}" y1="${pn.anchorY}" x2="${ncx}" y2="${ncy}" stroke="var(--puml-edge-stroke, #64748B)" stroke-width="1.25" stroke-dasharray="4 3"/>`
    );
  }

  parts.push(
    `<path d="M ${x} ${y} L ${x + w - fold} ${y} L ${x + w} ${y + fold} L ${x + w} ${y + h} L ${x} ${y + h} Z" fill="${fill}" stroke="${stroke}" stroke-width="1.25"/>`
  );
  parts.push(
    `<path d="M ${x + w - fold} ${y} L ${x + w - fold} ${y + fold} L ${x + w} ${y + fold}" fill="none" stroke="${stroke}" stroke-width="1.25"/>`
  );
  parts.push(
    renderMultilineText(
      pn.lines,
      x + 12,
      y + 20,
      16.5,
      `text-anchor="start" fill="${textColor}" font-size="12" class="puml-note-label"`
    )
  );
  parts.push('</g>');
  return parts.join('');
}

function renderRelation(pr: PositionedRelation, scopeId: string): string {
  const rel = pr.relation;
  const stroke = 'var(--puml-edge-stroke, #475569)';
  const dashAttr = rel.style === 'dashed' ? ' stroke-dasharray="6 4"' : '';

  const markerStart = rel.startHead === 'arrow'
    ? ` marker-start="url(#${scopeId}-arrow-start)"`
    : rel.startHead === 'triangle'
      ? ` marker-start="url(#${scopeId}-tri-start)"`
      : '';
  const markerEnd = rel.endHead === 'arrow'
    ? ` marker-end="url(#${scopeId}-arrow-end)"`
    : rel.endHead === 'triangle'
      ? ` marker-end="url(#${scopeId}-tri-end)"`
      : '';

  const d = pr.c1x !== undefined && pr.c1y !== undefined && pr.c2x !== undefined && pr.c2y !== undefined
    ? `M ${pr.x1} ${pr.y1} C ${pr.c1x} ${pr.c1y}, ${pr.c2x} ${pr.c2y}, ${pr.x2} ${pr.y2}`
    : pr.curved
      ? `M ${pr.x1} ${pr.y1} Q ${pr.cx} ${pr.cy} ${pr.x2} ${pr.y2}`
      : `M ${pr.x1} ${pr.y1} L ${pr.x2} ${pr.y2}`;

  const parts: string[] = [];
  parts.push(`<g class="puml-relation puml-relation-${rel.style}" data-relation-id="${escapeHtml(rel.id)}">`);
  parts.push(
    `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="1.75"${dashAttr}${markerStart}${markerEnd}/>`
  );

  if (pr.labelLines.length > 0) {
    const bgX = Math.round((pr.labelX - pr.labelWidth / 2) * 10) / 10;
    const bgY = Math.round((pr.labelY - pr.labelHeight / 2) * 10) / 10;
    parts.push(
      `<rect x="${bgX}" y="${bgY}" width="${pr.labelWidth}" height="${pr.labelHeight}" rx="5" ry="5" fill="var(--puml-edge-label-bg, #FFFFFF)" stroke="var(--puml-edge-label-border, rgba(148, 163, 184, 0.35))" stroke-width="0.9"/>`
    );
    parts.push(
      renderMultilineText(
        pr.labelLines,
        pr.labelX,
        bgY + 14.5,
        15,
        `text-anchor="middle" fill="var(--puml-edge-label-text, #334155)" font-size="11.5" font-weight="500" class="puml-relation-label"`
      )
    );
  }

  parts.push('</g>');
  return parts.join('');
}

let renderCounter = 0;

export function renderPlantUmlUseCaseSvg(
  model: PlantUmlUseCaseModel,
  layout: UseCaseLayout,
  scopeSeed?: string
): string {
  const scopeId = `puml-${scopeSeed || String(++renderCounter)}`;
  const edgeStroke = 'var(--puml-edge-stroke, #475569)';
  const bgFill = 'var(--puml-bg, transparent)';

  const defs = [
    '<defs>',
    `<marker id="${scopeId}-arrow-end" viewBox="0 0 12 12" refX="10.5" refY="6" markerWidth="9" markerHeight="9" orient="auto">`,
    `<path d="M 1 1.5 L 10.5 6 L 1 10.5" fill="none" stroke="${edgeStroke}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`,
    '</marker>',
    `<marker id="${scopeId}-arrow-start" viewBox="0 0 12 12" refX="1.5" refY="6" markerWidth="9" markerHeight="9" orient="auto">`,
    `<path d="M 11 1.5 L 1.5 6 L 11 10.5" fill="none" stroke="${edgeStroke}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`,
    '</marker>',
    `<marker id="${scopeId}-tri-end" viewBox="0 0 14 14" refX="12.5" refY="7" markerWidth="11" markerHeight="11" orient="auto">`,
    `<polygon points="1,2 12.5,7 1,12" fill="var(--puml-marker-bg, #FFFFFF)" stroke="${edgeStroke}" stroke-width="1.6" stroke-linejoin="round"/>`,
    '</marker>',
    `<marker id="${scopeId}-tri-start" viewBox="0 0 14 14" refX="1.5" refY="7" markerWidth="11" markerHeight="11" orient="auto">`,
    `<polygon points="13,2 1.5,7 13,12" fill="var(--puml-marker-bg, #FFFFFF)" stroke="${edgeStroke}" stroke-width="1.6" stroke-linejoin="round"/>`,
    '</marker>',
    '</defs>'
  ].join('');

  const containersSvg = [...layout.containers]
    .sort((a, b) => a.depth - b.depth)
    .map(renderContainer)
    .join('');

  const relationsSvg = layout.relations.map(r => renderRelation(r, scopeId)).join('');
  const notesSvg = layout.notes.map(renderNote).join('');
  const elementsSvg = layout.elements
    .map(pe => (pe.element.kind === 'actor' ? renderActor(pe) : renderUseCase(pe)))
    .join('');

  const titleSvg = layout.titleLines.length > 0 && layout.titleY !== undefined
    ? renderMultilineText(
      layout.titleLines,
      Math.round(layout.width / 2),
      layout.titleY,
      23,
      'text-anchor="middle" fill="var(--puml-title-text, #0F172A)" font-size="17" font-weight="700" class="puml-title"'
    )
    : '';

  const ariaLabel = model.title ? ` aria-label="${escapeHtml(model.title)}"` : '';

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" class="lucivo-puml-svg" role="img" aria-roledescription="plantuml-usecase"${ariaLabel} viewBox="0 0 ${layout.width} ${layout.height}" width="${layout.width}" height="${layout.height}" style="font-family: var(--font-sans, 'Inter', 'Noto Sans JP', sans-serif); background: ${bgFill};">`,
    defs,
    titleSvg,
    `<g class="puml-containers">${containersSvg}</g>`,
    `<g class="puml-relations">${relationsSvg}</g>`,
    `<g class="puml-notes">${notesSvg}</g>`,
    `<g class="puml-elements">${elementsSvg}</g>`,
    '</svg>'
  ].join('');
}

const PUML_CSS_VAR_RE = /var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)/g;

/**
 * SVG / PNG 書き出し用に CSS 変数（var(--puml-*) 等）を現在の計算済み実色へインライン展開する（ARC-PLANTUML-003）。
 */
export function serializePlantUmlExportSvg(svgEl: SVGSVGElement): string {
  const computed = getComputedStyle(svgEl);
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.querySelectorAll('g.lucivo-edge-hits, g.lucivo-edge-handles').forEach(el => el.remove());
  const resolveVars = (val: string): string =>
    val.replace(PUML_CSS_VAR_RE, (_m, varName: string, fallback?: string) => {
      const resolved = computed.getPropertyValue(varName).trim();
      if (resolved) return resolved;
      return fallback ? fallback.trim() : '';
    });

  const walk = (el: Element) => {
    for (const attr of Array.from(el.attributes)) {
      if (attr.value.includes('var(')) {
        el.setAttribute(attr.name, resolveVars(attr.value));
      }
    }
    for (const child of Array.from(el.children)) {
      walk(child);
    }
  };
  walk(clone);

  return new XMLSerializer().serializeToString(clone);
}
