/* ==========================================================================
   Structurizr DSL 静的モデル・要素・関係パーサー
   ========================================================================== */
import type { Token } from './lexer';
import {
  StructurizrSyntaxError,
  type ElementKind,
  type StructurizrElement
} from './types';
import {
  DslParserState,
  STANDARD_TAGS,
  mergeTags,
  splitTags,
  type RawRelationship
} from './parser-state';
import { handleDirective, parsePropertiesBlock } from './parser-directives';

export type DeploymentEnvironmentHandler = (
  state: DslParserState,
  idTok: Token | undefined,
  kw: Token
) => void;

export function parseModelBody(
  state: DslParserState,
  parentId: string | undefined,
  groupPath: string[],
  identifierScope: string[],
  openLine: number,
  openCol: number,
  onDeploymentEnvironment?: DeploymentEnvironmentHandler
): void {
  while (true) {
    state.skipNewlines();
    const tok = state.peek();
    if (tok.type === 'RBRACE') {
      state.next();
      return;
    }
    if (tok.type === 'EOF') {
      throw new StructurizrSyntaxError('ブロックが "}" で閉じられていません', openLine, openCol);
    }
    if (tok.type === 'WORD' && tok.value.startsWith('!')) {
      handleDirective(state, state.next(), identifierScope);
      continue;
    }
    parseModelStatement(state, parentId, groupPath, identifierScope, onDeploymentEnvironment);
  }
}

export function parseModelStatement(
  state: DslParserState,
  parentId: string | undefined,
  groupPath: string[],
  identifierScope: string[],
  onDeploymentEnvironment?: DeploymentEnvironmentHandler
): void {
  const first = state.peek();
  // ブロック内省略記法: -> target "desc" "tech"
  if (first.type === 'ARROW') {
    state.next();
    parseRelationshipRest(state, parentId, undefined, identifierScope, first.line, first.column);
    return;
  }
  // 変数束縛: id = keyword ... または関係束縛: id = src -> dst ... / id = -> dst ...
  if (first.type === 'WORD' && state.peek(1).type === 'EQUALS') {
    if (state.peek(2).type === 'ARROW') {
      const idTok = state.next();
      state.next(); // '='
      state.next(); // '->'
      parseRelationshipRest(state, parentId, undefined, identifierScope, idTok.line, idTok.column, idTok);
      return;
    }
    if (state.peek(2).type === 'WORD' && state.peek(3).type === 'ARROW') {
      const idTok = state.next();
      state.next(); // '='
      const srcTok = state.next();
      state.next(); // '->'
      parseRelationshipRest(state, undefined, srcTok.value, identifierScope, srcTok.line, srcTok.column, idTok);
      return;
    }
    const idTok = state.next();
    state.next(); // '='
    const kw = state.next();
    parseElementOrUnsupported(state, idTok, kw, parentId, groupPath, identifierScope, onDeploymentEnvironment);
    return;
  }
  // 明示的関係: src -> dst ...
  if (first.type === 'WORD' && state.peek(1).type === 'ARROW') {
    const srcTok = state.next();
    state.next(); // '->'
    parseRelationshipRest(state, undefined, srcTok.value, identifierScope, srcTok.line, srcTok.column);
    return;
  }
  const kw = state.next();
  parseElementOrUnsupported(state, undefined, kw, parentId, groupPath, identifierScope, onDeploymentEnvironment);
}

export function parseElementOrUnsupported(
  state: DslParserState,
  idTok: Token | undefined,
  kw: Token,
  parentId: string | undefined,
  groupPath: string[],
  identifierScope: string[],
  onDeploymentEnvironment?: DeploymentEnvironmentHandler
): void {
  const lower = kw.value.toLowerCase();
  if (lower === 'group') {
    const { args, hasBlock } = state.readLineTokens();
    const groupName = args[0]?.value || 'Group';
    // 公式仕様: !identifiers hierarchical は group には適用しない（identifierScope をそのまま引き継ぐ）
    if (hasBlock) {
      parseModelBody(state, parentId, [...groupPath, groupName], identifierScope, kw.line, kw.column, onDeploymentEnvironment);
    } else {
      state.skipNewlines();
      if (state.peek().type === 'LBRACE') {
        state.next();
        parseModelBody(state, parentId, [...groupPath, groupName], identifierScope, kw.line, kw.column, onDeploymentEnvironment);
      }
    }
    return;
  }

  if (lower === 'deploymentenvironment' && onDeploymentEnvironment) {
    onDeploymentEnvironment(state, idTok, kw);
    return;
  }

  const kindMap: Record<string, ElementKind> = {
    person: 'person',
    softwaresystem: 'softwareSystem',
    container: 'container',
    component: 'component'
  };
  const kind = kindMap[lower];
  if (!kind) {
    if (parentId) {
      parseElementProperty(state, parentId, kw);
      return;
    }
    state.skipUnsupportedStatement(kw, 'UNSUPPORTED_SYNTAX', kw.value);
    return;
  }

  const { args, hasBlock } = state.readLineTokens();
  const id = state.nextElementId();
  const name = args[0]?.value || idTok?.value || kind;
  let description: string | undefined;
  let technology: string | undefined;
  let extraTags: string[] = [];

  if (kind === 'person' || kind === 'softwareSystem') {
    description = args[1]?.value || undefined;
    if (args[2]?.value) extraTags = splitTags([args[2].value]);
  } else {
    description = args[1]?.value || undefined;
    technology = args[2]?.value || undefined;
    if (args[3]?.value) extraTags = splitTags([args[3].value]);
  }

  const qualifiedIdentifier = idTok
    ? (state.identifierMode === 'hierarchical' && identifierScope.length > 0
      ? `${identifierScope.join('.')}.${idTok.value}`
      : idTok.value)
    : undefined;

  const element: StructurizrElement = {
    id,
    identifier: qualifiedIdentifier,
    kind,
    name,
    description,
    technology,
    parentId,
    groupPath: [...groupPath],
    tags: mergeTags(STANDARD_TAGS[kind], extraTags),
    properties: {},
    sourceOrder: state.nextSourceOrder()
  };
  state.elements[id] = element;

  if (idTok && qualifiedIdentifier) {
    if (state.identifierMap.has(qualifiedIdentifier)) {
      state.addWarning(idTok.line, idTok.column, 'DUPLICATE_IDENTIFIER', `識別子 "${qualifiedIdentifier}" が重複しています`);
    } else {
      state.identifierMap.set(qualifiedIdentifier, id);
    }
  }

  if (hasBlock) {
    const childScope = (state.identifierMode === 'hierarchical' && idTok)
      ? [...identifierScope, idTok.value]
      : identifierScope;
    // 要素直下の groupPath は要素自身の階層でリセットする（配下 container/component の内部 group 用）
    parseModelBody(state, id, [], childScope, kw.line, kw.column, onDeploymentEnvironment);
  }
}

