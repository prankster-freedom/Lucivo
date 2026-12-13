# 版番号の付与規則と、リリースフローの統一 — 作業計画・引き継ぎ

- 最終更新: 2026-12-13（JST）
- 対象リポジトリ: https://github.com/prankster-freedom/Lucivo（共有ルールの定義元）、https://github.com/prankster-freedom/kumie
- 本ブランチ（`agent-notes/version-scheme`）は引き継ぎメモ専用の Orphan ブランチ。`main` へ PR・マージしない。
- **Kumie 側への修正指示および両リポジトリの Trusted Publishing 設定・作り直し手順**: 同ブランチの **[kumie-migration-and-trusted-publishing.md](kumie-migration-and-trusted-publishing.md)** を参照。

## 1. 目的と進捗

Lucivo と kumie で、リリース用ワークフロー（`release.yml`・`canary-release.yml`）の構成と版の付け方を統一する。

1. 版番号と識別子の付与規則を、共有ルール・スキルとして決める（**完了** — 増分更新・再利用不可・整数版制約の普遍化を含む）。
2. その規則に沿って、標準のビルド・デプロイ・リリースのフローと VS Code 拡張公開標準を共有スキルとして決める（**完了** — `AGENTS.repo.md` 個別指定なし時の既定値として集約）。
3. フローに沿って、両リポジトリの yml・スクリプト・文書を整備する（**Lucivo は実装・文書スリム化・ローカル検証まで完了**。実ワークフロー確認・Trusted Publishing 設定と kumie 展開が次工程）。

## 2. 対象ブランチとコミット構成

Lucivo のブランチ `feature/Claude-Code-version-scheme`（`canary` の `b4cc343` から分岐、先端 `1c7a320`。PR は未作成）。

| コミット | 区分 | 主な内容 |
| :--- | :--- | :--- |
| `8908ea2`・`ee2cf32`・`25822d0`・`73b61fb` | 共有ルール・スキル（目的 1・2） | `AGENTS.md` 1.10、`.claude/skills/release/versioning.md`（単調増加・再利用不可・整数版制約の普遍化、上限 `2,147,483,647`、ロールフォワード原則、版注入環境変数と更新確認チャネル分離の標準）、`SKILL.md`（個別指定なし時の標準構成、`release-notes.md` と `README*.md` 直近 2 版の分担、`release-body.cjs`・`deploy.yml` 標準）、`vscode-publishing.md`（Canary 包装・OIDC 公開・独立試行・既存 `.vsix` 再公開・初回準備標準）、ひな形 `version.cjs`・`release.yml`・`canary-release.yml` |
| `aef9902`・`3961d89` | Lucivo の実装（拡張・更新確認） | `tools/build-vscode-extension.cjs`（`--canary`、`preview: true`、説明文と README 冒頭の注意書き）、`vscode-extension/src/channel.cjs`・`extension.cjs`（正式版と同時に有効なら警告して早期 `return`）、`src/ts/ui/update-check.ts`（Canary スタンドアロン版は `lucivo-canary` リリースと比較）、`tests/vscode-extension.test.cjs` |
| `ac2421a`・`57a0e33` | Lucivo の実装（ワークフロー） | `.github/workflows/canary-release.yml`・`release.yml`・`deploy.yml`（空振り時の連鎖起動抑止、進行中 `canary` の先祖返り防止、`continue-on-error` 廃止と両ストア独立試行、`republish_tag` によるストア再公開、Artifacts API 復元とスタンドアロン ZIP 誤展開分岐の除去）、`tools/version.cjs`・`tools/release-body.cjs`、`tests/release-tools.test.cjs` |
| `616e14e`・`e36e441`・`1c7a320` | Lucivo の文書 | `AGENTS.repo.md` 4 章・`FR-WORKSPACE-009`・`015`・`ARC-DELIVERY-003`〜`005`・`015`・`016`・`DD-WORKSPACE-032`・`DD-DELIVERY-029`〜`032`・`TC-DELIVERY-031`〜`034`・`doc/9.運用資料_リリース手順.md`・`README*.md`（共有スキル標準との重複を削減し、Lucivo 固有の具体値・例外のみにスリム化） |

## 3. 確定した方針・設計判断

