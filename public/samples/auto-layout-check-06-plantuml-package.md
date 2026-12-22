---
title: "自動レイアウト検証 06: PlantUML パッケージ図"
description: "PlantUML パッケージ図の箱数・ネスト段数・次数・交差・長距離貫通・ノート密集・折り返し・サイクルの組み合わせによる自動レイアウト課題洗い出しサンプル"
tags: ["auto-layout", "benchmark", "plantuml", "package"]
---

# 自動レイアウト検証 06: PlantUML パッケージ図

手動レイアウト対応図のうち、#622 で追加された PlantUML パッケージ図（依存ゼロ独自自動レイアウト）の品質を評価する 10 パターン（`AL-PK-01`〜`AL-PK-10`）です。

---

## AL-PK-01 小規模・ネスト 1・疎（ベースライン）

- 条件: 箱 4 / ネスト 1 / 最大次数 2 / TB
- 観点: 最小構成でのパッケージ枠・タブ・矢印接続の素直さ

```plantuml
@startuml
title AL-PK-01 基本パッケージ構成

package "UI" as UI {
  class MainView
}
package "Service" as Svc {
  class OrderService
}
package "Repository" as Repo {
  class OrderRepo
}
package "Database" as DB {
  database "PostgreSQL" as PG
}

UI --> Svc : call
Svc --> Repo : query
Repo --> DB : SQL
@enduml
```

---

## AL-PK-02 中規模・ネスト 1・記述順と依存順の逆転（交差多発テスト）

- 条件: 箱 8 / ネスト 1 / 最大次数 3 / TB
- 観点: 上層と下層で記述順が交差している場合に、層内順序最適化（バリセンター法等）で交差を削減できるか

```plantuml
@startuml
title AL-PK-02 交差多発（記述順と依存順が逆転）

package "Upper A" as UA {
  class AlphaController
}
package "Upper B" as UB {
  class BetaController
}
package "Upper C" as UC {
  class GammaController
}
package "Upper D" as UD {
  class DeltaController
}

package "Lower 4" as L4 {
  class DeltaRepo
}
package "Lower 3" as L3 {
  class GammaRepo
}
package "Lower 2" as L2 {
  class BetaRepo
}
package "Lower 1" as L1 {
  class AlphaRepo
}

UA --> L1 : use
UB --> L2 : use
UC --> L3 : use
UD --> L4 : use
UA ..> L2 : ref
UC ..> L4 : ref
@enduml
```

---

## AL-PK-03 中規模・ネスト 1・高次数ハブ（共通基盤へ 7 本集中）

- 条件: 箱 8 / ネスト 1 / 最大次数 7 / TB
- 観点: 1 パッケージに 7 本の依存が集中する際のエッジラベル衝突・接続点密集

```plantuml
@startuml
title AL-PK-03 共通基盤への高次数集中

package "Auth" as P1 { class AuthSvc }
package "Order" as P2 { class OrderSvc }
package "Billing" as P3 { class BillingSvc }
package "Inventory" as P4 { class InvSvc }
package "Shipping" as P5 { class ShipSvc }
package "Notification" as P6 { class NotifSvc }
package "Analytics" as P7 { class AnalyticsSvc }

package "Shared Kernel" as Core <<core>> {
  interface Logger
  interface EventBus
  class ResultType
}

P1 ..> Core : <<import>> 認証ログ
P2 ..> Core : <<import>> 注文イベント
P3 ..> Core : <<import>> 請求共通型
P4 ..> Core : <<import>> 在庫イベント
P5 ..> Core : <<import>> 配送ログ
P6 ..> Core : <<import>> 通知購読
P7 ..> Core : <<import>> 分析集計
@enduml
```

---

## AL-PK-04 中規模・ネスト 1・長距離スキップ＆同層非隣接エッジ（中間貫通テスト）

- 条件: 箱 9 / ネスト 1 / 最大次数 4 / TB
- 観点: 層を跨ぐ長距離エッジや同層の端から端へのエッジが、間にある別パッケージを貫通しないか

```plantuml
@startuml
title AL-PK-04 長距離スキップと同層非隣接エッジ

package "Layer1 Left" as L1A { class EntryA }
package "Layer1 Center" as L1B { class EntryB }
package "Layer1 Right" as L1C { class EntryC }

package "Layer2 Left" as L2A { class MidA }
package "Layer2 Center" as L2B { class MidB }
package "Layer2 Right" as L2C { class MidC }

package "Layer3 Left" as L3A { class LowA }
package "Layer3 Center" as L3B { class LowB }
package "Layer3 Right" as L3C { class LowC }

L1A --> L2A
L1B --> L2B
L1C --> L2C
L2A --> L3A
L2B --> L3B
L2C --> L3C

L1A ..> L3C : 長距離対角スキップ
L1C ..> L3A : 逆対角スキップ
L1B ..> L3B : 2段飛び越え
L2A --> L2C : 同層非隣接エッジ
@enduml
```

