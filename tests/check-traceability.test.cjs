/**
 * tests/check-traceability.test.cjs
 *
 * tools/doc-id-refs.cjs（ID の参照を集める部品）と tools/check-traceability.cjs（ID のつながりの検査）の単体テスト
 * （TC-DELIVERY-023）。小さな文書とテストコードの一式を文字列で作り、検出する誤りと欠けを確かめる。
 */

'use strict';

const assert = require('assert');
const { parseRefs, expandRef, isReversed, SKIP_ALL, isOldIdAllowed } = require('../tools/doc-id-refs.cjs');
const { analyze, parseTcRows, isAutomated, parseStrict, GAP_KINDS } = require('../tools/check-traceability.cjs');

const lines = (...rows) => rows.join('\n');
const refs = text => parseRefs(text).map(r => `${r.type}:${r.domain}:${r.from}-${r.to}${r.first ? '' : '*'}`);

// ---- parseRefs ----
assert.deepStrictEqual(refs('`FR-VISUAL-001`, `FR-STAGE-002`'), ['FR:VISUAL:001-001', 'FR:STAGE:002-002']);
// 3 つめ以降の番号も集める
assert.deepStrictEqual(refs('DD-VISUAL-010・011・012'), ['DD:VISUAL:010-010', 'DD:VISUAL:011-011*', 'DD:VISUAL:012-012*']);
assert.deepStrictEqual(refs('`DD-VISUAL-010`、`011`、`012`'), ['DD:VISUAL:010-010', 'DD:VISUAL:011-011*', 'DD:VISUAL:012-012*']);
assert.deepStrictEqual(refs('DD-VISUAL-010, 011, 012'), ['DD:VISUAL:010-010', 'DD:VISUAL:011-011*', 'DD:VISUAL:012-012*']);
// 範囲と、範囲のあとの続き
assert.deepStrictEqual(refs('TC-STAGE-010〜014・020'), ['TC:STAGE:010-014', 'TC:STAGE:020-020*']);
assert.deepStrictEqual(refs('`ARC-DELIVERY-001`〜`011`'), ['ARC:DELIVERY:001-011']);
assert.deepStrictEqual(refs('FR-VISUAL-001〜FR-VISUAL-005'), ['FR:VISUAL:001-005']);
// NFR は領域を持たない
assert.deepStrictEqual(refs('NFR-001・002、NFR-008'), ['NFR::001-001', 'NFR::002-002*', 'NFR::008-008*']);
// 別の種類・領域の ID は続きにしない。3 桁でない数や、旧い形（領域なし・略号）は拾わない
assert.deepStrictEqual(refs('DD-VISUAL-010・DD-STAGE-011'), ['DD:VISUAL:010-010', 'DD:STAGE:011-011']);
assert.deepStrictEqual(refs('DD-VISUAL-010、2024 年、1000 件'), ['DD:VISUAL:010-010']);
assert.deepStrictEqual(refs('FR-007 と TC-MD-018 と DD-DIAG-001 と FR-<DOMAIN>-<nnn>'), []);

// ---- 範囲 ----
{
  const defined = new Set(['DD-VISUAL-010', 'DD-VISUAL-011', 'DD-VISUAL-020']);
  const [range] = parseRefs('DD-VISUAL-010〜020');
  assert.deepStrictEqual(expandRef(range, defined), ['DD-VISUAL-010', 'DD-VISUAL-011', 'DD-VISUAL-020']);
  assert.ok(isReversed(parseRefs('DD-VISUAL-020〜010')[0]));
  assert.ok(!isReversed(parseRefs('DD-VISUAL-010〜010')[0]));
}

// ---- 除外 ----
assert.ok(SKIP_ALL.test('tests/check-traceability.test.cjs'));
assert.ok(!SKIP_ALL.test('doc/1.SRS.md'));
assert.ok(isOldIdAllowed('doc/4.test_spec/tc-id-migration.md'));
assert.ok(!isOldIdAllowed('doc/4.test_spec/visual.md'));

