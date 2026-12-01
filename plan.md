# Lucivo v1.0.0 作業計画書（進捗管理）

- **最終更新**: 2026-12-02 08:22 JST
- **ベース版**: `0.20.0`（`main` 先頭: PR `#544` マージ後 `48d014a`、オープン PR 0 件）
- **リリース刻み方**: 案 A（段階的昇格: フェーズ・小単位で `main` へ順次自動 FF マージ。`release/*` は全条件達成後に実施）

## 確定方針（2026-12-02 07:38 JST ユーザー確定事項）
- **`#421`（ミュージアム・ウォーク縦欠け）**: 実機で再発なし確認のため **クローズ済み**。
- **`#240`（Web 版 Mermaid 分割読込）**: 先行計測スパイク完了のうえ、v1.0.0 では現行 UMD 据え置き（案 A）とし **`version 1.1.0` へ移動済み**。
- **`#163`（`markdownlint` 依存 `katex` 脆弱性）**: 配布物に実害なしのため **`version 1.0.1` へ移動済み**（v1.0.0 リリース直前に上流解消を再確認）。なお開発依存 `eslint` 配下の `minimatch` High 3 件は PR `#544` にて **`11.0.10` 更新・解消済み**。
- **`#474`（OneDrive 共有リンク対応検討）**: `1.0.0` スコープ外（`1.1.0` 以降）。
- **`#495`（`no-tc` 残 5 件と `--strict=no-tc`）**: PR `#544` にて残 3 件の自動テスト追加・2 件の設計規約分離・`npm run lint` への `--strict=no-tc` 追加を完了し **クローズ済み**。
- **`#395`（Safari 相当 WebKit E2E・正式サポート化）**: v1.0.0 対象（案 A）で確定。主要スイート群を別ジョブ `test-webkit` で実行し、`showOpenFilePicker` / CDP タッチ依存テストは Chromium 限定またはフォールバック試験へ分岐、`FR-FILEIO-014`（外部更新自動反映）は Chromium 限定と仕様書・`README.md` に明記、`word-break: auto-phrase` は Chromium の漸進的強化として WebKit E2E では非対応許容とする。
- **CodeQL Alert `#27`**（`src/ts/ui/url-loader.ts:489` `js/request-forgery` Critical）: クライアント `fetch()`（`credentials: 'omit'`・`DD-FILEIO-070` 記載済み）のため False positive として Dismiss 判断を **ユーザー確認待ち**（他 22 件は解消済み）。

## 推奨実行順（`version 1.0.0` 残 4 件）
以下を上から直列で実施する（複数 PR の同時オープン禁止）。

1. **`#488`: `stage.js` を `StageHost` 契約へ分離**（`swe2` → `swe3` → `test`、難易度: 高・推奨モデル: 上位）— **計画・`swe2` 設計案提示済み、ユーザー承認待ち**
2. **`#522`: Structurizr `dynamic` ビュー（相互作用フロー図）対応**（`swe1`〜`test`、難易度: 高・推奨モデル: 上位）
3. **`#523`: Structurizr `deploymentEnvironment` / `deployment` ビュー対応**（`#522` 完了後に直列、難易度: 高・推奨モデル: 上位）
4. **`#395`: WebKit E2E（`test-webkit` ジョブ）追加＋対応ブラウザ仕様明記**（`swe1`〜`test`、難易度: 高・推奨モデル: 上位）
5. **リリース最終関門**: CodeQL Alert `#27` の最終扱い確認、`#163` 上流解消有無の直前確認後、**ユーザーからの明示指示を受けてから** `release/v1.0.0` ブランチ作成・`/self-approve` を実施（勝手に出荷しない）。

## 全 22 件ステータス表

