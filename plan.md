# 版番号の付与規則と、リリースフローの統一 — 作業計画・引き継ぎ

- 最終更新: 2026-12-13 10:05（JST）
- 対象リポジトリ: https://github.com/prankster-freedom/Lucivo（共有ルールの定義元）、https://github.com/prankster-freedom/kumie
- 本ブランチ（`agent-notes/version-scheme`）は引き継ぎメモ専用の Orphan ブランチ。`main` へ PR・マージしない。
- **Kumie 側への修正指示および両リポジトリの Trusted Publishing 設定・作り直し手順**: 同ブランチの **[kumie-migration-and-trusted-publishing.md](kumie-migration-and-trusted-publishing.md)** を参照。

## 1. 目的と進捗

Lucivo と kumie で、リリース用ワークフロー（`release.yml`・`canary-release.yml`）の構成と版の付け方を統一する。

1. 版番号と識別子の付与規則を、共有ルール・スキルとして決める（**完了** — 増分更新・再利用不可・整数版制約の普遍化を含む）。
2. その規則に沿って、標準のビルド・デプロイ・リリースのフローと VS Code 拡張公開標準を共有スキルとして決める（**完了** — `AGENTS.repo.md` 個別指定なし時の既定値として集約）。
3. フローに沿って、両リポジトリの yml・スクリプト・文書を整備する:
   - **Lucivo**: **`main` 昇格完了**（PR #584、先端 `8854878`、2026-12-13 10:04 JST 自動 FF マージ、`canary` 自動削除済み）。`Canary Release` の GitHub プレリリース（`lucivo-canary`、`v1.4.261213409`）・Web canary アーティファクト保存・VS Code Marketplace 公開（`miyabitones.lucivo-canary`）の実動作を確認済み。
   - **残課題（Lucivo）**:
     1. Open VSX の初回 `.vsix` 公開と Trusted Publishers 登録（`miyabitones.lucivo-canary` 等。Marketplace の 4 ポリシーは既存設定のままで修正不要と確認済み）。
     2. CodeQL が PR #584 で検出した `tools/release-body.cjs`（`extractSection`）の High アラート 2 件（バックスラッシュ未エスケープ・正規表現インジェクション）の修正。
     3. 不要になった作業ブランチ（`feature/Claude-Code-version-scheme` 等）の整理（任意）。
   - **Kumie**: [kumie-migration-and-trusted-publishing.md](kumie-migration-and-trusted-publishing.md) 第 2 部に従って改修・展開する。

## 2. Lucivo `main` 反映済みコミット構成（PR #584）

`origin/main`（`6807f63`）からの 20 コミットを、共有ファイルとリポジトリ固有ファイルを分離した 7 コミットへ整理（整理前後ツリー完全一致検証済み）し、`main` へ Fast-Forward マージ済み（先端 `8854878`）。

| コミット | 区分 | 主な内容 |
| :--- | :--- | :--- |
| `e9aca9a` | 共有ルール | `AGENTS.md` の冒頭文言を修正し保守ルールを `pi` スキルへ移設 |
| `aa421a3` | 共有ルール・スキル（目的 1・2） | `AGENTS.md` 1.10、`.claude/skills/release/`（`versioning.md`・`SKILL.md`・`vscode-publishing.md`・ひな形 `version.cjs`・`release.yml`・`canary-release.yml`） |
| `65830b1` | Lucivo 実装（配布先） | VS Code 拡張版のための配布先 `vscode` を追加 |
| `4a1a3de` | Lucivo 実装（VS Code 拡張） | Markdown を Lucivo でプレビューする VS Code 拡張版を追加 |
| `947710a` | Lucivo 実装（Canary 拡張・更新確認） | Canary を別アプリとして包装し、競合警告と更新確認チャネル分離を追加 |
| `a237875` | Lucivo 実装（ワークフロー） | VS Code 拡張の Trusted Publishing 公開、`canary-release.yml`・`deploy.yml` 連携、`tools/version.cjs`・`tools/release-body.cjs` と単体テストを追加 |
| `8854878` | Lucivo 文書 | VS Code 拡張版・Canary リリース仕様・運用資料を整備し、共有スキル標準との重複を削減 |

## 3. 確定した方針・設計判断

- **普遍的制約に基づく別アプリ分離と単調増加版**:
  - 配布先を問わず正式版（`<単位名>`、`X.Y.Z`）と Canary（`<単位名>-canary`、`X.Y.P`、`P` は JST `YYMMDDttt`）を別アプリに分ける。一度公開した `X.Y` や版番号は巻き戻さない（ロールフォワード原則）。
  - `github.run_id` は識別専用とし、`github.run_number` は重複しうるため使わない。版表記は環境変数 `<単位名大文字>_VERSION_OVERRIDE` で CI 注入しソースにコミットしない。
- **共有スキルへの標準集約（Progressive Disclosure）**:
  - 常時ロードの `AGENTS.md`・`AGENTS.repo.md` を 20 KB 以下に保ちつつ、両リポジトリ共通の規約はすべて `.claude/skills/release/` に集約した。
- **Trusted Publishing 設定確認結果**:
  - **VS Code Marketplace**: Publisher `miyabitones` 配下の既存 4 ポリシー（`Lucivo Release` / `Lucivo Canary Release` / `Kumie Release` / `Kumie Canary Release`、いずれも Environment 空欄・拡張固定なし）は新 yml・ルールと完全一致しており**修正不要**（`Lucivo Canary Release` での実公開成功を確認済み）。
  - **Open VSX**: 拡張 ID ごとに 1 件ずつ登録かつ 1 版以上公開済みが必須のため、`kumie-migration-and-trusted-publishing.md` 1.4 節の手順で登録する。

## 4. 次のアクション

1. **Lucivo の CodeQL High アラート修正**:
   - `tools/release-body.cjs` の `extractSection` を `RegExp` 動的構築から行単位パースへ変更し、バックスラッシュ未エスケープ・正規表現インジェクションの 2 件のアラートを解消する。
2. **Open VSX Trusted Publishers 登録**:
   - GitHub Release（`lucivo-canary`、`v1.4.261213409`）に添付済みの `Lucivo-canary-vscode-v1.4.261213409.vsix` を用い、`kumie-migration-and-trusted-publishing.md` 1.4 節の手順で Open VSX 初回公開 → Trusted Publishers 登録 → 一時トークン削除を行う。
3. **Kumie への展開**:
   - `kumie-migration-and-trusted-publishing.md` 第 2 部の修正指示と引き継ぎプロンプトを使って `kumie` リポジトリを改修する（共有ファイルは Lucivo `main` 先端 `8854878` から同期）。

## 5. 引き継ぎプロンプト（次作業用）

```text
Lucivo リポジトリで作業を再開する。推奨ツール・モデル区分: 軽量〜標準。
1. ブランチ agent-notes/version-scheme の plan.md を読み、Lucivo main 反映済み（PR #584、先端 8854878）の現状を把握する。
2. 次の 1 手（Lucivo 側）: tools/release-body.cjs の extractSection で CodeQL が検出した 2 件の High アラート（バックスラッシュ未エスケープ・正規表現インジェクション）を、RegExp を使わない行単位パースへ修正し、tests/release-tools.test.cjs を確認のうえ main 向け PR を作成する。
（Kumie 側の改修は kumie-migration-and-trusted-publishing.md 2.4 節のプロンプトで開始する。）
```
