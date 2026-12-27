/* ==========================================================================
   Structurizr DSL Dynamic ビューパーサー（ステップ・並列ブロック・付随ブロック）
   ========================================================================== */
import type { Token } from './lexer';
import { StructurizrSyntaxError } from './types';
import {
  DslParserState,
  mergeTags,
  parseAutoLayoutSpec,
  splitTags,
  type RawDynamicStep,
  type RawRefToken,
  type RawView
} from './parser-state';
import { handleDirective, parsePropertiesBlock } from './parser-directives';

export function parseDynamicViewDef(state: DslParserState, kw: Token): void {
  const { args, hasBlock } = state.readLineTokens();
  let idx = 0;
  let scopeRef: RawRefToken | undefined;
  let scopeWildcard = false;
  if (args[idx]) {
    if (args[idx].value === '*') {
      scopeWildcard = true;
    } else {
      scopeRef = { value: args[idx].value, line: args[idx].line, column: args[idx].column };
    }
    idx += 1;
  } else {
    scopeWildcard = true;
  }
  const key = args[idx]?.value || undefined;
  if (args[idx]) idx += 1;
  const description = args[idx]?.value || undefined;

  const rawView: RawView = {
    key,
    kind: 'dynamic',
    scopeRef,
    scopeWildcard,
    description,
    rawRules: [],
    rawDynamicSteps: [],
    line: kw.line,
    column: kw.column
  };
  if (hasBlock) {
    parseDynamicViewBlock(state, rawView, 0, kw.line, kw.column);
  } else {
    state.skipNewlines();
    if (state.peek().type === 'LBRACE') {
      state.next();
      parseDynamicViewBlock(state, rawView, 0, kw.line, kw.column);
    }
  }
  state.rawViews.push(rawView);
}

export function parseDynamicViewBlock(
  state: DslParserState,
  view: RawView,
  startCounter: number,
  openLine: number,
  openCol: number
): number {
  let counter = startCounter;
  const targetSteps = view.rawDynamicSteps!;

  while (true) {
    state.skipNewlines();
    const tok = state.peek();
    if (tok.type === 'RBRACE') {
      state.next();
      return counter;
    }
    if (tok.type === 'EOF') {
      throw new StructurizrSyntaxError('dynamic ビューブロックが "}" で閉じられていません', openLine, openCol);
    }
    if (tok.type === 'WORD' && tok.value.startsWith('!')) {
      handleDirective(state, state.next());
      continue;
    }
    if (tok.type === 'LBRACE') {
      const branchBase = counter;
      let maxBranchCounter = counter;
      while (state.peek().type === 'LBRACE') {
        const brace = state.next();
        const branchEnd = parseDynamicViewBlock(state, view, branchBase, brace.line, brace.column);
        if (branchEnd > maxBranchCounter) maxBranchCounter = branchEnd;
        state.skipNewlines();
      }
      counter = maxBranchCounter;
      continue;
    }

    const next1 = state.peek(1);
    const kwLower = tok.value.toLowerCase();
    if (
      next1.type !== 'ARROW'
      && (
        kwLower === 'title'
        || kwLower === 'description'
        || kwLower === 'autolayout'
        || kwLower === 'default'
        || kwLower === 'animation'
        || kwLower === 'properties'
        || kwLower === 'include'
        || kwLower === 'exclude'
        || kwLower === 'url'
      )
    ) {
      const kw = state.next();
      const { args, hasBlock } = state.readLineTokens();
      if (kwLower === 'title' && args[0]) {
        view.title = args[0].value;
      } else if (kwLower === 'description' && args[0]) {
        view.description = args[0].value;
      } else if (kwLower === 'autolayout') {
        view.autoLayout = parseAutoLayoutSpec(args);
      } else if (kwLower === 'default') {
        view.isDefault = true;
      } else {
        state.addWarning(kw.line, kw.column, 'UNSUPPORTED_SYNTAX', `未対応構文 "${kw.value}" をスキップしました`);
      }
      if (hasBlock) state.skipBlockBody(kw.line, kw.column);
      continue;
    }

    counter = parseDynamicStepStatement(state, view, targetSteps, counter);
  }
}

export function extractDynamicStepOrderPrefix(args: Token[]): {
  explicitOrder?: string;
  stepTokens: Token[];
} {
  let explicitOrder: string | undefined;
  let stepTokens: Token[] = args;
  if (stepTokens[0]?.type === 'WORD') {
    const mOnly = /^([0-9]+(?:\.[0-9]+)*[a-zA-Z]?):$/.exec(stepTokens[0].value);
    if (mOnly) {
      explicitOrder = mOnly[1];
      stepTokens = stepTokens.slice(1);
    } else {
      const mInline = /^([0-9]+(?:\.[0-9]+)*[a-zA-Z]?):(.+)$/.exec(stepTokens[0].value);
      if (mInline) {
        explicitOrder = mInline[1];
        stepTokens = [
          {
            ...stepTokens[0],
            value: mInline[2],
            column: stepTokens[0].column + mInline[1].length + 1
          },
          ...stepTokens.slice(1)
        ];
      }
    }
  }
  return { explicitOrder, stepTokens };
}

