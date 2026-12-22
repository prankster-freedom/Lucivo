/* ==========================================================================
   PlantUML パッケージ図 SVG レンダラー（DD-PLANTUML-022, ARC-PLANTUML-003, 005）
   ・タブ付きフォルダ（package / namespace / folder）、frame、node、cloud、database、rectangle
   ・内包要素（class / interface / abstract / enum / component / artifact / file 等）
   ・--puml-* CSS 変数による配色連動・sanitizeCssColor による安全な色検証
   ・手動レイアウト連携用の論理 ID 属性（data-lucivo-node-id / cluster-id / edge-key）を直接付与
   ========================================================================== */
import { escapeHtml } from '../../utils/escape';
import { sanitizeCssColor } from './renderer';
import type {
  PackageArrowHead,
  PackageLayout,
  PlantUmlPackageModel,
  PositionedPackageContainer,
  PositionedPackageElement,
  PositionedPackageNote,
  PositionedPackageRelation
} from './package-types';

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

function markerIdForHead(
  head: PackageArrowHead,
  isStart: boolean,
  scopeSeed: string
): string | null {
  if (head === 'none') return null;
  const side = isStart ? 'start' : 'end';
  return `puml-pkg-${head}-${side}-${scopeSeed}`;
}

function renderPackageMarkers(scopeSeed: string): string {
  const edgeStroke = 'var(--puml-edge-stroke, #475569)';
  const bgFill = 'var(--puml-bg, #FFFFFF)';
  return [
    '<defs>',
    `<marker id="puml-pkg-arrow-end-${scopeSeed}" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="9" markerHeight="9" orient="auto">`,
    `<path d="M 1 1.5 L 10.5 6 L 1 10.5 z" fill="${edgeStroke}"/>`,
    '</marker>',
    `<marker id="puml-pkg-arrow-start-${scopeSeed}" viewBox="0 0 12 12" refX="2" refY="6" markerWidth="9" markerHeight="9" orient="auto">`,
    `<path d="M 11 1.5 L 1.5 6 L 11 10.5 z" fill="${edgeStroke}"/>`,
    '</marker>',
    `<marker id="puml-pkg-triangle-end-${scopeSeed}" viewBox="0 0 14 14" refX="12" refY="7" markerWidth="11" markerHeight="11" orient="auto">`,
    `<path d="M 1.5 1.5 L 12.5 7 L 1.5 12.5 z" fill="${bgFill}" stroke="${edgeStroke}" stroke-width="1.6"/>`,
    '</marker>',
    `<marker id="puml-pkg-triangle-start-${scopeSeed}" viewBox="0 0 14 14" refX="2" refY="7" markerWidth="11" markerHeight="11" orient="auto">`,
    `<path d="M 12.5 1.5 L 1.5 7 L 12.5 12.5 z" fill="${bgFill}" stroke="${edgeStroke}" stroke-width="1.6"/>`,
    '</marker>',
    `<marker id="puml-pkg-diamond-end-${scopeSeed}" viewBox="0 0 14 10" refX="13" refY="5" markerWidth="11" markerHeight="8" orient="auto">`,
    `<path d="M 1 5 L 7 1 L 13 5 L 7 9 z" fill="${edgeStroke}"/>`,
    '</marker>',
    `<marker id="puml-pkg-diamond-start-${scopeSeed}" viewBox="0 0 14 10" refX="1" refY="5" markerWidth="11" markerHeight="8" orient="auto">`,
    `<path d="M 1 5 L 7 1 L 13 5 L 7 9 z" fill="${edgeStroke}"/>`,
    '</marker>',
    `<marker id="puml-pkg-hollow-diamond-end-${scopeSeed}" viewBox="0 0 14 10" refX="13" refY="5" markerWidth="11" markerHeight="8" orient="auto">`,
    `<path d="M 1 5 L 7 1 L 13 5 L 7 9 z" fill="${bgFill}" stroke="${edgeStroke}" stroke-width="1.5"/>`,
    '</marker>',
    `<marker id="puml-pkg-hollow-diamond-start-${scopeSeed}" viewBox="0 0 14 10" refX="1" refY="5" markerWidth="11" markerHeight="8" orient="auto">`,
    `<path d="M 1 5 L 7 1 L 13 5 L 7 9 z" fill="${bgFill}" stroke="${edgeStroke}" stroke-width="1.5"/>`,
    '</marker>',
    '</defs>'
  ].join('');
}

