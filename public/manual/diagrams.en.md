---
title: Complete Guide to Diagrams — Lucivo User Manual
description: Support matrix for UML, SysML, SysML-Lite, C4, business, product planning, UX, and engineering diagrams, plus detailed references for Mermaid, PlantUML, Structurizr DSL, git-graph, and math plots.
tags: ["Lucivo", "User Manual", "Mermaid", "PlantUML", "Structurizr", "UML", "SysML", "C4"]
---

# Complete Guide to Diagrams

- **Language**: [日本語](diagrams.md) | English
- **Index**: [User Manual Index](README.en.md) | [README.en.md](../../README.en.md)

Lucivo renders all supported diagrams entirely inside the browser with zero external server uploads. This guide summarizes support status across domains and standards, followed by notation-level coverage for Mermaid, PlantUML, Structurizr DSL, `git-graph`, and math plots.

---

## 1. Support Matrix by Domain and Standard

Legend: **◎ Direct Rendering** (with Lucivo-specific optimizations / manual layout) / **○ Direct Rendering** (standard) / **△ Conversion Assist or Alternative** / **— Not Supported**

### 1.1 UML (Unified Modeling Language)

| Diagram Type | Mermaid | PlantUML | Structurizr DSL | Recommended Notation & Notes |
| :--- | :---: | :---: | :---: | :--- |
| Class Diagram | ◎ | — | — | Mermaid `classDiagram` (edge curve switching & manual layout supported). PlantUML class diagrams fall back to code blocks |
| Sequence Diagram | ◎ | △ | — | Mermaid `sequenceDiagram` recommended. PlantUML sequence diagrams offer one-click conversion to Mermaid when no unsupported syntax is present |
| State Machine Diagram | ◎ | — | — | Mermaid `stateDiagram` / `stateDiagram-v2` (edge curve switching & manual layout supported) |
| Use Case Diagram | — | ◎ | — | PlantUML (`plantuml` / `puml`) rendered directly in the browser (Mermaid has no standard use case diagram) |
| Package Diagram | — | ◎ | — | PlantUML (`plantuml` / `puml`) rendered directly in the browser (multi-level nesting & manual layout supported) |
| Activity Diagram | △ | — | — | Use Mermaid `flowchart` as an alternative. PlantUML activity diagrams fall back to code blocks |
| Component Diagram | △ | △ | ◎ | Use Structurizr DSL Component views (Web Edition), or PlantUML package diagrams (`component`) / Mermaid `flowchart` |
| Deployment Diagram | — | — | ◎ | Use Structurizr DSL `deployment` views (Web Edition) |
| Object / Timing / Communication Diagrams | — | — | — | No dedicated notation (use Mermaid `flowchart` / `sequenceDiagram` as alternatives) |

### 1.2 SysML / SysML-Lite (Systems Engineering)

Lucivo does not include a dedicated SysML / SysML-Lite parser, but most common diagrams can be authored using supported Mermaid, PlantUML, and Structurizr DSL notations.

| Diagram Type | Status | Recommended Notation in Lucivo |
| :--- | :---: | :--- |
| Requirement Diagram | ○ | Mermaid `requirementDiagram` (direct rendering) |
| Use Case Diagram | ◎ | PlantUML use case diagram (direct rendering) |
| Package Diagram | ◎ | PlantUML package diagram (direct rendering & manual layout) |
| Sequence Diagram | ◎ | Mermaid `sequenceDiagram` (direct rendering; PlantUML conversion assist available) |
| State Machine Diagram | ◎ | Mermaid `stateDiagram-v2` (edge curve switching & manual layout) |
| Block Definition / Internal Block Diagram (BDD / IBD) | △ | No dedicated syntax; use Mermaid `block-beta`, `classDiagram`, `architecture-beta`, or Structurizr DSL (Web Edition) |
| Activity Diagram | △ | No dedicated syntax; use Mermaid `flowchart` |
| Parametric Diagram | — | Not supported (supplement with KaTeX math expressions and math plots) |

