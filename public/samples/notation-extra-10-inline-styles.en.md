---
title: "Colors and Inline Styling (HTML style Attribute)"
description: "Advanced & detailed Markdown notation sample: Colors and Inline Styling (HTML style Attribute)"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Colors and Inline Styling (HTML style Attribute)

Using DOMPurify-validated `style` attributes, you can craft custom text colors, pastel background highlights, bordered callout boxes, and status pills.

### 10.1 Inline Text Colors & Typography

- Solid text colors: <span style="color: #e11d48; font-weight: bold;">Danger / Error (Red)</span>, <span style="color: #2563eb; font-weight: bold;">Info / Primary (Blue)</span>, <span style="color: #16a34a; font-weight: bold;">Success / Healthy (Green)</span>, <span style="color: #d97706; font-weight: bold;">Warning / Caution (Amber)</span>
- Pastel background highlights:
  - <span style="background-color: #fee2e2; color: #991b1b; padding: 2px 6px; border-radius: 4px; font-weight: 500;">Critical Alert</span>
  - <span style="background-color: #e0f2fe; color: #075985; padding: 2px 6px; border-radius: 4px; font-weight: 500;">Info Notice</span>
  - <span style="background-color: #dcfce7; color: #166534; padding: 2px 6px; border-radius: 4px; font-weight: 500;">Passed 100%</span>
  - <span style="background-color: #fef3c7; color: #92400e; padding: 2px 6px; border-radius: 4px; font-weight: 500;">Pending Review</span>
- Decorative underline: <span style="text-decoration: underline wavy #3b82f6; text-underline-offset: 4px;">Phrase emphasized with a wavy underline</span>

### 10.2 Status Badges & Pills

Use rounded badges and status pills inline within prose:

- Status: <span style="display: inline-block; padding: 2px 10px; font-size: 0.75rem; font-weight: 700; border-radius: 9999px; background: #2563eb; color: #ffffff;">v0.6.0 RELEASE</span>
- Release channel: <span style="display: inline-block; padding: 2px 8px; font-size: 0.75rem; font-weight: 600; border-radius: 4px; background: rgba(100, 116, 139, 0.15); color: var(--text-primary); border: 1px solid var(--border-subtle);">LTS</span>
- Difficulty badge: <span style="display: inline-block; padding: 2px 8px; font-size: 0.75rem; font-weight: 600; border-radius: 4px; background: rgba(34, 197, 94, 0.15); color: #16a34a;">Difficulty: Low</span>

### 10.3 Custom Information Containers

Custom-styled panels and cards distinct from standard GitHub alerts:

<div style="border-left: 4px solid #3b82f6; padding: 12px 16px; margin: 1rem 0; background: rgba(59, 130, 246, 0.08); border-radius: 0 8px 8px 0;">
  <strong style="color: #2563eb;">Custom Information Callout</strong><br>
  By leveraging CSS custom properties (<code>var(--text-primary)</code>) and translucent fills, you can build callout boxes that adapt seamlessly to both Light and Dark themes.
</div>

<div style="border: 1px solid var(--border-strong); padding: 14px 18px; margin: 1rem 0; border-radius: 8px; background: var(--panel-sub);">
  <div style="font-weight: 700; margin-bottom: 6px;">Card Container</div>
  Use bordered, rounded containers to group related architectural decisions or prerequisites cleanly.
</div>
