// ベクター図形領域（VectorPathSpec[]）からのクリーンな SVG 抽出（DD-PDF2MD-040）

import { bboxesOverlap, roundCoord } from '../evaluator';
import type { BBox, RawPageData, VectorPathSpec } from '../types';

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeSvgColor(color: string | null | undefined, fallback: string): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\)$/.test(trimmed)) return trimmed;
  if (trimmed === 'none' || trimmed === 'transparent') return 'none';
  return fallback;
}

function buildPathD(spec: VectorPathSpec): string {
  const parts: string[] = [];
  for (const cmd of spec.commands) {
    const c = cmd.coords.map(n => roundCoord(n));
    switch (cmd.op) {
      case 'M':
        parts.push(`M ${c[0]} ${c[1]}`);
        break;
      case 'L':
        parts.push(`L ${c[0]} ${c[1]}`);
        break;
      case 'C':
        parts.push(`C ${c[0]} ${c[1]} ${c[2]} ${c[3]} ${c[4]} ${c[5]}`);
        break;
      case 'Z':
        parts.push('Z');
        break;
    }
  }
  return parts.join(' ');
}

/**
 * 指定された bbox 領域に含まれるベクターパス群から、単体完結した SVG 文字列を生成する。
 */
export function extractVectorRegionSvg(bbox: BBox, rawPage: RawPageData): string | null {
  const matchingPaths: VectorPathSpec[] = [];
  for (const region of rawPage.visualRegions) {
    if (region.kind !== 'vector' || !region.vectorPaths) continue;
    if (!bboxesOverlap(bbox, region.bbox, 2)) continue;
    for (const p of region.vectorPaths) {
      if (bboxesOverlap(bbox, p.bbox, 2) && p.commands.length > 0) {
        matchingPaths.push(p);
      }
    }
  }

  if (matchingPaths.length === 0) return null;

  const pad = 4;
  const vx = roundCoord(Math.max(0, bbox[0] - pad));
  const vy = roundCoord(Math.max(0, bbox[1] - pad));
  const vw = roundCoord(Math.max(16, bbox[2] - bbox[0] + pad * 2));
  const vh = roundCoord(Math.max(16, bbox[3] - bbox[1] + pad * 2));

  const pathElements: string[] = [];
  for (const spec of matchingPaths) {
    const d = buildPathD(spec);
    if (!d) continue;
    const fill = sanitizeSvgColor(spec.fillColor, 'none');
    const stroke = sanitizeSvgColor(spec.strokeColor, 'none');
    if (fill === 'none' && stroke === 'none') continue;
    const strokeWidth = roundCoord(Math.max(0.5, spec.lineWidth ?? 1));
    const strokeAttrs =
      stroke !== 'none'
        ? ` stroke="${escapeXmlAttr(stroke)}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"`
        : '';
    pathElements.push(`  <path d="${escapeXmlAttr(d)}" fill="${escapeXmlAttr(fill)}"${strokeAttrs} />`);
  }

  if (pathElements.length === 0) return null;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${Math.round(vw)}" height="${Math.round(vh)}">`,
    `  <rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="#ffffff" />`,
    ...pathElements,
    '</svg>',
  ].join('\n');
}
