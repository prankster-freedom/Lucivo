/* ==========================================================================
   Structurizr DSL パーサー状態・中間表現（IR）・純粋ヘルパー（ARC-STRUCTURIZR-003）
   ========================================================================== */
import type { Token } from './lexer';
import {
  StructurizrSyntaxError,
  type AutoLayoutDirection,
  type AutoLayoutSpec,
  type ElementKind,
  type ElementStyle,
  type ParseWarning,
  type ParseWarningCode,
  type RelationshipStyle,
  type StructurizrElement,
  type ViewKind
} from './types';

export const STANDARD_TAGS: Record<ElementKind, string[]> = {
  person: ['Element', 'Person'],
  softwareSystem: ['Element', 'Software System'],
  container: ['Element', 'Container'],
  component: ['Element', 'Component'],
  deploymentNode: ['Element', 'Deployment Node'],
  infrastructureNode: ['Element', 'Infrastructure Node'],
  softwareSystemInstance: ['Element', 'Software System Instance'],
  containerInstance: ['Element', 'Container Instance']
};

export const VALID_SHAPES = new Set<string>([
  'Box', 'RoundedBox', 'Circle', 'Ellipse', 'Hexagon', 'Cylinder', 'Pipe',
  'Person', 'Robot', 'Folder', 'WebBrowser', 'MobileDevicePortrait',
  'MobileDeviceLandscape', 'Component'
]);

export const VALID_DIRECTIONS = new Set<string>(['tb', 'bt', 'lr', 'rl']);

export const CONSTANT_NAME_RE = /^[a-zA-Z0-9_-]+$/;
export const CONSTANT_REF_RE = /\$\{([a-zA-Z0-9_-]+)\}/g;

export type IdentifierMode = 'flat' | 'hierarchical';

export interface RawRelationship {
  idTok?: Token;
  sourceId?: string;
  sourceRef?: string;
  destRef: string;
  scopePath: string[];
  environment?: string;
  description?: string;
  technology?: string;
  url?: string;
  tags: string[];
  properties: Record<string, string>;
  line: number;
  column: number;
  sourceOrder: number;
}

export interface RawBulkMutation {
  kind: 'elements' | 'element' | 'relationships' | 'relationship';
  targetExpr: string;
  scopePath: string[];
  tags: string[];
  description?: string;
  technology?: string;
  url?: string;
  properties: Record<string, string>;
  line: number;
  column: number;
}

export interface RawInstanceTarget {
  elementId: string;
  environment: string;
  expectedKind: 'softwareSystem' | 'container';
  targetRef: RawRefToken;
  rawDeploymentGroupRefs: string[];
  inheritedDeploymentGroupRefs: string[];
  extraTags: string[];
}

export interface RawRefToken {
  value: string;
  line: number;
  column: number;
}

export interface RawViewRule {
  action: 'include' | 'exclude';
  ref: RawRefToken;
}

export interface RawFilteredSpec {
  baseKey: RawRefToken;
  mode: 'include' | 'exclude';
  tags: string[];
}

export interface RawDynamicStep {
  order: string;
  sourceRef?: RawRefToken;
  destRef?: RawRefToken;
  relationshipRef?: RawRefToken;
  description?: string;
  technology?: string;
  url?: string;
  tags: string[];
  properties: Record<string, string>;
  line: number;
  column: number;
  sourceOrder: number;
}

export interface RawView {
  key?: string;
  kind: ViewKind;
  scopeRef?: RawRefToken;
  scopeWildcard?: boolean;
  environmentRef?: RawRefToken;
  title?: string;
  description?: string;
  rawRules: RawViewRule[];
  filteredSpec?: RawFilteredSpec;
  rawDynamicSteps?: RawDynamicStep[];
  autoLayout?: AutoLayoutSpec;
  isDefault?: boolean;
  line: number;
  column: number;
}

export function splitTags(values: string[]): string[] {
  const out: string[] = [];
  for (const v of values) {
    for (const part of v.split(',')) {
      const trimmed = part.trim();
      if (trimmed && !out.includes(trimmed)) out.push(trimmed);
    }
  }
  return out;
}

