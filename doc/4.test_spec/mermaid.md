---
title: Lucivo テスト仕様 - MERMAID（図描画・Visual スタイル・操作）
description: MERMAID ドメイン（高速/Visual 7 スタイル描画、全図種、図内数式、倍率・Expand・パン/ズーム、2 段組み、矢印形状）のテスト仕様。
tags: ["Lucivo", "テスト仕様", "MERMAID"]
---

# テスト仕様: Mermaid 図描画・Visual スタイル・操作（`MERMAID`）

要求: [mermaid.md](../1.SRS/features/mermaid.md)（`FR-MERMAID-001`〜`008`）／詳細設計: [mermaid.md](../3.sw_design_notes/features/mermaid.md)（`DD-MERMAID-*`）／自動テスト: `tests/e2e/mermaid/`（[rendering.cjs](../../tests/e2e/mermaid/rendering.cjs), [controls-and-layout.cjs](../../tests/e2e/mermaid/controls-and-layout.cjs)）・[tests/gitgraph-core.test.cjs](../../tests/gitgraph-core.test.cjs)・[tests/gitgraph-command.test.cjs](../../tests/gitgraph-command.test.cjs)・[tests/mermaid-layout.test.cjs](../../tests/mermaid-layout.test.cjs)・[tests/vscode-extension.test.cjs](../../tests/vscode-extension.test.cjs)（横断収録: `TC-MERMAID-032`・`033` → [markdown.cjs](../../tests/e2e/markdown.cjs)）

## テスト戦略・レベル配分

