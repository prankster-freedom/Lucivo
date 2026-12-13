# Kumie 側への修正指示書および Trusted Publishing 設定・作り直し手順（Lucivo・Kumie 共通）

- 最終更新: 2026-12-13（JST）
- 対象リポジトリ:
  - `prankster-freedom/Lucivo`（共有スキルの更新元・実装完了済み: ブランチ `feature/Claude-Code-version-scheme`）
  - `prankster-freedom/kumie`（これから共有スキルを取り込んで改修する対象）
- 前提となる共有スキル定義（Lucivo 側で確定済み）:
  - `.claude/skills/release/SKILL.md`（リリースの標準構成・既定値）
  - `.claude/skills/release/versioning.md`（単調増加整数版 `X.Y.P`・`run_id`・ロールフォワード原則）
  - `.claude/skills/release/vscode-publishing.md`（Canary 別拡張包装・OIDC 公開・失敗時再公開・初回準備）
  - ひな形: `.claude/skills/release/{version.cjs,release.yml,canary-release.yml}`

---

## 第 1 部: Trusted Publishing の設定・作り直し手順（Lucivo・Kumie 両対応）

### 1.1 なぜ設定の追加・作り直しが必要か（旧構成からの変更点）

| 観点 | 旧構成（Kumie `origin/canary` 等） | 新標準（Lucivo・Kumie 共通） | 必要な設定作業 |
| :--- | :--- | :--- | :--- |
| Canary の拡張 ID | 正式版と同じ `miyabitones.<単位名>` に `--pre-release` で公開 | 別拡張 **`miyabitones.<単位名>-canary`** として通常公開（manifest に `"preview": true`） | 両ストアで `lucivo-canary`・`kumie-canary` の初回拡張作成と OIDC 紐付けが必要 |
| Open VSX の認証 | 長期トークンを GitHub Secret `OVSX_PAT` に保存 | **Trusted Publishers（GitHub Actions OIDC）に統一**（Secrets 不使用） | Open VSX で拡張ごとに Trusted Publisher を登録し、GitHub Secret `OVSX_PAT` とトークンを削除 |
| VS Code Marketplace の認証 | Trusted Publishing（OIDC） | Trusted Publishing（OIDC）のまま継続 | `release.yml` と `canary-release.yml` の 2 方針を各リポジトリ分揃える |

---

### 1.2 設定すべきポリシーの全体一覧（最終形）

Publisher ID（Marketplace）および Namespace（Open VSX）はすべて **`miyabitones`**（表示名 `MIYABI TONES`）で統一する。

| # | リポジトリ | 拡張 ID（`<publisher>.<name>`） | 表示名 | Owner | Repository | Workflow | Environment |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | Lucivo（正式版） | `miyabitones.lucivo` | `Lucivo Markdown Presenter` | `prankster-freedom` | `Lucivo` | `release.yml` | （空欄） |
| 2 | Lucivo（Canary） | `miyabitones.lucivo-canary` | `Lucivo Markdown Presenter Canary` | `prankster-freedom` | `Lucivo` | `canary-release.yml` | （空欄） |
| 3 | Kumie（正式版） | `miyabitones.kumie` | `Kumie` | `prankster-freedom` | `kumie` | `release.yml` | （空欄） |
| 4 | Kumie（Canary） | `miyabitones.kumie-canary` | `Kumie Canary` | `prankster-freedom` | `kumie` | `canary-release.yml` | （空欄） |

> **実施タイミングの注意**: 新設の Canary 拡張（`lucivo-canary`・`kumie-canary`）の初回 `.vsix` は、各リポジトリで `canary-release.yml` が 1 回走ると GitHub Release（プレリリース）に添付される（ストア未設定の間はワークフロー末尾のストア公開ステップだけが赤になるが、GitHub Release と `.vsix` 作成は完了する）。その `.vsix` をダウンロードして下記の手順に使うと手元ビルドの手間が省ける。

---

### 1.3 VS Code Marketplace の設定・作り直し手順

