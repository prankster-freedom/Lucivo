# 版番号の付与規則と、リリースフローの統一 — 作業計画・引き継ぎ

- 最終更新: 2026-12-12（JST）
- 対象リポジトリ: https://github.com/prankster-freedom/Lucivo（共有ルールの定義元）、https://github.com/prankster-freedom/kumie
- 本ブランチ（`agent-notes/version-scheme`）は引き継ぎメモ専用の Orphan ブランチ。`main` へ PR・マージしない。

## 1. 目的

Lucivo と kumie で、リリース用ワークフロー（`release.yml`・`canary-release.yml`）の構成と版の付け方が違う。今後のために次の順で統一する。

1. 版番号と識別子の付与規則を、共有ルール・スキルとして決める（案あり。**レビュー中**）。
2. その規則に沿って、標準のビルド・デプロイ・リリースのフローを共有ルール・スキルとして決める（案あり。**レビュー中**）。
3. フローに沿って、両リポジトリの yml とスクリプトを実装し直す（Lucivo は案あり。**レビュー中**。kumie は未着手）。

## 2. レビュー対象

Lucivo のブランチ `feature/Claude-Code-version-scheme`（`canary` の `b4cc343` から分岐。PR は未作成）。コミットと中身は次のとおり。

| コミット | 区分 | 主なファイル |
| :--- | :--- | :--- |
| `8908ea2`・`ee2cf32` | 共有ルール・スキル（目的 1・2） | `AGENTS.md` 1.10、`.claude/skills/release/versioning.md`（版の規則）、`SKILL.md`（「ビルド・デプロイ・リリースの流れ」）、ひな形 `version.cjs`・`release.yml`・`canary-release.yml` |
| `aef9902` | Lucivo の実装（VS Code 拡張） | `tools/build-vscode-extension.cjs`（`--canary`）、`vscode-extension/src/channel.cjs`・`extension.cjs`（正式版と同時に有効なら警告）、`tests/vscode-extension.test.cjs` |
| `ac2421a` | Lucivo の実装（ワークフロー） | `.github/workflows/canary-release.yml`（新規）・`release.yml`・`deploy.yml`、`tools/version.cjs`・`tools/release-body.cjs`、`tests/release-tools.test.cjs` |
| `616e14e` | Lucivo の文書 | FR-WORKSPACE-015、ARC-DELIVERY-003〜005・016、DD-DELIVERY-030〜032、TC-DELIVERY-031〜033、リリース手順、`AGENTS.repo.md`、README |

規則の要点:

- 正式版 `X.Y.Z`（人が決める）。表記は `X.Y.Z (build id: <run_id>)`。
- Canary 版 `X.Y.P`（`X.Y` は `main` の正式版、`P` は JST の `YYMMDDttt`。`ttt` は 1 日の 1/1000 単位）。表記は `X.Y.P-canary (build id: <run_id>)`。
- 正式版と Canary は別アプリ（拡張 ID `lucivo` / `lucivo-canary`、表示名に「Canary」）。
- `run_id` は識別のみに使い順序に使わない。`run_number` は使わない。
- 1 チャネル 1 ビルド。公開（`deploy.yml`）はビルドせず成果物を使う。正式リリースの後に `main` から Canary を作り直す。

## 3. ユーザーと確定した方針

- 正式版と Canary は、アプリの名称（VS Code 拡張 ID）から分ける。
- 同時に入れたときの衝突は、同時に入れない前提とし、Canary の起動時に正式版が有効なら警告する。
- 版の PATCH に Canary の目印（先頭の `1`）は付けない。
- `github.run_number` は重複しうるため、識別子にも版にも使わないことを共有スキルに書く。
- 次は気にしなくてよい。
  - kumie の正式版拡張 ID に公開済みの Pre-release `0.3.1000040`（kumie は早めに 0.4.0 にする）
  - 86.4 秒以内に 2 回ビルドしたときの版の衝突
  - 同じ `run_id` を再実行したとき
- レビュー用の資料は feature ブランチに、引き継ぎメモは本ブランチに置く。
- レビューは、ユーザーに加えて、複数のレビュー担当にも依頼する。

## 4. レビューで見てほしい点

