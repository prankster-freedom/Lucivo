---
title: Lucivo テスト仕様 目次
description: Lucivo の feature 単位のテスト仕様の一覧。
tags: ["Lucivo", "テスト仕様"]
---

# テスト仕様 目次

| feature             | 略号            | テスト仕様                                       | 対応する詳細設計                                         |
| :------------------ | :-------------- | :----------------------------------------------- | :------------------------------------------------------- |
| file-loading        | `FILE`          | [file-loading.md](file-loading.md)               | [file-io.md](../3.sw_design_notes/features/file-io.md)、[workspace.md](../3.sw_design_notes/features/workspace.md)（URL 状態・更新確認・計測） |
| diagram-rendering   | `DIAG`          | [diagram-rendering.md](diagram-rendering.md)     | [mermaid.md](../3.sw_design_notes/features/mermaid.md)、[workspace.md](../3.sw_design_notes/features/workspace.md)（描画パイプライン・編集位置追従）、[structurizr.md](../3.sw_design_notes/features/structurizr.md) |
| markdown-typography | `MD`            | [markdown-typography.md](markdown-typography.md) | [markdown.md](../3.sw_design_notes/features/markdown.md) |
| math-rendering      | `MATH`          | [math-rendering.md](math-rendering.md)           | [markdown.md](../3.sw_design_notes/features/markdown.md) |
| front-matter        | `FM`            | [front-matter.md](front-matter.md)               | [markdown.md](../3.sw_design_notes/features/markdown.md) |
| edge-style          | `EDGE`          | [edge-style.md](edge-style.md)                   | [mermaid.md](../3.sw_design_notes/features/mermaid.md)   |
| visual-templates    | `VTPL`          | [visual-templates.md](visual-templates.md)       | [visual.md](../3.sw_design_notes/features/visual.md)     |
| stage-show          | `LIGHT`, `SHOW` | [stage-show.md](stage-show.md)                   | [stage.md](../3.sw_design_notes/features/stage.md)       |
| modes               | `MODE`, `SHOW`  | [modes/README.md](modes/README.md)               | [modes/README.md](../3.sw_design_notes/features/modes/README.md) |
| offline             | `OFF`           | [offline.md](offline.md)                         | [delivery.md](../3.sw_design_notes/features/delivery.md) |
| performance         | `PERF`          | [performance.md](performance.md)                 | [workspace.md](../3.sw_design_notes/features/workspace.md)（描画の優先・差分描画）、[markdown.md](../3.sw_design_notes/features/markdown.md)（数式） |
| i18n                | `I18N`          | [i18n.md](i18n.md)                               | [i18n.md](../3.sw_design_notes/features/i18n.md)（アーキテクチャは [2.ARCHITECTURE.md](../2.ARCHITECTURE.md) 5.9） |

## 実行方法

- 初期設定: リポジトリ直下で `npm install` と `npx playwright install chromium` を実行する。
- 自動確認: リポジトリ直下で `npm test`（`node tests/e2e.cjs`）を実行する。`npm test` の前処理（`pretest`）がスタンドアロン版を `dist/` に作り、その `index.html` を `file://` で開いて Chromium（Playwright）で確認する。Web 版のテストは `public/` を手元のサーバーで配る。`node tests/e2e.cjs` を直接実行するときは、先に `npm run build:standalone` を実行する。
- 部分実行: 特定の機能やテストケースだけを確かめるときは、`node tests/e2e.cjs <スイート名または TC ID>` を実行する（例: `node tests/e2e.cjs TC-SHOW-011`）。`work/test/results.json` は、該当する TC の結果だけが更新される。
- 静的な検査: `npm run lint` で、制御文字・見えない空白の検査と ESLint を実行する。
- 出力: `work/test/results.json`（TC ごとの合否と詳細）、`work/test/shots/`（図の画像）。いずれも git 管理外。
- 目視確認: 「確認方法」が目視の TC は、`work/test/shots/` の画像で確認する。
- 規模の目安: 自動確認は 3〜5 分、目視確認は 280 枚程度の画像。
