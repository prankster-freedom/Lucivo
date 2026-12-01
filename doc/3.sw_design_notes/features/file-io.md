---
title: Lucivo 詳細設計書 FILEIO（ファイル入出力）
description: ファイル・フォルダ・公開 URL の読み込みと保存、文字コード、整形、外部更新検知、横断全文検索の詳細設計と、FILEIO ドメインの責務・統合契約・変更軸。
tags: ["Lucivo", "詳細設計", "FILEIO"]
---

# FILEIO（ファイル入出力）の詳細設計

要求: [file-io.md](../../1.SRS/features/file-io.md)（`FR-FILEIO-001`〜`015`）／アーキテクチャ: [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 5.2（`ARC-FILEIO-001`〜`006`）／主なソース: `src/ts/ui/{file-menu,folder-browser,folder-search,url-loader,file-watch}.ts`, `src/ts/formatter/*`

## 設計の 5 要素

### Functional Responsibilities

- 起動案内、ファイルの読み込み・保存、読み取り専用の切り替え、ドラッグ&ドロップ
- フォルダを開く（一覧・相対パスの画像・文書内リンク）、公開 URL（GitHub の `blob` / `tree` の変換を含む）での読み込み
- 文字コードと改行コードの判定、読み込み時の Markdown の整形、ローカルファイルの外部更新の検知と反映、フォルダ内文書の横断全文検索

### Encapsulated Knowledge

- File System Access API のハンドルの扱い、IndexedDB に保存する最近のフォルダ
- 文字コードの判定規則、整形（`markdownlint`・表の列のそろえ）の規則と設定
- フォルダ内の Markdown の行索引と、検索結果から章・スラブへ移動する方法

### Subdomain Classification

Supporting（揮発性: 中）。根拠は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.1。

### Integration Contracts

結合度の評価は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.2 が正本で、本書では再評価しない。

| 相手        | 方向               | 強度                            | 共有する知識                  | 契約の定義箇所 |
| :---------- | :----------------- | :------------------------------ | :---------------------------- | :------------- |
| `js/formatter.js`（遅延バンドル） | FILEIO → 整形 | Contract       | 単一関数（Markdown を受けて整形後を返す） | `ARC-FILEIO-003` |
| `file-menu.ts` ↔ `folder-browser.ts` ↔ `markdown/local-images.ts` | 相互 | **Functional / Intrusive（現状）** | 循環 `import`、フォルダ内の内部 Map への直接参照 | Issue `#490`（`ARC 4.4` の Risk 3） |
| `WORKSPACE` | FILEIO → WORKSPACE | Intrusive（`ui/state.ts` 経由） | `state` / `runtime`、トースト | Issue `#489`   |
| `url-loader.ts` ↔ `WORKSPACE` | 双方向 | Functional                | URL パラメータの解析とアドレスバー同期 | `ARC-FILEIO-006`、`ARC-WORKSPACE-003` |

### Change Vectors

次の変更は、FILEIO だけで済む。

- 読み込み元の追加（クラウド共有 URL など）、対応する文字コードの追加
- 整形規則・整形設定の変更、検索の対象・表示の変更

## 画面要素

| ID            | 要素                                                               | 内容                                                                                                                                                                                                                                                                            | 対応する要求    |
| :------------ | :----------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-------------- |
| DD-FILEIO-010 | 開くボタン（`#btn-file-menu`）                                     | ヘッダーのロゴの右に置く。表示は「開く」。押すとメニューを開閉する。開閉の状態を `aria-expanded` に反映する。もう一方のメニュー（DD-FILEIO-017）は閉じる（`closeHeaderMenus()`）                                                                                                | `FR-FILEIO-003` |
| DD-FILEIO-011 | 開くメニュー（`#file-menu`）                                       | 「ファイルを開く…」（`#menu-open-markdown`）、「フォルダを開く…」（`#menu-open-folder`）、前回のフォルダがあれば「前回のフォルダ「名前」を開く」（`#menu-open-recent-folder`。ないときは `hidden`）の下に区切り線と「同梱サンプル」見出しを置き、「`Visualモードサンプル (visual-sample.md)`」（`#menu-sample-visual`）、「`記法サンプル (notation_sample.md)`」（`#menu-sample-notation`）、「`記法サンプル追補版 (notation_sample_extra1.md)`」（`#menu-sample-notation-extra`）を並べる。外側のクリックまたは Esc キーで閉じる | `FR-FILEIO-003` |
| DD-FILEIO-012 | ファイル選択（`#file-input`）                                      | 非表示の `<input type="file">`。受け付ける拡張子は `.md` / `.markdown` / `.txt`                                                                                                                                                                                                 | `FR-FILEIO-003` |
| DD-FILEIO-013 | 初期案内（`EMPTY_GUIDE_HTML`）                                     | エディタが空（空白だけの場合を含む）のとき、プレビューに表示する。上部にブランド・フルバナーロゴ（`AST-012`）を配置し、高速モードではプレビューの本文に、Visualモードでは 1 枚のスラブに入れて表示する                                                                          | `FR-FILEIO-001`, `DTP-005` |
| DD-FILEIO-014 | Markdown の保存（`#btn-save-markdown`）                            | 保存メニュー（DD-FILEIO-017）の項目。表示は「Markdown を保存（ファイル名）」で、ファイル名（`#save-file-name`）は読み込んだときに `applyLoadedMarkdown()` が書き換える                                                                                                          | `FR-FILEIO-008` |
| DD-FILEIO-015 | 編集の状態（`#editor-lock`、`#btn-edit-lock`、`#btn-edit-unlock`） | エディタのヘッダーに、`閲覧` / `編集` の 2 つ並びの切り替え（`.pill-container` + `.pill-btn.editor-lock-btn`、`role="group"`）を置く。今の状態のボタンに `is-active` と `aria-pressed="true"` を付ける（`DTP-006`）。起動直後は隠し、ファイルを読み込んだ後は表示したままにする | `FR-FILEIO-007` |
| DD-FILEIO-016 | ドロップの受け付けの表示（`#drop-overlay`）                        | `<body>` の最後（トーストの前）に置く。画面全体に重ね、普段は `opacity: 0`・`visibility: hidden`・`pointer-events: none` で隠す。ドラッグ中だけ `.is-shown` を付けて表示し、`aria-hidden` を合わせて切り替える。見た目は `DTP-007`                                              |                 |
| DD-FILEIO-017 | 保存ボタンと保存メニュー（`#btn-save-menu`、`#save-menu`）         | 開くボタンの右に置く。表示は「保存」。押すとメニューを開閉し、もう一方のメニューは閉じる。項目は「Markdown を保存（ファイル名）」（DD-FILEIO-014）と「印刷 / PDF として保存…」（`#menu-print`、`DD-VISUAL-083`）。見た目は開くメニューと同じ（`.file-menu`）                    | `FR-FILEIO-008`, `FR-VISUAL-016`, `FR-FILEIO-002` |
| DD-FILEIO-018 | フォルダの一覧（`#folder-pane`、`#folder-list`）と帯（`#btn-folder-show`） | `#workspace-main` の先頭（エディタの左）に置く。見出しにフォルダの名前（`#folder-pane-name`）、「フォルダを閉じる」（`#btn-folder-close`）、「一覧を隠す」（`#btn-folder-hide`）を置く。隠したときは帯（`#btn-folder-show`）だけを出す。フォルダを開いていないときは、どちらも `hidden`。見た目は `DTP-008` | `FR-FILEIO-009` |
| DD-FILEIO-019 | フォルダの選択（`#folder-input`）                                  | 非表示の `<input type="file" webkitdirectory multiple>`。File System Access API が使えないときに使う（DD-FILEIO-041）                                                                                                                                                           | `FR-FILEIO-009` |

## 読み込み・保存・初期表示・読み取り専用

### DD-FILEIO-020 ファイルの読み込み

```mermaid
sequenceDiagram
  actor User as ユーザー
  participant Menu as 開くメニュー
  participant Input as file-input
  participant App as app.js
  User->>Menu: 「ファイルを開く…」を選ぶ
  Menu->>Input: click()
  User->>Input: ファイルを選ぶ
  Input->>App: change（選択を解除してから loadMarkdownFile）
  alt 最後に読み込んだ内容から編集している
    App->>User: 確認ダイアログ
    User-->>App: キャンセル
    App-->>User: 何もしない
  else 編集していない、または OK
    App->>App: バイト列を読み、文字コードを判定して文字列にし、改行を LF にそろえる（DD-FILEIO-060）
    App->>App: エディタに設定し、lastLoadedMarkdown を更新
    App->>App: renderApp()、プレビューを先頭へスクロール
    App-->>User: トースト「読み込みました」
  end
```

- **編集中の判定**: エディタの内容が `lastLoadedMarkdown`（最後に読み込んだ内容。起動直後は空文字列）と異なれば、編集中とみなす。起動直後の空の状態から入力した場合も編集中になる（`FR-FILEIO-003`）。
- **確認のタイミング**: ファイルを選んだ後に確認する。ファイル選択をキャンセルしたときに確認ダイアログを出さないため。
- **同じファイルの再選択**: `change` の処理の最初に `input.value` を空にする。空にしないと、同じファイルを続けて選んだときに `change` が発生しない。
- **文字コード**: `file.arrayBuffer()` でバイト列を読み、`decodeMarkdown()`（DD-FILEIO-060）で文字コードを判定してから開く（`FR-FILEIO-005`）。
- **読み込みの失敗**: `FileReader` の `error` で、エラーをコンソールに出力し、トーストで知らせる。エディタの内容は変えない。

### DD-FILEIO-021 同梱サンプルのワンクリック読み込み

- 開くメニューのサンプル項目（`[data-sample-file]`）が押されたら、メニューを閉じて `loadBundledSample(fileName)` を呼ぶ。
- DD-FILEIO-020 と同じく `confirmDiscardEdits(fileName)` で未保存の編集有無を確認する。
- `window.location.protocol !== 'file:'`（HTTP / HTTPS 配信時）は `fetch('./samples/' + fileName)` で取得する。`file://` 直開き時（または `fetch` 失敗時）は、CORS コンソールエラーを出さないよう `fetch` を呼ばずに `loadLibrary('samples')` で `./samples/samples-data.js`（`tools/build-samples-data.cjs` で生成）を遅延読み込みし、`window.LUCIVO_SAMPLES[fileName]` から本文を取得する。
- 取得後は `applyLoadedMarkdown(text, fileName)` で DD-FILEIO-020 と同一の状態更新（エディタ反映、`lastLoadedMarkdown` と `currentFileName` の更新、`setEditorReadOnly(true)`、`renderApp()`、先頭スクロール、トースト表示）を行う。

### DD-FILEIO-022 起動時の初期表示

- 起動時にエディタへ何も設定せず、`renderApp()` を呼ぶ。エディタが空のため、DD-FILEIO-013 の案内が表示される。
- サンプル文書は `app.js` に埋め込まない（`FR-FILEIO-001`）。サンプルは同梱の [notation_sample.md](../../../public/samples/notation_sample.md) を、利用者が DD-FILEIO-020 で開く。

### DD-FILEIO-023 保存

- `saveMarkdownFile()` は、エディタの内容を `text/markdown;charset=utf-8` の `Blob` にして、`downloadBlob()` でダウンロードする。BOM は付けない。
- ファイル名は `currentFileName`（最後に読み込んだファイルの名前。読み込んでいない場合は `untitled.md`）とする。
- 保存した後は `lastLoadedMarkdown` を保存した内容にする。別のファイルを読み込むときに、保存済みの内容について確認ダイアログを出さないため（`FR-FILEIO-003`）。
- 保存したことをトースト「「ファイル名」を保存しました」で知らせる。
- 読み取り専用の間も保存できる。

### DD-FILEIO-024 読み取り専用

- `setEditorReadOnly(isReadOnly)` は、エディタの `readOnly` 属性、DD-FILEIO-015 の切り替えの表示と選択状態、エディタの内容を変えるボタン（`#btn-test-err`）の `disabled` をまとめて切り替える。
- DD-FILEIO-020 で読み込みに成功したら、`setEditorReadOnly(true)` を呼ぶ。`編集` を押したら `setEditorReadOnly(false)` を呼び、エディタにフォーカスを移す。

### DD-FILEIO-025 読み取り専用に戻す

- `閲覧`（`#btn-edit-lock`）を押したら `setEditorReadOnly(true)` を呼ぶ。編集中の内容はそのまま残す（保存していない内容は、次のファイルの読み込み時に DD-FILEIO-020 の確認で守る）。
- `setEditorReadOnly` は、どちらの状態でも切り替えを表示する。切り替えを隠すのは、起動直後にファイルをまだ読み込んでいない間だけ（初期値の `hidden`）とする。
- **背景**: 以前は読み取り専用のときだけ「読み取り専用」の表示とアクセント色の「編集」ボタンを出し、編集を始めると隠していた。ボタンの色が選択中の印に見えて編集中に見えたうえ、読み取り専用に戻す手段がなかった（要求仕様書 `FR-FILEIO-007`）。
- 起動時は `setEditorReadOnly(false)` の状態とする（DD-FILEIO-022）。

## ドラッグ&ドロップでの読み込み

### DD-FILEIO-030 ドラッグ&ドロップでの読み込み（`FR-FILEIO-004`）

```mermaid
sequenceDiagram
  actor User as ユーザー
  participant Win as window
  participant Overlay as drop-overlay
  participant App as app.js
  participant FSA as File System Access API
  User->>Win: ファイルまたはフォルダをウィンドウの上へドラッグ（dragenter）
  Win->>Overlay: is-shown を付ける（入った回数 + 1）
  User->>Win: ウィンドウの外へ出る（dragleave）
  Win->>Overlay: 入った回数が 0 になったら is-shown を外す
  User->>Win: ファイルまたはフォルダを落とす（drop）
  Win->>Overlay: is-shown を外す（入った回数を 0 に戻す）
  alt フォルダがドロップされた場合（Chromium: getAsFileSystemHandle）
    Win->>FSA: getAsFileSystemHandle()
    FSA-->>App: ディレクトリハンドル
    App->>App: openFolderFromHandle()（DD-FILEIO-040 と同じ）
    App->>App: saveRecentFolderHandle()
  else フォルダがドロップされた場合（WebKit / Firefox: webkitGetAsEntry）
    Win->>App: webkitGetAsEntry()
    App->>App: scanEntryDirectory()（再帰的にファイルを収集）
    App->>App: setOpenedFolder(makeInputFolder(files))
  else 開ける拡張子のファイルがある
    Win->>App: loadMarkdownFile（開ける 1 つ目）
    App-->>User: DD-FILEIO-020 と同じ（確認ダイアログ、読み込み、読み取り専用）
  else 開けるものがない
    Win-->>User: トースト「開けるのは .md / .markdown / .txt のファイルまたはフォルダです」
  end
```

- **受け付ける場所**: `setupFileDrop()` で、`window` の `dragenter`・`dragover`・`dragleave`・`drop` を受け取る。どの要素の上に落としても開くよう、要素ごとには受け付けない。
- **ファイルやフォルダのドラッグだけ扱う**: `dataTransfer.types` に `Files` を含むときだけ処理する。エディタの中での文字のドラッグなど、ファイルでないドラッグは、ブラウザ標準の動作のままにする。
- **既定の動作を止める**: `dragover` と `drop` で `preventDefault()` を呼ぶ。`dragover` で止めないと `drop` が起きず、`drop` で止めないとブラウザがファイルやフォルダをそのまま開いて Lucivo の画面から移る。`dragover` では `dropEffect` を `copy` にする。
- **表示の出し入れ**: 子要素の間を動くと、新しい要素の `dragenter` の後に、前の要素の `dragleave` が起きる。`dragenter` で 1 増やし、`dragleave` で 1 減らして、0 になったとき（ウィンドウの外へ出たとき）だけ表示を消す。表示パネルの文言は「URL・ファイル・フォルダをドロップして開く」。
- **待つ前に取り出す**: ブラウザは、`drop` の処理の中で最初に `await` した後、`dataTransfer` の中身（`items`・`files`）を読めなくする（空になる）。そのため、処理の最初で、待つ前に、ファイルの一覧（`files`）、各項目の `webkitGetAsEntry()` の結果、`getAsFileSystemHandle()` の呼び出し（Promise）をすべて取り出し、その後でまとめて待つ。待った後に `dataTransfer` を読むと、ファイルを落としても一覧が空になり、開けない（0.6.0 の不具合。#69）。
- **フォルダの判定と優先**: `dataTransfer.items` を走査し、Chromium では `item.getAsFileSystemHandle()`（`handle.kind === 'directory'`）、WebKit / Firefox 等では `item.webkitGetAsEntry()`（`entry.isDirectory`）でフォルダを検出する。ファイルとフォルダが一緒に落とされたときは、フォルダを優先して開く（フォルダ内に関連ファイルが含まれている可能性が高いため）。
  - Chromium の場合はハンドルから直接 `openFolderFromHandle()` を実行し、前回のフォルダ（IndexedDB）にも記憶する。
  - WebKit / Firefox の場合は `scanEntryDirectory()` でディレクトリ内を再帰走査（`isSkippedFolderName` で隠しフォルダ等を除外）し、`makeInputFolder()` 経由で開く。
- **開けるファイル**: フォルダがない場合、ファイル名が `DROPPABLE_FILE_PATTERN`（`.md` / `.markdown` / `.txt`。大文字・小文字を区別しない）に合うもののうち、1 つ目を `loadMarkdownFile()` に渡す。ファイル選択（DD-FILEIO-012）の `accept` と同じ拡張子にする。拡張子で判定するのは、`.md` の MIME タイプ（`File.type`）が OS とブラウザによって空になるため。

## フォルダを開く

### DD-FILEIO-040 フォルダを開く（`FR-FILEIO-009`）

```mermaid
sequenceDiagram
  actor User as ユーザー
  participant Menu as 開くメニュー
  participant App as app.js
  participant FSA as File System Access API
  participant Input as folder-input
  User->>Menu: 「フォルダを開く…」
  Menu->>App: openFolder()
  alt showDirectoryPicker がある（Chrome / Edge）
    App->>FSA: showDirectoryPicker({ mode: 'read' })
    alt 選んだ
      FSA-->>App: フォルダのハンドル
      App->>App: scanDirectoryHandle()（Markdown を集める）
      App->>App: setOpenedFolder()、IndexedDB に覚える
    else 取り消した（AbortError）
      App-->>User: 何もしない
    else 使えない（SecurityError など）
      App->>Input: click()（以後は入力欄を使う）
    end
  else ない（Firefox / Safari など）
    App->>Input: click()
    User->>Input: フォルダを選ぶ
    Input->>App: change → makeInputFolder(files) → setOpenedFolder()
  end
  App-->>User: 一覧を表示、トースト「「名前」を開きました。Markdown n 件」
```

- **フォルダの形をそろえる**: どちらの方式も、`openedFolder = { name, files, truncated, getFile(path) }` にそろえる。`files` は Markdown ファイルだけの `{ path, name, dir }`（`path` はフォルダの中のパス。区切りは `/`）。`getFile(path)` は、画像を含むフォルダの中の任意のファイルを `File`（見つからなければ `null`）で返す。一覧（DD-FILEIO-044）、ファイルを開く処理（DD-FILEIO-045）、画像（DD-FILEIO-050）は、方式を区別しない。
- **新しいフォルダを開いたとき**: 読み込んだ画像の URL を捨て（DD-FILEIO-050）、`currentFolderPath` を `null` にする（前に開いていた文書は、新しいフォルダの文書ではない）。一覧は隠していても表示に戻す。

### DD-FILEIO-041 入力欄の方式（`FR-FILEIO-009`）

- `showDirectoryPicker` がないとき、または一度失敗して `preferFolderInput` が立っているときは、`#folder-input` を `click()` する。
- `showDirectoryPicker` が `AbortError` 以外で失敗したら（`file://` で拒まれたなど）、`preferFolderInput` を立て、その場で `#folder-input` も `click()` する。クリックの直後の扱いが切れていて、ブラウザが入力欄を開かないときは、利用者がもう一度「フォルダを開く…」を押せば開く。
- `makeInputFolder(fileList)` は、`webkitRelativePath` の先頭（選んだフォルダの名前）を除いたパスで、すべてのファイルを `Map` に入れる。隠しフォルダと `node_modules` の中のファイルは除く。
- `change` の処理の最初に `input.value` を空にする（同じフォルダを続けて選んでも `change` が起きるように。DD-FILEIO-020 と同じ）。

### DD-FILEIO-042 Markdown を集める（`FR-FILEIO-009`）

- `scanDirectoryHandle(root)` は、`entries()` で深さ優先にたどる。名前が `.` で始まるフォルダと `node_modules` は入らない（`isSkippedFolderName()`）。
- 拡張子は `DROPPABLE_FILE_PATTERN`（`.md` / `.markdown` / `.txt`）で判定する（DD-FILEIO-012、030 と同じ）。
- 上限: ファイルは `FOLDER_FILE_LIMIT`（2,000 件）、深さは `FOLDER_DEPTH_LIMIT`（12）。ファイルの上限に達したら打ち切り、`truncated` を立てる（トーストに「先頭の 2,000 件」と出す）。
- 並び順（`sortFolderFiles()`）: フォルダの直下（`dir === ''`）を先に、その後は `dir`、同じ `dir` の中は `name` の順。比べ方は `Intl.Collator('ja', { numeric: true, sensitivity: 'base' })`（数字は数の大きさの順、大文字・小文字を区別しない）。

### DD-FILEIO-043 前回のフォルダ（`FR-FILEIO-009`）

- File System Access API で開いたフォルダのハンドルを、IndexedDB（DB `lucivo`、ストア `handles`、キー `recentFolder`）に保存する。ハンドルは構造化複製で保存できる。
- 起動時（`setupFolder()`）に読み出し、あれば「前回のフォルダ「名前」を開く」（`#menu-open-recent-folder`）を表示する。押したら `queryPermission()`、許可がなければ `requestPermission()`（クリックの直後に求める必要がある）を呼び、`granted` なら DD-FILEIO-040 と同じく開く。
- IndexedDB が使えない・保存に失敗したときは、コンソールに警告を出すだけで、フォルダを開く動作は続ける。

### DD-FILEIO-044 一覧の表示と隠す（`FR-FILEIO-009`、`DTP-008`）

- `renderFolderList()` は、`openedFolder` がなければ一覧と帯を隠す。あれば、隠したかどうか（`isFolderPaneCollapsed()`）に応じて一覧か帯のどちらかを出し、一覧を作り直す。
- 一覧は、`dir` が変わるところに `.folder-list-dir`（`docs/sub/` のようにパスと `/`）を置き、ファイルごとに `.folder-list-item`（`data-path`、`title` にパス）を置く。ファイル名は `textContent` で入れる（ファイル名に HTML を書かれても解釈しない）。
- 開いているファイル（`currentFolderPath`）には `is-current` と `aria-current="page"` を付ける。`applyLoadedMarkdown()` のたびに描き直すため、フォルダの外のファイルを開いたら、印は消える。
- 隠したかどうかは `localStorage` の `lucivo.folderPaneCollapsed`（`'1'` / `'0'`）に覚える。`localStorage` を使えないときは、`#folder-pane` の `data-collapsed` で、その場だけ切り替える。
- 狭い画面（`max-width: 1023.98px`）では、CSS で一覧と帯を `position: absolute` にして重ね、ファイルを選んだら `setFolderPaneCollapsed(true)` で隠す。

### DD-FILEIO-045 一覧からファイルを開く（`FR-FILEIO-009`）

- `openFolderFile(path)` は、`getFile(path)` でファイルを探し、見つからなければ「「パス」はフォルダの中に見つかりません」と知らせる。見つかったら `confirmDiscardEdits(name)`（DD-FILEIO-020）で確かめてから、`file.arrayBuffer()` を `decodeMarkdown()`（DD-FILEIO-060）で文字列にし、`applyLoadedMarkdown(text, name, path, false, 文字コード)` を呼ぶ。開けたら `true` を返す。一覧に載らないファイル（件数の上限を超えたもの）も、フォルダの中にあれば開く（DD-FILEIO-051 のリンクから開くため）。
- `applyLoadedMarkdown()` の第 3 引数 `folderPath` を `currentFolderPath` に入れる。ファイル選択・ドロップ・同梱サンプルは `null`（相対パスの基準がない）。
- 読んでいる間に別のフォルダを開いた場合は、読んだ内容を使わない。

## 相対パスの画像と文書内リンク

### DD-FILEIO-050 相対パスの画像（`FR-FILEIO-010`）

- DOMPurify のフック（`DD-MARKDOWN-050`）で、`openedFolder` があり、`currentFolderPath` が `null` でなく、`src` が相対パス（`isRelativeSrc()`: URL の形式も `/` `#` で始まる形もない）のとき:
  - `resolveFolderPath(文書のフォルダ, src)` でフォルダの中のパスにする。`?` と `#` から後を除き、`\` を `/` にそろえ、`decodeURIComponent()` で `%20` や日本語を元に戻し、`.` と `..` を解く。フォルダの外へ出たら `null`。
  - 解けたら `data-folder-src` にパスを入れる。読み込み済み（`folderImageUrls` に blob URL がある）なら `src` をその URL にして残し、なければ `src` を消す（`index.html` のフォルダを基準に読みに行かせない）。
  - フォルダの外なら、`data-folder-src` に元の値、`data-folder-outside` を付けて `src` を消す。
- 描画の後（`renderApp()` の `wrapTables()` の直後）に `resolveFolderImages(container)` を呼び、`src` のない `img[data-folder-src]` を、`getFile()` → `URL.createObjectURL()` で表示する。見つからなければ「フォルダの中に見つかりません」、フォルダの外なら「開いたフォルダの外の画像は表示できません」の枠（`DD-MARKDOWN-051`）に置き換える。
- `folderImageUrls` は、パス → blob URL（読み込み中は `Promise`）。同じ画像を何度描き直しても読み直さない。フォルダを閉じる・別のフォルダを開くときに `URL.revokeObjectURL()` で捨てる。
- **背景（blob URL にする理由）**: File System Access API も入力欄も、ファイルの中身（`File`）は渡すが、`file://` のパスは渡さない。`URL.createObjectURL()` なら、`file://` のページでも画像として表示できる。DOMPurify は `blob:` の URL を許さないため、フックの中で `setAttribute()` して `forceKeepAttr` で残す（`DD-MARKDOWN-050` と同じ）。
- **背景（描画の後に読む理由）**: ファイルの読み込みは非同期で、DOMPurify のフックの中では待てない。描画の後に読み、読み込み済みの URL は次の描画からフックの中で使う。

### DD-FILEIO-051 文書の中の Markdown へのリンク（`FR-FILEIO-011`）

- `setupDocumentLinks()` で、`#preview-scroll` の `click` を受け取り、`a[href]` の `href` 属性（書いたままの値）を調べる。左クリックだけを扱う。
- `href` が相対パス（`isRelativeSrc()`）で、`#` と `?` から前が `DROPPABLE_FILE_PATTERN` に合うときは、`preventDefault()` でブラウザの移動を止める。
  - フォルダを開いていない（`openedFolder` がない、または `currentFolderPath` が `null`）→ トースト「Markdown へのリンクは、「開く」→「フォルダを開く…」で開いた文書で使えます」
  - `resolveFolderPath(文書のフォルダ, パス)`（DD-FILEIO-050）が `null`（フォルダの外）→ トースト「開いたフォルダの外のファイルは開けません」
  - それ以外 → `openFolderFile(path)`（DD-FILEIO-045）。今の文書と同じパスなら開き直さない。開けて、`#` 以降があれば DD-FILEIO-052 で見出しへ送る
- それ以外のリンク（`https://` など、Markdown 以外の相対パス）は、何もしない（ブラウザの動作のまま）。

### DD-FILEIO-052 見出しへのリンク（`FR-FILEIO-011`）

- `href` が `#` で始まるときは、`preventDefault()` して `scrollToHeadingAnchor()` を呼ぶ。見つからなければトースト「リンク先の見出しが見つかりません」。
- `scrollToHeadingAnchor(anchor)` は、`decodeURIComponent()` で戻したアンカーを `headingSlug()` にかけ、プレビューの `h1`〜`h6` の中から、文字を `headingSlug()` にかけたものが一致する最初の見出しを探す。Visualモードでは見出しを含むスラブ（`.exhibition-slab`）を、高速モードでは見出しを、`previewScrollTopOf()` と `scrollBehavior()`（J/K の章移動と同じ）で送る。
- `headingSlug(text)`: 前後の空白を除き、小文字にし、文字（`\p{L}`）・数字（`\p{N}`）・空白・`_`・`-` 以外を除き、空白を `-` にする（GitHub の見出しのアンカーと同じ形。同じ見出しが複数あるときの `-1` などの番号には対応しない）。

### DD-FILEIO-053 同梱サンプルの相対パス（`FR-FILEIO-011`）

- `loadBundledSample()` は `applyLoadedMarkdown(text, fileName, null, true)` で読み込み、`currentSampleFile` にファイル名を入れる。ファイル選択・ドロップ・フォルダの一覧から開いたときは `null` にする。
- 画像: DOMPurify のフック（`DD-MARKDOWN-050`）で、フォルダの文書（DD-FILEIO-050）でなく、`currentSampleFile` があり、`src` が相対パスのときは、`resolveFolderPath('', src)` で `samples` フォルダの中のパスにし、`samples/` を前に付けて（パスの区切りごとに `encodeURIComponent()`）`src` にする。`index.html` から見た相対パスのため、`file://` でもそのまま読める。`samples` の外を指すときは何もしない（読み込めない表示になる）。
- リンク: DD-FILEIO-051 の処理で、フォルダの文書でなく、`currentSampleFile` があるときは、`resolveFolderPath('', パス)` が `BUNDLED_SAMPLES`（`tools/build-samples-data.cjs` の `FILES` と同じ 3 件）にあれば `loadBundledSample()` で開き、`#` 以降があれば DD-FILEIO-052 で見出しへ送る。今の文書と同じなら開き直さない。なければ「「パス」は同梱サンプルにありません」と知らせる。
- `loadBundledSample()` は、開けたら `true`、取り消し・読み込みの失敗は `false` を返す（リンクから開いた後に見出しへ送るかを決めるため）。

## 文字コードと改行コード

### DD-FILEIO-060 文字コードの判定と改行コード（`FR-FILEIO-005`）

`ts/utils/text-decode.ts` の `decodeMarkdown(buffer)` が、`{ text, encoding, newline }` を返す。ファイル選択・ドロップ（`loadMarkdownFile()`）とフォルダ（`openFolderFile()`）の両方が使う。

1. **BOM**: `EF BB BF` → UTF-8（BOM）、`FF FE` → UTF-16LE、`FE FF` → UTF-16BE。BOM の後を `TextDecoder` で読む。
2. **UTF-8**: `new TextDecoder('utf-8', { fatal: true })` で読めれば UTF-8。ただし、ESC（`0x1B`）で始まる文字集合の切り替え（`ESC $ B` など）があれば ISO-2022-JP として読み直す（ISO-2022-JP は 7 ビットの文字だけで書くため、UTF-8 としても正しく読めてしまう）。
3. **Shift_JIS と EUC-JP**: UTF-8 として正しくなければ、`shift_jis`（WHATWG では CP932 を含む）と `euc-jp` の両方で読み、「置き換え文字（`U+FFFD`）の数 × 1000 + 半角カタカナの数」が小さいほうを選ぶ。取り違えると、読めない文字か、半角カタカナの並びが多く出るため。
4. **改行コード**: `normalizeText()` で、先頭の BOM の文字を除き、`\r\n` と `\r` を `\n` にする。元の改行コードは `detectNewline()` で `LF` / `CRLF` / `CR` / `mixed` / `none` として返す（今は表示に使わない）。

- 見えない文字・紛らわしい文字（`U+FEFF`、`U+FFFD`、半角カタカナの範囲、ESC）は、ソースに直接書かず `String.fromCharCode()` で作る（`npm run lint`）。

### DD-FILEIO-061 読み込みと保存の知らせ（`FR-FILEIO-005`）

- `applyLoadedMarkdown()` の第 5 引数 `encoding`（既定は `UTF-8`）を `currentFileEncoding` に入れる。改行コードは、ここでも `normalizeText()` で LF にそろえる（同梱サンプルを含め、エディタに入れる内容と `lastLoadedMarkdown` を一致させるため。DD-FILEIO-020 の編集中の判定）。
- 読み込みのトースト: UTF-8 系（`isUtf8Family()`: `UTF-8`・`UTF-8 (BOM)`）なら「「名前」を読み込みました」、それ以外は「「名前」を 文字コード として読み込みました（保存は UTF-8 になります）」。
- 保存のトースト: `currentFileEncoding` が UTF-8 系でなければ「「名前」を UTF-8 で保存しました（元は 文字コード）」。

## 公開 URL パラメータでの読み込み

### DD-FILEIO-070 公開 URL パラメータ・読み替え・ドロップ読み込み（`FR-FILEIO-013`）

- `ts/ui/url-loader.ts` が、`window.location.search` および `window.location.hash` から `url` パラメータを取り出す（`extractMarkdownUrlFromLocation()`）。指定がなければ一切通信せずに終了する（`NFR-008`）。
- `validatePublicMarkdownUrl()` で `http:` / `https:` スキームのみ許可し、不正なスキーム（`javascript:`, `file:` 等）や URL 解析失敗時は外部通信を行わずトーストで警告を出す。
- `rewriteGitHubBlobUrl()` は、`https://github.com/<owner>/<repo>/blob/<ref>/<path>`（および `/raw/`、`?raw=true` 付き）を `https://raw.githubusercontent.com/<owner>/<repo>/<ref>/<path>` に変換する。スラッシュを含むブランチ名は境目が不定のため対象外とし、取得失敗時に `raw` URL の利用をトーストで案内する。
- 取得時は 10 秒の `AbortController` 付き `fetch(url.href, { cache: 'no-store', credentials: 'omit' })` で `ArrayBuffer` を取得し、`decodeMarkdown()`（`DD-FILEIO-060`）で文字コード・改行を正規化して `applyLoadedMarkdown()` で読み取り専用・タイトル設定（`ファイル名 - Lucivo`、`FR-WORKSPACE-006`）として開く。読み込み前に `DD-FILEIO-083` の整形を通す。なお、Lucivo はサーバーを持たないブラウザ完結アプリであり、`http:` / `https:` スキーム検証・`credentials: 'omit'`（認証情報の送信抑止）・ブラウザの CORS 制約・DOMPurify サニタイズの多層防御が働くためサーバーサイド SSRF には該当しない。またローカル開発・E2E 検証時の `http://127.0.0.1` 読み込みを妨げないためプライベート IP ブロックは行わない。
- 読み込み成功時は `runtime.currentRemoteUrl` に元の公開 URL（`blob` 読み替え前の URL）を、`runtime.currentRemoteFetchUrl` に取得元 URL（`raw.githubusercontent.com` 等）を保持し、`syncBrowserUrl()` でアドレスバーの `?url=` に反映する。単一の公開 URL 文書内の相対パス画像は `local-images.ts` の DOMPurify フックで `new URL(src, runtime.currentRemoteFetchUrl)` により解決し、相対パスの Markdown リンクは `folder-browser.ts` で `new URL(href, runtime.currentRemoteUrl)` により次の公開 URL として開く。ローカルファイル・フォルダ・同梱サンプルを開いたときは両者を `null` とし、`?url=` を外す。HTTP エラーや CORS・通信エラー時は失敗トーストを出し、アドレスバーは書き換えない。
- GitHub の `tree` URL（`https://github.com/<owner>/<repo>/tree/<ref>/<path>`）が指定された場合は、`parseGitHubTreeUrl()` で解析したうえで、`/tree/` 以降が 2 区切り以上ある場合は `resolveGitHubTreeSpec()` が `https://api.github.com/repos/<owner>/<repo>/git/matching-refs/heads/<先頭区切り>?per_page=100&page=<p>`（最大 5 ページ＝500 ブランチ上限）を取得し、`matchLongestBranchRef()` で `/` 境目の最長一致ブランチ名を `ref`、残りを `basePath` として解決する（#370）。一致するブランチがない場合（タグ・コミット SHA 等）や 403/429 以外の取得失敗時は `parseGitHubTreeUrl()` の既定解釈へフォールバックする。その後 `https://api.github.com/repos/<owner>/<repo>/git/trees/<ref>?recursive=1` から対象パス配下の Markdown 一覧を取得して `makeRemoteFolder()` で仮想フォルダとして `setOpenedFolder()` に渡す。初期表示として直下の `README.md`（大文字小文字無視、なければ先頭ファイル）を `openFolderFile()` で開き、ファイルと画像の取得は `raw.githubusercontent.com` 経由で行う（アドレスバーは `?url=<tree URL>` を維持）。API レート制限（403 / 429）や通信失敗時はトーストで知らせる。
- ドラッグ&ドロップ（`src/ts/ui/file-menu.ts` の `setupFileDrop()`・`handleDroppedDataTransfer()`）は、`dragenter` / `dragover` で `Files` に加えて `text/uri-list` を受け付け（エディタ内の文字列選択ドラッグを妨げないため `text/plain` のみではオーバーレイを出さない）、`drop` 時に `await` の前に同期で `dt.getData('text/uri-list')` と `dt.getData('text/plain')` を抽出しておく（`DD-FILEIO-030`）。ファイル・フォルダが含まれない場合のみ抽出した URL を `loadMarkdownFromPublicUrl()` へ渡す。
- 起動画面（`src/ts/ui/state.ts` の `getEmptyGuideHtml()`）に公開 URL 貼り付けフォーム（`[data-empty-url-form]` / `[data-empty-url-input]`、`id` 重複を避けるため `data-*` 属性と `aria-label` を使用）を配置し、`src/ts/ui/file-menu.ts` の `submit` 委譲ハンドラから `loadMarkdownFromPublicUrl()` を呼び出す（#373）。狭い画面（`@container (max-width: 28rem)`）では縦積み・16px 入力欄としてモバイルブラウザの自動ズームと横はみ出しを防ぐ。送信操作が行われるまで外部通信は一切行わない（`NFR-008`）。
- 履歴（#505）: `loadMarkdownFromPublicUrl(rawUrl, { pushHistory })`（`folder-browser.ts`）は、`pushHistory` が真で、かつ開く URL が `runtime.currentRemoteUrl` と違うときだけ、`applyLoadedMarkdown(..., { pushHistory: true })`（GitHub のフォルダは `setOpenedFolder(folder, true)`）で `syncUrlFromState(true)` を呼び、`pushState` で履歴に積む。呼び出し側は、利用者の操作（起動画面のフォーム、URL のドロップ、文書内のリンク）で `pushHistory: true` を渡す。起動時の `loadMarkdownFromUrlParam()` と、`popstate`（`app.ts`）による読み込みは渡さない（履歴を増やさない）。「戻る」「進む」は、`popstate` が `?url=` から文書を読み直す（起動画面へ戻るときは `resetToEmptyGuide()`）。公開 URL の文書は読み取り専用のため、編集中の内容の破棄確認は要らない

## 読み込み時の Markdown の整形

### DD-FILEIO-080 整形の部品と入口（`FR-FILEIO-006`）

- 整形の部品は `src/ts/formatter/` に置き、`tools/build-app.cjs` が `public/js/formatter.js` として別にビルドする（`LAZY_ENTRIES`）。アプリは `loadLibrary('formatter')` で読み込み、`window.LucivoFormatter.format(markdown)` だけを呼ぶ。起動時には読み込まない（`NFR-006`）。
- `format()` は、`{ text, changed, fixes, tables }`（整えた文書、変わったか、直した箇所の数、そろえた表の数）を返す。中では、markdownlint の自動修正（`DD-FILEIO-081`）→ 行末の空白（`DD-FILEIO-081`）→ 表の列のそろえ（`DD-FILEIO-082`）の順に通す。エンジンを差し替えるときは、`format()` の中身だけを変える。
- markdownlint（0.42.0、MIT）と、それが使う micromark などのパッケージを `formatter.js` に同梱する。`tools/build-vendor.cjs` が esbuild の metafile から同梱したパッケージを集め、`public/THIRD_PARTY_LICENSES.txt` にライセンスを載せる（手で一覧を持つと版の更新でずれるため）。
- 同梱するパッケージ（文字幅の判定など）は、ゼロ幅接合子などの見えない文字をそのまま含む。`formatter.js` は `charset: 'ascii'` でビルドし、ASCII 以外をエスケープで書き出す（`npm run lint` の見えない文字の検査に合わせる）。

### DD-FILEIO-081 記法の修正と行末の空白（`FR-FILEIO-006`）

- markdownlint の規則のうち、表示を変えず、作者の書き方を不要に変えないものだけを使う（`markdownlint-engine.ts` の `FIX_RULES`。`default: false` とし、使う規則だけを挙げる）: MD018・MD019（見出しの空白）、MD022（見出しの前後の空行）、MD031（コードブロックの前後の空行）、MD032（リストの前後の空行）、MD058（表の前後の空行）、MD004（箇条書きの記号を、文書の最初の記号にそろえる）、MD047（最後の改行）。
- 1 回の修正で、新しく見出しやリストになった行への指摘が次の回に出ることがある（`#見出し` → `# 見出し` にすると、その後の空行の指摘が出る）。指摘がなくなるまで、最大 4 回繰り返す。何度整えても同じ結果になる（TC-FILEIO-034）。
- 行末の空白は、MD009 を使わず `whitespace.ts` で扱う。MD009 は 3 つ以上の空白をすべて消し、改行（ハードブレーク）がなくなって表示が変わるため。段落の中で次の行が続く行の 2 つ以上の空白は 2 つにそろえ、それ以外（空行の前、文書の最後、見出し）の空白は消す。コードブロックの中は触らない。

### DD-FILEIO-082 表の列のそろえ（`FR-FILEIO-006`）

- `table-align.ts` が、パイプで書いた表（GFM）の列の幅をそろえる。全角の文字は幅 2 として数える（`displayWidth()`）。右揃え（`--:`）の列は左を、それ以外は右を空白で埋める。区切りの行の揃えの指定（`:`）は保つ。
- セルの区切りは GFM と同じく、`\|` 以外の `|` とする（バッククォートで囲んだコードの中の `|` も区切りになる）。表示と同じ解釈でそろえるため。
- 次の表はそろえない: コードブロックとフロントマターの中、行頭が字下げ・引用（`>`）の表（入れ子の中では列の位置の意味が変わる）、見出しの行と区切りの行で列の数が違う表（GFM の表として成り立たない）。

### DD-FILEIO-083 整形する場面（`FR-FILEIO-006`）

- `prepareLoadedText()` が、改行コードをそろえた後に整える。`loadMarkdownFile()`（「ファイルを開く…」とドラッグ&ドロップ）、`openFolderFile()`（フォルダの一覧と文書の中のリンク）、`loadMarkdownFromUrlParam()`（URL パラメータ）から呼ぶ。`applyLoadedMarkdown()` には整えた文書を渡すので、`lastLoadedMarkdown` も整えた文書になり、編集していない状態として扱う。
- 同梱サンプル（`loadBundledSample()`）は整えない。記法の見本として手で書いてあり、書き方そのもの（表をパイプなしで書く例など）を見せるため。
- 整形の部品を読み込めないとき・整形が失敗したときは、元の文書のまま開く（読み込みは止めない）。
- `openFolderFile()` では、整えている間に別のフォルダを開いたときは、古いフォルダのファイルを表示しない。

### DD-FILEIO-084 整形の設定（`FR-FILEIO-006`）

- 設定の画面（`#settings-modal`）に「Markdown の整形」の欄を置く。`#setting-format-on-load`（読み込み時に整える）は、`localStorage` の `lucivo.formatOnLoad`（`'1'` / `'0'`）に覚える。既定は整える。`localStorage` が使えないとき（プライベートの窓など）は、その窓の間だけ覚える。
- `#btn-format-now`（今の文書を整える）は、設定の画面を閉じてから、エディタの文書を整える。`lastLoadedMarkdown` は変えないので、保存していない編集として扱う（別の文書を開くときに確認が出る）。閲覧（読み取り専用）のときも整える（ボタンを押す操作が、整える意思を示すため）。
- `tailwind.css` は事前生成のため、欄の見た目は `src/css/components.css` の専用のクラス（`.settings-toggle`、`.settings-action-btn`）で組む。

## ローカルファイルの外部更新検知

### DD-FILEIO-090 ローカルファイルの外部更新検知と自動反映（`FR-FILEIO-014`）

- `ts/ui/file-watch.ts` が現在開いているローカルファイルのハンドル（`WatchTarget`）をメモリ上に保持し、`window` の `focus`・`document` の `visibilitychange`・2 秒間隔タイマーで `getFile()` を呼び出し、`lastModified` と `size` の変化を比較する。
- 単一ファイルは `file-menu.ts` の「ファイルを開く…」で `window.showOpenFilePicker()` を優先使用し（失敗・非対応時は `runtime.preferFileInput = true` にして `<input type="file">` へフォールバック）、ドロップ時は `handleDroppedDataTransfer()` で取得済みの `FileSystemFileHandle` を `loadMarkdownFile()` へ渡す。フォルダ内ファイルは `makeHandleFolder()` に `hasLiveHandle: true` を付け、`openFolderFile()` で `watchFile()` を登録する。
- 変化検知時、エディタが未編集（`editor.value === runtime.lastLoadedMarkdown`）なら `preview-scroll.scrollTop` を退避して `decodeMarkdown()` → `prepareLoadedText()` → `applyLoadedMarkdown()`（スクロール維持・サイレント）で自動反映し、トーストで通知する。編集中のときは上書きせず、`#external-update-banner`（`#pane-preview` 上部）に「読み込み直す」ボタンを表示してトーストで通知する。
- タブ非表示中および発表中（`is-stage-show` / `is-museum-walk` 等）は監視をスキップする。設定モーダル（`#settings-modal`）の `#setting-auto-reload` は `localStorage` の `lucivo.autoReloadOnChange`（既定 `'1'`）に保存する。

## フォルダ内文書の横断全文検索

### DD-FILEIO-100 フォルダ内文書の横断全文検索と移動・強調（`FR-FILEIO-012`, `#331`）

- `src/ts/ui/folder-search.ts` に、行・見出し索引の作成（`indexMarkdownLines()`）、単一ファイルの検索（`searchInIndexedFile()`）、フォルダ全体の非同期横断検索（`runFolderSearch()` / `scheduleFolderSearch()`）、およびプレビュー・エディタへの移動と強調（`focusSearchMatchInCurrentDoc()` / `clearPreviewSearchHighlights()`）を置く。
- **遅延索引キャッシュ**: フォルダを開いた時点では全ファイルを読み込まず、最初に検索語が入力されたときに `folder.getFile(path)` → `decodeMarkdown()` でテキストを読み、行配列とフェンス外の見出し一覧（`{ line, text }`）を `fileLinesCache`（キー: `path`、署名: `${lastModified}:${size}`）にキャッシュする。現在開いている文書（`path === runtime.currentFolderPath`）はエディタの最新テキストから索引を作る。25 ファイルごとに `setTimeout(0)` でメインスレッドに制御を返し、検索世代（`searchGeneration`）が変わったら古い検索を中断する。GitHub `tree` リモートフォルダでは大量の通信を防ぐため先頭 `REMOTE_SEARCH_FILE_LIMIT`（60 件）を検索対象とする。
- **該当箇所への移動と強調**: 結果をクリックすると `openFolderSearchResult()` が必要なら `openFolderFile(match.path)` で文書を開いたうえで `focusSearchMatchInCurrentDoc()` を呼ぶ。エディタ側は `lineStartOffset()` と `measureEditorLineTop()` で該当行の一致語句を選択・スクロールする。プレビュー側は `[data-src-line]` から `match.line` 以前の直近見出し（Visualモードではその見出しを含む `.exhibition-slab`）を特定し、`TreeWalker` でテキストノードの一致箇所を `<mark class="lucivo-search-hit">` に包んで `previewScrollTopOf()` でスクロールする。

## 実装上の注意

コードからは読み取りにくい点と、過去にはまった点。変えるときに確かめる。

- **フォルダの形**: フォルダは、File System Access API と `<input webkitdirectory>` のどちらで開いても、`openedFolder = { name, files, truncated, getFile(path) }` にそろえる（`DD-FILEIO-040`）。一覧・画像・ファイルを開く処理は、この形だけを使い、方式を区別しない。方式を足すときも、この形を作る関数を足す。
- **相対パスの画像の 2 段階**: DOMPurify のフックは同期で、ファイルを待てない。フックでは `data-folder-src` を付けて `src` を消し、描画の後の `resolveFolderImages()` で blob URL を入れる。読み込み済みの URL は次の描画からフックの中で使う（`DD-FILEIO-050`）。フォルダを替えるときは `clearFolderImageUrls()` で URL を捨てる。
- **ヘッダーのメニュー**: 開く・保存のメニューは `HEADER_MENUS` の組で開閉する。メニューを足すときは、この組に足すと、外側のクリックと Esc キーで閉じる処理と、片方を開くともう片方を閉じる処理が効く。`closeFileMenu` は、テストからも呼ぶ `closeHeaderMenus` の別名。
- **開く・保存のメニューの項目**: 項目の並び（開く: 「ファイルを開く…」「フォルダを開く…」、同梱サンプル 3 件。保存: 「Markdown を保存（ファイル名）」「印刷 / PDF として保存…」）は `TC-FILEIO-011`・`TC-FILEIO-019` が文字で照合している。項目を増やすときはテストも直す。「前回のフォルダ「名前」を開く」（`#menu-open-recent-folder`）は、覚えたフォルダがあるときだけ `hidden` を外すため、テストは表示中の項目だけを数える。
- **生成物を直接直さない**: `public/js/formatter.js` は `npm run build:prod` で作る。生成物はコミットしない（`doc/2.ARCHITECTURE.md` 6.1）ので、ソースを直したらビルドし直して確かめる。
- **見えない文字**: 同梱する markdownlint の部品は、ゼロ幅接合子などの見えない文字を含む。`charset: 'ascii'` でビルドしているので、出力ではエスケープになる。設定を外すと `npm run lint` が失敗する。
- **規則を足すとき**: 表示を変えないか、作者の書き方を不要に変えないかを確かめる。規則を足したら、`tests/fixtures/format/messy.md` に乱れの例を、`messy.expected.md` に整えた結果を足し、TC-FILEIO-033・037 を合格させる。
- **ライセンス**: markdownlint の版を変えたら `npm run build:vendor` を実行し、`public/THIRD_PARTY_LICENSES.txt` を作り直す（同梱したパッケージを esbuild の metafile から集める）。
- **テストへの影響**: 「ファイルを開く…」で開いた文書は整える。元のファイルとエディタの内容を照らし合わせるテストは、整形を止めるか、整えた文書と照らし合わせる（TC-FILEIO-030・035）。
