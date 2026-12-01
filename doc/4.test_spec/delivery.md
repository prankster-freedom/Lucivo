---
title: Lucivo テスト仕様 - 配布・オフライン動作（DELIVERY）
description: NFR-008 に関わるオフライン動作・フォント同梱・HTML 書き出し停止および配布用カラートーン生成のテストケース。
tags: ["Lucivo", "テスト仕様", "DELIVERY", "オフライン", "配布"]
---

# テスト仕様: 配布・オフライン動作（`DELIVERY`）

要求: [1.SRS.md](../1.SRS.md)（`NFR-008`, `FR-MERMAID-004`）／詳細設計: [delivery.md](../3.sw_design_notes/features/delivery.md)（`DD-DELIVERY-*`）／アーキテクチャ: [2.ARCHITECTURE.md](../2.ARCHITECTURE.md) 6.1（`ARC-DELIVERY-*`）／自動テスト: [tests/e2e/delivery.cjs](../../tests/e2e/delivery.cjs)・[tests/build-color-tone-tables.test.cjs](../../tests/build-color-tone-tables.test.cjs)・[tests/third-party-licenses.test.cjs](../../tests/third-party-licenses.test.cjs)

## 1. オフライン動作・同梱資産・書き出し制限

ブラウザをオフラインにして `dist/index.html` を `file://` で開き、`notation_sample.md` を読み込んで確かめる。

| ID                | 観点         | 分類                 | 手順 | 期待結果 | 確認方法 | 対応 ID |
| :---------------- | :----------- | :------------------- | :--- | :------- | :------- | :------ |
| `TC-DELIVERY-010` | 外部への通信 | Integration Contract | 文書の読み込みから図と数式の描画までの通信とエラーを記録する | 図と数式が描画される。`file:` 以外への通信とコンソールのエラーがない | 自動 | `NFR-001`, `NFR-008`, `DD-DELIVERY-010` |
| `TC-DELIVERY-011` | フォント同梱 | Integration Contract | Inter、Plus Jakarta Sans、Noto Sans JP、JetBrains Mono、KaTeX のフォントを読み込む | すべてローカル同梱から読み込める | 自動 | `NFR-008`, `DD-DELIVERY-011` |
| `TC-DELIVERY-012` | HTML エクスポート（保留） | Integration Contract | `HTML` を押し、書き出された HTML を調べる | `./vendor/` への参照がなく、CDN の URL に置き換わっている | 保留（0.2.0 は HTML の書き出しを外したため実行しない。`CR-001` で見直す） | `DD-DELIVERY-012` |
| `TC-DELIVERY-013` | HTML の書き出しの停止 | Boundary    | 起動した画面のヘッダーを調べる | `HTML` ボタン（`#btn-export-html`）がない | 自動 | `FR-MERMAID-004`, `DD-DELIVERY-014` |

## 2. 配布資産・カラートーン表生成（単体テスト）

| ID                | 観点                                                                                   | 分類 | 手順                                                                                                                                                                                                                                                  | 期待結果                                                                                                                                                                                    | 確認方法                                               | 対応 ID                                                  |
| :---------------- | :------------------------------------------------------------------------------------- | :--- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------- | :------------------------------------------------------- |
| `TC-DELIVERY-020` | トーン設定のラウンドトリップとコントラスト比検証                                       | Unit | `node tests/build-color-tone-tables.test.cjs` により、トーン設定の読み取り・表書き出し・再読み取りの一致、コントラスト比計算、必須行欠落時の例外送出を検証する                                                                                        | 再読み取り・2 回目書き出しが完全一致し、不正データで適切なエラーが送出される                                                                                                                | 自動（単体: `tests/build-color-tone-tables.test.cjs`） | `FR-WORKSPACE-004`, `NFR-008`, `DTP-003`                 |
| `TC-DELIVERY-021` | トーン一覧表・Markdown/HTML 表行解析・見本強調                                         | Unit | `node tests/build-color-tone-tables.test.cjs` により、基本色一覧の上下セル分割、Markdown/HTML 両形式からのセル抽出、「基にした配色」一致見本の強調表示を検証する                                                                                      | 基本色数・上下セル分割・強調スタイルが仕様どおりに出力される                                                                                                                                | 自動（単体: `tests/build-color-tone-tables.test.cjs`） | `FR-WORKSPACE-004`, `DTP-003`                            |
| `TC-DELIVERY-022` | 文書の静的検査（表の列の分裂・コードスパンの崩れ・リンク切れ・アンカー切れ・DD の ID） | Unit | `node tests/check-doc-quality.test.cjs` により、検査の各関数へ文字列を渡して、検出する不備と許す書き方（表の見出しの 1 列め（左上）が空、`<…>` で囲んだリンク先、コードフェンスの中、4 つのバッククォートのフェンス）、検査から外すファイルを検証する | 不備の例だけが検出され、許す書き方・コードフェンスの中・対応表のファイルの旧 ID は検出されない。リポジトリ全体では `node tools/check-doc-quality.cjs` が不備 0 件で終わる（`npm run lint`） | 自動（単体: `tests/check-doc-quality.test.cjs`）       | `DD-DELIVERY-020`, `DD-DELIVERY-021`, `ARC-DELIVERY-011` |
| `TC-DELIVERY-023` | ID のつながりの検査（定義と参照の集め方・構造上の誤り・つながりの欠け）                | Unit | `node tests/check-traceability.test.cjs` により、参照の集め方（「・」「、」で続く 3 つめ以降の番号、範囲、NFR、別の種類・領域の ID、旧い形の ID）と、小さな文書とテストコードの一式に対する検査を検証する                                             | 定義のない参照・二重定義・逆転した範囲・仕様にない TC が誤りとして、TC から参照されない FR・NFR・DD、DD から参照されない ARC、tests/ に書かれていない自動の TC が欠けとして検出される。確認方法が手動の TC は突き合わせから外れ、概要と詳細の 2 か所にある表の行は二重にならない。`--strict` の種類の指定（全種類・選んだ種類・不正な種類は例外）が読め、`ARC-PERFORMANCE-*` は `arc-no-dd` にならない | 自動（単体: `tests/check-traceability.test.cjs`） | `DD-DELIVERY-022`, `DD-DELIVERY-023`, `ARC-DELIVERY-012` |
| `TC-DELIVERY-024` | 第三者ライセンス集約ファイル（`public/THIRD_PARTY_LICENSES.txt`）の網羅性と版一致      | Unit | `node tests/third-party-licenses.test.cjs` により、`public/vendor/` 同梱資産および `js/formatter.js` に束ねられる全パッケージを列挙し、`public/THIRD_PARTY_LICENSES.txt` の収録節・版番号・本文有無を検証する                                         | 同梱対象すべてのパッケージが `node_modules` の版番号と完全一致して漏れ・重複なく収録され、各ライセンス本文が空でないこと                                                                    | 自動（単体: `tests/third-party-licenses.test.cjs`）    | `NFR-008`, `DD-DELIVERY-013`                             |
