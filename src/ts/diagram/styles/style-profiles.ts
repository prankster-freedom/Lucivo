/* ==========================================================================
   Visual 7 スタイル＋モダン 9 スタイル造形プロファイルとクラスター装飾同期契約
   （ARC-MERMAID-009, DD-MERMAID-106）
   ・スタイルごとのノード/エッジ/クラスター造形を独立モジュールへ分離し、
     本ファイルは後方互換ファサードとして既存公開シンボルをすべて再エクスポートする
   ・syncClusterDecorations() によりレイアウト伸縮層とスタイル装飾層を疎結合に保つ
   ========================================================================== */
export {
  syncClusterDecorations,
  fixMarkerScale
} from './style-primitives';

export {
  decorateVisualShapes,
  decorateVisualCardNode,
  decorateVisualCards,
  decorateVisualCircles,
  decorateVisualEditorial,
  decorateVisualSwiss,
  decorateVisualSynthwave,
  decorateVisualDeco
} from './classic-profiles';

export {
  decorateVisualGlassmorphism,
  decorateVisualBento,
  decorateVisualNeumorphism,
  decorateVisualCyberpunk,
  decorateVisualCottagecore,
  decorateVisualPixel,
  decorateVisualMinimalism,
  decorateVisualJapandi,
  decorateVisualWabisabi
} from './modern-profiles';

export {
  decorateVisualSequence
} from './sequence-profile';
