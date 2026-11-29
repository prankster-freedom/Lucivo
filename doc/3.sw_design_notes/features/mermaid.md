---
title: Lucivo 詳細設計書 MERMAID（Mermaid 図の描画）
description: Mermaid 図の描画後処理、Visual 4 スタイルの配色、倍率・自動 2 段組み・パン/ズーム、矢印の形状の詳細設計と、MERMAID ドメインの責務・統合契約・変更軸。
tags: ["Lucivo", "詳細設計", "MERMAID", "Mermaid"]
---

# MERMAID（Mermaid 図の描画）の詳細設計

要求: [mermaid.md](../../1.SRS/features/mermaid.md)（`FR-MERMAID-001`〜`008`）／アーキテクチャ: [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 5.4（`ARC-MERMAID-001`〜`006`）／主なソース: `src/ts/diagram/{mermaid-config,scope,svg-postprocess,svg-visual-styles,svg-layout-fixes,scale-mode,pan-zoom}.ts`, `src/ts/ui/split-term-links.ts`

## 設計の 5 要素

### Functional Responsibilities

- 高速モードと Visualモード（4 スタイル）での全図種の描画、SVG の後処理と id の図ごとの一意化
- 図の倍率（`Fit` / `1:n` / `n:1` / `100%`）、拡大、PNG / SVG の書き出し、ドラッグ移動と `Ctrl` + ホイールのズーム
- 図ごとの矢印の形状（曲線 / 直角 / 直線）、Visualモードの自動 2 段組みと解説語句・図ノードの連動

### Encapsulated Knowledge

- Mermaid が出力する SVG の図種ごとの構造（クラス名・id・マーカー）と、版ごとの癖
- 図種別の配色変数、Dark / Light の枝ごとの色、判読できる幅（10px）の算出
- 2 段組みの幅判定と 1 段組みへのフォールバック

### Subdomain Classification

Core（揮発性: 高）。根拠は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.1。

### Integration Contracts

結合度の評価は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.2 が正本で、本書では再評価しない。

| 相手                     | 方向            | 強度                  | 共有する知識                                                                  | 契約の定義箇所 |
| :----------------------- | :-------------- | :-------------------- | :---------------------------------------------------------------------------- | :------------- |
| `WORKSPACE`（`render-pipeline.ts`） | WORKSPACE → MERMAID | 同一バンドル内の関数呼び出し | 描画の入口、描画世代、描画先のコンテナ                  | [workspace.md](workspace.md) の「描画先の管理」 |
| `STAGE`（`js/stage.js`） | STAGE → MERMAID | **Intrusive（現状）** | 光の対象を探すための Mermaid の出力クラス（`.flowchart-link`、`g.node` など） | Issue `#488`   |
| `VISUAL`                 | MERMAID ↔ VISUAL | Model                | スラブの構築（`buildVisualStageHtml()`）と 2 段組みの対象判定                 | [visual.md](visual.md) |
| Vendor（Mermaid）        | MERMAID → ライブラリ | Contract         | 初期化とテーマ変数。`securityLevel: strict`                                   | `ARC-MERMAID-002` |

### Change Vectors

次の変更は、MERMAID だけで済む。

- Mermaid の版更新と図種の追加、Visual のスタイルの追加・配色の調整
- 倍率・2 段組みの判定規則、矢印の形状の追加

## トピック別の詳細設計

| トピック                                                     | 内容               |
| :----------------------------------------------------------- | :----------------- |
| [mermaid/rendering.md](mermaid/rendering.md)                 | 描画先の後始末、SVG の後処理（id の一意化・図種ごとの装飾）、構文エラーの図の後片付け |
| [mermaid/styles.md](mermaid/styles.md)                       | Visualモードの配色（図種別の変数、Dark / Light、円グラフ・ガントなど） |
| [mermaid/scale-and-columns.md](mermaid/scale-and-columns.md) | 表示倍率、自動 2 段組み、ドラッグ移動と `Ctrl` + ホイール |
| [mermaid/edge-style.md](mermaid/edge-style.md)               | 図ごとの矢印の形状 |

描画の流れ（`renderApp()` から後処理まで）と描画先の管理は、描画パイプラインの設計として [workspace.md](workspace.md) にある。

## DD 索引

| ID               | 項目                                   | トピック                                                                       |
| :--------------- | :------------------------------------- | :----------------------------------------------------------------------------- |
| `DD-MERMAID-010` | 直前の正常描画                         | [描画先の後始末](mermaid/rendering.md)                                         |
| `DD-MERMAID-011` | 拡大表示の後始末                       | [描画先の後始末](mermaid/rendering.md)                                         |
| `DD-MERMAID-020` | id の一意化                            | [SVG の後処理（`postProcessSvg`）](mermaid/rendering.md)                       |
| `DD-MERMAID-021` | ノード装飾を適用する図種               | [SVG の後処理（`postProcessSvg`）](mermaid/rendering.md)                       |
| `DD-MERMAID-022` | シーケンス図の装飾                     | [SVG の後処理（`postProcessSvg`）](mermaid/rendering.md)                       |
| `DD-MERMAID-023` | マーカーの大きさ                       | [SVG の後処理（`postProcessSvg`）](mermaid/rendering.md)                       |
| `DD-MERMAID-024` | Mermaid 12 の出力への対応（`FR-MERMAID-003`） | [SVG の後処理（`postProcessSvg`）](mermaid/rendering.md)                |
| `DD-MERMAID-025` | ノードの文字の折り返し（`FR-MERMAID-003`、`DTP-004`） | [SVG の後処理（`postProcessSvg`）](mermaid/rendering.md)        |
| `DD-MERMAID-030` | Mermaid にエラーの図を描かせない       | [構文エラーの図の後片付け](mermaid/rendering.md)                               |
| `DD-MERMAID-040` | シーケンス図の配色（`NFR-004`）        | [配色](mermaid/styles.md)                                                      |
| `DD-MERMAID-041` | Visualモードの配色（`FR-MERMAID-003`） | [配色](mermaid/styles.md)                                                      |
| `DD-MERMAID-042` | 図種別の配色変数（`FR-MERMAID-003`）   | [配色](mermaid/styles.md)                                                      |
| `DD-MERMAID-043` | 空のエッジラベル（`FR-MERMAID-003`）   | [配色](mermaid/styles.md)                                                      |
| `DD-MERMAID-044` | Dark の Visualモード                   | [配色](mermaid/styles.md)                                                      |
| `DD-MERMAID-045` | Dark の枝ごとの色と円グラフの色（`FR-MERMAID-003`） | [配色](mermaid/styles.md)                                         |
| `DD-MERMAID-046` | Light の Visualモードの枝ごとの色（`FR-MERMAID-003`、`DTP-003`） | [配色](mermaid/styles.md)                            |
| `DD-MERMAID-047` | Light の Visualモードの円グラフの色（`FR-MERMAID-003`、`DTP-003`） | [配色](mermaid/styles.md)                          |
| `DD-MERMAID-048` | ガント・タイムライン・ジャーニーの文字と余白（`FR-MERMAID-003`、`NFR-005`、`DTP-004`） | [配色](mermaid/styles.md)      |
| `DD-MERMAID-049` | 4 象限チャートの点の名前と象限の塗り（`FR-MERMAID-003`、`DTP-003`） | [配色](mermaid/styles.md)                         |
| `DD-MERMAID-050` | 判読できる幅と `1:1` の原寸幅          | [表示倍率と図の中の数式](mermaid/scale-and-columns.md)                         |
| `DD-MERMAID-051` | シーケンス図の数式のずらし             | [表示倍率と図の中の数式](mermaid/scale-and-columns.md)                         |
| `DD-MERMAID-052` | 小さな図の拡大の上限                   | [表示倍率と図の中の数式](mermaid/scale-and-columns.md)                         |
| `DD-MERMAID-053` | 計算結果のキャッシュ                   | [表示倍率と図の中の数式](mermaid/scale-and-columns.md)                         |
| `DD-MERMAID-054` | 表示枠からはみ出す図                   | [表示倍率と図の中の数式](mermaid/scale-and-columns.md)                         |
| `DD-MERMAID-060` | 2 段組み対象スラブの構築               | [Visualモードの自動 2 段組みレイアウト](mermaid/scale-and-columns.md)          |
| `DD-MERMAID-061` | 2 段組みの CSS グリッド                | [Visualモードの自動 2 段組みレイアウト](mermaid/scale-and-columns.md)          |
| `DD-MERMAID-062` | 幅超過時の 1 段組みへの自動フォールバック | [Visualモードの自動 2 段組みレイアウト](mermaid/scale-and-columns.md)       |
| `DD-MERMAID-063` | 2 段組みの解説の置き方と図の拡大の上限 | [Visualモードの自動 2 段組みレイアウト](mermaid/scale-and-columns.md)          |
| `DD-MERMAID-064` | 図の表示倍率（Fit / 1:n / n:1 / 100%） | [Visualモードの自動 2 段組みレイアウト](mermaid/scale-and-columns.md)          |
| `DD-MERMAID-070` | ドラッグ移動                           | [図のドラッグ移動と Ctrl + ホイールの拡大・縮小](mermaid/scale-and-columns.md) |
| `DD-MERMAID-071` | Ctrl + ホイールの拡大・縮小            | [図のドラッグ移動と Ctrl + ホイールの拡大・縮小](mermaid/scale-and-columns.md) |
| `DD-MERMAID-072` | カーソルの位置を保つ                   | [図のドラッグ移動と Ctrl + ホイールの拡大・縮小](mermaid/scale-and-columns.md) |
| `DD-MERMAID-073` | 倍率の解除                             | [図のドラッグ移動と Ctrl + ホイールの拡大・縮小](mermaid/scale-and-columns.md) |
| `DD-MERMAID-074` | つかめることの表示                     | [図のドラッグ移動と Ctrl + ホイールの拡大・縮小](mermaid/scale-and-columns.md) |
| `DD-MERMAID-075` | 受け付けない場面                       | [図のドラッグ移動と Ctrl + ホイールの拡大・縮小](mermaid/scale-and-columns.md) |
| `DD-MERMAID-080` | 対象の判定                             | [設計](mermaid/edge-style.md)                                                  |
| `DD-MERMAID-081` | 既定の形状                             | [設計](mermaid/edge-style.md)                                                  |
| `DD-MERMAID-082` | 選択の保持                             | [設計](mermaid/edge-style.md)                                                  |
| `DD-MERMAID-083` | 描画への反映                           | [設計](mermaid/edge-style.md)                                                  |
| `DD-MERMAID-084` | 直角のクラス図のレイアウト             | [設計](mermaid/edge-style.md)                                                  |
| `DD-MERMAID-085` | 選択の UI                              | [設計](mermaid/edge-style.md)                                                  |
| `DD-MERMAID-086` | 選択の操作                             | [設計](mermaid/edge-style.md)                                                  |
| `DD-MERMAID-087` | 廃止する UI                            | [設計](mermaid/edge-style.md)                                                  |
