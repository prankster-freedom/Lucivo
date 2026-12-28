# Issue #26 作業計画書：Markdown 差分表示・GitHub Commit Diff URL・VS Code 差分エディター

- **対象 Issue**: [#26 2 つの Markdown ファイルの差分を表示できるようにする](https://github.com/prankster-freedom/Lucivo/issues/26)
- **更新日時**: 2026-12-28 19:12 JST
- **状態**: `実機フィードバック 4 件（#713〜#716）対応完了（PR #717 canary マージ・Web/VS Code 拡張 Canary プレリリース公開済み）／継続改善フェーズ待機`
- **現在ブランチ構成**:
  - `origin/canary`: `9ba75ad`（`PR #709` MVP ＋ `PR #711` 品質改善 ＋ `PR #717` 実機フィードバック 4 件対応を統合済み）
  - 最新 Canary リリース: `lucivo-canary-v1.15.261228798`（`Lucivo Canary 1.15.261228798-canary` / build id: `52272879044`）
    - Web 版 `/preview/`（`Deploy` run `52273070931`）・Standalone ZIP・VS Code 拡張 `.vsix`・VS Code Marketplace Pre-Release・Open VSX Pre-Release（`Publish Open VSX` run `52273070930`）すべて公開済み
- **作業計画永続化先**:
  - ローカル: `work/issue-26-diff/plan.md`
  - リモート Orphan ブランチ: `origin/agent-notes/issue-26-diff` の `plan.md`

---

## 1. 承認済み仕様方針（全 5 論点）

1. **GitHub Diff URL**: `/commit/<sha>`・`/compare/<base>...<head>`・`/pull/<number>`・`/pull/<number>/files`・`/pull/<number>/changes`・`/pull/<number>/commits/<sha>`（すべて `#diff-<sha256>`・行サフィックス付き対応）。
2. **表示基盤**: 高速モード基盤の Side-by-Side 差分表示（Web 版はメインヘッダー維持、Visual 16 スタイル適用・印刷・Unified 表示は将来拡張）。
3. **図表差分**: 描画済み図（Mermaid / GitGraph / PlantUML / Structurizr C4）の並置＋変更ありバッジ＋折りたたみソース差分。
4. **体裁ノイズ無視**: Side-by-Side 既定＋「体裁変更を無視」既定 ON（厳密比較トグルあり）。
5. **ドメイン新設**: 第 12 ドメイン `DIFF`（`doc/1.SRS/features/diff.md`）。

---

## 2. 完了済みフェーズと変更内容

### フェーズ A: Issue #26 MVP 実装（PR #709 → `canary` `4d7a074`）
- 仕様・設計・テスト文書（`FR-DIFF-001`〜`008`、`ARC-DIFF-001`〜`006`、`DD-DIFF-010`〜`070`、`TC-DIFF-001`〜`016`）
- 差分コア＆UI 遅延バンドル `js/diff.js`（`src/ts/diff/*` 9 ファイル、`src/css/diff.css`、`src/ts/ui/{diff-host,github-diff-url}.ts`）
- VS Code 拡張差分ホスト・コマンド群（`vscode-extension/src/{diff-host,extension}.cjs`）

### フェーズ B: Web 版・VS Code 共通 UI 大規模品質改善（PR #711 → `canary` `37365ce`）
- セクション圧縮・`h2` 分裂・YAML フロントマター誤分類・目次生記号の根治
- コード／YAML の行番号付き並列行ペアリング＋シンタックスハイライト非破壊の行内文字差分ハイライト
- 構造化差分の二重背景解消・インライン数式差分強調＆折り返し防止・タスクリストチェック状態変更強調・表の左右行高さ同期＆多列 URL 折り返し・厳密比較 1 段フッター統合
- Dark モード PlantUML アクター文字修正・言語切替連動・独立スクロール・狭幅 900px 目次ドロワー・モバイル 390px トップバー非溢れ

### フェーズ C: 実機フィードバック 4 件対応（PR #717 → `canary` `9ba75ad`、Closes #713 #714 #715 #716）
- **#713（VS Code 差分エディター切替メニュー統合）**: `diff-host.cjs` に差分タブ検知（`findDiffTabForDocument`）・短時間ペア検知（`createCustomDiffPairDetector`）・テキスト差分戻り時のループ防止バイパス・`git:` スキーム左側画像基準 URL フォールバックを追加。`extension.cjs` の `LucivoCustomEditorProvider` から差分エディター起動を検知して統合型 `Lucivo Diff` へ自動切替。
- **#714（VS Code 標準メニュー連動）**: エクスプローラー右クリックメニューの独自項目 `lucivo.compareMarkdownFiles` を廃止し、VS Code 標準の「比較対象の選択」「選択項目と比較」「Open Changes」・SCM パネル経由の差分エディターとの連動に統一。
- **#715（Web 版メインヘッダー維持・見出しバッジ非重なり）**: `.diff-overlay` を `top: 3rem; z-index: 25;` として Web 版では `#main-header`（ロゴ・開く・テーマ切替・言語切替等）を常時維持（VS Code 差分専用パネルは `top: 0`）。ヘッダーからのファイル／フォルダ／サンプル起動時に差分ビューを閉じる処理を追加。見出しと変更バッジを Flexbox 横並びにして重なりを根治。
- **#716（比較ダイアログ廃止・GitHub URL 拡充）**: 「2 つのファイルを比較…」メニューと `#diff-compare-modal` を一旦廃止（2 ファイル同時 D&D と URL 入力／D&D は維持）。`parseGitHubDiffUrl` で `/commit/<sha>`（ハッシュなし含む）・`/pull/<n>`・`/pull/<n>/changes`（`#diff-...` 付き含む）に対応。

---

## 3. 次フェーズの検討・点検候補

1. **実機再確認（#713〜#716）**: VS Code 拡張プレリリース `1.15.261228798` と Web `/preview/` での動作・見た目確認
2. **設計書・テスト仕様書同期**: `doc/3.sw_design_notes/features/diff.md`・`doc/4.test_spec/diff.md` に Round 1〜3 および #713〜#716 の仕様変更を反映
3. **正式リリース準備**: WebKit E2E（`ci:webkit`）確認、`canary` → `main` 昇格と正式リリース