// ---- TC の行 ----
{
  const text = lines(
    '| ID | 観点 | 分類 | 手順 | 期待結果 | 確認方法 | 対応 ID |',
    '| :-- | :-- | :-- | :-- | :-- | :-- | :-- |',
    '| `TC-VISUAL-010` | a | Unit | b | c | 自動（単体: `x`） | `FR-VISUAL-001` |',
    '| `TC-VISUAL-011` | a | Unit | b | c | 目視 | `FR-VISUAL-001` |',
    '',
    '| ID | 観点 | 対応 ID |',
    '| :-- | :-- | :-- |',
    '| `TC-VISUAL-012` | a | `FR-VISUAL-001` |'
  ).split('\n');
  const rows = parseTcRows(text, text.map(() => false));
  assert.deepStrictEqual(rows.map(r => [r.id, r.method]), [
    ['TC-VISUAL-010', '自動（単体: `x`）'], ['TC-VISUAL-011', '目視'], ['TC-VISUAL-012', null]
  ]);
  assert.deepStrictEqual(rows.map(r => isAutomated(r.method)), [true, false, true]);
}

// ---- analyze: 小さな一式 ----
const header = '| ID | 観点 | 分類 | 手順 | 期待結果 | 確認方法 | 対応 ID |\n| :-- | :-- | :-- | :-- | :-- | :-- | :-- |';
const baseFiles = () => [
  { path: 'doc/1.SRS.md', text: lines('| FR-VISUAL-001 | 機能 |', '| NFR-001 | 非機能 |') },
  { path: 'doc/1.SRS/features/visual.md', text: lines('| FR-VISUAL-001 | FR-001 | 機能 |', '### FR-VISUAL-001: 機能') },
  { path: 'doc/2.ARCHITECTURE.md', text: lines('| `ARC-VISUAL-001` | 判断 |', '| `ARC-VISUAL-002` | 判断 |') },
  {
    path: 'doc/3.sw_design_notes/features/visual.md',
    text: lines('アーキテクチャ: `ARC-VISUAL-001`', '| DD-VISUAL-010 | a | b |', '| DD-VISUAL-011 | a | b |', '| DD-VISUAL-012 | a | b |')
  },
  {
    path: 'doc/4.test_spec/visual.md',
    text: lines(
      header,
      '| `TC-VISUAL-010` | a | Unit | b | c | 自動 | `FR-VISUAL-001`, `DD-VISUAL-010・011` |',
      '| `TC-VISUAL-011` | a | Unit | b | c | 手動 | `DD-VISUAL-012` |',
      '| `TC-VISUAL-012` | a | Unit | b | c | 自動 | `FR-VISUAL-001` |'
    )
  },
  { path: 'tests/e2e/visual.cjs', text: lines("record('TC-VISUAL-010', true);", '// TC-VISUAL-011 は手動') }
];
const kinds = result => result.errors.map(e => `${e.kind}`);
const gapIds = (result, kind) => result.gaps.filter(g => g.kind === kind).map(g => g.message.split(': ').pop());

{
  const result = analyze(baseFiles());
  assert.deepStrictEqual(result.errors, []);
  // NFR-001 は TC から参照されない。DD-VISUAL-012 は手動の TC から参照される（参照は数える）
  assert.deepStrictEqual(gapIds(result, 'no-tc'), ['NFR-001']);
  assert.deepStrictEqual(gapIds(result, 'arc-no-dd'), ['ARC-VISUAL-002']);
  // 自動の TC-VISUAL-012 は tests/ にない。手動の TC-VISUAL-011 は突き合わせから外す
  assert.deepStrictEqual(gapIds(result, 'tc-no-impl'), ['TC-VISUAL-012']);
  assert.deepStrictEqual(result.stats, { FR: 1, NFR: 1, ARC: 2, DD: 3, TC: 3, automatedTc: 2, methodUnknown: 0 });
}

// 構造上の誤り
{
  const files = baseFiles();
  files[5].text += '\n' + lines("record('TC-VISUAL-099', true);", '// TC-VISUAL-010〜012');
  files[3].text += '\n' + lines('参照: DD-VISUAL-010・011・099 と DD-VISUAL-012〜010 と FR-VISUAL-050');
  files[1].text += '\n### FR-VISUAL-001: 二重';
  const result = analyze(files);
  assert.deepStrictEqual(kinds(result).sort(), [
    'duplicate-def', 'reversed-range', 'tests-tc-undefined', 'undefined-ref', 'undefined-ref'
  ]);
  const messages = result.errors.map(e => e.message);
  assert.ok(messages.includes('tests/ にあって仕様にない TC: TC-VISUAL-099'));
  assert.ok(messages.includes('定義のない ID: DD-VISUAL-099'), '3 つめ以降の番号も未定義を見る');
  assert.ok(messages.includes('定義のない ID: FR-VISUAL-050'));
}

