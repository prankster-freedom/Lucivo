/* ==========================================================================
   Structurizr workspace.json 手動座標ローダー（ARC-STRUCTURIZR-001, DD-STRUCTURIZR-022）
   ・公式 workspace.json の model / views から DSL 内部 IR 要素・関係へマッピング
   ・公式標準座標系（450×300 グリッド）と Lucivo SVG 座標系の比率（0.5）変換
   ・要素欠落・版ずれビューの安全な autoLayout フォールバック
   ========================================================================== */
import type {
  ElementKind,
  Point,
  ResolvedView,
  StructurizrElement,
  StructurizrRelationship,
  StructurizrWorkspace,
  ViewLayout
} from './types';
import {
  assembleManualViewLayout,
  measureViewLeafRects,
  type ManualEdgeInput
} from './layout/manual-geometry';

/** 公式 Structurizr 既定要素幅（450px）と Lucivo 既定ノード幅（約 225px）の座標比率 */
export const STRUCTURIZR_JSON_COORD_SCALE = 0.5;

interface JsonRelationshipRecord {
  id: string;
  sourceJsonId: string;
  destJsonId: string;
  description: string;
  technology: string;
  dslIdentifier?: string;
}

interface JsonElementView {
  id?: string;
  x?: number;
  y?: number;
}

interface JsonRelationshipView {
  id?: string;
  order?: string;
  position?: number;
  vertices?: Array<{ x?: number; y?: number }>;
}

interface JsonViewEntry {
  key?: string;
  baseViewKey?: string;
  dimensions?: { width?: number; height?: number };
  elements?: JsonElementView[];
  relationships?: JsonRelationshipView[];
}

function buildDslStructuralKey(
  el: StructurizrElement,
  elements: Record<string, StructurizrElement>,
  instanceOrdinal: number
): string {
  const ancestors: string[] = [];
  let curr = el.parentId ? elements[el.parentId] : undefined;
  const seen = new Set<string>();
  while (curr && !seen.has(curr.id)) {
    seen.add(curr.id);
    ancestors.unshift(curr.name);
    curr = curr.parentId ? elements[curr.parentId] : undefined;
  }
  const env = el.environment || '';
  return `${el.kind}\0${env}\0${ancestors.join('/')}\0${el.name}\0${instanceOrdinal}`;
}

