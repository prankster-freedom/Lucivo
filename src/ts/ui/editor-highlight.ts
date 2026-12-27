/* ==========================================================================
   エディタ軽量 Markdown 強調表示（FR-WORKSPACE-012, ARC-WORKSPACE-012）
   textarea の上に重ねたバックドロップへ、表示領域中心のチャンクウィンドウで
   基本構文のハイライトを描画し、入力・スクロールの高速性を維持する。
   ========================================================================== */

export const FULL_HIGHLIGHT_CHAR_LIMIT = 15000;
export const FULL_HIGHLIGHT_LINE_LIMIT = 300;
export const HIGHLIGHT_CHUNK_LINES = 50;
export const HIGHLIGHT_WINDOW_CHUNKS = 5;

export interface HighlightWindow {
  beforeText: string;
  visibleLines: string[];
  afterText: string;
  startLine: number;
  endLine: number;
  startInFence: boolean;
  startFenceChar: string;
}

export function escapeHighlightHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isValidHexLength(hex: string): boolean {
  const digits = hex.length - 1;
  return digits === 3 || digits === 4 || digits === 6 || digits === 8;
}

function renderPlainWithColors(text: string): string {
  const colorRe = /#[0-9a-fA-F]{3,8}\b/g;
  let out = '';
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = colorRe.exec(text)) !== null) {
    const hex = match[0];
    if (!isValidHexLength(hex)) continue;
    if (match.index > last) {
      out += escapeHighlightHtml(text.slice(last, match.index));
    }
    const safeHex = escapeHighlightHtml(hex);
    out += `<span class="ed-hl-color" style="--ed-swatch:${safeHex}">${safeHex}</span>`;
    last = match.index + hex.length;
  }
  if (last < text.length) {
    out += escapeHighlightHtml(text.slice(last));
  }
  return out;
}

const INLINE_TOKEN_RE = /(`[^`\n]+`|!?\[[^\]\n]*\]\([^)\n]*\)|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\*[^*\n]+\*|_[^_\n]+_|#[0-9a-fA-F]{3,8}\b)/g;

export function highlightInlineMarkdown(line: string): string {
  if (!line) return '';
  let out = '';
  let last = 0;
  INLINE_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = INLINE_TOKEN_RE.exec(line)) !== null) {
    const token = match[0];
    if (token.startsWith('#') && !isValidHexLength(token)) {
      continue;
    }
    if (match.index > last) {
      out += escapeHighlightHtml(line.slice(last, match.index));
    }
    if (token.startsWith('`')) {
      out += `<span class="ed-hl-code">${renderPlainWithColors(token)}</span>`;
    } else if (token.startsWith('![') || token.startsWith('[')) {
      const sep = token.indexOf('](');
      if (sep !== -1) {
        const label = token.slice(0, sep + 1);
        const urlPart = token.slice(sep + 1);
        out += `<span class="ed-hl-link">${escapeHighlightHtml(label)}</span><span class="ed-hl-link-url">${escapeHighlightHtml(urlPart)}</span>`;
      } else {
        out += `<span class="ed-hl-link">${escapeHighlightHtml(token)}</span>`;
      }
    } else if (token.startsWith('**') || token.startsWith('__')) {
      out += `<span class="ed-hl-strong">${renderPlainWithColors(token)}</span>`;
    } else if (token.startsWith('~~')) {
      out += `<span class="ed-hl-del">${escapeHighlightHtml(token)}</span>`;
    } else if (token.startsWith('*') || token.startsWith('_')) {
      out += `<span class="ed-hl-em">${renderPlainWithColors(token)}</span>`;
    } else if (token.startsWith('#')) {
      const safeHex = escapeHighlightHtml(token);
      out += `<span class="ed-hl-color" style="--ed-swatch:${safeHex}">${safeHex}</span>`;
    } else {
      out += escapeHighlightHtml(token);
    }
    last = match.index + token.length;
  }
  if (last < line.length) {
    out += escapeHighlightHtml(line.slice(last));
  }
  return out;
}

