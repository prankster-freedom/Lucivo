---
title: "フェンスコードブロックとインデントコード"
description: "発展・詳細記法サンプル：フェンスコードブロックとインデントコード"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# フェンスコードブロックとインデントコード

チルダ `~~~` によるコードブロック、言語メタデータ、および `diff` による差分シンタックスハイライトです。

```html
<!-- HTML コードのサンプル -->
<div class="user-profile">
  <span class="user-name">Lucivo User</span>
</div>
```

~~~python
# チルダによるコードブロック
def calculate_fibonacci(n):
    a, b = 0, 1
    for _ in range(n):
        yield a
        a, b = b, a + b
~~~

    // 4 スペースインデントによるコードブロック（CommonMark 標準）
    function indentCodeBlock() {
      return 100;
    }

### 差分コードブロック（diff ハイライト）

変更内容を色分けして分かりやすく表現するための `diff` シンタックスハイライトです。

```diff
  // 変更前のコンテキスト
- const legacyRender = (data) => renderText(data);
+ const modernRender = (data) => renderWithKatexAndMermaid(data);
! 注意: ここで依存関係の初期化順序が変更されています
@@ -10,4 +10,4 @@
```
