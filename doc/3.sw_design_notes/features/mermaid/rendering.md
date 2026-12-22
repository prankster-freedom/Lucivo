---
title: Lucivo 詳細設計書 Mermaid 描画後処理の詳細設計
description: 図の描画後の後始末、SVG 後処理（id の一意化・図種ごとの装飾）、構文エラー図の後片付けの詳細設計。
tags: ["Lucivo", "詳細設計", "MERMAID"]
---

# Mermaid 描画後処理の詳細設計

本書は [mermaid.md](../mermaid.md)（MERMAID ドメインの入口）の一部である。ドメインの責務・統合契約・変更軸は入口を参照する。

## 描画先の後始末

非表示側コンテナの破棄・描画世代・探索範囲は、[../workspace.md](../workspace.md)（`DD-WORKSPACE-010`〜`012`）にある。ここには、その後の後始末（直前の正常描画・拡大表示）だけを書く。

| ID             | 項目             | 設計                                                  | 対応する要求     |
| :------------- | :--------------- | :---------------------------------------------------- | :--------------- |
| DD-MERMAID-010 | 直前の正常描画   | 直前の正常描画（LKG）は、図の番号とモード（`std` / `vis-<スタイル>`）の組で保持する。構文エラーのとき、別のモードの図が表示されないようにするため | `NFR-002` |
| DD-MERMAID-011 | 拡大表示の後始末 | 拡大モーダルを閉じたら、モーダルに複製した SVG を消す | `FR-MERMAID-004` |

## SVG の後処理（`postProcessSvg`）

`aria-roledescription` 属性で図種を判定し、モードに応じて装飾した後、id を一意にする。

| ID             | 項目                     | 設計                                                                                                                                                                                                                      | 対応する要求     |
| :------------- | :----------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------- |
| DD-MERMAID-020 | id の一意化              | SVG 内のすべての id に SVG 自身の id を接頭辞として付け、属性中の `url(#…)`（`style` 属性の `url("#…")` を含む）、`href` / `xlink:href`、`aria-labelledby` / `aria-describedby` の参照を書き換える。1 つの SVG の中で同じ id が重複する場合（タイムラインの `node-undefined` など）は、2 つ目以降に連番を付け、参照は最初の要素に向けたままにする | `FR-MERMAID-003`, `NFR-004` |
| DD-MERMAID-021 | ノード装飾を適用する図種 | `NODE_DECORATED_TYPES`（`flowchart-v2` / `flowchart` / `stateDiagram`）だけに、`g.node` の形・塗りの置き換えとサブグラフの装飾を適用する                                                                                  | `FR-MERMAID-003` |
| DD-MERMAID-022 | シーケンス図の装飾       | シーケンス図には、モードに応じて DD-MERMAID-040 と DD-MERMAID-041 を適用する                                                                                                                                              | `NFR-004`        |
| DD-MERMAID-023 | マーカーの大きさ         | Visualモードでノード装飾を適用した図は、線幅を基準に拡大されるマーカー（`markerUnits` が既定のもの）を、`viewBox` を付けたうえで `userSpaceOnUse` の固定サイズ（元の 1.6 倍）にする。線を太くすると矢じりが巨大になるため | `FR-MERMAID-003` |

- **背景（DD-MERMAID-020）**: Mermaid は、シーケンス図の矢じり（`#arrowhead`, `#crosshead`, `#filled-head`, `#sequencenumber`）、ER 図の端点、ジャーニー図・タイムラインの矢じりを、図をまたいで同じ id で出力する。同じページに同じ id があると、`url(#…)` は文書中で最初の要素を参照する。参照先が非表示の要素や別の図の要素になると、矢じりやグラデーションが描かれないか、別の図の配色になる。
- **背景（DD-MERMAID-021）**: 判定に `aria-roledescription` を使うのは、Mermaid がすべての図種でこの属性に図種名を出力するため（`12.3.0` で同梱サンプルの全図種を確認した）。

### DD-MERMAID-024 Mermaid 12 の出力への対応（`FR-MERMAID-003`）

Mermaid 12 は既定の見た目・レイアウト・余白が 10 系と異なり、図の装飾が前提にする出力の構造も変わった。従来の組版と装飾を保つため、次の設定と後処理を行う。

- `look: 'classic'` と `layout: 'dagre'` を指定する。既定の `neo` と `elk` では `flowchart.curve` が効かず、矢印の形状を選べない（`FR-MERMAID-005`）
- 直角のクラス図にも `layout` を指定しない（`edge-style.md` の DD-MERMAID-084）
- マインドマップには `layout` を指定しない。`dagre` を指定すると、放射状ではなく樹形に配置される。`layout` は図種によらず図全体に効くため、図ごとに `setupMermaid` の引数で切り替える
- `flowchart.padding` と `state.padding` は 10 系の約半分の値にし、`minNodeWidth` を 0 にする。12 は余白を両側に効かせ、短いラベルも最小幅まで広げるので、そのままでは図が広がり、Visualモードの 2 段組みが 1 段に変わる
- フローチャートのスタジアム形のノードは `path` で出力されるので、`rect` に置き換える（`normalizeStadiumNodes`）。クラス図や要件図の箱も同じ `g.basic.label-container` で出力されるので、フローチャートの `outer-path` に限る
- 状態遷移図の分岐（`<<choice>>`）とフォーク・ジョイン（`<<fork>>` / `<<join>>`）は `path` で出力されるので、10 系と同じ `polygon.state-start` と `rect.fork-join` に置き換える（`normalizeStateNodes`）。図の装飾と CSS がこの形を前提にしている
- 矢印のラベルは `.labelBkg` と `p` で包まれる。背景と余白が重なって十字形に見えないよう、背景は `span.edgeLabel` の 1 枚だけにする（`style.css`）

