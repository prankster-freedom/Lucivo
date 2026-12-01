# Lucivo v1.0.0 作業計画書（進捗管理）

- **最終更新**: 2026-12-02 02:36 JST
- **ベース版**: `0.20.0`（`main` 先頭: PR `#534` マージ後）
- **リリース刻み方**: 案 A（段階的昇格: フェーズ・小単位で `main` へ順次自動 FF マージ。`release/*` は全条件達成後に実施）

## 確定方針（条件付き Issue）
- `#240`（Web 版 Mermaid 分割読込）: 先行計測スパイクを行い、効果次第で `1.0.0` 実装または見送り／`1.1.0` 送り。
- `#163`（`markdownlint` 依存 `katex` 脆弱性）: 配布物に実害なし。`1.0.0` 直前に上流解消を再確認し、未解消なら `1.0.1` 送り。
- `#474`（OneDrive 共有リンク対応検討）: `1.0.0` スコープ外（`1.1.0` 以降）。
- `cross-spawn`（`npm audit` Critical・開発依存のみ）: Phase 1a に含めて `npm audit fix`（`--force` なし）の影響を確認し解消を試みる。

## バッチ 1（2026-12-02 02:30〜06:15 JST カットオフ / 07:00 JST 中間報告）
- **現在の状態**: Phase 0（`#513`, `#515`）完了。Phase 1a（`#532`, `#531` + `cross-spawn`）着手。
- **関連 PR / ブランチ**: 進行中 `feature/Gemini-codeql-tools-workflows`

## 全 22 件ステータス表

| Phase | Issue | タイトル | 状態 | 担当・備考 |
| :--- | :--- | :--- | :--- | :--- |
| 0 | `#513` | `test` スキルへ機能 NG / 性能 NG 区別を反映 | **完了** | PR `#534` (02:35 JST マージ) |
| 0 | `#515` | 日本語・JST 違反防止 Stop フック追加 | **完了** | PR `#534` (02:35 JST マージ) |
| 1a | `#532` | `tools/`・`tests/` CodeQL High 4 件解消 | 進行中 | Alert #22, #23, #25, #26 |
| 1a | `#531` | Actions ワークフロー CodeQL 3 件解消 | 進行中 | Alert #2, #3, #24 (`e2e.yml`, `self-approve.yml`) |
| 1a | (衛生) | `npm audit` `cross-spawn` Critical 確認 | 進行中 | `eslint` 依存。`npm audit fix` 確認 |
| 1b | `#530` | `src/ts/` 正規表現・乱数 CodeQL High 5 件解消 | 未着手 | Alert #5, #18〜#21 |
| 1b | `#529` | `assetUrl`・`applyStaticI18n` DOM XSS High 10 件解消 | 未着手 | Alert #6〜#15 |
| 1b | `#528` | `fetchMarkdownFromUrl` SSRF Critical 1 件対応 | 未着手 | Alert #4 (`credentials: 'omit'` + 設計根拠) |
| 2 | `#489` | `ui/state.ts` 責務分離・`runtime` 型付け | 未着手 | 2 PR 分割推奨 |
| 2 | `#490` | `file-menu.ts`/`folder-browser.ts` 循環依存解消 | 未着手 | `#489` 後 |
| 2 | `#488` | `stage.js` を `StageHost` 契約へ分離 | 未着手 | `swe2`→`swe3`→`test` |
| 3 | `#527` | 数式補足グラフ: `cases`・初等関数拡充 | 未着手 | 時間次第でバッチ 1 Step 5b 実施 |
| 3 | `#522` | Structurizr: `dynamic` ビュー対応 | 未着手 | 上位モデル・大型 |
| 3 | `#523` | Structurizr: `deployment` ビュー対応 | 未着手 | `#522` 後直列・大型 |
| 4 | `#385` | ミュージアム・ウォーク画像含む壁パーツ計測修正 | 未着手 | バッチ 1 Step 5a 予定 |
| 4 | `#387` | 広間流れ図ノード層の額縁はみ出し修正 | 未着手 | `dtp`→`swe3`→`test` |
| 4 | `#389` | 壁小見出し 1〜2 字落ち折り返し改善 | 未着手 | `dtp`→`swe3` |
| 4 | `#421` | 門題名・壁文字の縦欠け／実機非表示 | 未着手 | 実機確認必須 |
| 4 | `#130` | 発表モード共通関門 `TC-MODE-003` 強化検討 | 未着手 | `#385`/`#387` 後 |
| 5 | `#240` | Web 版 Mermaid 図種別分割読込 | スパイク予定 | Step 6 で計測スパイク実施 |
| 5 | `#395` | Safari 相当 (WebKit) E2E 追加・正式サポート化 | スパイク予定 | Step 6 で試験棚卸し実施 |
| 5 | `#495` | `no-tc` 43 件仕分け・`--strict=no-tc` 判断 | 未着手 | 全機能完了後 |
| 5 | `#163` | `markdownlint` 依存 `katex` 脆弱性（保留） | 保留 | 未解消なら `1.0.1` 送り |

## PR 実行ログ

- **PR `#534`** (`#513`, `#515`): `feature/Gemini-test-skill-and-stop-hook` → `main` 自動 FF マージ完了（2026-12-02 02:35 JST）

## 先行スパイク結果メモ

（未実施）
