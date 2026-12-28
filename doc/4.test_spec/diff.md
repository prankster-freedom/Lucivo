---
title: Lucivo テスト仕様 - DIFF（意味的 Markdown 差分表示）
description: DIFF ドメイン（構文非破壊ハイライト、体裁変更無視、章変更目次、表セル・図表・コード・数式差分、2 ファイル指定／同時 D&D、GitHub Diff URL、VS Code 差分プレビュー）のテスト仕様。
tags: ["Lucivo", "テスト仕様", "DIFF"]
---

# テスト仕様: 意味的 Markdown 差分表示（`DIFF`）

要求: [diff.md](../1.SRS/features/diff.md)（`FR-DIFF-001`〜`008`）／詳細設計: [diff.md](../3.sw_design_notes/features/diff.md)（`DD-DIFF-*`）／自動テスト: [tests/diff-engine.test.cjs](../../tests/diff-engine.test.cjs), [tests/github-diff-url.test.cjs](../../tests/github-diff-url.test.cjs), [tests/vscode-diff-host.test.cjs](../../tests/vscode-diff-host.test.cjs), [tests/e2e/diff.cjs](../../tests/e2e/diff.cjs)

## テスト戦略・レベル配分

変更時の影響分析は [doc/2.ARCHITECTURE.md](../2.ARCHITECTURE.md#35-テスト構成とプロダクトテスト依存責務マップl0l3) の 3.5 節（依存・責務マップ）を 1 次起点とし、差分エンジン純粋ロジック（L1）・VS Code ホスト契約（L2）・実ブラウザ画面結合（L3）へ責務を割り当てる。

| レベル | 担当する検証観点 | 主なテストファイル |
| :----- | :--------------- | :----------------- |
| `Static` | `@ts-nocheck` 排除、安全除算、ESLint、型検査、ID・依存マップ整合 | `tools/check-*.cjs`, `npm run test:static` |
| `Unit` | Myers 差分、体裁正規化、章アラインメント・移動検知、表セル比較、GitHub Diff URL 解析・純 TS SHA-256 | `tests/diff-engine.test.cjs`, `tests/github-diff-url.test.cjs` |
| `Integration` | VS Code 差分ホスト（URI 抽出、許可ルート、片側欠落、`openTextDiff`、`decodeJxl` の side 解決） | `tests/vscode-diff-host.test.cjs` |
| `E2E` | `js/diff.js` 遅延ロード、構文非破壊ハイライト、体裁変更のみバナー・厳密切替、目次・ジャンプ・フィルタ、表セル・図表・数式並置、2 ファイル比較／同時 D&D、GitHub Diff URL モック | `tests/e2e/diff.cjs`（`testDiff`） |

## 実行するコマンド

| レベル | 目的 | コマンド |
| :----- | :--- | :------- |
| `Static` | 静的検査・型検査・ESLint | `npm run test:static` |
| `Unit` | 差分エンジン・GitHub URL（L1） | `node tests/run-unit.cjs --stage=L1 --domain=DIFF` |
| `Integration` | VS Code 差分ホスト契約（L2） | `node tests/run-unit.cjs --stage=L2 --domain=DIFF` |
| `E2E` | `DIFF` スイート（L3） | `node tests/e2e.cjs testDiff`（または `--domain=DIFF`） |

## テストケース一覧

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-DIFF-001` | `Unit` | 構文非破壊インライン差分・オフセット算出 | `myers.ts` / `dom-highlight.ts` に対し、インラインコードや日本語を含む前後テキストを与えて差分範囲を算出する | 編集距離最小の区間が算出され、原文へ HTML タグを埋め込まずテキストノード単位の区間として返る | 自動（単体: `tests/diff-engine.test.cjs`） | FR-DIFF-001, ARC-DIFF-003, DD-DIFF-030 |
| `TC-DIFF-002` | `Unit` | 体裁変更無視と厳密比較切替 | 表パディング・ソフト改行・箇条書き記号（`-` vs `*`）・空行・CRLF のみが異なる文書ペアを `ignoreFormatting: true` / `false` で比較する | 既定（`true`）では意味差分 0 件かつ `formattingOnlyDiff === true` となり、厳密（`false`）では差分検出される。ハードブレーク差は保持される | 自動（単体: `tests/diff-engine.test.cjs`） | FR-DIFF-002, ARC-DIFF-002, DD-DIFF-020 |
| `TC-DIFF-003` | `Unit` | 章単位対応付けと移動検知 | 見出しの追加・削除・変更・順序入替を含む前後文書を `computeDocumentDiff` に与える | 各セクションが `equal` / `modified` / `added` / `removed` / `moved` に正しく分類される | 自動（単体: `tests/diff-engine.test.cjs`） | FR-DIFF-003, ARC-DIFF-002, DD-DIFF-021 |
| `TC-DIFF-004` | `Unit` | 表セル比較・図表・コード・数式ブロック | 表（セル変更・列増減）、Mermaid / PlantUML / Structurizr 図表、コード、数式を含む文書ペアを比較する | 表は変更セルのみ検出され、図表・コード・数式は対応ブロックペアと変更フラグ・ソース差分が生成される | 自動（単体: `tests/diff-engine.test.cjs`） | FR-DIFF-004, ARC-DIFF-002, ARC-DIFF-004, DD-DIFF-022, DD-DIFF-040 |
| `TC-DIFF-005` | `Unit` | GitHub Diff URL 解析・純 TS SHA-256 照合 | commit / compare / pull files / pull commits の各 URL（`#diff-<64hex>`・行サフィックス付き）と既知ファイルパスを解析・ハッシュ照合する | owner/repo/ref/targetHash が正しく抽出され、`sha256HexUtf8('AGENTS.repo.md')` が実 GitHub ハッシュと一致する | 自動（単体: `tests/github-diff-url.test.cjs`） | FR-DIFF-006, ARC-DIFF-005, DD-DIFF-050 |
| `TC-DIFF-007` | `Integration` | VS Code 差分ホスト契約・片側欠落・`openTextDiff`・`decodeJxl` | `diff-host.cjs` の URI 抽出・許可ルート・`LucivoDiffPreview` に対し、`git:` 側欠落ドキュメント、`diffRendered`、`openTextDiff`、`decodeJxl(side)` を送る | `git:` は許可ルートに含まれず、片側欠落でも起動し、`openTextDiff` で `vscode.diff` が呼ばれ、`decodeJxl` は指定側の文書で解決される | 自動（結合: `tests/vscode-diff-host.test.cjs`） | FR-DIFF-007, ARC-DIFF-006, DD-DIFF-060 |
| `TC-DIFF-010` | `E2E` | `js/diff.js` 遅延ロードと比較モーダル起動・復帰 | 初期起動直後に読み込まれたスクリプトを確認し、「開く」→「2 つのファイルを比較…」からモーダルを開いて比較実行し、`Esc` で閉じる | 初期起動時は `js/diff.js` 未読み込みで、比較実行時に遅延ロードされて `#diff-overlay` が表示され、`Esc` で閉じて元の閲覧状態に戻る | 自動 | FR-DIFF-001, FR-DIFF-005, FR-DIFF-008, ARC-DIFF-001, DD-DIFF-010, DD-DIFF-070 |
| `TC-DIFF-011` | `E2E` | 構文非破壊ハイライトと Light/Dark 外観連動 | インラインコード・数式を含む変更前後文書で差分表示を開き、描画テキストと `<mark class="diff-inline-*">`、Dark 切替を確認する | コードスパンや数式内に `<span data-diff` 等の生タグが露出せず、変更語に `<mark>` が付き、Dark 外観が `#diff-overlay[data-appearance="dark"]` に反映される | 自動 | FR-DIFF-001, ARC-DIFF-003, DD-DIFF-030 |
| `TC-DIFF-012` | `E2E` | 体裁変更のみバナー表示と厳密比較切替 | 表の桁揃えと箇条書き記号のみ違う 2 文書を比較し、バナーの厳密比較切替ボタンを押す | 既定では `.diff-format-only-banner` が表示され、厳密比較へ切り替えると差分ブロックが表示されてバナーが消える | 自動 | FR-DIFF-002, DD-DIFF-020 |
| `TC-DIFF-013` | `E2E` | 章変更目次・フィルタ・ジャンプ・同期スクロール切替 | 複数章（変更あり・変更なし・追加）の差分表示で、変更章のみフィルタ・前後ジャンプ・同期スクロール切替・目次開閉を操作する | フィルタで変更なし章が隠れ、ジャンプで `1/N` カウンタが進み、同期スクロール OFF で `.diff-split-independent` に切り替わる | 自動 | FR-DIFF-001, FR-DIFF-003, DD-DIFF-021 |
| `TC-DIFF-014` | `E2E` | 表セル強調・コード行差分・図表・数式並置 | 表・コード・Mermaid 図・GitGraph 図・ブロック数式を含む前後文書を比較する | 変更セルのみ強調され、コード行差分が描画され、図表の左右 SVG と折りたたみソース差分（`<details>`）、KaTeX 数式が描画される | 自動 | FR-DIFF-004, DD-DIFF-022, DD-DIFF-040 |
| `TC-DIFF-015` | `E2E` | 2 ファイル同時 D&D 起動と左右入替 | 2 つの Markdown ファイルをウィンドウへ同時ドロップし、「左右入替」ボタンを押す | 確認なしで差分オーバーレイが起動し、左右入替で左右ペインラベルが反転する | 自動 | FR-DIFF-005, DD-DIFF-070 |
| `TC-DIFF-016` | `E2E` | GitHub Commit Diff URL（`#diff-<sha256>`）読込とファイル切替 | Web 版で GitHub REST API と raw を Playwright `route` でモックし、`?url=<commit-url>#diff-<sha256>` で起動する | 対象ファイルが自動選択されて差分が表示され、`#diff-file-selector` から別 Markdown ファイルへ切り替えられる | 自動 | FR-DIFF-006, ARC-DIFF-005, DD-DIFF-050 |
