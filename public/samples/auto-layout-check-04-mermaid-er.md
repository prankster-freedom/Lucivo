---
title: "自動レイアウト検証 04: Mermaid ER Diagram"
description: "Mermaid ER Diagram の箱数・次数・属性数差・多重リレーション・方向・長文ラベルの組み合わせによる自動レイアウト課題洗い出しサンプル"
tags: ["auto-layout", "benchmark", "mermaid", "er"]
---

# 自動レイアウト検証 04: Mermaid ER Diagram

手動レイアウト対応図のうち、`erDiagram` の自動レイアウト品質を評価する 7 パターン（`AL-ER-01`〜`AL-ER-07`）です。

---

## AL-ER-01 小規模・基本 1:N / M:N リレーション（ベースライン）

- 条件: 箱 4 / ネスト 0 / 最大次数 2 / TB
- 観点: 最小構成でのカーディナリティ記号とラベル間隔

```mermaid
erDiagram
  CUSTOMER ||--o{ ORDER : "発注する"
  ORDER ||--|{ ORDER_ITEM : "明細を含む"
  PRODUCT ||--o{ ORDER_ITEM : "参照される"

  CUSTOMER {
    uuid id PK
    string name
  }
  ORDER {
    uuid id PK
    uuid customer_id FK
  }
  ORDER_ITEM {
    uuid id PK
    uuid order_id FK
    uuid product_id FK
  }
  PRODUCT {
    uuid id PK
    string title
  }
```

---

## AL-ER-02 中規模・高次数中心エンティティ（1 テーブルに 7 本集中）

- 条件: 箱 8 / ネスト 0 / 最大次数 7 / TB
- 観点: 中心テーブル（`USER`）へ 7 本の線が集中した際のリレーションラベル重なりと横幅膨張

```mermaid
erDiagram
  USER ||--o{ SESSION : "セッション発行"
  USER ||--o{ ORDER : "注文作成"
  USER ||--o{ REVIEW : "レビュー投稿"
  USER ||--o{ ADDRESS : "配送先登録"
  USER ||--o{ PAYMENT_METHOD : "決済手段保存"
  USER ||--o{ NOTIFICATION : "通知受信"
  USER }o--|| ROLE : "権限ロール所属"

  USER {
    uuid id PK
    string email UK
  }
  SESSION { uuid id PK }
  ORDER { uuid id PK }
  REVIEW { uuid id PK }
  ADDRESS { uuid id PK }
  PAYMENT_METHOD { uuid id PK }
  NOTIFICATION { uuid id PK }
  ROLE { uuid id PK }
```

---

## AL-ER-03 小規模・同一ペア間多重リレーション＋自己参照＋長文日本語ラベル

- 条件: 箱 5 / ネスト 0 / 最大次数 6 / TB
- 観点: 2 テーブル間の複数リレーション・自己参照・長文ラベルの衝突回避

```mermaid
erDiagram
  EMPLOYEE ||--o{ EMPLOYEE : "直属の上長として管理する"
  EMPLOYEE ||--o{ TICKET : "起票者として登録する"
  EMPLOYEE ||--o{ TICKET : "主担当者として割り当てられる"
  EMPLOYEE ||--o{ TICKET : "最終承認者として決裁する"
  TICKET }o--|| PROJECT : "対象プロジェクトに紐づく"
  TICKET ||--o{ COMMENT : "経緯コメントを保持する"
  EMPLOYEE ||--o{ COMMENT : "コメント投稿者"
  PROJECT }o--|| DEPARTMENT : "主管部門が所有する"

  EMPLOYEE {
    uuid id PK
    string full_name
  }
  TICKET {
    uuid id PK
    string summary
  }
  PROJECT {
    uuid id PK
    string code
  }
  COMMENT {
    uuid id PK
    text body
  }
  DEPARTMENT {
    uuid id PK
    string name
  }
```

---

## AL-ER-04 中規模・属性数極端混在（巨大テーブル vs 軽量中間テーブル）

- 条件: 箱 8 / ネスト 0 / 最大次数 4 / TB
- 観点: 縦に極端に長いエンティティと極小エンティティが混在するときの層高さ・エッジ接続位置

