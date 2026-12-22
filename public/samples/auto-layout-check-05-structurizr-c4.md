---
title: "自動レイアウト検証 05: Structurizr (C4 モデル)"
description: "Structurizr DSL の箱数・ネスト段数・次数・ビュー種別（Context / Container / Deployment / Dynamic / Landscape）の組み合わせによる自動レイアウト課題洗い出しサンプル"
tags: ["auto-layout", "benchmark", "structurizr", "c4"]
---

# 自動レイアウト検証 05: Structurizr (C4 モデル)

手動レイアウト対応図のうち、Structurizr（ELK.js 自動レイアウト）の品質を評価する 8 パターン（`AL-C4-01`〜`AL-C4-08`）です。

---

## AL-C4-01 小規模・ネスト 0・基本 `systemContext`（ベースライン）

- 条件: 箱 4 / ネスト 0 / 最大次数 3 / TB
- 観点: 最小構成でのノード間隔・矢印の素直さ

```structurizr
workspace "AL-C4-01" {
  model {
    user = person "利用者" "ブラウザから文書を閲覧"
    app = softwareSystem "Lucivo" "Markdown / 図表ビューアー"
    gh = softwareSystem "GitHub" "リポジトリ・Gist 保管"
    mail = softwareSystem "通知基盤" "メール配信"

    user -> app "文書を開く" "HTTPS"
    app -> gh "Markdown を取得" "REST API"
    app -> mail "共有通知を送信" "SMTP"
  }
  views {
    systemContext app "ctx" {
      include *
      autoLayout tb
    }
  }
}
```

---

## AL-C4-02 中規模・ネスト 1・`container` 単一境界＋外部要素

- 条件: 箱 9 / ネスト 1 / 最大次数 5 / TB
- 観点: システム境界内の複数コンテナと外部要素間の接続・境界下端見出しとラベルの非干渉

```structurizr
workspace "AL-C4-02" {
  model {
    customer = person "顧客" "EC サイト利用者"
    admin = person "運用担当者" "商品・在庫管理"
    paymentGw = softwareSystem "決済代行" "外部決済ゲートウェイ"

    shop = softwareSystem "EC プラットフォーム" "オンライン販売基盤" {
      web = container "Web フロント" "SPA 画面" "TypeScript / React"
      adminUi = container "管理画面" "運用向け画面" "TypeScript"
      api = container "Backend API" "業務 API 群" "Node.js"
      worker = container "非同期ワーカー" "メール・集計処理" "Node.js"
      db = container "Order DB" "注文・顧客データ" "PostgreSQL"
      cache = container "Cache / Queue" "セッション・ジョブ" "Redis"
    }

    customer -> web "閲覧・購入" "HTTPS"
    admin -> adminUi "商品登録" "HTTPS"
    web -> api "API 呼出" "REST/JSON"
    adminUi -> api "管理 API" "REST/JSON"
    api -> db "読み書き" "SQL"
    api -> cache "キャッシュ・ジョブ投入" "RESP"
    api -> paymentGw "与信・決済実行" "HTTPS"
    worker -> cache "ジョブ取得" "RESP"
    worker -> db "ステータス更新" "SQL"
  }
  views {
    container shop "containers" {
      include *
      autoLayout tb
    }
  }
}
```

---

## AL-C4-03 中規模・ネスト 1・高次数ハブ（API Gateway に 8 本集中・LR）

- 条件: 箱 10 / ネスト 1 / 最大次数 8 / LR
- 観点: 1 コンテナに 8 本の関係が集中する際のエッジラベル重なり・ノード衝突

