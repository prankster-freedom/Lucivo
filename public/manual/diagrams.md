---
title: 図表・ダイアグラム完全ガイド — Lucivo ユーザーマニュアル
description: UML・SysML・SysML-Lite・C4・ビジネス・商品企画・UX設計・エンジニアリング向け図表のサポート状況と、Mermaid・PlantUML・Structurizr DSL・git-graph・数式プロットの記法別詳細リファレンス。
tags: ["Lucivo", "User Manual", "Mermaid", "PlantUML", "Structurizr", "UML", "SysML", "C4"]
---

# 図表・ダイアグラム完全ガイド

- **Language**: 日本語 | [English](diagrams.en.md)
- **目次**: [ユーザーマニュアル目次](README.md) | [README.md](../../README.md)

Lucivo は外部サーバーへ文書を送らず、ブラウザ内だけで多様な図表・ダイアグラムを描画します。本書では、用途・規格カテゴリ別のサポート状況と、各記法（Mermaid / PlantUML / Structurizr DSL / `git-graph` / 数式プロット）で「何を・どこまで」サポートしているかを整理します。

---

## 1. 分野・規格別の対応状況マトリクス

凡例：**◎ 直接描画**（Lucivo 独自最適化・手動調整等あり） / **○ 直接描画**（標準描画） / **△ 変換支援・代替表現** / **— 未対応**

### 1.1 UML（Unified Modeling Language）

| 図表の種類 | Mermaid | PlantUML | Structurizr DSL | 推奨記法・備考 |
| :--- | :---: | :---: | :---: | :--- |
| クラス図（Class Diagram） | ◎ | — | — | Mermaid `classDiagram`（結線形状切替・手動レイアウト調整対応）。PlantUML クラス詳細図はコード表示 |
| シーケンス図（Sequence Diagram） | ◎ | △ | — | Mermaid `sequenceDiagram` を推奨。PlantUML シーケンス図は未対応文法がなければボタン 1 つで Mermaid へ変換して表示 |
| 状態遷移図（State Machine Diagram） | ◎ | — | — | Mermaid `stateDiagram` / `stateDiagram-v2`（結線形状切替・手動レイアウト調整対応） |
| ユースケース図（Use Case Diagram） | — | ◎ | — | PlantUML `plantuml` / `puml` でブラウザ単体直接描画（Mermaid には標準ユースケース図なし） |
| パッケージ図（Package Diagram） | — | ◎ | — | PlantUML `plantuml` / `puml` でブラウザ単体直接描画（多段ネスト・手動レイアウト調整対応） |
| アクティビティ図（Activity Diagram） | △ | — | — | Mermaid `flowchart` による代替表現を推奨。PlantUML アクティビティ図はコード表示 |
| コンポーネント図（Component Diagram） | △ | △ | ◎ | ソフトウェア構成は Structurizr DSL（Component ビュー・Web 版）、または PlantUML パッケージ図内 `component`・Mermaid `flowchart` で表現 |
| 配置図（Deployment Diagram） | — | — | ◎ | Structurizr DSL の `deployment` ビュー（Web 版）で表現 |
| オブジェクト図・タイミング図・コミュニケーション図 | — | — | — | 専用記法は未対応（Mermaid `flowchart` / `sequenceDiagram` 等で代替） |

### 1.2 SysML / SysML-Lite（システムズエンジニアリング）

Lucivo は SysML / SysML-Lite の専用記法パーサーは持ちませんが、主要な図の多くを Mermaid・PlantUML・Structurizr DSL の対応図種で表現できます。

