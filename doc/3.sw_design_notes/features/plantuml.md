---
title: Lucivo 詳細設計書 - PLANTUML（PlantUML ユースケース図描画）
description: PLANTUML ドメイン（ユースケース図判定・パーサー・依存ゼロ専用レイアウト・SVG レンダラー・配色トークン・DOM 統合）の詳細設計。
tags: ["Lucivo", "詳細設計", "PLANTUML", "ユースケース図"]
---

# 詳細設計書: PlantUML ユースケース図描画（`PLANTUML`）

本ドキュメントは、Lucivo における PlantUML ユースケース図の判定・解析・レイアウト・SVG 描画および既存パイプライン統合の詳細設計を定義する。

- 対応する要求仕様: [plantuml.md](../../1.SRS/features/plantuml.md)（`FR-PLANTUML-001`〜`004`）
- 対応するアーキテクチャ設計: [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md)（`ARC-PLANTUML-001`〜`004`）
- テスト仕様: [plantuml.md](../../4.test_spec/plantuml.md)（`TC-PLANTUML-010`〜`024`）

## モジュール責務と境界（5 要素）

- **Functional Responsibilities**: Markdown の ```` ```plantuml ```` / ```` ```puml ```` ブロックからユースケース図を判別し、字句・構文解析、依存ゼロの専用座標レイアウト、Lucivo 配色トークン連動の SVG 描画、未対応構文の安全スキップ、および非ユースケース図の通常コードブロックフォールバックを担う。
- **Encapsulated Knowledge**: PlantUML ユースケース図の構文規則（短縮記法・コンテナネスト・関係種別・ノート）、アクター／システム境界／ユースケースの幾何レイアウト規則、および `--puml-*` CSS 変数からエクスポート用実色への展開規則。
- **Subdomain Classification**: Core（Mermaid が標準提供しない UML ユースケース図をブラウザ単体・軽量バンドルで提供する差別化機能）。
- **Integration Contracts**:
  - 同期判定契約（`app.js` 内）: `isPlantUmlInfoString(lang)` / `isPlantUmlUseCaseDiagram(code)`（`src/ts/diagram/plantuml/detector.ts`）
  - 遅延バンドル契約（`js/plantuml.js` → `window.LucivoPlantUml`）: `mountBlock(options)` / `serializeExportSvg(svgEl)`
- **Change Vectors**: PlantUML ユースケース図の構文拡張（`actor/` 等のバリエーション、追加コンテナ形状、レイアウト最適化）、配色トークン調整。

---

## 1. ユースケース図判定・解析・レイアウト・描画（`ARC-PLANTUML-001`〜`003`）

