/**
 * tests/check-doc-quality.test.cjs
 *
 * tools/check-doc-quality.cjs の単体テスト（TC-DELIVERY-022）。検査の関数に文字列を渡して、検出する不備と、検出しない書き方を確かめる。
 */

'use strict';

const assert = require('assert');
const {
  fenceStates,
  stripCodeSpans,
  slug,
  anchorsOf,
  checkTableColumns,
  checkTablePadding,
  checkLinks,
  checkAnchorLinks,
  collectDdDefinitions,
  checkDdIds,
  SKIP_ALL,
  OLD_ID_TABLE_FILES
} = require('../tools/check-doc-quality.cjs');

const split = text => text.split('\n');
const fenceOf = lines => fenceStates(lines);
const kinds = problems => problems.map(p => `${p.line}:${p.kind}`);

// フェンス: 4 つのバッククォートの中の 3 つのバッククォートでは閉じない
{
  const lines = split('a\n````md\n```js\nx\n```\n````\nb');
  assert.deepStrictEqual(fenceOf(lines), [false, true, true, true, true, true, false]);
}

// コードスパン: 長さの違うバッククォートは閉じない
assert.strictEqual(stripCodeSpans('a `x` b ``y ` z`` c'), 'a  b  c');

// 見出しの ID
assert.strictEqual(slug('3.2 `DD-A-001` — 設計'), '32-dd-a-001--設計');
assert.deepStrictEqual([...anchorsOf('# A\n## A\n```\n# no\n```')], ['a', 'a-1']);

// 表の列数
{
  const ok = split('| a | b |\n| :-- | :-- |\n| `x\\|y` | z |');
  assert.deepStrictEqual(checkTableColumns(ok, fenceOf(ok)), []);
  const bad = split('| a | b |\n| :-- | :-- |\n| `x|y` | z |');
  assert.deepStrictEqual(kinds(checkTableColumns(bad, fenceOf(bad))), ['3:table-columns']);
  const emptyHead = split('| a |  |\n| :-- | :-- |\n| 1 | 2 |');
  assert.deepStrictEqual(kinds(checkTableColumns(emptyHead, fenceOf(emptyHead))), ['1:table-columns']);
  // 1 列め（左上）が空の行見出しの表は許す
  const cornerEmpty = split('|   | 列 A | 列 B |\n| :-- | :-- | :-- |\n| 行 | 1 | 2 |');
  assert.deepStrictEqual(checkTableColumns(cornerEmpty, fenceOf(cornerEmpty)), []);
  const inFence = split('```\n| a | b |\n| 1 |\n```');
  assert.deepStrictEqual(checkTableColumns(inFence, fenceOf(inFence)), []);
}

// コードスパンのパディング・二重のバックスラッシュ
{
  const cases = [
    ['| `a      \\| b` |', 1],
    ['| `a \\ | b` |', 1],
    ['| `a\\\\ b` |', 1],
    ['| `a\\\\|b` |', 1],
    ['| `a\\|b` | 通常のセル |', 0],
    ['| 空白   2 個の文 |', 0]
  ];
  for (const [line, count] of cases) {
    const lines = [line];
    assert.strictEqual(checkTablePadding(lines, fenceOf(lines)).length >= 1 ? 1 : 0, count, line);
  }
}

// リンク切れ
{
  const exists = f => f === 'doc/a.md' || f === 'doc/b/c.md';
  const lines = split('[ok](a.md) [ok2](b/c.md#x) [ng](zz.md) [web](https://example.com/q) `[code](nope.md)`');
  assert.deepStrictEqual(kinds(checkLinks('doc/x.md', lines, fenceOf(lines), exists)), ['1:link']);
  // <…> で囲んだリンク先（ひな形のプレースホルダ）は許す
  const template = split('[<書のパス>](<相対パス>)');
  assert.deepStrictEqual(checkLinks('doc/x.md', template, fenceOf(template), exists), []);
}

// アンカー切れ
{
  const files = { 'doc/a.md': '# Alpha\n## Beta Gamma\n', 'doc/x.md': '# Self\n' };
  const readText = f => (f in files ? files[f] : null);
  const lines = split('[ok](a.md#beta-gamma) [ng](a.md#delta) [self](#self) [selfng](#zzz)');
  const result = checkAnchorLinks('doc/x.md', lines, fenceOf(lines), readText);
  assert.deepStrictEqual(result.map(p => p.message), ['アンカー切れ a.md#delta', 'アンカー切れ #zzz']);
}

// DD の ID
{
  const defined = new Set();
  collectDdDefinitions(split('| DD-VISUAL-010 | x |\n### DD-VISUAL-011 見出し\n- **DD-VISUAL-012（説明）**'), defined);
  assert.deepStrictEqual([...defined].sort(), ['DD-VISUAL-010', 'DD-VISUAL-011', 'DD-VISUAL-012']);
  const messages = text => checkDdIds('doc/x.md', split(text), defined, false).map(p => p.message);
  assert.deepStrictEqual(messages('DD-VISUAL-010〜012 と DD-VISUAL-011・012'), []);
  assert.deepStrictEqual(messages('DD-VISUAL-099'), ['定義のない ID: DD-VISUAL-099']);
  assert.deepStrictEqual(messages('DD-VISUAL-012〜010'), ['逆転した範囲: DD-VISUAL-012〜010']);
  assert.deepStrictEqual(messages('DD-VISUAL-010・099'), ['省略した番号の先が未定義: DD-VISUAL-099']);
  // 3 つめ以降の番号も参照として集める
  assert.deepStrictEqual(messages('DD-VISUAL-010・011・012'), []);
  assert.deepStrictEqual(messages('`DD-VISUAL-010`、`011`、`099`'), ['省略した番号の先が未定義: DD-VISUAL-099']);
  assert.deepStrictEqual(messages('DD-VISUAL-010・011・012・098'), ['省略した番号の先が未定義: DD-VISUAL-098']);
  assert.deepStrictEqual(messages('DD-DIAG-001'), ['旧い略号の DD: DD-DIAG-001']);
  assert.deepStrictEqual(checkDdIds('doc/2.ARCHITECTURE.md', split('DD-DIAG-001'), defined, true), []);
}

// 除外
assert.ok(SKIP_ALL.test('doc/6.change_request/CR-001.md'));
assert.ok(!SKIP_ALL.test('.claude/skills/test/spec_template.md'), '.claude/ は検査の対象');
assert.ok(!SKIP_ALL.test('doc/1.SRS.md'));
assert.ok(OLD_ID_TABLE_FILES.has('doc/2.ARCHITECTURE.md'));

console.log('check-doc-quality: all tests passed.');
