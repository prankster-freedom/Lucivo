---
title: Lucivo 詳細設計書 Visualモードのスラブ画像・印刷の詳細設計
description: スラブ画像エクスポートと、印刷・PDF の配布資料の詳細設計。
tags: ["Lucivo", "詳細設計", "VISUAL"]
---

# Visualモードのスラブ画像・印刷の詳細設計

本書は [visual.md](../visual.md)（VISUAL ドメインの入口）の一部である。ドメインの責務・統合契約・変更軸は入口を参照する。

## スラブ画像エクスポート

| ID            | 項目                   | 設計                                                                                                                                                                                                                             | 対応する要求    |
| :------------ | :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------- |
| DD-VISUAL-070 | スラブ操作ツールバー   | 各 `.exhibition-slab` の右上に `.slab-actions`（「画像コピー」`.btn-copy-slab`、「PNG保存」`.btn-export-slab`）を設置する。通常時は控えめ（低不透明度）、ホバー時またはフォーカス時に明瞭に表示する                              | `FR-VISUAL-017` |
| DD-VISUAL-071 | スラブ画像レンダリング | `exportSlabToBlob(slabEl)` は、スラブ要素の HTML/CSS を収集し、外部 CSS ルール（Tailwind / style.css）と計算済みスタイルを埋め込んだ SVG `<foreignObject>` を生成。非同期で `<canvas>` に描画（2 倍スケール）して高精細 PNG Blob を生成する | `FR-VISUAL-017`, `NFR-001`, `NFR-008` |
| DD-VISUAL-072 | クリップボード書き込み | `copySlabToClipboard(slabEl)` は、生成した Blob を `navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])` でクリップボードに格納しトースト通知する。非対応・拒否時は自動で PNG ダウンロードへフォールバックする | `FR-VISUAL-017` |
| DD-VISUAL-073 | PNG ファイル保存       | `saveSlabAsPng(slabEl)` は、スラブの見出し（章番号とタイトル）から安全なファイル名を組み立て、`<a>` のダウンロード属性で PNG ファイルとしてダウンロード保存する                                                                  | `FR-VISUAL-017` |

- **背景（DD-VISUAL-070）**: 閲覧の邪魔にならないよう右上に控えめに配置し、スライド素材化したいときに即座にアクセスできるようにする。
- **背景（DD-VISUAL-071）**: 外部ライブラリを追加せず標準の SVG foreignObject + Canvas を活用することで、軽量性とオフライン完結（`NFR-008`）を保つ。
- **DD-VISUAL-074（0.2.0 での操作部の停止）**: 0.2.0 では、`SLAB_IMAGE_EXPORT_ENABLED = false` とし、`buildSlabActionsHtml()` は空を返す（`.slab-actions` を出さない）。画像化の処理（`renderSlabToBlob()` など）は、作り直す（`CR-001`）まで残す。
  - 背景: 実装の `renderSlabToBlob()` は、`DD-VISUAL-071` と違い、スタイルシートを `foreignObject` に埋め込んでいない。さらに、描画に失敗するか 250ms を超えると、題名とリードを `fillText` で描くだけの簡易な絵に切り替わる。出力は誌面とまったく違う白いカードになっていた。`file://` で開いたアプリは自分の CSS の中身を読み出せないため、すぐには直せない。動かない機能を出さないよう、操作部だけを外した。

- **背景（DD-VISUAL-054）**: `overflow-wrap: anywhere` は、セルの最小幅の計算で文節の中の折り返しも数えるため、長い複合語が列の最小幅にならない。`word-break: auto-phrase` は実際の折り返しの位置に効くため、列の幅に余裕があれば文節の区切りで折り返す（`RGH-907`）。

## 印刷・PDF の配布資料

