---
title: Structurizr (C4 Model) Sample
description: Explore multi-view switching (System Landscape / System Context / Container / Component / Dynamic / Deployment), hierarchical drill-down, and Stage Show view navigation from a single Structurizr DSL model
author: Lucivo
tags: [Structurizr, C4 Model, Architecture]
---

# Structurizr (C4 Model) Sample

In the Web edition of Lucivo, ```` ```structurizr ```` and ```` ```structurizr-dsl ```` code blocks are parsed entirely in the browser with no server communication and rendered as interactive C4 diagrams (the standalone edition displays the raw code block with a brief notice).

- **Multi-view switching**: Switch between multiple views defined in a single model using the tabs at the top of the diagram (or the dropdown on narrow screens).
- **Hierarchical drill-down**: Click the zoom icon on an element that has a child view (Container / Component) to drill down, and use the breadcrumb bar to navigate back.
- **Expand modal, Stage Show, and Print**: View switching and drill-down also work inside the Expand modal. During Stage Show, press `[` / `]` (or `Shift+←` / `Shift+→`) to switch views within the current diagram. Printing outputs all defined views in sequence.

## 1. E-Commerce Platform (Multi-View & Drill-Down)

Because `view=Containers` is specified on the opening fence, the Container view is shown first. Try switching between `Landscape`, `Context`, `Containers`, and `Components` via the tabs, or click an element's zoom icon to drill down.

```structurizr view=Containers
workspace "E-Commerce Platform" "C4 Architecture of the E-Commerce Platform" {
  model {
    customer = person "Customer" "Browses products and places orders" {
      -> webApp "Browses catalog and checks out" "HTTPS"
    }
    operator = person "Operations Staff" "Monitors orders and inventory" {
      -> adminApp "Manages orders and stock" "HTTPS"
    }

    ecommerce = softwareSystem "E-Commerce Platform" "Core system for online sales and order processing" {
      group "Frontend" {
        webApp = container "Web Storefront" "Customer-facing catalog, cart, and checkout UI" "TypeScript / SPA"
        adminApp = container "Admin Console" "Internal UI for order and inventory management" "TypeScript / SPA"
      }

      api = container "Order & Inventory API" "Coordinates order intake, stock allocation, and payments" "Go / REST API" {
        orderCtrl = component "Order Controller" "Handles order creation and status requests" "HTTP Handler"
        inventorySvc = component "Inventory Service" "Reserves and allocates stock on checkout" "Domain Service"
        paymentClient = component "Payment Adapter" "Communicates with the external payment gateway" "Client"
        orderRepo = component "Order Repository" "Persists order records" "Repository"

        orderCtrl -> inventorySvc "Requests stock reservation"
        orderCtrl -> paymentClient "Requests payment capture"
        orderCtrl -> orderRepo "Saves order history"
      }

      db = container "Order & Catalog DB" "Stores product catalog, stock levels, and orders" "PostgreSQL" {
        tags "Database"
      }

      webApp -> orderCtrl "Calls API" "JSON / HTTPS"
      adminApp -> orderCtrl "Calls Admin API" "JSON / HTTPS"
      inventorySvc -> db "Updates & queries stock" "SQL"
      orderRepo -> db "Reads & writes orders" "SQL"
    }

    paymentGw = softwareSystem "External Payment Gateway" "External SaaS for credit card processing" {
      tags "External"
    }
    mailSys = softwareSystem "Email Delivery Service" "External service for order confirmation emails" {
      tags "External"
    }

    paymentClient -> paymentGw "Authorizes & captures" "HTTPS / JSON"
    api -> mailSys "Sends confirmation emails" "SMTP / API"
  }

  views {
    systemLandscape "Landscape" {
      include *
      title "System Landscape"
      autoLayout lr
    }

    systemContext ecommerce "Context" {
      include *
      title "E-Commerce Platform — System Context"
      autoLayout tb
    }

    container ecommerce "Containers" {
      include *
      title "E-Commerce Platform — Containers"
      autoLayout lr
    }

    component api "Components" {
      include *
      title "Order & Inventory API — Components"
      autoLayout tb
    }

    styles {
      element "Database" {
        shape Cylinder
        background #2563EB
        color #FFFFFF
      }
      element "External" {
        background #64748B
        color #FFFFFF
      }
    }
  }
}
```

## 2. Single-View Example (`structurizr-dsl`)

