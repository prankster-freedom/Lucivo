---
title: Lucivo テスト仕様 目次
description: Lucivo の 11 ドメイン＋横断 2 領域のテスト仕様一覧、L0〜L4 テストレベル定義、単体テスト案内、および E2E テストの実行方法・実装上の注意。
tags: ["Lucivo", "テスト仕様", "E2E", "単体テスト"]
---

# テスト仕様 目次

テスト仕様は、要求・アーキテクチャ・詳細設計と同じ **11 ドメイン＋横断 2 領域（`DELIVERY`・`PERFORMANCE`）** で分ける（[doc/README.md](../README.md) 4.2）。各テストケースには L0〜L4 テストレベル（`Static` / `Unit` / `Integration` / `E2E` / `Manual`）および上流 ID（`FR-*` / `NFR-*` / `ARC-*` / `DD-*` / `DTP-*`）を紐付ける。変更時の影響分析は [doc/2.ARCHITECTURE.md](../2.ARCHITECTURE.md#35-テスト構成とプロダクトテスト依存責務マップl0l3) の 3.5 節（依存・責務マップ）を 1 次起点とする。

## テストレベル定義（L0〜L4）と段階ゲート

| レベル | 識別 | 主な検証対象 | 実行コマンド（全体 / 部分） | 所要時間の目安 |
| :----- | :--- | :----------- | :-------------------------- | :------------- |
| **L0** | `Static` | 制御文字、文書品質、ID トレーサビリティ、テスト依存マップ整合、モード・トーン整合、ESLint、TypeScript 型検査 | `npm run lint`（静的検査部） | 約 10 秒 |
| **L1** | `Unit` | 純粋ロジック、パーサー、変換、計算、設定解決、境界値・異常系 | `npm run test:unit` / `node tests/run-unit.cjs <キーワードまたは--domain=...>` | 約 5〜8 秒（4 並列） |
| **L2** | `Integration` | モジュール間契約、バンドル内パイプライン（ELK・PDF.js・StageHost・VS Code 拡張ホスト）、疑似環境結合 | `npm run test:unit` / `node tests/run-unit.cjs <キーワードまたは--domain=...>` | L1 と一括実行 |
| **L3** | `E2E` | 実ブラウザ（Chromium / WebKit）での主要導線、実ビルド成果物結合、実描画・レイアウト・印刷、VS Code 実機 | `npm test` / `node tests/e2e.cjs <スイート名またはTC ID>` / `npm run test:vscode` | 部分: 数秒〜1 分 / フル: 目視スクショ分離で大幅短縮 |
| **L4** | `Manual` | 自動判定困難な美的品質・操作感・実機印刷（目視ゲラは `E2E_CAPTURE_SHOTS=1` で取得） | `E2E_CAPTURE_SHOTS=1 node tests/e2e.cjs <対象>` | 変更時のみ |

## ドメイン別テスト仕様一覧

| ドメイン / 領域       | テスト仕様                         | 対応する詳細設計                                                  | 主なテストコード（L1/L2 単体・結合 / L3 E2E） |
| :-------------------- | :--------------------------------- | :---------------------------------------------------------------- | :-------------------------------------------- |
| `WORKSPACE`           | [workspace.md](workspace.md)       | [workspace.md](../3.sw_design_notes/features/workspace.md)        | `tests/analytics.test.cjs`, `tests/editor-features.test.cjs`, `tests/themes-and-cache.test.cjs`, `tests/e2e/workspace.cjs` |
| `FILEIO`              | [file-io.md](file-io.md)           | [file-io.md](../3.sw_design_notes/features/file-io.md)            | `tests/url-loader.test.cjs`, `tests/text-decode-and-formatter.test.cjs`, `tests/folder-logic.test.cjs`, `tests/e2e/file-io/*.cjs` |
| `MARKDOWN`            | [markdown.md](markdown.md)         | [markdown.md](../3.sw_design_notes/features/markdown.md)          | `tests/document-model.test.cjs`, `tests/markdown-extensions.test.cjs`, `tests/e2e/markdown.cjs` |
| `MERMAID`             | [mermaid.md](mermaid.md)           | [mermaid.md](../3.sw_design_notes/features/mermaid.md)            | `tests/gitgraph-core.test.cjs`, `tests/gitgraph-command.test.cjs`, `tests/mermaid-layout.test.cjs`, `tests/e2e/mermaid/*.cjs` |
| `STRUCTURIZR`         | [structurizr.md](structurizr.md)   | [structurizr.md](../3.sw_design_notes/features/structurizr.md)    | `tests/structurizr-core.test.cjs`, `tests/e2e/structurizr.cjs` |
| `PLANTUML`            | [plantuml.md](plantuml.md)         | [plantuml.md](../3.sw_design_notes/features/plantuml.md)          | `tests/plantuml-core.test.cjs`, `tests/e2e/plantuml.cjs` |
| `PDF2MD`              | [pdf2md.md](pdf2md.md)             | [pdf2md.md](../3.sw_design_notes/features/pdf2md.md)              | `tests/pdf2md-core.test.cjs`, `tests/e2e/pdf2md.cjs`, `tests/vscode-extension/suite.cjs` |
| `VISUAL`              | [visual.md](visual.md)             | [visual.md](../3.sw_design_notes/features/visual.md)              | `tests/plot-core.test.cjs`, `tests/themes-and-cache.test.cjs`, `tests/e2e/visual/*.cjs` |
| `STAGE`               | [stage.md](stage.md)               | [stage.md](../3.sw_design_notes/features/stage.md)                | `tests/stage-host.test.cjs`, `tests/e2e/stage/*.cjs` |
| `PRESENTMODE`         | [modes/README.md](modes/README.md) | [modes/README.md](../3.sw_design_notes/features/modes/README.md)  | `tests/museum-walk-core.test.cjs`, `tests/e2e/present-modes.cjs`, `tests/e2e/modes/*.cjs` |
| `I18N`                | [i18n.md](i18n.md)                 | [i18n.md](../3.sw_design_notes/features/i18n.md)                  | `tests/build-html-pages.test.cjs`, `tests/i18n.test.cjs`, `tests/e2e/i18n.cjs` |
| `DELIVERY`（横断）    | [delivery.md](delivery.md)         | [delivery.md](../3.sw_design_notes/features/delivery.md)          | `tests/build-color-tone-tables.test.cjs`, `tests/check-doc-quality.test.cjs`, `tests/check-traceability.test.cjs`, `tests/third-party-licenses.test.cjs`, `tests/vscode-extension.test.cjs`, `tests/style-pack-cache.test.cjs`, `tests/release-tools.test.cjs`, `tests/e2e/delivery.cjs`, `tests/e2e/vscode-webview.cjs` |
| `PERFORMANCE`（横断） | [performance.md](performance.md)   | [workspace.md](../3.sw_design_notes/features/workspace.md), [markdown.md](../3.sw_design_notes/features/markdown.md) | `tests/e2e/performance/*.cjs` |

- 旧 TC ID との対応表: [tc-id-migration.md](tc-id-migration.md)
- 実行時コンソールエラーガード: 各 E2E スイートでは、`page.consoleErrors` を監視し、エラー検出時のみ `TC-<DOMAIN>-CONSOLE` として失敗を記録する（正常時は出力されないガード用識別子）。

## 開発・CI ツールの単体テスト（`npm run test:unit` 対象）

以下のファイルは、製品機能（`FR-*`）ではなく開発支援ツール・CI 制御の自己テストであるため、製品 TC ID（`TC-*`）を割り当てず、`npm run lint`（`npm run test:unit`）で常時検証する。

| テストファイル                                                                         | 検証対象 |
| :------------------------------------------------------------------------------------- | :------- |
| [tests/align-tables.test.cjs](../../tests/align-tables.test.cjs)                       | Markdown 表整形ツール（`agents-support-tools/md-table-align/align-tables.cjs`）の列揃え・エスケープ・コードブロック保護 |
| [tests/check-ci-changes.test.cjs](../../tests/check-ci-changes.test.cjs)               | CI 変更判定（`tools/check-ci-changes.cjs`）のドキュメントパス判定・リリース PR 判定 |
| [tests/resolve-affected-suites.test.cjs](../../tests/resolve-affected-suites.test.cjs) | 影響スイート・単体テスト算出（`tools/resolve-affected-suites.cjs`）の部分実行・全実行フォールバック・モード対応 |
| [tests/check-test-map.test.cjs](../../tests/check-test-map.test.cjs)                   | テスト依存マップ整合検査（`tools/check-test-map.cjs`・`tools/test-impact-map.cjs`）の単一正本・ADS 3.5 一致確認 |

## 実行方法

- 初期設定: リポジトリ直下で `npm install` と `npx playwright install chromium`（Safari 相当の WebKit も手元で回す場合は `npx playwright install webkit`）を実行する。
- 自動確認（E2E）: リポジトリ直下で `npm test`（`node tests/e2e.cjs`）を実行する。`npm test` の前処理（`pretest`）が Web 版・スタンドアロン版・VS Code 拡張版をビルドし、`dist/index.html` を `file://` で開いて Chromium（Playwright）で確認する。Safari 相当（WebKit）の検証は `E2E_BROWSER=webkit E2E_WEBKIT_SUITES_ONLY=1 E2E_OUT_DIR=work/test-webkit node tests/e2e.cjs` で実行する（CI では `test` と `test-webkit` の 2 ジョブを並列実行する。`ARC-DELIVERY-013`）。Web 版のテストは `public/` を手元のサーバーで配る。`node tests/e2e.cjs` を直接実行するときは、先に `npm run pretest`（または必要なチャネルビルド）を実行する。
- 部分実行: 特定の機能やテストケースだけを確かめるときは、`node tests/e2e.cjs <スイート名または TC ID>` を実行する（例: `node tests/e2e.cjs TC-WORKSPACE-035`、`E2E_BROWSER=webkit node tests/e2e.cjs testStructurizr`）。`work/test/results.json`（または `E2E_OUT_DIR` 配下）は、該当する TC の結果だけが差分更新される。
- 単体テスト・静的検査: `npm run lint` で、制御文字・見えない空白の検査、文書の静的検査（`tools/check-doc-quality.cjs`。`TC-DELIVERY-022`）、ID のつながりの検査（`tools/check-traceability.cjs --strict=tc-no-impl,arc-no-dd,no-tc`。`TC-DELIVERY-023`）、テスト依存マップ整合検査（`tools/check-test-map.cjs`）、モード整合性検査、トーン整合性検査、ESLint、TypeScript 型検査、`npm run test:unit`（Node 単体・結合テスト）を一括実行する。
- 出力: `work/test/results.json`（TC ごとの合否と詳細）、`work/test/summary.md`（ブラウザ種別・合否集計・不合格診断・所要時間上位スイートの Markdown サマリー）、`work/test/shots/`（`E2E_CAPTURE_SHOTS=1` 指定時の図・ゲラ画像）。いずれも git 管理外。
- 目視確認: 「確認方法」が目視の TC は、`E2E_CAPTURE_SHOTS=1 node tests/e2e.cjs <対象>` で `work/test/shots/` の画像を生成して確認する（全 34 モードの図表描画を回す場合は `E2E_ALL_STYLES=1` を併用）。

## E2E テスト実装上の注意（`tests/e2e.cjs`）

[tests/e2e.cjs](../../tests/e2e.cjs) は Playwright（Chromium および WebKit）で `dist/index.html`（`file://`）および `public/`（ローカル HTTP サーバー）を検証するランナーである。リポジトリが `"type": "module"` の場合は拡張子を区別する必要があるため、CommonJS の `.cjs` としている。

- **`samples/notation_sample.md` への依存**: 図の並び（1 つ目がフローチャート）、数式・フロントマター・大きな図の内容や個数を前提にした判定がある。`samples/notation_sample.md` を変えたら、テストの判定とテスト仕様も見直す（新規テストは原則としてテスト専用フィクスチャで自己完結させる）。
- **`samples/visual-sample.md` への依存**: `STAGE`（旧 `TC-LIGHT-*` / `TC-SHOW-*`）は章番号と図の並び（9 章のフローチャートが 1 つ目、シーケンス図が 4 つ目）を前提にしている。`TC-VISUAL-023` は全スラブの雛形の並び（16 章が用語集、17 章がコールアウト）を、`TC-WORKSPACE-014` は 13・14 章の見出しを照合する。発表のシーン数は定数 `SHOWCASE_SCENES`（表紙＋前書き＋章の数）1 か所で持つため、章を増減したらこの定数を直す。
- **ページ内で実行する関数**: `inspect*` の関数は `page.evaluate` でページ内で実行する。Node.js の変数は参照できないため、必要な値は引数で渡す。
- **アプリのグローバルへの依存**: `state`、`renderApp`、`lastLoadedMarkdown`、`followedKey`（追従の鍵）、`#telemetry-status` の文言、`LucivoStage` を直接参照している（[workspace.md](../3.sw_design_notes/features/workspace.md) と [stage.md](../3.sw_design_notes/features/stage.md) の「実装上の注意」）。
- **印刷の確認**: `page.pdf()` は印刷の CSS で出力する。ただし `page.emulateMedia({ media: 'screen' })` を明示した後は画面の CSS で出力されるため、印刷の CSS を調べた後は `media: null` に戻してから PDF を作る（`TC-VISUAL-064`）。ページ数と用紙の向きは `inspectPdf()` で PDF の文字列から読む。
- **スクロールの確認**: 編集位置への追従（`TC-WORKSPACE-013`, `014`）は、動きを減らす設定（`reducedMotion: 'reduce'`）で開き、スクロールを即座に終えてから位置を調べる。スムーズスクロールのままでは、長い距離で 1.5 秒ほどかかり、途中の位置を読む。
- **スタイルの選択**: スタイルバーは Visualモードのときだけ表示されるため、テストでスタイルを選ぶときは `selectVisualStyle()`（先に Visualモードにしてからスタイルのボタンを押す）を使う。高速モードからモードとスタイルを同時に切り替える操作は、キーボードの `1`〜`7` で確かめる（`TC-WORKSPACE-011`, `020`）。
- **色の明るさ**: ページの中では色の文字列だけを集め、明るさはテスト側の `luminance()` で計算する。関数をページへ文字列で渡して `eval` する書き方はしない。
- **後片付けの確認**: 構文エラーの図（`TC-MERMAID-015`）は、プレビューの表示だけでなく、`body` の直下に Mermaid の一時的な要素が残らないことまで確かめる。
- **ページ区切り用途の寸法**: ページ区切り 4 用途（`slide`: `992px`、`a4-portrait-1col` / `a4-portrait-2col`: `760px`、`a4-landscape-2col`: `1152px`）は、画面幅や縦横比によらず用途ごとの固定基準幅で組み、`transform` で拡縮して表示する（`DD-VISUAL-115`）。本文のあふれ・余白など、ページの中の寸法は、画面の座標（`getBoundingClientRect()`）の差を倍率（見た目の幅 ÷ `offsetWidth`）で割り、組みの px で比べる。画面の px のまま組みの余白（`--page-pad-y` など）と比べると、倍率の分だけ判定がずれる。画面幅に応じたコンテナクエリやレスポンシブ折り返しを確かめるときは、誌面を縦スクロール（`scroll`）に切り替えて測る。
- **光の確認**: 時刻で変わる光は `LucivoStage.seekLights()` で止めてから調べる。止めずに撮影すると、画像が実行のたびに変わる。
- **出力の上書き**: 実行すると `work/test/` を上書きする。前回の出力を残す場合は、実行前に別のフォルダへ移す（`test` スキル）。
- **タイムアウトと部分実行**: 各スイートには既定 90 秒の上限（`SUITE_TIMEOUT_MS`）を設け、重いスイートは `SUITES` の `timeoutMs` で個別に延ばす（実値は `tests/e2e.cjs` の `SUITES` 定義および `tests/e2e/modes/*.cjs` を正とする）。WebKit の並列実行時は自動で 1.5 倍とする。1 つのスイートが例外・タイムアウトで止まっても残りのスイートは実行し、`RUNTIME <スイート名>` を失敗として記録する。
- **並列実行と `serial: true`**: スイートは 1 つのブラウザ上で並列実行する（既定ワーカー数は `min(3, CPU数 - 1)`、WebKit は上限 2、環境変数 `E2E_WORKERS` で上書き可）。時間を測るスイート（`testStartupAndCache`・`testPerfBudget`・`testPerfOptimizations`）と、アニメーションの終わりやフレーム進行を測るスイート（`testSignalLight`・`testStageShow`・`testMuseumWalkRamp`）は `serial: true` とし、並列分が終わった後に 1 つずつ流す。記録（`record()`）は `AsyncLocalStorage` でスイート名を保持し、第 2 引数 `ok` の boolean 型ガードで偽陰性を防ぐ。
