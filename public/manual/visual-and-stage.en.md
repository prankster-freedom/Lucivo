---
title: Visual Mode, Stage Presentation & Printing Guide — Lucivo User Manual
description: Details on Visual Mode (16 styles, 38 color tones, 5 layouts, auto-promoted templates, effects), Stage Show, Museum Walk (Web), and Printing / PDF Export.
tags: ["Lucivo", "User Manual", "Visual Mode", "Stage Show", "Museum Walk", "Printing"]
---

# Visual Mode, Stage Presentation & Printing Guide

- **Language**: [日本語](visual-and-stage.md) | English
- **Index**: [User Manual Index](README.en.md) | [README.en.md](../../README.en.md)

Switch seamlessly between **Fast Mode** for daily technical reading and **Visual Mode** for talks, exhibitions, and handouts—plus full-screen presentations and clean print/PDF export from standard Markdown.

---

## 1. Visual Mode

Activating Visual Mode reveals the style bar with **16 design styles**, **38 color tones**, and **5 page layouts** (sample: [visual-sample.en.md](../samples/visual-sample.en.md)).

### 1.1 All 16 Design Styles

Selecting a style automatically applies its recommended appearance (Light or Dark); manual theme overrides persist until another style is chosen. Keys `1`–`7` switch directly to the first 7 styles during normal viewing.

| # | Style Name | URL `style` ID | Default Theme | Highlights |
| :-: | :--- | :--- | :---: | :--- |
| 1 | Minimalism | `minimalism` (default) | Light | JXL texture pack, IBM Plex Sans JP heading font (Web) |
| 2 | Neumorphism | `neumorphism` | Light | Soft extruded surfaces, JXL texture pack |
| 3 | 2-Tier Cards | `cards` | Light | Color-capped two-tier infographic cards |
| 4 | Cyberpunk | `cyberpunk` | Dark | High-contrast luminous accents, JXL texture pack |
| 5 | Deco Gold | `deco` | Light | Art Deco sunburst geometry, serif heading font (Web) |
| 6 | Pastel Shapes | `shapes` | Light | Borderless pastel gradient shapes |
| 7 | Glassmorphism | `glassmorphism` | Dark | Frosted translucent surfaces, JXL texture pack |
| 8 | Neon Horizon | `synthwave` | Dark | Horizon grid with neon outlines |
| 9 | Bento Grid | `bento` | Light | Modular bento card grid, JXL texture pack |
| 10 | Swiss Grid | `swiss` | Light | Sharp-cornered Swiss typographic grid with red accent |
| 11 | Cottagecore | `cottagecore` | Light | Warm botanical palette, JXL texture pack |
| 12 | Editorial Cream | `editorial` | Light | Magazine editorial tone, serif heading font (Web) |
| 13 | Hinoki & Linen | `japandi` | Light | Harmonized Japanese-Scandinavian minimalism, JXL texture pack |
| 14 | Pixel Art | `pixel` | Light | Crisp retro pixel aesthetic, JXL texture pack |
| 15 | Washi & Seal | `wabisabi` | Light | Subtle washi paper texture, JXL texture pack |
| 16 | Vibrant Circles | `circles` | Light | 5-color circles & dotted connectors, rounded heading font (Web) |

- **Color Tones**: Choose from `default` (style native) plus 37 curated tones (**38 total**). Fast Mode provides 4 accent palettes (Cobalt, Emerald, Amber, Royal).

### 1.2 5 Purpose-Built Layouts (`layout`)

| Layout | URL `layout` ID | Best For |
| :--- | :--- | :--- |
| Slide (16:10) | `slide` (default) | One chapter per page, large typography, vertically centered for talks |
| Vertical Scroll | `scroll` | Continuous reading on desktop & mobile (auto 2-column for long prose chapters at ≥1600px) |
| A4 Portrait Booklet (1-col) | `a4-portrait-1col` | 10:16 paginated documents, proposals, and reading handouts |
| A4 Portrait Booklet (2-col) | `a4-portrait-2col` | 10:16 paginated dense specifications and technical handouts |
| A4 Landscape Booklet (2-col) | `a4-landscape-2col` | 16:10 paginated landscape handouts rich in tables and diagrams |

- All 4 paginated layouts typeset against fixed reference dimensions and scale proportionally, guaranteeing identical line breaks, column splits, and pagination across PC, tablet, mobile, and print. Per-page scale (`Fit` / `1:n` / `n:1`) is selectable.