When a workspace defines only one view, the view switcher bar is automatically hidden so the diagram renders cleanly like any other diagram card. The `structurizr-dsl` language alias is also supported.

```structurizr-dsl
workspace "Documentation Pipeline" {
  model {
    writer = person "Author" "Writes design specs and slides in Markdown"
    lucivo = softwareSystem "Lucivo" "Browser-only Markdown & diagram presenter"
    reader = person "Reader" "Reads via Web, PDF, or Stage Show"

    writer -> lucivo "Writes Markdown / Structurizr DSL"
    lucivo -> reader "Shares via Visual Mode, Stage Show, or PDF"
  }

  views {
    systemContext lucivo "Overview" {
      include *
      title "Lucivo Workflow"
      autoLayout lr
    }
  }
}
```

## 3. Official Tutorial Pattern — Hierarchical Identifiers, Constants & Built-in `default` Theme

This example follows the [Structurizr DSL Tutorial](https://docs.structurizr.com/dsl/tutorial).

- `!identifiers hierarchical` resolves parent-qualified dotted references (`ss.wa`, `ss.db`) as well as relative in-block references without warnings.
- Constants and variables defined with `!const` / `!constant` / `!var` are expanded via `${NAME}`.
- `theme default` applies the built-in Structurizr `default` theme offline, while workspace `styles` override specific tags such as `Database` (`shape Cylinder`) and custom relationship styles (`dashed false`).

```structurizr
!const SYSTEM_NAME "Software System"

workspace "Official Tutorial Pattern" "Based on the Structurizr DSL Tutorial" {
  !identifiers hierarchical

  model {
    u = person "User" "Uses the software system"
    ss = softwareSystem "${SYSTEM_NAME}" "Core system" {
      wa = container "Web Application" "Serves the browser UI" "Java / Spring Boot"
      db = container "Database Schema" "Stores application data" "PostgreSQL" {
        tags "Database"
      }
    }

    u -> ss.wa "Uses" "HTTPS" {
      tags "Sync"
    }
    ss.wa -> ss.db "Reads from and writes to" "JDBC"
  }

  views {
    systemContext ss "Diagram1" {
      include *
      title "${SYSTEM_NAME} - System Context (Tutorial)"
      autoLayout lr
    }

    container ss "Diagram2" {
      include u ss.wa ss.db
      title "${SYSTEM_NAME} - Container View (Explicit Include & Default Theme)"
      autoLayout lr
    }

    theme default

    styles {
      element "Database" {
        shape Cylinder
        background #2563eb
        color #ffffff
      }
      relationship "Sync" {
        color #0f766e
        dashed false
      }
    }
  }
}
```

## 4. `filtered` Views & Filter Expressions (Official Cookbook)

Using [Structurizr DSL Expressions](https://docs.structurizr.com/dsl/expressions) and [Filtered views](https://docs.structurizr.com/dsl/cookbook/filtered-view/), you can project multiple focused diagrams from a single model.

- `filtered "<baseKey>" include|exclude "<tags>" "<key>"` filters a base view by tags (following the official specification, the base view itself is hidden from the view list).
- Expressions such as `include "element.tag==..."`, `exclude relationship.tag==Async`, and `include ->api->` (afferent/efferent couplings) are evaluated sequentially in declaration order.

```structurizr
workspace "Filtered & Expressions Demo" "Official filtered view and expression patterns" {
  model {
    customer = person "Customer" "Browses and places orders" {
      tags "Frontend"
    }
    shop = softwareSystem "Order Platform" {
      web = container "Web Store" "Customer SPA" "TypeScript" {
        tags "Frontend,Core"
      }
      api = container "Order API" "Order intake and inventory checks" "Go" {
        tags "Core"
      }
      worker = container "Async Worker" "Notifications and batch jobs" "Go" {
        tags "AsyncWorker"
      }
      db = container "Order DB" "Persistent order store" "PostgreSQL" {
        tags "Core,Database"
      }
    }
    mail = softwareSystem "Email Platform" "External notification SaaS" {
      tags "External"
    }

    customer -> web "Browses and orders" "HTTPS" "Sync"
    web -> api "Submits orders" "JSON / HTTPS" "Sync"
    api -> db "Persists orders" "SQL" "Sync"
    api -> worker "Publishes events" "Queue" "Async"
    worker -> mail "Sends confirmation emails" "SMTP" "Async"
  }

  views {
    container shop "BaseContainers" {
      include *
      title "All Containers (Base)"
      autoLayout lr
    }

    filtered "BaseContainers" include "Element,Relationship" "AllContainers" {
      title "Full View (Filtered All)"
      default
    }

    filtered "BaseContainers" include "Core,Frontend,Relationship" "CoreFlow" {
      title "Core Order Path Only (Filtered Include)"
    }

    filtered "BaseContainers" exclude "AsyncWorker,External" "WithoutAsync" {
      title "Exclude Async & External (Filtered Exclude)"
    }

    container shop "SyncOnlyExpr" {
      include *
      exclude relationship.tag==Async
      title "Sync Only (Expression: exclude relationship.tag==Async)"
      autoLayout lr
    }

    container shop "ApiNeighbors" {
      include ->api->
      title "Direct API Couplings (Expression: ->api->)"
      autoLayout lr
    }

    theme default

    styles {
      element "Database" {
        shape Cylinder
        background #2563eb
        color #ffffff
      }
      relationship "Async" {
        color #d97706
        dashed true
      }
    }
  }
}
```

## 5. `dynamic` Views — Numbered Interactions & Parallel Sequences (Official Cookbook)

Using the official [Structurizr DSL Dynamic View](https://docs.structurizr.com/dsl/cookbook/dynamic-view/) and [Parallel Sequences](https://docs.structurizr.com/dsl/cookbook/dynamic-view-parallel/) syntax, you can illustrate scenario-specific interaction flows with step badges.

- Supports automatic numbering (`1`, `2`, ...), explicit step prefixes (`1:`), and relationship identifier references (`rel = a -> b`).
- Parallel blocks (`{ { ... } { ... } }`) share the same step number and merge cleanly before advancing to the next step. Omitted descriptions or technologies are inherited from the static model relationships.

```structurizr
workspace "Dynamic Order Checkout" "Dynamic view example for order checkout" {
  model {
    customer = person "Customer" "Places an order"
    shop = softwareSystem "E-Commerce Platform" {
      web = container "Web Storefront" "Customer SPA" "TypeScript"
      api = container "Order API" "Order orchestration" "Go"
      stockDb = container "Inventory DB" "Stock reservation store" "PostgreSQL" {
        tags "Database"
      }
      auditQueue = container "Audit Stream" "Order event log" "Kafka" {
        tags "Queue"
      }
    }
    paymentGw = softwareSystem "Payment Gateway" "External card processing SaaS" {
      tags "External"
    }

    submitOrder = customer -> web "Clicks Place Order" "HTTPS"
    web -> api "Submits order request" "JSON / HTTPS"
    api -> stockDb "Reserves stock" "SQL"
    api -> paymentGw "Authorizes payment" "HTTPS"
    api -> auditQueue "Publishes OrderPlaced event" "Async" {
      tags "Async"
    }
    api -> web "Returns order confirmation" "JSON / HTTPS"
  }

  views {
    dynamic shop "CheckoutFlow" "Parallel validation during checkout" {
      title "Order Checkout Use Case (Dynamic View / Parallel Steps)"
      submitOrder
      web -> api "Creates order" {
        {
          api -> stockDb "Locks and reserves inventory"
        }
        {
          api -> paymentGw "Authorizes card payment"
        }
      }
      api -> auditQueue
      api -> web "Returns order number"
      autoLayout lr
    }

    container shop "StaticContainers" {
      include *
      title "Static Container Architecture (Container View)"
      autoLayout lr
    }

    theme default

    styles {
      element "Database" {
        shape Cylinder
        background #2563eb
        color #ffffff
      }
      element "Queue" {
        shape Pipe
        background #0f766e
        color #ffffff
      }
      element "External" {
        background #64748b
        color #ffffff
      }
      relationship "Async" {
        color #d97706
        dashed true
      }
    }
  }
}
```

## 6. `deployment` Views — Nested Infrastructure & Instance Relationship Replication (Official Cookbook)

Using the official [Structurizr DSL Deployment View](https://docs.structurizr.com/dsl/cookbook/deployment-view/) and [Deployment Groups](https://docs.structurizr.com/dsl/cookbook/deployment-groups/) syntax, you can map containers and software systems onto cloud or on-premises runtime infrastructure.

- Supports arbitrarily nested `deploymentNode` hierarchies (including `instances` count badges), `infrastructureNode` elements (load balancers, DNS, gateways), and `containerInstance` / `softwareSystemInstance` mappings.
- Static model relationships are automatically replicated between instances sharing a `deploymentGroup` within the same environment, preserving target element tags/shapes (such as `Cylinder` for `Database`) and drill-down links to child Component views.

```structurizr
workspace "Cloud Deployment Architecture" "Production cloud deployment example" {
  model {
    shop = softwareSystem "E-Commerce Platform" {
      web = container "Web Storefront" "Customer SPA" "TypeScript / Nginx" {
        tags "WebBrowser"
      }
      api = container "Order API" "Order & inventory REST API" "Go" {
        ctrl = component "Order Controller" "Order intake endpoints" "HTTP Handler"
        repo = component "Order Repository" "Persistence adapter" "SQLx"
        ctrl -> repo "Persists order records"
      }
      db = container "Order DB" "Orders & catalog master" "PostgreSQL 16" {
        tags "Database"
      }

      web -> api "API requests" "JSON / HTTPS"
      api -> db "Reads & writes" "SQL / TLS"
    }

    prod = deploymentEnvironment "Production" {
      deploymentNode "AWS Cloud" "Production cloud account" "ap-northeast-1" {
        alb = infrastructureNode "Application Load Balancer" "HTTPS termination & L7 routing" "AWS ALB"

        deploymentNode "ECS Cluster (Web Tier)" "Frontend runtime" "AWS Fargate" "" 2 {
          webInst = containerInstance web
        }

        deploymentNode "ECS Cluster (App Tier)" "API runtime" "AWS Fargate" "" 4 {
          apiInst = containerInstance api
        }

        deploymentNode "Amazon RDS" "Managed RDBMS" "Multi-AZ" {
          dbInst = containerInstance db
        }

        alb -> webInst "Routes traffic" "HTTPS"
      }
    }
  }

  views {
    deployment shop prod "ProdDeployment" {
      include *
      title "E-Commerce Platform — Production Deployment"
      autoLayout lr
    }

    component api "ApiComponents" {
      include *
      title "Order API — Components (Drill-Down Target)"
      autoLayout tb
    }

    theme default

    styles {
      element "WebBrowser" {
        shape WebBrowser
      }
      element "Database" {
        shape Cylinder
        background #2563eb
        color #ffffff
      }
    }
  }
}
```

## 7. Official Cookbook Patterns Including Unimplemented Syntax (Safe Skip & Warning Badge)

This example combines supported views (`Landscape` / `Containers` / `RequestPastOrders` / `DevelopmentDeployment`) with [Structurizr DSL Cookbook](https://docs.structurizr.com/dsl/cookbook) constructs that Lucivo intentionally skips for browser-only offline safety: `!include`, `!docs`, `animation`, and external `theme` URLs.

Instead of failing the entire diagram, Lucivo safely skips unsupported constructs, renders the supported views, and shows a subtle warning badge (`⚠ Warnings`) in the corner so you can inspect skipped lines.

```structurizr view=Containers
workspace "Cookbook Unimplemented Features" "Safe skip demonstration" {
  !docs docs

  model {
    !include shared-elements.dsl

    customer = person "Customer" "Searches and purchases books"
    onlineBookStore = softwareSystem "Online Book Store" "Online bookstore" {
      tags "Core"
      webapp = container "Web Application" "Storefront UI" "TypeScript"
      database = container "Database" "Orders and catalog" "PostgreSQL" {
        tags "Database"
      }
    }

    customer -> webapp "Browses and makes purchases using" "HTTPS"
    webapp -> database "Reads from and writes to" "SQL"

    development = deploymentEnvironment "Development" {
      deploymentNode "Developer Laptop" {
        containerInstance webapp
        deploymentNode "MySQL" {
          containerInstance database
        }
      }
    }
  }

  views {
    systemLandscape "Landscape" {
      include *
      title "System Landscape"
      autoLayout lr
    }

    container onlineBookStore "Containers" {
      include *
      animation {
        customer
        webapp
        database
      }
      title "Online Book Store — Containers"
      autoLayout lr
    }

    dynamic onlineBookStore "RequestPastOrders" {
      title "Request past orders feature (Dynamic View)"
      customer -> webapp "Requests past orders from"
      webapp -> database "Queries for orders using"
      autoLayout lr
    }

    deployment * development "DevelopmentDeployment" {
      include *
      title "Development Environment (Deployment View)"
      autoLayout lr
    }

    theme https://static.structurizr.com/themes/default/theme.json

    styles {
      element "Database" {
        shape Cylinder
        background #2563eb
        color #ffffff
      }
    }
  }
}
```

