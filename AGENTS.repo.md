# AGENTS.repo.md

本リポジトリ（Lucivo）固有の規則・例外を定める。`AGENTS.md` や `.claude/skills/` と食い違うときは本ファイルを優先する（`AGENTS.md` 4 章）。共有ファイルではないため他リポジトリへ持ち出さない。常時ロードされるため **20 KB 以下**に保つ。

## 1. リポジトリの概要

**Lucivo** は、ブラウザ単体で動く Markdown / Mermaid ビューアーで、Web 版 `public/`、スタンドアロン版 `dist/`（git 管理外）、VS Code 拡張版 `vscode-extension/`（機能はスタンドアロン版と同じ。包装は `npm run build:vscode`）を配布する。

| 知りたいこと                                 | 正とする文書                                                     |
| :------------------------------------------- | :--------------------------------------------------------------- |
| 要求、基本方針                               | [doc/1.SRS.md](doc/1.SRS.md)                                     |
| 動作環境・ビルド構成、同梱ライブラリの版     | [doc/2.ARCHITECTURE.md](doc/2.ARCHITECTURE.md) 1 章              |
| ディレクトリ構成、配布物の構成               | [doc/2.ARCHITECTURE.md](doc/2.ARCHITECTURE.md) 3 章・6.1         |
| 初期設定、テストの実行方法・部分実行・注意点 | [doc/4.test_spec/README.md](doc/4.test_spec/README.md)           |
| リリース・Pages 公開の手順                   | [doc/9.運用資料_リリース手順.md](doc/9.運用資料_リリース手順.md) |
| 定期品質チェック・巡回点検計画（Track 2〜4） | [doc/9.運用資料_定期品質チェック計画.md](doc/9.運用資料_定期品質チェック計画.md) |

- `public/` のビルド出力（`js/` 全部、`css/style.css`、`css/modes/`、`samples/samples-data.js`）はコミットしない。クローン後は `npm ci` → `npm run build`（スタンドアロンは `npm run build:standalone`）。`doc/`・`tests/`・`tools/`・`work/` は配布物に含めない。

## 2. ドキュメントの格納先（`doc` スキルの例外）

プロジェクトルートはリポジトリ直下（`./`）。番号付き構成を正とする。

| 種類                 | 本リポジトリの格納先                                                      |
| :------------------- | :------------------------------------------------------------------------ |
| DTP デザイン仕様     | `doc/0.DTP/`（本番素材は `public/assets/`）                               |
| 要求仕様書           | `doc/1.SRS.md`, `doc/1.SRS/features/<feature名>.md`                       |
| アーキテクチャ設計書 | `doc/2.ARCHITECTURE.md`                                                   |
| 詳細設計書           | `doc/3.sw_design_notes/features/`（目次 `README.md`）                     |
| テスト仕様書         | `doc/4.test_spec/`（テスト実装上の注意は `doc/4.test_spec/README.md`）    |
| 変更要求             | GitHub Issue 管理（既存 `doc/6.change_request/CR-*.md` は履歴として残す） |
| README の画像        | `doc/images/readme/`（配布物 `public/` に入れない）                       |
| 運用資料             | `doc/9.運用資料_<名前>.md`（例: リリース手順）                            |

※文書内の `js/app.js` 等のパスは `public/` からの相対パス。`dtp` の本番素材置き場は `public/assets/` と読み替える。

## 3. ローカル開発環境と検証

