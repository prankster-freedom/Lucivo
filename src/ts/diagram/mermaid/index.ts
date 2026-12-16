/* ==========================================================================
   Mermaid 手動レイアウト遅延バンドル エントリポイント（js/mermaid-layout.js）
   （ARC-MERMAID-008, DD-MERMAID-101〜105）
   ========================================================================== */
import {
  clearMermaidLayoutSessionEdits,
  getMermaidLayoutController,
  mountMermaidLayoutBlock
} from './controller';
import {
  parseExternalLayoutJson,
  parseInlineLayoutComment,
  replaceMermaidBlockInMarkdown,
  serializeExternalLayoutJson,
  upsertInlineLayoutComment
} from '../layout-core/persistence';

const api = {
  mountBlock: mountMermaidLayoutBlock,
  getControllerForFrame: getMermaidLayoutController,
  clearSessionEdits: clearMermaidLayoutSessionEdits,
  parseInlineLayoutComment,
  upsertInlineLayoutComment,
  parseExternalLayoutJson,
  serializeExternalLayoutJson,
  replaceMermaidBlockInMarkdown
};

if (typeof window !== 'undefined') {
  (window as any).LucivoMermaidLayout = api;
}

export default api;
export {
  mountMermaidLayoutBlock,
  getMermaidLayoutController,
  clearMermaidLayoutSessionEdits,
  parseInlineLayoutComment,
  upsertInlineLayoutComment,
  parseExternalLayoutJson,
  serializeExternalLayoutJson,
  replaceMermaidBlockInMarkdown
};
