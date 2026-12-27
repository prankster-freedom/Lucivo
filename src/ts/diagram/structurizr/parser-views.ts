/* ==========================================================================
   Structurizr DSL views・themes・styles ブロックパーサー
   ========================================================================== */
import type { Token } from './lexer';
import { resolveBuiltinTheme } from './themes';
import {
  StructurizrSyntaxError,
  type ElementShape,
  type ElementStyle,
  type RelationshipStyle,
  type ViewKind
} from './types';
import {
  DslParserState,
  VALID_SHAPES,
  collectViewRulesFromTokens,
  parseAutoLayoutSpec,
  splitTags,
  type RawRefToken,
  type RawView
} from './parser-state';
import { handleDirective } from './parser-directives';
import { parseDynamicViewDef } from './parser-dynamic-view';

export function parseViewsBody(state: DslParserState, openLine: number, openCol: number): void {
  while (true) {
    state.skipNewlines();
    const tok = state.peek();
    if (tok.type === 'RBRACE') {
      state.next();
      return;
    }
    if (tok.type === 'EOF') {
      throw new StructurizrSyntaxError('views ブロックが "}" で閉じられていません', openLine, openCol);
    }
    if (tok.type === 'WORD' && tok.value.startsWith('!')) {
      handleDirective(state, state.next());
      continue;
    }
    const kw = state.next();
    const lower = kw.value.toLowerCase();
    if (lower === 'systemlandscape') {
      parseViewDef(state, 'systemLandscape', kw, false);
    } else if (lower === 'systemcontext') {
      parseViewDef(state, 'systemContext', kw, true);
    } else if (lower === 'container') {
      parseViewDef(state, 'container', kw, true);
    } else if (lower === 'component') {
      parseViewDef(state, 'component', kw, true);
    } else if (lower === 'dynamic') {
      parseDynamicViewDef(state, kw);
    } else if (lower === 'deployment') {
      parseDeploymentViewDef(state, kw);
    } else if (lower === 'filtered') {
      parseFilteredViewDef(state, kw);
    } else if (lower === 'styles') {
      state.enterNamedBlock(kw, () => parseStylesBody(state, kw.line, kw.column));
    } else if (lower === 'theme' || lower === 'themes') {
      const { args, hasBlock } = state.readLineTokens();
      if (args.length === 0) {
        state.addWarning(kw.line, kw.column, 'THEME_IGNORED', 'テーマ名が指定されていません');
      } else {
        for (const arg of args) {
          const builtin = resolveBuiltinTheme(arg.value);
          if (builtin) {
            state.themeElementStyles.push(...builtin.elements);
            state.themeRelationshipStyles.push(...builtin.relationships);
          } else {
            state.addWarning(arg.line, arg.column, 'THEME_IGNORED', `外部テーマ "${arg.value}" はオフライン動作のため無視しました`);
          }
        }
      }
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    } else {
      state.skipUnsupportedStatement(kw, 'UNSUPPORTED_SYNTAX', kw.value);
    }
  }
}

export function parseViewDef(state: DslParserState, kind: ViewKind, kw: Token, hasScope: boolean): void {
  const { args, hasBlock } = state.readLineTokens();
  let idx = 0;
  let scopeRef: RawRefToken | undefined;
  if (hasScope && args[idx]) {
    scopeRef = { value: args[idx].value, line: args[idx].line, column: args[idx].column };
    idx += 1;
  }
  const key = args[idx]?.value || undefined;
  if (args[idx]) idx += 1;
  const description = args[idx]?.value || undefined;

  const rawView: RawView = {
    key,
    kind,
    scopeRef,
    description,
    rawRules: [],
    line: kw.line,
    column: kw.column
  };
  if (hasBlock) {
    parseViewBlock(state, rawView, kw.line, kw.column);
  } else {
    state.skipNewlines();
    if (state.peek().type === 'LBRACE') {
      state.next();
      parseViewBlock(state, rawView, kw.line, kw.column);
    }
  }
  state.rawViews.push(rawView);
}

