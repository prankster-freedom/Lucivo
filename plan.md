# 作業計画・引き継ぎ書: Git グラフ独自レンダリング Phase 2（#562）

## 1. 対象リポジトリ・Issue・ブランチ

- **リポジトリ**: `prankster-freedom/Lucivo`（`https://github.com/prankster-freedom/Lucivo`）
- **Phase 1 Issue（Canary 反映済み）**: `#561` — Mermaid `gitGraph` の独自 SVG レンダリング（DAG + 右側可動ポインタ表現）
- **Phase 2 Issue（次期着手対象）**: `#562` — Git コマンド列（info string 属性）による Git グラフ描画と時系列アニメーション
- **ベースブランチ**: `origin/canary`（最新コミット `2b4fd05`、Canary `/preview/` へデプロイ済み）
  - ※`canary` には `#561` の実装・テスト・仕様書・スキル整理が積まれており、`canary` → `main` の PR #558 は一時 Draft 状態。

## 2. Phase 1（#561）で完了済み・流用可能な基盤

以下のモジュールがすでに `canary` ブランチ上に実装・テスト済みであり、Phase 2 はこれをそのまま流用できる。

- `src/ts/diagram/gitgraph/types.ts`:
  - `GitGraphOp` はすでに Phase 2 向けの `delete-branch` / `rebase` / `reset` / `tag` / `merge`（`noFf?: boolean` で Fast-forward と 3-way マージの両対応）を型定義済み。
- `src/ts/diagram/gitgraph/engine.ts`:
  - `createInitialGitState`, `applyGitOp`, `evaluateGitOps`, `computeReachableCommits` を実装済み。
  - FF マージ（新コミットを作らずポインタ移動のみ）、`delete-branch`（ポインタ削除・DAG 残存）、`rebase`（新コミット再作成＋旧コミットの孤立判定）、`reset`（`HEAD~N` / ブランチ / コミット ID）をすでに動作実装・単体テスト済み（`tests/gitgraph-core.test.cjs`）。
- `src/ts/diagram/gitgraph/renderer.ts`:
  - `renderGitGraphSvg(state, options, palette, showOrphans)` はすでに `orphan` コミット（到達不能コミット）の破線・淡色描画と `detached-head` ポインタ描画に対応済み。
  - 確定デザイン仕様（Phase 1・2 共通）:
    - ブランチごとの固定トラック配置＋薄いトラック補助線（破線）
    - DAG エッジはトラック色分け・矢印なし（左→右）
    - ブランチポインタは右端揃え（`commit ◀── branch`）、`HEAD` は連鎖ポインタ（`branch ◀── HEAD`）
    - 図カードヘッダーで `HEAD` / コミット ID（`ID`）の表示切替が可能（`state.gitGraphOptsByIndex`）

## 3. Phase 2（#562）で確定している方針・要件

1. **独自 DSL は作らない**: 実際の `git` コマンド列（`git commit`, `git switch -c` / `git checkout -b`, `git branch` / `-d`, `git merge` / `--no-ff`, `git rebase`, `git reset`, `git cherry-pick`, `git tag` 等）をそのまま入力とする。
2. **Markdown 上での区別方法**: 通常のシェルコードブロック（`sh` / `bash` 等）と衝突しないよう、**info string 属性**（例: ```` ```sh git-graph ```` / ```` ```bash git-graph ````）で指定する。他ツールでは通常のシェルコードとして読める互換性を保つ。
3. **時系列アニメーション・ステップ再生**:
   - コマンド 1 行＝1 ステップとして、状態スナップショット列（`applyGitOp` の各ステップ結果）を生成。
   - 図カード下（または専用コントロールバー）で「最初 / 戻る / 自動再生・一時停止 / 次へ / 最後」のステップ操作と、実行中コマンド行のハイライト表示を提供する。
   - ※Mermaid `gitGraph`（Phase 1）は静的描画のまま（アニメーションなし）。
4. **表示切替**: Phase 1 の `HEAD` / コミット ID トグルに加え、必要に応じて孤立コミット（`rebase` 前の旧コミット）の表示切替も検討する。

## 4. Phase 2 着手時の最初のステップ

1. `git fetch origin +refs/heads/canary:refs/remotes/origin/canary` で最新の `origin/canary` を確認・取得する。
2. ユーザーへ Phase 2 の詳細仕様（info string 属性名の確定、対応する `git` コマンドの MVP 範囲、アニメーション UI 配置、作業計画 4 点セット）を確認・承認を得る。
3. 承認後、`swe1` → `swe2` → `swe3`（`src/ts/diagram/gitgraph/git-command-parser.ts`・ステップコントローラ新設、`document-model.ts` / `render-pipeline.ts` 統合）→ `test`（単体＋E2E）→ Canary 反映の順で進める。
