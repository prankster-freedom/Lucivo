---
title: "PlantUML Package Diagram Sample (Offline Rendering & Manual Layout)"
description: "Fully offline PlantUML package diagram rendering with interactive manual layout adjustment and two-layer persistence"
tags: ["Lucivo", "PlantUML", "Package", "ManualLayout", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# PlantUML Package Diagrams

PlantUML package diagrams written inside ```` ```plantuml ```` (or ```` ```puml ````) blocks are rendered directly to SVG **completely offline with zero external servers**.
You can also adjust element and package positions interactively in both the preview pane and the Expand modal, and save them via **two-layer persistence** (`' lucivo-layout:` inline comment or external `.lucivo-layout.json`).

> [!TIP]
> **How to use Manual Layout**
> - **Move elements**: Drag any class or component node; parent package frames resize automatically to enclose moved children.
> - **Move packages**: Drag a package tab or header to move all descendant elements, nested packages, and internal edge waypoints together.
> - **Edit edge waypoints**: Drag or double-click a relation line to add/move waypoints; double-click a handle to remove it.
> - **Save & Reset**: Once edited, the action bar appears at the top with **Apply to Markdown**, **Save JSON**, and **Reset layout**.

---

## 1. Nested Packages, Elements, and Relations (TB Direction)

Demonstrates `package`, `namespace`, `folder`, empty packages, inner elements (`class`, `interface`, `component`, `database`), stereotypes, inline colors, notes, and relation arrows.

```plantuml id=arch-overview
@startuml
title Lucivo Module Package Architecture

package "Presentation Layer" as UI <<layer>> {
  class MarkdownPreview
  component [ZoomModal] as Zoom
  component [ToolbarController] as Toolbar
}

package "Domain Layer" as Domain <<core>> {
  namespace "Diagram Engine" as Diagram {
    interface DiagramRenderer
    class PackageParser #E0F2FE
    class PackageLayout
    class ManualLayoutController
  }
  folder "Persistence" as Persist {
    class InlineCommentStore
    class SidecarJsonStore
  }
  package "Future Extensions" as EmptyPkg
}

package "Infrastructure" as Infra {
  database "LocalStorage" as Storage
  artifact "VSCode WorkspaceEdit" as VscodeEdit
}

UI ..> Domain : <<import>>
MarkdownPreview --> DiagramRenderer : render
Zoom --> ManualLayoutController : sync
PackageLayout ..|> DiagramRenderer
ManualLayoutController --> InlineCommentStore : save inline
ManualLayoutController --> SidecarJsonStore : export json
InlineCommentStore --> VscodeEdit
SidecarJsonStore --> Storage

note right of Domain : Zero-dependency\nfully offline engine
@enduml
```

---

## 2. Left-to-Right Direction and Container Shapes

Uses `left to right direction` with `cloud`, `node`, `frame`, and `package` containers. Try dragging a package tab to move the entire subtree at once.

```plantuml id=service-layers
@startuml
title Microservice Package Dependencies
left to right direction

cloud "External Clients" as Clients {
  component [Web Browser] as Web
  component [VS Code Extension] as VSC
}

frame "API Gateway" as Gateway {
  interface AuthFilter
  class Router
}

node "Application Services" as Services {
  package "Order Service" as OrderSvc {
    class OrderController
    class OrderDomain
  }
  package "Billing Service" as BillingSvc {
    class InvoiceService
    class PaymentAdapter
  }
}

Clients --> Gateway : HTTPS
Gateway ..> OrderSvc : <<route>>
Gateway ..> BillingSvc : <<route>>
OrderSvc ..> BillingSvc : <<import>>
@enduml
```

---

## 3. Restoring Inline Manual Layout (`' lucivo-layout:`)

This diagram includes a `' lucivo-layout: {...}` comment line so custom node coordinates and edge waypoints are restored immediately on load. Click **Reset layout** to return to the automatic layout.

```plantuml id=manual-restored
@startuml
title Inline Manual Layout Restore Demo
left to right direction

package "Source" as Src {
  class Parser
  class Detector
}

package "Renderer" as Rnd {
  class LayoutEngine
  class SvgBuilder
}

Detector --> Parser : classify
Parser --> LayoutEngine : AST
LayoutEngine --> SvgBuilder : coords
' lucivo-layout: {"v":1,"diagram":"plantuml-package","nodes":{"Parser":{"x":130,"y":135},"Detector":{"x":130,"y":245},"LayoutEngine":{"x":385,"y":135},"SvgBuilder":{"x":385,"y":245}},"edges":{"Parser->LayoutEngine#1":{"waypoints":[{"x":258,"y":95}]}}}
@enduml
```
