---
title: Lucivo 開発者向けドキュメント 総合ナビゲーション
description: Lucivo の開発者向けドキュメント体系の基本思想、想定読者（人間・AI エージェント）別の最小コストアクセス手順、役割別 sparse-checkout プロファイル、9 ドメイン横断索引、および ID 体系を定義する。
tags: ["Lucivo", "ドキュメント", "ナビゲーション", "トレーサビリティ", "sparse-checkout"]
---

# Lucivo 開発者向けドキュメント 総合ナビゲーション

本ドキュメントは、Lucivo の開発・設計・デザイン・テスト・運用に関わる**人間と AI エージェントのすべての読者**が、全文検索に頼らず**必要最小限の労力（時間・トークン費用）で必要十分な情報へ到達する**ための総合入口である。

---

## 1. ドキュメント体系の基本思想

本リポジトリのドキュメントは、以下の 5 つの基本思想に基づいて構成・運用する。これらはプロジェクトの成長に合わせて継続的に見直す（`/pi`）。

1. **人間と AI エージェント双方のアクセスコスト最小化（時間・トークン費用の最適化）**:
   - 新規 Issue 対応のたびにリポジトリ全体を全文検索する状態を排除し、「総合入口（本書）→ 全体索引 → 担当ドメインの個別文書」の最大 2〜3 ホップで必要十分な仕様・設計・テストへ到達できるようにする。
2. **役割別スパースチェックアウト（`git sparse-checkout --cone`）を前提としたディレクトリ分離**:
   - 現役の仕様書・設計書と、通常の実装・レビューでは参照しない巨大なアーカイブ／素材庫（`doc/0.DTP/assets/` の 300+ ファイル、`doc/0.DTP/roughs/`、`doc/6.change_request/`、`doc/images/`）をフォルダ単位で明確に分離し、役割ごとに必要なフォルダだけをチェックアウト・読み込みできるようにする。
3. **Balanced Coupling に基づく 9 ドメイン 1 対 1 トレーサビリティと誤解のない識別子**:
   - サブドメイン分類（Core / Supporting / Generic）と変更理由（Volatility）の一致によってシステムを 9 ドメインに分割し、`DTP` ↔ `FR` ↔ `ARC` ↔ `DD` ↔ `TC` ↔ `tests/` の境界を全工程で 1 対 1 に揃える。
   - 識別子（`<DOMAIN>`）は短すぎたり一般的すぎたりする略号を避け、初見でも意味が一発で通る明確な名称（`WORKSPACE`, `FILEIO`, `MARKDOWN`, `MERMAID`, `STRUCTURIZR`, `VISUAL`, `STAGE`, `PRESENTMODE`, `I18N`）を用いる。
4. **ドッグフーディング（Lucivo 自身のサンプル品質化）**:
   - 上流 SRS（[1.SRS.md](1.SRS.md)）やアーキテクチャ設計書（[2.ARCHITECTURE.md](2.ARCHITECTURE.md) の公式 Structurizr DSL による C4 モデル）は、そのまま Lucivo（Visualモード・ステージ発表・C4 多ビュー切替）で開いて見本として提示できる品質を目指す。
5. **継続的見直しと機械検証**:
   - 人手による維持だけに頼らず、ID 重複・リンク切れ・層間のトレーサビリティ乖離は `tools/` および `npm run lint` による自動検査で継続的に担保する。

---

## 2. 想定読者（人間 ＋ AI エージェント）別の最小アクセス案内