function buildFolderTabPath(x: number, y: number, tabW: number, tabH: number): string {
  const r = 6;
  return `M ${x} ${y + tabH} L ${x} ${y + r} Q ${x} ${y} ${x + r} ${y} L ${x + tabW - r} ${y} Q ${x + tabW} ${y} ${x + tabW} ${y + r} L ${x + tabW} ${y + tabH} Z`;
}

function renderPackageContainer(pc: PositionedPackageContainer): string {
  const c = pc.container;
  const customFill = sanitizeCssColor(c.color);
  const fill = customFill || 'var(--puml-boundary-bg, rgba(148, 163, 184, 0.08))';
  const stroke = 'var(--puml-boundary-stroke, #64748B)';
  const titleColor = 'var(--puml-boundary-title, #1E293B)';
  const tabW = Math.min(pc.width - 12, pc.tabWidth);
  const tabH = pc.tabHeight;
  const titleText = c.stereotype ? `${c.label} «${c.stereotype}»` : c.label;
  const idAttr = escapeHtml(c.id);
  const dragAttr = `data-lucivo-cluster-drag="${idAttr}"`;

  const parts: string[] = [];
  parts.push(
    `<g class="puml-container puml-pkg-cluster puml-container-${c.kind}" data-lucivo-cluster-id="${idAttr}" data-container-id="${idAttr}" data-parent-id="${escapeHtml(c.parentId || '')}" data-empty="${pc.isEmpty ? '1' : '0'}" data-tab-width="${tabW}" data-tab-height="${tabH}">`
  );

  if (c.kind === 'package' || c.kind === 'folder' || c.kind === 'namespace') {
    const tabPath = buildFolderTabPath(pc.x, pc.y, tabW, tabH);
    const bodyDrag = pc.isEmpty ? ` ${dragAttr}` : '';
    parts.push(
      `<path class="puml-pkg-tab" d="${tabPath}" fill="${fill}" stroke="${stroke}" stroke-width="1.6" ${dragAttr}/>`
    );
    parts.push(
      `<rect class="puml-pkg-body outer" x="${pc.x}" y="${pc.y + tabH}" width="${pc.width}" height="${Math.max(20, pc.height - tabH)}" rx="6" ry="6" fill="${fill}" stroke="${stroke}" stroke-width="1.6"${bodyDrag}/>`
    );
    parts.push(
      `<text class="puml-container-title puml-pkg-title" x="${pc.x + 12}" y="${pc.y + 18}" fill="${titleColor}" font-size="13" font-weight="700" ${dragAttr}>${escapeHtml(titleText)}</text>`
    );
  } else if (c.kind === 'frame') {
    const bodyDrag = pc.isEmpty ? ` ${dragAttr}` : '';
    parts.push(
      `<rect class="puml-pkg-body outer" x="${pc.x}" y="${pc.y}" width="${pc.width}" height="${pc.height}" rx="4" ry="4" fill="${fill}" stroke="${stroke}" stroke-width="1.6"${bodyDrag}/>`
    );
    const notchPath = `M ${pc.x} ${pc.y + tabH} L ${pc.x + tabW - 10} ${pc.y + tabH} L ${pc.x + tabW} ${pc.y + tabH - 10} L ${pc.x + tabW} ${pc.y}`;
    parts.push(
      `<path class="puml-pkg-tab" d="${notchPath}" fill="none" stroke="${stroke}" stroke-width="1.4" ${dragAttr}/>`
    );
    parts.push(
      `<text class="puml-container-title puml-pkg-title" x="${pc.x + 12}" y="${pc.y + 18}" fill="${titleColor}" font-size="13" font-weight="700" ${dragAttr}>${escapeHtml(titleText)}</text>`
    );
  } else {
    const bodyDrag = pc.isEmpty ? ` ${dragAttr}` : '';
    const dash = c.kind === 'cloud' ? ' stroke-dasharray="6,4"' : '';
    parts.push(
      `<rect class="puml-pkg-body outer" x="${pc.x}" y="${pc.y}" width="${pc.width}" height="${pc.height}" rx="10" ry="10" fill="${fill}" stroke="${stroke}" stroke-width="1.6"${dash}${bodyDrag}/>`
    );
    parts.push(
      `<rect class="puml-pkg-header-hit" x="${pc.x}" y="${pc.y}" width="${pc.width}" height="${tabH}" fill="transparent" ${dragAttr}/>`
    );
    parts.push(
      `<text class="puml-container-title puml-pkg-title" x="${pc.x + 14}" y="${pc.y + 20}" fill="${titleColor}" font-size="13" font-weight="700" ${dragAttr}>${escapeHtml(titleText)}</text>`
    );
  }

  parts.push('</g>');
  return parts.join('');
}

