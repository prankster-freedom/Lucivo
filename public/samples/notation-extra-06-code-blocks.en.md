---
title: "Fenced Code Blocks and Indented Code"
description: "Advanced & detailed Markdown notation sample: Fenced Code Blocks and Indented Code"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Fenced Code Blocks and Indented Code

Code blocks delimited with tildes (`~~~`), language metadata, and `diff` syntax highlighting.

```html
<!-- HTML Code Sample -->
<div class="user-profile">
  <span class="user-name">Lucivo User</span>
</div>
```

~~~python
# Code block using tildes
def calculate_fibonacci(n):
    a, b = 0, 1
    for _ in range(n):
        yield a
        a, b = b, a + b
~~~

    // Code block using 4-space indentation (CommonMark standard)
    function indentCodeBlock() {
      return 100;
    }

### Diff Code Blocks (`diff` Highlighting)

`diff` syntax highlighting clearly distinguishes added, removed, and context lines.

```diff
  // Context before change
- const legacyRender = (data) => renderText(data);
+ const modernRender = (data) => renderWithKatexAndMermaid(data);
! Note: Dependency initialization order changed here
@@ -10,4 +10,4 @@
```
