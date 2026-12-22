---
title: "自動レイアウト検証 03: Mermaid Class Diagram"
description: "Mermaid Class Diagram の箱数・namespace・次数・箱サイズ差・ラベル長の組み合わせによる自動レイアウト課題洗い出しサンプル"
tags: ["auto-layout", "benchmark", "mermaid", "class"]
---

# 自動レイアウト検証 03: Mermaid Class Diagram

手動レイアウト対応図のうち、`classDiagram` の自動レイアウト品質を評価する 8 パターン（`AL-CL-01`〜`AL-CL-08`）です。

---

## AL-CL-01 小規模・フラット・継承＆実装の基本階層（ベースライン）

- 条件: 箱 4 / ネスト 0 / 最大次数 3 / TB
- 観点: 最小構成での継承矢印・間隔のバランス

```mermaid
classDiagram
  class Renderer {
    <<interface>>
    +render(code: string) SVGElement
  }
  class BaseRenderer {
    <<abstract>>
    #theme: Theme
    +applyTheme() void
  }
  class MermaidRenderer {
    +render(code: string) SVGElement
  }
  class PlantUmlRenderer {
    +render(code: string) SVGElement
  }

  Renderer <|.. BaseRenderer : implements
  BaseRenderer <|-- MermaidRenderer
  BaseRenderer <|-- PlantUmlRenderer
```

---

## AL-CL-02 中規模・フラット・高次数中心クラス（1 箱に 7 本集中）

- 条件: 箱 8 / ネスト 0 / 最大次数 7 / TB
- 観点: 中心クラスへ 7 クラスが接続する際の多重度・ラベル重なりと横幅膨張

```mermaid
classDiagram
  class OrderAggregate {
    +orderId: string
    +status: OrderStatus
    +submit() void
    +cancel() void
  }
  class Customer { +id: string }
  class OrderItem { +sku: string }
  class Payment { +amount: number }
  class Shipment { +trackingNo: string }
  class Coupon { +code: string }
  class TaxPolicy { +rate: number }
  class AuditTrail { +recordedAt: Date }

  Customer "1" --> "0..*" OrderAggregate : 発注する
  OrderAggregate "1" *-- "1..*" OrderItem : 明細を保持
  OrderAggregate "1" --> "1" Payment : 決済を紐付け
  OrderAggregate "1" --> "0..1" Shipment : 配送を手配
  OrderAggregate "0..*" o-- "0..1" Coupon : 割引を適用
  OrderAggregate ..> TaxPolicy : 税額を計算
  OrderAggregate ..> AuditTrail : 変更履歴を記録
```

---

## AL-CL-03 小規模・フラット・多重関連＋多重度＋長文ラベル＋自己参照（LR）

- 条件: 箱 5 / ネスト 0 / 最大次数 6 / LR
- 観点: 同一ペア間の多重エッジ・自己参照・多重度＋長文日本語ラベルの衝突回避

```mermaid
classDiagram
  direction LR
  class Employee {
    +id: string
    +name: string
  }
  class Department {
    +code: string
    +title: string
  }
  class Project {
    +projectId: string
    +budget: number
  }
  class ApprovalFlow {
    +flowId: string
  }
  class ExpenseReport {
    +reportId: string
  }

  Employee "0..*" --> "0..1" Employee : 上長として報告
  Employee "1..*" --> "1" Department : 主所属する
  Department "1" --> "1" Employee : 部門長として管理
  Employee "1..*" --> "0..*" Project : プロジェクトに参画
  Project "1" --> "1" Employee : 責任者として統括
  Employee "1" --> "0..*" ExpenseReport : 経費精算を申請
  ExpenseReport "1" --> "1" ApprovalFlow : 承認経路を参照
  ApprovalFlow "1" --> "1..*" Employee : 承認者として指定
```

---

## AL-CL-04 中規模・`namespace` 1 段（3 名前空間＋空間跨ぎ依存）

- 条件: 箱 10 / ネスト 1 / 最大次数 4 / TB
- 観点: `namespace` 枠の余白・ヘッダー干渉・空間跨ぎエッジの交差

```mermaid
classDiagram
  namespace Presentation {
    class EditorView { +mount() void }
    class PreviewPane { +update() void }
    class Toolbar { +bindActions() void }
  }
  namespace Application {
    class RenderPipeline { +execute() void }
    class LayoutCoordinator { +applyLayout() void }
    class ExportUseCase { +exportSvg() Blob }
  }
  namespace Infrastructure {
    class FileStore { +read() string }
    class LayoutJsonRepo { +save() void }
    class VscodeBridge { +postMessage() void }
    class ThemeTokens { +resolve() Map }
  }

  EditorView --> RenderPipeline : 変更通知
  Toolbar --> ExportUseCase : 出力指示
  Toolbar --> LayoutCoordinator : リセット指示
  RenderPipeline --> PreviewPane : DOM反映
  RenderPipeline --> LayoutCoordinator : 座標適用
  RenderPipeline ..> ThemeTokens : 配色取得
  LayoutCoordinator --> LayoutJsonRepo : 座標保存
  LayoutCoordinator --> VscodeBridge : 編集反映
  ExportUseCase --> FileStore : 保存
  RenderPipeline --> FileStore : 読込
```

---

