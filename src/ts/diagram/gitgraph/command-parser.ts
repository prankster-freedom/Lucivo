/* ==========================================================================
   Git コマンド列パーサー（Phase 2: #562）
   実際の git コマンド列（1 行＝1 コマンド）を共通 GitGraphOp ステップ列へ変換する。
   ========================================================================== */
import { applyGitOp, createInitialGitState } from './engine';
import type {
  GitCommandParseResult,
  GitCommandPhase,
  GitCommandStep,
  GitGraphOp,
  GitGraphState
} from './types';

function tokenizeShellLine(line: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let hasToken = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];

    if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < line.length) {
        current += line[++i];
      } else if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      hasToken = true;
      continue;
    }

    if (ch === '#') {
      // トークン先頭または空白後の `#` は行末コメント
      if (!hasToken) break;
      current += ch;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
      continue;
    }

    if (ch === '\\' && i + 1 < line.length) {
      current += line[++i];
      hasToken = true;
      continue;
    }

    if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current);
        current = '';
        hasToken = false;
      }
      continue;
    }

    current += ch;
    hasToken = true;
  }

  if (hasToken) tokens.push(current);
  return tokens;
}

function normalizeHeadRef(ref: string): string {
  // HEAD^ / HEAD^^ / HEAD^^^ を HEAD~N へ正規化
  if (/^HEAD\^+$/.test(ref)) {
    const count = ref.length - 4;
    return `HEAD~${count}`;
  }
  if (ref === 'HEAD~') return 'HEAD~1';
  return ref;
}

function parseGitSubcommand(
  args: string[]
): { op: GitGraphOp | null; initBranch?: string; ignore?: boolean; warning?: string } {
  const sub = (args[0] || '').toLowerCase();
  const rest = args.slice(1);

  if (sub === 'init') {
    let initBranch: string | undefined;
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if ((a === '-b' || a === '--initial-branch') && rest[i + 1]) {
        initBranch = rest[++i];
      } else if (a.startsWith('--initial-branch=')) {
        initBranch = a.slice('--initial-branch='.length);
      }
    }
    return { op: null, initBranch, ignore: true };
  }

  // グラフ状態を変えない一般的な補助コマンドは静かにスキップ
  if (sub === 'add' || sub === 'status' || sub === 'log' || sub === 'diff' || sub === 'show') {
    return { op: null, ignore: true };
  }

  if (sub === 'commit') {
    return { op: { type: 'commit' } };
  }

  if (sub === 'branch') {
    let isDelete = false;
    const positional: string[] = [];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (a === '-d' || a === '-D' || a === '--delete') {
        isDelete = true;
      } else if (a === '-m' || a === '-M') {
        return { op: null, warning: `Unsupported option "${a}" in git branch` };
      } else if (!a.startsWith('-')) {
        positional.push(a);
      }
    }
    const name = positional[0];
    if (!name) {
      return { op: null, warning: 'git branch requires a branch name' };
    }
    if (isDelete) {
      return { op: { type: 'delete-branch', name } };
    }
    return { op: { type: 'branch', name, switchTo: false } };
  }

  if (sub === 'switch') {
    let isCreate = false;
    const positional: string[] = [];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (a === '-c' || a === '-C' || a === '--create') {
        isCreate = true;
      } else if (a === '-d' || a === '--detach') {
        // detached HEAD 切替は target がコミット ID ならそのまま checkout 処理で対応
      } else if (!a.startsWith('-')) {
        positional.push(a);
      }
    }
    const target = positional[0];
    if (!target) {
      return { op: null, warning: 'git switch requires a target branch or commit' };
    }
    if (isCreate) {
      return { op: { type: 'branch', name: target, switchTo: true } };
    }
    return { op: { type: 'checkout', target: normalizeHeadRef(target) } };
  }

  if (sub === 'checkout') {
    let isCreate = false;
    const positional: string[] = [];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (a === '-b' || a === '-B') {
        isCreate = true;
      } else if (!a.startsWith('-')) {
        positional.push(a);
      }
    }
    const target = positional[0];
    if (!target) {
      return { op: null, warning: 'git checkout requires a target branch or commit' };
    }
    if (isCreate) {
      return { op: { type: 'branch', name: target, switchTo: true } };
    }
    return { op: { type: 'checkout', target: normalizeHeadRef(target) } };
  }

  if (sub === 'merge') {
    let noFf = false;
    let ffOnly = false;
    const positional: string[] = [];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (a === '--no-ff') {
        noFf = true;
        ffOnly = false;
      } else if (a === '--ff-only') {
        ffOnly = true;
        noFf = false;
      } else if (a === '--ff') {
        noFf = false;
        ffOnly = false;
      } else if (a === '-m') {
        i++; // メッセージ引数を読み飛ばす
      } else if (!a.startsWith('-')) {
        positional.push(a);
      }
    }
    const branch = positional[0];
    if (!branch) {
      return { op: null, warning: 'git merge requires a branch name' };
    }
    return { op: { type: 'merge', branch, noFf, ffOnly } };
  }

  if (sub === 'rebase') {
    const positional: string[] = [];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (a === '-i' || a === '--interactive') {
        return { op: null, warning: 'git rebase -i is not supported in MVP' };
      } else if (!a.startsWith('-')) {
        positional.push(a);
      }
    }
    const onto = positional[0];
    if (!onto) {
      return { op: null, warning: 'git rebase requires a target branch' };
    }
    return { op: { type: 'rebase', onto } };
  }

  if (sub === 'reset') {
    const positional: string[] = [];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (a === '--soft' || a === '--mixed' || a === '--hard') {
        continue;
      }
      if (!a.startsWith('-')) {
        positional.push(a);
      }
    }
    const target = normalizeHeadRef(positional[0] || 'HEAD');
    return { op: { type: 'reset', target } };
  }

  if (sub === 'cherry-pick') {
    const positional = rest.filter(a => !a.startsWith('-'));
    const sourceId = positional[0];
    if (!sourceId) {
      return { op: null, warning: 'git cherry-pick requires a commit ID' };
    }
    return { op: { type: 'cherry-pick', sourceId } };
  }

  if (sub === 'tag') {
    const positional: string[] = [];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (a === '-m') {
        i++; // 注釈メッセージを読み飛ばす
      } else if (a === '-a' || a === '-f') {
        continue;
      } else if (!a.startsWith('-')) {
        positional.push(a);
      }
    }
    const name = positional[0];
    if (!name) {
      return { op: null, warning: 'git tag requires a tag name' };
    }
    const target = positional[1];
    return { op: { type: 'tag', name, target } };
  }

  return { op: null, warning: `Unsupported git subcommand "${sub}"` };
}

