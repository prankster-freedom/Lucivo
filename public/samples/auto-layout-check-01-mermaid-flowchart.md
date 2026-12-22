---
title: "自動レイアウト検証 01: Mermaid Flowchart"
description: "Mermaid Flowchart の箱数・ネスト段数・次数・方向・ラベル長の組み合わせによる自動レイアウト課題洗い出しサンプル"
tags: ["auto-layout", "benchmark", "mermaid", "flowchart"]
---

# 自動レイアウト検証 01: Mermaid Flowchart

手動レイアウト対応図のうち、`flowchart` / `graph` の自動レイアウト品質を評価する 10 パターン（`AL-FC-01`〜`AL-FC-10`）です。

---

## AL-FC-01 小規模・フラット・疎（ベースライン）

- 条件: 箱 4 / ネスト 0 / 最大次数 2 / TB
- 観点: 最小構成でのノード間隔・矢印の素直さ

```mermaid
flowchart TB
  A[リクエスト受信] --> B[入力バリデーション]
  B --> C[業務ロジック実行]
  C --> D[レスポンス返却]
```

---

## AL-FC-02 小規模・フラット・ひし形分岐合流＋長文ラベル

- 条件: 箱 6 / ネスト 0 / 最大次数 4 / TB
- 観点: ひし形分岐の左右ラベル高さ揃え、長文分岐ラベルのノード衝突回避

```mermaid
flowchart TB
  Start([受注受付]) --> Check{在庫および与信枠が\n十分に確保されているか}
  Check -->|はい: 即時出荷処理へ進む| Ship[出荷指示を作成]
  Check -->|いいえ: 補充または審査待ち| Hold[保留キューへ登録]
  Ship --> Notify[顧客へ確定メールを送信]
  Hold --> Escalate{手動承認が必要か}
  Escalate -->|はい: 管理者へエスカレーション| Notify
  Escalate -->|いいえ: 自動キャンセル通知| Cancel([受注キャンセル])
```

---

## AL-FC-03 中規模・フラット・高次数ハブ（1 箱に 8 本集中）

- 条件: 箱 11 / ネスト 0 / 最大次数 8 / TB
- 観点: 中心ハブへのファンイン／ファンアウト集中時のラベル重なり・横幅膨張

```mermaid
flowchart TB
  C1[Web UI] -->|REST/JSON| Hub((API Gateway))
  C2[Mobile App] -->|GraphQL| Hub
  C3[Partner Batch] -->|Webhook| Hub
  Hub -->|認証検証| S1[Auth Service]
  Hub -->|注文作成| S2[Order Service]
  Hub -->|在庫引当| S3[Inventory Service]
  Hub -->|決済実行| S4[Payment Service]
  Hub -->|通知配信| S5[Notification Service]
  S2 --> DB[(Primary DB)]
  S3 --> DB
  S4 --> Audit[(Audit Log)]
```

---

## AL-FC-04 小規模・フラット・往復＆多重エッジ＋自己ループ（LR）

- 条件: 箱 6 / ネスト 0 / 最大次数 6 / LR
- 観点: 同一ペア間の 3 重エッジ・双方向エッジ・自己ループでのラベル重なり

```mermaid
flowchart LR
  Client[クライアント] -->|1. 接続要求| Server[サーバー]
  Server -->|2. チャレンジ返却| Client
  Client -->|3. 署名付き認証| Server
  Server -->|ハートビート確認| Server
  Server -->|キャッシュ参照| Cache[(Redis)]
  Cache -->|ヒット応答| Server
  Server -->|キャッシュ更新| Cache
  Server -->|永続化| DB[(PostgreSQL)]
  Server -->|監査ログ| Log[ログ収集]
  Log -->|リトライ| Log
```

---

## AL-FC-05 中規模・ネスト 1 段（並列サブグラフ 3 つ＋クロスエッジ多発）

- 条件: 箱 12 / ネスト 1 / 最大次数 4 / TB
- 観点: サブグラフ枠線・タイトルピルと矢印の干渉、サブグラフ間クロスエッジの交差

```mermaid
flowchart TB
  subgraph Front[フロントエンド領域]
    F1[検索画面]
    F2[商品詳細]
    F3[カート画面]
    F4[決済画面]
  end
  subgraph Mid[バックエンド API]
    M1[Catalog API]
    M2[Cart API]
    M3[Order API]
    M4[Pricing API]
  end
  subgraph Back[データ基盤]
    B1[(Search Index)]
    B2[(Cart Store)]
    B3[(Order DB)]
    B4[(Price Master)]
  end

  F1 -->|検索クエリ| M1
  F2 -->|商品取得| M1
  F2 -->|価格照会| M4
  F3 -->|カート更新| M2
  F3 -->|割引計算| M4
  F4 -->|注文確定| M3
  F4 -->|カート取得| M2
  M1 --> B1
  M1 --> B4
  M2 --> B2
  M3 --> B3
  M3 --> B2
  M4 --> B4
```

---

## AL-FC-06 中規模・ネスト 2 段（入れ子サブグラフ＋長距離スキップ＆戻りループ）

- 条件: 箱 12 / ネスト 2 / 最大次数 4 / TB
- 観点: 2 段ネスト枠の余白、複数層を飛び越えるスキップエッジと逆方向ループの迂回

```mermaid
flowchart TB
  Trigger([スケジュール起動]) --> Ingest
  subgraph Platform[データ処理基盤]
    subgraph Stage1[取込フェーズ]
      Ingest[ファイル取得] --> Parse[スキーマ検証]
      Parse --> Clean[正規化]
    end
    subgraph Stage2[変換・集計フェーズ]
      Clean --> Enrich[マスタ結合]
      Enrich --> Agg[日次集計]
      Agg --> QA{品質チェック}
    end
    subgraph Stage3[配信フェーズ]
      QA -->|合格| Publish[DWH 書込]
      Publish --> Notify[完了通知]
    end
  end
  QA -->|再処理要求: 欠損あり| Ingest
  Parse -->|緊急スキップ: 致命的エラー| Alert[運用アラート]
  Notify --> Archive[(長期保管)]
  Alert --> Archive
```

