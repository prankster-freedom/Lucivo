---
title: Lucivo テスト仕様 - WORKSPACE（画面骨格・操作・計測）
description: WORKSPACE ドメイン（ビューモード、Split、編集追従、テーマ・トーン、狭幅 UI、URL 同期、更新確認、キーマップ、計測）のテスト仕様。
tags: ["Lucivo", "テスト仕様", "WORKSPACE"]
---

# テスト仕様: 画面骨格・操作・計測（`WORKSPACE`）

要求: [workspace.md](../1.SRS/features/workspace.md)（`FR-WORKSPACE-001`〜`010`）／詳細設計: [workspace.md](../3.sw_design_notes/features/workspace.md)（`DD-WORKSPACE-*`）／自動テスト: [tests/e2e/workspace.cjs](../../tests/e2e/workspace.cjs)・[tests/analytics.test.cjs](../../tests/analytics.test.cjs)・[tests/editor-features.test.cjs](../../tests/editor-features.test.cjs)・[tests/themes-and-cache.test.cjs](../../tests/themes-and-cache.test.cjs)（横断収録: `TC-WORKSPACE-010`〜`012` → [mermaid/rendering.cjs](../../tests/e2e/mermaid/rendering.cjs)、`025`/`032`/`033` → [file-io/loading-and-save.cjs](../../tests/e2e/file-io/loading-and-save.cjs)、`030`/`031` → [file-io/url-and-formatter.cjs](../../tests/e2e/file-io/url-and-formatter.cjs)、`035` → [stage/show-and-pointer.cjs](../../tests/e2e/stage/show-and-pointer.cjs)、`036` → [visual/cover-and-tables.cjs](../../tests/e2e/visual/cover-and-tables.cjs)）

## テスト戦略・レベル配分

