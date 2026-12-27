---
title: Lucivo Feature Requirement Specification - structurizr
description: Lucivo（Web 版・VS Code 拡張版）における Structurizr DSL による C4 モデル図の解析・描画・多ビュー切替・階層ドリルダウン・式フィルタ・印刷連動の要求仕様。
tags: ["Lucivo", "SRS", "structurizr", "C4モデル"]
---

# Feature Requirement Specification: structurizr

本ドキュメントは、Lucivo（Web 版・VS Code 拡張版）における "Models as code" に基づく Structurizr DSL（C4 モデル）の解析・描画、多ビュー切替・階層ドリルダウン、式フィルタ・`filtered` ビュー・内蔵テーマ、およびステージ発表・印刷・スタンドアロン版との連携に関する機能要求仕様を定義する。

- 対応する全体 SRS: [doc/1.SRS.md](../../1.SRS.md)
- サブドメイン分類: **Core**（高揮発性 — `README.md` 冒頭の主要訴求ポイント。7 ビュー・式フィルタ・手動配置を提供）

## 対象機能要求一覧

| ID                 | 旧 ID          | 機能名                                                           | 概要 |
| :----------------- | :------------- | :--------------------------------------------------------------- | :--- |
| FR-STRUCTURIZR-001 | FR-071（分割） | Structurizr DSL の解析・C4 図描画と未対応構文の安全スキップ      | Web 版・VS Code 拡張版で ```` ```structurizr ```` / ```` ```structurizr-dsl ```` をブラウザ単体で解析・SVG 描画し、未対応構文は警告バッジ付きで安全にスキップする |
| FR-STRUCTURIZR-002 | FR-071（分割） | 多ビュー切替・階層ドリルダウン・Implied relationships            | 1 つの Workspace から複数ビューを切り替え、下位ビューを持つ要素からのズームイン・パンくず戻りと暗黙的関係集約を提供する |
| FR-STRUCTURIZR-003 | FR-071（分割） | 式フィルタ・`filtered` ビュー・内蔵テーマと配色連動              | 要素式・関係式・`&&`/`\|\|` による `include`/`exclude`、`filtered` ビュー、内蔵 `default` テーマおよび Lucivo 配色トークンとの調和を提供する |
| FR-STRUCTURIZR-004 | FR-071（分割） | ステージ発表内切替・全ビュー印刷・スタンドアロン版フォールバック | ステージ発表中のビュー切替、印刷時の全ビュー出力、図カード操作との統合、およびスタンドアロン版での安全なコード表示＋案内を提供する |
| FR-STRUCTURIZR-005 | —              | キャンバス上での要素ドラッグ配置調整と `workspace.json` 書き出し | Web 版・VS Code 拡張版の図カード・拡大モーダル上で要素をドラッグして座標を調整し、初期配置リセットおよび `workspace.json` 書き出しを提供する |

---

## 機能要求の詳細

### FR-STRUCTURIZR-001: Structurizr DSL の解析・C4 図描画と未対応構文の安全スキップ

- **Web 版・VS Code 拡張版でのブラウザ単体描画**:
  - Markdown のコードブロック ```` ```structurizr ````（エイリアス ```` ```structurizr-dsl ````、大文字小文字不問）を、サーバー通信なし・ブラウザ単体（`NFR-001`）で解析し、C4 ダイアグラム（`<svg>`）として描画すること。
  - コードブロックの info string 引数 `view=<key>`（または `view="<key>"`）で初期表示ビューを指定できる。指定キーが存在しない場合は先頭ビューへフォールバックし、警告として通知する。
  - **手動配置座標の再現（`workspace.json` / `manualLayout`）**: ローカルフォルダを開いて閲覧している状態で同階層に `workspace.json` が存在する場合、またはフォルダ開時に info string 引数 `layout=<相対パス>`（クォート可、選択フォルダ外への脱出パスは無効）で JSON レイアウトファイルが明示指定された場合、ビューごとの要素配置座標（`elements[].x`, `y`）および関係折れ線頂点（`relationships[].vertices`）を読み込み、自動レイアウトの代わりに手動配置を再現して描画する。単一ファイル閲覧時・該当 JSON 不在時・および DSL と `workspace.json` の版ずれで表示要素の座標が揃わないビューについては、無断外部通信（`NFR-008`）やエラーを起こさず安全に自動レイアウトへフォールバックする。
  - **フォルダ開時のローカル `!include`（`!docs` / `!adrs` 含む）解決**: ローカルフォルダを開いて閲覧している状態で、分割された `.dsl` ファイルやディレクトリに対する `!include`（入れ子展開対応）、および参照先ドキュメントに対する `!docs` / `!adrs` をアクセス許可済みローカルファイルから安全に読み込み、警告なしで統合描画・ドキュメント展開表示できること。選択フォルダ外へのパストラバーサル（`..`・絶対パス）・循環インクルード・外部 URL（`http://` / `https://` 等）・単一ファイル開時は、無断外部通信（`NFR-001`・`NFR-008`）や無限ループを起こさず安全にスキップして案内警告を表示すること。
