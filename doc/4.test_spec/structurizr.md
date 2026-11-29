---
title: Lucivo テスト仕様 - STRUCTURIZR（C4 モデル描画）
description: STRUCTURIZR ドメイン（DSL 2 パス解析、多ビュー切替、ドリルダウン、Implied relationships、式フィルタ、印刷/発表連携、単体テスト）のテスト仕様。
tags: ["Lucivo", "テスト仕様", "STRUCTURIZR", "C4モデル"]
---

# テスト仕様: Structurizr C4 モデル描画（`STRUCTURIZR`）

要求: [structurizr.md](../1.SRS/features/structurizr.md)（`FR-STRUCTURIZR-001`〜`004`）／詳細設計: [structurizr.md](../3.sw_design_notes/features/structurizr.md)（`DD-STRUCTURIZR-*`）／自動テスト: [tests/e2e/structurizr.cjs](../../tests/e2e/structurizr.cjs)・[tests/structurizr-core.test.cjs](../../tests/structurizr-core.test.cjs)

## 1. E2E 検証（Web 版描画・操作・印刷・発表連携・スタンドアロン版フォールバック）

| ID                   | 観点 | 分類                 | 手順 | 期待結果 | 確認方法 | 対応 ID |
| :------------------- | :--- | :------------------- | :--- | :------- | :------- | :------ |
| `TC-STRUCTURIZR-010` | Structurizr 多ビュー描画・初期ビュー・ドリルダウン・暗黙的関係・警告バッジ（Web 版） | Behavior | Web 版で ```` ```structurizr view=Containers ```` を含む文書を開く。警告バッジをクリックし、ドリルダウンバッジで `Components` へ遷移後、パンくずで戻り、`Context` タブへ切り替える | 初期表示が `Containers` で 3 タブが並び、カスタムスタイル（`#2563EB`）が反映される。未対応構文（`!include`・`theme`）がスキップされ警告バッジから一覧展開できる。ドリルダウンで `Components` へ遷移しパンくずで戻れる。`Context` で暗黙的関係（`.c4-edge-implied`）が描画され、コンソールエラーがない | 自動 | `FR-STRUCTURIZR-001`〜`004`, `ARC-STRUCTURIZR-001`〜`005`, `DD-STRUCTURIZR-010`〜`013` |
| `TC-STRUCTURIZR-011` | Structurizr Expand 切替・SVG 実色展開・単一ビュー非表示・致命的構文エラー（Web 版） | Integration Contract | `serializeExportSvg()` でエクスポート SVG を検証し、Expand モーダル内でビュータブを切り替える。続いて単一ビューの ```` ```structurizr-dsl ```` と波括弧不一致の構文エラー文書を開く | エクスポート SVG に `var(--c4-` が残らない。Expand モーダル内で別ビューへ切り替えられる。単一ビュー時は切替バーが非表示になる。致命的構文エラー時は行番号を含む `.c4-error-panel` が表示される | 自動 | `FR-MERMAID-004`, `FR-STRUCTURIZR-001`〜`004`, `ARC-STRUCTURIZR-003`, `ARC-STRUCTURIZR-005` |
| `TC-STRUCTURIZR-012` | Structurizr 全ビュー印刷（Web 版） | Integration Contract | 多ビューの Structurizr 文書で `ensureAllViewsRendered()` を実行後、`print` メディアをエミュレートする | `.lucivo-structurizr-print-all` に Workspace 内全 3 ビューの `<figure class="lucivo-structurizr-print-item">` と `<svg>` が格納され、印刷メディア時に画面用ビューポート・バーが非表示、全ビュー印刷コンテナが表示となる | 自動 | FR-VISUAL-016, FR-STRUCTURIZR-001〜004, ARC-STRUCTURIZR-007, DD-STRUCTURIZR-014 |
| `TC-STRUCTURIZR-013` | Structurizr ステージ発表内ビュー切替（Web 版） | Boundary | Visualモード（Dark）でステージ発表を開始し、Structurizr 図の章で HUD 操作部を確認後、`]` キーおよび `Shift+ArrowLeft` キーを押す | `.stage-c4-controls` が表示され、`]` と `Shift+ArrowLeft` でスライドを動かさずに同一ブロック内のビューが切り替わり、404 およびコンソールエラーがない | 自動 | FR-STAGE-002, FR-STRUCTURIZR-001〜004, ARC-STRUCTURIZR-006 |
| `TC-STRUCTURIZR-014` | Structurizr スタンドアロン版フォールバック（`NFR-008`） | Integration Contract | スタンドアロン版（`dist/index.html`、`file://`）で Structurizr コードブロックを含む文書を開き、`dist/js/structurizr.js` の有無も確認する | 通常のコードブロック（`code.language-structurizr`）と控えめな案内（`.lucivo-structurizr-standalone-notice`）が表示され、エラーにならず `window.LucivoStructurizr` および `dist/js/structurizr.js` が存在しない | 自動 | FR-STRUCTURIZR-001〜004, NFR-008, ARC-STRUCTURIZR-002 |
| `TC-STRUCTURIZR-015` | Structurizr Phase 2a（階層識別子・定数展開・内蔵 `default` テーマ、Web 版） | Integration Contract | Web 版で `!identifiers hierarchical`（ドット修飾参照 `ss.wa`・`ss.api`）・`!const` / `!constant` / `!var`・`theme default`（＋`styles` 上書き）を含む文書を開き、ビュー切替・ドリルダウンを行う | 警告バッジ（`.c4-warning-badge`）が表示されず、定数が展開されたタイトル・要素名と `theme default` の配色（`#08427b`）および `styles` 上書き色が反映され、階層識別子スコープのビューへ正常にドリルダウンできる | 自動 | FR-STRUCTURIZR-001〜004, ARC-STRUCTURIZR-003, ARC-STRUCTURIZR-005, DD-STRUCTURIZR-015〜017 |
| `TC-STRUCTURIZR-016` | Structurizr Phase 2b（`filtered` ビュー・式フィルタ、Web 版） | Behavior | Web 版で `filtered` ビュー（`include` / `exclude`）と式フィルタ（`exclude relationship.tag==Async`・`->api->`）を含む文書を開き、タブ一覧と各ビューの描画内容を切り替えて確認する | 警告バッジが表示されず、`filtered` のベースビューがタブ一覧から隠れ、`filtered include` で対象要素のみ描画され、`exclude relationship.tag==Async` で要素を残して該当エッジのみ除外され、`->api->` で直接接続要素のみ描画される | 自動 | FR-STRUCTURIZR-001〜004, ARC-STRUCTURIZR-003, DD-STRUCTURIZR-018、DD-STRUCTURIZR-019 |