### 1.3 Auto-Promoted Section Templates

Lucivo analyzes each `h2` chapter's natural Markdown structure and promotes it automatically:

| Template / Modifier | Auto-Detection Pattern |
| :--- | :--- |
| **Cover & Interactive TOC** | Generated from Front Matter and headings; chapters 3–15 receive a clickable TOC slab |
| **Lead** | 1–2 short paragraphs (≤160 chars total) |
| **Key-Point Cards** | Flat short bullet list (2–6 items), further enhanced by 4 automatic modifiers:<br>• **KPI Metrics Cards**: numeric/metric headings (≤20 chars)<br>• **Timeline / Roadmap**: all items start with dates, phases, or versions<br>• **Before / After Pair Cards**: contrasting 2-item problem/solution pair<br>• **Hero Card**: items prefixed with `★` / `☆` highlighted as solid focal cards (marker hidden) |
| **Text + Diagram Split** | Prose + 1 diagram automatically laid out side-by-side with hover/tap term-to-node highlighting |
| **Step Flow** | Flat short numbered list (2–8 items) promoted to a connected horizontal step flow |
| **Glossary (Definition Grid)** | `**Term** — Description` lists (2–12 items) formatted as a 2-column definition card grid |
| **Statement** | Short blockquote (1–3 paragraphs, ≤240 chars; excludes GitHub Alerts) |

### 1.4 Visual Effects

- **Signal Light**: Luminous pulses flow along diagram edges and step connectors (toggleable in header; respects `prefers-reduced-motion`).
- **Spotlight**: Click any key-point card, step item, or `STAGE nn` badge to dim surroundings and focus attention (`Esc` to clear).
- **Ambient Gradients & Organic Motion**: Optional layered background/foreground motion toggleable in **Settings** (off by default).

---

## 2. Stage Show (Full-Screen Presentation)

Click **Present** (or press `P`, or open with `?present=stage`) to present each chapter as a full-screen 16:10 scene without rebuilding slides (sample: [stage-demo-sample.en.md](../samples/stage-demo-sample.en.md)).

- **Sequential Reveal**: Step through key-point cards and numbered steps one by one.
- **Auto-Advance Loop (`A`)**: Unattended exhibition booth loop (2.4s per item / 7s per scene) with a subtle ambient pulse upon returning to the cover.
- **Overview Light Table (`O`)**: Thumbnail grid of all scenes for instant keyboard/click jumping.
- **Optical Pointer (`L`)**: Cursor-tracking spotlight that dims surrounding content.
- **Circular Magnifier (`M`)**: Smooth edge-blended circular loupe (`1` / `2` / `3` for 30% / 45% / 60% diameter; mutually exclusive with pointer).
- **Intermission / Q&A Curtain (`B` / `Q`)**: Branded standby screen with clickable chapter-jump pills.
- **Structurizr View Switching (`[` / `]`)**: Cycle C4 views live during a presentation.
- See [Operations & Shortcuts Guide](operations.en.md#52-during-stage-show) for the full shortcut list.

---

## 3. Museum Walk (Web Edition Only)

Launch from the **Present ▾** menu or `?present=museum-walk` to walk through your document as a 3D architectural gallery with entry gates, diagram halls, and quote alcoves (samples: [color-museum-sample.en.md](../samples/color-museum-sample.en.md) / [museum-walk-sample.en.md](../samples/museum-walk-sample.en.md)).

- Supports both desktop and touch gestures (`Ctrl` + wheel, `+` / `-` / `0`, or pinch to step closer to exhibits).
- Adjust rendering weight across 4 levels via **Settings** or `?museum-light=1`–`4`.

---

## 4. Printing & PDF Export

Select **Save → Print / Save as PDF…** (or `Ctrl+P` / `Cmd+P`) to produce clean handouts with all UI chrome removed (Web and Standalone editions; hidden in VS Code Extension due to Webview constraints).

- **Visual Mode**: Matches the active layout (`Slide`, `Vertical Scroll`, and `A4 Landscape 2-col` print in **A4 Landscape**; `A4 Portrait 1-col / 2-col` print in **A4 Portrait**) with 1:1 pagination parity.
- **Fast Mode**: Prints continuously in **A4 Portrait** specification format.
- **Pagination & Diagrams**: Prevents orphaned headings, expands all Structurizr views in the workspace, and renders blank-line-separated `git-graph` phases as static snapshots. The window title (`filename - Lucivo`) becomes the default PDF filename.
