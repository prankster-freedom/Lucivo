/* ==========================================================================
   Structurizr DSL ローカル !include / !docs / !adrs プリプロセッサ（DD-STRUCTURIZR-024）
   - フォルダ開時にアクセス許可済みのローカルファイル（StructurizrLocalFileResolver）から
     相対パス解決・パストラバーサル防止・循環インクルード検知付きで展開する。
   - オフライン完結・無断通信禁止原則（NFR-001）に従い、HTTP/HTTPS 等の外部 URL や
     選択フォルダ外へのパス参照は通信・読込を行わず安全にスキップして警告を記録する。
   - 単一ファイル閲覧時（resolver 未指定）は安全にスキップし、フォルダ開時対応の案内警告を出す。
   ========================================================================== */
import type {
  ParseWarning,
  StructurizrDocEntry,
  StructurizrLocalFileResolver
} from './types';

const MAX_INCLUDE_DEPTH = 16;
const MAX_TOTAL_INCLUDES = 100;
const MAX_DOC_FILES = 50;

const DOC_FILE_RE = /\.(md|markdown|txt|adoc|asciidoc)$/i;
const DSL_FILE_RE = /\.dsl$/i;
const EXTERNAL_URL_RE = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:\/\/|\/\/|(?:data|file|javascript):)/i;
const WINDOWS_ABS_RE = /^[a-zA-Z]:[\\/]/;

export interface SafePathResult {
  ok: boolean;
  path?: string;
  reason?: 'empty' | 'external_url' | 'absolute_path' | 'traversal';
}

export interface IncludeResolveResult {
  source: string;
  warnings: ParseWarning[];
  docs: StructurizrDocEntry[];
  includedPaths: string[];
}

function dirOf(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx < 0 ? '' : filePath.slice(0, idx);
}

function baseNameOf(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx < 0 ? filePath : filePath.slice(idx + 1);
}

/**
 * 選択フォルダ内の相対パスを安全に正規化する。
 * 外部 URL・絶対パス・選択フォルダ外へのパストラバーサル（..）を拒否する。
 */
export function resolveSafeRelativePath(baseDir: string, rawTarget: string): SafePathResult {
  const trimmed = String(rawTarget || '').trim();
  if (!trimmed) {
    return { ok: false, reason: 'empty' };
  }
  if (EXTERNAL_URL_RE.test(trimmed)) {
    return { ok: false, reason: 'external_url' };
  }
  if (trimmed.startsWith('/') || trimmed.startsWith('\\') || WINDOWS_ABS_RE.test(trimmed)) {
    return { ok: false, reason: 'absolute_path' };
  }

  const normalized = trimmed.replace(/\\/g, '/');
  const parts = baseDir ? baseDir.split('/').filter(Boolean) : [];
  for (const seg of normalized.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (parts.length === 0) {
        return { ok: false, reason: 'traversal' };
      }
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  return { ok: true, path: parts.join('/') };
}

function extractDocTitle(content: string, filePath: string): string {
  const mdHeading = /^\s*#\s+(.+?)\s*#*$/m.exec(content);
  if (mdHeading && mdHeading[1].trim()) {
    return mdHeading[1].trim();
  }
  const adocHeading = /^\s*=\s+(.+?)\s*$/m.exec(content);
  if (adocHeading && adocHeading[1].trim()) {
    return adocHeading[1].trim();
  }
  return baseNameOf(filePath).replace(/\.[^.]+$/, '') || filePath;
}

interface DirectiveLineMatch {
  directive: '!include' | '!docs' | '!adrs';
  rawDirective: string;
  target: string;
  column: number;
}

/**
 * 1 行の先頭トークンが !include / !docs / !adrs かを判定してターゲット文字列を取り出す。
 */
function parseDirectiveLine(line: string): DirectiveLineMatch | null {
  let i = 0;
  const n = line.length;
  while (i < n && (line[i] === ' ' || line[i] === '\t')) i += 1;
  if (i >= n || line[i] !== '!') return null;

  const start = i;
  while (i < n && !/\s/.test(line[i])) i += 1;
  const rawDirective = line.slice(start, i);
  const lower = rawDirective.toLowerCase();
  if (lower !== '!include' && lower !== '!docs' && lower !== '!adrs') {
    return null;
  }

  while (i < n && (line[i] === ' ' || line[i] === '\t')) i += 1;
  if (i >= n) {
    return {
      directive: lower,
      rawDirective,
      target: '',
      column: start + 1
    };
  }

  let target = '';
  if (line[i] === '"') {
    i += 1;
    while (i < n && line[i] !== '"') {
      if (line[i] === '\\' && i + 1 < n) {
        target += line[i + 1];
        i += 2;
      } else {
        target += line[i];
        i += 1;
      }
    }
  } else {
    const tStart = i;
    while (i < n && !/\s/.test(line[i])) {
      if (line[i] === '/' && line[i + 1] === '*') break;
      if (line[i] === '/' && line[i + 1] === '/' && !(i > tStart && line[i - 1] === ':')) break;
      i += 1;
    }
    target = line.slice(tStart, i);
  }

  return {
    directive: lower,
    rawDirective,
    target,
    column: start + 1
  };
}

/**
 * 1 行のブロックコメント開閉状態を更新する（文字列リテラル・行コメントを考慮）。
 */
function advanceBlockCommentState(line: string, inBlockComment: boolean): boolean {
  let state = inBlockComment;
  let inString = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    const next = line[i + 1];
    if (state) {
      if (ch === '*' && next === '/') {
        state = false;
        i += 1;
      }
      continue;
    }
    if (inString) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '/' && next === '/') {
      break;
    }
    if (ch === '/' && next === '*') {
      state = true;
      i += 1;
      continue;
    }
    if (ch === '#' && !/^#[0-9a-fA-F]{3,8}(?:[\s}]|$)/.test(line.slice(i))) {
      break;
    }
  }
  return state;
}