## AL-CL-05 中規模・箱サイズ極端不均一（巨大クラス vs 軽量クラス混在）

- 条件: 箱 9 / ネスト 0 / 最大次数 4 / TB
- 観点: 高さが大きく異なるクラス箱が混在するときの層高さ・縦横バランス・エッジ角度

```mermaid
classDiagram
  class DocumentModel {
    +id: string
    +title: string
    +rawMarkdown: string
    +frontmatter: Record
    +blocks: Block[]
    +headings: Heading[]
    +diagrams: DiagramBlock[]
    +warnings: ParseWarning[]
    +dirty: boolean
    +version: number
    +parse(src: string) void
    +serialize() string
    +findBlock(id: string) Block
    +updateDiagramLayout(id: string, data: Layout) void
    +validate() ValidationResult
  }
  class Block { +id: string }
  class Heading { +level: number }
  class DiagramBlock { +kind: string }
  class ParseWarning { +line: number }
  class Layout { +v: number }
  class ValidationResult { +ok: boolean }
  class Tokenizer { +tokenize() Token[] }
  class Token { +type: string }

  DocumentModel *-- Block
  DocumentModel *-- Heading
  DocumentModel *-- DiagramBlock
  DocumentModel *-- ParseWarning
  DiagramBlock --> Layout
  DocumentModel ..> ValidationResult
  DocumentModel ..> Tokenizer
  Tokenizer ..> Token
```

---

## AL-CL-06 大規模・多段継承ツリー＋インターフェース横断実装

- 条件: 箱 15 / ネスト 0 / 最大次数 5 / TB
- 観点: 深い継承階層と横断インターフェース実装によるエッジ交差・層配置

```mermaid
classDiagram
  class Serializable { <<interface>> }
  class Draggable { <<interface>> }
  class Resizable { <<interface>> }
  class DiagramElement { <<abstract>> }
  class NodeElement { <<abstract>> }
  class EdgeElement { <<abstract>> }
  class ContainerElement { <<abstract>> }
  class FlowNode
  class StateNode
  class ClassBox
  class PackageBox
  class SubgraphBox
  class StraightEdge
  class OrthogonalEdge
  class CurvedEdge

  DiagramElement <|.. Serializable
  DiagramElement <|-- NodeElement
  DiagramElement <|-- EdgeElement
  DiagramElement <|-- ContainerElement
  NodeElement <|-- FlowNode
  NodeElement <|-- StateNode
  NodeElement <|-- ClassBox
  ContainerElement <|-- PackageBox
  ContainerElement <|-- SubgraphBox
  EdgeElement <|-- StraightEdge
  EdgeElement <|-- OrthogonalEdge
  EdgeElement <|-- CurvedEdge
  Draggable <|.. FlowNode
  Draggable <|.. StateNode
  Draggable <|.. ClassBox
  Draggable <|.. PackageBox
  Resizable <|.. PackageBox
  Resizable <|.. SubgraphBox
```

---

## AL-CL-07 大規模・`namespace` 並列＋高密度クロス依存＋循環参照

- 条件: 箱 14 / ネスト 1 / 最大次数 5 / TB
- 観点: 名前空間を跨ぐ高密度依存・循環参照時のエッジルーティングとラベル重なり

```mermaid
classDiagram
  namespace DomainA {
    class Account
    class Profile
    class Role
    class Permission
  }
  namespace DomainB {
    class Workspace
    class Document
    class Revision
    class Comment
  }
  namespace DomainC {
    class Notification
    class ActivityLog
    class Webhook
  }
  namespace Shared {
    class EventBus
    class Clock
    class IdGenerator
  }

  Account --> Profile : 所有
  Account --> Role : 割当
  Role --> Permission : 含む
  Account --> Workspace : 参加
  Workspace --> Document : 管理
  Document --> Revision : 履歴
  Document --> Comment : 議論
  Comment --> Account : 投稿者
  Revision --> Account : 更新者
  Document ..> EventBus : 発行
  Comment ..> EventBus : 発行
  EventBus --> Notification : 購読
  EventBus --> ActivityLog : 記録
  EventBus --> Webhook : 送信
  Notification --> Account : 宛先
  Account ..> IdGenerator
  Document ..> Clock
  Revision ..> Clock
```

---

## AL-CL-08 大規模・フラット・孤立クラス＆複数独立階層混在

- 条件: 箱 16 / ネスト 0 / 最大次数 3 / TB
- 観点: 独立した小階層と孤立クラスが混在した際の極端な横長・余白バランス

```mermaid
classDiagram
  class AuthService
  class TokenValidator
  class SessionStore
  AuthService --> TokenValidator
  AuthService --> SessionStore

  class SearchEngine
  class IndexBuilder
  class QueryParser
  SearchEngine --> IndexBuilder
  SearchEngine --> QueryParser

  class MailSender
  class TemplateEngine
  MailSender --> TemplateEngine

  class PdfExporter
  class SvgExporter
  class PngExporter
  class ExportOrchestrator
  ExportOrchestrator --> PdfExporter
  ExportOrchestrator --> SvgExporter
  ExportOrchestrator --> PngExporter

  class AppConfig { +env: string }
  class FeatureFlags { +enabled: boolean }
  class LocaleBundle { +lang: string }
  class ColorPalette { +primary: string }
```