// 表の行の二重: 同じファイルで 2 回、または 3 つ以上のファイルは二重。2 つのファイル（概要と詳細）は設計どおり
{
  const sameFile = baseFiles();
  sameFile[0].text += '\n| FR-VISUAL-001 | 再掲 |';
  assert.deepStrictEqual(kinds(analyze(sameFile)), ['duplicate-def']);
  const threeFiles = baseFiles();
  threeFiles.push({ path: 'doc/1.SRS/features/visual2.md', text: '| FR-VISUAL-001 | 3 つめ |' });
  assert.deepStrictEqual(kinds(analyze(threeFiles)), ['duplicate-def']);
}

// 除外したテストコードは、誤りの検査をしないが、TC の実装としては数える
{
  const files = baseFiles();
  files.push({ path: 'tests/check-traceability.test.cjs', text: "// TC-VISUAL-012 と TC-VISUAL-777（例）" });
  const result = analyze(files);
  assert.deepStrictEqual(result.errors, []);
  assert.deepStrictEqual(gapIds(result, 'tc-no-impl'), []);
}

// 置き場所の外の同じ書き方の行は、定義にならない（参照として扱う）
{
  const files = baseFiles();
  files.push({ path: 'doc/4.test_spec/README.md', text: '| FR-VISUAL-777 | 例 |' });
  assert.deepStrictEqual(kinds(analyze(files)), ['undefined-ref']);
}

// --strict は、欠けの種類を選べる
assert.strictEqual(parseStrict(['--gaps']), null);
assert.deepStrictEqual([...parseStrict(['--strict'])], GAP_KINDS);
assert.deepStrictEqual([...parseStrict(['--strict=tc-no-impl,arc-no-dd'])].sort(), ['arc-no-dd', 'tc-no-impl']);
assert.deepStrictEqual([...parseStrict(['--gaps', '--strict=no-tc'])], ['no-tc']);
assert.throws(() => parseStrict(['--strict=tc-no-impl,typo']), /typo/);
assert.throws(() => parseStrict(['--strict=']), /不正/);

// PERFORMANCE（横断）の ARC は、詳細設計がなくても arc-no-dd にしない。ほかの領域の ARC は従来どおり
{
  const files = baseFiles();
  files[2].text += '\n' + lines('| `ARC-PERFORMANCE-001` | 判断 |');
  assert.deepStrictEqual(gapIds(analyze(files), 'arc-no-dd'), ['ARC-VISUAL-002']);
}

// 廃止・置き換えたテストケース表の TC は現役定義に含めず、再利用を検出し、tools/check-*.cjs も実装先として認める
{
  const files = baseFiles();
  files[4].text += '\n\n## 廃止・置き換えたテストケース\n\n' + lines(
    '| 廃止した ID | 代わりの ID | 背景・根拠 |',
    '| :-- | :-- | :-- |',
    '| `TC-VISUAL-009` | `TC-VISUAL-010` | L1 移管に伴い廃止 |'
  );
  files.push({ path: 'tools/check-sample-static.cjs', text: '// TC-VISUAL-012 を L0 静的検査で検証' });
  const okRes = analyze(files);
  assert.deepStrictEqual(okRes.errors, []);
  assert.deepStrictEqual(gapIds(okRes, 'tc-no-impl'), []);
  assert.strictEqual(okRes.stats.TC, 3, '廃止 TC は現役定義数に含めない');

  // 廃止済み ID を現役表で再利用した場合はエラー
  files[4].text = files[4].text.replace(
    '| `TC-VISUAL-012` | a | Unit | b | c | 自動 | `FR-VISUAL-001` |',
    '| `TC-VISUAL-012` | a | Unit | b | c | 自動 | `FR-VISUAL-001` |\n| `TC-VISUAL-009` | 再利用 | Unit | b | c | 自動 | `FR-VISUAL-001` |'
  );
  const reuseRes = analyze(files);
  assert.ok(reuseRes.errors.some(e => e.kind === 'retired-id-reused' && e.message.includes('TC-VISUAL-009')));
}

console.log('check-traceability: all tests passed.');