```structurizr
workspace "AL-C4-03" {
  model {
    webUser = person "Web ユーザー"
    mobileUser = person "モバイルユーザー"
    partner = softwareSystem "外部パートナー"

    platform = softwareSystem "統合サービス基盤" {
      gw = container "API Gateway" "認証・ルーティング・レート制限" "Envoy"
      auth = container "Auth Service" "OAuth2 / OIDC 認証" "Go"
      order = container "Order Service" "受注管理" "Java"
      inv = container "Inventory Service" "在庫引当" "Go"
      bill = container "Billing Service" "請求・決済" "Java"
      notif = container "Notification Service" "通知配信" "Node.js"
      search = container "Search Service" "全文検索" "Rust"
    }

    webUser -> gw "ブラウザ操作リクエスト送信" "HTTPS / REST"
    mobileUser -> gw "アプリからの API 通信" "HTTPS / GraphQL"
    partner -> gw "Webhook および連携 API 呼出" "mTLS / JSON"
    gw -> auth "トークン検証・権限チェック" "gRPC"
    gw -> order "注文作成・ステータス照会" "gRPC"
    gw -> inv "在庫数照会・仮引当" "gRPC"
    gw -> bill "請求履歴取得・決済要求" "gRPC"
    gw -> notif "通知履歴参照・購読設定" "gRPC"
    gw -> search "商品・文書キーワード検索" "HTTP/2"
  }
  views {
    container platform "hub" {
      include *
      autoLayout lr
    }
  }
}
```

---

## AL-C4-04 中規模・ネスト 2（システム境界内に複数 `group` をネスト＋クロス関係）

- 条件: 箱 12 / ネスト 2 / 最大次数 5 / TB
- 観点: 2 段ネスト（System Boundary → Group）の余白・見出し干渉・グループ跨ぎクロスエッジ

```structurizr
workspace "AL-C4-04" {
  model {
    user = person "業務ユーザー"
    sys = softwareSystem "基幹業務システム" {
      group "プレゼンテーション層" {
        portal = container "ポータル UI" "統合トップ" "React"
        reportUi = container "帳票 UI" "PDF/CSV 出力画面" "React"
      }
      group "ドメインサービス層" {
        sales = container "販売管理 API" "受注・出荷" "Java"
        accounting = container "会計連携 API" "仕訳・請求" "Java"
        inventory = container "在庫管理 API" "入出庫・棚卸" "Go"
        master = container "マスタ管理 API" "顧客・商品" "Go"
      }
      group "データ・イベント層" {
        mainDb = container "基幹 DB" "トランザクション" "PostgreSQL"
        dwh = container "分析 DWH" "集計・BI" "BigQuery"
        bus = container "Event Bus" "非同期イベント" "Kafka"
      }
    }
    erp = softwareSystem "外部会計 ERP"
    bi = softwareSystem "経営 BI ツール"

    user -> portal "業務操作" "HTTPS"
    user -> reportUi "帳票出力" "HTTPS"
    portal -> sales "受注登録" "REST"
    portal -> inventory "在庫確認" "REST"
    portal -> master "マスタ参照" "REST"
    reportUi -> accounting "請求照会" "REST"
    reportUi -> dwh "集計参照" "SQL"
    sales -> inventory "引当要求" "gRPC"
    sales -> master "顧客・商品検証" "gRPC"
    sales -> bus "受注イベント発行" "Kafka"
    sales -> mainDb "永続化" "SQL"
    bus -> accounting "売上計上" "Kafka"
    bus -> dwh "イベント取込" "Kafka"
    accounting -> mainDb "仕訳保存" "SQL"
    accounting -> erp "月次仕訳連携" "SFTP"
    inventory -> mainDb "在庫更新" "SQL"
    master -> mainDb "マスタ読込" "SQL"
    bi -> dwh "ダッシュボード参照" "HTTPS"
  }
  views {
    container sys "nested-groups" {
      include *
      autoLayout tb
    }
  }
}
```

---

## AL-C4-05 中規模・ネスト 3（`deployment` 3 段ネスト：Region → VPC → Cluster → Instance）

