/* ==========================================================================
   Git 状態遷移エンジン（DAG + 可動ブランチポインタ + HEAD）
   Phase 1（Mermaid gitGraph）と Phase 2（実 Git コマンド列）で共用する。
   ========================================================================== */
import type { GitCommit, GitGraphOp, GitGraphState } from './types';

export function createInitialGitState(mainBranchName = 'main'): GitGraphState {
  return {
    commits: [],
    branches: {},
    tags: {},
    head: { type: 'branch', ref: mainBranchName },
    branchTrack: { [mainBranchName]: 0 },
    branchOrder: { [mainBranchName]: 0 },
    mainBranchName,
    nextId: 1,
    nextTrack: 1
  };
}

export function cloneGitState(st: GitGraphState): GitGraphState {
  const tags: Record<string, string[]> = {};
  for (const [cid, list] of Object.entries(st.tags)) {
    tags[cid] = [...list];
  }
  return {
    commits: st.commits.map(c => ({ ...c, parents: [...c.parents] })),
    branches: { ...st.branches },
    tags,
    head: { ...st.head },
    branchTrack: { ...st.branchTrack },
    branchOrder: { ...st.branchOrder },
    mainBranchName: st.mainBranchName,
    nextId: st.nextId,
    nextTrack: st.nextTrack
  };
}

function ensureBranchTrack(st: GitGraphState, name: string, order?: number): number {
  if (st.branchTrack[name] === undefined) {
    st.branchTrack[name] = st.nextTrack++;
  }
  if (order !== undefined && Number.isFinite(order)) {
    st.branchOrder[name] = order;
  } else if (st.branchOrder[name] === undefined) {
    st.branchOrder[name] = st.branchTrack[name];
  }
  return st.branchTrack[name];
}

export function resolveHeadCommit(st: GitGraphState): string | null {
  if (st.head.type === 'detached') return st.head.commitId;
  return st.branches[st.head.ref] || null;
}

function addTagToCommit(st: GitGraphState, commitId: string, tagName: string): void {
  if (!st.tags[commitId]) st.tags[commitId] = [];
  if (!st.tags[commitId].includes(tagName)) {
    st.tags[commitId].push(tagName);
  }
}

export function isAncestorCommit(st: GitGraphState, ancestorId: string | null, descendantId: string | null): boolean {
  if (!ancestorId || !descendantId) return false;
  if (ancestorId === descendantId) return true;
  const byId = new Map<string, GitCommit>(st.commits.map(c => [c.id, c]));
  const visited = new Set<string>();
  const stack: string[] = [descendantId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === ancestorId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const node = byId.get(cur);
    if (node) {
      for (const p of node.parents) stack.push(p);
    }
  }
  return false;
}

function findMergeBase(st: GitGraphState, idA: string, idB: string): string | null {
  const byId = new Map<string, GitCommit>(st.commits.map(c => [c.id, c]));
  const ancA = new Set<string>();
  const qA: string[] = [idA];
  while (qA.length > 0) {
    const cur = qA.shift()!;
    if (ancA.has(cur)) continue;
    ancA.add(cur);
    const n = byId.get(cur);
    if (n) qA.push(...n.parents);
  }
  const qB: string[] = [idB];
  const visB = new Set<string>();
  while (qB.length > 0) {
    const cur = qB.shift()!;
    if (ancA.has(cur)) return cur;
    if (visB.has(cur)) continue;
    visB.add(cur);
    const n = byId.get(cur);
    if (n) qB.push(...n.parents);
  }
  return null;
}

function getFirstParentRange(st: GitGraphState, baseId: string | null, tipId: string): GitCommit[] {
  const byId = new Map<string, GitCommit>(st.commits.map(c => [c.id, c]));
  const list: GitCommit[] = [];
  let cur: string | null = tipId;
  const guard = new Set<string>();
  while (cur && cur !== baseId && !guard.has(cur)) {
    guard.add(cur);
    const n = byId.get(cur);
    if (!n) break;
    list.push(n);
    cur = n.parents[0] || null;
  }
  return list.reverse();
}

