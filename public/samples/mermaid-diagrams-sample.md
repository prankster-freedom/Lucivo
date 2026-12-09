---
title: "Mermaid シーケンス図・クラス図サンプル"
description: "Visualモードのスタイル配色と連動する Mermaid シーケンス図・クラス図・状態遷移図の設計サンプル"
tags: ["Lucivo", "Mermaid", "Sequence", "Class", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Mermaid シーケンス図・クラス図

Mermaid 記法で書いた設計図を、Visual モードの配色スタイルとタイポグラフィに自動連動させて美しく描画します。ツールバーのスタイルやトーンを切り替えると、図の配色も即座に追従します。

---

## 1. シーケンス図（オンライン決済フロー）

認証・在庫引当・決済承認・非同期通知までの一連のやり取りを、`alt` 分岐とアクティベーションバーで整理したシーケンス図です。

```mermaid
sequenceDiagram
  autonumber
  actor User as 購入者
  participant App as Web アプリ
  participant Order as 注文サービス
  participant Stock as 在庫サービス
  participant Pay as 決済ゲートウェイ

  User->>App: 注文を確定する
  App->>+Order: POST /orders (Idempotency-Key)
  Order->>+Stock: 在庫を仮押さえ
  Stock-->>-Order: 引当 OK (reservationId)

  Order->>+Pay: オーソリ要求 (金額・トークン)
  alt 承認成功
    Pay-->>Order: 200 Approved (txId)
    Order->>Stock: 在庫引当を確定
    Order-->>App: 201 Created (注文番号)
    App-->>User: 注文完了画面を表示
  else 与信エラー・タイムアウト
    Pay-->>-Order: 402 Declined
    Order->>Stock: 仮押さえを解放 (補償処理)
    Order-->>-App: 409 Payment Failed
    App-->>User: 別の決済手段を案内
  end

  Note over Order,Pay: 冪等キーによりリトライ時の二重課金を防止
```

---

## 2. クラス図（注文ドメインモデル）

集約ルート `Order` を中心に、値オブジェクト・明細エンティティ・決済戦略インターフェースの関係を整理したクラス図です。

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

  Order "1" *-- "1..*" OrderItem : 明細を所有
  Order --> Money : 合計金額
  OrderItem --> Money : 単価
  Order ..> PaymentMethod : 決済を委譲
  PaymentMethod <|.. CreditCardPayment
  PaymentMethod <|.. WalletPayment
```

---

## 3. 状態遷移図（注文ライフサイクル）

注文エンティティが取り得る状態と遷移条件を明確化し、不正な状態遷移を防ぎます。

```mermaid
stateDiagram-v2
  [*] --> Draft : カート作成
  Draft --> PendingPayment : 注文確定
  PendingPayment --> Confirmed : 決済承認
  PendingPayment --> Cancelled : 決済失敗 / 期限切れ
  Confirmed --> Shipped : 出荷完了
  Shipped --> Delivered : 配達完了
  Confirmed --> Cancelled : 出荷前キャンセル
  Delivered --> [*]
  Cancelled --> [*]
```
