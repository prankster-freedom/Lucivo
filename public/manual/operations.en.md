---
title: Operations, Settings, Shortcuts & Editions Guide — Lucivo User Manual
description: Opening files/folders/URLs, URL parameter reference, external file auto-reload, PDF to Markdown conversion, settings, keyboard shortcuts, edition comparison, security, and known limitations.
tags: ["Lucivo", "User Manual", "Operations", "URL Parameters", "PDF to Markdown", "Shortcuts"]
---

# Operations, Settings, Shortcuts & Editions Guide

- **Language**: [日本語](operations.md) | English
- **Index**: [User Manual Index](README.en.md) | [README.en.md](../../README.en.md)

---

## 1. Opening, Saving & Searching Documents

### 1.1 Single File
- Use **Open → Open File…** or drag and drop `.md`, `.markdown`, or `.txt` files anywhere onto the window.
- Automatically detects UTF-8, UTF-16 BOM, Shift_JIS, EUC-JP, and ISO-2022-JP, normalizing line endings to LF.
- **Save → Save Markdown** downloads a UTF-8 (LF) file without overwriting the original. Opening another file with unsaved edits prompts for confirmation.

### 1.2 Folders & Full-Text Search
- Use **Open → Open Folder…** or drop a folder to browse all Markdown files in the left sidebar (excludes hidden folders and `node_modules`; up to 2,000 files, 12 levels deep).
- Resolves relative images, relative `.md` links, and heading anchors (`#…`) against the active document.
- Includes **cross-folder full-text search** in the sidebar; clicking a match opens the file and highlights the target location.

### 1.3 Public URLs & GitHub Links
- Open public `http://` or `https://` Markdown files via `?url=<URL>` (or `#url=`), URL drag-and-drop, or the welcome screen URL input.
- **GitHub URLs**: `github.com/.../blob/...` URLs automatically resolve to raw content (with relative images/links), and `github.com/.../tree/...` URLs open as a browsable sidebar folder (supporting branch names containing slashes).

### 1.4 External File Auto-Reload (Chromium Browsers)
- On Chromium-based browsers (Chrome, Edge) using the File System Access API, local files edited externally are detected on window focus and every 2 seconds.
- Unedited files reload automatically while preserving scroll position; edited files prompt via a confirmation modal and notification bar (toggleable in **Settings**).

### 1.5 Split View & Sync
- Switch between `Split`, `Canvas` (preview only), and `Code` (editor only) in the header.
- Drag the divider in `Split` view to adjust pane ratio (20%–80%, persisted), with bidirectional heading-level cursor/preview synchronization.

---

## 2. URL Parameters Reference

Specify and share view states via `?` query parameters (startup also accepts `#` hashes; `?` takes precedence). UI changes automatically sync to the address bar without adding browser history entries.

| Parameter | Valid Values | Default & Notes |
| :--- | :--- | :--- |
| `url` | Public `http://` or `https://` URL | Markdown file or GitHub `blob` / `tree` URL |
| `mode` | `fast` / `visual` | Default: `fast` |
| `theme` | `light` / `dark` | Default: `light` (overrides style default theme at startup) |
| `style` | `minimalism`, `neumorphism`, `cards`, `cyberpunk`, `deco`, `shapes`, `glassmorphism`, `synthwave`, `bento`, `swiss`, `cottagecore`, `editorial`, `japandi`, `pixel`, `wabisabi`, `circles` | Default: `minimalism`; implies `mode=visual` if `mode` is omitted |
| `tone` | `default` or any of the 37 registered tone IDs | Default: `default` (style native) |
| `view` | `split` / `canvas` / `code` (`editor` alias) | Responsive default (`canvas` below 1024px) |
| `layout` | `slide` / `scroll` / `a4-portrait-1col` / `a4-portrait-2col` / `a4-landscape-2col` | Default: `slide`; non-default value implies `mode=visual` |
| `lang` | `ja` / `en` | Web Edition redirects to `/ja/` or `/en/` |
| `present` | `stage` / `museum-walk` (Web only) | Auto-launches presentation after initial render, then removed from URL |
| `museum-light` | `1` / `2` / `3` / `4` | Museum Walk rendering weight (1: crisp to 4: lightest) |