export function mergeTags(base: string[], extra: string[]): string[] {
  const out = [...base];
  for (const tag of extra) {
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out;
}

interface RuleTokenAtom {
  value: string;
  line: number;
  column: number;
  quoted: boolean;
}

function groupAdjacentTokens(args: Token[]): RuleTokenAtom[] {
  const atoms: RuleTokenAtom[] = [];
  let i = 0;
  while (i < args.length) {
    const start = args[i];
    if (start.type === 'STRING') {
      atoms.push({ value: start.value, line: start.line, column: start.column, quoted: true });
      i += 1;
      continue;
    }
    let combined = start.value;
    let endCol = start.column + start.value.length;
    i += 1;
    while (i < args.length) {
      const cur = args[i];
      if (cur.type === 'STRING') break;
      if (cur.line === start.line && cur.column === endCol) {
        combined += cur.value;
        endCol += cur.value.length;
        i += 1;
      } else {
        break;
      }
    }
    atoms.push({ value: combined, line: start.line, column: start.column, quoted: false });
  }
  return atoms;
}

function mergeComparisonAtoms(atoms: RuleTokenAtom[]): RuleTokenAtom[] {
  // element.tag=="Web App" や element.tag == "Web App" のように比較演算子と右辺を 1 原子へ結合する
  const merged: RuleTokenAtom[] = [];
  for (let j = 0; j < atoms.length; j += 1) {
    const cur = atoms[j];
    if (!cur.quoted && (cur.value === '==' || cur.value === '!=') && merged.length > 0 && j + 1 < atoms.length) {
      const prev = merged[merged.length - 1];
      if (!prev.quoted) {
        prev.value = `${prev.value}${cur.value}${atoms[j + 1].value}`;
        j += 1;
        continue;
      }
    }
    if (!cur.quoted && cur.value.length > 2 && (cur.value.endsWith('==') || cur.value.endsWith('!=')) && j + 1 < atoms.length) {
      merged.push({ ...cur, value: `${cur.value}${atoms[j + 1].value}` });
      j += 1;
      continue;
    }
    merged.push({ ...cur });
  }
  return merged;
}

function mergeArrowAtoms(atoms: RuleTokenAtom[]): RuleTokenAtom[] {
  const mergedArrows: RuleTokenAtom[] = [];
  for (let j = 0; j < atoms.length; j += 1) {
    const cur = atoms[j];
    if (!cur.quoted && cur.value === '->' && mergedArrows.length > 0 && j + 1 < atoms.length) {
      const prev = mergedArrows[mergedArrows.length - 1];
      const next = atoms[j + 1];
      if (!prev.quoted && !next.quoted) {
        prev.value = `${prev.value}->${next.value}`;
        j += 1;
        continue;
      }
    }
    mergedArrows.push({ ...cur });
  }
  return mergedArrows;
}

function mergeLogicalAtoms(atoms: RuleTokenAtom[]): RuleTokenAtom[] {
  const mergedLogical: RuleTokenAtom[] = [];
  for (let j = 0; j < atoms.length; j += 1) {
    const cur = atoms[j];
    if (!cur.quoted && (cur.value === '&&' || cur.value === '||') && mergedLogical.length > 0 && j + 1 < atoms.length) {
      const prev = mergedLogical[mergedLogical.length - 1];
      const next = atoms[j + 1];
      prev.value = `${prev.value} ${cur.value} ${next.value}`;
      j += 1;
      continue;
    }
    mergedLogical.push(cur);
  }
  return mergedLogical;
}

export function reconstructDirectiveExpression(args: Token[]): string {
  if (args.length === 0) return '';
  if (args.length === 1) return args[0].value.trim();

  const atoms = groupAdjacentTokens(args);
  const mergedAssign = mergeComparisonAtoms(atoms);
  const mergedArrows = mergeArrowAtoms(mergedAssign);
  const mergedLogical = mergeLogicalAtoms(mergedArrows);
  return mergedLogical.map(a => a.value).join(' ').trim();
}

export function collectViewRulesFromTokens(
  args: Token[],
  action: 'include' | 'exclude',
  target: RawViewRule[]
): void {
  // 1. 空白なしで隣接するトークン（例: element.tag + = + = + Core, -> + api + ->, * + -> + *）を 1 原子へ連結する
  const atoms = groupAdjacentTokens(args);
  // 2. 比較演算子と右辺（例: element.tag=="Web App", element.tag == Core）を 1 原子へ結合する
  const mergedComparison = mergeComparisonAtoms(atoms);
  // 3. スペース区切りの矢印式（例: a -> b, * -> *）を 1 原子へ結合する
  const mergedArrows = mergeArrowAtoms(mergedComparison);
  // 4. スペース区切りの論理結合（&& / ||）を 1 式へ結合する
  const mergedLogical = mergeLogicalAtoms(mergedArrows);

  for (const atom of mergedLogical) {
    target.push({
      action,
      ref: { value: atom.value, line: atom.line, column: atom.column }
    });
  }
}

export function parseAutoLayoutSpec(args: Token[]): AutoLayoutSpec {
  let direction: AutoLayoutDirection = 'tb';
  let numStart = 0;
  const first = (args[0]?.value || '').toLowerCase();
  if (VALID_DIRECTIONS.has(first)) {
    direction = first as AutoLayoutDirection;
    numStart = 1;
  }
  const rankSep = args[numStart] ? parseInt(args[numStart].value, 10) : NaN;
  const nodeSep = args[numStart + 1] ? parseInt(args[numStart + 1].value, 10) : NaN;
  const spec: AutoLayoutSpec = { direction };
  if (Number.isFinite(rankSep) && rankSep > 0) spec.rankSeparation = rankSep;
  if (Number.isFinite(nodeSep) && nodeSep > 0) spec.nodeSeparation = nodeSep;
  return spec;
}

export class DslParserState {
  readonly tokens: Token[];
  pos = 0;
  elementSeq = 0;
  orderSeq = 0;
  identifierMode: IdentifierMode = 'flat';
  impliedRelationships = true;
  readonly constants = new Map<string, string>();
  readonly immutableConstants = new Set<string>();
  readonly elements: Record<string, StructurizrElement> = {};
  readonly identifierMap = new Map<string, string>();
  readonly envIdentifierMaps = new Map<string, Map<string, string>>();
  readonly deploymentEnvById = new Map<string, string>();
  readonly deploymentEnvNames = new Map<string, string>();
  readonly envDeploymentGroupMaps = new Map<string, Map<string, string>>();
  readonly rawInstanceTargets: RawInstanceTarget[] = [];
  readonly rawRelationships: RawRelationship[] = [];
  readonly rawBulkMutations: RawBulkMutation[] = [];
  readonly rawViews: RawView[] = [];
  readonly themeElementStyles: ElementStyle[] = [];
  readonly themeRelationshipStyles: RelationshipStyle[] = [];
  readonly elementStyles: ElementStyle[] = [];
  readonly relationshipStyles: RelationshipStyle[] = [];
  readonly warnings: ParseWarning[] = [];
  workspaceName?: string;
  workspaceDescription?: string;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  nextElementId(): string {
    return `el-${++this.elementSeq}`;
  }

  nextSourceOrder(): number {
    return ++this.orderSeq;
  }

  expandConstants(raw: string): string {
    if (this.constants.size === 0 || !raw.includes('${')) return raw;
    return raw.replace(CONSTANT_REF_RE, (match, name: string) => {
      const resolved = this.constants.get(name);
      return resolved !== undefined ? resolved : match;
    });
  }

  peek(offset = 0): Token {
    const idx = Math.min(this.pos + offset, this.tokens.length - 1);
    return this.tokens[idx];
  }

  next(): Token {
    const tok = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos += 1;
    if ((tok.type === 'WORD' || tok.type === 'STRING') && this.constants.size > 0 && tok.value.includes('${')) {
      const expanded = this.expandConstants(tok.value);
      if (expanded !== tok.value) {
        return { ...tok, value: expanded };
      }
    }
    return tok;
  }

  skipNewlines(): void {
    while (this.peek().type === 'NEWLINE') this.next();
  }

  addWarning(line: number, column: number, code: ParseWarningCode, message: string): void {
    this.warnings.push({ line, column, code, message });
  }

  readLineTokens(): { args: Token[]; hasBlock: boolean } {
    const args: Token[] = [];
    let hasBlock = false;
    while (true) {
      const tok = this.peek();
      if (tok.type === 'NEWLINE' || tok.type === 'EOF' || tok.type === 'RBRACE') break;
      if (tok.type === 'LBRACE') {
        this.next();
        hasBlock = true;
        break;
      }
      args.push(this.next());
    }
    return { args, hasBlock };
  }

  skipBlockBody(openLine: number, openCol: number): void {
    let depth = 1;
    while (depth > 0) {
      const tok = this.next();
      if (tok.type === 'EOF') {
        throw new StructurizrSyntaxError('ブロックの閉じ波括弧 "}" が見つかりません', openLine, openCol);
      }
      if (tok.type === 'LBRACE') depth += 1;
      else if (tok.type === 'RBRACE') depth -= 1;
    }
  }

  skipUnsupportedStatement(tok: Token, code: ParseWarningCode, label: string): void {
    this.addWarning(tok.line, tok.column, code, `未対応構文 "${label}" をスキップしました`);
    const { hasBlock } = this.readLineTokens();
    if (hasBlock) {
      this.skipBlockBody(tok.line, tok.column);
    }
  }

  expectClosingBrace(openLine: number, openCol: number): void {
    this.skipNewlines();
    if (this.peek().type !== 'RBRACE') {
      throw new StructurizrSyntaxError('ブロックの閉じ波括弧 "}" が見つかりません', openLine, openCol);
    }
    this.next();
  }

  enterNamedBlock(kw: Token, parseBody: () => void): void {
    const { hasBlock } = this.readLineTokens();
    if (hasBlock) {
      parseBody();
      return;
    }
    this.skipNewlines();
    if (this.peek().type === 'LBRACE') {
      this.next();
      parseBody();
      return;
    }
    throw new StructurizrSyntaxError(`"${kw.value}" の後ろに "{" が必要です`, kw.line, kw.column);
  }

  registerEnvElementIdentifier(
    envName: string,
    idTok: Token | undefined,
    identifierScope: string[],
    elementId: string
  ): string | undefined {
    if (!idTok) return undefined;
    const envMap = this.envIdentifierMaps.get(envName)!;
    const qualified = (this.identifierMode === 'hierarchical' && identifierScope.length > 0)
      ? `${identifierScope.join('.')}.${idTok.value}`
      : idTok.value;
    if (envMap.has(qualified)) {
      this.addWarning(idTok.line, idTok.column, 'DUPLICATE_IDENTIFIER', `環境 "${envName}" 内で識別子 "${qualified}" が重複しています`);
      return undefined;
    }
    envMap.set(qualified, elementId);
    if (!this.identifierMap.has(qualified)) {
      this.identifierMap.set(qualified, elementId);
    }
    return qualified;
  }

  resolveIdentifier(ref: string, scopePath: string[] = [], environment?: string): string | undefined {
    if (environment) {
      const envMap = this.envIdentifierMaps.get(environment);
      if (envMap) {
        if (this.identifierMode === 'hierarchical' && scopePath.length > 0) {
          for (let len = scopePath.length; len >= 1; len -= 1) {
            const candidate = `${scopePath.slice(0, len).join('.')}.${ref}`;
            const hit = envMap.get(candidate);
            if (hit) return hit;
          }
        }
        const directEnv = envMap.get(ref);
        if (directEnv) return directEnv;
      }
    }
    if (this.identifierMode === 'hierarchical' && scopePath.length > 0) {
      for (let len = scopePath.length; len >= 1; len -= 1) {
        const candidate = `${scopePath.slice(0, len).join('.')}.${ref}`;
        const hit = this.identifierMap.get(candidate);
        if (hit) return hit;
      }
    }
    return this.identifierMap.get(ref);
  }
}
