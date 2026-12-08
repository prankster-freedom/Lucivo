---
title: "Advanced Table Variations"
description: "Advanced & detailed Markdown notation sample: Advanced Table Variations"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Advanced Table Variations

Column alignments, tables without outer pipes, line breaks and escaped pipes inside cells, and rich inline formatting.

| Item Name (Left) | Category (Center) | Quantity (Right) | Status / Notes     |
| :--------------- | :---------------: | ---------------: | :----------------- |
| **Lucivo Core**  | App               | 1                | `Active`           |
| *Vendor Libs*    | Script            | 4                | ~~Deprecated~~     |
| KaTeX Math       | Typography        | 100              | <mark>Ready</mark> |

Table omitting outer `|` pipes (supported in GFM):

Header 1 | Header 2 | Header 3
:--- | :---: | ---:
Item A | Center A | 100
Item B | Center B | 200

### Line Breaks, Escaped Pipes, and Composite Elements Inside Cells

Use `<br>` for line breaks inside table cells, and escape literal pipe characters with `\|`.

| Feature              | Escape & Line-Break Example                 | Composite Styling                              |
| :------------------- | :------------------------------------------ | :--------------------------------------------- |
| **Escaped Pipes**    | Command: `ls \| grep .md`                   | [Details Link](https://github.com/)            |
| **Multi-Line Cells** | First line of description<br>Second line of details<br>Third line caveat | - Bullet-style line 1<br>- Bullet-style line 2 |
| **Tasks & Status**   | Checkbox syntax: `[x]` Done / `[ ]` Pending | <span style="color: #16a34a; font-weight: bold;">● Operational</span> |