---

## 3. PDF to Markdown Conversion (Web & VS Code Extension)

Extracts reliable text regions into Markdown while safely cropping scanned pages, garbled fonts, complex math/tables, and figures as lossless images—100% locally with zero server uploads.

- **How to run**:
  - **Web Edition**: **Open → Convert PDF to Markdown…** or drop a `.pdf` file. Runs in parallel Web Workers with progress and cancellation, previews immediately as a virtual folder, and exports Markdown + images + `metadata.json` as a ZIP via **Save → Save Conversion Result (ZIP)**.
  - **VS Code Extension**: Run **`Lucivo: Convert PDF to Markdown & Open`** from the Command Palette or Explorer context menu; outputs to `<stem>_md/` and opens both editor and preview.
- **Page range & numbering**: Leave blank for all pages or specify ranges like `1-3, 5`. For PDFs with `/PageLabels`, toggle between **document page labels** and **physical page numbers**.
- **Image format**: Choose **JPEG XL (`.jxl`, default)** or **lossless WebP (`.webp`)** (pure vector figures export as `.svg`). Cropped `<img>` tags include OCR handoff attributes (`data-ocr-status`, `data-reason`, `data-page`, `data-bbox`) paired with `metadata.json` (IR v1.0).

---

## 4. Settings Reference

### 4.1 In-App Settings Modal ("More / App Settings")

| Setting | Description |
| :--- | :--- |
| **Markdown Formatting** | Toggle auto-format on load (default: on) or manually format the active document |
| **External File Auto-Reload** | Toggle automatic reload on external edits (default: on, when unedited) |
| **Visual Mode Ambient Effects** | Toggle ambient gradients & organic motion (default: off) |
| **Museum Walk Rendering Weight** (Web only) | `Auto` / `1 Crisp` / `2 Balanced` / `3 Light` / `4 Lightest` |
| **Usage Analytics** (Web only) | Toggle anonymous Google Analytics opt-out (default: on) |
| **Design Style Cache** (VS Code only) | Cache size limit (MB), download all styles, clear cache |
| **About Lucivo…** | Version, MIT & third-party licenses, network transparency, support links |

### 4.2 VS Code Extension Settings

- `lucivo.styleCacheMaxSizeMB`: Style pack cache limit in MB (default `50`; `0` = unlimited)
- `lucivo.pdf2mdImageFormat`: Extracted image format (`"jxl"` default / `"webp"`)
- `lucivo.syncScroll`: Editor-preview scroll sync (`"cursor"` default / `"cursorAndScroll"` / `"off"`)

---

## 5. Keyboard Shortcuts

### 5.1 Normal Viewing (when no input is focused)

| Key | Action |
| :--- | :--- |
| `J` / `]` | Scroll to next chapter |
| `K` / `[` | Scroll to previous chapter |
| `M` | Toggle Fast Mode / Visual Mode |
| `1`–`7` | Switch directly to the first 7 Visual styles (1: Minimalism, 2: Neumorphism, 3: 2-Tier Cards, 4: Cyberpunk, 5: Deco Gold, 6: Pastel Shapes, 7: Glassmorphism) |
| `P` | Start Stage Show presentation |
| `Ctrl` + Wheel (on diagram) | Continuous diagram zoom (25%–400%) |
| `?` | Toggle keyboard shortcuts modal |
| `Esc` | Close modal/menu or clear spotlight |

### 5.2 During Stage Show

