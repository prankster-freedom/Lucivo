/* ==========================================================================
   Visual 7 スタイル SVG 装飾ファサード（後方互換レイヤー）
   実体は src/ts/diagram/styles/{theme-tokens,style-profiles,diagram-decorators}.ts へ分離済み（ARC-MERMAID-009, DD-MERMAID-106）
   ========================================================================== */
export { addVisualDefs, resolveContrastTextColor } from './styles/theme-tokens';
export {
  syncClusterDecorations,
  decorateVisualShapes,
  decorateVisualCardNode,
  decorateVisualCards,
  decorateVisualCircles,
  decorateVisualEditorial,
  decorateVisualSwiss,
  decorateVisualSynthwave,
  decorateVisualDeco,
  decorateVisualSequence,
  fixMarkerScale
} from './styles/style-profiles';
export { decorateVisualSvg } from './styles/diagram-decorators';