変更時の影響分析は [doc/2.ARCHITECTURE.md](../2.ARCHITECTURE.md#35-テスト構成とプロダクトテスト依存責務マップl0l3) の 3.5 節（依存・責務マップ）を 1 次起点とし、Mermaid 描画・Visual 装飾・Git グラフ・手動レイアウト調整の検証観点を最小有効レベル（L0〜L4）へ割り当てる。

| レベル | 担当する検証観点 | このレベルを選んだ根拠 | 主なテストファイル |
| :----- | :--------------- | :--------------------- | :----------------- |
| `Static` | ESLint・TypeScript 型検査・文書品質・ID トレーサビリティ・テスト依存マップ整合 | 図種レジストリやアダプタ契約の型不整合をビルド前に即座に止められるため | `tools/check-*.cjs` |
| `Unit` | 共通 info-string 解析、二層レイアウト永続化（インラインコメント／バンドル JSON）、形状別クリップ・多点配線・クラス図直角垂直端子、Git グラフ／Git コマンド列パーサー・状態遷移・SVG 生成 | 幾何計算・パーサー・永続化ラウンドトリップ・境界値を Node 上で高速・決定論的に網羅できるため | `tests/mermaid-layout.test.cjs`, `tests/gitgraph-core.test.cjs`, `tests/gitgraph-command.test.cjs` |
| `Integration` | VS Code 拡張ホストの `applyDiagramLayout` メッセージ受信と `WorkspaceEdit` 反映契約、Git グラフ評価〜SVG 生成パイプライン結合 | 実 VS Code や実ブラウザを起動せずに境界契約・データ形式の不整合を検出できるため | `tests/vscode-extension.test.cjs`, `tests/gitgraph-core.test.cjs`, `tests/gitgraph-command.test.cjs` |
| `E2E` | Mermaid 実描画（全図種・SVG ID スコープ・構文エラー後片付け・XSS・長ラベル折り返し・ユーザー指定スタイル保持）、Visual スタイル装飾・Dark 配色・図内数式、Fit/倍率/Expand/パン・ズーム、自動 2 段組み、矢印形状切替、Git グラフ UI・ステップ再生、4 図種手動ドラッグ・二層保存・Expand 双方向同期 | Mermaid.js の実 SVG 生成・フォント実測・計算済み色・ポインタードラッグ・遅延バンドル `js/mermaid-layout.js` の実挙動に限定するため | `tests/e2e/mermaid/rendering.cjs`, `tests/e2e/mermaid/controls-and-layout.cjs`, `tests/e2e/markdown.cjs` |
| `Manual` | 全モード全図種・Dark 7 スタイル・図内数式・直角/直線矢印の視覚品質（ゲラ校正） | 図の美しさ・バランス・文字と線の微細な重なりなど自動判定困難な項目に限定するため | `work/test/shots/`（`E2E_CAPTURE_SHOTS=1`） |

## 実行するコマンド

下位レベルから順にゲート実行する。全 34 モードの図表描画を網羅する場合は `E2E_ALL_STYLES=1` を併用する。

| レベル | 目的 | コマンド |
| :----- | :--- | :------- |
| `Static` | 静的検証・Lint・型検査・L0 検査 | `npm run test:static`（エイリアス: `npm run lint`） |
| `Unit` / `Integration` | `MERMAID` ドメイン単体・結合（L1→L2） | `node tests/run-unit.cjs --domain=MERMAID`（段階別: `--stage=L1` / `--stage=L2`） |
| `E2E` | Mermaid 描画・操作・レイアウト全スイートの部分実行 | `node tests/e2e.cjs testDiagramRendering testEdgeStyle testDiagramScaleModes testSyntaxErrorCleanup testDiagramLongLabel testNodeLabelWrap testDiagramUserStyles testDiagramPanZoom testMermaidManualLayout testGitGraphRendering testGitCommandGraphPlayer`（ドメイン指定: `node tests/e2e.cjs --domain=MERMAID`） |
| `E2E` | 図内数式（`TC-MERMAID-032`・`033`）の部分実行 | `node tests/e2e.cjs testMathRendering` |
| `Manual` | 図表・矢印・図内数式の目視ゲラ取得 | `E2E_CAPTURE_SHOTS=1 node tests/e2e.cjs testDiagramRendering testEdgeStyle testMathRendering`（全スタイルは `E2E_ALL_STYLES=1` 併用） |

すべての E2E TC は、`dist/index.html` を `file://` で開き、`notation_sample.md` 等を読み込んで実施する。

## 1. 基本描画・全図種・安全性・エラー処理

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-MERMAID-010` | `E2E` | SVG 内 id の一意性 | 全モードで、文書中の id と、図の中の `url(#…)` の参照先を調べる | 文書中に重複する id がない。図の中の `url(#…)` は、すべて同じ図の中の要素を指す | 自動 | FR-MERMAID-003, NFR-004, DD-MERMAID-020 |
| `TC-MERMAID-011` | `E2E` | 全図種の描画 | 全モードで、`notation_sample.md` のすべての図を描画する | すべての図が構文エラーにならずに SVG として表示され、コンソールにエラーが出ない | 自動 | FR-MERMAID-003, DD-MERMAID-024 |
| `TC-MERMAID-012` | `Manual` | 全図種の見た目 | 全モードの全図の画像（`work/test/shots/`）を確認する | `FR-MERMAID-003` の「意図どおり」を満たす。図の構造（形・配置・接続）が崩れず、文字・線・矢じり・塗りが背景と見分けられ、判読できる。図の外に不要な図形がない | 目視 | FR-MERMAID-003, NFR-004, DD-MERMAID-021, DD-MERMAID-040〜043 |
| `TC-MERMAID-013` | `E2E` | シーケンス図の視認性 | 全モードで、シーケンス図のライフライン・活性区間・メッセージ線・矢じりの計算後のスタイルを調べる | ライフラインは背景と異なる色の破線。活性区間は白以外の塗りと枠線を持つ。矢じりは同じ図の中のマーカーを参照し、メッセージ線と同じ色。応答メッセージは破線のまま | 自動 | NFR-004, DD-MERMAID-022, DD-MERMAID-040 |
| `TC-MERMAID-014` | `E2E` | 構文エラー時の直前の正常描画 | Visualモード（2-Tier Cards）で 1 つ目の図を構文エラーにする | その図には、同じモード（Visualモードの 2-Tier Cards）の直前の正常描画が表示され、トーストで知らせる | 自動 | NFR-002, DD-MERMAID-010 |
| `TC-MERMAID-015` | `E2E` | 構文エラーの図の後片付け | 高速モードと Visualモードのそれぞれで、正しい図 → 構文エラーの図 → 構文エラーのまま 1 文字入力 → 正しい図、と文書を差し替える | どの段階でも、`body` の直下に Mermaid の一時的な要素（`id` が `dmermaid-render` で始まる要素）がなく、プレビューの外に Mermaid のエラーの図（`aria-roledescription="error"`）がない。構文エラーの間は図のカードに直前の正常な図か自前のエラー表示が出て、正しい図に直すと図が描画される | 自動 | NFR-002, DD-MERMAID-030 |
| `TC-MERMAID-016` | `E2E` | Mermaid の図の中の安全性 | 図のラベルに `<img src=x onerror=…>`、`click` 文でスクリプトの呼び出しと `javascript:` のリンクを書いた図を描画する | 図は描画され、図の中のどの要素にもイベント属性（`on…`）がなく、`javascript:` のリンクも作られず、スクリプトは実行されない（Mermaid の `strict` は危険な属性を取り除く方式のため、`img` 要素自体は残る） | 自動 | NFR-003, DD-MERMAID-041 |
| `TC-MERMAID-017` | `E2E` | Visualモードの見出しの安全性 | `# &lt;img …&gt;` と `## &lt;img …&gt;` の見出しを持つ文書を Visualモードで表示する | 見出しは文字として表示され、`img` 要素は作られず、スクリプトは実行されない | 自動 | NFR-003, DD-MERMAID-041 |
| `TC-MERMAID-018` | `E2E` | 長いラベルを持つノードの文字切れ防止（#56） | 長い日本語ラベル・長い英語ラベル・`<br/>` 複数行・Markdown 文字列複数行を含むフローチャートを高速モード・Visualモードで描画し、各ノード枠とテキストの座標を比べる | 両モードの全 4 ノードでラベルテキストがノード枠の左右・下端からはみ出さない | 自動 | `FR-MERMAID-003`, `DTP-004`, `DD-MERMAID-025` |
| `TC-MERMAID-019` | `E2E` | ユーザー指定スタイル（`style`/`classDef`/`linkStyle`）の保持（#55） | `style`・`classDef`・`linkStyle` を指定したフローチャートを高速モード・Visualモードで描画し、対象ノードの `fill`/`stroke`/`color` と結線の `stroke` を調べる | 両モードともデフォルトテーマで上書きされず、ユーザー指定の塗り・線・文字色が保持される | 自動 | `FR-MERMAID-001`, `FR-MERMAID-002`, `DD-MERMAID-041` |

## 2. Visual 7 スタイル・図種別品質・図内数式

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-MERMAID-020` | `E2E` | 2-Tier Cards の記号の順序と重複 | 2-Tier Cards で 1 つ目の図（フローチャート）と 23 章の大きなフローチャートを表示する | 1 つ目の図のカードの記号が、図の上から順に A, B, C… と飛ばずに並ぶ。大きなフローチャートの記号が 1 つの図の中で重複しない（Z の後は AA, AB…） | 自動 | DD-MERMAID-041 |
| `TC-MERMAID-021` | `E2E` | Visualモードのマーカーの大きさ | Visualモードの各スタイルで、すべての状態遷移図のマーカーを調べる | マーカーの大きさが線幅に依存しない（`markerUnits` が `userSpaceOnUse`） | 自動 | DD-MERMAID-023 |
| `TC-MERMAID-022` | `E2E` | 空のエッジラベル | 全モードで、ラベルのない矢印のエッジラベルを調べる | 空のエッジラベルが存在し、その余白が 0 である | 自動 | DD-MERMAID-043 |
| `TC-MERMAID-023` | `E2E` | Visualモードの細部 | Cards・Circles（Light）と Shapes（Dark）で、1 つ目の図、ヒーロー、表を調べる | Cards のラベルの枠の中心が帯より下にあり、枠と帯の重なりが 2px 以内（枠は行の高さを含むため、文字そのものは重ならない）。Circles のキャメル色の上の文字が濃い色。ヒーローに固定の文言がない。Dark の表の区切り線（行の下の罫線）が線として描かれ、スラブの背景と異なる色 | 自動 | NFR-007, DD-MERMAID-041 |
| `TC-MERMAID-024` | `E2E` | Dark の Visualモード | 7 スタイルの Dark で、カード背景、フローチャートの結線、クラス図の文字、シーケンス図のライフラインとメッセージを調べる | カード背景が暗く（明るさ 0.3 未満）、結線（Circles を除く）・文字・ライフラインが明るい | 自動 | NFR-007, DD-MERMAID-044, DD-MERMAID-045 |
| `TC-MERMAID-025` | `Manual` | Dark の Visualモードの見た目 | Dark の 7 スタイルの全図の画像（`work/test/shots/<スタイル>-dark-*.png`）を確認する | 図の構造が崩れず、文字・線・矢じり・塗りが背景と見分けられる。各スタイルの調子が保たれている | 目視 | NFR-007, DD-MERMAID-044, DD-MERMAID-045 |
| `TC-MERMAID-026` | `E2E` | 図表の組版品質改善（分岐ラベル・サブグラフ・円グラフ） | Visualモードで、ひし形分岐・サブグラフを含むフローチャートと円グラフを描画する | 分岐ラベル（`はい` / `いいえ`）の Y 座標が 1px 以内に揃う。サブグラフ（`g.cluster`）に左上ピル型ヘッダー（`.vs-cluster-pill-bg`）が付く。円グラフのパーセンテージ文字が 20px 以上、凡例文字が 18px 以上となり、中央にドーナツホール（`.vs-pie-donut-hole`）が描画される | 自動 | FR-MERMAID-002, FR-MERMAID-003, NFR-004, DD-MERMAID-024 |
| `TC-MERMAID-027` | `E2E` | Light の枝の色（#148） | Visualモード・Light で `notation_sample.md` を表示し、7 スタイルのそれぞれで、マインドマップとタイムラインの箱の塗りを調べる | 枝の箱の塗りの彩度の目安（RGB の最大と最小の差）が 0.5 以下（蛍光の黄緑などの派生色がない）。枝の塗りが 2 色以上ある。マインドマップの中心の塗りが、スタイルの第 1 色（`--vs-c1`）と同じ | 自動 | FR-MERMAID-003, DD-MERMAID-046 |
| `TC-MERMAID-028` | `E2E` | 円グラフの扇と凡例の見分け（#150） | Visualモードで `notation_sample.md` を表示し、7 スタイル × Light / Dark のそれぞれで、円グラフの扇の塗り・扇の上の文字・凡例の色見本を調べる | 扇の塗り同士の RGB の距離が 40 以上。扇の塗りと、その上の文字のコントラスト比が 3 以上。凡例の色見本に、塗りと違う色の輪郭（1px 以上）がある。Light では扇が不透明 | 自動 | FR-MERMAID-003, DD-MERMAID-045, DD-MERMAID-047 |
| `TC-MERMAID-029` | `E2E` | ガント・タイムライン・ジャーニーの文字（#149） | Visualモード・Light（shapes）で `notation_sample.md` を表示し、ガント・タイムライン・ジャーニーの文字の大きさ（図そのものの大きさ）、日付の重なり、余白、登場人物の色を調べる | ガントの作業名・区分名が 15px 以上、軸の日付が 12px 以上。見えている日付同士が重ならない。バーの中の作業名がバーに収まる。タイムラインの文字とジャーニーの区分・作業名が 17px 以上。タイムラインとジャーニーは、中身が viewBox の面積の 8 割以上を占める。ジャーニーの登場人物の丸の彩度の目安が 0.5 以下 | 自動 | FR-MERMAID-003, NFR-005, DD-MERMAID-048 |
| `TC-MERMAID-030` | `E2E` | 4 象限チャートの点の名前と塗り（#151） | Visualモード・Light（shapes）で `notation_sample.md` を表示し、4 象限チャートの点と名前の位置、象限の塗りを調べる | 点の名前が点と重ならず、点の近く（中心同士が 80px 未満）にあり、図の左右からはみ出さない。4 つの象限の塗り同士の RGB の距離が 20 以上 | 自動 | FR-MERMAID-003, DD-MERMAID-049 |
| `TC-MERMAID-031` | `E2E` | ノードの文字の折り返し（#145, #187） | 1440px 幅で、`visual-sample.md` 11.1 のフローチャートと `creative-sample.md`「物語の流れ」のフローチャートを表示し、高速モードと Visualモード（7 スタイル・Light）で、各ノードの文字の表示上の行と字面の範囲を調べる | 2 文字未満の行がない。番号（「1.」など）だけの行がない。「自分の言葉を／書き込む」「光が一冊の／本に集まる」と文節の区切りで折り返し、「1. ユーザー入力イベント検知」は 1 行。2 段カード（スタジアム形を含む）でも字面がノードの形の左右・下からはみ出さない。コンソールエラーがない | 自動 | FR-MERMAID-003, DTP-004, DD-MERMAID-025 |
| `TC-MERMAID-032` | `E2E` | 図の中の数式 | 全モードで、`notation_sample.md` の 25 章の図を調べる | フローチャートに 3 個、シーケンス図に 2 個の数式（MathML）が描画される | 自動 | FR-MARKDOWN-004 |
| `TC-MERMAID-033` | `E2E` | シーケンス図の数式の間隔と色 | 全モードで、25 章のシーケンス図の数式の下端と、その下のメッセージ線の位置、数式の文字色を調べる | 数式の下端とメッセージ線の間に 2px 以上の間隔がある。文字色は、背景が暗いモード（高速モード・Visualモードの Dark）では明るい色（明るさ 0.6 超）、それ以外では暗い色（明るさ 0.4 未満） | 自動 | NFR-005, DD-MERMAID-051, DD-MERMAID-044 |
| `TC-MERMAID-034` | `Manual` | 図の中の数式の見た目 | 全モードの 25 章の図の画像（`work/test/shots/*-16.png`, `*-17.png`）を確認する | 数式が判読でき、線や他の文字と重ならない | 目視 | FR-MARKDOWN-004, NFR-005 |

## 3. 倍率・拡大・パン/ズーム・2 段組み

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-MERMAID-040` | `E2E` | Fit で図全体が表示枠に収まる | 全モード（幅 1300px）で、`Fit` 表示の全図について、図と表示枠の位置と、表示枠の横スクロールを調べる。あわせて、判読できる幅（文字 10px。`data-readable-width`）が表示枠より広い図を数える | 全図が `Fit` で、図の左右の端が表示枠の中にあり、表示枠に横スクロールがない。判読できる幅が表示枠より広い図が、各モードに 1 つ以上ある（下限なしで縮めて収めていることの確認） | 自動 | NFR-005, DD-MERMAID-050 |
| `TC-MERMAID-041` | `E2E` | スマホの幅の Fit | 高速モード（Light）と Visualモード（shapes・Light）で `notation_sample.md` を表示し、画面の幅を 390px にして、全図の表示枠と図の位置、ページの横のはみ出しを調べる | 全図の左右の端が表示枠の中にあり、表示枠に横スクロールがなく、表示枠が画面の右端を超えない。ページが横にはみ出さない | 自動 | NFR-005, FR-MERMAID-004, DD-STAGE-031 |
| `TC-MERMAID-042` | `E2E` | 大きな図 | 全モードで、23 章のフローチャートと 24 章の状態遷移図を調べる | フローチャートのノードが 30 個以上、状態遷移図の状態が 15 個以上で、構文エラーにならずに描画される（描画の可否は TC-MERMAID-011、見た目は TC-MERMAID-012 で確認する） | 自動 | FR-MERMAID-003, NFR-005 |
| `TC-MERMAID-043` | `E2E` | 小さな図の拡大の上限 | 高速モードで 1 つ目の図（小さなフローチャート）を `Fit` と `1:1` で表示する | `Fit` の拡大は 1.5 倍まで。`1:1` は元の大きさ | 自動 | NFR-007, DD-MERMAID-052 |
| `TC-MERMAID-044` | `E2E` | 図のカードの表示倍率 | 1600×900 の Visualモード（Canvas）で、縦長と横長のフローチャートだけの章を表示し、`Fit`（既定）・`1:n`・`n:1`・`100%` を切り替える。`▾` のメニューを開き、`Esc` で閉じる | 縦長の図は、`Fit` で描画領域の高さ（`max(16rem, 画面の高さ - 12rem)`）に収まり、横スクロールがない。`1:n` で表示枠の幅（拡大の上限まで）に合う。横長の図は、`n:1` で高さが描画領域に合い、スクロール表示になる。`100%` で `viewBox` の幅になる。`Fit` に戻すと表示枠に収まり、横スクロールがない（図の光が配置し直される 1 コマ後に測る）。メニューは開くボタンで開いて `Esc` で閉じ、選んだ後は開くボタンに `n:1 ▾`・`100% ▾` と出る。コンソールエラーがない | 自動 | FR-MERMAID-004, DD-MERMAID-064 |
| `TC-MERMAID-045` | `E2E` | Expand の画面の表示倍率 | TC-MERMAID-044 と同じ文書で、縦長と横長の図を Expand で開き、画面の倍率の部品で `Fit`・`1:n`・`n:1`・`100%` を切り替える。メニューを開いて `Esc` を押す | 開いたときは `Fit` で、縦長の図は高さが、横長の図は幅が、画面の描画領域に合う。`1:n` は幅、`n:1` は高さが描画領域に合い、`100%` は `viewBox` の幅になる。`Esc` でメニューだけが閉じ、Expand の画面は開いたまま。コンソールエラーがない | 自動 | FR-MERMAID-004, DD-MERMAID-064 |
| `TC-MERMAID-046` | `E2E` | 図のドラッグ移動（`FR-MERMAID-007`） | 高速モードと Visualモードで、横に長い図（29 ノードの `flowchart LR`）を `100%` に切り替えてスクロール表示にし、その上にカーソルを置き、左ボタンで左へ 300px ドラッグする。小さな図の上にもカーソルを置く | 横に長い図は、カーソルが `grab`、ドラッグ中は `grabbing` になり、離すと表示枠が 300px（±3px）右へスクロールしている。スクロール表示にならない小さな図は、カーソルが `grab` にならない | 自動 | `FR-MERMAID-007`, `DD-MERMAID-054`, `DD-MERMAID-070`, `DD-MERMAID-074` |
| `TC-MERMAID-047` | `E2E` | Ctrl + ホイールの拡大・縮小（`FR-MERMAID-008`） | Visualモードと高速モードで、小さな図の上で Ctrl + ホイールを上へ回す → さらに上へ回し続ける → 下へ回し続ける。横に長い図の、表示枠の中央の点の上で Ctrl + ホイールを上へ回す | 小さな図だけが拡大し、`Fit` / `1:1` のどちらも選択中でなくなる。原寸の 400% と 25% で止まる。他の図の大きさは変わらない。横に長い図では、カーソルの下にあった点が、拡大の後もカーソルの下にある（±3px。プレビューのスクロールが端に達した縦方向を除く）。ページ全体のズームは変わらない | 自動 | `FR-MERMAID-008`, `DD-MERMAID-071`, `DD-MERMAID-072` |
| `TC-MERMAID-048` | `E2E` | 倍率の解除と受け付けない場面（`FR-MERMAID-008`） | Ctrl + ホイールで拡大してから `Fit` を押す → 拡大してから `1:1` を押す → Ctrl を押さずにホイールを回す → ステージ発表中の状態（`html.is-stage-show`）で Ctrl + ホイールを回す | `Fit` / `1:1` を押すと、拡大が解除され、その表示の大きさと選択状態に戻る。Ctrl なしのホイールと、発表中の Ctrl + ホイールでは、図の大きさが変わらない。コンソールにエラーが出ない | 自動 | `FR-MERMAID-008`, `DD-MERMAID-071`, `DD-MERMAID-073`, `DD-MERMAID-075` |
| `TC-MERMAID-049` | `E2E` | Visualモードの自動 2 段組み | Visualモードで `notation_sample.md` を表示し、本文と 1 つの図を持つ章（9 章・12 章・23 章・24 章）、本文のみの章、図のみの章、2 つの図を持つ章（25 章）の配置と、縦スクロール（`scroll`）での画面幅 767px 以下および `1:1` 切替時の配置を調べる | 9 章・12 章は `.exhibition-slab-split` で左に本文・右に図が横並びになり、図の表示枠に横スクロールが出ない。23 章・24 章（大きな図）は `.is-stacked` が付いて上下の 1 段組みにフォールバックする。本文のみ・図のみ・2 つの図の章は `.exhibition-slab-split` にならない。9 章の図を `1:1` にしたときと、縦スクロールで画面幅を 767px 以下にしたときは上下の 1 段組みになる | 自動 | FR-MERMAID-006, NFR-005, DD-MERMAID-060〜062 |
| `TC-MERMAID-050` | `E2E` | 2 段組みの図のカードの札（#153） | Visualモードで `notation_sample.md` を表示し、2 段組み（`.exhibition-slab-split`、`.is-stacked` なし）の最初の章の図のカードのヘッダーで、札（`INFOGRAPHIC // 01`）を調べる | 札が 1 行に収まる（行の数が 1、`white-space: nowrap`、高さが文字の大きさの 2 倍以下） | 自動 | FR-MERMAID-006, DD-MERMAID-060〜062 |
| `TC-MERMAID-051` | `E2E` | 2 段組みの解説の置き方（#146） | Visualモードの縦スクロール（`scroll`。章の高さが中身で決まる。ページ区切り用途では章が版面の比率の箱になり、図の高さが版面の残りで決まる）で `notation_sample.md` を表示し、9 章（段落とリスト）・12 章（短い段落だけ）・23 章（1 段組み）の解説の上下の空き、リードの有無、図の表示の高さを調べる。`Canvas` 表示に切り替えて、24 章（画面より長い図の 2 段組み）の解説の上の空きを調べる | 12 章の解説はリード（`.vs-lead`）で組まれ、9 章は本文の組み方のまま。9 章・12 章は解説の上下の空きが等しい（差 2px 以内）。24 章は上の空きが `18rem` で止まり、下の空きのほうが大きい。9 章・12 章の図の高さは、等倍と `30rem` の大きいほうを超えない。1 段組みの 23 章は、解説が上端から始まる | 自動 | FR-MERMAID-006, DD-MERMAID-063 |

## 4. 矢印の形状（Edge Style）

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-MERMAID-060` | `E2E` | 既定の形状と選択の有無 | 高速モードで全図のカードを調べる | フローチャート・状態遷移図・クラス図のカードに 3 つの選択（曲線・直角・直線）がある。既定は、フローチャートとクラス図が直角（結線に曲線がない）、状態遷移図が曲線。他の図種のカードには選択がない | 自動 | FR-MERMAID-005, DD-MERMAID-024, DD-MERMAID-080、DD-MERMAID-081, DD-MERMAID-085 |
| `TC-MERMAID-061` | `E2E` | 図ごとの選択 | 1 つ目の図で「曲線」、次に「直線」を選ぶ | 1 つ目の図だけが曲線、次に直線（直角とは異なる形）になる。他のフローチャートは直角のまま | 自動 | FR-MERMAID-005, DD-MERMAID-082、DD-MERMAID-083, DD-MERMAID-086 |
| `TC-MERMAID-062` | `E2E` | モードの切替と旧 UI の廃止 | TC-MERMAID-061 の後に Visualモードに切り替える | 1 つ目の図は直線、他のフローチャートは直角のまま。文書全体の「矢印形状」の切替がどこにもない | 自動 | FR-MERMAID-005, FR-WORKSPACE-004, DD-MERMAID-082, DD-MERMAID-087 |
| `TC-MERMAID-063` | `E2E` | 読み込み直しで既定に戻る | 高速モードでファイルを読み込み直す | 1 つ目の図が既定（直角）に戻る | 自動 | FR-MERMAID-005, DD-MERMAID-082 |
| `TC-MERMAID-064` | `Manual` | 見た目 | `work/test/shots/` の図の画像（直角の既定、`edge-shapes-light-00-straight.png`）を確認する | 直角・直線の結線が、矢じり・ラベルと崩れずに描かれる | 目視 | FR-MERMAID-005 |
| `TC-MERMAID-065` | `E2E` | 状態遷移図とクラス図の選択 | 状態遷移図で「直線」、クラス図で「曲線」を選ぶ | 状態遷移図は直線（既定の曲線とは異なる形）、クラス図は曲線になる | 自動 | FR-MERMAID-005, DD-MERMAID-080、DD-MERMAID-081 |
| `TC-MERMAID-066` | `E2E` | 直角のクラス図の端の向き | 既定（直角）のクラス図の結線を、高速モードと Visualモード（Shapes）で調べる。続けて `edge-shapes-light-class-step.png` を確認する | 線の端に記号（継承の三角形 `marker-start`、矢じり `marker-end`）が付く結線は、すべて端の区間が縦（端の 2 点の x の差が 0.5px 未満）。継承の三角形が上を向き、線が親の箱の下辺に沿って走らない | 自動・目視 | FR-MERMAID-005, DD-MERMAID-084 |

## 5. Git グラフ独自レンダリング（#561）

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-MERMAID-070` | `Unit` | パーサー・状態遷移エンジン・SVG 生成単体 | `tests/gitgraph-core.test.cjs` で `isMermaidGitGraph`・`parseMermaidGitGraph`・`evaluateGitOps`・`renderGitGraphSvg`（`HEAD`/ID 切替・XSS 含む）を検証する | 分岐・マージ・タグ・FF マージ・ブランチ削除・rebase 孤立判定・`showHead` / `showCommitId` 切替・XSS エスケープがすべて仕様どおり動作する | 自動 | `FR-MERMAID-009`, `DD-MERMAID-090`, `DD-MERMAID-091` |
| `TC-MERMAID-071` | `E2E` | 独自 SVG 描画と `HEAD` / `ID` 表示切替 | 高速モードで分岐・マージ・タグを含む `gitGraph` を描画し、`.lucivo-gitgraph-svg` とポインタを確認後、`HEAD` / `ID` ボタンをトグルし、Visualモードと Expand も確認する | 独自 SVG（固定トラック補助線・右側ブランチポインタ・連鎖 `HEAD`・コミット ID）が描画され、`HEAD` / `ID` ボタンで個別に表示・非表示が切り替わる。Visualモード切替後も設定が維持され、Expand モーダルにも反映され、コンソールエラーが出ない | 自動 | `FR-MERMAID-009`, `DD-MERMAID-090`, `DD-MERMAID-091`, `DD-MERMAID-092` |
| `TC-MERMAID-072` | `Unit` | Git コマンド列パーサー・スナップショット・固定レイアウト単体 | `tests/gitgraph-command.test.cjs` で `parseGitCommandInfoString`・`parseGitCommands`・`evaluateGitCommandSnapshots`・`computeGitGraphLayoutHints`・`renderGitGraphSvg`（Step 0 初期状態・`showOrphans` 切替含む）を検証する | `git-graph` 属性のみ検出され通常 `sh` は対象外。FF マージ・ブランチ削除・`--no-ff`・`rebase` 孤立化・`reset HEAD^`・`tag`・警告スキップ・Step 0〜N 間の幅固定・`showOrphans=false` 時の非表示がすべて仕様どおり動作する | 自動 | `FR-MERMAID-010`, `DD-MERMAID-093`, `DD-MERMAID-094` |
| `TC-MERMAID-073` | `E2E` | Git コマンド列グラフ描画・ステップ再生・孤立コミット切替 E2E | 高速モードで ```` ```sh git-graph ````（`rebase` 含む）と通常の ```` ```sh ```` を含む文書を描画し、初期状態（最終ステップ）・Step 0（最初）・Step 1（次へ）・最後・孤立コミット非表示トグル・Visualモード切替を確認する | `sh git-graph` のみ `.lucivo-gitgraph-cmd-card` として描画され通常 `sh` はコードブロック維持。Step 0〜7 間で SVG 幅が固定され、ステップ操作と現在コマンド行ハイライト・孤立コミット切替・Visualモード引き継ぎが正常動作しコンソールエラーが出ない | 自動 | `FR-MERMAID-010`, `DD-MERMAID-093`, `DD-MERMAID-094` |

## 6. 4 軸直交設計と Mermaid 手動レイアウト調整・二層保存（#601）

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-MERMAID-074` | `Unit` | 共通 info-string・二層永続化・形状クリップ・配線幾何単体 | `tests/mermaid-layout.test.cjs` で `parseFenceInfoString`・`parseMermaidInfoString`・`deriveLucivoLayoutFileName`・`parseInlineLayoutComment`・`upsertInlineLayoutComment`・複数図バンドル JSON（ノード＋エッジ経由点 `edges`）読込/書出・部分適用・矩形/ひし形/円クリップ・直交/曲線/直線および経由点付き配線・クラス図直角垂直端子を検証する | 属性付き `mermaid layout=... id=...` 解析、`<base>.lucivo-layout.json` 命名規則、インラインコメントおよび複数図バンドル JSON のノード・エッジ経由点往復一致、不正 JSON フォールバック、形状別外周クリップ、経由点付き多点配線、クラス図垂直端子制約がすべて仕様どおり動作する | 自動（単体: `tests/mermaid-layout.test.cjs`） | `FR-MERMAID-011`, `ARC-MERMAID-007`, `ARC-MERMAID-008`, `DD-MERMAID-100`, `DD-MERMAID-103`, `DD-MERMAID-104` |
| `TC-MERMAID-075` | `E2E` | フローチャート＋サブグラフのノード移動・見出し一括移動・矢印経由点編集・リセット E2E | 高速モードでサブグラフ付き `flowchart` を描画し、通常時の操作バー非表示を確認後、①ノードをドラッグ移動して接続エッジとサブグラフ枠の追従を確認、②サブグラフ見出しドラッグで所属ノード一括移動を確認、③矢印（エッジ）を直接ドラッグして経由点生成・経路変更および経由点ハンドル表示・ダブルクリック削除を確認、④「配置リセット」で初期座標・自動配線とバー非表示への復帰を確認する | ドラッグに応じてノード・接続エッジ・サブグラフ枠とヘッダーが追従し `data-lucivo-layout-source="manual"` となり操作バーが現れる。見出しドラッグで所属ノードが一括移動し、矢印ドラッグで経由点による経路変更とハンドル操作ができ、リセットで初期位置・初期経路・バー非表示に戻る。コンソールエラー 0 件 | 自動 | `FR-MERMAID-011`, `ARC-MERMAID-008`, `DD-MERMAID-026`, `DD-MERMAID-101`, `DD-MERMAID-102`, `DD-MERMAID-103`, `DTP-007` |
| `TC-MERMAID-076` | `E2E` | 状態遷移図・クラス図・ER 図の 3 図種アダプタドラッグと非対象図種保護 E2E | `stateDiagram-v2`（複合状態含む）・`classDiagram`（直角）・`erDiagram`・`sequenceDiagram` を含む文書を描画し、前 3 図種でノードドラッグと接続エッジ追従（クラス図直角時は端点垂直区間維持）および `sequenceDiagram` の非ドラッグ保護を確認する | 状態遷移図・クラス図・ER 図でノード移動・接続線再配線・複合状態枠追従が動作し、クラス図直角の端点垂直制約が保たれる。`sequenceDiagram` では操作バーが出ず従来の閲覧動作を保つ | 自動 | `FR-MERMAID-011`, `FR-MERMAID-005`, `ARC-MERMAID-008`, `DD-MERMAID-026`, `DD-MERMAID-101`, `DD-MERMAID-102`, `DD-MERMAID-103` |
| `TC-MERMAID-077` | `E2E` | 二層ハイブリッド保存（インラインコメント反映・Markdown単位一括JSON書出＆自動復元・部分適用）E2E | ①ノード移動後に「Markdown に反映」で `%% lucivo-layout:` がエディタへ書き込まれ再描画後も座標が維持されること、②新規ノード追加時の部分適用、③複数図を含む文書で「JSON 保存」すると `<base>.lucivo-layout.json` 1 ファイルへ全図まとめて書き出されること、④フォルダ開時に `layout=` 未指定でも同フォルダの `<base>.lucivo-layout.json` から全図自動復元され、明示 `layout=` 優先および不正 JSON 安全フォールバックも動作することを確認する | インラインコメント反映・部分適用・`<base>.lucivo-layout.json` 一括書き出しと自動復元・明示 `layout=` 復元がいずれも往復一致し、不正 JSON 指定時は自動配置へ安全にフォールバックする | 自動 | `FR-MERMAID-011`, `ARC-MERMAID-008`, `DD-MERMAID-100`, `DD-MERMAID-104`, `DD-MERMAID-105` |
| `TC-MERMAID-078` | `E2E` | Visualモード（`deco` / `cards`）・Expand 双方向同期・シグナルライト連動・発表中無効化 E2E | Visualモード（`deco` スタイル）でサブグラフ付きフローチャートを開き、カード上ドラッグ時の `deco-inner-frame` 追従、Expand モーダル内ドラッグの背面カード同期、シグナル・ライト再構築、およびステージ発表中（`html.is-stage-show`）のドラッグ無効化を確認する | `deco` 二重枠がクラスター伸縮に追従し、Expand モーダルと背面カードが双方向同期し、ステージ発表中はドラッグが発動せずコンソールエラー 0 件 | 自動 | `FR-MERMAID-011`, `FR-MERMAID-002`, `ARC-MERMAID-009`, `DD-MERMAID-105`, `DD-MERMAID-106`, `DTP-006`, `DTP-007` |
| `TC-MERMAID-079` | `Integration` | VS Code 拡張ホストの `applyDiagramLayout` による `WorkspaceEdit` 反映単体 | `tests/vscode-extension.test.cjs` で Webview からの `applyDiagramLayout` メッセージ受信時に拡張ホストが開いている Markdown の該当 Mermaid コードブロックへ `%% lucivo-layout:` を安全に反映（既存行置換・新規挿入・Undo 可能な `WorkspaceEdit` 適用）することを検証する | 対象ブロックのコード内容一致確認のうえ該当レンジのみが置換され、他ブロックを破壊せず、対象不一致時は安全に無操作で失敗応答を返す | 自動（単体: `tests/vscode-extension.test.cjs`） | `FR-MERMAID-011`, `FR-WORKSPACE-014`, `ARC-MERMAID-008`, `DD-MERMAID-105` |

## 廃止・置き換えたテストケース

現在、廃止・置き換え済みの TC はない（廃止時は ID を再利用せず本表へ記録する）。
