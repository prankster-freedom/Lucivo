/* ==========================================================================
   Git グラフ独自レンダリング エントリーポイント（#561）
   ========================================================================== */
import { evaluateGitOps } from './engine';
import { isMermaidGitGraph, parseMermaidGitGraph } from './mermaid-parser';
import { parseGitCommandInfoString } from './info-string';
import { evaluateGitCommandSnapshots, parseGitCommands } from './command-parser';
import { computeGitGraphLayoutHints, renderGitGraphSvg, resolveGitGraphPalette } from './renderer';
import {
  disposeAllGitGraphPlayers,
  disposeGitGraphPlayer,
  mountGitGraphPlayer
} from './step-player';
import type { GitGraphDisplayOptions } from './types';

export { isMermaidGitGraph, parseMermaidGitGraph };
export { parseGitCommandInfoString };
export type { GitCommandInfoString } from './info-string';
export { parseGitCommands, evaluateGitCommandSnapshots };
export { createInitialGitState, applyGitOp, evaluateGitOps } from './engine';
export { renderGitGraphSvg, resolveGitGraphPalette, computeGitGraphLayoutHints };
export { mountGitGraphPlayer, disposeGitGraphPlayer, disposeAllGitGraphPlayers };
export type { MountGitGraphPlayerParams } from './step-player';
export type {
  GitCommandParseResult,
  GitCommandPhase,
  GitCommandStep,
  GitCommit,
  GitCommitKind,
  GitGraphDisplayOptions,
  GitGraphLayoutHints,
  GitGraphOp,
  GitGraphPalette,
  GitGraphParseResult,
  GitGraphState,
  GitHeadState
} from './types';

export const DEFAULT_GIT_GRAPH_OPTIONS: GitGraphDisplayOptions = {
  showHead: true,
  showCommitId: true,
  showOrphans: true
};

export function renderMermaidGitGraphToSvg(
  code: string,
  options: GitGraphDisplayOptions,
  isVisual: boolean
): { svg: string; errors: string[] } {
  const parsed = parseMermaidGitGraph(code);
  const st = evaluateGitOps(parsed.ops, parsed.mainBranchName);
  const palette = resolveGitGraphPalette(isVisual);
  const svg = renderGitGraphSvg(st, options, palette, options.showOrphans !== false);
  return { svg, errors: parsed.errors };
}
