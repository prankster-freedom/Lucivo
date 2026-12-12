# 版番号の付与規則と、リリースフローの統一 — 作業計画・引き継ぎ

- 最終更新: 2026-12-13（JST）
- 対象リポジトリ: https://github.com/prankster-freedom/Lucivo（共有ルールの定義元）、https://github.com/prankster-freedom/kumie
- 本ブランチ（`agent-notes/version-scheme`）は引き継ぎメモ専用の Orphan ブランチ。`main` へ PR・マージしない。

## 1. 目的と進捗

Lucivo と kumie で、リリース用ワークフロー（`release.yml`・`canary-release.yml`）の構成と版の付け方を統一する。

1. 版番号と識別子の付与規則を、共有ルール・スキルとして決める（**レビュー反映完了**）。
2. その規則に沿って、標準のビルド・デプロイ・リリースのフローを共有ルール・スキルとして決める（**レビュー反映完了**）。
3. フローに沿って、両リポジトリの yml とスクリプトを実装し直す（Lucivo は**レビュー反映・ローカル検証完了**。実ワークフロー確認待ち。kumie は未着手）。

## 2. 対象ブランチとコミット構成

Lucivo のブランチ `feature/Claude-Code-version-scheme`（`canary` の `b4cc343` から分岐。PR は未作成）。

| コミット | 区分 | 主な内容 |
| :--- | :--- | :--- |
| `8908ea2`・`ee2cf32`・`25822d0` | 共有ルール・スキル（目的 1・2） | `AGENTS.md` 1.10、`.claude/skills/release/versioning.md`（版の規則・上限 `2,147,483,647` 確定・ロールフォワード原則・`preview: true`）、`SKILL.md`（標準の流れ・空振り抑止・`release-body.cjs` 契約・配布ファイル名の対象任意化）、ひな形 `version.cjs`・`release.yml`・`canary-release.yml` |
| `aef9902`・`3961d89` | Lucivo の実装（拡張・更新確認） | `tools/build-vscode-extension.cjs`（`--canary`、`preview: true`、説明文と README 冒頭の注意書き）、`vscode-extension/src/channel.cjs`・`extension.cjs`（正式版と同時に有効なら警告して中断）、`src/ts/ui/update-check.ts`（Canary スタンドアロン版は `lucivo-canary` リリースと比較）、`tests/vscode-extension.test.cjs` |
| `ac2421a`・`57a0e33` | Lucivo の実装（ワークフロー） | `.github/workflows/canary-release.yml`・`release.yml`・`deploy.yml`（空振り時の連鎖起動抑止、進行中 `canary` の先祖返り防止、`continue-on-error` 廃止と両ストア独立試行、`republish_tag` によるストア再公開、Artifacts API 復元とスタンドアロン ZIP 誤展開分岐の除去）、`tools/version.cjs`・`tools/release-body.cjs`、`tests/release-tools.test.cjs` |
| `616e14e`・`e36e441` | Lucivo の文書 | `FR-WORKSPACE-009`・`015`、`ARC-DELIVERY-003`〜`005`・`015`・`016`、`DD-WORKSPACE-032`、`DD-DELIVERY-029`〜`032`、`TC-DELIVERY-031`〜`034`、`doc/9.運用資料_リリース手順.md`（Open VSX の拡張別登録と新設拡張の初回手動公開必須手順）、`AGENTS.repo.md`、`README*.md` |

## 3. 確定した方針・設計判断

- **別アプリ分離**: 正式版と Canary はアプリの名称（VS Code 拡張 ID `<単位名>` / `<単位名>-canary`、表示名末尾に `Canary`）から分ける。Web・ZIP のみのリポジトリも同じ規則に揃える。
- **版の規則**:
  - 正式版: 人が決める `X.Y.Z`。表記は `X.Y.Z (build id: <run_id>)`。
  - Canary: CI が決める `X.Y.P`（`X.Y` は `main` の正式版、`P` は JST ビルド日時の `YYMMDDttt`、2026〜2099 年の間は 9 桁で単調増加、上限 `2,147,483,647` 以下）。表記は `X.Y.P-canary (build id: <run_id>)`。一度出した `X.Y` は巻き戻さない（ロールフォワード原則）。
  - `github.run_id` は識別専用とし、`github.run_number` は重複しうるため使わない。
