---
title: Lucivo 詳細設計書 DELIVERY（配布とオフライン動作）
description: ライブラリとフォントの同梱、HTML の書き出し、第三者ライセンスなど、配布物のオフライン動作の詳細設計と、DELIVERY（横断）の責務・統合契約・変更軸。
tags: ["Lucivo", "詳細設計", "DELIVERY", "オフライン"]
---

# DELIVERY（配布とオフライン動作）の詳細設計

要求: `NFR-008`, `NFR-009`（[1.SRS.md](../../1.SRS.md) 5 章）、`FR-WORKSPACE-014`・`015`／アーキテクチャ: [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 6.1（`ARC-DELIVERY-001`〜`016`）／主なソース: `tools/build-vendor.cjs`, `public/vendor/`, `tools/build-app.cjs`, `tools/build-vscode-extension.cjs`, `tools/version.cjs`, `tools/release-body.cjs`, `vscode-extension/`, `src/ts/ui/vscode-bridge.ts`, `tools/check-ci-changes.cjs`, `tools/check-scheduled-gate.cjs`, `tools/check-architecture-health.cjs`, `tools/quality-patrol-brief.cjs`, `tools/check-doc-quality.cjs`, `tools/check-traceability.cjs`, `tools/doc-id-refs.cjs`

`DELIVERY` は 9 ドメインに属さない横断領域で、アーキテクチャ設計書の識別子と同じにしている。テストは [delivery.md](../../4.test_spec/delivery.md) を参照する。

## 設計の 5 要素

### Functional Responsibilities

- Marked・DOMPurify・Mermaid・KaTeX と 5 種のフォントの同梱（`public/vendor/`）と、版の固定
- 第三者ライセンスのまとめ、HTML の書き出し時の同梱パスから CDN の URL への置き換え
- Chromium と Safari（WebKit）の 2 エンジンでスタンドアロン版・Web 版が動作する同梱資産および CI 検証基盤の維持

### Encapsulated Knowledge

- 同梱するファイルの一覧と版（`package.json` で固定）、可変フォントの `unicode-range` による分割
- `EXPORT_URLS` の版と、同梱ライブラリの版との対応

### Subdomain Classification

横断（揮発性: 低〜中。ライブラリの版更新のたびに更新が必要）。配布チャネルの分離は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 6.1 による。

### Integration Contracts

| 相手       | 方向                        | 強度     | 共有する知識             | 契約の定義箇所 |
| :--------- | :-------------------------- | :------- | :----------------------- | :------------- |
| 全ドメイン | 全ドメイン → 同梱ライブラリ | Contract | `window.mermaid` / `window.katex` などの同梱ライブラリの存在 | `loadLibrary()`（`WORKSPACE`） |
| `src/ts/` の `EXPORT_URLS` | 同期が必要  | 値の一致 | ライブラリとフォントの版 | `tools/build-vendor.cjs`、[2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 1.2 |

### Change Vectors

次の変更は、DELIVERY だけで済む。

- ライブラリ・フォントの更新（`public/vendor/` と `EXPORT_URLS` の版をそろえる）
- 同梱するフォントの追加、第三者ライセンスの表記

## オフライン動作とクロスブラウザ検証（同梱・フォント・ライセンス・HTML 書き出し・WebKit E2E）

| ID              | 項目                  | 設計 |
| :-------------- | :-------------------- | :--- |
| DD-DELIVERY-010 | 同梱するファイル      | Marked、DOMPurify、Mermaid、KaTeX と 5 種のフォント（Inter、Plus Jakarta Sans、Noto Sans JP、JetBrains Mono、M PLUS 1 Code）を `public/vendor/` に置く。版は `package.json` で固定し、`tools/build-vendor.cjs` で `node_modules` から生成する。`public/vendor/` は直接編集しない |
| DD-DELIVERY-011 | フォント              | `@fontsource-variable` の可変フォントを使う。`unicode-range` で分割したファイルのうち、表示する文字を含むものだけをブラウザが読み込む。生成時に family 名をアプリの CSS が指定する名前へ付け替える |
| DD-DELIVERY-012 | HTML エクスポート     | 書き出した HTML はアプリの外へ持ち出すため、同梱ファイルの相対パスを、同じ版の CDN の URL に置き換える（`EXPORT_URLS`）。書き出した HTML の表示にはインターネット接続が必要 |
| DD-DELIVERY-013 | 第三者のライセンス    | 同梱するライブラリとフォントのライセンスを、`tools/build-vendor.cjs` で `public/THIRD_PARTY_LICENSES.txt` にまとめる |
| DD-DELIVERY-014 | HTML の書き出しの停止 | 0.2.0 では、ヘッダーに `HTML` ボタン（`#btn-export-html`）を置かない。書き出しの処理（`DD-DELIVERY-012`）は、作り直す（`CR-001`）まで `app.js` に残し、ボタンがあるときだけつなぐ |
| DD-DELIVERY-015 | Chromium・WebKit 両エンジン互換と 4 トラック CI 検証 | `tools/build-vendor.cjs` は KaTeX 同梱対象外の `.woff`・`.ttf` 参照を `katex.min.css` から除去し、Safari / WebKit の `file://` 実行で未同梱フォントへのローカル読込エラーが出ないようにする。E2E ランナー（`tests/e2e.cjs`, `tests/e2e/helpers.cjs`）は環境変数とクロスプラットフォーム引数（`--browser=chromium` / `webkit`, `--webkit-suites-only`, `--out-dir=...`, `--domain=...`, `--affected`, `--list`）を受け付け、`e2e.yml` は `changes`・`lint`（L0）→ `unit-integration`（L1→L2）→ `test`・`test-webkit`（L3）の 4 段階 Fail-Fast とブランチ別ゲート（`tools/check-ci-changes.cjs`: `canary` 影響部分、`main`/`maintenance/*` 影響部分＋主要スモーク 2 エンジン、基盤変更・ラベル時全件）を行う。`canary-auto-merge.yml`・`self-approve.yml` は 4 チェックを確認し、日次変更規模ゲート（`tools/check-scheduled-gate.cjs`）付きの `scheduled-regression.yml`（Track 2）と `scheduled-quality.yml`（Track 3）で低リスク全体回帰とアーキテクチャ健全性を定期検証する（`NFR-009`, `ARC-DELIVERY-013`） |

- **背景（DD-DELIVERY-014）**: `DD-DELIVERY-012` の書き出しはアプリの画面（`document.documentElement.outerHTML`）をそのまま保存するため、アプリ自身の CSS・JS・ロゴの相対パスが残り、持ち出した先でスタイルが外れる。CSS と JS が読める場所に置いても `app.js` が起動し直して書き出した誌面を消す。`file://` で開いたアプリは自分の CSS の中身を読み出せない（`cssRules` は SecurityError、`fetch` は失敗）ため、すぐには直せない。動かない機能を出さないよう、ボタンだけを外した。
  - 採らなかった案: アプリの CSS・JS も CDN の URL に置き換える案。`app.js` が書き出した誌面を消す問題が残る。

## VS Code 拡張版（Webview の受け渡し・包装・公開）

要求は `FR-WORKSPACE-014`、アーキテクチャは `ARC-DELIVERY-014`・`015`。テストは [delivery.md](../../4.test_spec/delivery.md) の `TC-DELIVERY-025`〜`030`。

| ID              | 項目                       | 設計 |
| :-------------- | :------------------------- | :--- |
| DD-DELIVERY-024 | 配布先 `vscode` のビルド    | `tools/build-app.cjs` の `--channel vscode` は、`public/` のコミットするファイルを `vscode-extension/media/app/` に写し（`WEB_ONLY` は除く）、standalone と同じ定数（`__LUCIVO_STYLE_FONTS__`・`__LUCIVO_STRUCTURIZR__` は `false`、`__LUCIVO_BUNDLED_SAMPLES__` は `true`、発表モードは `stage: "all"` のみ）でビルドする。加えて `__LUCIVO_CHANNEL__` に `vscode` を埋め込む。HTML は `buildVscodePage()`（`tools/build-html-pages.cjs`）が計測を除き、`<html data-channel="vscode">` と、`<meta charset>` の直後の差し込み位置の印 `<!-- LUCIVO_VSCODE_HEAD -->` を加えて作る |
| DD-DELIVERY-025 | Webview の HTML            | 拡張は表示のたびに `media/app/index.html` を読み、`buildWebviewHtml()`（`vscode-extension/src/webview-html.cjs`）で印を CSP の `<meta>` と `<base href="<media/app の Webview URL>/">` に置き換える。CSP は `default-src 'none'` を基本に、スクリプト・スタイルは `webview.cspSource` とインライン、画像・メディアは `https:`・`data:`・`blob:` も許し、`connect-src` は `cspSource` と `https:`（同梱サンプルの取得と公開画像）、`worker-src blob:` とする。`eval` は許さない。アセットは `./` の相対参照のまま `<base>` で解決し、`assetUrl()` の仕組みは変えない |
| DD-DELIVERY-026 | 文書の受け渡し              | 拡張は Webview の `{ type: 'ready' }` を待ってから `{ type: 'document', text, fileName, baseUrl }` を送る。`text` は改行を LF にそろえ、`baseUrl` は文書そのものの Webview URL（無題の文書は `null`）とする。Lucivo（`src/ts/ui/vscode-bridge.ts`）は `applyLoadedMarkdown()` の公開 URL（`remoteFetchUrl`）に `baseUrl` を渡し、相対パスの画像を `ARC-FILEIO-006` の解決で読む。同じ文書（名前と `baseUrl` が同じ）の書き換えは読んでいた位置を保ち、内容が同じなら描き直さない。描いたあと `{ type: 'rendered', fileName, headingCount }` を返す。拡張はエディタの書き換えを 300ms 待ってから送り、表示中のエディタが別の Markdown に替わったら、その文書を送る |
| DD-DELIVERY-027 | 読めるフォルダとリンク      | `localResourceRoots` は `media/app/`・ワークスペースのフォルダ・文書のフォルダとする。文書の切り替えで読めるフォルダが変わったときは、Webview の `options` を変えて HTML を読み込み直し、`ready` を待って送り直す。文書の中の相対パスの `.md`（`DROPPABLE_FILE_PATTERN`）へのリンクは、既存のリンクの処理（`setupDocumentLinks()`）より先にキャプチャの段階で止め、`{ type: 'openLink', href }` で拡張へ渡す。拡張は文書のフォルダを基準に開いてエディタに表示する（プレビューは追従する） |
| DD-DELIVERY-028 | 画面の出し分け              | `src/css/channel-vscode.css` が `html[data-channel="vscode"]` のときだけ、開くメニュー（`#open-menu-wrap`・`#mobile-file-wrap`）、保存メニュー（`#save-menu-wrap`。Markdown の保存と、Webview で動かない印刷）、Lucivo 側のエディタと表示の切り替え（`#pane-editor`・`#split-resizer`・`#desktop-view-pills`・`[data-mobile-view-mode]`）、最新版の確認（`#header-update-wrap`）、フォルダの一覧を隠す。`__LUCIVO_CHANNEL__ === 'vscode'` の起動・受け渡し開始時は既定表示を `isVisualMode: true`（Visualモード）・`visualLayout: 'scroll'`（縦スクロール）・`viewMode: 'canvas'` にする。計測の設定（`setupAnalyticsOptOutToggle()`）は、Webview が `file:` でないため、`__LUCIVO_CHANNEL__` が `web` 以外のときも隠す |
| DD-DELIVERY-029 | 包装と公開                  | `tools/build-vscode-extension.cjs` は、(1) 本体を `--prod --channel vscode` でビルド、(2) `vscode-extension/src/extension.cjs` を esbuild（`platform: node`、`format: cjs`、`vscode` は外部）で `out/extension.js` に束ね、(3) `dist-vscode/` に `README.md`・`package.nls*.json`・`l10n/`・`images/`・`out/`・`media/`・`LICENSE` と本体 `package.json` の版を注入した manifest を出力、(4) `--package` 時に `vsce package --no-dependencies` で `Lucivo-vscode-vX.Y.Z.vsix`（`publisher: miyabitones`）を生成する。ストアへの OIDC 公開・独立試行・`republish_tag` による既存 `.vsix` 再公開は `vscode-publishing.md` の標準どおり `release.yml` で行う |
| DD-DELIVERY-033 | Custom Editor と Zen モード連動 | `vscode-extension/package.json` の `contributes.customEditors` に `lucivo.customPreview`（`*.md`、`priority: "option"`）を登録し、`LucivoCustomEditorProvider`（`CustomTextEditorProvider`）でエディター切替メニューおよび既定ビューアー設定からタブ単位で Lucivo 表示できるようにする（`#585`）。また、Webview の sandbox 制約で `requestFullscreen()` が通らないため、ステージ発表モードの開始・終了時に `StageHost.onShowStateChange` → `notifyVscodeStageShow()` で `{ type: 'stageShow', active }` を拡張本体へ送り、`createStageZenController()`（`vscode-extension/src/stage-zen.cjs`）が `workbench.action.toggleZenMode` を過不足なく制御する（重複通知・複数パネル・パネル破棄時の自動解除を含む、`#586`） |
| DD-DELIVERY-034 | エディタ・プレビュー間の双方向位置連動 | 設定 `lucivo.syncScroll`（`"cursor"`［既定］ / `"cursorAndScroll"` / `"off"`）に従い、`createEditorSyncController()`（`vscode-extension/src/editor-sync-host.cjs`）と `vscode-bridge.ts` が VS Code のテキストエディタと Lucivo プレビューの表示位置を双方向連動する（`#653`）。正方向は `onDidChangeTextEditorSelection`（`"cursor"` / `"cursorAndScroll"`）および `onDidChangeTextEditorVisibleRanges`（`"cursorAndScroll"` のみ）から間引いて `{ type: 'revealLine', line, source }` を送り、Webview は `followPreviewLine()`（`editor-follow.ts`）で既存の見出しインデックス（`data-src-line`）と Visual スラブ単位追従を流用する。逆方向は `#preview-scroll` のシングルクリックから `resolvePreviewClickTarget()` で行を解決して `{ type: 'revealEditorLine', line }` を送り、拡張ホストが表示中テキストエディタへ `selection` と `revealRange(..., AtTop)` を適用するとともに一定時間（400ms）の呼び返しを抑止する |

- **背景（DD-DELIVERY-024・028）**: Webview の URL は `vscode-webview:` で、文書・アセットは `https:`（`*.vscode-cdn.net`）から配られる。`location.protocol !== 'file:'` で Web 版と判断している箇所（更新確認・計測の設定・サンプルの取得）は、そのままでは VS Code 拡張版を Web 版と取り違えるため、配布先の判断を要する箇所はビルド時の `__LUCIVO_CHANNEL__` で行う。更新確認は Web 版と同じく出さない（拡張の更新は VS Code が行う）。
  - 採らなかった案: 実行時に `acquireVsCodeApi` の有無で配布先を判断する案。ビルド時に決まる配布先を実行時の推測で決めることになり、他の判断（発表モードの表、サンプルの同梱）と食い違う余地が残る。
- **背景（DD-DELIVERY-026）**: 相対パスの画像の解決に、公開 URL で開いた文書の仕組み（`remoteFetchUrl`）を使うのは、Webview の文書の URL が `https:` で、そのまま基準 URL に使えるため。新しい解決の経路を作らずに済む。

## 版の算出・リリースの本文・Canary の包装

要求は `FR-WORKSPACE-009`・`015`、アーキテクチャは `ARC-DELIVERY-003`〜`005`・`016`。テストは [delivery.md](../../4.test_spec/delivery.md) の `TC-DELIVERY-031`〜`034`。標準仕様は `release` スキル（`SKILL.md`・`versioning.md`・`vscode-publishing.md`）による。

| ID              | 項目                                       | 設計 |
| :-------------- | :----------------------------------------- | :--- |
| DD-DELIVERY-030 | 版の算出（`tools/version.cjs`）            | `release` スキルのひな形 `version.cjs` と同一（正式版 `X.Y.Z` の先頭ゼロ・32 ビット符号付き整数上限 `2,147,483,647` 検査、`--canary` の JST `YYMMDDttt` 算出、`--vscode` / `--vscode --canary` の PATCH 圧縮 `Z * 10^8 + D`（`Z <= 20`、`D = 0` または `YYDDDttt`）、`--at` 指定と未知引数拒否）。`release.yml`・`canary-release.yml`・`deploy.yml`（期限切れ再ビルド）の 3 か所から共通で呼び出す |
| DD-DELIVERY-031 | リリースの本文（`tools/release-body.cjs`） | `release` スキル標準の英日 2 段構成に従い、正式版は ZIP（`Lucivo-vX.Y.Z.zip`）・Web 版 URL・VS Code 拡張（`Lucivo-vscode-vX.Y.Z.vsix` と Marketplace／Open VSX）の入手案内と `release-notes*.md` の `## <版>` 節を出力する（日本語節欠落時は終了コード 1）。Canary（`--canary`）は既定で `Lucivo-canary-vX.Y.P.zip` と `/preview/` URL を英日で出力し、`--with-vscode` 指定時のみ `Lucivo-canary-vscode-vX.Y.P.vsix` とプレリリース切替の案内を追加する |
| DD-DELIVERY-032 | プレリリース拡張の包装とチャネル判定       | `tools/build-vscode-extension.cjs --canary` は `LUCIVO_VERSION_OVERRIDE` から配布ファイル名用の `X.Y.P` を抽出し、`LUCIVO_VSCODE_VERSION`（`X.Y.(Z * 10^8 + YYDDDttt)`）を manifest の `version` に注入して、単一拡張 ID（`miyabitones.lucivo`）のまま `vsce package --pre-release` で `Lucivo-canary-vscode-vX.Y.P.vsix` を作る（同梱 `README.md` 冒頭にプレリリース注記を差し込む）。実行時のプレリリース判定（スタイルパックの `/preview/` 参照等）は純粋関数 `isVscodePreReleaseVersion()`（`vscode-extension/src/channel.cjs`）で行う |

- **Lucivo 固有のワークフロー連携（`ARC-DELIVERY-005`・`016`）**: `canary-release.yml` は Web 版を `LUCIVO_PAGES_TARGET=preview`・`LUCIVO_SAMPLES_REF=<コミット>` でビルドし、`public/samples/` を除いてアーティファクト `lucivo-web-canary`（保持 30 日）に保存する。`deploy.yml` は Artifacts API から期限内の `lucivo-web-prod-<最新タグ>`（`/`）と `lucivo-web-canary`（`/preview/`）を取得して Pages へ合成公開する。

## 文書の静的検査（`tools/check-doc-quality.cjs`）

要求の元は、[doc/README.md](../../README.md) の基本思想（全文検索ゼロでたどれるトレーサビリティ）である。製品の要求（`FR-*`）は持たない開発支援の検査で、アーキテクチャは `ARC-DELIVERY-011`・`012`、テストは `TC-DELIVERY-022`・`023` による。

| ID              | 項目                      | 設計 |
| :-------------- | :------------------------ | :--- |
| DD-DELIVERY-020 | 検査の種類と動き          | `npm run lint` から実行し、不備が 1 件でもあれば終了コード 1 で止める。検査は 5 種類で、表の列数（見出しの 1 列め以外の空の列を含む）、表のコードスパンの崩れ（空白 2 個以上の直後の `\|`、バックスラッシュ + 空白 + `\|`、二重のバックスラッシュの直後の空白か `\|`）、相対リンクの先のファイル、`#` 付きリンクの見出し（GitHub の見出しの ID の規則）、詳細設計の ID（定義のない参照・逆転した範囲・省略した番号の先の未定義・旧い略号。「・」「、」で続く 3 つめ以降の番号も見る。参照の集め方は `DD-DELIVERY-022`）である。コードフェンスの中は見ない。コードスパンは、バッククォートの連なりの長さが同じもので閉じる。ファイルは書き換えず、検出だけにする |
| DD-DELIVERY-021 | 検査しないものと許すもの  | 次の一覧をツールが持つ。誤検出を許す規則と、検査から外すファイルを、理由とともに残す（下の背景） |
| DD-DELIVERY-022 | ID の参照の集め方         | `tools/doc-id-refs.cjs` が、行から `FR`・`NFR`・`ARC`・`DD`・`TC` の参照を集める。先頭の ID のあとに、区切り（`〜`・`・`・`、`・`,`）で続く、同じ種類・同じ領域の ID か 3 桁の番号を、続く限りすべて集める（「DD-X-001・002・003」の 3 つめ以降も参照）。範囲（A〜B）は、両端を参照として確かめ、両端の間にある定義済みの ID を、参照されたものとして数える（歯抜けの番号は定義済みのものだけ）。`tools/check-doc-quality.cjs` と `tools/check-traceability.cjs` が同じ部品を使い、除外の一覧（`DD-DELIVERY-021`）も同じ場所に置く |
| DD-DELIVERY-023 | ID の定義とつながりの検査 | `tools/check-traceability.cjs` は、ID の種類ごとに定義の場所を決める（`FR`・`NFR` は `doc/1.SRS*`、`ARC` は `doc/2.ARCHITECTURE.md`、`DD` は `doc/3.sw_design_notes/features/`、`TC` は `doc/4.test_spec/`。書き方は表の行の 1 列め・見出し・「- **ID（」の箇条書き）。場所の外にある同じ書き方は、定義でなく参照とする。構造上の誤りは、定義のない参照（`tests/` の `TC` は「仕様にない TC」として分ける）・二重定義・逆転した範囲で、1 件でもあれば終了コード 1 にする。つながりの欠けは、`TC` から参照されない `FR`・`NFR`・`DD`、`DD` から参照されない `ARC`、確認方法が自動で `tests/` に書かれていない `TC` で、既定では件数だけを表示し、`--gaps` で一覧、`--strict` で全種類、`--strict=<種類>,…` で選んだ種類だけを終了コード 1 にする（知らない種類は終了コード 2）。`npm run lint` では `--strict=tc-no-impl,arc-no-dd,no-tc` を実行し、構造上の誤りと、この 3 種類の欠けをすべて止める。`ARC-PERFORMANCE-*` は `arc-no-dd` の検査から外す（下の背景） |

- **背景（DD-DELIVERY-020）**: 整形ツール（`agents-support-tools/md-table-align`）は、未エスケープの `|` を含む表を整形すると列を増やし、コードスパンの中に空白・二重のバックスラッシュ・切り落とされた文を残す。後から `|` をエスケープしても戻らないため、整形の前に検出できるようにした（Issue `#486` の Phase 3 のレビューで、5 ファイル 9 行と `TC-MD-018` が見つかった）。列数の検査だけでは、切り落とされたセルを補った行を見逃すので、コードスパンの崩れを別に検査する。
  - 採らなかった案: 検出と同時の自動修正。4 つのバッククォートで囲んだコードスパンを数え間違え、本物の列の区切りを壊した（`doc/4.test_spec/` で起きた）。
- **検査の外に置くもの（DD-DELIVERY-021）**:
  - 全検査から外すファイル: `doc/6.change_request/`（履歴として残す変更要求票）、`doc/0.DTP/assets/`（素材）、`public/samples/`（サンプルの文書。意図して不備のある書き方を含む）、`public/vendor/`（同梱ライブラリ）、`tests/fixtures/`（テスト用の入力）、`node_modules/`、`tests/check-doc-quality.test.cjs` と `tests/check-traceability.test.cjs`（検出させる不備の例を意図して含む）。ただし、この 2 つのテストコードも、`TC` の実装（`tests/` に書かれていること）としては数える。
  - 旧い略号の検査だけを外すファイル: `doc/1.SRS.md` と `doc/2.ARCHITECTURE.md`（付録 A の対応表）、`doc/3.sw_design_notes/README.md` と `dd-id-migration.md`・`doc/4.test_spec/tc-id-migration.md`（移行表）、`doc/1.SRS/features/`（「旧 ID」の列）。旧 ID を書くのが、対応表の目的だからである。
  - 誤検出として許す書き方: 表の見出しの 1 列め（左上）が空のもの（行見出しの表で、意図して空にする）、リンク先を `<…>` で囲んだもの（ひな形のプレースホルダ。例: `<相対パス>`）。`.claude/` のスキルのひな形や行見出しの表が該当し、`.claude/` は検査の対象に含めたまま、この規則で通す。
- **つながりの欠けの検査から外すもの（DD-DELIVERY-023）**: `ARC-PERFORMANCE-001`〜`004` は、`arc-no-dd`（詳細設計から参照されない ARC）の検査から外す。PERFORMANCE（横断）は性能の予算と計測の運用の設計で、詳細設計の文書（`doc/3.sw_design_notes/features/`）を持たない。性能の判断は、アーキテクチャ（`ARC-PERFORMANCE-*`）、要求の判定基準（`doc/1.SRS.md` 5.1）、テスト仕様（`doc/4.test_spec/performance.md`）に置いている。詳細設計を新たに書いたときは、この除外を外す。除外は `tools/check-traceability.cjs` の `ARC_NO_DD_EXCLUDE` に正規表現で持つ。
  - 採らなかった案: PERFORMANCE の詳細設計の文書を、検査を通すためだけに作る案。参照を足すだけの文書になり、読む人の役に立たない。

## 背景（同梱の理由と更新時の注意）

- 同梱する理由: 展示会場や講演会場では、ネットワークに接続できないことがある。CDN に依存すると、配布したファイルが描画できない。
- 可変フォントにした理由: 太さごとの静的なフォントは、Noto Sans JP だけでファイルの数と容量が太さの数の倍になる。
- `tools/build-vendor.cjs` を置く理由: 同梱ファイルを手で更新すると、`package.json` の版とずれるため。
- `public/vendor/` を git で管理する理由: `public/` だけで動く状態を保ち、配布の手順にビルドを増やさないため。
- 版を上げるときの注意: SVG の後処理の多くが Mermaid の出力の構造に依存している。`EXPORT_URLS` の版も合わせて変える。

## 実装上の注意

コードからは読み取りにくい点と、過去にはまった点。変えるときに確かめる。

- **HTML の書き出し（`DD-DELIVERY-012`。停止の経緯は `DD-DELIVERY-014`）**: `document.documentElement.outerHTML` を書き出すため、`<head>` の読み込み（KaTeX の CSS など）は書き出した HTML にもそのまま入る。書き出しの処理は残しているが、0.2.0 ではヘッダーの `HTML` ボタン（`#btn-export-html`）がないため、つながない（`CR-001`）。作り直すときにボタンを戻す。
- **Tailwind のクラスの追加**: Tailwind は使っているクラスだけを事前に生成した `css/tailwind.css` を読み込む。`index.html` や `src/ts/` で新しい Tailwind のクラスを使ったら、`npm run build` でビルドしてから `node tools/build-tailwind-css.cjs` で作り直し、`css/tailwind.css` をコミットする（クラス名は、ビルドした `js/app.js` から集める）。作り直さないと、そのクラスは効かない。フォルダの一覧と保存メニューは、`css/tailwind.css` に既にあるクラスと、`css/style.css` の専用のクラス（`.folder-pane` など）だけで組んでいる。
- **同梱のライブラリの版**: SVG の後処理の多くが Mermaid の出力の構造（class 名、id、要素の並び）に依存している。版を上げるときは、テストを全件実行し、図の画像を目視で確認する。
- **参照は `./` で書く（`ARC-DELIVERY-009`）**: ひな形の `src`・`href` は `./` からの相対パスで書く。言語別のページ（1 階層深い）では、ビルドが `../` に書き換える。`./` 以外（`assets/…` のような書き方）は書き換わらず、言語別のページで読めなくなる。JavaScript で組み立てるアセットの参照は、`assetUrl()`（`src/ts/ui/asset-url.ts`）を通す。

## ビルドスクリプトの実装上の注意

### tools/build-tailwind-css.cjs


ソース: [tools/build-tailwind-css.cjs](../../../tools/build-tailwind-css.cjs)／背景: アーキテクチャ設計書 1.1

### 依存関係

```mermaid
flowchart TD
  subgraph Dependencies
    pw["playwright（リポジトリ直下の node_modules）"]
    cdn["Tailwind CSS の CDN 版（版を固定）"]
    src["src/index.html（HTML のひな形） / js/app.js（クラス名の候補）"]
  end
  tool["tools/build-tailwind-css.cjs"]
  pw --> tool
  cdn --> tool
  src --> tool
  subgraph Consumers
    css["css/tailwind.css（生成物）"]
  end
  tool --> css
```

### 変更するときの注意

- クラス名の候補は、`class="…"` の属性、`className` への代入、`classList` の引数から集める。それ以外の書き方（文字列を組み立てて作るクラス名など）で Tailwind のクラスを使うと、生成から漏れる。
- Tailwind の設定（`fontFamily` の拡張）は、このスクリプトの中にある。フォントなどの設定を変えるときは、ここを直して作り直す。
- 実行には、CDN へのインターネット接続が必要。
- クラス名は、ビルドした `public/js/app.js` と `index.html` から集める。`app.js` はコミットしない出力のため、先に `npm run build` を実行する（なければ、このスクリプトは止まる）。生成した `css/tailwind.css` は、コミットする（`doc/2.ARCHITECTURE.md` 6.1）。

### tools/build-html-pages.cjs


ソース: [tools/build-html-pages.cjs](../../../tools/build-html-pages.cjs)／設計: アーキテクチャ設計書 6.1 `ARC-DELIVERY-009`、要求 `FR-I18N-001`／テスト: `TC-I18N-005`〜`009`、[tests/build-html-pages.test.cjs](../../../tests/build-html-pages.test.cjs)

### 依存関係

```mermaid
flowchart LR
  tpl["src/index.html（ひな形）"] --> pages["tools/build-html-pages.cjs"]
  env["LUCIVO_PAGES_TARGET（production / preview）"] --> pages
  app["tools/build-app.cjs"] -->|"writeHtmlPages(出力先, channel, target)"| pages
  pages -->|web| ja["public/ja/index.html"]
  pages -->|web| en["public/en/index.html"]
  pages -->|web| root["public/index.html（転送用）"]
  pages -->|standalone| dist["dist/index.html"]
```

### 注意点

- **転送のスクリプトは文字列にして埋め込む**: `lucivoLangRedirect()` は、`toString()` で文字列にし、esbuild で縮めて `<script>` に入れる。関数の外の変数や `require` したものを参照すると、ブラウザで動かない。転送用のページは 1KB 未満に収める（単体テストで確かめる）。処理を足すときは、大きさに気を付ける。
- **`<meta charset>` の直後に入れる**: 言語別のページでは、転送のスクリプトを `<meta charset="UTF-8" />` の直後に入れ、計測（GTM）より先に動かす。ひな形のこの行の書き方を変えると、ビルドが止まる。
- **参照の書き換えは `./` で始まるものだけ**: `src="./…"`・`href="./…"` を `../` に書き換える。ひな形に `./` 以外の相対パスを書くと、言語別のページで読めなくなる。
- **ロゴの導線**: ロゴは正式版のトップページ（`/ja/`、英語版のページでは `/en/`）を開く。URL を変えるときは、`src/ts/i18n/index.ts` の `getHomeUrl()` と、本スクリプトの `HOME_URL_JA`・`HOME_URL_EN` をそろえる。
- **README への導線**: ひな形には日本語版の README を開く URL（`/preview/ja/`）を書き、英語版のページでは英語版の URL（`/preview/en/` と `README.en.md`）に置き換える。URL を変えるときは、`src/ts/i18n/index.ts` の `getReadmeViewerUrl()` と、本スクリプトの `README_URL_JA`・`README_URL_EN` をそろえる。
- **説明文と OGP の文言（`PAGE_META`）**: 言語ごとの説明文と `og:locale` を持つ。日本語版を正とし、日本語版を変えたら、同じ作業の中で英語版も訳して変える（`AGENTS.repo.md` 11 章）。タイトルはひな形の `<title>` を使うため、ここには持たない。`og:image` は `OGP_IMAGE`（`AST-147`。本書の `tools/build-ogp-image.cjs` の節）を指す。
- **`LUCIVO_PAGES_TARGET`**: 未指定は `production`（`hreflang` を書く）。`/preview/` のビルド（`deploy.yml`）だけが `preview` を渡し、`noindex` を書いて `hreflang` を書かない。

### tools/build-ogp-image.cjs


ソース: [tools/build-ogp-image.cjs](../../../tools/build-ogp-image.cjs)／デザイン: `DTP-010`、素材: `AST-147`／設計: アーキテクチャ設計書 6.1 `ARC-DELIVERY-009` とファイルの分類

### 依存関係

```mermaid
flowchart LR
  src["doc/0.DTP/assets/sources/ogp-image.svg（作図元）"] --> tool["tools/build-ogp-image.cjs"]
  pw["playwright（Chromium）"] --> tool
  tool --> png["public/assets/ogp/lucivo-ogp.png（1200×630。コミットする）"]
  png --> pages["tools/build-html-pages.cjs（og:image の URL）"]
```

### 注意点

- **ビルドのたびには動かさない**: 書き出しにブラウザが要るため、`css/tailwind.css` と同じく事前生成としてコミットする。作図元を変えたら、`node tools/build-ogp-image.cjs` を実行し、PNG もコミットする。
- **Web 版だけ**: `tools/build-app.cjs` は、`assets/ogp/` をスタンドアロン版（`dist/`）へ写さない（`WEB_ONLY`）。
- **大きさ**: 単体テスト（`tests/build-html-pages.test.cjs`）が、PNG の幅と高さ（1200×630）を確かめる。

### tools/build-samples-data.cjs


ソース: [tools/build-samples-data.cjs](../../../tools/build-samples-data.cjs)／設計: `DD-FILEIO-021`

### 依存関係

```mermaid
flowchart TD
  subgraph Dependencies
    s["public/samples/ の 6 種（visual-sample・notation_sample・notation_sample_extra1・museum-walk-sample・print-sample・sample-Structurizr）と、あれば英語版（*.en.md）"]
  end
  tool["tools/build-samples-data.cjs"]
  s --> tool
  subgraph Consumers
    out["samples/samples-data.js（生成物）"]
    app["js/app.js（loadLibrary('samples') で遅延読み込み）"]
  end
  tool --> out
  out --> app
```

### 変更するときの注意

- `samples/samples-data.js` はビルドの出力でコミットしない（`doc/2.ARCHITECTURE.md` 6.1）。`tools/build-app.cjs` が、出力先（`public/` または `dist/`）に毎回作る。このスクリプトは、出力先を受け取る関数 `buildSamplesData(outRoot)` を書き出し、単体でも実行できる。
- `samples/*.md` は、常に `public/samples/` から読む。ここを変えた後は、ビルドし直さないと `file://` で古いサンプルが読み込まれ、`TC-FILEIO-012` の一致検証が失敗する。
- 改行コードは LF（`\n`）に統一し、先頭の UTF-8 BOM（`\uFEFF`）は除いて出力する。

### tools/build-vendor.cjs


ソース: [tools/build-vendor.cjs](../../../tools/build-vendor.cjs)／設計: [delivery.md](../../3.sw_design_notes/features/delivery.md)

- 実行すると `public/vendor/` を消して作り直す。`public/vendor/` に手で置いたファイルは残らない。
- ライブラリやフォントの版を変えたら、`npm install` のあとに実行し、`src/ts/` の `EXPORT_URLS`（`app.ts`・`ui/slab-export.ts`・`ui/state.ts`）の版も合わせる。
- KaTeX のフォントは woff2 だけを同梱し、`tools/build-vendor.cjs` で `katex.min.css` から woff・ttf のフォールバック参照も取り除く（残っていると Safari / WebKit の `file://` 実行で未同梱ローカルフォントへのエラーが発生するため。`DD-DELIVERY-015`）。
- `public/THIRD_PARTY_LICENSES.txt` には、`public/vendor/` のライブラリとフォントに加え、`js/formatter.js`（`tools/build-app.cjs` でビルドする Markdown の整形の部品）に同梱するパッケージのライセンスも載せる。同梱するパッケージは、esbuild の metafile から集める（`bundledPackages()`。手で一覧を持つと版の更新でずれるため。`DD-FILEIO-080`）。

### tools/capture-readme-shots.cjs


ソース: [tools/capture-readme-shots.cjs](../../../tools/capture-readme-shots.cjs)

README の冒頭に載せる画面写真（Visualモードの表紙と要点カード）を撮り直す。主にエージェントが、画面の見た目を変えたときに実行する。配布物には含めない。

### 使い方

```sh
node tools/capture-readme-shots.cjs [出力先のフォルダ]
```

既定の出力先は `doc/images/readme/`（`AGENTS.repo.md` 2 章）。Playwright の Chromium が必要（`npx playwright install chromium`）。

### 依存関係

```mermaid
flowchart TD
  subgraph Dependencies
    app["index.html・js/app.js・css/"]
    sample["samples/visual-sample.md"]
    pw["playwright（Chromium）"]
  end
  tool["tools/capture-readme-shots.cjs"]
  app --> tool
  sample --> tool
  pw --> tool
  subgraph Outputs
    cover["doc/images/readme/visual-cover.png"]
    cards["doc/images/readme/visual-cards.png"]
  end
  tool --> cover
  tool --> cards
  cover --> readme["README.md"]
  cards --> readme
```

### 変更するときの注意

- 撮る章は、`visual-sample.md` の章の題（「4列カード」）で探している。サンプルの章の題を変えたら、スクリプトも合わせる。
- 右下の状態表示（`#telemetry-pill`）と章の操作部（`.slab-actions`）は、CSS で隠して撮る。README の写真に操作部を写さないため。
- 撮った後は、画像を開いて、崩れや写り込みがないことを確かめてからコミットする。
