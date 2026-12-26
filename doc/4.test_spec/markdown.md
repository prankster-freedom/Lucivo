---
title: Lucivo テスト仕様 - MARKDOWN（文書モデル・記法・数式・フロントマター）
description: MARKDOWN ドメイン（Markdown/GFM 記法、コールアウト、画像、ツリー、脚注、絵文字、TeX 数式、フロントマター、DocumentModel）のテスト仕様。
tags: ["Lucivo", "テスト仕様", "MARKDOWN"]
---

# テスト仕様: 文書モデル・記法・数式・フロントマター（`MARKDOWN`）

要求: [markdown.md](../1.SRS/features/markdown.md)（`FR-MARKDOWN-001`〜`010`）／詳細設計: [markdown.md](../3.sw_design_notes/features/markdown.md)（`DD-MARKDOWN-*`）／自動テスト: [tests/e2e/markdown.cjs](../../tests/e2e/markdown.cjs)・[tests/document-model.test.cjs](../../tests/document-model.test.cjs)・[tests/markdown-extensions.test.cjs](../../tests/markdown-extensions.test.cjs)（横断収録: `TC-MARKDOWN-021` → [visual/print-and-callouts.cjs](../../tests/e2e/visual/print-and-callouts.cjs)）

## テスト戦略・レベル配分

