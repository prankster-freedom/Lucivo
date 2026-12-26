/* ==========================================================================
   SVG 後処理・装飾の共通ヘルパー（ARC-MERMAID-009）
   上位オーケストレータ（svg-postprocess.ts）と下位装飾・補正モジュール間の循環依存を防ぐため分離。
   ========================================================================== */
import { SEQUENCE_MATH_LIFT } from '../ui/state';

export interface SequenceDiagramColors {
  lifeline: string;
  activationBg: string;
  activationBorder: string;
  signal: string;
  numberText: string;
  messageText: string;
}

export function createSvgElement(tag: string, attrs: Record<string, string | number>): SVGElement {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([name, value]) => el.setAttribute(name, String(value)));
  return el;
}

export function hasUserStyle(el: Element | null | undefined, prop: string): boolean {
  if (!el) return false;
  const styled = el as Element & { style?: CSSStyleDeclaration };
  if (styled.style && styled.style.getPropertyValue(prop)) return true;
  const attr = el.getAttribute('style') || '';
  return new RegExp(`(?:^|;)\\s*${prop}\\s*:`, 'i').test(attr);
}

export function hasUserTextColor(el: Element | null | undefined): boolean {
  if (!el) return false;
  if (hasUserStyle(el, 'color') || hasUserStyle(el, 'fill')) return true;
  const parentLabel = el.closest('.label, g.label');
  if (parentLabel && (hasUserStyle(parentLabel, 'color') || hasUserStyle(parentLabel, 'fill'))) return true;
  return false;
}

// シーケンス図のライフライン・活性区間・メッセージ線・矢じりを、背景と見分けられる配色にする（NFR-004）
export function styleSequenceDiagram(svg: Element, colors: SequenceDiagramColors): void {
  // Mermaid はライフラインの class に "200" を含めて出力する（10.9 系は "200"、12.3.0 は "actor-line 200"）ため、id でも拾う
  svg.querySelectorAll<SVGElement>('line[id^="actor"], line[class~="200"], line.actor-line').forEach(line => {
    line.style.setProperty('stroke', colors.lifeline, 'important');
    line.style.setProperty('stroke-width', '1.25px', 'important');
    line.style.setProperty('stroke-dasharray', '5 4', 'important');
  });
  svg.querySelectorAll<SVGElement>('rect[class^="activation"]').forEach(rect => {
    rect.style.setProperty('fill', colors.activationBg, 'important');
    rect.style.setProperty('stroke', colors.activationBorder, 'important');
    rect.style.setProperty('stroke-width', '1.5px', 'important');
  });
  svg.querySelectorAll<SVGElement>('line.messageLine0, line.messageLine1').forEach(line => {
    line.style.setProperty('stroke', colors.signal, 'important');
    line.style.setProperty('stroke-width', '2px', 'important');
  });
  // 応答（-->>）の破線は意味を持つため、線の太さに合わせて間隔だけ広げる
  svg.querySelectorAll<SVGElement>('line.messageLine1').forEach(line => {
    line.style.setProperty('stroke-dasharray', '6 4', 'important');
  });
  svg.querySelectorAll<SVGElement>('marker path, marker circle').forEach(m => {
    m.style.setProperty('fill', colors.signal, 'important');
    m.style.setProperty('stroke', colors.signal, 'important');
  });
  // autonumber の番号は矢じりと同じ色の円の上に載るため、円と対比する色にする
  svg.querySelectorAll<SVGElement>('text.sequenceNumber').forEach(t => {
    t.style.setProperty('fill', colors.numberText, 'important');
  });
  // Mermaid はメッセージの数式（SVG 直下の foreignObject）の下端をメッセージ線にそろえるため、
  // 添字や分母が線に重なる。線から離れるよう上へずらす（DD-MERMAID-051）
  // 数式（MathML）はページの文字色を継承し、Visual Stage の Dark では明るいカードの上で白文字になるため、色も指定する
  svg.querySelectorAll<SVGElement>(':scope > foreignObject').forEach(fo => {
    fo.setAttribute('y', String(parseFloat(fo.getAttribute('y') || '0') - SEQUENCE_MATH_LIFT));
    fo.querySelectorAll<HTMLElement>(':scope > div').forEach(div => div.style.setProperty('color', colors.messageText, 'important'));
  });
}
