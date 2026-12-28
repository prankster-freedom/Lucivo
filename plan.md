# Issue #26 作業計画書：Markdown 差分表示・GitHub Commit Diff URL・VS Code 差分エディター

- **対象 Issue**: [#26 2 つの Markdown ファイルの差分を表示できるようにする](https://github.com/prankster-freedom/Lucivo/issues/26)
- **更新日時**: 2026-12-28 11:22 JST
- **状態**: `品質改善 Round 1〜3 完了（PR #711 canary マージ・Web/VS Code 拡張 Canary プレリリース公開済み）／継続改善フェーズ待機`
- **現在ブランチ構成**:
  - `origin/canary`: `37365ce`（`PR #709` MVP ＋ `PR #711` 品質改善を統合済み）
  - 最新 Canary リリース: `lucivo-canary-v1.15.261228140`（`Lucivo Canary 1.15.261228140-canary` / build id: `52151721429`）
    - Web 版 `/preview/`（`Deploy` run `52151855614`）・Standalone ZIP・VS Code 拡張 `.vsix`・VS Code Marketplace Pre-Release・Open VSX Pre-Release（`Publish Open VSX` run `52151855595`）すべて公開済み
- **作業計画永続化先**:
  - ローカル: `work/issue-26-diff/plan.md`
  - リモート Orphan ブランチ: `origin/agent-notes/issue-26-diff` の `plan.md`

---

## 1. 承認済み仕様方針（全 5 論点）

1. **GitHub Diff URL**: `/commit/<sha>`・`/compare/<base>...<head>`・`/pull/<number>/files`・`/pull/<number>/commits/<sha>`（すべて `#diff-<sha256>`・行サフィックス付き対応）。
2. **表示基盤**: 高速モード基盤の Side-by-Side 差分表示（Visual 16 スタイル適用・印刷・Unified 表示は将来拡張）。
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
22 パターンの Playwright スクリーンショット撮影＋目視検査→根本修正を 3 ラウンド実施:
- **レイアウト崩れ根治**: `.diff-main-scroll` の `display: block` 化によるセクション縦圧縮解消、差分内 `h2` の flex 分裂解消、YAML フロントマター専用カード（`.diff-fm-card`）化、目次見出しの生 Markdown 記号除去（`stripInlineMarkdown`）。
- **差分視認性の大幅強化**:
  - コード・YAML の行番号付き並列行ペアリング＋シンタックスハイライト非破壊の行内文字差分ハイライト（`alignCodeDiffOps`）
  - 表・コード・YAML・図表の構造化差分セルの二重背景解消（左帯アクセントへ統一）
  - インライン `<mark>` 詳細度・Light/Dark 独立トークン化、インライン数式（`.lucivo-math`）差分強調＆折り返し割れ防止、タスクリストチェック状態変更強調
  - 表の左右 `<tr>` 高さ同期（`ResizeObserver` 連動）、多列テーブルの長い URL・コード折り返し改善
  - 図表・数式・厳密比較体裁変更のソース差分を 1 段フッターへ統合、空白のみゴミハイライト抑止
  - 変更のみ表示時の移動章バナーに章見出し名併記＆移動元番号を冒頭除外の見出し順に補正
- **テーマ・多言語・レスポンシブ**:
  - Dark モード PlantUML アクター文字消失（`diagrams.css` / `diff.css` の CSS カスタムプロパティ継承バグ）と比較モーダル Dark 配色を修正
  - 言語切替時の差分オーバーレイ自動再描画（`onLangChange` → `refreshDiffLang`）を接続
  - 独立スクロール（プレースホルダ非表示）・中幅 900px 目次ドロワー・モバイル 390px トップバー非溢れ対応
- **自動テスト拡充**: `tests/diff-engine.test.cjs`・`tests/e2e/diff.cjs` に上記リグレッション検証を追加（`npm run test:gate` 全 46 本・`check-architecture-health --strict`・Chromium E2E 50/50 通過）。

---

## 3. 継続改善フェーズの検討・点検候補（次会話向け）

ユーザーからの追加フィードバック（実機確認結果）を最優先しつつ、以下の観点でさらに品質を引き上げる:

1. **VS Code 拡張版の実機特有の品質・UX 改善**:
   - VS Code テーマ色（`--vscode-*`）との馴染み・高コントラストテーマ対応・Light/Dark 自動切替時の再描画
   - VS Code エディタタブ幅（狭い分割ペイン 500〜800px）での操作性・トップバー収まり・`テキスト差分` ボタン動作
   - Git 差分（SCM パネル・ファイル履歴・ステージ済み変更・新規/削除ファイル）での左右ラベル・相対画像解決・保存時ライブ更新（`preserveScroll` 維持精度）
   - VS Code 拡張でのリンククリック・見出しクリック時の元エディタ行ジャンプ連携
2. **Web 版・共通エンジンのさらなる磨き込み候補**:
   - 同期スクロール時の「左右で高さが大きく異なる巨大ブロック（長大コード・図表）」の見やすさ・現在章の目次ハイライト（ScrollSpy）
   - 画像差分（相対パス画像・サイズ違い・欠損画像の並置見た目・前後切替／サイズ表示）
   - Structurizr C4 図（複数ビュー切替・Dark モード）や巨大文書（数百行〜数千行・多数の変更箇所）での描画パフォーマンス・スクロール追従
   - GitHub Diff URL 実運用エッジケース（リネームファイル、バイナリ/非 Markdown 混在、大規模 PR ページネーション、レート制限・エラー時案内、URL パラメータ・ハッシュ復元）
   - キーボードショートカット（`n`/`p` または `j`/`k` での前後変更ジャンプなど）やコピー操作性
3. **正式リリースに向けた整理（改善完了後）**:
   - `doc/3.sw_design_notes/features/diff.md`・`doc/4.test_spec/diff.md` に Round 1〜3 および追加改善の仕様・設計・テスト詳細を必要に応じて反映
   - WebKit E2E（PR ラベル `ci:webkit`）確認、`canary` → `main` 昇格と正式リリース計画

---

## 4. 開発・検証上の重要注意点

- **ブランチ運用**: 必ず最新の `origin/canary`（現在 `37365ce`）から `feature/Gemini-<変更内容>` を分岐し、PR 先は `canary`（`main` への直接コミット・push・PR 禁止）。マージは `--rebase`。
- **ESLint 前処理**: `npm run test:static` / `npm run test:gate` 実行前に必ず `rm -rf public/js public/css/style.css public/css/modes public/index.html public/ja public/en public/vendor/style-fonts dist` で非コミット生成物を削除する（`AGENTS.repo.md` 3 章）。
- **名義・AI 言及禁止**: Author/Committer は `prankster-freedom <65154426+prankster-freedom@users.noreply.github.com>`。コミット・PR・Issue に AI 署名・ツール名・エージェント言及を入れない。コミットメッセージ・PR 本文はエディタ系ツールで一時ファイルへ書いて `-F` / `--body-file` で渡す。
- **プラグイン公開**: Canary 通常 push では Web 版 `/preview/` と ZIP のみ更新される。VS Code 拡張版も公開する場合は `gh workflow run canary-release.yml --ref canary -f publish_vscode=true` を実行し、`Canary Release` → `Deploy`・`Publish Open VSX` まで完了監視する。
