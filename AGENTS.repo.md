# AGENTS.repo.md

本リポジトリ（Lucivo）固有の規則・例外を定める。`AGENTS.md` や `.claude/skills/` と食い違うときは、本ファイルを優先する（`AGENTS.md` 4 章）。共有ファイルではないため、他のリポジトリへ持ち出さない。

## 1. リポジトリの概要

- Lucivo は、ブラウザ単体で動く Markdown と Mermaid のビューアー（HTML / CSS と、`src/` の TypeScript・JavaScript を esbuild で束ねたスクリプト。サーバーの処理なしで動く）
- 配布物は 2 種類ある。Web 版は `public/`、スタンドアロン版（ZIP を展開して `index.html` を開く使い方）は `dist/`（git 管理外）に置く。`public/` のビルドの出力（`js/` の全部、`css/style.css`、`css/modes/`、`samples/samples-data.js`）はコミットしない。クローンした後は `npm ci` と `npm run build` を実行してから `public/index.html` を開く。`dist/` は `node tools/build-app.cjs --channel standalone`（`npm run build:standalone`）で作る。`doc/`・`tests/`・`tools/`・`work/` は配布物に含めない（`doc/2.ARCHITECTURE.md` 6.1）
- `tests/`・`tools/` のスクリプトは CommonJS で、拡張子を `.cjs` にする

## 2. ドキュメントの格納先（doc スキルの例外）

プロジェクトのルートはリポジトリ直下（`<プロジェクト>/` = `./`）。作業の流れに沿った番号付きの構成を正とする。

| 種類                 | doc スキルの既定                                | 本リポジトリ                                |
| :------------------- | :---------------------------------------------- | :------------------------------------------ |
| DTP デザイン仕様     | `doc/DTP/`                                      | `doc/0.DTP/`（本番素材は `public/assets/`） |
| 要求仕様書           | `doc/SRS.md`, `doc/SRS/features/<feature名>.md` | `doc/1.SRS.md`, `doc/1.SRS/features/<feature名>.md` |
| アーキテクチャ設計書 | `doc/ADS.md`                                    | `doc/2.ARCHITECTURE.md`                     |
| 詳細設計書           | `doc/DesignNotes/<対象>.md`（必要な場合のみ）   | `doc/3.sw_design_notes/features/`（目次は `README.md`） |
| 実装ドキュメント     | ソースコード（および Design Notes）             | 詳細設計ノートの「実装上の注意」（`doc/3.sw_design_notes/features/`）および [doc/4.test_spec/README.md](doc/4.test_spec/README.md)（テスト実装上の注意） |
| テスト仕様書         | `doc/5.test_spec/`                              | `doc/4.test_spec/`                          |
| 変更要求             | `doc/6.change_request/<サービス>/`              | GitHub Issue で管理する（cr スキルの「管理先」）。既存の CR 票（`doc/6.change_request/CR-*.md`）は履歴として残す |
| README の画像        | （定めなし）                                    | `doc/images/readme/`（配布物の `public/` に入れない） |

dtp スキルの本番素材の置き場所 `<プロジェクト>/assets/` は、本リポジトリでは `public/assets/` と読み替える。

ドキュメントの本文で `js/app.js` のように書いたソースのパスは、`public/` からの相対パスである。

## 3. ローカル開発環境

