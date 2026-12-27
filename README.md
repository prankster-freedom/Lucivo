---
title: Lucivo Markdown Presenter — Exhibition-Grade Markdown Viewer —
description: Markdown 文書・Mermaid / PlantUML ダイアグラム・Structurizr DSL による C4 モデル図を、軽快な仕様書表示と展示品質のインフォグラフィック表示で見せる、ブラウザ単体で動く Markdown ビューアー。
tags: ["Lucivo", "Markdown", "Mermaid", "PlantUML", "Structurizr DSL", "C4モデル"]
---

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/assets/logos/dark/logo_full.svg">
    <img src="public/assets/logos/light/logo_full.svg" alt="Lucivo" width="360">
  </picture>
</p>

# Lucivo Markdown Presenter — Exhibition-Grade Markdown Viewer —

- **Version**: `1.15.0`
- **Language**: 日本語 | [English](README.en.md)
- **User Manual**: [ユーザーマニュアル目次](public/manual/README.md)

Lucivo（ルシーヴォ）は、Markdown 文書・Mermaid・PlantUML・Structurizr DSL（C4 モデル）をブラウザ単体で表示・発表・印刷できる Markdown ビューアーです。ローカルや Web 上の Markdown を開くだけで、「読むための軽快な仕様書」と「見せるための展示・講演品質」の 2 つのモードをワンクリックで切り替えられます。

<p align="center">
  <a href="https://prankster-freedom.github.io/Lucivo/ja/"><strong>Web 版を開く</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/prankster-freedom/Lucivo/releases/latest"><strong>ダウンロード版（ZIP）</strong></a>
  &nbsp;·&nbsp;
  <a href="https://marketplace.visualstudio.com/items?itemName=miyabitones.lucivo"><strong>VS Code 拡張版</strong></a>
  &nbsp;·&nbsp;
  <a href="https://prankster-freedom.github.io/Lucivo/preview/"><strong>プレビュー版</strong></a>
  &nbsp;·&nbsp;
  <a href="public/manual/README.md"><strong>ユーザーマニュアル</strong></a>
</p>

<p align="center">
  <img src="doc/images/readme/visual-cover.png" alt="Visualモードの表紙（パステル図形）" width="49%">
  <img src="doc/images/readme/visual-cards.png" alt="要点カードと KPI カード（5色サークル）" width="49%">
</p>

| モード | こんなときに | 特長 |
| :--- | :--- | :--- |
| **高速モード** | 仕様書・設計書を読む・書く | 装飾を排した仕様書スタイル。起動から閲覧・編集まで待たされない軽快さを最優先 |
| **Visualモード** | 講演・展示会・配布資料で見せる | 16 種のデザインスタイル・38 トーン・5 種の誌面で、文書と図をそのまま展示・講演品質に組版 |

## 特長

- **読む軽快さと見せる品質を 1 本で両立**: 日常の仕様確認に使う「高速モード」と、そのまま人に見せられる「Visualモード」を同じ文書から瞬時に切り替えられます。
- **多彩な図表をサーバー通信なしで描画**: Mermaid 全図種、PlantUML（ユースケース図・パッケージ図の直接描画＋シーケンス図の Mermaid 変換支援）、Structurizr DSL（C4 モデル 7 ビュー、Web 版・VS Code 拡張版）、Git コマンド列アニメーション（`git-graph`）に対応します。
- **スライド作り直し不要の発表・配布**: 独自記法なしで、標準 Markdown のまま 1 章 1 シーンの全画面「ステージ発表」（自動進行・俯瞰・光ポインター・円形拡大鏡・幕間）や、A4 冊子・スライドのクリーンな印刷 / PDF 出力が行えます。
- **3 つの提供形態**: 最新機能を網羅した Web 版、完全オフラインで安全に使えるスタンドアロン版（ZIP）、エディタと連動する VS Code 拡張版を用意しています。

## はじめかた