export function parseDeploymentViewDef(state: DslParserState, kw: Token): void {
  const { args, hasBlock } = state.readLineTokens();
  const scopeTok = args[0];
  const envTok = args[1];
  if (!scopeTok || !envTok) {
    state.addWarning(
      kw.line,
      kw.column,
      'UNSUPPORTED_SYNTAX',
      'deployment ビューは "deployment <*|softwareSystem> <environment> [key] [description]" の形式で指定してください'
    );
    if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    return;
  }

  const scopeWildcard = scopeTok.value === '*';
  const scopeRef: RawRefToken | undefined = scopeWildcard
    ? undefined
    : { value: scopeTok.value, line: scopeTok.line, column: scopeTok.column };
  const environmentRef: RawRefToken = { value: envTok.value, line: envTok.line, column: envTok.column };
  const key = args[2]?.value || undefined;
  const description = args[3]?.value || undefined;

  const rawView: RawView = {
    key,
    kind: 'deployment',
    scopeRef,
    scopeWildcard,
    environmentRef,
    description,
    rawRules: [],
    line: kw.line,
    column: kw.column
  };
  if (hasBlock) {
    parseViewBlock(state, rawView, kw.line, kw.column);
  } else {
    state.skipNewlines();
    if (state.peek().type === 'LBRACE') {
      state.next();
      parseViewBlock(state, rawView, kw.line, kw.column);
    }
  }
  state.rawViews.push(rawView);
}

export function parseFilteredViewDef(state: DslParserState, kw: Token): void {
  const { args, hasBlock } = state.readLineTokens();
  const baseTok = args[0];
  const modeTok = args[1];
  const tagsTok = args[2];
  const modeLower = (modeTok?.value || '').toLowerCase();

  if (!baseTok || !modeTok || !tagsTok || (modeLower !== 'include' && modeLower !== 'exclude')) {
    state.addWarning(
      kw.line,
      kw.column,
      'UNSUPPORTED_SYNTAX',
      'filtered ビューは "filtered <baseKey> <include|exclude> <tags> [key] [description]" の形式で指定してください'
    );
    if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    return;
  }

  const key = args[3]?.value || undefined;
  const description = args[4]?.value || undefined;
  const rawView: RawView = {
    key,
    kind: 'filtered',
    description,
    rawRules: [],
    filteredSpec: {
      baseKey: { value: baseTok.value, line: baseTok.line, column: baseTok.column },
      mode: modeLower,
      tags: splitTags([tagsTok.value])
    },
    line: kw.line,
    column: kw.column
  };
  if (hasBlock) {
    parseFilteredViewBlock(state, rawView, kw.line, kw.column);
  } else {
    state.skipNewlines();
    if (state.peek().type === 'LBRACE') {
      state.next();
      parseFilteredViewBlock(state, rawView, kw.line, kw.column);
    }
  }
  state.rawViews.push(rawView);
}

export function parseFilteredViewBlock(
  state: DslParserState,
  view: RawView,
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
      throw new StructurizrSyntaxError('filtered ビューブロックが "}" で閉じられていません', openLine, openCol);
    }
    if (tok.type === 'WORD' && tok.value.startsWith('!')) {
      handleDirective(state, state.next());
      continue;
    }
    const kw = state.next();
    const lower = kw.value.toLowerCase();
    const { args, hasBlock } = state.readLineTokens();

    if (lower === 'title' && args[0]) {
      view.title = args[0].value;
    } else if (lower === 'description' && args[0]) {
      view.description = args[0].value;
    } else if (lower === 'default') {
      view.isDefault = true;
    } else {
      state.addWarning(kw.line, kw.column, 'UNSUPPORTED_SYNTAX', `未対応構文 "${kw.value}" をスキップしました`);
    }
    if (hasBlock) state.skipBlockBody(kw.line, kw.column);
  }
}