- 開発 PC は Windows（Git Bash / PowerShell）。Python は `uv` 管理（`uv run --with <pkg>`）。
- **ファイルの書き込み（`AGENTS.md` 1.5 の補足）**: コミットメッセージ・PR/Issue 本文は一時ファイルへエディタ系ツールで書き、`git commit -F` / `--body-file` で渡す。`node -e`・Python の文字列埋め込みでの書き換えも禁止する。ツールの警告（`SyntaxWarning` 等）は誤りとして即修正し、規則違反に気付いたら気付いたタイミングと破損の有無を報告する（事後発覚時は再発防止策を提案する）。
- **レベル別検証（Fail-Fast）**: `npm run test:static`（エイリアス `npm run lint`: 制御文字・文書・ID・依存マップ・モード/トーン・ESLint・型検査・L0 単体）、`npm run test:unit`（L1）、`npm run test:integration`（L2）、`npm run test:gate`（L0→L1→L2 一括）、`npm run test:node`（Node 全 33 本）。`public/js/` 等のビルド生成物があると eslint が失敗するため、クリーンな状態で実行する。
- **E2E・健全性・巡回**: `npm test`（`pretest` 後に全 Chromium E2E）。部分実行は `node tests/e2e.cjs --affected <base> [head]` / `--domain=<DOMAIN>` / `<スイート名またはTC ID>`、WebKit は `npm run test:e2e:webkit`、一覧は `--list`。Track 3 は `npm run check:arch`（`--strict`）、Track 4 前処理は `npm run patrol:brief -- --part <1..9>`。VS Code 実機は `npm run test:vscode`（CI 外。Linux 無画面時は `xvfb-run -a`）。
- `tests/`・`tools/` のスクリプトは CommonJS（`.cjs`）。
- **PDF 変換ローカル診断（`tools/diagnose-pdf2md.cjs`）**: `--convert` は DOM Canvas のない Node.js 向け簡易ラスタライザ（`software-rasterizer.ts`）で切り出し画像を生成するため、画像内テキストは `■` プレースホルダになる。比較・確認用出力をユーザーへ提示する際はこの仕様を事前に明記し、切り出し画像の画質確認は Web 版または VS Code 拡張版（実 Canvas 2D）で行う。

## 4. 版番号とリリース（`release` スキルの具体値と例外）

`release` スキルの標準構成（`.claude/skills/release/SKILL.md`・`standard-setup.md`・`versioning.md`・`vscode-publishing.md`）に従う。本リポジトリの具体値と標準からの例外は次のとおり。

- **具体値**: 単位名は `lucivo`（製品名 `Lucivo` / `Lucivo Canary`、版注入環境変数 `LUCIVO_VERSION_OVERRIDE`、VS Code 拡張 Publisher `miyabitones`、拡張 ID `lucivo`（正式版・プレリリース共通））。配布先は GitHub Release（ZIP・`.vsix`）、GitHub Pages（本番 `/`・Canary `/preview/`）、VS Code Marketplace・Open VSX。`release/*` PR の E2E 自動スキップ判定は `tools/check-ci-changes.cjs` で行う。
- **例外 1（PR 検証ワークフロー名・段階ゲート）**: 標準の `ci.yml` に当たるファイル名は `e2e.yml`（名前 `E2E Tests`）とし、`changes`・`lint`（L0）→ `unit-integration`（L1→L2）→ `test`（Chromium）・`test-webkit`（WebKit）の 4 段階 Fail-Fast 構成とする（必須ステータスチェック名は `lint`・`test` を維持）。
- **例外 2（配布ファイル名）**: 公開済みの名前との後方互換を保つため、正式版は `Lucivo-vX.Y.Z.zip`・`Lucivo-vscode-vX.Y.Z.vsix`、Canary は `Lucivo-canary-vX.Y.P.zip`・`Lucivo-canary-vscode-vX.Y.P.vsix` とする。
- **例外 3（Canary の既定配布対象）**: Canary（`canary-release.yml`）は既定（`canary` push・正式版リリース後の自動作り直し・通常の手動実行）では Web 版（`/preview/`）とスタンドアロン版（ZIP）のみをビルド・公開する。VS Code 拡張版（`.vsix` の添付および Marketplace・Open VSX への公開）は、`workflow_dispatch` で `publish_vscode=true` を指定したときのみ実行する。
- 公開後の確認項目とストア初回準備の具体値は **[doc/9.運用資料_リリース手順.md](doc/9.運用資料_リリース手順.md)** を参照する。