- **DSL 基本構文・Model 構文**:
  - **識別子スコープ**: `flat`（既定）および `hierarchical`（`!identifiers hierarchical`、ドット修飾参照 `ss.wa` / `ss.api.ctrl` およびブロック内相対・上位参照に対応。公式仕様に従い `group` は階層識別子に含めない）。
  - **定数・変数展開**: `!const` / `!constant`（再定義不可）および `!var`（再定義可）による `${NAME}` 文字列置換（未定義の `${...}` はそのまま保持）。
  - **補助ディレクティブ**: `!elements <expression> { ... }` / `!element <identifier> { ... }` / `!relationships <expression> { ... }` / `!relationship <identifier> { ... }` による `tag` / `tags` / `description` / `technology` / `url` / `properties` の一括追加・上書き、および `!impliedRelationships true|false` による暗黙的関係生成の制御に対応する。
  - **Model 要素・関係**: `person`, `softwareSystem`, `container`, `component`, `group`, `deploymentEnvironment`, `deploymentGroup`, `deploymentNode`（多段入れ子・`instances` 対応）, `infrastructureNode`, `softwareSystemInstance`, `containerInstance`（`deploymentGroups` 対応）, `[identifier =] <source> -> <destination>`（関係への識別子束縛およびブロック内省略記法を含む）, `tag` / `tags`, `description`, `technology`, `url`, `properties`（要素および関係ブロック内）。
  - **レイアウト・メタ情報**: `autoLayout [tb|bt|lr|rl] [rankSep] [nodeSep]`, `title`, `description`, `default`。`views` が省略または空の場合は、既定の `systemLandscape`（`include *`）を 1 件自動生成する。
- **未対応構文とエラーの扱い**:
  - 未対応構文（`!script`, 外部 URL の `!include` / `theme`, 単一ファイル開時の `!include` / `!docs` / `!adrs`, `animation` 等）は描画を止めずに安全にスキップし、図の隅に控えめな警告バッジ（クリックで行番号と理由を展開）を表示する。
  - 波括弧不一致など致命的な構文エラーのみ行番号付きのエラーパネルを表示する。
- **背景・根拠**: Structurizr の最大の価値は「1 つのアーキテクチャモデルから複数ビューを一貫生成し、階層を行き来できること」にある。Mermaid の C4 記法へ変換すると 1 図＝1 静的コードブロックに分解され、モデルの一貫性やビュー間のつながり、Lucivo の配色制御が失われるため、内部 IR と独自 SVG レンダラーを採用する。また論理（Model/View）と座標（`ViewLayout`）を分離し、公式標準の `workspace.json` 手動座標を独自 DSL 方言なしで透過的に再現できる構成とする。
- **採らなかった案**:
  - Mermaid の C4 記法へ変換して既存 Mermaid レンダラーに委ねる案（単一モデル × 多ビューや階層ドリルダウンが失われ、配色制御も制約を受けるため）。
  - 外部レンダリングサービス（Kroki や Structurizr サーバー等）へ送信して描画する案（ブラウザ完結の原則 `NFR-001` に反するため）。
  - DSL コードブロック内に Lucivo 独自の座標コメント方言を埋め込む案（公式 Structurizr DSL との互換性を損なうため）。

### FR-STRUCTURIZR-002: 多ビュー切替・階層ドリルダウン・Implied relationships

