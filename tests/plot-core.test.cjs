/**
 * tests/plot-core.test.cjs
 *
 * L1 単体テスト:
 * - src/ts/math/plot-parser.ts（陽関数 TeX 数式の解析・拡充記法・除外判定: TC-VISUAL-036）
 * - src/ts/math/plot-renderer.ts（自動レンジ・目盛・π目盛・不連続点セグメント分割）
 */
'use strict';

const assert = require('assert');
const { loadTsModule } = require('./helpers/load-ts.cjs');

const parser = loadTsModule('src/ts/math/plot-parser.ts');
const renderer = loadTsModule('src/ts/math/plot-renderer.ts');

// ---- 1. 基本陽関数・定義域付き・拡充記法の解析 ----
{
  const supported = [
    'y = \\sin(x)',
    'f(x) = x^2 - 4x + 3',
    'y = \\frac{\\sin(x)}{x}, x \\in [-10, 10]',
    'y = \\sqrt[3]{x}',
    'y = \\log_2(x)',
    'y = \\lfloor x \\rfloor',
    'y = \\max(0, x)',
    'y = \\operatorname{asinh}(x)',
    'y = \\operatorname{erf}(x)',
    'y = \\operatorname{sigmoid}(x)',
    'f(x) = \\begin{cases} x^2 & x \\ge 0 \\\\ -x & x < 0 \\end{cases}'
  ];

  for (const tex of supported) {
    const spec = parser.parseTexPlotSpec(tex);
    assert.ok(spec && spec.fns.length >= 1, `解析できるべき数式が null: ${tex}`);
    const [lo, hi] = spec.x;
    assert.ok(Number.isFinite(lo) && Number.isFinite(hi) && hi > lo, `xRange 不正: ${tex}`);
    const mid = (lo + hi) / 2;
    const val = spec.fns[0].fn(mid === 0 ? 0.5 : mid);
    assert.ok(Number.isFinite(val), `関数評価結果が有限値であること: ${tex} -> ${val}`);
  }

  // 精度確認: f(x) = x^2 - 4x + 3 の x = 2 で -1
  const quad = parser.parseTexPlotSpec('f(x) = x^2 - 4x + 3');
  assert.ok(Math.abs(quad.fns[0].fn(2) - (-1)) < 1e-9);
  // sigmoid(0) = 0.5
  const sig = parser.parseTexPlotSpec('y = \\operatorname{sigmoid}(x)');
  assert.ok(Math.abs(sig.fns[0].fn(0) - 0.5) < 1e-9);
  // piecewise: x=-2 -> 2, x=3 -> 9
  const pw = parser.parseTexPlotSpec('f(x) = \\begin{cases} x^2 & x \\ge 0 \\\\ -x & x < 0 \\end{cases}');
  assert.strictEqual(pw.fns[0].fn(-2), 2);
  assert.strictEqual(pw.fns[0].fn(3), 9);
}

// ---- 2. 非プロット数式の除外判定 ----
{
  const rejected = [
    'E = mc^2',
    'y = x_{n+1}',
    '\\int_0^1 x^2 dx',
    '\\sum_{k=1}^{n} k',
    'a + b = c'
  ];
  for (const tex of rejected) {
    assert.strictEqual(parser.parseTexPlotSpec(tex), null, `非プロット数式が誤認識された: ${tex}`);
  }
}

// ---- 3. plot-renderer: レンジ・目盛・不連続点セグメント分割 ----
{
  const [yLo, yHi] = renderer.autoPlotRange([[[0, -1], [1, 1], [2, 0.5]]]);
  assert.ok(yLo < -1 && yHi > 1, 'autoPlotRange が上下余白を含むこと');

  const ticks = renderer.plotTicks(-4, 4, 5);
  assert.ok(ticks.length >= 3 && ticks.some(t => Math.abs(t.v) < 1e-9));

  const piTicks = renderer.plotPiTicks(-2 * Math.PI, 2 * Math.PI);
  assert.ok(piTicks.some(t => t.label.includes('π')), 'π 目盛ラベルが生成されること');

  // 1/x のような x=0 付近の発散をセグメント分割すること
  const pts = [];
  for (let i = -20; i <= 20; i++) {
    const x = i * 0.1;
    pts.push([x, x === 0 ? NaN : 1 / x]);
  }
  const sx = x => 100 + x * 40;
  const sy = y => 100 - y * 10;
  const segs = renderer.splitPlotSegments(pts, 10, 180, sx, sy);
  assert.ok(segs.length >= 2, '不連続点でセグメントが分離されること');
}

console.log('plot-core.test.cjs: all assertions passed');
