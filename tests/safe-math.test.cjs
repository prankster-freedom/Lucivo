/**
 * tests/safe-math.test.cjs
 *
 * src/ts/utils/safe-math.ts の L1 単体テスト（境界値・異常値・オーバーフロー・分岐網羅）。
 * 実行: node tests/safe-math.test.cjs
 */
'use strict';

const assert = require('assert');
const { loadTsModule } = require('./helpers/load-ts.cjs');

const mod = loadTsModule('src/ts/utils/safe-math.ts');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

test('isPositiveNumber: 正の有限値のみ true', () => {
  assert.strictEqual(mod.isPositiveNumber(1), true);
  assert.strictEqual(mod.isPositiveNumber(0.0001), true);
  assert.strictEqual(mod.isPositiveNumber(0), false);
  assert.strictEqual(mod.isPositiveNumber(-0), false);
  assert.strictEqual(mod.isPositiveNumber(-1), false);
  assert.strictEqual(mod.isPositiveNumber(NaN), false);
  assert.strictEqual(mod.isPositiveNumber(Infinity), false);
  assert.strictEqual(mod.isPositiveNumber(-Infinity), false);
  assert.strictEqual(mod.isPositiveNumber('1'), false);
  assert.strictEqual(mod.isPositiveNumber(null), false);
  assert.strictEqual(mod.isPositiveNumber(undefined), false);
});

test('isNonZeroNumber: 非ゼロの有限値のみ true', () => {
  assert.strictEqual(mod.isNonZeroNumber(1), true);
  assert.strictEqual(mod.isNonZeroNumber(-2.5), true);
  assert.strictEqual(mod.isNonZeroNumber(0), false);
  assert.strictEqual(mod.isNonZeroNumber(-0), false);
  assert.strictEqual(mod.isNonZeroNumber(NaN), false);
  assert.strictEqual(mod.isNonZeroNumber(Infinity), false);
  assert.strictEqual(mod.isNonZeroNumber(-Infinity), false);
  assert.strictEqual(mod.isNonZeroNumber('2'), false);
});

test('toFiniteNumber: 数値・文字列（"0" 含む）・不正入力を安全変換', () => {
  assert.strictEqual(mod.toFiniteNumber(42, 1), 42);
  assert.strictEqual(mod.toFiniteNumber(0, 1), 0);
  assert.strictEqual(mod.toFiniteNumber(-3.5, 1), -3.5);
  assert.strictEqual(mod.toFiniteNumber(NaN, 7), 7);
  assert.strictEqual(mod.toFiniteNumber(Infinity, 7), 7);
  assert.strictEqual(mod.toFiniteNumber('0', 1), 0);
  assert.strictEqual(mod.toFiniteNumber(' 12.5 ', 1), 12.5);
  assert.strictEqual(mod.toFiniteNumber('', 9), 9);
  assert.strictEqual(mod.toFiniteNumber('   ', 9), 9);
  assert.strictEqual(mod.toFiniteNumber('abc', 9), 9);
  assert.strictEqual(mod.toFiniteNumber('Infinity', 9), 9);
  assert.strictEqual(mod.toFiniteNumber(null, 5), 5);
  assert.strictEqual(mod.toFiniteNumber(undefined, 5), 5);
  assert.strictEqual(mod.toFiniteNumber(true, 5), 5);
  assert.strictEqual(mod.toFiniteNumber({}, 5), 5);
});

test('toPositiveNumber: "0" や負値・非有限値を fallback へ正規化', () => {
  assert.strictEqual(mod.toPositiveNumber(2.5, 1), 2.5);
  assert.strictEqual(mod.toPositiveNumber('0.75', 1), 0.75);
  assert.strictEqual(mod.toPositiveNumber('0', 1), 1);
  assert.strictEqual(mod.toPositiveNumber(0, 1.5), 1.5);
  assert.strictEqual(mod.toPositiveNumber('-3', 2), 2);
  assert.strictEqual(mod.toPositiveNumber('', 2), 2);
  assert.strictEqual(mod.toPositiveNumber('NaN', 2), 2);
  assert.strictEqual(mod.toPositiveNumber(null, 3), 3);
  // fallback 自体が不正な場合も 1 へ最終防御
  assert.strictEqual(mod.toPositiveNumber('0', 0), 1);
  assert.strictEqual(mod.toPositiveNumber('0', -5), 1);
  assert.strictEqual(mod.toPositiveNumber('0', NaN), 1);
  // fallback 省略時は 1
  assert.strictEqual(mod.toPositiveNumber('0'), 1);
});

test('asPositiveNumber: 正の有限値ならそのまま、それ以外は null', () => {
  assert.strictEqual(mod.asPositiveNumber(10), 10);
  assert.strictEqual(mod.asPositiveNumber(0), null);
  assert.strictEqual(mod.asPositiveNumber(-1), null);
  assert.strictEqual(mod.asPositiveNumber(NaN), null);
  assert.strictEqual(mod.asPositiveNumber(Infinity), null);
});

test('safeDiv: 正常除算・0除算・非有限・オーバーフロー', () => {
  assert.strictEqual(mod.safeDiv(10, 2), 5);
  assert.strictEqual(mod.safeDiv(10, -2), -5);
  assert.strictEqual(mod.safeDiv(10, 0), 0);
  assert.strictEqual(mod.safeDiv(10, 0, 1), 1);
  assert.strictEqual(mod.safeDiv(10, -0, 1), 1);
  assert.strictEqual(mod.safeDiv(NaN, 2, 9), 9);
  assert.strictEqual(mod.safeDiv(10, NaN, 9), 9);
  assert.strictEqual(mod.safeDiv(Infinity, 2, 9), 9);
  assert.strictEqual(mod.safeDiv(10, Infinity, 9), 9);
  // オーバーフローによる Infinity 防止
  assert.strictEqual(mod.safeDiv(Number.MAX_VALUE, 1e-308, 42), 42);
});

test('safePositiveDiv: 正分母のみ許可し 0 以下は fallback', () => {
  assert.strictEqual(mod.safePositiveDiv(10, 4), 2.5);
  assert.strictEqual(mod.safePositiveDiv(10, 0, 1), 1);
  assert.strictEqual(mod.safePositiveDiv(10, -2, 1), 1);
  assert.strictEqual(mod.safePositiveDiv(NaN, 2, 3), 3);
  assert.strictEqual(mod.safePositiveDiv(10, Infinity, 3), 3);
  assert.strictEqual(mod.safePositiveDiv(Number.MAX_VALUE, 1e-308, 7), 7);
});

test('safeMod: 正常剰余・0除算・非有限', () => {
  assert.strictEqual(mod.safeMod(10, 3), 1);
  assert.strictEqual(mod.safeMod(10, -3), 1);
  assert.strictEqual(mod.safeMod(10, 0), 0);
  assert.strictEqual(mod.safeMod(10, 0, -1), -1);
  assert.strictEqual(mod.safeMod(NaN, 3, 2), 2);
  assert.strictEqual(mod.safeMod(10, Infinity, 2), 2);
});

console.log(`safe-math tests passed: ${passed}`);
