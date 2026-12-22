/* ==========================================================================
   PlantUML パッケージ図 手動レイアウト DOM コントローラ（DD-PLANTUML-023〜024）
   ・layout-core（canvas-drag / geometry / persistence）を再利用
   ・要素ドラッグ移動、パッケージ見出しドラッグによる子孫一括移動・親枠追従伸縮
   ・エッジドラッグ＆ダブルクリックによる経由点追加・移動・削除
   ・二層永続化（' lucivo-layout: インラインコメント / 外部サイドカー JSON）
   ・編集時限定操作バー＆Expand モーダル双方向同期
   ========================================================================== */
import { downloadBlob } from '../../utils/download';
import { escapeHtml } from '../../utils/escape';
import type { BoxRect, LucivoDiagramLayoutV1, LucivoEdgeLayoutV1, Point } from '../layout-core/types';
import {
  clipPointToNodeBoundary,
  computeEdgePointsWithWaypoints,
  parseSvgTranslate,
  pointAlongPath,
  rectFromCenter,
  serializeEdgePath
} from '../layout-core/geometry';
import {
  deriveLucivoLayoutFileName,
  parseExternalLayoutBundle,
  parseExternalLayoutJson,
  parsePlantUmlInlineLayoutComment,
  serializeExternalLayoutBundle,
  upsertPlantUmlInlineLayoutComment
} from '../layout-core/persistence';
import { bindGenericCanvasDrag, clientPointToSvgPoint, type CanvasDragTarget } from '../layout-core/canvas-drag';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PKG_PAD_X = 24;
const PKG_PAD_TOP = 24;
const PKG_PAD_BOTTOM = 24;

export interface MountPlantUmlPackageLayoutOptions {
  frameEl: HTMLElement;
  viewportEl: HTMLElement;
  svgEl: SVGSVGElement;
  code: string;
  sessionKey: string;
  diagramIndex?: number;
  documentFileName?: string;
  diagramId?: string;
  layoutPath?: string;
  externalLayoutJson?: string;
  isVscode?: boolean;
  onApplyInlineMarkdown?: (originalCode: string, nextCode: string) => Promise<boolean> | boolean;
  onSvgMutated?: (svgEl: SVGSVGElement, isManual: boolean) => void;
}

interface ParsedViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PkgNodeState {
  id: string;
  el: SVGGElement;
  cx: number;
  cy: number;
  initialCx: number;
  initialCy: number;
  width: number;
  height: number;
  containerId: string | null;
  moved: boolean;
}

interface PkgNoteState {
  id: string;
  el: SVGGElement;
  linkEl: SVGLineElement | null;
  targetId: string | null;
  cx: number;
  cy: number;
  initialCx: number;
  initialCy: number;
  width: number;
  height: number;
  moved: boolean;
}

interface PkgClusterState {
  id: string;
  kind: string;
  el: SVGGElement;
  parentId: string | null;
  isEmpty: boolean;
  tabWidth: number;
  tabHeight: number;
  initialRect: BoxRect;
  rect: BoxRect;
  childNodeIds: string[];
  childClusterIds: string[];
  moved: boolean;
}

interface PkgEdgeState {
  key: string;
  el: SVGGElement;
  pathEl: SVGPathElement;
  labelEl: SVGGElement | null;
  srcId: string;
  dstId: string;
  initialD: string;
  initialLabelTransform: string | null;
}

interface PkgSceneGraph {
  svgEl: SVGSVGElement;
  initialViewBox: ParsedViewBox;
  nodes: Map<string, PkgNodeState>;
  notes: Map<string, PkgNoteState>;
  clusters: Map<string, PkgClusterState>;
  edges: PkgEdgeState[];
}

function isEn(): boolean {
  return typeof document !== 'undefined' && document.documentElement.lang === 'en';
}