- **対応ビュー種別**: `systemLandscape`, `systemContext`, `container`, `component`, `dynamic`, `deployment`（Code 図は対象外）。
- **`dynamic` ビュー（相互作用フロー図）**:
  - `dynamic <*|softwareSystem|container> [key] [description] { ... }` により、ユースケースや処理フローに沿ったステップ番号付きの相互作用図を描画する。
  - 暗黙の連番（`1`, `2`, ...）、明示順序プレフィックス（`1: a -> b ...`）、関係識別子参照（`[order:] <relationshipId> [description] [technology]`）、および波括弧ブロック（`{ { ... } { ... } }` または連続 `{ ... }`）による並列シーケンス採番に対応する。
  - ステップの説明・技術・タグが省略された場合は、静的モデル（および暗黙的関係）の対応関係から引き継ぎ、ステップ番号バッジと多重エッジの重なり回避を適用して描画する。
  - **採らなかった案**: Mermaid の `sequenceDiagram` へ変換する案（同一 Workspace 内の静的 C4 ビューとのスタイル統一・境界表現・ズームイン導線・配色トークン連動が失われるため）。
- **`deployment` ビュー（配置図）**:
  - `deployment <*|softwareSystem> <environment> [key] [description] { ... }` により、指定した `deploymentEnvironment` 内の多段入れ子 `deploymentNode`・`infrastructureNode`・`softwareSystemInstance`・`containerInstance` を配置図として描画する。
  - 静的モデルの関係（暗黙的関係を含む）を、同一環境内で共通の `deploymentGroup`（省略時は `Default`）に属するインスタンス間へ自動複製し、参照先要素のタグ・形状スタイルおよび下位ビューへのドリルダウン導線を引き継ぐ。
  - **採らなかった案**: フラットなボックスとしてデプロイノードを並べる案（クラウドリージョン → VPC → コンテナホスト等の物理・論理包含階層が失われるため）。
- **暗黙的関係（Implied Relationships）**: 下位要素間の明示的関係から上位ビュー間の関係を自動集約して描画する。
- **多ビュー切替 UI**: 複数ビューが存在するときのみ、カード内にビュー切替 UI（タブ。ビュー数が多い場合はドロップダウン）を表示する。単一ビューのときは切替 UI を隠しノイズを増やさない。
- **階層ドリルダウン**: 下位ビュー（`softwareSystem` → `container`、`container` → `component`）が存在する要素にはズームインアイコンを配置し、クリックで下位ビューへ遷移するとともに、親ビューへ戻るパンくず導線を表示する。

### FR-STRUCTURIZR-003: 式フィルタ・`filtered` ビュー・内蔵テーマと配色連動

- **式フィルタ（Expressions）**:
  - `include` / `exclude` において `*`・個別識別子・式フィルタを記述順に逐次適用する。
  - 要素式（`element.type==...`, `element.parent==...`, `element.tag==...` / `!=...`, `element.technology==...` / `!=...`, `element.properties[name]==value`, `element.group==...`, `->id` / `id->` / `->id->` カップリング式）、関係式（`*->*`, `relationship==*`, `source->*`, `*->dest`, `src->dest`, `relationship.source==...`, `relationship.destination==...`, `relationship.tag==...` / `!=...`, `relationship.properties[name]==value`）、および `&&` / `||` による論理結合に対応する。
- **`filtered` ビュー**:
  - `filtered <baseKey> <include|exclude> <tags> [key] [description]` により、指定したベースビューの要素・関係をタグの OR 一致で `include` または `exclude` し、端点が除外された関係や空になった境界を自動で整理する。
  - 公式仕様に従い、`filtered` ビューの `baseKey` として参照されたベースビューはビュー一覧（タブ・印刷・ステージ）から隠す（`view=<baseKey>` の明示指定時は表示可能）。
- **Styles・Theme と Lucivo 配色トークンの連動**:
  - `styles { element "<tag>" { ... } relationship "<tag>" { ... } }`（形状・背景色・文字色・枠線色・線種・不透明度・寸法・破線・太さ・ルーティング）に対応する。
  - 内蔵 `default` テーマプリセット（`theme default` / `themes default`、ワークスペース `styles` による上書きを優先）に対応する。外部 URL を読む `theme https://...` はオフライン・無断通信禁止原則（`NFR-001`・`NFR-008`）に反するため非対応を維持する。
  - `theme` / `styles` 未指定箇所は、高速モード／Visualモード・Light／Dark・パレット／トーンの配色トークン（`--c4-*`）と調和させる。

### FR-STRUCTURIZR-004: ステージ発表内切替・全ビュー印刷・スタンドアロン版フォールバック

- **図カード操作との統合**:
  - 既存の `Fit` / `1:n` / `n:1` / `100%`（`FR-MERMAID-004`）、ドラッグ移動（`FR-MERMAID-007`）、Ctrl + ホイール拡大・縮小（`FR-MERMAID-008`）、Expand（モーダル内でもビュー切替・ドリルダウン可能）、SVG・PNG ダウンロード（現在表示中のビューを対象とし、SVG では CSS 変数を実色展開）、自動 2 段組み（`FR-MERMAID-006`）と統合する。
