# AGENTS.repo.md

本リポジトリ（Lucivo）固有の規則・例外を定める。`AGENTS.md` や `.claude/skills/` と食い違うときは本ファイルを優先する（`AGENTS.md` 4 章）。共有ファイルではないため他リポジトリへ持ち出さない。常時ロードされるため **20 KB 以下**に保つ。

## 1. リポジトリの概要

- ブラウザ単体で動く Markdown / Mermaid ビューアー（HTML/CSS と `src/` の TS/JS を esbuild で束ねた構成）。
- 配布物は Web 版 `public/` とスタンドアロン版 `dist/`（git 管理外）。`public/` のビルド出力（`js/` 全部、`css/style.css`、`css/modes/`、`samples/samples-data.js`）はコミットしない。クローン後は `npm ci` → `npm run build`（スタンドアロンは `npm run build:standalone`）。`doc/`・`tests/`・`tools/`・`work/` は配布物に含めない（`doc/2.ARCHITECTURE.md` 6.1）。
- `tests/`・`tools/` のスクリプトは CommonJS（`.cjs`）。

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

※文書内の `js/app.js` 等のパスは `public/` からの相対パス。`dtp` の本番素材置き場は `public/assets/` と読み替える。

## 3. ローカル開発環境・編集と検証の規則

- 初期設定: `npm install`、`npx playwright install chromium`。開発 PC は Windows（Git Bash / PowerShell）。Python は `uv` 管理（`uv run --with <pkg>`）。
- **シェル経由のファイル書き込み禁止（厳守）**: バックスラッシュ・バッククォート・`$` を含む内容に限らず、ファイル作成・編集・追記・置換やコミットメッセージ・PR/Issue 本文の作成は**必ずエディタ系ツールで行う**。ヒアドキュメント（`<<'EOF'`）、`node -e`、Python/sed 文字列埋め込みでの書き換えを禁止する（コミット・PR/Issue は一時ファイルへ書いて `git commit -F` / `--body-file` で渡す）。ツールの警告（`SyntaxWarning` 等）は誤りとして即修正する。規則違反時は気付いたタイミングと破損有無を報告し、事後発覚時は再発防止策を提案する。
- **Lint**: `npm run lint` で制御文字・不可視文字（BOM・ゼロ幅空白等、全角空白は除く）と eslint を検査する。`public/js/` 等のビルド生成物があると eslint が失敗するため、クリーンな状態で実行する。
- **テスト**: `npm test`（`pretest` でビルド後に `node tests/e2e.cjs` を Playwright で実行）。個別再テストは `node tests/e2e.cjs <関数名またはTC ID>` で部分実行する（`node -e` 禁止）。直接実行時は先に `npm run build:standalone`（Web 版も確認時は `npm run build:prod`）。
- **Markdown 表整形**: `node agents-support-tools/md-table-align/align-tables.cjs <ファイル>` を使用。

## 4. 版番号とリリース（`AGENTS.md` 1.9・`release` スキルの例外）

- 版番号は `package.json` の `version` と `README.md`・`README.en.md` 本文の「**Version**」に揃え、`release/*` ブランチではこれらと `release-notes.md`・`release-notes.en.md` のみを更新する（版表記の `<run_id>` は CI が `LUCIVO_VERSION_OVERRIDE` で注入、E2E は `tools/check-ci-changes.cjs` により自動スキップ）。
- 詳細な GitHub Release・Pages 公開・確認手順は **[doc/9.運用資料_リリース手順.md](doc/9.運用資料_リリース手順.md)** を参照する。

## 5. 「Visualモードの追加訴求ポイントの提案依頼」の定型ワークフロー

該当依頼時は **[doc/9.運用資料_Visualモード追加訴求ワークフロー.md](doc/9.運用資料_Visualモード追加訴求ワークフロー.md)** に従い、特段の停止指示がない限り `dtp（設計） → swe1〜swe3 → test → dtp（校正） → commit → PR 発行` を途中承認省略で一気通貫実行する。

## 6. ブランチ運用・`main` への反映（`branch-strategy` スキル補足）