### DD-MERMAID-025 ノードの文字の折り返し（`FR-MERMAID-003`、`DTP-004`）

- 文節の折り返し: ノードの文字（`.nodeLabel` とその `p`）に `word-break: auto-phrase` と `text-wrap: balance` を指定する（`diagrams.css`）。全モードに適用する。
- 番号と本文を同じ行に: フローチャートの図を描く直前に、ノードの文字の先頭の番号の後の空白を、改行しない空白（U+00A0）に置き換える（`prepareMermaidSource`、`mermaid-config.ts`）。対象は、形の開き記号（`[`・`(`・`{`・`>`）または引用符 `"` の直後の「数字 1〜3 桁 + 任意の英字 1 字 + ピリオド（`.` / `．`）」と、それに続く空白で、空白の後に文字が続くときに限る。改行しない空白は、Mermaid の文字参照 `#160;` で渡す（Mermaid が描くときに文字に変える）。文字そのものをソースに書くと、ソースとビルドの出力に見えない文字が入り、`npm run lint` で止まる（esbuild は `String.fromCharCode(0xa0)` も文字に置き換えて出力する）。著者の Markdown と、描画結果のキャッシュのキー（元のコード）は変えない。
- 測るときと描いた後の太さをそろえる: Visualモードでは、ノードの文字の太さ（`VISUAL_NODE_LABEL_WEIGHT`。shapes・cards・circles は 700、editorial は 600）を Mermaid の `themeCSS` に渡す（`setupMermaid`）。後処理（`svg-visual-styles.ts`）も同じ定数で太さを付ける。高速モードの `themeCSS` は空にする。
- 背景: Mermaid 12 は、ノードの文字を既定の幅（`flowchart.wrappingWidth`、120px）で文字単位に折り返していた。「集ま／る」のような語の途中の改行と、1 文字だけの最終行ができていた（#145）。Mermaid は図の SVG を文書の中に置いて文字の大きさを測るため、アプリの CSS（文節の折り返し）も、図の `<style>`（`themeCSS`。Mermaid は描く前に入れる）も、測るときに効く。このため、1 つの文節が幅より長いときは、ノードが広がって 1 行に収まり、形からはみ出さない。
- 背景（番号）: `auto-phrase` は番号の後の空白を折り返しの候補にするため、CSS だけでは「1.／ユーザー入力イベント検知」のように番号だけの行ができる。
- 背景（太さ）: Visualモードの後処理は、測った後に文字を太くする（600 → 700）。太くした文字が測った幅に収まらずに折り返し、1 行分の高さの形（スタジアム形など）から下にはみ出していた。
- 採らなかった案: 著者に `<br>` で改行を書かせる案（Markdown をそのまま使える方針に反する）。後処理で行を組み直す案（後処理は DOM に入れる前の SVG に行うため、文字の幅を測れない。測れる `applyReadableFit` では、ノードの大きさと矢印の位置がもう決まっている）。折り返しの幅（`wrappingWidth`）を広げる案（横に並ぶ図が縮んで文字が小さくなる。縦長の図の横の空白（#146）と合わせて検討する）。
- 対応していないブラウザ（`auto-phrase` に対応していない Firefox・Safari）では、通常の折り返しになる。番号の置き換えと太さの統一は、どのブラウザでも効く。
- 2 段カード（`cards`）では、上部の帯の分だけ文字を下へずらす（`capH / 2`）ため、`setupMermaid` 側で `flowchart.padding` を通常の `11` から `22` に広げ、2 行の文字やスタジアム形でも上下の余白を保てるようにしている（#187）。

### DD-MERMAID-026 手動レイアウト対応 4 図種の自動レイアウト品質補正（`FR-MERMAID-003`, `FR-MERMAID-011`, #623）

