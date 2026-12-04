---
title: Lucivo 詳細設計書 VISUAL（Visualモードの誌面）
description: Visualモードの雛形・表紙・表・スラブ画像・印刷・数式の補足グラフ・版面比率の詳細設計と、VISUAL ドメインの責務・統合契約・変更軸。
tags: ["Lucivo", "詳細設計", "VISUAL"]
---

# VISUAL（Visualモードの誌面）の詳細設計

要求: [visual.md](../../1.SRS/features/visual.md)（`FR-VISUAL-001`〜`019`）／デザイン仕様の正本: [0.DTP/features/visual.md](../../0.DTP/features/visual.md)／アーキテクチャ: [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 5.6（`ARC-VISUAL-001`〜`013`）／主なソース: `src/ts/ui/{visual-stage,page-fit,slab-export,style-fonts}.ts`, `src/ts/math/plot*.ts`, `src/css/`

## 設計の 5 要素

### Functional Responsibilities

- 記述パターン別の雛形（リード・要点カード・手順・ステートメント・定義リスト）と修飾カード、ベクター装飾素材、スポットライト
- 表紙・目次・誌面の表・コード枠、数式の補足グラフ、アンビエント演出
- 版面の比率（横 16:10・縦 10:16）とページ割り、印刷・PDF の配布資料、スラブ画像エクスポート（保留）

### Encapsulated Knowledge

- 雛形の判定規則（要素の種類と文字数だけで決め、レイアウトを計測しない）と、その閾値（`TEMPLATE_LIMITS`。デザイン仕様と同じ値にする）
- 表紙の値の読み取りと表の列の判定、版面の `zoom` 段階詰めと続きページ分割
- 陽関数の TeX 数式の再帰下降解析と定義域の決定

### Subdomain Classification

Core（揮発性: 高）。根拠は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.1。

### Integration Contracts

結合度の評価は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.2 が正本で、本書では再評価しない。

| 相手    | 方向   | 強度                  | 共有する知識                                                        | 契約の定義箇所 |
| :------ | :----- | :-------------------- | :------------------------------------------------------------------ | :------------- |
| `PRESENTMODE`（`museum-walk`） | モード → VISUAL | Model | スラブの DOM クラス（`.exhibition-slab`、`[data-page-group]`）の暗黙の構造 | `ARC 4.4` の Risk 5（Minor） |
| `STAGE` | 双方向 | **Intrusive（現状）** | スポットライトの制御、色の二重管理（`LIGHT_COLORS` と `--vs-glow`） | Issue `#488`   |
| `MERMAID` | VISUAL ↔ MERMAID | Model     | 2 段組みのスラブ構築と図の幅                                        | [mermaid.md](mermaid.md) |
| `MARKDOWN` | VISUAL → MARKDOWN | Functional | コールアウトの出力、数式の補足グラフ                             | [markdown.md](markdown.md) |
| デザイン仕様 | 仕様 → 実装 | 値の一致    | 寸法・色・判定の条件。変えるときは先にデザイン仕様を直す            | [0.DTP/features/visual.md](../../0.DTP/features/visual.md) |

### Change Vectors

次の変更は、VISUAL だけで済む。

- 雛形・修飾カードの追加、表紙・表の表現の変更、ページ割りの規則の変更
- 印刷の用紙・柱・ノンブルの変更、数式の補足グラフの対応式の拡張

## トピック別の詳細設計

| トピック                                                 | 内容                                                 |
| :------------------------------------------------------- | :--------------------------------------------------- |
| [visual/templates.md](visual/templates.md)               | 雛形の判定・組み替え・表示、ベクター装飾素材、スポットライト |
| [visual/cover-and-tables.md](visual/cover-and-tables.md) | 表紙・目次・誌面の表                                 |
| [visual/export-and-print.md](visual/export-and-print.md) | スラブ画像エクスポート（保留）、印刷・PDF の配布資料 |
| [visual/math-plot.md](visual/math-plot.md)               | 数式の補足グラフ                                     |
| [visual/page-fit.md](visual/page-fit.md)                 | 版面の比率とページ割り                               |

## DD 索引

| ID              | 項目                                     | トピック                                                |
| :-------------- | :--------------------------------------- | :------------------------------------------------------ |
| `DD-VISUAL-010` | 雛形の判定                               | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-011` | 判定の呼び出し                           | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-012` | スタイルの配色                           | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-013` | リード型の組み替え                       | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-014` | 要点カード型の組み替え                   | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-015` | 手順型の組み替え                         | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-016` | ステートメント型の組み替え               | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-017` | ベクター装飾素材の要素付与               | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-018` | 動的スポットライトの制御                 | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-019` | ダイアグラム結線の光                     | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-020` | 要点カードの派生判定（KPI・タイムライン・比較） | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-021` | コード・ショーケースの装飾とコピー       | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-022` | 定義リスト型の判定と組み替え             | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-023` | 要点カード型の主役カード修飾             | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-024` | アンビエント演出のオプション制御         | [判定・組み替え・インタラクション](visual/templates.md) |
| `DD-VISUAL-030` | 雛形の要素スタイル                       | [表示](visual/templates.md)                             |
| `DD-VISUAL-031` | 項目ごとの色                             | [表示](visual/templates.md)                             |
| `DD-VISUAL-032` | 版面の幅での切替                         | [表示](visual/templates.md)                             |
| `DD-VISUAL-033` | 文節での折り返し                         | [表示](visual/templates.md)                             |
| `DD-VISUAL-034` | ベクター装飾素材の描画                   | [表示](visual/templates.md)                             |
| `DD-VISUAL-035` | スポットライトとホバー                   | [表示](visual/templates.md)                             |
| `DD-VISUAL-036` | 手順の光                                 | [表示](visual/templates.md)                             |
| `DD-VISUAL-037` | スタイル別の配色                         | [表示](visual/templates.md)                             |
| `DD-VISUAL-038` | Dark の外観                              | [表示](visual/templates.md)                             |
| `DD-VISUAL-039` | 定義リスト型の表示                       | [表示](visual/templates.md)                             |
| `DD-VISUAL-040` | Visualモードのコールアウト               | [表示](visual/templates.md)                             |
| `DD-VISUAL-041` | アンビエント・グラデーション＆有機的揺らぎの描画 | [表示](visual/templates.md)                     |
| `DD-VISUAL-042` | スタイル別見出し書体の遅延読み込みと配布先出し分け | [表示](visual/templates.md)                   |
| `DD-VISUAL-050` | 表紙の値の読み取り                       | [表紙と誌面の表](visual/cover-and-tables.md)            |
| `DD-VISUAL-051` | 表の列の判定                             | [表紙と誌面の表](visual/cover-and-tables.md)            |
| `DD-VISUAL-052` | 目次の組み立てと移動                     | [表紙と誌面の表](visual/cover-and-tables.md)            |
| `DD-VISUAL-053` | 表紙の表示                               | [表紙と誌面の表](visual/cover-and-tables.md)            |
| `DD-VISUAL-054` | 表の表示                                 | [表紙と誌面の表](visual/cover-and-tables.md)            |
| `DD-VISUAL-055` | 表紙のスペックバッジと透かし             | [表紙と誌面の表](visual/cover-and-tables.md)            |
| `DD-VISUAL-056` | 章番号の透かしあしらい                   | [表紙と誌面の表](visual/cover-and-tables.md)            |
| `DD-VISUAL-057` | 表の評価記号バッジ化                     | [表紙と誌面の表](visual/cover-and-tables.md)            |
| `DD-VISUAL-058` | ステージ発表のエンドカード               | [表紙と誌面の表](visual/cover-and-tables.md)            |
| `DD-VISUAL-059` | 長い標準章の 2 段組み                    | [表紙と誌面の表](visual/cover-and-tables.md)            |
| `DD-VISUAL-060` | 解説＋図版型の語とノードの光連動         | [表紙と誌面の表](visual/cover-and-tables.md)            |
| `DD-VISUAL-070` | スラブ操作ツールバー                     | [スラブ画像エクスポート](visual/export-and-print.md)    |
| `DD-VISUAL-071` | スラブ画像レンダリング                   | [スラブ画像エクスポート](visual/export-and-print.md)    |
| `DD-VISUAL-072` | クリップボード書き込み                   | [スラブ画像エクスポート](visual/export-and-print.md)    |
| `DD-VISUAL-073` | PNG ファイル保存                         | [スラブ画像エクスポート](visual/export-and-print.md)    |
| `DD-VISUAL-074` | 0.2.0 での操作部の停止                   | [スラブ画像エクスポート](visual/export-and-print.md)    |
| `DD-VISUAL-080` | 用紙と流し方                             | [印刷・PDF の配布資料](visual/export-and-print.md)      |
| `DD-VISUAL-081` | 刷らないもの                             | [印刷・PDF の配布資料](visual/export-and-print.md)      |
| `DD-VISUAL-082` | 図の大きさ                               | [印刷・PDF の配布資料](visual/export-and-print.md)      |
| `DD-VISUAL-083` | 印刷の入口                               | [印刷・PDF の配布資料](visual/export-and-print.md)      |
| `DD-VISUAL-084` | 16:10 の版面                             | [印刷・PDF の配布資料](visual/export-and-print.md)      |
| `DD-VISUAL-085` | 見出しを本文と離さない                   | [印刷・PDF の配布資料](visual/export-and-print.md)      |
| `DD-VISUAL-086` | 表・表紙・白紙のページ                   | [印刷・PDF の配布資料](visual/export-and-print.md)      |
| `DD-VISUAL-087` | 上下中央に置く                           | [印刷・PDF の配布資料](visual/export-and-print.md)      |
| `DD-VISUAL-088` | ノンブルと柱                             | [印刷・PDF の配布資料](visual/export-and-print.md)      |
| `DD-VISUAL-089` | 印刷の 1 ページ収容（2 段組み保持・段階的コンパクト化） | [印刷・PDF の配布資料](visual/export-and-print.md) |
| `DD-VISUAL-090` | TeX 数式の正規化と抽出                   | [数式の補足グラフ](visual/math-plot.md)                 |
| `DD-VISUAL-091` | 安全な再帰下降構文解析器                 | [数式の補足グラフ](visual/math-plot.md)                 |
| `DD-VISUAL-092` | 定義域と値域の自動決定                   | [数式の補足グラフ](visual/math-plot.md)                 |
| `DD-VISUAL-093` | オフスクリーン Canvas による PNG ラスター生成とキャッシュ | [数式の補足グラフ](visual/math-plot.md) |
| `DD-VISUAL-094` | 数式と補足グラフの併記                   | [数式の補足グラフ](visual/math-plot.md)                 |
| `DD-VISUAL-100` | 用途と比率を当てる条件                   | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-101` | ページの箱と縦配置                       | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-102` | 詰める段階                               | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-103` | 収まりの測り方                           | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-104` | 分け方の手順                             | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-105` | 分けた章の印と戻し方                     | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-106` | 決め直す時機と軽さ                       | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-107` | ステージ発表の `slide` 組版              | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-108` | 印刷と `scroll` の出力                   | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-109` | 他の処理                                 | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-110` | スライド・冊子・スマホ縦スクロールの組み | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-111` | 誌面用途を選ぶ UI                        | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-112` | URL の `layout`                          | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-113` | 表示倍率                                 | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-114` | PDF のロゴのリンク                       | [印刷・PDF](visual/export-and-print.md)                 |
| `DD-VISUAL-115` | 画面の大きさによらない組み               | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-116` | 冊子 2 段組みの順次組版とバランス        | [用途別誌面とページ割り](visual/page-fit.md)            |
| `DD-VISUAL-117` | 冊子の短い章の追い込み                   | [用途別誌面とページ割り](visual/page-fit.md)            |

## 実装上の注意

コードからは読み取りにくい点と、過去にはまった点。変えるときに確かめる。

- **雛形の判定の閾値**: 雛形を選ぶ条件の数値（`TEMPLATE_LIMITS`）は、デザイン仕様 `DTP-VTPL-001` と同じ値にする。変えるときは、デザイン仕様とテスト仕様（`TC-VTPL-*`）も直す（`DD-VISUAL-010`）。定義リスト型（`isGlossaryList()`）は要点カード型より先に調べる。順を入れ替えると、2〜6 個のダッシュ区切りの箇条書きが要点カード型になる（`DD-VISUAL-022`）。
- **雛形の装飾要素とスポットライト**: `applySlabTemplate()` で追加する `.vs-card-ornament`・`.vs-step-chevron`、および `decorateCodeBlocks()` で追加する `.vs-code-caret`・`.vs-code-copy-btn`、表紙の `.vs-cover-spec-pill` はテキストノードを持たない空要素とし、ラベルは `data-*` 属性＋CSS 擬似要素で描画する（`TC-VISUAL-012` が高速モードと Visualモードの `textContent` およびインライン要素数の完全一致を検査するため）。また、スポットライト操作（`setupVisualStageInteractions()`）は `#visual-stage-container` へのイベントデリゲーションとクラス付け替えだけで行い、`getComputedStyle` や再描画を呼ばない（`DD-VISUAL-018`, `TC-PERFORMANCE-002`）。
- **表紙の値と表の列の判定**: 表紙は `readCoverMeta()` がフロントマターの原文から読んだ値で組むため、`renderApp()` は `buildVisualStageHtml()` に YAML の原文を渡す。`author` / `date` は単一行スカラー値のみを読み取り、入れ子ブロックは無視する（`TC-VISUAL-030` の入れ子 `author.title` を除外するため）。表紙の上限（`COVER_LIMITS`）と表の列の判定（`NUMERIC_CELL`・`EMPTY_CELL`・`TABLE_LABEL_CHARS`）の値は、デザイン仕様 `DTP-VTPL-100`・`110` と同じにする。目次の項目は `button` のため、クリックの委譲で `a, button` を除外する前に処理する（`DD-VISUAL-050`〜`055`）。
- **スラブ画像エクスポート**: `renderSlabToBlob()` は SVG `foreignObject` と Canvas を使ってスラブを高解像度 PNG 化する。外部ライブラリを増やさず、オフラインで完結する（`NFR-008`）。スラブのクローンから `.slab-actions` と `canvas.signal-light-canvas` を除外して描画する。ただし、スタイルシートを埋め込んでおらず、失敗や 250ms の超過で題名とリードだけの簡易な絵に切り替わるため、出力は誌面にならない。0.2.0 では `SLAB_IMAGE_EXPORT_ENABLED = false` で操作部を出していない（`DD-VISUAL-074`、`CR-001`）。
- **印刷で隠れる場所**: `body` の直下（`main` 以外）と、`#pane-preview` の中の `#preview-scroll` 以外は、印刷で刷らない（`DD-VISUAL-081`）。文書の一部として刷る要素は `#preview-scroll` の中に置く。
- **ベクター装飾素材の着色と `file://` 対応**: `assets/motifs/*.svg`（`AST-005`〜`009`, `AST-108`〜`110`）は CSS の `mask` / `-webkit-mask` で読み込み、`background`（`--vs-c` や `--vs-c1〜4`、`#7DE3FF`）で着色する（`DD-VISUAL-034`, `DD-STAGE-057`）。Chromium で `file://` から開くと `mask-image: url('../assets/...')` が CORS エラーになるため、`.exhibition-wrap` の `--motif-*`（および `.stage-curtain-orbit`）に同一の SVG を `id='<ファイル名>.svg'` 付きの `data:image/svg+xml` で定義して参照する。`blockquote.vs-quote::before` は `content: "\201C"` を保ったまま `color: transparent` にして `quote-watermark.svg` をマスク表示する（`TC-VISUAL-015` が `::before` の `content` を検査するため）。
- **手順の接続線と光**: `.vs-steps::before` はベースの線だけとし（`TC-VISUAL-017` の接続線のコントラストの検査が `backgroundColor` を見る）、光は `.vs-steps::after` に描く。`li` に `z-index: 1` を付けて丸を光の前に出す。`--vs-cycle` と光の走る割合 70% は、`vs-comet-run` のキーフレームの `70%` と `--vs-i` の遅延に関係するため、まとめて変える（`DD-STAGE-034`〜`035`）。
- **雛形の値の正**: 雛形（`.vs-*`）の寸法・色は、デザイン仕様（[0.DTP/features/visual.md](../../0.DTP/features/visual.md)）を正とする。値を変えるときは、先にデザイン仕様を直す。
- **コンテナクエリの基準**: `.exhibition-wrap` は `container-type: inline-size` のコンテナで、雛形の `@container` はその幅（版面の幅）で判定する。`.exhibition-wrap` の幅を中身に合わせる指定（`width: max-content` など）にすると、コンテナの大きさが決まらなくなる（`DD-VISUAL-032`）。
- **印刷の指定**: `@media print` と `@page` は `src/css/print.css`（読み込みの最後）にまとめている。刷らないものは `body > :not(main)` などの構造で隠すため、`body` の直下や `#pane-preview` の中に要素を足すと、印刷でも隠れる。刷りたい要素は `#preview-scroll` の中に置く（`DD-VISUAL-080`〜`082`）。印刷の中で `zoom` を使うと、Chromium がページに分割しなくなる。
- **Visualモードの表**: 高速モードの表（`th, td`）は `!important` で枠線・余白を指定しているため、Visualモードの表（`.exhibition-wrap :is(th, td)`）も `!important` で上書きする。`!important` を外すと、高速モードの格子の枠線が残る（`DD-VISUAL-054`）。