## 5. 「Visualモードの追加訴求ポイントの提案依頼」の定型ワークフロー

該当依頼時は **[doc/9.運用資料_Visualモード追加訴求ワークフロー.md](doc/9.運用資料_Visualモード追加訴求ワークフロー.md)** に従い、特段の停止指示がない限り `dtp（設計） → swe1〜swe3 → test → dtp（校正） → commit → PR 発行` を途中承認省略で一気通貫実行する。

## 6. ブランチ運用・4 トラック品質保証（`branch-strategy` スキル補足）

- **Canary 経由の厳守（`feature/*` → `canary` → 正式リリース時に履歴整理 → `main` → `release/vX.Y.Z`）**: 個別の機能開発・修正は `feature/*` / `fix/*` から **`main` へ直接 PR を出さず、まず `canary` ブランチへ PR 統合して Canary リリースを行う**。`main` への昇格は正式リリースのタイミング（またはユーザー指示時）に行う。
- **Track 1（push 影響実行＋ブランチ別 PR ゲート）**:
  - **push 時（`unit-push.yml`）**: `feature/*` / `fix/*`（OPEN PR 未作成時）および `canary` / `maintenance/*` への push ごとに `resolveAffectedUnitTests` で影響 L1/L2 のみ自動実行（共通基盤・テスト基盤変更は全件、影響 0 件・OPEN PR 済みはスキップ）。
  - `feature/*` / `fix/*` → `canary`: L0 → L1/L2 **影響部分**（共通基盤・テスト基盤変更や `ci:full-e2e` は全件）→ L3 Chromium **影響部分**（WebKit 既定スキップ。必要時は PR ラベル `ci:webkit` または `ci:full-e2e`）。
  - `canary` → `main` および `*` → `maintenance/*`: L0 → L1/L2 **全件** → L3 **影響部分＋主要スモークの 2 エンジン**（共通基盤・ビルド・依存変更や `ci:full-e2e` は全件。文書/版番号/非配布ツールのみは L3 スキップ）。`canary` → `main` は 4 チェック通過で `canary-auto-merge.yml` が自動 FF マージ＆ブランチ削除。
  - `release/vX.Y.Z` → `main` / `maintenance/vX.Y`: L0 → L1/L2 **全件**（L3 スキップ）。`/self-approve` コメントで FF マージ → `release.yml` → `deploy.yml`・`canary-release.yml` → `deploy.yml` が連鎖実行。
- **Track 2〜4（定期検証・アーキテクチャ健全性・巡回内部品質）**: `scheduled-regression.yml`（毎日 04:00 JST 変更規模ゲート）と `scheduled-quality.yml`（毎日 04:15 JST 変更規模ゲート）、9 パート巡回の運用手順と閾値は **[doc/9.運用資料_定期品質チェック計画.md](doc/9.運用資料_定期品質チェック計画.md)** を参照する。
- **ツール別個別ブランチ名**: 進行中の `canary`（なければ `origin/main`）から分岐し、Claude Code は `feature/Claude-Code-<変更内容>`、Antigravity（Gemini）は `feature/Gemini-<変更内容>`（ケバブケース）とする。
- 当面関係者はユーザー本人のみのため、整合が取れていれば `canary` や feature ブランチの履歴書き換え可。

## 7. Dependabot（`branch-strategy` スキルの例外）

- **Dependabot security updates はオフ**: 自動 PR が `package.json` / `package-lock.json` のみ更新し `public/vendor/` と `src/ts/` の `EXPORT_URLS` が古いまま残るため（ライブラリ更新は 3 箇所を揃えて手動実施）。
- **Dependabot version updates は `github-actions` のみオン**（`.github/dependabot.yml`）。アクションは GitHub 製のみ許可し、マイナー・パッチ付きタグ（例: `actions/checkout@v7.0.1`）で指定。Node.js は全ワークフローで `26` に揃える。Dependabot PR は自動マージされないため CI 結果を見てユーザーがマージする。