- 初期設定は `npm install`、Chromium の導入は `npx playwright install chromium`
- 開発 PC は Windows。シェルは Git Bash と PowerShell を使える
- Python は uv で管理する（`uv python install --default` で、`python` / `python3` が uv の Python を指す）。`python` が Microsoft Store を開くだけの場合は、WindowsApps の仮のファイルが先に見つかっているため、`uv python list --only-installed` で確認する。パッケージが必要なときは `uv run --with <パッケージ>` を使う
- バックスラッシュ・バッククォート・`$` を含む内容（正規表現、TeX、テンプレートリテラルなど）は、シェルのヒアドキュメントや `node -e` の引数で書かない。ファイルの作成・編集は、エディタ系のツール（AI エージェントのファイル編集機能など）で行う。ヒアドキュメント経由で `\\` が `\` に変わり、スクリプトや数式が壊れたことがある
  - Python や sed などの文字列に置換の内容を埋め込んで回避しない。Python の通常の文字列では `\b` がバックスペース（0x08）に変わり、警告も出ない。一括の置換が必要なときは、置換の内容をエディタ系のツールで書いたファイルから読む
  - コミットメッセージ・PR や Issue の本文も同じ。エディタ系のツールで作業ファイル（`work/` や作業環境の一時フォルダ）に書き、`git commit -F <ファイル>`・`gh pr create --body-file <ファイル>` で渡す。シェルのコマンドを書く途中で、ヒアドキュメントに頼りやすい場面であるため、先にファイルを書いてから実行する
  - 既存のファイルへの追記や、置換のスクリプトも同じ。`cat >> ファイル <<'EOF'` や `node - <<'EOF'` で書かず、エディタ系のツールで編集する
  - ツールの警告（Python の `SyntaxWarning` など）は誤りとして扱い、原因を直してから進める
  - この規則に反した場合は、いつ気付いたか（書いた直後か、後か）と、内容が壊れていないかをユーザーに報告する。書いた直後に気付いて内容を確かめられた場合は、それで足りる。直後に気付けなかった失敗（コミット後やレビューで見つかったもの、内容が壊れていたもの）は、報告だけで済ませず、再発を防ぐワークフローの改善（検査の追加など）を提案する
  - `npm run lint` で、制御文字と見えない文字（BOM、置き換え文字、幅のない空白など。全角の空白は除く）を、すべてのテキストファイル（`src/ts/` を含み、まだコミットしていない新しいファイルも）について検出し、eslint で正規表現の中の制御文字を検出する（CI の `lint` ジョブ）。見えない文字が必要なときは `\uFEFF` のようにエスケープで書く
- ブラウザでの動作確認は `npm test`（`node tests/e2e.cjs`）で行う。`dist/index.html` を `file://` で開き、Playwright（Chromium）で確認する（`npm test` の前に `pretest` が `public/` と `dist/` をビルドする。Web 版のテストは手元のサーバーで `public/` を配る）。`node tests/e2e.cjs` を直接実行するときは、先に `npm run build:standalone`（Web 版も確認する場合は `npm run build:prod`）でビルドする。なお、`npm run build` や `npm run build:prod` で生成された `public/js/` 等が存在すると `npm run lint` の `eslint` が失敗することがあるため、`npm run lint` はビルド生成物を除いたクリーンな状態で実行する
  - 特定の機能やテストケースだけを確認・再テストするときは、`node tests/e2e.cjs <関数名またはTC ID>`（例: `node tests/e2e.cjs TC-STAGE-040`、`node tests/e2e.cjs testCoverAndTables`）で対象スイートだけを部分実行する（`work/test/results.json` は該当 TC の結果だけが差分更新される）。`node -e` のワンライナーでテストコードを実行しない
- Markdown ファイル内の表整形には `node agents-support-tools/md-table-align/align-tables.cjs <Markdown ファイル>` を使用する

## 4. 版番号（`AGENTS.md` 1.9・release スキルの例外）

- 版番号は、README（`README.md` と `README.en.md`）の本文の「**Version**」と `package.json` の `version` に書き、`package.json` と揃える（release スキルの「README の Front Matter の `version`」の例外）。リリースではこれらを同じ版にそろえる
- 画面に表示するバージョン表記は、本番・スタンドアロン配布版が `X.Y.Z (build id: <run_id>)`、Canary 版（`/preview/`）が `X.Y.Z-canary (build id: <run_id>)`、ローカル開発ビルドが `X.Y.Z` とする（`tools/build-app.cjs` が `LUCIVO_VERSION_OVERRIDE` または `package.json` の `version` を埋め込む）
- `release/*` ブランチでは `package.json` の `"version"`、`README.md`、`README.en.md`、`release-notes.md`、`release-notes.en.md` のみを更新する。版の表記はファイルに書いてコミットせず、CI（`release.yml` / `deploy.yml`）がビルドのときに注入する（`doc/2.ARCHITECTURE.md` 6.1 `ARC-DELIVERY-003`）。リリース PR は版番号と文書しか変えないため、`tools/check-ci-changes.cjs` により E2E テストは再実行されない

## 5. 「Visualモードの追加訴求ポイントの提案依頼」の定型ワークフロー

ユーザーから「Visualモードの追加訴求ポイントの提案」を依頼されたときは、次の定型仕様に従って進める。

### 5.1 定型依頼事項と特記事項の扱い

プロダクトコンセプト（`doc/1.SRS.md` 1.1）における Visualモードの基準をさらに訴求する提案・設計・実装を行う。

