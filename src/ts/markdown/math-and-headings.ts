// @ts-nocheck
import { escapeHtml } from '../utils/escape';
import { fnv1aHash } from '../utils/hash';
import { treeTokenFor } from './tree';
import { MATH_PLOT_BOX, getTexPlotSpec, getCachedMathPlotDataUrl } from '../math/plot';
import { state, mathCache, loadLibrary } from '../ui/state';
import { t } from '../i18n';

// 置き場所の中身は TeX の原文。KaTeX を読み込めない場合は原文がそのまま表示される（DD-MARKDOWN-093、DD-MARKDOWN-103）
export function mathPlaceholder(tag, tex, isDisplay, raw) {
  return `<${tag} class="lucivo-math" data-display="${isDisplay}" data-tex="${escapeHtml(tex)}">${escapeHtml(raw)}</${tag}>`;
}

export const mathBlockExtension = {
  name: 'mathBlock',
  level: 'block',
  start: src => {
    const m = src.match(/^\$\$/m);
    return m ? m.index : undefined;
  },
  tokenizer(src) {
    const m = /^\$\$[^\S\n]*\n?([\s\S]+?)\n?[^\S\n]*\$\$[^\S\n]*(?:\n+|$)/.exec(src);
    if (m) return { type: 'mathBlock', raw: m[0], text: m[1].trim() };
  },
  renderer: token => `${mathPlaceholder('div', token.text, true, token.raw.trim())}\n`
};

// $…$ は、開きの直後・閉じの直前が空白でなく、閉じの直後が数字でない場合だけ数式にする（「$5 と $10」を除くため）。
// 中身にバッククォートを含めない。後ろのインラインコードの中の $ を閉じの $ と取り違えないため
export const mathInlineExtension = {
  name: 'mathInline',
  level: 'inline',
  start: src => {
    const index = src.indexOf('$');
    return index >= 0 ? index : undefined;
  },
  tokenizer(src) {
    const display = /^\$\$((?:\\.|[^\\$`])+?)\$\$/.exec(src);
    if (display) return { type: 'mathInline', raw: display[0], text: display[1].trim(), display: true };
    const inline = /^\$(?!\s)((?:\\.|[^\\$`\n])+?)(?<!\s)\$(?!\d)/.exec(src);
    if (inline) return { type: 'mathInline', raw: inline[0], text: inline[1], display: false };
  },
  renderer: token => mathPlaceholder('span', token.text, token.display, token.raw)
};

export function setupMarkedMath() {
  marked.use({ extensions: [mathBlockExtension, mathInlineExtension] });
}

// 見出しに元の Markdown の行番号（renderApp() が最上位の見出しのトークンに付けた srcLine）を data-src-line として出力する。
// Split 表示の編集位置への追従（FR-WORKSPACE-003）が、プレビューの見出しと元の行を対応づけるために使う（DD-WORKSPACE-060）
export function setupMarkedHeadings() {
  marked.use({
    renderer: {
      heading(token) {
        const attr = Number.isInteger(token.srcLine) ? ` data-src-line="${token.srcLine}"` : '';
        return `<h${token.depth}${attr}>${this.parser.parseInline(token.tokens)}</h${token.depth}>\n`;
      }
    }
  });
}

// サニタイズ後の HTML に入れた置き場所へ描画する。trust: false で、リンクや任意の属性を作るコマンドは描画しない
// KaTeX は、数式が初めて現れたときに読み込む。読み込めなければ置き場所の原文のまま（DD-MARKDOWN-103）。
// Visualモードでは x の関数の数式を検出し、PNG ラスター画像の補足グラフを数式と併記する（FR-VISUAL-012, DD-VISUAL-094）
export function renderMath(container) {
  const targets = container.querySelectorAll('.lucivo-math');
  if (targets.length === 0) return;
  if (!window.katex) {
    loadLibrary('katex').then(ok => { if (ok && container.isConnected) renderMath(container); });
    return;
  }
  const isVisualStage = state.isVisualMode
    && (container.id === 'visual-stage-container'
      || Boolean(container.closest?.('#visual-stage-container'))
      || Boolean(container.classList?.contains('exhibition-slab')));
  targets.forEach(el => {
    const isDisplay = el.dataset.display === 'true';
    const tex = el.dataset.tex || '';
    const key = `${isDisplay ? 'D' : 'I'}:${tex}`;
    if (!mathCache.has(key)) {
      mathCache.set(key, katex.renderToString(tex, {
        displayMode: isDisplay,
        throwOnError: false,
        trust: false,
        output: 'htmlAndMathml'
      }));
    }
    const katexHtml = mathCache.get(key);
    const plotSpec = isVisualStage && !el.closest('svg') ? getTexPlotSpec(tex) : null;
    if (plotSpec) {
      const dataUrl = getCachedMathPlotDataUrl(plotSpec, isDisplay, state.infographicStyle, state.appearance, tex);
      const box = isDisplay ? MATH_PLOT_BOX.block : MATH_PLOT_BOX.inline;
      const aria = t('render.mathPlotAria', { labels: plotSpec.fns.map(f => f.label).join(', ') });
      el.classList.add('has-math-plot', isDisplay ? 'is-block-plot' : 'is-inline-plot');
      const tag = isDisplay ? 'div' : 'span';
      el.innerHTML = `<${tag} class="vs-math-formula">${katexHtml}</${tag}>`
        + `<img class="vs-math-plot-img${isDisplay ? '' : ' is-inline'}" src="${dataUrl}" width="${box.w}" height="${box.h}" alt="${escapeHtml(aria)}" />`;
    } else {
      el.classList.remove('has-math-plot', 'is-block-plot', 'is-inline-plot');
      el.innerHTML = katexHtml;
    }
  });
  fitTwoColMath(container);
}

// 2 段組み内のブロック数式が段幅を超えるとき、文字を縮小して段内に収める（#263）
// shouldSkipSlab が true を返す画面外スラブは強制レイアウトを避けてスキップする（#274）
export function fitTwoColMath(container: HTMLElement | null, shouldSkipSlab?: (slab: Element) => boolean): void {
  if (!container) return;
  const targets = container.querySelectorAll(':is(.vs-two-col-body, .pf-col) .lucivo-math[data-display="true"]');
  if (targets.length === 0) return;
  const items: { box: HTMLElement; formula: HTMLElement; ratio: number }[] = [];
  targets.forEach(node => {
    const el = node as HTMLElement;
    if (shouldSkipSlab) {
      const slab = el.closest('.exhibition-slab');
      if (slab && shouldSkipSlab(slab)) return;
    }
    const box = (el.querySelector('.vs-math-formula') || el) as HTMLElement;
    const formula = (box.querySelector('.katex-display > .katex') || box.querySelector('.katex')) as HTMLElement | null;
    if (formula) items.push({ box, formula, ratio: 1 });
  });
  if (items.length === 0) return;
  // 一括 Reset → 一括 Read → 一括 Write で強制レイアウトを 1 回に抑える
  for (const item of items) item.formula.style.fontSize = '';
  for (const item of items) {
    const bw = item.box.clientWidth;
    const nw = item.formula.scrollWidth;
    // safe-div: 直前の bw > 0 && nw > bw により nw > 0 が保証済み
    if (bw > 0 && nw > bw) item.ratio = Math.max(0.5, (bw - 2) / nw);
  }
  for (const item of items) {
    if (item.ratio < 1) item.formula.style.fontSize = `${(item.ratio * 100).toFixed(2)}%`;
  }
}

/* ==========================================================================
   SVG ポストプロセッサ (通常モード vs リファレンス4大インフォグラフィック)
   ========================================================================== */

