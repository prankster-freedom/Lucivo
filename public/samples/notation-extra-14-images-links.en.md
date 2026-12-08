---
title: "Images and Links to Other Documents"
description: "Advanced & detailed Markdown notation sample: Images and Links to Other Documents"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Images and Links to Other Documents

Images and links to other Markdown files can be written using relative paths resolved from this document's location (`samples` folder). They work both when opened as built-in samples and when opening a local directory via **Open → Open Folder…**.

Image written in Markdown syntax:

![Flow of composing Markdown into editorial layouts and presentations with Lucivo](images/lucivo-flow.en.svg)

Image with explicit width written in HTML:

<img src="images/lucivo-flow.en.svg" alt="Flow diagram displayed at 320px width" width="320">

Links to other Markdown files open directly inside Lucivo. Appending `#` followed by a heading slug jumps straight to that heading:

- [Basic Notation Sample (`notation_sample.md`)](notation_sample.md)
- ["6. Tables" in Basic Notation Sample](notation_sample.md#6-tables)
- [Visual Mode Comprehensive Sample (`visual-sample.md`)](visual-sample.md)
- ["2. Links and Reference Links" in this document](notation-extra-02-links.en.md)