- **図種別スペーシング設定（`mermaid-config.ts`）**: `state`（`padding: 10`, `nodeSpacing: 44`, `rankSpacing: 56`）・`class`（`nodeSpacing: 48`, `rankSpacing: 58`）・`er`（`minEntityWidth: 100`, `minEntityHeight: 60`, `entityPadding: 14`）のレイアウト間隔を明示し、初期配置の密集を緩和する。
- **4 図種共通のエッジラベル衝突回避（`svg-layout-fixes.ts` / `resolveMermaidEdgeLabelCollisions`）**: `flowchart-v2`・`stateDiagram`・`classDiagram`・`er` の初期 SVG 生成直後（手動レイアウト復元前）に、要素属性（`rect`/`polygon`/`circle`/`path`/`foreignObject`）から矩形を推定し、ラベル同士およびラベルとノード本体の重なりを反復押し出しで解消し `viewBox` を拡張する。`stateDiagram` では `resolveStateNoteCollisions()` によりノートとノード・他ノートの重なりも回避する。
- **非連結コンポーネントの複数段折り返し（`packDisconnectedComponents`）**: `flowchart`・`classDiagram`・`er` でクラスターを含まず極端に横長（`width > 1100` かつ `width / height > 3.2`）となる場合、Union-Find により厳密な連結成分を抽出し、3 成分以上が横一列に並んでいるときに限り成分ごと複数段へ平行移動してアスペクト比を整える（成分内部の相対配置・手動レイアウト復元と完全非破壊）。

## 構文エラーの図の後片付け

| ID             | 項目                             | 設計 |
| :------------- | :------------------------------- | :--- |
| DD-MERMAID-030 | Mermaid にエラーの図を描かせない | `setupMermaid()` で `suppressErrorRendering: true` を設定する。`processDirtyBlocks()` の `catch` では、Mermaid が描画のために `body` に置いた一時的な要素（`#d<描画 ID>`）が残っていれば消してから、直前の正常な図（LKG）か自前のエラー表示を出す |

- **背景（DD-MERMAID-030）**: Mermaid の `mermaid.render()` は、構文エラーのとき、エラーの図（「Syntax error in text」）を `body` の一時的な要素に描いたまま例外を投げる。描画 ID は毎回 `Date.now()` で変わるため、入力の途中で構文エラーになるたびに、プレビューの外（ページの下）にエラーの図が積み上がり、正しい構文に直しても消えなかった。エラーはアプリが図のカードの中に表示するため、Mermaid のエラーの図は要らない。

## Git グラフ（`gitGraph`）の独自 SVG レンダリング（#561）

| ID             | 項目                                    | 設計                                                                                                                                                                                                                                                                                                                       | 対応する要求     |
| :------------- | :-------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------- |
| DD-MERMAID-090 | 振り分けと共通状態遷移エンジン          | `document-model.ts` で ```` ```mermaid ```` 内の先頭宣言を `isMermaidGitGraph()` で判定し、`kind: 'gitgraph'` として分離する。`mermaid-parser.ts` で共通操作列（`GitGraphOp`）へ変換し、`engine.ts` で DAG・ブランチポインタ・`HEAD`・タグを評価する。`gitgraph` のみの文書では Mermaid ライブラリの遅延読み込みを行わない | `FR-MERMAID-009` |
| DD-MERMAID-091 | 固定トラック＋右側ポインタ SVG 描画     | `renderer.ts` でブランチごとの固定トラック配置＋薄い破線ガイドを引き、コミット間のみトラック色分け・矢印なし（左→右）のベジェ曲線で結ぶ。ブランチは右端揃えのポインタ、`HEAD` は連鎖ポインタ（`branch ◀── HEAD`）、マージコミットは二重リング、タグはノード上ラベルで描く。`resolveGitGraphPalette()` で Lucivo 配色トークンを実色（Hex）へ展開して SVG へ直接埋め込み、Expand や SVG/PNG 書き出しで色落ちさせない | `FR-MERMAID-009` |
| DD-MERMAID-092 | `HEAD`・コミット ID の図ごと表示切替 UI | `state.gitGraphOptsByIndex`（既定 `{ showHead: true, showCommitId: true }`、文書切替時にクリア）を設け、`createDiagramFrameHtml()` のヘッダーに `.gitgraph-opt-btn`（`HEAD` / `ID`）を出力する。クリックで該当図のオプションとキャッシュキーのみ更新し再描画する                                                           | `FR-MERMAID-009` |
| DD-MERMAID-093 | Git コマンド列の info string 判定と解析 | `info-string.ts` の `parseGitCommandInfoString()` で `sh`/`bash`/`zsh`/`shell`/`console` + `git-graph`（任意で `main=<name>`）を検出し、`document-model.ts` で `kind: 'gitgraph'`, `gitGraphMode: 'commands'` として分離する。`command-parser.ts` で各行を `GitGraphOp` ステップ列へ変換し、`evaluateGitCommandSnapshots()` で Step 0..N のスナップショット配列を生成する | `FR-MERMAID-010` |
| DD-MERMAID-094 | ステップ再生 UI と SVG 差分アニメーション | `step-player.ts` の `mountGitGraphPlayer()` でカード下部に操作バー・スライダー・速度切替・コマンド一覧（現在行ハイライト＆ジャンプ）をマウントする。`computeGitGraphLayoutHints()` で全ステップの最大幅・トラック行を固定してガタつきを防ぎ、Web Animations API（FLIP 方式）で新規コミット出現・エッジ伸長・ブランチ/`HEAD` ポインタのスライド移動・孤立化フェードダウンを補間する（`prefers-reduced-motion: reduce` 時は即時切替）。現在ステップは `state.gitGraphStepByIndex` に保持し、ヘッダーの `孤立`（`orphan`）トグルや Visualモード切替でも維持する | `FR-MERMAID-010` |


