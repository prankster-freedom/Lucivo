/* ==========================================================================
   Structurizr View Resolver（暗黙的関係集約・include/exclude・境界ツリー・ドリルダウン解決）
   ========================================================================== */
import {
  evaluateElementExpression,
  evaluateRelationshipExpression,
  isFilterExpressionSyntax,
  parseFilterExpression
} from './expression';
import type {
  ResolvedBoundary,
  ResolvedNode,
  ResolvedView,
  StructurizrElement,
  StructurizrRelationship,
  StructurizrViewSpec,
  StructurizrWorkspace,
  ViewFilterRule,
  ViewKind
} from './types';

const VIEW_KIND_LABELS: Record<ViewKind, string> = {
  systemLandscape: 'System Landscape',
  systemContext: 'System Context',
  container: 'Container',
  component: 'Component',
  dynamic: 'Dynamic',
  deployment: 'Deployment',
  filtered: 'Filtered'
};

function buildAncestorsMap(elements: Record<string, StructurizrElement>): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const id of Object.keys(elements)) {
    const chain: string[] = [];
    let cur: string | undefined = id;
    const seen = new Set<string>();
    while (cur && elements[cur] && !seen.has(cur)) {
      seen.add(cur);
      chain.push(cur);
      cur = elements[cur].parentId;
    }
    map.set(id, chain);
  }
  return map;
}

/**
 * 下位要素間の明示的関係から、上位ビューの関係（Implied Relationships）を自動集約する。
 */
export function buildImpliedRelationships(
  elements: Record<string, StructurizrElement>,
  explicitRelationships: StructurizrRelationship[]
): StructurizrRelationship[] {
  const ancestorsMap = buildAncestorsMap(elements);
  const explicitPairs = new Set<string>();
  for (const rel of explicitRelationships) {
    explicitPairs.add(`${rel.sourceId}\0${rel.destinationId}`);
  }

  interface Bucket {
    sourceId: string;
    destinationId: string;
    descriptions: string[];
    technologies: string[];
    firstOrder: number;
  }
  const buckets = new Map<string, Bucket>();

  for (const rel of explicitRelationships) {
    if (elements[rel.sourceId]?.environment || elements[rel.destinationId]?.environment) continue;
    const srcAnc = ancestorsMap.get(rel.sourceId) || [rel.sourceId];
    const dstAnc = ancestorsMap.get(rel.destinationId) || [rel.destinationId];
    const srcSet = new Set(srcAnc);
    const dstSet = new Set(dstAnc);

    for (const a of srcAnc) {
      for (const b of dstAnc) {
        if (a === b) continue;
        // 親子・先祖子孫間の関係は除外する
        if (srcSet.has(b) || dstSet.has(a)) continue;
        const pairKey = `${a}\0${b}`;
        if (explicitPairs.has(pairKey)) continue;

        let bucket = buckets.get(pairKey);
        if (!bucket) {
          bucket = {
            sourceId: a,
            destinationId: b,
            descriptions: [],
            technologies: [],
            firstOrder: rel.sourceOrder
          };
          buckets.set(pairKey, bucket);
        }
        if (rel.description && !bucket.descriptions.includes(rel.description)) {
          bucket.descriptions.push(rel.description);
        }
        if (rel.technology && !bucket.technologies.includes(rel.technology)) {
          bucket.technologies.push(rel.technology);
        }
      }
    }
  }

  const implied: StructurizrRelationship[] = [];
  let seq = 0;
  for (const bucket of buckets.values()) {
    let description: string | undefined;
    if (bucket.descriptions.length === 1) {
      description = bucket.descriptions[0];
    } else if (bucket.descriptions.length === 2) {
      description = `${bucket.descriptions[0]} / ${bucket.descriptions[1]}`;
    } else if (bucket.descriptions.length > 2) {
      description = `${bucket.descriptions[0]} (+${bucket.descriptions.length - 1})`;
    }
    const technology = bucket.technologies.length === 1 ? bucket.technologies[0] : undefined;
    implied.push({
      id: `imp-${++seq}`,
      sourceId: bucket.sourceId,
      destinationId: bucket.destinationId,
      description,
      technology,
      tags: ['Relationship', 'Implied'],
      implied: true,
      sourceOrder: bucket.firstOrder
    });
  }
  return implied;
}