- **Canary 検証（`canary`）**: Push で `deploy.yml` がテスト用 URL（`/preview/`）へ自動デプロイ。履歴整理・ツリー完全一致検証後に `main` 向け PR を出し、`lint`・`test` 通過で `canary-auto-merge.yml` が自動 FF マージ＆ブランチ削除する（識別は `build id` で一意に行う）。
- **正式リリース（`release/vX.Y.Z`）**: `main` 向け PR へユーザーが `/self-approve` コメントすることで FF マージ → `release.yml` → `deploy.yml` が連鎖実行される。
- **ツール別個別ブランチ名**: 進行中の `canary`（なければ `origin/main`）から分岐し、Claude Code は `feature/Claude-Code-<変更内容>`、Antigravity（Gemini）は `feature/Gemini-<変更内容>`（ケバブケース）とする。
- 当面関係者はユーザー本人のみのため、整合が取れていれば `canary` や feature ブランチの履歴書き換え可。

## 7. Dependabot（`branch-strategy` スキルの例外）

- **Dependabot security updates はオフ**: 自動 PR が `package.json` / `package-lock.json` のみ更新し `public/vendor/` と `src/ts/` の `EXPORT_URLS` が古いまま残るため（ライブラリ更新は 3 箇所を揃えて手動実施）。
- **Dependabot version updates は `github-actions` のみオン**（`.github/dependabot.yml`）。アクションは GitHub 製のみ許可し、マイナー・パッチ付きタグ（例: `actions/checkout@v7.0.1`）で指定。Node.js は全ワークフローで `26` に揃える。Dependabot PR は自動マージされないため CI 結果を見てユーザーがマージする。

## 8. モデルの区分の対応（`AGENTS.md` 1.11）

モデルの切り替えを伝えるときは下表の名前・推論の強さ（Effort）で伝える。

| 区分 | Claude Code        | Antigravity                                               |
| :--- | :----------------- | :-------------------------------------------------------- |
| 軽量 | Haiku 5.5・Medium  | Gemini 4 Hydrogen・Medium（高速・低コストの定型作業向け） |
| 標準 | Sonnet 5.5・Medium | Gemini 4 Neon・Medium（複雑なコーディング・分析の標準）   |
| 上位 | Opus 5.5・High（デザイン・試作往復は Fable 5.2・High も可） | Gemini 4 Carbon・High（最難関設計・セキュリティ向け。コーディング中心は Neon・High も可） |

- 軽量は手順確定・機械検証可能な作業に使い、完了前に `npm run lint` と差分確認を行う。
- Antigravity は Gemini 枠を使う（Claude/GPT は別枠。Claude 作業は Claude Code で行い総作業量を増やす）。表にないモデル（Orchestrator 等）は試してから区分を決める。
- ツール選定はその時点の使用量残りで決める（`AGENTS.md` 1.11）。

## 9. 発表モードの段階ごとの文書とテスト

発表モード（`doc/2.ARCHITECTURE.md` 5.8、`src/ts/modes/modes.json` の `stage`）は Web 版先行で検証し、利用者には段階を見せない。

| 段階           | 文書                                       | テスト                                                 |
| :------------- | :----------------------------------------- | :----------------------------------------------------- |
| `stage: "web"` | 体験の狙い・操作・判断根拠に絞って記載     | 共通関門（`ARC-PRESENTMODE-007`）＋核心の少数テスト    |
| `stage: "all"` | 展開時に正式機能と同じ粒度へ拡充           | 展開時に操作網羅テストを追加                           |
| 廃止           | モード文書と `modes/README.md` の 1 行削除 | モードのテスト削除（消し忘れは `npm run lint` で検知） |

## 10. PR 作成・Push 後の CI・自動マージ・デプロイ監視（`AGENTS.md` 1.11 補足）

- E2E 所要時間は約 8〜10 分（文書のみは約 20 秒）。「PR 作成まで」と明示されていない限り、CI 通過 → 自動マージ（または `/self-approve` 後の `Release`）→ `Deploy` 完了 → ローカル `main` 同期まで見届ける。
- 待機時は必ず `schedule` 等のタイマー（文書のみ 1 分、E2E あり 6〜10 分）を起動してターンを終える。起床時に `BEHIND` なら `gh pr update-branch <PR番号> --rebase` 等で追従し再監視する。

## 11. 言語別ページの文言（日本語版を正とする）

Web 版 `/ja/`・`/en/`（#443）の `<title>`・`<meta name="description">`・OGP は日本語版を正とし、日本語版更新時は同じ作業内で英語版も英訳更新する（目安: 日本語 120 字前後、英語 155 字前後）。
