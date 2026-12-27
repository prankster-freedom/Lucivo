# Issue #26 作業計画書：Markdown 差分表示・GitHub Commit Diff URL・VS Code 差分エディター

- **対象 Issue**: [#26 2 つの Markdown ファイルの差分を表示できるようにする](https://github.com/prankster-freedom/Lucivo/issues/26)
- **更新日時**: 2026-12-27 22:31 JST
- **状態**: `PLANNING`（作業計画策定済み・承認待ち）
- **起点ブランチ**: `origin/canary`（`d2e9f3f` / `lucivo-canary-v1.13.261227934`）
- **作業ブランチ**: `feature/Gemini-markdown-diff`（リモート push 済み。最終 PR 先は `canary`、`main` へ直接 PR しない）
- **作業計画永続化先**:
  - ローカル: `work/issue-26-diff/plan.md`
  - リモート（履歴非汚染 Orphan ブランチ）: `origin/agent-notes/issue-26-diff` の `plan.md`

---

## 1. 背景と要望の整理

### 1.1 Issue #26 本来の要望
- 既存の行ベース `git diff` では、Markdown の表の桁揃え・改行位置・空白調整などの体裁変更がノイズとなり、Mermaid 図などの変化も見た目で把握しにくい。
- Lucivo ならではの**レンダリング結果ベースの意味的 Markdown 差分表示**を実現する（章単位の対応付け・変更目次、表のセル単位比較・整形ノイズ無視、図表の差分表示、2 ファイル指定／同時 D&D）。

### 1.2 追加要望（本計画のスコープ）
1. **GitHub Commit Diff URL への対応**
   - 例: `https://github.com/prankster-freedom/Lucivo/commit/418a2a2a5466af93faf2a89d8c4a906467364a0e#diff-c3ed619128d967273264ed8c4468210161db487bc6311f408ced0c1cdfe2a8f2`
   - 実測確認済み: `#diff-` 以降の 64 桁ハッシュは対象ファイルパス（例: `AGENTS.repo.md`）の UTF-8 SHA-256 と一致する。
   - 公開リポジトリに対しクライアント単体（サーバーなし、`NFR-001`）で Commits API から親 SHA・変更ファイル一覧を取得し、SHA-256 で対象ファイルを特定して `raw.githubusercontent.com` から変更前・変更後 Markdown を取得する構成を想定する（派生として `/compare/...` や `/pull/<num>/files` の共通化余地も SWE.1/SWE.2 で検討）。
2. **VS Code 拡張での差分エディター機能**
   - 添付画像のような VS Code 上での Side-by-Side レンダリング差分プレビュー体験を提供する（Git 変更差分や 2 ファイル比較からシームレスに切り替え・起動できる導線）。
   - 添付画像で確認された既存ツールの不具合（コードスパン内に `<span data-diff-start="2"></span>` 等が生テキストとして漏出する現象）は、Markdown 原文に HTML タグを直接挿入してからパースする手法に起因する。Lucivo では **AST／ブロック・構造化データ（表セル・見出し・図ブロック）単位での差分計算と描画後マッピング**により、Markdown 構文・数式・コードブロック・図表を一切破壊しない設計を基本方針とする。

### 1.3 順守すべきプロジェクト制約
- **提供形態（3 チャネル）**: Web 版・スタンドアロン版（ZIP、`file://`）・VS Code 拡張版（`vscode-extension/`）。通常起動時の外部通信ゼロ（`NFR-008`）、サーバー処理なし（`NFR-001`）。
- **性能（`NFR-006`）**: 高速モードの起動・通常閲覧を重くしないため、差分エンジンおよび差分 UI は**遅延バンドル（例: `js/diff.js`）**として分離し、差分機能起動時のみロードする。
- **セキュリティ（`NFR-003`）**: DOMPurify サニタイズ境界を一元維持し、差分ハイライト付与による XSS 経路を作らない。
- **品質ゲート（`origin/canary` 最新規約）**: `tsconfig` strict 全面有効、ESLint `src/ts` 対象、安全除算 AST チェッカー、4 トラック品質保証（L0〜L4）。

---

## 2. 作業計画の 4 点セット

### 2.1 対象範囲（予定・各工程で確定）

| 領域 | 想定ファイル・成果物 |
| :--- | :--- |
| 仕様書（SWE.1） | `doc/1.SRS.md`、新規 `doc/1.SRS/features/diff.md`（または関連 feature 仕様書との役割整理） |
| アーキテクチャ設計（SWE.2） | `doc/2.ARCHITECTURE.md`（C4、ドメイン一覧、3.5 依存・責務マップ、`ARC-DIFF-*`） |
| 詳細設計（SWE.3） | 新規 `doc/3.sw_design_notes/features/diff.md`、既存 `file-io.md` / `workspace.md` / `delivery.md` の連携追記 |
| コア差分エンジン・UI | 新規 `src/ts/diff/*`（遅延バンドル `js/diff.js`）、`src/ts/ui/diff-view.ts`（仮）、`src/css/diff.css`（仮）、`src/index.html`、`src/ts/i18n/{ja,en}.ts` |
| URL・ファイル入出力 | `src/ts/ui/url-loader.ts`、`src/ts/ui/file-menu.ts`、`src/ts/ui/folder-browser.ts` |
| VS Code 拡張 | `vscode-extension/package.json`、`vscode-extension/l10n/*`、`vscode-extension/src/extension.cjs`、新規 `vscode-extension/src/diff-host.cjs`（仮）、`src/ts/ui/vscode-bridge.ts` |
| ビルド・検査・マップ | `tools/build-app.cjs`、`tools/test-impact-map.cjs`、`tools/doc-id-refs.cjs`（ドメイン追加時） |
| テスト仕様・テスト資産 | `doc/4.test_spec/`、新規 L1/L2 `tests/diff-*.test.cjs`・`tests/github-commit-url.test.cjs`・VS Code ホスト契約テスト、新規 L3 `tests/e2e/diff.cjs`、VS Code 実機 `tests/vscode-extension/` |

### 2.2 工程・MVP 増分・規模・難易度・推奨モデル区分

アジャイル・MVP 原則（`modern-dev-style`）に従い、**SWE.1 → SWE.2 → SWE.3（3 増分＋拡張）→ Test → PR（`→ canary`）**の順で承認を挟みながら進める。各実装タスクは 1 作業 5〜10 分単位のサブステップへ分解して進める。

| Phase | 工程・内容 | 規模目安 | 難易度 | 推奨モデル区分（Antigravity / Claude Code） | 根拠・承認ゲート |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Phase 0** | ブランチ作成・作業計画策定・リモート永続化（本フェーズ） | 10 分 | 低 | 標準（Gemini 4 Neon・Medium / Sonnet 5.5・Medium） | **【承認】本計画の合意** |
| **Phase 1** | **SWE.1 仕様検討・要求仕様策定**<br>MVP 境界・UX 導線・ノイズ無視基準・URL 範囲・VS Code 起動導線を協議し `doc/1.SRS.md` / `features/diff.md` を策定 | 20〜30 分 | **高** | **上位**（Gemini 4 Carbon・High / Opus 5.5・High） | 機能範囲と差別化価値の判断が必要。<br>**【承認】要求仕様案 → 最終版** |
| **Phase 2** | **SWE.2 アーキテクチャ設計・技術選定**<br>差分アルゴリズム選定（依存ゼロ vs ライブラリ）、構造差分＋DOM マッピング設計、遅延バンドル境界、GitHub API／SHA-256 解決設計、VS Code 差分 API（`TabInputTextDiff` 等）検証、L0〜L3 テスト境界設計 → `doc/2.ARCHITECTURE.md` 更新 | 30〜45 分 | **高** | **上位**（Gemini 4 Carbon・High / Opus 5.5・High） | 構文非破壊設計・結合度・VS Code API 制約の一次情報検証が必要。<br>**【承認】設計案 → 最終版** |
| **Phase 3A** | **SWE.3 増分 1：コア差分エンジン＋Web/スタンドアロン基本 UI**<br>詳細設計、純粋差分エンジン（章対応・ブロック/表セル差分・整形ノイズ無視・インライン差分・図並置）、L1 単体テスト、遅延バンドル `js/diff.js`、Side-by-Side UI・変更目次・2 ファイル選択／2 ファイル同時 D&D | 60〜90 分（2 分割可） | **高→中** | エンジン設計: **上位**（Carbon・High または Neon・High）<br>UI・テスト: **標準**（Neon・Medium / Sonnet 5.5・Medium） | アルゴリズム境界は難易度高、UI 結線は方針確定後の中難易度 |
| **Phase 3B** | **SWE.3 増分 2：GitHub Commit Diff URL 対応**<br>`url-loader.ts` 拡張（`/commit/<sha>#diff-<sha256>` 等）、Commits API＋SHA-256 照合＋`raw.githubusercontent.com` 取得、複数 MD 切替 UI、レート制限・エラーハンドリング、L1/L2 テスト | 30〜45 分 | **中** | **標準**（Gemini 4 Neon・Medium / Sonnet 5.5・Medium） | 既存 `url-loader.ts`・`folder-browser.ts` 拡張の明確なパターンあり |
| **Phase 3C** | **SWE.3 増分 3：VS Code 拡張 差分エディター機能**<br>`TabInputTextDiff` 検知、`editor/title` ボタン・コマンド・SCM/Explorer 導線、`diff-host.cjs`、Webview メッセージ契約（両側 `baseUrl`・変更追従・スクロール同期）、L2 ホスト契約テスト | 45〜60 分 | **中〜高** | **標準〜上位**（Gemini 4 Neon・High / Sonnet 5.5・Medium） | VS Code 拡張ホストと Webview の双方向契約・画像相対パス解決あり |
| **Phase 3D** | **SWE.3 拡張（任意・別 PR 分離可）**<br>Mermaid SVG ノード／辺レベル差分ハイライト、Visual モード差分装飾、Unified 表示切替、Compare / PR URL 拡張 | 別途見積 | 中〜高 | SWE.1 で MVP 採否を決定 | 過剰な先回りを防ぐため MVP と切り分け |
| **Phase 4** | **Test（L0〜L4 検証・評価）＆ PR 発行（`→ canary`）**<br>テスト仕様整備、L0→L1→L2→L3（影響 E2E＋新規 `diff.cjs`＋VS Code 実機 `npm run test:vscode`）→L4 ゲラ目視評価、コミット整理・PR 作成・CI 監視 | 30〜45 分 | **中** | **標準**（Gemini 4 Neon・Medium / Sonnet 5.5・Medium）<br>定型 lint/表整形は軽量可 | 機械検証・E2E・実機確認および PR 提出 |

### 2.3 会話・キャッシュ戦略（Antigravity Implicit Caching 最適化）
- **フェーズ単位の会話切替**: Gemini 4 系は Implicit Caching のみのため、承認待ちを挟む区切り（Phase 0 → 1 → 2 → 3A → 3B → 3C → 4）ごとに新規会話へ切り替え、本計画書（`work/issue-26-diff/plan.md` / `origin/agent-notes/issue-26-diff`）から再開する。
- **モデル区分の切替点**:
  - Phase 1（SWE.1）・Phase 2（SWE.2）は **上位（Carbon・High）** で実施。
  - Phase 3B・Phase 4 は **標準（Neon・Medium）** へ切り替えてクォータ効率を保つ。
- **探索の隔離**: 既存仕様書・複数モジュール横断調査（5 ファイル以上）や大量テストログ解析はサブエージェント（`research` 等）へ隔離する。
- **先回り引き継ぎ**: 各 Phase 完了時・承認待ち移行時に本ファイルを最新状態へ上書きし、`origin/agent-notes/issue-26-diff` へ push したうえで引き継ぎプロンプトを提示する。

### 2.4 タイムボックスと停止ライン
- **総所要時間目安**: MVP（Phase 1〜3C＋Phase 4）合計 約 3.5〜5.5 時間（5〜6 セッションに分割実施）。
- **停止ライン（`AGENTS.md` 1.2）**:
  1. 各 Phase の予定時間の **1.5 倍超過**が見込まれた時点
  2. 計画外の大幅変更（例: 外部 diff ライブラリの追加要否、`app.js` 共通基盤の大規模改修、VS Code API 制約による体験の大幅変更）が生じた時点
  3. 原因不明のテスト／ビルド失敗が **2 回連続**した時点
- 上記に該当した場合は即時停止し、状況・原因仮説・選択肢を報告して判断を仰ぐ。

---

## 3. SWE.1（仕様検討）で確認・合意すべき主要論点

次フェーズ（Phase 1: SWE.1）の冒頭で以下を協議し、MVP の輪郭を確定する。

1. **差分ビューの表示形式と既存モードとの関係**
   - 既定は **Side-by-Side（左右 2 ペイン並置・変更箇所アラインメント＋同期スクロール）** とし、Unified（統合 1 ペイン）や「変更箇所のみ表示」フィルタを MVP に入れるか、Phase 3D 送りにするか。
   - 高速モード基盤の差分表示を MVP とし、Visual モードのスタイル適用や印刷対応をどこまで含めるか。
2. **意味的差分（ノイズ無視）の MVP 範囲**
   - **MVP 候補**: 見出し（章）単位の対応付けと変更目次ジャンプ、表のセル単位比較（桁揃え・列幅スペース変更の無視）、段落内の改行位置・連続空白差の無視、コードブロック・数式・Mermaid/PlantUML/C4 図の並置比較（変更ありバッジ付き）。
   - **拡張候補（Phase 3D）**: Mermaid SVG 内部の追加・削除ノード／辺の色分け。
3. **GitHub Diff URL の対応範囲**
   - **MVP 候補**: `https://github.com/<owner>/<repo>/commit/<sha>` および `#diff-<sha256>`（1 ファイル直行＋複数 MD 変更時はファイル切替バー表示）。`?url=...`・URL ダイアログ・URL ドロップの全入口で受理。
   - **拡張候補**: `/compare/<base>...<head>#diff-...`、`/pull/<num>/files#diff-...`（API 構造が近似しているため MVP に含めるか検討）。
   - 未認証 Public リポジトリ限定（GitHub API 60 req/h 到達時は既存 `GITHUB_RATE_LIMIT` と整合する案内を表示）。
4. **VS Code 差分エディターの起動導線と編集追従**
   - 添付画像のような **Diff エディタ右上の切替ボタン**（`editor/title`、`isInDiffEditor && editorLangId == markdown`）から Lucivo 差分プレビューを開く導線。
   - SCM（ソース管理）変更ファイル一覧のコンテキストメニュー、Explorer の 2 ファイル選択比較への対応可否。
   - VS Code の `CustomTextEditor` は単一ドキュメント前提であり、`TabInputTextDiff`（2 URI）をネイティブ置換できるかの API 制約を SWE.2 で検証する（不可の場合は専用 Webview パネル＋エディタタイトルバー切替を正とする）。
   - 変更後ファイル（右側）が編集中の場合、既存の `onDidChangeTextDocument`（300ms デバウンス）と同様にリアルタイム追従するか。
5. **ドメイン・ID 体系の配置**
   - 新規ドメイン `DIFF`（`FR-DIFF-*` / `ARC-DIFF-*` / `DD-DIFF-*` / `TC-DIFF-*`）を新設するか、既存 `WORKSPACE` / `FILEIO` に分配するか（モジュール独立性・影響マップの明確さから `DIFF` 新設を第 1 案として提案予定）。

---

## 4. 実装評価（Phase 4）の合格基準（案）

SWE.1〜SWE.2 で定量基準を確定する前提での初期評価軸：

| 観点 | 評価基準 | 検証レベル |
| :--- | :--- | :--- |
| 構文非破壊性 | コードスパン・コードブロック・数式（KaTeX）・表・図ブロック内に差分マークアップ（`<span ...>` 等）が文字列として漏出しないこと | L1 / L3 / L4 |
| ノイズ耐性 | 表の桁揃え変更・段落内の折り返し改行変更のみでは差分として誤検知しないこと | L1 |
| 意味的差分精度 | 表の 1 セル変更で該当セルのみ強調、章の追加・削除・移動で変更目次が正しく機能すること | L1 / L3 |
| GitHub Commit URL | 例示 URL（`/commit/<sha>#diff-<sha256>`）を含む単一・複数・追加・削除・リネーム・非 MD・404・レート制限を正しく処理できること | L1 / L2 / L3 |
| VS Code 差分体験 | Git 差分エディタ（`git:` ↔ `file:`）および 2 ファイル比較から起動でき、両側の相対画像表示・変更追従・Light/Dark テーマ連動が動作すること | L2 / L3（実機） |
| 性能・安全性 | 通常起動（非差分）の初期バンドル肥大を最小限に抑えること（差分本体は遅延ロード）、DOMPurify 境界を維持し XSS を許さないこと | L0 / L2 / L3 |
| 静的・回帰品質 | `npm run test:gate`（L0〜L2）・影響 E2E・`npm run check:arch` がすべて合格すること | L0〜L3 |

---

## 5. 進捗ログ（最新状態）

- [x] `origin/canary`（`d2e9f3f`）から `feature/Gemini-markdown-diff` を作成しリモートへ push
- [x] Issue #26・例示 GitHub Commit Diff URL（`#diff-` の SHA-256 仕様）・添付画像・既存コードベース（`url-loader.ts`・`vscode-extension/`・`doc/2.ARCHITECTURE.md`）を確認
- [x] 作業計画書を策定し、`work/issue-26-diff/plan.md` および `origin/agent-notes/issue-26-diff` へ保存
- [ ] **次のアクション**: 本作業計画のユーザー承認 → Phase 1（SWE.1 仕様検討）へ着手
