/* ==========================================================================
   シーケンス図 Visual スタイル造形プロファイル（ARC-MERMAID-009, DD-MERMAID-106）
   ・全 16 スタイル別のアクター矩形／ラベル造形とライフライン・メッセージ装飾を適用
   ========================================================================== */
// @ts-nocheck
import { state } from '../../ui/state';
import { styleSequenceDiagram } from '../svg-helpers';
import { resolveContrastTextColor } from './theme-tokens';

export function decorateVisualSequence(svg, styleMode, visualSpec, uid) {
  const isDark = state.appearance === 'dark';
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
      rect.style.setProperty('fill', ['#7EA6BF', '#D45D53', '#967B9E', '#ECB674'][idx % 4], 'important');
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
  const onDarkBox = styleMode === 'circles' || styleMode === 'synthwave' || styleMode === 'cyberpunk';
  const usesFixedLightBox = styleMode === 'shapes'
    || styleMode === 'swiss'
    || styleMode === 'pixel'
    || styleMode === 'minimalism'
    || styleMode === 'deco';
  const specBg = visualSpec.nodeBg || (styleMode === 'cottagecore' ? '#FFFDF7' : '#FFFFFF');
  const hasDarkSpecBg = !onDarkBox
    && !usesFixedLightBox
    && /^#[0-9a-fA-F]{6}$/.test(specBg)
    && resolveContrastTextColor(specBg) === '#FFFFFF';
  const actorTextColor = onDarkBox
    ? '#FFFFFF'
    : (styleMode === 'deco'
      ? '#1B2A4A'
      : (hasDarkSpecBg ? (visualSpec.nodeText || '#F1F5F9') : '#1E293B'));
  svg.querySelectorAll('text.actor, text.actor tspan').forEach(el => {
    if (el.closest('.actor-man')) return;
    el.style.setProperty('fill', actorTextColor, 'important');
    if (onDarkBox) el.style.setProperty('font-weight', '700', 'important');
  });
  styleSequenceDiagram(svg, {
    lifeline: visualSpec.lifeline,
    activationBg: visualSpec.activationBg,
    activationBorder: visualSpec.activationBorder,
    signal: visualSpec.edgeStroke,
    numberText: isDark ? '#0F172A' : '#FFFFFF',
    messageText: visualSpec.nodeText
  });
}
