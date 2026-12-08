---
title: "Directory Structure Trees"
description: "Advanced & detailed Markdown notation sample: Directory Structure Trees"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Directory Structure Trees

Folder hierarchies drawn with box-drawing characters (`├`, `└`, `│`) are rendered as crisp aligned trees—you can paste output directly from the `tree` command. Trailing comments after `#` or `←` align neatly in a right-hand column.

```
lucivo/
├── index.html
├── css/
│   └── style.css      # Visual styling
├── js/
│   ├── app.js         # Core application
│   └── stage.js       ← Stage presentation effects
└── samples/
    ├── notation_sample.md
    └── images/
        └── lucivo-flow.svg
```

Tree notation also renders when written as a plain paragraph without a fenced code block:

ProjectDocs
├Proposal.md
├Images
│└Overview.png
└Minutes.md

When writing trees using indentation alone, specify `tree` as the code block language. To display text verbatim without tree formatting, use `text`.

```tree
docs/
  guide/
    intro.md
  images/
    flow.png
```