function renderPackageElement(pe: PositionedPackageElement): string {
  const el = pe.element;
  const customFill = sanitizeCssColor(el.color);
  const fill = customFill || 'var(--puml-uc-bg, #FFFFFF)';
  const stroke = 'var(--puml-uc-stroke, #3B82F6)';
  const textColor = 'var(--puml-uc-text, #0F172A)';
  const mutedColor = 'var(--puml-boundary-title, #475569)';
  const idAttr = escapeHtml(el.id);

  const w = pe.width;
  const h = pe.height;
  const cx = w / 2;

  const parts: string[] = [];
  parts.push(
    `<g class="node puml-pkg-node puml-pkg-node-${el.kind}" data-lucivo-node-id="${idAttr}" data-element-id="${idAttr}" data-container-id="${escapeHtml(el.containerId || '')}" data-width="${w}" data-height="${h}" transform="translate(${pe.x}, ${pe.y})">`
  );

  if (el.kind === 'database') {
    const ry = 7;
    parts.push(
      `<path d="M 0 ${ry} A ${w / 2} ${ry} 0 0 1 ${w} ${ry} L ${w} ${h - ry} A ${w / 2} ${ry} 0 0 1 0 ${h - ry} Z" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`
    );
    parts.push(
      `<ellipse cx="${cx}" cy="${ry}" rx="${w / 2}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>`
    );
  } else if (el.kind === 'component') {
    parts.push(
      `<rect x="0" y="0" width="${w}" height="${h}" rx="6" ry="6" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`
    );
    // UML コンポーネントアイコン（右上小矩形＋2本の突起）
    const ix = w - 20;
    const iy = 7;
    parts.push(`<rect x="${ix}" y="${iy}" width="12" height="14" rx="1" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>`);
    parts.push(`<rect x="${ix - 4}" y="${iy + 3}" width="6" height="3" fill="${fill}" stroke="${stroke}" stroke-width="1.1"/>`);
    parts.push(`<rect x="${ix - 4}" y="${iy + 8}" width="6" height="3" fill="${fill}" stroke="${stroke}" stroke-width="1.1"/>`);
  } else {
    const rx = el.kind === 'class' || el.kind === 'interface' || el.kind === 'abstract' || el.kind === 'enum' ? 4 : 8;
    parts.push(
      `<rect x="0" y="0" width="${w}" height="${h}" rx="${rx}" ry="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`
    );
  }

  const tagLabel = el.stereotype
    ? `«${el.stereotype}»`
    : (el.kind !== 'generic' ? `«${el.kind}»` : '');

  const lineHeight = 18;
  const totalTextH = (tagLabel ? 16 : 0) + pe.lines.length * lineHeight;
  let curY = Math.round((h - totalTextH) / 2 + 13);

  if (tagLabel) {
    parts.push(
      `<text x="${cx}" y="${curY}" text-anchor="middle" fill="${mutedColor}" font-size="10.5" font-style="italic">${escapeHtml(tagLabel)}</text>`
    );
    curY += 16;
  }

  parts.push(
    renderMultilineText(
      pe.lines,
      cx,
      curY,
      lineHeight,
      `text-anchor="middle" fill="${textColor}" font-size="13" font-weight="600"`
    )
  );

  parts.push('</g>');
  return parts.join('');
}

