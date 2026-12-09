/* ==========================================================================
   Structurizr コードブロックの info string 解析（純粋モジュール）
   document-model.ts / block-renderers.ts から共有し、ELK 等に依存しない。
   ========================================================================== */

export interface StructurizrInfoString {
  lang: 'structurizr' | 'structurizr-dsl';
  initialViewKey?: string;
  layoutPath?: string;
}

function extractInfoAttr(rest: string, name: string): string | undefined {
  const dq = new RegExp(`(?:^|\\s)${name}="([^"]+)"`, 'i').exec(rest);
  if (dq && dq[1].trim()) return dq[1].trim();
  const sq = new RegExp(`(?:^|\\s)${name}='([^']+)'`, 'i').exec(rest);
  if (sq && sq[1].trim()) return sq[1].trim();
  const bare = new RegExp(`(?:^|\\s)${name}=([^\\s"']+)`, 'i').exec(rest);
  if (bare && bare[1].trim()) return bare[1].trim();
  return undefined;
}

/**
 * Markdown コードブロックの info string（例: "structurizr view=Containers layout=workspace.json"）を解析する。
 * 対象外言語の場合は null を返す。
 */
export function parseStructurizrInfoString(rawLang: string | undefined | null): StructurizrInfoString | null {
  const trimmed = String(rawLang || '').trim();
  if (!trimmed) return null;

  const firstSpace = trimmed.search(/\s/);
  const langToken = (firstSpace === -1 ? trimmed : trimmed.slice(0, firstSpace)).toLowerCase();
  if (langToken !== 'structurizr' && langToken !== 'structurizr-dsl') {
    return null;
  }

  const rest = firstSpace === -1 ? '' : trimmed.slice(firstSpace).trim();
  const initialViewKey = rest ? extractInfoAttr(rest, 'view') : undefined;
  const layoutPath = rest ? extractInfoAttr(rest, 'layout') : undefined;

  return layoutPath
    ? { lang: langToken, initialViewKey, layoutPath }
    : { lang: langToken, initialViewKey };
}

