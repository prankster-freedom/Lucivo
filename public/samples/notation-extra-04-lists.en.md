---
title: "Composite Lists and Nested Structures"
description: "Advanced & detailed Markdown notation sample: Composite Lists and Nested Structures"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Composite Lists and Nested Structures

Complex list structures containing paragraphs, blockquotes, and code blocks, along with GFM task lists.

1. First item: Overview description

   This is an indented second paragraph. Under CommonMark rules, a list item can contain multiple paragraphs.

2. Second item: Item containing a code example

   ```bash
   git clone https://github.com/prankster-freedom/Lucivo.git
   cd Lucivo
   ```

3. Third item: Item containing a blockquote
   > You can also include blockquotes inside list items.

   - Nested bullet item A
   - Nested bullet item B

4. List starting at a number other than 1:

5. List starting at number 5
6. Next sequential item

### GFM Task Lists (Hierarchical Checkboxes)

- [x] Complete Software Requirements Specification (SRS)
- [x] Complete Architecture Design Specification (ADS) review
- [ ] Implementation and Testing
  - [x] Component unit tests
  - [ ] Automated E2E verification (Playwright)
  - [ ] Visual design proofing (DTP review)
- [ ] ~~Out-of-scope investigation items~~ (task with strikethrough)
