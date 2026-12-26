---
title: Lucivo 発表モードのテスト仕様 目次（PRESENTMODE）
description: 発表モードごとのテスト仕様と、すべての発表モードに共通の品質の関門のテストケース。
tags: ["Lucivo", "テスト仕様", "PRESENTMODE", "発表モード"]
---

# 発表モードのテスト仕様 目次（`PRESENTMODE`）

モードの一覧は登録表（`src/ts/modes/modes.json`）で、本書の表は登録表と同じ行にする（`npm run test:static` で確かめる）。

| モード                                  | テスト仕様                       | 対応する詳細設計                                                        |
| :-------------------------------------- | :------------------------------- | :---------------------------------------------------------------------- |
| ミュージアム・ウォーク（`museum-walk`） | [museum-walk.md](museum-walk.md) | [museum-walk.md](../../3.sw_design_notes/features/modes/museum-walk.md) |

## テスト戦略・レベル配分

変更時の影響分析は [doc/2.ARCHITECTURE.md](../../2.ARCHITECTURE.md#35-テスト構成とプロダクトテスト依存責務マップl0l3) の 3.5 節（依存・責務マップ）を 1 次起点とし、全モード共通の品質関門と各モード固有の検証を以下の最小有効レベルへ配分する。

| レベル        | 担当する検証観点                                                                                                             | このレベルを選んだ根拠                                                                                     | 主なテストファイル                                                                                                     |
| :------------ | :--------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- |
| `Static`      | 登録表（`src/ts/modes/modes.json`）とソース・テスト・文書・目次の過不足一致、TypeScript 型検査、文書品質・ID 整合            | モードの追加・廃止に伴う登録漏れや孤立ファイルを実行前に機械検出できるため                                 | `npm run test:static`（[tools/check-modes.cjs](../../../tools/check-modes.cjs), `tsc --noEmit`）                       |
| `Unit`        | 各発表モードの純粋ロジック（空間レイアウト、カメラ計算、描画設定保存・フォールバック等）                                     | 3D 描画や実ブラウザを起動せず数値計算・境界値・設定処理をミリ秒単位で検証できるため                        | [tests/museum-walk-core.test.cjs](../../../tests/museum-walk-core.test.cjs)                                            |
| `Integration` | 該当なし（`ModeHost` 契約・遅延ロード・配布チャネル分離は実ビルド成果物に対する共通品質関門 `E2E` で一括検証）               | モード別バンドルの動的ロードとスタンドアロン版（`dist/`）非混入は実ビルド構成での結合検証が必要なため     | —                                                                                                                      |
| `E2E`         | 全登録モード共通の品質関門（Web 版起動、コンソールエラー 0 件、390px 狭幅収容、`Esc` 復帰、`dist/` 隔離、`file://` 動作）と各モード体験 | メニュー操作・DOM/CSS 描画・`file://` 制約・状態復帰は実ブラウザと実ビルド成果物でのみ顕在化するため       | [tests/e2e/present-modes.cjs](../../../tests/e2e/present-modes.cjs)（`testPresentModeGateWeb`, `testPresentModeGateStandalone`）, `tests/e2e/modes/*.cjs` |
| `Manual`      | 動きの滑らかさ、実機タッチ操作感、ゲラ画像の視覚品質                                                                         | ヘッドレス環境では再現・自動判定できないフレーム感・実機操作感・美的品質に限定するため                     | `work/test/shots/`                                                                                                     |

## 実行するコマンド

| レベル   | 目的                                     | コマンド                                                                                                                                   |
| :------- | :--------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| `Static` | モード登録整合・型検査・文書/ID 整合（L0） | `npm run test:static`（個別: `node tools/check-modes.cjs`）                                                                                |
| `Unit`   | 発表モード単体テスト（L1）               | `node tests/run-unit.cjs --stage=L1 --domain=PRESENTMODE`（個別: `node tests/run-unit.cjs museum-walk-core`）                              |
| `E2E`    | 共通品質関門（Web 版 / スタンドアロン版） | `node tests/e2e.cjs testPresentModeGateWeb testPresentModeGateStandalone`（個別 TC 例: `node tests/e2e.cjs TC-PRESENTMODE-001`）          |
| `E2E`    | 個別モード全スイート（`museum-walk`）    | `node tests/e2e.cjs testMuseumWalk testMuseumWalkFeatures testMuseumWalkLook testMuseumWalkWorks testMuseumWalkPinch testMuseumWalkRamp` |

## 共通の品質の関門（`ARC-PRESENTMODE-007`）

自動テスト: [tests/e2e/present-modes.cjs](../../../tests/e2e/present-modes.cjs)。登録表のすべてのモードを検査する（モードが増減しても、TC の ID は変わらない）。文書は `notation_sample.md` を開き、発表のドロップダウンから選んで始める。`stage: "all"` のモードだけ `file://`（`dist/`）でも検査する。通らないと分かっていて直さないモードは、登録表の `gateSkip` に項目（`start`・`errors`・`narrow`・`esc`）と理由を書く（その項目は、合格として扱い、結果に理由を残す）。モードの `info().active` で、始められたか・終わったかを判定する。

| ID                   | レベル | 観点                                             | 前提・手順（Given / When）                                                                                               | 期待結果（Then）                                                                                                                                                              | 確認方法 | 対応 ID               |
| :------------------- | :----- | :----------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------- | :-------------------- |
| `TC-PRESENTMODE-001` | `E2E`  | 始められる（Web 版）                             | Web 版で文書を開き、発表のドロップダウンから、登録されたモードを 1 つずつ選ぶ                                            | どのモードも、選ぶと始まる（`info().active` が `true`）                                                                                                                       | 自動     | `ARC-PRESENTMODE-007` |
| `TC-PRESENTMODE-002` | `E2E`  | コンソールのエラーがない                         | `TC-PRESENTMODE-001` の、始める・終えるまでの間のコンソールを調べる                                                      | エラーも、捕まえられなかった例外もない                                                                                                                                        | 自動     | `ARC-PRESENTMODE-007` |
| `TC-PRESENTMODE-003` | `E2E`  | スマホの幅で横にはみ出さない                     | 幅 390px にしてから、モードを始める                                                                                      | `document.documentElement.scrollWidth` が画面の幅（390）を超えず、かつモードルート配下の可視要素（3D 空間・画面内クリップ済み領域を除く）の左右端が画面幅（0〜390、許容 1px）に収まる | 自動     | `ARC-PRESENTMODE-007` |
| `TC-PRESENTMODE-004` | `E2E`  | `Esc` で元の表示に戻る                           | 高速モードで、プレビューを 300px スクロールしてから始め、`Esc` を押す                                                    | モードが終わる（`info().active` が `false`）。描画モード（高速 / Visual）、表示の切り替え（Split / Canvas）、スクロールの位置（±2px）が始める前と同じ                         | 自動     | `ARC-PRESENTMODE-007` |
| `TC-PRESENTMODE-005` | `E2E`  | Web 版だけのモードを、スタンドアロン版に入れない | スタンドアロン版（`dist/`）を `file://` で開き、発表のドロップダウンを開く。`dist/js/modes/`・`dist/css/modes/` を調べる | `stage: "web"` のモードの項目がメニューになく、そのモードの JS・CSS のファイルが `dist/` にない                                                                               | 自動     | `ARC-PRESENTMODE-002` |
| `TC-PRESENTMODE-006` | `E2E`  | 展開したモードが `file://` でも通る              | `stage: "all"` のモードを、`dist/` を `file://` で開いて `TC-PRESENTMODE-001`〜`004` と同じように検査する                | すべて合格する（`stage: "all"` のモードがなければ、対象なし）                                                                                                                 | 自動     | `ARC-PRESENTMODE-007` |

## 廃止・置き換えたテストケース

現在、廃止・置き換え済みの TC はない（廃止時は ID を再利用せず本表へ記録する）。