| #   | 読者ロール（人間 / AI エージェント）                      | 主な目的・タスク | 最小限の閲覧範囲 | 見なくてよい範囲（除外対象） |
| :-: | :-------------------------------------------------------- | :--------------- | :--------------- | :--------------------------- |
| 1   | **新規コントリビューター / 全体把握**（人間 / 調査系 AI） | 全体像・コンセプト・アーキテクチャ・格納先の把握 | `README.md`, `doc/README.md`, [1.SRS.md](1.SRS.md), [2.ARCHITECTURE.md](2.ARCHITECTURE.md) | 個別詳細設計、DTP 素材/ラフストック、テスト詳細、CR 履歴 |
| 2   | **プロダクト企画・要件定義**（人間 / `swe1`・`cr` AI）    | コンセプト整合確認、要求定義（`FR-*` / `NFR-*`）、影響範囲特定 | [1.SRS.md](1.SRS.md), `doc/1.SRS/features/`, [product-name-concept.md](0.DTP/product-name-concept.md) | 詳細設計、テストコード、DTP 素材/ラフストック |
| 3   | **アーキテクト・モジュラリティレビュー**（人間 / `swe2`・`design`・`review`・`document` AI） | C4 モデル（C1〜C3）、モジュール境界・結合度評価、`ARC-*` 定義 | [1.SRS.md](1.SRS.md), [2.ARCHITECTURE.md](2.ARCHITECTURE.md), `src/ts/` | DTP 素材/ラフ、個別テスト手順、CR 履歴 |
| 4   | **DTP デザイナー・デザイン校正**（人間 / `dtp`・`design-craft`・`color-image` AI） | ビジュアル仕様（`DTP-*`）、ラフ（`RGH-*`）、素材（`AST-*`）、ゲラ校正 | **仕様確認のみ**: `doc/0.DTP/README.md`, `doc/0.DTP/features/`<br>**制作時**: `doc/0.DTP/roughs/`, `doc/0.DTP/assets/` | `doc/3.sw_design_notes/`, `doc/4.test_spec/`, `tests/` |
| 5   | **機能実装エンジニア**（人間 / `swe3`・`structurizr` AI） | 担当ドメインの仕様・詳細設計（`DD-*`）・統合契約の確認と実装 | `doc/1.SRS/features/<domain>.md`, `doc/3.sw_design_notes/features/<domain>.md`, [2.ARCHITECTURE.md](2.ARCHITECTURE.md), `src/`（Visual/Stage のみ `doc/0.DTP/features/`） | 他ドメインの詳細文書、DTP 素材/ラフストック、CR 履歴 |
| 6   | **QA・テストエンジニア**（人間 / `test` AI）              | テスト仕様（`TC-*`）の保守、E2E / 単体テスト実装・実行 | `doc/4.test_spec/`, `tests/`, 対象ドメインの `doc/1.SRS/features/` | DTP 素材/ラフストック、CR 履歴 |
| 7   | **運用・CI・リリース・プロセス改善**（人間 / `doc`・`release`・`pi`・`branch-strategy` AI） | 版管理・リリース・CI/lint・ドキュメント整合・スキル改善 | `AGENTS.md`, `AGENTS.repo.md`, `.claude/`, `doc/README.md`, `tools/`, `.github/` | DTP 素材/ラフストック、個別詳細設計本文 |

---

## 3. 役割別 `git sparse-checkout` プロファイル

`git sparse-checkout set --cone` を用いると、指定フォルダ配下と親フォルダ直下（`doc/README.md`, `doc/1.SRS.md`, `doc/2.ARCHITECTURE.md` 等）のみをチェックアウトできる。`doc/0.DTP/assets/`（300+ ファイル）や `doc/0.DTP/roughs/` を除外するだけで、通常作業で見えるドキュメント量を大幅に削減できる。

```bash
# 例: 要件定義（swe1 / cr）
git sparse-checkout set --cone doc/1.SRS

# 例: アーキテクチャ設計・モジュラリティレビュー（swe2 / design / review）
git sparse-checkout set --cone doc/1.SRS src/ts

# 例: 一般機能の実装（swe3）
git sparse-checkout set --cone doc/1.SRS doc/3.sw_design_notes src

# 例: Visual / Stage 機能の実装（現役 DTP 仕様のみ含め、assets/roughs は除外）
git sparse-checkout set --cone doc/0.DTP/features doc/1.SRS doc/3.sw_design_notes src

# 例: DTP ラフ・素材・カラートーン制作（dtp）
git sparse-checkout set --cone doc/0.DTP public/assets

# 例: QA・テスト（test）
git sparse-checkout set --cone doc/1.SRS doc/4.test_spec tests

# フルチェックアウトに戻す
git sparse-checkout disable
```

---

## 4. ディレクトリ構成と 9 ドメイン横断索引