| Phase | Issue  | タイトル                                      | 状態                       | 担当・備考                               |
| :---- | :----- | :-------------------------------------------- | :------------------------- | :--------------------------------------- |
| 0     | `#513` | `test` スキルへ機能 NG / 性能 NG 区別を反映   | **完了**                   | PR `#534` (02:35 JST マージ)             |
| 0     | `#515` | 日本語・JST 違反防止 Stop フック追加          | **完了**                   | PR `#534` (02:35 JST マージ)             |
| 1a    | `#532` | `tools/`・`tests/` CodeQL High 4 件解消       | **完了**                   | PR `#535` (03:16 JST マージ)             |
| 1a    | `#531` | Actions ワークフロー CodeQL 3 件解消          | **完了**                   | PR `#535` (03:16 JST マージ)             |
| 1a    | (衛生) | `npm audit` `cross-spawn` Critical 解消       | **完了**                   | PR `#535` (`7.0.6 -> 7.1.2`, Critical 0) |
| -     | (`Ref #513`) | `TC-WORKSPACE-035` スクロール待機修正   | **完了**                   | PR `#536` (03:23 JST マージ)             |
| 1b    | `#530` | `src/ts/` 正規表現・乱数 CodeQL High 5 件解消 | **完了**                   | PR `#537` (04:16 JST マージ、5/5 解消)   |
| 1b    | `#529` | `assetUrl`・`applyStaticI18n` DOM XSS High 10 件解消 | **完了**            | PR `#537` (04:16 JST マージ、10/10 解消) |
| 1b    | `#528` | `fetchMarkdownFromUrl` SSRF Critical 1 件対応 | **完了（アラート1件確認待ち）** | PR `#537` (04:16 JST マージ)。`credentials: 'omit'` + `DD-FILEIO-070` 根拠追記。Open Alert `#27`（旧 `#4`、`url-loader.ts:489`）のみユーザー確認後 Dismiss 判断 |
| 2     | `#489` | `ui/state.ts` 責務分離・`runtime` 型付け      | **完了**                   | PR `#542` (05:33 JST マージ)             |
| 2     | `#490` | `file-menu.ts`/`folder-browser.ts` 循環依存解消 | **完了**                 | PR `#543` (05:59 JST マージ)             |
| 2     | `#488` | `stage.js` を `StageHost` 契約へ分離          | **計画・`swe2` 案提示済み（承認待ち）** | `swe2`→`swe3`→`test`        |
| 3     | `#527` | 数式補足グラフ: `cases`・初等関数拡充         | **完了**                   | PR `#539` (04:42 JST マージ)             |
| 3     | `#522` | Structurizr: `dynamic` ビュー対応             | 未着手                     | 上位モデル・大型                         |
| 3     | `#523` | Structurizr: `deployment` ビュー対応          | 未着手                     | `#522` 後直列・大型                      |
| 4     | `#385` | ミュージアム・ウォーク画像含む壁パーツ計測修正 | **完了**                  | PR `#540` (04:54 JST マージ)             |
| 4     | `#387` | 広間流れ図ノード層の額縁はみ出し修正          | **完了**                   | PR `#541` (05:09 JST マージ)             |
| 4     | `#389` | 壁小見出し 1〜2 字落ち折り返し改善            | **完了**                   | PR `#541` (05:09 JST マージ)             |
| 4     | `#421` | 門題名・壁文字の縦欠け／実機非表示            | **完了（クローズ）**       | 実機（Pixel 7 Pro）で再発なし確認（2026-12-02 07:38 JST クローズ） |
| 4     | `#130` | 発表モード共通関門 `TC-MODE-003` 強化検討     | **完了**                   | PR `#541` (05:09 JST マージ)             |
| 5     | `#240` | Web 版 Mermaid 図種別分割読込                 | **`version 1.1.0` へ延期** | スパイク完了。v1.0.0 は UMD 据え置き（案 A）確定 |
| 5     | `#395` | Safari 相当 (WebKit) E2E 追加・正式サポート化 | **方針確定・未実装**       | v1.0.0 対象（案 A: `test-webkit` 別ジョブ＋非互換仕様明記） |
| 5     | `#495` | `no-tc` 43 件仕分け・`--strict=no-tc` 判断    | **完了（クローズ）**       | PR `#538`・`#544` (08:19 JST マージ) で全解消＋`--strict=no-tc` 有効化 |
| 5     | `#163` | `markdownlint` 依存 `katex` 脆弱性（保留）    | **`version 1.0.1` へ延期** | 配布物実害なし。開発依存 `minimatch` は PR `#544` で `11.0.10` 更新済み |

## PR 実行ログ

- **PR `#534`** (`#513`, `#515`): `feature/Gemini-test-skill-and-stop-hook` → `main` 自動 FF マージ完了（2026-12-02 02:35 JST）
- **PR `#535`** (`#532`, `#531`, `cross-spawn`): `feature/Gemini-codeql-tools-workflows` → `main` 自動 FF マージ完了（2026-12-02 03:16 JST）
- **PR `#536`** (`TC-WORKSPACE-035`, `Ref #513`): `feature/Gemini-fix-tc-workspace-035` → `main` 自動 FF マージ完了（2026-12-02 03:23 JST）
- **PR `#537`** (`#530`, `#529`, `#528`): `feature/Gemini-codeql-product-security` → `main` 自動 FF マージ完了（2026-12-02 04:16 JST、初回 CI タイムアウト分析→2 回目で PASS、CodeQL 15/16 解消・残 Alert `#27`）
- **PR `#538`** (`Ref #495`): `feature/Gemini-traceability-triage` → `main` 自動 FF マージ完了（2026-12-02 04:22 JST、`no-tc` 43→5 件）
- **PR `#539`** (`#527`): `feature/Gemini-math-plot-expansion` → `main` 自動 FF マージ完了（2026-12-02 04:42 JST）
- **PR `#540`** (`#385`): `feature/Gemini-mw-image-measure` → `main` 自動 FF マージ完了（2026-12-02 04:54 JST）
- **PR `#541`** (`#389`, `#387`, `#130`, `Ref #513`): `feature/Gemini-mw-polish-and-gate` → `main` 自動 FF マージ完了（2026-12-02 05:09 JST）
- **PR `#542`** (`#489`): `feature/Gemini-refactor-ui-state` → `main` 自動 FF マージ完了（2026-12-02 05:33 JST）
- **PR `#543`** (`#490`): `feature/Gemini-refactor-fileio-deps` → `main` 自動 FF マージ完了（2026-12-02 05:59 JST）
- **PR `#544`** (`#495`, `minimatch`): `feature/Gemini-traceability-and-minimatch` → `main` 自動 FF マージ完了（2026-12-02 08:19 JST、`no-tc` 0 件化・`--strict=no-tc` 有効化・`minimatch` `11.0.10` 更新）

