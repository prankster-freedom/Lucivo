/* ==========================================================================
   Mermaid 4 図種アダプタレジストリ（ARC-MERMAID-008, DD-MERMAID-102）
   ・flowchart / state / class / er 各アダプタの解決を一元化
   ========================================================================== */
import type { MermaidDiagramAdapter } from '../../layout-core/types';
import type { MermaidEditableKind } from '../stamp';
import { flowchartAdapter } from './flowchart';
import { stateAdapter } from './state';
import { classAdapter } from './class';
import { erAdapter } from './er';

export const MERMAID_ADAPTERS: Record<MermaidEditableKind, MermaidDiagramAdapter> = {
  flowchart: flowchartAdapter,
  state: stateAdapter,
  class: classAdapter,
  er: erAdapter
};

export function getMermaidAdapter(kind: MermaidEditableKind | null | undefined): MermaidDiagramAdapter | null {
  if (!kind) return null;
  return MERMAID_ADAPTERS[kind] || null;
}
