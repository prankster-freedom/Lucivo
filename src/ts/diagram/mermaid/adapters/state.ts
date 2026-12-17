/* ==========================================================================
   Mermaid stateDiagram / stateDiagram-v2 図種アダプタ（ARC-MERMAID-008, DD-MERMAID-101）
   ========================================================================== */
import type { EdgeCurveKind, MermaidDiagramAdapter, NodeShapeKind } from '../../layout-core/types';

export const stateAdapter: MermaidDiagramAdapter = {
  kind: 'state',
  edgeSelector: 'path.transition',
  supportsClusters: true,
  defaultCurve: 'smooth',
  clusterPadding: { top: 36, right: 22, bottom: 22, left: 22 },
  shouldForceVerticalEnds(_curve: EdgeCurveKind): boolean {
    return false;
  },
  detectNodeShape(nodeEl: Element): NodeShapeKind {
    if (nodeEl.querySelector('circle.state-start, circle.state-end, circle')) return 'circle';
    if (nodeEl.querySelector(':scope > polygon.state-start, :scope > polygon')) return 'diamond';
    return 'rect';
  }
};
