---
title: Lucivo Markdown Presenter — Exhibition-Grade Markdown Viewer —
description: A browser-only Markdown viewer for Markdown, Mermaid, PlantUML, and Structurizr DSL C4 diagrams—combining a fast technical specification view with exhibition-grade infographic presentation.
tags: ["Lucivo", "Markdown", "Mermaid", "PlantUML", "Structurizr DSL", "C4 Model"]
---

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/assets/logos/dark/logo_full.svg">
    <img src="public/assets/logos/light/logo_full.svg" alt="Lucivo" width="360">
  </picture>
</p>

# Lucivo Markdown Presenter — Exhibition-Grade Markdown Viewer —

- **Version**: `1.13.0`
- **Language**: [日本語](README.md) | English
- **User Manual**: [User Manual Index](public/manual/README.en.md)

Lucivo is a browser-only Markdown viewer that renders Markdown documents, Mermaid, PlantUML, and Structurizr DSL (C4 model) diagrams—and lets you present or print them cleanly. Open any local or web Markdown file and switch with one click between a fast technical specification view and exhibition-grade presentation quality.

<p align="center">
  <a href="https://prankster-freedom.github.io/Lucivo/en/"><strong>Open Web Edition</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/prankster-freedom/Lucivo/releases/latest"><strong>Download (ZIP)</strong></a>
  &nbsp;·&nbsp;
  <a href="https://marketplace.visualstudio.com/items?itemName=miyabitones.lucivo"><strong>VS Code Extension</strong></a>
  &nbsp;·&nbsp;
  <a href="https://prankster-freedom.github.io/Lucivo/preview/"><strong>Preview Edition</strong></a>
  &nbsp;·&nbsp;
  <a href="public/manual/README.en.md"><strong>User Manual</strong></a>
</p>

<p align="center">
  <img src="doc/images/readme/visual-cover.png" alt="Visual Mode cover (Pastel Shapes)" width="49%">
  <img src="doc/images/readme/visual-cards.png" alt="Key-point cards and KPI cards (Vibrant Circles)" width="49%">
</p>

| Mode | Best For | Highlights |
| :--- | :--- | :--- |
| **Fast Mode** | Reading & writing specs | Distraction-free technical layout prioritizing instant startup, editing, and scrolling |
| **Visual Mode** | Talks, demos & handouts | 16 design styles, 38 color tones, and 5 layouts transforming standard Markdown into exhibition-grade typography |

## Key Highlights

- **Speed and Exhibition Quality in One App**: Switch instantly between **Fast Mode** for everyday specification work and **Visual Mode** for live talks and handouts from the exact same Markdown file.
- **Rich Client-Side Diagrams**: Renders all Mermaid v12 diagram types, PlantUML (Use Case & Package diagrams directly, plus Sequence-to-Mermaid conversion assist), Structurizr DSL (all 7 C4 views in Web Edition & VS Code Extension), and animated Git command graphs (`git-graph`) with zero server uploads.
- **Present & Print Without Rebuilding Slides**: Standard Markdown turns into a full-screen **Stage Show** (auto-advance, overview light table, optical pointer, circular magnifier, Q&A curtain) or paginated A4/slide printouts with zero custom syntax.
- **Three Editions**: Full-featured **Web Edition**, 100% offline **Standalone Edition (ZIP)**, and editor-synced **VS Code Extension**.

## Getting Started

