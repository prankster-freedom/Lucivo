---
title: "リンクと参照リンク（Reference Links）"
description: "発展・詳細記法サンプル：リンクと参照リンク（Reference Links）"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# リンクと参照リンク（Reference Links）

通常のインラインリンクのほか、URL を末尾で一括定義する参照リンク記法や GFM 拡張自動リンクをサポートしています。

- インラインリンク: [CommonMark 仕様書](https://spec.commonmark.org/0.31.2/ "CommonMark 0.31.2")
- タイトル付きインラインリンク: [GitHub GFM ブログ](https://github.blog/2017-03-14-a-formal-spec-for-github-flavored-markdown/ "A formal spec for GFM")
- 参照リンク（明示的ラベル）: [Daring Fireball の構文解説][df-syntax]
- 参照リンク（省略表記・大文字小文字不問）: [GFM-Spec]
- 標準の山括弧自動リンク: <https://daringfireball.net/> および <mailto:info@example.com>
- GFM 拡張自動リンク（Extended Autolinks: `<>` なしで自動認識）:
  - Web URL: <https://github.com/prankster-freedom/Lucivo>
  - `www` 始まりのドメイン: <www.github.com>
  - メールアドレス: <support@example.com>

[df-syntax]: https://daringfireball.net/projects/markdown/syntax "Daring Fireball Markdown Syntax"
[gfm-spec]: https://github.github.com/gfm/ "GitHub Flavored Markdown Spec"