### 4.1 `doc/` ディレクトリ構成

| パス                           | 役割                                                     | 通常開発での参照要否       |
| :----------------------------- | :------------------------------------------------------- | :------------------------- |
| [doc/README.md](README.md)     | 開発者・AI 向け総合ナビゲーション（本書）                | 常時（入口）               |
| [doc/1.SRS.md](1.SRS.md)       | 全体要求仕様書（コンセプト・訴求・図表・全 FR/NFR 索引・移行表） | 常時               |
| [doc/2.ARCHITECTURE.md](2.ARCHITECTURE.md) | アーキテクチャ設計書（C4 モデル・結合度評価・`ARC-*`） | 常時             |
| `doc/0.DTP/` 直下・`features/` | 現役のデザイン仕様（`DTP-*`）・製品名称コンセプト        | Visual / Stage / UI 変更時 |
| `doc/0.DTP/roughs/`・`assets/` | ラフ案台帳・素材庫・カラートーン 203 種（アーカイブ／制作資産） | DTP 制作・トーン編集時のみ |
| `doc/1.SRS/features/`          | 9 ドメイン別の個別機能要求仕様書（`FR-<DOMAIN>-<nnn>`）  | 担当ドメインのみ           |
| `doc/3.sw_design_notes/`       | 詳細設計ノート（`DD-*`・統合契約・変更軸）               | 担当ドメインのみ           |
| `doc/4.test_spec/`             | テスト仕様書（`TC-*`）                                   | テスト作成・確認時         |
| `doc/6.change_request/`        | 過去の CR 票アーカイブ（新規 CR は GitHub Issue で管理） | 履歴調査時のみ             |
| `doc/images/`                  | README 用スクリーンショット等の画像                      | README 更新時のみ          |

### 4.2 9 ドメイン横断マトリクス

| ドメイン識別子 | サブドメイン（揮発性） | DTP デザイン仕様                                  | 要求仕様書 (SRS)                                | 詳細設計書 (Design Notes)                                     | テスト仕様書                                     | 主なソース (`src/ts/`)                                                                           |
| :------------- | :--------------------- | :------------------------------------------------ | :---------------------------------------------- | :------------------------------------------------------------ | :----------------------------------------------- | :------------------------------------------------------------------------------------------------- |
| `WORKSPACE`    | Supporting（中）       | [0.DTP/README.md](0.DTP/README.md)                | [workspace.md](1.SRS/features/workspace.md)     | [workspace.md](3.sw_design_notes/features/workspace.md)       | [workspace.md](4.test_spec/workspace.md)         | `ui/state.ts`, `view-controls.ts`, `editor-follow.ts`, `keymap.ts`, `update-check.ts`, `analytics.ts` |
| `FILEIO`       | Supporting（中）       | [0.DTP/README.md](0.DTP/README.md)                | [file-io.md](1.SRS/features/file-io.md)         | [file-io.md](3.sw_design_notes/features/file-io.md)           | [file-io.md](4.test_spec/file-io.md)             | `ui/file-menu.ts`, `file-watch.ts`, `folder-*.ts`, `url-loader.ts`, `formatter/*`                  |
| `MARKDOWN`     | Generic（低）          | [0.DTP/README.md](0.DTP/README.md)                | [markdown.md](1.SRS/features/markdown.md)       | [markdown.md](3.sw_design_notes/features/markdown.md)         | [markdown.md](4.test_spec/markdown.md)           | `markdown/*`, `emoji/*`                                                                            |
| `MERMAID`      | Core（高）             | [0.DTP/README.md](0.DTP/README.md)                | [mermaid.md](1.SRS/features/mermaid.md)         | [mermaid.md](3.sw_design_notes/features/mermaid.md)           | [mermaid.md](4.test_spec/mermaid.md)             | `diagram/mermaid-config.ts`, `scale-mode.ts`, `pan-zoom.ts`, `svg-*.ts`                            |
| `STRUCTURIZR`  | Core（高）             | —                                                 | [structurizr.md](1.SRS/features/structurizr.md) | [structurizr.md](3.sw_design_notes/features/structurizr.md)   | [structurizr.md](4.test_spec/structurizr.md)     | `diagram/structurizr/*`                                                                            |
| `PLANTUML`     | Core（中）             | —                                                 | [plantuml.md](1.SRS/features/plantuml.md)       | [plantuml.md](3.sw_design_notes/features/plantuml.md)         | [plantuml.md](4.test_spec/plantuml.md)           | `diagram/plantuml/*`                                                                               |
| `PDF2MD`       | Supporting（中）       | [0.DTP/README.md](0.DTP/README.md)                | [pdf2md.md](1.SRS/features/pdf2md.md)           | [pdf2md.md](3.sw_design_notes/features/pdf2md.md)             | [pdf2md.md](4.test_spec/pdf2md.md)               | `pdf2md/*`, `vscode-extension/src/pdf2md-*`                                                        |
| `VISUAL`       | Core（高）             | [visual.md](0.DTP/features/visual.md)             | [visual.md](1.SRS/features/visual.md)           | [visual.md](3.sw_design_notes/features/visual.md)             | [visual.md](4.test_spec/visual.md)               | `ui/visual-stage.ts`, `page-fit.ts`, `style-fonts.ts`, `math/plot*.ts`                             |
| `STAGE`        | Core（高）             | [stage.md](0.DTP/features/stage.md)               | [stage.md](1.SRS/features/stage.md)             | [stage.md](3.sw_design_notes/features/stage.md)               | [stage.md](4.test_spec/stage.md)                 | `stage/*`                                                                                          |
| `PRESENTMODE`  | Core / プラグイン（高） | [modes/README.md](0.DTP/features/modes/README.md) | [modes/README.md](1.SRS/features/modes/README.md) | [modes/README.md](3.sw_design_notes/features/modes/README.md) | [modes/README.md](4.test_spec/modes/README.md)   | `modes/modes.json`, `modes/*`, `ui/present-modes.ts`                                               |
| `I18N`         | Generic（低）          | [0.DTP/README.md](0.DTP/README.md)                | [i18n.md](1.SRS/features/i18n.md)               | [i18n.md](3.sw_design_notes/features/i18n.md)                 | [i18n.md](4.test_spec/i18n.md)                   | `i18n/*`                                                                                           |