---

## AL-PK-05 小規模・ネスト 1・往復＆多重エッジ＋長文ラベル（LR）

- 条件: 箱 6 / ネスト 1 / 最大次数 6 / LR
- 観点: 同一ペア間の 3 重往復エッジでの曲線分離・長文ラベルの枠被り回避

```plantuml
@startuml
title AL-PK-05 往復・多重エッジと長文ラベル
left to right direction

package "Client App" as Client {
  class EditorUI
  class SyncAgent
}
package "Sync Server" as Server {
  class MergeEngine
  class RevisionStore
}
package "Storage" as Storage {
  database "Blob Store" as Blob
  database "Meta DB" as Meta
}

Client --> Server : 1. 差分パッチ送信 (HTTPS)
Server --> Client : 2. マージ結果スナップショット返却
Client ..> Server : 3. ハートビートおよび存在通知
Server --> Storage : バイナリ暗号化保存
Storage --> Server : 署名付き URL 発行
@enduml
```

---

## AL-PK-06 中規模・ネスト 2・全コンテナ種別混在＋空パッケージ

- 条件: 箱 13 / ネスト 2 / 最大次数 4 / TB
- 観点: `package`/`namespace`/`folder`/`frame`/`cloud`/`node`/`database` と空パッケージの混在時のサイズ・タブ・接続整合

```plantuml
@startuml
title AL-PK-06 各種コンテナ混在と 2 段ネスト

cloud "External Clients" as Clients {
  component [Web Browser] as Web
  component [CLI Tool] as Cli
}

frame "Edge Gateway" as Edge {
  interface AuthFilter
  class RateLimiter
}

node "Application Cluster" as Cluster {
  package "Order Domain" as OrderPkg <<domain>> {
    namespace "Commands" as OrdCmd {
      class CreateOrder
      class CancelOrder
    }
    folder "Queries" as OrdQry {
      class OrderReadModel
    }
    package "Reserved Extension" as EmptyPkg
  }
  package "Billing Domain" as BillPkg <<domain>> {
    class InvoiceService
    class PaymentAdapter
  }
}

database "Persistence" as Persist {
  artifact "Primary Schema" as Schema
  file "Audit Archive" as Archive
}

Clients --> Edge : HTTPS
Edge --> OrdCmd : command
Edge --> OrdQry : query
OrdCmd ..> BillPkg : <<event>>
BillPkg --> Persist : write
OrdQry --> Persist : read
@enduml
```

---

## AL-PK-07 大規模・ネスト 3（3 段ネスト＋兄弟並列＋ネスト跨ぎ依存）

- 条件: 箱 18 / ネスト 3 / 最大次数 5 / TB
- 観点: 3 段ネストのパディング累積・横幅膨張・ネストを跨いだ直接要素間エッジの視認性

```plantuml
@startuml
title AL-PK-07 3 段ネストとネスト跨ぎ依存

package "Lucivo Platform" as Root {
  package "Frontend" as FE {
    package "Editor" as Ed {
      class CodeMirrorHost
      class Toolbar
    }
    package "Preview" as Pv {
      package "Diagram" as Dg {
        class MermaidCtrl
        class StructurizrCtrl
        class PlantUmlCtrl
      }
      package "LayoutCore" as LC {
        class CanvasDrag
        class Geometry
        class Persistence
      }
    }
  }
  package "Shared" as SH {
    package "Markdown" as MD {
      class Parser
      class Renderer
    }
    package "Styles" as ST {
      class ThemeTokens
      class Decorators
    }
  }
  package "Runtime" as RT {
    package "Web" as RTW {
      class FolderStore
    }
    package "VSCode" as RTV {
      class WorkspaceBridge
    }
  }
}

CodeMirrorHost --> Parser : source
Parser --> Renderer : AST
Renderer --> MermaidCtrl
Renderer --> StructurizrCtrl
Renderer --> PlantUmlCtrl
MermaidCtrl --> CanvasDrag
PlantUmlCtrl --> CanvasDrag
CanvasDrag --> Geometry
CanvasDrag --> Persistence
Persistence --> FolderStore : json
Persistence --> WorkspaceBridge : inline
MermaidCtrl ..> ThemeTokens
PlantUmlCtrl ..> Decorators
Toolbar --> Persistence : reset
@enduml
```