| ID                | モジュール / ファイル                           | 設計内容                                                                                                                                | 対応する要求 / ARC                           |
| :---------------- | :---------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------- |
| `DD-PLANTUML-010` | `src/ts/diagram/plantuml/detector.ts`           | `plantuml` / `puml` 言語識別子・info-string（`layout=` / `id=`）の解析と、ユースケース図／パッケージ図／非対応図種の判別              | `FR-PLANTUML-001`, `002`, `005`, `ARC-PLANTUML-001` |
| `DD-PLANTUML-011` | `src/ts/diagram/plantuml/parser.ts`             | PlantUML ユースケース図の行指向・ブロック対応パーサー（アクター・ユースケース・ネスト境界・関係線・ノート・未対応構文警告・構文エラー） | `FR-PLANTUML-001`, `ARC-PLANTUML-002`        |
| `DD-PLANTUML-012` | `src/ts/diagram/plantuml/layout.ts`             | 依存ゼロのユースケース図特化レイアウト計算（LR/TB 方向、アクター外側配置、ネスト境界内ユースケース整列、関係線接続点・ラベル・ノート配置） | `FR-PLANTUML-001`, `ARC-PLANTUML-002`, `003` |
| `DD-PLANTUML-013` | `src/ts/diagram/plantuml/renderer.ts`           | UML 標準シェイプ（スティックフィギュア・楕円・角丸境界・付箋ノート・関係矢印）の SVG 描画、`--puml-*` 配色連動、SVG 実色インライン展開  | `FR-PLANTUML-001`, `003`, `ARC-PLANTUML-003` |
| `DD-PLANTUML-014` | `controller.ts`, `index.ts`, パイプライン統合   | `js/plantuml.js` 遅延ロード、図種ディスパッチ、図カード・倍率・パン/ズーム・Expand・印刷・ステージ連携、非対応図の案内付きコードブロック出力 | `FR-PLANTUML-001`〜`006`, `ARC-PLANTUML-001`〜`005` |
| `DD-PLANTUML-015` | `src/ts/diagram/plantuml/sequence-converter.ts` | PlantUML シーケンス図の Mermaid 変換器、未対応文法検出警告、読み取り専用時の編集モード切替確認とコードフェンス置換                      | `FR-PLANTUML-004`, `ARC-PLANTUML-004`        |
| `DD-PLANTUML-020` | `src/ts/diagram/plantuml/package-parser.ts`     | PlantUML パッケージ図の行指向・多段ネスト対応パーサー（パッケージ／コンテナ・内包要素・各種関係線・ノート・未対応構文警告・構文エラー） | `FR-PLANTUML-005`, `ARC-PLANTUML-002`        |
| `DD-PLANTUML-021` | `src/ts/diagram/plantuml/package-layout.ts`     | 依存ゼロのパッケージ図特化自動レイアウト（TB/LR 方向、階層ネストのボトムアップ寸法計算、トポロジカル層配置、パッケージ間・要素間エッジ接続） | `FR-PLANTUML-005`, `ARC-PLANTUML-002`, `003` |
| `DD-PLANTUML-022` | `src/ts/diagram/plantuml/package-renderer.ts`   | タブ付きフォルダ形状・コンテナ種別・内包要素・各種矢印マーカーの SVG 描画と、手動レイアウト用論理 ID 属性の直接出力                      | `FR-PLANTUML-005`, `006`, `ARC-PLANTUML-003`, `005` |
| `DD-PLANTUML-023` | `src/ts/diagram/plantuml/manual-layout.ts`      | `layout-core`（`canvas-drag.ts`・`geometry.ts`）を用いた要素ドラッグ・パッケージ一括移動・親パッケージ枠追従伸縮・エッジ経由点編集・Expand 同期 | `FR-PLANTUML-006`, `ARC-PLANTUML-005`        |
| `DD-PLANTUML-024` | `layout-core/persistence.ts`, `diagram-layout-host.cjs` | PlantUML 行コメント `' lucivo-layout: {...}` の読み書き、外部サイドカー JSON 二層保存、Web/Standalone・VS Code `WorkspaceEdit` 書き戻し | `FR-PLANTUML-006`, `ARC-PLANTUML-005`        |

### DD-PLANTUML-010: 図種判定・info-string 解析（`detector.ts`）

- **言語識別子・info-string 判定**: `parsePlantUmlInfoString(lang)` は共通 `parseFenceInfoString()` を用いて先頭トークンが `plantuml` または `puml`（大文字小文字不問）かを判定し、`layout=<相対パス>`・`id=<図ID>` 属性を抽出する。
- **図種別判別（`detectPlantUmlDiagramKind(code)` → `'usecase' | 'package' | null`）**:
  1. 行コメント（`' ...`）とブロックコメント（`/' ... '/`）を除去する。
  2. `@startgantt`, `@startmindmap`, `@startwbs`, `@startjson`, `@startyaml`, `@startditaa`, `@startsalt` など `@startuml` 以外の宣言は即座に `null` を返す。
  3. 明確な非対応図種（シーケンス図: `participant`, `autonumber`, `activate`, `deactivate`, `alt`, `loop`, `opt`, `par`, `== ... ==`／状態図: `[*]`・`state`／アクティビティ図: `start`・`stop`・`:...;`）を検出した場合は `null` を返す。
  4. ユースケース図の明示宣言・短縮記法がある場合は `'usecase'` を返す（既存判定を完全維持）。
  5. `package` / `namespace` / `folder` / `frame` 宣言（単体または `{ ... }` ブロック）が含まれる場合、クラスメンバ定義本体（`class Foo { ... }` のフィールド／メソッド本体）を伴う純粋なクラス詳細図でなければ `'package'` を返す。また、パッケージ図として `node` / `cloud` / `database` / `rectangle` コンテナ群と関係線のみで構成される場合（ユースケース要素・クラス本体なし）も `'package'` として判定する。

### DD-PLANTUML-011: ユースケース図パーサー（`parser.ts`）