| 図表の種類 | 対応状況 | 推奨記法・Lucivo での表現方法 |
| :--- | :---: | :--- |
| 要求図（Requirement Diagram） | ○ | Mermaid `requirementDiagram` で直接描画 |
| ユースケース図（Use Case Diagram） | ◎ | PlantUML ユースケース図で直接描画 |
| パッケージ図（Package Diagram） | ◎ | PlantUML パッケージ図で直接描画（手動レイアウト調整対応） |
| シーケンス図（Sequence Diagram） | ◎ | Mermaid `sequenceDiagram` で直接描画（PlantUML は Mermaid 変換支援あり） |
| ステートマシン図（State Machine Diagram） | ◎ | Mermaid `stateDiagram-v2` で直接描画（結線形状切替・手動レイアウト調整対応） |
| ブロック定義図 / 内部ブロック図（BDD / IBD） | △ | 専用記法は未対応。Mermaid `block-beta`・`classDiagram`・`architecture-beta`、または Structurizr DSL（Web 版）で代替 |
| アクティビティ図（Activity Diagram） | △ | 専用記法は未対応。Mermaid `flowchart` で代替 |
| パラメトリック図（Parametric Diagram） | — | 専用記法は未対応（数式は KaTeX TeX 数式・数式プロットで補完可能） |

### 1.3 C4 モデル（ソフトウェアアーキテクチャ）

| 図表の種類 | Structurizr DSL（Web 版） | Mermaid | 推奨記法・備考 |
| :--- | :---: | :---: | :--- |
| System Landscape 図 | ◎ | ○ | Structurizr DSL（多ビュー切替・ドリルダウン・手動配置対応）。Mermaid `C4Context` 系も描画可 |
| System Context 図 | ◎ | ○ | Structurizr DSL `systemContext`（推奨） / Mermaid `C4Context` |
| Container 図 | ◎ | ○ | Structurizr DSL `container`（推奨） / Mermaid `C4Container` |
| Component 図 | ◎ | ○ | Structurizr DSL `component`（推奨） / Mermaid `C4Component` |
| Dynamic 図（実行フロー） | ◎ | ○ | Structurizr DSL `dynamic`（ステップ順・並列ブロック対応） / Mermaid `C4Dynamic` |
| Deployment 図（インフラ配置） | ◎ | ○ | Structurizr DSL `deployment` / Mermaid `C4Deployment` |
| Filtered 図（差分・観点切替） | ◎ | — | Structurizr DSL `filtered`（タグによる include / exclude 切替） |
| Code 図（クラス詳細） | — | ◎ | C4 の Code 層は Mermaid `classDiagram` を使用（Structurizr DSL は対象外） |

### 1.4 エンジニアリング・データ設計・開発運用

