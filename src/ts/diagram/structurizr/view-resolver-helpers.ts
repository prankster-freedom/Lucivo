/* ==========================================================================
   Structurizr View Resolver 共通ヘルパー（暗黙的関係集約・ワイルドカード展開・境界ツリー・ドリルダウン解決）
   ========================================================================== */
import type {
  ResolvedBoundary,
  ResolvedNode,
  StructurizrElement,
  StructurizrRelationship,
  StructurizrViewSpec,
  StructurizrWorkspace,
  ViewFilterRule,
  ViewKind
} from './types';

export const VIEW_KIND_LABELS: Record<ViewKind, string> = {
  systemLandscape: 'System Landscape',
  systemContext: 'System Context',
  container: 'Container',
  component: 'Component',
  dynamic: 'Dynamic',
  deployment: 'Deployment',
  filtered: 'Filtered'
};

export function buildAncestorsMap(elements: Record<string, StructurizrElement>): Map<string, string[]> {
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

export function findDirectNeighbors(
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

export function expandWildcard(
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

export function isExternalInView(el: StructurizrElement, view: StructurizrViewSpec): boolean {
  if (view.kind === 'systemLandscape') return false;
  if (view.kind === 'systemContext') return el.id !== view.scopeElementId;
  return el.parentId !== view.scopeElementId;
}

export function isElementAllowedInView(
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

export function isCouplingNeighborAllowedInView(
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

export function getHiddenBaseViewKeys(views: StructurizrViewSpec[]): Set<string> {
  const hidden = new Set<string>();
  for (const v of views) {
    if (v.kind === 'filtered' && v.filter?.baseKey) {
      hidden.add(v.filter.baseKey);
    }
  }
  return hidden;
}

export function findDrillDownViewKey(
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

export function buildBoundariesForNodes(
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

export function buildViewTitle(view: StructurizrViewSpec, workspace: StructurizrWorkspace): { title: string; subtitle: string } {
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

export function getEffectiveRules(view: StructurizrViewSpec): ViewFilterRule[] {
  if (view.rules && view.rules.length > 0) return view.rules;
  const rules: ViewFilterRule[] = [];
  for (const inc of view.includes) rules.push({ action: 'include', expression: inc });
  for (const exc of view.excludes) rules.push({ action: 'exclude', expression: exc });
  return rules;
}

export function matchesAnyTag(itemTags: string[], filterTags: string[]): boolean {
  return filterTags.some(t => itemTags.includes(t));
}

export function mergeStepTags(baseTags: string[] | undefined, extraTags: string[]): string[] {
  const out = baseTags && baseTags.length > 0
    ? baseTags.filter(t => t !== 'Implied')
    : ['Relationship'];
  if (!out.includes('Relationship')) out.unshift('Relationship');
  for (const tag of extraTags) {
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out;
}
