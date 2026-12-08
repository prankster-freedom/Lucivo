---
title: "安全な HTML 要素とセマンティクス"
description: "発展・詳細記法サンプル：安全な HTML 要素とセマンティクス"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# 安全な HTML 要素とセマンティクス

Markdown 内に記述可能な、XSS サニタイズ（DOMPurify）を安全に通過する標準 HTML5 要素です。

### 9.1 インラインテキスト装飾・タイポグラフィ

- 挿入・下線: <ins>新しく挿入されたテキスト（ins）</ins>、<u>下線装飾（u）</u>
- 削除・打ち消し: <del>削除された記述（del）</del>、<s>取り消し線（s）</s>
- 蛍光ペン風マーカー: <mark>ハイライトされた重要語句</mark>
- 上付き・下付き: 2<sup>10</sup> = 1024、化学式 H<sub>2</sub>SO<sub>4</sub>、基底状態 $S$<sub>0</sub>
- 小さい注記・免責文: <small>※ 記載されている社名・製品名は各社の商標または登録商標です。</small>
- 略語とツールチップ: <abbr title="GitHub Flavored Markdown">GFM</abbr>、<abbr title="Application Programming Interface">API</abbr>
- 定義と引用: <dfn>Markdown</dfn> は軽量マークアップ言語です。<cite>CommonMark Spec 0.31.2</cite> によると、インライン構造は厳密に規定されています。短文引用: <q>Simplicity is prerequisite for reliability.</q>
- 日時セマンティクス: リリース日 <time datetime="2026-11-12">2026 年 11 月 12 日</time>
- ふりがな（ルビ）: <ruby>展示品質<rt>てんじひんしつ</rt></ruby>、<ruby>組版<rp>（</rp><rt>くみはん</rt><rp>）</rp></ruby>
- 改行可能ポイント: 超長文字列の折り返し位置を指定する <wbr> タグ: `VeryLongIdentifier<wbr>NameThatCanBe<wbr>BrokenAcrossLines`

### 9.2 コンピュータ・コード表現

- キーボード入力（kbd）: <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd>、<kbd>Cmd</kbd> + <kbd>K</kbd>、単一キー <kbd>Enter</kbd>
- 出力サンプル（samp）: コマンドの出力結果 <samp>Build succeeded in 70ms (0 errors, 0 warnings)</samp>
- 変数表現（var）: 物理方程式の変数 <var>E</var> = <var>m</var><var>c</var><sup>2</sup>、関数の引数 <var>x</var>, <var>y</var>
- 定義リスト（dl / dt / dd）:
  <dl>
    <dt><strong>CommonMark</strong></dt>
    <dd>Markdown の曖昧さを排除し、厳密な仕様とテストスイートを定義した標準規格。</dd>
    <dt><strong>GFM (GitHub Flavored Markdown)</strong></dt>
    <dd>CommonMark をベースに、表やタスクリスト、打ち消し線、自動リンクなどの実用拡張を加えた GitHub の標準仕様。</dd>
  </dl>

### 9.3 開閉可能な詳細ブロック（details / summary）

クリックして開閉できる折りたたみセクションです。初期状態で開く `open` 属性や入れ子構造にも対応します。

<details>
<summary><strong>詳細設定（クリックで展開）</strong></summary>

折りたたみの内部には、通常の Markdown 構文（段落・リスト・コード）を空行を挟んで記述できます。

- 項目 1: 自動レンダリングの有効化
- 項目 2: キャッシュの保持期間設定

```json
{
  "cache": true,
  "timeout": 3000
}
```

</details>

<details open>
<summary><strong>既定で開いているブロック（details open）</strong></summary>

`open` 属性を付与すると、読み込み直後から開いた状態で表示されます。重要な注記を最初から見せつつ、読者が折りたためるようにする場合に便利です。
</details>

<details>
<summary><strong>多重ネストした開閉ブロック</strong></summary>

親の詳細ブロックです。

<details style="margin-left: 1rem; border-left: 2px solid var(--border-strong); padding-left: 0.5rem;">
<summary>入れ子の第 2 階層</summary>

深層のオプションや高度なパラメーターを整理できます。
</details>
</details>

### 9.4 高度な HTML テーブル（セル結合とレイアウト）

Markdown のパイプ表では表現できない、縦方向（`rowspan`）や横方向（`colspan`）のセル結合を持つ表です。

<table>
  <caption>表 1: コンポーネント構成と動作環境マトリクス</caption>
  <thead>
    <tr>
      <th rowspan="2">レイヤー</th>
      <th colspan="2">エンジン</th>
      <th rowspan="2">実行環境</th>
      <th rowspan="2">備考</th>
    </tr>
    <tr>
      <th>名称</th>
      <th>バージョン</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td rowspan="2">文書解析</td>
      <td>marked</td>
      <td>18.1.3</td>
      <td>ブラウザ単体</td>
      <td>GFM 完全準拠</td>
    </tr>
    <tr>
      <td>DOMPurify</td>
      <td>3.4.17</td>
      <td>ブラウザ単体</td>
      <td>XSS サニタイズ</td>
    </tr>
    <tr>
      <td rowspan="2">可視化</td>
      <td>Mermaid</td>
      <td>12.3.0</td>
      <td>SVG レンダリング</td>
      <td>18 種類のダイアグラム</td>
    </tr>
    <tr>
      <td>KaTeX</td>
      <td>0.19.1</td>
      <td>HTML / MathML</td>
      <td>TeX 準拠の高速数式描画</td>
    </tr>
  </tbody>
  <tfoot>
    <tr>
      <td colspan="3">合計: 4 コアライブラリ</td>
      <td colspan="2">すべてローカル同梱（完全オフライン稼働）</td>
    </tr>
  </tfoot>
</table>

### 9.5 図版とテーマ切り替えメディア（figure / picture）

図版とキャプション（説明文）を意味的に一体化する `<figure>` / `<figcaption>`、および OS のライト/ダークテーマに応じて画像を自動で切り替える `<picture>` 記法です。

<figure style="margin: 1.5rem 0; text-align: center;">
  <svg width="280" height="50" viewBox="0 0 280 50" style="display: inline-block;">
    <rect width="280" height="50" rx="8" fill="var(--panel-sub)" stroke="var(--border-strong)"/>
    <text x="140" y="30" text-anchor="middle" fill="var(--text-primary)" font-size="13" font-weight="600">Figure Illustration (SVG)</text>
  </svg>
  <figcaption style="font-size: 0.85em; color: var(--text-secondary); margin-top: 0.5rem;">
    図 1: セマンティックな図版とキャプションの一体化表現
  </figcaption>
</figure>

ダークモード連動画像（GitHub と同じ `<picture>` 構文の書き方）:

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/diagram-dark.svg">
  <img src="images/diagram-light.svg" alt="テーマ連動ダイアグラム">
</picture>
```
