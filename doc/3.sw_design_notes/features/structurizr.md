---
title: Lucivo 詳細設計書 STRUCTURIZR（C4 モデルの描画）
description: Structurizr DSL の解析・ビュー解決・ELK レイアウト・C4 描画と多ビュー操作の詳細設計と、STRUCTURIZR ドメインの責務・統合契約・変更軸。
tags: ["Lucivo", "詳細設計", "STRUCTURIZR", "C4"]
---

# STRUCTURIZR（C4 モデルの描画）の詳細設計

要求: [structurizr.md](../../1.SRS/features/structurizr.md)（`FR-STRUCTURIZR-001`〜`005`）／アーキテクチャ: [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 5.5（`ARC-STRUCTURIZR-001`〜`008`）／主なソース: `src/ts/diagram/structurizr/*`（Web 版限定の `js/structurizr.js`）／知識スキル: `.claude/skills/structurizr/`

## 設計の 5 要素

### Functional Responsibilities

- Structurizr DSL の 2 パス解析と C4 図の描画、未対応構文の扱い
- 多ビュー切替・階層ドリルダウン、式フィルタ・`filtered` ビュー・内蔵テーマ
- `workspace.json` 手動座標の再現、キャンバス上での要素ドラッグ配置編集・リセット・`workspace.json` 書き出し
- ステージ発表内でのビュー切替と、全ビューの印刷

### Encapsulated Knowledge

- Structurizr DSL の構文と識別子のスコープ（`!identifiers hierarchical`、`!const` / `!var`）
- ビューの解決と式フィルタ、ELK の複合座標と文字幅の事前計測、公式 `workspace.json` 座標系との相互変換、C4 の SVG 構造と配色

### Subdomain Classification

Core（揮発性: 高。対応構文を段階的に拡張している）。根拠は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.1。

### Integration Contracts

結合度の評価は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.2 が正本で、本書では再評価しない。

| 相手                         | 方向                     | 強度     | 共有する知識                                   | 契約の定義箇所        |
| :--------------------------- | :----------------------- | :------- | :--------------------------------------------- | :-------------------- |
| `WORKSPACE`・`STAGE`・`FILEIO` | 呼び出し側 → STRUCTURIZR | Contract | `LucivoStructurizr` Facade（6 メソッド）     | `ARC-STRUCTURIZR-001`, `002`, `008` |
| 内部の 4 段パイプライン（`parser` → `view-resolver` → `layout` → `renderer`） | 内部 | Model（距離は Low） | `StructurizrWorkspace` / `ViewLayout` | `ARC-STRUCTURIZR-001` |
| Vendor（`elkjs`、約 1.6 MB） | STRUCTURIZR → ライブラリ | Contract | レイアウトの入出力。スタンドアロン版へ含めない | `ARC-STRUCTURIZR-002` |

### Change Vectors

次の変更は、STRUCTURIZR だけで済む。

- 対応する DSL 構文の追加（Issue `#483`）、ビューの種類・式フィルタの拡張
- 内蔵テーマ・レイアウト・キャンバス配置編集の調整

## Structurizr（C4 モデル）の解析・レイアウト・描画と多ビュー操作

| ID                 | 項目                                                     | 設計 |
| :----------------- | :------------------------------------------------------- | :--- |
| DD-STRUCTURIZR-010 | `:scope > svg` 制約との整合                              | `applyReadableFit()`・`updateSlabSplit()`・`fitSceneDiagrams()` はビューポート（`[data-stage-index]`）直下の子 `<svg>` を前提とする。Structurizr カードでも画面表示中の `<svg>` をビューポート直下に置き、ビュー切替バー（`.lucivo-structurizr-bar`）と全ビュー印刷コンテナ（`.lucivo-structurizr-print-all`）をビューポートの兄弟要素として配置することで、既存倍率・2 段組み・パン/ズーム・発表フィットをそのまま共有する |
| DD-STRUCTURIZR-011 | ELK 複合座標の絶対座標化とレイアウト最適化・キャッシュ | `elkjs` の複合ノード（`hierarchyHandling: 'INCLUDE_CHILDREN'`）では子要素座標が親境界相対、エッジ座標が `edge.container` 相対で返るため、`elk-layout.ts` で再帰的に絶対座標へ正規化する。`BRANDES_KOEPF`（`BALANCED`）・`greedySwitch: TWO_SIDED`・`thoroughness: 10`・`aspectRatio: 1.5` およびエッジラベル寸法連動の最小 `rankSep` 補正を適用し、`resolveEdgeLabelCollisions()` でラベル同士に加えノード本体・境界見出し帯との重なりも回避する（#623）。計算済み `ViewLayout` は `fnv1aHash(code) + ':' + viewKey` でキャッシュし、外観・スタイル・モード切替時に ELK を再実行しない |
| DD-STRUCTURIZR-012 | レキサーでの `#HEX` カラーと `#` コメントの区別          | Structurizr DSL の `styles` は引用符なしの `#1168bd` 形式と `#` 行コメントを併用するため、`lexer.ts` では `/^#[0-9a-fA-F]{3,8}(?:[\s}]\|$)/` に一致しない `#` のみをコメントとして読み飛ばす |
| DD-STRUCTURIZR-013 | エクスポート時の CSS 変数インライン展開                  | 画面上の C4 SVG は `--c4-*` トークンを参照してテーマ切替に即時追従するが、単体 SVG / PNG 書き出し時は `cloneSvgWithInlineStyles()` がライブ DOM から `getComputedStyle()` で実色を取得してクローンへ展開し、外部ビューアーでの色崩れを防ぐ |
| DD-STRUCTURIZR-014 | 非同期プリレンダリングと印刷フック                       | 初期ビュー描画直後に `requestIdleCallback`（フォールバック `setTimeout`）で全ビューを `.lucivo-structurizr-print-all` へ順次格納する。Lucivo 印刷メニュー（`#menu-print`）では `window.LucivoStructurizr.ensureAllViewsRendered()` を `await` してから `window.print()` を呼ぶ |
| DD-STRUCTURIZR-015 | 階層識別子スコープ解決（`!identifiers hierarchical`）    | 公式仕様（`docs.structurizr.com/dsl/identifiers`）に従い、`group` は識別子スコープに含めず親要素の識別子のみをスタックに積んで完全修飾識別子（例: `ss.wa`, `ss.api.ctrl`）を登録する。Pass 2 の参照解決（`resolveIdentifier`）は参照箇所のスコープスタックを深さ降順に探索してからルートへフォールバックし、ブロック内相対参照・上位参照・ドット修飾参照を統一的に解決する。`collectViewRefs` では `=` / `->` を伴う式フィルタのみスキップし、ドット修飾識別子を通常参照として受理する |
| DD-STRUCTURIZR-016 | 定数・変数展開（`!const` / `!constant` / `!var`）        | `lexer.ts` の `WORD` 読み込みで引用符なしの `${NAME}` を `{` / `}` ブロック記号と誤認しないよう一体トークンとして切り出し、`parser.ts` の `next()` で定義済み定数マップを用いて逐次展開する（未定義 `${...}` はそのまま保持）。`!const` / `!constant` は再定義時に `DUPLICATE_IDENTIFIER` 警告で既存値を維持し、`!var` は再定義を許可する |
| DD-STRUCTURIZR-017 | 内蔵 `default` テーマのカスケード順（`themes.ts`）       | オフライン完結原則（`NFR-001`）を維持するため外部 URL は引き続き `THEME_IGNORED` 警告とする一方、`theme default` / `themes default` は `themes.ts` の内蔵プリセットへ解決する。Pass 2 で `[...themeStyles, ...workspaceStyles]` の順に合成することで、DSL 内の記述順にかかわらずワークスペース `styles` が常に優先上書きされる |
| DD-STRUCTURIZR-018 | 式フィルタのトークン再構築と逐次評価（`expression.ts`）  | `parser.ts` の `collectViewRules()` で空白なしの隣接トークン列・スペース区切りの `->` / `&&` / `\|\|` および引用符付き式文字列を 1 式へ再構築し、Pass 2 で識別子参照を内部要素 ID へ正規化して未定義参照や未対応要素型を `ParseWarning` へ収集する。`view-resolver.ts` は `ViewSpec.rules` を記述順に逐次評価し、要素追加時は新規追加要素に関わる関係を自動有効化、関係式 `exclude` は要素を残してエッジのみ除外、関係式 `include` は両端要素がビューに存在する関係のみ再有効化する |
| DD-STRUCTURIZR-019 | `filtered` ビュー解決とベースビュー非表示                | 公式仕様（`docs.structurizr.com/dsl/cookbook/filtered-view/`）に従い、`filtered <baseKey> <include\|exclude> <tags> [key]` はベースビューを解決したうえで `tags` の OR 一致でノード・エッジをフィルタリングし、端点が欠けたエッジと空境界を除去して `autoLayout` を継承する。`resolveAllStructurizrViews()` では `filtered` ビューに参照されたベースビューを一覧から隠し（ドリルダウン先も対応する `filtered` ビューへ補正）、`view=<baseKey>` が明示指定された場合のみ `controller.ts` がベースビューを表示対象へ補完する |
| DD-STRUCTURIZR-020 | `dynamic` ビューの順序・並列ステップ解決と番号バッジ描画 | 公式仕様（`docs.structurizr.com/dsl/cookbook/dynamic-view-parallel/`）に従い、`dynamic <*\|system\|container> [key] [description]` ブロック内で自動連番・明示順序（`N:`）・関係識別子参照（`id = src -> dst`）・並列波括弧ブロック（`{ { ... } { ... } }` または連続 `{ ... }` の分岐開始カウンタ共有と最大値合流）を解決する。ステップの `description` / `technology` / `tags` 省略時は静的モデル関係および暗黙的関係から補完し、`text-metrics.ts` と `svg-renderer.ts` でステップ番号ピルバッジ（`--c4-step-badge-bg` / `--c4-step-badge-text`、カスタム関係色時は連動）をエッジラベルへ統合計測・描画する。同一要素間の往復・多重ステップでラベル座標が近接する場合は `elk-layout.ts` で法線方向へオフセットして重なりを回避する |
| DD-STRUCTURIZR-021 | `deploymentEnvironment` のインスタンス関係複製と入れ子配置図描画 | 公式仕様（`docs.structurizr.com/dsl/language#deploymentenvironment`）に従い、環境内の `deploymentNode`（多段入れ子・`instances`・ブロック内 `deploymentGroup` 継承対応）・`infrastructureNode`・`softwareSystemInstance`・`containerInstance` を `StructurizrElement` へ統合し、`expression.ts` の `element.type` 4 種も開放する。`containerInstance` / `softwareSystemInstance` は参照先要素のタグ・名称・技術を継承させたうえで `Container Instance` / `Software System Instance` タグを付与し、共通 `deploymentGroup`（既定 `Default`）を持つインスタンスペア間へ静的・暗黙的モデル関係を自動複製する。`deployment` ビュー解決時は子孫を含む `deploymentNode` を自身の要素 ID を持つ複合境界（`kind: 'deploymentNode'`、実線枠・左下 `[Deployment Node]` 見出し・右上 `×N` インスタンス数バッジ・`styles` 反映）へ変換し、ELK `INCLUDE_CHILDREN` で多段入れ子をレイアウトする |
| DD-STRUCTURIZR-022 | `workspace.json` 手動座標マッピング・座標系正規化・版ずれフォールバック | フォルダ開時に `folder-store.ts`（`folder-browser.ts` から再公開）の `loadFolderWorkspaceJson()` が同階層 `workspace.json`（リモート GitHub `tree` 時は不要な 404 通信を避けるため info string `layout=<相対パス>` 明示指定時のみ、`resolveFolderPath` でフォルダ外脱出を拒否）を読み込み、`controller.ts` へ渡す。公式 `workspace.json` の `views.<kind>Views[].elements[].id` / `relationships[].id` は JSON 側の連番 ID であるため、`workspace-json.ts` が JSON の `model` を走査し、① `properties["structurizr.dsl.identifier"]`、② 構造署名（種別・環境・親階層名列・名称／インスタンス参照先＋`instanceId`）、③ ID / 識別子直接一致の優先順で DSL 要素・関係へ対応付ける（`filtered` ビューに `elements` がない場合は `baseViewKey` の座標を継承）。公式標準ボックス（`450×300`）と Lucivo ノード箱（約 `225×150`）の比率 `0.5` で座標・`vertices` を変換し、`manual-geometry.ts` で複合境界（`scope` / `group` / `deploymentNode`）の外接矩形とエッジ端点のノード外周クリップ位置を算出して `ViewSpec.manualLayout`（`source: 'manual'`）へ注入する。表示対象リーフノードの座標が 1 件でも欠けるビューは `manualLayout` を設定せず `autoLayout` へフォールバックする |
| DD-STRUCTURIZR-023 | キャンバス要素ドラッグの座標逆変換・非干渉制御・`workspace.json` 往復書き出し | `canvas-drag.ts` が `<svg>` ルートへの委譲 `pointerdown` で `.c4-node`（`.c4-drilldown-badge` および `body.stage-active` の発表中は除外）を捕捉し、`stopPropagation()` で `pan-zoom.ts` のビューポートパンと分離する。ポインタ移動 `4px` 以下はドリルダウン用クリック／ダブルクリックを維持し、`4px` 超でドラッグ確定して `svgEl.getScreenCTM().inverse()`（非対応環境は `viewBox`／`getBoundingClientRect` 比率）で移動量を SVG 座標へ変換する。既存の `<svg>` ルート属性・倍率クラスを保持したまま `layer-boundaries` / `layer-edges` / `layer-nodes` と `viewBox` をインプレース更新し、両端矩形が変化しない既存エッジは端点・折れ点・ラベル位置をそのまま保持しつつ、移動要素（および伸縮した複合境界）に接続するエッジは `routing` 指定（既定 `Orthogonal` は Z 字／L 字の直交折れ線、`Direct`／`Curved` は外周クリップ直線・曲線）に従って再配線する。`controller.ts` は編集済みレイアウトがあるときのみ `.lucivo-structurizr-bar` / `#zoom-c4-bar` に配置リセット・`workspace.json` 保存を表示し、`serializeStructurizrWorkspaceJson()` で全ビュー座標を `×2`（`450×300` 標準グリッド）へ逆換算して `downloadBlob` で出力する |
| DD-STRUCTURIZR-024 | フォルダ開時のローカル `!include` / `!docs` / `!adrs` 前処理とセキュリティ境界 | `folder-store.ts`（`folder-browser.ts` から再公開）の `createFolderStructurizrFileResolver()` が、ローカルフォルダ開時のみ（単一ファイル開時およびリモート GitHub フォルダ時は `undefined`）`OpenedFolder.getFile` / `listDir` をラップした `StructurizrLocalFileResolver` を `render-pipeline.ts` 経由で `controller.ts` へ渡す。`include-resolver.ts` の `resolveStructurizrIncludes()` はコメント・文字列リテラル内を除外しつつ `!include`（ファイルおよびディレクトリ配下の `.dsl` 辞書順展開、入れ子相対パス解決、ネスト上限 16・総数上限 100・循環スタック検知）と `!docs` / `!adrs`（単一ファイルまたはディレクトリ配下の Markdown/テキスト読込）を前処理する。`resolveSafeRelativePath()` で外部 URL・絶対パス・選択フォルダ外への `..` パストラバーサルを一切読み込まずに拒否し、単一ファイル開時や未検出時は `ParseWarning` へ安全に記録する。読み込んだドキュメントは `controller.ts` が `.lucivo-structurizr-bar` 内の折りたたみパネル（`.c4-docs-panel`）で展開表示する |
| DD-STRUCTURIZR-025 | `!elements` / `!relationships` 等の補助ディレクティブによる一括属性適用 | `parser.ts` の `handleDirective()` で `!elements <expression>`・`!element <identifier>`・`!relationships <expression>`・`!relationship <identifier>` ブロック（`tag` / `tags` / `description` / `technology` / `url` / `properties`）を `RawBulkMutation` として収集し、`!impliedRelationships true\|false` を `StructurizrWorkspace.impliedRelationships` へ保持する。Pass 2 で全要素・全明示関係が構築された直後かつビュー解決前に、`expression.ts` の `normalizeFilterExpression()`・`evaluateElementExpression()`・`evaluateRelationshipExpression()`（`*` / `element==*` および `relationship.technology` 対応を含む）を用いて宣言順に一括反映することで、後続ディレクティブの連鎖一致・`filtered` ビュー・`styles` 適用と完全に整合させる |

## 実装上の注意

コードからは読み取りにくい点と、過去にはまった点。変えるときに確かめる。

- 起動時および Structurizr を含まない文書では読み込まない（`NFR-006`）。`channel === 'web'` のビルドでのみ生成し、スタンドアロン版（`dist/`）には含めない（`NFR-008`）。
- 画面表示中の `<svg>` は既存図と同じく `[data-stage-index]` の直下に配置し（`DD-STRUCTURIZR-010`）、ビュー切替バーと印刷専用コンテナ（`.lucivo-structurizr-print-all`）を兄弟要素に置く。
- `elkjs`（`EPL-2.0 OR GPL-3.0-or-later`）のライセンス本文は、Web 版ビルド時に `public/js/STRUCTURIZR_LICENSES.txt` として自動出力する。
- 版の更新時は `package.json` の `"elkjs"` を更新し、`npm run test:unit`（`tests/structurizr-core.test.cjs`）および `node tests/e2e.cjs testStructurizr` を通す。
