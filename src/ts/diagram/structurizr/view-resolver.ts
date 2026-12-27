/* ==========================================================================
   Structurizr View Resolver（暗黙的関係集約・include/exclude・境界ツリー・ドリルダウン解決）
   ========================================================================== */
import {
  evaluateElementExpression,
  evaluateRelationshipExpression,
  isFilterExpressionSyntax,
  parseFilterExpression
} from './expression';
import {
  buildDeploymentBoundariesForNodes,
  resolveDeploymentView
} from './deployment-view-resolver';
import type {
  ResolvedNode,
  ResolvedView,
  StructurizrElement,
  StructurizrRelationship,
  StructurizrViewSpec,
  StructurizrWorkspace,
  ViewKind
} from './types';
import {
  buildBoundariesForNodes,
  buildImpliedRelationships,
  buildViewTitle,
  expandWildcard,
  findDrillDownViewKey,
  getEffectiveRules,
  getHiddenBaseViewKeys,
  isCouplingNeighborAllowedInView,
  isElementAllowedInView,
  isExternalInView,
  matchesAnyTag,
  mergeStepTags
} from './view-resolver-helpers';

export { buildImpliedRelationships } from './view-resolver-helpers';

export function resolveFilteredView(
  workspace: StructurizrWorkspace,
  view: StructurizrViewSpec,
  combinedRelationships: StructurizrRelationship[]
): ResolvedView {
  const filter = view.filter;
  const baseView = filter
    ? workspace.views.find(v => v.kind !== 'filtered' && v.key === filter.baseKey)
      ?? workspace.views.find(v => v.kind !== 'filtered' && v.key.toLowerCase() === filter.baseKey.toLowerCase())
    : undefined;

  if (!filter || !baseView) {
    const { title, subtitle } = buildViewTitle(view, workspace);
    return { spec: view, title, subtitle, nodes: [], boundaries: [], edges: [] };
  }

  const baseResolved = resolveStructurizrView(workspace, baseView, combinedRelationships);
  const hiddenBaseKeys = getHiddenBaseViewKeys(workspace.views);

  const keptNodes: ResolvedNode[] = baseResolved.nodes
    .filter(n => {
      const hit = matchesAnyTag(n.element.tags, filter.tags);
      return filter.mode === 'include' ? hit : !hit;
    })
    .map(n => ({
      ...n,
      boundaryId: undefined,
      drillDownViewKey: findDrillDownViewKey(n.element, view.key, workspace.views, hiddenBaseKeys, workspace.elements)
    }));

  const keptNodeIds = new Set(keptNodes.map(n => n.element.id));
  const boundaries = baseView.kind === 'deployment'
    ? buildDeploymentBoundariesForNodes(keptNodes, workspace.elements)
    : buildBoundariesForNodes(keptNodes, baseView, workspace.elements);
  const validEndpointIds = new Set<string>([
    ...keptNodeIds,
    ...boundaries.filter(b => b.kind === 'deploymentNode').map(b => b.id)
  ]);
  const keptEdges = baseResolved.edges.filter(rel => {
    if (!validEndpointIds.has(rel.sourceId) || !validEndpointIds.has(rel.destinationId)) return false;
    const hit = matchesAnyTag(rel.tags, filter.tags);
    return filter.mode === 'include' ? hit : !hit;
  });

  const mergedSpec: StructurizrViewSpec = {
    ...view,
    scopeElementId: baseView.scopeElementId,
    environment: baseView.environment,
    autoLayout: view.autoLayout ?? baseView.autoLayout
  };

  return {
    spec: mergedSpec,
    title: view.title || baseResolved.title,
    subtitle: `${baseResolved.subtitle} (Filtered)`,
    nodes: keptNodes,
    boundaries,
    edges: keptEdges
  };
}

