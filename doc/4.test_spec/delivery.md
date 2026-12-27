---
title: Lucivo テスト仕様 - 配布・オフライン動作（DELIVERY）
description: NFR-008 に関わるオフライン動作・フォント同梱・HTML 書き出し停止および配布用カラートーン生成のテストケース。
tags: ["Lucivo", "テスト仕様", "DELIVERY", "オフライン", "配布"]
---

# テスト仕様: 配布・オフライン動作（`DELIVERY`）

要求: [1.SRS.md](../1.SRS.md)（`NFR-008`, `NFR-009`, `FR-MERMAID-004`, `FR-WORKSPACE-009`, `FR-WORKSPACE-014`, `FR-WORKSPACE-015`）／詳細設計: [delivery.md](../3.sw_design_notes/features/delivery.md)（`DD-DELIVERY-*`）／アーキテクチャ: [2.ARCHITECTURE.md](../2.ARCHITECTURE.md) 6.1（`ARC-DELIVERY-*`）／自動テスト: [tests/e2e/delivery.cjs](../../tests/e2e/delivery.cjs)・[tests/build-color-tone-tables.test.cjs](../../tests/build-color-tone-tables.test.cjs)・[tests/check-doc-quality.test.cjs](../../tests/check-doc-quality.test.cjs)・[tests/check-traceability.test.cjs](../../tests/check-traceability.test.cjs)・[tests/third-party-licenses.test.cjs](../../tests/third-party-licenses.test.cjs)・[tests/check-ci-changes.test.cjs](../../tests/check-ci-changes.test.cjs)・[tests/vscode-extension.test.cjs](../../tests/vscode-extension.test.cjs)・[tests/style-pack-cache.test.cjs](../../tests/style-pack-cache.test.cjs)・[tests/release-tools.test.cjs](../../tests/release-tools.test.cjs)・[tests/e2e/vscode-webview.cjs](../../tests/e2e/vscode-webview.cjs)・[tests/vscode-extension/suite.cjs](../../tests/vscode-extension/suite.cjs)

## テスト戦略・レベル配分

