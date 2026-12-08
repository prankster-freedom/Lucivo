---
title: "ブロック引用の発展形"
description: "発展・詳細記法サンプル：ブロック引用の発展形"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# ブロック引用の発展形

複数段落や他の要素を包含する引用、および引用の怠惰な継続（Lazy continuation）です。

> ブロック引用の第 1 段落です。
> 行頭に `>` を配置して引用を表現します。
>
> 複数段落にまたがる場合は、空行にも `>` を置きます。
>
> - 引用内の箇条書き項目 1
> - 引用内の箇条書き項目 2
>
> ```javascript
> // 引用内のコードブロック
> console.log("Quoted Code");
> ```

> 引用の怠惰な継続（Lazy continuation）: 行頭の `>` を 2 行目以降で
省略しても、空行に達するまでは同一のブロック引用として継続されます。
