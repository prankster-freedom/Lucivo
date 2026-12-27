---
title: Lucivo テスト仕様 - FILEIO（入出力・フォルダ・URL）
description: FILEIO ドメイン（起動案内、読込・保存、D&D、文字コード、自動整形、フォルダ、横断検索、公開 URL、外部更新）のテスト仕様。
tags: ["Lucivo", "テスト仕様", "FILEIO"]
---

# テスト仕様: 入出力・フォルダ・URL（`FILEIO`）

要求: [file-io.md](../1.SRS/features/file-io.md)（`FR-FILEIO-001`〜`015`）／詳細設計: [file-io.md](../3.sw_design_notes/features/file-io.md)（`DD-FILEIO-*`）／自動テスト: `tests/e2e/file-io/`（[loading-and-save.cjs](../../tests/e2e/file-io/loading-and-save.cjs), [folder-and-search.cjs](../../tests/e2e/file-io/folder-and-search.cjs), [url-and-formatter.cjs](../../tests/e2e/file-io/url-and-formatter.cjs)）・[tests/url-loader.test.cjs](../../tests/url-loader.test.cjs)・[tests/text-decode-and-formatter.test.cjs](../../tests/text-decode-and-formatter.test.cjs)・[tests/folder-logic.test.cjs](../../tests/folder-logic.test.cjs)

## テスト戦略・レベル配分

