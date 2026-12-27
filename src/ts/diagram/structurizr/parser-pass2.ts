/* ==========================================================================
   Structurizr DSL Pass 2（参照解決・一括更新適用・ビュー構築・ワークスペース組立）
   ========================================================================== */
import {
  evaluateElementExpression,
  evaluateRelationshipExpression,
  isFilterExpressionSyntax,
  normalizeFilterExpression,
  parseElementExpression,
  parseRelationshipExpression
} from './expression';
import type {
  DynamicStepSpec,
  FilteredViewFilter,
  StructurizrElement,
  StructurizrRelationship,
  StructurizrViewSpec,
  StructurizrWorkspace,
  ViewFilterRule,
  ViewKind
} from './types';
import {
  DslParserState,
  mergeTags,
  type RawBulkMutation,
  type RawView
} from './parser-state';

function removeFailedInstanceElement(state: DslParserState, elementId: string, environment: string): void {
  const instEl = state.elements[elementId];
  delete state.elements[elementId];
  if (!instEl?.identifier) return;
  const envMap = state.envIdentifierMaps.get(environment);
  if (envMap?.get(instEl.identifier) === elementId) {
    envMap.delete(instEl.identifier);
  }
  if (state.identifierMap.get(instEl.identifier) === elementId) {
    state.identifierMap.delete(instEl.identifier);
    for (const otherEnvMap of state.envIdentifierMaps.values()) {
      const fallbackId = otherEnvMap.get(instEl.identifier);
      if (fallbackId && state.elements[fallbackId]) {
        state.identifierMap.set(instEl.identifier, fallbackId);
        break;
      }
    }
  }
}

function resolveInstanceTargets(state: DslParserState): void {
  // 0. softwareSystemInstance / containerInstance の参照先要素・deploymentGroup を解決する
  for (const rawInst of state.rawInstanceTargets) {
    const instEl = state.elements[rawInst.elementId];
    if (!instEl) continue;
    const targetId = state.resolveIdentifier(rawInst.targetRef.value);
    const targetEl = targetId ? state.elements[targetId] : undefined;
    if (!targetEl) {
      state.addWarning(
        rawInst.targetRef.line,
        rawInst.targetRef.column,
        'UNKNOWN_REFERENCE',
        `インスタンスの参照先 "${rawInst.targetRef.value}" が未定義のためスキップしました`
      );
      removeFailedInstanceElement(state, rawInst.elementId, rawInst.environment);
      continue;
    }
    if (targetEl.kind !== rawInst.expectedKind) {
      state.addWarning(
        rawInst.targetRef.line,
        rawInst.targetRef.column,
        'UNSUPPORTED_SYNTAX',
        `"${rawInst.targetRef.value}" は ${rawInst.expectedKind} ではありません（実際: ${targetEl.kind}）`
      );
      removeFailedInstanceElement(state, rawInst.elementId, rawInst.environment);
      continue;
    }

    const groupMap = state.envDeploymentGroupMaps.get(rawInst.environment);
    const rawRefs = rawInst.rawDeploymentGroupRefs.length > 0
      ? rawInst.rawDeploymentGroupRefs
      : rawInst.inheritedDeploymentGroupRefs;
    const resolvedGroups = rawRefs.length > 0
      ? rawRefs.map(r => groupMap?.get(r) || r)
      : ['Default'];

    instEl.instanceOfId = targetEl.id;
    instEl.name = targetEl.name;
    if (!instEl.description) instEl.description = targetEl.description;
    instEl.technology = targetEl.technology;
    instEl.deploymentGroups = resolvedGroups;
    const instRoleTag = instEl.kind === 'containerInstance' ? 'Container Instance' : 'Software System Instance';
    instEl.tags = mergeTags(targetEl.tags, [instRoleTag, ...rawInst.extraTags]);
    if (Object.keys(targetEl.properties).length > 0) {
      instEl.properties = { ...targetEl.properties, ...instEl.properties };
    }
  }
}

function resolveRelationshipIdentifier(
  state: DslParserState,
  relationshipMap: Map<string, StructurizrRelationship>,
  ref: string,
  scopePath: string[] = []
): StructurizrRelationship | undefined {
  if (state.identifierMode === 'hierarchical' && scopePath.length > 0) {
    for (let len = scopePath.length; len >= 1; len -= 1) {
      const candidate = `${scopePath.slice(0, len).join('.')}.${ref}`;
      const hit = relationshipMap.get(candidate);
      if (hit) return hit;
    }
  }
  return relationshipMap.get(ref);
}

