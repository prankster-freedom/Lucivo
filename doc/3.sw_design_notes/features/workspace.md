---
title: Lucivo 詳細設計書 WORKSPACE（ワークスペース）
description: 画面レイアウト・描画パイプライン・編集位置追従・URL 状態同期・キー操作・更新確認・計測の詳細設計と、WORKSPACE ドメインの責務・統合契約・変更軸。
tags: ["Lucivo", "詳細設計", "WORKSPACE"]
---

# WORKSPACE（ワークスペース）の詳細設計

要求: [workspace.md](../../1.SRS/features/workspace.md)（`FR-WORKSPACE-001`〜`010`、通常閲覧のキー操作は `FR-STAGE-008`）／アーキテクチャ: [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 5.1（`ARC-WORKSPACE-001`〜`010`）／主なソース: `src/ts/app.ts`, `src/ts/ui/{state,render-pipeline,view-controls,editor-follow,keymap,update-check,analytics}.ts`

## 設計の 5 要素

### Functional Responsibilities

- 画面骨格（Split / Canvas / Code、ペイン比率、狭幅ヘッダー）と、配色テーマ・カラートーンの反映
- 描画パイプライン（高速モード・Visualモードの差分描画、描画世代、可視領域優先の非同期描画）
- Split 表示の編集位置への追従、ウィンドウのタイトル、URL パラメータによる表示状態の復元と同期
- 通常閲覧画面のキー操作（`keymap.ts`）、スタンドアロン版の更新確認、Web 版の利用状況計測

### Encapsulated Knowledge

- 表示状態 `state` と実行時共有状態 `runtime` の構造、図ごとの描画世代とキャッシュのキー
- `mode` / `theme` / `style` / `tone` / `view` / `layout` の URL パラメータの仕様
- キー割り当て表と `Escape` の優先順位、配布種別（Web / スタンドアロン）の判定

### Subdomain Classification

Supporting（揮発性: 中）。根拠は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.1。

### Integration Contracts

結合度の評価は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.2 が正本で、本書では再評価しない。

| 相手          | 方向                     | 強度     | 共有する知識                             | 契約の定義箇所 |
| :------------ | :----------------------- | :------- | :--------------------------------------- | :------------- |
| `PRESENTMODE` | WORKSPACE → モード       | Contract | `ModeHost`（登録表からのメニュー生成、モードの動的ロード） | `ui/present-modes.ts`、`ARC-PRESENTMODE-001`〜`011` |
| `STRUCTURIZR` | WORKSPACE → Structurizr  | Contract | `LucivoStructurizr` Facade（4 メソッド） | `ARC-STRUCTURIZR-001`, `002` |
| `STAGE`       | 双方向                   | Contract | `StageHost` / `LucivoStageApi` 契約      | `src/ts/stage/contract.ts`（`ARC-STAGE-010`） |
| 複数ドメイン → `ui/state.ts` | 参照      | **Intrusive / Functional（現状）** | 無型 `runtime` 27 項目への直接の読み書き | Issue `#489`（`ARC 4.4` の Risk 2） |
| `MARKDOWN` / `MERMAID` / `VISUAL` | 描画パイプラインから呼ぶ | 同一バンドル内の関数呼び出し（`ARC 4.2` に独立した評価行はない） | 描画の入口（`renderApp`、`processDirtyBlocks`） | `ui/render-pipeline.ts` |

### Change Vectors

次の変更は、WORKSPACE だけで済む。

- ビューモード・スタイル・トーン・ショートカットの追加、URL パラメータの追加
- 計測イベントの追加（単一ハンドラ。`ARC-WORKSPACE-009`）
- 描画の最適化（差分描画、可視領域優先）、更新確認の問い合わせ先の変更

## 描画の流れ

```mermaid
flowchart TD
  A["renderApp()"] --> B["Markdown を解析し、mermaid ブロックをスロットに置き換える"]
  B --> C["表示する側のコンテナに HTML を設定し、表示しない側を空にする（DD-WORKSPACE-010）"]
  C --> D{"キャッシュにあるか"}
  D -->|ある| E["カードに SVG を入れて表示"]
  D -->|ない| F["描画中カードを表示し、processDirtyBlocks へ"]
  F --> G["setupMermaid(モード) → mermaid.render()"]
  G --> H{"描画世代が最新か（DD-WORKSPACE-011）"}
  H -->|古い| I["結果を捨てて終了"]
  H -->|最新| J["postProcessSvg()：図種の判定 → 装飾 → id の一意化（DD-MERMAID-020〜025、DD-MERMAID-040〜049）"]
  J --> K["キャッシュに保存し、描画開始時のコンテナ内のカードに書き込む"]
```

## 描画先の管理

| ID               | 項目                 | 設計 | 対応する要求 |
| :--------------- | :------------------- | :--- | :----------- |
| DD-WORKSPACE-010 | 非表示側の破棄       | `renderApp()` は、表示しない側のコンテナ（高速モードの `#standard-doc-container` または `#visual-stage-container`）の中身を空にする（高速モード切替時は描画完了済みの `prevVisCache` を DOM から切り離した状態でメモリに保持し、Visual 再切替時に再接続・差分利用できるようにする） | `FR-MARKDOWN-001`, `FR-MERMAID-002`, `NFR-004`, `NFR-007` |
| DD-WORKSPACE-011 | 描画世代             | `renderApp()` を呼ぶたびに `renderGeneration` を 1 増やし、`processDirtyBlocks()` に描画開始時の世代・コンテナ・モードを渡す。`mermaid.render()` の前後で世代が変わっていれば、結果を DOM にもキャッシュにも反映せずに終了する | `FR-MARKDOWN-001`, `FR-MERMAID-002`, `NFR-002` |
| DD-WORKSPACE-012 | 書き込み先の探索範囲 | 描画結果の書き込み先と、カードのボタン（Fit / 1:1 / PNG / SVG / Expand）の操作対象は、描画開始時のコンテナの中から探す（`document` 全体から探さない） | `FR-MARKDOWN-001`, `FR-MERMAID-002`, `FR-MERMAID-004` |

- **背景（不具合の原因）**: 以前は表示しない側のコンテナに図が残っていた。このため、`document.querySelector('[data-stage-index=N]')` が非表示側のカードを先に見つけ、Visualモードへの初回の切り替えで、描画結果が非表示の高速モード側に書き込まれていた。その結果、Visualモード側のカードが「描画中」のまま残った。DD-WORKSPACE-010 と DD-WORKSPACE-012 で再発を防ぐ。

## ウィンドウのタイトルとブランド

| ID               | 要素 | 内容 | 対応する要求                                   |
| :--------------- | :--- | :--- | :--------------------------------------------- |
| DD-WORKSPACE-020 | ブランドロゴと Favicon（`#app-favicon`、`.brand-logo-light`、`.brand-logo-dark`） | `<head>` に Favicon（`AST-010`）、ヘッダー左端にカプセルロゴ（`AST-011`）、初期案内にフルバナーロゴ（`AST-012`）を配置する。画像ロゴは Light 用・Dark 用の両方を配置して `body[data-appearance]` の CSS で再読み込みなしに表示を切り替え、Favicon はテーマ切替時に `href` を `./assets/logos/${state.appearance}/favicon.svg` に更新する | `FR-WORKSPACE-004`, `FR-FILEIO-001`, `DTP-005` |

### DD-WORKSPACE-021 ウィンドウのタイトル（`FR-WORKSPACE-006`）

- `applyLoadedMarkdown(rawText, fileName)` で、`document.title` を `fileName + APP_TITLE_SUFFIX`（`' - Lucivo'`）にする。ファイル選択（DD-FILEIO-020）、同梱サンプル（DD-FILEIO-021）、ドロップ（DD-FILEIO-030）は、どれも `applyLoadedMarkdown()` を通るため、1 か所で揃う。
- 起動直後のタイトルは `index.html` の `<title>` のままとする。保存（DD-FILEIO-023）ではファイル名が変わらないため、タイトルも変えない。
- 印刷（`window.print()`）の「PDF として保存」の既定のファイル名は、ブラウザが `document.title` から決める。Lucivo から既定のファイル名を直接指定する手段はない。

## 更新の確認

### DD-WORKSPACE-030 版の埋め込み（`FR-WORKSPACE-009`）

- `tools/build-app.cjs` が、esbuild の `define` で `__LUCIVO_VERSION__` を `package.json` の `version` に置き換える。`ts/ui/update-check.ts` の `APP_VERSION` がこれを読む。
- 版を変えたら `npm run build:prod` で `js/app.js` を作り直す。作り直し忘れは TC-WORKSPACE-033（表示の版と `package.json` の版の一致）で見つかる。

### DD-WORKSPACE-031 更新の確認の表示（`FR-WORKSPACE-009`）

- 案内（`EMPTY_GUIDE_HTML`）の `.empty-guide-update` に、版の `.update-check-version`、ボタン `.btn-check-update`、結果の `.update-check-result`（`role="status"`、`aria-live="polite"`）を置く。ヘッダー右側ツール群（`#header-right-tools`）には右端から、README へのヘルプリンク（`#btn-header-help`、`https://github.com/prankster-freedom/Lucivo/blob/main/README.md`）、「最新版確認」メニューボタン（`#btn-header-update`、更新アイコン付き）とメニュー内「通信が発生します」ボタン（`#menu-check-update`）＋結果表示欄（`#header-update-menu-result`）、Light / Dark 切替、YAML 切替、アニメーション切替の順で配置する。
- 案内は描画のたびに `innerHTML` で作り直すため、確認ボタン（`.btn-check-update, #menu-check-update`）の押下は `document` の `click` で受け（`setupUpdateCheck()`）、結果はモジュールの変数に覚える。`#btn-header-update` は `HEADER_MENUS` のドロップダウンメニューとして開閉のみを行い（開いただけでは通信しない）、`renderApp()` は案内を描いた後に `applyUpdateCheckState(container)` で版・結果および `#header-update-label`（確認中:「確認中…」、更新あり:「更新あり」、最新版:「更新なし」、失敗・未確認:「最新版確認」）と `#btn-header-update` の状態を同期する。
- 結果の状態は `data-state` に入れる（`checking` / `newer` / `latest` / `error`）。確認中はボタンを押せなくし、開始時・完了時にトーストでも結果を知らせる（ヘッダーから起動した場合も状態を把握できるようにするため）。

### DD-WORKSPACE-032 最新リリースの問い合わせ（`FR-WORKSPACE-009`, `FR-WORKSPACE-015`）

- 正式版は `fetch(LATEST_RELEASE_API)` で最新リリースを取り、Canary（`APP_VERSION` が `-canary` を含むとき。`isCanaryBuild()`）は `fetch(CANARY_RELEASE_API)`（`releases?per_page=10`）から最新の `lucivo-canary-v*` プレリリースを取る（`resolveReleaseApiUrl()`・`pickTargetRelease()`）。`Accept: application/vnd.github+json`、`cache: 'no-store'`。10 秒で `AbortController` により打ち切る。
- 正式版は応答の `tag_name`（`lucivo-v0.7.0` など）から `数字.数字.数字` を取り出し（`parseReleaseVersion()`）、Canary は応答の `name`（`Lucivo Canary X.Y.P-canary ...`）から `X.Y.P-canary` を取り出して（`parseCanaryReleaseVersion()`、`extractReleaseVersion()`）、`APP_VERSION` と数値・チャネルで比べる（`compareVersions()`）。新しければ `html_url`（`https://github.com/` で始まるときだけ。それ以外はリリースの一覧）へのリンクを出す。
- 応答が 200 以外、JSON を読めない、版を取り出せない、通信の失敗・打ち切りは、すべて `error` として扱う。
- `Accept` だけを付けた GET は CORS の単純なリクエストで、事前の確認（preflight）は起きない。

## URL パラメータによる表示状態の復元と同期

### DD-WORKSPACE-040 URL パラメータによる表示状態の復元と同期（`FR-WORKSPACE-007`）

- `ts/ui/url-loader.ts` に `parseDisplayStateParams(search, hash, validStyles, validTones)` と `syncBrowserUrl(displayState, remoteUrl, defaultViewMode)` を置く。
- 起動時（`app.ts` の `DOMContentLoaded`）は、`setupEventListeners()` と `setupViewModeControls()` の完了後、`setupMermaid()`・`renderApp()` の前に `applyInitialDisplayStateFromUrl()` を実行し、`state.isVisualMode` / `state.appearance` / `state.infographicStyle` / `state.tone` / `state.viewMode` と各 UI（`data-appearance`・Favicon・モードボタン・スタイルボタン・トーンメニュー・ビューモード）を初期化する。
- 誌面用途 `layout`（`FR-VISUAL-015`）の読み書きは、`DD-VISUAL-112` による（旧 `ratio` パラメータは廃止）。
- 表示状態の変更ハンドラ（`setStageMode`、`selectInfographicStyle`、`selectTone`、`setViewMode`、`selectVisualLayout`、`btnTheme.onclick`）は、状態変更後に `syncUrlFromState()` を呼ぶ（発表モード中 `is-stage-show` は一時変更のためスキップする）。
- `syncBrowserUrl()` は `URL` オブジェクトの `searchParams` を構築し、既定値（`mode=fast`, `theme=light`, `style=shapes`, `tone=default`, `view=defaultViewMode`）と一致するキーは削除し、`hash` の旧パラメータ（`#url=` 等）は整理して `window.history.replaceState(null, '', nextUrl)` で更新する。`file://` 等で `replaceState` が例外を投げた場合は `try/catch` で無視して処理を継続する。

## Web 版の利用状況計測

### DD-WORKSPACE-050 Web 版の利用状況計測（`FR-WORKSPACE-010`, `ARC-WORKSPACE-007`〜`010`）

- `src/ts/ui/analytics.ts` に `getReleaseChannel(version)`、`resolveReleaseChannel(env)`、`isAnalyticsOptedOut(storage)`、`setAnalyticsOptedOut(optedOut)`、`trackWebEvent(eventName, params, env)`、`trackFeatureSelect(feature, value, env)`、`runWithoutFeatureTracking(fn)` を配置し、`display-settings.ts` に `setupAnalyticsOptOutToggle()` を配置する。
- オプトアウト状態は `localStorage` キー `'lucivo-analytics-opt-out'` に保存する（`'1'` で計測オフ、オンに戻すときはキーを削除。未設定または `'1'` 以外でオン）。`trackWebEvent()` は `isAnalyticsOptedOut()` が `true` の場合も送信を抑止し、`setAnalyticsOptedOut(optedOut)` では `window['ga-disable-G-WJ131YM4CX'] = Boolean(optedOut)` も設定する。
- 「その他（アプリ設定）」モーダル（`#settings-modal`）内に Web 版専用の `#setting-analytics-section`（初期 `hidden`、`window.location.protocol !== 'file:'` のとき表示）を設け、トグル（`#setting-analytics-enabled`）、簡潔な計測説明、README のプライバシー節リンク（`#setting-analytics-readme-link`、言語切替に追従）および Google のデータ使用説明リンクを配置する。
- `getReleaseChannel(version)` は `APP_VERSION`（`__LUCIVO_VERSION__`）に `'(build id:'` が含まれない場合 `null`、`'-canary'` が含まれる場合 `'preview'`、それ以外を `'production'` と判定する。`resolveReleaseChannel()` はさらに `window.location.protocol !== 'https:'`・`window.location.hostname !== 'prankster-freedom.github.io'`・`navigator.webdriver === true`・オプトアウト時を `null` とし、ローカル開発・スタンドアロン版・E2E・他ホストでのイベント送信を抑止する。
- 送信箇所は次の 4 系統とし、起動時の `applyInitialDisplayStateFromUrl()`・`setupViewModeControls()` 初期適用、および `present-modes.ts` / `stage-host.ts` からの内部自動状態切替（`runWithoutFeatureTracking()` で囲む）からは送信しない。
  1. `src/ts/ui/view-controls.ts` の `selectInfographicStyle(style)`: `trackWebEvent('design_style_select', { design_style: style })`
  2. `src/ts/ui/view-controls.ts` の `selectTone(toneId)`: `getToneEntry(toneId)` から不変の集計用 ID `analyticsId`（`000-default` または `NNN-<id>` 形式）を取得し、`trackWebEvent('tone_select', { tone: toneEntry.id, tone_id: toneEntry.analyticsId, appearance: state.appearance })` を送信する
  3. `src/ts/ui/present-modes.ts` の `loadMode(id)`: `trackWebEvent('present_mode_select', { present_mode: id })`、および `src/ts/ui/stage-host.ts` の `enterStageShow()`: `trackWebEvent('present_mode_select', { present_mode: 'stage-show' })`
  4. その他の主要 UI 操作（`trackFeatureSelect(feature, value)` → `trackWebEvent('feature_select', { feature_name: feature, feature_value: value })`）:
     - `view-controls.ts`: `selectVisualLayout`（`visual_layout`）、`selectPageScale`（`page_scale`）、`setStageMode`（`stage_mode`: `'fast'` / `'visual'`）、`.view-mode-btn` クリック（`view_mode`: `'split'` / `'canvas'` / `'editor'`）、`toggleAppearance`（`appearance`: `'light'` / `'dark'`）
     - `file-menu.ts`: `#btn-edit-unlock` / `#btn-edit-lock`（`editor_lock`: `'edit'` / `'readonly'`）、`#menu-print`（`print`: 印刷時のモード／誌面 `'fast'` / `'slide'` / `'scroll'` / `'a4-portrait-1col'` / `'a4-portrait-2col'` / `'a4-landscape-2col'`）、`#lang-menu` / `#menu-more-language`（`language`: `'ja'` / `'en'`）
     - `display-settings.ts`: フロントマター表示（`front_matter`）、アニメーション（`animation`）、背景・前景演出（`ambient_effects`）の各 `'on'` / `'off'`
- **カラートーン集計用 ID の一意性管理**: `src/ts/ui/state.ts` の `ColorToneSpec` に `analyticsId` を持たせ、廃止済みトーンの番号・ID・`analyticsId` は `doc/0.DTP/assets/color-tones/retired.json` に永久予約する。`tools/check-tones.cjs`（`npm run lint` に組み込み）により、ストック文書（`doc/0.DTP/assets/color-tones/`）内の番号・ID 重複、`retired.json` との重複・再利用、および製品 `COLOR_TONES` の `analyticsId` とストック番号・ID の整合を自動検査する。
- すべてのイベントに `{ event, release_channel, ...params }` のみを `window.dataLayer.push()` する。HTML のひな形 `src/index.html`（Web 版の言語別のページの元。転送用のページには入れない。`ARC-DELIVERY-009`）の `LUCIVO_WEB_ANALYTICS_START`〜`END` では `localStorage` の `'lucivo-analytics-opt-out'` が `'1'` の場合に `window['ga-disable-G-WJ131YM4CX'] = true` を設定して即終了し、さらに `window.location.protocol === 'https:'` かつ `window.location.hostname === 'prankster-freedom.github.io'` かつ `!navigator.webdriver` を満たす場合のみ `{ 'gtm.start': new Date().getTime(), event: 'gtm.js' }` を `dataLayer` へ積んで `gtm.js?id=GTM-KMQ3KLNT` を動的に読み込む。

### DD-WORKSPACE-051 「Lucivo について」モーダル（`FR-WORKSPACE-011`, `ARC-WORKSPACE-011`）

- `src/index.html` に `#about-modal` を設け、版番号（`#about-version`）・ライセンスと著作権（`LICENSE` と `./THIRD_PARTY_LICENSES.txt`）・外部通信とセキュリティの説明・OSS コミュニティとサポート方針（Issues・`SECURITY.md`・README リンク `#about-readme-link`）を表示する。
- 導線として `#settings-modal` 内に `#btn-open-about`（「Lucivo について…」ボタン）を、狭い画面用メニュー `#more-menu` に `#menu-more-about` を配置する。
- `display-settings.ts` の `setupAboutModal()` で `#about-version` へ `APP_VERSION` を反映し、`#btn-open-about`・`#btn-close-about`・背景クリックを接続する。`app.ts` の `registerEscapeHandler('modals', 70, ...)` で `about-modal` と `settings-modal` を `Escape` キーで閉じられるようにする。`i18n/index.ts` の `applyStaticI18n()` で `#about-readme-link` の `href` を現在言語に追従させる。

## Split 表示の編集位置への追従

| ID               | 項目                                  | 設計 |
| :--------------- | :------------------------------------ | :--- |
| DD-WORKSPACE-060 | 見出しの元の行                        | `renderApp()` は、フロントマターの行数（`countLinesBefore(rawMarkdown, rawMarkdown.length - body.length)`）から始め、Marked の最上位のトークンごとに `raw` の改行を数えて進め、`heading` のトークンに `srcLine`（0 始まりの元の行番号）を付ける。`setupMarkedHeadings()` で登録した `renderer.heading` が、`srcLine` を `data-src-line` 属性として出力する（DOMPurify は `data-*` 属性を残す） |
| DD-WORKSPACE-061 | 追従の契機と間引き                    | エディタの `click`・`keyup`・`input` と、エディタにフォーカスがあるときの `renderApp()` の終わりで `scheduleFollow()` を呼ぶ。`requestAnimationFrame` で 1 フレームに 1 回の `followEditorCaret()` にまとめる。`state.viewMode` が `split` 以外のとき、ステージ発表中（`html.is-stage-show`）は何もしない |
| DD-WORKSPACE-062 | 送り先と送り直しの判定                | 描画のたびに表示中のコンテナの `[data-src-line]` から見出しの行番号と要素の一覧を 1 回だけ作る（`rebuildFollowIndex()`）。`followEditorCaret()` は、前回のカーソル位置からの差分だけで改行を数えてカーソルの行を求め（文書が変わったときは数え直す、`getCaretLine()`）、一覧を二分探索してその行以前で最後の見出しを選ぶ（`findFollowTarget()`）。Visualモードは見出しを含むスラブ（`.exhibition-slab`）を送り先とし、スラブの最初の見出しの行を区間の鍵にする。鍵（なければ `'top'`）が前回（`followedKey`）と同じなら送らない。違えば `#preview-scroll` を送り先の上端が表示枠の上端から 16px（`PREVIEW_SCROLL_MARGIN`）の位置へスクロールする（`previewScrollTopOf()`、動きを減らす設定では即座に）。ファイルを読み込んだら鍵を消す |
| DD-WORKSPACE-063 | 逆向きの追従（プレビュー → エディタ） | `#preview-scroll` の `click` で `followPreviewClick()` を呼ぶ。`Split` 以外・ステージ発表中・文字選択中・`a, button, summary, input, select, textarea, .diagram-controls` 等の操作要素のクリック時は何もしない。クリック対象（またはその前の最も近い `followIndex` の見出し、Visualモードではスラブ内の最初の見出し）の `srcLine` を求め、エディタ内の該当行の先頭文字オフセットへカーソルを移し、ミラー要素で算出した行位置の上端（16px 余白）へ `editor.scrollTop` を合わせる。あわせて `runtime.followedKey` をその鍵に更新し、エディタ→プレビューの呼び返しを防ぐ |

- **背景（DD-WORKSPACE-060）**: 最上位のトークンの `raw` をつなげると本文に一致するため、改行を数えるだけで元の行がわかる。構文解析の結果を使うので、コードブロックの中の `#` を見出しと誤らない。入れ子の見出し（引用の中の `#` など）は `srcLine` を持たず、追従の対象にしない。
- **背景（DD-WORKSPACE-061）**: カーソルの行を求める処理は改行を数えるだけで、レイアウトを読まない。入力のたびの描画は 250ms の間引きのまま変わらないため、高速モードの軽快さ（`NFR-006`）を損なわない。入力で見出しを書き足した直後は、描画が終わるまで新しい見出しの要素がないため、描画の後にもう一度区間を引く。
- **背景（DD-WORKSPACE-062）**: 区間の鍵が変わったときだけ送ることで、利用者がプレビューを手で読み進めた位置を、同じ区間の編集の間は保つ。Visualモードで小見出しを鍵にすると、同じスラブの中の小見出しの間を動くたびにスラブの上端へ戻されるため、スラブを単位にする。
- **リファクタリング**: J/K の章移動（`scrollSection()`、`FR-STAGE-008`）と共通の、スクロール位置の計算（`previewScrollTopOf()`）と動きを減らす設定の判定（`scrollBehavior()`）を関数にまとめた。

## スタイルバーの表示

| ID               | 項目                       | 設計 |
| :--------------- | :------------------------- | :--- |
| DD-WORKSPACE-070 | Visualモードのときだけ表示 | スタイルバー（`#style-bar`）は、初期値で `.is-hidden`（`display: none`）とする。`syncStageModeUi(isVisual)` が、モードの切替ボタンの `is-active` と、スタイルバーの `.is-hidden` をまとめて切り替える。`setStageMode()` と、キーボードの `1`〜`7` で高速モードから Visualモードに切り替える `selectInfographicStyle()` から呼ぶ |
| DD-WORKSPACE-071 | スタイルごとの既定の外観（`FR-WORKSPACE-004`） | `themes.ts` の `getDefaultAppearance(style)` が、`glassmorphism`・`cyberpunk`・`synthwave`（ネオンホライズン）なら `'dark'`、それ以外なら `'light'` を返す。`selectInfographicStyle()` は、外観が既定と異なるときだけ `state.appearance` を更新して `syncAppearanceUi()` を呼び、続く `renderApp()` の 1 回で描き直す（二重描画しない）。スタイルを選ばない起動時は URL の `theme` を優先し、既定スタイル（`minimalism`）は Light |

- **背景（DD-WORKSPACE-070）**: スタイルは Visualモードの配色・装飾にしか効かない。以前は高速モードでも表示し、押すと Visualモードへ切り替えていたため、モードを変えるつもりのない操作で画面が変わった（要求仕様書 `FR-MARKDOWN-001`, `FR-MERMAID-002`）。表示の切り替えは、Tailwind の `flex` より詳細度の高い `.style-bar.is-hidden` で行う（`tailwind.css` は事前生成のため、新しいユーティリティを増やさない）。

## 可視領域優先・非同期図描画

| ID               | 項目                             | 設計 |
| :--------------- | :------------------------------- | :--- |
| DD-WORKSPACE-080 | 表示領域に近い図の優先描画       | `processDirtyBlocks()` は未描画ブロックの配列から、毎図の描画前に `#preview-scroll` の表示領域と交差している図（上から順）、次いで表示領域の中心に近い図を選んで描画する（`pickNextDirtyBlockIndex()`）。途中でスクロールされても次の 1 図から新しい可視領域が優先される |
| DD-WORKSPACE-081 | メインスレッドへの譲歩           | 図を 1 つ描くごとに `yieldToMain()`（`scheduler.yield()`、未対応ブラウザは `setTimeout(0)`）でブラウザへ制御を返し、長いタスクを分割して入力・スクロールを止めない。譲歩の前後で描画世代（`isStale()`）を検査し、再描画・モード切替が起きたら古い描画を中断する |
| DD-WORKSPACE-082 | 画面外ブロックの描画省略（#238） | 高速モードで直下の要素が 200 ブロック以上の長い文書のみ `#standard-doc-container` に `.has-content-visibility` を付与し、初期表示領域（先頭 24 要素）を除く `:nth-child(n+25)` に `content-visibility: auto` と `contain-intrinsic-size: auto none auto <高さ>`（通常 80px・表/コード 200px・図 360px）を適用する。印刷時（`@media print`）は `content-visibility: visible !important` に戻し、Split 追従時は実高さ確定後に 1 フレーム補正を行う |
| DD-WORKSPACE-083 | 高速モード・Visualモードの差分再描画（#235, #251, #329, #559） | 高速モードでは `buildStdBlockGroups()` で HTML タグ開閉の均衡を保った論理ブロック単位へ、Visualモードでは `buildVisSlabGroups()` で `h2` 区切りの章（スラブ）単位へ分け、脚注を含む文書でも先頭・末尾の未変更グループ（`prefix` / `suffix`）の DOM ノードを残したまま、変更があった中央区間だけを HTML 化・サニタイズ・後処理して差し替える。Visualモードの複数スラブ構築時はセパレータ付き 1 回の一括 `DOMPurify.sanitize` と HTML 再パースを介さない直接 DOM 構築（`buildVisualSlabElementFromContainer()`）を用い、高速モードとの往復時も切り離した完了済み `prevVisCache` を再接続して未変更スラブを再利用する（冊子で追い込み中のスラブも `releaseTucked()` を基準ノード探索前に呼んで差分適用を維持し、本文のみ変更時は未変更表紙のページ割り再計算を省く）。脚注参照に割り当てられた番号（`num:occ:seg`）は差分キーに含め、章・末尾の脚注一覧トークン（`__isFootnotes`）は閉じタグのない `<hr>` を含む自己完結ブロックとして扱う。各ブロック／スラブ生成時に `[data-src-line]` 見出し要素配列（`headingEls`）をキャッシュし、後続見出しの行番号更新と追従目次（`followIndex`）の再構築を全文 DOM 走査（`querySelectorAll`）なしで行う。Visualモードの見出しテキスト抽出（`headingTokenText()`）はインライン記法を含まない見出しで DOMPurify・DOM 生成を省略し、H2 改題時は表紙（`.exhibition-hero`）の DOM を作り直さず目次項目の文字列のみ更新する。参照リンク定義（`parsed.links`）変化・図数変化・未完了図あり・外観/スタイル/トーン/言語切替・HTML タグ不均衡時は全体再描画へフォールバックする。入力デバウンスは前回の描画時間に応じて 120〜250ms に適応させる |

## 通常閲覧画面のキーボードナビゲーション

| ID               | 項目                     | 設計                                                                                                                                                                                                                                              | 対応する要求   |
| :--------------- | :----------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------- |
| DD-WORKSPACE-090 | 入力ガードとイベント捕捉 | `document` の `keydown` で、発表中でなく、`activeElement` が `isEditable(el)`（`textarea`, `input`, `select`, `[contenteditable]`）でない場合にショートカットを処理する                                                                           | `FR-STAGE-008` |
| DD-WORKSPACE-091 | 章スクロール（J/K・]/[） | `J` または `]`（次へ）/ `K` または `[`（前へ）押下時、スクロールコンテナ `#preview-scroll` 内の章位置（高速モードなら `#standard-doc-container h2`、Visualモードなら `#visual-stage-container .exhibition-slab`）を基準に前後の章へスクロールする。連続押下時は直近の目標位置を引き継いで確実に次章・前章へ進める | `FR-STAGE-008` |
| DD-WORKSPACE-092 | モード・スタイル切替     | `M` で高速モード ⇔ Visualモードをトグル切り替え。`1`〜`7` で対応するインフォグラフィックスタイル（`shapes` / `cards` / `circles` / `editorial` / `swiss` / `synthwave` / `deco`）を適用する（高速モード中の場合はVisualモードへ移行）                                              | `FR-STAGE-008` |
| DD-WORKSPACE-093 | 発表開始とヘルプ         | `P` でステージ発表（`enterShow()`）を開始（ブラウザ標準のページ更新 `F5` / `Ctrl+F5` は奪わない）。`?` でショートカット一覧モーダル（`#shortcut-modal`、`z-index: 80`）を通常閲覧時・ステージ発表中の双方で開閉可能とし、`Esc` でモーダルを閉じる | `FR-STAGE-008` |

- **背景（DD-WORKSPACE-090）**: エディタ入力中に文字がショートカットとして誤動作するのを防ぐため、入力判定を厳密に行う。
- **背景（DD-WORKSPACE-091）**: マウスを使わずに章単位のレビューや移動を高速に行えるようにし、思考の流れ止めない。`J` = 次（下）・`K` = 前（上）は vi に由来し、多くのサービスで使われている慣習に合わせる。キーボードの左右の並び（左が前・右が次）で操作したい利用者のために、`[`（前）/ `]`（次）も受け付ける。
  - 採らなかった案: `J` を前、`K` を次に入れ替える案。キーの左右の並びには合うが、慣習に慣れた利用者が戸惑う。

## エディタ軽量強調表示と色ピッカー

| ID               | 項目 | 設計 | 対応する要求 |
| :--------------- | :--- | :--- | :----------- |
| DD-WORKSPACE-100 | バックドロップ重ね合わせと文字幅不変ルール | `.editor-surface` 内に `#markdown-editor-backdrop`（`z-index: 0`, `pointer-events: none`）と `#markdown-editor`（`z-index: 1`, `color: transparent`, `caret-color: var(--text-primary)`）を重ね、同一のフォント・行高・パディング・折り返し（`white-space: pre-wrap; overflow-wrap: break-word`）を設定する。ハイライト用クラス（`.ed-hl-*`）は文字幅・高さを変える `font-weight` / `font-style` / `border` を使わず、`color`・`background`・`text-decoration`・`box-shadow: inset 0 -2px 0 var(--ed-swatch)` のみを用いる。強制カラーモード（`forced-colors: active`）ではバックドロップを非表示にし `CanvasText` へ戻す | `FR-WORKSPACE-012`, `ARC-WORKSPACE-012`, `NFR-006` |
| DD-WORKSPACE-101 | チャンクウィンドウ仮想化（大容量文書対応） | 15,000 文字かつ 300 行以下の文書は全文をハイライトする。それを超える文書では 50 行チャンク単位で可視位置周辺の 5 チャンク（最大 250 行）のみを `highlightMarkdownLines()` で強調 HTML 化し、前後チャンクは `#editor-hl-before` / `#editor-hl-after` のプレーンテキストノードとして保持する（内容不変時は DOM を書き換えない）。開始行以前のコードブロックフェンス状態は `scanFenceStateBeforeLine()` で事前走査する | `FR-WORKSPACE-012`, `ARC-WORKSPACE-012`, `NFR-006` |
| DD-WORKSPACE-102 | 基本構文のトークン化とテキスト一致保証 | `highlightMarkdownLines()` / `highlightInlineMarkdown()` は見出し・コードブロックフェンス・水平線・引用・リスト/タスク・インラインコード・リンク/画像・太字・斜体・取消線・HEX カラーコード（3/4/6/8 桁）を `<span>` で包む。元のテキストから文字・改行を一切増減せず、`backdrop.textContent === editor.value` を常に保つ。`input`・`applyLoadedMarkdown()`・`renderApp()` で即座に同期し、`scroll` 時は `rAF` でウィンドウ境界越えのみ再描画する | `FR-WORKSPACE-012`, `ARC-WORKSPACE-012` |
| DD-WORKSPACE-103 | エディタ色ピッカーと反映ルール | `#pane-editor` ヘッダーに `#btn-editor-color-picker` とポップオーバー `#editor-color-popover`（12 色プリセット、`<input type="color">`、HEX 入力、形式切替「カラーコード / 文字色装飾」）を配置し、`setEditorReadOnly(true)` 時は無効化する。`findHexColorAtCursor()` でカーソル上または選択範囲の既存 HEX カラーコードを検出した場合は置換し、通常テキスト選択時は `<span style="color: #RRGGBB">...</span>`、選択なし時は `#RRGGBB`（または装飾タグ）を `setRangeText` と `input` イベント発火で反映する | `FR-WORKSPACE-013`, `ARC-WORKSPACE-013`, `NFR-003` |

- **背景（DD-WORKSPACE-100・101）**: 等幅フォントであっても日本語混在時に `font-weight: 700` 等を適用すると文字幅が変化し、`textarea` のキャレットとバックドロップ文字が横にずれる。装飾を色・背景・`box-shadow` に限定し、前後領域をプレーンテキストノードのまま置くことで、折り返しズレと 44 万字級文書での Long Task を同時に防ぐ。

## 実装上の注意

コードからは読み取りにくい点と、過去にはまった点。変えるときに確かめる。

- **テストからの間接的な依存**: `tests/e2e.cjs` は、ページ内のグローバルな `state`・`renderApp`・`lastLoadedMarkdown` と、`#telemetry-status` の文言（`Rendering` を含むかどうかで描画の完了を判定）を直接参照する。名前や文言を変えるときはテストも直す。
- **CSS との間接的な依存**: 生成する HTML のクラス名（`lucivo-math`、`front-matter`、`fm-*`、`edge-curve-btn`、`exhibition-*`、`vs-*` など）と、雛形の組み替えで付ける CSS 変数（`--vs-n`、`--vs-cols`、`--vs-cols-wide`）は `style.css` が前提にしている。`--accent` などの CSS 変数は `syncCssTokens()` がパレットに合わせて上書きする。
- **要素の探索範囲**: 図のカードの要素は、表示中のコンテナの中だけから探す。`document` 全体から探すと、別のモードの同じ番号のカードを拾う（`DD-WORKSPACE-012`）。
- **図の枠はレンダラーへ移していない**: 図の枠（`.lucivo-slot` の `outerHTML` の置き換え）は、SVG のキャッシュの状態で中身が変わる。HTML に含めると、差分の再描画がブロックの HTML をキャッシュする前提が崩れるため、描画のあとに差し込む（#287）。
- **見出しの元の行**: `renderApp()` は最上位のトークンの `raw` の改行を数えて `srcLine` を付ける。トークンを足す・除く処理（図のスロットへの置き換えなど）を入れるときも、行の数え方は元のトークンの `raw` で進める。`renderer.heading`（`setupMarkedHeadings()`）を別の拡張で上書きすると、`data-src-line` が出力されず、編集位置への追従（`FR-WORKSPACE-003`）が止まる（`DD-WORKSPACE-060`）。
- **プレビューのスクロール**: J/K の章移動と編集位置への追従は、`previewScrollTopOf()` と `scrollBehavior()` を共有する。上端からの余白（`PREVIEW_SCROLL_MARGIN`）を変えると、両方とテスト（`TC-WORKSPACE-013`）に効く。
- **モーダル開閉の共通化**: `#zoom-modal` と `#shortcut-modal` の表示状態確認・開閉は `isModalOpen(id)` / `setModalOpen(id, open)` に統一しており、`stage.js` からもこれを参照する。
- **キーボードナビゲーションと入力抑止**: `setupKeyboardShortcuts()` は非発表時に動作し、`document.activeElement` が `isEditableElement`（textarea / input / select）の場合はショートカットを抑止して文字入力を優先する（`DD-WORKSPACE-090`）。
- **遅延読み込み**: `window.mermaid` / `window.katex` は、図・数式が現れるまで存在しない。`window.LucivoStage` は Visualモードの描画で読み込むまで存在しない。`setupMermaid()` は Mermaid がなければ何もしないため、描画の直前（`processDirtyBlocks()` で `loadLibrary('mermaid')` を待った後）に呼ぶ。
- **モードの切替の画面の状態**: 高速モード / Visualモードのボタンの選択状態とスタイルバーの表示は、`syncStageModeUi()` だけで切り替える（`DD-WORKSPACE-070`）。`state.isVisualMode` を変える処理を足すときは、あわせてこの関数を呼ぶ。
- **ウィンドウのタイトル**: `document.title` は `applyLoadedMarkdown()` だけで変える（`DD-WORKSPACE-021`）。読み込みの経路を増やすときは、`applyLoadedMarkdown()` を通すと、タイトル・読み取り専用・破棄の確認が揃う。
- **要素の id**: `app.js` と `tests/e2e.cjs` が id で参照している（`#shortcut-modal`、`#zoom-modal` など）。id を変えるときは、両方を検索して直す。
- **head に書かないライブラリ**: Mermaid と KaTeX は、`app.js` の `LIBRARIES` が必要になったときに読み込む（版もそこで固定している）。
- **初期値で隠す要素**: スタイルバー（`#style-bar`）は `.is-hidden`、エディタの「閲覧 / 編集」の切り替え（`#editor-lock`）は `.hidden` を初期値に持ち、`app.js` が表示する（`DD-WORKSPACE-070`、`DD-FILEIO-025`）。どちらも Tailwind の `flex` などと同じ要素に付くため、`style.css` の詳細度の高い規則で隠している。初期値のクラスを外すと、起動直後に表示される。
- **Web 版の利用状況計測（GTM / GA4、`DD-WORKSPACE-050`）**: ひな形 `src/index.html` の `LUCIVO_WEB_ANALYTICS_START`〜`END` は `gtm.js?id=GTM-KMQ3KLNT` 読み込み前に `gtm.start`（`event: 'gtm.js'`）を `dataLayer` へ積み、スタンドアロン版ビルド（`tools/build-app.cjs --channel standalone`）では除去される。GTM / GA4 側の設定および確認手順は次のとおり。
  - **GTM の変数（データレイヤー変数）**: `release_channel`、`design_style`、`tone`、`tone_id`、`appearance`、`present_mode`、`feature_name`、`feature_value` の 8 つをデータレイヤー変数として作成する。
  - **GTM のトリガー（カスタムイベント）**: イベント名 `design_style_select`、`tone_select`、`present_mode_select`、`feature_select` に対応するカスタムイベントトリガーを作成する。
  - **GTM のタグ（GA4 イベント）**: 対象イベントごとに GA4 イベントタグを作成し、イベントパラメータに `release_channel` と該当パラメータ（`design_style` / `tone`・`tone_id`・`appearance` / `present_mode` / `feature_name`・`feature_value`）を割り当てて公開する。
  - **GA4 のカスタムディメンション**: GA4 管理画面（カスタム定義）で `release_channel`、`design_style`、`tone`、`tone_id`、`appearance`、`present_mode`、`feature_name`、`feature_value` をイベントスコープのカスタムディメンションとして登録する。
  - **動作確認（GTM Preview / GA4 リアルタイム）**:
    1. GTM の「プレビュー」でカナリー版（`/preview/`）または正式版を開き、Tag Assistant のタイムライン先頭に `Container Loaded`（`gtm.js` / `gtm.start`）が発火していることを確認する。
    2. デザインスタイル・トーン・発表モード（メニュー選択時）を切り替え、それぞれのカスタムイベントが発火して `release_channel` がプレビュー版で `preview`、正式版で `production` になっていることを確認する。
    3. GA4 の「DebugView」または「レポート > リアルタイム」で、`design_style_select` / `tone_select` / `present_mode_select` とパラメータが受信されていることを確認する。
    4. `http://localhost` 等のローカルビルドおよび `dist/index.html`（`file://`）ではカスタムイベントが送信されないことを確認する。
- **読み込み順**: `index.html` で `tailwind.css` より後に読み込むため、同じ詳細度なら `src/css/style.css` が束ねる各 CSS が優先される。`tailwind.css` は生成物のため直接編集しない。
- **クラス名の出どころ**: `lucivo-math`、`front-matter`、`fm-*`、`edge-curve-btn`、`exhibition-slab-split`、`is-stacked`、`vs-*`、`has-spotlight`、`is-spotlight`、`is-reached`、`has-stage-focus`、`is-stage-focused`、`vs-cover-*`、`vs-num`、`vs-label`、`slab-actions`、`kbd-key` などは `app.js` が、`signal-light-canvas`、`has-signal-light`、`is-stage-show`、`is-scene`、`is-built`、`is-building`、`stage-*` は `stage.js` が生成・付与するクラス名で、HTML ファイルには現れない。
