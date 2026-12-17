/* ==========================================================================
   Mermaid flowchart / graph 図種アダプタ（ARC-MERMAID-008, DD-MERMAID-101）
   ========================================================================== */
import type { EdgeCurveKind, MermaidDiagramAdapter, NodeShapeKind } from '../../layout-core/types';

export const flowchartAdapter: MermaidDiagramAdapter = {
  kind: 'flowchart',
  edgeSelector: 'path.flowchart-link',
  supportsClusters: true,
  defaultCurve: 'step',
  clusterPadding: { top: 32, right: 24, bottom: 24, left: 24 },
  shouldForceVerticalEnds(_curve: EdgeCurveKind): boolean {
    return false;
  },
  detectNodeShape(nodeEl: Element): NodeShapeKind {
    if (nodeEl.querySelector(':scope > circle')) return 'circle';
    if (nodeEl.querySelector(':scope > ellipse')) return 'ellipse';
    const poly = nodeEl.querySelector(':scope > polygon');
    if (poly) {
      const pts = (poly.getAttribute('points') || '').trim().split(/\s+/).filter(Boolean);
      if (pts.length === 4) return 'diamond';
    }
    const rect = nodeEl.querySelector(':scope > rect');
    if (rect) {
      const rx = parseFloat(rect.getAttribute('rx') || '0');
      const h = parseFloat(rect.getAttribute('height') || '0');
      if (rx >= h * 0.4 && h > 0) return 'stadium';
    }
    return 'rect';
  }
};
