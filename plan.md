# Issue #26 作業計画書：Markdown 差分表示・GitHub Commit Diff URL・VS Code 差分エディター

- **対象 Issue**: [#26 2 つの Markdown ファイルの差分を表示できるようにする](https://github.com/prankster-freedom/Lucivo/issues/26)
- **更新日時**: 2026-12-28 00:43 JST
- **状態**: `PHASE 1（SWE.1: 要求仕様案提示・ユーザー承認待ち）`
- **起点ブランチ**: `origin/canary`（`dd05de2` / v1.14.0 反映済み、`#673` VS Code Structurizr C4・スタイル見出し書体有効化、`#602` hidden 属性対策、`#690` revealLine 即時スクロール化を取り込み済み）
- **作業ブランチ**: `feature/Gemini-markdown-diff`（`origin/canary` `dd05de2` へリベース・リモート push 済み。最終 PR 先は `canary`、`main` へ直接 PR しない）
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
   - 公開リポジトリに対しクライアント単体（サーバーなし、`NFR-001`）で Commits API から親 SHA・変更ファイル一覧を取得し、SHA-256 で対象ファイルを特定して `raw.githubusercontent.com` から変更前・変更後 Markdown を取得する構成を想定する（`/compare/...`・`/pull/<num>/files` の MVP 採否は SWE.1 で確認）。
2. **VS Code 拡張での差分エディター機能**
   - 添付画像のような VS Code 上での Side-by-Side レンダリング差分プレビュー体験を提供する（Git 変更差分や 2 ファイル比較からシームレスに切り替え・起動できる導線）。
   - 添付画像で確認された既存ツールの不具合（コードスパン内に `<span data-diff-start="2"></span>` 等が生テキストとして漏出する現象）は、Markdown 原文に HTML タグを直接挿入してからパースする手法に起因する。Lucivo では **AST／ブロック・構造化データ（表セル・見出し・図ブロック）単位での差分計算と描画後マッピング**により、Markdown 構文・数式・コードブロック・図表を一切破壊しない設計を基本方針とする。
   - `origin/canary` の `#673` 取り込みにより、VS Code 拡張版でも Mermaid・PlantUML・Structurizr C4 図およびスタイル別見出し書体が有効化されたため、VS Code 差分プレビューの対象図表には C4 図も含める前提とする。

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
| 仕様書（SWE.1） | `doc/1.SRS.md`、新規 `doc/1.SRS/features/diff.md`（既存 `file-io.md` / `workspace.md` は最小連携追記） |
| アーキテクチャ設計（SWE.2） | `doc/2.ARCHITECTURE.md`（C4、ドメイン一覧、3.5 依存・責務マップ、`ARC-DIFF-*`） |
| 詳細設計（SWE.3） | 新規 `doc/3.sw_design_notes/features/diff.md`、既存 `file-io.md` / `workspace.md` / `delivery.md` の連携追記 |
| コア差分エンジン・UI | 新規 `src/ts/diff/*`（遅延バンドル `js/diff.js`）、`src/ts/ui/diff-view.ts`（仮）、`src/css/diff.css`（仮）、`src/index.html`、`src/ts/i18n/{ja,en}.ts` |
| URL・ファイル入出力 | `src/ts/ui/url-loader.ts`、`src/ts/ui/file-menu.ts`、`src/ts/ui/folder-browser.ts` |
| VS Code 拡張 | `vscode-extension/package.json`、`vscode-extension/l10n/*`、`vscode-extension/src/extension.cjs`、新規 `vscode-extension/src/diff-host.cjs`（仮）、`src/ts/ui/vscode-bridge.ts` |
| ビルド・検査・マップ | `tools/build-app.cjs`、`tools/test-impact-map.cjs`、`tools/doc-id-refs.cjs`（`DIFF` ドメイン追加） |
| テスト仕様・テスト資産 | `doc/4.test_spec/`、新規 L1/L2 `tests/diff-*.test.cjs`・`tests/github-commit-url.test.cjs`・VS Code ホスト契約テスト、新規 L3 `tests/e2e/diff.cjs`、VS Code 実機 `tests/vscode-extension/` |

### 2.2 工程・MVP 増分・規模・難易度・推奨モデル区分

アジャイル・MVP 原則（`modern-dev-style`）に従い、**SWE.1 → SWE.2 → SWE.3（3 増分＋拡張）→ Test → PR（`→ canary`）**の順で承認を挟みながら進める。

| Phase | 工程・内容 | 規模目安 | 難易度 | 推奨モデル区分（Antigravity / Claude Code） | 根拠・承認ゲート |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Phase 0** | ブランチ作成・リベース・作業計画策定・リモート永続化（完了） | 10 分 | 低 | 標準（Gemini 4 Neon・Medium / Sonnet 5.5・Medium） | リベース済み |
| **Phase 1** | **SWE.1 仕様検討・要求仕様策定**<br>MVP 境界・ノイズ無視基準・URL 範囲・VS Code 導線を協議し `doc/1.SRS.md` / `features/diff.md` を策定 | 20〜30 分 | **高** | **上位**（Gemini 4 Carbon・High / Opus 5.5・High） | 機能範囲と差別化価値の判断が必要。<br>**【承認】要求仕様案（現在）→ 最終版** |
| **Phase 2** | **SWE.2 アーキテクチャ設計・技術選定**<br>差分アルゴリズム選定、構造差分＋DOM マッピング設計、遅延バンドル境界、GitHub API／SHA-256 解決設計、VS Code 差分 API（`TabInputTextDiff` 等）検証、L0〜L3 テスト境界設計 → `doc/2.ARCHITECTURE.md` 更新 | 30〜45 分 | **高** | **上位**（Gemini 4 Carbon・High / Opus 5.5・High） | 構文非破壊設計・結合度・VS Code API 制約の一次情報検証が必要。<br>**【承認】設計案 → 最終版** |
| **Phase 3A** | **SWE.3 増分 1：コア差分エンジン＋Web/スタンドアロン基本 UI**<br>詳細設計、純粋差分エンジン、L1 単体テスト、遅延バンドル `js/diff.js`、Side-by-Side UI・変更目次・2 ファイル選択／同時 D&D | 60〜90 分 | **高→中** | エンジン設計: **上位**（Carbon・High / Neon・High）<br>UI・テスト: **標準**（Neon・Medium / Sonnet 5.5・Medium） | アルゴリズム境界は難易度高、UI 結線は方針確定後の中難易度 |
| **Phase 3B** | **SWE.3 増分 2：GitHub Commit Diff URL 対応**<br>`url-loader.ts` 拡張、Commits API＋SHA-256 照合＋`raw.githubusercontent.com` 取得、複数 MD 切替 UI、レート制限対応、L1/L2 テスト | 30〜45 分 | **中** | **標準**（Gemini 4 Neon・Medium / Sonnet 5.5・Medium） | 既存 `url-loader.ts`・`folder-browser.ts` 拡張の明確なパターンあり |
| **Phase 3C** | **SWE.3 増分 3：VS Code 拡張 差分エディター機能**<br>`TabInputTextDiff` 検知、`editor/title` ボタン・コマンド・SCM/Explorer 導線、`diff-host.cjs`、Webview メッセージ契約（両側 `baseUrl`・変更追従・C4 図含む図表描画）、L2 ホスト契約テスト | 45〜60 分 | **中〜高** | **標準〜上位**（Gemini 4 Neon・High / Sonnet 5.5・Medium） | VS Code 拡張ホストと Webview の双方向契約・画像相対パス解決あり |
| **Phase 3D** | **SWE.3 拡張（任意・別 PR 分離可）**<br>Mermaid SVG ノード／辺レベル差分ハイライト、Visual モード差分装飾・印刷、Unified 表示切替 | 別途見積 | 中〜高 | SWE.1 で MVP 採否を決定 | 過剰な先回りを防ぐため MVP と切り分け |
| **Phase 4** | **Test（L0〜L4 検証・評価）＆ PR 発行（`→ canary`）**<br>テスト仕様整備、L0→L1→L2→L3（影響 E2E＋新規 `diff.cjs`＋VS Code 実機 `npm run test:vscode`）→L4 ゲラ目視評価、コミット整理・PR 作成・CI 監視 | 30〜45 分 | **中** | **標準**（Gemini 4 Neon・Medium / Sonnet 5.5・Medium） | 機械検証・E2E・実機確認および PR 提出 |

### 2.3 会話・キャッシュ戦略（Antigravity Implicit Caching 最適化）
- **フェーズ単位の会話切替**: Gemini 4 系は Implicit Caching のみのため、承認待ちを挟む区切り（Phase 1 → 2 → 3A → 3B → 3C → 4）ごとに新規会話へ切り替え、本計画書（`work/issue-26-diff/plan.md` / `origin/agent-notes/issue-26-diff`）から再開する。
- **モデル区分の切替点**: Phase 1（SWE.1）・Phase 2（SWE.2）は **上位（Carbon・High）**、Phase 3B・Phase 4 は **標準（Neon・Medium）**。
- **先回り引き継ぎ**: 各 Phase 完了時・承認待ち移行時に本ファイルを最新状態へ上書きし、`origin/agent-notes/issue-26-diff` へ push したうえで引き継ぎプロンプトを提示する。

### 2.4 タイムボックスと停止ライン
- **総所要時間目安**: MVP（Phase 1〜3C＋Phase 4）合計 約 3.5〜5.5 時間（5〜6 セッションに分割実施）。
- **停止ライン（`AGENTS.md` 1.2）**: 予定時間の **1.5 倍超過**見込み、計画外の大幅変更、原因不明の失敗が **2 回連続**した時点で即時停止して報告する。

---

## 3. SWE.1 要求仕様案（`FR-DIFF-001`〜`008` ドラフト・承認待ち論点）

新規 **第 12 ドメイン `DIFF`**（サブドメイン分類: **Core（高揮発性）**、`doc/1.SRS/features/diff.md`）を新設し、`tools/doc-id-refs.cjs` の `DOMAINS` に `DIFF` を追加する。既存ドメイン（`FILEIO` / `WORKSPACE`）は入口・状態連携の最小追記にとどめる。

### 3.1 機能要求ドラフト（8 件）

| ID | 機能名 | 要求案サマリー |
| :--- | :--- | :--- |
| `FR-DIFF-001` | レンダリング結果ベースの意味的 Markdown 差分表示（構文非破壊） | Side-by-Side（左=変更前 / 右=変更後）並置表示、対応ブロックのアラインメント、同期スクロール（ON/OFF）、前/次の変更ジャンプ。原文への HTML タグ直接挿入を禁止し、構造単位（章・ブロック・表セル・コード/数式/図）の差分＋描画後マッピングでコードスパン・数式・図内への `<span ...>` 漏出を構造的に防止。Light/Dark・日英対応、色覚配慮（色＋左帯・`+`/`-`/`~` バッジ）。既存 `Split`/`Canvas`/`Code` を壊さない独立比較モードとして開閉。 |
| `FR-DIFF-002` | 見た目だけの体裁変更（ノイズ）の無視 | 既定 ON で表の桁揃え/パディング空白/区切り線長、段落内ソフト改行・連続空白、箇条書き記号差（`-`/`*`/`+`）、ブロック間空行数、CRLF/LF 差を無視。トグルで厳密比較へ切替可。意味差分 0 件時は「体裁の変更のみ」バナー表示。 |
| `FR-DIFF-003` | 章（見出し）単位の対応付けと変更目次ナビゲーション | 見出し単位で変更あり/追加/削除/移動/変更なしを判定し、変更目次サイドバーからジャンプ＆「変更のある章のみ表示」フィルタを提供。 |
| `FR-DIFF-004` | 表のセル単位比較と図表・コード・数式の差分表示 | 表は行・列を対応付けて変更セルのみ強調＋セル内インライン差分（桁揃えのみの表変更は無視）。図表（Mermaid / PlantUML / Structurizr C4）は MVP では変更ありバッジ＋変更前後の図並置＋折りたたみソース差分。コードは行差分（ハイライト維持）、数式は KaTeX 描画並置＋ソース差分確認。 |
| `FR-DIFF-005` | 2 ファイル指定・同時ドラッグ&ドロップ比較 | 「開く」メニューに「2 つのファイルを比較…」（左右ファイル選択・現在の文書を片側利用・左右入替）。ウィンドウへの Markdown **2 ファイル同時 D&D** で自動的に差分モード起動（文字コード自動判定 `FR-FILEIO-005` 適用）。 |
| `FR-DIFF-006` | GitHub Diff URL による公開リポジトリ差分読み込み | `?url=` / URL 入力欄 / URL ドロップの全入口で `/commit/<sha>(#diff-<sha256>)`（承認次第で `/compare/<base>...<head>`・`/pull/<num>/files` も対象）を自動認識。クライアント単体（`NFR-001`）で GitHub REST API から親 SHA と変更ファイル一覧を取得し、`#diff-<sha256>` はファイルパスの UTF-8 SHA-256 照合で対象ファイルを直開。複数 MD 変更時は上部ファイル切替バーで切替、両側それぞれの SHA 基準で相対画像解決。通常起動時は外部通信なし（`NFR-008`）、レート制限・404 時は案内表示。 |
| `FR-DIFF-007` | VS Code 拡張版の差分エディター機能 | VS Code 標準の差分エディタ（Git 差分・2 ファイル比較）で Markdown 表示時にタイトルバー右上ボタン／コマンドパレット／SCM・Explorer コンテキストメニューから Lucivo 差分プレビューを起動。両側 URI のテキスト・相対画像（`.jxl` フォールバック含む）・Mermaid/PlantUML/Structurizr C4（`#673` 有効化済み）を描画し、右側（作業ツリー）編集時は 300ms デバウンスで自動追従。組み込み Diff エディタ枠そのものの置換（CustomEditor）可否 vs 専用 Webview パネル＋タイトルバー切替トグルの最終方式は SWE.2 で VS Code API 一次情報を検証して確定。 |
| `FR-DIFF-008` | 提供チャネル・遅延ロード・セキュリティ境界 | コア差分（`001`〜`005`）は Web・スタンドアロン・VS Code の全 3 チャネルで提供。`006` は Web・スタンドアロン、`007` は VS Code。差分エンジン・UI は遅延バンドル（`js/diff.js`）に分離し、通常起動・高速モード性能（`NFR-006`）を保護。DOMPurify 一元サニタイズ（`NFR-003`）を維持。 |

### 3.2 ユーザー承認待ちの 5 論点

1. **GitHub Diff URL の MVP 範囲**: (A・推奨) `/commit/<sha>` に加え API 構造が共通な `/compare/...`・`/pull/<num>/files` も MVP に含める ／ (B) `/commit/<sha>` のみに絞る
2. **Visual モードとの関係**: (A・推奨) MVP は高速モード基盤の Side-by-Side 差分表示に集中し、Visual 16 スタイル適用・印刷は Phase 3D 拡張へ分離 ／ (B) MVP から Visual モードにも対応
3. **図表差分の MVP 粒度**: (A・推奨) MVP は「描画済み図の並置＋変更ありバッジ＋折りたたみソース差分」、Mermaid SVG 内部ノード/辺色分けは Phase 3D（別 PR 可） ／ (B) MVP から SVG 内部色分けまで含める
4. **表示形式と体裁無視トグル**: Side-by-Side 既定＋「体裁変更を無視」既定 ON（厳密比較トグルあり）、Unified（1 ペイン統合）表示は Phase 3D 送り、でよいか
5. **ドメイン新設**: 第 12 ドメイン `DIFF`（`doc/1.SRS/features/diff.md`）を新設し、上記 `FR-DIFF-001`〜`008` の構成で `doc/1.SRS.md`・`features/diff.md` へ反映してよいか

---

## 4. 実装評価（Phase 4）の合格基準（案）

SWE.1〜SWE.2 で定量基準を確定する前提での初期評価軸：

| 観点 | 評価基準 | 検証レベル |
| :--- | :--- | :--- |
| 構文非破壊性 | コードスパン・コードブロック・数式（KaTeX）・表・図ブロック内に差分マークアップ（`<span ...>` 等）が文字列として漏出しないこと | L1 / L3 / L4 |
| ノイズ耐性 | 表の桁揃え変更・段落内の折り返し改行変更のみでは差分として誤検知しないこと | L1 |
| 意味的差分精度 | 表の 1 セル変更で該当セルのみ強調、章の追加・削除・移動で変更目次が正しく機能すること | L1 / L3 |
| GitHub Commit URL | 例示 URL（`/commit/<sha>#diff-<sha256>`）を含む単一・複数・追加・削除・リネーム・非 MD・404・レート制限を正しく処理できること | L1 / L2 / L3 |
| VS Code 差分体験 | Git 差分エディタ（`git:` ↔ `file:`）および 2 ファイル比較から起動でき、両側の相対画像表示・C4 図含む図表描画・変更追従・Light/Dark テーマ連動が動作すること | L2 / L3（実機） |
| 性能・安全性 | 通常起動（非差分）の初期バンドル肥大を最小限に抑えること（差分本体は遅延ロード）、DOMPurify 境界を維持し XSS を許さないこと | L0 / L2 / L3 |
| 静的・回帰品質 | `npm run test:gate`（L0〜L2）・影響 E2E・`npm run check:arch` がすべて合格すること | L0〜L3 |

---

## 5. 進捗ログ（最新状態）

- [x] `feature/Gemini-markdown-diff` を最新 `origin/canary`（`dd05de2`：v1.14.0、`#673`、`#602`、`#690` 反映済み）へ `--onto` リベースしリモートへ push 済み
- [x] Issue #26・例示 GitHub Commit Diff URL（`#diff-` の SHA-256 仕様）・添付画像・既存コードベース・最新 SRS / `tools/doc-id-refs.cjs` を確認
- [x] Phase 1（SWE.1）要求仕様案（`FR-DIFF-001`〜`008`・承認待ち 5 論点）を策定し、`work/issue-26-diff/plan.md` および `origin/agent-notes/issue-26-diff` を更新
- [ ] **次のアクション**: SWE.1 要求仕様案（5 論点）のユーザー承認 → `doc/1.SRS.md`・`doc/1.SRS/features/diff.md`・`tools/doc-id-refs.cjs` への反映と最終承認
