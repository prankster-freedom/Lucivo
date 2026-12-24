/**
 * tests/text-decode-and-formatter.test.cjs
 *
 * L1/L2 単体・結合テスト:
 * - src/ts/utils/text-decode.ts（文字コード判定 10 種・改行 LF 正規化: TC-FILEIO-030）
 * - src/ts/formatter/index.ts（Markdown 自動整形・表列揃え・冪等性: TC-FILEIO-033, TC-FILEIO-034）
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadTsModule, ROOT } = require('./helpers/load-ts.cjs');

const textDecode = loadTsModule('src/ts/utils/text-decode.ts');
const formatter = loadTsModule('src/ts/formatter/index.ts', {
  globals: { window: {} }
});

// ---- 1. text-decode: 10 種の文字コード・改行フィクスチャ検証 ----
{
  const encDir = path.join(ROOT, 'tests', 'fixtures', 'encoding');
  const expectedLf = fs.readFileSync(path.join(encDir, 'source.md'), 'utf8').replace(/\r\n?/g, '\n');

  const cases = [
    { file: 'utf8-lf.md', encoding: 'UTF-8', newline: 'LF', utf8: true },
    { file: 'utf8-crlf.md', encoding: 'UTF-8', newline: 'CRLF', utf8: true },
    { file: 'utf8-bom-crlf.md', encoding: 'UTF-8 (BOM)', newline: 'CRLF', utf8: true },
    { file: 'utf16le-bom-crlf.md', encoding: 'UTF-16LE', newline: 'CRLF', utf8: false },
    { file: 'sjis-lf.md', encoding: 'Shift_JIS', newline: 'LF', utf8: false },
    { file: 'sjis-crlf.md', encoding: 'Shift_JIS', newline: 'CRLF', utf8: false },
    { file: 'eucjp-lf.md', encoding: 'EUC-JP', newline: 'LF', utf8: false },
    { file: 'iso2022jp-lf.md', encoding: 'ISO-2022-JP', newline: 'LF', utf8: false }
  ];

  for (const c of cases) {
    const buf = fs.readFileSync(path.join(encDir, c.file));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const decoded = textDecode.decodeMarkdown(ab);
    assert.strictEqual(decoded.encoding, c.encoding, `${c.file}: encoding mismatch`);
    assert.strictEqual(decoded.newline, c.newline, `${c.file}: newline mismatch`);
    assert.strictEqual(textDecode.isUtf8Family(decoded.encoding), c.utf8, `${c.file}: isUtf8Family`);
    assert.strictEqual(decoded.text, expectedLf, `${c.file}: decoded text mismatch`);
    assert.ok(!decoded.text.includes('\r'), `${c.file}: CR should be normalized to LF`);
  }

  // CR のみ・混在改行の判定と正規化
  assert.strictEqual(textDecode.detectNewline('a\rb\rc'), 'CR');
  assert.strictEqual(textDecode.detectNewline('a\r\nb\nc'), 'mixed');
  assert.strictEqual(textDecode.normalizeText('\uFEFFa\r\nb\rc'), 'a\nb\nc');

  const mixedBuf = fs.readFileSync(path.join(encDir, 'utf8-mixed.md'));
  const mixedRes = textDecode.decodeMarkdown(mixedBuf.buffer.slice(mixedBuf.byteOffset, mixedBuf.byteOffset + mixedBuf.byteLength));
  assert.strictEqual(mixedRes.newline, 'mixed');
  assert.ok(!mixedRes.text.includes('\r'));
}

// ---- 2. formatter: messy.md → messy.expected.md 整形と冪等性 ----
{
  const fmtDir = path.join(ROOT, 'tests', 'fixtures', 'format');
  const messy = fs.readFileSync(path.join(fmtDir, 'messy.md'), 'utf8').replace(/\r\n?/g, '\n');
  const expected = fs.readFileSync(path.join(fmtDir, 'messy.expected.md'), 'utf8').replace(/\r\n?/g, '\n');

  const first = formatter.format(messy);
  assert.strictEqual(first.text, expected, 'messy.md 整形結果が messy.expected.md と一致すること');
  assert.strictEqual(first.changed, true, '変更ありと判定されること');

  const second = formatter.format(first.text);
  assert.strictEqual(second.text, first.text, '2 回目の整形が冪等であること');
  assert.strictEqual(second.changed, false, '2 回目は changed=false であること');

  // コードブロック内の擬似テーブルを壊さないこと
  const fenced = '# Title\n\n```md\n|a|b|\n|---|---|\n|1|2|\n```\n';
  const fencedRes = formatter.format(fenced);
  assert.ok(fencedRes.text.includes('|a|b|'), 'コードブロック内のパイプ行は整形しないこと');
}

console.log('text-decode-and-formatter.test.cjs: all assertions passed');