export function parseDynamicStepStatement(
  state: DslParserState,
  view: RawView,
  targetSteps: RawDynamicStep[],
  startCounter: number
): number {
  let counter = startCounter;
  const headTok = state.peek();
  const { args, hasBlock } = state.readLineTokens();
  if (args.length === 0) {
    if (hasBlock) state.skipBlockBody(headTok.line, headTok.column);
    return counter;
  }

  const { explicitOrder, stepTokens } = extractDynamicStepOrderPrefix(args);

  if (stepTokens.length === 0) {
    state.addWarning(headTok.line, headTok.column, 'UNSUPPORTED_SYNTAX', 'dynamic ステップの対象が指定されていません');
    if (hasBlock) state.skipBlockBody(headTok.line, headTok.column);
    return counter;
  }

  let order: string;
  if (explicitOrder !== undefined) {
    order = explicitOrder;
    const headNum = parseInt(explicitOrder, 10);
    if (Number.isFinite(headNum) && headNum > counter) {
      counter = headNum;
    }
  } else {
    counter += 1;
    order = String(counter);
  }

  let rawStep: RawDynamicStep | undefined;
  if (stepTokens[1]?.type === 'ARROW') {
    const srcTok = stepTokens[0];
    const dstTok = stepTokens[2];
    if (!dstTok) {
      state.addWarning(headTok.line, headTok.column, 'UNKNOWN_REFERENCE', 'dynamic ステップの先（destination）が指定されていません');
      if (hasBlock) state.skipBlockBody(headTok.line, headTok.column);
      return startCounter;
    }
    rawStep = {
      order,
      sourceRef: { value: srcTok.value, line: srcTok.line, column: srcTok.column },
      destRef: { value: dstTok.value, line: dstTok.line, column: dstTok.column },
      description: stepTokens[3]?.value || undefined,
      technology: stepTokens[4]?.value || undefined,
      tags: stepTokens[5]?.value ? splitTags([stepTokens[5].value]) : [],
      properties: {},
      line: headTok.line,
      column: headTok.column,
      sourceOrder: state.nextSourceOrder()
    };
  } else {
    const relTok = stepTokens[0];
    rawStep = {
      order,
      relationshipRef: { value: relTok.value, line: relTok.line, column: relTok.column },
      description: stepTokens[1]?.value || undefined,
      technology: stepTokens[2]?.value || undefined,
      tags: stepTokens[3]?.value ? splitTags([stepTokens[3].value]) : [],
      properties: {},
      line: headTok.line,
      column: headTok.column,
      sourceOrder: state.nextSourceOrder()
    };
  }

  targetSteps.push(rawStep);

  if (hasBlock) {
    counter = parseDynamicStepTrailingBlock(state, rawStep, view, targetSteps, counter, headTok.line, headTok.column);
  }

  return counter;
}

export function parseDynamicStepTrailingBlock(
  state: DslParserState,
  step: RawDynamicStep,
  view: RawView,
  targetSteps: RawDynamicStep[],
  startCounter: number,
  openLine: number,
  openCol: number
): number {
  let counter = startCounter;
  while (true) {
    state.skipNewlines();
    const tok = state.peek();
    if (tok.type === 'RBRACE') {
      state.next();
      return counter;
    }
    if (tok.type === 'EOF') {
      throw new StructurizrSyntaxError('dynamic ステップブロックが "}" で閉じられていません', openLine, openCol);
    }
    if (tok.type === 'WORD' && tok.value.startsWith('!')) {
      handleDirective(state, state.next());
      continue;
    }
    if (tok.type === 'LBRACE') {
      const branchBase = counter;
      let maxBranchCounter = counter;
      while (state.peek().type === 'LBRACE') {
        const brace = state.next();
        const branchEnd = parseDynamicViewBlock(state, view, branchBase, brace.line, brace.column);
        if (branchEnd > maxBranchCounter) maxBranchCounter = branchEnd;
        state.skipNewlines();
      }
      counter = maxBranchCounter;
      continue;
    }

    const next1 = state.peek(1);
    const lower = tok.value.toLowerCase();
    if (
      next1.type !== 'ARROW'
      && (lower === 'tag' || lower === 'tags' || lower === 'description' || lower === 'technology' || lower === 'properties' || lower === 'url')
    ) {
      const kw = state.next();
      const { args, hasBlock } = state.readLineTokens();
      if (lower === 'tag' || lower === 'tags') {
        step.tags = mergeTags(step.tags, splitTags(args.map(a => a.value)));
        if (hasBlock) state.skipBlockBody(kw.line, kw.column);
      } else if (lower === 'description' && args[0]) {
        step.description = args[0].value;
        if (hasBlock) state.skipBlockBody(kw.line, kw.column);
      } else if (lower === 'technology' && args[0]) {
        step.technology = args[0].value;
        if (hasBlock) state.skipBlockBody(kw.line, kw.column);
      } else if (lower === 'url' && args[0]) {
        step.url = args[0].value;
        if (hasBlock) state.skipBlockBody(kw.line, kw.column);
      } else if (lower === 'properties') {
        if (hasBlock) {
          parsePropertiesBlock(state, step.properties, kw.line, kw.column);
        } else {
          state.skipNewlines();
          if (state.peek().type === 'LBRACE') {
            state.next();
            parsePropertiesBlock(state, step.properties, kw.line, kw.column);
          }
        }
      } else {
        state.addWarning(kw.line, kw.column, 'UNSUPPORTED_SYNTAX', `未対応構文 "${kw.value}" をスキップしました`);
        if (hasBlock) state.skipBlockBody(kw.line, kw.column);
      }
      continue;
    }

    counter = parseDynamicStepStatement(state, view, targetSteps, counter);
  }
}
