---
title: Lucivo 詳細設計書 MERMAID（Mermaid 図の描画）
description: Mermaid 図の描画後処理、Visual 7 スタイルの配色、倍率・自動 2 段組み・パン/ズーム、矢印の形状の詳細設計と、MERMAID ドメインの責務・統合契約・変更軸。
tags: ["Lucivo", "詳細設計", "MERMAID", "Mermaid"]
---

# MERMAID（Mermaid 図の描画）の詳細設計

要求: [mermaid.md](../../1.SRS/features/mermaid.md)（`FR-MERMAID-001`〜`011`）／アーキテクチャ: [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 5.4（`ARC-MERMAID-001`〜`009`）／主なソース: `src/ts/diagram/{core/*,layout-core/*,mermaid/*,styles/*,mermaid-config.ts,scope.ts,svg-helpers.ts,svg-postprocess.ts,svg-visual-styles.ts,svg-layout-fixes.ts,scale-mode.ts,pan-zoom.ts}`, `src/ts/ui/split-term-links.ts`

## 設計の 5 要素

### Functional Responsibilities

- 高速モードと Visualモード（7 スタイル）での全図種の描画、SVG の後処理と id の図ごとの一意化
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
| [mermaid/rendering.md](mermaid/rendering.md)                 | 描画先の後始末、SVG の後処理（id の一意化・図種ごとの装飾）、構文エラーの図の後片付け、Git グラフ独自描画 |
| [mermaid/styles.md](mermaid/styles.md)                       | Visualモードの配色（図種別の変数、Dark / Light、円グラフ・ガントなど） |
| [mermaid/scale-and-columns.md](mermaid/scale-and-columns.md) | 表示倍率、自動 2 段組み、ドラッグ移動と `Ctrl` + ホイール |
| [mermaid/edge-style.md](mermaid/edge-style.md)               | 図ごとの矢印の形状 |
| [mermaid/manual-layout.md](mermaid/manual-layout.md)         | 4 軸直交設計、4 図種手動レイアウト調整、二層ハイブリッド保存、スタイル枠同期 |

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
| `DD-MERMAID-090` | Git グラフ振り分けと共通状態遷移エンジン | [Git グラフ独自描画](mermaid/rendering.md)                                   |
| `DD-MERMAID-091` | Git グラフ固定トラック＋右側ポインタ SVG 描画 | [Git グラフ独自描画](mermaid/rendering.md)                              |
| `DD-MERMAID-092` | `HEAD`・コミット ID の図ごと表示切替 UI | [Git グラフ独自描画](mermaid/rendering.md)                                    |
| `DD-MERMAID-093` | Git コマンド列パーサーとスナップショット評価 | [Git グラフ独自描画](mermaid/rendering.md)                               |
| `DD-MERMAID-094` | ステップ再生 UI とアニメーション描画   | [Git グラフ独自描画](mermaid/rendering.md)                                     |
| `DD-MERMAID-100` | 共通 info-string 解析と図表レジストリ契約 | [手動レイアウトと 4 軸分離](mermaid/manual-layout.md)                       |
| `DD-MERMAID-101` | SVG 論理 ID 刻印と 4 図種独立アダプタ契約 | [手動レイアウトと 4 軸分離](mermaid/manual-layout.md)                       |
| `DD-MERMAID-102` | 汎用キャンバスドラッグ・ノード移動・クラスター一括移動 | [手動レイアウトと 4 軸分離](mermaid/manual-layout.md)          |
| `DD-MERMAID-103` | 形状別外周クリップと矢印形状連動エッジ再配線 | [手動レイアウトと 4 軸分離](mermaid/manual-layout.md)                    |
| `DD-MERMAID-104` | 二層ハイブリッド永続化スキーマと部分適用 | [手動レイアウトと 4 軸分離](mermaid/manual-layout.md)                        |
| `DD-MERMAID-105` | 編集時限定操作バー・Expand 同期・VS Code `WorkspaceEdit` 反映 | [手動レイアウトと 4 軸分離](mermaid/manual-layout.md)   |
| `DD-MERMAID-106` | スタイル・トーン層分離と `syncClusterDecorations` 契約 | [手動レイアウトと 4 軸分離](mermaid/manual-layout.md)          |

## 実装上の注意

コードからは読み取りにくい点と、過去にはまった点。変えるときに確かめる。

- **同じ id の重複**: 高速モードと Visualモードの両方に図を残すと、描画先と SVG 内の参照（矢じり・グラデーション）が非表示側に向く。表示しない側は空にし、SVG 内の id は図ごとに一意にしている（`DD-WORKSPACE-010`〜`012`, `DD-MERMAID-020`）。
- **Visualモードの装飾の範囲**: 図形の装飾は、フローチャート・状態遷移図・シーケンス図だけに適用する。他の図種に適用すると崩れる（`DD-MERMAID-021`）。
- **Dark の Visualモード**: カード背景は外観に合わせて暗くなるが、装飾したノードの塗り（色付きの図形・白いカード）は明るいままである。背景の上に直接描く線・文字は明るく、ノードの上の文字は暗く、それぞれ色を明示する（ページの文字色を継承させない。`DD-MERMAID-044`, `DD-MERMAID-051`）。
- **Mermaid の癖**（`12.3.0` で確認）:
  - シーケンス図のライフラインの class は `"actor-line 200"` になる（`10.9` 系は `"200"`。`DD-MERMAID-040`）。
  - タイムラインは、`10.9` 系では 1 つの図の中で同じ id を出力した。`12.3.0` では確認した例で重複しないが、id を一意にする処理は残している（`DD-MERMAID-020`）。
  - 状態遷移図の `<<choice>>` などは、遷移で使う前に宣言する必要がある。
- **描画結果のキャッシュのキー**: 図の SVG は、Mermaid のコードと見た目に関わる設定（外観、パレット、矢印の形状、スタイル、モード）のハッシュをキーにキャッシュする。図の見た目に影響する設定を追加したら、キーにも含める。含めないと、設定を変えても古い図が表示される。
- **DOM に入れる前と後**: `postProcessSvg()` は文書に入れていない要素を処理するため、計算後のスタイルや大きさは取れない。それらが必要な処理は `applyReadableFit()`（およびその中の `updateSlabSplit()`）のように DOM に入れた後に行う。キャッシュから表示するたびにも呼ぶ。
- **構文エラーの図**: Mermaid には `suppressErrorRendering: true` を渡し、`processDirtyBlocks()` の `catch` で `#d<描画 ID>` が残っていれば消す。Mermaid は構文エラーのときに `body` へエラーの図を描いたまま例外を投げるため（`DD-MERMAID-030`）。
- **Mermaid の `securityLevel`**: `strict` にしている。`loose` に戻すと、開いた Markdown の図の中の HTML とクリック時のスクリプト呼び出しが有効になる。
- **Mermaid の設定は描画ごと**: `mermaid.initialize()` はグローバルな設定のため、図ごとに異なる設定（モード、矢印の形状）は、各図の `mermaid.render()` の直前に `setupMermaid()` で設定し直している。レイアウトも図ごとで、`getMermaidLayout(code, curve)` が決める（直角のクラス図とマインドマップは Mermaid の既定のレイアウト、他は `dagre`。`DD-MERMAID-084`）。既定のレイアウトでは `curve` の設定が効かないため、直角以外の形状やフローチャートをこの分岐に入れない。
- **図のドラッグと Ctrl + ホイール**: `setupDiagramPanZoom()` は、図のカードではなく `document` にイベントを 1 回だけ付ける（`DD-MERMAID-070`）。カードは描画のたびに作り直されるため。`wheel` は `passive: false` で付けないと `preventDefault()` が効かず、ブラウザのページ全体のズームが起きる。拡大の幅は CSS 変数 `--zoom-width` で渡す（`DD-MERMAID-071`）。SVG の `style` の幅は、`Fit` / `1:1` の CSS の `!important` に負ける。
- **図の表示枠**: `justify-content` は `flex-start` のままにし、中身は左右の `margin: auto` で中央に置く。`center` に戻すと、表示枠より広い図の左側がスクロールで見えなくなる（`DD-MERMAID-054`）。
