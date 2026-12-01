# Lucivo v1.0.0 作業計画書（進捗管理）

- **最終更新**: 2026-12-02 04:33 JST
- **ベース版**: `0.20.0`（`main` 先頭: PR `#538` マージ後）
- **リリース刻み方**: 案 A（段階的昇格: フェーズ・小単位で `main` へ順次自動 FF マージ。`release/*` は全条件達成後に実施）

## 確定方針（条件付き Issue）
- `#240`（Web 版 Mermaid 分割読込）: 先行計測スパイク完了（下記メモ参照）。採否判断材料を揃えたためユーザー確認へ。
- `#163`（`markdownlint` 依存 `katex` 脆弱性）: 配布物に実害なし。`1.0.0` 直前に上流解消を再確認し、未解消なら `1.0.1` 送り。
- `#474`（OneDrive 共有リンク対応検討）: `1.0.0` スコープ外（`1.1.0` 以降）。
- `cross-spawn`（`npm audit` Critical・開発依存のみ）: Phase 1a に含めて `npm audit fix` で解消（`7.0.6` → `7.1.2`）。

## バッチ 1〜2（2026-12-02 02:30〜06:15 JST カットオフ / 07:00 JST 中間報告）
- **現在の状態**: Phase 0・Phase 1a・Phase 1b（PR `#537`）・`#495`（PR `#538`、残り 5 件整理済）が `main` マージ完了。CodeQL オープンアラートは 23 → **1 件**（Alert `#27`: `src/ts/ui/url-loader.ts:489` `js/request-forgery`、クライアント `fetch()` のため未 Dismiss 報告対象）。現在 PR `#539`（`#527`）CI 実行中。`#385`・Batch 2-A（`#389`/`#387`/`#130`/`Ref #513`）・`#489` はすべてローカル実装・検証・コミット完了済み。
- **待機ブランチ**: `feature/Gemini-mw-image-measure` (`#385`)、`feature/Gemini-mw-polish-and-gate` (Batch 2-A)、`feature/Gemini-refactor-ui-state` (`#489`)

## 全 22 件ステータス表

| Phase | Issue | タイトル | 状態 | 担当・備考 |
| :--- | :--- | :--- | :--- | :--- |
| 0 | `#513` | `test` スキルへ機能 NG / 性能 NG 区別を反映 | **完了** | PR `#534` (02:35 JST マージ) |
| 0 | `#515` | 日本語・JST 違反防止 Stop フック追加 | **完了** | PR `#534` (02:35 JST マージ) |
| 1a | `#532` | `tools/`・`tests/` CodeQL High 4 件解消 | **完了** | PR `#535` (03:16 JST マージ) |
| 1a | `#531` | Actions ワークフロー CodeQL 3 件解消 | **完了** | PR `#535` (03:16 JST マージ) |
| 1a | (衛生) | `npm audit` `cross-spawn` Critical 解消 | **完了** | PR `#535` (`7.0.6 -> 7.1.2`, Critical 0) |
| - | (`Ref #513`) | `TC-WORKSPACE-035` スクロール待機修正 | **完了** | PR `#536` (03:23 JST マージ) |
| 1b | `#530` | `src/ts/` 正規表現・乱数 CodeQL High 5 件解消 | **完了** | PR `#537` (04:16 JST マージ、5/5 解消) |
| 1b | `#529` | `assetUrl`・`applyStaticI18n` DOM XSS High 10 件解消 | **完了** | PR `#537` (04:16 JST マージ、10/10 解消) |
| 1b | `#528` | `fetchMarkdownFromUrl` SSRF Critical 1 件対応 | **完了（アラート1件確認待ち）** | PR `#537` (04:16 JST マージ)。`credentials: 'omit'` + `DD-FILEIO-070` 根拠追記。Open Alert `#27`（旧 `#4`、`url-loader.ts:489`）のみユーザー確認後 Dismiss 判断 |
| 2 | `#489` | `ui/state.ts` 責務分離・`runtime` 型付け | **ローカル完了** | `feature/Gemini-refactor-ui-state` (`themes.ts`/`empty-guide.ts`/`library-loader.ts` 分離、`@ts-nocheck` 削除、中核 E2E 26/26 PASS・`lint` 0 エラー) |
| 2 | `#490` | `file-menu.ts`/`folder-browser.ts` 循環依存解消 | 未着手 | `#489` マージ後・時刻 < 05:45 JST なら着手可 |
| 2 | `#488` | `stage.js` を `StageHost` 契約へ分離 | 未着手 | `swe2`→`swe3`→`test` |
| 3 | `#527` | 数式補足グラフ: `cases`・初等関数拡充 | **PR #539 CI中** | `testCoverAndTables`+`testMathRendering` 26/26 PASS、差分更新時の補足グラフ保持も修正 |
| 3 | `#522` | Structurizr: `dynamic` ビュー対応 | 未着手 | 上位モデル・大型 |
| 3 | `#523` | Structurizr: `deployment` ビュー対応 | 未着手 | `#522` 後直列・大型 |
| 4 | `#385` | ミュージアム・ウォーク画像含む壁パーツ計測修正 | **ローカル完了** | `feature/Gemini-mw-image-measure` (`testMuseumWalk` 14/14 PASS) |
| 4 | `#387` | 広間流れ図ノード層の額縁はみ出し修正 | **ローカル完了** | `feature/Gemini-mw-polish-and-gate` (`STAND.refDist=700`・`standLayerTransform`、`TC-PRESENTMODE-119` PASS) |
| 4 | `#389` | 壁小見出し 1〜2 字落ち折り返し改善 | **ローカル完了** | `feature/Gemini-mw-polish-and-gate` (`.mw-h3`/`.mw-h3shadow` に `auto-phrase`/`balance`、`TC-PRESENTMODE-118` PASS) |
| 4 | `#421` | 門題名・壁文字の縦欠け／実機非表示 | 未着手 | 実機確認必須 |
| 4 | `#130` | 発表モード共通関門 `TC-MODE-003` 強化検討 | **ローカル完了** | `feature/Gemini-mw-polish-and-gate` (`checkNarrow` 内側要素検査追加、全 PASS) |
| 5 | `#240` | Web 版 Mermaid 図種別分割読込 | **スパイク完了** | 下記メモ参照（採否判断待ち） |
| 5 | `#395` | Safari 相当 (WebKit) E2E 追加・正式サポート化 | **スパイク完了** | 下記メモ参照（WebKit 試験可・非互換棚卸し完了） |
| 5 | `#495` | `no-tc` 43 件仕分け・`--strict=no-tc` 判断 | **仕分け完了（PR #538 マージ）** | 既存 TC 対応 38 件を追記し `no-tc` 43→5 件へ削減（残 5 件と `--strict=no-tc` 判断は下記メモ参照） |
| 5 | `#163` | `markdownlint` 依存 `katex` 脆弱性（保留） | 保留 | 未解消なら `1.0.1` 送り |

