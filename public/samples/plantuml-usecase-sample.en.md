---
title: "PlantUML Use Case Diagram Sample (Offline Rendering)"
description: "Offline PlantUML use case diagram rendering and one-click sequence-to-Mermaid conversion sample"
tags: ["Lucivo", "PlantUML", "UseCase", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# PlantUML Use Case Diagrams

Write standard ```` ```plantuml ```` (or ```` ```puml ````) use case blocks and Lucivo renders them directly as **100% offline SVG** without external servers. Colors automatically adapt to your active Visual Mode palette.

---

## 1. Online Store Use Case Diagram

Models primary and secondary actors alongside system boundaries, `<<include>>`, and `<<extend>>` relationships.

```plantuml
@startuml
left to right direction

actor "Customer" as Customer
actor "Store Admin" as Admin
actor "Payment Gateway" as Payment

rectangle "Online Store" {
  usecase "Search Catalog" as UC_Search
  usecase "Add to Cart" as UC_Cart
  usecase "Checkout Order" as UC_Checkout
  usecase "Verify Identity" as UC_Auth
  usecase "Apply Coupon" as UC_Coupon
  usecase "Update Inventory" as UC_Catalog
  usecase "Manage Shipping" as UC_Ship
}

Customer --> UC_Search
Customer --> UC_Cart
Customer --> UC_Checkout

UC_Checkout ..> UC_Auth : <<include>>
UC_Coupon ..> UC_Checkout : <<extend>>
UC_Checkout --> Payment

Admin --> UC_Catalog
Admin --> UC_Ship
@enduml
```

---

## 2. Library Management Use Case Diagram

A compact system boundary separating member self-service, librarian workflows, and outbound reminders.

```plantuml
@startuml
left to right direction

actor "Member" as Member
actor "Librarian" as Librarian
actor "Notification Service" as Notifier

rectangle "Library System" {
  usecase "Search Books" as UC_Find
  usecase "Check Out Book" as UC_Borrow
  usecase "Return Book" as UC_Return
  usecase "Place Hold" as UC_Reserve
  usecase "Send Overdue Notice" as UC_Remind
}

Member --> UC_Find
Member --> UC_Reserve
Librarian --> UC_Borrow
Librarian --> UC_Return
UC_Reserve ..> UC_Find : <<include>>
UC_Return ..> UC_Remind : <<extend>>
UC_Remind --> Notifier
@enduml
```

---

## 3. One-Click PlantUML Sequence to Mermaid Conversion

For PlantUML sequence diagrams, click **"Convert to Mermaid"** on the block header to convert and render them natively with Mermaid.

```plantuml
@startuml
actor Customer as User
participant OrderAPI as Order
participant PaymentAPI as Pay

User -> Order : Place order
Order -> Pay : Authorize charge
Pay --> Order : Approved
Order --> User : Confirmation
@enduml
```