- 条件: 箱 12 / ネスト 3 / 最大次数 4 / TB
- 観点: 多段 `deploymentNode` のパディング・下端ラベル帯とエッジラベルの衝突・全体バランス

```structurizr
workspace "AL-C4-05" {
  model {
    sys = softwareSystem "Cloud App" {
      cdn = container "CDN" "静的配信" "CloudFront"
      web = container "Web App" "SSR" "Next.js"
      api = container "Core API" "REST API" "Go"
      worker = container "Worker" "非同期処理" "Go"
      db = container "Primary DB" "RDB" "PostgreSQL"
      replica = container "Read Replica" "参照専用" "PostgreSQL"
      redis = container "Cache" "KVS" "Redis"
    }

    cdn -> web "動的リクエスト転送" "HTTPS"
    web -> api "API 通信" "HTTPS"
    api -> db "書込" "TCP/5432"
    api -> replica "参照" "TCP/5432"
    api -> redis "キャッシュ・キュー" "TCP/6379"
    worker -> redis "ジョブ取得" "TCP/6379"
    worker -> db "バッチ更新" "TCP/5432"
    db -> replica "ストリーミング複製" "WAL"

    deploymentEnvironment "Production" {
      deploymentNode "AWS Tokyo Region" {
        deploymentNode "Edge Layer" {
          containerInstance cdn
        }
        deploymentNode "Production VPC" {
          deploymentNode "Public Subnet" {
            deploymentNode "EKS Web NodeGroup" "" "" "" 3 {
              containerInstance web
            }
          }
          deploymentNode "Private App Subnet" {
            deploymentNode "EKS API NodeGroup" "" "" "" 4 {
              containerInstance api
            }
            deploymentNode "EKS Worker NodeGroup" "" "" "" 2 {
              containerInstance worker
            }
          }
          deploymentNode "Private Data Subnet" {
            deploymentNode "RDS Multi-AZ" {
              containerInstance db
              containerInstance replica
            }
            deploymentNode "ElastiCache Cluster" {
              containerInstance redis
            }
          }
        }
      }
    }
  }
  views {
    deployment sys "Production" "deploy" {
      include *
      autoLayout tb
    }
  }
}
```

---

## AL-C4-06 小規模・`dynamic` ビュー（往復・多重ステップ・並列分岐＋番号バッジ衝突）

- 条件: 箱 6 / ネスト 1 / 最大次数 6 / LR
- 観点: 往復ステップや並列ステップの番号ピルバッジ付きラベルが重ならないか・ノードに被らないか

```structurizr
workspace "AL-C4-06" {
  model {
    user = person "購入者"
    shop = softwareSystem "注文システム" {
      web = container "Web UI"
      api = container "Order API"
      inv = container "Inventory API"
      pay = container "Payment API"
      db = container "Order DB"
    }

    user -> web "注文操作"
    web -> api "注文リクエスト"
    api -> inv "在庫確認・引当"
    inv -> api "引当結果返却"
    api -> pay "与信・決済要求"
    pay -> api "決済結果返却"
    api -> db "注文確定保存"
    api -> web "完了画面データ返却"
  }
  views {
    dynamic shop "checkout-flow" "注文確定フロー" {
      user -> web "1. 注文確定ボタン押下"
      web -> api "2. POST /orders 送信"
      {
        api -> inv "在庫仮引当を実行"
        inv -> api "引当トークンを返却"
      }
      {
        api -> pay "クレジットカード与信確保"
        pay -> api "オーソリ承認コードを返却"
      }
      api -> db "注文レコードと決済履歴を保存"
      api -> web "注文番号と領収書 URL を返却"
      autoLayout lr
    }
  }
}
```

---

## AL-C4-07 大規模・`systemLandscape`（18 要素＋孤立システム混在・アスペクト比）

- 条件: 箱 18 / ネスト 1 / 最大次数 5 / TB
- 観点: 大規模ランドスケープに複数グループと孤立システムが混在する際の極端な横長・縦横比