function uiText(ja: string, en: string): string {
  return isEn() ? en : ja;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function parseViewBox(svgEl: SVGSVGElement): ParsedViewBox {
  const raw = (svgEl.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  if (raw.length === 4 && raw.every(Number.isFinite)) {
    return { x: raw[0], y: raw[1], width: raw[2], height: raw[3] };
  }
  return { x: 0, y: 0, width: 600, height: 400 };
}

function buildFolderTabPath(x: number, y: number, tabW: number, tabH: number): string {
  const r = 6;
  return `M ${x} ${y + tabH} L ${x} ${y + r} Q ${x} ${y} ${x + r} ${y} L ${x + tabW - r} ${y} Q ${x + tabW} ${y} ${x + tabW} ${y + r} L ${x + tabW} ${y + tabH} Z`;
}

function readClusterRectFromDom(el: SVGGElement, kind: string, tabH: number): BoxRect | null {
  const body = el.querySelector<SVGRectElement>(':scope > rect.puml-pkg-body');
  if (!body) return null;
  const bx = parseFloat(body.getAttribute('x') || '0');
  const by = parseFloat(body.getAttribute('y') || '0');
  const bw = parseFloat(body.getAttribute('width') || '0');
  const bh = parseFloat(body.getAttribute('height') || '0');
  if (!Number.isFinite(bw) || !Number.isFinite(bh) || bw <= 0 || bh <= 0) return null;
  if (kind === 'package' || kind === 'folder' || kind === 'namespace') {
    return { x: bx, y: by - tabH, width: bw, height: bh + tabH };
  }
  return { x: bx, y: by, width: bw, height: bh };
}

function applyClusterRectToDom(cluster: PkgClusterState): void {
  const r = cluster.rect;
  const tabW = Math.min(Math.max(48, r.width - 12), cluster.tabWidth);
  const tabH = cluster.tabHeight;
  const body = cluster.el.querySelector<SVGRectElement>(':scope > rect.puml-pkg-body');
  const tab = cluster.el.querySelector<SVGPathElement>(':scope > path.puml-pkg-tab');
  const title = cluster.el.querySelector<SVGTextElement>(':scope > text.puml-pkg-title');
  const hit = cluster.el.querySelector<SVGRectElement>(':scope > rect.puml-pkg-header-hit');

  if (cluster.kind === 'package' || cluster.kind === 'folder' || cluster.kind === 'namespace') {
    if (body) {
      body.setAttribute('x', String(round1(r.x)));
      body.setAttribute('y', String(round1(r.y + tabH)));
      body.setAttribute('width', String(round1(r.width)));
      body.setAttribute('height', String(round1(Math.max(20, r.height - tabH))));
    }
    if (tab) {
      tab.setAttribute('d', buildFolderTabPath(round1(r.x), round1(r.y), round1(tabW), tabH));
    }
    if (title) {
      title.setAttribute('x', String(round1(r.x + 12)));
      title.setAttribute('y', String(round1(r.y + 18)));
    }
  } else if (cluster.kind === 'frame') {
    if (body) {
      body.setAttribute('x', String(round1(r.x)));
      body.setAttribute('y', String(round1(r.y)));
      body.setAttribute('width', String(round1(r.width)));
      body.setAttribute('height', String(round1(r.height)));
    }
    if (tab) {
      const notchPath = `M ${round1(r.x)} ${round1(r.y + tabH)} L ${round1(r.x + tabW - 10)} ${round1(r.y + tabH)} L ${round1(r.x + tabW)} ${round1(r.y + tabH - 10)} L ${round1(r.x + tabW)} ${round1(r.y)}`;
      tab.setAttribute('d', notchPath);
    }
    if (title) {
      title.setAttribute('x', String(round1(r.x + 12)));
      title.setAttribute('y', String(round1(r.y + 18)));
    }
  } else {
    if (body) {
      body.setAttribute('x', String(round1(r.x)));
      body.setAttribute('y', String(round1(r.y)));
      body.setAttribute('width', String(round1(r.width)));
      body.setAttribute('height', String(round1(r.height)));
    }
    if (hit) {
      hit.setAttribute('x', String(round1(r.x)));
      hit.setAttribute('y', String(round1(r.y)));
      hit.setAttribute('width', String(round1(r.width)));
      hit.setAttribute('height', String(tabH));
    }
    if (title) {
      title.setAttribute('x', String(round1(r.x + 14)));
      title.setAttribute('y', String(round1(r.y + 20)));
    }
  }
}

function buildPkgSceneGraph(svgEl: SVGSVGElement): PkgSceneGraph {
  const initialViewBox = parseViewBox(svgEl);
  const nodes = new Map<string, PkgNodeState>();
  const notes = new Map<string, PkgNoteState>();
  const clusters = new Map<string, PkgClusterState>();
  const edges: PkgEdgeState[] = [];

  svgEl.querySelectorAll<SVGGElement>('g.puml-pkg-node[data-lucivo-node-id]').forEach(el => {
    const id = el.getAttribute('data-lucivo-node-id') || '';
    if (!id) return;
    const tr = parseSvgTranslate(el.getAttribute('transform'));
    const width = parseFloat(el.getAttribute('data-width') || '128');
    const height = parseFloat(el.getAttribute('data-height') || '48');
    const cx = tr.x + width / 2;
    const cy = tr.y + height / 2;
    const containerId = el.getAttribute('data-container-id') || null;
    nodes.set(id, {
      id,
      el,
      cx,
      cy,
      initialCx: cx,
      initialCy: cy,
      width,
      height,
      containerId: containerId || null,
      moved: false
    });
  });

  svgEl.querySelectorAll<SVGGElement>('g.puml-note[data-lucivo-note-id]').forEach(el => {
    const id = el.getAttribute('data-lucivo-note-id') || '';
    if (!id) return;
    const tr = parseSvgTranslate(el.getAttribute('transform'));
    const width = parseFloat(el.getAttribute('data-width') || '120');
    const height = parseFloat(el.getAttribute('data-height') || '40');
    const cx = tr.x + width / 2;
    const cy = tr.y + height / 2;
    const targetId = el.getAttribute('data-note-target') || null;
    const linkEl = svgEl.querySelector<SVGLineElement>(`line.puml-note-link[data-note-link="${CSS.escape(id)}"]`);
    notes.set(id, {
      id,
      el,
      linkEl,
      targetId: targetId || null,
      cx,
      cy,
      initialCx: cx,
      initialCy: cy,
      width,
      height,
      moved: false
    });
  });

  svgEl.querySelectorAll<SVGGElement>('g.puml-pkg-cluster[data-lucivo-cluster-id]').forEach(el => {
    const id = el.getAttribute('data-lucivo-cluster-id') || '';
    if (!id) return;
    const kind = Array.from(el.classList)
      .find(cls => cls.startsWith('puml-container-'))
      ?.replace('puml-container-', '') || 'package';
    const tabWidth = parseFloat(el.getAttribute('data-tab-width') || '110');
    const tabHeight = parseFloat(el.getAttribute('data-tab-height') || '28');
    const rect = readClusterRectFromDom(el, kind, tabHeight);
    if (!rect) return;
    const parentId = el.getAttribute('data-parent-id') || null;
    const isEmpty = el.getAttribute('data-empty') === '1';
    clusters.set(id, {
      id,
      kind,
      el,
      parentId: parentId || null,
      isEmpty,
      tabWidth,
      tabHeight,
      initialRect: { ...rect },
      rect: { ...rect },
      childNodeIds: [],
      childClusterIds: [],
      moved: false
    });
  });

  // 親子関係を構築
  for (const n of nodes.values()) {
    if (n.containerId && clusters.has(n.containerId)) {
      clusters.get(n.containerId)!.childNodeIds.push(n.id);
    }
  }
  for (const c of clusters.values()) {
    if (c.parentId && clusters.has(c.parentId)) {
      clusters.get(c.parentId)!.childClusterIds.push(c.id);
    }
  }

  svgEl.querySelectorAll<SVGGElement>('g.puml-pkg-edge[data-lucivo-edge-key]').forEach(el => {
    const key = el.getAttribute('data-lucivo-edge-key') || '';
    const srcId = el.getAttribute('data-lucivo-edge-src') || '';
    const dstId = el.getAttribute('data-lucivo-edge-dst') || '';
    const pathEl = el.querySelector<SVGPathElement>(':scope > path.puml-pkg-edge-path');
    if (!key || !pathEl) return;
    const labelEl = el.querySelector<SVGGElement>(':scope > g.puml-pkg-edge-label');
    edges.push({
      key,
      el,
      pathEl,
      labelEl,
      srcId,
      dstId,
      initialD: pathEl.getAttribute('d') || '',
      initialLabelTransform: labelEl ? labelEl.getAttribute('transform') : null
    });
  });

  return { svgEl, initialViewBox, nodes, notes, clusters, edges };
}

function collectDescendantIds(
  scene: PkgSceneGraph,
  clusterId: string
): { nodeIds: string[]; emptyClusterIds: string[]; allClusterIds: Set<string> } {
  const nodeIds: string[] = [];
  const emptyClusterIds: string[] = [];
  const allClusterIds = new Set<string>();
  const walk = (cid: string) => {
    if (allClusterIds.has(cid)) return;
    allClusterIds.add(cid);
    const c = scene.clusters.get(cid);
    if (!c) return;
    if (c.isEmpty) {
      emptyClusterIds.push(cid);
    }
    for (const nid of c.childNodeIds) nodeIds.push(nid);
    for (const ccid of c.childClusterIds) walk(ccid);
  };
  walk(clusterId);
  return { nodeIds, emptyClusterIds, allClusterIds };
}

function recomputeClustersBottomUp(scene: PkgSceneGraph): void {
  const depthOf = (cid: string): number => {
    let d = 0;
    let curr = scene.clusters.get(cid)?.parentId || null;
    while (curr && d < 32) {
      d++;
      curr = scene.clusters.get(curr)?.parentId || null;
    }
    return d;
  };

  const ordered = Array.from(scene.clusters.values()).sort((a, b) => depthOf(b.id) - depthOf(a.id));
  for (const c of ordered) {
    if (c.isEmpty) {
      applyClusterRectToDom(c);
      continue;
    }
    const childRects: BoxRect[] = [];
    for (const nid of c.childNodeIds) {
      const n = scene.nodes.get(nid);
      if (n) childRects.push(rectFromCenter(n.cx, n.cy, n.width, n.height));
    }
    for (const ccid of c.childClusterIds) {
      const cc = scene.clusters.get(ccid);
      if (cc) childRects.push(cc.rect);
    }
    if (childRects.length === 0) continue;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const r of childRects) {
      if (r.x < minX) minX = r.x;
      if (r.y < minY) minY = r.y;
      if (r.x + r.width > maxX) maxX = r.x + r.width;
      if (r.y + r.height > maxY) maxY = r.y + r.height;
    }
    const x = minX - PKG_PAD_X;
    const y = minY - c.tabHeight - PKG_PAD_TOP;
    const width = Math.max(c.tabWidth + 32, (maxX - minX) + PKG_PAD_X * 2);
    const height = (maxY - minY) + c.tabHeight + PKG_PAD_TOP + PKG_PAD_BOTTOM;
    c.rect = { x: round1(x), y: round1(y), width: round1(width), height: round1(height) };
    applyClusterRectToDom(c);
  }
}

function getEntityBox(scene: PkgSceneGraph, id: string): { rect: BoxRect; moved: boolean } | null {
  const n = scene.nodes.get(id);
  if (n) return { rect: rectFromCenter(n.cx, n.cy, n.width, n.height), moved: n.moved };
  const c = scene.clusters.get(id);
  if (c) {
    const moved = c.moved
      || Math.abs(c.rect.x - c.initialRect.x) > 0.5
      || Math.abs(c.rect.y - c.initialRect.y) > 0.5
      || Math.abs(c.rect.width - c.initialRect.width) > 0.5
      || Math.abs(c.rect.height - c.initialRect.height) > 0.5;
    const isTabbed = c.kind === 'package' || c.kind === 'folder' || c.kind === 'namespace';
    const rect: BoxRect = isTabbed
      ? {
          x: c.rect.x,
          y: c.rect.y + c.tabHeight,
          width: c.rect.width,
          height: Math.max(20, c.rect.height - c.tabHeight)
        }
      : c.rect;
    return { rect, moved };
  }
  return null;
}

function updateNoteLinks(scene: PkgSceneGraph): void {
  for (const note of scene.notes.values()) {
    if (!note.linkEl || !note.targetId) continue;
    const target = getEntityBox(scene, note.targetId);
    if (!target) continue;
    const noteRect = rectFromCenter(note.cx, note.cy, note.width, note.height);
    const p1 = clipPointToNodeBoundary(target.rect, 'rect', { x: note.cx, y: note.cy });
    const p2 = clipPointToNodeBoundary(noteRect, 'rect', {
      x: target.rect.x + target.rect.width / 2,
      y: target.rect.y + target.rect.height / 2
    });
    note.linkEl.setAttribute('x1', String(round1(p1.x)));
    note.linkEl.setAttribute('y1', String(round1(p1.y)));
    note.linkEl.setAttribute('x2', String(round1(p2.x)));
    note.linkEl.setAttribute('y2', String(round1(p2.y)));
  }
}

function expandViewBoxToFit(scene: PkgSceneGraph): void {
  const vb = scene.initialViewBox;
  let minX = vb.x;
  let minY = vb.y;
  let maxX = vb.x + vb.width;
  let maxY = vb.y + vb.height;

  for (const n of scene.nodes.values()) {
    const r = rectFromCenter(n.cx, n.cy, n.width, n.height);
    minX = Math.min(minX, r.x - 28);
    minY = Math.min(minY, r.y - 28);
    maxX = Math.max(maxX, r.x + r.width + 28);
    maxY = Math.max(maxY, r.y + r.height + 28);
  }
  for (const note of scene.notes.values()) {
    const r = rectFromCenter(note.cx, note.cy, note.width, note.height);
    minX = Math.min(minX, r.x - 28);
    minY = Math.min(minY, r.y - 28);
    maxX = Math.max(maxX, r.x + r.width + 28);
    maxY = Math.max(maxY, r.y + r.height + 28);
  }
  for (const c of scene.clusters.values()) {
    minX = Math.min(minX, c.rect.x - 28);
    minY = Math.min(minY, c.rect.y - 28);
    maxX = Math.max(maxX, c.rect.x + c.rect.width + 28);
    maxY = Math.max(maxY, c.rect.y + c.rect.height + 28);
  }

  const nextW = Math.ceil(maxX - minX);
  const nextH = Math.ceil(maxY - minY);
  scene.svgEl.setAttribute('viewBox', `${Math.floor(minX)} ${Math.floor(minY)} ${nextW} ${nextH}`);
  scene.svgEl.setAttribute('width', String(nextW));
  scene.svgEl.setAttribute('height', String(nextH));
}

function updateSceneEdgesAndHandles(
  scene: PkgSceneGraph,
  waypointsByEdge: Map<string, Point[]>,
  selectedEdgeKey: string | null
): void {
  let hitsGroup = scene.svgEl.querySelector<SVGGElement>(':scope > g.lucivo-edge-hits');
  if (!hitsGroup) {
    hitsGroup = document.createElementNS(SVG_NS, 'g');
    hitsGroup.setAttribute('class', 'lucivo-edge-hits');
    scene.svgEl.appendChild(hitsGroup);
  }
  hitsGroup.innerHTML = '';

  let handlesGroup = scene.svgEl.querySelector<SVGGElement>(':scope > g.lucivo-edge-handles');
  if (!handlesGroup) {
    handlesGroup = document.createElementNS(SVG_NS, 'g');
    handlesGroup.setAttribute('class', 'lucivo-edge-handles');
    scene.svgEl.appendChild(handlesGroup);
  }
  handlesGroup.innerHTML = '';

  for (const edge of scene.edges) {
    const src = getEntityBox(scene, edge.srcId);
    const dst = getEntityBox(scene, edge.dstId);
    const wps = waypointsByEdge.get(edge.key) || [];

    if (src && dst && (src.moved || dst.moved || wps.length > 0)) {
      const curve = wps.length > 0 ? 'smooth' : 'straight';
      const pts = computeEdgePointsWithWaypoints(src.rect, 'rect', dst.rect, 'rect', wps, curve);
      const d = serializeEdgePath(pts, curve);
      edge.pathEl.setAttribute('d', d);
      if (edge.labelEl) {
        const mid = pointAlongPath(pts, 0.5);
        edge.labelEl.setAttribute('transform', `translate(${round1(mid.x)}, ${round1(mid.y)})`);
      }
    } else {
      edge.pathEl.setAttribute('d', edge.initialD);
      if (edge.labelEl && edge.initialLabelTransform !== null) {
        edge.labelEl.setAttribute('transform', edge.initialLabelTransform);
      }
    }

    const hitPath = document.createElementNS(SVG_NS, 'path');
    hitPath.setAttribute('class', 'lucivo-edge-hit');
    hitPath.setAttribute('data-lucivo-edge-hit', edge.key);
    hitPath.setAttribute('d', edge.pathEl.getAttribute('d') || edge.initialD);
    hitsGroup.appendChild(hitPath);

    if (wps.length > 0 && (selectedEdgeKey === null || selectedEdgeKey === edge.key || true)) {
      wps.forEach((wp, wpIdx) => {
        const circle = document.createElementNS(SVG_NS, 'circle');
        circle.setAttribute('class', 'lucivo-edge-handle');
        circle.setAttribute('data-lucivo-edge-handle', edge.key);
        circle.setAttribute('data-lucivo-wp-index', String(wpIdx));
        circle.setAttribute('cx', String(round1(wp.x)));
        circle.setAttribute('cy', String(round1(wp.y)));
        circle.setAttribute('r', '5.5');
        handlesGroup!.appendChild(circle);
      });
    }
  }
}

export class PlantUmlPackageLayoutController {
  private readonly options: MountPlantUmlPackageLayoutOptions;
  private readonly primaryScene: PkgSceneGraph;
  private expandScene: PkgSceneGraph | null = null;
  private expandBarEl: HTMLElement | null = null;
  private readonly barEl: HTMLElement;
  private readonly waypointsByEdge = new Map<string, Point[]>();
  private hasManualLayout = false;
  private dirty = false;

  constructor(options: MountPlantUmlPackageLayoutOptions) {
    this.options = options;
    this.primaryScene = buildPkgSceneGraph(options.svgEl);
    this.barEl = this.ensureBarElement();

    const initialLayout = this.resolveInitialLayout();
    if (initialLayout) {
      this.applyLayoutToScene(this.primaryScene, initialLayout);
      this.hasManualLayout = true;
    } else {
      updateSceneEdgesAndHandles(this.primaryScene, this.waypointsByEdge, null);
    }

    this.bindSceneInteractions(this.primaryScene, false);
    this.renderActionBar(this.barEl);
  }

  private ensureBarElement(): HTMLElement {
    const existing = this.options.frameEl.querySelector<HTMLElement>(':scope > .lucivo-mermaid-layout-bar');
    if (existing) return existing;
    const bar = document.createElement('div');
    bar.className = 'lucivo-mermaid-layout-bar hidden';
    this.options.frameEl.insertBefore(bar, this.options.viewportEl);
    return bar;
  }

  private resolveInitialLayout(): LucivoDiagramLayoutV1 | null {
    const sessionEdit = sessionEdits.get(this.options.sessionKey);
    if (sessionEdit) return sessionEdit;

    if (this.options.externalLayoutJson) {
      const ext = parseExternalLayoutJson(this.options.externalLayoutJson, this.options.diagramId);
      if (ext) return ext;
    }

    const inline = parsePlantUmlInlineLayoutComment(this.options.code);
    if (inline) return inline;

    return null;
  }

  private applyLayoutToScene(scene: PkgSceneGraph, layout: LucivoDiagramLayoutV1): void {
    for (const [id, pt] of Object.entries(layout.nodes || {})) {
      const node = scene.nodes.get(id);
      if (node) {
        node.cx = pt.x;
        node.cy = pt.y;
        node.moved = true;
        node.el.setAttribute('transform', `translate(${round1(node.cx - node.width / 2)}, ${round1(node.cy - node.height / 2)})`);
        continue;
      }
      const note = scene.notes.get(id);
      if (note) {
        note.cx = pt.x;
        note.cy = pt.y;
        note.moved = true;
        note.el.setAttribute('transform', `translate(${round1(note.cx - note.width / 2)}, ${round1(note.cy - note.height / 2)})`);
        continue;
      }
      const cluster = scene.clusters.get(id);
      if (cluster && cluster.isEmpty) {
        cluster.rect = {
          x: round1(pt.x - cluster.rect.width / 2),
          y: round1(pt.y - cluster.rect.height / 2),
          width: cluster.rect.width,
          height: cluster.rect.height
        };
        cluster.moved = true;
      }
    }

    this.waypointsByEdge.clear();
    if (layout.edges) {
      for (const [key, edgeLayout] of Object.entries(layout.edges)) {
        if (edgeLayout.waypoints && edgeLayout.waypoints.length > 0) {
          this.waypointsByEdge.set(key, edgeLayout.waypoints.map(p => ({ x: p.x, y: p.y })));
        }
      }
    }

    recomputeClustersBottomUp(scene);
    updateSceneEdgesAndHandles(scene, this.waypointsByEdge, null);
    updateNoteLinks(scene);
    expandViewBoxToFit(scene);
  }

  public getCurrentLayout(): LucivoDiagramLayoutV1 | null {
    const nodes: Record<string, Point> = {};
    for (const n of this.primaryScene.nodes.values()) {
      if (n.moved) {
        nodes[n.id] = { x: round1(n.cx), y: round1(n.cy) };
      }
    }
    for (const note of this.primaryScene.notes.values()) {
      if (note.moved) {
        nodes[note.id] = { x: round1(note.cx), y: round1(note.cy) };
      }
    }
    for (const c of this.primaryScene.clusters.values()) {
      if (c.isEmpty && c.moved) {
        nodes[c.id] = {
          x: round1(c.rect.x + c.rect.width / 2),
          y: round1(c.rect.y + c.rect.height / 2)
        };
      }
    }
    const edges: Record<string, LucivoEdgeLayoutV1> = {};
    for (const [key, wps] of this.waypointsByEdge.entries()) {
      if (wps.length > 0) {
        edges[key] = { waypoints: wps.map(p => ({ x: round1(p.x), y: round1(p.y) })) };
      }
    }
    if (Object.keys(nodes).length === 0 && Object.keys(edges).length === 0) return null;
    return {
      v: 1,
      diagram: 'plantuml-package',
      nodes,
      ...(Object.keys(edges).length > 0 ? { edges } : {})
    };
  }

  private syncSecondaryScene(sourceIsExpand: boolean): void {
    const layout = this.getCurrentLayout();
    const targetScene = sourceIsExpand ? this.primaryScene : this.expandScene;
    if (!targetScene) return;

    // 初期状態へ戻してから適用
    this.resetScenePositionsOnly(targetScene);
    if (layout) {
      this.applyLayoutToScene(targetScene, layout);
    }
  }

  private resetScenePositionsOnly(scene: PkgSceneGraph): void {
    for (const n of scene.nodes.values()) {
      n.cx = n.initialCx;
      n.cy = n.initialCy;
      n.moved = false;
      n.el.setAttribute('transform', `translate(${round1(n.cx - n.width / 2)}, ${round1(n.cy - n.height / 2)})`);
    }
    for (const note of scene.notes.values()) {
      note.cx = note.initialCx;
      note.cy = note.initialCy;
      note.moved = false;
      note.el.setAttribute('transform', `translate(${round1(note.cx - note.width / 2)}, ${round1(note.cy - note.height / 2)})`);
    }
    for (const c of scene.clusters.values()) {
      c.rect = { ...c.initialRect };
      c.moved = false;
      applyClusterRectToDom(c);
    }
    scene.svgEl.setAttribute(
      'viewBox',
      `${scene.initialViewBox.x} ${scene.initialViewBox.y} ${scene.initialViewBox.width} ${scene.initialViewBox.height}`
    );
    scene.svgEl.setAttribute('width', String(scene.initialViewBox.width));
    scene.svgEl.setAttribute('height', String(scene.initialViewBox.height));
    updateSceneEdgesAndHandles(scene, this.waypointsByEdge, null);
    updateNoteLinks(scene);
  }

  private bindSceneInteractions(scene: PkgSceneGraph, isExpand: boolean): void {
    let dragSnapshotNodes = new Map<string, Point>();
    let dragSnapshotEmptyClusters = new Map<string, BoxRect>();
    let dragSnapshotWaypoints = new Map<string, Point[]>();
    let activeEdgeKey: string | null = null;
    let activeWpIndex = -1;

    const copyPrimaryFromExpand = () => {
      if (!isExpand) return;
      for (const [id, n] of scene.nodes.entries()) {
        const pn = this.primaryScene.nodes.get(id);
        if (pn) {
          pn.cx = n.cx;
          pn.cy = n.cy;
          pn.moved = n.moved;
          pn.el.setAttribute('transform', `translate(${round1(pn.cx - pn.width / 2)}, ${round1(pn.cy - pn.height / 2)})`);
        }
      }
      for (const [id, note] of scene.notes.entries()) {
        const pnote = this.primaryScene.notes.get(id);
        if (pnote) {
          pnote.cx = note.cx;
          pnote.cy = note.cy;
          pnote.moved = note.moved;
          pnote.el.setAttribute('transform', `translate(${round1(pnote.cx - pnote.width / 2)}, ${round1(pnote.cy - pnote.height / 2)})`);
        }
      }
      for (const [id, c] of scene.clusters.entries()) {
        const pc = this.primaryScene.clusters.get(id);
        if (pc && pc.isEmpty) {
          pc.rect = { ...c.rect };
          pc.moved = c.moved;
        }
      }
      recomputeClustersBottomUp(this.primaryScene);
      updateSceneEdgesAndHandles(this.primaryScene, this.waypointsByEdge, null);
      updateNoteLinks(this.primaryScene);
      expandViewBoxToFit(this.primaryScene);
    };

    bindGenericCanvasDrag(scene.svgEl, {
      resolveTarget(rawTarget: Element): CanvasDragTarget | null {
        const handle = rawTarget.closest('[data-lucivo-edge-handle]');
        if (handle) {
          const key = handle.getAttribute('data-lucivo-edge-handle') || '';
          const idx = parseInt(handle.getAttribute('data-lucivo-wp-index') || '0', 10);
          if (key) return { kind: 'edge-handle', id: key, waypointIndex: idx };
        }
        const edgeHit = rawTarget.closest('[data-lucivo-edge-hit]');
        if (edgeHit) {
          const key = edgeHit.getAttribute('data-lucivo-edge-hit') || '';
          if (key) return { kind: 'edge', id: key };
        }
        const noteEl = rawTarget.closest('g.puml-note[data-lucivo-note-id]');
        if (noteEl) {
          const id = noteEl.getAttribute('data-lucivo-note-id') || '';
          if (id) return { kind: 'node', id };
        }
        const nodeEl = rawTarget.closest('g.puml-pkg-node[data-lucivo-node-id]');
        if (nodeEl) {
          const id = nodeEl.getAttribute('data-lucivo-node-id') || '';
          if (id) return { kind: 'node', id };
        }
        const clusterDrag = rawTarget.closest('[data-lucivo-cluster-drag]');
        if (clusterDrag) {
          const id = clusterDrag.getAttribute('data-lucivo-cluster-drag') || '';
          if (id) return { kind: 'cluster', id };
        }
        return null;
      },

      onDragStart: (target, startSvg) => {
        dragSnapshotNodes = new Map();
        dragSnapshotEmptyClusters = new Map();
        dragSnapshotWaypoints = new Map();
        activeEdgeKey = null;
        activeWpIndex = -1;

        if (target.kind === 'node') {
          const n = scene.nodes.get(target.id);
          if (n) {
            dragSnapshotNodes.set(n.id, { x: n.cx, y: n.cy });
          } else {
            const note = scene.notes.get(target.id);
            if (note) dragSnapshotNodes.set(note.id, { x: note.cx, y: note.cy });
          }
        } else if (target.kind === 'cluster') {
          const desc = collectDescendantIds(scene, target.id);
          for (const nid of desc.nodeIds) {
            const n = scene.nodes.get(nid);
            if (n) dragSnapshotNodes.set(n.id, { x: n.cx, y: n.cy });
          }
          for (const ecid of desc.emptyClusterIds) {
            const ec = scene.clusters.get(ecid);
            if (ec) dragSnapshotEmptyClusters.set(ecid, { ...ec.rect });
          }
          for (const edge of scene.edges) {
            const wps = this.waypointsByEdge.get(edge.key);
            if (!wps || wps.length === 0) continue;
            const srcInside = desc.nodeIds.includes(edge.srcId) || desc.allClusterIds.has(edge.srcId);
            const dstInside = desc.nodeIds.includes(edge.dstId) || desc.allClusterIds.has(edge.dstId);
            if (srcInside && dstInside) {
              dragSnapshotWaypoints.set(edge.key, wps.map(p => ({ ...p })));
            }
          }
        } else if (target.kind === 'edge') {
          activeEdgeKey = target.id;
          const existing = this.waypointsByEdge.get(target.id) || [];
          const next = [...existing, { x: round1(startSvg.x), y: round1(startSvg.y) }];
          activeWpIndex = next.length - 1;
          this.waypointsByEdge.set(target.id, next);
          dragSnapshotWaypoints.set(target.id, next.map(p => ({ ...p })));
        } else if (target.kind === 'edge-handle') {
          activeEdgeKey = target.id;
          activeWpIndex = target.waypointIndex ?? 0;
          const existing = this.waypointsByEdge.get(target.id) || [];
          dragSnapshotWaypoints.set(target.id, existing.map(p => ({ ...p })));
        }
      },

      onDragMove: (target, deltaSvg) => {
        if (target.kind === 'node') {
          const n = scene.nodes.get(target.id);
          const orig = dragSnapshotNodes.get(target.id);
          if (n && orig) {
            n.cx = round1(orig.x + deltaSvg.x);
            n.cy = round1(orig.y + deltaSvg.y);
            n.moved = true;
            n.el.setAttribute('transform', `translate(${round1(n.cx - n.width / 2)}, ${round1(n.cy - n.height / 2)})`);
            recomputeClustersBottomUp(scene);
            updateSceneEdgesAndHandles(scene, this.waypointsByEdge, null);
            updateNoteLinks(scene);
            return;
          }
          const note = scene.notes.get(target.id);
          if (note && orig) {
            note.cx = round1(orig.x + deltaSvg.x);
            note.cy = round1(orig.y + deltaSvg.y);
            note.moved = true;
            note.el.setAttribute('transform', `translate(${round1(note.cx - note.width / 2)}, ${round1(note.cy - note.height / 2)})`);
            updateNoteLinks(scene);
          }
        } else if (target.kind === 'cluster') {
          for (const [nid, orig] of dragSnapshotNodes.entries()) {
            const n = scene.nodes.get(nid);
            if (!n) continue;
            n.cx = round1(orig.x + deltaSvg.x);
            n.cy = round1(orig.y + deltaSvg.y);
            n.moved = true;
            n.el.setAttribute('transform', `translate(${round1(n.cx - n.width / 2)}, ${round1(n.cy - n.height / 2)})`);
          }
          for (const [ecid, origRect] of dragSnapshotEmptyClusters.entries()) {
            const ec = scene.clusters.get(ecid);
            if (!ec) continue;
            ec.rect = {
              x: round1(origRect.x + deltaSvg.x),
              y: round1(origRect.y + deltaSvg.y),
              width: origRect.width,
              height: origRect.height
            };
            ec.moved = true;
          }
          for (const [ekey, origWps] of dragSnapshotWaypoints.entries()) {
            this.waypointsByEdge.set(
              ekey,
              origWps.map(p => ({ x: round1(p.x + deltaSvg.x), y: round1(p.y + deltaSvg.y) }))
            );
          }
          recomputeClustersBottomUp(scene);
          updateSceneEdgesAndHandles(scene, this.waypointsByEdge, null);
          updateNoteLinks(scene);
        } else if ((target.kind === 'edge' || target.kind === 'edge-handle') && activeEdgeKey && activeWpIndex >= 0) {
          const origWps = dragSnapshotWaypoints.get(activeEdgeKey);
          if (!origWps || !origWps[activeWpIndex]) return;
          const next = origWps.map((p, idx) =>
            idx === activeWpIndex ? { x: round1(p.x + deltaSvg.x), y: round1(p.y + deltaSvg.y) } : { ...p }
          );
          this.waypointsByEdge.set(activeEdgeKey, next);
          updateSceneEdgesAndHandles(scene, this.waypointsByEdge, activeEdgeKey);
        }
      },

      onDragCommit: () => {
        expandViewBoxToFit(scene);
        if (isExpand) {
          copyPrimaryFromExpand();
        } else {
          this.syncSecondaryScene(false);
        }
        this.markEdited();
      }
    });

    // ダブルクリックでエッジ経由点の追加・削除
    scene.svgEl.addEventListener('dblclick', (ev: MouseEvent) => {
      const rawTarget = ev.target as Element | null;
      if (!rawTarget) return;
      const handle = rawTarget.closest('[data-lucivo-edge-handle]');
      if (handle) {
        ev.preventDefault();
        ev.stopPropagation();
        const key = handle.getAttribute('data-lucivo-edge-handle') || '';
        const idx = parseInt(handle.getAttribute('data-lucivo-wp-index') || '-1', 10);
        const wps = this.waypointsByEdge.get(key);
        if (wps && idx >= 0 && idx < wps.length) {
          wps.splice(idx, 1);
          if (wps.length === 0) this.waypointsByEdge.delete(key);
          updateSceneEdgesAndHandles(scene, this.waypointsByEdge, null);
          if (isExpand) copyPrimaryFromExpand();
          else this.syncSecondaryScene(false);
          this.markEdited();
        }
        return;
      }

      const edgeHit = rawTarget.closest('[data-lucivo-edge-hit]');
      if (edgeHit) {
        ev.preventDefault();
        ev.stopPropagation();
        const key = edgeHit.getAttribute('data-lucivo-edge-hit') || '';
        const pt = clientPointToSvgPoint(scene.svgEl, { x: ev.clientX, y: ev.clientY });
        const wps = this.waypointsByEdge.get(key) || [];
        wps.push({ x: round1(pt.x), y: round1(pt.y) });
        this.waypointsByEdge.set(key, wps);
        updateSceneEdgesAndHandles(scene, this.waypointsByEdge, key);
        if (isExpand) copyPrimaryFromExpand();
        else this.syncSecondaryScene(false);
        this.markEdited();
      }
    });
  }

  private markEdited(): void {
    const layout = this.getCurrentLayout();
    this.dirty = true;
    this.hasManualLayout = Boolean(layout);
    if (layout) {
      sessionEdits.set(this.options.sessionKey, layout);
    } else {
      sessionEdits.delete(this.options.sessionKey);
    }
    this.renderActionBar(this.barEl);
    if (this.expandBarEl) this.renderActionBar(this.expandBarEl);
    this.options.onSvgMutated?.(this.primaryScene.svgEl, this.hasManualLayout);
  }

  public async applyInlineMarkdown(): Promise<boolean> {
    const layout = this.getCurrentLayout();
    const nextCode = upsertPlantUmlInlineLayoutComment(this.options.code, layout);
    if (!this.options.onApplyInlineMarkdown) return false;
    const ok = await this.options.onApplyInlineMarkdown(this.options.code, nextCode);
    if (ok) {
      this.options.code = nextCode;
      this.dirty = false;
      this.renderActionBar(this.barEl);
      if (this.expandBarEl) this.renderActionBar(this.expandBarEl);
    }
    return ok;
  }

  public exportLayoutJson(): void {
    const fileName = this.options.layoutPath
      ? (this.options.layoutPath.split(/[\\/]/).pop() || deriveLucivoLayoutFileName(this.options.documentFileName))
      : deriveLucivoLayoutFileName(this.options.documentFileName);

    const merged: Record<string, LucivoDiagramLayoutV1> = {
      ...parseExternalLayoutBundle(this.options.externalLayoutJson)
    };
    const key = this.options.diagramId || `diagram-${this.options.diagramIndex ?? 0}`;
    const current = this.getCurrentLayout();
    if (current) {
      merged[key] = current;
    }
    const json = serializeExternalLayoutBundle(merged);
    downloadBlob(json, fileName, 'application/json;charset=utf-8');
  }

  public resetLayout(): void {
    this.waypointsByEdge.clear();
    sessionEdits.delete(this.options.sessionKey);
    this.resetScenePositionsOnly(this.primaryScene);
    if (this.expandScene) {
      this.resetScenePositionsOnly(this.expandScene);
    }
    this.hasManualLayout = false;
    this.dirty = false;
    this.renderActionBar(this.barEl);
    if (this.expandBarEl) this.renderActionBar(this.expandBarEl);
    this.options.onSvgMutated?.(this.primaryScene.svgEl, false);
  }

  private renderActionBar(barEl: HTMLElement): void {
    if (!this.hasManualLayout && !this.dirty) {
      barEl.innerHTML = '';
      barEl.classList.add('hidden');
      return;
    }
    barEl.classList.remove('hidden');

    const badgeLabel = uiText('手動レイアウト', 'Manual layout');
    const applyLabel = this.options.isVscode
      ? uiText('エディタに反映', 'Apply to editor')
      : uiText('Markdown に反映', 'Apply to Markdown');
    const saveJsonLabel = uiText('JSON 保存', 'Save JSON');
    const resetLabel = uiText('配置リセット', 'Reset layout');

    barEl.innerHTML = [
      `<span class="mermaid-layout-badge">${escapeHtml(badgeLabel)}</span>`,
      `<button type="button" class="tool-btn mermaid-layout-apply-btn">${escapeHtml(applyLabel)}</button>`,
      `<button type="button" class="tool-btn mermaid-layout-json-btn">${escapeHtml(saveJsonLabel)}</button>`,
      `<button type="button" class="tool-btn mermaid-layout-reset-btn">${escapeHtml(resetLabel)}</button>`
    ].join('');

    barEl.querySelector('.mermaid-layout-apply-btn')?.addEventListener('click', () => {
      void this.applyInlineMarkdown();
    });
    barEl.querySelector('.mermaid-layout-json-btn')?.addEventListener('click', () => {
      this.exportLayoutJson();
    });
    barEl.querySelector('.mermaid-layout-reset-btn')?.addEventListener('click', () => {
      this.resetLayout();
    });
  }

  public mountExpandModal(
    zoomBarEl: HTMLElement,
    zoomCanvasEl: HTMLElement,
    onReady?: (svgEl: SVGSVGElement) => void
  ): void {
    this.expandBarEl = zoomBarEl;
    zoomCanvasEl.innerHTML = this.primaryScene.svgEl.outerHTML;
    const zoomSvg = zoomCanvasEl.querySelector<SVGSVGElement>(':scope > svg');
    if (!zoomSvg) return;

    // 初期状態スナップショットを primary から引き継ぐ
    zoomSvg.removeAttribute('data-lucivo-drag-bound');
    const expandScene = buildPkgSceneGraph(zoomSvg);
    // initialCx/Cy と initialRect を primaryScene の初期値で揃える
    for (const [id, pn] of this.primaryScene.nodes.entries()) {
      const en = expandScene.nodes.get(id);
      if (en) {
        en.initialCx = pn.initialCx;
        en.initialCy = pn.initialCy;
        en.moved = pn.moved;
      }
    }
    for (const [id, pnote] of this.primaryScene.notes.entries()) {
      const enote = expandScene.notes.get(id);
      if (enote) {
        enote.initialCx = pnote.initialCx;
        enote.initialCy = pnote.initialCy;
        enote.moved = pnote.moved;
      }
    }
    for (const [id, pc] of this.primaryScene.clusters.entries()) {
      const ec = expandScene.clusters.get(id);
      if (ec) {
        ec.initialRect = { ...pc.initialRect };
        ec.moved = pc.moved;
      }
    }
    expandScene.initialViewBox = { ...this.primaryScene.initialViewBox };
    this.expandScene = expandScene;
    this.bindSceneInteractions(expandScene, true);
    this.renderActionBar(zoomBarEl);
    onReady?.(zoomSvg);
  }
}

const sessionEdits = new Map<string, LucivoDiagramLayoutV1>();
const controllerByFrame = new WeakMap<HTMLElement, PlantUmlPackageLayoutController>();

export function mountPlantUmlPackageManualLayout(
  options: MountPlantUmlPackageLayoutOptions
): PlantUmlPackageLayoutController {
  const ctrl = new PlantUmlPackageLayoutController(options);
  controllerByFrame.set(options.frameEl, ctrl);
  return ctrl;
}

export function getPlantUmlControllerForFrame(frameEl: HTMLElement): PlantUmlPackageLayoutController | null {
  return controllerByFrame.get(frameEl) || null;
}

export function clearPlantUmlSessionEdits(): void {
  sessionEdits.clear();
}