function renderPackageRelation(pr: PositionedPackageRelation, index: number, scopeSeed: string): string {
  const rel = pr.relation;
  const stroke = 'var(--puml-edge-stroke, #475569)';
  const labelBg = 'var(--puml-edge-label-bg, #FFFFFF)';
  const labelText = 'var(--puml-edge-label-text, #334155)';
  const dash = rel.style === 'dashed' ? ' stroke-dasharray="6,4"' : '';

  const startMarkerId = markerIdForHead(rel.startHead, true, scopeSeed);
  const endMarkerId = markerIdForHead(rel.endHead, false, scopeSeed);
  const startAttr = startMarkerId ? ` marker-start="url(#${startMarkerId})"` : '';
  const endAttr = endMarkerId ? ` marker-end="url(#${endMarkerId})"` : '';

  const d = pr.curved
    ? `M ${pr.x1} ${pr.y1} Q ${pr.cx} ${pr.cy} ${pr.x2} ${pr.y2}`
    : `M ${pr.x1} ${pr.y1} L ${pr.x2} ${pr.y2}`;

  const edgeKey = `${rel.from}->${rel.to}#${index}`;
  const parts: string[] = [];
  parts.push(
    `<g class="puml-relation puml-pkg-edge" data-relation-id="${escapeHtml(rel.id)}" data-lucivo-edge-key="${escapeHtml(edgeKey)}" data-lucivo-edge-src="${escapeHtml(rel.from)}" data-lucivo-edge-dst="${escapeHtml(rel.to)}">`
  );
  parts.push(
    `<path class="puml-pkg-edge-path" d="${d}" fill="none" stroke="${stroke}" stroke-width="1.6"${dash}${startAttr}${endAttr}/>`
  );

  if (pr.labelLines.length > 0) {
    const rx = -pr.labelWidth / 2;
    const ry = -pr.labelHeight / 2;
    parts.push(`<g class="puml-pkg-edge-label" transform="translate(${pr.labelX}, ${pr.labelY})">`);
    parts.push(
      `<rect x="${rx}" y="${ry}" width="${pr.labelWidth}" height="${pr.labelHeight}" rx="4" ry="4" fill="${labelBg}" fill-opacity="0.92"/>`
    );
    parts.push(
      renderMultilineText(
        pr.labelLines,
        0,
        ry + 14,
        15,
        `text-anchor="middle" fill="${labelText}" font-size="11.5" font-weight="500"`
      )
    );
    parts.push('</g>');
  }

  parts.push('</g>');
  return parts.join('');
}