変更時の影響分析は [doc/2.ARCHITECTURE.md](../2.ARCHITECTURE.md#35-テスト構成とプロダクトテスト依存責務マップl0l3) の 3.5 節（依存・責務マップ）を 1 次起点とし、増分字句解析・Markdown 拡張・サニタイズ・数式・フロントマター・ローカル画像の検証観点を最小有効レベル（L0〜L4）へ割り当てる。

| レベル | 担当する検証観点 | このレベルを選んだ根拠 | 主なテストファイル |
| :----- | :--------------- | :--------------------- | :----------------- |
| `Static` | 同梱サンプル内の独自 HTML `class` 混入禁止検査（`TC-MARKDOWN-018`, `020`）、ESLint・TypeScript 型検査・文書・ID 整合 | サンプル HTML 規約違反や型崩れをブラウザ起動前に決定論的・最速で検出できるため | `tools/check-*.cjs`, `tests/markdown-extensions.test.cjs` |
| `Unit` | 増分字句解析（`DocumentModel`）の一致・フォールバック、YAML フロントマター抽出・色分け・XSS エスケープ、フォルダツリー判定・アイコン種別、GFM 脚注採番、構文ハイライト、ローカル／UNC／相対／JXL パス判定 | 純粋変換・構文境界・安全性・大容量文書の一致検証を Node 上でミリ秒単位に網羅できるため | `tests/document-model.test.cjs`, `tests/markdown-extensions.test.cjs` |
| `Integration` | `Marked` 拡張と脚注・ツリー・画像リゾルバ契約の結合検証（インメモリ DOM／モック注入） | 実ブラウザ起動なしでパーサー拡張とリゾルバ間の契約不整合を安定検出できるため | `tests/document-model.test.cjs`, `tests/markdown-extensions.test.cjs` |
| `E2E` | 本文モード別の計算後スタイル（見出し・リスト・コード・引用・表・水平線・HTML 要素・チェックボックス・折りたたみ）、コールアウト、DOMPurify 実ブラウザ XSS 検証、KaTeX 遅延読込・遮断フォールバック、`js/emoji.js` 遅延読込、フロントマター切替、プレビュー全幅表示 | 実 CSS 計算値・等幅書体実測・DOMPurify/KaTeX/emoji の実スクリプト遅延ロード・`file://` 画像読込に限定するため | `tests/e2e/markdown.cjs`, `tests/e2e/visual/print-and-callouts.cjs` |
| `Manual` | 本文記法・数式・フロントマター・コールアウトの見た目確認、Windows 実機 Chrome/Edge でのローカル画像表示 | 自動判定が困難な視認性・調和（ゲラ確認）と Windows 固有の `file://` パス挙動に限定するため | `work/test/shots/`（`E2E_CAPTURE_SHOTS=1`） |

## 実行するコマンド

下位レベルから順にゲート実行する。

| レベル | 目的 | コマンド |
| :----- | :--- | :------- |
| `Static` | 静的検証・Lint・型検査・L0 検査 | `npm run test:static`（エイリアス: `npm run lint`） |
| `Unit` / `Integration` | `MARKDOWN` ドメイン単体・結合（L1+L2 → 排他ステージ L2） | `node tests/run-unit.cjs --stage=L2 --domain=MARKDOWN`（全段階: `node tests/run-unit.cjs --domain=MARKDOWN`） |
| `E2E` | `MARKDOWN` 全スイートの部分実行 | `node tests/e2e.cjs testMarkdownTypography testLocalImages testTree testFootnotes testEmojiShortcodes testMathRendering testFrontMatter testFitWidthAlways testCalloutsGlossaryPrint`（ドメイン指定: `node tests/e2e.cjs --domain=MARKDOWN`） |
| `Manual` | 記法・数式・フロントマター・コールアウトの目視ゲラ取得 | `E2E_CAPTURE_SHOTS=1 node tests/e2e.cjs testMarkdownTypography testFrontMatter testCalloutsGlossaryPrint` |

E2E TC は、特記のない限り `dist/index.html` を `file://` で開き、`notation_sample.md` 等を読み込んで実施する。

## 1. Markdown / GFM 記法・コールアウト・ツリー・脚注・絵文字

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-MARKDOWN-010` | `E2E` | 見出し | 本文モードごとに、`h3`・`h4`・本文の段落の計算後のスタイルを調べる | `h3`・`h4` は本文より大きいか太い。`h3` は `h4` より大きい | 自動 | FR-MARKDOWN-002, DD-MARKDOWN-010, DD-MARKDOWN-020 |
| `TC-MARKDOWN-011` | `E2E` | リスト | 本文モードごとに、リストの計算後のスタイルと位置を調べる | 高速モードでは `ul` は `disc`、入れ子の `ul` は `circle`・`square`、`ol` は `decimal`。Visualモードではブラウザ既定の記号（`list-style-type`）を `none` にし、カスタムマーカー（`::before`）で描画する。入れ子の項目は親の項目より右にある。タスクリストの項目は記号なし | 自動 | FR-MARKDOWN-002, DD-MARKDOWN-021, DD-MARKDOWN-022 |
| `TC-MARKDOWN-012` | `E2E` | リンク | 本文モードごとに、リンクの計算後のスタイルを調べる | 本文と異なる色で、下線がある | 自動 | FR-MARKDOWN-002, DD-MARKDOWN-011, DD-MARKDOWN-023 |
| `TC-MARKDOWN-013` | `E2E` | コード | 本文モードごとに、インラインコード・コードブロックおよび Code 画面のエディタ入力欄（`#markdown-editor`）を調べる | どちらも日本語対応の 1:2 等幅フォント（`M PLUS 1 Code`）が先頭に指定され、全角 1 文字と半角 2 文字の表示幅が一致する。インラインコード・コードブロックは背景と見分けられる背景色を持ち、コードブロック内の `code` には枠・背景がない | 自動 | FR-MARKDOWN-002, FR-WORKSPACE-001, DD-MARKDOWN-024, DD-MARKDOWN-025 |
| `TC-MARKDOWN-014` | `E2E` | 引用 | 本文モードごとに、引用と入れ子の引用を調べる | 左線（3px 以上）が背景と見分けられ、左の内側余白がある。入れ子の引用は外側の引用より右にある。背景色を持たない | 自動 | FR-MARKDOWN-002, DD-MARKDOWN-010〜012, DD-MARKDOWN-026 |
| `TC-MARKDOWN-015` | `E2E` | 表の列の寄せ | 本文モードごとに、表の 2 列目・3 列目の `th`・`td` を調べる | 2 列目は中央寄せ、3 列目は右寄せ | 自動 | FR-MARKDOWN-002, DD-MARKDOWN-027 |
| `TC-MARKDOWN-016` | `E2E` | 水平線 | 本文モードごとに、`hr` と `hr::after` を調べる | 枠線はなく、高さ 12px 以上で、背景に罫のグラデーションを持つ。中央の飾りは `hr-prism-divider` の `mask` を持ち、背景と見分けられる色で塗られる | 自動 | FR-MARKDOWN-002, DD-MARKDOWN-012, DD-MARKDOWN-029, AST-115 |
| `TC-MARKDOWN-017` | `E2E` | 標準の HTML 要素 | 本文モードごとに、`details`・`summary`・`kbd`・`mark`・`sub`・`sup` を調べる | すべてサニタイズ後も残る。`details` と `kbd` は背景と見分けられる枠を持ち、`mark` は背景と異なる背景色を持つ。`sub` / `sup` は本文より小さい。`summary` は既定の三角を持たず（`list-style: none`）、`::before` に `disclosure-chevron` の `mask` のシェブロンを持つ | 自動 | FR-MARKDOWN-002, DD-MARKDOWN-030, DD-MARKDOWN-040, AST-116 |
| `TC-MARKDOWN-018` | `Static` | サンプルの HTML の例 | `notation_sample.md` を調べる | HTML の例に `class` 属性がない | 自動 | FR-MARKDOWN-002, DD-MARKDOWN-040 |
| `TC-MARKDOWN-019` | `Manual` | 見た目 | 本文モードごとに、`notation_sample.md` の 1〜7 章の画像（`work/test/shots/md-*.png`）を確認する | `FR-MARKDOWN-002` の「記法ごとに見分けられる」を満たし、文字が背景と見分けられる | 目視 | FR-MARKDOWN-001, FR-MARKDOWN-002 |
| `TC-MARKDOWN-020` | `Static` | 発展サンプルの検証 | `notation_sample_extra1.md` の存在および HTML の例を調べる | 発展サンプルが存在し、HTML の例に独自の `class` 属性がない | 自動 | FR-MARKDOWN-002, DD-MARKDOWN-040 |
| `TC-MARKDOWN-021` | `E2E` | コールアウト | `notation_sample_extra1.md` を高速モード Light / Dark、Visualモード Cards Light・Editorial Dark で表示し、10 章のコールアウトを調べる。コールアウトだけの章を Visualモードで表示する。画像（`work/test/shots/md-alerts-editorial-dark.png`）を確認する | 5 種類（`note`・`tip`・`important`・`warning`・`caution`、小文字のマーカーを含む）が順にコールアウトになり、ラベルは `Note` などの文字を大文字で表示し、マーカーの文字が残らない。アイコンは種類ごとの素材の正方形、左線の色は 5 種類で異なり、`role="note"` を持つ。`IMPORTANT` の中の箇条書き（2 項目）を保つ。同じ行に文字が続く `[!NOTE]` と種類外の `[!HINT]` は通常の引用のまま。コールアウトだけの章は標準型 | 自動・目視 | FR-MARKDOWN-005, DD-MARKDOWN-031, DD-MARKDOWN-032, DD-VISUAL-040, DTP-VTPL-039 |
| `TC-MARKDOWN-022` | `E2E` | タスクのチェックボックス（#197） | 本文モードごとに、チェックした項目としていない項目のチェックボックスを調べる | どちらも `appearance: none` の正方形で、チェックしていないものは背景と見分けられる枠を持つ。チェックしたものは地の色が変わり、`::after` に `task-check` の `mask` のマークを持つ | 自動 | FR-MARKDOWN-002, DD-MARKDOWN-022, AST-117 |
| `TC-MARKDOWN-023` | `E2E` | 折りたたみの開閉（#197） | Visualモードで `details` の `summary` を押して開き、開いている途中と開き終わりの高さ、シェブロンの回転を調べる。動きを減らす設定でも同じ操作をする | 開くとシェブロンが `90deg` 回り、途中の高さが開き終わりより低い（遷移する）。`interpolate-size` が `allow-keywords`。動きを減らす設定では遷移がなく、すぐに開き終わりの高さになる | 自動 | FR-MARKDOWN-002, DD-MARKDOWN-030 |
| `TC-MARKDOWN-024` | `E2E` | フォルダ構成のツリー（`FR-MARKDOWN-007`） | 高速モードで、段落（`フォルダ1` / `├フォルダ2` / `└ファイル`）、言語名のないコードブロック（`tree` コマンドの出力と注釈）、言語名 `tree` の ASCII の罫線、言語名 `tree` の字下げだけの書き方を表示する | どれもツリーになり、各行の線の形（縦線・空き・`├`・`└`）、アイコン（フォルダ・文書・画像・コード・ファイル）、名前（末尾の `/` は出ない）が、書いた構成のとおりになる。注釈（`# 本体`、`← 説明`）は右の列に出る。線が描かれている | 自動 | `FR-MARKDOWN-007`, `DD-MARKDOWN-060`〜`064` |
| `TC-MARKDOWN-025` | `E2E` | ツリーにしないもの（`FR-MARKDOWN-007`） | 言語名 `text` のコードブロック、罫線が 1 行だけの段落、ASCII の罫線（`\|-`）を含む段落を表示する | どれもツリーにならず、書いたまま表示される | 自動 | `FR-MARKDOWN-007`, `DD-MARKDOWN-060`〜`063` |
| `TC-MARKDOWN-026` | `E2E` | Visualモードと同梱サンプル（`FR-MARKDOWN-007`） | TC-MARKDOWN-024 の文書を Visualモード（2段カード）の Light / Dark で表示する。発展サンプル（`notation_sample_extra1.md`）の 12 章を表示する | Visualモードでも同じ構造のツリーになり、線が描かれる。サンプルの 3 つの例がツリーになる。コンソールにエラーが出ない | 自動 | `FR-MARKDOWN-007`, `DD-MARKDOWN-060`〜`064` |
| `TC-MARKDOWN-027` | `E2E` | GFM の脚注（#158） | 2 つの章に、参照 `[^a]` `[^b]`・再参照・定義のない `[^zz]`・コードブロックの中の `[^a]`・参照されない定義を書き、高速モードと Visualモードで表示する | 参照の番号が 1・2・1・2（最初に参照された順）。高速モードは文書の末尾に一覧が 1 つ（番号 1・2）。Visualモードは章ごとに一覧が付き（章 A は 1・2、章 B は 2）、どちらも章（スラブ）の中にある。定義の行が本文に出ない。定義のない `[^zz]` とコードブロックの `[^a]` は文字のまま。参照されない定義は出ない。`id` の重複がなく、参照と戻りリンクの行き先がある。コンソールのエラーがない | 自動 | `FR-MARKDOWN-008`, `DD-MARKDOWN-065`〜`068` |
| `TC-MARKDOWN-028` | `E2E` | 絵文字のショートコード（#159） | 絵文字のない文書（時刻 `10:30:15` のみ）を表示した後、`:white_check_mark:` `:rocket:` `:+1:`・表にない `:unknown_name_x:`・時刻・インラインコードの `:rocket:`・URL（`a:rocket:b`）・コードブロックの `:rocket:` を含む文書を、高速モードと Visualモードで表示する | 絵文字のない文書では `js/emoji.js` を読み込まない。ショートコードのある文書で読み込み、✅・🚀・👍 に変換する。置き場所が残らない。表にない名前と時刻、インラインコード・URL・コードブロックの中は文字のまま。コンソールのエラーがない | 自動 | `FR-MARKDOWN-009`, `DD-MARKDOWN-069`〜`071` |

## 2. ローカル画像の表示と安全性

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-MARKDOWN-030` | `E2E` | ローカルの画像の表示（`FR-MARKDOWN-006`） | 高速モードと Visualモードで、`file://` の URL（`![]()` と `<img width="48">`）、`/` で始まる絶対パス、`C:/…`、`C:\…`（`![]()` と `<img>`）、`\\server\share\…` の画像を表示する | `file://` の URL と絶対パスの画像が表示され、`width` が効く。Windows のパスは `file:///C:/…`、ネットワーク上のパスは `file://server/share/…` の URL に直る（この環境にファイルがないため、読み込めない表示の中のパスで確かめる） | 自動 | `FR-MARKDOWN-006`, `DD-MARKDOWN-050`〜`053` |
| `TC-MARKDOWN-031` | `E2E` | 読み込めない画像の表示（`FR-MARKDOWN-006`） | TC-MARKDOWN-030 の文書で、相対パス（`images/missing.png`）と、存在しない Windows のパスの画像を調べる | 画像の位置に「画像を読み込めません」とパスの枠が出る。相対パスのときだけ、相対パスを使えない理由の案内が付く | 自動 | `FR-MARKDOWN-006`, `DD-MARKDOWN-051` |
| `TC-MARKDOWN-032` | `E2E` | 画像とリンクの安全性（`FR-MARKDOWN-006`、`NFR-003`） | 画像の `src` に `javascript:`、リンクに `file:///…`（`[]()` と `<a href>`）を書いた文書を表示する | 画像の `src` の `javascript:` と、リンクの `file:` は消える | 自動 | `FR-MARKDOWN-006`, `NFR-003`, `DD-MARKDOWN-050` |
| `TC-MARKDOWN-033` | `Manual` | Windows の実機でのローカルの画像 | Windows の Chrome / Edge で、`C:\…\a.png`、`C:/…/a.png`、`file:///C:/…/a.png`、`/C:/…/a.png` の画像を書いた Markdown を開く | すべての画像が表示される | 手動 | `FR-MARKDOWN-006`, `DD-MARKDOWN-052` |

## 3. TeX 数式の描画

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-MARKDOWN-040` | `E2E` | 本文の数式の描画 | 本文モードごとに、`notation_sample.md` の 8 章の数式を調べる | インライン数式 3 個とブロック数式 2 個が KaTeX で描画され、ブロック数式はディスプレイ数式になる。誤りの表示がない | 自動 | FR-MARKDOWN-004, DD-MARKDOWN-090〜093, DD-MARKDOWN-100 |
| `TC-MARKDOWN-041` | `E2E` | 数式にしない `$` | 本文モードごとに、8 章の「$5 と $10」の段落、`\$100` の段落、`$` を含むコードを調べる | いずれも数式にならない。「$5 と $10」と「$100」がそのまま表示され、`\` は表示されない。コードの中の `$` はコードのまま | 自動 | FR-MARKDOWN-004, DD-MARKDOWN-092 |
| `TC-MARKDOWN-042` | `E2E` | 誤りのある数式 | 誤りのある数式（`$\frac{1}{$`）と正しい数式を含む文書を描画する | 誤りのある数式は誤りと分かる表示（`.katex-error`）になり、正しい数式は描画される | 自動 | FR-MARKDOWN-004, DD-MARKDOWN-101 |
| `TC-MARKDOWN-043` | `E2E` | KaTeX を読み込めない場合 | KaTeX の読み込みを遮断した状態でアプリを開き、`notation_sample.md` を読み込む | 数式が書いたとおりの文字（例: `$E = mc^2$`）で表示され、他の内容も表示される。スクリプトのエラーが出ない | 自動 | FR-MARKDOWN-004, DD-MARKDOWN-103 |
| `TC-MARKDOWN-044` | `Manual` | 数式の見た目 | 本文モードごとの画像（`work/test/shots/md-*.png` の 8 章）を確認する | 数式が判読でき、文字が背景と見分けられる。ブロック数式は中央に表示される | 目視 | FR-MARKDOWN-004, DD-MARKDOWN-104 |
| `TC-MARKDOWN-045` | `E2E` | 安全性 | `$\href{javascript:alert(1)}{x}$` と `$<img src=x onerror=…>$` を含む文書を描画する | `javascript:` のリンクと `img` 要素が作られず、スクリプトが実行されない | 自動 | NFR-003, DD-MARKDOWN-093, DD-MARKDOWN-100 |
| `TC-MARKDOWN-046` | `E2E` | HTML エクスポート | 高速モードで `HTML` を押し、書き出された HTML を調べる | KaTeX の CSS の読み込みと、描画済みの数式（`class="katex"`）を含む | 保留（0.2.0 は HTML の書き出しを外したため実行しない。`CR-001` で見直す） | FR-MERMAID-004, FR-MARKDOWN-004 |

## 4. YAML フロントマター

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-MARKDOWN-050` | `E2E` | 起動直後は OFF | 起動直後に `notation_sample.md` を読み込み、高速モードのプレビューを調べる | 切替ボタンが OFF（`aria-pressed="false"`）。フロントマターの枠がなく、YAML の文字も、先頭の水平線も本文に現れない。最初の見出しは `notation_sample.md` の `h1` | 自動 | FR-MARKDOWN-003, DD-MARKDOWN-080, DD-MARKDOWN-082 |
| `TC-MARKDOWN-051` | `E2E` | ON の表示 | 切替ボタンを押して ON にし、本文モードごとにプレビューを調べる | 本文の先頭に「Front Matter」の枠があり、`notation_sample.md` の YAML が書いたとおり（行・字下げを保って）等幅で表示される。キー・値・コメントが色分けされ、どれも背景と見分けられる | 自動 | FR-MARKDOWN-003, DD-MARKDOWN-084〜087 |
| `TC-MARKDOWN-052` | `E2E` | モードをまたいだ切替 | ON のまま Visualモードに切り替え、Visualモードで OFF にしてから高速モードに戻る | Visualモードでも切り替えられ、高速モードに戻っても OFF のまま | 自動 | FR-MARKDOWN-003, DD-MARKDOWN-082, DD-MARKDOWN-083 |
| `TC-MARKDOWN-053` | `E2E` | フロントマターでない `---` | ON の状態で、閉じの行がない先頭の `---`、文書の途中の `---`、空のフロントマターを含む文書を描画する | 閉じの行がない場合と文書の途中の `---` は水平線のまま。空のフロントマターは枠になり、水平線にならない | 自動 | FR-MARKDOWN-003, DD-MARKDOWN-080, DD-MARKDOWN-081 |
| `TC-MARKDOWN-054` | `E2E` | 安全性 | ON の状態で、フロントマターに `<img src=x onerror=…>` と `<script>` を含む文書を描画する | 文字として表示され、`img`・`script` 要素は作られず、スクリプトは実行されない | 自動 | NFR-003, DD-MARKDOWN-085, DD-MARKDOWN-086 |
| `TC-MARKDOWN-055` | `Manual` | 見た目 | 本文モードごとの枠の画像（`work/test/shots/fm-*.png`）を確認する | 枠・ラベル・色分けが判読でき、本文の表示と調和している | 目視 | FR-MARKDOWN-003, DD-MARKDOWN-087 |

## 4.2 プレビューの幅（`FR-MARKDOWN-010`）

画面の幅を 2000px にして、本文カード（高速モード）と Visualモードの縦スクロール（`scroll`）の幅を、Canvas エリア（`#preview-scroll` の内側。縦スクロールバーを除く）と比べる。許容は 1.5px。

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-MARKDOWN-061` | `E2E` | 高速モードは常に横幅に合わせる（#500） | 2000 x 900 の Canvas、Split、1400 x 900 の Canvas で、本文カードの幅とラッパーの余白、`max-width` を測る | どれも、カードの幅が「エリアの幅 − ラッパーの左右の余白」に合い（2000px では 1500px 超）、`max-width` が `none`。横スクロールがない。「その他（アプリ設定）」に幅の項目がない。コンソールのエラーがない | 自動 | `FR-MARKDOWN-010`, `DD-MARKDOWN-072` |
| `TC-MARKDOWN-062` | `E2E` | Visual の縦スクロールも同じ（#500） | 2000 x 900 の Canvas で、Visualモードの縦スクロール（`scroll`）の `.exhibition-wrap` の幅とコンテナの余白を測る | `.exhibition-wrap` の幅が「エリアの幅 − コンテナの左右の余白」に合い（62rem = 992px を超える）、ページの箱（`data-page-ratio`）は付かない。横スクロールがない | 自動 | `FR-MARKDOWN-010`, `DD-MARKDOWN-072` |

## 5. 文書モデル・増分字句解析（単体テスト）

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-MARKDOWN-060` | `Unit` | 文書モデル層と増分字句解析の単体検証（#291） | `node tests/document-model.test.cjs` により、40 章文書・同梱サンプル（`visual-sample.md`, `notation_sample.md`）・フロントマター付き文書・480 章長文での各種編集、および参照リンク定義・脚注・未閉鎖フェンスのフォールバックを検証する | 増分解析の結果（ブロック境界・行番号・見出し `srcLine`・図一覧とハッシュ）が全体解析の結果と完全一致し、グローバル構文では安全に全体解析へフォールバックすること | 自動（単体: `tests/document-model.test.cjs`） | `NFR-006`, `ARC-MARKDOWN-001`, `ARC-PERFORMANCE-001` |

## 廃止・置き換えたテストケース

現在、廃止・置き換え済みの TC はない（廃止時は ID を再利用せず本表へ記録する）。