- **定型依頼事項（常時満たすべき目的）**: 見た目の品質を最優先しつつ、閲覧操作のリアルタイム性は保つ。各種イベントやショーの講演資料・展示素材として、そのまま表示できる。簡易ビューアーで描画していると感じさせない、トップデザイナーが制作したと思える品質。全体の構図から細部の質感までこだわる。
- **特記事項の反映**: 依頼時にユーザーから「今回の特記事項」（注力すべき工程や観点、前回の更新に対するフィードバックなど）が指定された場合は、上記の定型依頼事項に加えてその特記事項も加味して提案・設計・実装を行う。

### 5.2 進行ルール（PR 発行まで承認不要の一気通貫実行）

本定型依頼では、ユーザーから特別な停止指示がない限り、途中工程の【承認】を省略して次の工程を最後まで一気通貫で実行し、Pull Request の発行まで完了させてから結果をまとめて報告する（マージはユーザーの指示があるときに行う）。

1. **`dtp`（Phase 1: デザイン設計）**: 定型依頼事項および今回の特記事項を踏まえ、ラフ案（`doc/0.DTP/roughs/`）や素材（本番 `public/assets/` および `doc/0.DTP/assets/`）を検討・整理し、デザイン仕様書（`doc/0.DTP/`）を更新する。
2. **`swe1` → `swe2` → `swe3`**: 要求仕様書（`doc/1.SRS.md`, `doc/1.SRS/features/`）、アーキテクチャ設計書（`doc/2.ARCHITECTURE.md`）、詳細設計ノート（`doc/3.sw_design_notes/`）（実装上の注意を含む）、ソースコード（`src/index.html`, `src/css/`, `src/ts/`, `src/js/` 等）および同梱サンプル（`public/samples/`）を更新する。
3. **`test`（E2E 自動検証）**: テスト仕様書（`doc/4.test_spec/`）と Playwright テスト（`tests/e2e.cjs`）を更新・実行し、全テストケースの合格とスクリーンショット（ゲラ）出力を確認する。特にビューモード切替（Split / Canvas）、図表倍率切替（Fit / 1:1）、多列テーブルの枠内収容など、表示崩れや動作逆転が起きやすい境界値の検証を含める。
4. **`dtp`（Phase 2: 校正・デザインチェック）**: 出力されたゲラを用いてデザイン仕様および校正チェックリストに照らして検査し、枠はみ出しや文字潰れ、倍率異常がないか目視確認したうえで校正結果（`work/dtp_review/`）を記録して校了とする。
5. **`commit` → PR 発行**: feature ブランチを作成し、Conventional Commits に従ってコミットを分割・push し、`gh pr create` で Pull Request を発行する。

## 6. `main` への反映

`main` への反映とブランチ運用は branch-strategy スキルに従う。`.github/workflows/self-approve.yml` は同スキルのひな形から導入している。

- **Canary 検証とデプロイ（`canary/vX.Y.Z` ブランチ）**: 次期バージョンの機能開発・検証は、最新の `main` から作成した `canary/vX.Y.Z` ブランチ上で行う。`canary/v*` への Push で `.github/workflows/deploy.yml` が自動起動し、テスト用 URL（`https://prankster-freedom.github.io/Lucivo/preview/`）へ Canary 版（`X.Y.Z-canary (build id: <run_id>)`）をデプロイする。公開用 URL（`/`）は最新リリースタグのまま維持される
- **Canary 履歴整理と `main` への Fast-Forward 統合**: カナリー検証が完了したら、`canary/vX.Y.Z` 上でボツ機能＋`Revert` の削除や細かな修正の集約を行い、`git diff "$ORIG_TREE" canary/vX.Y.Z --exit-code` でツリー完全一致を検証してから `main` へ Fast-Forward 統合する。`main` 向け PR（`release/*` 以外、非 Draft、最新の `main` にリベース済み）は、`lint` および `test` の CI が通過すると `.github/workflows/canary-auto-merge.yml` により `/self-approve` を経ずに自動で `main` へ fast-forward マージされ、マージ後に `canary/vX.Y.Z` ブランチを削除する
- **正式リリース（`release/vX.Y.Z` ブランチ PR）**: 正式リリース時は、カナリー統合後の `main` から `release/vX.Y.Z` ブランチを作成して `main` 向け PR を発行し、ユーザーによる `/self-approve` を経て `main` へ fast-forward マージする（`GITHUB_TOKEN` によるマージ後は `workflow_run` で `.github/workflows/release.yml` と `deploy.yml` が連鎖実行され、Official URL `/` と GitHub Release が更新される）