function renderPackageNote(pn: PositionedPackageNote): string {
  const fill = 'var(--puml-note-bg, #FEF9C3)';
  const stroke = 'var(--puml-note-stroke, #CA8A04)';
  const textColor = 'var(--puml-note-text, #422006)';
  const fold = 10;
  const idAttr = escapeHtml(pn.note.id);
  const targetAttr = escapeHtml(pn.note.targetId || '');
  const w = pn.width;
  const h = pn.height;

  const parts: string[] = [];
  if (pn.anchorX !== undefined && pn.anchorY !== undefined) {
    const ncx = Math.round((pn.x + w / 2) * 10) / 10;
    const ncy = Math.round((pn.y + h / 2) * 10) / 10;
    parts.push(
      `<line class="puml-note-link" data-note-link="${idAttr}" x1="${pn.anchorX}" y1="${pn.anchorY}" x2="${ncx}" y2="${ncy}" stroke="${stroke}" stroke-width="1.3" stroke-dasharray="4,3"/>`
    );
  }
  parts.push(
    `<g class="puml-note" data-note-id="${idAttr}" data-lucivo-note-id="${idAttr}" data-note-target="${targetAttr}" data-width="${w}" data-height="${h}" transform="translate(${pn.x}, ${pn.y})">`
  );
  const path = [
    `M 0 0`,
    `L ${w - fold} 0`,
    `L ${w} ${fold}`,
    `L ${w} ${h}`,
    `L 0 ${h} Z`
  ].join(' ');
  parts.push(`<path d="${path}" fill="${fill}" stroke="${stroke}" stroke-width="1.3"/>`);
  parts.push(
    `<path d="M ${w - fold} 0 L ${w - fold} ${fold} L ${w} ${fold}" fill="none" stroke="${stroke}" stroke-width="1.2"/>`
  );
  parts.push(
    renderMultilineText(
      pn.lines,
      12,
      19,
      17,
      `text-anchor="start" fill="${textColor}" font-size="12"`
    )
  );
  parts.push('</g>');
  return parts.join('');
}

/**
 * PlantUML パッケージ図モデルとレイアウト結果から SVG 文字列を生成する（DD-PLANTUML-022）。
 */
export function renderPlantUmlPackageSvg(
  model: PlantUmlPackageModel,
  layout: PackageLayout,
  scopeSeed = 'pkg'
): string {
  const bgFill = 'var(--puml-bg, transparent)';
  const titleColor = 'var(--puml-title-text, #0F172A)';
  const ariaLabel = model.title ? ` aria-label="${escapeHtml(model.title)}"` : '';

  // コンテナは浅い（親）順に描画し、ネスト構造を正しく重ねる
  const sortedContainers = [...layout.containers].sort((a, b) => a.depth - b.depth);

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" class="lucivo-puml-svg lucivo-puml-package-svg lucivo-mermaid-editable" role="img" aria-roledescription="plantuml-package"${ariaLabel} viewBox="0 0 ${layout.width} ${layout.height}" width="${layout.width}" height="${layout.height}" style="font-family: var(--font-sans, 'Inter', 'Noto Sans JP', sans-serif); background: ${bgFill};">`,
    renderPackageMarkers(scopeSeed)
  ];

  if (layout.titleLines.length > 0 && layout.titleY !== undefined) {
    parts.push(
      renderMultilineText(
        layout.titleLines,
        Math.round(layout.width / 2),
        layout.titleY,
        20,
        `text-anchor="middle" fill="${titleColor}" font-size="16" font-weight="700" class="puml-diagram-title"`
      )
    );
  }

  parts.push('<g class="puml-pkg-containers">');
  for (const pc of sortedContainers) {
    parts.push(renderPackageContainer(pc));
  }
  parts.push('</g>');

  parts.push('<g class="puml-pkg-relations">');
  layout.relations.forEach((pr, idx) => {
    parts.push(renderPackageRelation(pr, idx, scopeSeed));
  });
  parts.push('</g>');

  parts.push('<g class="puml-pkg-elements">');
  for (const pe of layout.elements) {
    parts.push(renderPackageElement(pe));
  }
  parts.push('</g>');

  if (layout.notes.length > 0) {
    parts.push('<g class="puml-pkg-notes">');
    for (const pn of layout.notes) {
      parts.push(renderPackageNote(pn));
    }
    parts.push('</g>');
  }

  parts.push('</svg>');
  return parts.join('');
}
