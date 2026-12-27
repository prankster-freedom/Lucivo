---
name: test
description: ソフトウェア開発工程 4（テスト）。テストレベル戦略・レベル別影響分析に基づくテスト仕様作成、段階的テスト実施、結果記録・レビュー時に使用。
argument-hint: "[対象の機能（feature 名）]"
metadata:
  version: "2.0.0"
  layer: workflow
---

# test（工程 4: テスト）

外部品質を最大化するテスト戦略に沿って、テスト仕様の作成・更新、段階的なテスト実施、結果の記録とレビューを行う。テスト仕様書は `doc/` で管理し、作業中のテスト結果と出力は作業ディレクトリ（`work/`、git 管理外）に置き、最終的な結果は GitHub 上（PR 本文・Actions Artifact）で参照可能にする。格納先と ID 体系は `doc` スキルの [格納先](../doc/references/storage.md)・[ID 体系](../doc/references/id-scheme.md) に従う。

対象: $ARGUMENTS

## 目指す外部品質（4 軸）

すべてのテスト設計・実施・見直しは、次の 4 軸を高めることを判断基準とする（詳細と内部方策は [references/test-strategy.md](references/test-strategy.md)）。

1. **バグ検出効率の向上**: `検出件数 ÷ 費用`（工数・CI 資源・トークン）と `検出件数 ÷ テスト期間`（変更から検出までの時間）を最大化する
2. **ノイズ低減**: 偽陽性・連鎖失敗・偽陰性・調査しにくい失敗ログを減らす
3. **安定性向上**: 環境・並列実行・実行順・時刻によらず決定論的に再現する
4. **レビュー容易性向上**: テストコードや生ログを追わずに、仕様と結果から検証意図・省略根拠・合否・残リスクを即座に判断できる

## 参照ファイル（必要時のみ開く）

| ファイル                   | 内容                                                                 | 開くとき |
| :------------------------- | :------------------------------------------------------------------- | :------- |
| [references/test-strategy.md](references/test-strategy.md) | 外部品質 4 軸、L0〜L4 テストレベル定義・配置原則、レベル別影響分析、段階ゲート実行とレベル見直し | テスト戦略・レベル配分・影響分析・実行範囲を決めるとき |
| [references/quality-guidelines.md](references/quality-guidelines.md) | 外部品質 4 軸ごとの設計・自動確認・安定化・レビュー容易性の具体基準 | テスト仕様を作成・更新するとき、自動テストを実装・修正するとき |
| [references/metrics-criteria.md](references/metrics-criteria.md) | L0〜L3・横断指標の収集項目、判断基準（OK / WARN / 要改善 / FAIL）、除外ルール、アクション条件 | カバレッジ・観点・性能の合否判定や改善優先度・アーティファクト出力を設計・レビューするとき |
| [spec_template.md](spec_template.md) | テスト仕様書のひな形（レベル配分・影響分析・TC 表・廃止履歴） | テスト仕様書を新規作成・見直しするとき |
| [template.md](template.md) | テスト結果のひな形（レベル別サマリー・客観メトリクス判定・省略根拠・切り分け・再テスト） | テスト結果を記録し PR 本文へまとめるとき |

## 手順

1. **【承認】テスト戦略・影響分析とテスト仕様の作成・更新**: `<プロジェクト>/doc/5.test_spec/<サービス>/<feature名>.md` に、テストレベル配分、変更影響分析、テストケース（`TC-<FEAT>-<nnn>`・レベル・設計技法・観点・手順・期待結果・対応 ID）、レベル別実行コマンド、規模の見積もりを記載し、承認を得る（[spec_template.md](spec_template.md)）。
   - **最小有効レベル配分とレベル別設計技法**: 検証観点を L0〜L4 に分け、最小有効レベルへ配置する。バグ検出効率（件数÷費用・期間）を最大化するため、**L1 は分岐カバレッジ（リスク・ホットスポット優先）と境界値・状態遷移**、**L2 は I/F 境界値とシーケンス上の例外ケース**、**L3 は Feature 毎の要件ベース・実環境固有の境界値・高負荷（大規模負荷は Track 2 分担）**を適用する（[references/test-strategy.md](references/test-strategy.md) 2 章）。
   - **レベル毎の変更影響分析（`modern-dev-style` スキル 3 章）**: ID ありきで全仕様・全テストを総当たりせず、まず ADS（`swe2` スキル）の依存・責務マップから依存先モジュールとレベル別の対象テストを絞り込む。絞った範囲だけを読んで仕様変更箇所のみ上流 ID と照合し、「新規追加」「更新」「回帰実行」「対象外（省略・根拠必須）」の 4 区分で提示する。構成変更時は ADS マップも追従更新する（[references/test-strategy.md](references/test-strategy.md) 3 章）。
   - **TC 変更・廃止と品質基準**: 既存 TC の変更・廃止は ID を再利用せず根拠を表に残す（経緯はコミット本文、`AGENTS.md` 1.10）。期待結果・データ分離・前提明示・1 ケース 1 関心事等は [references/quality-guidelines.md](references/quality-guidelines.md) に従う。
