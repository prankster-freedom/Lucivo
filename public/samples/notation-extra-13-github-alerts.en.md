---
title: "GitHub Alerts (Callouts)"
description: "Advanced & detailed Markdown notation sample: GitHub Alerts (Callouts)"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# GitHub Alerts (Callouts)

Starting a blockquote with `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, or `[!CAUTION]` on its own line transforms it into one of GitHub's five semantic alert panels. Marker casing is case-insensitive, and the same Markdown renders identically on GitHub.

> [!NOTE]
> Highlights supplementary information readers should not skip. **Bold**, `code`, and [links](https://github.com/prankster-freedom/Lucivo) work normally inside alerts.

> [!TIP]
> Helpful advice for smoother workflows. Moving your cursor to another chapter in the editor automatically scrolls the preview to that section.

> [!IMPORTANT]
> Essential information required to accomplish a goal.
>
> You can include multiple paragraphs or bulleted lists inside alerts:
>
> - First key point
> - Second key point

> [!WARNING]
> Urgent information requiring immediate attention to prevent issues.

> [!caution]
> Advises about risks or negative outcomes of certain actions (lowercase markers are also recognized).

The following two examples render as standard blockquotes (matching GitHub's behavior):

> [!NOTE] A blockquote where text continues on the same line after the marker

> [!HINT]
> A blockquote using a marker outside the five standard alert types