export function parseElementProperty(state: DslParserState, elementId: string, kw: Token): void {
  const el = state.elements[elementId];
  const lower = kw.value.toLowerCase();
  const { args, hasBlock } = state.readLineTokens();

  if (lower === 'description' && args[0]) {
    el.description = args[0].value;
    if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    return;
  }
  if (lower === 'technology' && args[0]) {
    el.technology = args[0].value;
    if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    return;
  }
  if (lower === 'url' && args[0]) {
    el.url = args[0].value;
    if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    return;
  }
  if (lower === 'tag' || lower === 'tags') {
    el.tags = mergeTags(el.tags, splitTags(args.map(a => a.value)));
    if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    return;
  }
  if (lower === 'properties') {
    if (hasBlock) {
      parsePropertiesBlock(state, el.properties, kw.line, kw.column);
    } else {
      state.skipNewlines();
      if (state.peek().type === 'LBRACE') {
        state.next();
        parsePropertiesBlock(state, el.properties, kw.line, kw.column);
      }
    }
    return;
  }

  state.addWarning(kw.line, kw.column, 'UNSUPPORTED_SYNTAX', `未対応構文 "${kw.value}" をスキップしました`);
  if (hasBlock) state.skipBlockBody(kw.line, kw.column);
}

export function parseRelationshipRest(
  state: DslParserState,
  sourceId: string | undefined,
  sourceRef: string | undefined,
  identifierScope: string[],
  line: number,
  column: number,
  idTok?: Token,
  environment?: string
): void {
  const { args, hasBlock } = state.readLineTokens();
  const destTok = args[0];
  if (!destTok) {
    state.addWarning(line, column, 'UNKNOWN_REFERENCE', '関係の先（destination）が指定されていません');
    if (hasBlock) state.skipBlockBody(line, column);
    return;
  }
  const rel: RawRelationship = {
    idTok,
    sourceId,
    sourceRef,
    destRef: destTok.value,
    scopePath: [...identifierScope],
    environment,
    description: args[1]?.value || undefined,
    technology: args[2]?.value || undefined,
    tags: mergeTags(['Relationship'], args[3]?.value ? splitTags([args[3].value]) : []),
    properties: {},
    line,
    column,
    sourceOrder: state.nextSourceOrder()
  };
  if (hasBlock) {
    parseRelationshipBlock(state, rel, line, column);
  }
  if (!sourceId && !sourceRef) {
    state.addWarning(line, column, 'UNKNOWN_REFERENCE', '省略記法 "->" は要素ブロック内でのみ使用できます');
    return;
  }
  state.rawRelationships.push(rel);
}

export function parseRelationshipBlock(
  state: DslParserState,
  rel: RawRelationship,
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
      throw new StructurizrSyntaxError('関係ブロックが "}" で閉じられていません', openLine, openCol);
    }
    const kw = state.next();
    const lower = kw.value.toLowerCase();
    const { args, hasBlock } = state.readLineTokens();
    if (lower === 'tag' || lower === 'tags') {
      rel.tags = mergeTags(rel.tags, splitTags(args.map(a => a.value)));
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    } else if (lower === 'description' && args[0]) {
      rel.description = args[0].value;
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    } else if (lower === 'technology' && args[0]) {
      rel.technology = args[0].value;
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    } else if (lower === 'url' && args[0]) {
      rel.url = args[0].value;
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    } else if (lower === 'properties') {
      if (hasBlock) {
        parsePropertiesBlock(state, rel.properties, kw.line, kw.column);
      } else {
        state.skipNewlines();
        if (state.peek().type === 'LBRACE') {
          state.next();
          parsePropertiesBlock(state, rel.properties, kw.line, kw.column);
        }
      }
    } else {
      state.addWarning(kw.line, kw.column, 'UNSUPPORTED_SYNTAX', `未対応構文 "${kw.value}" をスキップしました`);
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    }
  }
}
