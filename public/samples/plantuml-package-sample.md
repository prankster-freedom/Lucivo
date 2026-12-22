---
title: "PlantUML パッケージ図サンプル（オフライン描画・手動レイアウト）"
description: "外部サーバー不要・完全オフラインで描画される PlantUML パッケージ図と、ドラッグによる手動レイアウト調整・二層保存の確認用サンプル"
tags: ["Lucivo", "PlantUML", "Package", "ManualLayout", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# PlantUML パッケージ図

```` ```plantuml ````（または ```` ```puml ````）ブロックに記述したパッケージ図を、**外部サーバー通信なしの完全オフライン**で直接 SVG 描画します。
さらに、プレビュー画面および Expand モーダル上で**手動レイアウト調整**と**二層保存（`' lucivo-layout:` インラインコメント / 外部 `.lucivo-layout.json`）**が行えます。

> [!TIP]
> **手動レイアウトの操作方法**
> - **要素の移動**: クラスやコンポーネント等の要素をドラッグすると移動し、親パッケージ枠が自動で追従伸縮します。
> - **パッケージ一括移動**: パッケージのタブ／見出しをドラッグすると、所属する全子孫要素と内部エッジ経由点をまとめて移動します。
> - **エッジ経由点編集**: 関係線をドラッグまたはダブルクリックすると経由点（ハンドル）を追加・移動でき、ハンドルをダブルクリックすると削除できます。
> - **保存とリセット**: 編集すると上部に操作バーが現れ、「Markdown に反映」「JSON 保存」「配置リセット」を実行できます。

---

## 1. 多段ネストと各種要素・関係線（TB 方向）

`package` / `namespace` / `folder` / 空パッケージ、内包要素（`class` / `interface` / `component` / `database`）、ステレオタイプ、インライン色指定、ノート、各種関係線をまとめて確認できる例です。

```plantuml id=arch-overview
@startuml
title Lucivo モジュール パッケージ構成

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

note right of Domain : 外部サーバー非依存の\n完全オフライン構成
@enduml
```

---

## 2. 横方向レイアウト（`left to right direction`）とコンテナ種別

`left to right direction` を指定し、`cloud` / `node` / `frame` / `package` を横方向に並べたシステム構成の例です。タブや見出しのドラッグによる一括移動を試してみてください。

```plantuml id=service-layers
@startuml
title マイクロサービス パッケージ依存関係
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

## 3. インライン手動レイアウト復元（`' lucivo-layout:`）

コードブロック内の PlantUML コメント行 `' lucivo-layout: {...}` に保存された配置から自動復元される例です。開いた時点で「手動レイアウト」バーが表示され、**「配置リセット」** で自動レイアウトへ戻す動作も確認できます。

```plantuml id=manual-restored
@startuml
title 手動レイアウト復元デモ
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