### 6.1 個別開発ブランチとカナリー統合（`canary/vX.Y.Z`）

- 複数の変更や個別機能開発をまとめて試すときは、`canary/vX.Y.Z` ブランチを統合先とし、各 `feature/*` / `fix/*` ブランチから `canary/vX.Y.Z` 向けの PR で取り込む。E2E テスト（`.github/workflows/e2e.yml`）は、`main` と `canary/v*` への PR で実行する
- Claude Code が行う個別作業のブランチは、`feature/Claude-Code-<変更内容>`（ケバブケース。例: `feature/Claude-Code-devtools-update`）とする。進行中の `canary/vX.Y.Z`（なければ `origin/main` から作成する）から分岐し、作業が終わったら `canary/vX.Y.Z` へ統合する。他のツール（Antigravity など）の作業と、ブランチ名で見分けるため
- Antigravity（Gemini）が行う個別作業のブランチは、`feature/Gemini-<変更内容>`（ケバブケース）とする。進行中の `canary/vX.Y.Z`（なければ `origin/main` から作成する）から分岐し、作業が終わったら `canary/vX.Y.Z` へ統合する。他のツール（Claude Code など）の作業と、ブランチ名で見分けるため
- 背景: `main` の履歴を書き換えずに一直線かつ綺麗に保つため。検証中の試行錯誤やボツ機能の Revert は使い捨ての `canary/vX.Y.Z` で受け止め、昇格前の履歴整理とツリー完全一致検証を経てから `main` へ反映する

### 6.2 `canary/vX.Y.Z`・feature ブランチの履歴整理

当面はリポジトリの関係者がユーザー本人のみであるため、ユーザーとの整合が取れていれば `canary/vX.Y.Z` や feature ブランチの履歴を書き換えてよい。`main` へ統合する PR の発行前には、branch-strategy スキルの Phase 2 に従い、細かな修正やボツ機能＋Revert の往復履歴を整理・集約し、`ORIG_TREE` との差分ゼロ検証（`--exit-code` が `0`）を通してから PR を発行する。


## 7. Dependabot security updates（branch-strategy スキルの例外）

Dependabot security updates はオフにする。自動の PR は `package.json` と `package-lock.json` しか更新せず、配布物の `public/vendor/` と、ソース（`src/ts/`）の `EXPORT_URLS` が古いまま残るため。修正済みに見えて、利用者に配布される中身は直っていない状態になる。ライブラリの更新は、3 か所を揃えて手動で行う。

一方、Dependabot version updates は、GitHub Actions のアクションに限ってオンにする（`.github/dependabot.yml` の `github-actions` だけ。npm は対象にしない）。アクションには、上の「配布物が古いまま残る」問題がないため。

- アクションの指定は、SHA に固定せず、マイナー・パッチまで書いたタグ（`actions/checkout@v7.0.1` など）にする。許可するアクションは GitHub 製のみで、タグの付け替えの危険より、版の読みやすさと更新の手間の少なさを採る
- Node.js の版は、全ワークフローで `26` にそろえる（E2E で試した版と、配布物をビルドする版を同じにする）。上げるときは、1 つの PR で全ワークフローを上げる
- Dependabot の PR は、作成者が所有者でないため `canary-auto-merge.yml` の対象にならず、自動でマージされない。CI（lint・test）の結果を見て、ユーザーがマージする

## 8. GitHub Release（release スキルの追加手順）

利用者には GitHub Release（スタンドアロン版の ZIP `Lucivo-v<版>.zip` の 1 つだけを付ける）および GitHub Pages（公開用 URL `/`）で配布する。流れの設計は `doc/2.ARCHITECTURE.md` 6.1（`ARC-DELIVERY-004`・`005`）による。モバイル版 Claude 等、`gh release create` 権限のない環境からでもリリースを完結できるよう、Release 作成と Pages 公開は GitHub Actions（`.github/workflows/release.yml`・`deploy.yml`）で自動化する。