function findDirectNeighbors(
  seedIds: Set<string>,
  allowedNeighbor: (el: StructurizrElement) => boolean,
  elements: Record<string, StructurizrElement>,
  relationships: StructurizrRelationship[]
): Set<string> {
  const neighbors = new Set<string>();
  for (const rel of relationships) {
    if (seedIds.has(rel.sourceId) && !seedIds.has(rel.destinationId)) {
      const dst = elements[rel.destinationId];
      if (dst && allowedNeighbor(dst)) neighbors.add(dst.id);
    } else if (seedIds.has(rel.destinationId) && !seedIds.has(rel.sourceId)) {
      const src = elements[rel.sourceId];
      if (src && allowedNeighbor(src)) neighbors.add(src.id);
    }
  }
  return neighbors;
}

function expandWildcard(
  view: StructurizrViewSpec,
  elements: Record<string, StructurizrElement>,
  relationships: StructurizrRelationship[]
): Set<string> {
  const all = Object.values(elements);
  if (view.kind === 'systemLandscape') {
    return new Set(all.filter(e => e.kind === 'person' || e.kind === 'softwareSystem').map(e => e.id));
  }

  if (view.kind === 'systemContext') {
    const scopeId = view.scopeElementId;
    if (!scopeId || !elements[scopeId]) return new Set();
    const seeds = new Set([scopeId]);
    const neighbors = findDirectNeighbors(
      seeds,
      el => el.kind === 'person' || el.kind === 'softwareSystem',
      elements,
      relationships
    );
    return new Set([...seeds, ...neighbors]);
  }

  if (view.kind === 'container') {
    const scopeId = view.scopeElementId;
    if (!scopeId || !elements[scopeId]) return new Set();
    const containers = all.filter(e => e.kind === 'container' && e.parentId === scopeId);
    const seeds = new Set(containers.map(e => e.id));
    const neighbors = findDirectNeighbors(
      seeds,
      el => el.kind === 'person' || (el.kind === 'softwareSystem' && el.id !== scopeId),
      elements,
      relationships
    );
    return new Set([...seeds, ...neighbors]);
  }

  // component view
  const scopeId = view.scopeElementId;
  const scopeContainer = scopeId ? elements[scopeId] : undefined;
  if (!scopeId || !scopeContainer) return new Set();
  const components = all.filter(e => e.kind === 'component' && e.parentId === scopeId);
  const seeds = new Set(components.map(e => e.id));
  const systemId = scopeContainer.parentId;
  const neighbors = findDirectNeighbors(
    seeds,
    el => (
      el.kind === 'person'
      || (el.kind === 'softwareSystem' && el.id !== systemId)
      || (el.kind === 'container' && el.id !== scopeId && el.parentId === systemId)
    ),
    elements,
    relationships
  );
  return new Set([...seeds, ...neighbors]);
}

function isExternalInView(el: StructurizrElement, view: StructurizrViewSpec): boolean {
  if (view.kind === 'systemLandscape') return false;
  if (view.kind === 'systemContext') return el.id !== view.scopeElementId;
  return el.parentId !== view.scopeElementId;
}

function isElementAllowedInView(
  el: StructurizrElement,
  view: StructurizrViewSpec,
  elements: Record<string, StructurizrElement>
): boolean {
  if (view.kind === 'systemLandscape' || view.kind === 'systemContext') {
    return el.kind === 'person' || el.kind === 'softwareSystem';
  }
  if (view.kind === 'container') {
    if (el.kind === 'person' || el.kind === 'container') return true;
    return el.kind === 'softwareSystem' && el.id !== view.scopeElementId;
  }
  if (view.kind === 'component') {
    if (el.kind === 'person' || el.kind === 'component') return true;
    const scopeContainer = view.scopeElementId ? elements[view.scopeElementId] : undefined;
    const systemId = scopeContainer?.parentId;
    if (el.kind === 'softwareSystem') return el.id !== systemId;
    if (el.kind === 'container') return el.id !== view.scopeElementId;
  }
  return false;
}