## PR 実行ログ

- **PR `#534`** (`#513`, `#515`): `feature/Gemini-test-skill-and-stop-hook` → `main` 自動 FF マージ完了（2026-12-02 02:35 JST）
- **PR `#535`** (`#532`, `#531`, `cross-spawn`): `feature/Gemini-codeql-tools-workflows` → `main` 自動 FF マージ完了（2026-12-02 03:16 JST）
- **PR `#536`** (`TC-WORKSPACE-035`, `Ref #513`): `feature/Gemini-fix-tc-workspace-035` → `main` 自動 FF マージ完了（2026-12-02 03:23 JST）
- **PR `#537`** (`#530`, `#529`, `#528`): `feature/Gemini-codeql-product-security` → `main` 自動 FF マージ完了（2026-12-02 04:16 JST、初回 CI タイムアウト分析→2 回目で PASS、CodeQL 15/16 解消・残 Alert `#27`）
- **PR `#538`** (`Ref #495`): `feature/Gemini-traceability-triage` → `main` 自動 FF マージ完了（2026-12-02 04:22 JST、`no-tc` 43→5 件）
- **PR `#539`** (`#527`): `feature/Gemini-math-plot-expansion` → `main` CI 実行中（04:24 JST 発行）

## `#495` トレーサビリティ仕分け結果メモ（残 5 件）
38 件は既存 TC の手順・期待結果により検証済みであることを確認し `doc/4.test_spec/*.md` へ追記。以下 5 件は既存 TC がないため未参照のまま残し、今後の扱い（TC 追加／検査除外／設計規約整理）および `npm run lint` への `--strict=no-tc` 追加可否をユーザー判断とする:
1. `DD-DELIVERY-013`（`tools/build-vendor.cjs` による `public/THIRD_PARTY_LICENSES.txt` 生成: テスト未実装）
2. `DD-I18N-021`（辞書キー欠落時の実行時フォールバック: 静的 `typecheck` で担保、フォールバック単体テスト未実装）
3. `DD-I18N-022`（辞書キー命名規約 `<領域>.<要素>`: 設計上の規約のみ）
4. `DD-MARKDOWN-013`（既存 Markdown スタイル定義の維持・余白共通化方針: 設計上の維持ルール）
5. `DD-STAGE-032`（`devicePixelRatio` 上限 2 および 1 枚 800 万画素制限の解像度縮小: 境界専用テスト未実装）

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
