/* ==========================================================================
   全図表共通のコードフェンス info string 解析（ARC-MERMAID-007, DD-MERMAID-100）
   ・外部依存ゼロ（document-model.ts / 各図表 detector から共有）
   ・先頭言語トークン＋key=value（二重引用符・単一引用符・裸値）＋フラグ属性を解析
   ========================================================================== */

export interface ParsedFenceInfo {
  lang: string;
  attrs: Record<string, string>;
  flags: Set<string>;
  raw: string;
}

export interface MermaidInfoString {
  lang: 'mermaid';
  layoutPath?: string;
  diagramId?: string;
}

const TOKEN_RE = /([A-Za-z_][A-Za-z0-9_-]*)(?:=(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g;

/**
 * Markdown コードフェンスの info string（例: `mermaid layout=flow.json id="main-flow"`）を
 * 先頭言語トークンと属性マップ・フラグ集合へ分解する。
 */
export function parseFenceInfoString(rawLang: string | undefined | null): ParsedFenceInfo | null {
  const raw = String(rawLang || '').trim();
  if (!raw) return null;

  const firstSpace = raw.search(/\s/);
  const lang = (firstSpace === -1 ? raw : raw.slice(0, firstSpace)).toLowerCase();
  const rest = firstSpace === -1 ? '' : raw.slice(firstSpace).trim();
  const attrs: Record<string, string> = {};
  const flags = new Set<string>();

  if (rest) {
    TOKEN_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TOKEN_RE.exec(rest)) !== null) {
      const key = m[1].toLowerCase();
      const val = m[2] ?? m[3] ?? m[4];
      if (val !== undefined) {
        const trimmed = val.trim();
        if (trimmed) attrs[key] = trimmed;
      } else {
        flags.add(key);
      }
    }
  }

  return { lang, attrs, flags, raw };
}

/**
 * Mermaid コードフェンスの info string を解析する（DD-MERMAID-100）。
 * 対象外言語の場合は null を返す。
 */
export function parseMermaidInfoString(rawLang: string | undefined | null): MermaidInfoString | null {
  const parsed = parseFenceInfoString(rawLang);
  if (!parsed || parsed.lang !== 'mermaid') return null;
  const layoutPath = parsed.attrs.layout;
  const diagramId = parsed.attrs.id;
  return {
    lang: 'mermaid',
    ...(layoutPath ? { layoutPath } : {}),
    ...(diagramId ? { diagramId } : {})
  };
}
