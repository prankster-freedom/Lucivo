---
title: Lucivo テスト仕様 YAML フロントマター
description: FR-MARKDOWN-003 のテストケース。
tags: ["Lucivo", "テスト仕様", "YAML", "フロントマター"]
---

# テスト仕様: YAML フロントマター（front-matter）

`index.html` を `file://` で開き、`notation_sample.md` を読み込んでから実施する。確認方法が「自動」の TC は [tests/e2e.cjs](../../tests/e2e.cjs) で確認する。「本文モード」は [markdown-typography.md](markdown-typography.md) と同じ 4 通りとする。

| ID        | 観点                       | 手順                                                                                                | 期待結果                                                                                              | 確認方法 | 対応 ID                      |
| :-------- | :------------------------- | :-------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------- | :------- | :--------------------------- |
| TC-FM-001 | 起動直後は OFF             | 起動直後に `notation_sample.md` を読み込み、高速モードのプレビューを調べる                          | 切替ボタンが OFF（`aria-pressed="false"`）。フロントマターの枠がなく、YAML の文字も、先頭の水平線も本文に現れない。最初の見出しは `notation_sample.md` の `h1` | 自動 | FR-MARKDOWN-003, DD-MARKDOWN-080, DD-MARKDOWN-082 |
| TC-FM-002 | ON の表示                  | 切替ボタンを押して ON にし、本文モードごとにプレビューを調べる                                      | 本文の先頭に「Front Matter」の枠があり、`notation_sample.md` の YAML が書いたとおり（行・字下げを保って）等幅で表示される。キー・値・コメントが色分けされ、どれも背景と見分けられる | 自動 | FR-MARKDOWN-003, DD-MARKDOWN-084〜087 |
| TC-FM-003 | モードをまたいだ切替       | ON のまま Visualモードに切り替え、Visualモードで OFF にしてから高速モードに戻る                     | Visualモードでも切り替えられ、高速モードに戻っても OFF のまま                                         | 自動     | FR-MARKDOWN-003, DD-MARKDOWN-082, DD-MARKDOWN-083 |
| TC-FM-004 | フロントマターでない `---` | ON の状態で、閉じの行がない先頭の `---`、文書の途中の `---`、空のフロントマターを含む文書を描画する | 閉じの行がない場合と文書の途中の `---` は水平線のまま。空のフロントマターは枠になり、水平線にならない | 自動     | FR-MARKDOWN-003, DD-MARKDOWN-080, DD-MARKDOWN-081 |
| TC-FM-005 | 安全性                     | ON の状態で、フロントマターに `<img src=x onerror=…>` と `<script>` を含む文書を描画する            | 文字として表示され、`img`・`script` 要素は作られず、スクリプトは実行されない                          | 自動     | NFR-003, DD-MARKDOWN-085, DD-MARKDOWN-086 |
| TC-FM-006 | 見た目                     | 本文モードごとの枠の画像（`work/test/shots/fm-*.png`）を確認する                                    | 枠・ラベル・色分けが判読でき、本文の表示と調和している                                                | 目視     | FR-MARKDOWN-003, DD-MARKDOWN-087            |