---

## AL-PK-08 中規模・ネスト 1・ノート密集（全方向＋浮動ノート）

- 条件: 箱 8 / ネスト 1 / 最大次数 3 / TB
- 観点: `note right/left/top/bottom of` および浮動ノートが隣接パッケージや他ノートに重ならないか

```plantuml
@startuml
title AL-PK-08 ノート密集配置の衝突確認

package "Input" as In {
  class Loader
  class Validator
}
package "Core" as Core {
  class Engine
  class Optimizer
}
package "Output" as Out {
  class SvgWriter
  class PngExporter
}
package "Cache" as Cache {
  class MemoryCache
}

In --> Core : AST
Core --> Out : Layout
Core --> Cache : memo

note right of In : 入力パッケージ右側のノート\n隣接 Core との衝突を確認
note left of Core : Core 左側のノート\nInput との衝突を確認
note top of Core : Core 上側のノート\nタイトルや上層との衝突を確認
note bottom of Core : Core 下側のノート\n下層 Output との衝突を確認
note right of Out : 出力側ノート
note "浮動ノート 1:\n全体方針の補足メモ" as Float1
note "浮動ノート 2:\n制約事項のメモ" as Float2
@enduml
```

---

## AL-PK-09 大規模・ネスト 1・並列要素多数（同層 9 個＋孤立パッケージ）

- 条件: 箱 16 / ネスト 1 / 最大次数 3 / TB
- 観点: 1 層に多数（9 個）のパッケージが並ぶ際の折り返しバランス（固定 4 件の偏り解消）と孤立パッケージのアスペクト比

```plantuml
@startuml
title AL-PK-09 同層多数並列と孤立パッケージ混在

package "Gateway" as GW { class ApiRouter }

package "Svc 1 Auth" as S1 { class Auth }
package "Svc 2 User" as S2 { class User }
package "Svc 3 Catalog" as S3 { class Catalog }
package "Svc 4 Cart" as S4 { class Cart }
package "Svc 5 Order" as S5 { class Order }
package "Svc 6 Payment" as S6 { class Payment }
package "Svc 7 Shipping" as S7 { class Shipping }
package "Svc 8 Review" as S8 { class Review }
package "Svc 9 Search" as S9 { class Search }

package "Shared DB" as DB { database "MainDB" as MDB }

package "Standalone Tools" as T1 { class CliMigration }
package "Standalone Docs" as T2 { class SpecGenerator }
package "Standalone Lint" as T3 { class RuleChecker }
package "Standalone Seed" as T4 { class DataSeeder }
package "Standalone Bench" as T5 { class PerfRunner }

GW --> S1
GW --> S2
GW --> S3
GW --> S4
GW --> S5
GW --> S6
GW --> S7
GW --> S8
GW --> S9
S4 --> DB
S5 --> DB
S6 --> DB
@enduml
```

---

## AL-PK-10 中規模・ネスト 2・LR 方向・循環依存（サイクル）＋長文日本語ラベル

- 条件: 箱 10 / ネスト 2 / 最大次数 4 / LR
- 観点: 循環依存（サイクル）が含まれる場合のトポロジカル層割り当て、LR 方向での長文日本語ラベル間隔

```plantuml
@startuml
title AL-PK-10 LR 方向・循環依存と長文日本語ラベル
left to right direction

package "認証・認可ドメイン" as AuthDom {
  package "トークン発行" as TokenPkg {
    class JwtIssuer
  }
  package "セッション管理" as SessPkg {
    class SessionManager
  }
}

package "ワークスペースドメイン" as WsDom {
  package "プロジェクト管理" as ProjPkg {
    class ProjectService
  }
  package "権限チェック" as PermPkg {
    class AccessGuard
  }
}

package "監査・通知ドメイン" as AuditDom {
  class AuditLogger
  class AlertDispatcher
}

TokenPkg --> SessPkg : セッション登録および有効期限設定
SessPkg --> ProjPkg : 認証済みユーザーコンテキスト受け渡し
ProjPkg --> PermPkg : 操作対象リソースの権限検証を依頼
PermPkg --> TokenPkg : 失効トークン再検証による循環参照
ProjPkg --> AuditDom : 変更操作の監査ログ記録と通知発行
AuditDom --> SessPkg : 異常検知時の強制セッション失効
@enduml
```
