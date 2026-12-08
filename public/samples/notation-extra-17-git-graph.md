---
title: "Git コマンド列による Git グラフ描画とアニメーション（ブランチ戦略の例）"
description: "発展・詳細記法サンプル：Git コマンド列による Git グラフ描画とアニメーション（ブランチ戦略の例）"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Git コマンド列による Git グラフ描画とアニメーション（ブランチ戦略の例）

通常のシェルコードブロックに info string 属性 `git-graph`（例: ```` ```sh git-graph ````）を付与すると、実際の `git` コマンド列から DAG と可動ポインタを描画し、カード下部の操作バーから **1 コマンド＝1 ステップのアニメーション再生** ができます（他ツールでは通常のシェルコードとして読めます）。コマンド列を空行で区切ると、A4 縦横レイアウトや印刷時には各フェーズごとの複数静止画へ自動展開されます。

### 17.1 GitHub Flow の例

永続ブランチを `main` のみに保ち、機能ブランチで開発・レビュー修正を行ったあと、Pull Request で `main` へマージしてブランチを削除・リリースする流れです。

```sh git-graph
# 機能ブランチを切り、実装とレビュー修正を積む
git commit -m "chore: initial release"
git switch -c feature/login
git commit -m "feat: add login form"
git commit -m "fix: review feedback"

# Pull Request を main へマージしてリリース
git switch main
git merge --no-ff feature/login -m "Merge PR #12"
git branch -d feature/login
git tag v1.1.0
```

### 17.2 GitLab Flow（環境ブランチモデル）の例

`main` へ機能を統合したあと、下流の環境ブランチ（`pre-production` → `production`）へ Fast-forward で段階的に昇格・デプロイしていく流れです。

```sh git-graph
# 環境ブランチを準備し、feature ブランチで開発して main へ統合
git commit -m "chore: initial setup"
git branch pre-production
git branch production
git switch -c feature/billing
git commit -m "feat: add billing"
git switch main
git merge --no-ff feature/billing -m "Merge feature/billing"
git branch -d feature/billing

# 下流環境（pre-production → production）へ段階的に昇格
git switch pre-production
git merge main
git switch production
git merge pre-production
git tag v1.2.0
```

### 17.3 Canary / Official 2 段階リリース戦略（共有スキル `branch-strategy`）の例

`feature/*` を短期ブランチ `canary` へ入れてブラッシュアップし、検証が固まったら試行錯誤コミットを履歴整理（再構成）して `main` へ Fast-forward 統合し、`release/v*` で正式リリースする完全直線履歴ワークフローです。ヘッダーの **「孤立」** トグルを切り替えると、整理前の試行錯誤コミットの表示／非表示を比較できます。

```sh git-graph
# feature を canary へ統合し、検証しながらブラッシュアップ
git commit -m "chore: base on main"
git switch -c canary
git switch -c feature/search
git commit -m "feat: search prototype"
git switch canary
git merge feature/search
git branch -d feature/search
git commit -m "fix: tweak UI on canary"
git commit -m "wip: experimental tweak"

# 検証完了後、試行錯誤を整理して論理単位の 1 コミットに再構成
git reset --soft main
git commit -m "feat: search (cleaned history)"

# 整理済み canary を main へ --ff-only 統合し、release ブランチで正式リリース
git switch main
git merge --ff-only canary
git branch -d canary
git switch -c release/v1.3.0
git commit -m "chore(release): v1.3.0"
git switch main
git merge --ff-only release/v1.3.0
git branch -d release/v1.3.0
git tag v1.3.0
```