interface ResolveState {
  warnings: ParseWarning[];
  docs: StructurizrDocEntry[];
  includedPaths: string[];
  totalIncludes: number;
}

async function resolveRecursive(
  source: string,
  currentDir: string,
  resolver: StructurizrLocalFileResolver | undefined,
  includeStack: string[],
  depth: number,
  state: ResolveState
): Promise<string> {
  const lines = source.split(/\r?\n/);
  const outLines: string[] = [];
  let inBlockComment = false;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    const lineNo = idx + 1;

    if (inBlockComment) {
      outLines.push(line);
      inBlockComment = advanceBlockCommentState(line, true);
      continue;
    }

    const match = parseDirectiveLine(line);
    if (!match) {
      outLines.push(line);
      inBlockComment = advanceBlockCommentState(line, false);
      continue;
    }

    const { directive, rawDirective, target, column } = match;
    const safe = resolveSafeRelativePath(currentDir, target);

    // 外部 URL はフォルダ開時・単一ファイル開時を問わずオフライン原則（NFR-001）により拒否
    if (!safe.ok && safe.reason === 'external_url') {
      state.warnings.push({
        line: lineNo,
        column,
        code: 'UNSUPPORTED_DIRECTIVE',
        message: `外部 URL の ${rawDirective} "${target}" はオフライン完結原則によりスキップしました`
      });
      outLines.push(`// [Lucivo skipped external ${rawDirective}]`);
      continue;
    }

    // フォルダ未開時（単一ファイル閲覧・リモートフォルダ）は安全にスキップして案内警告を出す
    if (!resolver) {
      state.warnings.push({
        line: lineNo,
        column,
        code: 'UNSUPPORTED_DIRECTIVE',
        message: `ローカル ${rawDirective} "${target}" はフォルダを開いた状態で読み込めます（単一ファイル開時はスキップしました）`
      });
      outLines.push(`// [Lucivo skipped ${rawDirective} without folder]`);
      continue;
    }

    if (!safe.ok) {
      const reasonMsg = safe.reason === 'empty'
        ? `${rawDirective} に対象パスが指定されていません`
        : `${rawDirective} "${target}" は選択フォルダ外への参照のためセキュリティ上スキップしました`;
      state.warnings.push({
        line: lineNo,
        column,
        code: 'UNSUPPORTED_DIRECTIVE',
        message: reasonMsg
      });
      outLines.push(`// [Lucivo blocked ${rawDirective}]`);
      continue;
    }

    const resolvedPath = safe.path || '';

    if (directive === '!include') {
      if (!resolvedPath) {
        state.warnings.push({
          line: lineNo,
          column,
          code: 'UNSUPPORTED_DIRECTIVE',
          message: `!include に有効なファイルパスが指定されていません`
        });
        outLines.push('// [Lucivo skipped empty !include]');
        continue;
      }

      if (includeStack.includes(resolvedPath)) {
        const chain = [...includeStack, resolvedPath].join(' -> ');
        state.warnings.push({
          line: lineNo,
          column,
          code: 'UNSUPPORTED_DIRECTIVE',
          message: `循環 !include を検知したためスキップしました（${chain}）`
        });
        outLines.push(`// [Lucivo skipped cyclic !include ${resolvedPath}]`);
        continue;
      }

      if (depth >= MAX_INCLUDE_DEPTH) {
        state.warnings.push({
          line: lineNo,
          column,
          code: 'UNSUPPORTED_DIRECTIVE',
          message: `!include のネスト上限（${MAX_INCLUDE_DEPTH} 階層）を超えたため "${target}" をスキップしました`
        });
        outLines.push(`// [Lucivo skipped max-depth !include ${resolvedPath}]`);
        continue;
      }

      if (state.totalIncludes >= MAX_TOTAL_INCLUDES) {
        state.warnings.push({
          line: lineNo,
          column,
          code: 'UNSUPPORTED_DIRECTIVE',
          message: `!include の展開上限（${MAX_TOTAL_INCLUDES} 件）を超えたため "${target}" をスキップしました`
        });
        outLines.push(`// [Lucivo skipped max-count !include ${resolvedPath}]`);
        continue;
      }

      const content = await resolver.readFile(resolvedPath);
      if (content !== null) {
        state.totalIncludes += 1;
        state.includedPaths.push(resolvedPath);
        const expanded = await resolveRecursive(
          content,
          dirOf(resolvedPath),
          resolver,
          [...includeStack, resolvedPath],
          depth + 1,
          state
        );
        outLines.push(expanded);
        continue;
      }

      // ディレクトリ指定の !include（フォルダ配下の .dsl ファイルを辞書順展開）
      if (resolver.listDir) {
        const entries = (await resolver.listDir(resolvedPath))
          .filter(name => DSL_FILE_RE.test(name))
          .sort();
        if (entries.length > 0) {
          for (const entry of entries) {
            const childPath = `${resolvedPath}/${entry}`;
            if (includeStack.includes(childPath)) {
              const chain = [...includeStack, childPath].join(' -> ');
              state.warnings.push({
                line: lineNo,
                column,
                code: 'UNSUPPORTED_DIRECTIVE',
                message: `循環 !include を検知したためスキップしました（${chain}）`
              });
              continue;
            }
            if (state.totalIncludes >= MAX_TOTAL_INCLUDES) {
              state.warnings.push({
                line: lineNo,
                column,
                code: 'UNSUPPORTED_DIRECTIVE',
                message: `!include の展開上限（${MAX_TOTAL_INCLUDES} 件）を超えたため "${childPath}" をスキップしました`
              });
              break;
            }
            const childContent = await resolver.readFile(childPath);
            if (childContent !== null) {
              state.totalIncludes += 1;
              state.includedPaths.push(childPath);
              const expanded = await resolveRecursive(
                childContent,
                dirOf(childPath),
                resolver,
                [...includeStack, childPath],
                depth + 1,
                state
              );
              outLines.push(expanded);
            }
          }
          continue;
        }
      }

      state.warnings.push({
        line: lineNo,
        column,
        code: 'UNKNOWN_REFERENCE',
        message: `!include 対象ファイル "${target}" が選択フォルダ内に見つかりません`
      });
      outLines.push(`// [Lucivo missing !include ${resolvedPath}]`);
      continue;
    }

    // !docs / !adrs のローカルドキュメント読み込み
    const docKind: 'docs' | 'adrs' = directive === '!adrs' ? 'adrs' : 'docs';
    const loadedDocs: StructurizrDocEntry[] = [];

    if (resolvedPath) {
      const singleContent = await resolver.readFile(resolvedPath);
      if (singleContent !== null) {
        loadedDocs.push({
          kind: docKind,
          path: resolvedPath,
          title: extractDocTitle(singleContent, resolvedPath),
          content: singleContent
        });
      }
    }

    if (loadedDocs.length === 0 && resolver.listDir) {
      const entries = (await resolver.listDir(resolvedPath))
        .filter(name => DOC_FILE_RE.test(name))
        .sort()
        .slice(0, MAX_DOC_FILES);
      for (const entry of entries) {
        const childPath = resolvedPath ? `${resolvedPath}/${entry}` : entry;
        const childContent = await resolver.readFile(childPath);
        if (childContent !== null) {
          loadedDocs.push({
            kind: docKind,
            path: childPath,
            title: extractDocTitle(childContent, childPath),
            content: childContent
          });
        }
      }
    }

    if (loadedDocs.length > 0) {
      state.docs.push(...loadedDocs);
      outLines.push(`// [Lucivo resolved ${rawDirective} ${resolvedPath || '.'} (${loadedDocs.length})]`);
    } else {
      state.warnings.push({
        line: lineNo,
        column,
        code: 'UNKNOWN_REFERENCE',
        message: `${rawDirective} の参照先 "${target}" が選択フォルダ内に見つかりません`
      });
      outLines.push(`// [Lucivo missing ${rawDirective} ${resolvedPath}]`);
    }
  }

  return outLines.join('\n');
}

/**
 * Structurizr DSL 文字列内の !include / !docs / !adrs を前処理する。
 */
export async function resolveStructurizrIncludes(
  source: string,
  resolver?: StructurizrLocalFileResolver
): Promise<IncludeResolveResult> {
  // 高速パス: ディレクティブを一切含まない場合はそのまま返す
  if (!/!(?:include|docs|adrs)\b/i.test(source)) {
    return {
      source,
      warnings: [],
      docs: [],
      includedPaths: []
    };
  }
  const state: ResolveState = {
    warnings: [],
    docs: [],
    includedPaths: [],
    totalIncludes: 0
  };
  const resolvedSource = await resolveRecursive(
    source,
    resolver?.baseDir || '',
    resolver,
    [],
    0,
    state
  );
  return {
    source: resolvedSource,
    warnings: state.warnings,
    docs: state.docs,
    includedPaths: state.includedPaths
  };
}
