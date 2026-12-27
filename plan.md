# Issue #26 作業計画書：Markdown 差分表示・GitHub Commit Diff URL・VS Code 差分エディター

- **対象 Issue**: [#26 2 つの Markdown ファイルの差分を表示できるようにする](https://github.com/prankster-freedom/Lucivo/issues/26)
- **更新日時**: 2026-12-28 01:41 JST
- **状態**: `完了（PR #709 を canary へマージ・Canary リリース・/preview/ デプロイ完了）`
- **起点ブランチ**: `origin/main`（`3474aff` / v1.15.0 反映済み。`PR #705`・`PR #708` 完了後に再作成した `canary` へ統合）
- **作業ブランチ**: `feature/Gemini-markdown-diff`（`PR #709` で `canary` へ rebase マージ済み: `4d7a074`）
- **作業計画永続化先**:
  - ローカル: `work/issue-26-diff/plan.md`
  - リモート Orphan ブランチ: `origin/agent-notes/issue-26-diff` の `plan.md`

---

## 1. 承認済み仕様方針（全 5 論点）

1. **GitHub Diff URL**: `/commit/<sha>`・`/compare/<base>...<head>`・`/pull/<number>/files`・`/pull/<number>/commits/<sha>`（すべて `#diff-<sha256>`・行サフィックス付き対応）を MVP に含める。
2. **表示基盤**: MVP は高速モード基盤の Side-by-Side 差分表示（Visual 16 スタイル適用・印刷・Unified 表示は将来拡張へ分離）。
3. **図表差分**: MVP は描画済み図（Mermaid / GitGraph / PlantUML / Structurizr C4）の並置＋変更ありバッジ＋折りたたみソース差分。
4. **体裁ノイズ無視**: Side-by-Side 既定＋「体裁変更を無視」既定 ON（厳密比較トグルあり）。
5. **ドメイン新設**: 第 12 ドメイン `DIFF`（`doc/1.SRS/features/diff.md`）を新設。

---

## 2. 実装成果物サマリー

- **仕様・設計・テスト文書**:
  - `doc/1.SRS/features/diff.md`（`FR-DIFF-001`〜`008`）、`doc/1.SRS.md`、`doc/1.SRS/features/{file-io,workspace}.md`
  - `doc/2.ARCHITECTURE.md`（12 ドメイン・120 ARC・C4・3.5 依存マップ・5.12 `ARC-DIFF-001`〜`006`）
  - `doc/3.sw_design_notes/features/diff.md`（`DD-DIFF-010`〜`070`）、`doc/3.sw_design_notes/README.md`
  - `doc/4.test_spec/diff.md`（`TC-DIFF-001`〜`005`, `007`, `010`〜`016`）、`doc/4.test_spec/file-io.md`、`doc/4.test_spec/README.md`
- **コアエンジン・UI（遅延バンドル `js/diff.js`）**:
  - `src/ts/diff/{contract,myers,parser,table-diff,engine,dom-highlight,view-render,view,index}.ts`（9 ファイル、外部依存ゼロ、`ui/` 非依存）
  - `src/css/diff.css`、`src/css/style.css`
  - `src/ts/ui/{diff-host,github-diff-url}.ts`、`src/ts/globals.d.ts`、`src/ts/ui/{library-loader,file-menu,folder-browser,view-controls,vscode-bridge}.ts`、`src/ts/markdown/local-images.ts`、`src/ts/app.ts`、`src/index.html`、`src/ts/i18n/{ja,en}.ts`
- **VS Code 拡張**:
  - `vscode-extension/src/diff-host.cjs`、`vscode-extension/src/extension.cjs`、`vscode-extension/package.json`、`package.nls.json`、`package.nls.ja.json`、`l10n/bundle.l10n.ja.json`
- **ビルド・検査・マップ**:
  - `tools/{build-app,doc-id-refs,check-architecture-health,test-impact-map}.cjs`
- **テスト資産**:
  - `tests/diff-engine.test.cjs`（L1）、`tests/github-diff-url.test.cjs`（L1）、`tests/vscode-diff-host.test.cjs`（L2）
  - `tests/vscode-extension.test.cjs`（8 コマンド・NLS 更新）、`tests/e2e/diff.cjs`（L3 `testDiff`）、`tests/e2e.cjs`、`tests/e2e/file-io/loading-and-save.cjs`（`TC-FILEIO-011`・`025` 更新）

---

## 3. 検証結果（2026-12-28 01:21 JST 時点）

- **L0 (`npm run test:static`)**: 全項目合格（制御文字・文書不備 0 / DD 376・トレーサビリティ FR 109 / NFR 9 / ARC 120 / DD 376 / TC 407 欠け 0・テスト依存マップ整合 OK・安全除算 216 違反 0・ESLint・typecheck・L0 単体 1/1）
- **L1 (`npm run test:unit`)**: 27/27 合格（`diff-engine`, `github-diff-url` 含む）
- **L2 (`npm run test:integration`)**: 18/18 合格（`vscode-diff-host`, `vscode-extension` 含む）
- **L3（Chromium E2E）**:
  - `testDiff`（`TC-DIFF-010`〜`016`）: 7/7 合格
  - 影響既存スイート（`testFileLoading`, `testTitleAndDrop`, `testUrlLoading`, `testVscodeWebview`）: 全合格
- **アーキテクチャ健全性**: `check-architecture-health.cjs --strict` 循環依存 0・新規境界違反 0・`dist/` WEB_ONLY 漏れ 0
- **ビルド・包装**: Web / Standalone（`dist/js/diff.js`: 39,444 B）/ VS Code（`vscode-extension/media/app/js/diff.js`: 39,444 B, `Lucivo-vscode-v1.14.0.vsix`: 27.85 MB）すべて成功
- **未実施項目**: `npm run test:vscode`（VS Code 実機）は VM の Node.js v22 制約（`@vscode/test-electron@4.0.0` は Node >=24.5 要求）のため未実行。ホスト契約は L2 `vscode-diff-host.test.cjs`・`vscode-extension.test.cjs`・L3 `testVscodeWebview` で確認済み。

---

## 4. 発見・修正事項

- E2E 初回実行で `src/css/diff.css` の `.diff-overlay` / `.diff-modal` の `display: flex` が Tailwind の `.hidden` を上書きしていた不具合を検出 → `.diff-overlay.hidden, .diff-modal.hidden { display: none !important; }` で修正。
- `tests/e2e/file-io/loading-and-save.cjs` の `TC-FILEIO-011`（メニュー項目配列）および `TC-FILEIO-025`（2 ファイル D&D の仕様を 3 ファイルへ更新）を `FR-DIFF-005` に合わせて整合。
- `src/ts/ui/diff-host.ts` の PlantUML 描画を `window.LucivoPlantUml.mountBlock`、`syncBrowserUrl` を `getPageLang()` 使用へ修正。

---

## 5. 進捗ログ

- [x] Phase 0: ブランチ作成・リベース・計画書永続化
- [x] Phase 1 (SWE.1): 要求仕様（`FR-DIFF-001`〜`008`）確定・反映
- [x] Phase 2 (SWE.2): アーキテクチャ設計（`ARC-DIFF-001`〜`006`）確定・反映
- [x] Phase 3A〜3C (SWE.3): 差分エンジン・Web/Standalone UI・GitHub Diff URL・VS Code 拡張実装
- [x] Phase 4 (Test): 詳細設計・テスト仕様・依存マップ・L0〜L3 検証・`.vsix` 包装完了
- [x] Phase 5: `origin/canary` 再作成・`v1.15.0`（`3474aff`）リベース・論理分割コミット（`3a87e72`, `f2e0066`, `3d41090`, `ef35b96`）・`PR #709`（`canary` 向け）作成
- [x] CI / Canary リリース / デプロイ完了（2026-12-28 01:41 JST）:
  - `E2E Tests`（run `52137226704`）: `lint` 24s / `unit-integration` 31s / `test`（Chromium 全 E2E）13m0s / `test-webkit` 4s（skip）全合格
  - `PR #709` → `canary` rebase マージ（`4d7a074`）
  - `Canary Release`（run `52139056098`）: 成功（34s）→ `lucivo-canary-v1.15.261228069`（`Lucivo Canary 1.15.261228069-canary (build id: 52139056098)`）公開
  - `Deploy`（run `52139145562`）: 成功（`check` 5s / `deploy` 28s）→ `https://prankster-freedom.github.io/Lucivo/preview/` 反映完了
  - ※ VS Code 拡張 Pre-Release ストア公開は `AGENTS.repo.md` 4 章により既定では未実行（必要時に `canary-release.yml` の `publish_vscode=true` を手動実行可能）。
