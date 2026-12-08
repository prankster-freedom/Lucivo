---
title: "色とインラインスタイリング（HTML style 属性）"
description: "発展・詳細記法サンプル：色とインラインスタイリング（HTML style 属性）"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# 色とインラインスタイリング（HTML style 属性）

DOMPurify により安全性が検証された `style` 属性を使用して、特定の文字色、背景色のハイライト、枠線ボックス、バッジ風の表示を作成できます。

### 10.1 インライン文字色とタイポグラフィ

- 単色の文字色: <span style="color: #e11d48; font-weight: bold;">危険・エラー（赤色）</span>、<span style="color: #2563eb; font-weight: bold;">情報・プライマリ（青色）</span>、<span style="color: #16a34a; font-weight: bold;">成功・正常（緑色）</span>、<span style="color: #d97706; font-weight: bold;">警告・注意（橙色）</span>
- パステル調の背景ハイライト:
  - <span style="background-color: #fee2e2; color: #991b1b; padding: 2px 6px; border-radius: 4px; font-weight: 500;">Critical Alert</span>
  - <span style="background-color: #e0f2fe; color: #075985; padding: 2px 6px; border-radius: 4px; font-weight: 500;">Info Notice</span>
  - <span style="background-color: #dcfce7; color: #166534; padding: 2px 6px; border-radius: 4px; font-weight: 500;">Passed 100%</span>
  - <span style="background-color: #fef3c7; color: #92400e; padding: 2px 6px; border-radius: 4px; font-weight: 500;">Pending Review</span>
- 装飾下線: <span style="text-decoration: underline wavy #3b82f6; text-underline-offset: 4px;">波線の下線で強調されたフレーズ</span>

### 10.2 ステータスバッジとピル表示

丸みを持たせたラベルやステータスピルを文中で利用できます。

- ステータス: <span style="display: inline-block; padding: 2px 10px; font-size: 0.75rem; font-weight: 700; border-radius: 9999px; background: #2563eb; color: #ffffff;">v0.6.0 RELEASE</span>
- バージョン比較: <span style="display: inline-block; padding: 2px 8px; font-size: 0.75rem; font-weight: 600; border-radius: 4px; background: rgba(100, 116, 139, 0.15); color: var(--text-primary); border: 1px solid var(--border-subtle);">LTS</span>
- 難易度バッジ: <span style="display: inline-block; padding: 2px 8px; font-size: 0.75rem; font-weight: 600; border-radius: 4px; background: rgba(34, 197, 94, 0.15); color: #16a34a;">難易度: 低</span>

### 10.3 カスタム情報ブロック（装飾枠）

標準のアラートとは異なる独自デザインの情報パネルや引用ボックスです。

<div style="border-left: 4px solid #3b82f6; padding: 12px 16px; margin: 1rem 0; background: rgba(59, 130, 246, 0.08); border-radius: 0 8px 8px 0;">
  <strong style="color: #2563eb;">カスタムインフォメーション</strong><br>
  CSS 変数（<code>var(--text-primary)</code>）や透過色を活用することで、Light モードと Dark モードの双方で自然に馴染む情報ボックスを構築できます。
</div>

<div style="border: 1px solid var(--border-strong); padding: 14px 18px; margin: 1rem 0; border-radius: 8px; background: var(--panel-sub);">
  <div style="font-weight: 700; margin-bottom: 6px;">カード型コンテナ</div>
  境界線と角丸を持たせたカード形式で、関連する設計上の決定事項や前提条件をグループ化して提示できます。
</div>
