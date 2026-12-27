/* ==========================================================================
   Structurizr DSL ディレクティブ・一括更新・properties ブロックパーサー
   ========================================================================== */
import type { Token } from './lexer';
import { StructurizrSyntaxError } from './types';
import {
  CONSTANT_NAME_RE,
  DslParserState,
  mergeTags,
  reconstructDirectiveExpression,
  splitTags,
  type RawBulkMutation
} from './parser-state';

export function handleDirective(state: DslParserState, dir: Token, scopePath: string[] = []): void {
  const lower = dir.value.toLowerCase();
  const { args, hasBlock } = state.readLineTokens();
  if (lower === '!identifiers') {
    const mode = (args[0]?.value || '').toLowerCase();
    if (mode === 'flat' || mode === 'hierarchical') {
      state.identifierMode = mode;
      if (hasBlock) state.skipBlockBody(dir.line, dir.column);
      return;
    }
    state.addWarning(dir.line, dir.column, 'UNSUPPORTED_DIRECTIVE', `未対応ディレクティブ "!identifiers ${args[0]?.value || ''}" は現在の設定（${state.identifierMode}）を維持します`);
    if (hasBlock) state.skipBlockBody(dir.line, dir.column);
    return;
  }
  if (lower === '!impliedrelationships') {
    const val = (args[0]?.value || '').toLowerCase();
    if (val === 'true' || val === 'false') {
      state.impliedRelationships = val === 'true';
      if (hasBlock) state.skipBlockBody(dir.line, dir.column);
      return;
    }
    state.addWarning(dir.line, dir.column, 'UNSUPPORTED_DIRECTIVE', `ディレクティブ "!impliedRelationships" の値 "${args[0]?.value || ''}" は未対応のため既存設定を維持します`);
    if (hasBlock) state.skipBlockBody(dir.line, dir.column);
    return;
  }
  if (lower === '!const' || lower === '!constant' || lower === '!var') {
    const nameTok = args[0];
    const valueTokens = args.slice(1);
    if (!nameTok || valueTokens.length === 0 || !CONSTANT_NAME_RE.test(nameTok.value)) {
      state.addWarning(dir.line, dir.column, 'UNSUPPORTED_DIRECTIVE', `ディレクティブ "${dir.value}" の書式が不正です（例: !constant NAME "value"）`);
      if (hasBlock) state.skipBlockBody(dir.line, dir.column);
      return;
    }
    const name = nameTok.value;
    const value = valueTokens.map(t => t.value).join(' ');
    if (state.immutableConstants.has(name)) {
      state.addWarning(nameTok.line, nameTok.column, 'DUPLICATE_IDENTIFIER', `定数 "${name}" はすでに定義されています`);
      if (hasBlock) state.skipBlockBody(dir.line, dir.column);
      return;
    }
    state.constants.set(name, value);
    if (lower !== '!var') {
      state.immutableConstants.add(name);
    }
    if (hasBlock) state.skipBlockBody(dir.line, dir.column);
    return;
  }
  if (lower === '!elements' || lower === '!element' || lower === '!relationships' || lower === '!relationship') {
    const kind = lower.slice(1) as RawBulkMutation['kind'];
    const targetExpr = reconstructDirectiveExpression(args);
    let blockOpened = hasBlock;
    if (!blockOpened) {
      state.skipNewlines();
      if (state.peek().type === 'LBRACE') {
        state.next();
        blockOpened = true;
      }
    }
    if (!targetExpr) {
      state.addWarning(dir.line, dir.column, 'UNSUPPORTED_DIRECTIVE', `ディレクティブ "${dir.value}" に対象式または識別子が指定されていません`);
      if (blockOpened) state.skipBlockBody(dir.line, dir.column);
      return;
    }
    const mutation: RawBulkMutation = {
      kind,
      targetExpr,
      scopePath: [...scopePath],
      tags: [],
      properties: {},
      line: dir.line,
      column: dir.column
    };
    if (blockOpened) {
      parseBulkMutationBlock(state, mutation, dir.value, dir.line, dir.column);
    }
    state.rawBulkMutations.push(mutation);
    return;
  }
  state.addWarning(dir.line, dir.column, 'UNSUPPORTED_DIRECTIVE', `未対応ディレクティブ "${dir.value}" をスキップしました`);
  if (hasBlock) state.skipBlockBody(dir.line, dir.column);
}

export function parseBulkMutationBlock(
  state: DslParserState,
  mutation: RawBulkMutation,
  directiveName: string,
  openLine: number,
  openCol: number
): void {
  while (true) {
    state.skipNewlines();
    const tok = state.peek();
    if (tok.type === 'RBRACE') {
      state.next();
      return;
    }
    if (tok.type === 'EOF') {
      throw new StructurizrSyntaxError(`${directiveName} ブロックが "}" で閉じられていません`, openLine, openCol);
    }
    if (tok.type === 'WORD' && tok.value.startsWith('!')) {
      handleDirective(state, state.next(), mutation.scopePath);
      continue;
    }
    const kw = state.next();
    const lower = kw.value.toLowerCase();
    const { args, hasBlock } = state.readLineTokens();
    if (lower === 'tag' || lower === 'tags') {
      mutation.tags = mergeTags(mutation.tags, splitTags(args.map(a => a.value)));
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    } else if (lower === 'description' && args[0]) {
      mutation.description = args[0].value;
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    } else if (lower === 'technology' && args[0]) {
      mutation.technology = args[0].value;
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    } else if (lower === 'url' && args[0]) {
      mutation.url = args[0].value;
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    } else if (lower === 'properties') {
      if (hasBlock) {
        parsePropertiesBlock(state, mutation.properties, kw.line, kw.column);
      } else {
        state.skipNewlines();
        if (state.peek().type === 'LBRACE') {
          state.next();
          parsePropertiesBlock(state, mutation.properties, kw.line, kw.column);
        }
      }
    } else {
      state.addWarning(kw.line, kw.column, 'UNSUPPORTED_SYNTAX', `未対応構文 "${kw.value}" をスキップしました`);
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    }
  }
}

export function parsePropertiesBlock(
  state: DslParserState,
  target: Record<string, string>,
  openLine: number,
  openCol: number
): void {
  while (true) {
    state.skipNewlines();
    const tok = state.peek();
    if (tok.type === 'RBRACE') {
      state.next();
      return;
    }
    if (tok.type === 'EOF') {
      throw new StructurizrSyntaxError('properties ブロックが "}" で閉じられていません', openLine, openCol);
    }
    if (tok.type === 'WORD' && tok.value.startsWith('!')) {
      handleDirective(state, state.next());
      continue;
    }
    const keyTok = state.next();
    const { args, hasBlock } = state.readLineTokens();
    if (args[0]) {
      target[keyTok.value] = args[0].value;
    }
    if (hasBlock) state.skipBlockBody(keyTok.line, keyTok.column);
  }
}
