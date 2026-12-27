/* ==========================================================================
   Structurizr Deployment View Resolver（デプロイメントインスタンス関係・境界ツリー・ビュー解決）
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
  StructurizrWorkspace
} from './types';
import {
  findDrillDownViewKey,
  getEffectiveRules,
  getHiddenBaseViewKeys
} from './view-resolver-helpers';

export function buildDeploymentInstanceRelationships(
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

export function collectDeploymentAncestorChain(
  el: StructurizrElement,
  elements: Record<string, StructurizrElement>
): StructurizrElement[] {
  const chain: StructurizrElement[] = [];
  let curId = el.parentId;
  const seen = new Set<string>([el.id]);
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

export function buildDeploymentBoundariesForNodes(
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

export function isInstanceInSystemScope(
  el: StructurizrElement,
  scopeSystemId: string,
  elements: Record<string, StructurizrElement>
): boolean {
  if (!el.instanceOfId) return false;
  if (el.instanceOfId === scopeSystemId) return true;
  const target = elements[el.instanceOfId];
  return Boolean(target && target.parentId === scopeSystemId);
}

export function expandDeploymentWildcard(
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

export function resolveDeploymentView(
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
    const seen = new Set<string>([rootId]);
    const stack = [...(childrenByParent.get(rootId) || [])];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (seen.has(cur)) continue;
      seen.add(cur);
      out.push(cur);
      for (const ch of childrenByParent.get(cur) || []) {
        if (!seen.has(ch)) stack.push(ch);
      }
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