export function resolveDynamicView(
  workspace: StructurizrWorkspace,
  view: StructurizrViewSpec,
  combinedRelationships: StructurizrRelationship[]
): ResolvedView {
  const steps = view.dynamicSteps || [];
  const participantIds = new Set<string>();
  const firstSeenOrder = new Map<string, number>();
  const edges: StructurizrRelationship[] = [];

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    const srcEl = workspace.elements[step.sourceId];
    const dstEl = workspace.elements[step.destinationId];
    if (!srcEl || !dstEl) continue;

    participantIds.add(srcEl.id);
    participantIds.add(dstEl.id);
    if (!firstSeenOrder.has(srcEl.id)) firstSeenOrder.set(srcEl.id, i * 2);
    if (!firstSeenOrder.has(dstEl.id)) firstSeenOrder.set(dstEl.id, i * 2 + 1);

    const baseRel = step.relationshipId
      ? workspace.relationships.find(r => r.id === step.relationshipId)
      : combinedRelationships.find(r => r.sourceId === step.sourceId && r.destinationId === step.destinationId);

    const mergedProps = (baseRel?.properties || step.properties)
      ? { ...(baseRel?.properties || {}), ...(step.properties || {}) }
      : undefined;

    edges.push({
      id: `dyn-${view.key}-${i + 1}`,
      sourceId: step.sourceId,
      destinationId: step.destinationId,
      description: step.description ?? baseRel?.description,
      technology: step.technology ?? baseRel?.technology,
      url: step.url ?? baseRel?.url,
      tags: mergeStepTags(baseRel?.tags, step.tags),
      properties: mergedProps,
      implied: false,
      stepOrder: step.order,
      sourceOrder: step.sourceOrder
    });
  }

  const scopeEl = view.scopeElementId ? workspace.elements[view.scopeElementId] : undefined;
  let effectiveBoundaryKind: ViewKind = 'systemLandscape';
  if (scopeEl?.kind === 'container') {
    effectiveBoundaryKind = 'component';
  } else if (scopeEl?.kind === 'softwareSystem') {
    const hasChildContainer = Array.from(participantIds).some(id => workspace.elements[id]?.parentId === scopeEl.id);
    effectiveBoundaryKind = hasChildContainer ? 'container' : 'systemContext';
  }

  const boundaryViewProxy: StructurizrViewSpec = {
    ...view,
    kind: effectiveBoundaryKind
  };

  const hiddenBaseKeys = getHiddenBaseViewKeys(workspace.views);
  // ステップの登場順を尊重して ELK の considerModelOrder にフロー順を伝える
  const nodes: ResolvedNode[] = Array.from(participantIds)
    .map(id => workspace.elements[id])
    .filter((el): el is StructurizrElement => Boolean(el))
    .sort((a, b) => (firstSeenOrder.get(a.id) ?? a.sourceOrder) - (firstSeenOrder.get(b.id) ?? b.sourceOrder))
    .map(element => ({
      element,
      external: isExternalInView(element, boundaryViewProxy),
      drillDownViewKey: findDrillDownViewKey(element, view.key, workspace.views, hiddenBaseKeys, workspace.elements)
    }));

  const boundaries = buildBoundariesForNodes(nodes, boundaryViewProxy, workspace.elements);
  const baseTitle = buildViewTitle(view, workspace);
  const title = view.title || view.description || baseTitle.title;

  return {
    spec: view,
    title,
    subtitle: baseTitle.subtitle,
    nodes,
    boundaries,
    edges
  };
}

