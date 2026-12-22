/* ==========================================================================
   図表サブシステム 4 軸直交アーキテクチャ共通契約（ARC-MERMAID-007〜009）
   ・軸1（構文認識）: DiagramDetector 契約
   ・軸2（レイアウト調整・永続化）: DiagramLayoutBridge 契約
   ・軸3（スタイル・トーン装飾）: ClusterDecorationSync 契約
   ・軸4（描画パイプライン統合）: DiagramEngineDriver 契約
   ========================================================================== */

export type DiagramKind = 'mermaid' | 'structurizr' | 'plantuml' | 'gitgraph';

export interface DiagramMetadata {
  initialViewKey?: string;
  layoutPath?: string;
  diagramId?: string;
  plantUmlKind?: 'usecase' | 'package';
  gitGraphMode?: 'mermaid' | 'commands';
  gitGraphMainBranch?: string;
}

export interface DetectedDiagram {
  kind: DiagramKind;
  code: string;
  hashSeed: string;
  meta: DiagramMetadata;
}

export interface DiagramDetector {
  readonly id: string;
  detect(rawLang: string | undefined | null, rawCode: string): DetectedDiagram | null;
}

export interface ClusterBoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ClusterDecorationSync {
  syncClusterDecorations(clusterEl: Element, rect: ClusterBoxRect): void;
}

export interface DiagramMountCallbacks {
  onRendered?: (svgEl: SVGSVGElement) => void;
  onLayoutChanged?: (svgEl: SVGSVGElement, isManual: boolean) => void;
}

export interface DiagramEngineDriver {
  readonly kind: DiagramKind;
  readonly lazyLibraryKey?: string;
  computeCacheHash(code: string, meta: DiagramMetadata, envSig: string): string;
  serializeExportSvg?(svgEl: SVGSVGElement): string;
}