function allocateCommitId(st: GitGraphState, requestedId?: string, prefix = 'C'): string {
  if (requestedId && requestedId.trim()) return requestedId.trim();
  const existing = new Set(st.commits.map(c => c.id));
  let candidate = `${prefix}${st.nextId++}`;
  while (existing.has(candidate)) {
    candidate = `${prefix}${st.nextId++}`;
  }
  return candidate;
}

export function applyGitOp(st: GitGraphState, op: GitGraphOp): GitGraphState {
  const next = cloneGitState(st);

  switch (op.type) {
    case 'commit': {
      const parent = resolveHeadCommit(next);
      const id = allocateCommitId(next, op.id, 'C');
      const track = next.head.type === 'branch' ? ensureBranchTrack(next, next.head.ref) : 0;
      next.commits.push({
        id,
        parents: parent ? [parent] : [],
        kind: op.kind || 'NORMAL',
        track
      });
      if (next.head.type === 'branch') {
        next.branches[next.head.ref] = id;
      } else {
        next.head.commitId = id;
      }
      if (op.tag) addTagToCommit(next, id, op.tag);
      break;
    }

    case 'branch': {
      const cur = resolveHeadCommit(next);
      ensureBranchTrack(next, op.name, op.order);
      if (cur) {
        next.branches[op.name] = cur;
      }
      if (op.switchTo) {
        next.head = { type: 'branch', ref: op.name };
      }
      break;
    }

    case 'checkout': {
      if (next.branches[op.target] !== undefined) {
        next.head = { type: 'branch', ref: op.target };
      } else if (next.commits.some(c => c.id === op.target)) {
        next.head = { type: 'detached', commitId: op.target };
      } else {
        ensureBranchTrack(next, op.target);
        next.head = { type: 'branch', ref: op.target };
      }
      break;
    }

    case 'delete-branch': {
      delete next.branches[op.name];
      break;
    }

    case 'tag': {
      const targetId = op.target || resolveHeadCommit(next);
      if (targetId) addTagToCommit(next, targetId, op.name);
      break;
    }

    case 'merge': {
      const targetTip = next.branches[op.branch];
      const curTip = resolveHeadCommit(next);
      if (!targetTip) break;
      const canFastForward = !op.noFf && isAncestorCommit(next, curTip, targetTip);
      if (op.ffOnly && !canFastForward) {
        // --ff-only 指定時に分岐がある場合はマージを中断し、状態を変更しない
        next.lastEvent = {
          type: 'merge',
          mergeKind: 'ff-only-rejected',
          branch: op.branch
        };
        break;
      }
      if (canFastForward) {
        // 上位ブランチ（より小さいトラック番号）への FF マージ時のみ取り込みコミットをマージ先の水平ラインへ揃える
        // （下流ブランチ pre-production 等が main を FF マージした際に main のコミットを引きずり下ろさない）
        const headTrack =
          next.head.type === 'branch'
            ? ensureBranchTrack(next, next.head.ref)
            : (next.commits.find(c => c.id === curTip)?.track ?? 0);
        const promoted = getFirstParentRange(next, curTip, targetTip);
        for (const c of promoted) {
          if (c.track > headTrack) {
            c.track = headTrack;
          }
        }
        if (next.head.type === 'branch') {
          next.branches[next.head.ref] = targetTip;
        } else {
          next.head.commitId = targetTip;
        }
        if (op.tag) addTagToCommit(next, targetTip, op.tag);
        next.lastEvent = {
          type: 'merge',
          mergeKind: op.ffOnly ? 'ff-only' : 'ff',
          branch: op.branch,
          commitId: targetTip
        };
      } else {
        const id = allocateCommitId(next, op.id, 'M');
        const track = next.head.type === 'branch' ? ensureBranchTrack(next, next.head.ref) : 0;
        const parents = curTip ? (curTip === targetTip ? [curTip] : [curTip, targetTip]) : [targetTip];
        next.commits.push({
          id,
          parents,
          kind: op.kind || 'MERGE',
          track
        });
        if (next.head.type === 'branch') {
          next.branches[next.head.ref] = id;
        } else {
          next.head.commitId = id;
        }
        if (op.tag) addTagToCommit(next, id, op.tag);
        next.lastEvent = {
          type: 'merge',
          mergeKind: op.noFf ? 'no-ff' : 'three-way',
          branch: op.branch,
          commitId: id
        };
      }
      break;
    }

    case 'cherry-pick': {
      const parent = resolveHeadCommit(next);
      const id = allocateCommitId(next, op.id || `${op.sourceId}*`, 'C');
      const track = next.head.type === 'branch' ? ensureBranchTrack(next, next.head.ref) : 0;
      next.commits.push({
        id,
        parents: parent ? [parent] : [],
        kind: 'CHERRY_PICK',
        cherrySource: op.sourceId,
        track
      });
      if (next.head.type === 'branch') {
        next.branches[next.head.ref] = id;
      } else {
        next.head.commitId = id;
      }
      if (op.tag) addTagToCommit(next, id, op.tag);
      break;
    }

    case 'rebase': {
      const ontoTip = next.branches[op.onto];
      const curTip = resolveHeadCommit(next);
      if (!ontoTip || !curTip) break;
      const base = findMergeBase(next, ontoTip, curTip);
      const toReplay = getFirstParentRange(next, base, curTip);
      // FF マージされるまではリベース中のブランチ自身の水平ライン上に配置する
      const targetTrack =
        next.head.type === 'branch'
          ? ensureBranchTrack(next, next.head.ref)
          : (next.commits.find(c => c.id === ontoTip)?.track ?? 0);
      let newParent = ontoTip;
      for (const orig of toReplay) {
        const newId = allocateCommitId(next, `${orig.id}'`, 'C');
        next.commits.push({
          id: newId,
          parents: [newParent],
          kind: orig.kind,
          track: targetTrack
        });
        newParent = newId;
      }
      if (next.head.type === 'branch') {
        next.branches[next.head.ref] = newParent;
      } else {
        next.head.commitId = newParent;
      }
      break;
    }

    case 'reset': {
      let targetId: string | null = op.target;
      const tildeMatch = /^HEAD~(\d+)$/.exec(op.target);
      if (op.target === 'HEAD') {
        targetId = resolveHeadCommit(next);
      } else if (tildeMatch) {
        const steps = parseInt(tildeMatch[1], 10);
        let cur = resolveHeadCommit(next);
        const byId = new Map<string, GitCommit>(next.commits.map(c => [c.id, c]));
        for (let i = 0; i < steps && cur; i++) {
          cur = byId.get(cur)?.parents[0] || null;
        }
        targetId = cur;
      } else if (next.branches[op.target]) {
        targetId = next.branches[op.target];
      }
      if (targetId && next.commits.some(c => c.id === targetId)) {
        if (next.head.type === 'branch') {
          next.branches[next.head.ref] = targetId;
        } else {
          next.head.commitId = targetId;
        }
      }
      break;
    }
  }

  return next;
}

export function evaluateGitOps(ops: GitGraphOp[], mainBranchName = 'main'): GitGraphState {
  let st = createInitialGitState(mainBranchName);
  for (const op of ops) {
    st = applyGitOp(st, op);
  }
  return st;
}

export function computeReachableCommits(st: GitGraphState): Set<string> {
  const byId = new Map<string, GitCommit>(st.commits.map(c => [c.id, c]));
  const roots = new Set<string>();
  for (const cid of Object.values(st.branches)) {
    if (cid) roots.add(cid);
  }
  for (const cid of Object.keys(st.tags)) {
    if (st.tags[cid] && st.tags[cid].length > 0) roots.add(cid);
  }
  const headCommit = resolveHeadCommit(st);
  if (headCommit) roots.add(headCommit);

  const reachable = new Set<string>();
  const stack = [...roots];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (reachable.has(cur)) continue;
    reachable.add(cur);
    const node = byId.get(cur);
    if (node) {
      for (const p of node.parents) stack.push(p);
    }
  }
  return reachable;
}
