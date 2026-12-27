/* ==========================================================================
   Structurizr DSL デプロイメントモデル（deploymentEnvironment / node / instance）パーサー
   ========================================================================== */
import type { Token } from './lexer';
import { StructurizrSyntaxError, type ElementKind } from './types';
import {
  DslParserState,
  STANDARD_TAGS,
  mergeTags,
  splitTags,
  type RawInstanceTarget
} from './parser-state';
import { handleDirective, parsePropertiesBlock } from './parser-directives';
import { parseElementProperty, parseRelationshipRest } from './parser-model';

export function parseDeploymentEnvironment(
  state: DslParserState,
  idTok: Token | undefined,
  kw: Token
): void {
  const { args, hasBlock } = state.readLineTokens();
  const rawName = args[0]?.value || idTok?.value || 'Default';
  const existingCanonical = state.deploymentEnvNames.get(rawName.toLowerCase());
  const envName = existingCanonical || rawName;
  state.deploymentEnvNames.set(envName.toLowerCase(), envName);

  if (!state.envIdentifierMaps.has(envName)) {
    state.envIdentifierMaps.set(envName, new Map<string, string>());
  }
  if (!state.envDeploymentGroupMaps.has(envName)) {
    state.envDeploymentGroupMaps.set(envName, new Map<string, string>());
  }

  if (idTok) {
    if (state.identifierMap.has(idTok.value) || (state.deploymentEnvById.has(idTok.value) && state.deploymentEnvById.get(idTok.value) !== envName)) {
      state.addWarning(idTok.line, idTok.column, 'DUPLICATE_IDENTIFIER', `識別子 "${idTok.value}" が重複しています`);
    } else {
      state.deploymentEnvById.set(idTok.value, envName);
    }
  }

  const initialScope = (state.identifierMode === 'hierarchical' && idTok) ? [idTok.value] : [];
  if (hasBlock) {
    parseDeploymentBody(state, envName, undefined, [], initialScope, [], kw.line, kw.column);
  } else {
    state.skipNewlines();
    if (state.peek().type === 'LBRACE') {
      state.next();
      parseDeploymentBody(state, envName, undefined, [], initialScope, [], kw.line, kw.column);
    }
  }
}

export function parseDeploymentBody(
  state: DslParserState,
  envName: string,
  parentId: string | undefined,
  groupPath: string[],
  identifierScope: string[],
  inheritedDeploymentGroups: string[],
  openLine: number,
  openCol: number
): void {
  let activeDeploymentGroups = [...inheritedDeploymentGroups];

  while (true) {
    state.skipNewlines();
    const tok = state.peek();
    if (tok.type === 'RBRACE') {
      state.next();
      return;
    }
    if (tok.type === 'EOF') {
      throw new StructurizrSyntaxError('deployment ブロックが "}" で閉じられていません', openLine, openCol);
    }
    if (tok.type === 'WORD' && tok.value.startsWith('!')) {
      handleDirective(state, state.next(), identifierScope);
      continue;
    }

    // ブロック内省略関係: -> dst "desc" "tech"
    if (tok.type === 'ARROW') {
      state.next();
      parseRelationshipRest(state, parentId, undefined, identifierScope, tok.line, tok.column, undefined, envName);
      continue;
    }

    // 変数束縛または関係束縛
    if (tok.type === 'WORD' && state.peek(1).type === 'EQUALS') {
      if (state.peek(2).type === 'ARROW') {
        const idTok = state.next();
        state.next(); // '='
        state.next(); // '->'
        parseRelationshipRest(state, parentId, undefined, identifierScope, idTok.line, idTok.column, idTok, envName);
        continue;
      }
      if (state.peek(2).type === 'WORD' && state.peek(3).type === 'ARROW') {
        const idTok = state.next();
        state.next(); // '='
        const srcTok = state.next();
        state.next(); // '->'
        parseRelationshipRest(state, undefined, srcTok.value, identifierScope, srcTok.line, srcTok.column, idTok, envName);
        continue;
      }
      const idTok = state.next();
      state.next(); // '='
      const kw = state.next();
      activeDeploymentGroups = parseDeploymentStatement(
        state,
        envName,
        idTok,
        kw,
        parentId,
        groupPath,
        identifierScope,
        activeDeploymentGroups
      );
      continue;
    }

    // 明示的関係: src -> dst ...
    if (tok.type === 'WORD' && state.peek(1).type === 'ARROW') {
      const srcTok = state.next();
      state.next(); // '->'
      parseRelationshipRest(state, undefined, srcTok.value, identifierScope, srcTok.line, srcTok.column, undefined, envName);
      continue;
    }

    const kw = state.next();
    activeDeploymentGroups = parseDeploymentStatement(
      state,
      envName,
      undefined,
      kw,
      parentId,
      groupPath,
      identifierScope,
      activeDeploymentGroups
    );
  }
}