function isCouplingNeighborAllowedInView(
  el: StructurizrElement,
  view: StructurizrViewSpec,
  elements: Record<string, StructurizrElement>
): boolean {
  if (view.kind === 'systemLandscape' || view.kind === 'systemContext') {
    return el.kind === 'person' || el.kind === 'softwareSystem';
  }
  if (view.kind === 'container') {
    if (el.kind === 'person') return true;
    if (el.kind === 'softwareSystem') return el.id !== view.scopeElementId;
    return el.kind === 'container' && el.parentId === view.scopeElementId;
  }
  if (view.kind === 'component') {
    if (el.kind === 'person') return true;
    const scopeContainer = view.scopeElementId ? elements[view.scopeElementId] : undefined;
    const systemId = scopeContainer?.parentId;
    if (el.kind === 'softwareSystem') return el.id !== systemId;
    if (el.kind === 'container') return el.parentId === systemId && el.id !== view.scopeElementId;
    return el.kind === 'component' && el.parentId === view.scopeElementId;
  }
  return false;
}

function getHiddenBaseViewKeys(views: StructurizrViewSpec[]): Set<string> {
  const hidden = new Set<string>();
  for (const v of views) {
    if (v.kind === 'filtered' && v.filter?.baseKey) {
      hidden.add(v.filter.baseKey);
    }
  }
  return hidden;
}

function findDrillDownViewKey(
  el: StructurizrElement,
  currentViewKey: string,
  views: StructurizrViewSpec[],
  hiddenBaseKeys: Set<string>,
  elements?: Record<string, StructurizrElement>
): string | undefined {
  const resolveVisibleTarget = (base: StructurizrViewSpec | undefined): string | undefined => {
    if (!base) return undefined;
    if (!hiddenBaseKeys.has(base.key)) return base.key;
    const filtered = views.find(v => v.kind === 'filtered' && v.filter?.baseKey === base.key && v.key !== currentViewKey);
    return filtered?.key;
  };

  const targetStaticEl = (el.instanceOfId && elements?.[el.instanceOfId]) ? elements[el.instanceOfId] : el;

  if (targetStaticEl.kind === 'softwareSystem') {
    const target = views.find(v => v.kind === 'container' && v.scopeElementId === targetStaticEl.id && v.key !== currentViewKey);
    return resolveVisibleTarget(target);
  }
  if (targetStaticEl.kind === 'container') {
    const target = views.find(v => v.kind === 'component' && v.scopeElementId === targetStaticEl.id && v.key !== currentViewKey);
    return resolveVisibleTarget(target);
  }
  return undefined;
}

function buildBoundariesForNodes(
  nodes: ResolvedNode[],
  view: StructurizrViewSpec,
  elements: Record<string, StructurizrElement>
): ResolvedBoundary[] {
  const boundaryMap = new Map<string, ResolvedBoundary>();
  let scopeBoundaryId: string | undefined;

  const hasInScopeNode = nodes.some(n => !n.external);
  if ((view.kind === 'container' || view.kind === 'component') && view.scopeElementId && hasInScopeNode) {
    const scopeEl = elements[view.scopeElementId];
    if (scopeEl) {
      scopeBoundaryId = `boundary:scope:${scopeEl.id}`;
      const sublabel = scopeEl.kind === 'softwareSystem'
        ? '[Software System]'
        : scopeEl.technology ? `[Container: ${scopeEl.technology}]` : '[Container]';
      boundaryMap.set(scopeBoundaryId, {
        id: scopeBoundaryId,
        label: scopeEl.name,
        sublabel,
        kind: 'scope',
        sourceOrder: scopeEl.sourceOrder
      });
    }
  }

  for (const node of nodes) {
    let parentBoundaryId: string | undefined = (!node.external && scopeBoundaryId) ? scopeBoundaryId : undefined;
    const prefix = parentBoundaryId || 'root';

    for (let depth = 0; depth < node.element.groupPath.length; depth++) {
      const segment = node.element.groupPath[depth];
      const pathKey = node.element.groupPath.slice(0, depth + 1).join('/');
      const groupId = `boundary:group:${prefix}:${pathKey}`;
      if (!boundaryMap.has(groupId)) {
        boundaryMap.set(groupId, {
          id: groupId,
          label: segment,
          kind: 'group',
          parentBoundaryId,
          sourceOrder: node.element.sourceOrder
        });
      }
      parentBoundaryId = groupId;
    }

    node.boundaryId = parentBoundaryId;
  }

  return Array.from(boundaryMap.values()).sort((a, b) => a.sourceOrder - b.sourceOrder);
}

