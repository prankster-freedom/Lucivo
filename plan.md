# 版番号の付与規則と、リリースフローの統一 — 作業計画・引き継ぎ

- 最終更新: 2026-12-12（JST）
- 対象リポジトリ: https://github.com/prankster-freedom/Lucivo（共有ルールの定義元）、https://github.com/prankster-freedom/kumie
- 本ブランチ（`agent-notes/version-scheme`）は引き継ぎメモ専用の Orphan ブランチ。`main` へ PR・マージしない。

## 1. 目的

Lucivo と kumie で、リリース用ワークフロー（`release.yml`・`canary-release.yml`）の構成と版の付け方が違う。今後のために次の順で統一する。

1. 版番号と識別子の付与規則を、共有ルール・スキルとして決める（**現在ここ。レビュー中**）。
2. その規則に沿って、標準のビルド・デプロイ・リリースのフローを共有ルール・スキルとして決める。
3. フローに沿って、両リポジトリの yml とスクリプトを実装し直す。

## 2. レビュー対象

- Lucivo のブランチ `feature/Claude-Code-version-scheme`
- ファイル `.claude/skills/release/versioning.md`（新規。release スキルの詳細として追加する案）
- 採用後に、`AGENTS.md` 1.10 と `.claude/skills/release/SKILL.md`「リリースの標準構成」・ひな形 `canary-release.yml` から参照・整合させる（未着手）。

## 3. ユーザーと確定した方針

- 正式版と Canary は、アプリの名称（VS Code 拡張 ID）から分ける。
- 同時に入れたときの衝突は、同時に入れない前提とし、Canary の起動時に正式版が有効なら警告する。
- `github.run_number` は重複しうるため、識別子にも版にも使わないことを共有スキルに書く。
- 次は気にしなくてよい。
  - kumie の正式版拡張 ID に公開済みの Pre-release `0.3.1000040`（kumie は早めに 0.4.0 にする）
  - 86.4 秒以内に 2 回ビルドしたときの版の衝突
  - 同じ `run_id` を再実行したとき
- レビューは、ユーザーに加えて、複数のレビュー担当にも依頼する。

## 4. レビューで見てほしい点

1. 正式版と Canary を別アプリにする前提で、版の付け方（`versioning.md` 3 章）に抜けや矛盾がないか。
2. Canary の `P = YYMMDDttt`（9 桁の固定桁、JST）の桁の割り当ては妥当か。
   - 上限 2,147,483,647 の推測（5.2）は妥当か。
3. Canary を Marketplace に通常の公開として出す（Pre-release の印を付けない）ことの是非。検索結果に正式版と並ぶ。
4. Web・ZIP だけを配布するリポジトリ（Marketplace に出さない）でも、同じ規則（名称を分ける・`X.Y.P`）に揃えるか。
5. 現行ルールからの影響。
   - 現行の Canary の版は `X.Y.Z-canary` で、`X.Y.Z` は次の版の見込み（`main` を 1 つ進めた版）。これに依存する箇所: `AGENTS.md` 1.10、release スキル、Lucivo `deploy.yml`、kumie `tools/version.cjs`・`tools/package.ts`。
   - Lucivo の更新確認 `src/ts/ui/update-check.ts` の版比較。

## 5. 調査で分かっていること（根拠）

- kumie の版の食い違い: ダッシュボードの表示は `0.3.1-canary (build id: <run_id>)`、Marketplace は `0.3.1000040`。
  - Marketplace 用の版を、kumie `canary` ブランチの `tools/package.ts` `canaryMarketplaceVersion()` が `X.Y.<1000000 + run_number>`（`X.Y` は canary 側の `package.json`）で別に作っていることが原因。
- Lucivo の `canary-release.yml`: 一度も存在しない。`AGENTS.repo.md` 4 章の「使わない」は 2026-12-06 のコミット `06a05af` で追加された。理由の記録はない。
- 今後の Lucivo: VS Code 拡張を作る予定で、Canary 用のビルドが必要になる（ユーザー談）。
- 確認した公式文書:
  - VS Code「Publishing Extensions」（版は整数のみ、最大の版へ自動更新、正式版は MINOR が偶数・Pre-release は奇数の推奨）
  - GitHub Actions「Contexts」（`run_id`・`run_number`・`run_attempt` の定義）
- 作業の途中の案: Lucivo `work/version-scheme/` の `proposal.md`（v1）・`proposal-v2.md`（v2）。git 管理外で、Lucivo のクラウド作業環境にだけある。経緯は次のとおり。
  - v1: 同じアプリの Pre-release 前提で、Canary の PATCH に目印の `1` を付ける。
  - v2: アプリを分ける前提。
  - 現行（`versioning.md`）: v2 から目印の `1` を外し、`run_number` の禁止と衝突時の扱いを確定。

## 6. 次の 1 手

レビュー結果を `versioning.md` に反映する。確定したら、`AGENTS.md` 1.10・release スキルとの整合をとり、フロー（目的 2）の設計に進む。

## 7. 引き継ぎプロンプト

```text
Lucivo リポジトリで作業を再開する。推奨区分: 上位（設計判断を含む）。
1. ブランチ agent-notes/version-scheme の plan.md を読み、現状を把握する。
2. ブランチ feature/Claude-Code-version-scheme の .claude/skills/release/versioning.md が、レビュー対象の版番号付与規則の案。
3. 次の 1 手: レビュー結果を versioning.md に反映し、確定後に AGENTS.md 1.10・release スキルと整合させ、標準のビルド・デプロイ・リリースのフロー設計へ進む。
```