| 図表の種類 | 対応状況 | 記法・特徴 |
| :--- | :---: | :--- |
| フローチャート（処理フロー・業務フロー） | ◎ | Mermaid `flowchart` / `graph`（結線形状切替・手動レイアウト調整対応） |
| ER 図（データモデル） | ◎ | Mermaid `erDiagram`（手動レイアウト調整対応） |
| クラウド / システム構成図 | ○ | Mermaid `architecture-beta`、`block-beta`、Structurizr DSL（Web 版） |
| ネットワークパケット図 | ○ | Mermaid `packet-beta` |
| Git ブランチ・コミット履歴図 | ◎ | Mermaid `gitGraph`（Lucivo 独自 SVG 描画）および `sh git-graph`（コマンド列アニメーション） |
| フォルダ構成ツリー | ◎ | `tree` / `filetree` / `dirtree` または罫線記述を自動ツリー化（詳細は [Markdown ガイド](markdown.md#7-フォルダ構成ツリー)） |
| 数式・陽関数の補足グラフ | ◎ | KaTeX TeX 数式＋Visualモードの自動数式プロット（$y = f(x)$） |

### 1.5 ビジネス・商品企画・UX 設計・プロジェクト管理

| 図表の種類 | 対応状況 | 記法・特徴 |
| :--- | :---: | :--- |
| ガントチャート（工程・スケジュール） | ○ | Mermaid `gantt` |
| タイムライン（年表・マイルストーン） | ○ | Mermaid `timeline` |
| カンバンボード（タスク管理） | ○ | Mermaid `kanban` |
| マインドマップ（アイデア・構成整理） | ○ | Mermaid `mindmap` |
| ユーザージャーニーマップ（UX 設計） | ○ | Mermaid `journey` |
| 4 象限マトリクス（優先度・ポジショニング） | ○ | Mermaid `quadrantChart` |
| 円グラフ（構成比） | ○ | Mermaid `pie` |
| XY チャート（棒・折れ線グラフ） | ○ | Mermaid `xychart-beta` |
| サンキー図（遷移・フロー量） | ○ | Mermaid `sankey-beta` |
| レーダーチャート / ツリーマップ | ○ | Mermaid v12 標準の `radar-beta` / `treemap-beta` |

---

## 2. Mermaid 詳細

Lucivo は **Mermaid v12.4.1** をブラウザ内に同梱し、`securityLevel: 'strict'` で安全に描画します（全提供形態で利用可能）。

### 2.1 対応図種と Lucivo 独自拡張

コードブロック（```` ```mermaid ````）内の全 Mermaid v12.4.1 標準図種を描画できます。さらに、主要図種には Lucivo 独自の最適化・拡張を適用しています。

| 対象図種 | Lucivo 独自機能・最適化 |
| :--- | :--- |
| `flowchart` / `graph` | Visual 16 スタイル装飾、結線形状切替（既定: 直角）、手動レイアウト調整・二層保存、ラベル衝突回避、ラベル内 TeX 数式 |
| `sequenceDiagram` | Visual 専用スタイル装飾、ダーク外観コントラスト保証、ラベル内 TeX 数式 |
| `stateDiagram` / `stateDiagram-v2` | Visual 16 スタイル装飾、結線形状切替（既定: 曲線）、手動レイアウト調整・二層保存、ラベル/ノート衝突回避 |
| `classDiagram` | 結線形状切替（既定: 直角）、手動レイアウト調整・二層保存、エッジラベル衝突回避・複数段折り返し |
| `erDiagram` | 手動レイアウト調整・二層保存、エッジラベル衝突回避・複数段折り返し（結線形状は曲線固定） |
| `gitGraph` | **Lucivo 独自 SVG レンダリング**：固定トラック＋右側可動ポインタ描画、`HEAD` / コミット ID 表示切替トグル |
| `pie` / `quadrantChart` / `gantt` / `journey` / `timeline` / `mindmap` | 専用テーマ変数連動、文字サイズ・凡例・余白補正（Visual モード時の `pie` ドーナツ化等） |
| その他の v12 図種（`requirementDiagram`, `architecture-beta`, `block-beta`, `packet-beta`, `kanban`, `sankey-beta`, `xychart-beta`, `C4*` 等） | Mermaid v12.4.1 標準描画＋Lucivo 配色トークン適用 |

### 2.2 結線（矢印）形状の個別切替

対象は **`flowchart` / `stateDiagram` / `classDiagram` の 3 図種**です。図カード右上のツールバーから図ごとに切り替えられます（セッション中のみ保持、元ファイルは変更しません）。

- **曲線（Smooth）**: `stateDiagram` の既定値
- **直角（Step）**: `flowchart`・`classDiagram` の既定値
- **直線（Straight）**: 直線接続

### 2.3 手動レイアウト調整と二層ハイブリッド保存

対象は **`flowchart` / `stateDiagram` / `classDiagram` / `erDiagram` の 4 図種**です。プレビュー上または Expand モーダル上でノード・クラスター見出しをドラッグ移動し、エッジの経由点も調整できます（Expand モーダルと背面カードは双方向同期）。

配置結果は次の 2 通りの方法で保存・復元できます。

1. **インラインコメント保存**: コードブロック末尾に `%% lucivo-layout: {"v":1,"nodes":{...},"edges":{...}}` を安全に埋め込みます。
2. **外部サイドカー JSON 保存**: フェンス属性 `layout=<パス>` / `id=<図ID>`（省略時は `<ファイル名>.lucivo-layout.json`）で外部ファイルへ保存します（単一図・複数図バンドル両対応）。

---

## 3. PlantUML 詳細

コードフェンス ```` ```plantuml ```` または ```` ```puml ```` を認識します（Web 版・スタンドアロン版・VS Code 拡張版の全形態で利用可能）。外部サーバーへ送信せず、ブラウザ単体で処理します。

### 3.1 直接描画対応（2 図種）

#### ユースケース図（Use Case Diagram）
- **対応構文**: `@startuml` / `@enduml`（省略可）、`title`、`left to right direction` / `top to bottom direction`、コメント（`'`・`/' ... '/`）、`actor` / `:Actor:`、`usecase` / `(Use Case)`、`as` エイリアス、ステレオタイプ `<<...>>`、インライン色 `#...`、コンテナ（`rectangle` / `package` / `boundary` / `node` / `cloud` / `database` のネスト）、関係線（実線/破線、矢印/汎化、方向ヒント、ラベル）、ノート（`note ... of`・浮動ノート）。
- **未対応構文の扱い**: `skinparam`, `!include`, `!theme`, `hide`, `show`, `scale`, `header`, `footer`, `legend` 等は描画を止めず安全にスキップし、警告バッジから行番号と理由を確認できます。
- **制約**: 手動レイアウト調整は非対応です。

#### パッケージ図（Package Diagram）
- **対応構文**: コンテナ（`package` / `namespace` / `folder` / `frame` / `node` / `cloud` / `database` / `rectangle`）の多段ネスト、内包要素（`class` / `interface` / `abstract` / `enum` / `component` / `artifact` / `file` / `entity` / `object` / `card` / `collections` ※メンバ本体定義を持つクラス詳細図は除外）、関係線（依存/関連/継承/実現/集約/コンポジション、方向ヒント、ラベル）、ノート。
- **手動レイアウト調整・二層保存**: 要素およびパッケージ見出しのドラッグ移動（子孫一括移動・親枠の自動追従伸縮）、エッジ経由点編集、配置リセット、Expand モーダル双方向同期に対応。インラインコメント（`@enduml` 直前の `' lucivo-layout: {...}`）または外部サイドカー JSON で保存できます。

### 3.2 Mermaid 変換支援（シーケンス図）

PlantUML で書かれたシーケンス図を検出すると、Mermaid `sequenceDiagram` への変換可否を自動検査します。

- **未対応文法が 0 件の場合**: コードブロック上部に案内バーと **「Mermaid に変換」** ボタンを表示します。クリックすると（閲覧モード時は編集モード切替の確認ダイアログを経て）該当ブロックを ```` ```mermaid ```` の `sequenceDiagram` へ変換し、そのまま図として描画します。
- **未対応文法が 1 件以上の場合**: 変換は実行せず、警告バー（折りたたみ展開で該当行番号 `L<n>` と理由を一覧表示）とコードブロックを表示します。
  - 主な未対応例：`skinparam`, `!include`, `group`, `ref over`, `box`, `create` / `destroy`, `return`, `boundary` / `control` / `entity` / `database` / `collections` / `queue`, 引数付き `autonumber`, 遅延 `...` / 余白 `|||`, 色付き矢印、参加者のステレオタイプ・色指定など。

### 3.3 その他の図種（安全フォールバック）

ユースケース図・パッケージ図・シーケンス図以外の PlantUML ブロック（クラス詳細図、状態図、アクティビティ図等）はエラーにせず、対応範囲の案内ラベル付きシンタックスハイライトコードブロックとして表示します。

---

## 4. Structurizr DSL（C4 モデル）詳細（Web 版）

C4 モデルの考案者 Simon Brown 氏が "Models as code" のために策定した [Structurizr DSL](https://docs.structurizr.com/)（```` ```structurizr ```` / ```` ```structurizr-dsl ````）を、サーバー通信なしで解析・描画します。

- **対応提供形態**: **Web 版のみ**（スタンドアロン版・VS Code 拡張版では案内付きコードブロック表示）。
- **対応ビュー（全 7 ビュー）**:
  1. `systemLandscape`
  2. `systemContext`
  3. `container`
  4. `component`
  5. `deployment`（`deploymentEnvironment` / `deploymentNode` / `infrastructureNode` / `softwareSystemInstance` / `containerInstance` / `deploymentGroup`）
  6. `dynamic`（ステップ順・並列ブロック `{ ... }`・付随ブロック）
  7. `filtered`（`filtered <baseKey> <include|exclude> <tags>`）
- **主な機能**:
  - **多ビュー切替・階層ドリルダウン**: 1 つの Workspace から複数ビューを切替可能。下位ビューを持つ要素をクリックするとズームインでき、パンくずリストで上位へ戻れます。フェンス属性 `view=<key>` で初期表示ビューを指定可能です。
  - **Implied relationships**: 下位要素の関係から上位ビューの関係を自動導出（`!impliedRelationships true|false` で切替可）。
  - **式フィルタ・ディレクティブ**: 要素式・関係式（`&&` / `||`）、`!identifiers`（`flat` / `hierarchical`）、`!const` / `!constant` / `!var`、`!element(s)` / `!relationship(s)`、`!include` / `!docs` / `!adrs`、内蔵 `default` テーマのオフライン適用。
  - **手動配置と `workspace.json`**: 自動レイアウト（ELK）に加え、キャンバス上での要素ドラッグ配置・リセット、フェンス属性 `layout=<workspace.json>` の読み込みおよび `workspace.json` 書き出しに対応。
  - **ステージ発表・印刷連携**: ステージ発表中に `[` / `]` でビュー切替可能。印刷時は Workspace 内の全ビューを一括出力します。
- **未対応構文・外部テーマ**: 外部 URL テーマや未対応構文・ディレクティブは描画を止めず安全にスキップし、警告バッジから一覧確認できます。

---

## 5. Git コマンド列グラフ（`git-graph`）詳細

シェルコードブロック（`sh` / `bash` / `zsh` / `shell` / `console`）の info string に `git-graph` を付与すると（例：```` ```sh git-graph main=master ````）、実際の `git` コマンド列からコミット DAG・可動ブランチポインタ・`HEAD` の遷移を 1 コマンド＝1 ステップでアニメーション再生できます。

- 行頭の `$ ` プロンプトは自動除去されます。
- コマンド列を空行で区切ると、A4 冊子表示・印刷時にフェーズごとの静止画へ自動展開されます（フェーズ先頭の `# コメント` が見出しになります）。
- 再生速度（0.5x / 1x / 1.5x / 2x）切替、`HEAD` / コミット ID / 孤立コミット（`orphan`）の表示切替に対応します（サンプル：[notation-extra-17-git-graph.md](../samples/notation-extra-17-git-graph.md)）。

### 対応コマンド一覧

| コマンド | 対応状況 | グラフ上の挙動・制限 |
| :--- | :--- | :--- |
| `git commit` | 対応 | 現在の `HEAD` 上に新コミットを作成しポインタを前進（`--amend` は未対応で通常コミット扱い） |
| `git branch` | 一部対応 | ブランチ作成、`-d` / `-D` / `--delete` による削除に対応（`-m` / `-M` リネーム・`-f` 強制移動は未対応） |
| `git switch` | 対応 | ブランチ切替、`-c` / `-C` / `--create`、`-d` / `--detach`（detached HEAD）、`HEAD~N` / `HEAD^` に対応 |
| `git checkout` | 対応 | ブランチ／コミット ID 切替（detached HEAD 含む）、`-b` / `-B`、`HEAD~N` / `HEAD^` に対応 |
| `git merge` | 一部対応 | Fast-forward・3-way マージ、`--ff` / `--no-ff` / `--ff-only`（分岐時の拒否表示含む）に対応（`--squash` 等は未対応） |
| `git rebase` | 一部対応 | `git rebase <branch>` でコミットを再適用し元コミットを孤立保持（`-i` / `--interactive`・`--onto` は未対応） |
| `git reset` | 対応 | `HEAD` / `HEAD~N` / `HEAD^` / ブランチ名 / コミット ID へポインタ移動（`--soft` / `--mixed` / `--hard` は同一扱い） |
| `git cherry-pick` | 一部対応 | 先頭 1 件のコミットを現在位置へ複製（`<id>*`）し元コミットから点線接続（複数指定・範囲指定は未対応） |
| `git tag` | 一部対応 | `git tag <name> [commit-id]`、`-a` / `-f` / `-m` に対応（`-d` 削除は未対応） |
| `git init` | 補助対応 | ステップとしてはスキップし、`-b` / `--initial-branch` のみ初期ブランチ名へ反映 |
| `git revert` | 未対応 | 打ち消しコミットの作成は未対応（警告を出してスキップ） |
| `git fetch` / `pull` / `push` | 未対応 | リモート追跡ブランチの同期・更新は未対応（警告を出してスキップ） |
| `git add` / `status` / `log` / `diff` / `show` | 対象外（スキップ） | DAG・ポインタを変えない補助コマンドとして警告なしでスキップ |
| `git restore` / `stash` | 対象外（未対応） | ワーキングツリー／ステージング操作のため表現対象外（警告を出してスキップ） |

---

## 6. 数式の補足グラフ（数式プロット）詳細

**Visualモード**において、本文（SVG 外）に記述された $y = f(x)$ または $f(x) = \dots$ 形式の 1 変数陽関数（および `\begin{cases} ... \end{cases}` の区分的関数）から、補足グラフ（PNG ラスター画像）を自動計算して数式の横に並記します（サンプル：[notation-extra-16-math-plots.md](../samples/notation-extra-16-math-plots.md)）。

- **複数式の重ね描き**: 1 数式ブロック（`aligned` / `align` / `gathered` / `array` 含む）内で **最大 4 式**まで重ね描きできます。
- **定義域の指定**: 末尾に括弧で定義域（例：`(-2\pi \le x \le 2\pi)`、`(x \in [0, 10])`）を添えると描画範囲へ反映されます。未指定時は関数種別に応じて自動決定し、不連続点（`tan` 等）は自動で線を切断します。
- **主な対応関数・定数**: `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh`, `sec`, `csc`, `cot`, `sqrt`, `cbrt`, `abs`, `exp`, `ln`, `log`（底付き `\log_b` 含む）, `floor` / `\lfloor..\rfloor`, `ceil` / `\lceil..\rceil`, `sign`, `relu`, `sigmoid`, `erf`, `sinc`, 2 引数 `max` / `min`、定数 `pi`, `e`。
- **除外対象**: 定積分・総和・極限・行列・微分・テキスト添字を含む数式や、Mermaid 図ラベル内の数式には補足グラフを付けません。

---

## 7. 図カードの共通操作

Mermaid・PlantUML・Structurizr DSL・GitGraph のすべての図カードは、右上の共通ツールバーから操作できます。

| 操作 | 内容 |
| :--- | :--- |
| **4 段階の表示倍率** | `Fit`（縦横枠内収容・既定）/ `1:n`（横幅優先収容）、および `▾` メニューから `n:1`（縦幅優先収容）/ `100%`（等倍）を切替 |
| **拡大モーダル（`Expand`）** | 図を大画面モーダルで表示。倍率切替のほか、Structurizr のビュー切替・ドリルダウンや、手動レイアウト調整の双方向編集に対応 |
| **ドラッグ移動（パン）** | 枠からはみ出してスクロール可能な図を左ドラッグで自由に移動（ステージ発表中は無効） |
| **連続ズーム** | 図の上で `Ctrl` + ホイールを回すと、カーソル位置を中心に **25%〜400%** で連続拡大・縮小（倍率ボタン押下でリセット） |
| **エクスポート** | 現在のスタイル・配色を保ったまま `SVG`（ベクター）または高解像度 `PNG` をダウンロード |
