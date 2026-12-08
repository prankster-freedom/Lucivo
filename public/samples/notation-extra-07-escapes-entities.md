---
title: "特殊文字のエスケープと実体参照"
description: "発展・詳細記法サンプル：特殊文字のエスケープと実体参照"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# 特殊文字のエスケープと実体参照

Markdown のメタ記号をそのまま出力するためのバックスラッシュエスケープ（CommonMark 規則）と実体参照です。

- エスケープ可能な ASCII 記号:
  - アスタリスク: \*asterisk\*
  - アンダースコア: \_underscore\_
  - 角括弧: \[link text\]
  - 波括弧: \{brace\}
  - 丸括弧: \(parenthesis\)
  - ナンバー記号: \# heading
  - プラス・マイナス: \+ plus, \- minus
  - ドット: 1\. not a list
  - 感嘆符: \!not an image
  - バッククォート: \`not code\`
  - チルダ: \~not strike\~
  - パイプ: \|not table\|
- HTML 実体参照（Named Entity）: &copy; 2026 Lucivo, &amp;, &lt;, &gt;, &quot;
- 16 進実体参照: &#x2208; （$\in$）, &#x2211; （$\sum$）
