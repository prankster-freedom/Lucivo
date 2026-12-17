/* ==========================================================================
   Visual 7 スタイル × カラートーン × Light/Dark 実効色・SVG defs 解決（ARC-MERMAID-009, DD-MERMAID-106）
   ========================================================================== */
// @ts-nocheck
import { mixHex } from '../../utils/color';
import {
  getToneEntry,
  getEffectiveVisualPalette,
  LIGHT_SECTION_TEXT,
  state
} from '../../ui/state';

let visualDefSeq = 0;

/**
 * Light のマインドマップ中心色など、背景輝度に応じた可読文字色を返す。
 */
export function resolveContrastTextColor(hex: string): string {
  const v = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * lin((v >> 16) & 255) + 0.7152 * lin((v >> 8) & 255) + 0.0722 * lin(v & 255);
  return luminance < 0.3 ? '#FFFFFF' : LIGHT_SECTION_TEXT;
}

/**
 * Visual Stage で使う影・グラデーションを SVG の <defs> に追加し、id の接尾辞を返す。
 */
export function addVisualDefs(svg: Element): string {
  let defs = svg.querySelector('defs');
  if (!defs) {
    defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    svg.insertBefore(defs, svg.firstChild);
  }

  const uid = (++visualDefSeq).toString(36);
  const isDark = state.appearance === 'dark';
  const hasCustomTone = Boolean(state.tone && state.tone !== 'default');
  const toneMode = hasCustomTone ? (isDark ? getToneEntry(state.tone).dark : getToneEntry(state.tone).light) : null;
  const palette = hasCustomTone ? getEffectiveVisualPalette(state.infographicStyle, state.appearance) : null;
  const softGrad = (hex: string) => (isDark
    ? [mixHex(hex, toneMode.canvasBg, 0.32), mixHex(hex, toneMode.canvasBg, 0.54)]
    : [mixHex(hex, '#FFFFFF', 0.45), mixHex(hex, '#FFFFFF', 0.74)]);
  const capGrad = (hex: string) => (isDark
    ? [hex, mixHex(hex, '#FFFFFF', 0.28)]
    : [hex, mixHex(hex, '#FFFFFF', 0.24)]);

  const gAmber = hasCustomTone ? softGrad(palette[0]) : (isDark ? ['#F59E0B', '#FDE047'] : ['#E89B27', '#F7D05C']);
  const gAqua = hasCustomTone ? softGrad(palette[1]) : (isDark ? ['#22D3EE', '#A5F3FC'] : ['#73E8F4', '#DAEDFA']);
  const gCoral = hasCustomTone ? softGrad(palette[2]) : (isDark ? ['#FB7185', '#FDA4AF'] : ['#E87C6C', '#F6CBC3']);
  const gLime = hasCustomTone ? softGrad(palette[3]) : (isDark ? ['#4ADE80', '#BEF264'] : ['#8CEE97', '#CEF65B']);
  const capCoral = hasCustomTone ? capGrad(palette[0]) : (isDark ? ['#F08060', '#FFA388'] : ['#E29578', '#ECAC94']);
  const capGold = hasCustomTone ? capGrad(palette[1]) : (isDark ? ['#F0B429', '#FFD466'] : ['#E5AD35', '#F3C868']);
  const capViolet = hasCustomTone ? capGrad(palette[2]) : (isDark ? ['#8CA6F8', '#B4C6FF'] : ['#9AAEE4', '#BAC7EC']);
  const capTeal = hasCustomTone ? capGrad(palette[3]) : (isDark ? ['#45C4C0', '#7AE0DC'] : ['#64ADB0', '#88C4C6']);

  defs.insertAdjacentHTML('beforeend', `
    <filter id="vis-soft-shadow-${uid}" x="-30%" y="-30%" width="160%" height="170%">
      <feDropShadow dx="0" dy="6" stdDeviation="5.5" flood-color="#0F172A" flood-opacity="${isDark ? '0.32' : '0.16'}" />
    </filter>
    <filter id="vis-card-shadow-${uid}" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#0F172A" flood-opacity="${isDark ? '0.28' : '0.14'}" />
    </filter>

    <linearGradient id="vis-g-amber-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${gAmber[0]}" />
      <stop offset="100%" stop-color="${gAmber[1]}" />
    </linearGradient>
    <linearGradient id="vis-g-aqua-${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${gAqua[0]}" />
      <stop offset="100%" stop-color="${gAqua[1]}" />
    </linearGradient>
    <linearGradient id="vis-g-coral-${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${gCoral[0]}" />
      <stop offset="100%" stop-color="${gCoral[1]}" />
    </linearGradient>
    <linearGradient id="vis-g-lime-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${gLime[0]}" />
      <stop offset="100%" stop-color="${gLime[1]}" />
    </linearGradient>

    <linearGradient id="vis-cap-coral-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${capCoral[0]}" />
      <stop offset="100%" stop-color="${capCoral[1]}" />
    </linearGradient>
    <linearGradient id="vis-cap-gold-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${capGold[0]}" />
      <stop offset="100%" stop-color="${capGold[1]}" />
    </linearGradient>
    <linearGradient id="vis-cap-violet-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${capViolet[0]}" />
      <stop offset="100%" stop-color="${capViolet[1]}" />
    </linearGradient>
    <linearGradient id="vis-cap-teal-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${capTeal[0]}" />
      <stop offset="100%" stop-color="${capTeal[1]}" />
    </linearGradient>
  `);
  return uid;
}