function buildViewTitle(view: StructurizrViewSpec, workspace: StructurizrWorkspace): { title: string; subtitle: string } {
  const kindLabel = VIEW_KIND_LABELS[view.kind];
  if (view.title) {
    return { title: view.title, subtitle: kindLabel };
  }
  if (view.scopeElementId && workspace.elements[view.scopeElementId]) {
    const scopeName = workspace.elements[view.scopeElementId].name;
    return { title: `${scopeName} - ${kindLabel}`, subtitle: kindLabel };
  }
  return {
    title: workspace.name ? `${workspace.name} - ${kindLabel}` : kindLabel,
    subtitle: kindLabel
  };
}

function getEffectiveRules(view: StructurizrViewSpec): ViewFilterRule[] {
  if (view.rules && view.rules.length > 0) return view.rules;
  const rules: ViewFilterRule[] = [];
  for (const inc of view.includes) rules.push({ action: 'include', expression: inc });
  for (const exc of view.excludes) rules.push({ action: 'exclude', expression: exc });
  return rules;
}

function matchesAnyTag(itemTags: string[], filterTags: string[]): boolean {
  return filterTags.some(t => itemTags.includes(t));
}

function resolveFilteredView(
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
      drillDownViewKey: findDrillDownViewKey(n.element, view.key, workspace.views, hiddenBaseKeys)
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

function mergeStepTags(baseTags: string[] | undefined, extraTags: string[]): string[] {
  const out = baseTags && baseTags.length > 0
    ? baseTags.filter(t => t !== 'Implied')
    : ['Relationship'];
  if (!out.includes('Relationship')) out.unshift('Relationship');
  for (const tag of extraTags) {
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out;
}

function resolveDynamicView(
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
      drillDownViewKey: findDrillDownViewKey(element, view.key, workspace.views, hiddenBaseKeys)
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

function buildDeploymentInstanceRelationships(
  elements: Record<string, StructurizrElement>,
  staticAndImpliedRelationships: StructurizrRelationship[],
  explicitRelationships: StructurizrRelationship[]
): StructurizrRelationship[] {
  const instancesByEnv = new Map<string, StructurizrElement[]>();
  for (const el of Object.values(elements)) {
    if ((el.kind === 'containerInstance' || el.kind === 'softwareSystemInstance') && el.environment && el.instanceOfId) {
      let list = instancesByEnv.get(el.environment);
      if (!list) {
        list = [];
        instancesByEnv.set(el.environment, list);
      }
      list.push(el);
    }
  }
  if (instancesByEnv.size === 0) return [];

  const explicitPairs = new Set<string>();
  for (const rel of explicitRelationships) {
    if (elements[rel.sourceId]?.environment || elements[rel.destinationId]?.environment) {
      explicitPairs.add(`${rel.sourceId}\0${rel.destinationId}`);
    }
  }

  const staticRelsByPair = new Map<string, StructurizrRelationship[]>();
  for (const rel of staticAndImpliedRelationships) {
    if (elements[rel.sourceId]?.environment || elements[rel.destinationId]?.environment) continue;
    const key = `${rel.sourceId}\0${rel.destinationId}`;
    let arr = staticRelsByPair.get(key);
    if (!arr) {
      arr = [];
      staticRelsByPair.set(key, arr);
    }
    arr.push(rel);
  }

  const out: StructurizrRelationship[] = [];
  let seq = 0;

  for (const instList of instancesByEnv.values()) {
    for (let i = 0; i < instList.length; i += 1) {
      for (let j = 0; j < instList.length; j += 1) {
        if (i === j) continue;
        const srcInst = instList[i];
        const dstInst = instList[j];
        const instPairKey = `${srcInst.id}\0${dstInst.id}`;
        if (explicitPairs.has(instPairKey)) continue;

        const srcGroups = srcInst.deploymentGroups && srcInst.deploymentGroups.length > 0
          ? srcInst.deploymentGroups
          : ['Default'];
        const dstGroups = dstInst.deploymentGroups && dstInst.deploymentGroups.length > 0
          ? dstInst.deploymentGroups
          : ['Default'];
        if (!srcGroups.some(g => dstGroups.includes(g))) continue;

        const matchingStatic = staticRelsByPair.get(`${srcInst.instanceOfId}\0${dstInst.instanceOfId}`);
        if (!matchingStatic) continue;

        for (const baseRel of matchingStatic) {
          const cleanTags = baseRel.tags.filter(t => t !== 'Implied');
          if (!cleanTags.includes('Relationship')) cleanTags.unshift('Relationship');
          out.push({
            id: `dep-rel-${++seq}`,
            sourceId: srcInst.id,
            destinationId: dstInst.id,
            description: baseRel.description,
            technology: baseRel.technology,
            tags: cleanTags,
            properties: baseRel.properties ? { ...baseRel.properties } : undefined,
            implied: false,
            sourceOrder: baseRel.sourceOrder
          });
        }
      }
    }
  }

  return out;
}

function collectDeploymentAncestorChain(
  el: StructurizrElement,
  elements: Record<string, StructurizrElement>
): StructurizrElement[] {
  const chain: StructurizrElement[] = [];
  let curId = el.parentId;
  const seen = new Set<string>();
  while (curId && elements[curId] && !seen.has(curId)) {
    seen.add(curId);
    const parent = elements[curId];
    if (parent.kind === 'deploymentNode') {
      chain.unshift(parent);
    }
    curId = parent.parentId;
  }
  return chain;
}

function buildDeploymentBoundariesForNodes(
  nodes: ResolvedNode[],
  elements: Record<string, StructurizrElement>,
  extraCompoundNodes: StructurizrElement[] = []
): ResolvedBoundary[] {
  const boundaryMap = new Map<string, ResolvedBoundary>();

  const ensureDeploymentBoundaryChain = (dnChain: StructurizrElement[]): string | undefined => {
    let parentBoundaryId: string | undefined;
    for (const dn of dnChain) {
      for (let gIdx = 0; gIdx < dn.groupPath.length; gIdx += 1) {
        const segment = dn.groupPath[gIdx];
        const pathKey = dn.groupPath.slice(0, gIdx + 1).join('/');
        const groupId = `boundary:group:${parentBoundaryId || 'root'}:${pathKey}`;
        if (!boundaryMap.has(groupId)) {
          boundaryMap.set(groupId, {
            id: groupId,
            label: segment,
            kind: 'group',
            parentBoundaryId,
            sourceOrder: dn.sourceOrder
          });
        }
        parentBoundaryId = groupId;
      }

      if (!boundaryMap.has(dn.id)) {
        boundaryMap.set(dn.id, {
          id: dn.id,
          label: dn.name,
          sublabel: dn.technology ? `[Deployment Node: ${dn.technology}]` : '[Deployment Node]',
          kind: 'deploymentNode',
          element: dn,
          instances: dn.instances,
          parentBoundaryId,
          sourceOrder: dn.sourceOrder
        });
      }
      parentBoundaryId = dn.id;
    }
    return parentBoundaryId;
  };

  for (const extraDn of extraCompoundNodes) {
    const chain = [...collectDeploymentAncestorChain(extraDn, elements), extraDn];
    ensureDeploymentBoundaryChain(chain);
  }

  for (const node of nodes) {
    const dnChain = collectDeploymentAncestorChain(node.element, elements);
    let parentBoundaryId = ensureDeploymentBoundaryChain(dnChain);

    for (let gIdx = 0; gIdx < node.element.groupPath.length; gIdx += 1) {
      const segment = node.element.groupPath[gIdx];
      const pathKey = node.element.groupPath.slice(0, gIdx + 1).join('/');
      const groupId = `boundary:group:${parentBoundaryId || 'root'}:${pathKey}`;
      if (!boundaryMap.has(groupId)) {
        boundaryMap.set(groupId, {
          id: groupId,
          label: segment,
          kind: 'group',
          parentBoundaryId,
          sourceOrder: node.element.sourceOrder
        });
      }
      parentBoundaryId = groupId;
    }

    node.boundaryId = parentBoundaryId;
  }

  return Array.from(boundaryMap.values()).sort((a, b) => a.sourceOrder - b.sourceOrder);
}

function isInstanceInSystemScope(
  el: StructurizrElement,
  scopeSystemId: string,
  elements: Record<string, StructurizrElement>
): boolean {
  if (!el.instanceOfId) return false;
  if (el.instanceOfId === scopeSystemId) return true;
  const target = elements[el.instanceOfId];
  return Boolean(target && target.parentId === scopeSystemId);
}

function expandDeploymentWildcard(
  view: StructurizrViewSpec,
  envElements: StructurizrElement[],
  elements: Record<string, StructurizrElement>,
  relationships: StructurizrRelationship[]
): Set<string> {
  if (!view.scopeElementId) {
    return new Set(envElements.map(e => e.id));
  }

  const scopeId = view.scopeElementId;
  const seeds = new Set<string>(
    envElements
      .filter(el => isInstanceInSystemScope(el, scopeId, elements))
      .map(el => el.id)
  );
  const envSet = new Set(envElements.map(e => e.id));
  const neighbors = new Set<string>();
  for (const rel of relationships) {
    if (seeds.has(rel.sourceId) && envSet.has(rel.destinationId)) neighbors.add(rel.destinationId);
    if (seeds.has(rel.destinationId) && envSet.has(rel.sourceId)) neighbors.add(rel.sourceId);
  }

  const combined = new Set<string>([...seeds, ...neighbors]);
  for (const id of Array.from(combined)) {
    const el = elements[id];
    if (!el) continue;
    for (const anc of collectDeploymentAncestorChain(el, elements)) {
      combined.add(anc.id);
    }
  }
  return combined;
}

function resolveDeploymentView(
  workspace: StructurizrWorkspace,
  view: StructurizrViewSpec,
  combinedRelationships: StructurizrRelationship[]
): ResolvedView {
  const env = view.environment || 'Default';
  const envElements = Object.values(workspace.elements).filter(el => el.environment === env);
  const envElementMap: Record<string, StructurizrElement> = {};
  for (const el of envElements) envElementMap[el.id] = el;

  const deploymentInstanceRels = buildDeploymentInstanceRelationships(
    workspace.elements,
    combinedRelationships,
    workspace.relationships
  );
  const envExplicitRels = workspace.relationships.filter(
    r => envElementMap[r.sourceId] && envElementMap[r.destinationId]
  );
  const envRelationships = [...envExplicitRels, ...deploymentInstanceRels.filter(
    r => envElementMap[r.sourceId] && envElementMap[r.destinationId]
  )];

  // 親 deploymentNode -> 子孫 ID マップ（exclude <deploymentNode> 時に配下も除外するため）
  const childrenByParent = new Map<string, string[]>();
  for (const el of envElements) {
    if (el.parentId && envElementMap[el.parentId]) {
      let arr = childrenByParent.get(el.parentId);
      if (!arr) {
        arr = [];
        childrenByParent.set(el.parentId, arr);
      }
      arr.push(el.id);
    }
  }
  const collectDescendants = (rootId: string): string[] => {
    const out: string[] = [];
    const stack = [...(childrenByParent.get(rootId) || [])];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      out.push(cur);
      for (const ch of childrenByParent.get(cur) || []) stack.push(ch);
    }
    return out;
  };

  const includedIds = new Set<string>();
  const explicitlyExcludedIds = new Set<string>();
  const activeEdgeIds = new Set<string>();
  const allowInEnv = (el: StructurizrElement): boolean => el.environment === env;

  const addElements = (ids: Iterable<string>): void => {
    const newlyAdded = new Set<string>();
    for (const id of ids) {
      if (!envElementMap[id]) continue;
      explicitlyExcludedIds.delete(id);
      if (!includedIds.has(id)) {
        includedIds.add(id);
        newlyAdded.add(id);
      }
      // 子要素が include された場合、明示除外されていない親 deploymentNode チェーンも補完する
      for (const anc of collectDeploymentAncestorChain(envElementMap[id], workspace.elements)) {
        if (!explicitlyExcludedIds.has(anc.id) && !includedIds.has(anc.id)) {
          includedIds.add(anc.id);
          newlyAdded.add(anc.id);
        }
      }
    }
    if (newlyAdded.size === 0) return;
    for (const rel of envRelationships) {
      if (includedIds.has(rel.sourceId) && includedIds.has(rel.destinationId)) {
        if (newlyAdded.has(rel.sourceId) || newlyAdded.has(rel.destinationId)) {
          activeEdgeIds.add(rel.id);
        }
      }
    }
  };

  const removeElements = (ids: Iterable<string>): void => {
    const toRemove = new Set<string>();
    for (const id of ids) {
      toRemove.add(id);
      explicitlyExcludedIds.add(id);
      for (const descId of collectDescendants(id)) {
        toRemove.add(descId);
        explicitlyExcludedIds.add(descId);
      }
    }
    let removedAny = false;
    for (const id of toRemove) {
      if (includedIds.delete(id)) removedAny = true;
    }
    if (!removedAny) return;
    for (const rel of envRelationships) {
      if (!includedIds.has(rel.sourceId) || !includedIds.has(rel.destinationId)) {
        activeEdgeIds.delete(rel.id);
      }
    }
  };

  for (const rule of getEffectiveRules(view)) {
    const raw = rule.expression;
    if (raw === '*') {
      if (rule.action === 'include') {
        addElements(expandDeploymentWildcard(view, envElements, workspace.elements, envRelationships));
      } else {
        includedIds.clear();
        activeEdgeIds.clear();
      }
      continue;
    }

    if (!isFilterExpressionSyntax(raw)) {
      if (envElementMap[raw]) {
        if (rule.action === 'include') {
          // deploymentNode 単体が明示 include された場合は配下の子孫も含める
          const targetEl = envElementMap[raw];
          const withChildren = targetEl.kind === 'deploymentNode'
            ? [raw, ...collectDescendants(raw)]
            : [raw];
          addElements(withChildren);
        } else {
          removeElements([raw]);
        }
      }
      continue;
    }

    const parsed = parseFilterExpression(raw);
    if (!parsed) continue;

    if (parsed.domain === 'element') {
      const matched = evaluateElementExpression(
        parsed.expr,
        envElementMap,
        envRelationships,
        allowInEnv,
        allowInEnv
      );
      if (rule.action === 'include') addElements(matched);
      else removeElements(matched);
    } else {
      const matchedRels = evaluateRelationshipExpression(parsed.expr, envElementMap, envRelationships);
      if (rule.action === 'include') {
        for (const rel of envRelationships) {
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

  // 他の included 要素の親になっている deploymentNode は複合境界（ResolvedBoundary）とし、子を持たない葉のみ ResolvedNode とする
  const compoundDeploymentNodeIds = new Set<string>();
  for (const id of includedIds) {
    const el = envElementMap[id];
    if (!el) continue;
    for (const anc of collectDeploymentAncestorChain(el, workspace.elements)) {
      if (includedIds.has(anc.id)) {
        compoundDeploymentNodeIds.add(anc.id);
      }
    }
  }

  const hiddenBaseKeys = getHiddenBaseViewKeys(workspace.views);
  const nodes: ResolvedNode[] = Array.from(includedIds)
    .filter(id => !compoundDeploymentNodeIds.has(id))
    .map(id => envElementMap[id])
    .filter((el): el is StructurizrElement => Boolean(el))
    .sort((a, b) => a.sourceOrder - b.sourceOrder)
    .map(element => {
      const isExternal = Boolean(
        view.scopeElementId
        && (element.kind === 'softwareSystemInstance' || element.kind === 'containerInstance')
        && !isInstanceInSystemScope(element, view.scopeElementId, workspace.elements)
      );
      return {
        element,
        external: isExternal,
        drillDownViewKey: findDrillDownViewKey(element, view.key, workspace.views, hiddenBaseKeys, workspace.elements)
      };
    });

  const compoundDnElements = Array.from(compoundDeploymentNodeIds)
    .map(id => envElementMap[id])
    .filter((el): el is StructurizrElement => Boolean(el));
  const boundaries = buildDeploymentBoundariesForNodes(nodes, workspace.elements, compoundDnElements);

  const validEndpointIds = new Set<string>([
    ...nodes.map(n => n.element.id),
    ...boundaries.filter(b => b.kind === 'deploymentNode').map(b => b.id)
  ]);

  const edges = envRelationships
    .filter(rel => activeEdgeIds.has(rel.id) && validEndpointIds.has(rel.sourceId) && validEndpointIds.has(rel.destinationId))
    .sort((a, b) => a.sourceOrder - b.sourceOrder);

  const subtitle = `Deployment (${env})`;
  let title: string;
  if (view.title) {
    title = view.title;
  } else if (view.description) {
    title = view.description;
  } else if (view.scopeElementId && workspace.elements[view.scopeElementId]) {
    title = `${workspace.elements[view.scopeElementId].name} - Deployment (${env})`;
  } else {
    title = workspace.name ? `${workspace.name} - Deployment (${env})` : subtitle;
  }

  return {
    spec: view,
    title,
    subtitle,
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
      drillDownViewKey: findDrillDownViewKey(element, view.key, workspace.views, hiddenBaseKeys)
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