export function parseGitCommands(
  code: string,
  defaultMainBranch = 'main'
): GitCommandParseResult {
  const steps: GitCommandStep[] = [];
  const phases: GitCommandPhase[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  let mainBranchName = defaultMainBranch || 'main';

  const rawLines = String(code || '').split(/\r?\n/);

  let curPhaseTitle: string | undefined;
  let curPhaseStart = 0;
  let curPhaseEnd = 0;
  let curPhaseCommands: string[] = [];

  const flushPhase = (): void => {
    if (curPhaseCommands.length > 0 && curPhaseStart > 0) {
      phases.push({
        index: phases.length + 1,
        title: curPhaseTitle,
        startStep: curPhaseStart,
        endStep: curPhaseEnd,
        commands: curPhaseCommands
      });
    }
    curPhaseTitle = undefined;
    curPhaseStart = 0;
    curPhaseEnd = 0;
    curPhaseCommands = [];
  };

  for (let i = 0; i < rawLines.length; i++) {
    let trimmed = rawLines[i].trim();
    if (!trimmed) {
      // 空行で A4 / 印刷用の静止画フェーズを区切る
      flushPhase();
      continue;
    }

    if (trimmed.startsWith('#')) {
      // フェーズ先頭のコメントをそのフェーズの見出しとして採用
      if (curPhaseCommands.length === 0 && !curPhaseTitle) {
        const heading = trimmed.replace(/^#+\s*/, '').trim();
        if (heading) curPhaseTitle = heading;
      }
      continue;
    }

    // シェルプロンプト（先頭の `$ `）を除去
    if (/^\$\s+/.test(trimmed)) {
      trimmed = trimmed.replace(/^\$\s+/, '').trim();
    }
    if (!trimmed || trimmed.startsWith('#')) continue;

    const tokens = tokenizeShellLine(trimmed);
    if (tokens.length === 0) continue;

    if (tokens[0] !== 'git') {
      warnings.push(`Line ${i + 1}: Skipped non-git command "${trimmed}"`);
      continue;
    }

    if (tokens.length < 2) {
      warnings.push(`Line ${i + 1}: Incomplete git command "${trimmed}"`);
      continue;
    }

    const res = parseGitSubcommand(tokens.slice(1));
    if (res.initBranch) {
      mainBranchName = res.initBranch;
    }
    if (res.warning) {
      warnings.push(`Line ${i + 1}: ${res.warning}`);
      continue;
    }
    if (res.ignore || !res.op) {
      continue;
    }

    const stepIndex = steps.length + 1;
    steps.push({
      index: stepIndex,
      lineNumber: i + 1,
      rawCommand: trimmed,
      op: res.op
    });

    if (curPhaseStart === 0) curPhaseStart = stepIndex;
    curPhaseEnd = stepIndex;
    curPhaseCommands.push(trimmed);
  }

  flushPhase();

  if (steps.length === 0) {
    errors.push('No executable git commands found');
  }

  return { steps, phases, mainBranchName, errors, warnings };
}

export function evaluateGitCommandSnapshots(
  parsed: GitCommandParseResult
): GitGraphState[] {
  const snapshots: GitGraphState[] = [];
  let cur = createInitialGitState(parsed.mainBranchName);
  snapshots.push(cur);

  for (const step of parsed.steps) {
    cur = applyGitOp(cur, step.op);
    snapshots.push(cur);
  }

  return snapshots;
}
