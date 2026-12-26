---
title: Lucivo 詳細設計書 PDF2MD（PDF to Markdown 変換パイプライン）
description: PDF to Markdown 変換機能（IR v1.0、Port/Adapter 境界、Evaluator 信頼性判定、PDF.js・WASM 画像エンコーダ、軽量 Markdown/ZIP ビルダー、Web 版 Worker/仮想フォルダ統合、VS Code 拡張ホスト統合）の詳細設計。
tags: ["Lucivo", "詳細設計", "PDF2MD", "PDF", "WASM", "OCR"]
---

# PDF2MD（PDF to Markdown 変換パイプライン）の詳細設計

要求: [pdf2md.md](../../1.SRS/features/pdf2md.md)（`FR-PDF2MD-001`〜`007`）／アーキテクチャ: [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 5.11（`ARC-PDF2MD-001`〜`006`）／主なソース: `src/ts/pdf2md/*`, `vscode-extension/src/pdf2md-host.cjs`

## 設計の 5 要素

### Functional Responsibilities

- PDF バイナリからのページ構造・テキスト・座標・フォント/文字化け指標・図表領域の抽出
- テキスト抽出確実性のブロック単位評価（見出し・段落・リスト vs フォールバック切り出し画像）と読み順決定
- 低信頼領域・図表の JPEG XL（既定）・可逆 WebP（選択時）・ベクター SVG への切り出しエンコード
- OCR 連携メタデータ属性付き `<img>` を含む Markdown、`metadata.json`、および ZIP 一式アーカイブの生成
- Web 版（Web Worker + インメモリ `OpenedFolder` 即時プレビュー + ZIP 保存）および VS Code 拡張版（Extension Host 非同期コマンド + ローカル出力 + プレビュー起動）への統合

### Encapsulated Knowledge

- 中間表現（IR v1.0）の JSON スキーマ、文字化け率（`U+FFFD`・制御文字・私用領域文字）および表・数式密度の判定閾値
- `pdfjs-dist` のテキスト座標系（PDF 左下原点 → 上下反転正規化）・オペレータリスト走査・埋め込み画像抽出・ベクター SVG 変換・領域ラスタライズ手順
- `@jsquash/webp`・`@jsquash/jxl` の Emscripten WASM 手動インスタンス化と Lossless 設定、標準 Deflate/Store ZIP バイナリフォーマット

### Subdomain Classification

Supporting（揮発性: 中。将来の Evaluator 高度化やネイティブ CLI / API Adapter 差し替えを Port 境界内に閉じ込める）。根拠は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.1。

### Integration Contracts

結合度の評価は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.2 が正本で、本書では再評価しない。

| 相手                                                    | 方向                     | 強度               | 共有する知識                                                                | 契約の定義箇所              |
| :------------------------------------------------------ | :----------------------- | :----------------- | :-------------------------------------------------------------------------- | :-------------------------- |
| `FILEIO`（`file-menu.ts`）→ Web 変換クライアント        | 呼び出し側 → `PDF2MD`    | Contract           | `LucivoPdf2Md` グローバル Facade（PDF 変換起動・進捗/キャンセル・ZIP 生成） | `ARC-PDF2MD-005`            |
| Web メインスレッド ↔ `pdf2md-worker.js`                 | 双方向メッセージ         | Contract           | シリアライズ可能な Worker RPC メッセージ（進捗・キャンセル・仮想ファイル）  | `ARC-PDF2MD-005`            |
| VS Code 拡張（`extension.cjs`）→ `pdf2md-host.cjs`      | 呼び出し側 → `PDF2MD`    | Contract           | PDF パス・出力オプションを受け取り出力先 `.md` パスを返す非同期関数契約     | `ARC-PDF2MD-006`            |
| コア内部 4 段（`Parser` → `Evaluator` → `Asset` → `MD`） | 単方向 DAG               | Model（距離は Low） | JSON シリアライズ可能な中間表現 IR v1.0 と Port インターフェース            | `ARC-PDF2MD-001`            |

### Change Vectors

次の変更は、`PDF2MD`（および専用ビルド資産出力）だけで済む。

- 文字化け検知閾値・見出し/リスト推定・数式/表フォールバック判定の改善（将来的な軽量 ML モデル Adapter 化を含む）
- Parser / Renderer / Image Encoder Adapter のネイティブ CLI（`cjxl`, Rust 等）やリモート API への差し替え
- `metadata.json` や `<img>` の外部 OCR パイプライン向け補助属性の拡張

## PDF to Markdown 変換パイプラインと環境別統合の詳細設計

| ID            | モジュール / ファイル                                                        | 設計内容                                                                                                                                                                                                                                   | 対応する要求 / ARC                                        |
| :------------ | :--------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------- |
| DD-PDF2MD-010 | `src/ts/pdf2md/types.ts`                                                     | IR v1.0（`schema_version: "1.0"`, `PageIr`, `RawBlock`, `EvaluatedBlock`, `ResolvedBlock`, `ConvertSummaryMetadata`）および Port 契約（`IPdfParser`, `IRegionRenderer`, `IImageEncoder`, `ConvertOptions`, `VirtualFile`）を純粋型として定義し、循環依存のない単方向 DAG を強制する。`TextBlockEvaluation` に目次項目（`semantic_type: "toc_item"`）・`heading_level`（`1`〜`6`）・番号付きリスト開始番号（`list_start`）・階層インデント（`indent_level`）・目次最上位強調（`toc_emphasis`）を保持する | `FR-PDF2MD-001`〜`003`, `ARC-PDF2MD-001`                  |
| DD-PDF2MD-020 | `src/ts/pdf2md/orchestrator.ts`                                              | `Pdf2MdOrchestrator` が DI された `IPdfParser`・`Evaluator`・`IRegionRenderer`・`IImageEncoder`・`MarkdownBuilder` をページ単位で駆動する。`parser.open()` と並行して `encoder.warmup()` で WASM を先読みし、同一ページ内の複数ラスタ領域は `renderRegions()` で一括切り出し後、`page.cleanup()` でページキャッシュを解放しつつエンコードを非同期パイプライン並列実行する（バックプレッシャー上限付きで出力順序を保持）。全ページの IR 確定後に `postProcessDocumentPages()` でページ横断の反復ヘッダー／フッター除去と目次階層統一を行い、`options.onAssetReady` 指定時は確定した画像アセットを逐次コールバックへ渡してメモリを解放し、未指定時は `<baseName>.md`・`metadata.json`・`assets/*` の仮想ファイル配列を返す | `FR-PDF2MD-003`, `FR-PDF2MD-004`, `ARC-PDF2MD-001`        |
| DD-PDF2MD-030 | `src/ts/pdf2md/evaluator.ts`, `src/ts/pdf2md/page-range.ts`                  | PDF ページの生テキスト行と描画領域（ラスタ画像・ベクター図形）から論理ブロックを構築し、読み順（上→下、段組/同一行左→右）を確定する。ドット／アンダースコア等のリーダー＋ページ番号が集中するページは目次ページとして専用クラスタリングを行い、1 項目 1 エントリへ分離しつつ 2 行目折り返し（リーダーのみ行・ページ番号のみ行・継続タイトル）を親項目へ結合し、記号のみ装飾行（オーバーバー等）を除外する。通常ページでは上下マージン帯境界・`CHAPTER`・節番号・リスト開始を行クラスタ境界とし、複数行折り返しのリスト継続行を親項目へ結合、全角／半角の開始番号（`list_start`）を保持し、CJK 改行連結時の不要空白を抑制する。見出し判定はフォントサイズに加え `CHAPTER` / 複数階層の節番号（`1.1.` → H3、`1.1.1.` → H4 等）でレベル補正する。また `postProcessDocumentPages()`（`removeRepeatedHeadersFooters`・`harmonizeTocPages`）により複数ページ横断で反復するランニングヘッダー／フッター（柱スロット学習による単ページ節柱含む）を本文見出しを誤除去せず自動除外し、ページ跨ぎの目次折り返し結合と目次階層インデントの全文書統一を行う。置換文字 `U+FFFD`・不正制御文字・私用領域文字（`U+E000`〜`U+F8FF`）比率（閾値 `> 0.05` または `has_tounicode === false` かつ非 ASCII 混在）、数式/特殊記号集中、複数列ギャップによる複雑表、画像重なりを判定し、確実なブロックのみ `extraction_mode: "text"`、他を `extraction_mode: "image"` へ分類する。ページ外周枠除外はパス数が極少（4 本以下）の単純枠（面積比 `>= 0.92`、または塗りなし・幅/高さ 70% 以上・面積比 `>= 0.60` の余白付き外周枠）に限定し、横並び図表判定（`hasSideBySideTextWithVisuals`）ではページ上下 14% のランニングヘッダー／フッター帯テキストを除外して技術マニュアル等での過剰なページ丸ごと画像化を抑制する。描画命令を持つ非白紙ページ（`hasVisualContent`）で抽出ブロックが空になった場合や、多分割・横長スライド・段組混在など 2 次元レイアウトが崩れるページはページ丸ごと 1 枚の画像（`reason: "complex_layout"`）へフォールバックする。また `page-range.ts` で `/PageLabels` 独自有無判定（`hasDistinctPageLabels`）・ラベル基準範囲解決（`parsePageRangeInputByLabels`）・物理ページ要約整形を提供する | `FR-PDF2MD-001`, `FR-PDF2MD-004`, `ARC-PDF2MD-003`        |
| DD-PDF2MD-040 | `src/ts/pdf2md/adapters/pdfjs-adapter.ts`, `svg-extractor.ts`, `software-rasterizer.ts` | `pdfjs-dist`（`Apache-2.0`、`isEvalSupported: false`、同梱 `cmaps/`・`standard_fonts/` 指定）を用いてテキスト要素・フォント情報・オペレータリストおよび `/PageLabels`（`inspectPdfPageLabels`）を取得し、PDF 座標（左下原点）を上端原点 `[x0, y0, x1, y1]` へ正規化する。テキスト行統合時は同一行内で右→左（X 降順）に出現するアイテムを X 昇順へ整列して文字単位分割を防ぎ、非埋め込み標準フォントの `missingFile` を ToUnicode 欠損と誤認しない（実際の文字化けは Evaluator 側の `computeGarbledRatio` で検知する）。オペレータ走査では `paintFormXObjectBegin`/`End`・`beginGroup`/`endGroup` の座標変換スタックと各種画像描画オペレータ（`Repeat` / `Group` / `SolidColorImageMask` 含む）を処理し、非描画クリッピングパス（`clip` / `eoClip`）を除外しつつ、ストローク専用パス（塗りなし）は `moveTo` 単位でサブパス分割してまとめ描画されたヘッダー／フッター罫線の誤膨張を防ぐ。そのうえでページ上下 14% 帯の極細・広幅の装飾水平罫線および最上部 8%・最下部 12% 帯の小規模装飾ベクター（社名ロゴ等）を除外しつつ非白紙フラグ `hasVisualContent` を記録する。ベクターパス統合は Union-Find + X 軸ソートスイープで高速化し、Canvas 2D 利用時は未使用の埋め込み画像 RGBA 展開をスキップする。純粋ベクター図形領域は `svg-extractor.ts` でパス演算子から `viewBox` 付き `.svg` を生成し、ラスタ切り出し領域はブラウザ Worker では `OffscreenCanvas`（またはメインスレッド Canvas）の `page.render()`（既定 144 DPI = `scale: 2.0`。同一ページ複数ブロック時は和集合 bbox を 1 回だけ描画して切り出し）、Node.js 環境では埋め込み画像ピクセル直接抽出（`page.objs`）と `software-rasterizer.ts` の純粋 TS 2D ラスタライザ合成により OS 非依存の RGBA `ImageData` を生成する | `FR-PDF2MD-001`, `FR-PDF2MD-002`, `ARC-PDF2MD-002`, `ARC-PDF2MD-004` |
| DD-PDF2MD-050 | `src/ts/pdf2md/adapters/wasm-image-encoder.ts`, `worker-pool-encoder.ts`, `src/ts/pdf2md/encoder-worker.ts` | `@jsquash/jxl`（`jxl_enc.js` + `jxl_enc.wasm`、既定 `lossless: true, effort: 2`）および `@jsquash/webp`（`webp_enc.js` + `webp_enc.wasm`、`lossless: 1, quality: 50, method: 2`）を `initEmscriptenModule()` で手動インスタンス化する。Web Worker / VS Code 変換専用 Webview では `WorkerPoolImageEncoder` と `pdf2md-encoder-worker.js` により Transferable ゼロコピー転送で複数 Worker 並列エンコード（COOP/COEP 不要、Worker 非対応環境では自動でインライン `WasmImageEncoder` へフォールバック）を行い、Node.js では `fs.readFileSync` + `WebAssembly.compile` でロードしてキャッシュする | `FR-PDF2MD-002`, `ARC-PDF2MD-002`, `ARC-PDF2MD-004`        |
| DD-PDF2MD-060 | `src/ts/pdf2md/markdown-builder.ts`, `src/ts/pdf2md/zip-writer.ts`           | 外部 AST 依存を追加せず、`ResolvedBlock` 列から `FR-FILEIO-006` 整形規則に準拠した Markdown と HTML エスケープ済みの `<img src="./assets/p001_b002.jxl" alt="..." data-ocr-status="..." data-reason="..." data-page="1" data-bbox="..." />`、およびページ別 IR・集計サマリーを含む `metadata.json` を生成する。`toc_item` は複数ページをまたぐ階層箇条書き（最上位強調＋CommonMark のネスト `<ol>` 誤解釈を防ぐ `1\. ` エスケープ）として出力し、番号付きリストは `list_start` 指定時に元の開始番号を維持する。`zip-writer.ts` は CRC-32 と標準 ZIP ローカル/セントラルディレクトリヘッダ（UTF-8 ビット `0x0800`）を純粋 TypeScript で構築し、追加 npm 依存なしで `.zip` バイナリを生成する | `FR-PDF2MD-003`, `FR-PDF2MD-005`, `ARC-PDF2MD-002`        |
| DD-PDF2MD-070 | `src/ts/pdf2md/web-client.ts`, `web-worker.ts`, `src/ts/ui/file-menu.ts`, `tools/build-app.cjs` | `tools/build-app.cjs` で `channel === 'web'` のときのみ `__LUCIVO_PDF2MD__: true` を定義し、`public/js/pdf2md.js`・`public/js/pdf2md-worker.js`・`public/js/pdf2md/pdf2md-encoder-worker.js`・`public/js/jxl-decoder.js`・`webp_enc.wasm`・`jxl_enc.wasm`・`jxl_dec.wasm`・`cmaps/`・`standard_fonts/`・`PDF2MD_LICENSES.txt` を出力する。`web-client.ts` は `new URL(assetUrl(...), document.baseURI).href` で `/ja/`・`/en/`・`/preview/` でも破綻しない Worker / WASM / CMap URL を解決し、`#pdf2md-range-modal` で切り出し画像形式（`.jxl` / `.webp`）の選択と `/PageLabels` 非同期検査（独自ラベルあり時のみページ番号基準選択ラジオと対象物理ページプレビューを表示）を提供したうえで、`#pdf2md-modal`（`DTP-011`）で進行更新とキャンセル（`worker.terminate()`）を制御する。完了後は `Blob` マップを持つインメモリ `OpenedFolder` を `setOpenedFolder()` → `applyLoadedMarkdown(..., mdFileName)` の順で適用して `./assets/...` 画像を即時解決し、保存メニューの `#btn-save-pdf2md-zip`（`DTP-008`）から最新エディタ内容を反映した ZIP をダウンロードする | `FR-PDF2MD-004`, `FR-PDF2MD-005`, `FR-PDF2MD-007`, `ARC-PDF2MD-005` |
| DD-PDF2MD-080 | `vscode-extension/src/pdf2md-host.cjs`, `src/ts/pdf2md/node-entry.ts`, `vscode-extension/src/extension.cjs`, `tools/build-vscode-extension.cjs` | `tools/build-vscode-extension.cjs` で `src/ts/pdf2md/node-entry.ts` を `vscode-extension/out/pdf2md-node.js`、`src/ts/pdf2md/vscode-webview-entry.ts` を `vscode-extension/out/pdf2md/pdf2md-webview.js`、`src/ts/pdf2md/encoder-worker.ts` を `vscode-extension/out/pdf2md/pdf2md-encoder-worker.js` へバンドルし、`out/pdf2md/` 配下に `.wasm`（`webp_enc.wasm`・`jxl_enc.wasm`・`jxl_dec.wasm`）・`cmaps/`・`standard_fonts/`・`PDF2MD_LICENSES.txt` をステージングして単一 `.vsix` に同梱する。`extension.cjs` にコマンド `lucivo.convertPdfToMarkdown`（エクスプローラー `.pdf` 右クリックおよびコマンドパレット対応）と設定 `lucivo.pdf2mdImageFormat`（`jxl` / `webp`）を登録し、ページ範囲入力後に独自 `/PageLabels` がある PDF のみ QuickPick で基準と対象物理ページ数を確認してから、`vscode.window.withProgress({ cancellable: true })` 上で `<pdf親フォルダ>/<baseName>_md/` へ `<baseName>.md`・`metadata.json`・`assets/*` を同時書き込み数上限（32 並列）付きで書き出し後、`openTextDocument` + `showTextDocument` + `preview.show()` でエディタと Lucivo プレビューを自動起動する（メインプレビューの Webview CSP は一切変更しない） | `FR-PDF2MD-006`, `FR-PDF2MD-007`, `ARC-PDF2MD-006`        |
| DD-PDF2MD-085 | `src/ts/markdown/local-images.ts`, `src/ts/jxl/web-decoder.ts`, `src/ts/ui/vscode-bridge.ts`, `vscode-extension/src/jxl-decoder-host.cjs` | `local-images.ts` の画像エラーハンドラで `.jxl` 参照の読み込み失敗を検知したときだけ登録済みフォールバックデコーダを呼び出し、デコード後に `img.src` 差し替えと Visual ページ再配置を行う（ネイティブ対応環境では無負荷）。Web 版は `jxl-decoder.js` と `jxl_dec.wasm` を遅延ロードして PNG Blob URL を生成し、VS Code 拡張版は Webview から `decodeJxl` メッセージを Extension Host（`jxl-decoder-host.cjs`）へ送り、`resourceRoots` 境界検証・`jxl_dec.wasm` デコード・`zlib` PNG エンコード・更新日時キャッシュを経て `data:image/png;base64,...` を返却することで Webview CSP を緩めず表示する | `FR-PDF2MD-002`, `FR-PDF2MD-005`, `FR-PDF2MD-006`, `ARC-PDF2MD-005`, `ARC-PDF2MD-006` |
| DD-PDF2MD-086 | `src/ts/pdf2md/vscode-webview-entry.ts`, `vscode-extension/src/pdf2md-webview-host.cjs` | VS Code 拡張版の PDF 変換時に一時的な変換専用 Webview（`lucivo.pdf2mdRunner`）を生成し、変換開始時点で出力ディレクトリを作成したうえで Chromium の実 Canvas 2D で `pdfjs-dist` の `page.render()` と並列 Worker WASM 画像エンコード（`worker-src ${cspSource} blob:`）を実行し Web 版と同一品質で切り出す。確定した画像アセットは `asset` / `assetAck` バックプレッシャー制御付きで逐次 Extension Host へ送信して即座にディスクへ書き出し、Webview 側のメモリと最終 `result` ペイロードを最小化する。変換完了・キャンセル時に専用 Webview を即座に破棄し、メインの Markdown プレビュー Webview の CSP には影響させない | `FR-PDF2MD-002`, `FR-PDF2MD-006`, `FR-PDF2MD-007`, `ARC-PDF2MD-006` |

## 実装上の注意

- **`DROPPABLE_FILE_PATTERN` を変更しない**: `src/ts/ui/state.ts` の `DROPPABLE_FILE_PATTERN` はフォルダ走査時の Markdown 一覧抽出や相対リンク判定と共用されているため、`.pdf` をそこへ追加してはならない。Web 版の D&D での `.pdf` 受付は `file-menu.ts` の `handleDroppedDataTransfer()` 内で `__LUCIVO_PDF2MD__` ガード付きで個別判定する。
- **`setOpenedFolder` と `applyLoadedMarkdown` の呼び出し順序**: `setOpenedFolder()` は内部で `runtime.currentFolderPath = null` にリセットし、`local-images.ts` は `currentFolderPath !== null` のときのみフォルダ相対画像を解決するため、必ず `setOpenedFolder(virtualFolder)` を呼んだ後に非 `null` の `folderPath`（例: `'document.md'`）を渡して文書を適用する。
