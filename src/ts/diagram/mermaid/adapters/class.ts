/* ==========================================================================
   Mermaid classDiagram 図種アダプタ（ARC-MERMAID-008, DD-MERMAID-101, DD-MERMAID-084）
   ・直角（step）選択時はマーカー端点の垂直出入り区間を維持する
   ========================================================================== */
import type { EdgeCurveKind, MermaidDiagramAdapter, NodeShapeKind } from '../../layout-core/types';

export const classAdapter: MermaidDiagramAdapter = {
  kind: 'class',
  edgeSelector: 'path.relation',
  supportsClusters: true,
  defaultCurve: 'step',
  clusterPadding: { top: 32, right: 22, bottom: 22, left: 22 },
  shouldForceVerticalEnds(curve: EdgeCurveKind): boolean {
    return curve === 'step';
  },
  detectNodeShape(_nodeEl: Element): NodeShapeKind {
    return 'rect';
  }
};
