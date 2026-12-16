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
  deriveLucivoLayoutFileName,
  parseExternalLayoutBundle,
  parseExternalLayoutJson,
  parseInlineLayoutComment,
  replaceMermaidBlockInMarkdown,
  serializeExternalLayoutBundle,
  serializeExternalLayoutJson,
  upsertInlineLayoutComment
} from '../layout-core/persistence';

const api = {
  mountBlock: mountMermaidLayoutBlock,
  getControllerForFrame: getMermaidLayoutController,
  clearSessionEdits: clearMermaidLayoutSessionEdits,
  deriveLucivoLayoutFileName,
  parseInlineLayoutComment,
  upsertInlineLayoutComment,
  parseExternalLayoutBundle,
  parseExternalLayoutJson,
  serializeExternalLayoutBundle,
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
  deriveLucivoLayoutFileName,
  parseInlineLayoutComment,
  upsertInlineLayoutComment,
  parseExternalLayoutBundle,
  parseExternalLayoutJson,
  serializeExternalLayoutBundle,
  serializeExternalLayoutJson,
  replaceMermaidBlockInMarkdown
};