- **ステージ発表との連動（`FR-STAGE-002`）**:
  - 発表中のシーンに複数ビューを持つ Structurizr 図があるとき、専用の切替 UI（`◀` / `ビュー名 (m/n)` / `▶`）を表示し、キーボードショートカット（`[` / `]`、補助で `Shift+←` / `Shift+→`。入力要素フォーカス時は無効）でスライド送りと衝突せずビューを切り替えられること。
- **印刷・PDF（`FR-VISUAL-016`）**:
  - 印刷時は現在表示中の 1 ビューだけでなく、Workspace 内のすべてのビューをタイトル・種別見出し付きで出力する。
- **スタンドアロン版フォールバック（`NFR-008`）**:
  - スタンドアロン版ではレイアウトエンジン（`elkjs`）を同梱せず配布サイズを維持する。対象コードブロックはエラーにせず通常のコードブロックとして表示し、「Structurizr DSL — 図の表示は Web 版で対応」（英語表示時は英語）の控えめな案内を添える。
  - **採らなかった案**: スタンドアロン版にも `elkjs` を同梱する案（配布 ZIP が約 1.6 MB 増え、通常利用者の軽量性を損なうため）。

### FR-STRUCTURIZR-005: キャンバス上での要素ドラッグ配置調整と `workspace.json` 書き出し

- **キャンバス上の要素ドラッグ移動**:
  - Web 版の通常図カードおよび拡大（Expand）モーダル（`#zoom-modal`）上の C4 SVG キャンバスにおいて、ステージ発表中を除き、要素ノード（`.c4-node`、ドリルダウンバッジを除く）をマウス左ボタンドラッグで直接移動し、配置座標を変更できること。
  - `Fit` / `1:n` / `n:1` / `100%`、`Ctrl` + ホイール拡大・縮小、および Visual モードの版面縮尺のいずれの表示状態でもポインタの移動量に正確に追従すること。
  - 要素移動に伴い、接続エッジ端点のノード外周クリップ位置・親複合境界（`scope` / `group` / `deploymentNode`）の外接矩形・SVG `viewBox` を即座に再計算し、ビュー切替・カード／拡大モーダル間・全ビュー印刷（`.lucivo-structurizr-print-all`）・SVG/PNG エクスポートに編集後座標を反映すること。
- **既存キャンバス操作との非干渉**:
  - 背景空白部やエッジ上のドラッグでは従来の図ビューポートのスクロールパン（`FR-MERMAID-007`）を維持し、移動量が閾値（4px）以下のクリックおよびダブルクリックでは既存の階層ドリルダウン（`FR-STRUCTURIZR-002`）をそのまま動作させること。
- **編集後のリセットおよび `workspace.json` 書き出し**:
  - 単一ビュー時の初期バー非表示原則（`FR-STRUCTURIZR-002`）を損なわないよう、ドラッグによる座標変更が発生した時点で上部バー（`.lucivo-structurizr-bar` および `#zoom-c4-bar`）に **配置リセット**（初期レイアウトへの復元。全ビュー復元時は単一ビューのバー非表示へ戻る）と **`workspace.json` 保存**（`FR-STRUCTURIZR-001` での再読込および Structurizr Lite と往復互換性のある標準 `workspace.json` のダウンロード保存）を表示すること。
- **背景・根拠**: `FR-STRUCTURIZR-001` の `workspace.json` 手動座標再現だけでは、ノード位置の微調整に別途 Structurizr Lite（Java / Docker 環境）を起動する必要がある。ブラウザ単体・サーバー不要（`NFR-001`）のまま閲覧から配置調整・`workspace.json` 書き出しまでを一気通貫で完結できるようにする。
- **採らなかった案**:
  - 常時すべての図カードに「レイアウト編集モード切替バー」を表示する案（閲覧専用時のノイズが増え、`FR-STRUCTURIZR-002` の単一ビュー時バー非表示原則を損なうため）。
  - 編集後座標を独自コメント方言として DSL コードブロックへ書き戻す案（公式 Structurizr DSL との互換性を損なうため）。
  - File System Access API でローカルの `workspace.json` を直接自動上書きする案（`ARC-FILEIO-001` の安全原則に従い、明示的なダウンロード保存とする）。

