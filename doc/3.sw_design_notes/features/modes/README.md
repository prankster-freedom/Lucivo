---
title: Lucivo 詳細設計書 PRESENTMODE（発表モード）目次
description: 発表モードの詳細設計の一覧と、PRESENTMODE ドメインの責務・統合契約・変更軸。
tags: ["Lucivo", "詳細設計", "PRESENTMODE", "発表モード"]
---

# PRESENTMODE（発表モード）の詳細設計 目次

モードの一覧は登録表（`src/ts/modes/modes.json`）で、本書の表は登録表と同じ行にする（`npm run lint` で確かめる）。登録と host の設計は [2.ARCHITECTURE.md](../../../2.ARCHITECTURE.md) 5.8（`ARC-PRESENTMODE-001`〜`011`）にある。

| モード                                  | 詳細設計                         | 対応する要求 |
| :-------------------------------------- | :------------------------------- | :----------- |
| ミュージアム・ウォーク（`museum-walk`） | [museum-walk.md](museum-walk.md) | [museum-walk.md](../../../1.SRS/features/modes/museum-walk.md)（`FR-PRESENTMODE-001`） |

- 詳細設計の ID は `DD-PRESENTMODE-<nnn>` で、モードをまたいで 1 つの番号の体系を使う。デザイン仕様の `DTP-MWLK-<nnn>` は、デザイン仕様側の ID である。

## 設計の 5 要素

### Functional Responsibilities

- Web 版先行の拡張発表モード群（現在は `museum-walk`）の登録、メニューの生成、動的ロード
- 各モードの実装。`src/ts/modes/<id>/` の中に閉じる
- 共通の品質の関門（起動・エラー・狭い幅・`Esc`）の検査（`ARC-PRESENTMODE-007`）

### Encapsulated Knowledge

- 登録表のスキーマ（`id` / `label` / `stage` / `gateSkip`）と、配布先ごとの埋め込み
- `ModeHost` 契約（`window.LucivoModes.register(id, { enter, exit, info? })`）
- モード固有の知識（例: `museum-walk` の空間の割り付け・カメラワーク）は、各モードの詳細設計に閉じる

### Subdomain Classification

Core / プラグイン（揮発性: 高。追加と廃止が定期的に起きるため、`modes/` に閉じる）。根拠は [2.ARCHITECTURE.md](../../../2.ARCHITECTURE.md) 4.1。

### Integration Contracts

結合度の評価は [2.ARCHITECTURE.md](../../../2.ARCHITECTURE.md) 4.2 が正本で、本書では再評価しない。

| 相手     | 方向               | 強度          | 共有する知識                    | 契約の定義箇所               |
| :------- | :----------------- | :------------ | :------------------------------ | :--------------------------- |
| `WORKSPACE`（`present-modes.ts`） | WORKSPACE → モード | Contract | `ModeHost`、登録表 | `ARC-PRESENTMODE-001`, `006` |
| `VISUAL` | モード → VISUAL    | Model（現状） | スラブの DOM クラスの暗黙の構造 | `ARC 4.4` の Risk 5（Minor） |
| `I18N`   | モード → host      | Contract      | `host.lang()`                   | `ARC-I18N-003`               |

### Change Vectors

次の変更は、PRESENTMODE（`modes/` の中）だけで済む。

- 発表モードの追加（登録表の 1 行とモードのファイル）、廃止（登録表の 1 行とモードのファイルを消す）
- モード固有のカメラワーク・操作・調整パネルの変更