- 入力を正規化（CRLF → LF）し、行番号を保持したままブロックコメント `/' ... '/` と行コメント `' ...` を処理する。
- 対応構文:
  - `@startuml [name]` / `@enduml`
  - `title <text>` および複数行 `title` 〜 `end title`
  - `left to right direction` / `top to bottom direction`
  - `actor "Label" as Alias <<stereo>> #color`, `actor Alias`, `:Label: as Alias`, `:Label:`
  - `usecase "Label" as Alias <<stereo>> #color`, `usecase (Label) as Alias`, `usecase Alias`, `(Label) as Alias`, `(Label)`
  - コンテナ: `rectangle` / `package` / `boundary` / `node` / `cloud` / `database` + 名前 + 任意 `as Alias` + 任意 `<<stereo>>` + 任意 `#color` + `{ ... }`（多段ネスト対応）
  - 関係線: `<left> <arrow> <right> [: label]`
    - 矢印種別: 実線無向（`--`, `-`）、実線有向（`-->`, `->`, `<--`, `<-`）、破線有向（`..>`, `.>`, `<..`, `<.`）、破線無向（`..`）、汎化（`<|--`, `--|>`, `<|..`, `..|>`）。
    - 方向ヒント（`-left-`, `-right-`, `-up-`, `-down-`, `-l-`, `-r-`, `-u-`, `-d-` 等）を解釈して矢印種別を正規化する。
    - 関係行に初めて出現した `:Actor:` / `(UseCase)` や未定義エイリアスも自動で要素登録する。
  - ノート: `note left|right|top|bottom of <target> : <text>`、複数行 `note ... end note`、`note "text" as <alias>`。
- 未対応ディレクティブ（`skinparam`, `!include`, `!theme`, `hide`, `show`, `scale`, `header`, `footer`, `legend`, `newpage` 等）はブロック（`{ ... }`）を含めて安全にスキップし、`warnings` に `{ line, message }` を記録する。
- 波括弧の閉じ忘れ・余分な `}` が発生した場合は `PlantUmlSyntaxError(message, line)` を送出する。

### DD-PLANTUML-012: 依存ゼロ・ユースケース図特化レイアウト（`layout.ts`）

- 外部ライブラリを使わず、ユースケース図の標準的な視覚構造に沿った決定論的レイアウトを行う。
- テキスト幅計測は文字種（ASCII 対 全角/CJK）に基づく軽量メトリクスで行い、Node 単体テスト環境（DOM なし）でもブラウザと同一の座標系で動作する。
- **LR モード（`left to right direction`、既定）**:
  - 左カラムに主アクター（システム外アクター）、中央にシステム境界コンテナ群（ネスト境界は再帰的にバウンディングボックスを算出）＋境界外ユースケース、右カラムに副アクター（境界右側に配置指定または右方向関係を受けるアクター／境界の右側に明示配置されたアクター）を配置する。
  - コンテナ内のユースケースは、関係先の順序（または記述順）と関係線の方向（`include` / `extend` で子となるユースケースを右列へ送るトポロジカル層分け）を用いて重なりなく整列させる。
- **TB モード（`top to bottom direction`）**:
  - 上段にアクターを横並び配置し、下段にシステム境界コンテナとユースケース群を配置する。
- 関係線は端点要素の境界（楕円・アクター領域・矩形）との交点へクリップし、多重エッジや長いラベルの重なりを抑えるオフセットと曲線制御点を算出する。
- ノートは対象要素の指定方向（`left` / `right` / `top` / `bottom`）の空き領域へ配置し、破線コネクタで接続する。

### DD-PLANTUML-013: SVG レンダラーと配色トークン連動（`renderer.ts`）

- SVG ルートには `class="lucivo-puml-svg"`・`aria-roledescription="plantuml-usecase"`・適切な `viewBox` を付与し、Lucivo 既存の `applyReadableFit()`・`bindDiagramPanZoom()`・2 段組み判定とそのまま連携する。
- 配色は `--puml-bg`, `--puml-boundary-bg`, `--puml-boundary-stroke`, `--puml-boundary-title`, `--puml-actor-stroke`, `--puml-actor-fill`, `--puml-actor-text`, `--puml-uc-bg`, `--puml-uc-stroke`, `--puml-uc-text`, `--puml-edge-stroke`, `--puml-edge-label-bg`, `--puml-edge-label-text`, `--puml-note-bg`, `--puml-note-stroke`, `--puml-note-text`, `--puml-title-text` の CSS 変数で制御し、`tokens.css`・`diagrams.css`・`visual-themes.css` で高速 / Visual・Light / Dark に調和させる。
- インライン色指定は `sanitizeCssColor` 相当の厳格な正規表現で検証し、CSS インジェクションを防止する（`NFR-003`）。
- SVG / PNG エクスポート時は `serializePlantUmlExportSvg(svgEl)` が `getComputedStyle()` で CSS 変数を実色へインライン展開し、外部ビューアーでも同じ配色で開けるようにする。

### DD-PLANTUML-014: DOM コントローラとパイプライン統合

