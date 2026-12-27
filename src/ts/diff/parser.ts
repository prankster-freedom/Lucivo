// Markdown 原文を差分比較用の構造ブロック・章セクションへ正規化変換する（ARC-DIFF-002, FR-DIFF-002, FR-DIFF-003）。
// 外部依存ゼロ。src/ts/ui/* を import しない。
import { splitFrontMatter } from '../markdown/front-matter';
import { detectDiagramBlock } from '../diagram/core/registry';
import type { DiffDiagramKind } from './contract';

export type DiffBlockKind =
  | 'frontmatter'
  | 'heading'
  | 'paragraph'
  | 'table'
  | 'list'
  | 'blockquote'
  | 'code'
  | 'diagram'
  | 'math'
  | 'hr'
  | 'html'
  | 'other';

export interface DiffTableData {
  headers: string[];
  align: Array<'left' | 'center' | 'right' | null>;
  rows: string[][];
}

export interface DiffDiagramMeta {
  initialViewKey?: string;
  plantUmlKind?: 'usecase' | 'package';
  gitGraphMode?: 'mermaid' | 'commands';
  gitGraphMainBranch?: string;
}

export interface DiffBlock {
  id: string;
  kind: DiffBlockKind;
  raw: string;
  semanticKey: string;
  strictKey: string;
  plainText: string;
  startLine: number;
  endLine: number;
  headingDepth?: number;
  table?: DiffTableData;
  codeLang?: string;
  codeText?: string;
  diagramKind?: DiffDiagramKind;
  diagramMeta?: DiffDiagramMeta;
}

export interface DiffSection {
  id: string;
  index: number;
  heading: DiffBlock | null;
  headingText: string;
  headingDepth: number;
  blocks: DiffBlock[];
  semanticFingerprint: string;
  strictFingerprint: string;
  plainText: string;
}

export interface DiffDocument {
  normalizedMarkdown: string;
  blocks: DiffBlock[];
  sections: DiffSection[];
}

const HARD_BREAK_MARKER = '\u0000HB\u0000';

export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

function countNewlines(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) count++;
  }
  return count;
}

/**
 * 段落や表セル内のソフト改行・連続空白を正規化する。
 * ハードブレーク（行末 2 空白またはバックスラッシュ）は意味差として保持する。
 */