export function resolveStructurizrView(
  workspace: StructurizrWorkspace,
  view: StructurizrViewSpec,
  allRelationships?: StructurizrRelationship[]
): ResolvedView {
  const combinedRelationships = allRelationships ?? [
    ...workspace.relationships,
    ...(workspace.impliedRelationships === false ? [] : buildImpliedRelationships(workspace.elements, workspace.relationships))
  ];

  if (view.kind === 'filtered') {
    return resolveFilteredView(workspace, view, combinedRelationships);
  }
  if (view.kind === 'dynamic') {
    return resolveDynamicView(workspace, view, combinedRelationships);
  }
  if (view.kind === 'deployment') {
    return resolveDeploymentView(workspace, view, combinedRelationships);
  }

  const includedIds = new Set<string>();
  const activeEdgeIds = new Set<string>();
  const allowedElement = (el: StructurizrElement): boolean => isElementAllowedInView(el, view, workspace.elements);
  const allowedCouplingNeighbor = (el: StructurizrElement): boolean => isCouplingNeighborAllowedInView(el, view, workspace.elements);

  const addElements = (ids: Iterable<string>): void => {
    const newlyAdded = new Set<string>();
    for (const id of ids) {
      if (workspace.elements[id] && !includedIds.has(id)) {
        includedIds.add(id);
        newlyAdded.add(id);
      }
    }
    if (newlyAdded.size === 0) return;
    for (const rel of combinedRelationships) {
      if (includedIds.has(rel.sourceId) && includedIds.has(rel.destinationId)) {
        if (newlyAdded.has(rel.sourceId) || newlyAdded.has(rel.destinationId)) {
          activeEdgeIds.add(rel.id);
        }
      }
    }
  };

  const removeElements = (ids: Iterable<string>): void => {
    let removedAny = false;
    for (const id of ids) {
      if (includedIds.delete(id)) removedAny = true;
    }
    if (!removedAny) return;
    for (const rel of combinedRelationships) {
      if (!includedIds.has(rel.sourceId) || !includedIds.has(rel.destinationId)) {
        activeEdgeIds.delete(rel.id);
      }
    }
  };

  for (const rule of getEffectiveRules(view)) {
    const raw = rule.expression;
    if (raw === '*') {
      if (rule.action === 'include') {
        addElements(expandWildcard(view, workspace.elements, combinedRelationships));
      } else {
        includedIds.clear();
        activeEdgeIds.clear();
      }
      continue;
    }

    if (!isFilterExpressionSyntax(raw)) {
      if (workspace.elements[raw]) {
        if (rule.action === 'include') addElements([raw]);
        else removeElements([raw]);
      }
      continue;
    }

    const parsed = parseFilterExpression(raw);
    if (!parsed) continue;

    if (parsed.domain === 'element') {
      const matched = evaluateElementExpression(
        parsed.expr,
        workspace.elements,
        combinedRelationships,
        allowedElement,
        allowedCouplingNeighbor
      );
      if (rule.action === 'include') addElements(matched);
      else removeElements(matched);
    } else {
      const matchedRels = evaluateRelationshipExpression(parsed.expr, workspace.elements, combinedRelationships);
      if (rule.action === 'include') {
        for (const rel of combinedRelationships) {
          if (matchedRels.has(rel.id) && includedIds.has(rel.sourceId) && includedIds.has(rel.destinationId)) {
            activeEdgeIds.add(rel.id);
          }
        }
      } else {
        for (const relId of matchedRels) {
          activeEdgeIds.delete(relId);
        }
      }
    }
  }

  const hiddenBaseKeys = getHiddenBaseViewKeys(workspace.views);
  const nodes: ResolvedNode[] = Array.from(includedIds)
    .map(id => workspace.elements[id])
    .filter((el): el is StructurizrElement => Boolean(el))
    .sort((a, b) => a.sourceOrder - b.sourceOrder)
    .map(element => ({
      element,
      external: isExternalInView(element, view),
      drillDownViewKey: findDrillDownViewKey(element, view.key, workspace.views, hiddenBaseKeys, workspace.elements)
    }));

  const boundaries = buildBoundariesForNodes(nodes, view, workspace.elements);

  const edges = combinedRelationships
    .filter(rel => activeEdgeIds.has(rel.id) && includedIds.has(rel.sourceId) && includedIds.has(rel.destinationId))
    .sort((a, b) => a.sourceOrder - b.sourceOrder);

  const { title, subtitle } = buildViewTitle(view, workspace);

  return {
    spec: view,
    title,
    subtitle,
    nodes,
    boundaries,
    edges
  };
}

export function resolveAllStructurizrViews(workspace: StructurizrWorkspace): ResolvedView[] {
  const allRelationships = [
    ...workspace.relationships,
    ...(workspace.impliedRelationships === false ? [] : buildImpliedRelationships(workspace.elements, workspace.relationships))
  ];
  // 公式 Structurizr 仕様に従い、filtered ビューの baseKey として参照されたベースビューは表示一覧から除外する
  const hiddenBaseKeys = getHiddenBaseViewKeys(workspace.views);
  return workspace.views
    .filter(view => !hiddenBaseKeys.has(view.key))
    .map(view => resolveStructurizrView(workspace, view, allRelationships));
}