- **Marketplace 公開と誤導入防止**: Canary は別拡張として通常の公開（`--pre-release` なし）で出し、manifest に `"preview": true`（Preview バッジ）を付け、説明文と同梱 `README.md` 冒頭に検証用である旨・同時有効化禁止を明記する。起動時に正式版が有効なら警告を出してコマンド登録前に中断する。
- **配布ファイル名**: 標準形を `<単位名>[-<種別・対象>]-<版>.<形式>` / `<単位名>-canary[-<種別・対象>]-<版>.<形式>`（`<種別・対象>` は複数配布物・対象 OS を区別するときのみ任意付与）とし、kumie と `vsce package` の標準出力に整合させた。Lucivo の正式版は公開済み名の後方互換を維持する。
- **ワークフロー連鎖とエラー制御**:
  - 1 チャネル 1 ビルドとし、`deploy.yml` はビルドせずアーティファクトを展開する（正式リリース後の `deploy.yml` 2 回実行は、`Canary Release` 障害時に本番公開サイトを巻き込まないため許容する）。
  - `Release` がタグ作成済み（`exists=true`）でスキップ終了したときは、新規タグ作成ステップの `conclusion` を確認して `canary-release.yml` と `deploy.yml` の空振り起動を抑止する。また未統合の `canary` ブランチが進行中のときは `main` による上書きを省略する。
  - ストア公開では `--skip-duplicate` も恒久的な `continue-on-error` も使わず、片方が失敗しても他方を試行する。`deploy.yml` はアーティファクト保存ステップの成功を見て起動するためストア障害に巻き込まれない。正式版でストア公開だけ失敗したときは `release.yml` の `workflow_dispatch`（`republish_tag` / `republish_store`）で既存 `.vsix` を再ビルドなしで再公開する。
- **更新確認とワークフロー名**:
  - スタンドアロン版の更新確認（`src/ts/ui/update-check.ts`）は、正式版は `releases/latest`、Canary は `releases/tags/lucivo-canary` を参照して各チャネル内で比較する。
  - Lucivo の `e2e.yml` は既存参照が多いため `ci.yml` へは改名せず、`AGENTS.repo.md` での対応付けを維持する。

## 4. 検証済み事項と実ワークフロー確認時の注意点

- **ローカル検証済み**:
  - `npm run lint`（制御文字・文書品質・トレーサビリティ `--strict=tc-no-impl,arc-no-dd,no-tc`・ESLint・型検査・`TC-DELIVERY-031`〜`034` を含む全単体テスト）通過。
  - 全ワークフロー YAML（共有ひな形 2 件＋Lucivo 3 件）の構文検証通過。
  - Canary VSIX（`Lucivo-canary-vscode-v1.4.261213032.vsix`）のビルド・包装と、`TC-WORKSPACE-033`・`testVscodeWebview`（`TC-DELIVERY-027`・`028`）を含む対象 E2E テスト（16/16 件）通過。
- **`canary` ブランチ投入時の注意**:
  - GitHub Actions の `on: workflow_run` はデフォルトブランチ（`main`）上の定義のみを参照する。新 `deploy.yml` が `main` に反映されるまでの間、`canary` への push では `canary-release.yml` だけが起動し、`Canary Release → Deploy` の自動連鎖は `main` 反映後に開通する。
  - VS Code Marketplace（`canary-release.yml` の方針追加）と Open VSX（先に `Lucivo-canary-vscode-v<版>.vsix` を手元から 1 回トークン公開して `miyabitones.lucivo-canary` を作成してから Trusted Publisher を登録）の初回準備が済むまでは、ストア公開ステップが失敗として記録される（プレリリースと Web 版アーティファクト作成は完了する）。

## 5. 次の 1 手

1. `feature/Claude-Code-version-scheme` を `canary` ブランチへ統合して push し、`canary-release.yml` の実動作（プレリリース `lucivo-canary`・アーティファクト `lucivo-web-canary`）を確認する。続けて初回ストア準備（`doc/9.運用資料_リリース手順.md`）を行い、`main` へ昇格させて `Canary Release → Deploy` 連鎖を確認する。
2. 確定した共有ルール・スキル（コミット `8908ea2`・`ee2cf32`・`25822d0`）を kumie へ取り込み、kumie の `release.yml`・`canary-release.yml`・`tools/` を同じ規則と流れに実装し直す。

## 6. 引き継ぎプロンプト

```text
Lucivo リポジトリで作業を再開する。推奨ツール・モデル区分: 標準（Antigravity: Gemini 4 Neon・Medium / Claude Code: Sonnet 5.5・Medium）。
1. ブランチ agent-notes/version-scheme の plan.md を読み、確定仕様と完了範囲を把握する。
2. ブランチ feature/Claude-Code-version-scheme（先端 e36e441）はレビュー反映・lint・対象 E2E 検証まで完了済み。
3. 次の 1 手: feature/Claude-Code-version-scheme を canary へ反映して canary-release.yml の実動作を確認し、問題なければ main 昇格 PR を作成する（その後 kumie へ展開する）。
```