| 提供形態 | こんなときに | リンク |
| :--- | :--- | :--- |
| 正式リリース版（Web 版） | インストール不要ですぐ使う | [prankster-freedom.github.io/Lucivo/ja](https://prankster-freedom.github.io/Lucivo/ja/) |
| 正式リリース版（ダウンロード版 ZIP） | 完全オフラインで安全に使う | [GitHub Releases の最新版](https://github.com/prankster-freedom/Lucivo/releases/latest) |
| 正式リリース版（VS Code 拡張版） | VS Code 上で編集しながら使う | [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=miyabitones.lucivo) |
| プレビュー版（Lucivo Canary） | リリース前の変更を先に試す | [prankster-freedom.github.io/Lucivo/preview](https://prankster-freedom.github.io/Lucivo/preview/) |

1. **文書を開く**: Markdown ファイル（`.md` / `.markdown` / `.txt`）、フォルダ、または公開 URL（GitHub `blob` / `tree` 含む）をウィンドウへドラッグ&ドロップするか、「開く」メニューから選択します（Web 版では `.pdf` からの変換にも対応）。
2. **モード・スタイルを選ぶ**: ヘッダー中央で「高速モード」と「Visualモード」を切り替え、Visualモードではスタイル・トーン・誌面用途を選択します。
3. **発表・印刷する**: 「発表」ボタン（または `P` キー）で全画面プレゼンテーション、「保存」メニューから Markdown 保存や印刷 / PDF 出力を行えます。

> [!TIP]
> 正式サポートブラウザは Google Chrome、Microsoft Edge、Safari です。提供形態ごとの詳細な機能差や既知の制約は [操作・設定・ショートカット・提供形態ガイド](public/manual/operations.md#6-提供形態別の機能差) をご覧ください。

## 主な機能

詳細な仕様・対応記法・操作手順は [ユーザーマニュアル](public/manual/README.md) にまとめています。

### 対応図表・ダイアグラム

外部サーバーを使わず、ブラウザ単体で以下の図表を描画します（分野別の詳細対応表・記法別仕様は [図表・ダイアグラム完全ガイド](public/manual/diagrams.md) を参照）。

| カテゴリ・記法 | サポートしている主な図表 | 主な特徴・備考 |
| :--- | :--- | :--- |
| **Mermaid**（v12.4.1） | フローチャート、シーケンス図、状態遷移図、クラス図、ER 図、要求図、ガントチャート、タイムライン、カンバン、マインドマップ、ユーザージャーニー、4 象限、円グラフ、XY チャート、サンキー図、アーキテクチャ図、ブロック図、パケット図、C4 図、独自 `gitGraph` 等 | 全提供形態対応。一部図種は結線形状切替・ドラッグ手動配置（二層保存）に対応 |
| **PlantUML** | ユースケース図、パッケージ図（直接描画）、シーケンス図（Mermaid 変換支援） | 全提供形態対応。パッケージ図は手動配置対応。その他図種は案内付きコード表示 |
| **Structurizr DSL** | C4 モデル全 7 ビュー（System Landscape / System Context / Container / Component / Deployment / Dynamic / Filtered） | **Web 版・VS Code 拡張版**。多ビュー切替・階層ドリルダウン・式フィルタ・手動配置・全ビュー印刷対応 |
| **Git コマンド列**（`git-graph`） | シェルコードブロックの `git` コマンド列からのコミット DAG 遷移 | 1 コマンド＝1 ステップのアニメーション再生・印刷時のフェーズ別静止画展開 |
| **数式・補足グラフ** | KaTeX TeX 数式（本文・図ラベル内）および陽関数 $y = f(x)$ の補足グラフ | Visualモードで複数式・区分関数・定義域指定の補足グラフを自動併記 |
| **フォルダ構成ツリー** | `tree` / `filetree` / `dirtree` または罫線記述のディレクトリ構成 | アイコン付きツリーへ自動変換・行末注釈の右列揃え |

- すべての図カードで、4 段階倍率（`Fit` / `1:n` / `n:1` / `100%`）、拡大モーダル（`Expand`）、ドラッグ移動、`Ctrl` + ホイールズーム（25%〜400%）、高解像度 `PNG` / `SVG` 出力を行えます。

### Markdown・数式・拡張記法

- CommonMark / GFM（見出し・表・タスクリスト・シンタックスハイライト）、YAML フロントマター、TeX 数式（KaTeX）、GitHub コールアウト（5 種）、GFM 脚注、絵文字ショートコード、読み込み時自動整形に対応します。
- 詳細：[Markdown・数式・拡張記法ガイド](public/manual/markdown.md)

### Visualモード・ステージ発表・印刷

- **Visualモード**: 16 デザインスタイル・38 トーン・5 誌面（スライド 16:10 / 縦スクロール / A4 縦 1 段・2 段 / A4 横 2 段）と、表紙・目次・要点カード・KPI・ロードマップ・比較カード・手順・用語集・ステートメントへの自動昇格を備えます。
- **発表・展示**: 1 章 1 シーンの「ステージ発表」（シーケンシャル表示・自動進行・俯瞰・光ポインター・円形拡大鏡・幕間）と、Web 版限定の 3D 展示「ミュージアム・ウォーク」を提供します。
- **印刷 / PDF 出力**: UI を除外し、選択中の誌面用途と 1 対 1 で一致する A4 縦 / 横の配布資料を出力できます。
- 詳細：[Visualモード・ステージ発表・印刷ガイド](public/manual/visual-and-stage.md)

### 閲覧・編集・PDF 変換・共有

- **閲覧・編集**: `Split` / `Canvas` / `Code` 切替、読み取り専用ロック、軽量構文強調・色ピッカー、フォルダ横断全文検索、外部更新の自動反映（Chromium 系）。
- **PDF to Markdown 変換（Web 版 / VS Code 拡張版）**: 確実なテキスト抽出と低信頼・図表領域の安全な画像切り出し（既定 JPEG XL / WebP 選択可、ページ範囲・`/PageLabels` 基準指定、OCR メタデータ出力）。
- **URL 共有・ショートカット**: `?url=` や表示状態パラメータによる共有、通常閲覧・発表時のキーボードショートカットに対応します。
- 詳細：[操作・設定・ショートカット・提供形態ガイド](public/manual/operations.md)

## サンプル

Web 版は GitHub 上のサンプルを直接読み込み、ダウンロード版（ZIP）は同じサンプルを同梱しています。

<p align="center">
  <img src="doc/images/readme/thumb-visual.ja.png" alt="Visualモードサンプル（Light）" width="24%">
  <img src="doc/images/readme/thumb-notation.ja.png" alt="記法サンプル（Split 表示・Light・数式）" width="24%">
  <img src="doc/images/readme/thumb-structurizr.ja.png" alt="C4 モデル図サンプル — Structurizr DSL（Visualモード・Light）" width="24%">
  <img src="doc/images/readme/thumb-color-museum.ja.png" alt="配色ミュージアム（ミュージアム・ウォーク・Dark）" width="24%">
</p>

| サンプル | 内容 |
| :--- | :--- |
| [visual-sample.md](public/samples/visual-sample.md) | Visualモードの表紙・各種誌面雛形・表・光の演出・ステージ発表 |
| [notation_sample.md](public/samples/notation_sample.md) | Markdown と Mermaid の記法一覧（主要図種・数式・コールアウト・脚注・絵文字など） |
| [plantuml-usecase-sample.md](public/samples/plantuml-usecase-sample.md) / [plantuml-package-sample.md](public/samples/plantuml-package-sample.md) | PlantUML ユースケース図・パッケージ図（手動レイアウト対応） |
| [sample-Structurizr.md](public/samples/sample-Structurizr.md) | Structurizr DSL による C4 モデル図（多ビュー切替・階層ドリルダウン。Web 版のみ描画） |
| [color-museum-sample.md](public/samples/color-museum-sample.md) | 配色ミュージアム（Dark ミュージアム・ウォーク向け展示サンプル） |

## 安全性とプライバシー

- **ブラウザ / ローカル完結処理**: 読み込んだ Markdown や変換対象の PDF は外部サーバーへ送信されません。生成 HTML は DOMPurify でサニタイズし、Mermaid は `securityLevel: strict` で安全に描画します。
- **利用状況の計測（Web 版のみ）**: Web 版では UI 機能の利用傾向を把握するため Google Analytics（Google Tag Manager 経由）を利用しています。送信されるのは機能識別子と配布種別のみで、ファイル名・文書内容・URL などは送信しません。Web 版の「その他（アプリ設定）」からいつでもオフにできます。スタンドアロン版（ZIP）および VS Code 拡張版には計測コードを含みません。
- 詳細・既知の制約：[操作・設定・ショートカット・提供形態ガイド](public/manual/operations.md#7-安全性プライバシーと既知の制約)

## 開発者向け情報

### ドキュメント体系

新機能の追加や仕様確認は、[プロダクトコンセプト](doc/1.SRS.md#11-プロダクトコンセプト)（高速モードは軽快さ、Visualモードは展示・講演品質を優先）に基づいて行います。

| 知りたいこと | ドキュメント |
| :--- | :--- |
| ユーザーマニュアル（利用者向け詳細） | [public/manual/README.md](public/manual/README.md) |
| プロダクトコンセプト・要求仕様（FR / NFR） | [doc/1.SRS.md](doc/1.SRS.md) |
| 全体アーキテクチャ・主要な設計判断 | [doc/2.ARCHITECTURE.md](doc/2.ARCHITECTURE.md) |
| 機能詳細設計ノート（Design Notes・改修時の注意を含む） | [doc/3.sw_design_notes/](doc/3.sw_design_notes/README.md) |
| テスト仕様・検証手順（TC） | [doc/4.test_spec/](doc/4.test_spec/README.md) |
| 変更要求の管理（CR） | [doc/6.change_request/](doc/6.change_request/README.md) |
| Visualモードのデザイン仕様・素材ストック | [doc/0.DTP/](doc/0.DTP/README.md) |

## ライセンス

[MIT License](LICENSE)。同梱ライブラリおよびフォントのライセンスは [public/THIRD_PARTY_LICENSES.txt](public/THIRD_PARTY_LICENSES.txt) をご参照ください。

## リリースノート

直近の 2 版を載せています。過去のすべての版は [release-notes.md](release-notes.md) をご覧ください。

### 1.15.0（2026-12-28）

- feat(vscode): VS Code 拡張版でもスタイル別の見出し書体（丸ゴシック・明朝・IBM Plex Sans JP）と Structurizr DSL による C4 モデル図の描画・ビュー切替を利用できるようにしました
- fix(ui): Web 版およびスタンドアロン版の設定画面に VS Code 拡張専用のデザインスタイルキャッシュ設定が表示されていた不具合を修正しました
- fix(vscode): VS Code のテキストエディタとプレビューの表示位置連動で、文書を開いた直後などにスクロール追従が効かないことがある不具合を修正しました

### 1.14.0（2026-12-27）

- feat(vscode): VS Code のテキストエディタと Lucivo プレビューの表示位置を双方向に連動できるようにしました（スクロール追従およびプレビューからの該当行ジャンプに対応）
- feat(vscode): VS Code 拡張版を単一の拡張 ID に統合し、ストア上で正式版とプレリリース版を切り替えられるようにしました
- fix(pdf2md): PDF to Markdown 変換で、技術マニュアル等における過剰なページ画像化や文字化け誤判定を抑え、目次の階層化・番号付きリストの開始番号維持・見出し階層補正・反復ヘッダー／フッターの除去に対応しました
- fix(visual): ページ区切り表示で表示倍率によって改ページ位置がずれる不具合、見出し先頭に番号のない見出しへの自動番号付与、および VS Code 拡張版の初回表示時に「ミニマリズム」スタイルが正しく読み込まれない不具合を修正しました
- fix(core): URL 内のショートコードでオートリンクが分断される不具合や、各種図表・表示計算における境界条件での不具合を修正しました
- doc(manual): `README` を全体概要として簡潔に整理し、詳細な操作手順・記法リファレンスをユーザーマニュアルへ分離・体系化しました