1. **リリース PR の作成（`release/v<版>` ブランチ）**: `package.json` の `"version"`、`README.md`・`README.en.md`（**Version** と、直近 2 版のリリースノート）、`release-notes.md`・`release-notes.en.md`（全版のリリースノート）のみを更新して `main` 向け PR を発行する（版番号と文書しか変えないため E2E はスキップされる）。`release-notes.md` / `release-notes.en.md` の先頭に新しい版の節（`## <版>（yyyy-mm-dd）` / `## <版> (yyyy-mm-dd)`）を追加し、`README.md` / `README.en.md` には同じ節（`### <版>（yyyy-mm-dd）` / `### <版> (yyyy-mm-dd)`）を先頭に追加して、3 つ前になった版の節を消す。
2. **【承認】`/self-approve` によるマージ**: ユーザーが PR に `/self-approve` コメントをすると、`main` へマージされる。
3. **自動ビルド・タグ・GitHub Release 公開（`.github/workflows/release.yml`）**: `main` の `package.json` の `version` に対応するタグ `lucivo-v<版>` が未作成の場合、CI が自動で以下を順に実行する。
   - `LUCIVO_VERSION_OVERRIDE="<版> (build id: <run_id>)"` でスタンドアロン版（`dist/`）をビルドし、`Lucivo-v<版>/` フォルダ構成の ZIP `Lucivo-v<版>.zip` を作成する
   - 注釈付きのタグ `lucivo-v<版>` を作成・push する。注釈の本文には、埋め込んだ版の表記（`<版> (build id: <run_id>)`）をそのまま書く
   - `release-notes.en.md` と `release-notes.md` の該当版の節（日英両方）＋ZIP のダウンロードリンクと使い方を本文にして GitHub Release（タイトル `Lucivo <版>`）を公開し、ZIP を付ける
4. **GitHub Pages の更新（`.github/workflows/deploy.yml`）**: `Release` ワークフローの完了を受けて自動で起動し、最新のタグからビルドし直して公開用 URL（`https://prankster-freedom.github.io/Lucivo/`）を更新する。版の表記はタグの注釈から読むため、ZIP と同じ `<版> (build id: <Release の run_id>)` になる。あわせて `main` からテスト用 URL（`/preview/`）も更新する。
5. **公開後の確認**: GitHub Release ページのリリースノート本文（ZIP 案内および `release-notes.md` の該当版の節が欠落なく反映されていること）、付いている ZIP が `Lucivo-v<版>.zip` の 1 つだけで、展開して `index.html` が開けること、公開用 URL の版の表記が ZIP と同じであること、テスト用 URL が開けることを確かめる。

## 9. モデルの区分の対応（`AGENTS.md` 1.11）

`AGENTS.md` 1.11 の区分に当てるモデルと推論の強さ（Effort）を次のとおりとする。モデルの切り替えを伝えるときは、この表の名前で伝える。

| 区分 | Claude Code        | Antigravity                                                                             |
| :--- | :----------------- | :-------------------------------------------------------------------------------------- |
| 軽量 | Haiku 5.5・Medium  | Gemini 4 Hydrogen・Medium（旧 `Gemini 3.8 Flash` の後継。高速・低コストの日常作業向け） |
| 標準 | Sonnet 5.5・Medium | Gemini 4 Neon・Medium（`Hydrogen` と `Carbon` の中間。複雑なコーディング・分析の標準スイートスポット） |
| 上位 | Opus 5.5・High。デザインと試作の往復は Fable 5.2・High（使える量が心配なら Opus 5.5・High） | Gemini 4 Carbon・High（旧 `Gemini 4 Argon` の後継。最難関の長期推論・大規模設計・セキュリティ向け。コーディング中心なら `Gemini 4 Neon・High` も可） |

- 標準で始めた作業が詰まったとき（原因の分からない失敗が 2 回続いたときなど）は、上位への切り替えを伝える
- 軽量は、手順が決まっていて結果を機械的に確かめられる作業（文言の修正、版の更新、起票、表の整形など）に使う。本リポジトリの規則（日本語の書き方、ヒアドキュメントの禁止、署名の扱いなど）を守れているかを、完了の報告の前に `npm run lint` と差分の確認で確かめる
- Antigravity は Gemini のモデルから選ぶ。Antigravity の Claude・GPT のモデルは、Gemini と別の使用量の枠を使う。Claude の作業は Claude Code で行い、Antigravity では Gemini の枠を使うことで、作業できる量を増やす
- Gemini 4 の 3 階層（`Hydrogen` ＜ `Neon` ＜ `Carbon`）の位置づけは、Google DeepMind の各モデルカードおよび Google Antigravity / Google AI Studio 公式ドキュメント（2026 年 11 月公開）に基づく。`Gemini 3.8 Flash`（→ `Hydrogen`）および `Gemini 4 Argon`（→ `Carbon`）は Leaving Soon の旧世代モデル
- 表にないモデル（Antigravity の Orchestrator（Neon / Carbon / Argon）など）は、区分を決めていない。使うときは、試してからユーザーと区分を決める
- どのツールで作業するかは、その時点の使用量の残りで決める（`AGENTS.md` 1.11「使えるモデルと残量の確認」）。残りは時間で変わるため、この表には書かない