## 先行スパイク・テスト改善メモ

### `#513` テスト基盤改善（PR `#536` および Batch 2-A）
- **`TC-WORKSPACE-035`（`show-and-pointer.cjs`）**: 固定短時間待ちによる CI 負荷遅延時の取り違えを廃止し、2 段階待機 `pressAndSettle()`（移動開始待ち→800ms 安定＋`!dataset.pageFit`）＋状態遷移 `waitForFunction` へ修正。
- **`testMuseumWalk` スイート分割（`tests/e2e/modes/museum-walk.cjs`）**: PR `#537` 初回 CI で全スイート 1.5〜1.8 倍遅延により 420s タイムアウトが発生したため、独立コンテキストで完結する `TC-PRESENTMODE-111`〜`114`, `118`, `119` を `testMuseumWalkFeatures`（`timeoutMs: 240000`）へ分離（ローカル 6/6 PASS, 85.5s）。

### `#240` Web 版 Mermaid 図種別分割読込の実測（2026-12-02 JST）
- **構成比較**:
  - 現行 1 ファイル UMD (`public/vendor/mermaid.min.js`): **5,537,838 bytes**（1 ファイル）
  - ESM 分割 (`node_modules/mermaid/dist/mermaid.esm.min.mjs` + `chunks/mermaid.esm.min/`): チャンク **210 ファイル（計 24,638,109 bytes）**
- **ローカル実測値（Playwright Chromium）**:
  - **UMD (`mermaid.min.js`)**: `flowchart` 初回描画 **687 ms**（読込 80 ms, 5.54 MB）／`sequence` **845 ms**（読込 79 ms, 5.54 MB）／`notation_sample.md`（多図種）**3,063 ms**（読込 104 ms, 5.54 MB）
  - **ESM (`mermaid.esm.min.mjs`)**: `flowchart` 初回描画 **473 ms**（29 `.mjs` リクエスト, **2,493,370 bytes**, 55% 減）／`sequence` **112 ms**（22 `.mjs` リクエスト, **864,623 bytes**, 84% 減）
- **所見**: 転送量（55〜84% 減）と単一図種の初回評価時間（特に sequence 845ms → 112ms）には明確な改善がある一方、210 ファイルの同梱管理・`EXPORT_URLS`（HTML エクスポート時の外部 ESM/UMD 参照）・20〜30 リクエスト発生時の高レイテンシ回線での影響について `swe2` 判断が必要。

### `#395` Safari 相当（WebKit）棚卸し（2026-12-02 JST）
- **Playwright WebKit スモーク結果**:
  - 基本描画・KaTeX・Mermaid・Structurizr DSL・Visual モード・数式補足グラフ・ステージ発表（開始＆`Esc` 終了）・ミュージアム・ウォーク（開始＆`Esc` 終了）のすべてが **コンソールエラー 0 件で動作**（ただし初回スモーク試行時のみステージ発表の `Esc` 終了待ちがタイムアウトしたため本実装時に注目確認要）。
- **API / CSS サポート実測と E2E 影響箇所**:
  - `window.showOpenFilePicker` / `showDirectoryPicker`: WebKit 非対応（`false`）。`folder-and-search.cjs` / `loading-and-save.cjs` のモックテストと外部更新自動反映（`FR-FILEIO-010`）の扱いを分岐要。
  - `word-break: auto-phrase`: WebKit 非対応（`false`）。`rendering.cjs:383`、`museum-walk.cjs:149`（`TC-PRESENTMODE-108`）、`cover-and-tables.cjs:699` の `wordBreak === 'auto-phrase'` アサーションが WebKit で失敗するため、仕様・判定見直しが必要。
  - `text-wrap: balance` / `text-wrap: pretty` / `color-mix(in oklab, ...)`: WebKit で対応（すべて `true`）。
  - CDP 依存（`newCDPSession`）: `show-and-pointer.cjs` や `museum-walk.cjs` のタッチピンチ/スワイプ試験は WebKit 非対応のため Chromium 限定化または別手段が必要。