function resolveRelationships(state: DslParserState): {
  relationships: StructurizrRelationship[];
  relationshipMap: Map<string, StructurizrRelationship>;
} {
  const relationships: StructurizrRelationship[] = [];
  const relationshipMap = new Map<string, StructurizrRelationship>();
  let relSeq = 0;

  for (const raw of state.rawRelationships) {
    const sourceId = raw.sourceId ?? (raw.sourceRef ? state.resolveIdentifier(raw.sourceRef, raw.scopePath, raw.environment) : undefined);
    const destId = state.resolveIdentifier(raw.destRef, raw.scopePath, raw.environment);
    if (!sourceId || !state.elements[sourceId]) {
      state.addWarning(raw.line, raw.column, 'UNKNOWN_REFERENCE', `未定義の識別子 "${raw.sourceRef || ''}" を参照しています`);
      continue;
    }
    if (!destId || !state.elements[destId]) {
      state.addWarning(raw.line, raw.column, 'UNKNOWN_REFERENCE', `未定義の識別子 "${raw.destRef}" を参照しています`);
      continue;
    }
    let relIdentifier: string | undefined;
    if (raw.idTok) {
      relIdentifier = (state.identifierMode === 'hierarchical' && raw.scopePath.length > 0)
        ? `${raw.scopePath.join('.')}.${raw.idTok.value}`
        : raw.idTok.value;
      if (state.identifierMap.has(relIdentifier) || relationshipMap.has(relIdentifier)) {
        state.addWarning(raw.idTok.line, raw.idTok.column, 'DUPLICATE_IDENTIFIER', `識別子 "${relIdentifier}" が重複しています`);
        relIdentifier = undefined;
      }
    }
    const relObj: StructurizrRelationship = {
      id: `rel-${++relSeq}`,
      identifier: relIdentifier,
      sourceId,
      destinationId: destId,
      description: raw.description,
      technology: raw.technology,
      url: raw.url,
      tags: raw.tags,
      properties: Object.keys(raw.properties).length > 0 ? raw.properties : undefined,
      implied: false,
      sourceOrder: raw.sourceOrder
    };
    relationships.push(relObj);
    if (relIdentifier) {
      relationshipMap.set(relIdentifier, relObj);
      if (raw.idTok && raw.idTok.value !== relIdentifier && !relationshipMap.has(raw.idTok.value) && !state.identifierMap.has(raw.idTok.value)) {
        relationshipMap.set(raw.idTok.value, relObj);
      }
    }
  }

  return { relationships, relationshipMap };
}

function applyToElement(el: StructurizrElement, mut: RawBulkMutation): void {
  if (mut.tags.length > 0) el.tags = mergeTags(el.tags, mut.tags);
  if (mut.description !== undefined) el.description = mut.description;
  if (mut.technology !== undefined) el.technology = mut.technology;
  if (mut.url !== undefined) el.url = mut.url;
  if (Object.keys(mut.properties).length > 0) {
    el.properties = { ...el.properties, ...mut.properties };
  }
}

function applyToRelationship(rel: StructurizrRelationship, mut: RawBulkMutation): void {
  if (mut.tags.length > 0) rel.tags = mergeTags(rel.tags, mut.tags);
  if (mut.description !== undefined) rel.description = mut.description;
  if (mut.technology !== undefined) rel.technology = mut.technology;
  if (mut.url !== undefined) rel.url = mut.url;
  if (Object.keys(mut.properties).length > 0) {
    rel.properties = { ...(rel.properties || {}), ...mut.properties };
  }
}

