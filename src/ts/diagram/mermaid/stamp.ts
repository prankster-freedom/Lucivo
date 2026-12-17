/* ==========================================================================
   Mermaid SVG 論理 ID 刻印（ARC-MERMAID-008, DD-MERMAID-101）
   ・postProcessSvg() で scopeSvgIds() がタイムスタンプ付き接頭辞を付与する直前に実行
   ・4 図種（flowchart / stateDiagram / classDiagram / er）のノード・クラスター・エッジに
     安定した data-lucivo-* 属性を刻印し、手動レイアウト調整・永続化と疎結合に連携する
   ========================================================================== */

export type MermaidEditableKind = 'flowchart' | 'state' | 'class' | 'er';

const ROLE_TO_KIND: Record<string, MermaidEditableKind> = {
  'flowchart-v2': 'flowchart',
  flowchart: 'flowchart',
  stateDiagram: 'state',
  classDiagram: 'class',
  er: 'er'
};

export function resolveMermaidEditableKind(diagramType: string | null | undefined): MermaidEditableKind | null {
  if (!diagramType) return null;
  return ROLE_TO_KIND[diagramType] || null;
}

function stripSvgPrefix(rawId: string, svgId: string): string {
  if (!rawId) return '';
  if (svgId && rawId.startsWith(`${svgId}-`)) {
    return rawId.slice(svgId.length + 1);
  }
  return rawId;
}

function extractNodeLogicalId(el: Element, kind: MermaidEditableKind, svgId: string, fallbackIndex: number): string {
  const dataId = (el.getAttribute('data-id') || '').trim();
  if (dataId) return dataId;

  const stripped = stripSvgPrefix(el.getAttribute('id') || '', svgId);
  if (stripped) {
    if (kind === 'flowchart') {
      const m = /^flowchart-(.+)-\d+$/.exec(stripped);
      if (m) return m[1];
    } else if (kind === 'state') {
      const m = /^state-(.+)-\d+$/.exec(stripped);
      if (m) return m[1];
    } else if (kind === 'class') {
      const m = /^classId-(.+)-\d+$/.exec(stripped);
      if (m) return m[1];
    } else if (kind === 'er') {
      const m = /^entity-(.+)-\d+$/.exec(stripped);
      if (m) return m[1];
    }
    return stripped;
  }
  return `node-${fallbackIndex}`;
}

function extractClusterLogicalId(el: Element, kind: MermaidEditableKind, svgId: string, fallbackIndex: number): string {
  const dataId = (el.getAttribute('data-id') || '').trim();
  if (dataId) return dataId;
  const stripped = stripSvgPrefix(el.getAttribute('id') || '', svgId);
  if (stripped) {
    if (kind === 'state') {
      const m = /^state-(.+)-\d+$/.exec(stripped);
      if (m) return m[1];
    }
    return stripped;
  }
  return `cluster-${fallbackIndex}`;
}

function parseEdgeEndpointsFromToken(
  token: string,
  kind: MermaidEditableKind,
  knownNodeIds: Set<string>
): { src: string; dst: string } | null {
  if (!token) return null;
  if (kind === 'er') {
    const m = /^id_entity-(.+)-\d+_entity-(.+)-\d+_\d+$/.exec(token);
    if (m) return { src: m[1], dst: m[2] };
  }
  // flowchart: L_<src>_<dst>_<n>, class: id_<src>_<dst>_<n>
  const prefixRe = kind === 'flowchart' ? /^L_(.+)_\d+$/ : kind === 'class' ? /^id_(.+)_\d+$/ : null;
  if (!prefixRe) return null;
  const m = prefixRe.exec(token);
  if (!m) return null;
  const body = m[1];
  // ノード ID にアンダースコアが含まれる場合でも既知ノード集合で一意分割する
  for (let i = 1; i < body.length - 1; i++) {
    if (body[i] !== '_') continue;
    const left = body.slice(0, i);
    const right = body.slice(i + 1);
    if (knownNodeIds.has(left) && knownNodeIds.has(right)) {
      return { src: left, dst: right };
    }
  }
  const parts = body.split('_');
  if (parts.length === 2 && parts[0] && parts[1]) {
    return { src: parts[0], dst: parts[1] };
  }
  return null;
}

const EDGE_SELECTOR_BY_KIND: Record<MermaidEditableKind, string> = {
  flowchart: 'path.flowchart-link',
  state: 'path.transition',
  class: 'path.relation',
  er: 'path.relationshipLine'
};

/**
 * Mermaid SVG へ安定した論理 ID 属性を刻印する（scopeSvgIds の直前に呼ぶ）。
 */
export function stampMermaidLogicalIds(svg: Element, diagramType: string): void {
  const kind = resolveMermaidEditableKind(diagramType);
  if (!kind) return;

  const svgId = svg.getAttribute('id') || '';
  svg.setAttribute('data-lucivo-mermaid-kind', kind);

  const usedNodeIds = new Map<string, number>();
  const knownIds = new Set<string>();
  const nodes = Array.from(svg.querySelectorAll('g.node:not(.statediagram-cluster)'));
  nodes.forEach((nodeEl, idx) => {
    const base = extractNodeLogicalId(nodeEl, kind, svgId, idx);
    const count = usedNodeIds.get(base) || 0;
    usedNodeIds.set(base, count + 1);
    const uniqueId = count === 0 ? base : `${base}#${count + 1}`;
    nodeEl.setAttribute('data-lucivo-node-id', uniqueId);
    knownIds.add(uniqueId);
    knownIds.add(base);
  });

  const usedClusterIds = new Map<string, number>();
  const clusters = Array.from(svg.querySelectorAll('g.cluster, g.statediagram-cluster'));
  clusters.forEach((clusterEl, idx) => {
    const base = extractClusterLogicalId(clusterEl, kind, svgId, idx);
    const count = usedClusterIds.get(base) || 0;
    usedClusterIds.set(base, count + 1);
    const uniqueId = count === 0 ? base : `${base}#${count + 1}`;
    clusterEl.setAttribute('data-lucivo-cluster-id', uniqueId);
    knownIds.add(uniqueId);
    knownIds.add(base);
    const labelGroup = clusterEl.querySelector(':scope > .cluster-label');
    if (labelGroup) {
      labelGroup.setAttribute('data-lucivo-cluster-drag', uniqueId);
    }
  });

  const edges = Array.from(svg.querySelectorAll(EDGE_SELECTOR_BY_KIND[kind]));
  edges.forEach((edgeEl, idx) => {
    const rawToken = (edgeEl.getAttribute('data-id') || '').trim()
      || stripSvgPrefix(edgeEl.getAttribute('id') || '', svgId);
    const key = rawToken || `edge-${idx}`;
    edgeEl.setAttribute('data-lucivo-edge-key', key);
    edgeEl.setAttribute('data-lucivo-edge-idx', String(idx));
    const endpoints = parseEdgeEndpointsFromToken(rawToken, kind, knownIds);
    if (endpoints) {
      edgeEl.setAttribute('data-lucivo-edge-src', endpoints.src);
      edgeEl.setAttribute('data-lucivo-edge-dst', endpoints.dst);
    }
  });

  const edgeLabels = Array.from(svg.querySelectorAll('g.edgeLabel'));
  edgeLabels.forEach((labelEl, idx) => {
    labelEl.setAttribute('data-lucivo-edge-label-idx', String(idx));
  });
}