変更時の影響分析は [doc/2.ARCHITECTURE.md](../2.ARCHITECTURE.md#35-テスト構成とプロダクトテスト依存責務マップl0l3) の 3.5 節（依存・責務マップ）を 1 次起点とし、配布物・ビルド・ライセンス・VS Code 拡張・文書品質の検証観点を最小有効レベル（L0〜L4）へ割り当てる。

| レベル | 担当する検証観点 | このレベルを選んだ根拠 | 主なテストファイル |
| :----- | :--------------- | :--------------------- | :----------------- |
| `Static` | 制御文字・文書品質・ID トレーサビリティ・テスト依存マップ整合・第三者ライセンス網羅性・ESLint・型検査 | ビルドやブラウザ起動の前に決定論的・最速で構造不備やライセンス漏れを検出できるため | `tools/check-*.cjs`, `tests/third-party-licenses.test.cjs` |
| `Unit` | カラートーン表生成、文書品質・トレーサビリティ検査ロジック、リリース版算出・本文生成、Canary 更新判定、Webview HTML・manifest 包装 | 純粋関数・文字列変換・境界値・エラー系を Node 上でミリ秒単位に網羅できるため | `tests/build-color-tone-tables.test.cjs`, `tests/check-doc-quality.test.cjs`, `tests/check-traceability.test.cjs`, `tests/release-tools.test.cjs`, `tests/vscode-extension.test.cjs` |
| `Integration` | VS Code 拡張ホストの Custom Editor / Zen モード連動制御・スタイルパックキャッシュ境界 | 実 VS Code を起動せず拡張ホスト契約と状態遷移を安定検証できるため | `tests/vscode-extension.test.cjs`, `tests/style-pack-cache.test.cjs` |
| `E2E` | `dist/index.html` の `file://` オフライン動作（Chromium / WebKit）、フォント同梱、模擬 Webview の CSP・描画・リンク・発表通知、VS Code 実機プレビュー・追従 | 実ビルド成果物と実ブラウザ／VS Code ランタイムでのみ顕在化する通信遮断・CSP・Webview 挙動に限定するため | `tests/e2e/delivery.cjs`, `tests/e2e/vscode-webview.cjs`, `tests/vscode-extension/suite.cjs` |
| `Manual` | 本ドメイン単独の常設目視 TC はなし（リリース時の配布物最終確認のみ必要時実施） | 配布物・ライセンス・CSP・実機動作まで L0〜L3 で自動化できているため | — |

## 実行するコマンド

下位レベルから順にゲート実行する。

| レベル | 目的 | コマンド |
| :----- | :--- | :------- |
| `Static` | 静的検証・Lint・型検査・L0 検査 | `npm run test:static`（エイリアス: `npm run lint`） |
| `Unit` / `Integration` | `DELIVERY` ドメイン単体・結合（L0→L1→L2） | `node tests/run-unit.cjs --domain=DELIVERY`（段階別: `--stage=L0` / `--stage=L1` / `--stage=L2`、一括: `npm run test:gate`） |
| `E2E` | オフライン・模擬 Webview スイートの部分実行 | `node tests/e2e.cjs testOffline testVscodeWebview` |
| `E2E` | WebKit オフライン検証（Safari 相当） | `node tests/e2e.cjs --browser=webkit --webkit-suites-only --out-dir=work/test-webkit`（個別: `node tests/e2e.cjs --browser=webkit --out-dir=work/test-webkit testOffline`） |
| `E2E` | VS Code 実機テスト（CI 外） | `npm run test:vscode`（画面なし Linux は `xvfb-run -a npm run test:vscode`） |
| `Manual` | 目視ゲラ取得（必要時） | `E2E_CAPTURE_SHOTS=1 node tests/e2e.cjs testOffline testVscodeWebview` |

## 1. オフライン動作・同梱資産・書き出し制限

ブラウザをオフラインにして `dist/index.html` を `file://` で開き、`notation_sample.md` を読み込んで確かめる（Chromium の `test` ジョブは `canary` 向け PR で影響範囲を実行し、WebKit の `test-webkit` ジョブは `canary` → `main` / `maintenance/*` 昇格ゲート・ラベル `ci:webkit` / `ci:full-e2e` 付与時・日次判定付きの定期全体リグレッション `scheduled-regression.yml` で実行する）。

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-DELIVERY-010` | `E2E` | 外部への通信・2 エンジン `file://` 互換 | Chromium と WebKit の双方で文書の読み込みから図と数式の描画までの通信とエラーを記録する | 図と数式が描画される。`file:` 以外への通信とコンソールのエラー（未同梱フォント参照エラーを含む）がない | 自動 | `NFR-001`, `NFR-008`, `NFR-009`, `ARC-DELIVERY-013`, `DD-DELIVERY-010`, `DD-DELIVERY-015` |
| `TC-DELIVERY-011` | `E2E` | フォント同梱 | Inter、Plus Jakarta Sans、Noto Sans JP、JetBrains Mono、KaTeX のフォントを読み込む | すべてローカル同梱から読み込める | 自動 | `NFR-008`, `NFR-009`, `DD-DELIVERY-011`, `DD-DELIVERY-015` |
| `TC-DELIVERY-012` | `E2E` | HTML エクスポート（保留） | `HTML` を押し、書き出された HTML を調べる | `./vendor/` への参照がなく、CDN の URL に置き換わっている | 保留（0.2.0 は HTML の書き出しを外したため実行しない。`CR-001` で見直す） | `DD-DELIVERY-012` |
| `TC-DELIVERY-013` | `E2E` | HTML の書き出しの停止 | 起動した画面のヘッダーを調べる | `HTML` ボタン（`#btn-export-html`）がない | 自動 | `FR-MERMAID-004`, `DD-DELIVERY-014` |

## 2. 配布資産・カラートーン表生成（単体テスト）

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-DELIVERY-020` | `Unit` | トーン設定のラウンドトリップとコントラスト比検証 | `node tests/build-color-tone-tables.test.cjs` により、トーン設定の読み取り・表書き出し・再読み取りの一致、コントラスト比計算、必須行欠落時の例外送出を検証する | 再読み取り・2 回目書き出しが完全一致し、不正データで適切なエラーが送出される | 自動（単体: `tests/build-color-tone-tables.test.cjs`） | `FR-WORKSPACE-004`, `NFR-008`, `DTP-003` |
| `TC-DELIVERY-021` | `Unit` | トーン一覧表・Markdown/HTML 表行解析・見本強調 | `node tests/build-color-tone-tables.test.cjs` により、基本色一覧の上下セル分割、Markdown/HTML 両形式からのセル抽出、「基にした配色」一致見本の強調表示を検証する | 基本色数・上下セル分割・強調スタイルが仕様どおりに出力される | 自動（単体: `tests/build-color-tone-tables.test.cjs`） | `FR-WORKSPACE-004`, `DTP-003` |
| `TC-DELIVERY-022` | `Unit` | 文書の静的検査（表の列の分裂・コードスパンの崩れ・リンク切れ・アンカー切れ・DD の ID） | `node tests/check-doc-quality.test.cjs` により、検査の各関数へ文字列を渡して、検出する不備と許す書き方（表の見出しの 1 列め（左上）が空、`<…>` で囲んだリンク先、コードフェンスの中、4 つのバッククォートのフェンス）、検査から外すファイルを検証する | 不備の例だけが検出され、許す書き方・コードフェンスの中・対応表のファイルの旧 ID は検出されない。リポジトリ全体では `node tools/check-doc-quality.cjs` が不備 0 件で終わる（`npm run test:static`） | 自動（単体: `tests/check-doc-quality.test.cjs`） | `DD-DELIVERY-020`, `DD-DELIVERY-021`, `ARC-DELIVERY-011` |
| `TC-DELIVERY-023` | `Unit` | ID のつながりの検査（定義と参照の集め方・構造上の誤り・つながりの欠け） | `node tests/check-traceability.test.cjs` により、参照の集め方（「・」「、」で続く 3 つめ以降の番号、範囲、NFR、別の種類・領域の ID、旧い形の ID）と、小さな文書とテストコードの一式に対する検査を検証する | 定義のない参照・二重定義・逆転した範囲・仕様にない TC が誤りとして、TC から参照されない FR・NFR・DD、DD から参照されない ARC、tests/ に書かれていない自動の TC が欠けとして検出される。確認方法が手動の TC は突き合わせから外れ、概要と詳細の 2 か所にある表の行は二重にならない。`--strict` の種類の指定（全種類・選んだ種類・不正な種類は例外）が読め、`ARC-PERFORMANCE-*` は `arc-no-dd` にならない | 自動（単体: `tests/check-traceability.test.cjs`） | `DD-DELIVERY-022`, `DD-DELIVERY-023`, `ARC-DELIVERY-012` |
| `TC-DELIVERY-024` | `Static` | 第三者ライセンス集約ファイル（`public/THIRD_PARTY_LICENSES.txt`）の網羅性と版一致 | `node tests/third-party-licenses.test.cjs` により、`public/vendor/` 同梱資産および `js/formatter.js` に束ねられる全パッケージを列挙し、`public/THIRD_PARTY_LICENSES.txt` の収録節・版番号・本文有無を検証する | 同梱対象すべてのパッケージが `node_modules` の版番号と完全一致して漏れ・重複なく収録され、各ライセンス本文が空でないこと | 自動（単体: `tests/third-party-licenses.test.cjs`） | `NFR-008`, `DD-DELIVERY-013` |

## 3. VS Code 拡張版

単体・結合テスト（`TC-DELIVERY-025`・`026`・`031`〜`035`・`037`）は `npm run test:gate`（L2 のみ: `npm run test:integration`）、模擬 Webview の E2E（`027`・`028`・`036`・`038`）は `npm test`、VS Code の実機（`029`・`030`）は `npm run test:vscode`（VS Code を取得・起動する。画面のない Linux では `xvfb-run -a` を付ける。CI 外）で確かめる。模擬 Webview は、実際の Webview と同じく `https:` の URL からアセットと文書を配り、拡張と同じ HTML（`<base>`・CSP）で開き、`acquireVsCodeApi` を送ったメッセージを記録する代わりのものにする。

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-DELIVERY-025` | `Unit` | Webview の HTML | `buildVscodePage()` で作ったひな形を `buildWebviewHtml()` に渡す | 計測を含まず、`<html data-channel="vscode">` を持つ。印が `<base>`（末尾 `/`）と CSP に置き換わり、CSP は `default-src 'none'`・`eval` 不可・`https:` の画像可で、スクリプトより前にある。印のないひな形は誤りにする | 自動（単体: `tests/vscode-extension.test.cjs`） | `FR-WORKSPACE-014`, `NFR-008`, `DD-DELIVERY-024`, `DD-DELIVERY-025` |
| `TC-DELIVERY-026` | `Unit` | 包装の manifest と版 | `stagedManifest()`・`vsixName()` と `vscode-extension/package.json` を調べる | 版は本体の `package.json` を PATCH 圧縮した版（`vscodeVersion()`）と一致する。publisher・engines・repository・license・icon・入口（`./out/extension.js`）と 5 つのコマンドを持つ | 自動（単体: `tests/vscode-extension.test.cjs`） | `FR-WORKSPACE-014`, `DD-DELIVERY-029` |
| `TC-DELIVERY-027` | `E2E` | Webview での描画・画像・CSP | 模擬 Webview を開き、`ready` を待って `sample.md`（Mermaid・相対パスの画像を含む）を送る | 既定の Visualモード・縦スクロール（`scroll`）で見出し・Mermaid の図が描かれ、相対パスの画像を文書の URL を基準に読む。`rendered`（見出し 3 つ）を返す。CSP の違反・コンソールのエラー・配布元以外への通信がない | 自動（E2E: `tests/e2e/vscode-webview.cjs`） | `FR-WORKSPACE-014`, `NFR-008`, `DD-DELIVERY-025`, `DD-DELIVERY-026`, `DD-DELIVERY-028` |
| `TC-DELIVERY-028` | `E2E` | 画面の出し分けとリンク | 027 の画面で各操作の表示を調べ、文書の中の `other.md` へのリンクを押す | 開く・保存・Lucivo 側のエディタ・表示の切り替え・更新確認・計測の設定が出ず、プレビューは出る。リンクは画面を替えず `{ type: 'openLink', href: 'other.md' }` を送る | 自動（E2E: `tests/e2e/vscode-webview.cjs`） | `FR-WORKSPACE-014`, `DD-DELIVERY-027`, `DD-DELIVERY-028` |
| `TC-DELIVERY-029` | `E2E` | VS Code 実機でプレビューを開く | VS Code で `sample.md` を開き、`lucivo.showPreviewToSide` を実行する | プレビュー（題名 `Lucivo: sample.md`）が開き、Webview の中の Lucivo が文書を描いて見出し 3 つを返す | 自動（実機: `tests/vscode-extension/suite.cjs`。`npm run test:vscode`、CI 外） | `FR-WORKSPACE-014`, `DD-DELIVERY-025`, `DD-DELIVERY-026`, `DD-DELIVERY-029` |
| `TC-DELIVERY-030` | `E2E` | VS Code 実機でエディタに追従する | 029 のあと、エディタで見出しを 1 つ書き足し、次に `other.md` をエディタに表示する | 書き足した見出しを含めて描き直し（見出し 4 つ）、文書の切り替えでは `other.md` を描く | 自動（実機: `tests/vscode-extension/suite.cjs`。`npm run test:vscode`、CI 外） | `FR-WORKSPACE-014`, `DD-DELIVERY-026`, `DD-DELIVERY-027` |
| `TC-DELIVERY-031` | `Unit` | プレリリース拡張の包装とチャネル判定 | `stagedManifest()`・`stagedNls()`・`stagedReadme()`・`vsixName()`・`canaryExtensionVersion()`・`vscodePreReleaseVersion()` と `isVscodePreReleaseVersion()` を検証する | 単一拡張 ID（`lucivo`）・`preview` 未設定・表示名は正式版と共通、README 冒頭に日英のプレリリース注意書き、`.vsix` は `Lucivo-canary-vscode-vX.Y.P.vsix`。`isVscodePreReleaseVersion()` は `Z * 10^8 + YYDDDttt` のみ true、正式版（`Z * 10^8` や旧未圧縮版）は false になる | 自動（単体: `tests/vscode-extension.test.cjs`） | `FR-WORKSPACE-015`, `DD-DELIVERY-032` |
| `TC-DELIVERY-032` | `Unit` | 版の算出 | `canaryVersion()`・`canaryPatch()`・`vscodeVersion()`・`vscodeCanaryVersion()`・`parseVersion()` に日時と版を渡し、`tools/version.cjs` を引数なし・`--canary --at`・`--vscode`・`--vscode --canary --at`・異常引数で実行する | 2026-12-13 00:47（JST）は `YYMMDDttt` が `261213032`、`YYDDDttt` が `26347032`。`正式版(Z) < プレリリース(Z) < 正式版(Z+1)` の単調増加とうるう年（366 日）を満たし、`Z = 20` の 2099 年末まで 32-bit 上限以内。`Z > 20`・対応年外・`X.Y.Z` 以外・先頭 `0`・上限超過・未知オプションは誤りにする | 自動（単体: `tests/release-tools.test.cjs`） | `FR-WORKSPACE-015`, `DD-DELIVERY-030` |
| `TC-DELIVERY-033` | `Unit` | リリースの本文 | `extractSection()`・`buildOfficialBody()`・`buildCanaryBody()` にリリースノートと版を渡し、節のない版や `--canary`（`--with-vscode` の有無）で `tools/release-body.cjs` を実行する | 該当の版の節だけを取り出し、正式版の本文は英語の案内・英語の節・`---`・日本語の案内・日本語の節の順になる。節のない版は終了コード 1。Canary の本文は表示の版・コミット・ZIP ファイル名・`/preview/` を含み、既定では `.vsix` を含まず、`includeVscode: true`（`--with-vscode`）時のみ `.vsix` の案内を含む | 自動（単体: `tests/release-tools.test.cjs`） | `FR-WORKSPACE-015`, `DD-DELIVERY-031` |
| `TC-DELIVERY-034` | `Unit` | Canary スタンドアロン版の更新確認 | `update-check.ts` に Canary の版表記を埋め込んで `resolveReleaseApiUrl()`・`extractReleaseVersion()`・`compareVersions()` を検証する | 正式版は `releases/latest` と `X.Y.Z` を、Canary は `releases?per_page=10` から `lucivo-canary-v*` プレリリースと `X.Y.P-canary` を参照し、同一 Canary ビルドは最新、より大きい `X.Y.P-canary` は更新ありと判定する | 自動（単体: `tests/release-tools.test.cjs`） | `FR-WORKSPACE-009`, `FR-WORKSPACE-015`, `DD-WORKSPACE-032` |
| `TC-DELIVERY-035` | `Integration` | Custom Editor 登録と Zen モード連動制御 | `vscode-extension/package.json` の `customEditors` と `package.nls*.json` の表示名、および `createStageZenController()` に対する開始・終了・重複通知・複数パネル・破棄時の動作を検証する | `lucivo.customPreview`（`*.md`、`priority: "option"`）が登録され、Zen モード切替は最初の発表開始時と最後の発表終了／パネル破棄時のみ 1 回ずつ実行される | 自動（単体: `tests/vscode-extension.test.cjs`） | `FR-WORKSPACE-014`, `DD-DELIVERY-033` |
| `TC-DELIVERY-036` | `E2E` | Webview の発表モード開始・終了通知 | 028 の模擬 Webview でステージ発表を開始し、`Escape` で終了する | `window.__vscodeMessages` へ `{ type: 'stageShow', active: true }` と `{ type: 'stageShow', active: false }` が順に送られる | 自動（E2E: `tests/e2e/vscode-webview.cjs`） | `FR-WORKSPACE-014`, `DD-DELIVERY-033` |
| `TC-DELIVERY-037` | `Unit` | VS Code 拡張ホスト側の表示位置連動設定と制御 | `vscode-extension/package.json` の `lucivo.syncScroll`・日英 NLS、および `createEditorSyncController()` の各モード（`cursor` / `cursorAndScroll` / `off`）転送判定・逆方向 `revealRange` 移動と呼び返し抑止を検証する | 既定は `"cursor"`（カーソル移動のみ転送・スクロールは転送しない）、`"cursorAndScroll"` で両方転送、`"off"` で双方向とも抑止される。逆方向移動時は行クランプと 400ms の呼び返し抑止が働く | 自動（単体: `tests/vscode-extension.test.cjs`） | `FR-WORKSPACE-003`, `FR-WORKSPACE-014`, `DD-DELIVERY-034` |
| `TC-DELIVERY-038` | `E2E` | Webview の双方向位置連動と設定抑止 | 模擬 Webview へ複数章の文書を送り、`revealLine` 受信・見出しシングルクリック・`syncConfig: { mode: 'off' }` 適用後の挙動を確認する | `revealLine` で該当見出し位置へスクロールし、見出しシングルクリックで `{ type: 'revealEditorLine', line }` を送る。`mode: 'off'` では正逆とも反応しない | 自動（E2E: `tests/e2e/vscode-webview.cjs`） | `FR-WORKSPACE-003`, `FR-WORKSPACE-014`, `DD-DELIVERY-034` |
| `TC-DELIVERY-039` | `E2E` | Webview のスタイル別見出し書体・Structurizr C4 図・設定表示制御 | 模擬 Webview で Structurizr DSL（2 ビュー）を含む文書を表示してビュー切替を確認し、スタイルを `circles`・`editorial` へ切り替えて見出し書体の遅延読込を確認する。さらに設定モーダルの表示制御（`[hidden]` と `.flex` の非競合）を確認する | `vendor/style-fonts/`・`js/structurizr.js`・ライセンスファイルが同梱され、厳格 CSP 下で C4 SVG 描画・ビュー切替・`has-style-font-circles`/`editorial` 適用がエラー・CSP 違反・外部通信ゼロで動作し、VS Code 専用設定のみ表示される | 自動（E2E: `tests/e2e/vscode-webview.cjs`） | `FR-WORKSPACE-014`, `FR-STRUCTURIZR-001`, `FR-STRUCTURIZR-002`, `NFR-008`, `DD-DELIVERY-025` |

## 廃止・置き換えたテストケース

現在、廃止・置き換え済みの TC はない（廃止時は ID を再利用せず本表へ記録する）。
