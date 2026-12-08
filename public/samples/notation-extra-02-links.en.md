---
title: "Links and Reference Links"
description: "Advanced & detailed Markdown notation sample: Links and Reference Links"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Links and Reference Links

In addition to standard inline links, Lucivo supports reference links whose URLs are defined in bulk at the end of a section, as well as GFM extended autolinks.

- Inline link: [CommonMark Specification](https://spec.commonmark.org/0.31.2/ "CommonMark 0.31.2")
- Inline link with title: [GitHub GFM Blog](https://github.blog/2017-03-14-a-formal-spec-for-github-flavored-markdown/ "A formal spec for GFM")
- Reference link (explicit label): [Daring Fireball Syntax Guide][df-syntax]
- Reference link (collapsed/case-insensitive): [GFM-Spec]
- Standard angle-bracket autolinks: <https://daringfireball.net/> and <mailto:info@example.com>
- GFM Extended Autolinks (recognized automatically without `<>`):
  - Web URL: <https://github.com/prankster-freedom/Lucivo>
  - Domain starting with `www`: <www.github.com>
  - Email address: <support@example.com>

[df-syntax]: https://daringfireball.net/projects/markdown/syntax "Daring Fireball Markdown Syntax"
[gfm-spec]: https://github.github.com/gfm/ "GitHub Flavored Markdown Spec"