export function parseDeploymentStatement(
  state: DslParserState,
  envName: string,
  idTok: Token | undefined,
  kw: Token,
  parentId: string | undefined,
  groupPath: string[],
  identifierScope: string[],
  activeDeploymentGroups: string[]
): string[] {
  const lower = kw.value.toLowerCase();

  if (lower === 'group') {
    const { args, hasBlock } = state.readLineTokens();
    const groupName = args[0]?.value || 'Group';
    if (hasBlock) {
      parseDeploymentBody(state, envName, parentId, [...groupPath, groupName], identifierScope, activeDeploymentGroups, kw.line, kw.column);
    } else {
      state.skipNewlines();
      if (state.peek().type === 'LBRACE') {
        state.next();
        parseDeploymentBody(state, envName, parentId, [...groupPath, groupName], identifierScope, activeDeploymentGroups, kw.line, kw.column);
      }
    }
    return activeDeploymentGroups;
  }

  if (lower === 'deploymentgroup') {
    const { args, hasBlock } = state.readLineTokens();
    const groupMap = state.envDeploymentGroupMaps.get(envName)!;
    if (idTok) {
      const gName = args[0]?.value || idTok.value;
      groupMap.set(idTok.value, gName);
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
      return activeDeploymentGroups;
    }
    // deploymentNode ブロック内での `deploymentGroup <ref...>` 指定: 配下インスタンスへ継承する
    const refs = splitTags(args.map(a => a.value));
    if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    return refs.length > 0 ? refs : activeDeploymentGroups;
  }

  if (lower === 'deploymentnode') {
    const { args, hasBlock } = state.readLineTokens();
    const id = state.nextElementId();
    const name = args[0]?.value || idTok?.value || 'Deployment Node';
    const description = args[1]?.value || undefined;
    const technology = args[2]?.value || undefined;
    const extraTags = args[3]?.value ? splitTags([args[3].value]) : [];
    const instances = args[4]?.value ? args[4].value.trim() : undefined;
    const qualified = state.registerEnvElementIdentifier(envName, idTok, identifierScope, id);

    state.elements[id] = {
      id,
      identifier: qualified,
      kind: 'deploymentNode',
      name,
      description,
      technology,
      parentId,
      environment: envName,
      instances,
      groupPath: [...groupPath],
      tags: mergeTags(STANDARD_TAGS.deploymentNode, extraTags),
      properties: {},
      sourceOrder: state.nextSourceOrder()
    };

    const childScope = (state.identifierMode === 'hierarchical' && idTok)
      ? [...identifierScope, idTok.value]
      : identifierScope;

    if (hasBlock) {
      parseDeploymentBody(state, envName, id, [], childScope, activeDeploymentGroups, kw.line, kw.column);
    } else {
      state.skipNewlines();
      if (state.peek().type === 'LBRACE') {
        state.next();
        parseDeploymentBody(state, envName, id, [], childScope, activeDeploymentGroups, kw.line, kw.column);
      }
    }
    return activeDeploymentGroups;
  }

  if (lower === 'infrastructurenode') {
    const { args, hasBlock } = state.readLineTokens();
    const id = state.nextElementId();
    const name = args[0]?.value || idTok?.value || 'Infrastructure Node';
    const description = args[1]?.value || undefined;
    const technology = args[2]?.value || undefined;
    const extraTags = args[3]?.value ? splitTags([args[3].value]) : [];
    const qualified = state.registerEnvElementIdentifier(envName, idTok, identifierScope, id);

    state.elements[id] = {
      id,
      identifier: qualified,
      kind: 'infrastructureNode',
      name,
      description,
      technology,
      parentId,
      environment: envName,
      groupPath: [...groupPath],
      tags: mergeTags(STANDARD_TAGS.infrastructureNode, extraTags),
      properties: {},
      sourceOrder: state.nextSourceOrder()
    };

    const childScope = (state.identifierMode === 'hierarchical' && idTok)
      ? [...identifierScope, idTok.value]
      : identifierScope;

    if (hasBlock) {
      parseDeploymentBody(state, envName, id, [], childScope, activeDeploymentGroups, kw.line, kw.column);
    } else {
      state.skipNewlines();
      if (state.peek().type === 'LBRACE') {
        state.next();
        parseDeploymentBody(state, envName, id, [], childScope, activeDeploymentGroups, kw.line, kw.column);
      }
    }
    return activeDeploymentGroups;
  }

  if (lower === 'softwaresysteminstance' || lower === 'containerinstance') {
    const { args, hasBlock } = state.readLineTokens();
    const targetTok = args[0];
    if (!targetTok) {
      state.addWarning(kw.line, kw.column, 'UNKNOWN_REFERENCE', `${kw.value} の対象要素識別子が指定されていません`);
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
      return activeDeploymentGroups;
    }
    const kind: ElementKind = lower === 'softwaresysteminstance' ? 'softwareSystemInstance' : 'containerInstance';
    const expectedKind = lower === 'softwaresysteminstance' ? 'softwareSystem' : 'container';
    const id = state.nextElementId();
    const rawDeploymentGroupRefs = args[1]?.value ? splitTags([args[1].value]) : [];
    const extraTags = args[2]?.value ? splitTags([args[2].value]) : [];
    const qualified = state.registerEnvElementIdentifier(envName, idTok, identifierScope, id);

    state.elements[id] = {
      id,
      identifier: qualified,
      kind,
      name: targetTok.value,
      parentId,
      environment: envName,
      groupPath: [...groupPath],
      tags: [...STANDARD_TAGS[kind], ...extraTags],
      properties: {},
      sourceOrder: state.nextSourceOrder()
    };

    const rawInst: RawInstanceTarget = {
      elementId: id,
      environment: envName,
      expectedKind,
      targetRef: { value: targetTok.value, line: targetTok.line, column: targetTok.column },
      rawDeploymentGroupRefs,
      inheritedDeploymentGroupRefs: [...activeDeploymentGroups],
      extraTags
    };
    state.rawInstanceTargets.push(rawInst);

    const childScope = (state.identifierMode === 'hierarchical' && idTok)
      ? [...identifierScope, idTok.value]
      : identifierScope;

    if (hasBlock) {
      parseInstanceBlock(state, rawInst, envName, id, childScope, kw.line, kw.column);
    } else {
      state.skipNewlines();
      if (state.peek().type === 'LBRACE') {
        state.next();
        parseInstanceBlock(state, rawInst, envName, id, childScope, kw.line, kw.column);
      }
    }
    return activeDeploymentGroups;
  }

  if (parentId) {
    parseDeploymentElementProperty(state, parentId, kw);
    return activeDeploymentGroups;
  }

  state.skipUnsupportedStatement(kw, 'UNSUPPORTED_SYNTAX', kw.value);
  return activeDeploymentGroups;
}