1. 版の規則（`versioning.md`）
   - 別アプリの前提で、抜けや矛盾がないか。
   - `P = YYMMDDttt`（9 桁固定、JST）の桁の割り当ては妥当か。上限 2,147,483,647 の推測（5 章）は妥当か。
   - Canary を Marketplace に通常の公開として出す（Pre-release の印を付けない）ことの是非。検索結果に正式版と並ぶ。
   - Web・ZIP だけを配布するリポジトリでも、同じ規則（名称を分ける・`X.Y.P`）に揃えるか。
2. 標準の流れ（`SKILL.md`「ビルド・デプロイ・リリースの流れ」）
   - 正式リリース（Self Approve）のたびに `main` から Canary を作り直すため、`deploy.yml` が 2 回動く（Release 後と Canary Release 後）。許容するか。
   - 公開の失敗で再実行するときに `--skip-duplicate` を使わない（同じ版の再公開を許さない）方針でよいか。
3. Lucivo の実装
   - `lucivo-canary` 拡張と `canary-release.yml` について、Marketplace・Open VSX の Trusted Publishing の初回設定が要る（手順は `doc/9.運用資料_リリース手順.md`）。設定前はストアへの公開が失敗する（`continue-on-error` のため他は止まらない）。
   - 標準の `ci.yml` に当たるのは Lucivo では `e2e.yml`。名前を揃えるか。
   - 正式版の配布ファイル名（`Lucivo-vX.Y.Z.zip`）は標準の `<単位名>-<版>-<対象>.<形式>` と違うが、公開済みのため変えない例外とした。
   - 更新の確認（`src/ts/ui/update-check.ts`）: Canary（例 `1.4.261213108-canary`）は、正式版の `X.Y` が上がったときだけ「新しい版あり」と出る（PATCH が大きいため）。Canary 利用者に正式版を案内してよいか。
4. 未検証の点
   - feature ブランチへの push では CI が動かない（`e2e.yml` は PR のみ）。ワークフローの実際の動作は `canary` へ入れてから確認する。
   - ローカルでは `npm run lint`（単体テストを含む）と、Canary 版ビルドの模擬（3 つの `app.js` の版表記、vsix の ID・版・表示名）を確認済み。E2E は未実行。

## 5. 調査で分かっていること（根拠）

- kumie の版の食い違い: ダッシュボードの表示は `0.3.1-canary (build id: <run_id>)`、Marketplace は `0.3.1000040`。
  - kumie `canary` ブランチの `tools/package.ts` `canaryMarketplaceVersion()` が `X.Y.<1000000 + run_number>` で別に作っていることが原因。
- Lucivo の `canary-release.yml`: 以前は一度も存在しない。`AGENTS.repo.md` 4 章の「使わない」は 2026-12-06 のコミット `06a05af` で追加された。理由の記録はない。
- 確認した公式文書:
  - VS Code「Publishing Extensions」（版は整数のみ、最大の版へ自動更新、正式版は MINOR が偶数・Pre-release は奇数の推奨、削除した版は再利用不可）
  - GitHub Actions「Contexts」（`run_id`: 再実行で変わらない一意の番号。増加は明記されていない。`run_number`: ワークフローごとに 1 から増える。`run_attempt`: 再実行で増える）
- 作業途中の案: Lucivo `work/version-scheme/` の `proposal.md`（v1: 同じアプリの Pre-release 前提）・`proposal-v2.md`（v2: 別アプリ前提）。git 管理外でクラウド作業環境にだけある。

## 6. 次の 1 手

レビュー結果を feature ブランチに反映する。確定したら、`canary` へ入れて実際のワークフローで確認する。その後、kumie に同じ規則と流れを実装する（kumie への push 権限のある別作業で行う）。

## 7. 引き継ぎプロンプト

```text
Lucivo リポジトリで作業を再開する。推奨区分: 上位（設計判断を含む）。
1. ブランチ agent-notes/version-scheme の plan.md を読み、現状とレビュー観点を把握する。
2. ブランチ feature/Claude-Code-version-scheme がレビュー対象（共有ルール・スキル、Lucivo のワークフロー・スクリプト・文書）。
3. 次の 1 手: レビュー結果を feature ブランチに反映し、npm run lint を通してから canary へ入れて実ワークフローで確認する。
```