| ID            | 項目                   | 設計                                                                                                                                                                                                                                                                                                                                                                                                                                        | 対応する要求・デザイン          |
| :------------ | :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------ |
| DD-VISUAL-080 | 用紙と流し方           | 既定の `@page`（A4 縦・余白 14mm）と名前付きページ `@page lucivo-visual`（A4 横・余白 上下 18.5mm 左右 10mm）を定義する（版面は 16:10。`DD-VISUAL-084`）。`@media print` で `html`・`body`・`#workspace-main`・`#pane-preview`・`#preview-scroll` を `display: block`・`height: auto`・`overflow: visible` にし、画面の高さに固定したアプリの枠を外す。Visualモードは `.exhibition-wrap > *`（表紙とスラブ）に `page: lucivo-visual` と `break-before: page`（先頭は `auto`）を指定し、章の見出し（`h2`〜`h4`）の後で改ページしない（`break-after: avoid`）。カード・手順の項目・用語集の行・表の行・図のカード・コールアウト・コードは `break-inside: avoid`。高速モードは見出しの後で改ページせず、コード・表・コールアウト・図の枠・フロントマターを `break-inside: avoid` にする | `FR-VISUAL-016`, `DTP-VTPL-120` |
| DD-VISUAL-081 | 刷らないもの           | `body > :not(main)`（ヘッダー・スタイルバー・モーダル・トースト・発表の操作部）、`#pane-editor`、`#pane-preview > :not(#preview-scroll)`（状態の表示）、`.slab-actions`、`.vs-code-copy-btn`、`.signal-light-canvas`、手順型の光の演出（`.exhibition-slab .vs-steps::after`、`.exhibition-slab .vs-steps > li::after`）、図のカードの見出しのボタンを `display: none` にする。アニメーションと遷移を止め、`print-color-adjust: exact` で背景色・グラデーションを刷る。`setupVisualStageInteractions()` で `beforeprint` に `clearVisualStageSpotlight()` を登録し、スポットライト・章の注目の減光を外す。スラブの影は消し、1px の `--vs-card-border` の枠を付ける | `FR-VISUAL-016`, `DTP-VTPL-120` |
| DD-VISUAL-082 | 図の大きさ             | `[data-stage-index]` の高さの制限とスクロールを外し、図（`svg`）を `width: 100%`・`height: auto` にする。高さの上限は Visualモードで 105mm（`DD-VISUAL-084`）、高速モードで 200mm とし、縦横比を保って左右を余白にする（画面の判読性の下限 `min-width` は印刷では外す）                                                                                                                                                                     | `FR-VISUAL-016`, `DTP-VTPL-120` |
| DD-VISUAL-083 | 印刷の入口             | 保存メニューの `#menu-print`（「印刷 / PDF として保存…」）で、メニューを閉じて `window.print()` を呼ぶ                                                                                                                                                                                                                                                                                                                                      | `FR-VISUAL-016`                 |
| DD-VISUAL-084 | 16:10 の版面           | Visualモードの版面は、A4 横（`lucivo-visual`）の用紙で 16:10 になるよう、余白（上下 18.5mm・左右 10mm）で合わせる。用紙を選ぶ項目は置かない。印刷では `.exhibition-wrap` を `display: block` にし、章の枠の余白を 7mm・8mm、図の表示枠の余白を 5mm にする                                                                                                                                                                                   | `FR-VISUAL-016`                 |
| DD-VISUAL-085 | 見出しを本文と離さない | 高速モードの `h1`〜`h4` と、Visualモードの章の中の `h3`〜`h6` に `break-inside: avoid`・`break-after: avoid` を付け、`::after` に高さ `--print-keep`（高速モード 32mm、Visualモード 60mm）の透明な箱と、同じ量の負の `margin-bottom` を置く。高速モードの `h2` は印刷では `display: block` にする（左の飾りの線は `::before` の inline-block のまま）。段落とリストの項目は `orphans: 3`・`widows: 3`                                       | `FR-VISUAL-016`                 |
| DD-VISUAL-086 | 表・表紙・白紙のページ | 章の中の 15 行以下の `table`（`table:not(:has(tbody > tr:nth-child(16)))`）に `break-inside: avoid`、`thead` に `display: table-header-group` を付ける（1 ページに収まらない表はブラウザが行の境目で分け、見出しの行を繰り返す）。表紙（`.exhibition-hero`）は `break-inside: avoid` にし、余白を 8mm・10mm、題名を 22pt、説明を 10.5pt、目次の項目を 9pt に詰める。`#visual-stage-container` と `.exhibition-wrap` の上下の余白を 0 にする | `FR-VISUAL-016`                 |
| DD-VISUAL-087 | 上下中央に置く         | `.exhibition-wrap > :is(.exhibition-hero, .exhibition-slab)` を `min-height: 172mm`（版面の高さ 173mm から、端数で次のページにあふれないよう 1mm 引く）・`display: flex`・`flex-direction: column`・`justify-content: center` にする。版面より長い章は、枠が中身に合わせて伸びるため上から流れる                                                                                                                                            | `FR-VISUAL-016`, `DTP-SHOW-020` |
| DD-VISUAL-088 | ノンブルと柱           | `buildVisualStageHtml()` で表紙の題名（`heroTitle`）を CSS カスタムプロパティ `--print-doc-title` に設定し、`@page lucivo-visual` の `@bottom-left` に柱、`@bottom-right` に `counter(page) " / " counter(pages)` のノンブルを 8.5pt・控えめな色（`#64748b`）で出す。`@page :first` で表紙ページの柱・ノンブルは `content: none` とする                                                                                                     | `FR-VISUAL-016`, `DTP-VTPL-120` |
| DD-VISUAL-089 | 印刷の 1 ページ収容（2 段組み保持・段階的コンパクト化） | `applyReadableFit()`（`svg-postprocess.ts`）で求める図の判読できる幅 `fit.readableWidth`（`DD-MERMAID-050`）が A4 横 2 段組み右カラム有効幅（`440px`）を超える場合のみ `.exhibition-slab-split` に `data-print-stacked` を付与する。`print.css` では、`:not([data-print-stacked])` の解説＋図版型を画面の `.is-stacked` 状態に関わらず左右 2 段組み（`minmax(68mm, 5fr) minmax(0, 7fr)`, `gap: 7mm`）で刷り、`[data-print-stacked]` の横長図のみ全幅 1 段組み＋図高さ上限 `90mm` とする。また、標準リスト（5 項目以上で `0.92rem`・行間 `1.52`・余白 `0.25rem`、8 項目以上で `0.88rem`・行間 `1.45`・余白 `0.18rem`）、要点カード（5 項目以上）、縦手順（6 項目以上）を CSS `:has()` で段階的に詰める（`zoom` や印刷前の位置計測は使わない） | `FR-VISUAL-016`, `DTP-VTPL-120` |

