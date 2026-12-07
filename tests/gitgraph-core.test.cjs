/**
 * tests/gitgraph-core.test.cjs
 *
 * Git グラフ独自レンダラー（mermaid-parser / engine / renderer）の単体テスト
 * （FR-MERMAID-009, DD-MERMAID-090〜092, TC-MERMAID-070）。
 * 実行: node tests/gitgraph-core.test.cjs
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

const { isMermaidGitGraph, parseMermaidGitGraph } = loadTsModule('src/ts/diagram/gitgraph/mermaid-parser.ts');
const { evaluateGitOps, computeReachableCommits } = loadTsModule('src/ts/diagram/gitgraph/engine.ts');
const { renderGitGraphSvg } = loadTsModule('src/ts/diagram/gitgraph/renderer.ts');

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
  // 1. isMermaidGitGraph 判定
  assert.strictEqual(isMermaidGitGraph('gitGraph\n  commit'), true);
  assert.strictEqual(isMermaidGitGraph('%% comment\ngitGraph LR:\n  commit'), true);
  assert.strictEqual(isMermaidGitGraph('---\ntitle: demo\n---\ngitGraph\n  commit'), true);
  assert.strictEqual(isMermaidGitGraph('flowchart TD\n  A --> B'), false);
  assert.strictEqual(isMermaidGitGraph('sequenceDiagram\n  A->>B: hi'), false);
  assert.strictEqual(isMermaidGitGraph(''), false);

  // 2. Mermaid gitGraph パースと DAG 評価
  const sample = `
%%{init: {'gitGraph': {'mainBranchName': 'main'}}}%%
gitGraph
  commit id: "init"
  commit id: "setup"
  branch feature/auth
  commit id: "login" type: HIGHLIGHT
  checkout main
  commit id: "hotfix"
  checkout feature/auth
  commit id: "oauth"
  checkout main
  merge feature/auth id: "M1" tag: "v1.0"
`;
  const parsed = parseMermaidGitGraph(sample);
  assert.strictEqual(parsed.errors.length, 0);
  assert.strictEqual(parsed.mainBranchName, 'main');

  const st = evaluateGitOps(parsed.ops, parsed.mainBranchName);
  assert.strictEqual(st.commits.length, 6);
  assert.strictEqual(st.branches.main, 'M1');
  assert.strictEqual(st.branches['feature/auth'], 'oauth');
  assert.deepStrictEqual(st.head, { type: 'branch', ref: 'main' });
  assert.deepStrictEqual(st.tags.M1, ['v1.0']);

  const mergeCommit = st.commits.find(c => c.id === 'M1');
  assert.ok(mergeCommit);
  assert.deepStrictEqual(mergeCommit.parents, ['hotfix', 'oauth']);

  // 3. 共通エンジンの Phase 2 基盤機能（FF マージ・ブランチ削除・rebase 孤立判定）
  const ffState = evaluateGitOps([
    { type: 'commit', id: 'C1' },
    { type: 'branch', name: 'feat', switchTo: true },
    { type: 'commit', id: 'C2' },
    { type: 'checkout', target: 'main' },
    { type: 'merge', branch: 'feat', noFf: false },
    { type: 'delete-branch', name: 'feat' }
  ]);
  assert.strictEqual(ffState.commits.length, 2, 'FF マージは新コミットを作らない');
  assert.strictEqual(ffState.branches.main, 'C2');
  assert.strictEqual(ffState.branches.feat, undefined);

  const rebaseState = evaluateGitOps([
    { type: 'commit', id: 'C1' },
    { type: 'branch', name: 'feat', switchTo: true },
    { type: 'commit', id: 'C2' },
    { type: 'checkout', target: 'main' },
    { type: 'commit', id: 'C3' },
    { type: 'checkout', target: 'feat' },
    { type: 'rebase', onto: 'main' }
  ]);
  const reachable = computeReachableCommits(rebaseState);
  assert.strictEqual(reachable.has('C2'), false, 'rebase 前の旧コミットは孤立（非到達）になる');
  assert.strictEqual(reachable.has("C2'"), true, 'rebase 後の新コミットは到達可能');

  // 4. SVG レンダリングと HEAD / ID 表示切替
  const svgFull = renderGitGraphSvg(st, { showHead: true, showCommitId: true }, TEST_PALETTE);
  assert.ok(svgFull.includes('class="lucivo-gitgraph-svg"'));
  assert.ok(svgFull.includes('class="gitgraph-track-guides"'));
  assert.ok(svgFull.includes('class="gitgraph-head"'));
  assert.ok(svgFull.includes('class="gitgraph-commit-id"'));
  assert.ok(svgFull.includes('data-ref-name="main"'));
  assert.ok(svgFull.includes('data-ref-name="feature/auth"'));
  assert.ok(svgFull.includes('v1.0'));

  const svgNoHead = renderGitGraphSvg(st, { showHead: false, showCommitId: true }, TEST_PALETTE);
  assert.strictEqual(svgNoHead.includes('class="gitgraph-head"'), false, 'showHead=false で HEAD 非表示');
  assert.ok(svgNoHead.includes('class="gitgraph-commit-id"'));

  const svgNoId = renderGitGraphSvg(st, { showHead: true, showCommitId: false }, TEST_PALETTE);
  assert.ok(svgNoId.includes('class="gitgraph-head"'));
  assert.strictEqual(svgNoId.includes('class="gitgraph-commit-id"'), false, 'showCommitId=false で ID 非表示');

  // 5. XSS エスケープ確認
  const xssParsed = parseMermaidGitGraph('gitGraph\n  commit id: "<script>alert(1)</script>" tag: "<b>v1</b>"');
  const xssState = evaluateGitOps(xssParsed.ops, xssParsed.mainBranchName);
  const xssSvg = renderGitGraphSvg(xssState, { showHead: true, showCommitId: true }, TEST_PALETTE);
  assert.strictEqual(xssSvg.includes('<script>'), false);
  assert.ok(xssSvg.includes('&lt;script&gt;'));

  // 6. ブランチポインタ矢印がすべて実線（stroke-dasharray なし）かつ滑らかな曲線スタイルに統一されていること
  const connectorState = evaluateGitOps([
    { type: 'commit', id: 'C1' },
    { type: 'branch', name: 'pre-production', switchTo: false },
    { type: 'branch', name: 'production', switchTo: false },
    { type: 'branch', name: 'feature/billing', switchTo: true },
    { type: 'commit', id: 'C2' },
    { type: 'checkout', target: 'main' },
    { type: 'merge', branch: 'feature/billing', id: 'M3', noFf: true }
  ]);
  const connectorSvg = renderGitGraphSvg(connectorState, { showHead: true, showCommitId: true }, TEST_PALETTE);
  const connectors = connectorSvg.match(/<g class="gitgraph-ref-connector"[\s\S]*?<\/g>/g) || [];
  assert.strictEqual(connectors.length, 4, '4 ブランチ分のコネクタが存在する');
  for (const conn of connectors) {
    assert.strictEqual(conn.includes('stroke-dasharray'), false, `ブランチ矢印に破線が残っていないこと: ${conn}`);
    assert.ok(conn.includes('stroke-width="1.5"'), `ブランチ矢印の線幅が 1.5 に統一されていること: ${conn}`);
    assert.ok(conn.includes('opacity="0.85"'), `ブランチ矢印の透過度が 0.85 に統一されていること: ${conn}`);
  }
  const detourConn = connectors.find(c => c.includes('data-ref-name="pre-production"'));
  assert.ok(detourConn && detourConn.includes(' C '), '迂回コネクタも 3 次ベジェ曲線で描画されること');

  console.log('gitgraph-core.test.cjs: ALL PASSED');
}

runTests();
