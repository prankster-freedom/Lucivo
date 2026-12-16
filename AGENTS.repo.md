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
- **Lint**: `npm run lint` で制御文字・不可視文字（BOM・ゼロ幅空白等、全角空白は除く）と eslint を検査する。`public/js/` 等のビルド生成物があると eslint が失敗するため、クリーンな状態で実行する。
- **テスト**: `npm test`（`pretest` でビルド後に `node tests/e2e.cjs` を Playwright で実行）。個別再テストは `node tests/e2e.cjs <関数名またはTC ID>` で部分実行する。VS Code 拡張版の実機テストは `npm run test:vscode`（VS Code を取得・起動。CI 外。画面のない Linux では `xvfb-run -a` を付ける）で、`vscode-extension/` や受け渡し（`src/ts/ui/vscode-bridge.ts`）を変えたときに実行する。
- `tests/`・`tools/` のスクリプトは CommonJS（`.cjs`）。

## 4. 版番号とリリース（`release` スキルの具体値と例外）

`release` スキルの標準構成（`.claude/skills/release/SKILL.md`・`standard-setup.md`・`versioning.md`・`vscode-publishing.md`）に従う。本リポジトリの具体値と標準からの例外は次のとおり。

- **具体値**: 単位名は `lucivo`（製品名 `Lucivo` / `Lucivo Canary`、版注入環境変数 `LUCIVO_VERSION_OVERRIDE`、VS Code 拡張 Publisher `miyabitones`、拡張 ID `lucivo` / `lucivo-canary`）。配布先は GitHub Release（ZIP・`.vsix`）、GitHub Pages（本番 `/`・Canary `/preview/`）、VS Code Marketplace・Open VSX。`release/*` PR の E2E 自動スキップ判定は `tools/check-ci-changes.cjs` で行う。
- **例外 1（PR 検証ワークフロー名）**: 標準の `ci.yml` に当たるファイル名は `e2e.yml` とし、必須チェックは `lint`・`test` に加え WebKit 検証の `test-webkit` とする。
- **例外 2（配布ファイル名）**: 公開済みの名前との後方互換を保つため、正式版は `Lucivo-vX.Y.Z.zip`・`Lucivo-vscode-vX.Y.Z.vsix`、Canary は `Lucivo-canary-vX.Y.P.zip`・`Lucivo-canary-vscode-vX.Y.P.vsix` とする。
- **例外 3（Canary の既定配布対象）**: Canary（`canary-release.yml`）は既定（`canary` push・正式版リリース後の自動作り直し・通常の手動実行）では Web 版（`/preview/`）とスタンドアロン版（ZIP）のみをビルド・公開する。VS Code 拡張版（`.vsix` の添付および Marketplace・Open VSX への公開）は、`workflow_dispatch` で `publish_vscode=true` を指定したときのみ実行する。
- 公開後の確認項目とストア初回準備の具体値は **[doc/9.運用資料_リリース手順.md](doc/9.運用資料_リリース手順.md)** を参照する。

## 5. 「Visualモードの追加訴求ポイントの提案依頼」の定型ワークフロー

該当依頼時は **[doc/9.運用資料_Visualモード追加訴求ワークフロー.md](doc/9.運用資料_Visualモード追加訴求ワークフロー.md)** に従い、特段の停止指示がない限り `dtp（設計） → swe1〜swe3 → test → dtp（校正） → commit → PR 発行` を途中承認省略で一気通貫実行する。

## 6. ブランチ運用・`main` への反映（`branch-strategy` スキル補足）

- **Canary 経由の厳守（`feature/*` → `canary` → 正式リリース時に履歴整理 → `main` → `release/vX.Y.Z`）**: 個別の機能開発・修正は `feature/*` / `fix/*` から **`main` へ直接 PR を出さず、まず `canary` ブランチへ統合・Push して Canary リリースを行う**。`main` への昇格は正式リリースのタイミング（またはユーザー指示時）に行う。
- **Canary 検証（`canary`）**: Push で `canary-release.yml` が Canary の配布物を作り、続く `deploy.yml` がテスト用 URL（`/preview/`）へ自動デプロイ。正式リリースのタイミングで履歴整理・ツリー完全一致検証後に `canary` → `main` の PR を出し、`lint`・`test` 通過で `canary-auto-merge.yml` が自動 FF マージ＆ブランチ削除する（`canary` 以外のブランチからの `main` 向け PR は自動マージしない。識別は `build id` で一意に行う）。
- **正式リリース（`release/vX.Y.Z`）**: `canary` 昇格後の最新 `main` から `release/vX.Y.Z` を作成し、`main` 向け PR へユーザーが `/self-approve` コメントすることで FF マージ → `release.yml` → `deploy.yml`・`canary-release.yml`（`main` から Canary を作り直す）→ `deploy.yml` が連鎖実行される。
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

- E2E 所要時間は約 8〜10 分（文書のみは約 20 秒）。「PR 作成まで」と明示されていない限り、CI 通過 → 自動マージ（または `/self-approve` 後の `Release`）→ `Deploy` 完了 → ローカル `main` 同期まで見届ける。
- 待機時は必ず `schedule` 等のタイマー（文書のみ 1 分、E2E あり 6〜10 分）を起動してターンを終える。起床時に `BEHIND` なら `gh pr update-branch <PR番号> --rebase` 等で追従し再監視する。

## 11. 言語別ページの文言（日本語版を正とする）

Web 版 `/ja/`・`/en/`（#443）の `<title>`・`<meta name="description">`・OGP は日本語版を正とし、日本語版更新時は同じ作業内で英語版も英訳更新する（目安: 日本語 120 字前後、英語 155 字前後）。

## 12. 利用中の AI ツールと契約形態（`AGENTS.md` 1.2）

本リポジトリの開発では、以下の AI ツールをすべて**個人サブスク契約**で利用する。作業時は利用ツールに対応する定義ファイルのみを参照する（`cost-management` スキル）。

| ツール         | 契約形態                             | コスト・キャッシュ管理の参照先                                           |
| :------------- | :----------------------------------- | :----------------------------------------------------------------------- |
| Claude Code    | 個人サブスク（Pro / Max プラン枠内） | `.claude/skills/cost-management/references/cost-claude-code.md`          |
| Antigravity    | 個人サブスク（Pro / Ultra）          | `.claude/skills/cost-management/references/cost-antigravity.md`          |
| GitHub Copilot | 個人サブスク                         | `.claude/skills/cost-management/references/cost-github-copilot.md`       |
