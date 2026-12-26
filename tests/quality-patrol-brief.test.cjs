/**
 * tests/quality-patrol-brief.test.cjs
 *
 * tools/quality-patrol-brief.cjs と PATROL_PARTS 網羅性の単体テスト。
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { PATROL_PARTS } = require('../tools/test-impact-map.cjs');
const { collectCandidateSources, formatPartsList, formatPartBrief } = require('../tools/quality-patrol-brief.cjs');

const ROOT = path.resolve(__dirname, '..');

// 1. 9 パート定義と全パートのブリーフ生成
assert.strictEqual(PATROL_PARTS.length, 9, '巡回パート数は 9 であること');
const listMd = formatPartsList(ROOT);
assert.ok(listMd.includes('9 パート一覧'));

for (const part of PATROL_PARTS) {
  const brief = formatPartBrief(part.id, ROOT);
  assert.ok(brief && brief.includes(`Part ${part.id}`), `Part ${part.id} のブリーフが生成できること`);
  assert.ok(brief.includes('SQuaRE'), `Part ${part.id} のブリーフに SQuaRE 観点が含まれること`);
  for (const docPath of part.docPaths) {
    assert.ok(fs.existsSync(path.join(ROOT, docPath)), `Part ${part.id} の対応文書が実在しません: ${docPath}`);
  }
}

// 2. src/ts および src/css 配下の全ファイルがいずれかのパートに含まれること
const allSources = collectCandidateSources(ROOT).filter(f => f.startsWith('src/ts/') || f.startsWith('src/css/'));
const uncovered = allSources.filter(file => !PATROL_PARTS.some(p => p.sourceMatchers.some(re => re.test(file))));
assert.deepStrictEqual(uncovered, [], `PATROL_PARTS に未所属のソースがあります:\n${uncovered.join('\n')}`);

console.log('quality-patrol-brief.test.cjs: all assertions passed');
