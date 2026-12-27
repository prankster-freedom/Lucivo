/**
 * tests/check-safe-division.test.cjs
 *
 * tools/check-safe-division.cjs の L0 単体テスト。
 * 実行: node tests/check-safe-division.test.cjs
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { analyzeSource, checkSafeDivision } = require('../tools/check-safe-division.cjs');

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

test('定数リテラル・const 定数・Math.PI による除算は許可', () => {
  const code = `
    const CHUNK = 200;
    const HALF = CHUNK / 2;
    export function ok(a: number): number {
      return a / 2 + a / -4 + a / CHUNK + a / HALF + a / Math.PI + (a % 10);
    }
  `;
  const findings = analyzeSource('sample.ts', code);
  assert.deepStrictEqual(findings, []);
});

test('動的除算・剰余（/, /=, %, %=）と定数 0 除算を検知', () => {
  const code = `
    export function bad(a: number, b: number): number {
      let x = a / b;
      x /= b;
      let y = a % b;
      y %= b;
      const z = a / 0;
      return x + y + z;
    }
  `;
  const findings = analyzeSource('bad.ts', code);
  assert.strictEqual(findings.length, 5);
  assert.deepStrictEqual(findings.map(f => f.operator), ['/', '/=', '%', '%=', '/']);
  assert.ok(findings.every(f => f.rule === 'unsafe-division'));
});

test('理由付き // safe-div: コメントで抑制可、理由なしは不可', () => {
  const code = `
    export function f(a: number, b: number): number {
      // safe-div: b > 0 を上流で検証済み
      const ok1 = a / b;
      const ok2 = a / b; // safe-div: 同一行抑制
      // safe-div:
      const ng = a / b;
      return ok1 + ok2 + ng;
    }
  `;
  const findings = analyzeSource('suppress.ts', code);
  assert.strictEqual(findings.length, 1);
  assert.ok(findings[0].snippet.includes('const ng = a / b'));
});

test('Number / parseFloat / parseInt の falsy フォールバックを検知', () => {
  const code = `
    export function parseAll(raw: string): number {
      const a = Number(raw || 1);
      const b = parseFloat(raw || '20');
      const c = parseInt(raw || '-1', 10);
      // safe-number: 空文字を 0 扱いしたい
      const d = Number(raw || 1);
      const okZero = Number(raw || 0);
      return a + b + c + d + okZero;
    }
  `;
  const findings = analyzeSource('number-or.ts', code);
  assert.strictEqual(findings.length, 3);
  assert.ok(findings.every(f => f.rule === 'unsafe-number-or-fallback'));
});

test('ベースライン超過はエラー、削減時は reducible 報告', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lucivo-safe-div-'));
  try {
    const srcDir = path.join(tmp, 'src', 'ts');
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(path.join(srcDir, 'a.ts'), 'export const f = (x: number, y: number) => x / y;\n');
    fs.writeFileSync(path.join(srcDir, 'b.ts'), 'export const g = (x: number, y: number) => x / y + x % y;\n');
    const baselinePath = path.join(tmp, 'baseline.json');
    fs.writeFileSync(baselinePath, JSON.stringify({ files: { 'src/ts/a.ts': 2, 'src/ts/b.ts': 1 } }));

    const res = checkSafeDivision({ rootDir: tmp, srcDir, baselinePath });
    assert.strictEqual(res.baselineUsed, true);
    assert.ok(res.errors.some(e => e.includes('src/ts/b.ts')));
    assert.ok(res.reducible.some(r => r.includes('src/ts/a.ts: 2 -> 1')));

    const strictRes = checkSafeDivision({ rootDir: tmp, srcDir, baselinePath, strict: true });
    assert.strictEqual(strictRes.baselineUsed, false);
    assert.strictEqual(strictRes.errors.length, 3);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('現在のリポジトリ全体がベースラインなしで完全準拠（違反 0 件）であること', () => {
  const res = checkSafeDivision();
  assert.strictEqual(res.baselineUsed, false, 'ベースラインは撤廃済みであること');
  assert.strictEqual(res.totalFindings, 0, `残存違反があります: ${res.totalFindings} 件`);
  assert.deepStrictEqual(res.errors, [], `安全除算チェックに違反があります:\n${res.errors.join('\n')}`);
  assert.ok(res.filesChecked >= 200, `検査ファイル数が期待未満: ${res.filesChecked}`);
});

console.log(`check-safe-division tests passed: ${passed}`);
