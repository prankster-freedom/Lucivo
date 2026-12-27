---
title: Markdown, Math & Extensions Guide — Lucivo User Manual
description: Details on CommonMark / GFM, YAML Front Matter, TeX Math (KaTeX), GitHub Alerts, GFM Footnotes, Emoji Shortcodes, Directory Trees, Local Images & Links, and Auto-Formatting.
tags: ["Lucivo", "User Manual", "Markdown", "GFM", "KaTeX", "Front Matter"]
---

# Markdown, Math & Extensions Guide

- **Language**: [日本語](markdown.md) | English
- **Index**: [User Manual Index](README.en.md) | [README.en.md](../../README.en.md)

Lucivo requires zero proprietary markup—standard Markdown (CommonMark / GFM) and widely adopted technical extensions render cleanly out of the box (samples: [notation_sample.en.md](../samples/notation_sample.en.md) / [notation_sample_extra1.en.md](../samples/notation_sample_extra1.en.md)).

---

## 1. Standard Markdown / GFM

- **Headings (`h1`–`h6`)**, paragraphs, emphasis (bold, italic, strikethrough), horizontal rules (`---`)
- **Lists & Task Lists**: Bulleted, numbered, nested lists, and `- [ ]` / `- [x]` task lists
- **Tables**: Left, center, and right alignment. Visual Mode automatically applies right-aligned tabular numerals (`tabular-nums`) to numeric columns
- **Code**: Inline code and fenced code blocks with theme-aware syntax highlighting, copy buttons, and 1:2 half-width/full-width monospace alignment
- **Blockquotes** and standard HTML elements (`<details>` / `<summary>`, `<kbd>`, `<mark>`, `<sub>` / `<sup>`)

---

## 2. YAML Front Matter

A block delimited by `---` on line 1 through the closing `---` (or `...`) is parsed as YAML Front Matter and separated from the body.

- **Toggle visibility**: Use the **YAML** button in the header (off by default) to display a syntax-highlighted Front Matter card at the top.
- **Visual Mode cover integration**: Regardless of toggle state, `title`, `description`, `tags` (first 4), `author`, and `date` populate the Visual Mode cover title and spec badges.

---

## 3. TeX Math (KaTeX)

Powered by KaTeX (v0.19.3) for both prose and Mermaid diagram labels:

- **Inline math**: `$…$` (requires no spaces immediately inside `$` and no digit immediately after closing `$`, preventing false positives on currency like `$5` or `$10`)
- **Block math**: Standalone `$$` fences or inline `$$…$$`
- **Escaping**: Use `\$` for literal `$` (code blocks and inline code are never parsed as math)
- **Math inside Mermaid**: Use `$$…$$` inside flowchart and sequence diagram labels
- **Visual Mode math plots**: Explicit $y = f(x)$ equations automatically receive supplementary PNG plots (see [Complete Guide to Diagrams](diagrams.en.md#6-supplementary-math-plots-details))

---

## 4. GitHub Alerts (Callouts)

Start a blockquote with any of the following 5 markers (case-insensitive) to render an iconized alert box:

- `> [!NOTE]`
- `> [!TIP]`
- `> [!IMPORTANT]`
- `> [!WARNING]`
- `> [!CAUTION]`

---

## 5. GFM Footnotes

Use `[^1]` or `[^label]` references and definitions for sequential superscript links with back-references:

- **Fast Mode**: Collected at the end of the document
- **Visual Mode (including Stage Show & Print)**: Placed at the bottom of each referencing section (re-listed if referenced from multiple sections)

---

## 6. Emoji Shortcodes

GitHub-compatible shortcodes such as `:rocket:` or `:sparkles:` (`gemoji`) are lazy-loaded on first use and converted to emoji. Code blocks, inline code, and URLs are ignored.

---

## 7. Directory Trees

Automatically converts directory trees into crisp, iconized tree diagrams (sample: [notation-extra-15-directory-tree.en.md](../samples/notation-extra-15-directory-tree.en.md)):

- Code blocks tagged `tree`, `filetree`, or `dirtree` (indentation-only supported)
- Untagged code blocks or paragraphs using box-drawing characters (`├──`, `└──`, `│`, or ASCII equivalents)
- Trailing comments (`#`, `//`, `←`, `<-`) align neatly in a right column
- Use the `text` language tag to opt out of tree conversion

---

## 8. Images & Document Links

- **Relative images & `.md` links**: Resolved relative to the current file when opened via a folder, public URL, or GitHub `tree`/`blob` URL. Relative `.md` links and heading anchors (`#…`) navigate inside Lucivo.
- **Local absolute image paths**: `file://` URLs, absolute paths, and Windows paths (`C:\…`) are supported in `<img>` tags, while `file:` and `javascript:` links are neutralized for security.
- **Single local file limitation**: Browser security prevents resolving relative paths when dropping a single local file—drop the containing folder instead.

---

## 9. Auto-Formatting & Editor Assistance

- **Auto-format on load (on by default)**: Tidies heading spacing, blank lines around blocks, trailing spaces (preserving 2-space hard breaks), list markers, table column alignment, and trailing newline without altering rendered output (disabled for built-in samples). Can be toggled off or triggered manually via **Settings**.
- **Safe Read/Edit lock**: Newly loaded documents open in read-only (`Read`) mode; toggle to `Edit` in the editor bar to make changes.
- **Lightweight syntax highlighting & color picker**: Highlights basic Markdown syntax and HEX color codes without sacrificing speed, and provides a color picker in the editor header to insert/replace HEX codes or wrap selections in `<span style="color: #RRGGBB">`.