function matchFenceLine(line: string): string | null {
  const m = /^\s*(`{3,}|~{3,})/.exec(line);
  return m ? m[1] : null;
}

export function scanFenceStateBeforeLine(lines: string[], targetLine: number): { inFence: boolean; fenceChar: string } {
  let inFence = false;
  let fenceChar = '';
  const limit = Math.min(targetLine, lines.length);
  for (let i = 0; i < limit; i++) {
    const marker = matchFenceLine(lines[i]);
    if (!marker) continue;
    if (!inFence) {
      inFence = true;
      fenceChar = marker[0];
    } else if (marker[0] === fenceChar) {
      inFence = false;
      fenceChar = '';
    }
  }
  return { inFence, fenceChar };
}

export function highlightMarkdownLines(
  lines: string[],
  startInFence = false,
  startFenceChar = ''
): { html: string; endInFence: boolean; endFenceChar: string } {
  let inFence = startInFence;
  let fenceChar = startFenceChar;
  const parts: string[] = new Array(lines.length);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const marker = matchFenceLine(line);
    if (marker) {
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        parts[i] = `<span class="ed-hl-fence">${escapeHighlightHtml(line)}</span>`;
        continue;
      }
      if (marker[0] === fenceChar) {
        inFence = false;
        fenceChar = '';
        parts[i] = `<span class="ed-hl-fence">${escapeHighlightHtml(line)}</span>`;
        continue;
      }
    }

    if (inFence) {
      parts[i] = `<span class="ed-hl-code-line">${renderPlainWithColors(line)}</span>`;
      continue;
    }

    if (/^#{1,6}(?:\s|$)/.test(line)) {
      parts[i] = `<span class="ed-hl-heading">${highlightInlineMarkdown(line)}</span>`;
    } else if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      parts[i] = `<span class="ed-hl-hr">${escapeHighlightHtml(line)}</span>`;
    } else if (/^>/.test(line)) {
      const qMatch = /^(>\s?)(.*)$/.exec(line);
      if (qMatch) {
        parts[i] = `<span class="ed-hl-quote">${escapeHighlightHtml(qMatch[1])}${highlightInlineMarkdown(qMatch[2])}</span>`;
      } else {
        parts[i] = `<span class="ed-hl-quote">${escapeHighlightHtml(line)}</span>`;
      }
    } else {
      const listMatch = /^(\s*(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?)(.*)$/.exec(line);
      if (listMatch) {
        parts[i] = `<span class="ed-hl-list">${escapeHighlightHtml(listMatch[1])}</span>${highlightInlineMarkdown(listMatch[2])}`;
      } else {
        parts[i] = highlightInlineMarkdown(line);
      }
    }
  }

  return {
    html: parts.join('\n'),
    endInFence: inFence,
    endFenceChar: fenceChar
  };
}

export function computeHighlightWindow(
  text: string,
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number
): HighlightWindow {
  const lines = text.split('\n');
  if (text.length <= FULL_HIGHLIGHT_CHAR_LIMIT && lines.length <= FULL_HIGHLIGHT_LINE_LIMIT) {
    return {
      beforeText: '',
      visibleLines: lines,
      afterText: '',
      startLine: 0,
      endLine: lines.length,
      startInFence: false,
      startFenceChar: ''
    };
  }

  const maxScroll = Math.max(1, scrollHeight - clientHeight);
  // safe-div: scrollHeight > clientHeight かつ Math.max(1, ...) により maxScroll >= 1 が保証されている
  const ratio = scrollHeight > clientHeight ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 0;
  const approxLine = Math.floor(ratio * lines.length);
  const chunkIndex = Math.floor(approxLine / HIGHLIGHT_CHUNK_LINES);
  const startLine = Math.max(0, (chunkIndex - 1) * HIGHLIGHT_CHUNK_LINES);
  const endLine = Math.min(lines.length, startLine + HIGHLIGHT_CHUNK_LINES * HIGHLIGHT_WINDOW_CHUNKS);
  const { inFence, fenceChar } = scanFenceStateBeforeLine(lines, startLine);

  return {
    beforeText: startLine > 0 ? lines.slice(0, startLine).join('\n') + '\n' : '',
    visibleLines: lines.slice(startLine, endLine),
    afterText: endLine < lines.length ? '\n' + lines.slice(endLine).join('\n') : '',
    startLine,
    endLine,
    startInFence: inFence,
    startFenceChar: fenceChar
  };
}

interface HighlightCache {
  text: string;
  startLine: number;
  endLine: number;
  beforeText: string;
  afterText: string;
  rafId: number;
}

const hlCache: HighlightCache = {
  text: '',
  startLine: -1,
  endLine: -1,
  beforeText: '',
  afterText: '',
  rafId: 0
};

export function syncEditorHighlight(force = false): void {
  const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement | null;
  const backdrop = document.getElementById('markdown-editor-backdrop');
  const beforeEl = document.getElementById('editor-hl-before');
  const visibleEl = document.getElementById('editor-hl-visible');
  const afterEl = document.getElementById('editor-hl-after');
  if (!editor || !backdrop || !beforeEl || !visibleEl || !afterEl) return;

  backdrop.scrollTop = editor.scrollTop;
  backdrop.scrollLeft = editor.scrollLeft;

  const text = editor.value;
  const win = computeHighlightWindow(text, editor.scrollTop, editor.scrollHeight, editor.clientHeight);
  if (!force && hlCache.text === text && hlCache.startLine === win.startLine && hlCache.endLine === win.endLine) {
    return;
  }

  if (hlCache.beforeText !== win.beforeText) {
    beforeEl.textContent = win.beforeText;
    hlCache.beforeText = win.beforeText;
  }
  const { html } = highlightMarkdownLines(win.visibleLines, win.startInFence, win.startFenceChar);
  visibleEl.innerHTML = html;
  if (hlCache.afterText !== win.afterText) {
    afterEl.textContent = win.afterText;
    hlCache.afterText = win.afterText;
  }

  hlCache.text = text;
  hlCache.startLine = win.startLine;
  hlCache.endLine = win.endLine;
  backdrop.scrollTop = editor.scrollTop;
}

export function setupEditorHighlight(): void {
  const editor = document.getElementById('markdown-editor') as HTMLTextAreaElement | null;
  const backdrop = document.getElementById('markdown-editor-backdrop');
  if (!editor || !backdrop) return;

  editor.addEventListener('scroll', () => {
    backdrop.scrollTop = editor.scrollTop;
    backdrop.scrollLeft = editor.scrollLeft;
    if (hlCache.rafId) return;
    hlCache.rafId = requestAnimationFrame(() => {
      hlCache.rafId = 0;
      syncEditorHighlight(false);
    });
  }, { passive: true });

  editor.addEventListener('input', () => {
    syncEditorHighlight(true);
  });

  syncEditorHighlight(true);
}