変更時の影響分析は [doc/2.ARCHITECTURE.md](../2.ARCHITECTURE.md#35-テスト構成とプロダクトテスト依存責務マップl0l3) の 3.5 節（依存・責務マップ）を 1 次起点とし、入出力・文字コード・自動整形・フォルダ走査・横断検索・公開 URL 解決の検証観点を最小有効レベル（L0〜L4）へ割り当てる。

| レベル | 担当する検証観点 | このレベルを選んだ根拠 | 主なテストファイル |
| :----- | :--------------- | :--------------------- | :----------------- |
| `Static` | ESLint・TypeScript 型検査・文書品質・ID トレーサビリティ・整形同梱ライブラリのライセンス網羅性 | ビルド・実行前に型不整合や依存ライセンス漏れを即座に検出できるため | `tools/check-*.cjs`, `tests/third-party-licenses.test.cjs` |
| `Unit` | URL クエリ／GitHub `blob`/`tree` 解析、10 種文字コード判定・LF 正規化、隠し/除外フォルダ判定・相対パス解決・フォルダ外拒否・自然順ソート、Markdown 行索引・横断全文検索 | 純粋ロジック・境界値・パストラバーサル拒否・エラーフォールバックを Node 上で最速網羅できるため | `tests/url-loader.test.cjs`, `tests/text-decode-and-formatter.test.cjs`, `tests/folder-logic.test.cjs` |
| `Integration` | `js/formatter.js`（`markdownlint` 同梱）による Markdown 自動整形・表列揃え・冪等性検証、GitHub API ページング／失敗フォールバック | ブラウザを起動せずに外部ライブラリ結合・API 応答契約を安定検証できるため | `tests/text-decode-and-formatter.test.cjs`, `tests/url-loader.test.cjs` |
| `E2E` | 起動初期表示、開く／保存メニュー、読み取り専用切替、ファイル／フォルダ／URL の D&D、File System Access API と非対応時フォールバック、外部更新監視、フォルダ一覧・リンク遷移・横断検索移動、公開 URL 読込とブラウザ戻る／進む | 実ブラウザの File API・`dataTransfer`・IndexedDB・`history`・`file://` 制約・WebKit 差分に限定するため | `tests/e2e/file-io/loading-and-save.cjs`, `tests/e2e/file-io/folder-and-search.cjs`, `tests/e2e/file-io/url-and-formatter.cjs` |
| `Manual` | 実ブラウザの OS ファイル選択ダイアログ・エクスプローラーからの D&D・PDF 既定ファイル名・Firefox フォルダ選択・切替 UI ゲラ確認 | Playwright で代替できない OS ネイティブダイアログや視覚的違和感の確認に限定するため | `work/dtp_review/` 等 |

## 実行するコマンド

下位レベルから順にゲート実行する。

| レベル | 目的 | コマンド |
| :----- | :--- | :------- |
| `Static` | 静的検証・Lint・型検査・L0 検査 | `npm run test:static`（エイリアス: `npm run lint`） |
| `Unit` / `Integration` | `FILEIO` ドメイン単体・結合（L1→L2） | `node tests/run-unit.cjs --domain=FILEIO`（段階別: `--stage=L1` / `--stage=L2`） |
| `E2E` | `FILEIO` 全スイートの部分実行 | `node tests/e2e.cjs testFileLoading testTitleAndDrop testEncoding testAutoReload testFormatter testFolder testSampleLinks testUrlLoading testUrlHistory`（ドメイン指定: `node tests/e2e.cjs --domain=FILEIO`） |
| `E2E` | WebKit 非対応 API フォールバック検証（`TC-FILEIO-038` 等） | `node tests/e2e.cjs --browser=webkit --out-dir=work/test-webkit testAutoReload testFolder` |
| `Manual` | 目視ゲラ取得（必要時） | `E2E_CAPTURE_SHOTS=1 node tests/e2e.cjs testFileLoading testFolder` |

すべての E2E TC は、特記のない限り `dist/index.html` を `file://` で開いて実施する（Web 版試験は手元サーバー経由）。

## 1. 起動初期表示・メニュー・ファイル読み込み

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-FILEIO-010` | `E2E` | 起動直後の初期表示とブランドロゴ | アプリを開き、Light / Dark を切り替える | エディタが空で、プレビューにブランド・フルバナーロゴ（`AST-012`）と差別化ポイント（高速モード・Visualモード・ステージ発表）・切替方法を含む案内と、使い方の項目（Markdown・フォルダ・Web 版だけ PDF のドロップ、「開く」「保存」メニュー。アイコン付き）が表示され、ヘッダーにカプセルロゴ（`AST-011`）、`<head>` に Favicon（`AST-010`）が配置され、Light / Dark 切替に連動して切り替わる。高速モードボタンがアクティブ | 自動 | FR-WORKSPACE-004, FR-FILEIO-001, DTP-005, DD-FILEIO-013, DD-WORKSPACE-020, DD-FILEIO-022 |
| `TC-FILEIO-011` | `E2E` | メニューの開閉と同梱サンプル項目 | 「開く」を押して項目と並び順を調べ、メニューの外側を押す → 再び「ファイル」を押す → Esc キーを押す | 押すとメニューが開き `aria-expanded` が `true` になり、「Markdown を開く…」の下に「`Visualモードサンプル (visual-sample.md)`」「`記法サンプル (notation_sample.md)`」「`記法サンプル追補版 (notation_sample_extra1.md)`」の順で並ぶ。外側のクリックと Esc キーで閉じる | 自動 | FR-FILEIO-003, DD-FILEIO-010, DD-FILEIO-011 |
| `TC-FILEIO-012` | `E2E` | 未編集の状態での読み込みと同梱サンプル選択 | 起動直後にメニューから「Visualモードサンプル (visual-sample.md)」、続けて「記法サンプル (notation_sample.md)」「記法サンプル追補版 (notation_sample_extra1.md)」を選ぶ | 確認ダイアログが出ない。エディタの内容が各サンプルファイルと一致し、読み取り専用になり、プレビューに見出しと図が表示され、トーストが出る | 自動 | FR-FILEIO-003, DD-FILEIO-020, DD-FILEIO-021 |
| `TC-FILEIO-013` | `E2E` | 編集後の読み込み（取消） | 読み込み後に「編集」ボタンで編集できる状態にしてエディタを編集し、再びファイルを選び、確認ダイアログでキャンセルする | 確認ダイアログが表示される。キャンセル後もエディタの内容は編集した内容のまま | 自動 | FR-FILEIO-003, DD-FILEIO-020 |
| `TC-FILEIO-014` | `E2E` | 編集後の読み込み（置換） | TC-FILEIO-013 の後、再びファイルを選び、確認ダイアログで OK を押す | エディタの内容がファイルの内容に置き換わり、再び読み取り専用になる | 自動 | FR-FILEIO-003, FR-FILEIO-007, DD-FILEIO-020, DD-FILEIO-024 |
| `TC-FILEIO-015` | `E2E` | 同じファイルの再選択 | ファイルを読み込んだ後のファイル選択の値を確認する | ファイル選択の値が空に戻っている（同じファイルを続けて選んでも読み込める） | 自動 | DD-FILEIO-020 |
| `TC-FILEIO-016` | `E2E` | `file://` での動作 | `TC-FILEIO-010`〜`015` を `file://` で開いた状態で実施する | すべて期待どおりに動作し、コンソールにエラーが出ない | 自動 | FR-FILEIO-003, NFR-001 |
| `TC-FILEIO-017` | `E2E` | 埋め込みサンプルの削除 | `js/app.js` を確認する | サンプル文書が埋め込まれていない | 自動 | FR-FILEIO-001 |
| `TC-FILEIO-018` | `Manual` | 実ブラウザでのファイル選択 | 実際のブラウザで「開く」→「ファイルを開く…」を選び、OS のファイル選択ダイアログで `notation_sample.md` を選ぶ。同じファイルをもう一度選ぶ | ファイル選択ダイアログが開き、選んだファイルが読み込まれる。同じファイルを続けて選んでも読み込まれる | 手動 | FR-FILEIO-003, DD-FILEIO-012, DD-FILEIO-020 |
| `TC-FILEIO-019` | `E2E` | 開く・保存のメニュー（`FR-FILEIO-002`） | 「開く」を押して項目を調べる → 「保存」を押して項目を調べる → Esc キーを押す | 「開く」の項目は「ファイルを開く…」「フォルダを開く…」と同梱サンプル。「保存」の項目は「Markdown を保存（untitled.md）」「印刷 / PDF として保存…」。「保存」を開くと「開く」は閉じる。Esc キーで閉じる | 自動 | FR-FILEIO-002, DD-FILEIO-010, DD-FILEIO-017 |

## 2. 読み取り専用・保存・ドラッグ&ドロップ

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-FILEIO-020` | `E2E` | 読み込み直後の読み取り専用 | ファイルを読み込んだ直後にエディタへ文字を入力し、次に「編集」を押す | 読み込み直後は読み取り専用で、「閲覧」「編集」の切り替えが表示され、「閲覧」が選択中（`is-active`、`aria-pressed="true"`）。入力しても内容が変わらない。「Err Guard」ボタンは使えない。「編集」を押すと編集でき、切り替えは表示されたまま「編集」が選択中になる | 自動 | FR-FILEIO-007, DTP-006, DD-FILEIO-015, DD-FILEIO-024 |
| `TC-FILEIO-021` | `E2E` | 保存 | ファイルを読み込み、編集してから「保存」を押す。続けて別のファイルを読み込む | 読み込んだファイル名で、エディタの内容（フロントマターを含む）が BOM なしの UTF-8 でダウンロードされる。保存後の読み込みでは確認ダイアログが出ない | 自動 | FR-FILEIO-008, DD-FILEIO-014, DD-FILEIO-023 |
| `TC-FILEIO-022` | `E2E` | 起動直後の編集と保存名 | 起動直後にエディタへ入力し、「保存」を押す | 起動直後は編集できる。ファイル名は `untitled.md` | 自動 | FR-FILEIO-008, FR-FILEIO-007, DD-FILEIO-023, DD-FILEIO-024 |
| `TC-FILEIO-023` | `E2E` | 読み取り専用に戻す | TC-FILEIO-020 の後（編集できる状態）で「閲覧」を押し、エディタへ文字を入力する。続けて「編集」を押す | 「閲覧」を押すと読み取り専用に戻り、「閲覧」が選択中になり、入力しても内容が変わらない。「Err Guard」ボタンは使えない。「編集」を押すと再び編集できる | 自動 | FR-FILEIO-007, DD-FILEIO-015, DD-FILEIO-025 |
| `TC-FILEIO-024` | `Manual` | 切り替えの見た目 | `work/dtp_review/` のゲラ（エディタのヘッダーの Light / Dark、読み取り専用と編集中）を確認する | 今の状態のほうだけが選択中の形（面の背景と影、濃い文字）で、高速モード / Visualモードの切り替えと同じ形に見える。読み取り専用のときに編集中に見えない | 手動 | FR-FILEIO-007, DTP-006 |
| `TC-FILEIO-025` | `E2E` | ドラッグ&ドロップでの読み込み（`FR-FILEIO-004`） | 3 つの `.md` ファイルをプレビューの上へドラッグし、エディタの上へ移ってから、ウィンドウの外へ出す → 再びドラッグして落とす → 編集してから別の `.md` を落とし、確認ダイアログでキャンセルする（ちょうど 2 ファイルの同時ドロップは `FR-DIFF-005` / `TC-DIFF-015` で差分表示起動） | ドラッグ中は受け付けの表示（「URL・ファイル・フォルダをドロップして開く」）が出て、子要素の間を移っても消えず、ウィンドウの外へ出ると消える。落とすと 1 つ目のファイルが読み込まれ、表示が消え、読み取り専用になり、タイトルが `dropped.md - Lucivo` になる。編集した後は確認ダイアログが出て、キャンセルするとエディタの内容が残る | 自動 | FR-FILEIO-004, DD-FILEIO-016, DD-FILEIO-030 |
| `TC-FILEIO-026` | `E2E` | 開けないファイルとファイルでないもののドラッグ（`FR-FILEIO-004`） | `.png` のファイルを落とす → 文字（`text/plain`）をドラッグする | `.png` は読み込まれず、開ける拡張子・フォルダをトーストで知らせる。文字のドラッグでは受け付けの表示が出ない。コンソールにエラーが出ない | 自動 | FR-FILEIO-004, DD-FILEIO-016, DD-FILEIO-030 |
| `TC-FILEIO-027` | `Manual` | 実ブラウザでのドラッグ&ドロップと PDF の既定のファイル名 | 実際のブラウザで、エクスプローラーから `notation_sample.md` をウィンドウへドラッグして落とす。続けて「保存」→「印刷 / PDF として保存…」で「PDF として保存」を選ぶ | ドラッグ中に受け付けの表示が出て、落とすと読み込まれる。ブラウザがファイルを開いて画面が移ることはない。PDF の既定のファイル名が `notation_sample.md - Lucivo`（ブラウザにより `.pdf` が付く）になる | 手動 | FR-FILEIO-004, DD-WORKSPACE-021, DD-FILEIO-030 |
| `TC-FILEIO-028` | `E2E` | フォルダのドラッグ&ドロップ（`FR-FILEIO-004`） | フォルダ（File System Access API のハンドル、および `webkitGetAsEntry` のエントリ）をドロップする。またファイルとフォルダを同時にドロップする | Chromium 方式・WebKit 方式のいずれでもフォルダが開き、左の一覧に Markdown が並び、前回のフォルダとして記憶される。ファイルとフォルダが同時に落とされたときはフォルダが優先して開く | 自動 | FR-FILEIO-004, DD-FILEIO-030 |
| `TC-FILEIO-029` | `E2E` | 待った後に中身が読めなくなるドロップ（`FR-FILEIO-004`、#69） | 本物のドロップと同じく、`drop` の処理で最初に待った後に `dataTransfer` の `items`・`files` が空になるドロップを模して、`.md` のファイルを落とす。続けて、フォルダ（模したハンドル）を落とす | ファイルが開き、タイトルが `protected.md - Lucivo` になる（警告は出ない）。フォルダも開く。コンソールのエラーが出ない | 自動 | `FR-FILEIO-004`, `DD-FILEIO-030` |

## 3. 文字コード・自動整形・外部更新自動反映

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-FILEIO-030` | `E2E` | 文字コードと改行コード（`FR-FILEIO-005`） | `tests/fixtures/encoding/` の 10 件（UTF-8 の LF・CRLF・CR・混在、UTF-8 の BOM と CRLF、UTF-16LE の BOM と CRLF、Shift_JIS の CRLF・LF、EUC-JP、ISO-2022-JP）を、ファイル選択で順に開く | どれもエディタの内容が `source.md`（UTF-8・LF）と一致し、見出し・表・図が表示される。UTF-8 以外は、何の文字コードとして読んだかと「保存は UTF-8 になります」がトーストに出る。編集していないので、次のファイルを開くときに確認ダイアログが出ない | 自動 | FR-FILEIO-005, DD-FILEIO-060, DD-FILEIO-061 |
| `TC-FILEIO-031` | `E2E` | UTF-8 以外の文書の保存（`FR-FILEIO-005`） | `sjis-crlf.md` を開き、「保存」→「Markdown を保存」を押す | 保存したファイルが UTF-8（BOM なし）・LF で `source.md` と同じ内容になり、「UTF-8 で保存しました（元は Shift_JIS）」と知らせる | 自動 | FR-FILEIO-005, DD-FILEIO-061 |
| `TC-FILEIO-032` | `E2E` | フォルダから開く文書の文字コード（`FR-FILEIO-005`） | 入力欄の方式で `tests/fixtures/encoding/` を開き、一覧の `sjis-crlf.md` と `eucjp-lf.md` を押す | どちらも `source.md` と同じ内容で開き、文字コードがトーストに出る。確認ダイアログとコンソールのエラーが出ない | 自動 | FR-FILEIO-005, DD-FILEIO-060, DD-FILEIO-061 |
| `TC-FILEIO-033` | `E2E` | 読み込み時の整形（`FR-FILEIO-006`） | 「ファイルを開く…」で `tests/fixtures/format/messy.md` を開く | エディタの内容が `messy.expected.md` と一致し、編集していない状態として扱う。見出し（h1・h2）、表の本体の 2 行、改行（`br`）2 つが表示される。知らせに「を整えました」が付く | 自動 | `FR-FILEIO-006`, `DD-FILEIO-080`〜`083` |
| `TC-FILEIO-034` | `E2E` | 整形の結果が変わらない（`FR-FILEIO-006`） | 整えた文書（`messy.expected.md`）を、もう一度整形の部品に通す | 変わらない（`changed` が偽で、文書が同じ） | 自動 | `FR-FILEIO-006`, `DD-FILEIO-081` |
| `TC-FILEIO-035` | `E2E` | 読み込み時の整形のオフ（`FR-FILEIO-006`） | 設定の画面で「ファイルを開いたときに整える」を外し、ページを読み直してから `messy.md` を開く | 読み直した後も外れたまま。エディタの内容が元のファイルと一致し、知らせに「整えました」が付かない | 自動 | `FR-FILEIO-006`, `DD-FILEIO-084` |
| `TC-FILEIO-036` | `E2E` | 今の文書を整える（`FR-FILEIO-006`） | TC-FILEIO-035 の後、設定の画面の「今の文書を整える」を押す | 設定の画面が閉じ、エディタの内容が `messy.expected.md` と一致し、保存していない編集として扱う。知らせに「を整えました（保存すると反映されます）」が出る | 自動 | `FR-FILEIO-006`, `DD-FILEIO-084` |
| `TC-FILEIO-037` | `E2E` | 同梱サンプルと起動時（`FR-FILEIO-006`） | 起動直後に整形の部品の読み込みを調べる。読み込み時の整形をオンにして、「開く」から `notation_sample_extra1.md` を開く | 起動直後は `js/formatter.js` を読み込まない。サンプルはファイルと同じ内容で開く（整えない） | 自動 | `FR-FILEIO-006`, `NFR-006`, `DD-FILEIO-080`, `DD-FILEIO-083` |
| `TC-FILEIO-038` | `E2E` | ローカルファイルの外部更新の自動反映と非対応ブラウザのフォールバック（`FR-FILEIO-014`, `#282`） | Chromium では `showOpenFilePicker` を擬似ハンドルでモックしてファイルを開き、未編集状態で `lastModified` を更新する。次に編集状態にして再び更新し、「読み込み直す」を押す。さらに自動反映設定オフ時の挙動を確かめる。WebKit（Safari 相当）では `showOpenFilePicker` が未定義であることと `<input type="file">` へのフォールバック読込を確かめる | Chromium では未編集時にスクロール位置を保って自動反映され、編集中は上書きされず外部更新バナーが表示され（`display: flex`）、「読み込み直す」で反映されてバナーが隠れる（`display: none`。`hidden` と `flex` を同じ要素に付けず、CSS の定義順に頼らない）。設定オフ時は自動反映されない。WebKit ではエラーなく標準ファイル選択へフォールバックする | 自動 | `FR-FILEIO-014`, `NFR-009`, `DD-FILEIO-090` |

## 4. フォルダ・文書内リンク・横断検索・サンプル参照

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-FILEIO-040` | `E2E` | フォルダを開く（入力欄の方式、`FR-FILEIO-009`、`FR-FILEIO-010`） | 入力欄の方式で `tests/fixtures/folder` を開く → 一覧の `docs/spec.md` を押す → Visualモードにする | 一覧は `memo.txt`・`README.md`、`docs/`、`spec.md`、`docs/sub/`、`2_overview.md`・`10_detail.md` の順で、隠しフォルダは出ない。トーストに件数が出る。開くとタイトル・保存名が `spec.md` になり、一覧で選択中になる。`../images/logo.svg`、`./sub/dot.svg`（`width="40"` が効く）、空白を含むパスの画像が表示され、見つからない画像とフォルダの外の画像には、それぞれの案内の枠が出る。Visualモードでも同じ | 自動 | FR-FILEIO-009, FR-FILEIO-010, DD-FILEIO-018, DD-FILEIO-019, DD-FILEIO-041, DD-FILEIO-042, DD-FILEIO-050 |
| `TC-FILEIO-041` | `E2E` | 一覧を隠す・戻す・フォルダを閉じる（`FR-FILEIO-009`） | TC-FILEIO-040 の後、「一覧を隠す」を押す → 帯を押す → 「フォルダを閉じる」を押す | 隠すと帯だけが出て、隠したことを `localStorage` に覚える。帯を押すと一覧が戻る。閉じると一覧も帯も消え、文書の相対パスの画像は「フォルダを開く…」の案内の枠になる。閉じた後に文書の中の Markdown へのリンクを押すと、画面は移らず、「フォルダを開く…」の案内がトーストに出る | 自動 | FR-FILEIO-009, DD-FILEIO-018, DD-FILEIO-044 |
| `TC-FILEIO-042` | `E2E` | File System Access API の方式と前回のフォルダ（`FR-FILEIO-009`、`FR-FILEIO-010`） | `showDirectoryPicker` を模したハンドル（日本語の名前のファイルと画像、`node_modules`、`.git` を含む）でフォルダを開く → `はじめに.md` を開く → フォルダを閉じる → 「前回のフォルダ「資料」を開く」を押す | 一覧は `はじめに.md` だけ（`node_modules` と `.git` は出ない）。日本語で空白を含む名前の画像が表示される。前回のフォルダの項目が出て、押すと同じフォルダが開く | 自動 | FR-FILEIO-009, FR-FILEIO-010, DD-FILEIO-040, DD-FILEIO-042, DD-FILEIO-043 |
| `TC-FILEIO-043` | `E2E` | File System Access API が使えないとき（`FR-FILEIO-009`） | `showDirectoryPicker` が `SecurityError` で失敗するようにして、「フォルダを開く…」を押す | 入力欄の方式に切り替わり、フォルダの選択が開く。コンソールにエラーが出ない | 自動 | FR-FILEIO-009, DD-FILEIO-019, DD-FILEIO-041 |
| `TC-FILEIO-044` | `Manual` | 実機でのフォルダを開く | Windows の Chrome / Edge で、`index.html` を `file://` で開き、日本語の名前のフォルダを「フォルダを開く…」で開く。一覧から開いた文書の相対パスの画像を確かめる。ブラウザを開き直し、「前回のフォルダ「…」を開く」を押す。Firefox でも同じフォルダを開く | Chrome / Edge では、フォルダの選択のダイアログが出て、一覧と画像が表示される。開き直した後は、許可の確認の後に同じフォルダが開く。Firefox では、ブラウザ標準のフォルダの選択（アップロードの確認が出る）で開ける | 手動 | FR-FILEIO-009, FR-FILEIO-010, DD-FILEIO-040, DD-FILEIO-041 |
| `TC-FILEIO-045` | `E2E` | 文書の中の Markdown へのリンク（`FR-FILEIO-011`） | TC-FILEIO-040 の `docs/spec.md` で、フォルダにない `none.md` へのリンクを押す → `sub/2_overview.md#details` へのリンクを押す | `none.md` は開かず、「「docs/none.md」はフォルダの中に見つかりません」と知らせる。`2_overview.md` が Lucivo の中で開き（画面の URL は変わらない）、一覧で選択中になり、見出し「Details」がプレビューの上端近くに来る | 自動 | FR-FILEIO-011, DD-FILEIO-045, DD-FILEIO-051, DD-FILEIO-052 |
| `TC-FILEIO-046` | `E2E` | 同梱サンプルの画像とリンク（`FR-FILEIO-011`） | 「開く」メニューから「記法サンプル追補版」を開き、11 章の画像を調べる → 「この文書の「2. リンクと参照リンク」」を押す → 「記法サンプルの「6. 表」」を押す | 2 つの画像が `samples/images/lucivo-flow.svg` で表示され、HTML の画像は幅 320px。同じ文書の見出しへ送られる。`notation_sample.md` が同梱サンプルとして開き、「6. 表」がプレビューの上端近くに来る。画面の URL は変わらない | 自動 | FR-FILEIO-011, DD-FILEIO-053 |
| `TC-FILEIO-047` | `E2E` | フォルダ内文書の横断全文検索と移動・強調（`FR-FILEIO-012`, `#331`） | 複数ファイルを含むフォルダ（移動先の該当箇所がプレビューの表示枠より十分下にあり、書体や描画エンジンが違ってもスクロールが必要になる長さの文書を含む）を開き、`#folder-search-input` に検索語（`REQ-ALPHA-101`）を入力して結果一覧（ファイルグループ・見出し・抜粋ハイライト）を確認する。別ファイルの結果をクリックして高速モードおよび Visualモードでの文書遷移・エディタ選択・プレビューの該当見出し／スラブへのスクロールと `mark.lucivo-search-hit` 強調を確かめ、最後にクリアボタンで解除する | 一致件数（`2 ファイル・3 件一致`）と各結果の見出し・抜粋 `<mark>` が表示される。結果クリックで対象ファイルが開き、エディタの該当語句選択および高速モード・Visualモード双方で対象箇所への移動と `mark.lucivo-search-hit` 強調が行われる。クリアで通常ファイル一覧に戻り強調も消える | 自動 | `FR-FILEIO-012`, `DD-FILEIO-100` |
| `TC-FILEIO-048` | `E2E` | 起動画面サムネイルカードと Web 版 GitHub 参照（`FR-FILEIO-001`, `FR-FILEIO-015`, `ARC-DELIVERY-007`, `ARC-DELIVERY-008`） | Web 版の起動画面で 3 枚のサムネイルカード（Visual・記法 2 リンク・配色ミュージアム）の表示・画像読み込み・スマホ幅 390px での折り返し・記法サンプルクリック時の GitHub raw URL 参照を確認し、スタンドアロン版では 2 枚（配色ミュージアムなし）であることを確かめる | Web 版は 3 枚・記法カード 2 リンク・配色ミュージアムに `present=museum-walk&theme=dark` が付き、サムネイル画像が読み込まれ、横はみ出しがない。スタンドアロン版は 2 枚のみ表示される | 自動 | `FR-FILEIO-001`, `FR-FILEIO-015`, `ARC-DELIVERY-007`, `ARC-DELIVERY-008` |

## 5. 公開 URL 読み込み・単体テスト

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-FILEIO-050` | `E2E` | 公開 URL パラメータからの読み込み（`FR-FILEIO-013`） | `?url=`（UTF-8）と `#url=`（Shift_JIS）をモック応答で開く。また `javascript:` スキームや 404 応答を開く | 公開 URL からは自動読み込みされて読み取り専用・`ファイル名 - Lucivo` になり、Shift_JIS も正しく復元される。不正スキームでは通信せず警告トースト、404 では失敗トーストを出してクラッシュしない | 自動 | FR-FILEIO-013, FR-WORKSPACE-006, FR-FILEIO-005, DD-FILEIO-070 |
| `TC-FILEIO-051` | `E2E` | GitHub `blob` URL の読み替えと `?url=` 反映（`FR-FILEIO-013`） | Web 版（HTTP サーバー）で `github.com/.../blob/...` および `/raw/...`・`?raw=true` を `?url=` に指定して開く。またスラッシュ入りブランチの 404 応答を開く。続けてローカルサンプルを開く | `raw.githubusercontent.com` へ読み替えて取得でき、アドレスバーの `?url=` には元の `blob` URL が残る。失敗時は `raw` URL の利用案内トーストが出てアドレスバーは変わらない。ローカルサンプルを開くと `?url=` が外れる | 自動 | `FR-FILEIO-013`, `DD-FILEIO-070` |
| `TC-FILEIO-052` | `E2E` | 公開 URL のドラッグ&ドロップ（`FR-FILEIO-013`） | Web 版で `text/uri-list` に公開 URL（GitHub `blob` URL を含む）を入れたドロップ、`Files` と `text/uri-list` の同時ドロップ、`javascript:` スキームのドロップを行う | URL ドロップで自動読み込みされ `?url=` がアドレスバーに反映される。同時ドロップではローカルファイルが優先される。不正スキームでは通信せず警告トーストを出す | 自動 | `FR-FILEIO-013`, `FR-FILEIO-004`, `DD-FILEIO-070` |
| `TC-FILEIO-053` | `E2E` | 公開 URL 文書内の相対パス画像・リンク解決（`FR-FILEIO-013`） | Web 版で `github.com/.../blob/main/public/samples/notation_sample_extra1.md` を `?url=` で開き、相対画像の `src` と、相対 `.md` リンク（`notation_sample.md#sec`）のクリック遷移を確かめる | 相対画像の `src` が `raw.githubusercontent.com/.../public/samples/images/...` へ解決され、`.md` リンクをクリックすると `notation_sample.md` が読み込まれて `?url=` も更新され、見出しへ送られる | 自動 | `FR-FILEIO-013`, `DD-FILEIO-070` |
| `TC-FILEIO-054` | `E2E` | GitHub `tree` URL からのフォルダ読み込み（`FR-FILEIO-013`, `#370`） | Web 版で `github.com/.../tree/main/public/samples` およびスラッシュ入りブランチ `github.com/.../tree/feature/Gemini-color-tones-review/doc/0.DTP` を `?url=` で開き（GitHub `matching-refs`・Trees API・raw 応答をモック）、一覧表示・初期ファイル・別ファイル切替・相対画像・閉じる操作、および API 403 レート制限を確かめる | 左のフォルダ一覧に Markdown が並び `README.md`（または先頭ファイル）が開く。スラッシュ入りブランチ名でも `matching-refs` の最長一致で正しく解決されて一覧・ファイル取得が動作し、別ファイル切替や相対画像が `raw.githubusercontent.com` 経由で表示され、`?url=` は元の `tree` URL を維持。403 時は制限案内トーストが出る | 自動 | `FR-FILEIO-013`, `FR-FILEIO-009`, `FR-FILEIO-010`, `DD-FILEIO-070` |
| `TC-FILEIO-055` | `E2E` | 起動画面の公開 URL 貼り付け入力欄（`FR-FILEIO-013`, `#373`） | Web 版の起動画面（スマホ幅 390px）で `.empty-guide-url-form` の表示・横はみ出し有無を確認し、不正スキーム（`javascript:alert(1)`）送信時の警告トースト、および公開 Markdown URL を入力して送信したときの読み込みと `?url=` 反映を確かめる | スマホ幅 390px で横スクロールが発生せずフォームが表示される。不正 URL では通信せず警告トーストが出る。有効な URL を送信すると文書が読み込まれてタイトルとアドレスバーの `?url=` が更新される | 自動 | `FR-FILEIO-013`, `FR-WORKSPACE-005`, `DD-FILEIO-070` |
| `TC-FILEIO-056` | `Unit` | 公開 URL 解析・GitHub `blob`/`tree` 変換とエラーフォールバック（単体テスト） | `node tests/url-loader.test.cjs` により、URL クエリ・ハッシュ解析、`buildAppUrlWithState`、GitHub `blob`/`tree` URL 変換、スラッシュ含みブランチの GitHub API ページング解決、API 失敗時フォールバックを検証する | 各種 URL と GitHub URL が仕様どおりに正規化・解決され、API 失敗時も安全にフォールバックする | 自動（単体: `tests/url-loader.test.cjs`） | `FR-FILEIO-013`, `FR-WORKSPACE-007`, `FR-I18N-001`, `DD-FILEIO-070` |
| `TC-FILEIO-057` | `E2E` | 公開 URL の文書を切り替えたときの「戻る」「進む」（#505） | `https://example.com/docs/a.md` を `?url=` で開き、文書内の相対リンクで b.md、続けて c.md を開く。ブラウザの「戻る」を 2 回、「進む」を 2 回押す。起動画面から URL のフォームで開いて「戻る」を押す | リンクで開くたびに `?url=` が開いた URL になり、履歴が 1 つずつ増える。「戻る」で c → b → a の文書と URL に戻り、「進む」で b → c に戻る。起動時の `?url=` では履歴が増えない。起動画面から開いたあとの「戻る」で、起動画面に戻る | 自動 | `FR-FILEIO-013`, `DD-FILEIO-070` |

## 廃止・置き換えたテストケース

現在、廃止・置き換え済みの TC はない（廃止時は ID を再利用せず本表へ記録する）。
