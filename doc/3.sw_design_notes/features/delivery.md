---
title: Lucivo 詳細設計書 DELIVERY（配布とオフライン動作）
description: ライブラリとフォントの同梱、HTML の書き出し、第三者ライセンスなど、配布物のオフライン動作の詳細設計と、DELIVERY（横断）の責務・統合契約・変更軸。
tags: ["Lucivo", "詳細設計", "DELIVERY", "オフライン"]
---

# DELIVERY（配布とオフライン動作）の詳細設計

要求: `NFR-008`（[1.SRS.md](../../1.SRS.md) 5 章）／アーキテクチャ: [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 6.1（`ARC-DELIVERY-001`〜`010`）／主なソース: `tools/build-vendor.cjs`, `public/vendor/`, `tools/build-app.cjs`

`DELIVERY` は 9 ドメインに属さない横断領域で、アーキテクチャ設計書の識別子と同じにしている。テストは [offline.md](../../4.test_spec/offline.md) を参照する。

## 設計の 5 要素

### Functional Responsibilities

- Marked・DOMPurify・Mermaid・KaTeX と 5 種のフォントの同梱（`public/vendor/`）と、版の固定
- 第三者ライセンスのまとめ、HTML の書き出し時の同梱パスから CDN の URL への置き換え

### Encapsulated Knowledge

- 同梱するファイルの一覧と版（`package.json` で固定）、可変フォントの `unicode-range` による分割
- `EXPORT_URLS` の版と、同梱ライブラリの版との対応

### Subdomain Classification

横断（揮発性: 低〜中。ライブラリの版更新のたびに更新が必要）。配布チャネルの分離は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 6.1 による。

### Integration Contracts

| 相手       | 方向                        | 強度     | 共有する知識             | 契約の定義箇所 |
| :--------- | :-------------------------- | :------- | :----------------------- | :------------- |
| 全ドメイン | 全ドメイン → 同梱ライブラリ | Contract | `window.mermaid` / `window.katex` などの同梱ライブラリの存在 | `loadLibrary()`（`WORKSPACE`） |
| `src/ts/` の `EXPORT_URLS` | 同期が必要  | 値の一致 | ライブラリとフォントの版 | `tools/build-vendor.cjs`、[2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 1.2 |

### Change Vectors

次の変更は、DELIVERY だけで済む。

- ライブラリ・フォントの更新（`public/vendor/` と `EXPORT_URLS` の版をそろえる）
- 同梱するフォントの追加、第三者ライセンスの表記

## オフライン動作（同梱・フォント・ライセンス・HTML 書き出し）

| ID              | 項目                  | 設計 |
| :-------------- | :-------------------- | :--- |
| DD-DELIVERY-010 | 同梱するファイル      | Marked、DOMPurify、Mermaid、KaTeX と 5 種のフォント（Inter、Plus Jakarta Sans、Noto Sans JP、JetBrains Mono、M PLUS 1 Code）を `public/vendor/` に置く。版は `package.json` で固定し、`tools/build-vendor.cjs` で `node_modules` から生成する。`public/vendor/` は直接編集しない |
| DD-DELIVERY-011 | フォント              | `@fontsource-variable` の可変フォントを使う。`unicode-range` で分割したファイルのうち、表示する文字を含むものだけをブラウザが読み込む。生成時に family 名をアプリの CSS が指定する名前へ付け替える |
| DD-DELIVERY-012 | HTML エクスポート     | 書き出した HTML はアプリの外へ持ち出すため、同梱ファイルの相対パスを、同じ版の CDN の URL に置き換える（`EXPORT_URLS`）。書き出した HTML の表示にはインターネット接続が必要 |
| DD-DELIVERY-013 | 第三者のライセンス    | 同梱するライブラリとフォントのライセンスを、`tools/build-vendor.cjs` で `public/THIRD_PARTY_LICENSES.txt` にまとめる |
| DD-DELIVERY-014 | HTML の書き出しの停止 | 0.2.0 では、ヘッダーに `HTML` ボタン（`#btn-export-html`）を置かない。書き出しの処理（`DD-DELIVERY-012`）は、作り直す（`CR-001`）まで `app.js` に残し、ボタンがあるときだけつなぐ |

- **背景（DD-DELIVERY-014）**: `DD-DELIVERY-012` の書き出しはアプリの画面（`document.documentElement.outerHTML`）をそのまま保存するため、アプリ自身の CSS・JS・ロゴの相対パスが残り、持ち出した先でスタイルが外れる。CSS と JS が読める場所に置いても `app.js` が起動し直して書き出した誌面を消す。`file://` で開いたアプリは自分の CSS の中身を読み出せない（`cssRules` は SecurityError、`fetch` は失敗）ため、すぐには直せない。動かない機能を出さないよう、ボタンだけを外した。
  - 採らなかった案: アプリの CSS・JS も CDN の URL に置き換える案。`app.js` が書き出した誌面を消す問題が残る。

## 背景（同梱の理由と更新時の注意）

- 同梱する理由: 展示会場や講演会場では、ネットワークに接続できないことがある。CDN に依存すると、配布したファイルが描画できない。
- 可変フォントにした理由: 太さごとの静的なフォントは、Noto Sans JP だけでファイルの数と容量が太さの数の倍になる。
- `tools/build-vendor.cjs` を置く理由: 同梱ファイルを手で更新すると、`package.json` の版とずれるため。
- `public/vendor/` を git で管理する理由: `public/` だけで動く状態を保ち、配布の手順にビルドを増やさないため。
- 版を上げるときの注意: SVG の後処理の多くが Mermaid の出力の構造に依存している。`EXPORT_URLS` の版も合わせて変える。