| Key / Gesture | Action |
| :--- | :--- |
| `→` / `↓` / `PageDown` / `Space` / `Enter` / Click / Swipe Left | Next item or scene |
| `←` / `↑` / `PageUp` / `Backspace` / Swipe Right | Previous item or scene |
| `Home` / `End` | Jump to first / last scene |
| `A` | Toggle auto-advance loop |
| `O` | Toggle Overview light table (arrow keys + `Enter` to jump) |
| `L` | Toggle optical pointer spotlight |
| `M` | Toggle circular magnifier (`1` / `2` / `3` for 30% / 45% / 60% diameter) |
| `B` / `Q` | Toggle intermission / Q&A standby curtain |
| `T` | Toggle Light / Dark theme |
| `[` / `]` (or `Shift+←` / `Shift+→`) | Switch Structurizr view inside current scene |
| `?` | Toggle shortcuts overlay |
| `Esc` | Close overlay/curtain/overview, or exit presentation |

### 5.3 During Museum Walk (Web Edition)

| Key / Gesture | Action |
| :--- | :--- |
| Scroll / `↑` `↓` `→` `←` / `W` `S` `Space` / Vertical Swipe | Walk forward / backward |
| Drag / Horizontal Swipe | Look around (~100° horizontal arc) |
| `Ctrl` + Wheel / `+` / `-` / `0` / Pinch | Zoom closer / farther / reset distance |
| `G` | Toggle automatic gaze guidance |
| `T` | Toggle Light / Dark theme |
| `R` / `Home` | Return to entrance |
| `Esc` | Exit Museum Walk |

---

## 6. Feature Comparison by Edition

| Feature | Web Edition (GitHub Pages) | Standalone Edition (ZIP) | VS Code Extension |
| :--- | :---: | :---: | :---: |
| Fast & Visual Mode (16 styles, 38 tones, 5 layouts) | Yes | Yes | Yes (on-demand cached style packs) |
| Style-specific heading fonts (Rounded / Serif / IBM Plex Sans JP) | Yes | — (bundled font) | — (bundled font) |
| Mermaid (all types, custom `gitGraph`, `git-graph`, manual layout) | Yes | Yes | Yes |
| PlantUML (Use Case, Package + manual layout, Sequence conversion) | Yes | Yes | Yes |
| Structurizr DSL (all 7 C4 views) | Yes | — (code + notice) | — (code + notice) |
| PDF to Markdown conversion | Yes (live preview & ZIP) | — | Yes (local folder & preview) |
| Stage Show presentation | Yes | Yes | Yes |
| Museum Walk (3D walkthrough) | Yes | — | — |
| Print / PDF export | Yes | Yes | — (Webview limit) |
| Document sources | File, Folder, Public URL, PDF | File, Folder | VS Code editor & custom editor |
| Anonymous usage analytics (GTM / GA4) | Yes (opt-out in Settings) | — (not bundled) | — (not bundled) |

---

## 7. Security, Privacy & Known Limitations

### Security & Privacy
- **100% Client-Side / Local**: Loaded Markdown files and converted PDFs are never uploaded to external servers.
- **Sanitization & Strict Rendering**: Generated HTML is sanitized with DOMPurify, Mermaid runs with `securityLevel: 'strict'`, and math plots use a custom `eval`-free parser.
- **External Network Activity**: Occurs only for (1) Web Edition page/sample loading and optional GTM/GA4 analytics (fixed feature IDs and channel only; opt-out available), (2) user-specified public URL loads, (3) manual "Check for Updates" in Standalone Edition, and (4) on-demand style pack downloads in the VS Code Extension. Standalone ZIP contains zero analytics code.

### Known Limitations
- **Officially Supported Browsers**: Google Chrome, Microsoft Edge (Chromium), and Safari (WebKit).
- **Single Local File Relative Paths**: Dragging a single local `.md` file cannot resolve relative images or links due to browser security; open the containing folder instead.
- **Folder Memory & External Auto-Reload**: Requires the File System Access API (Chromium-based browsers only; Safari falls back to standard file pickers). Chromium browsers re-confirm folder permissions on restart.
- **Multiple Simultaneous Tabs**: Not supported (switch files from the folder sidebar).
- **GitHub `blob` URLs with Slashes in Branch Names**: Not auto-converted; pass the `raw` URL directly (`tree` URLs are supported).
