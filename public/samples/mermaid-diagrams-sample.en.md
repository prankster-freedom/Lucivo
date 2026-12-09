---
title: "Mermaid Sequence & Class Diagrams Sample"
description: "Showcase of Mermaid sequence, class, and state diagrams styled automatically with Lucivo's Visual Mode palettes"
tags: ["Lucivo", "Mermaid", "Sequence", "Class", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Mermaid Sequence & Class Diagrams

Write diagrams in standard Mermaid syntax and Lucivo automatically harmonizes their colors and typography with your chosen Visual Mode style and tone.

---

## 1. Sequence Diagram (Checkout & Payment Flow)

An end-to-end checkout flow showing inventory reservation, payment authorization, and compensating rollback inside an `alt` block.

```mermaid
sequenceDiagram
  autonumber
  actor User as Customer
  participant App as Web App
  participant Order as Order Service
  participant Stock as Inventory Service
  participant Pay as Payment Gateway

  User->>App: Confirm checkout
  App->>+Order: POST /orders (Idempotency-Key)
  Order->>+Stock: Reserve stock
  Stock-->>-Order: Reserved (reservationId)

  Order->>+Pay: Authorize charge
  alt Approved
    Pay-->>Order: 200 Approved (txId)
    Order->>Stock: Commit reservation
    Order-->>App: 201 Created (orderNo)
    App-->>User: Show confirmation
  else Declined or Timeout
    Pay-->>-Order: 402 Declined
    Order->>Stock: Release reservation (compensate)
    Order-->>-App: 409 Payment Failed
    App-->>User: Prompt another method
  end

  Note over Order,Pay: Idempotency key prevents duplicate charges on retry
```

---

## 2. Class Diagram (Order Domain Model)

A domain model centered on the `Order` aggregate root, value objects, line items, and a pluggable `PaymentMethod` interface.

```mermaid
classDiagram
  direction LR

  class Order {
    +OrderId id
    +OrderStatus status
    +Money totalAmount
    +addItem(Product, int qty)
    +confirm(PaymentMethod)
    +cancel(String reason)
  }

  class OrderItem {
    +ProductId productId
    +String title
    +int quantity
    +Money unitPrice
    +subtotal() Money
  }

  class Money {
    <<value object>>
    +int amount
    +Currency currency
    +add(Money) Money
    +multiply(int) Money
  }

  class PaymentMethod {
    <<interface>>
    +authorize(Money) PaymentResult
    +refund(String txId)
  }

  class CreditCardPayment {
    -String token
    +authorize(Money) PaymentResult
    +refund(String txId)
  }

  class WalletPayment {
    -String accountId
    +authorize(Money) PaymentResult
    +refund(String txId)
  }

  Order "1" *-- "1..*" OrderItem : owns items
  Order --> Money : total
  OrderItem --> Money : unit price
  Order ..> PaymentMethod : delegates
  PaymentMethod <|.. CreditCardPayment
  PaymentMethod <|.. WalletPayment
```

---

## 3. State Diagram (Order Lifecycle)

Explicitly defines valid transitions from draft to delivery or cancellation.

```mermaid
stateDiagram-v2
  [*] --> Draft : Create cart
  Draft --> PendingPayment : Submit order
  PendingPayment --> Confirmed : Payment approved
  PendingPayment --> Cancelled : Declined / Expired
  Confirmed --> Shipped : Dispatch parcel
  Shipped --> Delivered : Delivery confirmed
  Confirmed --> Cancelled : Cancel before dispatch
  Delivered --> [*]
  Cancelled --> [*]
```