変更時の影響分析は [doc/2.ARCHITECTURE.md](../2.ARCHITECTURE.md#35-テスト構成とプロダクトテスト依存責務マップl0l3) の 3.5 節（依存・責務マップ）を 1 次起点とし、ワークスペース骨格・テーマ/トーン・キーマップ・エディタ機能・計測の検証観点を最小有効レベル（L0〜L4）へ割り当てる。

| レベル | 担当する検証観点 | このレベルを選んだ根拠 | 主なテストファイル |
| :----- | :--------------- | :--------------------- | :----------------- |
| `Static` | カラートーン ID 重複・廃止再利用の静的検査（`check-tones.cjs`）、HTML ひな形 GTM スニペット検査、ESLint・型検査・文書整合 | 配色定義や計測スニペットの不整合をビルド・ブラウザ起動前に決定論的に検出できるため | `tools/check-tones.cjs`, `tools/check-*.cjs`, `tests/analytics.test.cjs` |
| `Unit` | 計測チャネル判定・送信抑止、エディタ軽量構文強調・250 行ウィンドウ分割・色ピッカー編集計算、色変換・WCAG コントラスト・16 スタイル／トーン定義・`LruCache`・キーマップ定義と IME/Escape スタック | 純粋ロジック・大容量入力性能・境界値分岐を Node 上で最速・低ノイズに網羅できるため | `tests/analytics.test.cjs`, `tests/editor-features.test.cjs`, `tests/themes-and-cache.test.cjs` |
| `Integration` | `ui/state.ts`・`view-controls.ts`・`keymap.ts`・`analytics.ts` 間の契約は L1 単体テスト群（モック環境注入）と L3 主要導線で検証 | 本ドメインは `app.js` 内の UI 状態結線が主であり、独立バンドル契約よりも純粋ロジック（L1）と実ブラウザ導線（L3）の役割分担が効率的なため | `tests/themes-and-cache.test.cjs`, `tests/analytics.test.cjs` |
| `E2E` | モード切替・Split リサイズ・双方向編集追従・狭幅ヘッダー（360〜1280px）・スタイルバー・既定外観・URL 同期・更新確認・About モーダル・エディタ色ピッカー画面操作・GTM 通信抑止 | 実 DOM レイアウト、レスポンシブ CSS、`localStorage`／`history.replaceState`、スクロール追従、実イベント伝播に限定するため | `tests/e2e/workspace.cjs`, `tests/e2e/mermaid/rendering.cjs`, `tests/e2e/file-io/*.cjs`, `tests/e2e/stage/show-and-pointer.cjs`, `tests/e2e/visual/cover-and-tables.cjs` |
| `Manual` | 本ドメイン単独の常設目視 TC はなし（UI 刷新時の操作感・フォーカス見た目確認のみ必要時実施） | `:focus-visible`・コントラスト・狭幅はみ出しまで L1/L3 で数値検証できているため | — |

## 実行するコマンド

下位レベルから順にゲート実行する。

| レベル | 目的 | コマンド |
| :----- | :--- | :------- |
| `Static` | 静的検証・トーン整合・Lint・型検査・L0 検査 | `npm run test:static`（エイリアス: `npm run lint`） |
| `Unit` | `WORKSPACE` ドメイン単体テスト（L1） | `node tests/run-unit.cjs --stage=L1 --domain=WORKSPACE`（一括: `npm run test:unit`） |
| `E2E` | `WORKSPACE` 主要スイートの部分実行 | `node tests/e2e.cjs testEditFollow testStyleBar testStyleDefaultAppearance testResponsiveAndWebUi testInteractionDetails testWebAnalytics testEditorHighlightAndColorPicker`（ドメイン指定: `node tests/e2e.cjs --domain=WORKSPACE`） |
| `E2E` | 横断収録 TC を含む部分実行（例） | `node tests/e2e.cjs TC-WORKSPACE-030 TC-WORKSPACE-035` |
| `Manual` | 目視ゲラ取得（必要時） | `E2E_CAPTURE_SHOTS=1 node tests/e2e.cjs testStyleBar testResponsiveAndWebUi` |

## 1. ビューモード・レイアウト・編集位置追従

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-WORKSPACE-010` | `E2E` | Visualモードへの初回の切り替え | 読み込み後、初めて Visual モードを選ぶ | 手動で切り替え直さなくても、すべての図が表示される（「描画中」のカードが残らない）。Visual モードボタンがアクティブ、高速モードボタンが非アクティブになる。非表示側のプレビューは空 | 自動 | FR-MERMAID-002, DD-WORKSPACE-010〜012 |
| `TC-WORKSPACE-011` | `E2E` | 描画中のモード切替 | 描画が終わる前に、高速モード ↔ Visualモードとスタイルを続けて切り替える（スタイルは、高速モードでスタイルバーが隠れるため、キーボードの `3`・`4` で選ぶ） | 最後に選んだモード・スタイルで、すべての図が表示される。描画中のカードが残らず、別のモードの図が混ざらない | 自動 | FR-MERMAID-002, FR-STAGE-008, DD-WORKSPACE-011 |
| `TC-WORKSPACE-012` | `E2E` | カードのボタンの操作対象 | Visualモードで 1 つ目の図の `Expand` を押し、拡大モーダルを閉じる | 拡大モーダルに Visualモードの図が表示される。閉じた後、拡大モーダルに図が残らない | 自動 | FR-MERMAID-004, DD-WORKSPACE-012, DD-MERMAID-011 |
| `TC-WORKSPACE-013` | `E2E` | Split 表示の編集位置への追従（高速モード） | 動きを減らす設定（`prefers-reduced-motion: reduce`）で開く。プレビューの見出しの `data-src-line` と元の行を照合する。エディタのカーソルを 12 章の見出しへ置く。プレビューを先頭へ戻してから同じ 12 章の別の行へ置く。3 章、フロントマター（先頭）へ置く。`Canvas` 表示でプレビューを先頭へ戻してから 20 章へ置く | すべての見出しの `data-src-line` が、`#` で始まる元の行を指し、文字が一致する。12 章・3 章の見出しが表示枠の上端から 16px の位置に来る。同じ章の中の移動ではプレビューが動かない（先頭のまま）。フロントマターでは先頭へ戻る。`Canvas` 表示では動かない | 自動 | FR-WORKSPACE-003, DD-WORKSPACE-060〜062 |
| `TC-WORKSPACE-014` | `E2E` | Split 表示の編集位置への追従（Visualモード・コードブロック） | Visualモード（Shapes）で `visual-sample.md` を表示し、カーソルを 13.2 節へ置く。プレビューを先頭へ戻してから同じ 13 章の 13.3 節へ置く。14 章へ置く。高速モードで `notation_sample_extra1.md` を表示し、コードブロックの中の `# チルダによるコードブロック` の行へ置く | 13.2 節では 13 章のスラブの上端が表示枠の上端から 16px の位置に来る。同じ章の 13.3 節ではプレビューが動かない。14 章ではそのスラブへ送られる。コードブロックの中の行では、その前の本物の見出し（6 章）へ送られる | 自動 | FR-WORKSPACE-003, DD-WORKSPACE-060〜062 |
| `TC-WORKSPACE-015` | `E2E` | Split 表示の逆向き追従（プレビュー → エディタ、#239） | 高速モード（Split）で `notation_sample.md` の 12 章の本文をクリックする。Visualモード（Split）で `visual-sample.md` の 14 章スラブ内をクリックする。ボタン要素のクリックや `Canvas` 表示でのクリックも試す | 高速モードではエディタのカーソルが 12 章の見出し行頭に移動してスクロールし、プレビューが呼び返されない。Visualモードでは 14 章の見出し行頭へ移動する。ボタンクリックや `Canvas` 表示ではエディタのカーソルが動かない | 自動 | FR-WORKSPACE-003, DD-WORKSPACE-063 |
| `TC-WORKSPACE-016` | `E2E` | Split 表示の境目ドラッグと比率保存（`#82`） | Split 表示で `#split-resizer` をドラッグし、エディタ幅の変化、20%〜80% クランプ、`localStorage` への保存とリロード後の復元、`Canvas` 切替時のリサイザー非表示を確かめる | ドラッグで比率が変わり、上限 80% でクランプされ、リロード後も保存比率で復元される | 自動 | FR-WORKSPACE-002 |

## 2. スタイルバー・トーン・狭幅 UI・タイトル

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-WORKSPACE-020` | `E2E` | スタイルバーの表示（`#406`） | 高速モードで開く → 「Visualモード」を押す → スタイル「2段カード」を押す → 「高速モード」を押す → 「高速モード」ボタンにフォーカスを置いてキーボードの `3` を押す → 画面幅を 360px・412px・768px に変え、狭い画面用のスタイルプルダウンの開閉・Escape 復帰・スタイル切替を確かめる | 高速モードではスタイルバーが表示されず（`display: none`）、ワークスペースがその分上に詰まる。Visualモードでは表示される。Visualモードでスタイルを押してもモードは Visualモードのまま、スタイルが変わる。高速モードに戻すと再び隠れ、ワークスペースの位置が元に戻る。`3` で Visualモードに切り替わり、5色サークルが適用され、スタイルバーが現れる。1024px 未満（360px・412px・768px）では横スクロールが出ず、スタイルがプルダウン、トーンが色見本のみ、誌面がアイコンになる | 自動 | FR-MERMAID-002, FR-STAGE-008, DTP-006, DD-WORKSPACE-070 |
| `TC-WORKSPACE-021` | `E2E` | トーン刷新とその他メニュー化（#221, #369） | Visualモードで `#style-bar` 内の `#btn-tone-menu` を開き、「抹茶と和三盆」（`matcha-wagashi`）を選択する。その後 `#btn-open-settings`（その他）を開き、設定モーダルの構成を確認する | `#btn-tone-menu` に現在のトーン名と 4 色スウォッチが表示され、メニュー内に「スタイル準拠」＋ 20 種のトーン（計 21 件）がスクロール可能に並ぶ。「抹茶と和三盆」を選ぶと `.exhibition-wrap` の `--vs-c1` が `#7d9763`（#367 見直し後の値）に変わり、`#active-tone-name` が「抹茶と和三盆」になる。「その他」ボタンに旧パレット名がなく、`#settings-modal` に旧 Color Palette 選択がなく `Markdown の整形` が残る | 自動 | FR-MERMAID-002, DTP-003, DTP-006 |
| `TC-WORKSPACE-022` | `E2E` | 狭い画面・中間幅でのヘッダー・初期表示・メニュー操作（`#88`, `#407`, `#408`） | 幅 360px（日本語・英語）、375px、390px、768px、1024px（日本語・英語）、1100px、1280px（日本語・英語）で `dist/index.html` を開き、横スクロールの有無、初期表示（`Canvas`）、マークロゴ・フルロゴ表示、統合メニュー（ファイル・表示・発表・その他）、中間幅での右側ユーティリティの「その他」退避、`Code` 表示時のテストボタン非表示を確かめる | すべての幅で `scrollWidth <= innerWidth` かつヘルプボタンが右端からはみ出さない。1024px 未満は初期表示が `Canvas` で統合メニューとマークロゴになり、テスト用ボタンが非表示。1024px〜1279px は左側・中央のデスクトップ操作を維持しつつ右側ユーティリティが「その他」メニューへ退避され、1280px 以上は全ボタンが並ぶ | 自動 | FR-WORKSPACE-005 |
| `TC-WORKSPACE-023` | `E2E` | スマホ幅の Visualモード（#152） | Web 版で `visual-sample.md` を読み込み、幅 390px・Canvas・Visualモード（縦スクロール `scroll`）にして、章の見出し・図の操作バー・右下の表示を調べる | STAGE バッジが見出しの文字より上の行にあり、見出しの文字がスラブの左端近く（40px 未満）から始まる。図のカードの操作ボタンがカードの右端を超えない。右下のステータス表示の幅が 40px 以下。ページが横にはみ出さない | 自動 | `FR-WORKSPACE-005`, `DTP-VTPL-130` |
| `TC-WORKSPACE-024` | `E2E` | 操作系のディテール（`#200`） | 記法サンプルを開き、読み込んだスタイルシートの `:focus-visible` の規則を調べる。ファイルメニューを開く。キーボードの操作の後にメニューの項目へ移る。動きを減らす設定でメニューを開く。2 つ並びの切り替えを押したままにする。高速モード Light と Visualモード（パステル図形 Dark）で、段落の `::selection` とスクロールバーを調べる | `outline: none` だけで輪郭を消す `:focus-visible` の規則がない（Split の境目を除く）。メニューは不透明度と拡大の遷移で開き、起点は左のメニューが左上、右寄せのメニューが右上。項目の輪郭は `--accent` の 2px の実線で内側（`-2px`）。動きを減らす設定では遷移しない。押している間 `scale` が `0.97`。選択の地はブラウザ既定の青ではなく、高速モードと Visualモードで異なる。スクロールバーのつまみは Light `#8391A6`・Dark `#64748B`、幅は `thin`。コンソールのエラーがない | 自動 | `DTP-006` |
| `TC-WORKSPACE-025` | `E2E` | ウィンドウのタイトル（`FR-WORKSPACE-006`） | 起動直後のタイトルを調べる → ファイル選択で `notation_sample.md` を読み込む → メニューから「Visualモードサンプル」を読み込む | 起動直後は製品名のタイトル。読み込んだ後は `notation_sample.md - Lucivo`、続けて `visual-sample.md - Lucivo` になる | 自動 | `FR-WORKSPACE-006`, `DD-WORKSPACE-021` |

## 3. URL パラメータ・更新確認・導線・キーマップ

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-WORKSPACE-030` | `E2E` | URL パラメータによる表示状態の復元と同期（`FR-WORKSPACE-007`） | Web 版で `?mode=visual&theme=dark&style=cards&tone=matcha-wagashi&view=code` や `#style=editorial`、不正なパラメータで起動し、その後モード・外観・スタイル・トーン・ビューを切り替える | 起動時に指定した状態が復元され、不正な値は無視される。状態を切り替えるたびに履歴を増やさず `?` クエリが更新され、既定値に戻したキーは URL から省略される | 自動 | `FR-WORKSPACE-007`, `DD-WORKSPACE-040` |
| `TC-WORKSPACE-031` | `E2E` | 狭い画面でのカスタマイズ済み URL パラメータ保持（#307） | Web 版を画面幅 900px（`< 1024px`）で開き、Canvas 表示・Visualモード（`cards` スタイル、`cobalt-workshop` トーン）へ切り替えてアドレスバーの URL クエリを調べる | `view=canvas`・`mode=visual`・`style=cards`・`tone=cobalt-workshop` が URL パラメータに保持される | 自動 | `FR-WORKSPACE-005`, `FR-WORKSPACE-007`, `DD-WORKSPACE-040` |
| `TC-WORKSPACE-032` | `E2E` | 公開リポジトリと README への導線（#298） | 起動直後の画面を調べる | ヘッダーのロゴ、案内のロゴは正式版のトップページ（`https://prankster-freedom.github.io/Lucivo/ja/`）を開くリンク、案内の「最新版はこちら」は `https://github.com/prankster-freedom/Lucivo` を、いずれも新しいタブ（`target="_blank"`、`rel="noopener noreferrer"`）で開く | 自動 | FR-WORKSPACE-008 |
| `TC-WORKSPACE-033` | `E2E` | 更新の確認とヘルプ | 起動直後の案内およびヘッダー右側のヘルプリンク（`#btn-header-help`）と「最新版確認」メニュー（`#btn-header-update` / `#update-menu`）の並び順・表示を調べる。親ボタン押下（メニュー開のみ）と、メニュー内の「通信が発生します」（`#menu-check-update`）押下時の、新しい版（`lucivo-v99.0.0`）・今と同じ版・失敗（500）の応答を順に確かめる。最後に画面を描き直す | 案内に `package.json` と同じ版と「更新を確認」ボタンがあり、ヘッダー右端からヘルプ・最新版確認・Light/Dark・YAML・アニメーションの順に並び、「最新版確認」と更新アイコンが表示される。親ボタン押下だけではメニューに「通信が発生します」が出るのみで問い合わせず、そのクリックで初めて通信する。新しい版では「更新あり」（リリースのページへのリンク付き）、同じ版では「更新なし」（最新版です）、失敗では「確認できませんでした」とリリース一覧へのリンクが出る。描き直しても結果を保ち、問い合わせは実確認の回数（5 回）だけ | 自動 | FR-WORKSPACE-009, DD-WORKSPACE-030〜032 |
| `TC-WORKSPACE-034` | `E2E` | Web 版での「更新を確認」非表示（`#89`） | ローカル HTTP サーバー（`http://`）経由で広い画面（1600px）と狭い画面（390px）を開き、ヘッダーの「最新版確認」、その他メニュー内の更新確認、起動時案内の「更新を確認」ボタンの状態を確かめる | Web 版では 3 か所とも非表示（`hidden`）になり、アプリ版番号のみ表示される | 自動 | FR-WORKSPACE-009 |
| `TC-WORKSPACE-035` | `E2E` | キーボードナビゲーション | 通常閲覧画面で非入力時に `J`（連続押下） / `K`、`]` / `[`、`M`、`1`〜`7`、`?`、`F5`、`P` を押す。初期画面の案内文に `?` の記載があること、ショートカット一覧に `[`・`]` が載っていること、`F5` がブラウザ更新と競合せず捕捉されないこと、エディタフォーカス時に文字入力が優先されることを確認する | 非入力時: `J` / `K` と `]` / `[` で `#preview-scroll` が前後の章へ確実にスクロール、`M` でモード切替、`1`〜`7` でスタイル切替、`?` でヘルプ開閉、`F5` は捕捉されず発表が誤起動しない、`P` で発表開始。エディタフォーカス時: ショートカットが発火せず文字入力が優先される | 自動 | FR-STAGE-008, DD-WORKSPACE-090〜093 |
| `TC-WORKSPACE-036` | `E2E` | 一元化キーマップ（ヘルプ自動生成・IME 変換中ガード、#288） | ショートカット一覧モーダル（`#shortcut-normal-list`）の項目数を確認し、IME 変換中（`isComposing: true`）に `m` キーの `keydown` を発火させる | 一覧が 6 項目以上自動生成されており、IME 変換中のキー入力ではモードが切り替わらない | 自動 | `FR-STAGE-008`, `DD-WORKSPACE-090`〜`093` |

## 4. Web 版の利用状況計測（E2E・単体）

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-WORKSPACE-040` | `E2E` | Web 版の利用状況計測と抑止・オプトアウト（`FR-WORKSPACE-010`, `#321`） | Web 版ビルド（言語別のページ `public/ja/index.html`・`public/en/index.html` と、転送用のページ `public/index.html`）とスタンドアロン版ビルド（`dist/index.html`）の計測スニペット有無を確認し、Web 版を起動して初回読み込み時の GTM 通信抑止、「その他（アプリ設定）」内の計測説明・リンク・トグル表示およびオプトアウト保存、スタイル・トーン切替時の `dataLayer`、スタンドアロン版での設定項目非表示を調べる。あわせて `tests/analytics.test.cjs` で版文字列別のチャネル判定・公開先ホスト許可リストを含む抑止条件・オプトアウト・`tone_select` の `tone_id` / `appearance` 送信および `COLOR_TONES` / `tools/check-tones.cjs` による ID 重複・廃止済み ID 再利用検知を確かめる | 言語別のページには `GTM-KMQ3KLNT` と `gtm.start`（公開先許可リスト・非 `webdriver`・オプトアウト時スキップ制御）が含まれ、転送用のページと `dist/index.html` には含まれない。E2E（`127.0.0.1` / `webdriver`）では初回読み込み時点から GTM 読み込みもカスタムイベント送信も発生しない。Web 版の「その他（アプリ設定）」に計測説明・関連リンク・オン／オフ切替が表示され、オフ時は `localStorage` に保存されて再読込時に `ga-disable` が設定され GTM 読み込みが抑止される。スタンドアロン版では設定項目が非表示。単体テストで `production` / `preview` / `null` の判定、許可ホスト・`file:`・`http:`・`webdriver`・オプトアウト抑止、`tone_select` への `tone_id` / `appearance` 付与、および重複・再利用 ID のエラー検知がすべて通る | 自動 | `FR-WORKSPACE-010`, `DD-WORKSPACE-050` |
| `TC-WORKSPACE-041` | `Unit` | 計測チャネル判定・`feature_select` 送信・抑止条件（単体テスト） | `node tests/analytics.test.cjs` により、`getReleaseChannel` の埋め込み版番号判定、正式版（production）・プレビュー版（preview）での `dataLayer` 送信、`trackFeatureSelect` による `feature_select`（`feature_name` / `feature_value`）送信、`runWithoutFeatureTracking` による内部自動切替時の送信抑止、およびローカル開発版・非許可ホスト（`127.0.0.1`・`localhost`・`[::1]`・他ドメイン）・`http:`・`file://`・`webdriver`・オプトアウト設定時の送信抑止を検証する | 正式版・プレビュー版かつ公開先許可ホスト（`https://prankster-freedom.github.io`）でのみ適切な `release_channel` で送信され、`runWithoutFeatureTracking` 中およびローカル・他ホスト・スタンドアロン・自動テスト・オプトアウト環境では送信されない | 自動（単体: `tests/analytics.test.cjs`） | `FR-WORKSPACE-010`, `NFR-008`, `ARC-WORKSPACE-007`〜`010`, `DD-WORKSPACE-050` |
| `TC-WORKSPACE-042` | `Unit` | HTML ひな形 GTM スニペット・`tone_select` 送信・トーン整合性検査（単体テスト） | `node tests/analytics.test.cjs` により、`src/index.html` の GTM スニペット有無と実行時ガード（許可ホストのみ読込・非許可ホスト／`webdriver`／オプトアウト時抑止）、`tone_select` イベント送信、および `tools/check-tones.cjs` の正常・重複・廃止 ID 再利用・不一致検出を検証する | ひな形の GTM スニペットが公開先許可ホスト・非 `webdriver`・未オプトアウト時のみ GTM を読み込み、`tone_select` が正しく送信され、`check-tones.cjs` が不整合を確実に検出する | 自動（単体: `tests/analytics.test.cjs`） | `FR-WORKSPACE-010`, `FR-WORKSPACE-004`, `ARC-WORKSPACE-007`〜`010`, `DD-WORKSPACE-050` |
| `TC-WORKSPACE-043` | `E2E` | 「Lucivo について」モーダルとサードパーティライセンス導線（`FR-WORKSPACE-011`） | Web 版（広い画面・狭い画面）およびスタンドアロン版で「その他（アプリ設定）」内の「Lucivo について…」および狭い画面メニューの「Lucivo について…」から `#about-modal` を開き、版番号・ライセンスリンク（`THIRD_PARTY_LICENSES.txt`）・外部通信とセキュリティ・OSS サポート方針の表示、英語切替後の文言、`Escape` による閉鎖を確認する | 広い画面・狭い画面・スタンドアロン版のすべてから `#about-modal` を開閉でき、版番号・`THIRD_PARTY_LICENSES.txt` への到達可能な相対リンク・各説明節が日英で表示される | 自動 | `FR-WORKSPACE-011`, `ARC-WORKSPACE-011`, `DD-WORKSPACE-051` |
| `TC-WORKSPACE-044` | `Unit` | エディタ軽量強調表示・ウィンドウ分割・色ピッカー編集ロジック（単体テスト） | `node tests/editor-features.test.cjs` により、`highlightMarkdownLines` の基本構文（見出し・コードブロック・インラインコード・太字・斜体・取消線・リンク・引用・リスト・水平線・カラーコード）と文字完全一致保証、44 万字級入力に対する `computeHighlightWindow` の 250 行ウィンドウ分割と高速性、および `findHexColorAtCursor` / `computeColorEdit` の既存色置換・新規挿入・文字色 `<span>` 装飾を検証する | 全構文が適切にトークン化されて元文字列と文字内容が完全一致し、大容量文書でもウィンドウ分割が高速（20ms 未満）に完了し、色ピッカー編集計算が仕様どおりに動作する | 自動（単体: `tests/editor-features.test.cjs`） | `FR-WORKSPACE-012`, `FR-WORKSPACE-013`, `ARC-WORKSPACE-012`, `ARC-WORKSPACE-013`, `DD-WORKSPACE-100`〜`103` |
| `TC-WORKSPACE-045` | `E2E` | エディタ軽量強調表示と色ピッカーの画面操作・読み取り専用連動（E2E） | `Split` 表示で Markdown（見出し・太字・コードブロック・リンク・カラーコード）を入力し、`#markdown-editor-backdrop` 内の強調表示要素と `textContent` 一致、`#btn-editor-color-picker` によるカラーコード挿入・既存カラーコード置換・選択テキストへの `<span style="color: ...">` 適用とプレビュー反映、および読み取り専用時の色ピッカー無効化を確認する | バックドロップへ各構文のハイライトが反映され `textContent` がエディタ値と一致し、色ピッカー操作でエディタ値とプレビューの色装飾が即時更新され、読み取り専用時はボタンが無効化される | 自動 | `FR-WORKSPACE-012`, `FR-WORKSPACE-013`, `DD-WORKSPACE-100`〜`103` |
| `TC-WORKSPACE-046` | `E2E` | スタイルごとの既定の外観（`FR-WORKSPACE-004`） | 起動後、グラスモーフィズム・サイバーパンク・ネオンホライズン・ジャパンディ・2段カード・スイスを順に選び、各時点の `state.appearance` と `body[data-appearance]` を調べる。ネオンホライズンで外観を手動で Light にしたあと、サイバーパンクを選び直す。キーボードの `2` でも確認する | 前の 3 つは Dark、後の 3 つは Light に切り替わり、`state` と `body` が一致する。手動の切替は保たれ、次のスタイル選択で既定に戻る。キーボード選択でも既定が適用され、コンソールエラーがない | 自動 | `FR-WORKSPACE-004`, `DD-WORKSPACE-071` |

## 廃止・置き換えたテストケース

現在、廃止・置き換え済みの TC はない（廃止時は ID を再利用せず本表へ記録する）。