export function normalizeProseText(text: string): string {
  const normalized = normalizeLineEndings(text);
  // ハードブレーク（行末 2 空白以上 または 行末 \）を一時退避
  const withHardBreaks = normalized
    .replace(/[ \t]{2,}\n/g, `${HARD_BREAK_MARKER}\n`)
    .replace(/\\\n/g, `${HARD_BREAK_MARKER}\n`);
  return withHardBreaks
    .replace(/\n/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(new RegExp(` ?${HARD_BREAK_MARKER} ?`, 'g'), HARD_BREAK_MARKER)
    .trim();
}

/**
 * 見出しテキスト等からインライン Markdown 記法（`code`・[text](url)・**bold** 等）を除き、
 * 目次表示に適したプレーンテキストへ整形する。
 */
export function stripInlineMarkdown(text: string): string {
  return normalizeProseText(text)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/\\([\\`*_{}[\]()#+\-.!])/g, '$1')
    .trim();
}

function normalizeDiagramCode(code: string): string {
  return normalizeLineEndings(code)
    .split('\n')
    .map(line => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeMathText(raw: string): string {
  const inner = raw.trim().replace(/^\$\$\s*/, '').replace(/\s*\$\$$/, '');
  return normalizeLineEndings(inner).replace(/\s+/g, ' ').trim();
}

function isBlockMathText(raw: string): boolean {
  const trimmed = normalizeLineEndings(raw).trim();
  if (!trimmed.startsWith('$$') || !trimmed.endsWith('$$')) return false;
  return trimmed.length >= 4;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeListToken(token: any): string {
  const ordered = Boolean(token.ordered);
  const start = ordered ? Number(token.start ?? 1) : 1;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items = Array.isArray(token.items) ? token.items : [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const normalizedItems = items.map((item: any) => {
    const taskPrefix = item.task ? `[${item.checked ? 'x' : ' '}] ` : '';
    const subTokens = Array.isArray(item.tokens) ? item.tokens : [];
    if (subTokens.length > 0) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const parts = subTokens.map((sub: any) => {
        if (sub.type === 'list') return normalizeListToken(sub);
        if (sub.type === 'text' || sub.type === 'paragraph') return normalizeProseText(String(sub.text || sub.raw || ''));
        if (sub.type === 'blockquote') return normalizeBlockquoteRaw(String(sub.text || sub.raw || ''));
        if (sub.type === 'code') return `code:${String(sub.lang || '').trim()}:${normalizeLineEndings(String(sub.text || ''))}`;
        if (sub.type === 'space') return '';
        return normalizeProseText(String(sub.raw || ''));
      }).filter(Boolean);
      return `${taskPrefix}${parts.join('\n')}`;
    }
    return `${taskPrefix}${normalizeProseText(String(item.text || ''))}`;
  });
  return JSON.stringify({ ordered, start, items: normalizedItems });
}

function normalizeBlockquoteRaw(text: string): string {
  const lines = normalizeLineEndings(text)
    .split('\n')
    .map(line => line.replace(/^[ \t]*>[ \t]?/, ''));
  return normalizeProseText(lines.join('\n'));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractTableData(token: any): DiffTableData {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawHeader: any[] = Array.isArray(token.header) ? token.header : [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawRows: any[][] = Array.isArray(token.rows) ? token.rows : [];
  const rawAlign: Array<'left' | 'center' | 'right' | null> = Array.isArray(token.align) ? token.align : [];
  const cellText = (cell: unknown): string => {
    if (cell && typeof cell === 'object' && 'text' in cell) {
      return String((cell as { text: unknown }).text ?? '');
    }
    return String(cell ?? '');
  };
  return {
    headers: rawHeader.map(cellText),
    align: rawAlign.map(a => (a === 'left' || a === 'center' || a === 'right' ? a : null)),
    rows: rawRows.map(row => (Array.isArray(row) ? row.map(cellText) : []))
  };
}

function buildTableSemanticKey(table: DiffTableData): string {
  const normCell = (s: string) => normalizeProseText(s);
  return JSON.stringify({
    h: table.headers.map(normCell),
    r: table.rows.map(row => row.map(normCell))
  });
}

function buildTableStrictKey(raw: string): string {
  return normalizeLineEndings(raw).replace(/\n+$/, '');
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildBlockFromToken(token: any, id: string, startLine: number): DiffBlock {
  const rawNormalized = normalizeLineEndings(String(token.raw || ''));
  const rawTrimmedEnd = rawNormalized.replace(/\n+$/, '');
  const endLine = startLine + countNewlines(rawTrimmedEnd);
  const type = String(token.type || 'other');

  if (type === 'heading') {
    const depth = Math.min(6, Math.max(1, Number(token.depth) || 1));
    const headingText = normalizeProseText(String(token.text || ''));
    return {
      id,
      kind: 'heading',
      raw: rawTrimmedEnd,
      semanticKey: `heading:h${depth}:${headingText}`,
      strictKey: `heading:${rawTrimmedEnd}`,
      plainText: headingText,
      startLine,
      endLine,
      headingDepth: depth
    };
  }

  if (type === 'table') {
    const table = extractTableData(token);
    const plainLines = [
      table.headers.map(normalizeProseText).join(' | '),
      ...table.rows.map(r => r.map(normalizeProseText).join(' | '))
    ];
    return {
      id,
      kind: 'table',
      raw: rawTrimmedEnd,
      semanticKey: `table:${buildTableSemanticKey(table)}`,
      strictKey: `table:${buildTableStrictKey(rawTrimmedEnd)}`,
      plainText: plainLines.join('\n'),
      startLine,
      endLine,
      table
    };
  }

  if (type === 'code') {
    const lang = String(token.lang || '').trim();
    const codeText = normalizeLineEndings(String(token.text || ''));
    const detected = detectDiagramBlock(lang, codeText);
    if (detected) {
      const diagramMeta: DiffDiagramMeta = {
        ...(detected.meta.initialViewKey ? { initialViewKey: detected.meta.initialViewKey } : {}),
        ...(detected.meta.plantUmlKind ? { plantUmlKind: detected.meta.plantUmlKind } : {}),
        ...(detected.meta.gitGraphMode ? { gitGraphMode: detected.meta.gitGraphMode } : {}),
        ...(detected.meta.gitGraphMainBranch ? { gitGraphMainBranch: detected.meta.gitGraphMainBranch } : {})
      };
      return {
        id,
        kind: 'diagram',
        raw: rawTrimmedEnd,
        semanticKey: `diagram:${detected.kind}:${normalizeDiagramCode(detected.code)}`,
        strictKey: `diagram:${rawTrimmedEnd}`,
        plainText: detected.code,
        startLine,
        endLine,
        codeLang: lang,
        codeText: detected.code,
        diagramKind: detected.kind,
        diagramMeta
      };
    }
    return {
      id,
      kind: 'code',
      raw: rawTrimmedEnd,
      semanticKey: `code:${lang.toLowerCase()}:${codeText}`,
      strictKey: `code:${rawTrimmedEnd}`,
      plainText: codeText,
      startLine,
      endLine,
      codeLang: lang,
      codeText
    };
  }

  if (type === 'mathBlock' || (type === 'paragraph' && isBlockMathText(String(token.text || rawTrimmedEnd)))) {
    const mathRaw = String(token.text || rawTrimmedEnd);
    const normMath = normalizeMathText(mathRaw);
    return {
      id,
      kind: 'math',
      raw: rawTrimmedEnd,
      semanticKey: `math:${normMath}`,
      strictKey: `math:${rawTrimmedEnd}`,
      plainText: normMath,
      startLine,
      endLine
    };
  }

  if (type === 'paragraph' || type === 'text') {
    const norm = normalizeProseText(String(token.text || rawTrimmedEnd));
    return {
      id,
      kind: 'paragraph',
      raw: rawTrimmedEnd,
      semanticKey: `paragraph:${norm}`,
      strictKey: `paragraph:${rawTrimmedEnd}`,
      plainText: norm.replace(new RegExp(HARD_BREAK_MARKER, 'g'), '\n'),
      startLine,
      endLine
    };
  }

  if (type === 'list') {
    const sem = normalizeListToken(token);
    return {
      id,
      kind: 'list',
      raw: rawTrimmedEnd,
      semanticKey: `list:${sem}`,
      strictKey: `list:${rawTrimmedEnd}`,
      plainText: normalizeProseText(String(token.raw || '')),
      startLine,
      endLine
    };
  }

  if (type === 'blockquote') {
    const norm = normalizeBlockquoteRaw(String(token.text || rawTrimmedEnd));
    return {
      id,
      kind: 'blockquote',
      raw: rawTrimmedEnd,
      semanticKey: `blockquote:${norm}`,
      strictKey: `blockquote:${rawTrimmedEnd}`,
      plainText: norm,
      startLine,
      endLine
    };
  }

  if (type === 'hr') {
    return {
      id,
      kind: 'hr',
      raw: rawTrimmedEnd,
      semanticKey: 'hr:---',
      strictKey: `hr:${rawTrimmedEnd}`,
      plainText: '---',
      startLine,
      endLine
    };
  }

  if (type === 'html') {
    return {
      id,
      kind: 'html',
      raw: rawTrimmedEnd,
      semanticKey: `html:${rawTrimmedEnd.trim()}`,
      strictKey: `html:${rawTrimmedEnd}`,
      plainText: rawTrimmedEnd.trim(),
      startLine,
      endLine
    };
  }

  const otherText = normalizeProseText(rawTrimmedEnd);
  return {
    id,
    kind: 'other',
    raw: rawTrimmedEnd,
    semanticKey: `other:${type}:${otherText}`,
    strictKey: `other:${type}:${rawTrimmedEnd}`,
    plainText: otherText,
    startLine,
    endLine
  };
}

function groupIntoSections(blocks: DiffBlock[]): DiffSection[] {
  const sections: DiffSection[] = [];
  let currentHeading: DiffBlock | null = null;
  let currentBlocks: DiffBlock[] = [];

  const flush = (): void => {
    if (!currentHeading && currentBlocks.length === 0) return;
    const index = sections.length;
    const headingText = currentHeading ? stripInlineMarkdown(currentHeading.plainText) : '';
    const headingDepth = currentHeading ? (currentHeading.headingDepth || 1) : 0;
    const allBlocks = currentHeading ? [currentHeading, ...currentBlocks] : currentBlocks;
    sections.push({
      id: `sec-${index}`,
      index,
      heading: currentHeading,
      headingText,
      headingDepth,
      blocks: currentBlocks,
      semanticFingerprint: allBlocks.map(b => b.semanticKey).join('\n'),
      strictFingerprint: allBlocks.map(b => b.strictKey).join('\n'),
      plainText: allBlocks.map(b => b.plainText).filter(Boolean).join('\n')
    });
  };

  for (const block of blocks) {
    if (block.kind === 'heading') {
      flush();
      currentHeading = block;
      currentBlocks = [];
    } else {
      currentBlocks.push(block);
    }
  }
  flush();
  return sections;
}

/**
 * Markdown 文字列を差分エンジン用の構造ブロック・章セクションへ変換する。
 */
export function parseMarkdownForDiff(
  markdown: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  lex: (body: string) => any[]
): DiffDocument {
  const normalizedMarkdown = normalizeLineEndings(markdown);
  if (!normalizedMarkdown.trim()) {
    return { normalizedMarkdown, blocks: [], sections: [] };
  }

  const { yaml, body } = splitFrontMatter(normalizedMarkdown);
  const blocks: DiffBlock[] = [];
  let line = 0;

  if (yaml !== null) {
    const fmRaw = normalizedMarkdown.slice(0, normalizedMarkdown.length - body.length).replace(/\n+$/, '');
    const fmLines = countNewlines(fmRaw);
    const normYaml = normalizeLineEndings(yaml)
      .split('\n')
      .map(l => l.replace(/[ \t]+$/, ''))
      .join('\n')
      .trim();
    blocks.push({
      id: 'blk-0',
      kind: 'frontmatter',
      raw: fmRaw,
      semanticKey: `frontmatter:${normYaml}`,
      strictKey: `frontmatter:${fmRaw}`,
      plainText: normYaml,
      startLine: 0,
      endLine: fmLines
    });
    line = countNewlines(normalizedMarkdown.slice(0, normalizedMarkdown.length - body.length));
  }

  const tokens = lex(body) || [];
  for (const token of tokens) {
    const raw = normalizeLineEndings(String(token?.raw || ''));
    if (token?.type === 'space') {
      line += countNewlines(raw);
      continue;
    }
    const block = buildBlockFromToken(token, `blk-${blocks.length}`, line);
    blocks.push(block);
    line += countNewlines(raw);
  }

  return {
    normalizedMarkdown,
    blocks,
    sections: groupIntoSections(blocks)
  };
}
