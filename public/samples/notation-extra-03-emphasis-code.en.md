---
title: "Emphasis and Code Edge Cases"
description: "Advanced & detailed Markdown notation sample: Emphasis and Code Edge Cases"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Emphasis and Code Edge Cases

Delimiter combinations, intraword emphasis, inline code containing backticks, and GFM color swatches.

- Asterisk emphasis: *Italic*, **Bold**, ***Bold and Italic***
- Underscore emphasis: _Italic_, __Bold__, ___Bold and Italic___
- Intraword emphasis: un*frigging*believable
- Underscores inside identifiers do not trigger emphasis (GFM rule): `user_name_variable_foo`
- Tilde strikethrough: ~~Strikethrough text (double tilde)~~, ~single tilde~
- Inline code containing backticks (wrapped in double backticks): `` `code` with backtick ``
- Inline code with leading/trailing spaces: `` ` $HOME ` ``
- GFM color codes (color notation inside inline code):
  - 6-digit HEX: `#0969da`, `#2da44e`, `#cf222e`, `#bf8700`
  - 3-digit / 8-digit HEX: `#fff`, `#00000080`
  - RGB / RGBA: `rgb(9, 105, 218)`, `rgba(45, 164, 78, 0.4)`
  - HSL / HSLA: `hsl(212, 92%, 45%)`, `hsla(356, 72%, 46%, 0.5)`
