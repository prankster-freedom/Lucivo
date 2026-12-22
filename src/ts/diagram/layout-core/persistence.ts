/* ==========================================================================
   Mermaid 手動レイアウト二層ハイブリッド永続化（ARC-MERMAID-008, DD-MERMAID-104）
   ・インラインコメント: `%% lucivo-layout: {"v":1,"nodes":{...}}`（標準 Mermaid 互換）
   ・外部サイドカー JSON: 単一図形式 / 複数図コンテナ形式の両対応
   ・Markdown 内対象コードフェンスの安全置換（Web/Standalone・VS Code 共通）
   ========================================================================== */
import type { DiagramLayoutKind, LucivoDiagramLayoutBundleV1, LucivoDiagramLayoutV1, LucivoEdgeLayoutV1, Point } from './types';

export const INLINE_LAYOUT_PREFIX = '%% lucivo-layout:';
const INLINE_LAYOUT_LINE_RE = /^[ \t]*%%[ \t]*lucivo-layout:[ \t]*(.+?)[ \t]*$/;

export const PLANTUML_INLINE_LAYOUT_PREFIX = "' lucivo-layout:";
const PLANTUML_INLINE_LAYOUT_LINE_RE = /^[ \t]*'[ \t]*lucivo-layout:[ \t]*(.+?)[ \t]*$/;

const ALLOWED_DIAGRAM_KINDS = new Set<string>(['flowchart', 'state', 'class', 'er', 'plantuml-package']);

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function sanitizeNodeMap(raw: unknown): Record<string, Point> {
  const nodes: Record<string, Point> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return nodes;
  for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!id || !val || typeof val !== 'object') continue;
    const x = (val as { x?: unknown }).x;
    const y = (val as { y?: unknown }).y;
    if (typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y)) {
      nodes[id] = { x: round1(x), y: round1(y) };
    }
  }
  return nodes;
}

function sanitizeEdgeMap(raw: unknown): Record<string, LucivoEdgeLayoutV1> {
  const edges: Record<string, LucivoEdgeLayoutV1> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return edges;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || !val || typeof val !== 'object') continue;
    const rawPts = (val as { waypoints?: unknown }).waypoints;
    if (!Array.isArray(rawPts)) continue;
    const waypoints: Point[] = [];
    for (const pt of rawPts) {
      if (!pt || typeof pt !== 'object') continue;
      const x = (pt as { x?: unknown }).x;
      const y = (pt as { y?: unknown }).y;
      if (typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y)) {
        waypoints.push({ x: round1(x), y: round1(y) });
      }
    }
    if (waypoints.length > 0) {
      edges[key] = { waypoints };
    }
  }
  return edges;
}

function normalizeSingleLayout(raw: unknown): LucivoDiagramLayoutV1 | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as { v?: unknown; diagram?: unknown; nodes?: unknown; edges?: unknown };
  if (obj.v !== undefined && obj.v !== 1) return null;
  const nodes = sanitizeNodeMap(obj.nodes);
  const edges = sanitizeEdgeMap(obj.edges);
  const hasNodes = Object.keys(nodes).length > 0;
  const hasEdges = Object.keys(edges).length > 0;
  if (!hasNodes && !hasEdges) return null;
  const diagram = typeof obj.diagram === 'string' && ALLOWED_DIAGRAM_KINDS.has(obj.diagram)
    ? (obj.diagram as DiagramLayoutKind)
    : undefined;
  return {
    v: 1,
    ...(diagram ? { diagram } : {}),
    nodes,
    ...(hasEdges ? { edges } : {})
  };
}

/**
 * Mermaid コード内から `%% lucivo-layout: {...}` コメントを読み取る。
 * 構文不正・空の場合は null を返し例外を投げない。
 */