```structurizr
workspace "AL-C4-07" {
  model {
    p1 = person "一般顧客"
    p2 = person "法人顧客"
    p3 = person "営業担当"
    p4 = person "運用管理者"

    group "フロント領域" {
      s1 = softwareSystem "Web ストア"
      s2 = softwareSystem "法人ポータル"
      s3 = softwareSystem "モバイルアプリ"
    }
    group "コア業務領域" {
      s4 = softwareSystem "受注管理"
      s5 = softwareSystem "在庫管理"
      s6 = softwareSystem "請求管理"
      s7 = softwareSystem "顧客 CRM"
      s8 = softwareSystem "認証基盤"
    }
    group "分析・外部連携" {
      s9 = softwareSystem "データ基盤 DWH"
      s10 = softwareSystem "メール配信"
      s11 = softwareSystem "決済ゲートウェイ"
    }
    s12 = softwareSystem "社内規定ポータル" "独立システム"
    s13 = softwareSystem "研修 LMS" "独立システム"
    s14 = softwareSystem "資産管理台帳" "独立システム"

    p1 -> s1 "購入"
    p1 -> s3 "購入"
    p2 -> s2 "見積・発注"
    p3 -> s7 "商談管理"
    p4 -> s4 "受注監視"
    p4 -> s9 "レポート確認"

    s1 -> s8 "SSO"
    s2 -> s8 "SSO"
    s3 -> s8 "SSO"
    s1 -> s4 "注文送信"
    s2 -> s4 "法人注文"
    s3 -> s4 "アプリ注文"
    s4 -> s5 "在庫引当"
    s4 -> s6 "請求連携"
    s4 -> s11 "決済要求"
    s4 -> s10 "確認メール"
    s6 -> s9 "売上データ"
    s7 -> s9 "顧客分析"
    s5 -> s9 "在庫推移"
  }
  views {
    systemLandscape "landscape" {
      include *
      autoLayout tb
    }
  }
}
```

---

## AL-C4-08 小規模・同一ペア間 3 重往復関係＋長文説明（ラベル vs ノード衝突）

- 条件: 箱 6 / ネスト 1 / 最大次数 6 / TB
- 観点: 同一コンテナ間の双方向・多重関係で `resolveEdgeLabelCollisions` がラベルを押し出した際にノードや境界見出しへ被らないか

```structurizr
workspace "AL-C4-08" {
  model {
    sys = softwareSystem "同期基盤" {
      client = container "ローカルクライアント" "デスクトップアプリ" "Electron"
      syncApi = container "同期 API サーバー" "差分マージ" "Go"
      storage = container "オブジェクトストレージ" "バイナリ保管" "S3"
      metaDb = container "メタデータ DB" "リビジョン管理" "PostgreSQL"
      notifier = container "Push 通知サーバー" "変更ブロードキャスト" "WebSocket"
      audit = container "監査ログ基盤" "改ざん検知保管" "OpenSearch"
    }

    client -> syncApi "1. 差分パッチをアップロード送信" "HTTPS / Protobuf"
    syncApi -> client "2. 競合解決済みの最新スナップショットを返却" "HTTPS / Protobuf"
    client -> syncApi "3. ハートビートおよびカーソル位置を定期同期" "HTTPS / JSON"
    syncApi -> storage "添付バイナリを暗号化保存" "HTTPS"
    storage -> syncApi "署名付きダウンロード URL を返却" "HTTPS"
    syncApi -> metaDb "リビジョンとロック情報を更新" "SQL"
    syncApi -> notifier "他端末への変更イベントを通知" "gRPC"
    notifier -> client "リアルタイム更新通知をプッシュ配信" "WSS"
    syncApi -> audit "同期操作とアクセス元を監査記録" "HTTPS"
  }
  views {
    container sys "multi-edges" {
      include *
      autoLayout tb
    }
  }
}
```