## 10. 発表モードの段階ごとに求める文書とテスト

発表モード（`doc/2.ARCHITECTURE.md` 5.8）は、Web 版で先に提供し、利用者の反応を見て、廃止するか、スタンドアロン版にも展開するかを決める。段階は登録表（`src/ts/modes/modes.json`）の `stage` で表す。利用者には段階を見せず、どの段階のモードも正式な機能として扱う。

| 段階                         | 文書                                                         | テスト               |
| :--------------------------- | :----------------------------------------------------------- | :------------------- |
| Web 版だけ（`stage: "web"`） | モードごとの文書（5.8 の置き場所）を、体験の狙い・操作・判断の根拠に絞って書く | 共通の品質の関門（`ARC-PRESENTMODE-007`）と、体験の核心を確かめる少数のテスト |
| スタンドアロン版にも展開（`stage: "all"`） | 展開するときに、要求・設計を正式な機能と同じ粒度まで書き足す | 展開するときに、操作を網羅するテストを足す |
| 廃止                         | モードの文書と、各 `modes/README.md` の 1 行を消す           | モードのテストを消す |

- 背景: 発表モードは追加と廃止が定期的に起きる。廃止するかもしれない段階で、正式な機能と同じ量の文書とテストを書くと、廃止のたびに費用が無駄になる。一方で、共通の品質（スマホの幅ではみ出さない、`Esc` で元に戻るなど）が欠けると、試してもらう前に評価が下がる。そのため、関門だけはどの段階でも外さない
- 廃止は、登録表の 1 行と、モードのファイルを消すだけで済ませる。消し忘れは `npm run lint`（`ARC-PRESENTMODE-009`）で止める

## 11. PR 作成・Push 後の CI・自動マージ・デプロイ監視

本リポジトリでは `main` や `canary/v*` 向け PR を作成・更新すると `E2E Tests`（約 8〜10 分、文書のみの変更は約 20 秒）が実行され、`main` 向け PR（`release/*` 以外）は通過後に `Canary Auto Merge` → `Deploy` が自動で実行される。また、`canary/v*` への Push では `Deploy`（Canary 環境 `/preview/` への反映）が自動で実行される。

- ユーザーから「PR 作成まで」と明示的に限定されていない限り、**PR を作成しただけで作業完了とみなさず、CI の通過・自動マージ（または `/self-approve` によるマージ後の `Release` 実行）・`Deploy` 完了・ローカル `main` の同期までを見届ける**。
- PR 作成後や push 後に待機が必要な場合は、「CI 通過後に自動マージされます」といった報告だけでターンを終了せず、**必ず `schedule` 等のタイマー（Markdown のみの場合は 1 分、E2E を含む場合は 6〜10 分程度）を起動してからターンを終了する**。
- タイマー起床時に別の PR が先にマージされて `BEHIND` になっていた場合は、`gh pr update-branch <PR番号> --rebase` 等で最新の `main` へ追従させ、再度タイマーを起動してマージ・デプロイ完了まで追跡する。

## 12. 言語別ページの文言（日本語版を正とする）

Web 版の言語別ページ（`/ja/`・`/en/`。#443）の `<title>`・`<meta name="description">`・OGP の文言は、日本語版を正とする。

- 日本語版の文言を更新するときは、同じ作業の中で、英語版を、日本語版に合わせて適切に英訳して更新する。日本語版だけを更新して終わらせない。
- 英語版の説明文は、検索結果に出る長さ（155 字前後）に収め、日本語版は 120 字前後を目安にする。
- 背景: 検索結果に出るタイトルと説明文の言語を、ページの言語と揃えるため。片方だけ更新すると、言語によって内容が食い違う。
