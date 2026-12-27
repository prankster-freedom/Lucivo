---
title: Lucivo 詳細設計書 目次
description: Lucivo の詳細設計（12 ドメイン＋配布）の一覧、DD の ID 体系、旧 ID との対応表。
tags: ["Lucivo", "詳細設計"]
---

# 詳細設計書 目次

詳細設計は、要求・アーキテクチャと同じ 12 ドメインで分ける（`doc/README.md` 4.2）。各書の冒頭に、`design` スキルの 5 要素（Functional Responsibilities / Encapsulated Knowledge / Subdomain Classification / Integration Contracts / Change Vectors）を置く。結合度の評価は [2.ARCHITECTURE.md](../2.ARCHITECTURE.md) 4.2 を正本とし、詳細設計では再評価しない。

| ドメイン      | 詳細設計書                                                      | 対応する要求                                       | サブドメイン |
| :------------ | :-------------------------------------------------------------- | :------------------------------------------------- | :----------- |
| `WORKSPACE`   | [workspace.md](features/workspace.md)                           | [workspace.md](../1.SRS/features/workspace.md)     | Supporting   |
| `FILEIO`      | [file-io.md](features/file-io.md)                               | [file-io.md](../1.SRS/features/file-io.md)         | Supporting   |
| `MARKDOWN`    | [markdown.md](features/markdown.md)                             | [markdown.md](../1.SRS/features/markdown.md)       | Generic      |
| `MERMAID`     | [mermaid.md](features/mermaid.md)（トピック: `features/mermaid/`） | [mermaid.md](../1.SRS/features/mermaid.md)      | Core         |
| `STRUCTURIZR` | [structurizr.md](features/structurizr.md)                       | [structurizr.md](../1.SRS/features/structurizr.md) | Core         |
| `PLANTUML`    | [plantuml.md](features/plantuml.md)                             | [plantuml.md](../1.SRS/features/plantuml.md)       | Core         |
| `PDF2MD`      | [pdf2md.md](features/pdf2md.md)                                 | [pdf2md.md](../1.SRS/features/pdf2md.md)           | Supporting   |
| `VISUAL`      | [visual.md](features/visual.md)（トピック: `features/visual/`） | [visual.md](../1.SRS/features/visual.md)           | Core         |
| `STAGE`       | [stage.md](features/stage.md)                                   | [stage.md](../1.SRS/features/stage.md)             | Core         |
| `PRESENTMODE` | [modes/README.md](features/modes/README.md)                     | [modes/README.md](../1.SRS/features/modes/README.md) | Core / プラグイン |
| `I18N`        | [i18n.md](features/i18n.md)                                     | [i18n.md](../1.SRS/features/i18n.md)               | Generic      |
| `DIFF`        | [diff.md](features/diff.md)                                     | [diff.md](../1.SRS/features/diff.md)               | Core         |
| `DELIVERY`（横断） | [delivery.md](features/delivery.md)                        | `NFR-008`（[1.SRS.md](../1.SRS.md)）               | 横断         |

- 全体要求仕様書: [1.SRS.md](../1.SRS.md)
- 配置の規則: 入口は `features/<ドメイン>.md`。40 KB を超えるドメイン（`MERMAID`・`VISUAL`）は、入口の下に `features/<ドメイン>/<トピック>.md` を置く。

## ID 体系

- 詳細設計の ID は `DD-<DOMAIN>-<nnn>`。`<DOMAIN>` は上の表の識別子で、要求（`FR-*`）・アーキテクチャ（`ARC-*`）と同じ。
- 番号は 3 桁で、トピック（`##` の節）ごとに 10 の位から始める（`-010`〜、`-020`〜）。1 つのトピックに DD が 10 件を超えるときは、続く帯を使う。後から DD を足すときは、同じトピックの帯の空きか、次の帯を使う。
- 上流の要求・アーキテクチャへの参照は、表の「対応する要求」の列と、節の見出しに書く。

## 旧 ID との対応

旧い略号の DD ID から新しい ID を引く表は、[dd-id-migration.md](dd-id-migration.md) にある。
