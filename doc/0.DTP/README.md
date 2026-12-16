---
title: Lucivo DTP 全体設計書
description: Lucivo の Visualモードのエディトリアルデザインの全体設計（トーン＆マナー、版面・グリッド、配色、タイポグラフィ、ベクター素材、動的演出、舞台演出）と DTP ID の一覧。
tags: ["Lucivo", "DTP", "デザイン仕様"]
---

# DTP 全体設計書

Lucivo の Visualモード（Visual Stage）の誌面設計の全体方針を定める。全体ナビゲーションおよび役割別 `git sparse-checkout` プロファイルは [doc/README.md](../README.md) を参照する。

- **構成とアクセス境界（`sparse-checkout` 対応）**:
  - **現役のデザイン仕様（通常開発で参照）**: 本書、`product-name-concept.md`、`features/`（[visual.md](features/visual.md)・[stage.md](features/stage.md)・[modes/README.md](features/modes/README.md)。※`features/stage-magnifier-tuner.html` は円形拡大鏡パラメータ調整用の補助 HTML ツール）
  - **制作資産・アーカイブ（DTP 制作・カラートーン編集時のみ参照）**: `roughs/`（ラフ案台帳・ボツ案ストック）、`assets/`（素材台帳・作図元 `sources/`・未使用 `stock/`・カラートーン 203 種 `color-tones/`）。通常の機能実装・レビュー時は `git sparse-checkout set --cone doc/0.DTP/features ...` で除外できる。