- **普遍的制約に基づく別アプリ分離と単調増加版**:
  - パッケージレジストリ・各種ストア・OS インストーラー・更新機構に共通する「単調増加（増分）更新前提」「公開・削除済み版の再利用不可」「整数版のみの制約」を満たすため、配布先を問わず正式版（`<単位名>`、`X.Y.Z`）と Canary（`<単位名>-canary`、`X.Y.P`、`P` は JST `YYMMDDttt`）を別アプリに分ける。一度公開した `X.Y` や版番号は巻き戻さない（ロールフォワード原則）。
  - `github.run_id` は識別専用とし、`github.run_number` は重複しうるため使わない。版表記は環境変数 `<単位名大文字>_VERSION_OVERRIDE` で CI 注入しソースにコミットしない。
- **共有スキルへの標準集約（Progressive Disclosure）**:
  - 常時ロードの `AGENTS.md`（18.0 KB）と `AGENTS.repo.md`（12.7 KB）を 20 KB 以下に保ちつつ、両リポジトリ共通の規約（版定義、`release-notes.md` 全版＋`README*.md` 直近 2 版、`release-body.cjs` 英日 2 段構成、手動更新確認のチャネル分離、`deploy.yml` アーティファクト合成、VS Code 拡張の Canary 包装と OIDC 公開・再公開・初回準備）はすべて `.claude/skills/release/` に標準として集約した。
- **ワークフロー連鎖とエラー制御**:
  - 1 チャネル 1 ビルドとし、`deploy.yml` はアーティファクト保存ステップの成功時のみ起動して合成公開する。
  - `Release` のタグ既存スキップ時や進行中 `canary` 存在時は後続の空振り・上書きを抑止する。
  - ストア公開は Secrets・`--skip-duplicate`・恒久的な `continue-on-error` を使わず OIDC で独立試行し、正式版でストア公開のみ失敗したときは `republish_tag` で既存 `.vsix` を再ビルドなしで再公開する。

## 4. 検証済み事項

- `npm run lint`（制御文字・文書品質 `check-doc-quality.cjs`・トレーサビリティ `check-traceability.cjs --strict=tc-no-impl,arc-no-dd,no-tc`・ESLint・型検査・全 20 単体テストスイート）通過。
- 全ワークフロー YAML（共有ひな形 2 件＋Lucivo 3 件）構文検証、Canary `.vsix` ビルド・包装、対象 E2E テスト（`TC-WORKSPACE-033`・`testVscodeWebview` 16/16 件）通過。

## 5. 次のアクション

1. **Lucivo の実ワークフロー検証と Trusted Publishing 設定**:
   - `feature/Claude-Code-version-scheme` を `canary` へ反映して `canary-release.yml` の実動作を確認し、[kumie-migration-and-trusted-publishing.md](kumie-migration-and-trusted-publishing.md) 第 1 部に従って Marketplace・Open VSX の Trusted Publishing を設定したうえで `main` へ昇格させる（`on: workflow_run` の `Canary Release → Deploy` 連鎖は `main` 反映後に開通する）。
2. **Kumie への展開と Trusted Publishing 作り直し**:
   - [kumie-migration-and-trusted-publishing.md](kumie-migration-and-trusted-publishing.md) 第 2 部の修正指示と引き継ぎプロンプトを使って `kumie` リポジトリを改修し、第 1 部の手順で Open VSX Trusted Publishers 登録と `OVSX_PAT` 削除を行う。

## 6. 引き継ぎプロンプト（Lucivo 側継続用）

```text
Lucivo リポジトリで作業を再開する。推奨ツール・モデル区分: 標準。
1. ブランチ agent-notes/version-scheme の plan.md と kumie-migration-and-trusted-publishing.md を読み、確定仕様と完了範囲を把握する。
2. ブランチ feature/Claude-Code-version-scheme（先端 1c7a320）は共有スキル標準化・実装・文書スリム化・lint/E2E 検証まで完了済み。
3. 次の 1 手: feature/Claude-Code-version-scheme を canary へ反映して canary-release.yml の実動作を確認し、問題なければ main 昇格 PR を作成する（Kumie 側の改修は kumie-migration-and-trusted-publishing.md 2.4 節のプロンプトで開始する）。
```
