/* ==========================================================================
   PlantUML ユースケース図 DOM コントローラ（DD-PLANTUML-014）
   ・構文解析 → レイアウト → SVG 描画 → viewport 挿入
   ・未対応構文の控えめな警告バッジ＋展開パネル
   ・致命的構文エラー時の行番号付きエラーパネル
   ========================================================================== */
import { escapeHtml } from '../../utils/escape';
import { fnv1aHash } from '../../utils/hash';
import { parsePlantUmlUseCase } from './parser';
import { layoutPlantUmlUseCase } from './layout';
import { renderPlantUmlUseCaseSvg } from './renderer';
import { PlantUmlSyntaxError, type ParseWarning } from './types';

export interface MountPlantUmlOptions {
  frameEl: HTMLElement;
  viewportEl: HTMLElement;
  code: string;
  isVisual: boolean;
  onRendered?: (svgEl: SVGSVGElement) => void;
}

function isEn(): boolean {
  return typeof document !== 'undefined' && document.documentElement.lang === 'en';
}

function uiText(ja: string, en: string): string {
  return isEn() ? en : ja;
}

function renderWarningBar(frameEl: HTMLElement, viewportEl: HTMLElement, warnings: ParseWarning[]): void {
  const existing = frameEl.querySelector(':scope > .lucivo-puml-warnings-wrap');
  if (existing) existing.remove();
  if (warnings.length === 0) return;

  const wrap = document.createElement('div');
  wrap.className = 'lucivo-puml-warnings-wrap';

  const label = uiText(
    `未対応構文を ${warnings.length} 件スキップ`,
    `${warnings.length} unsupported directive(s) skipped`
  );
  const itemsHtml = warnings
    .map(w => `<li><span class="puml-warn-line">L${w.line}</span> ${escapeHtml(w.message)}</li>`)
    .join('');

  wrap.innerHTML = [
    `<button type="button" class="puml-warning-badge" aria-expanded="false">${escapeHtml(label)}</button>`,
    `<ul class="puml-warning-list" hidden>${itemsHtml}</ul>`
  ].join('');

  const btn = wrap.querySelector('.puml-warning-badge') as HTMLButtonElement | null;
  const list = wrap.querySelector('.puml-warning-list') as HTMLElement | null;
  if (btn && list) {
    btn.addEventListener('click', () => {
      const open = !list.hidden;
      list.hidden = open;
      btn.setAttribute('aria-expanded', String(!open));
    });
  }

  frameEl.insertBefore(wrap, viewportEl);
}

export function mountPlantUmlBlock(options: MountPlantUmlOptions): void {
  const { frameEl, viewportEl, code, onRendered } = options;
  frameEl.classList.add('lucivo-plantuml-card');

  try {
    const model = parsePlantUmlUseCase(code);
    const layout = layoutPlantUmlUseCase(model);
    const scopeSeed = fnv1aHash(code).slice(0, 8);
    const svgHtml = renderPlantUmlUseCaseSvg(model, layout, scopeSeed);

    renderWarningBar(frameEl, viewportEl, model.warnings);
    viewportEl.innerHTML = svgHtml;

    const svgEl = viewportEl.querySelector(':scope > svg') as SVGSVGElement | null;
    if (svgEl && onRendered) {
      onRendered(svgEl);
    }
  } catch (err) {
    const existing = frameEl.querySelector(':scope > .lucivo-puml-warnings-wrap');
    if (existing) existing.remove();

    const line = err instanceof PlantUmlSyntaxError ? err.line : null;
    const msg = err instanceof Error ? err.message : String(err);
    const title = uiText('PlantUML ユースケース図の構文エラー', 'PlantUML Use Case Syntax Error');
    const linePrefix = line !== null ? `Line ${line}: ` : '';
    viewportEl.innerHTML = `<div class="puml-error-panel" role="alert"><div class="puml-error-title">${escapeHtml(title)}</div><div class="puml-error-message">${escapeHtml(linePrefix + msg)}</div></div>`;
  }
}
