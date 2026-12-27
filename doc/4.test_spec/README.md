---
title: Lucivo テスト仕様 目次
description: Lucivo の 12 ドメイン＋横断 2 領域のテスト仕様一覧、L0〜L4 テストレベル定義、単体テスト案内、および E2E テストの実行方法・実装上の注意。
tags: ["Lucivo", "テスト仕様", "E2E", "単体テスト"]
---

# テスト仕様 目次

テスト仕様は、要求・アーキテクチャ・詳細設計と同じ **12 ドメイン＋横断 2 領域（`DELIVERY`・`PERFORMANCE`）** で分ける（[doc/README.md](../README.md) 4.2）。各テストケースには L0〜L4 テストレベル（`Static` / `Unit` / `Integration` / `E2E` / `Manual`）および上流 ID（`FR-*` / `NFR-*` / `ARC-*` / `DD-*` / `DTP-*`）を紐付ける。変更時の影響分析は [doc/2.ARCHITECTURE.md](../2.ARCHITECTURE.md#35-テスト構成とプロダクトテスト依存責務マップl0l3) の 3.5 節（依存・責務マップ）を 1 次起点とする。

## テストレベル定義（L0〜L4）と段階ゲート

| レベル | 識別 | 主な検証対象 | 実行コマンド（全体 / 部分） | 所要時間の目安 |
| :----- | :--- | :----------- | :-------------------------- | :------------- |
| **L0** | `Static` | 制御文字、文書品質、ID トレーサビリティ、テスト依存マップ整合、モード・トーン整合、ESLint、TypeScript 型検査、L0 単体（ライセンス） | `npm run test:static`（エイリアス `npm run lint`） | 約 10 秒 |
| **L1** | `Unit` | 純粋ロジック、パーサー、変換、計算、設定解決、境界値・異常系 | `npm run test:unit` / `node tests/run-unit.cjs --stage=L1 --domain=...` | 約 2〜3 秒（4 並列） |
| **L2** | `Integration` | モジュール間契約、バンドル内パイプライン（ELK・PDF.js・StageHost・VS Code 拡張ホスト）、疑似環境結合 | `npm run test:integration` / `node tests/run-unit.cjs --stage=L2 --domain=...` | 約 2〜4 秒（4 並列） |
| **L3** | `E2E` | 実ブラウザ（Chromium / WebKit）での主要導線、実ビルド成果物結合、実描画・レイアウト・印刷、VS Code 実機 | `npm test` / `node tests/e2e.cjs --affected <base> [head]` / `npm run test:e2e:webkit` / `npm run test:vscode` | 部分: 数秒〜2 分 / フル: 約 15〜18 分 |
| **L4** | `Manual` | 自動判定困難な美的品質・操作感・実機印刷（目視ゲラは `E2E_CAPTURE_SHOTS=1` で取得） | `E2E_CAPTURE_SHOTS=1 node tests/e2e.cjs <対象>` | 変更時のみ |

## ブランチ別 CI ゲート・定期検証（Track 1〜4）

- **Track 1（push 影響実行 `unit-push.yml` ＋ PR / リリース `e2e.yml`）**:
  - `push` 時（`unit-push.yml`）: `feature/*` / `fix/*`（OPEN PR 未作成時）および `canary` / `maintenance/*` への push ごとに `git diff` から影響 L1/L2 を自動実行（共通基盤・テスト基盤変更は全件、影響 0 件・OPEN PR 済みは重複スキップ）。全ソースファイルのマッピング網羅性は L0（`tools/check-test-map.cjs`）で常時検証する。
  - `feature/*` / `fix/*` → `canary`: L0 → L1/L2 **影響部分**（共通基盤・テスト基盤変更や `ci:full-e2e` は全件）→ Chromium 影響部分（WebKit は既定スキップ。必要時は PR ラベル `ci:webkit` / `ci:full-e2e`）。
  - `canary` → `main` / `*` → `maintenance/*`: L0 → L1/L2 **全件** → 影響部分＋主要スモークの 2 エンジン（共通基盤・ビルド・依存変更や `ci:full-e2e` は全件）。
  - `release/vX.Y.Z` → `main` / `maintenance/*`: L0 → L1/L2 **全件**（L3 スキップ）。
- **Track 2〜4（定期検証・健全性・巡回点検）**: `scheduled-regression.yml`・`scheduled-quality.yml`・9 パート巡回の閾値と運用手順は [doc/9.運用資料_定期品質チェック計画.md](../9.運用資料_定期品質チェック計画.md) を正とする。

## ドメイン別テスト仕様一覧

| ドメイン / 領域       | テスト仕様                         | 対応する詳細設計                                                  | 主なテストコード（L1/L2 単体・結合 / L3 E2E） |
| :-------------------- | :--------------------------------- | :---------------------------------------------------------------- | :-------------------------------------------- |
| `WORKSPACE`           | [workspace.md](workspace.md)       | [workspace.md](../3.sw_design_notes/features/workspace.md)        | `tests/analytics.test.cjs`, `tests/editor-features.test.cjs`, `tests/themes-and-cache.test.cjs`, `tests/render-pipeline-plan.test.cjs`, `tests/safe-math.test.cjs`, `tests/e2e/workspace.cjs` |
| `FILEIO`              | [file-io.md](file-io.md)           | [file-io.md](../3.sw_design_notes/features/file-io.md)            | `tests/url-loader.test.cjs`, `tests/text-decode-and-formatter.test.cjs`, `tests/folder-logic.test.cjs`, `tests/e2e/file-io/*.cjs` |
| `MARKDOWN`            | [markdown.md](markdown.md)         | [markdown.md](../3.sw_design_notes/features/markdown.md)          | `tests/document-model.test.cjs`, `tests/markdown-extensions.test.cjs`, `tests/e2e/markdown.cjs` |
| `MERMAID`             | [mermaid.md](mermaid.md)           | [mermaid.md](../3.sw_design_notes/features/mermaid.md)            | `tests/gitgraph-core.test.cjs`, `tests/gitgraph-command.test.cjs`, `tests/mermaid-layout.test.cjs`, `tests/mermaid-state-and-styles.test.cjs`, `tests/e2e/mermaid/*.cjs` |
| `STRUCTURIZR`         | [structurizr.md](structurizr.md)   | [structurizr.md](../3.sw_design_notes/features/structurizr.md)    | `tests/structurizr-core.test.cjs`, `tests/structurizr-edge-and-boundary.test.cjs`, `tests/e2e/structurizr.cjs` |
| `PLANTUML`            | [plantuml.md](plantuml.md)         | [plantuml.md](../3.sw_design_notes/features/plantuml.md)          | `tests/plantuml-core.test.cjs`, `tests/plantuml-layout-and-math.test.cjs`, `tests/e2e/plantuml.cjs` |
| `PDF2MD`              | [pdf2md.md](pdf2md.md)             | [pdf2md.md](../3.sw_design_notes/features/pdf2md.md)              | `tests/pdf2md-core.test.cjs`, `tests/pdf2md-unit-and-edge.test.cjs`, `tests/e2e/pdf2md.cjs`, `tests/vscode-extension/suite.cjs` |
| `VISUAL`              | [visual.md](visual.md)             | [visual.md](../3.sw_design_notes/features/visual.md)              | `tests/plot-core.test.cjs`, `tests/themes-and-cache.test.cjs`, `tests/page-fit-geometry.test.cjs`, `tests/ui-visual-and-assets.test.cjs`, `tests/e2e/visual/*.cjs` |
| `STAGE`               | [stage.md](stage.md)               | [stage.md](../3.sw_design_notes/features/stage.md)                | `tests/stage-host.test.cjs`, `tests/e2e/stage/*.cjs` |
| `PRESENTMODE`         | [modes/README.md](modes/README.md) | [modes/README.md](../3.sw_design_notes/features/modes/README.md)  | `tests/museum-walk-core.test.cjs`, `tests/e2e/present-modes.cjs`, `tests/e2e/modes/*.cjs` |
| `I18N`                | [i18n.md](i18n.md)                 | [i18n.md](../3.sw_design_notes/features/i18n.md)                  | `tests/build-html-pages.test.cjs`, `tests/i18n.test.cjs`, `tests/e2e/i18n.cjs` |
| `DIFF`                | [diff.md](diff.md)                 | [diff.md](../3.sw_design_notes/features/diff.md)                  | `tests/diff-engine.test.cjs`, `tests/github-diff-url.test.cjs`, `tests/vscode-diff-host.test.cjs`, `tests/e2e/diff.cjs` |
| `DELIVERY`（横断）    | [delivery.md](delivery.md)         | [delivery.md](../3.sw_design_notes/features/delivery.md)          | `tests/build-color-tone-tables.test.cjs`, `tests/check-doc-quality.test.cjs`, `tests/check-traceability.test.cjs`, `tests/third-party-licenses.test.cjs`, `tests/vscode-extension.test.cjs`, `tests/style-pack-cache.test.cjs`, `tests/release-tools.test.cjs`, `tests/e2e/delivery.cjs`, `tests/e2e/vscode-webview.cjs` |
| `PERFORMANCE`（横断） | [performance.md](performance.md)   | [workspace.md](../3.sw_design_notes/features/workspace.md), [markdown.md](../3.sw_design_notes/features/markdown.md) | `tests/e2e/performance/*.cjs` |

- 旧 TC ID との対応表: [tc-id-migration.md](tc-id-migration.md)
- 実行時コンソールエラーガード: 各 E2E スイートでは、`page.consoleErrors` を監視し、エラー検出時のみ `TC-<DOMAIN>-CONSOLE` として失敗を記録する（正常時は出力されないガード用識別子）。

## 開発・CI ツールの単体テスト（`npm run test:unit` / `test:node` 対象）

以下のファイルは、製品機能（`FR-*`）ではなく開発支援ツール・CI 制御の自己テストであるため、製品 TC ID（`TC-*`）を割り当てず、`npm run test:unit`（L1）で常時検証する。

| テストファイル | 検証対象 |
| :------------- | :------- |
| [tests/align-tables.test.cjs](../../tests/align-tables.test.cjs) | Markdown 表整形ツール（`agents-support-tools/md-table-align/align-tables.cjs`）の列揃え・エスケープ・コードブロック保護 |
| [tests/check-ci-changes.test.cjs](../../tests/check-ci-changes.test.cjs) | CI 計画判定（`tools/check-ci-changes.cjs`）の純文書判定・ブランチ別ゲート・ラベル・増分スキップ |
| [tests/resolve-affected-suites.test.cjs](../../tests/resolve-affected-suites.test.cjs) | 影響スイート・単体テスト算出（`tools/resolve-affected-suites.cjs`）の純文書/非配布ツール判定・`--stage`/`--level`・ドメイン解決 |
| [tests/check-test-map.test.cjs](../../tests/check-test-map.test.cjs) | テスト依存マップ整合検査（`tools/check-test-map.cjs`・`tools/test-impact-map.cjs`）の単一正本・ADS 3.5・L0〜L2 排他分割 |
| [tests/check-scheduled-gate.test.cjs](../../tests/check-scheduled-gate.test.cjs) | Track 2/3 日次変更規模ゲート（`tools/check-scheduled-gate.cjs`）の累積差分・閾値・実実行 success 回探索 |
| [tests/check-architecture-health.test.cjs](../../tests/check-architecture-health.test.cjs) | Track 3 アーキテクチャ健全性計測（`tools/check-architecture-health.cjs`）の循環依存・境界違反・既知ベースライン判定 |
| [tests/quality-patrol-brief.test.cjs](../../tests/quality-patrol-brief.test.cjs) | Track 4 巡回ブリーフ（`tools/quality-patrol-brief.cjs`）の 9 パート生成・ソース網羅性・文書実在性 |
| [tests/quality-gate-criteria.test.cjs](../../tests/quality-gate-criteria.test.cjs) | テストレベル別の客観メトリクス判定基準（`tests/helpers/quality-gate-criteria.cjs`）の `OK` / `WARN` / `要改善` / `FAIL` 判定・Markdown 出力 |
| [tests/check-safe-division.test.cjs](../../tests/check-safe-division.test.cjs) | 安全除算・falsy 数値変換チェッカー（`tools/check-safe-division.cjs`）の動的除算検知・抑制コメント・ベースライン超過判定 |

## 実行方法

- 初期設定: リポジトリ直下で `npm install` と `npx playwright install chromium`（Safari 相当の WebKit も手元で回す場合は `npx playwright install webkit`）を実行する。
- 下位ゲート（L0→L1→L2）: `npm run test:gate` で L0（`npm run test:static` / `npm run lint`）・L1（`npm run test:unit`）・L2（`npm run test:integration`）を Fail-Fast 順に実行する。Node テスト全件一括は `npm run test:node`、部分実行は `node tests/run-unit.cjs --stage=L1|L2 --domain=<DOMAIN>` または `--affected <base> [head]`（一覧確認は `--list`）。
- 自動確認（E2E）: リポジトリ直下で `npm test`（`node tests/e2e.cjs`）を実行する。`pretest` が Web 版・スタンドアロン版・VS Code 拡張版をビルドし、`dist/index.html`（`file://`）および `public/`（ローカル HTTP サーバー）で検証する。Safari 相当（WebKit）は `npm run test:e2e:webkit`（`--browser=webkit --webkit-suites-only --out-dir=work/test-webkit`）で Windows / macOS / Linux 共通実行できる。
- E2E 部分実行・一覧: `node tests/e2e.cjs --affected <base> [head]`、`node tests/e2e.cjs --domain=<DOMAIN>`、`node tests/e2e.cjs <スイート名または TC ID>`（未ビルドでの一覧確認は `--list`）。`work/test/results.json`（または `--out-dir` 先）は該当 TC の結果だけが差分更新される。
- 健全性計測・巡回ブリーフ: `npm run check:arch -- --strict`（Track 3）、`npm run patrol:brief -- --list` / `--part <1..9>`（Track 4）。
- 出力: `work/test/results.json`（TC ごとの合否と詳細）、`work/test/metrics.json`・`work/test/summary.md`（ブラウザ種別・合否集計・客観メトリクス判定サマリー・Feature 別観点・不合格診断・所要時間上位スイート）、`work/test/shots/`（`E2E_CAPTURE_SHOTS=1` 指定時の図・ゲラ画像）。Unit/Integration の `--report-dir` / `--coverage` 出力（`report.json`・`summary.md`）にも同一基準の判定サマリー（`.claude/skills/test/references/metrics-criteria.md`）を出力する。いずれも git 管理外。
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
