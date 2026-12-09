---
title: "PlantUML ユースケース図サンプル（オフライン描画）"
description: "外部サーバー不要・完全オフラインで描画される PlantUML ユースケース図と、シーケンス図の Mermaid 変換サンプル"
tags: ["Lucivo", "PlantUML", "UseCase", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# PlantUML ユースケース図

```` ```plantuml ````（または ```` ```puml ````）ブロックに記述したユースケース図を、**外部サーバー通信なしの完全オフライン**で直接 SVG 描画します。Visual モードでは選択中のスタイル配色に自動連動します。

---

## 1. オンラインストアのユースケース図

顧客・店舗スタッフ・外部決済ゲートウェイの役割と、システム境界内のユースケース（`<<include>>` / `<<extend>>` 関係を含む）を整理した例です。

```plantuml
@startuml
left to right direction

actor "購入者" as Customer
actor "店舗管理者" as Admin
actor "決済ゲートウェイ" as Payment

rectangle "オンラインストア" {
  usecase "商品を検索する" as UC_Search
  usecase "カートに追加する" as UC_Cart
  usecase "注文を確定する" as UC_Checkout
  usecase "本人認証を行う" as UC_Auth
  usecase "クーポンを適用する" as UC_Coupon
  usecase "在庫と価格を更新する" as UC_Catalog
  usecase "配送ステータスを管理する" as UC_Ship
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

## 2. 図書館管理システムのユースケース図

利用者・司書・通知基盤の責務をシンプルに整理した構成です。

```plantuml
@startuml
left to right direction

actor "利用者" as Member
actor "司書" as Librarian
actor "通知サービス" as Notifier

rectangle "図書館管理システム" {
  usecase "蔵書を検索する" as UC_Find
  usecase "図書を貸し出す" as UC_Borrow
  usecase "図書を返却する" as UC_Return
  usecase "予約を登録する" as UC_Reserve
  usecase "延滞リマインダーを送る" as UC_Remind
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

## 3. PlantUML シーケンス図のワンクリック Mermaid 変換

PlantUML のシーケンス図は、ブロック上の **「Mermaid に変換」** ボタンから標準の Mermaid `sequenceDiagram` へ変換して描画できます。

```plantuml
@startuml
actor 購入者 as User
participant 注文API as Order
participant 決済API as Pay

User -> Order : 注文リクエスト
Order -> Pay : オーソリ要求
Pay --> Order : 承認レスポンス
Order --> User : 注文確定通知
@enduml
```