export function parseInstanceBlock(
  state: DslParserState,
  rawInst: RawInstanceTarget,
  envName: string,
  elementId: string,
  identifierScope: string[],
  openLine: number,
  openCol: number
): void {
  const el = state.elements[elementId];
  while (true) {
    state.skipNewlines();
    const tok = state.peek();
    if (tok.type === 'RBRACE') {
      state.next();
      return;
    }
    if (tok.type === 'EOF') {
      throw new StructurizrSyntaxError('インスタンスブロックが "}" で閉じられていません', openLine, openCol);
    }
    if (tok.type === 'WORD' && tok.value.startsWith('!')) {
      handleDirective(state, state.next(), identifierScope);
      continue;
    }
    if (tok.type === 'ARROW') {
      state.next();
      parseRelationshipRest(state, elementId, undefined, identifierScope, tok.line, tok.column, undefined, envName);
      continue;
    }
    const kw = state.next();
    const lower = kw.value.toLowerCase();
    const { args, hasBlock } = state.readLineTokens();
    if (lower === 'description' && args[0]) {
      el.description = args[0].value;
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    } else if (lower === 'tag' || lower === 'tags') {
      const added = splitTags(args.map(a => a.value));
      rawInst.extraTags = mergeTags(rawInst.extraTags, added);
      el.tags = mergeTags(el.tags, added);
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    } else if (lower === 'deploymentgroups' || lower === 'deploymentgroup') {
      const groups = splitTags(args.map(a => a.value));
      rawInst.rawDeploymentGroupRefs = mergeTags(rawInst.rawDeploymentGroupRefs, groups);
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    } else if (lower === 'properties') {
      if (hasBlock) {
        parsePropertiesBlock(state, el.properties, kw.line, kw.column);
      } else {
        state.skipNewlines();
        if (state.peek().type === 'LBRACE') {
          state.next();
          parsePropertiesBlock(state, el.properties, kw.line, kw.column);
        }
      }
    } else {
      state.addWarning(kw.line, kw.column, 'UNSUPPORTED_SYNTAX', `未対応構文 "${kw.value}" をスキップしました`);
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    }
  }
}

export function parseDeploymentElementProperty(state: DslParserState, elementId: string, kw: Token): void {
  const el = state.elements[elementId];
  const lower = kw.value.toLowerCase();
  if (lower === 'instances') {
    const { args, hasBlock } = state.readLineTokens();
    if (args[0]) el.instances = args[0].value.trim();
    if (hasBlock) state.skipBlockBody(kw.line, kw.column);
    return;
  }
  parseElementProperty(state, elementId, kw);
}