- `tools/build-app.cjs` の `LAZY_ENTRIES` に `src/ts/diagram/plantuml/index.ts` → `js/plantuml.js` を追加する（Web 版・スタンドアロン版・VS Code 拡張版の全チャネルでビルド）。
- `src/ts/ui/library-loader.ts` の `LIBRARIES` に `plantuml: { script: './js/plantuml.js', global: 'LucivoPlantUml' }` を追加し、対応図を含む文書でのみ遅延読み込みする。
- `src/ts/diagram/core/registry.ts` / `src/ts/markdown/document-model.ts` で `parsePlantUmlInfoString(rawToken.lang)` が真かつ `detectPlantUmlDiagramKind(code)` が非 null のブロックのみ `lucivoDiagram (kind: 'plantuml')` とする（`layoutPath`・`diagramId`・`plantUmlKind` を保持）。非対応図種は `code` トークンに `plantUmlFallback: true` を付与し、`src/ts/markdown/block-renderers.ts` で控えめな案内バー付きの通常コードブロックとして描画する。
- `src/ts/ui/render-pipeline.ts` で `kind === 'plantuml'` の描画・キャッシュ・外部 JSON 読込・Expand モーダル双方向同期・SVG/PNG エクスポート（`serializePlantUmlExportSvg`）を統合する。

### DD-PLANTUML-015: PlantUML シーケンス図→Mermaid 変換と読み取り専用確認（`sequence-converter.ts`）

- `isPlantUmlSequenceDiagram(code)` で非対応 PlantUML ブロックからシーケンス図を検出し、`convertPlantUmlSequenceToMermaid(code)` で 1 行ずつ変換可否を検査する。
- 未対応文法（`skinparam`, `group`, `ref over`, `database`/`boundary` 等の専用参加者種別、色付き矢印、`...`/`|||` 等）が 1 件でもあれば `convertible: false` と行番号・理由一覧を返し、`block-renderers.ts` で折りたたみ警告バーのみを表示する。
- 未対応文法がない場合（`== セクション ==` → `Note over 先頭,末尾:`、`title` → YAML フロントマターは代替変換）は「Mermaid に変換」ボタンを表示する。
- ボタン押下時（`bindViewportInteractions`）、`editor.readOnly === true` の場合は `window.confirm` で編集モード切替を確認し、承認されたときのみ `setEditorReadOnly(false)` を実行してから、FNV-1a ハッシュ一致する ```` ```plantuml ```` / ```` ```puml ```` ブロックを ```` ```mermaid ```` へ置換して再描画する。

---

## 2. パッケージ図解析・レイアウト・SVG 描画・手動レイアウト（`ARC-PLANTUML-005`、#622）

### DD-PLANTUML-020: パッケージ図パーサー（`package-parser.ts`）

- 入力を正規化（CRLF → LF）し、行コメント（`' ...`）およびブロックコメント（`/' ... '/`）を除去しつつ行番号を保持する。
- 対応構文:
  - パッケージ／コンテナ: `package` / `namespace` / `folder` / `frame` / `node` / `cloud` / `database` / `rectangle`（単体宣言および `{ ... }` 多段ネスト宣言、引用符ラベル、`as Alias`、`<<stereotype>>`、`#color`）。
  - 内包要素: `class` / `interface` / `abstract class` / `enum` / `component` / `artifact` / `file` / `entity` / `object` / `control` / `boundary` / `card` / `collections` / `[Component]` 短縮記法。
  - 関係線: 依存（`..>`, `.>`, `<..`, `<.`）、関連・有向関連（`--`, `-`, `-->`, `->`, `<--`, `<-`）、継承・実現（`<|--`, `--|>`, `<|..`, `..|>`）、集約・コンポジション（`o--`, `--o`, `*--`, `--*`）、方向ヒント（`-left-`, `-right-`, `-up-`, `-down-` 等）、ラベル（`: テキスト`）。未宣言識別子の関係線出現時は自動的に要素またはパッケージとして補完登録する。
  - ノート: `note left|right|top|bottom of <Alias> : <text>`、複数行 `note ... end note`、`note "text" as <alias>`。
- 未対応ディレクティブ（`skinparam`, `!include`, `!theme`, `hide`, `show`, `scale`, `together`, `header`, `footer`, `legend` 等）は安全スキップ＋`warnings` 記録。波括弧不一致は `PlantUmlSyntaxError` を送出する。

### DD-PLANTUML-021: 依存ゼロ・パッケージ図特化自動レイアウト（`package-layout.ts`）

