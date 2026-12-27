/* ==========================================================================
   Mermaid 手動レイアウト編集時限定操作バー（ARC-MERMAID-008, DD-MERMAID-105）
   ・未編集時は非表示とし、手動配置発生時のみリセット／JSON 保存／Markdown 反映ボタンを描画
   ========================================================================== */
import { escapeHtml } from '../../utils/escape';

export interface ActionBarHandlers {
  onReset: () => void;
  onExport: () => void;
  onApply: () => void;
}

export function isEn(): boolean {
  return typeof document !== 'undefined' && document.documentElement.lang === 'en';
}

export function uiText(ja: string, en: string, english = isEn()): string {
  return english ? en : ja;
}

export function buildActionBarMarkup(isVscode: boolean, english = isEn()): string {
  const applyLabel = isVscode
    ? uiText('エディタに反映', 'Apply to Editor', english)
    : uiText('Markdown に反映', 'Apply to Markdown', english);
  const jsonLabel = uiText('JSON 保存', 'Save JSON', english);
  const resetLabel = uiText('配置リセット', 'Reset layout', english);
  return `<span class="mermaid-layout-badge">${escapeHtml(uiText('手動配置', 'Manual layout', english))}</span>`
    + `<div class="c4-bar-spacer"></div>`
    + `<div class="c4-layout-actions">`
    + `<button type="button" class="c4-layout-btn" data-mermaid-layout-reset="true">${escapeHtml(resetLabel)}</button>`
    + `<button type="button" class="c4-layout-btn" data-mermaid-layout-export="true">${escapeHtml(jsonLabel)}</button>`
    + `<button type="button" class="c4-layout-btn c4-layout-btn-primary" data-mermaid-layout-apply="true">${escapeHtml(applyLabel)}</button>`
    + `</div>`;
}

export function ensureActionBarElement(frameEl: HTMLElement, viewportEl: HTMLElement): HTMLElement {
  const existing = frameEl.querySelector(':scope > .lucivo-mermaid-layout-bar') as HTMLElement | null;
  if (existing) return existing;
  const el = document.createElement('div');
  el.className = 'lucivo-mermaid-layout-bar hidden';
  frameEl.insertBefore(el, viewportEl);
  return el;
}

export function clearActionBarElement(frameEl: HTMLElement): void {
  const oldBar = frameEl.querySelector(':scope > .lucivo-mermaid-layout-bar');
  if (oldBar) {
    oldBar.innerHTML = '';
    oldBar.classList.add('hidden');
  }
}

export function renderMermaidLayoutActionBar(
  hostEl: HTMLElement,
  visible: boolean,
  isVscode: boolean,
  handlers: ActionBarHandlers
): void {
  if (!visible) {
    hostEl.innerHTML = '';
    hostEl.classList.add('hidden');
    return;
  }
  hostEl.classList.remove('hidden');
  hostEl.innerHTML = buildActionBarMarkup(isVscode);

  const resetBtn = hostEl.querySelector('[data-mermaid-layout-reset]') as HTMLButtonElement | null;
  if (resetBtn) {
    resetBtn.onclick = ev => {
      ev.stopPropagation();
      handlers.onReset();
    };
  }
  const exportBtn = hostEl.querySelector('[data-mermaid-layout-export]') as HTMLButtonElement | null;
  if (exportBtn) {
    exportBtn.onclick = ev => {
      ev.stopPropagation();
      handlers.onExport();
    };
  }
  const applyBtn = hostEl.querySelector('[data-mermaid-layout-apply]') as HTMLButtonElement | null;
  if (applyBtn) {
    applyBtn.onclick = ev => {
      ev.stopPropagation();
      handlers.onApply();
    };
  }
}