| Edition | Best For | Link |
| :--- | :--- | :--- |
| Official Release (Web) | Instant use with zero installation | [prankster-freedom.github.io/Lucivo/en](https://prankster-freedom.github.io/Lucivo/en/) |
| Official Release (ZIP) | 100% offline local viewing | [Latest GitHub Release](https://github.com/prankster-freedom/Lucivo/releases/latest) |
| Official Release (VS Code) | Live preview alongside your editor | [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=miyabitones.lucivo) |
| Preview (Lucivo Canary) | Trying upcoming changes early | [prankster-freedom.github.io/Lucivo/preview](https://prankster-freedom.github.io/Lucivo/preview/) |

1. **Open a document**: Drag and drop a Markdown file (`.md` / `.markdown` / `.txt`), a folder, or a public URL (including GitHub `blob` / `tree` URLs) onto the window, or use the **Open** menu (Web Edition also converts `.pdf` files).
2. **Choose mode & style**: Switch between **Fast Mode** and **Visual Mode** in the header, then pick a design style, color tone, and layout.
3. **Present or print**: Click **Present** (or press `P`) for full-screen Stage Show, or use **Save** to download Markdown or print/save as PDF.

> [!TIP]
> Officially supported browsers are Google Chrome, Microsoft Edge, and Safari. See [Operations, Settings, Shortcuts & Editions Guide](public/manual/operations.en.md#6-feature-comparison-by-edition) for detailed edition differences and limitations.

## Capabilities Overview

See the [User Manual](public/manual/README.en.md) for complete specifications, syntax details, and shortcuts.

### Supported Diagrams

All diagrams render client-side inside the browser (see [Complete Guide to Diagrams](public/manual/diagrams.en.md) for the full UML / SysML / SysML-Lite / C4 / Business / UX / Engineering matrix and notation details).

| Category / Notation | Supported Diagrams | Highlights & Notes |
| :--- | :--- | :--- |
| **Mermaid** (v12.4.1) | Flowchart, Sequence, State, Class, ER, Requirement, Gantt, Timeline, Kanban, Mind Map, User Journey, Quadrant, Pie, XY Chart, Sankey, Architecture, Block, Packet, C4, custom `gitGraph`, etc. | All editions. Selected types support edge curve switching and drag-based manual layout (hybrid save) |
| **PlantUML** | Use Case & Package diagrams (direct rendering), Sequence diagrams (Mermaid conversion assist) | All editions. Package diagrams support manual layout. Other types display as code blocks with a notice |
| **Structurizr DSL** | All 7 C4 views (System Landscape, System Context, Container, Component, Deployment, Dynamic, Filtered) | **Web Edition & VS Code Extension**. Multi-view switching, drill-down, expression filters, manual layout, full-view printing |
| **Git Command Graph** (`git-graph`) | Commit DAG animation from `git` command sequences in shell code blocks | 1 command = 1 animated step; blank-line phases expand to static snapshots when printing |
| **Math & Math Plots** | KaTeX TeX math (prose & diagram labels) plus automatic $y = f(x)$ plots | Visual Mode overlays up to 4 explicit/piecewise functions with optional domains |
| **Directory Trees** | `tree` / `filetree` / `dirtree` or box-drawing directory structures | Auto-converted to iconized trees with right-aligned inline comments |

- Every diagram card provides 4-stage scaling (`Fit` / `1:n` / `n:1` / `100%`), `Expand` modal, drag-to-pan, `Ctrl` + wheel zoom (25%–400%), and `SVG` / high-res `PNG` export.

### Markdown, Math & Extensions

- Supports CommonMark / GFM (tables, task lists, syntax highlighting), YAML Front Matter, TeX math (KaTeX), GitHub Alerts (5 types), GFM footnotes, emoji shortcodes, and auto-formatting on load.
- Details: [Markdown, Math & Extensions Guide](public/manual/markdown.en.md)

### Visual Mode, Presentations & Printing

- **Visual Mode**: 16 design styles, 38 color tones, 5 layouts (Slide 16:10, Vertical Scroll, A4 Portrait 1-col / 2-col, A4 Landscape 2-col), and auto-promoted templates (cover, TOC, key-point/KPI/roadmap/comparison cards, step flows, glossaries, statements).
- **Presentations**: Full-screen **Stage Show** (sequential reveal, auto-advance, overview, optical pointer, circular magnifier, Q&A curtain) and Web-only 3D **Museum Walk**.
- **Print / PDF**: Removes UI chrome and prints 1:1 with the active Visual layout in A4 Portrait or Landscape.
- Details: [Visual Mode, Stage Presentation & Printing Guide](public/manual/visual-and-stage.en.md)

### Viewing, Editing, PDF Conversion & Sharing

- **Workspace**: `Split` / `Canvas` / `Code` views, read-only lock, lightweight syntax highlighting & color picker, cross-folder full-text search, and external file auto-reload (Chromium).
- **PDF to Markdown (Web & VS Code)**: Extracts reliable text and crops low-confidence/figure regions to JPEG XL (default) or lossless WebP, with page-range / `/PageLabels` selection and OCR metadata.
- **Sharing & Shortcuts**: Full URL parameter state sharing (`?url=`, `mode`, `style`, `tone`, `layout`, etc.) and keyboard shortcuts for viewing and presenting.
- Details: [Operations, Settings, Shortcuts & Editions Guide](public/manual/operations.en.md)

## Samples

The Web Edition loads samples directly from GitHub, while the Standalone Edition (ZIP) bundles them for offline use.

<p align="center">
  <img src="doc/images/readme/thumb-visual.en.png" alt="Visual Mode Sample (Light)" width="24%">
  <img src="doc/images/readme/thumb-notation.en.png" alt="Notation Sample (Split, Light, Math)" width="24%">
  <img src="doc/images/readme/thumb-structurizr.en.png" alt="C4 Model Sample — Structurizr DSL (Visual Mode, Light)" width="24%">
  <img src="doc/images/readme/thumb-color-museum.en.png" alt="Color Museum (Museum Walk, Dark)" width="24%">
</p>

| Sample | Contents |
| :--- | :--- |
| [visual-sample.en.md](public/samples/visual-sample.en.md) | Visual Mode cover, section templates, tables, light effects, and Stage Show |
| [notation_sample.en.md](public/samples/notation_sample.en.md) | Markdown & Mermaid notation reference (major diagrams, math, callouts, footnotes, emoji) |
| [plantuml-usecase-sample.en.md](public/samples/plantuml-usecase-sample.en.md) / [plantuml-package-sample.en.md](public/samples/plantuml-package-sample.en.md) | PlantUML Use Case & Package diagrams (with manual layout) |
| [sample-Structurizr.en.md](public/samples/sample-Structurizr.en.md) | Structurizr DSL C4 model (multi-view switching & drill-down; Web Edition only) |
| [color-museum-sample.en.md](public/samples/color-museum-sample.en.md) | Color Museum showcase (designed for Dark Museum Walk) |

## Security & Privacy

- **100% Client-Side / Local Processing**: Loaded Markdown files and converted PDFs are never sent to external servers. Generated HTML is sanitized with DOMPurify and Mermaid runs in `securityLevel: strict`.
- **Usage Analytics (Web Edition Only)**: Uses Google Analytics (via Google Tag Manager) solely to record fixed UI feature identifiers and distribution channel—filenames, URLs, and document contents are never transmitted. You can opt out anytime in **Settings**. Standalone (ZIP) and VS Code Extension editions include zero analytics code.
- Details & known limitations: [Operations, Settings, Shortcuts & Editions Guide](public/manual/operations.en.md#7-security-privacy--known-limitations)

## Developer Documentation

### Documentation Structure

New features and specification updates follow the [Product Concept](doc/1.SRS.md#11-プロダクトコンセプト) (prioritizing speed in Fast Mode and exhibition/presentation quality in Visual Mode).

| Topic | Document |
| :--- | :--- |
| User Manual (End-User Reference) | [public/manual/README.en.md](public/manual/README.en.md) |
| Product Concept & Requirements (FR / NFR) | [doc/1.SRS.md](doc/1.SRS.md) |
| System Architecture & Key Design Decisions | [doc/2.ARCHITECTURE.md](doc/2.ARCHITECTURE.md) |
| Detailed Feature Design Notes (with implementation notes) | [doc/3.sw_design_notes/](doc/3.sw_design_notes/README.md) |
| Test Specifications & Verification (TC) | [doc/4.test_spec/](doc/4.test_spec/README.md) |
| Change Request Management (CR) | [doc/6.change_request/](doc/6.change_request/README.md) |
| Visual Mode Design Specs & Vector Assets | [doc/0.DTP/](doc/0.DTP/README.md) |

## License

Licensed under the [MIT License](LICENSE). See [public/THIRD_PARTY_LICENSES.txt](public/THIRD_PARTY_LICENSES.txt) for licenses of bundled libraries and fonts.

## Release Notes

The two most recent releases are listed below. For the complete version history, see [release-notes.en.md](release-notes.en.md).

### 1.14.0 (2026-12-27)

- feat(vscode): Added bidirectional scroll and position sync between the VS Code text editor and the Lucivo preview, including jumping to the corresponding source line from the preview
- feat(vscode): Unified the VS Code Extension under a single extension ID so you can switch between Stable and Pre-Release versions directly from the marketplace
- fix(pdf2md): Reduced excessive full-page image fallbacks and garbled-text false positives on technical manuals, and added nested table-of-contents formatting, ordered-list start-number preservation, heading-level normalization, and repeated header/footer removal
- fix(visual): Fixed page-break shifts caused by zoom level in paginated layout, removed automatic numbering on headings without leading numbers, and fixed an issue where the "Minimalism" style failed to load on initial open in the VS Code Extension
- fix(core): Fixed URL shortcodes splitting autolinks and resolved edge-case calculation and rendering bugs across diagrams and view layouts
- doc(manual): Streamlined the README into a concise overview and organized detailed usage guides and syntax references into a dedicated User Manual

### 1.13.0 (2026-12-26)

- feat(pdf2md): Added an option to choose between document page labels and physical page numbers when specifying a page range for PDFs with front matter
- feat(pdf2md): Moved the extracted PDF image format option (JPEG XL / WebP) into the conversion dialog and added matching support in the VS Code Extension settings
- fix(pdf2md): Fixed missing pages and excessive full-page image fallbacks during PDF conversion, and improved stability for large PDFs
- fix(ui): Pinned modal headers and close buttons while scrolling and fixed line wrapping in conversion progress counters