---

## 5. ID 体系一覧

| 種別         | 形式                      | 例                          | 定義する文書                               |
| :----------- | :------------------------ | :-------------------------- | :----------------------------------------- |
| デザイン仕様 | `DTP-<nnn>` / `DTP-<FEAT>-<nnn>` | `DTP-001`, `DTP-VTPL-030` | `doc/0.DTP/`                          |
| ラフ案・素材 | `RGH-<nnn>` / `AST-<nnn>` | `RGH-006`, `AST-010`        | `doc/0.DTP/roughs/`, `assets/`             |
| 機能要求     | `FR-<DOMAIN>-<nnn>`       | `FR-STRUCTURIZR-001`        | [doc/1.SRS.md](1.SRS.md), `doc/1.SRS/features/` |
| 非機能要求   | `NFR-<nnn>`               | `NFR-006`                   | [doc/1.SRS.md](1.SRS.md)                   |
| アーキテクチャ設計 | `ARC-<DOMAIN>-<nnn>`（横断: `DELIVERY` / `PERFORMANCE`） | `ARC-STRUCTURIZR-001`, `ARC-DELIVERY-001` | [doc/2.ARCHITECTURE.md](2.ARCHITECTURE.md) |
| 詳細設計     | `DD-<DOMAIN>-<nnn>`（横断: `DELIVERY`） | `DD-WORKSPACE-010`（旧 ID は [dd-id-migration.md](3.sw_design_notes/dd-id-migration.md)） | `doc/3.sw_design_notes/features/`          |
| テストケース | `TC-<DOMAIN>-<nnn>`（横断: `DELIVERY` / `PERFORMANCE`） | `TC-STRUCTURIZR-010`（旧 ID は [tc-id-migration.md](4.test_spec/tc-id-migration.md)） | `doc/4.test_spec/`・`tests/`               |
| 変更要求     | GitHub Issue `#<番号>`    | `#486`                      | GitHub Issues（過去分は `doc/6.change_request/`） |
