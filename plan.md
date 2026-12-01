# Lucivo v1.0.0 作業計画書（進捗管理）

- **最終更新**: 2026-12-02 03:37 JST
- **ベース版**: `0.20.0`（`main` 先頭: PR `#536` マージ後）
- **リリース刻み方**: 案 A（段階的昇格: フェーズ・小単位で `main` へ順次自動 FF マージ。`release/*` は全条件達成後に実施）

## 確定方針（条件付き Issue）
- `#240`（Web 版 Mermaid 分割読込）: 先行計測スパイク完了（下記メモ参照）。採否判断材料を揃えたためユーザー確認へ。
- `#163`（`markdownlint` 依存 `katex` 脆弱性）: 配布物に実害なし。`1.0.0` 直前に上流解消を再確認し、未解消なら `1.0.1` 送り。
- `#474`（OneDrive 共有リンク対応検討）: `1.0.0` スコープ外（`1.1.0` 以降）。
- `cross-spawn`（`npm audit` Critical・開発依存のみ）: Phase 1a に含めて `npm audit fix` で解消（`7.0.6` → `7.1.2`）。

## バッチ 1（2026-12-02 02:30〜06:15 JST カットオフ / 07:00 JST 中間報告）
- **現在の状態**: Phase 0・Phase 1a・`TC-WORKSPACE-035` 修正完了。Phase 1b PR `#537` CI 実行中（CodeQL は `#530`・`#529` の 15 件解消済、Alert `#4` のみ残存）。`#385` と `#527` はローカル実装・検証・コミット完了済み。Step 6（`#240`, `#395` 先行スパイク）完了。
- **関連 PR / ブランチ**: 進行中 PR `#537` (`feature/Gemini-codeql-product-security`)、待機中 `feature/Gemini-math-plot-expansion` (`#527`)・`feature/Gemini-mw-image-measure` (`#385`)

## 全 22 件ステータス表

| Phase | Issue | タイトル | 状態 | 担当・備考 |
| :--- | :--- | :--- | :--- | :--- |
| 0 | `#513` | `test` スキルへ機能 NG / 性能 NG 区別を反映 | **完了** | PR `#534` (02:35 JST マージ) |
| 0 | `#515` | 日本語・JST 違反防止 Stop フック追加 | **完了** | PR `#534` (02:35 JST マージ) |
| 1a | `#532` | `tools/`・`tests/` CodeQL High 4 件解消 | **完了** | PR `#535` (03:16 JST マージ) |
| 1a | `#531` | Actions ワークフロー CodeQL 3 件解消 | **完了** | PR `#535` (03:16 JST マージ) |
| 1a | (衛生) | `npm audit` `cross-spawn` Critical 解消 | **完了** | PR `#535` (`7.0.6 -> 7.1.2`, Critical 0) |
| - | (`Ref #513`) | `TC-WORKSPACE-035` スクロール待機修正 | **完了** | PR `#536` (03:23 JST マージ) |
| 1b | `#530` | `src/ts/` 正規表現・乱数 CodeQL High 5 件解消 | PR `#537` CI中 | CodeQL PR チェック上 5/5 解消済 |
| 1b | `#529` | `assetUrl`・`applyStaticI18n` DOM XSS High 10 件解消 | PR `#537` CI中 | CodeQL PR チェック上 10/10 解消済 |
| 1b | `#528` | `fetchMarkdownFromUrl` SSRF Critical 1 件対応 | PR `#537` CI中 | `credentials: 'omit'` + `DD-FILEIO-070` 根拠追記（CodeQL Alert #4 はクライアント fetch 誤検知として残存） |
| 2 | `#489` | `ui/state.ts` 責務分離・`runtime` 型付け | 未着手 | 2 PR 分割推奨 |
| 2 | `#490` | `file-menu.ts`/`folder-browser.ts` 循環依存解消 | 未着手 | `#489` 後 |
| 2 | `#488` | `stage.js` を `StageHost` 契約へ分離 | 未着手 | `swe2`→`swe3`→`test` |
| 3 | `#527` | 数式補足グラフ: `cases`・初等関数拡充 | ローカル完了 | `feature/Gemini-math-plot-expansion` (`testCoverAndTables`+`testMathRendering` 26/26 PASS、差分更新時の補足グラフ保持も修正) |
| 3 | `#522` | Structurizr: `dynamic` ビュー対応 | 未着手 | 上位モデル・大型 |
| 3 | `#523` | Structurizr: `deployment` ビュー対応 | 未着手 | `#522` 後直列・大型 |
| 4 | `#385` | ミュージアム・ウォーク画像含む壁パーツ計測修正 | ローカル完了 | `feature/Gemini-mw-image-measure` (`testMuseumWalk` 14/14 PASS) |
| 4 | `#387` | 広間流れ図ノード層の額縁はみ出し修正 | 未着手 | `dtp`→`swe3`→`test` |
| 4 | `#389` | 壁小見出し 1〜2 字落ち折り返し改善 | 未着手 | `dtp`→`swe3` |
| 4 | `#421` | 門題名・壁文字の縦欠け／実機非表示 | 未着手 | 実機確認必須 |
| 4 | `#130` | 発表モード共通関門 `TC-MODE-003` 強化検討 | 未着手 | `#385`/`#387` 後 |
| 5 | `#240` | Web 版 Mermaid 図種別分割読込 | **スパイク完了** | 下記メモ参照（採否判断待ち） |
| 5 | `#395` | Safari 相当 (WebKit) E2E 追加・正式サポート化 | **スパイク完了** | 下記メモ参照（WebKit 試験可・非互換棚卸し完了） |
| 5 | `#495` | `no-tc` 43 件仕分け・`--strict=no-tc` 判断 | 未着手 | 全機能完了後 |
| 5 | `#163` | `markdownlint` 依存 `katex` 脆弱性（保留） | 保留 | 未解消なら `1.0.1` 送り |

## PR 実行ログ

- **PR `#534`** (`#513`, `#515`): `feature/Gemini-test-skill-and-stop-hook` → `main` 自動 FF マージ完了（2026-12-02 02:35 JST）
- **PR `#535`** (`#532`, `#531`, `cross-spawn`): `feature/Gemini-codeql-tools-workflows` → `main` 自動 FF マージ完了（2026-12-02 03:16 JST）
- **PR `#536`** (`TC-WORKSPACE-035`, `Ref #513`): `feature/Gemini-fix-tc-workspace-035` → `main` 自動 FF マージ完了（2026-12-02 03:23 JST）
- **PR `#537`** (`#530`, `#529`, `#528`): `feature/Gemini-codeql-product-security` → `main` CI 実行中（03:25 JST 発行）

## 先行スパイク結果メモ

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
