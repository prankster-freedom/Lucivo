/* ==========================================================================
   Mermaid gitGraph 構文パーサー（Phase 1）
   既存の ```mermaid 内 gitGraph 記法を共通 GitGraphOp 列へ変換する。
   ========================================================================== */
import type { GitCommitKind, GitGraphOp, GitGraphParseResult } from './types';

// YAML フロントマター（--- ... ---）や %% コメント / %%{init: ...}%% を飛ばして先頭宣言を判定する
export function isMermaidGitGraph(code: string): boolean {
  const lines = String(code || '').split(/\r?\n/);
  let inFrontMatter = false;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (i === 0 && trimmed === '---') {
      inFrontMatter = true;
      continue;
    }
    if (inFrontMatter) {
      if (trimmed === '---') inFrontMatter = false;
      continue;
    }
    if (!trimmed || trimmed.startsWith('%%')) continue;
    return /^gitGraph(?:\s|:|$)/i.test(trimmed);
  }
  return false;
}

function unquote(val: string): string {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
    || (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function extractMainBranchName(code: string): string {
  const initRe = /%%\{[\s\S]*?mainBranchName\s*:\s*['"]([^'"]+)['"][\s\S]*?\}%%/;
  const m = initRe.exec(code);
  if (m && m[1].trim()) return m[1].trim();
  const yamlRe = /^\s*mainBranchName\s*:\s*['"]?([^\s'"#]+)['"]?/m;
  const ym = yamlRe.exec(code);
  if (ym && ym[1].trim()) return ym[1].trim();
  return 'main';
}

function parseAttributes(attrText: string): {
  id?: string;
  tag?: string;
  kind?: GitCommitKind;
  parent?: string;
  order?: number;
} {
  const out: {
    id?: string;
    tag?: string;
    kind?: GitCommitKind;
    parent?: string;
    order?: number;
  } = {};

  const idM = /\bid\s*:\s*(?:"([^"]*)"|'([^']*)'|([^\s,]+))/i.exec(attrText);
  if (idM) out.id = idM[1] ?? idM[2] ?? idM[3];

  const tagM = /\btag\s*:\s*(?:"([^"]*)"|'([^']*)'|([^\s,]+))/i.exec(attrText);
  if (tagM) out.tag = tagM[1] ?? tagM[2] ?? tagM[3];

  const typeM = /\btype\s*:\s*(NORMAL|REVERSE|HIGHLIGHT)\b/i.exec(attrText);
  if (typeM) out.kind = typeM[1].toUpperCase() as GitCommitKind;

  const parentM = /\bparent\s*:\s*(?:"([^"]*)"|'([^']*)'|([^\s,]+))/i.exec(attrText);
  if (parentM) out.parent = parentM[1] ?? parentM[2] ?? parentM[3];

  const orderM = /\border\s*:\s*(-?\d+(?:\.\d+)?)/i.exec(attrText);
  if (orderM) out.order = parseFloat(orderM[1]);

  return out;
}

// 行末の %% コメントをクォート外のみで除去する
function stripLineComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '%' && line[i + 1] === '%') {
      return line.slice(0, i).trim();
    }
  }
  return line.trim();
}

export function parseMermaidGitGraph(code: string): GitGraphParseResult {
  const mainBranchName = extractMainBranchName(code);
  const ops: GitGraphOp[] = [];
  const errors: string[] = [];

  const lines = String(code || '').split(/\r?\n/);
  let inFrontMatter = false;
  let seenHeader = false;

  for (let i = 0; i < lines.length; i++) {
    const rawTrimmed = lines[i].trim();
    if (i === 0 && rawTrimmed === '---') {
      inFrontMatter = true;
      continue;
    }
    if (inFrontMatter) {
      if (rawTrimmed === '---') inFrontMatter = false;
      continue;
    }

    const line = stripLineComment(rawTrimmed);
    if (!line) continue;

    if (!seenHeader) {
      if (/^gitGraph(?:\s+(?:LR|TB|BT))?\s*:?\s*$/i.test(line)) {
        seenHeader = true;
        continue;
      }
      // タイトル行などがあればスキップせず確認
      if (/^gitGraph\b/i.test(line)) {
        seenHeader = true;
        continue;
      }
    }

    if (/^(?:title|accTitle|accDescr)\b/i.test(line)) {
      continue;
    }

    let m: RegExpExecArray | null;
    if ((m = /^commit(?:\s+(.*))?$/i.exec(line))) {
      const attrs = parseAttributes(m[1] || '');
      ops.push({
        type: 'commit',
        id: attrs.id,
        tag: attrs.tag,
        kind: attrs.kind || 'NORMAL'
      });
    } else if ((m = /^branch\s+("[^"]+"|'[^']+'|\S+)(?:\s+(.*))?$/i.exec(line))) {
      const name = unquote(m[1]);
      const attrs = parseAttributes(m[2] || '');
      ops.push({
        type: 'branch',
        name,
        order: attrs.order,
        switchTo: true
      });
    } else if ((m = /^(?:checkout|switch)\s+("[^"]+"|'[^']+'|\S+)\s*$/i.exec(line))) {
      ops.push({
        type: 'checkout',
        target: unquote(m[1])
      });
    } else if ((m = /^merge\s+("[^"]+"|'[^']+'|\S+)(?:\s+(.*))?$/i.exec(line))) {
      const attrs = parseAttributes(m[2] || '');
      // Mermaid gitGraph の merge は仕様上マージコミットを生成する（--no-ff 相当）
      ops.push({
        type: 'merge',
        branch: unquote(m[1]),
        noFf: true,
        id: attrs.id,
        tag: attrs.tag,
        kind: attrs.kind || 'MERGE'
      });
    } else if ((m = /^cherry-pick(?:\s+(.*))?$/i.exec(line))) {
      const attrs = parseAttributes(m[1] || '');
      if (!attrs.id) {
        errors.push(`Line ${i + 1}: cherry-pick requires id`);
      } else {
        ops.push({
          type: 'cherry-pick',
          sourceId: attrs.id,
          parentId: attrs.parent,
          tag: attrs.tag
        });
      }
    } else {
      errors.push(`Line ${i + 1}: Unsupported gitGraph statement "${line}"`);
    }
  }

  return { ops, mainBranchName, errors };
}