function indexDslElements(workspace: StructurizrWorkspace): {
  byId: Map<string, string>;
  byIdentifier: Map<string, string>;
  byIdentifierLower: Map<string, string>;
  byStructKey: Map<string, string>;
} {
  const byId = new Map<string, string>();
  const byIdentifier = new Map<string, string>();
  const byIdentifierLower = new Map<string, string>();
  const byStructKey = new Map<string, string>();
  const instCounts = new Map<string, number>();

  const ordered = Object.values(workspace.elements).sort((a, b) => a.sourceOrder - b.sourceOrder);
  for (const el of ordered) {
    byId.set(el.id, el.id);
    if (el.identifier) {
      byIdentifier.set(el.identifier, el.id);
      byIdentifierLower.set(el.identifier.toLowerCase(), el.id);
    }
    const countKey = `${el.kind}\0${el.environment || ''}\0${el.parentId || ''}\0${el.name}`;
    const ord = (instCounts.get(countKey) || 0) + 1;
    instCounts.set(countKey, ord);
    byStructKey.set(buildDslStructuralKey(el, workspace.elements, ord), el.id);
  }
  return { byId, byIdentifier, byIdentifierLower, byStructKey };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function collectJsonRelationships(holder: any, out: Map<string, JsonRelationshipRecord>): void {
  if (!holder || !Array.isArray(holder.relationships)) return;
  for (const r of holder.relationships) {
    if (!r || typeof r.id !== 'string' && typeof r.id !== 'number') continue;
    const id = String(r.id);
    const src = r.sourceId !== undefined ? String(r.sourceId) : (holder.id !== undefined ? String(holder.id) : '');
    const dst = r.destinationId !== undefined ? String(r.destinationId) : '';
    if (!src || !dst) continue;
    const dslId = typeof r.properties?.['structurizr.dsl.identifier'] === 'string'
      ? r.properties['structurizr.dsl.identifier']
      : undefined;
    out.set(id, {
      id,
      sourceJsonId: src,
      destJsonId: dst,
      description: String(r.description || '').trim(),
      technology: String(r.technology || '').trim(),
      dslIdentifier: dslId
    });
  }
}

interface JsonModelIndex {
  jsonToDslElementId: Map<string, string>;
  jsonRels: Map<string, JsonRelationshipRecord>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function indexJsonModel(model: any, workspace: StructurizrWorkspace): JsonModelIndex {
  const dslIdx = indexDslElements(workspace);
  const jsonToDslElementId = new Map<string, string>();
  const jsonRels = new Map<string, JsonRelationshipRecord>();
  const jsonStaticNames = new Map<string, string>();
  if (!model || typeof model !== 'object') {
    return { jsonToDslElementId, jsonRels };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const registerJsonEl = (raw: any, kind: ElementKind, env: string, ancestors: string[], nameOverride?: string, ord = 1) => {
    if (!raw || (typeof raw.id !== 'string' && typeof raw.id !== 'number')) return;
    const jsonId = String(raw.id);
    const name = nameOverride ?? String(raw.name || '');
    jsonStaticNames.set(jsonId, name);
    collectJsonRelationships(raw, jsonRels);

    const dslIdent = typeof raw.properties?.['structurizr.dsl.identifier'] === 'string'
      ? raw.properties['structurizr.dsl.identifier'].trim()
      : '';
    let matched = (dslIdent && (dslIdx.byIdentifier.get(dslIdent) || dslIdx.byIdentifierLower.get(dslIdent.toLowerCase())))
      || dslIdx.byStructKey.get(`${kind}\0${env}\0${ancestors.join('/')}\0${name}\0${ord}`)
      || dslIdx.byId.get(jsonId)
      || dslIdx.byIdentifier.get(jsonId);

    if (!matched && env && dslIdent) {
      const envPrefixed = `${env}.${dslIdent}`;
      matched = dslIdx.byIdentifier.get(envPrefixed) || dslIdx.byIdentifierLower.get(envPrefixed.toLowerCase());
    }
    if (matched) {
      jsonToDslElementId.set(jsonId, matched);
    }
  };

  for (const p of Array.isArray(model.people) ? model.people : []) {
    registerJsonEl(p, 'person', '', []);
  }
  for (const sys of Array.isArray(model.softwareSystems) ? model.softwareSystems : []) {
    const sysName = String(sys?.name || '');
    registerJsonEl(sys, 'softwareSystem', '', []);
    for (const c of Array.isArray(sys?.containers) ? sys.containers : []) {
      const cName = String(c?.name || '');
      registerJsonEl(c, 'container', '', [sysName]);
      for (const comp of Array.isArray(c?.components) ? c.components : []) {
        registerJsonEl(comp, 'component', '', [sysName, cName]);
      }
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const walkDeploymentNodes = (nodes: any[], ancestors: string[], parentEnv: string) => {
    for (const dn of nodes) {
      if (!dn || typeof dn !== 'object') continue;
      const env = String(dn.environment || parentEnv || 'Default');
      const dnName = String(dn.name || '');
      registerJsonEl(dn, 'deploymentNode', env, ancestors);
      const nextAnc = [...ancestors, dnName];
      for (const infra of Array.isArray(dn.infrastructureNodes) ? dn.infrastructureNodes : []) {
        registerJsonEl(infra, 'infrastructureNode', String(infra?.environment || env), nextAnc);
      }
      const instCounter = new Map<string, number>();
      for (const si of Array.isArray(dn.softwareSystemInstances) ? dn.softwareSystemInstances : []) {
        const targetName = jsonStaticNames.get(String(si?.softwareSystemId || '')) || String(si?.name || '');
        const ord = typeof si?.instanceId === 'number' ? si.instanceId : ((instCounter.get(`s:${targetName}`) || 0) + 1);
        instCounter.set(`s:${targetName}`, ord);
        registerJsonEl(si, 'softwareSystemInstance', String(si?.environment || env), nextAnc, targetName, ord);
      }
      for (const ci of Array.isArray(dn.containerInstances) ? dn.containerInstances : []) {
        const targetName = jsonStaticNames.get(String(ci?.containerId || '')) || String(ci?.name || '');
        const ord = typeof ci?.instanceId === 'number' ? ci.instanceId : ((instCounter.get(`c:${targetName}`) || 0) + 1);
        instCounter.set(`c:${targetName}`, ord);
        registerJsonEl(ci, 'containerInstance', String(ci?.environment || env), nextAnc, targetName, ord);
      }
      if (Array.isArray(dn.children)) {
        walkDeploymentNodes(dn.children, nextAnc, env);
      }
    }
  };
  if (Array.isArray(model.deploymentNodes)) {
    walkDeploymentNodes(model.deploymentNodes, [], '');
  }
  collectJsonRelationships(model, jsonRels);
  return { jsonToDslElementId, jsonRels };
}

function resolveDslElementIdFromJsonRef(
  rawId: string,
  modelIdx: JsonModelIndex,
  dslIdx: ReturnType<typeof indexDslElements>
): string | undefined {
  return modelIdx.jsonToDslElementId.get(rawId)
    || dslIdx.byId.get(rawId)
    || dslIdx.byIdentifier.get(rawId)
    || dslIdx.byIdentifierLower.get(rawId.toLowerCase());
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function collectJsonViews(viewsObj: any): Map<string, JsonViewEntry> {
  const byKey = new Map<string, JsonViewEntry>();
  if (!viewsObj || typeof viewsObj !== 'object') return byKey;
  const buckets = [
    'systemLandscapeViews',
    'systemContextViews',
    'containerViews',
    'componentViews',
    'dynamicViews',
    'deploymentViews',
    'filteredViews'
  ];
  for (const bucket of buckets) {
    const list = viewsObj[bucket];
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (entry && typeof entry.key === 'string' && entry.key.trim()) {
        byKey.set(entry.key.trim(), entry as JsonViewEntry);
      }
    }
  }
  return byKey;
}

function findMatchingJsonView(
  view: ResolvedView,
  jsonViews: Map<string, JsonViewEntry>
): JsonViewEntry | undefined {
  const findByKey = (key: string): JsonViewEntry | undefined => {
    const exact = jsonViews.get(key);
    if (exact) return exact;
    const lower = key.toLowerCase();
    for (const [k, v] of jsonViews.entries()) {
      if (k.toLowerCase() === lower) return v;
    }
    return undefined;
  };
  const found = findByKey(view.spec.key);
  if (found) {
    if (Array.isArray(found.elements) && found.elements.length > 0) return found;
    if (found.baseViewKey) {
      const base = findByKey(found.baseViewKey);
      if (base) return base;
    }
    return found;
  }
  if (view.spec.filter?.baseKey) {
    return findByKey(view.spec.filter.baseKey);
  }
  return undefined;
}

function matchViewRelationships(
  view: ResolvedView,
  jsonView: JsonViewEntry,
  modelIdx: JsonModelIndex,
  dslIdx: ReturnType<typeof indexDslElements>,
  scale: number
): Record<string, ManualEdgeInput> {
  const edgeInputs: Record<string, ManualEdgeInput> = {};
  if (!Array.isArray(jsonView.relationships)) return edgeInputs;
  const usedEdges = new Set<string>();

  for (const rv of jsonView.relationships) {
    if (!rv) continue;
    const rawRelId = rv.id !== undefined ? String(rv.id) : '';
    const vertices: Point[] = [];
    if (Array.isArray(rv.vertices)) {
      for (const v of rv.vertices) {
        if (v && typeof v.x === 'number' && Number.isFinite(v.x) && typeof v.y === 'number' && Number.isFinite(v.y)) {
          vertices.push({ x: v.x * scale, y: v.y * scale });
        }
      }
    }
    const position = typeof rv.position === 'number' && Number.isFinite(rv.position) ? rv.position : undefined;
    if (vertices.length === 0 && position === undefined) continue;

    let targetEdge: StructurizrRelationship | undefined;
    const orderStr = rv.order !== undefined ? String(rv.order).trim() : '';
    const modelRel = rawRelId ? modelIdx.jsonRels.get(rawRelId) : undefined;
    const mappedSrc = modelRel ? resolveDslElementIdFromJsonRef(modelRel.sourceJsonId, modelIdx, dslIdx) : undefined;
    const mappedDst = modelRel ? resolveDslElementIdFromJsonRef(modelRel.destJsonId, modelIdx, dslIdx) : undefined;

    if (view.spec.kind === 'dynamic' && orderStr) {
      targetEdge = view.edges.find(e =>
        !usedEdges.has(e.id)
        && e.stepOrder === orderStr
        && (!mappedSrc || e.sourceId === mappedSrc)
        && (!mappedDst || e.destinationId === mappedDst)
      ) || view.edges.find(e => !usedEdges.has(e.id) && e.stepOrder === orderStr);
    }
    if (!targetEdge && modelRel?.dslIdentifier) {
      targetEdge = view.edges.find(e => !usedEdges.has(e.id) && e.identifier === modelRel.dslIdentifier);
    }
    if (!targetEdge && mappedSrc && mappedDst) {
      targetEdge = view.edges.find(e =>
        !usedEdges.has(e.id)
        && e.sourceId === mappedSrc
        && e.destinationId === mappedDst
        && String(e.description || '').trim() === modelRel!.description
      ) || view.edges.find(e => !usedEdges.has(e.id) && e.sourceId === mappedSrc && e.destinationId === mappedDst);
    }
    if (!targetEdge && rawRelId) {
      targetEdge = view.edges.find(e => !usedEdges.has(e.id) && (e.id === rawRelId || e.identifier === rawRelId));
    }

    if (targetEdge) {
      usedEdges.add(targetEdge.id);
      edgeInputs[targetEdge.id] = { vertices, position };
    }
  }
  return edgeInputs;
}

export function buildViewLayoutFromJsonEntry(
  view: ResolvedView,
  jsonView: JsonViewEntry,
  workspace: StructurizrWorkspace,
  modelIdx: JsonModelIndex,
  dslIdx: ReturnType<typeof indexDslElements>,
  scale: number
): ViewLayout | null {
  if (view.nodes.length === 0 || !Array.isArray(jsonView.elements) || jsonView.elements.length === 0) {
    return null;
  }

  const positions: Record<string, Point> = {};
  for (const ev of jsonView.elements) {
    if (!ev || (typeof ev.id !== 'string' && typeof ev.id !== 'number')) continue;
    if (typeof ev.x !== 'number' || !Number.isFinite(ev.x) || typeof ev.y !== 'number' || !Number.isFinite(ev.y)) {
      continue;
    }
    const dslElId = resolveDslElementIdFromJsonRef(String(ev.id), modelIdx, dslIdx);
    if (dslElId) {
      positions[dslElId] = {
        x: Math.round(ev.x * scale),
        y: Math.round(ev.y * scale)
      };
    }
  }

  // 版ずれ検査: 表示対象の全リーフノードに座標が揃わない場合は autoLayout へフォールバックする
  for (const node of view.nodes) {
    if (!positions[node.element.id]) {
      return null;
    }
  }

  const leafRects = measureViewLeafRects(view, positions, workspace.styles);
  const edgeInputs = matchViewRelationships(view, jsonView, modelIdx, dslIdx, scale);
  const minDimensions = (
    typeof jsonView.dimensions?.width === 'number'
    && Number.isFinite(jsonView.dimensions.width)
    && typeof jsonView.dimensions?.height === 'number'
    && Number.isFinite(jsonView.dimensions.height)
  )
    ? {
      width: Math.round(jsonView.dimensions.width * scale),
      height: Math.round(jsonView.dimensions.height * scale)
    }
    : undefined;

  return assembleManualViewLayout(view, leafRects, edgeInputs, {
    normalizeOrigin: true,
    minDimensions,
    styles: workspace.styles
  });
}

/**
 * workspace.json 文字列を解析し、一致する各 ResolvedView の spec.manualLayout に手動座標を注入する。
 * 適用できたビュー数を返す（不正 JSON や不一致時は例外を投げず 0 または一致分のみ適用）。
 */
export function applyWorkspaceJsonManualLayouts(
  workspace: StructurizrWorkspace,
  views: ResolvedView[],
  rawJson: string
): number {
  if (!rawJson || !rawJson.trim()) return 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let parsed: any;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return 0;
  }
  if (!parsed || typeof parsed !== 'object' || !parsed.views) return 0;

  const customScale = Number(parsed.configuration?.properties?.['lucivo.coordinateScale']);
  const scale = Number.isFinite(customScale) && customScale > 0
    ? customScale
    : STRUCTURIZR_JSON_COORD_SCALE;

  const dslIdx = indexDslElements(workspace);
  const modelIdx = indexJsonModel(parsed.model, workspace);
  const jsonViews = collectJsonViews(parsed.views);
  if (jsonViews.size === 0) return 0;

  let applied = 0;
  for (const view of views) {
    const jsonView = findMatchingJsonView(view, jsonViews);
    if (!jsonView) continue;
    const layout = buildViewLayoutFromJsonEntry(view, jsonView, workspace, modelIdx, dslIdx, scale);
    if (layout) {
      view.spec.manualLayout = layout;
      applied++;
    }
  }
  return applied;
}

interface ExportIdTables {
  elIds: Map<string, string>;
  relIds: Map<string, string>;
  relsBySource: Map<string, Array<Record<string, unknown>>>;
}

function buildExportProperties(el: { properties?: Record<string, string>; identifier?: string }): Record<string, string> | undefined {
  const props: Record<string, string> = { ...(el.properties || {}) };
  if (el.identifier) {
    props['structurizr.dsl.identifier'] = el.identifier;
  }
  return Object.keys(props).length > 0 ? props : undefined;
}

function buildExportIdTables(workspace: StructurizrWorkspace, views: ResolvedView[]): ExportIdTables {
  const elIds = new Map<string, string>();
  const relIds = new Map<string, string>();
  const relsBySource = new Map<string, Array<Record<string, unknown>>>();
  let seq = 0;

  const orderedEls = Object.values(workspace.elements).sort((a, b) => a.sourceOrder - b.sourceOrder);
  for (const el of orderedEls) {
    elIds.set(el.id, String(++seq));
  }

  const allRels = new Map<string, StructurizrRelationship>();
  for (const rel of workspace.relationships) {
    allRels.set(rel.id, rel);
  }
  for (const v of views) {
    for (const edge of v.edges) {
      if (!allRels.has(edge.id)) {
        allRels.set(edge.id, edge);
      }
    }
  }

  for (const rel of allRels.values()) {
    const srcJsonId = elIds.get(rel.sourceId);
    const dstJsonId = elIds.get(rel.destinationId);
    if (!srcJsonId || !dstJsonId) continue;
    const rId = String(++seq);
    relIds.set(rel.id, rId);
    const props = buildExportProperties(rel);
    const rec: Record<string, unknown> = {
      id: rId,
      sourceId: srcJsonId,
      destinationId: dstJsonId,
      ...(rel.description ? { description: rel.description } : {}),
      ...(rel.technology ? { technology: rel.technology } : {}),
      ...(rel.tags.length > 0 ? { tags: rel.tags.join(',') } : {}),
      ...(props ? { properties: props } : {})
    };
    const bucket = relsBySource.get(rel.sourceId) || [];
    bucket.push(rec);
    relsBySource.set(rel.sourceId, bucket);
  }

  return { elIds, relIds, relsBySource };
}

function serializeExportElementBase(
  el: StructurizrElement,
  tables: ExportIdTables
): Record<string, unknown> {
  const props = buildExportProperties(el);
  const rels = tables.relsBySource.get(el.id);
  return {
    id: tables.elIds.get(el.id) || el.id,
    name: el.name,
    ...(el.description ? { description: el.description } : {}),
    ...(el.technology ? { technology: el.technology } : {}),
    ...(el.tags.length > 0 ? { tags: el.tags.join(',') } : {}),
    ...(props ? { properties: props } : {}),
    ...(rels && rels.length > 0 ? { relationships: rels } : {})
  };
}

function serializeDeploymentSubtree(
  dn: StructurizrElement,
  orderedEls: StructurizrElement[],
  tables: ExportIdTables
): Record<string, unknown> {
  const children = orderedEls
    .filter(e => e.kind === 'deploymentNode' && e.parentId === dn.id)
    .map(child => serializeDeploymentSubtree(child, orderedEls, tables));
  const infraNodes = orderedEls
    .filter(e => e.kind === 'infrastructureNode' && e.parentId === dn.id)
    .map(inf => ({
      ...serializeExportElementBase(inf, tables),
      ...(inf.environment ? { environment: inf.environment } : {})
    }));

  let sysInstSeq = 0;
  const sysInstances = orderedEls
    .filter(e => e.kind === 'softwareSystemInstance' && e.parentId === dn.id)
    .map(si => {
      const props = buildExportProperties(si);
      const rels = tables.relsBySource.get(si.id);
      return {
        id: tables.elIds.get(si.id) || si.id,
        softwareSystemId: (si.instanceOfId && tables.elIds.get(si.instanceOfId)) || '',
        instanceId: ++sysInstSeq,
        environment: si.environment || dn.environment || 'Default',
        deploymentGroups: si.deploymentGroups || ['Default'],
        ...(si.tags.length > 0 ? { tags: si.tags.join(',') } : {}),
        ...(props ? { properties: props } : {}),
        ...(rels && rels.length > 0 ? { relationships: rels } : {})
      };
    });

  const contSeqByTarget = new Map<string, number>();
  const containerInstances = orderedEls
    .filter(e => e.kind === 'containerInstance' && e.parentId === dn.id)
    .map(ci => {
      const targetKey = ci.instanceOfId || ci.name;
      const ord = (contSeqByTarget.get(targetKey) || 0) + 1;
      contSeqByTarget.set(targetKey, ord);
      const props = buildExportProperties(ci);
      const rels = tables.relsBySource.get(ci.id);
      return {
        id: tables.elIds.get(ci.id) || ci.id,
        containerId: (ci.instanceOfId && tables.elIds.get(ci.instanceOfId)) || '',
        instanceId: ord,
        environment: ci.environment || dn.environment || 'Default',
        deploymentGroups: ci.deploymentGroups || ['Default'],
        ...(ci.tags.length > 0 ? { tags: ci.tags.join(',') } : {}),
        ...(props ? { properties: props } : {}),
        ...(rels && rels.length > 0 ? { relationships: rels } : {})
      };
    });

  return {
    ...serializeExportElementBase(dn, tables),
    environment: dn.environment || 'Default',
    instances: dn.instances || '1',
    ...(children.length > 0 ? { children } : {}),
    ...(infraNodes.length > 0 ? { infrastructureNodes: infraNodes } : {}),
    ...(sysInstances.length > 0 ? { softwareSystemInstances: sysInstances } : {}),
    ...(containerInstances.length > 0 ? { containerInstances } : {})
  };
}

function serializeViewEntry(
  view: ResolvedView,
  layout: ViewLayout | undefined,
  tables: ExportIdTables,
  invScale: number
): { bucket: string; entry: Record<string, unknown> } {
  const elements: Array<{ id: string; x: number; y: number }> = [];
  if (layout) {
    for (const node of view.nodes) {
      const rect = layout.nodes[node.element.id];
      const jsonId = tables.elIds.get(node.element.id);
      if (!rect || !jsonId) continue;
      elements.push({
        id: jsonId,
        x: Math.round(rect.x * invScale),
        y: Math.round(rect.y * invScale)
      });
    }
  }

  const relationships: Array<Record<string, unknown>> = [];
  for (const edge of view.edges) {
    const jsonRelId = tables.relIds.get(edge.id);
    if (!jsonRelId) continue;
    const pts = layout?.edges[edge.id]?.points || [];
    const vertices = pts.length > 2
      ? pts.slice(1, -1).map(p => ({
        x: Math.round(p.x * invScale),
        y: Math.round(p.y * invScale)
      }))
      : [];
    relationships.push({
      id: jsonRelId,
      ...(edge.stepOrder ? { order: edge.stepOrder } : {}),
      ...(vertices.length > 0 ? { vertices } : {})
    });
  }

  const base: Record<string, unknown> = {
    key: view.spec.key,
    ...(view.spec.title ? { title: view.spec.title } : {}),
    ...(view.spec.description ? { description: view.spec.description } : {}),
    ...(layout
      ? {
        dimensions: {
          width: Math.round(layout.width * invScale),
          height: Math.round(layout.height * invScale)
        }
      }
      : {}),
    elements,
    relationships
  };

  const scopeJsonId = view.spec.scopeElementId ? tables.elIds.get(view.spec.scopeElementId) : undefined;
  switch (view.spec.kind) {
    case 'systemContext':
      return { bucket: 'systemContextViews', entry: { ...base, ...(scopeJsonId ? { softwareSystemId: scopeJsonId } : {}) } };
    case 'container':
      return { bucket: 'containerViews', entry: { ...base, ...(scopeJsonId ? { softwareSystemId: scopeJsonId } : {}) } };
    case 'component':
      return { bucket: 'componentViews', entry: { ...base, ...(scopeJsonId ? { containerId: scopeJsonId } : {}) } };
    case 'dynamic':
      return { bucket: 'dynamicViews', entry: { ...base, ...(scopeJsonId ? { elementId: scopeJsonId } : {}) } };
    case 'deployment':
      return {
        bucket: 'deploymentViews',
        entry: {
          ...base,
          environment: view.spec.environment || 'Default',
          ...(scopeJsonId ? { softwareSystemId: scopeJsonId } : {})
        }
      };
    case 'filtered':
      return {
        bucket: 'filteredViews',
        entry: {
          ...base,
          baseViewKey: view.spec.filter?.baseKey || '',
          mode: view.spec.filter?.mode === 'exclude' ? 'Exclude' : 'Include',
          tags: view.spec.filter?.tags || []
        }
      };
    default:
      return { bucket: 'systemLandscapeViews', entry: base };
  }
}

/**
 * 現在の StructurizrWorkspace と各ビューの ViewLayout を公式互換の workspace.json 文字列へシリアライズする（DD-STRUCTURIZR-023）。
 * 座標は 1 / STRUCTURIZR_JSON_COORD_SCALE (= 2) 倍で公式 450×300 標準グリッドへ逆換算し、再読込時の完全往復一致を保証する。
 */
export function serializeStructurizrWorkspaceJson(
  workspace: StructurizrWorkspace,
  views: ResolvedView[],
  layoutsByKey: Record<string, ViewLayout>
): string {
  const invScale = 1 / STRUCTURIZR_JSON_COORD_SCALE;
  const tables = buildExportIdTables(workspace, views);
  const orderedEls = Object.values(workspace.elements).sort((a, b) => a.sourceOrder - b.sourceOrder);

  const people = orderedEls
    .filter(e => e.kind === 'person')
    .map(p => serializeExportElementBase(p, tables));

  const softwareSystems = orderedEls
    .filter(e => e.kind === 'softwareSystem')
    .map(sys => {
      const containers = orderedEls
        .filter(e => e.kind === 'container' && e.parentId === sys.id)
        .map(cont => {
          const components = orderedEls
            .filter(e => e.kind === 'component' && e.parentId === cont.id)
            .map(comp => serializeExportElementBase(comp, tables));
          return {
            ...serializeExportElementBase(cont, tables),
            ...(components.length > 0 ? { components } : {})
          };
        });
      return {
        ...serializeExportElementBase(sys, tables),
        ...(containers.length > 0 ? { containers } : {})
      };
    });

  const deploymentNodes = orderedEls
    .filter(e => e.kind === 'deploymentNode' && !e.parentId)
    .map(dn => serializeDeploymentSubtree(dn, orderedEls, tables));

  const viewBuckets: Record<string, Array<Record<string, unknown>>> = {};
  for (const view of views) {
    const { bucket, entry } = serializeViewEntry(view, layoutsByKey[view.spec.key], tables, invScale);
    if (!viewBuckets[bucket]) viewBuckets[bucket] = [];
    viewBuckets[bucket].push(entry);
  }

  const out = {
    name: workspace.name || 'Workspace',
    ...(workspace.description ? { description: workspace.description } : {}),
    model: {
      ...(people.length > 0 ? { people } : {}),
      ...(softwareSystems.length > 0 ? { softwareSystems } : {}),
      ...(deploymentNodes.length > 0 ? { deploymentNodes } : {})
    },
    views: {
      ...viewBuckets,
      configuration: {
        styles: {
          ...(workspace.styles.elements.length > 0 ? { elements: workspace.styles.elements } : {}),
          ...(workspace.styles.relationships.length > 0 ? { relationships: workspace.styles.relationships } : {})
        }
      }
    }
  };

  return JSON.stringify(out, null, 2);
}