### 1.3 C4 Model (Software Architecture)

| Diagram Type | Structurizr DSL (Web) | Mermaid | Recommended Notation & Notes |
| :--- | :---: | :---: | :--- |
| System Landscape | ◎ | ○ | Structurizr DSL (multi-view switching, drill-down, manual drag layout). Mermaid `C4Context` family also renders |
| System Context | ◎ | ○ | Structurizr DSL `systemContext` (recommended) / Mermaid `C4Context` |
| Container | ◎ | ○ | Structurizr DSL `container` (recommended) / Mermaid `C4Container` |
| Component | ◎ | ○ | Structurizr DSL `component` (recommended) / Mermaid `C4Component` |
| Dynamic (Runtime Flow) | ◎ | ○ | Structurizr DSL `dynamic` (ordered steps & parallel `{ ... }` blocks) / Mermaid `C4Dynamic` |
| Deployment (Infrastructure) | ◎ | ○ | Structurizr DSL `deployment` / Mermaid `C4Deployment` |
| Filtered (Diff / Perspective) | ◎ | — | Structurizr DSL `filtered` (tag-based include / exclude) |
| Code (Class Details) | — | ◎ | Use Mermaid `classDiagram` for the C4 Code level (out of scope for Structurizr DSL) |

### 1.4 Engineering, Data Modeling & DevOps