```mermaid
erDiagram
  CONTRACT ||--o{ CONTRACT_ITEM : "明細"
  CONTRACT ||--o{ BILLING_SCHEDULE : "請求計画"
  CONTRACT }o--|| ACCOUNT : "契約者"
  CONTRACT }o--|| PLAN : "適用プラン"
  CONTRACT_ITEM }o--|| OPTION : "オプション"
  BILLING_SCHEDULE ||--o{ INVOICE : "請求書生成"
  INVOICE ||--o{ PAYMENT : "入金"

  CONTRACT {
    uuid id PK
    uuid account_id FK
    uuid plan_id FK
    string contract_number UK
    string status
    date start_date
    date end_date
    date renewal_date
    boolean auto_renew
    string currency_code
    decimal monthly_amount
    string billing_cycle
    timestamp approved_at
    timestamp updated_at
  }
  CONTRACT_ITEM {
    uuid contract_id FK
    uuid option_id FK
  }
  ACCOUNT { uuid id PK }
  PLAN { uuid id PK }
  OPTION { uuid id PK }
  BILLING_SCHEDULE { uuid id PK }
  INVOICE { uuid id PK }
  PAYMENT { uuid id PK }
```

---

## AL-ER-05 大規模・EC ドメイン網状リレーション（交差・ラベル密集）

- 条件: 箱 12 / ネスト 0 / 最大次数 5 / TB
- 観点: 12 テーブルが相互に密接続した際のエッジ交差数とラベル可読性

```mermaid
erDiagram
  CUSTOMER ||--o{ CART : "カート所有"
  CUSTOMER ||--o{ ORDER : "注文"
  CUSTOMER ||--o{ ADDRESS : "住所録"
  CART ||--o{ CART_ITEM : "カート明細"
  PRODUCT ||--o{ CART_ITEM : "商品参照"
  PRODUCT ||--o{ ORDER_ITEM : "注文商品"
  PRODUCT }o--|| CATEGORY : "カテゴリ分類"
  PRODUCT ||--o{ INVENTORY : "在庫管理"
  WAREHOUSE ||--o{ INVENTORY : "倉庫保管"
  ORDER ||--|{ ORDER_ITEM : "注文明細"
  ORDER }o--|| ADDRESS : "配送先"
  ORDER ||--o{ SHIPMENT : "出荷"
  WAREHOUSE ||--o{ SHIPMENT : "出荷元"
  ORDER ||--o{ PAYMENT : "決済"
  ORDER }o--o| COUPON : "クーポン適用"
  COUPON }o--o| CATEGORY : "対象カテゴリ"
```

---

## AL-ER-06 大規模・孤立マスタ群＋複数ドメイン混在（アスペクト比）

- 条件: 箱 16 / ネスト 0 / 最大次数 3 / TB
- 観点: 非連結なドメイン群＋独立マスタが多数並んだときの横長膨張

```mermaid
erDiagram
  USER ||--o{ PROFILE : "プロフィール"
  USER ||--o{ LOGIN_HISTORY : "ログイン履歴"

  ARTICLE ||--o{ ARTICLE_TAG : "タグ付与"
  TAG ||--o{ ARTICLE_TAG : "タグ参照"
  ARTICLE ||--o{ COMMENT : "コメント"

  INVOICE ||--o{ INVOICE_LINE : "明細"
  INVOICE ||--o{ RECEIPT : "領収書"

  BATCH_JOB ||--o{ JOB_RUN : "実行履歴"

  COUNTRY_MASTER { string code PK }
  CURRENCY_MASTER { string code PK }
  TAX_RATE_MASTER { int id PK }
  HOLIDAY_MASTER { date day PK }
  ERROR_CODE_MASTER { string code PK }
  FEATURE_FLAG { string key PK }
```

---

## AL-ER-07 中規模・LR 方向・長文日本語リレーションラベル

- 条件: 箱 8 / ネスト 0 / 最大次数 4 / LR
- 観点: `direction LR` での長文ラベル衝突と水平スペースの余裕

```mermaid
erDiagram
  direction LR
  TENANT ||--o{ WORKSPACE : "複数ワークスペースを所有"
  WORKSPACE ||--o{ PROJECT : "プロジェクト単位で管理"
  PROJECT ||--o{ DOCUMENT : "設計ドキュメントを格納"
  DOCUMENT ||--o{ VERSION : "改訂履歴をスナップショット保存"
  DOCUMENT ||--o{ DIAGRAM_LAYOUT : "手動レイアウト座標を保持"
  WORKSPACE ||--o{ MEMBER : "参加メンバーと権限を紐付け"
  MEMBER ||--o{ VERSION : "改訂作成者として記録"
  MEMBER ||--o{ AUDIT_LOG : "操作監査ログを出力"
```