---

## AL-FC-07 大規模・ネスト 3 段（多段ネスト＋兄弟サブグラフ＋多方向接続）

- 条件: 箱 18 / ネスト 3 / 最大次数 5 / TB
- 観点: 3 段ネストのヘッダー重なり・枠サイズバランス・全体の縦横比

```mermaid
flowchart TB
  User([利用者]) --> EdgeGW
  subgraph Cloud[クラウド本番環境]
    subgraph Ingress[入口層]
      EdgeGW[CDN / WAF] --> LB[Load Balancer]
    end
    subgraph CoreZone[コア処理ゾーン]
      subgraph WebTier[Web ティア]
        SSR[SSR Server]
        Static[Static Assets]
      end
      subgraph AppTier[アプリティア]
        subgraph OrderDomain[注文ドメイン]
          OrdCmd[Order Command]
          OrdQry[Order Query]
        end
        subgraph BillingDomain[請求ドメイン]
          InvGen[Invoice Generator]
          PayProc[Payment Processor]
        end
      end
      subgraph DataTier[データティア]
        ReadDB[(Read Replica)]
        WriteDB[(Primary DB)]
        MQ[[Event Bus]]
      end
    end
    subgraph OpsZone[運用監視ゾーン]
      Metrics[Metrics]
      Trace[Tracing]
      Alerting[Alerting]
    end
  end

  LB --> SSR
  LB --> Static
  SSR --> OrdCmd
  SSR --> OrdQry
  OrdCmd --> WriteDB
  OrdCmd --> MQ
  OrdQry --> ReadDB
  WriteDB -.->|レプリケーション| ReadDB
  MQ --> InvGen
  MQ --> PayProc
  InvGen --> WriteDB
  PayProc --> WriteDB
  OrdCmd -.-> Metrics
  PayProc -.-> Trace
  Metrics --> Alerting
  Trace --> Alerting
```

---

## AL-FC-08 大規模・フラット・高密度メッシュ／交差多発（LR）

- 条件: 箱 16 / ネスト 0 / 最大次数 6 / LR
- 観点: 多数のノードと密なクロス接続でのエッジ交差数・ラベル視認性・横長膨張

```mermaid
flowchart LR
  N1[入力A] --> N5[変換1]
  N1 --> N6[変換2]
  N2[入力B] --> N5
  N2 --> N7[変換3]
  N3[入力C] --> N6
  N3 --> N8[変換4]
  N4[入力D] --> N7
  N4 --> N8

  N5 --> N9[集約1]
  N5 --> N10[集約2]
  N6 --> N9
  N6 --> N11[集約3]
  N7 --> N10
  N7 --> N12[集約4]
  N8 --> N11
  N8 --> N12

  N9 --> N13[出力1]
  N9 --> N14[出力2]
  N10 --> N13
  N10 --> N15[出力3]
  N11 --> N14
  N11 --> N16[出力4]
  N12 --> N15
  N12 --> N16
  N13 -->|フィードバック| N5
  N16 -->|監査参照| N8
```

---

## AL-FC-09 大規模・フラット・孤立ノード＆複数連結成分混在

- 条件: 箱 18 / ネスト 0 / 最大次数 3 / TB
- 観点: 非連結な小グラフ群と孤立ノードが混在するときの横長崩壊・アスペクト比

```mermaid
flowchart TB
  A1[認証フロー開始] --> A2[トークン発行] --> A3[セッション保存]
  B1[注文受付] --> B2[在庫確保] --> B3[出荷完了]
  C1[請求生成] --> C2[入金消込]
  D1[メール送信] --> D2[開封計測]
  E1[ログ収集] --> E2[集約] --> E3[アーカイブ]
  I1[独立設定マスタ]
  I2[祝日カレンダー]
  I3[通貨レート表]
  I4[機能フラグ一覧]
  I5[監査ポリシー定義]
```

---

## AL-FC-10 中規模・ネスト 1 段・LR 方向・長文日本語ラベル

- 条件: 箱 10 / ネスト 1 / 最大次数 5 / LR
- 観点: LR 配置での長文日本語ノード・長文エッジラベルの重なりと枠はみ出し

```mermaid
flowchart LR
  subgraph S1[申請・事前チェック工程]
    A[顧客からの契約変更申請データを受信]
    B[本人確認および契約ステータスの整合性検証]
    C[必須添付書類の形式・有効期限チェック]
  end
  subgraph S2[審査・承認・反映工程]
    D[自動審査ルールエンジンによるリスク判定]
    E[営業担当者による目視確認と差し戻し判断]
    F[上長承認ワークフローによる最終決裁]
    G[基幹契約管理システムへのマスタ反映]
    H[請求スケジュール再計算と通知送信]
  end
  Err[不備通知・再提出依頼メール送信]
  Done([手続き完了・履歴アーカイブ])

  A -->|受付番号を採番して渡す| B
  B -->|ステータス正常| C
  B -->|契約解約済み・凍結中| Err
  C -->|書類不備なし| D
  C -->|書類不足または期限切れ| Err
  D -->|低リスク: 自動承認対象| G
  D -->|中リスク: 担当者確認が必要| E
  D -->|高リスク: 上長決裁が必要| F
  E -->|承認| F
  E -->|差し戻し| Err
  F -->|決裁完了| G
  F -->|却下| Err
  G -->|反映完了イベント| H
  H --> Done
```
