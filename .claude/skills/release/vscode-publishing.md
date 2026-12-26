# VS Code 拡張の包装・ストア公開の標準

VS Code 拡張を配布し、VS Code Marketplace・Open VSX へ公開するリポジトリの標準を定める（`AGENTS.repo.md` で個別指定がない場合の既定）。版の規則は [versioning.md](versioning.md)、全体の流れは [standard-setup.md](standard-setup.md) に従う。

## 1. 正式版とプレリリース（Canary）の包装

- 版の定義はリポジトリ本体の `package.json` の `version` のみを正とし、拡張用サブフォルダの `package.json` の `version` は包装スクリプトでビルド時に自動注入する（`release/v<版>` PR で書き換えるファイルを増やさないため）。
- **単一拡張 ID と PATCH 圧縮**: 正式版・プレリリース（Canary）とも同じ拡張 ID（`<publisher>.<単位名>`）および表示名を使い、VS Code の `--pre-release` 機能（`engines.vscode >= 1.63.0`）で切り替える。manifest の `version` には [versioning.md](versioning.md) 3.3 節の PATCH 圧縮版（`version.cjs --vscode` / `version.cjs --vscode --canary`）を注入する。
  - **正式版**: `vsce package --no-dependencies` で包装し、`version` は `X.Y.(Z * 10^8)`（`Z = 0` は `X.Y.0`）。
  - **プレリリース（Canary）**: `vsce package --no-dependencies --pre-release` で包装し、`version` は `X.Y.(Z * 10^8 + YYDDDttt)`。同梱 `README.md` の冒頭には、プレリリース版である旨と VS Code の「リリース バージョンへ切り替え」で安定版へ戻せる旨を日英で自動挿入する。
  - 単一拡張 ID のため正式版とプレリリースの同時インストールは発生せず、`name` への `-canary` 付与・`"preview": true`・起動時の競合チェックは不要とする。プレリリース判定が必要な処理（テスト用 URL 参照等）は `manifest.version` の PATCH 下 8 桁（`patch % 10^8 >= 26001000`）で判別する。

## 2. Trusted Publishing（OIDC）による公開と失敗時の扱い

- **長期トークン（Secrets）の不使用**: VS Code Marketplace（正式版: `vsce publish --oidc`、プレリリース: `vsce publish --oidc --pre-release`）・Open VSX（正式版: `ovsx publish --trusted-publishing`、プレリリース: `ovsx publish --pre-release --trusted-publishing`）とも、GitHub Actions の OIDC（ジョブまたはワークフローに `permissions: id-token: write`）で短命トークンを取得して公開する。リポジトリの Secrets に長期の PAT（`VSCE_PAT`・`OVSX_PAT`）は置かない。
  - 背景: Azure DevOps のグローバル PAT 廃止および長期トークン漏洩時のサプライチェーンリスクを防ぐため。
- **Open VSX の「1 拡張につき 1 ワークフロー」制約と専用ワークフロー分離**:
  - Open VSX の Trusted Publisher は **1 つの拡張につき 1 つのワークフローファイルしか登録できない**（`An extension can have only one.`）。また、`workflow_call` の再利用ワークフローでは OIDC の `workflow_ref` が呼び出し元ワークフロー名になるため使えない。
  - そのため、単一拡張 ID で正式版・プレリリース版の両方を公開する場合は、**Open VSX 公開専用の単一ワークフロー（`publish-openvsx.yml`）**を設け、`Release` / `Canary Release` の完了を `workflow_run` で受けて GitHub Release に添付済みの `.vsix` を取得・公開する構成を標準とする。
  - 一方、VS Code Marketplace の Trusted Publishing は Publisher 単位で複数ポリシーを登録できるため、`release.yml` と `canary-release.yml` から直接公開してよい。
- **失敗の顕在化と独立試行**:
  - 版の重複や設定不備を握り潰さないよう、`--skip-duplicate` も恒久的な `continue-on-error: true` も使わない。
  - 後続の `deploy.yml`・`canary-release.yml`・`publish-openvsx.yml` は、ワークフロー全体の `conclusion` ではなく前段の「GitHub Release 作成」や「Web 版アーティファクト保存」ステップの `conclusion == 'success'` を見て起動させ、片方のストア障害に巻き込まれないようにする。
- **ストア公開のみ失敗したときの再公開**:
  - 正式版で GitHub Release は作成済みだがストア公開だけ失敗した場合、タグが既に存在するため通常の再実行ではスキップされ、また再ビルドすると `build id`（`run_id`）がずれる。
  - Marketplace は `release.yml` の `workflow_dispatch`（`republish_tag`）、Open VSX は `publish-openvsx.yml` の `workflow_dispatch`（`tag`・`pre_release`）から、GitHub Release に添付済みの `.vsix`（同一 `build id`）を取得して再ビルドなしで OIDC 公開だけをやり直す。

## 3. 初回準備（リポジトリ・拡張ごとに 1 回だけ）

Publisher ID・リポジトリ名・ワークフローファイル名の具体値は `AGENTS.repo.md` または運用資料に書く。初回準備が済むまでの間はストア公開ステップだけが失敗になり、GitHub Release（および Pages）は公開される。

1. **VS Code Marketplace**:
   - [Visual Studio Marketplace の管理画面](https://marketplace.visualstudio.com/manage) で対象の publisher を開き、**Trusted Publishing** > **Create** から次の 2 つの方針を登録する（Publisher 単位で有効。Environment を設けない場合は空欄）。
     - 正式版公開用: Repository owner、Repository、Workflow `release.yml`
     - プレリリース公開用: Repository owner、Repository、Workflow `canary-release.yml`
   - 初回の公開が CI から通らない場合は、初回の GitHub Release に添付された `.vsix` を管理画面から 1 回手動アップロードして拡張を作成し、次の版から CI 公開を確認する。
2. **Open VSX**:
   - [open-vsx.org](https://open-vsx.org/) にログインして Publisher Agreement に同意し、Marketplace と同じ名前の namespace を作成する（`npx ovsx create-namespace <publisher> -p <一時トークン>`）。
   - **前提制約**: Open VSX の Trusted Publisher は**拡張ごとに 1 件のみ登録可能**であり、**少なくとも 1 つの有効な版が公開済みでない拡張には登録できない（未作成の拡張への登録は拒否される）**。
   - そのため、未公開の新設拡張は、先に手元から初回の `.vsix` を一時トークンで 1 回だけ公開して拡張を作成する（`npx ovsx publish <.vsix> -p <一時トークン>`）。
   - 拡張が作成された状態で、Open VSX の Settings > Trusted Publishers から、`<publisher>.<単位名>` に **`publish-openvsx.yml` の 1 件**を登録する。一時トークンは直後に失効させ、Secrets には保存しない。
3. **旧別 ID 拡張（`<単位名>-canary`）からの移行時**:
   - 旧拡張への新規公開を停止する。Marketplace では既存利用者へ代替拡張（`<publisher>.<単位名>`）を案内できる **Deprecate**（非推奨化）または一覧から隠す **Unpublish**（公開停止）を使い分け、Open VSX では旧拡張の Trusted Publisher 登録を削除する。