2. **段階的テスト実施**: 承認されたテスト仕様と影響分析に沿って、外部品質を最大化する順序で実施する。
   - テスト出力は `<プロジェクト>/work/test/` 等に置き、再実行前に前回分を退避する。仕様にないコマンド実行は事前に承認を得る。
   - **下位優先・段階ゲート実行（Fail-Fast）**: `L0 Static` → `L1 Unit` → `L2 Integration` → `L3 E2E（影響部分）` → `L3 E2E（必要に応じた回帰）` → `L4 Manual（必要時）` の順に実行し、下位に不合格があるまま高コストな上位へ進まない（[references/test-strategy.md](references/test-strategy.md) 4.1）。
   - **長いテストの途中失敗と切り分け**: 数分超のテストは途中失敗を監視し（`work-planning` スキル 5 章）、検知時点で切り分けに着手する。不合格は「既存の失敗」「環境由来」「再実行で通った」で済ませず、実測値と仕様 ID から (1) 製品修正、(2) テストシナリオ修正、(3) レベル配置見直しで対策する（[references/test-strategy.md](references/test-strategy.md) 4.2）。
   - **部分実行・再テストと依存版確認**: テスト不備のみ修正時は該当テストのみ、本体修正時は下位ゲートと不合格テストを通過後に影響回帰を実行する。結合・リリース前テストでは利用依存の現在版・最新版を `swe2` スキルの [依存関係の版の管理](../swe2/references/dependency-versions.md) で照合する。
3. **結果の記録と客観アーティファクト共有**: 作業中は `<プロジェクト>/work/test_result/yyyy-mm-dd-<feature名>.md` に記録し（[template.md](template.md)）、再テストも追記する。
   - **客観指標と判定基準の適用**: アーティファクト（JSON・`summary.md`・Job Summary）で、レベル別（L0〜L3）および横断指標の収集値と判定（`OK` / `WARN` / `要改善` / `FAIL`）を客観的に示し、基準に従ったアクションを取る（[references/metrics-criteria.md](references/metrics-criteria.md)）。
   - **検出したバグ・潜在不具合の記録**: テスト作成・拡充・実施中に見つけた製品不具合や潜在バグは、同一 PR 内で同時修正した場合でも口頭やコミット履歴だけに埋もれさせず、必ずトラッカー（GitHub Issue 等）へ起票または紐付けし、PR 本文にも一覧で記録を残す（記載項目と運用は [references/quality-guidelines.md](references/quality-guidelines.md) 4 章・[template.md](template.md)）。
   - **GitHub 上での参照性確保**: 最終結果は **PR 本文**へサマリー・客観指標と判定・検出バグ一覧・省略根拠・失敗切り分け・残リスクを記載し、詳細レポート・カバレッジ・スクリーンショット等は **GitHub Actions Artifact**（・Job Summary）から参照可能にする（`AGENTS.md` 1.2）。
4. **【承認】結果のレビュー**: PR 本文・Actions Artifact の最終結果をレビューし承認で完了とする。不合格は前工程へ戻すか変更要求（`AGENTS.md` 2 章）とし、所見（レベル移管候補・改善余地等）も変更要求または `README.md`「既知の課題」へ残す。