## 8. 開発ツール

本リポジトリの開発で PC に導入して使うツールは下表のとおり（`devtools` スキル）。npm の依存（esbuild・eslint 等）は `package.json` と `package-lock.json` で管理するため載せない。

| ツール             | 用途                              | 必要な版                                           |
| :----------------- | :-------------------------------- | :------------------------------------------------- |
| Git                | バージョン管理                    | 指定なし                                           |
| Node.js・npm       | ビルド、Lint、E2E、補助スクリプト | Node.js 26（CI と同じ）。npm は同梱版以上          |
| GitHub CLI（`gh`） | PR・Issue・リリースの操作         | 指定なし                                           |
| uv                 | Python の導入と版の管理           | 指定なし                                           |
| Python             | エージェントの作業用の補助（製品のビルド・テストには不要） | 指定なし（uv で導入する） |
| Playwright（Chromium・WebKit） | E2E テスト（WebKit は Safari 相当の確認時のみ） | `package.json`・`package-lock.json` の版に合わせる |

## 9. 発表モードの段階ごとの文書とテスト

発表モード（`doc/2.ARCHITECTURE.md` 5.8、`src/ts/modes/modes.json` の `stage`）は Web 版先行で検証し、利用者には段階を見せない。

| 段階           | 文書                                       | テスト                                                 |
| :------------- | :----------------------------------------- | :----------------------------------------------------- |
| `stage: "web"` | 体験の狙い・操作・判断根拠に絞って記載     | 共通関門（`ARC-PRESENTMODE-007`）＋核心の少数テスト    |
| `stage: "all"` | 展開時に正式機能と同じ粒度へ拡充           | 展開時に操作網羅テストを追加                           |
| 廃止           | モード文書と `modes/README.md` の 1 行削除 | モードのテスト削除（消し忘れは `npm run lint` で検知） |

## 10. PR 作成・Push 後の CI・自動マージ・デプロイ監視（`AGENTS.md` 1.2 補足）

- 所要時間目安: 文書のみ約 30 秒〜1 分、L0〜L2 のみ約 1 分、影響部分 E2E 約 2〜5 分、スモーク付き 2 エンジン約 4〜6 分、全件 E2E 約 15〜18 分。「PR 作成まで」と明示されていない限り、CI 通過 → 自動マージ（または `/self-approve` 後の `Release`）→ `Deploy` 完了まで見届ける。
- `work-planning` スキル 5 章に従い、まず `gh run watch <run_id> --interval 30 --exit-status` をバックグラウンド起動し、起床時に `BEHIND` なら `gh pr update-branch <PR番号> --rebase` 等で追従し再監視する。

## 11. 言語別ページの文言（日本語版を正とする）

Web 版 `/ja/`・`/en/`（#443）の `<title>`・`<meta name="description">`・OGP は日本語版を正とし、日本語版更新時は同じ作業内で英語版も英訳更新する（目安: 日本語 120 字前後、英語 155 字前後）。

## 12. 利用中の AI ツールと契約形態（`AGENTS.md` 1.2）

本リポジトリの開発では、以下の AI ツールをすべて**個人サブスク契約**で利用する。作業時は利用ツールに対応する定義ファイルのみを参照する（`cost-management` スキル）。

| ツール         | 契約形態                             | コスト・キャッシュ管理の参照先                                           |
| :------------- | :----------------------------------- | :----------------------------------------------------------------------- |
| Claude Code    | 個人サブスク（Pro / Max プラン枠内） | `.claude/skills/cost-management/references/cost-claude-code.md`          |
| Antigravity    | 個人サブスク（Pro / Ultra）          | `.claude/skills/cost-management/references/cost-antigravity.md`          |
| GitHub Copilot | 個人サブスク                         | `.claude/skills/cost-management/references/cost-github-copilot.md`       |