- **対象**: Visualモードの文書表示（ヒーロー、スラブ、スラブ内の本文と図版の割り付け、ベクター装飾素材、および講演・展示でのインタラクティブ・スポットライト演出）。図の中の装飾（ノード・エッジ）は `FR-MERMAID-002` の 4 スタイルの定義に従い、本書では扱わない。
- **上位の方針**: [プロダクトコンセプト](../1.SRS.md#11-プロダクトコンセプト)（Visualモードは見た目の品質を優先し、閲覧操作のリアルタイム性を保つ）、[ブランドコンセプト](../1.SRS.md#13-ブランドコンセプトlucivo--brand-concept-sheet)、[製品名称コンセプト仕様書](product-name-concept.md)

## DTP-001 トーン＆マナー

- **世界観**: 展示パネル・カンファレンスのステージのように、1 章（`h2`）を 1 枚のパネル（スラブ）として見せる。章の内容に合った誌面の型（雛形）で割り付け、どの章も同じ箱に流し込んだ印象を与えない。
- **主従**: 1 枚のスラブの主役は 1 つに絞る（言いたいことの一文、要点の並び、手順、図）。主役は大きさ・色・余白で示し、過剰な装飾では示さない。
- **装飾の質感とベクター素材**: 角丸（スラブ 22px、カード 16px）、柔らかい影（不透明度 0.06〜0.12）、細い線（1〜2px）に加え、要所に専用設計のベクター装飾素材（`AST-005` ヒーロー・プリズムエンブレム、`AST-006` ステートメント引用モニュメント、`AST-007` 要点カード・コーナーファセット、`AST-008` 手順フロー・方向シェブロン）を配し、簡易ビューアーの CSS 装飾では出せない細部の質感を仕立てる（`RGH-006`）。
- **静的な紙面に限定しないライブステージ性**: イベントや講演の現場で聴衆の視線を誘導できるよう、ホバー時の繊細な質感応答、クリックによる **インタラクティブ・スポットライト**（要点カードの注目、手順ステップの進行ハイライト、STAGE バッジによるスラブ注目）、製品名「Lucivo（Luc＝光・透明 ＋ Vivo＝鮮明・躍動）」を象徴する **シグナル・ライト（図の構造に沿って上流から下流へ伝わり、届いたノードが反応する光）**、および章を 1 シーンとして全画面で見せる **ステージ発表**、発表中に全シーンを実物のまま並べる **俯瞰（ライトテーブル）**、マウスの位置に光を当てる **光のポインター** を備える（`DTP-SHOW-070`, `080`, `DTP-VTPL-090`, `DTP-LIGHT-010`〜, `DTP-SHOW-010`〜, `RGH-007`, `008`, `RGH-010`〜`012`）。方向性を持たない無秩序な背景パーティクルは読解を損なうため行わない（`RGH-903`）。
- **表紙と表も誌面として仕立てる**: 文書の最初の 1 枚は、フロントマターと章の構成から組む表紙（`DTP-VTPL-100`）とし、展示パネルの扉として何の文書かと章の地図を示す。表は格子で囲まず、横の罫線と見出しの下のアクセントの線で組み、数値の列は右揃え・等幅の数字で桁をそろえる（`DTP-VTPL-110`）。簡易ビューアーの表示が最も残りやすい扉と表に、誌面の文法を通す（`RGH-013`, `RGH-101`）。
- **記法を増やさない**: 雛形とインタラクションはすべて標準の Markdown の記述パターンから自動で有効にする。独自の記法は設けない（`FR-MERMAID-006` と同じ方針。`RGH-901`）。

## DTP-002 版面・グリッド

| 項目             | 値                                                       | 備考                                 |
| :--------------- | :------------------------------------------------------- | :----------------------------------- |
| 版面の幅         | 上限なし（ページ区切りは表示倍率、縦スクロールは領域幅） | 大画面でも左右の余白を減らす         |
| 版面の組みの基準 | スライド（`slide`）は 992 × 620px、A4縦冊子（`a4-portrait-1col` / `2col`）は 760 × 1216px、A4横冊子（`a4-landscape-2col`）は 1152 × 720px（表示の幅まで一様に拡縮し、縮小下限による組み直しはしない。`DTP-VTPL-150`） | 1 ページの文字数と改ページ位置を解像度によらずそろえる |
| ステージ外周余白 | `clamp(1rem, 3vw, 2.5rem)`                               |                                      |
| スラブ間         | `2.25rem`                                                |                                      |
| スラブ内余白     | `clamp(1.25rem, 3vw, 2rem)`                              |                                      |
| 2 段組み         | 本文 5 : 図版 7（`DTP-VTPL-060`）                        | 版面幅 768px 未満は 1 段             |
| カードグリッド   | 項目の数から列の数を決める（`DTP-VTPL-030`）             | 端数の行を作らない（`RGH-902`）      |
| 整列基準         | スラブの見出し（`h2`）の左端に、本文・カード・手順の左端を揃える | 引用（`DTP-VTPL-050`）だけは中央揃え |

## DTP-003 配色

雛形のアクセント色とベクター素材（`AST-005`〜`008`）の塗りは、インフォグラフィックスタイル（`FR-MERMAID-002`）ごとに 4 色（`--vs-c1`〜`--vs-c4`）を持ち、図の配色と同じ調子で誌面をまとめる。ブランドカラー（ダークスレート基調）は Visualモードの配色には使わない（[ブランドコンセプト](../1.SRS.md#13-ブランドコンセプトlucivo--brand-concept-sheet)）。ただし、発表の操作のための光（光のポインター、俯瞰の選択の輪。`DTP-SHOW-070`, `080`）は文書の中身ではなく Lucivo 自身の表現のため、ブランドのアクセントライト（ペールシアン・ルミナスホワイト）を使う。

<table>
<thead>
<tr><th>スタイル</th><th><code>--vs-c1</code></th><th><code>--vs-c2</code></th><th><code>--vs-c3</code></th><th><code>--vs-c4</code></th><th>調子の出どころ</th></tr>
</thead>
<tbody>
<tr><td><code>shapes</code></td><td><span style="background-color: #E29578; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#E29578</span></td><td><span style="background-color: #EBB453; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#EBB453</span></td><td><span style="background-color: #6CC4C9; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#6CC4C9</span></td><td><span style="background-color: #9CCB86; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#9CCB86</span></td><td>Pastel Shapes のノードのグラデーション（コーラル、アンバー、アクア、ライム）</td></tr>
<tr><td><code>cards</code></td><td><span style="background-color: #E29578; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#E29578</span></td><td><span style="background-color: #E6B34B; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#E6B34B</span></td><td><span style="background-color: #A3B4E4; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#A3B4E4</span></td><td><span style="background-color: #6DB1B4; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#6DB1B4</span></td><td>2-Tier Cards の 4 色バー</td></tr>
<tr><td><code>circles</code></td><td><span style="background-color: #D45D53; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#D45D53</span></td><td><span style="background-color: #7EA6BF; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#7EA6BF</span></td><td><span style="background-color: #ECB674; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#ECB674</span></td><td><span style="background-color: #7D9763; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#7D9763</span></td><td>Vibrant Circles の 5 色サークル（先頭 4 色）</td></tr>
<tr><td><code>editorial</code></td><td><span style="background-color: #D68C8C; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#D68C8C</span></td><td><span style="background-color: #8FA876; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#8FA876</span></td><td><span style="background-color: #C9A66B; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#C9A66B</span></td><td><span style="background-color: #8FA3B8; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#8FA3B8</span></td><td>Editorial Cream のダスティローズとセージ</td></tr>
<tr><td><code>swiss</code></td><td><span style="background-color: #D52B1E; color: #FFFFFF; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#D52B1E</span></td><td><span style="background-color: #1A1A1A; color: #FFFFFF; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#1A1A1A</span></td><td><span style="background-color: #2F6DB5; color: #FFFFFF; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#2F6DB5</span></td><td><span style="background-color: #D9A21F; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#D9A21F</span></td><td>Swiss Grid（スイス・スタイル）の赤と黒に、青・黄を 1 色ずつ</td></tr>
<tr><td><code>synthwave</code></td><td><span style="background-color: #D6249F; color: #FFFFFF; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#D6249F</span></td><td><span style="background-color: #7B2FF7; color: #FFFFFF; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#7B2FF7</span></td><td><span style="background-color: #0E8FB0; color: #FFFFFF; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#0E8FB0</span></td><td><span style="background-color: #F2702A; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#F2702A</span></td><td>Neon Horizon（シンセウェイヴ）のマゼンタ・紫・シアンと夕日の橙</td></tr>
<tr><td><code>deco</code></td><td><span style="background-color: #1B2A4A; color: #FFFFFF; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#1B2A4A</span></td><td><span style="background-color: #B08D3C; color: #1E293B; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#B08D3C</span></td><td><span style="background-color: #1F5C4A; color: #FFFFFF; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#1F5C4A</span></td><td><span style="background-color: #8A2F3E; color: #FFFFFF; padding: 2px 6px; border-radius: 4px; font-weight: 500; border: 1px solid #64748B;">#8A2F3E</span></td><td>Deco Gold（アール・デコ）の紺と金に、深緑・葡萄色</td></tr>
</tbody>
</table>

- **系統の違う 3 スタイル（`swiss` / `synthwave` / `deco`）**: 既存の 4 スタイルは、どれも明るい地・丸い角・パステルやクリームの柔らかい配色という同じ系統で、硬い報告書や夜のイベントの資料に合う選択肢がなかった。そこで、スタイル選定の知識（`visual-design-style-director` スキル）の異なるカテゴリから、この系統と重ならないものを 1 つずつ選んだ。採らなかった案: バウハウス（スイス・スタイルと幾何学・原色の印象が重なる）、サイバーパンク（シンセウェイヴと暗い地のネオンが重なる）、グラスモーフィズム（`backdrop-filter` のぼかしが図の多い文書で重く、印刷にも残らない）。
  - **`swiss`（スイス・グリッド。トレンド/ミニマル）**: 白地に黒の罫と赤のアクセント。角は丸めず（スラブ・表紙・図のカードとも `0`）、図のカードは影を付けずに黒の細い枠で面を区切る。図のカードの地は列の罫（`64px`）、章スラブは上端左の赤い帯と 6 列の罫。図はフローチャートの最初のノードだけを赤のベタ（白文字）にし、他は白い箱と黒の `2px` の線にする（強調は 1 か所に絞る）。章見出しの下線は黒の `3px`。
  - **`synthwave`（ネオン・ホライズン。美学/ダーク/文化系）**: Light は夕暮れ（淡いピンクから薄紫、地平線の水色）、Dark は夜（紺から紫）の空に、下に向かって広がる地平線のグリッド。図の箱は外観によらず夜の紺（`#1C0F3A`）にし、マゼンタとシアンの輪郭（`2.5px`）を交互に付けて光らせる（Mermaid の配色の `nodeText` は図の地の上の軸や凡例にも使われるため、配色は明るい箱・濃い文字のままにし、フローチャートとシーケンス図の箱だけを後処理で暗くする）。章見出しの下線はマゼンタからシアンへのネオン管。
  - **`deco`（アールデコ・ゴールド。グラフィック/歴史様式）**: アイボリーの地に、上端の中央から開く金の扇（サンバースト）を薄く敷く。図の箱はアイボリーに金の細い枠（`1.75px`）、最初のノードは紺に金の枠とアイボリーの文字。角は小さく（スラブ `4px`、カード `2px`）、章見出しの下線は金の二重線。扇の線は濃いと図の線と競うため、地の不透明度を Light `0.06`・Dark `0.07` に抑える。
  - 3 スタイルとも、カラートーン（`#221`）を選んだときは、地の模様（罫・グリッド・扇）を残したまま色をトーンの配色トークンへ追従させる。
- **新規 9 スタイル（メニュー先頭配置・既定 `japandi`）**: `visual-design-style-director` スキルに基づき、`glassmorphism`（グラスモーフィズム）・`bento`（Bento Grid）・`neumorphism`（ニューモーフィズム）・`cyberpunk`（サイバーパンク）・`cottagecore`（コテージコア）・`pixel`（ピクセルアート）・`minimalism`（ミニマリズム）・`japandi`（ジャパンディ、起動時既定）・`wabisabi`（わびさび）の 9 種を追加し、既存 7 種と合わせて 16 種とする。すべて専用スタイルパック CSS（`src/css/visual-styles/<id>.css`）による遅延読み込み・Light/Dark 両対応・カスタムトーン追従・Mermaid 図装飾に対応する。

- Light の 4 象限チャート（#151）: 4 つの象限を、この 4 色を白で半分に薄めた色で 1 象限ずつ塗り（右上から反時計回りに `--vs-c1`〜`c4`）、象限の違いが色で伝わるようにする。点は濃紺で、点の名前は点の右上（右端の近くでは左上）に `14px`・600 で置く。点の真下・中央に置く既定の位置は、文字が点に重なって欠けるため使わない。
- 文字に色を使うとき（見出しアクセントなど）は、アクセント色 70% に、Light では濃紺（`#0F172A`）、Dark では白を 30% 混ぜた色（`color-mix`）にして、背景とのコントラスト比 3:1 以上（大きな太字の基準）を確保する。
- アクセント色を背景にした上の文字（手順の番号）は濃紺（`#1E293B`）とする。大きな太字（1rem 以上・800）のため、コントラスト比 3:1 以上を目安にする。
- 章番号のバッジ（`STAGE nn`）、ヒーローのプリズムエンブレム（`AST-005`）および 4 色バーも、この 4 色を使う。
- Light の図の枝の色（マインドマップ・タイムラインなど。#148）: 枝ごとの箱と線は、この 4 色を白で薄めた塗り（元の色 58%・38%・72% の 3 段。5 本目以降の枝は段を替えて区別する）にし、文字は濃紺（`#1E293B`）にする。タイムラインの箱の下線は、元の色に濃紺を 30% 混ぜた色。マインドマップの中心（主題）だけは薄めない第 1 色（`--vs-c1`）で塗り、主役を 1 つにする（塗りが暗い Circles の赤では文字を白にする）。色相を回して作る派生色（蛍光の黄緑など）は、誌面の淡い調子（ドミナント・トーン）から浮き、強調の色が多すぎて主役が分からなくなるため使わない。Dark は `DD-MERMAID-045` の配色のまま。
- Light の円グラフの扇の色（#150）: 先頭の 4 枚は、この 4 色を薄めずに（濃い側のまま）不透明で塗る。5 枚目以降は白を 42% 混ぜた段、9 枚目以降は濃紺を 22% 混ぜた段にする。扇の境界は白い線（3.5px）で分ける。扇の上の文字は濃紺、暗い扇（相対輝度 0.3 未満。Circles の赤・緑など）の上だけ白にする。凡例の色見本には、塗りと同じ色相の濃い輪郭（1.5px）を付け、淡い色でも背景に溶けないようにする。淡い主色から派生した半透明の扇は、隣の扇や背景と見分けにくいため使わない。

## DTP-004 タイポグラフィ

| 要素                                         | 書体                             | 大きさ                   | ウェイト | 行送り |
| :------------------------------------------- | :------------------------------- | :----------------------- | :------- | :----- |
| ヒーローの題名（`h1`）                       | Plus Jakarta Sans / Noto Sans JP | `1.25rem`〜`1.5rem`      | 800      | 1.25   |
| 章の見出し（`h2`）                           | Plus Jakarta Sans / Noto Sans JP | `1.25rem`                | 800      | —      |
| 章の中の小見出し（`h1`・`h3`、Visualモード） | Plus Jakarta Sans / Noto Sans JP | `1.25rem`                | 800      | 1.4    |
| 章の中の小見出し（`h4`、Visualモード）       | Plus Jakarta Sans / Noto Sans JP | `1.1rem`                 | 700      | 1.4    |
| 章の中の小見出し（`h5`・`h6`、Visualモード） | Plus Jakarta Sans / Noto Sans JP | `1rem`・灰色のラベル調   | 700      | 1.4    |
| ステートメント（`DTP-VTPL-050`）             | Plus Jakarta Sans / Noto Sans JP | `clamp(1.2rem, 2.2vw, 1.6rem)` | 700 | 1.6   |
| リード（`DTP-VTPL-020`）                     | Inter / Noto Sans JP             | `clamp(1.1rem, 1.8vw, 1.35rem)` | 600 | 1.85 |
| 手順の番号                                   | Plus Jakarta Sans                | `1.05rem`                | 800      | 1      |
| カードの題（`DTP-VTPL-030`）                 | Inter / Noto Sans JP             | `1rem`                   | 700      | 1.5    |
| 本文                                         | Inter / Noto Sans JP             | `1rem`（ブラウザの既定） | 400      | 1.75   |

- 章の中の小見出し（`#160`）: Visualモードのスラブの中の小見出しは、本文 1 に対し `h3` を 1.25、`h4` を 1.1 とし、`h5`・`h6` は本文と同じ大きさの灰色のラベル調にする。上の余白（`h3` は `2rem`、`h4` は `1.6rem`）を下の余白（`0.6rem`、`0.45rem`）より大きくし、見出しが直後の本文に属することを示す。章の題（`h2`）の直後は上の余白を 0 にする。章の中の `h1` は `h3` と同じ扱いにする（章の題は `h2` で、`h1` は表紙の題のため）。本文との差が小さいと、見出しの階層が離れて見ても伝わらず、段落と区別できない。通常モード（高速）は変えない。
- **スタイル別の見出し書体（声色）と人物像（`#218`）**: Visualモードの 7 スタイルは、配色や図形だけでなく「人に例えた人物像」に見出し（表紙の題名・章見出し `h2`・小見出し `h1`, `h3`〜`h6`・エンドカードの結び）の書体・太さ・字間をそろえる。本文と図（Mermaid）の書体は可読性とノード幅計算の安定性（`NFR-005`）を保つため共通のまま変えない。和文の丸ゴシック・明朝はファイルサイズが大きいため Web 版のみで遅延読み込みとし、スタンドアロン版（ZIP）には同梱せず共通の同梱書体で表示する。

  | スタイル    | 人物像                 | 見出し書体（Web 版）                | ウェイト | 字間      | 配布区分           |
  | :---------- | :--------------------- | :---------------------------------- | :------- | :-------- | :----------------- |
  | `shapes`    | 明るく親しみやすい講師 | Plus Jakarta Sans / Noto Sans JP    | 800      | `0.015em` | 共通（同梱）       |
  | `cards`     | 理路整然としたプレゼンター | Inter / Noto Sans JP            | 700      | `-0.015em` | 共通（同梱）      |
  | `circles`   | 元気な司会者           | M PLUS Rounded 1c（丸ゴシック）     | 800      | `0.025em` | Web 版のみ遅延読込 |
  | `editorial` | 落ち着いた編集者       | Noto Serif JP（明朝・可変フォント） | 700      | `0.04em`  | Web 版のみ遅延読込 |
  | `swiss`     | 簡潔で揺るがない設計者 | Inter / Noto Sans JP                | 800      | `-0.02em` | 共通（同梱）       |
  | `synthwave` | 夜のイベントの DJ      | Plus Jakarta Sans / Noto Sans JP    | 800      | `0.06em`  | 共通（同梱）       |
  | `deco`      | 格式ある劇場の案内人   | Noto Serif JP（`editorial` と同じファイル） | 700 | `0.12em` | Web 版のみ遅延読込 |
- 図の中の文字（Visualモードのガント・タイムライン・ジャーニー。#149）: 図そのものの大きさで、ガントの作業名・区分名は `15px`（軸の日付は `12.5px`、題は `21px`・800）、タイムラインの年とイベント名は `17px`、ジャーニーの区分は `18px`・700、作業は `17px`・600 とする。Mermaid の既定（10〜13px）のままでは、図が枠の幅に合わせて縮むと文字が 10px 前後まで小さくなり、講演の投影で読めない。ガントの縦の罫線は薄く（不透明度 0.28）し、バーと文字を主役にする。ジャーニーの登場人物の丸は、スタイルの 4 色を少し沈めた色にする（既定の蛍光の黄緑を使わない）。
- ジャンプ率: 本文 1 に対し、ステートメント 1.2〜1.6、リード 1.1〜1.35。章の見出しより大きくなるのはステートメントだけで、章の主役が「その一文」であることを示す。
- 行の折り返し: ステートメントは `text-wrap: balance`、リードおよび Visualモードの段落・リスト項目・定義説明は `text-wrap: pretty` で、最後の行に 1〜2 文字だけが残る折り返しを避ける。雛形の文字（リード、カード、手順、ステートメント）は `word-break: auto-phrase` で文節の区切りで折り返し、「切り／替える」のような語の途中の改行を避ける（対応していないブラウザでは通常の折り返し）。禁則は `line-break: strict`（全体）に従う。
- 約物の詰めと数字の桁ぞろえ（`#216`）: 表紙の題名・章の見出し（`h2`）・小見出し（`h1`, `h3`〜`h6`）は `font-feature-settings: "palt" 1, "kern" 1` で句読点や括弧の前後を詰め、本文は読みやすさのため `"kern" 1` に留める。表は全体（`.exhibition-wrap table` および通常モード `table`）に `font-variant-numeric: lining-nums tabular-nums` を指定し、`.vs-num` 以外の列でも数値の桁をそろえる。
- **英語表示（`html[lang="en"]`）のタイポグラフィ（#348）**: 英文表示でも日本語表示と同じ展示品質を保つため、`html[lang="en"]` のときは以下の調整を適用し、日本語組版への影響を防ぐ。
  - **書体**: 7 スタイルの見出し書体（`Plus Jakarta Sans`、`Inter`、`M PLUS Rounded 1c`（Web 版 circles、ラテン文字サブセット含む）、`Noto Serif JP`（Web 版 editorial・deco、ラテン文字サブセット含む））と本文書体（`Inter`）をそのまま使用する。
  - **字間（トラッキング）**: 日本語向けの広い字間を欧文向けに引き締める（`shapes`: `-0.01em`、`cards`: `-0.015em`、`circles`: `0em`、`editorial`: `0em`、`swiss`: `-0.025em`、`synthwave`: `0.02em`、`deco`: `0.06em`）。
  - **折り返しと約物**: 見出し・ステートメントの `text-wrap: balance` と段落・リードの `text-wrap: pretty` を維持しつつ、`hyphens: none` で単語途中の不自然なハイフネーションを避ける。`font-feature-settings` は `"kern" 1, "liga" 1` とする。
- 図のノードの文字（全モード。#145）: フローチャートなどのノードの文字も、文節の区切りで折り返し（`word-break: auto-phrase`）、行の長さをそろえる（`text-wrap: balance`）。「集ま／る」「書き込／む」のような語の途中の改行と、1 文字だけの最終行を作らない。先頭の番号（「1.」「4A.」）は、後に続く文字と同じ行に置く（「1.／ユーザー入力…」としない）。1 つの文節が折り返しの幅（Mermaid の既定の 120px）より長いときは、ノードを広げて 1 行に収める。Visualモードでスタイルが文字を太くするときも、太くした文字の幅でノードの大きさを決め、文字を形からはみ出させない。著者には `<br>` で改行を書かせない（Markdown をそのまま使える方針のため）。

## DTP-005 ブランドロゴとアプリケーション外枠の配置

[製品名称コンセプト仕様書](product-name-concept.md) の「丸みのある等幅フォント（ソフトなラウンド・ターミナル）」と「ルミナスシアン／ディープスレート」のブランド方針に基づき、アプリケーションのブランド表示には Light / Dark それぞれに最適化した公式ベクターロゴ素材（`AST-010`〜`012`）を配置し、`body[data-appearance]` の切り替えに連動させる。

| 箇所                    | 使用素材                                                  | 表示寸法・配置ルール |
| :---------------------- | :-------------------------------------------------------- | :------------------- |
| ブラウザタブ（Favicon） | `AST-010`（`assets/logos/{light,dark}/favicon.svg`）      | `32×32` viewBox。外観（Light / Dark）の切り替えに連動して `<link id="app-favicon">` の参照先を更新する |
| メインヘッダー左端      | `AST-011`（`assets/logos/{light,dark}/logo_capsule.svg`） | 高さ `2rem`（`32px`、ヘッダー内ボタン群と同じ高さ）で配置し、ファイルメニューボタンの左に並べる |
| 初期案内画面（`.empty-guide`）上部 | `AST-012`（`assets/logos/{light,dark}/logo_full.svg`） | 高さ `4.5rem`（`72px`、最大幅 `100%`）・中央揃えで掲出し、その下に案内見出しとモード紹介カードを配置する |

ヘッダーと初期案内画面のロゴは、公開リポジトリへのリンクにする（`FR-WORKSPACE-008`）。ロゴの見た目は変えず、マウスを載せたときに少し薄くし（不透明度 `0.82`）、キーボードで選んだときはアクセント色の輪郭線を出す。ヘッダー右側のユーティリティ群（設定・アニメーション・YAML・テーマ切替・言語切り替え `日本語` / `English`・更新確認・ヘルプの並び、`FR-I18N-001`）は、画面幅 `1280px` 以上で並べて表示し、`1024px` 以上 `1280px` 未満の中間幅では左側・中央のデスクトップ操作を維持したまま右側ユーティリティ（ヘルプを除く）を「その他」メニュー（`#more-menu`）へ退避する。`1024px` 未満の狭い画面ではマークロゴと統合メニューに整理し、最小保証幅 `360px` でも横スクロールが出ないよう `390px` 未満では余白と要素間隔を詰める（`FR-WORKSPACE-005`）。初期案内画面の公開 URL 貼り付けフォーム（`.empty-guide-url-form`）の直下には、モード紹介カード（`.empty-guide-modes`）をコンパクトな 3 列ストリップとして配置する。端数行を作らず（`RGH-902`）、広い版面（`44rem` 以上）では 3 列均等、狭い版面では 1 列とし、主役である「Visualモード」のカードに控えめなアクセント境界と地のライト（`.empty-guide-card-featured`）を添える。その直下に同梱サンプルギャラリー（`.empty-guide-samples`）を配置し、3 モード帯と左右端・縦グリッドラインを揃えた 3 列 × 3 行（Web 版 9 枚: Visual モード → ステージ発表［ポインター＆拡大鏡］ → 配色ミュージアム → Git コマンドアニメーション → Mermaid シーケンス図・クラス図 → PlantUML ユースケース図 → C4 モデル図 → 数式の自動グラフ化 → Markdown / Mermaid 記法サンプル。中幅 2 列、狭幅 1 列。スタンドアロン版は Web 限定 2 枚を除く 7 枚）で実写サムネイル（`640×400` WebP、`16:10`、ホバー時に微細ズーム）を並べる（`FR-FILEIO-001`、`FR-I18N-003`）。初期案内画面およびデザインスタイルバー（`#style-bar`）のアイコンは OS 依存の絵文字を使わず、モノラインのベクターアイコン（`AST-118`, `AST-119`）で統一する（`#198`）。初期案内画面の最後には、「最新版はこちら」とリンク（等幅、アクセント色、下線）を、モードの切替の説明と同じ控えめな文字で 1 行置く。その次の行に、現在の版（等幅）と「更新を確認」ボタン（丸い小さなボタン。マウスを載せるとアクセント色）、確認の結果を、同じ控えめな文字で中央にそろえて置く（`FR-WORKSPACE-009`）。

## DTP-006 操作部の状態の示し方

アプリケーションの外枠の操作部は、「押すと何が起きるか」ではなく「今どの状態か」を示す。

- **二者択一の状態は、2 つ並びの切り替え（`.pill-container` + `.pill-btn`）で示す**: Split / Canvas / Code、高速モード / Visualモード、エディタの `閲覧` / `編集`（`FR-FILEIO-007`）を同じ形に揃える。今の状態のほうを選択中（`is-active`: 面の背景と影、濃い文字）にし、もう一方は淡い文字のままにする。
  - アクセント色の枠と淡い背景のボタンを、状態の表示と並べて置かない。選択中の印と見分けにくく、押す前から押した後の状態に見えるため（`閲覧` / `編集` の切り替えの以前の形「読み取り専用」＋アクセント色の「編集」ボタンで、編集中に見えた）。
  - エディタのヘッダーの切り替えは、ヘッダーの高さ（`2rem`）に収めるため、文字を `10px`、左右の余白を `9px` に詰める。
- **キーボードで選んだ位置を必ず示す（`#200`）**: `:focus-visible` で `outline: none` だけを書いて輪郭を消さない。輪郭はアクセント色（`--accent`）の `2px` の線で、背景との差 3:1 以上（WCAG 1.4.11）を保つ。受け皿として詳細度 0（`:where(:focus-visible)`）の共通の輪郭（外側 `2px`）を置き、隣と接するメニューの項目・フォルダの一覧・帯は内側（`outline-offset: -2px`）に引く。エディタは書いている間ずっと選ばれているため、内側に `--accent` を 70% に薄めた線にする。Visualモードの目次の項目は、章の色を文字色に寄せた輪郭にする。Split の境目のつまみは、アクセント色の線（`::after`）で示すため例外とする。
- **手触り（`#200`）**: メニュー（`.file-menu`）は、押したボタンの側（左のメニューは左上、右寄せのメニューは右上）を起点に、`0.16s` で不透明度 `0 → 1`・拡大 `0.96 → 1` で開く。閉じるときは即時にし、閉じかけのメニューが押されないようにする。2 つ並びの切り替え・ヘッダーのアイコンボタン・更新の確認のボタンは、押している間 `scale: 0.97` に沈ませる。動きを減らす設定（`prefers-reduced-motion`）では、どちらも動かさない。
- **選択の色とスクロールバー（`#200`）**: 選んだ文字の地は、ブラウザ既定の青をやめ、`--accent` を 26% に薄めた色（Visualモードはスタイルの `--vs-c1` を 34%）にする。スクロールバーは標準の `scrollbar-color`（つまみ `--scrollbar-thumb`: Light `#8391A6`・Dark `#64748B`、背景との差 3:1 以上。溝は透明）と `scrollbar-width: thin` で描き、非対応のブラウザだけ `::-webkit-scrollbar`（幅 `6px`）で描く。
- **効かない操作は出さない**: デザインスタイルのバー（新規 9 種: グラスモーフィズム / Bento Grid / ニューモーフィズム / サイバーパンク / コテージコア / ピクセルアート / ミニマリズム / ジャパンディ（既定） / わびさび ＋ 既存 7 種: パステル図形 / 2段カード / 5色サークル / クリームチャート / スイス・グリッド / ネオン・ホライズン / アールデコ・ゴールド、計 16 種）は Visualモードの配色・装飾にしか効かないため、Visualモードのときだけ表示する（`FR-MERMAID-002`, `#221`；トーンの切り替えを含む）。高速モードでは、その分（`36px`）だけエディタとプレビューを広げる。1024px 以上では、画面幅に応じて先頭から収まる分だけピルボタンを表示し（1536px 未満は選択中以外アイコンのみ）、収まりきらない残りのスタイルは右端のドロップダウンボタン（`#btn-mobile-style`）へ段階的に折りたたむ（選択中スタイルが折りたたまれているときはトリガーに選択中アイコンと名前を表示して強調する）。1024px 未満の狭い画面では、横スクロールを出さずに 360px 以上の幅で収めるため、各ラベル（「デザインスタイル:」「トーン:」「誌面:」）を隠し、スタイルは選択中スタイルのアイコンと名前を出すプルダウン（`#btn-mobile-style`）に、トーンは見本の色（スウォッチ）のみに、誌面は選択中の用途を示すモノラインアイコン（スライド / 縦スクロール / A4縦冊子 1段・2段 / A4横冊子 2段）に切り替える。さらに 640px 未満では「誌面」と「表示倍率」を 1 つの統合メニューボタン（`#btn-view-menu`）にまとめる。ヘッダー右端のボタン（`#btn-open-settings`）およびモーダル（`#settings-modal`）は「その他（アプリ設定）」の位置づけとし、Markdown の整形などのアプリ設定を収容する。

## DTP-007 直接操作の手がかり（図のドラッグ、ファイルのドロップ）

操作部を増やさずに使える直接操作は、操作できる場面でだけ手がかりを出し、普段の画面を変えない。

- **図のドラッグ（`FR-MERMAID-007`、`FR-MERMAID-011`）**: スクロール表示の図の上でだけ、カーソルを `grab`（ドラッグ中は `grabbing`）にする。収まっている図ではカーソルを変えず、動かせないものを動かせるように見せない。レイアウト調整対象の Mermaid 図（フローチャート・状態遷移図・クラス図・ER 図）では、動かせるノードおよびサブグラフ／複合状態の見出しラベルの上でだけ `grab`（ドラッグ中は `grabbing`）を示し、背景余白のパン操作と区別する。配置変更の保存・リセット操作バーは普段は非表示とし、レイアウト編集が発生した（または手動配置が適用されている）図にのみ表示して、通常の閲覧・Visualモードの誌面ヘッダーを増やさない。Ctrl + ホイールの拡大・縮小（`FR-MERMAID-008`）は、倍率のバッジなどをカードに足さず、図の大きさそのもので示す。Visualモードのカードのヘッダーを増やさないため。
- **ファイルのドロップ（`FR-FILEIO-004`、`FR-PDF2MD-004`）**: ファイルをドラッグしている間だけ、画面全体に受け付けの表示を重ねる。
  - 画面全体: スレートの半透明（`rgba(15, 23, 42, 0.55)`）とぼかし（`6px`）で、下の文書を沈める。
  - 中央のパネル: 濃いスレート（`rgba(15, 23, 42, 0.72)`）の角丸（`1.5rem`）に、ペールシアン（`#A5F3FC` 系）の破線の枠（`2px`）と淡い光を付ける。下向きの矢印のアイコン、「ドロップして開く」（`1.125rem`・700）、開ける拡張子（等幅・`0.75rem`。Web 版では `.pdf` を含む）を縦に並べる。
  - 文書の中身ではなく Lucivo 自身の表現のため、発表の操作の光（`DTP-SHOW-070`）と同じく、ブランドのアクセントライトを使う（`DTP-003`）。外観（Light / Dark）とスタイルによらず、同じ見た目にする。
  - 出入りは `0.15s` のフェードと、パネルのわずかな拡大（`0.97` → `1`）にとどめる。動きを減らす設定（`prefers-reduced-motion`）では動かさない。印刷には出さない。

## DTP-008 フォルダの一覧と、開く・保存のメニュー

フォルダの一覧（`FR-FILEIO-009`）は、文書を主役にしたまま、同じフォルダの資料を行き来するための脇役として、エディタの左に細く置く。

- **一覧（`#folder-pane`）**: 幅 `15.5rem`。背景は `--panel-bg`、右に 1px の `--border-subtle` の線を引き、エディタの列と同じ面に並べる。
  - 見出しはエディタの見出しと同じ高さ（`2rem`）と面（`--panel-sub`）にそろえ、アクセント色のフォルダのアイコン、フォルダの名前（`11px`・700。長い名前は `…` で切る）、「フォルダを閉じる」（×）、「一覧を隠す」（«）を並べる。ボタンは `--text-muted` の線のアイコンだけにし、押せる範囲（`1.5rem` 角）に触れたときだけ面を出す。
  - サブフォルダの区切りは、等幅（JetBrains Mono）`10px`・700 の `--text-muted` で `docs/sub/` のようにパスを示す。ファイルは、ファイルのアイコンと名前（`12px`、`--text-secondary`）で並べる。
  - 開いているファイルは、操作部の選択中の示し方（`DTP-006`）に合わせ、淡いアクセントの面（`--accent-soft`）、濃い文字（`--text-primary`・700）、左端の 3px のアクセントの線で示す。アイコンもアクセント色にする。
- **隠したとき（`#btn-folder-show`）**: 幅 `1.75rem` の帯だけを残し、フォルダのアイコンと開く向きの矢印（»）を縦に並べる。面は `--panel-sub`。触れたときはアイコンをアクセント色にする。
- **狭い画面（幅 1024px 未満）**: 一覧はエディタとプレビューの上に重ね、右側に影を付けて浮かせる。隠したときは、帯の代わりに、左下に影を付けた丸いボタン（`2.75rem`）を浮かせる。エディタの見出しに重ねないため。
- **出さない場面**: ステージ発表と印刷。
- **開く・保存のメニュー（`FR-FILEIO-002`、`FR-PDF2MD-004`、`FR-PDF2MD-005`）**: 「開く」「保存」のボタンは、どちらも同じ形（`2rem` の高さ、`--panel-sub` の面、線のアイコン＋文字）にして対に見せる。メニューの見た目は従来のファイルメニュー（`.file-menu`）と同じにする。保存メニューの「Markdown を保存」には、保存するファイル名を括弧で添え、何が保存されるかを押す前に示す。Web 版では「開く」メニューに「PDF を変換して開く…」と切り出し画像形式の切り替え（既定 `.jxl` / 可逆 `.webp`）を置き、PDF 変換結果を開いている間のみ「保存」メニューに「変換結果（ZIP）を保存」を表示する（効かない場面では出さない原則 `DTP-006` に従い、通常の単一 Markdown 閲覧中やスタンドアロン版では隠す）。

## DTP-009 フォルダ構成のツリー

フォルダ構成（`FR-MARKDOWN-007`）は、コードブロックと同じ面に置き、罫線の文字の代わりに、細い線で階層を示す。

- **面**: 背景 `--panel-sub`、1px の `--border-strong` の枠、角丸 `10px`。コードブロック（`DD-MARKDOWN-025`）と同じ面にして、本文と区別する。Visualモードでは、カードの面に寄せた背景と淡い影にして、誌面のカードと調子をそろえる。
- **線**: 1 段 `1.35rem`、線は `1.5px`、色は `--text-muted` を 55% にした淡い色。最後の子の角は小さく丸める。行の高さ（`1.75rem`）を詰め、縦線を途切れさせない。
- **アイコン**: フォルダだけを塗りのアイコンにし、アクセント色（Visualモードは、スタイルの 1 色目を 80% にした色）にする。ファイルは線のアイコンで `--text-muted` にし、文書・画像・コード・そのほかを形で見分ける。色を増やさず、構造（フォルダ）だけが目に入るようにする。
- **文字**: 名前は等幅（JetBrains Mono）`0.78rem`、根は太字。注釈は本文の書体で `--text-secondary`、名前の列から `2.5rem` 離した列にそろえる。省略の行（`...`）はアイコンを出さず淡くする。

## DTP-010 SNS で共有したときの画像（OGP）

Web 版の言語別のページ（`/ja/`・`/en/`、`FR-I18N-001`）を SNS やチャットで共有したときに出る画像（`og:image`）を、`AST-147` とする。

- **大きさと形式**: `1200×630` の PNG。多くの SNS は SVG を OGP の画像として扱わないため、ロゴの SVG（`AST-010`〜`012`）は使わない。
- **文字を入れない**: 画像の中に文字を入れず、日本語版・英語版で同じ画像を使う。製品名と説明は、`og:title`・`og:description` が画像の外に出す。ロゴのワードマーク（`Lucivo`）も入れず、記号（LV のモノグラム）だけを使う。
- **構図**: 中央に LV のモノグラムを大きく置き、左右に、奥へ並ぶ展示パネル（誌面・円グラフ・棒グラフ・図のノードを、文字なしの図形で表す）を置く。展示室の床の反射と、斜めに差し込む光で、「暗転した会場で、文書が展示品として浮かぶ」場面を表す（[ブランドコンセプト](../1.SRS.md#13-ブランドコンセプトlucivo--brand-concept-sheet)、[製品名称コンセプト仕様書](product-name-concept.md)）。
- **配色**: 地はオブシディアンブラック〜ディープスレート（`#05070d`〜`#111c33`）、光はルミナスシアン（`#00f0ff`・`#38bdf8`）。下端に、シアンの細い帯を置く。
- **切り抜きへの備え**: SNS によっては中央を正方形や細長く切り抜くため、主役のモノグラムを中央に置き、端の展示パネルは欠けても成り立つ脇役にする。
- **作り方**: 作図元 [assets/sources/ogp-image.svg](assets/sources/ogp-image.svg) を、`tools/build-ogp-image.cjs` で PNG（`public/assets/ogp/lucivo-ogp.png`）に書き出してコミットする。小さな円に光彩（`feGaussianBlur`）を掛けるときは、フィルターの範囲を広く取る（狭いと、ぼかしが四角く切れる）。

## DTP-011 PDF 変換の進行状況モーダル（Web 版）

Web 版で PDF から Markdown への非同期変換を実行している間（`FR-PDF2MD-004`）、処理ページ数と中断手段を静かなモーダル（`#pdf2md-modal`）で示す。

- **面と配置**: 既存の設定・確認モーダルと同じ半透明背景（`rgba(15, 23, 42, 0.5)`）の上に、`--panel-bg` の面・`1px` の `--border-subtle` 枠・角丸 `0.75rem`・最大幅 `24rem` のカードを中央配置する。
- **進行バーと数値**: ファイル名（長い場合は `…` で省略）、現在の工程とページ進行（等幅 `tabular-nums` で `n / N`）、高さ `6px`・角丸のアクセント色（`--accent`）進行バー、および控えめな「キャンセル」ボタンのみを置き、過剰な装飾や点滅アニメーションを入れない（`prefers-reduced-motion` ではバー幅のトランジションも無効化する）。
- **完了時の遷移**: 完了と同時にモーダルを閉じ、生成された仮想フォルダとプレビューを表示してトーストで変換サマリー（テキスト抽出ブロック数・切り出し画像数）を 1 行で知らせる。印刷時には表示しない。

## DTP ID 一覧

| ID                                  | 項目   | 定義する文書                         |
| :---------------------------------- | :----- | :----------------------------------- |
| `DTP-001`〜`011`                    | 全体設計・ブランドロゴ配置・操作部の状態の示し方・直接操作の手がかり・フォルダの一覧とメニュー・フォルダ構成のツリー・OGP の画像・PDF 変換進行表示 | 本書 |
| `DTP-VTPL-001`〜                    | Visualモードの記述パターン別の雛形、動的ステージ演出、表紙と誌面の表 | [features/visual.md](features/visual.md) |
| `DTP-LIGHT-010`〜, `DTP-SHOW-010`〜 | Visualモードの舞台演出（シグナル・ライト、ステージ発表） | [features/stage.md](features/stage.md) |
| `DTP-MWLK-010`〜`070`               | 発表モード「ミュージアム・ウォーク」の空間構成・質感・組版・カメラワーク・描画性能制約 | [features/modes/museum-walk.md](features/modes/museum-walk.md) |
| `RGH-<nnn>`                         | ラフ案 | [roughs/README.md](roughs/README.md) |
| `AST-<nnn>`                         | 素材   | [assets/README.md](assets/README.md) |

- 本番素材の置き場所（`public/assets/`）: Visualモードのベクター装飾素材 `AST-005`〜`AST-009` を `assets/motifs/` に、ブランドロゴ素材 `AST-010`〜`AST-012` を `assets/logos/{light,dark}/` に、コールアウトのアイコン `AST-113` を `assets/icons/` に配置し、製品リリースに同梱する。作図元データ（`sources/`）および未使用のストック・ボツ素材（`stock/`）は `doc/0.DTP/assets/` で管理する（[assets/README.md](assets/README.md)）。
