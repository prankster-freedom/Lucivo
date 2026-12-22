/* ==========================================================================
   汎用手動レイアウト・幾何・永続化 型定義（ARC-MERMAID-008, DD-MERMAID-101〜104）
   ========================================================================== */
import type { ClusterBoxRect } from '../core/contracts';
import type { MermaidEditableKind } from '../mermaid/stamp';

export interface Point {
  x: number;
  y: number;
}

export interface BoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type NodeShapeKind = 'rect' | 'stadium' | 'diamond' | 'circle' | 'ellipse';
export type EdgeCurveKind = 'step' | 'smooth' | 'straight';

export interface LucivoEdgeLayoutV1 {
  waypoints: Point[];
}

export type DiagramLayoutKind = MermaidEditableKind | 'plantuml-package';

export interface LucivoDiagramLayoutV1 {
  v: 1;
  diagram?: DiagramLayoutKind;
  nodes: Record<string, Point>;
  edges?: Record<string, LucivoEdgeLayoutV1>;
}

export interface LucivoDiagramLayoutBundleV1 {
  v: 1;
  diagrams: Record<string, LucivoDiagramLayoutV1>;
}

export interface ClusterPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface MermaidDiagramAdapter {
  readonly kind: MermaidEditableKind;
  readonly edgeSelector: string;
  readonly supportsClusters: boolean;
  readonly defaultCurve: EdgeCurveKind;
  readonly clusterPadding: ClusterPadding;
  /** クラス図の直角（step）など、マーカー端点を垂直出入りさせる必要があるか */
  shouldForceVerticalEnds(curve: EdgeCurveKind): boolean;
  detectNodeShape(nodeEl: Element): NodeShapeKind;
}

export interface LayoutNodeState {
  id: string;
  el: SVGGElement;
  shape: NodeShapeKind;
  /** ルート SVG 座標系での中心座標 */
  cx: number;
  cy: number;
  /** 初期（Mermaid 自動配置時）の中心座標 */
  initialCx: number;
  initialCy: number;
  /** ノード自身のローカル原点に対する親グループの累積オフセット */
  parentOffsetX: number;
  parentOffsetY: number;
  width: number;
  height: number;
  /** ローカル座標系における中心と図形中心の補正 */
  localCenterOffsetX: number;
  localCenterOffsetY: number;
  clusterIds: string[];
  moved: boolean;
}

export interface LayoutClusterState {
  id: string;
  el: SVGGElement;
  parentOffsetX: number;
  parentOffsetY: number;
  initialRect: ClusterBoxRect;
  rect: ClusterBoxRect;
  childNodeIds: string[];
  childClusterIds: string[];
}

export interface LayoutEdgeState {
  key: string;
  index: number;
  pathEl: SVGPathElement;
  labelEl: SVGGElement | null;
  srcId: string | null;
  dstId: string | null;
  initialD: string;
  initialLabelTransform: string | null;
  hasTextLabel: boolean;
  hasMarkerStart: boolean;
  hasMarkerEnd: boolean;
}
