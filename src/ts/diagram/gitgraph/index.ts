/* ==========================================================================
   Git グラフ独自レンダリング エントリーポイント（#561）
   ========================================================================== */
import { evaluateGitOps } from './engine';
import { isMermaidGitGraph, parseMermaidGitGraph } from './mermaid-parser';
import { renderGitGraphSvg, resolveGitGraphPalette } from './renderer';
import type { GitGraphDisplayOptions } from './types';

export { isMermaidGitGraph, parseMermaidGitGraph };
export { createInitialGitState, applyGitOp, evaluateGitOps } from './engine';
export { renderGitGraphSvg, resolveGitGraphPalette } from './renderer';
export type {
  GitCommit,
  GitCommitKind,
  GitGraphDisplayOptions,
  GitGraphOp,
  GitGraphPalette,
  GitGraphParseResult,
  GitGraphState,
  GitHeadState
} from './types';

export const DEFAULT_GIT_GRAPH_OPTIONS: GitGraphDisplayOptions = {
  showHead: true,
  showCommitId: true
};

export function renderMermaidGitGraphToSvg(
  code: string,
  options: GitGraphDisplayOptions,
  isVisual: boolean
): { svg: string; errors: string[] } {
  const parsed = parseMermaidGitGraph(code);
  const st = evaluateGitOps(parsed.ops, parsed.mainBranchName);
  const palette = resolveGitGraphPalette(isVisual);
  const svg = renderGitGraphSvg(st, options, palette, true);
  return { svg, errors: parsed.errors };
}