- 既定方向は `TB`（`top to bottom direction`）、`left to right direction` 指定時は `LR` で配置する。
- 多段ネストされたパッケージをボトムアップにレイアウトする。各パッケージはタブ見出し領域（`tabHeight`）＋本体内余白（`padding`）を持ち、子要素・子パッケージ間の関係線に基づくトポロジカル層分け（循環依存を含む場合は最小入次数・記述順でバックエッジを除いて段階展開）とバリセンター法（上下複数スイープ）による層内順序最適化で交差を抑える（#623）。
- 同一層に多数要素が並ぶ場合は幅と件数のバランスを考慮して均等折り返しを行い、ラベル付きエッジが存在する層間は最大ラベル寸法に応じてギャップを動的に拡張する。
- 空パッケージ（子を持たない単体パッケージ）は固定の最小寸法を持つ単独ノード／コンテナとして配置する。
- 関係線は端点（要素またはパッケージ外接枠）との外周交点へクリップし、中間パッケージや他要素を貫通する場合は障害物を回避する二次ベジェ制御点を自動探索する。多重エッジはラベル高さに応じた法線オフセットで分離し、曲線上の複数候補と反復押し出しによりラベル同士・ノードとの衝突を回避する。
- ノートは希望方向を優先しつつ他コンテナ・要素・他ノートとの矩形衝突を検知して空き領域・キャンバス外周へ自動退避し、アンカー座標を再クリップする。

### DD-PLANTUML-022: パッケージ図 SVG レンダラーと論理 ID 出力（`package-renderer.ts`）

- SVG ルートへ `class="lucivo-puml-svg lucivo-puml-package-svg lucivo-mermaid-editable"`・`aria-roledescription="plantuml-package"` を付与する。
- パッケージはタブ付きフォルダ（`package` / `folder` / `namespace`）、左上角切欠きフレーム（`frame`）、3D 擬似ノード（`node`）、雲（`cloud`）、シリンダー（`database`）、角丸矩形（`rectangle`）を描画し、`--puml-*` CSS 変数に連動させる。
- 手動レイアウト連携のため、描画時に以下属性を直接付与する:
  - 要素グループ: `g.puml-pkg-node[data-lucivo-node-id="<id>"]`（`transform="translate(x, y)"` で配置）
  - パッケージグループ: `g.puml-pkg-cluster[data-lucivo-cluster-id="<id>"]`、見出し・タブへ `data-lucivo-cluster-drag="<id>"`
  - 関係線グループ: `g.puml-pkg-edge[data-lucivo-edge-key="<key>"][data-lucivo-edge-src="<from>"][data-lucivo-edge-dst="<to>"]`

### DD-PLANTUML-023: パッケージ図手動レイアウトコントローラ（`manual-layout.ts`）

- `bindGenericCanvasDrag()`（`layout-core/canvas-drag.ts`）を用いて要素ドラッグ・パッケージ見出しドラッグ・エッジドラッグ／経由点ハンドルドラッグを捕捉する。
- 要素ドラッグ時は対象要素の座標を更新し、祖先パッケージの外接枠（本体矩形＋タブ位置＋見出しテキスト）をボトムアップで自動追従伸縮する。
- パッケージ見出しドラッグ時は、対象パッケージに属する全子孫要素・空パッケージ・内部エッジ経由点を一括平行移動し、自身の枠と祖先パッケージ枠を再計算する。
- エッジは `layout-core/geometry.ts` の外周クリップ・経由点経路生成（`computeEdgePointsWithWaypoints` / `serializeEdgePath` / `pointAlongPath`）でリアルタイム再配線する。ダブルクリックで経由点追加・ハンドルダブルクリックで経由点削除を行う。
- 編集時限定操作バー（`.lucivo-mermaid-layout-bar` 共通スタイル）と Expand モーダル双方向同期（`mountExpandModal`）を提供し、編集・リセット時に背面カード・Expand モーダル・`applyReadableFit`・ステージ演出を同期更新する。

### DD-PLANTUML-024: PlantUML 二層ハイブリッド永続化と書き戻し

- `src/ts/diagram/layout-core/persistence.ts` に PlantUML 行コメント形式 `' lucivo-layout: {...}` の読み書き関数（`parsePlantUmlInlineLayoutComment` / `upsertPlantUmlInlineLayoutComment` / `replacePlantUmlBlockInMarkdown`）を追加し、`diagram` 種別に `'plantuml-package'` を許可する。
- 外部サイドカー JSON（`layout=` / `id=` および `<base>.lucivo-layout.json`）は Mermaid と同一の `LucivoDiagramLayoutBundleV1` 形式でマージ保存・読込する。
- VS Code 拡張の `vscode-extension/src/diagram-layout-host.cjs` は `mermaid` に加え `plantuml` / `puml` フェンスも置換対象として受け付け、`WorkspaceEdit` で安全に書き戻す。

