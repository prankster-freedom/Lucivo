/* ==========================================================================
   Structurizr DSL 2 パス再帰下降パーサー（依存ゼロ・ARC-STRUCTURIZR-003）
   Pass 1: 要素登録、group スタック管理、flat 識別子束縛、未解決関係・ビュー収集、
           未対応構文の安全スキップ＋警告収集。
   Pass 2: 関係・ビューの識別子参照解決、既定 systemLandscape ビュー生成。
   ========================================================================== */
import { tokenizeStructurizrDsl } from './lexer';
import { StructurizrSyntaxError, type StructurizrWorkspace } from './types';
import { DslParserState } from './parser-state';
import { handleDirective } from './parser-directives';
import { parseModelBody } from './parser-model';
import { parseDeploymentEnvironment } from './parser-deployment';
import { parseViewsBody } from './parser-views';
import { resolvePass2 } from './parser-pass2';

function parseWorkspaceBlock(state: DslParserState, openLine: number, openCol: number): void {
  while (true) {
    state.skipNewlines();
    const tok = state.peek();
    if (tok.type === 'RBRACE') {
      state.next();
      return;
    }
    if (tok.type === 'EOF') {
      throw new StructurizrSyntaxError('workspace ブロックが "}" で閉じられていません', openLine, openCol);
    }
    if (tok.type === 'WORD' && tok.value.startsWith('!')) {
      handleDirective(state, state.next());
      continue;
    }
    const kw = state.next();
    const lower = kw.value.toLowerCase();
    if (lower === 'model') {
      state.enterNamedBlock(kw, () =>
        parseModelBody(state, undefined, [], [], kw.line, kw.column, parseDeploymentEnvironment)
      );
    } else if (lower === 'views') {
      state.enterNamedBlock(kw, () => parseViewsBody(state, kw.line, kw.column));
    } else if (lower === 'name') {
      const { args } = state.readLineTokens();
      if (args[0]) state.workspaceName = args[0].value;
    } else if (lower === 'description') {
      const { args } = state.readLineTokens();
      if (args[0]) state.workspaceDescription = args[0].value;
    } else {
      state.skipUnsupportedStatement(kw, 'UNSUPPORTED_SYNTAX', kw.value);
    }
  }
}

function parseDslState(state: DslParserState): StructurizrWorkspace {
  state.skipNewlines();
  while (state.peek().type === 'WORD' && state.peek().value.startsWith('!')) {
    const dir = state.next();
    handleDirective(state, dir);
    state.skipNewlines();
  }

  const head = state.peek();
  if (head.type === 'EOF') {
    throw new StructurizrSyntaxError('Structurizr DSL が空です', head.line, head.column);
  }
  if (head.type !== 'WORD' || head.value.toLowerCase() !== 'workspace') {
    throw new StructurizrSyntaxError('トップレベルは "workspace" で始まる必要があります', head.line, head.column);
  }

  const wsTok = state.next();
  const { args, hasBlock } = state.readLineTokens();
  const textArgs = args.filter(a => a.type === 'STRING' || a.type === 'WORD');
  if (textArgs[0] && textArgs[0].value.toLowerCase() !== 'extends') {
    state.workspaceName = textArgs[0].value;
    if (textArgs[1]) state.workspaceDescription = textArgs[1].value;
  } else if (textArgs[0]?.value.toLowerCase() === 'extends') {
    state.addWarning(textArgs[0].line, textArgs[0].column, 'UNSUPPORTED_SYNTAX', '未対応構文 "workspace extends" をスキップしました');
  }

  if (!hasBlock) {
    state.skipNewlines();
    if (state.peek().type === 'LBRACE') {
      state.next();
      parseWorkspaceBlock(state, wsTok.line, wsTok.column);
    } else {
      throw new StructurizrSyntaxError('"workspace" ブロックの "{" が見つかりません', wsTok.line, wsTok.column);
    }
  } else {
    parseWorkspaceBlock(state, wsTok.line, wsTok.column);
  }

  state.skipNewlines();
  if (state.peek().type !== 'EOF') {
    const extra = state.peek();
    if (extra.type === 'RBRACE') {
      throw new StructurizrSyntaxError('対応する "{" のない余分な "}" があります', extra.line, extra.column);
    }
    state.addWarning(extra.line, extra.column, 'UNSUPPORTED_SYNTAX', `workspace ブロック外の記述 "${extra.value}" をスキップしました`);
  }

  return resolvePass2(state);
}

export function parseStructurizrDsl(source: string): StructurizrWorkspace {
  const tokens = tokenizeStructurizrDsl(source);
  const state = new DslParserState(tokens);
  return parseDslState(state);
}