export function parseViewBlock(
  state: DslParserState,
  view: RawView,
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
      throw new StructurizrSyntaxError('view ブロックが "}" で閉じられていません', openLine, openCol);
    }
    if (tok.type === 'WORD' && tok.value.startsWith('!')) {
      handleDirective(state, state.next());
      continue;
    }
    const kw = state.next();
    const lower = kw.value.toLowerCase();
    const { args, hasBlock } = state.readLineTokens();

    if (lower === 'include') {
      collectViewRulesFromTokens(args, 'include', view.rawRules);
    } else if (lower === 'exclude') {
      collectViewRulesFromTokens(args, 'exclude', view.rawRules);
    } else if (lower === 'autolayout') {
      view.autoLayout = parseAutoLayoutSpec(args);
    } else if (lower === 'title' && args[0]) {
      view.title = args[0].value;
    } else if (lower === 'description' && args[0]) {
      view.description = args[0].value;
    } else if (lower === 'default') {
      view.isDefault = true;
    } else {
      state.addWarning(kw.line, kw.column, 'UNSUPPORTED_SYNTAX', `未対応構文 "${kw.value}" をスキップしました`);
    }
    if (hasBlock) state.skipBlockBody(kw.line, kw.column);
  }
}

export function parseStylesBody(state: DslParserState, openLine: number, openCol: number): void {
  while (true) {
    state.skipNewlines();
    const tok = state.peek();
    if (tok.type === 'RBRACE') {
      state.next();
      return;
    }
    if (tok.type === 'EOF') {
      throw new StructurizrSyntaxError('styles ブロックが "}" で閉じられていません', openLine, openCol);
    }
    const kw = state.next();
    const lower = kw.value.toLowerCase();
    const { args, hasBlock } = state.readLineTokens();
    if (lower === 'element' && args[0]) {
      const style: ElementStyle = { tag: args[0].value };
      if (hasBlock) parseElementStyleBlock(state, style, kw.line, kw.column);
      state.elementStyles.push(style);
    } else if (lower === 'relationship' && args[0]) {
      const style: RelationshipStyle = { tag: args[0].value };
      if (hasBlock) parseRelationshipStyleBlock(state, style, kw.line, kw.column);
      state.relationshipStyles.push(style);
    } else {
      state.addWarning(kw.line, kw.column, 'UNSUPPORTED_SYNTAX', `未対応スタイル構文 "${kw.value}" をスキップしました`);
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    }
  }
}

export function parseElementStyleBlock(
  state: DslParserState,
  style: ElementStyle,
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
      throw new StructurizrSyntaxError('element style ブロックが "}" で閉じられていません', openLine, openCol);
    }
    const kw = state.next();
    const { args, hasBlock } = state.readLineTokens();
    const prop = kw.value.toLowerCase();
    const val = args[0]?.value;
    if (prop === 'shape' && val && VALID_SHAPES.has(val)) style.shape = val as ElementShape;
    else if (prop === 'background' && val) style.background = val;
    else if (prop === 'color' && val) style.color = val;
    else if (prop === 'stroke' && val) style.stroke = val;
    else if (prop === 'border' && val && ['solid', 'dashed', 'dotted'].includes(val.toLowerCase())) {
      style.border = val.toLowerCase() as 'solid' | 'dashed' | 'dotted';
    } else if (prop === 'opacity' && val) {
      const n = Number(val);
      if (Number.isFinite(n)) style.opacity = Math.max(0, Math.min(100, n));
    } else if (prop === 'width' && val) {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0) style.width = n;
    } else if (prop === 'height' && val) {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0) style.height = n;
    }
    if (hasBlock) state.skipBlockBody(kw.line, kw.column);
  }
}

export function parseRelationshipStyleBlock(
  state: DslParserState,
  style: RelationshipStyle,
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
      throw new StructurizrSyntaxError('relationship style ブロックが "}" で閉じられていません', openLine, openCol);
    }
    const kw = state.next();
    const { args, hasBlock } = state.readLineTokens();
    const prop = kw.value.toLowerCase();
    const val = args[0]?.value;
    if (prop === 'color' && val) style.color = val;
    else if (prop === 'dashed' && val) style.dashed = val.toLowerCase() === 'true';
    else if (prop === 'style' && val) style.dashed = val.toLowerCase() !== 'solid';
    else if (prop === 'thickness' && val) {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0) style.thickness = n;
    } else if (prop === 'routing' && val) {
      const norm = val.charAt(0).toUpperCase() + val.slice(1).toLowerCase();
      if (norm === 'Direct' || norm === 'Orthogonal' || norm === 'Curved') {
        style.routing = norm;
      }
    }
    if (hasBlock) state.skipBlockBody(kw.line, kw.column);
  }
}