- **背景（DD-VISUAL-084）**: 図（SVG）は途中で分けられない。図のある章が版面をわずかでも超えると、図だけが次のページへ送られ、章の見出しと図のカードの札だけが前のページに残っていた（`notation_sample.md` の A4 横で 41 ページのうち 11 か所）。画面の幅（vw）で決まる余白を印刷では固定の値にし、図の高さの上限を版面から決めたところ、32 ページになり、見出しが取り残されるページはなくなった。
- **背景（DD-VISUAL-085）**: 見出しの `break-after: avoid` だけでは、見出しの直後に本文が 1 行でも入れば改ページできるため、見出しと本文の 1 行だけがページの末尾に残ることがあった。見出しの下に一定の高さを確保させると、その高さが残らないときに見出しごと次のページへ送られる。箱は負の余白で打ち消すため、画面と同じ行送りのまま刷れる。見出しが `flex` だと箱が横に並んで高さを確保できないため、`h2` だけ `block` にする。Visualモードの章の見出し（`h2`）は章の先頭で改ページするため対象にしない。
- **採らなかった案（DD-VISUAL-084・135）**: 印刷の直前に各要素の位置を測って改ページを差し込む案。印刷の版面の幅で組み直した後の位置は、印刷の前には測れない。用紙を 16:10 そのものにする案。A4 の用紙に刷るときに、ブラウザが縮小して刷り、余白の大きさを決められない。

- **背景（DD-VISUAL-080）**: 名前付きページは Chromium 85 以降で使える。表紙とスラブにだけ付けることで、高速モードは既定の A4 縦のまま流せる。`zoom` で誌面を縮めて 1 ページに収める案は、Chromium がページに分割しなくなった（1 ページに切り詰められた）ため採らない。
- **背景（DD-VISUAL-082）**: 画面の `Fit` は図を表示枠の幅に合わせるため、縦長の図（9〜11 章のフローチャート・シーケンス図）は版面の幅いっぱいに拡大されて何ページも占めた。高さの上限を A4 横の版面の高さ（190mm）から章の見出しと図のカードの枠を引いた 120mm にすると、`visual-sample.md` の 19 枚のうち、大きな図・表を含む 10〜13 章以外は 1 ページに収まった。
- **背景（DD-VISUAL-081）**: 減光は利用者の操作（クリック）の状態であり、紙では解除する手段がないため、刷る前に外す。`beforeprint` はブラウザの印刷・PDF として保存のどちらでも発生する。
