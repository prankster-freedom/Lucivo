/* ==========================================================================
   Mermaid erDiagram 図種アダプタ（ARC-MERMAID-008, DD-MERMAID-101）
   ========================================================================== */
import type { EdgeCurveKind, MermaidDiagramAdapter, NodeShapeKind } from '../../layout-core/types';

export const erAdapter: MermaidDiagramAdapter = {
  kind: 'er',
  edgeSelector: 'path.relationshipLine',
  supportsClusters: false,
  defaultCurve: 'smooth',
  clusterPadding: { top: 24, right: 20, bottom: 20, left: 20 },
  shouldForceVerticalEnds(_curve: EdgeCurveKind): boolean {
    return false;
  },
  detectNodeShape(_nodeEl: Element): NodeShapeKind {
    return 'rect';
  }
};
