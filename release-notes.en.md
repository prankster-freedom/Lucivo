# Release Notes

Complete release history for Lucivo. The two most recent releases are also listed in [README.en.md](README.en.md#release-notes). ([日本語](release-notes.md))

## 1.16.0 (2026-12-29)

- feat(diff): Added semantic side-by-side Markdown diff viewing directly on rendered documents, including a section change outline, cell-level table diffs, inline code/math/task-list/diagram highlighting, and a formatting-noise ignore toggle
- feat(diff): Added support for opening GitHub commit, compare, and Pull Request URLs (top-level, `/files`, `/changes`, and individual commits) directly in the semantic Markdown diff view
- feat(vscode): Added semantic Markdown diff preview integration in the VS Code Extension, switching automatically from the Diff Editor viewer selector and working seamlessly with standard VS Code compare menus and the Source Control panel
- fix(visual): Fixed wide tables overflowing in 2-column vertical scroll layout on initial document open, and refined evaluation symbol badges to borderless rounded rectangles harmonized with the active color tone

## 1.15.0 (2026-12-28)

- feat(vscode): Enabled style-specific heading fonts (Rounded, Serif, IBM Plex Sans JP) and Structurizr DSL C4 diagram rendering with view switching in the VS Code Extension
- fix(ui): Fixed an issue where the VS Code-only design style cache settings section appeared in the Settings dialog on the Web and Standalone Editions
- fix(vscode): Fixed an issue where editor-to-preview scroll sync in the VS Code Extension could occasionally fail to scroll right after loading a document

## 1.14.0 (2026-12-27)

- feat(vscode): Added bidirectional scroll and position sync between the VS Code text editor and the Lucivo preview, including jumping to the corresponding source line from the preview
- feat(vscode): Unified the VS Code Extension under a single extension ID so you can switch between Stable and Pre-Release versions directly from the marketplace
- fix(pdf2md): Reduced excessive full-page image fallbacks and garbled-text false positives on technical manuals, and added nested table-of-contents formatting, ordered-list start-number preservation, heading-level normalization, and repeated header/footer removal
- fix(visual): Fixed page-break shifts caused by zoom level in paginated layout, removed automatic numbering on headings without leading numbers, and fixed an issue where the "Minimalism" style failed to load on initial open in the VS Code Extension
- fix(core): Fixed URL shortcodes splitting autolinks and resolved edge-case calculation and rendering bugs across diagrams and view layouts
- doc(manual): Streamlined the README into a concise overview and organized detailed usage guides and syntax references into a dedicated User Manual

## 1.13.0 (2026-12-26)

- feat(pdf2md): Added an option to choose between document page labels and physical page numbers when specifying a page range for PDFs with front matter
- feat(pdf2md): Moved the extracted PDF image format option (JPEG XL / WebP) into the conversion dialog and added matching support in the VS Code Extension settings
- fix(pdf2md): Fixed missing pages and excessive full-page image fallbacks during PDF conversion, and improved stability for large PDFs
- fix(ui): Pinned modal headers and close buttons while scrolling and fixed line wrapping in conversion progress counters

## 1.12.1 (2026-12-24)

- perf(pdf2md): Significantly accelerated PDF to Markdown conversion on both the Web Edition and VS Code Extension by optimizing lossless image encoding and page rendering and introducing parallel multi-worker processing, reducing wait times for multi-page and figure-rich PDFs

## 1.12.0 (2026-12-23)

- feat(pdf2md): You can now specify which pages to convert in PDF to Markdown conversion on both the Web Edition and VS Code Extension. After selecting or dropping a PDF, enter a single page, range (`1-3`), or comma-separated selection (`1, 3-5`) in the prompt—or leave it empty to convert all pages—while preserving original page numbers

## 1.11.0 (2026-12-23)

- feat(diagram): Added support for rendering PlantUML package diagrams with manual layout adjustment (dragging elements and notes, editing edge waypoints, and saving layouts), along with a new sample document
- feat(diagram): Improved automatic layout quality across manually adjustable diagrams (4 Mermaid diagram types, Structurizr C4, and PlantUML package diagrams) to reduce overlaps, crossings, and awkward wrapping
- feat(ui): Redesigned color tone swatches with labeled color chips, added 10 new color tones (38 total), and reordered tones and design styles by usage
- feat(ui): Updated the default view to Visual Mode, vertical scroll layout, and the "Minimalism" style, and synced Stage Presentation and Museum Walk startup appearance (Light / Dark) with the current preview
- fix(ui): Fixed an issue where the cover page was hidden during Stage Presentation in "Minimalism" and where switching from vertical scroll to slide layout skipped re-pagination

## 1.10.1 (2026-12-18)

- ci: Builds and tests now always use the latest Node.js 26.x (26.15.1 or later), which fixes the vulnerability CVE-2026-143945

## 1.10.0 (2026-12-18)

- feat(visual): Redesigned the "Bento Grid" Visual Mode style with an asymmetric 12-column bento layout anchored by a prominent hero card in the top-left, unifying the cover, headings, steps, and glossary into cohesive cells
- feat(visual): Redesigned the "Minimalism" Visual Mode style with a left-hanging index column, generous open whitespace, IBM Plex Sans JP headings and numerals (Web Edition), and a restrained single accent color
- feat(visual): Applied each design style's optimal default appearance (Dark for Glassmorphism, Cyberpunk, and Neon Horizon; Light for all others) automatically when switching styles

## 1.9.0 (2026-12-17)

- feat(visual): Added nine new Visual Mode design styles (Glassmorphism, Bento Grid, Neumorphism, Cyberpunk, Cottagecore, Pixel Art, Minimalism, Japandi, and Wabi-Sabi) to expand the selection to 16 styles, and set Japandi as the default style
- feat(visual): Redesigned the seven style-derived color tones as independent scene- and philosophy-inspired palettes (Coral Shallows, Celadon Folio, Poppy Mobile, Parchment & Sage, Vermilion Press, Afterglow Neon, and Gilded Navy) so you can pair any tone with any style
- feat(diagram): Added manual layout adjustment for Mermaid diagrams (flowchart, stateDiagram-v2, classDiagram, and erDiagram), including node/cluster dragging, manual edge waypoint routing, and per-Markdown layout saving and automatic restoration

## 1.8.0 (2026-12-16)

- feat(visual): Redesigned all 7 Visual Mode design styles (Pastel Shapes, Two-Tone Cards, Circles & Dots, Cream Chart, Swiss Grid, Neon Horizon, and Deco Gold) with dedicated visual motifs, refined headings, cards, steps, and diagram styling to give each style a distinct visual identity
- feat(visual): Added the default color tones of all 7 design styles to the color tone menu so you can freely mix and match any style with any palette
- feat(vscode): Added on-demand loading and caching for Visual Mode style packs to keep the extension lightweight, with cache management controls available in settings and commands
- feat(ui): Added a direct link to the VS Code Extension on Visual Studio Marketplace alongside the download links on the start screen and README

## 1.7.0 (2026-12-16)

- feat(visual): Added three new Visual Mode design styles (Swiss Grid, Neon Horizon, and Deco Gold), expanding the selection to 7 styles with matching Mermaid diagram styling, Stage Presentation lighting, and keyboard shortcuts (`1`–`7`)
- fix(ui): Updated the start-screen "Save" menu description to "Save as Markdown or PDF, or print" so available actions are clear at a glance
- fix(security): Updated the bundled sanitization library (DOMPurify) to 3.5.1 to strengthen security

## 1.6.0 (2026-12-15)

- feat: Added preview support for embedded JPEG XL (`.jxl`) images in environments without native rendering, including Edge and the VS Code extension
- feat: Redesigned the start-screen guide into icon-labeled "action → result" items so opening Markdown files, folders, and PDFs is clear at a glance
- feat: Re-captured the Stage Presentation sample thumbnails in Light theme to improve visual clarity
- fix: Fixed text in extracted PDF images appearing as black rectangles in the VS Code extension, rendering text and diagrams clearly at Web-equivalent quality
- fix: Reduced fragmented image splits around diagrams and labels during PDF conversion, preserving complex multi-region layouts as single cohesive or full-page images

## 1.5.0 (2026-12-14)

- feat(vscode): Added the VS Code Extension to preview Markdown files with Lucivo directly inside VS Code (opening in Visual Mode · Vertical Scroll by default), including Custom Editor support ("Open With..." / default viewer) and automatic Zen Mode syncing during Stage Presentation
- feat(pdf2md): Added PDF to Markdown conversion (Web Edition and VS Code Extension) to extract reliable text into Markdown while preserving figures and uncertain regions as images (JPEG XL by default, optional lossless WebP, and vector SVG)

## 1.4.0 (2026-12-11)

- feat(museum-walk): Added support for framing and displaying titled images as centerpiece exhibits in Museum Walk halls
- feat(diagram): Added support for local `!include` (including `!docs` / `!adrs`) when opening a folder, as well as `!elements` / `!relationships` bulk directives in Structurizr DSL
- fix(diagram): Fixed an issue where orthogonal arrows turned into diagonal straight lines when dragging elements in Structurizr DSL diagrams

## 1.3.0 (2026-12-10)

- feat(diagram): Added support for dragging elements to adjust layout directly in Structurizr DSL diagrams, as well as saving and reloading custom positions
- feat(workspace): Added syntax highlighting for headings, links, and other Markdown syntax in the editor, along with a color picker for applying text colors and color codes

## 1.2.2 (2026-12-07)

- feat(file-io): Removed filename suffixes from bundled sample items in the Open menu, renamed them to clearer purpose-based labels ("Visual Mode Effects Sample", "Beginner Markdown / Mermaid Notation Sample"), and split the extended notation sample by topic under an expandable "Advanced & Detailed Notation Samples" submenu

## 1.2.1 (2026-12-07)

- fix(diagram): Unified Git graph branch pointer arrows (including detours around subsequent commits on the same row and longer connectors) to use solid lines and smooth curves

## 1.2.0 (2026-12-07)

- feat(diagram): Added support for PlantUML blocks (`plantuml` / `puml`), rendering use-case diagrams and sequence diagrams directly in the viewer
- feat(diagram): Added a dedicated renderer for Mermaid `gitGraph` with fixed-lane layout, clear branch pointers, and `HEAD` / commit ID label switching
- feat(diagram): Added interactive step-by-step Git graph animations and multi-frame storyboards for booklet/print layouts generated directly from shell command sequences (`git-graph`)
- fix(visual): Removed automatic numbering (`01`, `02`, …) from Key Point cards generated from unordered bullet lists in Visual Mode so parallel items remain unnumbered

## 1.1.0 (2026-12-04)

- feat(visual): Improved Visual mode layouts by reducing trailing bottom whitespace via paragraph splitting and automatic image scaling, tucking short chapters into the remaining space of the previous chapter in booklet layouts (A4 Portrait 1-col / 2-col and A4 Landscape 2-col), re-laying out chapters after slow images load, and removing top margins on subheadings at the top of columns

## 1.0.0 (2026-12-03)

- feat(diagram): Added Web Edition support in Structurizr DSL for `dynamic` views (step-numbered interaction flow diagrams) and `deploymentEnvironment` / `deployment` views
- feat(math-plot): Expanded math plotting support for piecewise functions (`cases`), cube roots, logarithms with bases, and additional elementary functions
- feat(workspace): Added an "About Lucivo" dialog in Settings (covering licenses, network/security, and OSS support policy) along with Web Edition analytics disclosure and an opt-out toggle
- fix(safari): Added official Safari support and fixed local font reference errors, fullscreen exit behavior, and startup issues on Safari
- fix(visual): Fixed an issue where switching from Code view back to Canvas reset the A4 2-column booklet layout
- fix(museum-walk): Waited for wall images to finish loading before placement and improved wall subheading wrapping and foreground perspective scaling in the Great Hall
- fix(security): Strengthened input validation and sanitization around public URL loading and rendering

## 0.20.0 (2026-12-02)

- feat!(visual): Redesigned the Visual Mode layout menu into five purpose-built options (`Slide (16:10)`, `Vertical Scroll`, `A4 Portrait (1 col)`, `A4 Portrait (2 col)`, and `A4 Landscape (2 col)`). Paginated layouts now keep identical page breaks and column flow across desktop, tablet, smartphone, and print, with magazine-style 2-column booklet typography and automatic slide layout switching during Stage Show. Removed the `ratio` URL parameter and legacy `layout=page` / `layout=single` values in favor of `layout=slide|scroll|a4-portrait-1col|a4-portrait-2col|a4-landscape-2col` (breaking change)

## 0.19.0 (2026-12-01)

- feat(diagram): Added Web Edition support in Structurizr DSL for hierarchical identifiers (`!identifiers hierarchical`), constants and variables (`!const` / `!constant` / `!var`), the built-in `default` theme, `filtered` views, and expression filters, along with updated samples
- feat(visual): Added page-view zoom presets (`Fit`, `1:n`, `n:1`) and resolution-independent page scaling so line lengths and layout stay consistent across screens, with a compact style-bar menu on narrow viewports; High-Speed mode and Visual single-page layout now always fill the available preview width
- feat(visual): Added a clickable Lucivo logo linking to the home page in the bottom-right corner of each page when printing or exporting PDF from Visual mode
- fix(file-io): Fixed browser Back/Forward navigation when opening another public URL document from an already open URL document

## 0.18.0 (2026-11-28)

- feat(stage): Added a circular magnifier to Stage Show that smoothly tapers magnification back to 1x toward the edge, with selectable diameter (20% / 30% / 40%) and zoom (1.3x / 2.0x / 2.7x) presets
- feat(ui): Updated the in-app logo and Help button links to open the public README in single-page layout (`layout=single`) with the Spring Mist tone (`tone=spring-mist`)
- fix(editor): Improved editor line-top measurement accuracy for scroll synchronization by copying individual font properties

## 0.17.0 (2026-11-28)

- feat(visual): Unified paged view, Stage Show, and print layouts to 16:10 (with selectable 10:16 portrait and `ratio` URL parameter), automatically compacting or splitting overflowing chapters and fitting the full page even on short landscape mobile screens
- feat(diagram): Added Web Edition support for rendering C4 model diagrams in Structurizr DSL with multi-view navigation (including drill-down and view switching in Stage Show) and bundled sample workspaces
- feat(i18n): Split Web Edition pages into dedicated `/ja/` and `/en/` language directories with localized metadata, OGP tags, and target-language switcher labels
- feat(diagram): Removed the minimum font-size limit in diagram Fit mode so large diagrams always fit completely within the viewport
- feat(museum-walk): Added two-finger pinch zoom on smartphones and a subtle downward camera tilt when crossing slopes
- feat(ui): Added "Color Museum" and "Print & PDF Check" samples to the mobile "Open" menu
- fix(museum-walk): Increased swipe look-around range and tuned walking speed on smartphones

## 0.16.3 (2026-11-26)

- feat(museum-walk): Museum Walk can now be selected and used on smartphones
- feat(museum-walk): Added four rendering lightness levels (Crisp / Normal / Light / Very light). An "Auto" choice fits the device, and smartphones start at a lighter level. Choose it in the "Other" settings screen (Web edition), or specify it in the URL
- feat(museum-walk): Large figures are now placed wider, with short following text set quietly beside them
- fix(museum-walk): Fixed wall figures overlapping and getting cut off, and complex single-image figures now display correctly
- fix(samples): Reordered the Color Museum slides, made the prism figure background transparent, and moved its title and tagline out of the image into text

## 0.16.2 (2026-11-25)

- feat(ui): Compacted the Visual Mode style bar below 1024px (style dropdown, tone swatches, and layout icon) so all controls fit within a 360px viewport without horizontal scrolling
- feat(museum-walk): Rendered "Map of Feeling" in 3D using staggered four-quadrant translucent boxes and glowing color spheres
- fix(ui): Fixed header horizontal overflow at 360px smartphone width and 1024–1279px intermediate widths, as well as duplicate brand logo rendering at 1024px and above
- fix(samples): Fixed right-edge text clipping in the Color Museum prism SVGs and refined them to a smooth violet-to-brown spectrum with representative color names

## 0.16.1 (2026-11-24)

- fix(stage): The Presentation mode background now follows the background color of the color tone selected in Visual mode, including the bottom edge of chapter titles and the overview slides.
- fix(visual): Text on hero cards highlighted with "★" now switches automatically between dark navy and white to stay readable against the card color, even with light tones.

## 0.16.0 (2026-11-23)

- feat(samples): Added a new sample, "Color Museum": walk a 3D corridor of posters, windows, seasonal landscapes, color fields, and diagrams, and see the moments color moves people (Japanese and English editions)
- feat(ui): Added sample thumbnail cards to the start screen on the web edition; choosing one opens the sample from GitHub. The `present` URL parameter now starts Museum Walk as soon as the document opens
- feat(ui): Replaced seven of the product color tones in the Color Tone menu and moved seven pastel tones, including Cotton Candy, to the top
- fix(museum-walk): Fixed a long cover description spilling out of the gate on both sides, and the exhibit label overlapping a diagram's title in the hall
- fix(ui): Samples opened from the start screen can now return to it with the browser's Back button, and samples meant for Visual Mode switch to it automatically
- fix(ui): Fixed duplicate items in the Present menu
- fix(ui): Added to the drop guide that a public URL can be pasted to open a file

## 0.15.0 (2026-11-23)

- feat(ui): Expanded Visual Mode color tones to 20 presets (plus Style Default), made the tone selector menu scrollable, and improved text and accent contrast across Light and Dark appearances
- feat(ui): Added a public URL paste input field on the start screen so users on mobile devices without drag-and-drop can open public Markdown files and GitHub folders directly
- fix(url): Fixed loading GitHub `tree` URLs whose branch names contain slashes (such as `feature/...`)

## 0.14.0 (2026-11-23)

- feat(i18n): Added Japanese and English UI language switching, localized bundled samples, and English documentation
- feat(folder): Added full-text search across all Markdown files in an open folder with jump-to-match navigation
- feat(code): Added theme-adaptive syntax highlighting for code blocks matching Light/Dark appearance and Visual styles
- feat(perf): Expanded incremental rendering for edited blocks and chapters to keep typing and previewing responsive in large documents
- fix(visual): Kept chapters containing tables wider than a two-column track in single-column layout on wide screens so tables remain readable

## 0.13.0 (2026-11-22)

- feat!(modes): Removed the "Playable Diagram" and "Zooming Map" presentation modes (breaking change)
- feat(visual): Added toggling between 16:10 paged view and continuous single-page view in Visual Mode, with URL parameter sharing (`layout=single`)
- feat(visual): Synchronized Mermaid diagram node palettes and diagram card backdrops with the active color tone, and added inline color swatches for color codes in text
- feat(museum-walk): Added terrain elevation, stepped slopes, and camera height tracking to Museum Walk, along with walking head-bob motion, smoother zoom-in/out sway, and improved mouse wheel responsiveness
- feat(file-loading): Added a confirmation dialog ("Save & Reload", "Discard & Reload", or "Keep Editing") when an externally edited local file has unsaved changes, plus direct access to the public README from the logo and Help menu
- feat(analytics): Added Google Analytics telemetry to the Web Edition (Official and Preview) to measure usage of design styles, color tones, and presentation modes (never transmits filenames or document content; excluded from the Standalone Edition)
- fix(url-loader): Preserved `view=canvas` and `view=code` in shared URLs regardless of viewport width
- fix(museum-walk): Aligned forward/backward mouse wheel direction in Museum Walk with standard zoom-in/zoom-out controls

## 0.12.0 (2026-11-22)

- feat(url-loader): Added drag-and-drop support for public URLs and loading files/folders from GitHub `blob` and `tree` URLs, with relative image/link resolution and address-bar `?url=` synchronization
- feat(url-loader): Added sharing and restoration of display state (Fast/Visual mode, appearance, style, tone, and view layout) via URL query parameters
- feat(file-watch): Added automatic background reloading preserving scroll position when an unedited local file changes on disk, and a reload notification banner when unsaved edits exist
- feat(museum-walk): Added stepping closer, stepping back, and resetting viewing distance in Museum Walk via `Ctrl` + scroll wheel or `+` / `-` / `0` keys
- feat(perf): Scoped incremental parsing during editing and reduced rendering, scrolling, and zooming overhead for long documents and diagram-heavy files

## 0.11.0 (2026-11-20)

- feat(visual): Linked matching terms in Split commentary slabs with corresponding Mermaid diagram nodes via hover glow
- feat(visual): Added style-specific heading typefaces (lazy-loaded on Web Edition) matching each Visual style's persona
- feat(visual): Improved color harmony across all tones × Light/Dark and adapted Light code block backdrops
- feat(print): Improved Visual Mode PDF pagination to keep two-column chapters intact and fit single-page chapters cleanly
- feat(perf): Added incremental slab rendering, offscreen `content-visibility`, and lighter shadow/glass effects for large documents
- fix(visual): Prevented code blocks, diagrams, tables, and block math from overflowing two-column slabs
- fix(ui): Aligned CJK and Latin monospace widths (2:1) in Code editor and code blocks
- fix(museum-walk): Defaulted Museum Walk appearance to Dark and remembered the last selected appearance

## 0.10.5 (2026-11-19)

- feat(visual): Added automatic two-column layout for text-heavy chapters in Visual Mode on wide screens
- fix(print): Disabled signal light animations during print/PDF export in Visual Mode

## 0.10.4 (2026-11-19)

- feat(follow): Synced editor scroll and cursor position when clicking preview in Split view
- feat(show): Added End Card at the end of Stage Show with closing message and contact links
- feat(visual): Highlighted single evaluation symbols in tables as high-contrast badges
- feat(visual): Added subtle watermark chapter numbers in Visual Mode slabs
- feat(print): Added running header and page numbers in Visual Mode PDF output
- feat(render): Improved typing responsiveness and viewport-prioritized rendering in Fast Mode

## 0.10.3 (2026-11-18)

- feat(diagram): Added `n:1` (fit height) and `100%` (actual size) zoom presets including inside Expand modal
- feat(visual): Added featured hero card modifier (`★` / `☆` prefix) for Key Points cards
- feat(visual): Added optional ambient gradient & organic motion effects setting (default OFF)
- feat(visual): Refined typographic details and Forced Colors Mode support
- feat(markdown): Replaced default browser styles for `<hr>`, `<details>`, and task list checkboxes
- feat(ui): Added color tone selector and unified monoline vector icons
- feat(print): Aligned Visual Mode PDF pages to 16:10 and added Print/PDF check sample
- fix(print): Prevented awkward page breaks across subheadings, table headers, and TOC

## 0.10.2 (2026-11-17)

- feat(markdown): Added GFM footnotes (`[^1]`) and emoji shortcodes (`:rocket:`)
- feat(diagram): Improved commentary + diagram split typography and vertical centering
- fix(diagram): Improved Mermaid node line wrapping and badge sizing
- fix(visual): Improved Light appearance diagram palettes, subheading hierarchy, and mobile layouts
- fix(stage): Improved vertical centering and high-DPI display fitting in Stage Show
- fix(museum-walk): Fixed cover wrapping, alcove quote overflow, and theme switching
- fix(a11y): Allowed pinch zoom and synced native scrollbar colors with Light/Dark theme

## 0.10.1 (2026-11-15)

- feat(diagram): Improved Mermaid diagram readability and label spacing
- fix(visual): Refined heading, list, and KPI card typography in Visual Mode

## 0.10.0 (2026-11-15)

- feat(museum-walk): Added 3D "Museum Walk" presentation mode and sample for Web Edition (desktop)
- fix(stage): Improved Stage Show HUD readability and smartphone layout

## 0.9.2 (2026-11-14)

- fix: Aligned Web Edition build ID with Standalone ZIP and stabilized preview build version
- fix: Fixed automated release notes and ZIP instructions generation in GitHub Release workflow

## 0.9.1 (2026-11-14)

- feat: Added build version override and prerelease version comparison
- fix(stage): Improved Stage Show HUD ergonomics on mobile and single-screen fitting
- fix(ui): Hid update check button on Web Edition and linked to Standalone Edition

## 0.9.0 (2026-11-14)

- feat(ui): Added narrow-screen header layout, Present dropdown, and Split pane ratio resizer (#82, #88, #89)
- feat(file-loading): Added non-destructive Markdown auto-formatting on load
- feat(stage-show): Added Zooming Map and Playable Diagram presentation modes (Web Edition)

## 0.8.0 (2026-11-13)

- feat(file-loading): Added loading Markdown from public URL parameters (#78)
- fix(stage-show,ui): Removed unwanted scrollbars in Stage Show and improved animation toggle (#74, #76, #79)

## 0.7.0 (2026-11-12)

- feat(file-loading): Added current version display and "Check for Updates" button
- fix(file-loading): Fixed drag-and-drop file loading regression from 0.6.0

## 0.6.0 (2026-11-12)

- feat(file): Added folder drag-and-drop loading
- fix(diagram): Prevented Mermaid long node label truncation and preserved custom styles

## 0.5.1 (2026-11-11)

- fix(file-loading): Fixed encoding detection for Shift_JIS and CRLF dirty-check false positives

## 0.5.0 (2026-11-11)

- feat: Added 16:9 aspect-ratio presentation layout

## 0.4.0 (2026-11-10)

- feat(markdown): Added clean vector folder tree rendering for ASCII tree blocks
- feat(visual): Added automatic PNG math function plots alongside TeX equations

## 0.3.0 (2026-11-09)

- feat(file-loading): Added file drag-and-drop, folder browsing with relative images/links, and bundled sample linking
- feat(diagram): Added diagram pan-drag and Ctrl+Wheel zoom
- fix(file-loading): Used current filename as window title for PDF export default filename

## 0.2.0 (2026-11-09)

- feat: Bundled all libraries and fonts for full offline Standalone operation
- feat: Added keyboard shortcuts, Visual editorial templates, callouts, glossary, PDF print layout, and editor-preview scroll follow

## 0.1.0 (Initial)

- Split single-HTML prototype into modular HTML / CSS / JS structure
