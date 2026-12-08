---
title: "Supplementary Math Function Plots (Visual Mode)"
description: "Advanced & detailed Markdown notation sample: Supplementary Math Function Plots (Visual Mode)"
tags: ["Lucivo", "Markdown", "Sample"]
author:
  name: Lucivo
  role: sample
draft: false
---

# Supplementary Math Function Plots (Visual Mode)

Lucivo automatically detects single-variable explicit functions ($y = f(x)$) written in inline or block math, plots them numerically in Visual Mode, and renders crisp supplementary PNG graphs alongside the typeset equations (Fast Mode displays the equation alone).

### 16.1 Supported Function Plot Matrix

| Category                   | Syntax / Functions                                                                                              | Plotted | Notes                                                |
| :------------------------- | :-------------------------------------------------------------------------------------------------------------- | :-----: | :--------------------------------------------------- |
| **Target Variable**        | Single variable $x$ ($y = f(x)$ or $f(x) = \dots$)                                                              | Yes     | Recognized in both inline and block math             |
| **Trigonometric & Hyperbolic** | $\sin, \cos, \tan, \arcsin, \arccos, \arctan, \sinh, \cosh, \tanh, \operatorname{asinh}, \operatorname{acosh}, \operatorname{atanh}, \sec, \csc, \cot$ | Yes | Supports $\sin(x)$, $\sin 2x$, $\sin^2 x$, etc. |
| **Elementary**             | Polynomials ($x^n$), exponentials ($\exp, e^x$), logs ($\ln, \log, \log_2, \log_{10}, \log_a$), roots ($\sqrt{x}, \sqrt[3]{x}, \mathrm{cbrt}$) | Yes | Includes arithmetic, fractions (`\frac`), and absolute value ($\lvert x \rvert$) |
| **Special Functions**      | $\mathrm{sinc}(x) = \frac{\sin x}{x}$, $\lfloor x \rfloor, \lceil x \rceil, \max(a,b), \min(a,b), \mathrm{relu}, \mathrm{sigmoid}, \mathrm{erf}, \mathrm{abs}, \mathrm{floor}, \mathrm{ceil}, \mathrm{sign}$ | Yes | Safely handles discontinuities and removable limits |
| **Piecewise**              | `\begin{cases} ... \end{cases}` (conditional branches & `otherwise`)                                            | Yes     | Automatically plots conditional single-variable functions |
| **Domain Bounds**          | $\quad (A \le x \le B)$ or $\quad (x \in [A, B])$                                                               | Yes     | Appended at the end of an equation to set plot range |
| **Multi-Curve Plots**      | `\begin{aligned} ... \end{aligned}` (up to 4 curves)                                                            | Yes     | Overlays curves using the active theme's 4-color palette |
| **Differential Eqs**       | Derivatives & ODEs/PDEs ($y', y'', \frac{dy}{dt}, \partial$, etc.)                                              | No      | KaTeX typesetting only (excluded from auto-plotting) |
| **Integrals & Transforms** | Definite integrals ($\int$), limits ($\lim$), infinity ($\infty$), Laplace/Fourier ($\mathcal{L}, \mathcal{F}$) | No      | KaTeX typesetting only (excluded from auto-plotting) |
| **Multivariate / Matrix**  | Multivariable functions ($f(x, y)$), matrices (`pmatrix`, etc.), recurrences ($x_{n+1}$)                        | No      | KaTeX typesetting only (excluded from auto-plotting) |

### 16.2 Plottable Equation Examples

#### 16.2.1 Elementary Functions (Inline Display)

Inline math expressions in body prose also receive compact supplementary plots right beside the equation:

- **Trigonometric**: Sine wave $y = \sin(x)$, cosine wave $y = \cos(x)$
- **Polynomial / Quadratic**: Parabola $f(x) = x^2 - 2x + 1$, quadratic curve $y = x^2 - 4x + 3$
- **Exponential**: Gaussian curve $y = \exp(-x^2)$, exponential decay $y = e^{-0.5x}$
- **Logarithmic / Radical**: Natural logarithm $y = \ln(x)$, square root $y = \sqrt{x}$

#### 16.2.2 Equations with Explicit Domain Bounds (Block Display)

Specify plot domains at the end of an equation using `\quad (-5 \le x \le 5)` or `\quad (x \in [-5, 5])`:

- **Polynomial with domain ($x \in [-5, 5]$)**:

$$
y = x^2 - 2x + 1 \quad (x \in [-5, 5])
$$

- **Sine wave with explicit bounds ($-2\pi \le x \le 2\pi$)**:

$$
y = \sin(x) \quad (-2\pi \le x \le 2\pi)
$$

- **Sinc function (damped oscillation) over wide domain ($-4\pi \le x \le 4\pi$)**:

$$
f(x) = \frac{\sin(x)}{x} \quad (-4\pi \le x \le 4\pi)
$$

- **Square root function over positive domain**:

$$
y = \sqrt{x} \quad (0 \le x \le 16)
$$

#### 16.2.3 Multi-Function Overlay Plot (`aligned` Block)

Writing multiple functions inside an `aligned` block overlays up to four curves colored with the active Visual Mode theme palette:

$$
\begin{aligned}
y &= e^{-0.3x}\sin(2x) \\
y &= e^{-0.3x} \\
y &= -e^{-0.3x}
\end{aligned}
$$

#### 16.2.4 Piecewise Functions (`cases`) and Extended Elementary Functions (#527)

Piecewise functions using `cases`, cube roots (including negative $x$), base-$b$ logarithms, the error function, and activation functions are also plotted automatically:

- **Inline examples**: Base-2 logarithm $y = \log_2(x)$, floor function $y = \lfloor x \rfloor$, ramp function $y = \max(0, x)$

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

### 16.3 Non-Plotted Advanced Equations (KaTeX Typesetting Only)

The following equations are safely identified as outside single-variable explicit plotting scope and render cleanly using Lucivo's KaTeX typesetting without attempting plot generation or throwing errors:

- **Second-Order Linear Differential Equation (Damped Oscillator)**:

$$
\frac{d^2y}{dt^2} + 2\zeta\omega_n \frac{dy}{dt} + \omega_n^2 y = 0
$$

- **Definition of the Laplace Transform**:

$$
\mathcal{L}\{f(t)\} = F(s) = \int_0^\infty f(t)e^{-st}\,dt
$$

- **Definition of the Fourier Transform**:

$$
\mathcal{F}\{f(t)\} = F(\omega) = \int_{-\infty}^\infty f(t)e^{-j\omega t}\,dt
$$