| Diagram Type | Status | Notation & Highlights |
| :--- | :---: | :--- |
| Flowchart (Process / Business Flow) | ◎ | Mermaid `flowchart` / `graph` (edge curve switching & manual layout) |
| Entity-Relationship Diagram (ERD) | ◎ | Mermaid `erDiagram` (manual layout supported) |
| Cloud / System Architecture | ○ | Mermaid `architecture-beta`, `block-beta`, Structurizr DSL (Web Edition) |
| Network Packet Diagram | ○ | Mermaid `packet-beta` |
| Git Branch & Commit History | ◎ | Mermaid `gitGraph` (Lucivo custom SVG engine) and `sh git-graph` (command-sequence animation) |
| Directory Tree | ◎ | `tree` / `filetree` / `dirtree` or box-drawing trees (see [Markdown Guide](markdown.en.md#7-directory-trees)) |
| Math & Explicit Function Plots | ◎ | KaTeX TeX math + automatic Visual Mode math plots ($y = f(x)$) |

### 1.5 Business, Product Planning, UX Design & Project Management

| Diagram Type | Status | Notation & Highlights |
| :--- | :---: | :--- |
| Gantt Chart | ○ | Mermaid `gantt` |
| Timeline | ○ | Mermaid `timeline` |
| Kanban Board | ○ | Mermaid `kanban` |
| Mind Map | ○ | Mermaid `mindmap` |
| User Journey Map (UX) | ○ | Mermaid `journey` |
| Quadrant Chart | ○ | Mermaid `quadrantChart` |
| Pie Chart | ○ | Mermaid `pie` |
| XY Chart (Bar / Line) | ○ | Mermaid `xychart-beta` |
| Sankey Diagram | ○ | Mermaid `sankey-beta` |
| Radar Chart / Treemap | ○ | Mermaid v12 `radar-beta` / `treemap-beta` |

---

## 2. Mermaid Details

Lucivo bundles **Mermaid v12.4.1** with `securityLevel: 'strict'` across all editions.

### 2.1 Supported Diagram Types & Lucivo Enhancements

All standard Mermaid v12.4.1 diagram types inside ```` ```mermaid ```` blocks are rendered, with Lucivo-specific enhancements for major types:

| Diagram Type | Lucivo Enhancements |
| :--- | :--- |
| `flowchart` / `graph` | 16 Visual styles, edge curve toggle (default: Step), manual layout & hybrid persistence, label collision avoidance, TeX math in labels |
| `sequenceDiagram` | Dedicated Visual Mode styling, Dark theme contrast guarantee, TeX math in labels |
| `stateDiagram` / `stateDiagram-v2` | 16 Visual styles, edge curve toggle (default: Smooth), manual layout & hybrid persistence, label/note collision avoidance |
| `classDiagram` | Edge curve toggle (default: Step), manual layout & hybrid persistence, edge label collision avoidance & multi-row wrapping |
| `erDiagram` | Manual layout & hybrid persistence, edge label collision avoidance & multi-row wrapping (edges fixed to Smooth) |
| `gitGraph` | **Lucivo custom SVG renderer**: fixed lanes with animated/movable right-side pointers and `HEAD` / commit ID toggles |
| `pie` / `quadrantChart` / `gantt` / `journey` / `timeline` / `mindmap` | Theme variable sync, legend/label sizing and padding refinements (e.g., donut style for `pie` in Visual Mode) |
| Other v12 types (`requirementDiagram`, `architecture-beta`, `block-beta`, `packet-beta`, `kanban`, `sankey-beta`, `xychart-beta`, `C4*`, etc.) | Standard Mermaid v12.4.1 rendering with Lucivo color tokens |

### 2.2 Per-Diagram Edge Curve Switching

Supported for **`flowchart`, `stateDiagram`, and `classDiagram`**. Switch individually from the card toolbar (kept for the session; original Markdown is untouched):

- **Smooth** (default for `stateDiagram`)
- **Step** (default for `flowchart` and `classDiagram`)
- **Straight**

### 2.3 Manual Layout Adjustment & Two-Layer Persistence

Supported for **`flowchart`, `stateDiagram`, `classDiagram`, and `erDiagram`**. Drag nodes or cluster headers and adjust edge waypoints directly in the preview or Expand modal (bidirectionally synced).

Layouts can be saved and restored via:

1. **Inline comment**: `%% lucivo-layout: {"v":1,"nodes":{...},"edges":{...}}` appended safely inside the fence.
2. **External sidecar JSON**: via fence attributes `layout=<path>` / `id=<diagramId>` (defaults to `<stem>.lucivo-layout.json`, supporting single or bundled diagrams).

---

## 3. PlantUML Details

Recognizes ```` ```plantuml ```` and ```` ```puml ```` code blocks across all editions (Web, Standalone ZIP, VS Code Extension) with 100% client-side processing.

### 3.1 Direct Rendering (2 Diagram Types)

#### Use Case Diagram
- **Supported syntax**: `@startuml` / `@enduml` (optional), `title`, `left to right direction` / `top to bottom direction`, comments (`'` and `/' ... '/`), `actor` / `:Actor:`, `usecase` / `(Use Case)`, `as` aliases, stereotypes `<<...>>`, inline colors `#...`, nested containers (`rectangle`, `package`, `boundary`, `node`, `cloud`, `database`), relationships (solid/dashed, arrows/generalization, direction hints, labels), and notes (`note ... of`, floating notes).
- **Unsupported directives**: `skinparam`, `!include`, `!theme`, `hide`, `show`, `scale`, `header`, `footer`, `legend`, etc. are safely skipped without stopping rendering, listed under a discreet warning badge with line numbers.
- **Limitation**: Manual layout adjustment is not supported for use case diagrams.

#### Package Diagram
- **Supported syntax**: Multi-level nested containers (`package`, `namespace`, `folder`, `frame`, `node`, `cloud`, `database`, `rectangle`), contained elements (`class`, `interface`, `abstract`, `enum`, `component`, `artifact`, `file`, `entity`, `object`, `card`, `collections` — pure class detail diagrams with member bodies are excluded), relationships (dependency, association, generalization, realization, aggregation, composition, direction hints, labels), and notes.
- **Manual layout & two-layer persistence**: Drag elements or package headers (moving descendants together and auto-resizing parent boundaries), edit edge waypoints, reset layout, sync with Expand modal, and save via inline comment (`' lucivo-layout: {...}` before `@enduml`) or external sidecar JSON.

### 3.2 Mermaid Conversion Assist (Sequence Diagrams)

When a PlantUML sequence diagram is detected, Lucivo automatically checks Mermaid compatibility:

- **Zero unsupported syntax**: Displays a banner with a **"Convert to Mermaid"** button. Clicking it (after confirming edit-mode switch if read-only) converts the block into a ```` ```mermaid ```` `sequenceDiagram` and renders it immediately.
- **One or more unsupported constructs**: Does not convert; shows a warning banner with a collapsible list of line numbers (`L<n>`) and reasons alongside the code block.
  - Examples of unsupported syntax: `skinparam`, `!include`, `group`, `ref over`, `box`, `create` / `destroy`, `return`, `boundary` / `control` / `entity` / `database` / `collections` / `queue`, parameterized `autonumber`, delays `...` / spacing `|||`, colored arrows, participant stereotypes/colors.

### 3.3 Other PlantUML Diagrams (Safe Fallback)

Other PlantUML blocks (class detail diagrams, state diagrams, activity diagrams, etc.) are never treated as errors; they render as syntax-highlighted code blocks with a discreet notice banner.

---

## 4. Structurizr DSL (C4 Model) Details (Web Edition)

Parses and renders [Structurizr DSL](https://docs.structurizr.com/) (```` ```structurizr ```` / ```` ```structurizr-dsl ````) completely client-side with zero server communication.

- **Edition support**: **Web Edition only** (Standalone ZIP and VS Code Extension display a syntax-highlighted code block with a notice).
- **Supported views (all 7 view types)**:
  1. `systemLandscape`
  2. `systemContext`
  3. `container`
  4. `component`
  5. `deployment` (`deploymentEnvironment`, `deploymentNode`, `infrastructureNode`, `softwareSystemInstance`, `containerInstance`, `deploymentGroup`)
  6. `dynamic` (ordered steps, parallel `{ ... }` blocks, nested blocks)
  7. `filtered` (`filtered <baseKey> <include|exclude> <tags>`)
- **Key capabilities**:
  - **Multi-view switching & drill-down**: Switch views within a workspace, click elements with child views to zoom in, and return via breadcrumbs. Use `view=<key>` on the code fence to set the initial view.
  - **Implied relationships**: Automatically inferred from lower-level relationships (`!impliedRelationships true|false`).
  - **Expression filters & directives**: Element/relationship expressions (`&&` / `||`), `!identifiers` (`flat` / `hierarchical`), `!const` / `!constant` / `!var`, `!element(s)` / `!relationship(s)`, `!include` / `!docs` / `!adrs`, and offline built-in `default` theme.
  - **Manual positioning & `workspace.json`**: Automatic ELK layout plus interactive element dragging, reset, `layout=<workspace.json>` loading, and `workspace.json` export.
  - **Stage Show & Printing**: Switch views during presentations with `[` / `]`. Printing automatically outputs every view in the workspace.
- **Unsupported syntax & external themes**: External URL themes and unsupported directives are safely skipped and listed in a warning badge.

---

## 5. Git Command Sequence Graph (`git-graph`) Details

Add `git-graph` to a shell code block info string (`sh` / `bash` / `zsh` / `shell` / `console`, e.g., ```` ```sh git-graph main=master ````) to animate commit DAGs, branch pointers, and `HEAD` step by step (1 command = 1 step).

- Leading `$ ` prompts are stripped automatically.
- Blank lines split the sequence into static phase snapshots for A4 booklet layouts and printing (leading `# comments` become phase headings).
- Supports playback speeds (0.5x / 1x / 1.5x / 2x) and visibility toggles for `HEAD`, commit IDs, and orphan commits (sample: [notation-extra-17-git-graph.en.md](../samples/notation-extra-17-git-graph.en.md)).

### Supported Commands

| Command | Support | Graph Behavior & Limitations |
| :--- | :--- | :--- |
| `git commit` | Supported | Creates a new commit at `HEAD` and advances the pointer (`--amend` treated as a normal commit) |
| `git branch` | Partial | Branch creation and `-d` / `-D` / `--delete` deletion (`-m` / `-M` rename and `-f` force-move not supported) |
| `git switch` | Supported | Branch switch, `-c` / `-C` / `--create`, `-d` / `-detach` (detached HEAD), `HEAD~N` / `HEAD^` |
| `git checkout` | Supported | Branch / commit ID switch (including detached HEAD), `-b` / `-B`, `HEAD~N` / `HEAD^` |
| `git merge` | Partial | Fast-forward and 3-way merge, `--ff` / `--no-ff` / `--ff-only` (`--squash` etc. not supported) |
| `git rebase` | Partial | `git rebase <branch>` replays commits while keeping originals as orphans (`-i` / `--onto` not supported) |
| `git reset` | Supported | Moves pointer to `HEAD` / `HEAD~N` / `HEAD^` / branch / commit ID (`--soft` / `--mixed` / `--hard` treated identically) |
| `git cherry-pick` | Partial | Copies the first specified commit (`<id>*`) with a dashed link from source (multiple/range args not supported) |
| `git tag` | Partial | `git tag <name> [commit-id]`, `-a` / `-f` / `-m` (`-d` deletion not supported) |
| `git init` | Auxiliary | Skipped as a step; `-b` / `--initial-branch` sets the initial branch name |
| `git revert` | Unsupported | Skipped with a warning |
| `git fetch` / `pull` / `push` | Unsupported | Remote tracking sync not supported (skipped with a warning) |
| `git add` / `status` / `log` / `diff` / `show` | Out of Scope (Skip) | Silently skipped as non-DAG inspection commands |
| `git restore` / `stash` | Out of Scope | Working-tree/staging operations (skipped with a warning) |

---

## 6. Supplementary Math Plots Details

In **Visual Mode**, explicit single-variable functions ($y = f(x)$, $f(x) = \dots$, or piecewise `\begin{cases} ... \end{cases}`) outside SVG diagrams automatically receive an inline PNG plot alongside the formula (sample: [notation-extra-16-math-plots.en.md](../samples/notation-extra-16-math-plots.en.md)).

- **Multiple curves**: Up to **4 functions** overlaid per block (`aligned`, `align`, `gathered`, `array` supported).
- **Explicit domains**: Append a parenthesized domain (e.g., `(-2\pi \le x \le 2\pi)`, `(x \in [0, 10])`); otherwise determined automatically with discontinuity breaks (e.g., `tan`).
- **Supported functions & constants**: `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh`, `sec`, `csc`, `cot`, `sqrt`, `cbrt`, `abs`, `exp`, `ln`, `log` (including `\log_b`), `floor` / `\lfloor..\rfloor`, `ceil` / `\lceil..\rceil`, `sign`, `relu`, `sigmoid`, `erf`, `sinc`, 2-arg `max` / `min`, constants `pi`, `e`.
- **Exclusions**: Definite integrals, summations, limits, matrices, derivatives, text subscripts, and math inside Mermaid SVG labels are excluded.

---

## 7. Common Diagram Card Controls

Every diagram card (Mermaid, PlantUML, Structurizr DSL, GitGraph) shares the same top-right toolbar:

| Control | Description |
| :--- | :--- |
| **4-Stage Scale Modes** | `Fit` (fit width & height, default), `1:n` (fit width), plus `n:1` (fit height) and `100%` (actual size) in the `▾` dropdown |
| **Expand Modal (`Expand`)** | Full-size modal viewer supporting scale modes, Structurizr view switching/drill-down, and bidirectional manual layout editing |
| **Drag-to-Pan** | Left-drag scrollable diagrams freely (disabled during Stage Show) |
| **Continuous Zoom** | `Ctrl` + mouse wheel over a diagram zooms **25%–400%** around the cursor (reset by clicking any scale mode button) |
| **Export** | Download styled `SVG` (vector) or high-resolution `PNG` |
