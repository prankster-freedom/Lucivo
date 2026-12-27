---
title: Lucivo 詳細設計書 DIFF（意味的 Markdown 差分表示）
description: 構文非破壊の DOM テキストノード差分ハイライト、体裁ノイズ正規化比較と Myers O(ND)、表セル・章アラインメント、図表並置、GitHub Diff URL 解析、VS Code 差分パネルの詳細設計。
tags: ["Lucivo", "詳細設計", "DIFF"]
---

# DIFF（意味的 Markdown 差分表示）の詳細設計

要求: [diff.md](../../1.SRS/features/diff.md)（`FR-DIFF-001`〜`008`）／アーキテクチャ: [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 5.12（`ARC-DIFF-001`〜`006`）／テスト仕様: [diff.md](../../4.test_spec/diff.md)／主なソース: `src/ts/diff/*`, `src/ts/ui/diff-host.ts`, `src/ts/ui/github-diff-url.ts`, `src/css/diff.css`, `vscode-extension/src/diff-host.cjs`

本書は、アーキテクチャ設計書 5.12 の設計判断を実装構造と公開契約に落とし込む詳細設計である。

## 設計の 5 要素

### Functional Responsibilities

- 2 つの Markdown 文書の意味的差分計算（体裁変更無視 / 厳密比較切替、章アラインメント・移動検知、表セル単位比較）（`FR-DIFF-001`〜`004`）
- 構文非破壊 DOM テキストノードハイライトによる Side-by-Side 描画と同期スクロール・変更目次ナビゲーション（`FR-DIFF-001`, `003`）
- 2 ファイル選択モーダル・Markdown 2 ファイル同時 D&D 起動（`FR-DIFF-005`）
- GitHub Diff URL 解析・API/raw 取得・SHA-256 ファイル照合・ファイル切替（`FR-DIFF-006`）
- VS Code 差分エディター連携と専用差分 Webview パネルの自動更新・復帰導線（`FR-DIFF-007`）

### Encapsulated Knowledge

- 構造正規化キー（`semanticKey`）と厳密キー（`strictKey`）の算出規則、ハードブレーク保持条件
- Myers O(ND) 差分と大規模入力向けアンカー分割フォールバック
- DOMPurify 後のテキストノード区間分割アルゴリズム（`.katex`・`svg`・`script`・`style` 除外）
- 純粋 TypeScript FIPS 180-4 SHA-256（`crypto.subtle` 非依存）による GitHub `#diff-` ハッシュ照合

### Subdomain Classification

Core（高揮発性 — 意味的正規化ルール・図表差分表現・外部差分 URL 対応の進化が速い）。根拠は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.1。

### Integration Contracts

| 相手 | 方向 | 強度 | 共有する知識 | 契約の定義箇所 |
| :--- | :--- | :--- | :--- | :--- |
| 本体 UI（`ui/diff-host.ts`） | `DIFF` → `DiffHost` | Contract | `DiffHost` / `DiffInput` / `LucivoDiffApi` 型契約（Markdown 断片生成・KaTeX・絵文字・図表・ハイライト・辞書） | `src/ts/diff/contract.ts` |
| `FILEIO`（`ui/file-menu.ts`, `ui/folder-browser.ts`） | `FILEIO` → `diff-host` / `github-diff-url` | Contract | 2 ファイル比較モーダル起動、2 ファイル D&D 起動、公開 URL 差分分岐 | `src/ts/ui/diff-host.ts`, `src/ts/ui/github-diff-url.ts` |
| `DELIVERY`（VS Code 拡張） | `vscode-bridge` ↔ `diff-host.cjs` | Contract | `diffDocument` / `diffRendered` / `openTextDiff` / `decodeJxl(side)` メッセージ形式 | `vscode-extension/src/diff-host.cjs`, `src/ts/ui/vscode-bridge.ts` |

### Change Vectors

次の変更は、原則として `DIFF` ドメイン内だけで完結する。

- 体裁無視の正規化規則の調整（例: 表・箇条書き・空白の扱い）
- 差分画面の操作 UI（フィルタ・目次・ジャンプ・狭幅レイアウト）
- GitHub Diff URL の対応パス形式の拡張
- 図表・数式差分スロットの表現拡張

## 詳細設計

### DD-DIFF-010 遅延バンドル分離と `DiffHost` 契約（`FR-DIFF-001`, `FR-DIFF-008`, `ARC-DIFF-001`）

`src/ts/diff/`（`contract.ts`, `myers.ts`, `parser.ts`, `table-diff.ts`, `engine.ts`, `dom-highlight.ts`, `view-render.ts`, `view.ts`, `index.ts`）は `src/ts/ui/` を一切参照せず、esbuild により `js/diff.js` として独立ビルドする（Web 版・スタンドアロン版・VS Code 拡張版の全 3 チャネル共通）。

通常起動時は `js/diff.js` を読み込まない。比較モーダル確定・2 ファイル同時 D&D・GitHub Diff URL 読み込み・VS Code `diffDocument` 受信のいずれかで初めて `loadLibrary('diff')` を呼び出し、`window.LucivoDiff.configure(diffHost)` で本体機能を注入する。

スタイルは新規 Tailwind クラスを追加せず、`src/css/diff.css`（`src/css/style.css` から `@import`）に閉じ込める。外観（Light / Dark）と色覚配慮（左帯＋`+` / `-` / `~` バッジ併用）に対応する。

### DD-DIFF-020 構造ブロック分割と正規化比較・Myers O(ND)（`FR-DIFF-002`, `ARC-DIFF-002`）

1. `parser.ts`: `splitFrontMatter` で YAML フロントマターを分離し、本文を `marked.lexer` 相当のトークン列から構造ブロック（`heading`, `paragraph`, `list`, `table`, `code`, `diagram`, `math`, `blockquote`, `hr`, `html` 等）へ変換する。
2. 各ブロックに `semanticKey`（体裁無視）と `strictKey`（厳密）を持たせる。
   - `semanticKey`: CRLF/CR → LF 正規化、ブロック間空行無視、表パディング空白・区切り線ハイフン本数無視、ソフト改行・連続空白の単一空白化（末尾 2 空白／バックスラッシュのハードブレークは保持）、箇条書き記号（`-` / `*` / `+`）と順序付きリスト番号の正規化（開始番号は保持）、ATX 見出しの閉じ `#` 除去。
   - `strictKey`: LF 統一後の生テキストを保持。
3. `myers.ts`: 汎用シーケンス差分は前後共通要素トリム＋Myers O(ND)（編集距離上限超過や大規模入力時はハッシュアンカー分割フォールバック）を純 TypeScript で実装する。
4. 体裁無視モードで意味差分 0 件かつ LF 統一後の生テキストに差があるとき、`formattingOnlyDiff = true` を返し、画面上部に厳密比較への切替バナーを表示する。

### DD-DIFF-021 章アラインメントと移動検知（`FR-DIFF-003`, `ARC-DIFF-002`）

`engine.ts` は見出し（`#`〜`######`）境界で文書を章（`DiffSection`）へ分割する。まず見出し＋本文の完全一致で対応付け、残りを Myers と類似度スコア（見出し一致およびブロックキー重複率）でペアリングする。順序が逆転した一致章は `moved` とし、追加・削除・変更・変更なしの 5 状態を判定する。

`view.ts` は章単位の変更目次サイドバー（開閉可）と「変更のある章のみ表示」フィルタ、前後変更ジャンプ（`safeMod` による循環）を提供する。

### DD-DIFF-022 表のセル単位比較（`FR-DIFF-004`, `ARC-DIFF-002`）

`table-diff.ts` は GFM 表のヘッダー行と本体行を抽出し、体裁パディングを除いたセル正規化キーで行同士をペアリングする。変更行は列インデックスごと（列数増減時は欠損セルを空表現）に比較し、差分のあるセルだけに `is-changed` クラスとインラインテキスト差分（`dom-highlight.ts`）を適用する。

### DD-DIFF-030 構文非破壊 DOM テキストノードハイライト（`FR-DIFF-001`, `NFR-003`, `ARC-DIFF-003`）

Markdown 原文への `<span data-diff-...>` 等のタグ文字列挿入は行わない。

1. `DiffHost.renderMarkdownFragment` で既存の `marked.parse` → `sanitizeMarkdownHtml`（DOMPurify 一元サニタイズ）→ `decorateAlerts` → `wrapTables` を通す。
2. `dom-highlight.ts` は描画済み要素のテキストノードを走査し、`.katex` / `svg` / `script` / `style` 配下を除外したうえで、文字配列の差分オフセット区間（`computeInlineHighlightRanges`）を `splitText` と `<mark class="diff-inline-del">` / `<mark class="diff-inline-ins">` で包む。
3. これにより、インラインコード・コードブロック・数式・図表内への生 HTML タグ漏出と XSS 経路混入を構造的に防ぐ。

### DD-DIFF-040 図表・コード・数式の並置描画と折りたたみソース差分（`FR-DIFF-004`, `ARC-DIFF-004`）

`view-render.ts` と `ui/diff-host.ts` で特殊ブロックを扱う。

- **図表（Mermaid / GitGraph / PlantUML / Structurizr C4）**: 左右それぞれをスロット（`DiffDiagramSlot`）として配置し、必要ライブラリのみ並列遅延ロード（`loadLibrary`）して描画する。PlantUML は `window.LucivoPlantUml.mountBlock`、Structurizr C4 は `window.LucivoStructurizr.mountBlock` を使用する。変更がある場合は「変更あり」バッジと `<details>` 折りたたみソース差分を添える。
- **コードブロック**: 既存の `highlightCodeSyntax` でシンタックスハイライトを維持し、行単位差分（`added` / `removed` / `modified`）を強調表示する。
- **ブロック数式**: 左右それぞれを `renderMath`（KaTeX）で描画並置し、変更時は `<details>` 折りたたみ LaTeX ソース差分を表示する。

### DD-DIFF-050 GitHub Diff URL 解析と純 TS SHA-256 照合（`FR-DIFF-006`, `NFR-001`, `NFR-008`, `ARC-DIFF-005`）

`src/ts/ui/github-diff-url.ts` は以下の公開 GitHub URL を解析する。

- `/<owner>/<repo>/commit/<sha>`
- `/<owner>/<repo>/compare/<base>...<head>`（`..` 区切り・スラッシュ入りブランチ名対応）
- `/<owner>/<repo>/pull/<number>/files`
- `/<owner>/<repo>/pull/<number>/commits/<sha>`
- 上記すべてに付く `#diff-<64hex>`（末尾の `R<行>` / `L<行>` サフィックス付き含む）

GitHub REST API でベース SHA・ヘッド SHA・変更ファイル一覧を取得し、`raw.githubusercontent.com` から変更前・変更後のファイルを取得する（追加時は左空、削除時は右空、リネーム時は旧パス/新パスで取得）。`#diff-` 照合には FIPS 180-4 準拠の純粋 TS `sha256HexUtf8()` を使い、`file://` 環境でも動作させる。

アドレスバーには元の GitHub Diff URL を保持し、複数 Markdown 変更時は上部ファイル切替セレクタを表示する。HTTP 403 / 429・404・通信失敗・Markdown 変更なし時は対応するトーストメッセージを表示する。

### DD-DIFF-060 VS Code 拡張の専用差分 Webview パネルと編集追従（`FR-DIFF-007`, `ARC-DIFF-006`, `ARC-DELIVERY-014`）

`vscode-extension/src/diff-host.cjs` に純粋関数（`extractDiffUrisFromTabInput`, `formatDiffLabel`, `formatDiffSubLabel`, `computeDiffResourceRoots`, `buildDiffDocumentMessage`, `makeGitOriginalUri`）と `LucivoDiffPreview` クラスを分離する。

- **起動導線**: `editor/title`（`isInDiffEditor && editorLangId == markdown && !notebookEditorFocused`）、`scm/resourceState/context`、`explorer/context`（2 ファイル比較）、コマンドパレット（`lucivo.showDiffPreview`, `lucivo.showDiffPreviewToSide`, `lucivo.compareMarkdownFiles`）。
- **受け渡し契約**: 拡張ホストは左右 URI から文書と Webview 用 `baseUrl` を解決して `{ type: 'diffDocument', left, right, title, update, preserveScroll }` を送信する。Webview は `html.is-vscode-diff-panel` を付与して `#main-header` を隠し、描画後に `{ type: 'diffRendered', fileName, sectionCount, changeCount }` を返す。
- **追従と画像**: 左右いずれかのテキスト編集時は `300ms` デバウンスで `preserveScroll: true, update: true` 送信する。`.jxl` フォールバック要求（`decodeJxl`）では `side: 'left' | 'right'` に応じた文書・許可ルートで解決する。
- **復帰**: ツールバーの「テキスト差分を開く」ボタンから `{ type: 'openTextDiff' }` を送り、`vscode.diff` で標準テキスト差分エディタへ戻る。

### DD-DIFF-070 2 ファイル比較モーダルと同時 D&D 起動（`FR-DIFF-005`, `ARC-DIFF-001`）

`src/ts/ui/file-menu.ts` および `src/ts/ui/diff-host.ts` で以下を提供する。

- 「開く」メニュー（`#menu-compare-files` / `#mobile-menu-compare-files`）から `#diff-compare-modal` を開き、左右個別選択・現在エディタ文書の流用・左右入替・比較開始を行う。文字コード判定は既存の `decodeMarkdown` を用いる。
- ウィンドウ全体への D&D（`handleDroppedDataTransfer`）でディレクトリが混在せず、`DROPPABLE_FILE_PATTERN` に一致するファイルがちょうど 2 件のときは、確認なしで `openLocalFilesDiff(mdFiles[0], mdFiles[1])` を実行する。