function applyBulkMutations(
  state: DslParserState,
  relationships: StructurizrRelationship[],
  relationshipMap: Map<string, StructurizrRelationship>
): void {
  // !elements / !element / !relationships / !relationship をモデル構築後・ビュー解決前に宣言順で適用する
  for (const mut of state.rawBulkMutations) {
    if (mut.kind === 'element') {
      const elId = state.resolveIdentifier(mut.targetExpr, mut.scopePath);
      if (!elId || !state.elements[elId]) {
        state.addWarning(mut.line, mut.column, 'UNKNOWN_REFERENCE', `!element の対象識別子 "${mut.targetExpr}" が未定義です`);
        continue;
      }
      applyToElement(state.elements[elId], mut);
      continue;
    }
    if (mut.kind === 'relationship') {
      const rel = resolveRelationshipIdentifier(state, relationshipMap, mut.targetExpr, mut.scopePath);
      if (!rel) {
        state.addWarning(mut.line, mut.column, 'UNKNOWN_REFERENCE', `!relationship の対象識別子 "${mut.targetExpr}" が未定義です`);
        continue;
      }
      applyToRelationship(rel, mut);
      continue;
    }
    if (mut.kind === 'elements') {
      const { normalized, issues } = normalizeFilterExpression(
        mut.targetExpr,
        id => state.resolveIdentifier(id, mut.scopePath),
        'element'
      );
      for (const issue of issues) {
        state.addWarning(mut.line, mut.column, issue.code, issue.message);
      }
      if (!normalized) continue;
      const parsed = parseElementExpression(normalized);
      if (!parsed) continue;
      const matchedIds = evaluateElementExpression(parsed, state.elements, relationships, () => true);
      for (const id of matchedIds) {
        const el = state.elements[id];
        if (el) applyToElement(el, mut);
      }
      continue;
    }
    if (mut.kind === 'relationships') {
      const { normalized, issues } = normalizeFilterExpression(
        mut.targetExpr,
        id => state.resolveIdentifier(id, mut.scopePath),
        'relationship'
      );
      for (const issue of issues) {
        state.addWarning(mut.line, mut.column, issue.code, issue.message);
      }
      if (!normalized) continue;
      const parsed = parseRelationshipExpression(normalized);
      if (!parsed) continue;
      const matchedIds = evaluateRelationshipExpression(parsed, state.elements, relationships);
      for (const rel of relationships) {
        if (matchedIds.has(rel.id)) applyToRelationship(rel, mut);
      }
    }
  }
}

