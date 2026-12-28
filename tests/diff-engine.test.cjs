/**
 * tests/diff-engine.test.cjs
 *
 * src/ts/diff/* の L1 単体テスト（TC-DIFF-001〜004, ARC-DIFF-002〜003）。
 * 実行: node tests/diff-engine.test.cjs
 */
'use strict';

const assert = require('assert');
const path = require('path');
const esbuild = require('esbuild');
const { marked } = require('marked');

const ROOT = path.resolve(__dirname, '..');

function loadModule(relPath) {
  const result = esbuild.buildSync({
    entryPoints: [path.join(ROOT, relPath)],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node'
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', result.outputFiles[0].text);
  fn(require, mod, mod.exports);
  return mod.exports;
}

const myers = loadModule('src/ts/diff/myers.ts');
const engine = loadModule('src/ts/diff/engine.ts');
const domHl = loadModule('src/ts/diff/dom-highlight.ts');
const tableDiffMod = loadModule('src/ts/diff/table-diff.ts');
const parserMod = loadModule('src/ts/diff/parser.ts');

const lex = body => marked.lexer(body);

// TC-DIFF-001: 構文非破壊インライン差分・オフセット区間算出
{
  const inline = myers.diffInlineText('npm run lint', 'npm run test:static');
  assert.strictEqual(inline.hasChange, true);
  assert.strictEqual(inline.left.map(s => s.text).join(''), 'npm run lint');
  assert.strictEqual(inline.right.map(s => s.text).join(''), 'npm run test:static');

  const delRanges = domHl.computeHighlightRanges(inline.left, 'delete');
  const insRanges = domHl.computeHighlightRanges(inline.right, 'insert');
  assert.deepStrictEqual(delRanges, [{ start: 8, end: 12 }], '変更前インライン削除区間が正確であること');
  assert.deepStrictEqual(insRanges, [{ start: 8, end: 19 }], '変更後インライン追加区間が正確であること');

  // 複数テキストノードを跨ぐ場合（例: <strong>npm</strong> <code>run lint</code>）のスライス計画
  const slices = domHl.planTextNodeSlices([3, 1, 8], [{ start: 2, end: 10 }]);
  assert.deepStrictEqual(slices, [
    { nodeIndex: 0, localStart: 2, localEnd: 3 },
    { nodeIndex: 1, localStart: 0, localEnd: 1 },
    { nodeIndex: 2, localStart: 0, localEnd: 6 }
  ], '複数テキストノードを跨ぐスライス計画が正確であること');

  // 日本語混在テキスト
  const jaInline = myers.diffInlineText('仕様書を更新した。', '設計書を更新した。');
  assert.strictEqual(jaInline.hasChange, true);
  assert.strictEqual(jaInline.left.filter(s => s.kind === 'delete').map(s => s.text).join(''), '仕様');
  assert.strictEqual(jaInline.right.filter(s => s.kind === 'insert').map(s => s.text).join(''), '設計');
}

// TC-DIFF-002: 見た目だけの体裁変更の無視と厳密比較切替
{
  const left = [
    '# Title',
    '',
    'これはテストの',
    '段落です。',
    '',
    '- 項目A',
    '- 項目B',
    '',
    '| 列1 | 列2 |',
    '| --- | --- |',
    '| a | 1 |',
    '',
    '---'
  ].join('\r\n');

  const right = [
    '#  Title  #',
    '',
    '',
    'これはテストの 段落です。',
    '',
    '* 項目A',
    '* 項目B',
    '',
    '| 列1     | 列2   |',
    '| :------ | ----: |',
    '| a       | 1     |',
    '',
    '***'
  ].join('\n');

  const semanticRes = engine.computeDocumentDiff(left, right, lex, { ignoreFormatting: true });
  assert.strictEqual(semanticRes.hasSemanticDiff, false, '体裁変更のみでは意味差分 0 件');
  assert.strictEqual(semanticRes.formattingOnlyDiff, true, 'formattingOnlyDiff フラグが立つこと');
  assert.strictEqual(semanticRes.summary.totalChanges, 0);

  const strictRes = engine.computeDocumentDiff(left, right, lex, { ignoreFormatting: false });
  assert.strictEqual(strictRes.hasSemanticDiff, true, '厳密比較では差分として検出されること');
  assert.strictEqual(strictRes.formattingOnlyDiff, false);

  // ハードブレーク（末尾 2 空白）の追加は意味差として保持する
  const hbLeft = '1行目\n2行目';
  const hbRight = '1行目  \n2行目';
  const hbRes = engine.computeDocumentDiff(hbLeft, hbRight, lex, { ignoreFormatting: true });
  assert.strictEqual(hbRes.hasSemanticDiff, true, 'ハードブレーク差は体裁無視でも保持すること');
}

// TC-DIFF-003: 章（見出し）単位の対応付け・追加・削除・変更・移動検知
{
  const left = [
    '# 概要',
    'はじめの段落。',
    '',
    '## 古い章',
    '削除される説明文です。',
    '',
    '## 移動する章',
    '移動対象の共通本文テキストです。',
    '',
    '## 変更する章',
    '変更前の文章。'
  ].join('\n');

  const right = [
    '# 概要',
    'はじめの段落。',
    '',
    '## 変更する章',
    '変更後の文章。',
    '',
    '## 移動する章',
    '移動対象の共通本文テキストです。',
    '',
    '## 新規の章',
    '新しく追加した内容。'
  ].join('\n');

  const res = engine.computeDocumentDiff(left, right, lex, { ignoreFormatting: true });
  const statuses = res.sections.map(s => ({
    heading: s.rightHeading || s.leftHeading,
    status: s.status
  }));
  assert.ok(statuses.some(s => s.heading === '概要' && s.status === 'equal'));
  assert.ok(statuses.some(s => s.heading === '古い章' && s.status === 'removed'));
  assert.ok(statuses.some(s => s.heading === '新規の章' && s.status === 'added'));
  assert.ok(statuses.some(s => s.heading === '変更する章' && s.status === 'modified'));
  assert.ok(statuses.some(s => s.heading === '移動する章' && s.status === 'moved'));
  assert.ok(res.summary.changedSections >= 4);
}

// TC-DIFF-004: 表のセル単位比較・図表（Mermaid / PlantUML / Structurizr）・コード・数式
{
  const leftTableMd = [
    '| キー | 値 | 備考 |',
    '| --- | --- | --- |',
    '| A | 10 | 変更なし |',
    '| B | 20 | 旧値 |',
    '| C | 30 | 維持 |'
  ].join('\n');
  const rightTableMd = [
    '| キー | 値 | 備考 |',
    '| --- | --- | --- |',
    '| A | 10 | 変更なし |',
    '| B | 20 | 新値 |',
    '| C | 30 | 維持 |',
    '| D | 40 | 追加行 |'
  ].join('\n');

  const tRes = engine.computeDocumentDiff(leftTableMd, rightTableMd, lex);
  assert.strictEqual(tRes.hasSemanticDiff, true);
  const tablePair = tRes.sections[0].pairs.find(p => p.tableDiff);
  assert.ok(tablePair && tablePair.tableDiff, 'tableDiff が生成されること');
  assert.strictEqual(tablePair.tableDiff.changedCellCount, 1, '変更セル数が 1 であること');
  assert.strictEqual(tablePair.tableDiff.addedRowCount, 1, '追加行数が 1 であること');
  assert.strictEqual(tablePair.tableDiff.removedRowCount, 0);
  const rowB = tablePair.tableDiff.bodyRows[1];
  assert.strictEqual(rowB.status, 'modified');
  assert.deepStrictEqual(rowB.cells.map(c => c.status), ['equal', 'equal', 'modified']);

  // 列数が違う表でも安全に比較できること
  const colDiff = tableDiffMod.computeTableDiff(
    { headers: ['H1', 'H2'], align: [null, null], rows: [['x', 'y']] },
    { headers: ['H1', 'H2', 'H3'], align: [null, null, null], rows: [['x', 'y', 'z']] },
    true
  );
  assert.strictEqual(colDiff.hasChange, true);
  assert.strictEqual(colDiff.headerRow.cells[2].status, 'modified');

  // Mermaid / PlantUML / Structurizr / コード / 数式
  const diagLeft = [
    '```mermaid',
    'flowchart LR',
    '  A --> B',
    '```',
    '',
    '```plantuml',
    '@startuml',
    'actor User',
    'User --> (Login)',
    '@enduml',
    '```',
    '',
    '```structurizr',
    'workspace "App" {}',
    '```',
    '',
    '```ts',
    'const x = 1;',
    'const y = 2;',
    '```',
    '',
    '$$',
    'E = mc^2',
    '$$'
  ].join('\n');

  const diagRight = [
    '```mermaid',
    'flowchart LR',
    '  A --> C',
    '```',
    '',
    '```plantuml',
    '@startuml',
    'actor User',
    'User --> (Logout)',
    '@enduml',
    '```',
    '',
    '```structurizr',
    'workspace "App v2" {}',
    '```',
    '',
    '```ts',
    'const x = 1;',
    'const y = 3;',
    '```',
    '',
    '$$',
    'E = mc^2 + p^2',
    '$$'
  ].join('\n');

  const parsedLeft = parserMod.parseMarkdownForDiff(diagLeft, lex);
  assert.deepStrictEqual(
    parsedLeft.blocks.map(b => b.kind),
    ['diagram', 'diagram', 'diagram', 'code', 'math'],
    '全図種・コード・数式が正しく分類されること'
  );
  const diagDiff = engine.computeDocumentDiff(diagLeft, diagRight, lex);
  assert.strictEqual(diagDiff.summary.modifiedBlocks, 5);
  const codePair = diagDiff.sections[0].pairs.find(p => p.left && p.left.kind === 'code');
  assert.ok(codePair && codePair.codeLineDiff && codePair.codeLineDiff.some(op => op.kind === 'insert'));
}

// 境界値テスト: 空文書同士・片側空・大規模入力
{
  const emptyBoth = engine.computeDocumentDiff('', '', lex);
  assert.strictEqual(emptyBoth.hasSemanticDiff, false);
  assert.strictEqual(emptyBoth.formattingOnlyDiff, false);
  assert.strictEqual(emptyBoth.sections.length, 0);

  const addedDoc = engine.computeDocumentDiff('', '# 新規\n\n本文', lex);
  assert.strictEqual(addedDoc.hasSemanticDiff, true);
  assert.strictEqual(addedDoc.summary.addedBlocks, 2);

  const removedDoc = engine.computeDocumentDiff('# 旧文書\n\n本文', '', lex);
  assert.strictEqual(removedDoc.hasSemanticDiff, true);
  assert.strictEqual(removedDoc.summary.removedBlocks, 2);

  // 大規模行配列（350 行＋局所変更）でも Myers がアンカー分割で高速に収束する
  const bigLeft = Array.from({ length: 350 }, (_, i) => `line-${i}`);
  const bigRight = bigLeft.slice();
  bigRight[175] = 'line-175-modified';
  const bigOps = myers.diffSequence(bigLeft, bigRight, (a, b) => a === b, s => s);
  assert.strictEqual(bigOps.filter(o => o.kind !== 'equal').length, 2);
}

// 品質改善リグレッション防止: フロントマター・見出し整形・並列コード行整列・移動見出し順
{
  const viewRender = loadModule('src/ts/diff/view-render.ts');

  // YAML フロントマターは専用ブロックとして分離され、見出し生記号は目次テキストから除去される
  const fmLeft = '---\ntitle: 旧タイトル\nversion: 1.0.0\n---\n\n# `alpha` と **太字** の見出し\n\n本文A\n\n## 移動章\n\n内容\n';
  const fmRight = '---\ntitle: 新タイトル\nversion: 1.1.0\n---\n\n# `alpha` と **太字** の見出し\n\n## 移動章\n\n内容\n';
  const parsed = parserMod.parseMarkdownForDiff(fmLeft, lex);
  assert.strictEqual(parsed.blocks[0].kind, 'frontmatter', 'YAML フロントマターが frontmatter として分類されること');
  const h1Sec = parsed.sections.find(s => s.headingDepth === 1);
  assert.strictEqual(h1Sec.headingText, 'alpha と 太字 の見出し', '見出しテキストから生 Markdown 記号が除去されること');

  const fmDiff = engine.computeDocumentDiff(fmLeft, fmRight, lex);
  const fmPair = fmDiff.sections[0].pairs.find(p => p.left && p.left.kind === 'frontmatter');
  assert.ok(fmPair && fmPair.status === 'modified' && fmPair.codeLineDiff, 'フロントマター差分に codeLineDiff が生成されること');

  // 連続 delete / insert は並列 pair として行番号付きで整列される
  const aligned = viewRender.alignCodeDiffOps([
    { kind: 'equal', value: 'const a = 1;' },
    { kind: 'delete', value: 'const b = 2;' },
    { kind: 'delete', value: 'const c = 3;' },
    { kind: 'insert', value: 'const b = 20;' },
    { kind: 'insert', value: 'const c = 30;' },
    { kind: 'insert', value: 'const d = 40;' }
  ]);
  assert.deepStrictEqual(
    aligned.map(r => r.kind),
    ['equal', 'pair', 'pair', 'insert'],
    '連続 delete/insert が横並び pair に揃い、余剰のみ insert となること'
  );
  assert.strictEqual(aligned[1].leftLineNo, 2);
  assert.strictEqual(aligned[1].rightLineNo, 2);
  assert.strictEqual(aligned[3].rightLineNo, 4);
}

console.log('diff-engine.test.cjs: ALL PASSED');
