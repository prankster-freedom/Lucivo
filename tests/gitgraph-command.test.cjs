/**
 * tests/gitgraph-command.test.cjs
 *
 * Git コマンド列（info string 属性）による Git グラフ描画（Phase 2: #562）の単体テスト
 * （FR-MERMAID-010, DD-MERMAID-093〜094, TC-MERMAID-072）。
 * 実行: node tests/gitgraph-command.test.cjs
 */
'use strict';

const assert = require('assert');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');

function loadTsModule(relPath) {
  const built = esbuild.buildSync({
    entryPoints: [path.join(ROOT, relPath)],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false
  });
  const code = built.outputFiles[0].text;
  const mod = { exports: {} };
  const fn = new Function('module', 'exports', 'require', code);
  fn(mod, mod.exports, require);
  return mod.exports;
}

const { parseGitCommandInfoString } = loadTsModule('src/ts/diagram/gitgraph/info-string.ts');
const { parseGitCommands, evaluateGitCommandSnapshots } = loadTsModule('src/ts/diagram/gitgraph/command-parser.ts');
const { computeReachableCommits } = loadTsModule('src/ts/diagram/gitgraph/engine.ts');
const { renderGitGraphSvg, computeGitGraphLayoutHints } = loadTsModule('src/ts/diagram/gitgraph/renderer.ts');

const TEST_PALETTE = {
  canvasBg: '#FFFFFF',
  cardBg: '#FFFFFF',
  text: '#0F172A',
  mutedText: '#64748B',
  border: '#CBD5E1',
  guideLine: '#CBD5E1',
  headBg: '#2563EB',
  headText: '#FFFFFF',
  tagBg: '#F1F5F9',
  tagBorder: '#CBD5E1',
  tagText: '#475569',
  highlightRing: '#D97706',
  tracks: ['#2563EB', '#B45309', '#059669', '#7C3AED']
};

