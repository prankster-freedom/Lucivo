---
title: "Safe HTML Elements and Semantics"
description: "Advanced & detailed Markdown notation sample: Safe HTML Elements and Semantics"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Safe HTML Elements and Semantics

Standard HTML5 elements that safely pass through XSS sanitization (DOMPurify) inside Markdown.

### 9.1 Inline Text Semantics & Typography

- Inserted / Underlined: <ins>Newly inserted text (ins)</ins>, <u>Underlined text (u)</u>
- Deleted / Strikethrough: <del>Deleted passage (del)</del>, <s>Strikethrough text (s)</s>
- Marker highlight: <mark>Highlighted key phrase</mark>
- Superscript & Subscript: 2<sup>10</sup> = 1024, chemical formula H<sub>2</sub>SO<sub>4</sub>, ground state $S$<sub>0</sub>
- Small print & disclaimers: <small>* Company and product names mentioned are trademarks or registered trademarks of their respective owners.</small>
- Abbreviations with tooltips: <abbr title="GitHub Flavored Markdown">GFM</abbr>, <abbr title="Application Programming Interface">API</abbr>
- Definitions & Citations: <dfn>Markdown</dfn> is a lightweight markup language. According to <cite>CommonMark Spec 0.31.2</cite>, inline structures are strictly specified. Short inline quote: <q>Simplicity is prerequisite for reliability.</q>
- Date/time semantics: Release date <time datetime="2026-11-12">November 12, 2026</time>
- Ruby annotations: <ruby>展示品質<rt>Exhibition Quality</rt></ruby>, <ruby>組版<rp>(</rp><rt>Typesetting</rt><rp>)</rp></ruby>
- Word-break opportunities: `<wbr>` tag for long identifiers: `VeryLongIdentifier<wbr>NameThatCanBe<wbr>BrokenAcrossLines`

### 9.2 Computer & Code Semantics

- Keyboard input (`kbd`): <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd>, <kbd>Cmd</kbd> + <kbd>K</kbd>, single key <kbd>Enter</kbd>
- Sample output (`samp`): Command output <samp>Build succeeded in 70ms (0 errors, 0 warnings)</samp>
- Variable representation (`var`): Equation variables <var>E</var> = <var>m</var><var>c</var><sup>2</sup>, function arguments <var>x</var>, <var>y</var>
- Description list (`dl` / `dt` / `dd`):
  <dl>
    <dt><strong>CommonMark</strong></dt>
    <dd>A standardized Markdown specification eliminating ambiguity with a formal grammar and comprehensive test suite.</dd>
    <dt><strong>GFM (GitHub Flavored Markdown)</strong></dt>
    <dd>GitHub's standard dialect extending CommonMark with tables, task lists, strikethrough, and extended autolinks.</dd>
  </dl>

### 9.3 Collapsible Disclosure Blocks (`details` / `summary`)

Interactive collapsible sections, supporting the `open` attribute and nested disclosure blocks.

<details>
<summary><strong>Advanced Settings (Click to Expand)</strong></summary>

Inside a `<details>` block, you can write standard Markdown syntax (paragraphs, lists, code) separated by blank lines.

- Option 1: Enable automatic live rendering
- Option 2: Configure cache retention timeout

```json
{
  "cache": true,
  "timeout": 3000
}
```

</details>

<details open>
<summary><strong>Expanded by Default (<code>details open</code>)</strong></summary>

Adding the `open` attribute displays the section expanded on initial load—useful when important notes should be visible immediately while remaining collapsible.
</details>

<details>
<summary><strong>Nested Disclosure Blocks</strong></summary>

Parent disclosure section.

<details style="margin-left: 1rem; border-left: 2px solid var(--border-strong); padding-left: 0.5rem;">
<summary>Nested Level 2</summary>

Organize deeper options and advanced parameters cleanly.
</details>
</details>

### 9.4 Complex HTML Tables (`rowspan` and `colspan`)

Tables with vertical (`rowspan`) or horizontal (`colspan`) cell merging that cannot be expressed in Markdown pipe tables.

<table>
  <caption>Table 1: Component Architecture and Runtime Matrix</caption>
  <thead>
    <tr>
      <th rowspan="2">Layer</th>
      <th colspan="2">Engine</th>
      <th rowspan="2">Runtime Environment</th>
      <th rowspan="2">Notes</th>
    </tr>
    <tr>
      <th>Name</th>
      <th>Version</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td rowspan="2">Document Parsing</td>
      <td>marked</td>
      <td>18.1.3</td>
      <td>In-Browser</td>
      <td>Full GFM compliance</td>
    </tr>
    <tr>
      <td>DOMPurify</td>
      <td>3.4.17</td>
      <td>In-Browser</td>
      <td>XSS sanitization</td>
    </tr>
    <tr>
      <td rowspan="2">Visualization</td>
      <td>Mermaid</td>
      <td>12.3.0</td>
      <td>SVG Rendering</td>
      <td>18 diagram types</td>
    </tr>
    <tr>
      <td>KaTeX</td>
      <td>0.19.1</td>
      <td>HTML / MathML</td>
      <td>High-speed TeX math typesetting</td>
    </tr>
  </tbody>
  <tfoot>
    <tr>
      <td colspan="3">Total: 4 Core Libraries</td>
      <td colspan="2">All bundled locally (100% offline capable)</td>
    </tr>
  </tfoot>
</table>

### 9.5 Figures and Theme-Aware Media (`figure` / `picture`)

Semantic grouping of illustrations and captions using `<figure>` / `<figcaption>`, plus theme-switching images with `<picture>` matching OS Light/Dark preferences.

<figure style="margin: 1.5rem 0; text-align: center;">
  <svg width="280" height="50" viewBox="0 0 280 50" style="display: inline-block;">
    <rect width="280" height="50" rx="8" fill="var(--panel-sub)" stroke="var(--border-strong)"/>
    <text x="140" y="30" text-anchor="middle" fill="var(--text-primary)" font-size="13" font-weight="600">Figure Illustration (SVG)</text>
  </svg>
  <figcaption style="font-size: 0.85em; color: var(--text-secondary); margin-top: 0.5rem;">
    Figure 1: Semantic pairing of an illustration and its caption
  </figcaption>
</figure>

Dark-mode-aware image syntax (standard GitHub `<picture>` pattern):

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/diagram-dark.svg">
  <img src="images/diagram-light.svg" alt="Theme-aware diagram">
</picture>
```
