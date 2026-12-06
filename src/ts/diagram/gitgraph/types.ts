/* ==========================================================================
   Git グラフ共通データモデル（Phase 1: Mermaid gitGraph / Phase 2: Git コマンド列共用）
   ========================================================================== */

export type GitCommitKind = 'NORMAL' | 'MERGE' | 'REVERSE' | 'HIGHLIGHT' | 'CHERRY_PICK';

export type GitGraphMergeKind = 'ff' | 'ff-only' | 'ff-only-rejected' | 'no-ff' | 'three-way';

export interface GitGraphStepEvent {
  type: 'merge';
  mergeKind: GitGraphMergeKind;
  branch: string;
  commitId?: string;
}

export type GitGraphOp =
  | {
      type: 'commit';
      id?: string;
      tag?: string;
      kind?: GitCommitKind;
    }
  | {
      type: 'branch';
      name: string;
      order?: number;
      switchTo?: boolean;
    }
  | {
      type: 'checkout';
      target: string;
    }
  | {
      type: 'delete-branch';
      name: string;
    }
  | {
      type: 'merge';
      branch: string;
      noFf?: boolean;
      ffOnly?: boolean;
      id?: string;
      tag?: string;
      kind?: GitCommitKind;
    }
  | {
      type: 'cherry-pick';
      sourceId: string;
      parentId?: string;
      id?: string;
      tag?: string;
    }
  | {
      type: 'rebase';
      onto: string;
    }
  | {
      type: 'tag';
      name: string;
      target?: string;
    }
  | {
      type: 'reset';
      target: string;
    };

export interface GitCommit {
  id: string;
  parents: string[];
  kind: GitCommitKind;
  track: number;
  cherrySource?: string;
}

export type GitHeadState =
  | { type: 'branch'; ref: string }
  | { type: 'detached'; commitId: string };

export interface GitGraphState {
  commits: GitCommit[];
  branches: Record<string, string>;
  tags: Record<string, string[]>;
  head: GitHeadState;
  branchTrack: Record<string, number>;
  branchOrder: Record<string, number>;
  mainBranchName: string;
  nextId: number;
  nextTrack: number;
  lastEvent?: GitGraphStepEvent;
}

export interface GitGraphDisplayOptions {
  showHead: boolean;
  showCommitId: boolean;
  showOrphans?: boolean;
}

export interface GitGraphLayoutHints {
  fixedTracks?: number[];
  minWidth?: number;
  minHeight?: number;
}

export interface GitGraphPalette {
  canvasBg: string;
  cardBg: string;
  text: string;
  mutedText: string;
  border: string;
  guideLine: string;
  headBg: string;
  headText: string;
  tagBg: string;
  tagBorder: string;
  tagText: string;
  highlightRing: string;
  tracks: string[];
}

export interface GitGraphParseResult {
  ops: GitGraphOp[];
  mainBranchName: string;
  errors: string[];
}

export interface GitCommandStep {
  index: number;
  lineNumber: number;
  rawCommand: string;
  op: GitGraphOp;
}

export interface GitCommandPhase {
  index: number;
  title?: string;
  startStep: number;
  endStep: number;
  commands: string[];
}

export interface GitCommandParseResult {
  steps: GitCommandStep[];
  phases: GitCommandPhase[];
  mainBranchName: string;
  errors: string[];
  warnings: string[];
}

