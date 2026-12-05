---
title: Lucivo テスト仕様 - PLANTUML（PlantUML ユースケース図描画）
description: PLANTUML ドメイン（ユースケース図判定・解析・レイアウト・SVG 描画、非ユースケース図フォールバック、Web/スタンドアロン両対応、単体テスト）のテスト仕様。
tags: ["Lucivo", "テスト仕様", "PLANTUML", "ユースケース図"]
---

# テスト仕様: PlantUML ユースケース図描画（`PLANTUML`）

要求: [plantuml.md](../1.SRS/features/plantuml.md)（`FR-PLANTUML-001`〜`003`）／詳細設計: [plantuml.md](../3.sw_design_notes/features/plantuml.md)（`DD-PLANTUML-*`）／自動テスト: [tests/e2e/plantuml.cjs](../../tests/e2e/plantuml.cjs)・[tests/plantuml-core.test.cjs](../../tests/plantuml-core.test.cjs)

## 1. E2E 検証（描画・フォールバック・警告/エラー・実色エクスポート・スタンドアロン対応）

| ID                | 観点 | 分類 | 手順 | 期待結果 | 確認方法 | 対応 ID |
| :---------------- | :--- | :--- | :--- | :------- | :------- | :------ |
| `TC-PLANTUML-010` | PlantUML ユースケース図描画・非ユースケース図フォールバック・警告バッジ（Web 版） | Behavior | Web 版でユースケース図（`actor`, `usecase`, `rectangle`, `<<include>>`, `note`, 未対応 `skinparam`）とシーケンス図が混在する文書を開く。警告バッジをクリックし Visualモードへ切り替える | ユースケース図が `.lucivo-puml-svg`（アクター・楕円・境界・関係線・ノート）として描画され、警告バッジからスキップ理由を展開できる。シーケンス図は `.lucivo-plantuml-fallback` の通常コードブロック＋案内で表示され、エラーにならない | 自動 | `FR-PLANTUML-001`〜`003`, `ARC-PLANTUML-001`〜`003`, `DD-PLANTUML-010`〜`014` |
| `TC-PLANTUML-011` | PlantUML SVG 実色エクスポート・構文エラー表示・スタンドアロン版動作（`NFR-008`） | Integration Contract | Web 版で `serializeExportSvg()` と波括弧不一致の構文エラー文書を確認し、続けてスタンドアロン版（`dist/index.html`、`file://`）でユースケース図とシーケンス図の混在文書を開く | エクスポート SVG に `var(--puml-` が残らない。構文エラー時は行番号を含む `.puml-error-panel` が表示される。スタンドアロン版でも `dist/js/plantuml.js` によりユースケース図が正常描画され、コンソールエラーがない | 自動 | `FR-PLANTUML-001`〜`003`, `NFR-008`, `ARC-PLANTUML-002`, `ARC-PLANTUML-003`, `DD-PLANTUML-013`, `DD-PLANTUML-014` |

## 2. コアエンジン単体テスト（Detector / Parser / Layout / Renderer）

| ID                | 観点 | 分類 | 手順 | 期待結果 | 確認方法                                     | 対応 ID |
| :---------------- | :--- | :--- | :--- | :------- | :------------------------------------------- | :------ |
| `TC-PLANTUML-020` | PlantUML 言語判定とユースケース図／非ユースケース図判別（単体テスト） | Unit | `node tests/plantuml-core.test.cjs` により、`isPlantUmlInfoString` と `isPlantUmlUseCaseDiagram`（ユースケース図・短縮記法・シーケンス図・クラス図・状態図・アクティビティ図・ガントチャート）を検証する | ユースケース図のみ `true`、シーケンス図・クラス図・状態図・アクティビティ図・非 UML 図は `false` を返す | 自動（単体: `tests/plantuml-core.test.cjs`） | `FR-PLANTUML-001`, `FR-PLANTUML-002`, `ARC-PLANTUML-001`, `DD-PLANTUML-010` |
| `TC-PLANTUML-021` | PlantUML ユースケース図パーサー・未対応スキップ・構文エラー（単体テスト） | Unit | `node tests/plantuml-core.test.cjs` により、`actor`/`usecase`/短縮記法/ネストコンテナ/関係線（`--`, `-->`, `..>`, `<\|--`, 方向ヒント）/ノート/`skinparam` スキップ/波括弧不一致エラーを検証する | 全要素・ネスト境界・関係・ノートが構造化され、未対応構文は警告記録、波括弧不一致は行番号付き例外を送出する | 自動（単体: `tests/plantuml-core.test.cjs`） | `FR-PLANTUML-001`, `ARC-PLANTUML-002`, `DD-PLANTUML-011` |
| `TC-PLANTUML-022` | PlantUML 依存ゼロレイアウト・LR/TB・主副アクター配置（単体テスト） | Unit | `node tests/plantuml-core.test.cjs` により、LR/TB 方向、主アクター左・副アクター右配置、ユースケース間層分け、ネスト境界内包、ノート配置を検証する | 全要素が正の座標に非重複配置され、コンテナが子要素を内包し、関係線端点とラベル座標が正しく算出される | 自動（単体: `tests/plantuml-core.test.cjs`） | `FR-PLANTUML-001`, `ARC-PLANTUML-002`, `ARC-PLANTUML-003`, `DD-PLANTUML-012` |
| `TC-PLANTUML-023` | PlantUML SVG レンダリング・色サニタイズ・要素出力（単体テスト） | Unit | `node tests/plantuml-core.test.cjs` により、`renderPlantUmlUseCaseSvg` と `sanitizeCssColor` の出力（スティックフィギュア・楕円・パッケージ/矩形・矢印マーカー・ノート・XSS 防止）を検証する | 正しい SVG 構造と `--puml-*` トークン参照が出力され、不正な CSS 色指定や HTML 特殊文字が安全に処理される | 自動（単体: `tests/plantuml-core.test.cjs`） | `FR-PLANTUML-001`, `FR-PLANTUML-003`, `NFR-003`, `ARC-PLANTUML-003`, `DD-PLANTUML-013` |