function runTests() {
  // 1. info string 判定
  assert.deepStrictEqual(parseGitCommandInfoString('sh git-graph'), { lang: 'sh', mainBranchName: undefined });
  assert.deepStrictEqual(parseGitCommandInfoString('bash git-graph main=master'), { lang: 'bash', mainBranchName: 'master' });
  assert.deepStrictEqual(parseGitCommandInfoString('zsh git-graph main="develop"'), { lang: 'zsh', mainBranchName: 'develop' });
  assert.strictEqual(parseGitCommandInfoString('sh'), null, '通常の sh コードブロックは対象外');
  assert.strictEqual(parseGitCommandInfoString('bash'), null, '通常の bash コードブロックは対象外');
  assert.strictEqual(parseGitCommandInfoString('python git-graph'), null, '非シェル言語は対象外');
  assert.strictEqual(parseGitCommandInfoString('sh my-git-graph'), null, '部分一致は対象外');

  // 2. FF マージ + ブランチ削除のコマンド列パースとスナップショット評価
  const ffScript = `
# 初期リポジトリ
$ git init -b main
$ git add .
$ git commit -m "Initial commit"
$ git switch -c feature
$ git commit -m "Add feature"
$ git switch main
$ git merge feature
$ git branch -d feature
`;
  const parsedFf = parseGitCommands(ffScript);
  assert.strictEqual(parsedFf.errors.length, 0);
  assert.strictEqual(parsedFf.warnings.length, 0);
  assert.strictEqual(parsedFf.mainBranchName, 'main');
  assert.strictEqual(parsedFf.steps.length, 6, 'init と add はスキップされ 6 ステップになる');

  const snapsFf = evaluateGitCommandSnapshots(parsedFf);
  assert.strictEqual(snapsFf.length, 7, 'Step 0 (初期状態) + 6 ステップ = 7 スナップショット');
  assert.strictEqual(snapsFf[0].commits.length, 0, 'Step 0 はコミット 0 件');
  assert.strictEqual(snapsFf[1].commits.length, 1);
  assert.strictEqual(snapsFf[3].branches.feature, 'C2');
  assert.strictEqual(snapsFf[5].commits.length, 2, 'FF マージは新コミットを作らない');
  assert.strictEqual(snapsFf[5].branches.main, 'C2');
  assert.strictEqual(snapsFf[6].branches.feature, undefined, 'ブランチ削除後はポインタのみ消える');
  assert.strictEqual(snapsFf[6].commits.length, 2, 'ブランチ削除後も DAG コミットは残る');

  // 3. --no-ff マージ、rebase、reset、cherry-pick、tag
  const advScript = `
git commit -m "C1"
git checkout -b feat
git commit -m "C2"
git checkout main
git commit -m "C3"
git checkout feat
git rebase main
git checkout main
git merge --no-ff feat -m "Merge feat"
git tag -a v1.0 -m "Release 1.0"
git reset --hard HEAD^
`;
  const parsedAdv = parseGitCommands(advScript);
  assert.strictEqual(parsedAdv.errors.length, 0);
  const snapsAdv = evaluateGitCommandSnapshots(parsedAdv);

  // rebase 直後（step 7）
  const afterRebase = snapsAdv[7];
  const reachAfterRebase = computeReachableCommits(afterRebase);
  assert.strictEqual(reachAfterRebase.has('C2'), false, 'rebase 前の C2 は孤立する');
  assert.strictEqual(reachAfterRebase.has("C2'"), true, "rebase 後の C2' は到達可能");

  // --no-ff マージ直後（step 9）
  const afterNoFf = snapsAdv[9];
  const mergeCommit = afterNoFf.commits[afterNoFf.commits.length - 1];
  assert.strictEqual(mergeCommit.parents.length, 2, '--no-ff マージは 2 親のマージコミットを作る');

  // tag 直後（step 10）
  const afterTag = snapsAdv[10];
  assert.deepStrictEqual(afterTag.tags[mergeCommit.id], ['v1.0']);

  // reset HEAD^ 直後（step 11）
  const afterReset = snapsAdv[11];
  assert.strictEqual(afterReset.branches.main, 'C3', 'HEAD^ でマージ前の C3 へ戻る');

  // 4. レイアウトヒントと SVG レンダリング（Step 0 〜 N でキャンバスサイズが安定すること）
  const opts = { showHead: true, showCommitId: true, showOrphans: true };
  const hints = computeGitGraphLayoutHints(snapsAdv, opts, TEST_PALETTE, true);
  assert.ok(hints.minWidth >= 320);
  assert.ok(hints.minHeight >= 120);
  assert.ok(hints.fixedTracks.length >= 2);

  const svgStep0 = renderGitGraphSvg(snapsAdv[0], opts, TEST_PALETTE, true, hints);
  const svgStepLast = renderGitGraphSvg(snapsAdv[snapsAdv.length - 1], opts, TEST_PALETTE, true, hints);
  assert.ok(svgStep0.includes('class="gitgraph-empty-state"'), 'Step 0 は初期状態ガイドを描画');
  assert.ok(svgStep0.includes(`width="${hints.minWidth}"`), 'Step 0 も固定最小幅を使う');
  assert.ok(svgStepLast.includes(`width="${hints.minWidth}"`), '最終ステップも同じ幅を使う');
  assert.ok(svgStepLast.includes('data-edge-key='), 'アニメーション用のエッジ識別キーが付与される');
  assert.ok(svgStepLast.includes('data-anchor-x='), 'アニメーション用のポインタ座標属性が付与される');

  // showOrphans = false で孤立コミットが非表示になること
  const svgNoOrphans = renderGitGraphSvg(afterRebase, opts, TEST_PALETTE, false, hints);
  assert.strictEqual(svgNoOrphans.includes('data-commit-id="C2"'), false, 'showOrphans=false で孤立コミット C2 が非表示');
  assert.strictEqual(svgNoOrphans.includes('data-commit-id="C2&#39;"') || svgNoOrphans.includes("data-commit-id=\"C2'\""), true);

  // rebase 直後は C2' が feat ブランチの水平ライン（track 1）に配置され、main（track 0）と別行になること
  const rebasedNode = afterRebase.commits.find(c => c.id === "C2'");
  const mainNode = afterRebase.commits.find(c => c.id === 'C3');
  assert.ok(rebasedNode && mainNode);
  assert.notStrictEqual(rebasedNode.track, mainNode.track, 'rebase 直後は FF マージ前なのでブランチ別の水平ラインに配置される');

  // FF マージ直後（snapsFf[5]）は取り込まれた C2 が main の水平ライン（track 0）へ揃うこと
  const ffPromoted = snapsFf[5].commits.find(c => c.id === 'C2');
  assert.strictEqual(ffPromoted.track, 0, 'FF マージ後は取り込まれたコミットが main の水平ラインに揃う');

  // rebase 直後に main と feat の両ポインタが描画され、Y 座標が重ならないこと
  const svgAfterRebase = renderGitGraphSvg(afterRebase, opts, TEST_PALETTE, true, hints);
  const mainRefMatch = /class="gitgraph-ref" data-ref-name="main" data-anchor-x="[\d.]+" data-center-y="([\d.]+)"/.exec(svgAfterRebase);
  const featRefMatch = /class="gitgraph-ref" data-ref-name="feat" data-anchor-x="[\d.]+" data-center-y="([\d.]+)"/.exec(svgAfterRebase);
  assert.ok(mainRefMatch && featRefMatch, 'rebase 直後も main と feat の両ポインタが存在する');
  assert.ok(
    Math.abs(parseFloat(mainRefMatch[1]) - parseFloat(featRefMatch[1])) >= 22,
    `main (${mainRefMatch[1]}) と feat (${featRefMatch[1]}) のポインタが重ならないこと`
  );

  // 5. GitLab Flow の全ステップで各ブランチポインタの縦位置（data-center-y）が自身のトラック行に固定されること
  const gitlabScript = `
git commit -m "chore: initial setup"
git branch pre-production
git branch production
git switch -c feature/billing
git commit -m "feat: add billing"
git switch main
git merge --no-ff feature/billing -m "Merge feature/billing"
git branch -d feature/billing
git switch pre-production
git merge main
git switch production
git merge pre-production
git tag v1.2.0
`;
  const parsedGl = parseGitCommands(gitlabScript);
  const snapsGl = evaluateGitCommandSnapshots(parsedGl);
  const hintsGl = computeGitGraphLayoutHints(snapsGl, opts, TEST_PALETTE, true);
  const seenYByBranch = new Map();
  for (let i = 1; i < snapsGl.length; i++) {
    const svg = renderGitGraphSvg(snapsGl[i], opts, TEST_PALETTE, true, hintsGl);
    for (const m of svg.matchAll(/class="gitgraph-ref" data-ref-name="([^"]+)" data-anchor-x="[\d.]+" data-center-y="([\d.]+)"/g)) {
      const bName = m[1];
      const cy = parseFloat(m[2]);
      if (seenYByBranch.has(bName)) {
        assert.strictEqual(
          cy,
          seenYByBranch.get(bName),
          `Step ${i}: ブランチ ${bName} の縦位置が変動しないこと (${seenYByBranch.get(bName)} -> ${cy})`
        );
      } else {
        seenYByBranch.set(bName, cy);
      }
    }
  }
  assert.strictEqual(seenYByBranch.size, 4, '4 ブランチすべてが固有の縦位置を持つ');
  assert.strictEqual(new Set(seenYByBranch.values()).size, 4, '4 ブランチの縦位置がすべて異なる補助線上に分かれる');
  // 下流環境ブランチへの FF マージで main のコミット M3 が下流トラックへ引きずり下ろされないこと
  const finalGl = snapsGl[snapsGl.length - 1];
  const m3 = finalGl.commits.find(c => c.parents.length === 2);
  assert.strictEqual(m3.track, 0, '下流ブランチへの FF マージ後も main のコミットは track 0 のまま');

  // 6. --ff-only（成功・分岐時拒否）と --no-ff の lastEvent 判定
  const mergeOptScript = `
git commit -m "C1"
git switch -c short-feat
git commit -m "C2"
git switch main
git commit -m "C3"
git merge --ff-only short-feat
git switch -c long-lived
git commit -m "C4"
git switch main
git merge --ff-only long-lived
git switch -c noff-feat
git commit -m "C5"
git switch main
git merge --no-ff noff-feat
`;
  const parsedMo = parseGitCommands(mergeOptScript);
  const snapsMo = evaluateGitCommandSnapshots(parsedMo);
  // Step 6: 分岐ありで --ff-only → 拒否され状態変化なし
  const rejectedSnap = snapsMo[6];
  assert.strictEqual(rejectedSnap.lastEvent.mergeKind, 'ff-only-rejected');
  assert.strictEqual(rejectedSnap.commits.length, snapsMo[5].commits.length, '--ff-only 拒否時はコミットが増えない');
  assert.strictEqual(rejectedSnap.branches.main, snapsMo[5].branches.main, '--ff-only 拒否時は main ポインタが動かない');
  // Step 10: 直線で --ff-only → 成功
  assert.strictEqual(snapsMo[10].lastEvent.mergeKind, 'ff-only');
  assert.strictEqual(snapsMo[10].branches.main, 'C4');
  // Step 14: 直線でも --no-ff → マージコミット生成
  assert.strictEqual(snapsMo[14].lastEvent.mergeKind, 'no-ff');
  assert.strictEqual(snapsMo[14].commits[snapsMo[14].commits.length - 1].parents.length, 2);

  // 7. 一番最後まで残るブランチが上に配置されること（同率時は最終更新が新しいブランチが上）
  const lifeScript = `
git commit -m "C1"
git switch -c quick-fix
git commit -m "C2"
git switch main
git branch -d quick-fix
git switch -c long-canary
git commit -m "C3"
git commit -m "C4"
git commit -m "C5"
`;
  const parsedLife = parseGitCommands(lifeScript);
  const snapsLife = evaluateGitCommandSnapshots(parsedLife);
  const hintsLife = computeGitGraphLayoutHints(snapsLife, opts, TEST_PALETTE, true);
  // 最後まで残る long-canary / main が、途中で削除された quick-fix より上レーンに配置される
  const longTrack = snapsLife[snapsLife.length - 1].branchTrack['long-canary'];
  const quickTrack = snapsLife[snapsLife.length - 1].branchTrack['quick-fix'];
  assert.ok(
    hintsLife.fixedTracks.indexOf(longTrack) < hintsLife.fixedTracks.indexOf(quickTrack),
    '最後まで残る long-canary が途中で削除された quick-fix より上レーンに配置される'
  );
  // GitLab Flow では production → pre-production → main → feature/billing の順になること
  assert.ok(
    seenYByBranch.get('production') < seenYByBranch.get('pre-production')
      && seenYByBranch.get('pre-production') < seenYByBranch.get('main')
      && seenYByBranch.get('main') < seenYByBranch.get('feature/billing'),
    'GitLab Flow で production → pre-production → main → feature/billing の順に上から並ぶこと'
  );

  // 8. 空行区切りによるフェーズ分割（A4 縦横・印刷用ストーリーボード）
  const phasedScript = `
# Phase A
git commit -m "C1"
git switch -c feat

# Phase B
git commit -m "C2"
git switch main
git merge --ff-only feat
`;
  const parsedPhased = parseGitCommands(phasedScript);
  assert.strictEqual(parsedPhased.phases.length, 2, '空行で 2 フェーズに分割される');
  assert.strictEqual(parsedPhased.phases[0].title, 'Phase A');
  assert.strictEqual(parsedPhased.phases[0].startStep, 1);
  assert.strictEqual(parsedPhased.phases[0].endStep, 2);
  assert.strictEqual(parsedPhased.phases[1].title, 'Phase B');
  assert.strictEqual(parsedPhased.phases[1].startStep, 3);
  assert.strictEqual(parsedPhased.phases[1].endStep, 5);

  // 9. 未対応コマンドの警告と継続
  const warnScript = `
echo "hello" > a.txt
git commit -m "C1"
git stash
`;
  const parsedWarn = parseGitCommands(warnScript);
  assert.strictEqual(parsedWarn.steps.length, 1);
  assert.strictEqual(parsedWarn.warnings.length, 2);

  console.log('gitgraph-command.test.cjs: ALL PASSED');
}

runTests();