1. [Visual Studio Marketplace 管理画面](https://marketplace.visualstudio.com/manage) にサインインし、Publisher **`miyabitones`** を開く。
2. **Trusted Publishing** タブを開き、既存ポリシーを確認・整理する:
   - **Lucivo 用（2 件）**:
     - `prankster-freedom` / `Lucivo` / `release.yml`（Environment 空欄）がなければ **Create** で作成する。
     - `prankster-freedom` / `Lucivo` / `canary-release.yml`（Environment 空欄）を **Create** で新規作成する。
   - **Kumie 用（2 件）**:
     - `prankster-freedom` / `kumie` / `release.yml`（Environment 空欄）と `prankster-freedom` / `kumie` / `canary-release.yml`（Environment 空欄）の 2 件があることを確認する。
     - **作り直しが必要なケース**: 既存の `canary-release.yml` 用ポリシーに対象拡張名（`kumie`）が固定で紐付いている場合は、一度そのポリシーを削除し、対象拡張を指定しない（または `kumie-canary` を対象とする）形で `canary-release.yml` のポリシーを作り直す。
3. **新設拡張の初回作成（CI 初回公開が「未作成拡張」として拒否された場合のみ 1 回実施）**:
   - GitHub Release（プレリリース `lucivo-canary` / `kumie-canary`）から初回の `.vsix`（`Lucivo-canary-vscode-v<X.Y.P>.vsix` / `kumie-canary-<X.Y.P>.vsix`）をダウンロードする。
   - Marketplace 管理画面の **+ New extension > Visual Studio Code** から手動アップロードして拡張を作成する（2 回目以降は CI の `--oidc` で自動更新される）。
4. **（任意・Kumie 旧 Pre-release の整理）**:
   - 正式版拡張 `miyabitones.kumie` に旧方式の Pre-release 版（`0.3.1000040` 等）が公開済みの場合は、利用者に旧 Pre-release への切替ボタンが表示され続けないよう、`Kumie` のバージョン一覧から旧 Pre-release 版を非公開（Unpublish）にしておくと紛らわしさがない（版番号の再利用はしないため副作用はない）。

---

### 1.4 Open VSX の設定・作り直し手順（順序厳守）

Open VSX の Trusted Publisher は **「拡張機能ごとに 1 件ずつ登録」** かつ **「少なくとも 1 つの版が公開済みでない拡張には登録画面で拒否される」** 仕様である。必ず以下の順序で行う。

1. **サインインと一時トークンの発行**:
   - [open-vsx.org](https://open-vsx.org/) に GitHub アカウントでサインインし、Profile > **Settings > Eclipse OVSX Publisher Agreement** が同意済みであることを確認する。
   - **Settings > Access Tokens > Generate New Token** で、初回アップロード用の一時トークンを 1 つ発行して控える。
   - Namespace `miyabitones` が未作成の場合のみ、手元で 1 回作成する:
     ```sh
     npx ovsx create-namespace miyabitones -p <一時トークン>
     ```
2. **未作成の拡張を初回 `.vsix` で公開して作成する**:
   - Open VSX 上にまだ存在しない拡張（新設の `lucivo-canary`・`kumie-canary`、および未公開なら正式版 `lucivo`・`kumie`）について、GitHub Release から取得した `.vsix` を一時トークンで 1 回だけ公開する:
     ```sh
     # Lucivo（未公開のものだけ実行）
     npx ovsx publish Lucivo-vscode-v<版>.vsix -p <一時トークン>
     npx ovsx publish Lucivo-canary-vscode-v<X.Y.P>.vsix -p <一時トークン>

     # Kumie（Kumie 側の改修反映・初回ビルド後に、未公開のものだけ実行）
     npx ovsx publish kumie-<版>.vsix -p <一時トークン>
     npx ovsx publish kumie-canary-<X.Y.P>.vsix -p <一時トークン>
     ```
3. **Trusted Publishers を 4 拡張それぞれに登録する**:
   - Open VSX の **Settings > Trusted Publishers**（または各拡張の管理タブ）を開き、1.2 節の表のとおり以下の 4 件を登録する（すべて GitHub、`Environment` は空欄）:
     - `miyabitones.lucivo` → Owner: `prankster-freedom`, Repo: `Lucivo`, Workflow: `release.yml`
     - `miyabitones.lucivo-canary` → Owner: `prankster-freedom`, Repo: `Lucivo`, Workflow: `canary-release.yml`
     - `miyabitones.kumie` → Owner: `prankster-freedom`, Repo: `kumie`, Workflow: `release.yml`
     - `miyabitones.kumie-canary` → Owner: `prankster-freedom`, Repo: `kumie`, Workflow: `canary-release.yml`
4. **一時トークンと GitHub Secrets の削除（必須）**:
   - Open VSX の **Settings > Access Tokens** を開き、手順 1 で発行した一時トークンおよび過去に発行した `OVSX_PAT` 用トークンをすべて **Delete** する。
   - GitHub の `https://github.com/prankster-freedom/kumie/settings/secrets/actions`（および念のため `Lucivo` 側）を開き、**`OVSX_PAT`**（残っていれば `VSCE_PAT` も）を削除する。

---

## 第 2 部: `kumie` リポジトリ側への修正指示書

Kumie（現行 `origin/canary` 基準）を共有標準に揃えるための全変更箇所を以下に示す。作業時は `AGENTS.md` 4 章に従い、**「共有ファイルの同期コミット」と「Kumie 固有の実装・文書コミット」を必ず別コミットに分離**すること。

### 2.1 共有ファイルの取り込み（独立コミット 1）

Lucivo のブランチ `feature/Claude-Code-version-scheme`（マージ後は `main`）から以下の共有ファイルをそのままコピーして同期し、単独でコミットする（型: `doc(claude)` または `chore(claude)`）。

- `AGENTS.md`（1.10 章の Canary 版表記 `X.Y.P-canary (build id: <run_id>)`・名称分離・`run_number` 不使用の反映）
- `.claude/skills/release/SKILL.md`
- `.claude/skills/release/versioning.md`
- `.claude/skills/release/vscode-publishing.md`（新規ファイル）
- `.claude/skills/release/version.cjs`（新規ひな形）
- `.claude/skills/release/release.yml`（新規ひな形）
- `.claude/skills/release/canary-release.yml`（新規ひな形）

---

### 2.2 Kumie の版・配布ファイル名の対応表（新旧比較）

標準の配布ファイル名規則 `<単位名>[-<種別・対象>]-<版>.<形式>` / `<単位名>-canary[-<種別・対象>]-<版>.<形式>` に完全に一致させる（正式版は従来どおり、Canary はファイル名先頭を `kumie-canary-` に変更し、すべての版番号を `X.Y.P` に統一する）。

| 項目 | 正式版（変更なし） | 旧 Canary（`origin/canary`） | 新 Canary（修正後） |
| :--- | :--- | :--- | :--- |
| アプリ表示名 | `Kumie` | `Kumie` | **`Kumie Canary`** |
| VS Code 拡張 ID | `miyabitones.kumie` | `miyabitones.kumie`（`--pre-release`） | **`miyabitones.kumie-canary`**（通常公開＋`"preview": true`） |
| 版番号（manifest / タグ / ファイル名） | `X.Y.Z` | ファイル名は次版予測 `0.3.1`、`.vsix` 内だけ `0.3.<1000000+run_number>` で不一致 | すべて **`X.Y.P`**（`X.Y` は `main` の版、`P` は JST `YYMMDDttt`）に統一 |
| `--version` / 画面の版表記 | `X.Y.Z (build id: <run_id>)` | `0.3.1-canary (build id: <run_id>)` | **`X.Y.P-canary (build id: <run_id>)`** |
| VSIX ファイル名 | `kumie-<X.Y.Z>.vsix` | `kumie-<次版>-canary.vsix` | **`kumie-canary-<X.Y.P>.vsix`** |
| CLI ZIP ファイル名 | `kumie-cli-<X.Y.Z>.zip` | `kumie-cli-<次版>-canary.zip` | **`kumie-canary-cli-<X.Y.P>.zip`** |
| GitHub Release | タグ `kumie-v<X.Y.Z>` | プレリリース `kumie-canary` | プレリリース `kumie-canary`（正式版公開後も `main` から追従更新） |

---

### 2.3 ファイル別の実装修正内容

#### 1. `package.json`（および `package-lock.json`）
- `devDependencies` に **`"ovsx"`**（例: `"^1.5.0"`、Trusted Publishing `--trusted-publishing` 対応版）を追加して `package-lock.json` に固定する（CI で毎回 `npx --yes ovsx` を外部取得する非決定性をなくし、`npx --no-install ovsx` で実行するため）。

#### 2. `tools/version.cjs`
- 旧「`0.y.z` は PATCH+1、`1.0.0` 以降は MINOR+1」の次版予測ロジックを廃止し、`.claude/skills/release/version.cjs` と同一の実装に置き換える。
  - 引数なし: `package.json` の `version`（`X.Y.Z`。先頭ゼロや 32 ビット符号付き整数上限 `2,147,483,647` 超過はエラー終了）。
  - `--canary`: 渡された `package.json`（`git show origin/main:package.json | node tools/version.cjs --canary -`）の `X.Y` と JST ビルド日時 `YYMMDDttt` から `X.Y.P` を出力（`--at <ISO日時>` 対応、未知引数エラー）。

#### 3. `tools/package.ts`
- `nextCanaryVersion()` と `canaryMarketplaceVersion()`（`1000000 + GITHUB_RUN_NUMBER`）を削除する。
- Canary（`--canary`）時の版 `X.Y.P` は環境変数 `KUMIE_VERSION_OVERRIDE`（`<X.Y.P>-canary (build id: <run_id>)` から正規表現 `/^(\d+\.\d+\.\d+)-canary \(build id: [^)]+\)$/` で抽出、または `KUMIE_CANARY_VERSION`）から取得し、形式が合わなければ即エラー停止する。
- 出力ファイル名を正式版は `kumie-${version}.vsix` / `kumie-cli-${version}.zip`、Canary は **`kumie-canary-${canaryVer}.vsix` / `kumie-canary-cli-${canaryVer}.zip`** にする。
- Canary 梱包時の一時書き換え（`vscode-publishing.md` 1 章準拠）:
  - `package.json`: `name: "kumie-canary"`, `displayName: "Kumie Canary"`, `version: canaryVer`, `preview: true` に書き換える。
  - `package.nls.json` / `package.nls.ja.json`: `extension.description` に「検証用の Canary 版であり、普段の作業には正式版（Kumie）を使うこと・正式版と同時に有効にしないこと」を英日で付与する。
  - 同梱 `README.md`: 先頭バナーに「検証用の Canary 版であること」「正式版（`miyabitones.kumie`）と同時に有効にしないこと」を明記する。
  - `@vscode/vsce package` の引数から **`--pre-release` を削除**する（別拡張の通常公開＋`"preview": true` にするため）。

#### 4. 【Kumie 固有の重要修正】`src/extension/extension.ts` と `src/cli/main.ts`
Kumie は拡張機能と CLI が密結合しているため、別拡張 `miyabitones.kumie-canary` に分離する際は以下の **2 点** を必ず実装すること（漏れると正式版との競合クラッシュや、Canary 環境での `kumie ui` 起動失敗が起きる）。

1. **競合検知と早期中断（`src/extension/extension.ts` の `activate()` 冒頭）**:
   - 単体テスト可能な純粋関数 `conflictingExtensionId(extensionId: string): string | null`（末尾が `-canary` ならそれを除いた正式版 ID `"miyabitones.kumie"` を返し、正式版自身なら `null` を返す）を切り出す。
   - `activate(context)` の**一番最初**（`registerCommand("kumie.openDashboard", ...)`、`registerUriHandler(...)`、および `context.environmentVariableCollection` による統合ターミナル `PATH` 書き換えの**すべてより前**）で、`vscode.extensions.getExtension(formalId)` が存在するかを調べる。
   - 存在する場合は「Kumie の正式版と Canary 版が同時に有効になっています。どちらか片方を無効にしてからウィンドウを再読み込みしてください。」と `showWarningMessage` を出して**直ちに `return`** する（そのまま進むとコマンド重複例外で落ちるほか、統合ターミナルの `PATH` 先頭を Canary が奪ってしまう）。
2. **`kumie ui` が開く URI ハンドラー宛先の動的解決（`src/cli/main.ts`・`src/extension/extension.ts`）**:
   - 現行 `src/cli/main.ts:431` は `export const EXTENSION_ID = "miyabitones.kumie";` 固定になっており、`${scheme}://${EXTENSION_ID}/open` を開く。このままでは Canary 拡張（`miyabitones.kumie-canary`）だけを入れている環境で `kumie ui` を実行してもダッシュボードが開かない。
   - 修正方法:
     - `activate()` 内で `env.replace("KUMIE_EXTENSION_ID", context.extension.id);` を追加する（統合ターミナルからの実行時に自身の拡張 ID を確実に伝える）。
     - `src/cli/main.ts` の `cmdUi()` では拡張 ID を `process.env.KUMIE_EXTENSION_ID?.trim() || (versionLabel().includes("-canary") ? "miyabitones.kumie-canary" : "miyabitones.kumie")` で解決する（これにより、VS Code 外のターミナルで Canary CLI ZIP 単体を使った場合でも Canary 拡張の URI が開く）。

#### 5. `tools/release-body.cjs`
- Canary 時のファイル名を `kumie-canary-${version}.vsix` / `kumie-canary-cli-${version}.zip` に変更する。
- Canary の説明文に「`canary` ブランチへの push および正式版リリース後に作成される検証用ビルドであること」「VS Code では正式版（`miyabitones.kumie`）と同時に有効にしないこと」を英日で記載する。

#### 6. `.github/workflows/release.yml` と `.github/workflows/canary-release.yml`
`.claude/skills/release/release.yml`・`canary-release.yml`（および Lucivo の実装）に合わせて以下を更新する（Kumie は `runs-on: windows-latest` で Web 版 `deploy.yml` を持たないため、Web デプロイ関連は不要）。

- **`release.yml`**:
  - 新規タグ＆GitHub Release 作成ステップに固定の `id: publish_release`（名前 `Create tag and GitHub Release`）を付ける（`canary-release.yml` 側が空振り判定で参照するため）。
  - Marketplace・Open VSX 公開から **`--skip-duplicate` を削除**する。
  - Open VSX 公開ステップを `OVSX_PAT` 方式から **`npx --no-install ovsx publish "kumie-${VERSION}.vsix" --trusted-publishing`** に変更する（未設定スキップ分岐も削除）。
  - Open VSX 公開ステップの `if:` を `if: ${{ !cancelled() && steps.check.outputs.exists == 'false' }}` とし、Marketplace 側が一時障害で失敗しても Open VSX への公開を試行できるようにする。
  - `workflow_dispatch` に `republish_tag`（既存タグ名、例: `kumie-v0.4.0`）と `republish_store`（`both` / `marketplace` / `openvsx`）の `inputs` を追加し、GitHub Release は作成済みだがストア公開だけ失敗したときに、`gh release download "$TAG" --pattern "kumie-*.vsix"` で既存の `.vsix`（同一 `build id`）を取得して再ビルドなしで OIDC 再公開できるようにする。
- **`canary-release.yml`**:
  - `on:` に以下を追加する（正式リリース後に Canary 利用者を追いつかせるため）:
    ```yaml
    workflow_run:
      workflows: [ "Release" ]
      types: [ completed ]
    ```
  - ジョブ先頭に **空振り・先祖返り防止ステップ** を追加する（Lucivo の `canary-release.yml` と同構成）:
    1. `workflow_run` 起動時は、`github.event.workflow_run.conclusion == 'success'` だけでなく、GitHub API（`repos/${{ github.repository }}/actions/runs/${{ github.event.workflow_run.id }}/jobs`）で **`Create tag and GitHub Release` ステップの `conclusion == 'success'`** を確認し、タグ作成済みスキップ時や `republish_tag` 手動実行時にはビルドせず正常終了する。
    2. さらに `workflow_run` 起動時、リモートに `origin/canary` ブランチが存在し、`origin/main` に未統合の先行コミットを持つ場合（`! git merge-base --is-ancestor origin/canary origin/main`）は、`main` で上書きせずスキップする。
  - `actions/checkout` の `ref:` を `${{ github.event_name == 'workflow_run' && 'main' || github.sha }}` にする。
  - GitHub Release 作成の添付ファイルを `"kumie-canary-${VERSION}.vsix" "kumie-canary-cli-${VERSION}.zip"`、タイトルを `"Kumie Canary ${LABEL}"` に更新する。
  - Marketplace 公開から **`--pre-release` と `--skip-duplicate` を削除**し、`node node_modules/@vscode/vsce/vsce publish --oidc --packagePath "kumie-canary-${VERSION}.vsix"` にする。
  - Open VSX 公開を `OVSX_PAT` から **`npx --no-install ovsx publish "kumie-canary-${VERSION}.vsix" --trusted-publishing`**（`if: ${{ !cancelled() && steps.gate.outputs.should_run == 'true' }}`）に変更する。

#### 7. 単体テストと文書の更新
- **単体テスト（`test/unit/`）**:
  - `tools/version.cjs`（正式版・先頭ゼロ拒否・上限 `2,147,483,647` 検査・`--canary --at` の JST 算出・未知引数エラー）
  - `tools/release-body.cjs`（正式版の日本語節必須・英語節連結・Canary の新ファイル名出力）
  - `conflictingExtensionId()` と `cmdUi()` の拡張 ID 解決（正式版 / Canary 環境変数 / `-canary` 版表記）
  - 既存の `TC-IPC-006`（`test/unit/ipc.test.ts`）が新ワークフロー・新 `package.json` で通ることの確認
- **文書（共有スキル標準との重複を削り、Kumie 固有の具体値のみにスリム化）**:
  - `AGENTS.repo.md` 4 章: 単位名 `kumie`、`KUMIE_VERSION_OVERRIDE`、Publisher `miyabitones`、配布物 `kumie-<版>.vsix`・`kumie-cli-<版>.zip`（Canary は `kumie-canary-<X.Y.P>.vsix`・`kumie-canary-cli-<X.Y.P>.zip`）、Marketplace・Open VSX 公開あり（Web 版・`deploy.yml` なし、exe 非同梱）の具体値のみに整理する。
  - `doc/1.SRS/features/`（`FR-095` 等）、`doc/2.ARCHITECTURE.md` 4 章、`doc/9.運用資料_リリース手順.md`: 旧 `1000000 + run_number`・`--pre-release`・`OVSX_PAT`・`--skip-duplicate` の記述を廃止し、共有スキル（`.claude/skills/release/SKILL.md`・`versioning.md`・`vscode-publishing.md`）参照＋Kumie 固有仕様に更新する。

---

### 2.4 Kumie 作業開始用プロンプト（そのままコピペ可）

```text
kumie リポジトリでリリース方式と版番号スキームの統一改修を実施してください。推奨モデル区分: 標準（複数ファイルへの確定方針の展開）。
1. 先に Lucivo リポジトリのブランチ agent-notes/version-scheme にある plan.md と kumie-migration-and-trusted-publishing.md（第 2 部）を読み、確定仕様と Kumie 固有の注意点（activate 冒頭での早期中断と kumie ui の URI ハンドラー宛先解決を含む）をすべて把握すること。
2. Lucivo のブランチ feature/Claude-Code-version-scheme（先端 1c7a320）から共有ファイル（AGENTS.md および .claude/skills/release/ 配下一式）を取り込み、AGENTS.md 4 章に従って共有ファイル単独のコミットを先に作成すること。
3. 続けて kumie-migration-and-trusted-publishing.md の 2.2〜2.3 節どおりに package.json・tools/{version.cjs,package.ts,release-body.cjs}・src/{extension/extension.ts,cli/main.ts}・.github/workflows/{release.yml,canary-release.yml}・単体テスト・文書（AGENTS.repo.md, doc/）を更新し、npm run typecheck・npm test・npm run build・Canary/正式版の package 検証を通したうえでコミットし、AGENTS.repo.md 5 章に従ってリモートへ push すること。
```
