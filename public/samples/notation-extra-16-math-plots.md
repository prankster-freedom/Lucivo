---
title: "数式の補足グラフ（Visualモード）"
description: "発展・詳細記法サンプル：数式の補足グラフ（Visualモード）"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# 数式の補足グラフ（Visualモード）

インライン数式やブロック数式で書かれた 1 変数の関数（$y = f(x)$）を自動で見つけ、Visualモードに切り替えたときにプロット計算して PNG ラスター画像に変換し、数式と併記で補足グラフを表示します（高速モードでは数式のみを表示します）。

### 16.1 グラフ化の対応状況一覧

| カテゴリ         | 記法・関数                                                                                                     | グラフ化 | 備考                                   |
| :--------------- | :------------------------------------------------------------------------------------------------------------- | :------: | :------------------------------------- |
| **対象変数**     | 単一変数 $x$（$y = f(x)$ または $f(x) = \dots$）                                                               | ○        | インラインおよびブロック数式の両方で認識 |
| **三角・双曲線関数** | $\sin, \cos, \tan, \arcsin, \arccos, \arctan, \sinh, \cosh, \tanh, \operatorname{asinh}, \operatorname{acosh}, \operatorname{atanh}, \sec, \csc, \cot$ | ○ | $\sin(x)$ や $\sin 2x$、$\sin^2 x$ に対応 |
| **初等関数**     | 多項式（$x^n$）、指数（$\exp, e^x$）、対数（$\ln, \log, \log_2, \log_{10}, \log_a$）、平方根・立方根（$\sqrt{x}, \sqrt[3]{x}, \mathrm{cbrt}$） | ○ | 四則演算、分数（`\frac`）、絶対値（$\lvert x \rvert$）を含む |
| **特殊関数**     | $\mathrm{sinc}(x) = \frac{\sin x}{x}$、$\lfloor x \rfloor, \lceil x \rceil, \max(a,b), \min(a,b), \mathrm{relu}, \mathrm{sigmoid}, \mathrm{erf}, \mathrm{abs}, \mathrm{floor}, \mathrm{ceil}, \mathrm{sign}$ | ○ | 定義域に応じた不連続点・極限値の安全な描画 |
| **区分的関数**   | `\begin{cases} ... \end{cases}`（条件付き分岐・`otherwise`）                                                   | ○        | 1 変数 $x$ の条件分岐を自動プロット    |
| **定義域指定**   | $\quad (A \le x \le B)$ または $\quad (x \in [A, B])$                                                          | ○        | 数式末尾に指定してプロット範囲を限定   |
| **複数関数**     | `\begin{aligned} ... \end{aligned}`（最大 4 本）                                                               | ○        | スタイルテーマの 4 色パレットと連動して重ね合わせ |
| **微分方程式**   | 導関数・微分方程式（$y', y'', \frac{dy}{dt}, \partial$ など）                                                  | ×        | KaTeX 数式組版のみ（グラフ生成対象外） |
| **積分・変換**   | 定積分（$\int$）、極限（$\lim$）、無限大（$\infty$）、ラプラス変換・フーリエ変換（$\mathcal{L}, \mathcal{F}$） | ×        | KaTeX 数式組版のみ（グラフ生成対象外） |
| **多変数・構造** | 多変数関数（$f(x, y)$）、行列（`pmatrix` など）、数列・漸化式（$x_{n+1}$）                                     | ×        | KaTeX 数式組版のみ（グラフ生成対象外） |

### 16.2 グラフ化に対応している数式例

#### 16.2.1 基本的な初等関数（インライン表示）

本文中のインライン数式でも、数式のすぐ横にコンパクトな補足グラフが添えられます。

- **三角関数**: 正弦波 $y = \sin(x)$、余弦波 $y = \cos(x)$
- **多項式・二次関数**: 放物線 $f(x) = x^2 - 2x + 1$、二次曲線 $y = x^2 - 4x + 3$
- **指数関数**: ガウス曲線 $y = \exp(-x^2)$、指数減衰 $y = e^{-0.5x}$
- **対数・平方根**: 自然対数 $y = \ln(x)$、平方根 $y = \sqrt{x}$

#### 16.2.2 定義域（範囲指定）を添えた数式（ブロック表示）

数式の末尾に `\quad (-5 \le x \le 5)` や `\quad (x \in [-5, 5])` 形式で定義域を指定できます。

- **多項式と範囲指定（$x \in [-5, 5]$）**:

$$
y = x^2 - 2x + 1 \quad (x \in [-5, 5])
$$

- **正弦波と明示的な範囲指定（$-2\pi \le x \le 2\pi$）**:

$$
y = \sin(x) \quad (-2\pi \le x \le 2\pi)
$$

- **Sinc 関数（減衰振動）と広域定義域（$-4\pi \le x \le 4\pi$）**:

$$
f(x) = \frac{\sin(x)}{x} \quad (-4\pi \le x \le 4\pi)
$$

- **平方根関数と正の定義域**:

$$
y = \sqrt{x} \quad (0 \le x \le 16)
$$

#### 16.2.3 複数関数の重ね合わせプロット（`aligned` ブロック）

複数行（`aligned`）で複数の関数を書くと、Visualモードのスタイル配色（4 色）で重ねてプロットされます。

$$
\begin{aligned}
y &= e^{-0.3x}\sin(2x) \\
y &= e^{-0.3x} \\
y &= -e^{-0.3x}
\end{aligned}
$$

#### 16.2.4 区分的関数（`cases`）と追加初等関数（#527）

条件分岐を含む区分的関数や、立方根（負領域対応）・底付き対数・誤差関数・活性化関数も自動でプロットされます。

- **区分的関数と立方根（インラインの対数・階段関数）**: 底付き対数 $y = \log_2(x)$、床関数 $y = \lfloor x \rfloor$、ランプ関数 $y = \max(0, x)$

$$
f(x) = \begin{cases} x^2 & x \ge 0 \\ -x & x < 0 \end{cases}
$$

$$
y = \sqrt[3]{x}
$$

$$
y = \operatorname{erf}(x)
$$

$$
y = \operatorname{sigmoid}(x)
$$

### 16.3 グラフ化対象外（KaTeX による数式表示のみ）となる高度な数式例

以下の数式は 1 変数の陽関数グラフ化の対象外として安全に判定され、Lucivo の高品位な KaTeX 数式組版のみが表示されます（グラフは自動生成されず、エラーにもなりません）。

- **2階線形微分方程式（減衰振動系）**:

$$
\frac{d^2y}{dt^2} + 2\zeta\omega_n \frac{dy}{dt} + \omega_n^2 y = 0
$$

- **ラプラス変換の定義**:

$$
\mathcal{L}\{f(t)\} = F(s) = \int_0^\infty f(t)e^{-st}\,dt
$$

- **フーリエ変換の定義**:

$$
\mathcal{F}\{f(t)\} = F(\omega) = \int_{-\infty}^\infty f(t)e^{-j\omega t}\,dt
$$