## 2. コアエンジン単体テスト（Lexer / Parser / View Resolver / Themes）

| ID                   | 観点                                                                       | 分類 | 手順 | 期待結果 | 確認方法                                        | 対応 ID |
| :------------------- | :------------------------------------------------------------------------- | :--- | :--- | :------- | :---------------------------------------------- | :------ |
| `TC-STRUCTURIZR-020` | Structurizr Info String・字句解析・構文エラー位置特定（単体テスト）        | Unit | `node tests/structurizr-core.test.cjs` により、`parseStructurizrInfoString` の属性解析・大文字小文字吸収・非 Structurizr ブロック除外、および Lexer のトークン・行番号・未閉鎖エラーを検証する | Info String とトークンが正確に解析され、構文エラー時に正しい行番号付き `StructurizrSyntaxError` が送出される | 自動（単体: `tests/structurizr-core.test.cjs`） | `FR-STRUCTURIZR-001`, `ARC-STRUCTURIZR-003`, `DD-STRUCTURIZR-010` |
| `TC-STRUCTURIZR-021` | Structurizr 2 パス構文解析・識別子・定数・未対応構文スキップ（単体テスト） | Unit | `node tests/structurizr-core.test.cjs` により、2 パス構文解析、`!identifiers`（flat/hierarchical）、`!const` 定数展開、重複識別子警告、および未対応構文（`!include`, `deploymentEnvironment`, `dynamic` 等）の安全スキップを検証する | 識別子・定数が正しく解決され、未対応構文は致命的エラーにならず構造化警告として記録される | 自動（単体: `tests/structurizr-core.test.cjs`） | `FR-STRUCTURIZR-001`, `ARC-STRUCTURIZR-003`, `DD-STRUCTURIZR-011`, `DD-STRUCTURIZR-015`〜`017` |
| `TC-STRUCTURIZR-022` | Structurizr View Resolver・Implied Relationships・式フィルタ（単体テスト） | Unit | `node tests/structurizr-core.test.cjs` により、SystemLandscape/SystemContext/Container/Component ビュー解決、Implied Relationships 自動集約、`filtered` ビュー・式フィルタ評価を検証する | 各階層のノード・境界・外部要素・暗黙的関係・式フィルタ結果が仕様どおりに解決される | 自動（単体: `tests/structurizr-core.test.cjs`） | `FR-STRUCTURIZR-002`, `FR-STRUCTURIZR-003`, `ARC-STRUCTURIZR-003`, `DD-STRUCTURIZR-012`, `DD-STRUCTURIZR-018`, `DD-STRUCTURIZR-019` |
| `TC-STRUCTURIZR-023` | Structurizr 内蔵 `default` テーマ・スタイル統合・レイアウト検証（単体テスト） | Unit | `node tests/structurizr-core.test.cjs` により、内蔵 `default` テーマ適用、DSL `styles` との統合優先順位、およびレイアウト/テキスト計測の整合を検証する | テーマ色とカスタムスタイルのマージ結果およびレイアウト出力が仕様どおりになる | 自動（単体: `tests/structurizr-core.test.cjs`） | `FR-STRUCTURIZR-003`, `ARC-STRUCTURIZR-005`, `DD-STRUCTURIZR-013`, `DD-STRUCTURIZR-017` |