export function parseInlineLayoutComment(code: string): LucivoDiagramLayoutV1 | null {
  if (!code) return null;
  const lines = code.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = INLINE_LAYOUT_LINE_RE.exec(lines[i]);
    if (!m) continue;
    try {
      const parsed = JSON.parse(m[1]);
      const normalized = normalizeSingleLayout(parsed);
      if (normalized) return normalized;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Mermaid コード内の `%% lucivo-layout:` 行を挿入・更新または削除する。
 */
export function upsertInlineLayoutComment(code: string, layout: LucivoDiagramLayoutV1 | null): string {
  const eol = code.includes('\r\n') ? '\r\n' : '\n';
  const lines = code.split(/\r?\n/);
  const filtered = lines.filter(line => !INLINE_LAYOUT_LINE_RE.test(line));

  const normalized = layout ? normalizeSingleLayout(layout) : null;
  if (!normalized) {
    return filtered.join(eol).trimEnd();
  }

  const commentLine = `${INLINE_LAYOUT_PREFIX} ${JSON.stringify(normalized)}`;
  // 末尾の余分な空行を詰めて最終行へ追加
  while (filtered.length > 0 && filtered[filtered.length - 1].trim() === '') {
    filtered.pop();
  }
  filtered.push(commentLine);
  return filtered.join(eol);
}

/**
 * PlantUML コード内から `' lucivo-layout: {...}` 行コメントを読み取る（DD-PLANTUML-024）。
 */
export function parsePlantUmlInlineLayoutComment(code: string): LucivoDiagramLayoutV1 | null {
  if (!code) return null;
  const lines = code.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = PLANTUML_INLINE_LAYOUT_LINE_RE.exec(lines[i]);
    if (!m) continue;
    try {
      const parsed = JSON.parse(m[1]);
      const normalized = normalizeSingleLayout(parsed);
      if (normalized) return normalized;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * PlantUML コード内の `' lucivo-layout:` 行を挿入・更新または削除する（DD-PLANTUML-024）。
 * `@enduml` がある場合はその直前へ配置し、標準 PlantUML 互換性を保つ。
 */
export function upsertPlantUmlInlineLayoutComment(code: string, layout: LucivoDiagramLayoutV1 | null): string {
  const eol = code.includes('\r\n') ? '\r\n' : '\n';
  const lines = code.split(/\r?\n/);
  const filtered = lines.filter(line => !PLANTUML_INLINE_LAYOUT_LINE_RE.test(line));

  const normalized = layout ? normalizeSingleLayout(layout) : null;
  if (!normalized) {
    return filtered.join(eol).trimEnd();
  }

  const commentLine = `${PLANTUML_INLINE_LAYOUT_PREFIX} ${JSON.stringify(normalized)}`;
  while (filtered.length > 0 && filtered[filtered.length - 1].trim() === '') {
    filtered.pop();
  }
  const endIdx = filtered.findIndex(line => /^\s*@enduml\b/i.test(line));
  if (endIdx >= 0) {
    filtered.splice(endIdx, 0, commentLine);
  } else {
    filtered.push(commentLine);
  }
  return filtered.join(eol);
}

/**
 * 外部サイドカー JSON 文字列を解析し、対象図（diagramId 指定時は該当キー）のレイアウトを返す。
 * 不正 JSON や該当キー不在時は null を返す。
 */
export function parseExternalLayoutJson(rawJson: string | undefined | null, diagramId?: string): LucivoDiagramLayoutV1 | null {
  if (!rawJson || !rawJson.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const maybeBundle = parsed as { v?: unknown; diagrams?: unknown };
  if (maybeBundle.diagrams && typeof maybeBundle.diagrams === 'object' && !Array.isArray(maybeBundle.diagrams)) {
    const map = maybeBundle.diagrams as Record<string, unknown>;
    if (diagramId && map[diagramId]) {
      return normalizeSingleLayout(map[diagramId]);
    }
    const keys = Object.keys(map);
    if (!diagramId && keys.length === 1) {
      return normalizeSingleLayout(map[keys[0]]);
    }
    return null;
  }

  return normalizeSingleLayout(parsed);
}

/**
 * Markdown ファイル名から Lucivo 用の既定レイアウト JSON ファイル名を導出する（DD-MERMAID-104）。
 * 例: `architecture.md` -> `architecture.lucivo-layout.json`
 *     `docs/design.markdown` -> `design.lucivo-layout.json`
 *     未指定・空 -> `untitled.lucivo-layout.json`
 */
export function deriveLucivoLayoutFileName(markdownFileName?: string | null): string {
  const raw = String(markdownFileName || '').trim();
  const baseName = raw.split(/[\\/]/).pop() || '';
  const stem = baseName.replace(/\.(?:md|markdown|mdown|mkd)$/i, '').trim();
  return `${stem || 'untitled'}.lucivo-layout.json`;
}

/**
 * 外部サイドカー JSON 文字列から複数図コンテナ（`diagrams` マップ）の全エントリを抽出する。
 * 単一図形式や不正 JSON の場合は空オブジェクトを返す。
 */
export function parseExternalLayoutBundle(rawJson: string | undefined | null): Record<string, LucivoDiagramLayoutV1> {
  const result: Record<string, LucivoDiagramLayoutV1> = {};
  if (!rawJson || !rawJson.trim()) return result;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return result;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return result;
  const maybeBundle = parsed as { diagrams?: unknown };
  if (!maybeBundle.diagrams || typeof maybeBundle.diagrams !== 'object' || Array.isArray(maybeBundle.diagrams)) {
    return result;
  }
  for (const [key, val] of Object.entries(maybeBundle.diagrams as Record<string, unknown>)) {
    if (!key.trim()) continue;
    const normalized = normalizeSingleLayout(val);
    if (normalized) {
      result[key.trim()] = normalized;
    }
  }
  return result;
}

/**
 * 複数図のレイアウトマップを 1 つの複数図コンテナ JSON（`LucivoDiagramLayoutBundleV1`）へシリアライズする。
 * キーを昇順に並べ、Git 差分を安定させる。
 */
export function serializeExternalLayoutBundle(diagrams: Record<string, LucivoDiagramLayoutV1>): string {
  const sorted: Record<string, LucivoDiagramLayoutV1> = {};
  for (const key of Object.keys(diagrams).sort()) {
    const clean = normalizeSingleLayout(diagrams[key]);
    if (clean) {
      sorted[key] = clean;
    }
  }
  const bundle: LucivoDiagramLayoutBundleV1 = {
    v: 1,
    diagrams: sorted
  };
  return JSON.stringify(bundle, null, 2);
}

/**
 * 外部サイドカー JSON 文字列へシリアライズする。
 */
export function serializeExternalLayoutJson(layout: LucivoDiagramLayoutV1, diagramId?: string): string {
  const clean: LucivoDiagramLayoutV1 = normalizeSingleLayout(layout) || {
    v: 1,
    ...(layout.diagram ? { diagram: layout.diagram } : {}),
    nodes: sanitizeNodeMap(layout.nodes)
  };
  if (diagramId && diagramId.trim()) {
    return serializeExternalLayoutBundle({ [diagramId.trim()]: clean });
  }
  return JSON.stringify(clean, null, 2);
}

export interface MarkdownFenceReplacement {
  nextMarkdown: string;
  replaced: boolean;
  startOffset: number;
  endOffset: number;
  replacementBody: string;
}

/**
 * Markdown 文字列中の対象 Mermaid コードブロック（originalCode と本文が一致するブロック）の
 * 中身を nextCode へ安全に置換する（Web/Standalone エディタ・VS Code WorkspaceEdit 共通）。
 */
export function replaceMermaidBlockInMarkdown(
  markdown: string,
  originalCode: string,
  nextCode: string,
  preferredOccurrence = 0
): MarkdownFenceReplacement {
  const targetNormalized = originalCode.replace(/\r\n?/g, '\n').trim();
  const fenceRe = /(^[ \t]{0,3})(`{3,}|~{3,})([ \t]*mermaid(?:[ \t][^\r\n]*)?)\r?\n([\s\S]*?)^[ \t]{0,3}\2[ \t]*\r?$/gim;
  const matches: Array<{ fullStart: number; bodyStart: number; bodyEnd: number; eol: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = fenceRe.exec(markdown)) !== null) {
    const body = m[4];
    if (body.replace(/\r\n?/g, '\n').trim() !== targetNormalized) continue;
    const headerLen = m[1].length + m[2].length + m[3].length;
    const afterHeader = markdown.slice(m.index + headerLen);
    const eol = afterHeader.startsWith('\r\n') ? '\r\n' : '\n';
    const bodyStart = m.index + headerLen + eol.length;
    const bodyEnd = bodyStart + body.length;
    matches.push({ fullStart: m.index, bodyStart, bodyEnd, eol });
  }

  if (matches.length === 0) {
    return { nextMarkdown: markdown, replaced: false, startOffset: -1, endOffset: -1, replacementBody: '' };
  }
  const chosen = matches[Math.min(preferredOccurrence, matches.length - 1)];
  const normalizedNext = nextCode.replace(/\r?\n/g, chosen.eol).trimEnd() + chosen.eol;
  const nextMarkdown = markdown.slice(0, chosen.bodyStart) + normalizedNext + markdown.slice(chosen.bodyEnd);
  return {
    nextMarkdown,
    replaced: nextMarkdown !== markdown,
    startOffset: chosen.bodyStart,
    endOffset: chosen.bodyEnd,
    replacementBody: normalizedNext
  };
}

/**
 * Markdown 文字列中の対象 PlantUML コードブロック（originalCode と本文が一致するブロック）の
 * 中身を nextCode へ安全に置換する（Web/Standalone エディタ・VS Code WorkspaceEdit 共通、DD-PLANTUML-024）。
 */
export function replacePlantUmlBlockInMarkdown(
  markdown: string,
  originalCode: string,
  nextCode: string,
  preferredOccurrence = 0
): MarkdownFenceReplacement {
  const targetNormalized = originalCode.replace(/\r\n?/g, '\n').trim();
  const fenceRe = /(^[ \t]{0,3})(`{3,}|~{3,})([ \t]*(?:plantuml|puml)(?:[ \t][^\r\n]*)?)\r?\n([\s\S]*?)^[ \t]{0,3}\2[ \t]*\r?$/gim;
  const matches: Array<{ fullStart: number; bodyStart: number; bodyEnd: number; eol: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = fenceRe.exec(markdown)) !== null) {
    const body = m[4];
    if (body.replace(/\r\n?/g, '\n').trim() !== targetNormalized) continue;
    const headerLen = m[1].length + m[2].length + m[3].length;
    const afterHeader = markdown.slice(m.index + headerLen);
    const eol = afterHeader.startsWith('\r\n') ? '\r\n' : '\n';
    const bodyStart = m.index + headerLen + eol.length;
    const bodyEnd = bodyStart + body.length;
    matches.push({ fullStart: m.index, bodyStart, bodyEnd, eol });
  }

  if (matches.length === 0) {
    return { nextMarkdown: markdown, replaced: false, startOffset: -1, endOffset: -1, replacementBody: '' };
  }
  const chosen = matches[Math.min(preferredOccurrence, matches.length - 1)];
  const normalizedNext = nextCode.replace(/\r?\n/g, chosen.eol).trimEnd() + chosen.eol;
  const nextMarkdown = markdown.slice(0, chosen.bodyStart) + normalizedNext + markdown.slice(chosen.bodyEnd);
  return {
    nextMarkdown,
    replaced: nextMarkdown !== markdown,
    startOffset: chosen.bodyStart,
    endOffset: chosen.bodyEnd,
    replacementBody: normalizedNext
  };
}