function resolveViews(
  state: DslParserState,
  relationshipMap: Map<string, StructurizrRelationship>
): StructurizrViewSpec[] {
  const usedKeys = new Set<string>();
  const kindCounter: Record<ViewKind, number> = {
    systemLandscape: 0,
    systemContext: 0,
    container: 0,
    component: 0,
    dynamic: 0,
    deployment: 0,
    filtered: 0
  };

  const allocateViewKey = (raw: RawView): string => {
    let key = raw.key;
    if (!key) {
      kindCounter[raw.kind] += 1;
      const prefix = raw.kind.charAt(0).toUpperCase() + raw.kind.slice(1);
      key = `${prefix}-${kindCounter[raw.kind]}`;
    }
    if (usedKeys.has(key)) {
      let suffix = 2;
      while (usedKeys.has(`${key}-${suffix}`)) suffix += 1;
      key = `${key}-${suffix}`;
    }
    usedKeys.add(key);
    return key;
  };

  // 1. 通常ビュー・dynamic ビュー・deployment ビューを先に解決して baseKey 参照テーブルを構築する
  const resolvedByRaw = new Map<RawView, StructurizrViewSpec>();
  const baseKeyExact = new Map<string, string>();
  const baseKeyLower = new Map<string, string>();

  for (const raw of state.rawViews) {
    if (raw.kind === 'filtered') continue;
    let scopeElementId: string | undefined;
    if (raw.scopeRef) {
      scopeElementId = state.resolveIdentifier(raw.scopeRef.value);
      if (!scopeElementId) {
        state.addWarning(
          raw.scopeRef.line,
          raw.scopeRef.column,
          'UNKNOWN_REFERENCE',
          `ビューの対象識別子 "${raw.scopeRef.value}" が未定義のためスキップしました`
        );
        continue;
      }
    }

    let resolvedEnvironment: string | undefined;
    if (raw.kind === 'deployment') {
      if (scopeElementId && state.elements[scopeElementId]?.kind !== 'softwareSystem') {
        state.addWarning(
          raw.scopeRef?.line ?? raw.line,
          raw.scopeRef?.column ?? raw.column,
          'UNSUPPORTED_SYNTAX',
          `deployment ビューのスコープには "*" または softwareSystem を指定してください`
        );
        continue;
      }
      const envRef = raw.environmentRef;
      resolvedEnvironment = envRef
        ? (state.deploymentEnvById.get(envRef.value) ?? state.deploymentEnvNames.get(envRef.value.toLowerCase()))
        : undefined;
      if (!resolvedEnvironment) {
        state.addWarning(
          envRef?.line ?? raw.line,
          envRef?.column ?? raw.column,
          'UNKNOWN_REFERENCE',
          `deployment ビューの対象環境 "${envRef?.value || ''}" が未定義のためスキップしました`
        );
        continue;
      }
    }

    if (raw.kind === 'dynamic') {
      const scopeEl = scopeElementId ? state.elements[scopeElementId] : undefined;
      if (scopeEl && scopeEl.kind !== 'softwareSystem' && scopeEl.kind !== 'container') {
        state.addWarning(
          raw.scopeRef?.line ?? raw.line,
          raw.scopeRef?.column ?? raw.column,
          'UNSUPPORTED_SYNTAX',
          `dynamic ビューのスコープには "*"・softwareSystem・container のいずれかを指定してください（"${scopeEl.name}" は ${scopeEl.kind}）`
        );
        continue;
      }
      const viewScopePath = (state.identifierMode === 'hierarchical' && scopeEl?.identifier)
        ? scopeEl.identifier.split('.')
        : [];

      const dynamicSteps: DynamicStepSpec[] = [];
      for (const step of raw.rawDynamicSteps || []) {
        if (step.relationshipRef) {
          const targetRel = resolveRelationshipIdentifier(state, relationshipMap, step.relationshipRef.value, viewScopePath);
          if (!targetRel) {
            state.addWarning(
              step.relationshipRef.line,
              step.relationshipRef.column,
              'UNKNOWN_REFERENCE',
              `dynamic ステップの関係識別子 "${step.relationshipRef.value}" が未定義です`
            );
            continue;
          }
          dynamicSteps.push({
            order: step.order,
            sourceId: targetRel.sourceId,
            destinationId: targetRel.destinationId,
            relationshipId: targetRel.id,
            description: step.description,
            technology: step.technology,
            url: step.url,
            tags: step.tags,
            properties: Object.keys(step.properties).length > 0 ? step.properties : undefined,
            sourceOrder: step.sourceOrder
          });
          continue;
        }

        const srcId = step.sourceRef ? state.resolveIdentifier(step.sourceRef.value, viewScopePath) : undefined;
        const dstId = step.destRef ? state.resolveIdentifier(step.destRef.value, viewScopePath) : undefined;
        if (!srcId) {
          state.addWarning(
            step.sourceRef?.line ?? step.line,
            step.sourceRef?.column ?? step.column,
            'UNKNOWN_REFERENCE',
            `dynamic ステップの送信元 "${step.sourceRef?.value || ''}" が未定義です`
          );
          continue;
        }
        if (!dstId) {
          state.addWarning(
            step.destRef?.line ?? step.line,
            step.destRef?.column ?? step.column,
            'UNKNOWN_REFERENCE',
            `dynamic ステップの宛先 "${step.destRef?.value || ''}" が未定義です`
          );
          continue;
        }
        dynamicSteps.push({
          order: step.order,
          sourceId: srcId,
          destinationId: dstId,
          description: step.description,
          technology: step.technology,
          url: step.url,
          tags: step.tags,
          properties: Object.keys(step.properties).length > 0 ? step.properties : undefined,
          sourceOrder: step.sourceOrder
        });
      }

      const key = allocateViewKey(raw);
      baseKeyExact.set(key, key);
      baseKeyLower.set(key.toLowerCase(), key);

      resolvedByRaw.set(raw, {
        key,
        kind: 'dynamic',
        scopeElementId,
        title: raw.title,
        description: raw.description,
        includes: [],
        excludes: [],
        dynamicSteps,
        autoLayout: raw.autoLayout ?? { direction: 'tb' },
        isDefault: raw.isDefault
      });
      continue;
    }

    const rules: ViewFilterRule[] = [];
    const includes: string[] = [];
    const excludes: string[] = [];

    for (const rule of raw.rawRules) {
      const ref = rule.ref;
      if (ref.value === '*') {
        rules.push({ action: rule.action, expression: '*' });
        if (rule.action === 'include' && !includes.includes('*')) includes.push('*');
        if (rule.action === 'exclude' && !excludes.includes('*')) excludes.push('*');
        continue;
      }

      if (isFilterExpressionSyntax(ref.value)) {
        const { normalized, issues } = normalizeFilterExpression(
          ref.value,
          id => state.resolveIdentifier(id, [], resolvedEnvironment)
        );
        for (const issue of issues) {
          state.addWarning(ref.line, ref.column, issue.code, issue.message);
        }
        if (normalized) {
          rules.push({ action: rule.action, expression: normalized });
          if (rule.action === 'include' && !includes.includes(normalized)) includes.push(normalized);
          if (rule.action === 'exclude' && !excludes.includes(normalized)) excludes.push(normalized);
        }
        continue;
      }

      const resolved = state.resolveIdentifier(ref.value, [], resolvedEnvironment);
      if (!resolved) {
        state.addWarning(ref.line, ref.column, 'UNKNOWN_REFERENCE', `${rule.action} 対象 "${ref.value}" が未定義です`);
        continue;
      }
      rules.push({ action: rule.action, expression: resolved });
      if (rule.action === 'include' && !includes.includes(resolved)) includes.push(resolved);
      if (rule.action === 'exclude' && !excludes.includes(resolved)) excludes.push(resolved);
    }

    const hasIncludeRule = rules.some(r => r.action === 'include');
    if (!hasIncludeRule) {
      rules.unshift({ action: 'include', expression: '*' });
      if (!includes.includes('*')) includes.unshift('*');
    }

    const key = allocateViewKey(raw);
    baseKeyExact.set(key, key);
    baseKeyLower.set(key.toLowerCase(), key);

    resolvedByRaw.set(raw, {
      key,
      kind: raw.kind,
      scopeElementId,
      environment: resolvedEnvironment,
      title: raw.title,
      description: raw.description,
      includes: includes.length > 0 ? includes : ['*'],
      excludes,
      rules,
      autoLayout: raw.autoLayout ?? { direction: 'tb' },
      isDefault: raw.isDefault
    });
  }

  // 2. filtered ビューの baseKey を解決し、宣言順を維持して views を組み立てる
  const views: StructurizrViewSpec[] = [];
  for (const raw of state.rawViews) {
    if (raw.kind !== 'filtered') {
      const spec = resolvedByRaw.get(raw);
      if (spec) views.push(spec);
      continue;
    }

    const fspec = raw.filteredSpec;
    if (!fspec) continue;
    const canonicalBaseKey = baseKeyExact.get(fspec.baseKey.value)
      ?? baseKeyLower.get(fspec.baseKey.value.toLowerCase());
    if (!canonicalBaseKey) {
      state.addWarning(
        fspec.baseKey.line,
        fspec.baseKey.column,
        'UNKNOWN_REFERENCE',
        `filtered ビューのベースビュー "${fspec.baseKey.value}" が見つからないためスキップしました`
      );
      continue;
    }

    const key = allocateViewKey(raw);
    const filter: FilteredViewFilter = {
      baseKey: canonicalBaseKey,
      mode: fspec.mode,
      tags: fspec.tags
    };
    views.push({
      key,
      kind: 'filtered',
      title: raw.title,
      description: raw.description,
      includes: [],
      excludes: [],
      filter,
      isDefault: raw.isDefault
    });
  }

  if (views.length === 0) {
    views.push({
      key: 'SystemLandscape',
      kind: 'systemLandscape',
      title: state.workspaceName || 'System Landscape',
      includes: ['*'],
      excludes: [],
      rules: [{ action: 'include', expression: '*' }],
      autoLayout: { direction: 'tb' }
    });
  }

  return views;
}

export function resolvePass2(state: DslParserState): StructurizrWorkspace {
  resolveInstanceTargets(state);
  const { relationships, relationshipMap } = resolveRelationships(state);
  applyBulkMutations(state, relationships, relationshipMap);
  const views = resolveViews(state, relationshipMap);

  return {
    name: state.workspaceName,
    description: state.workspaceDescription,
    impliedRelationships: state.impliedRelationships,
    elements: state.elements,
    relationships,
    views,
    styles: {
      // 公式仕様に従い、内蔵テーマをベースとしてワークスペース styles が上書きする順で合成する
      elements: [...state.themeElementStyles, ...state.elementStyles],
      relationships: [...state.themeRelationshipStyles, ...state.relationshipStyles]
    },
    warnings: state.warnings
  };
}
