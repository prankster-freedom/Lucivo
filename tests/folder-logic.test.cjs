/**
 * tests/folder-logic.test.cjs
 *
 * L1 単体テスト:
 * - src/ts/ui/folder-store.ts（隠し・除外フォルダ判定、相対パス解決、フォルダ外拒否、自然順ソート: TC-FILEIO-040, 042）
 * - src/ts/ui/folder-search.ts（Markdown 行索引構築、横断全文検索、見出し・行番号・スニペット抽出: TC-FILEIO-047）
 */
'use strict';

const assert = require('assert');
const { loadTsModule } = require('./helpers/load-ts.cjs');

const store = loadTsModule('src/ts/ui/folder-store.ts', {
  globals: { window: {}, localStorage: { getItem: () => null, setItem() {} } }
});
const search = loadTsModule('src/ts/ui/folder-search.ts', {
  globals: { window: {}, document: { getElementById: () => null }, localStorage: { getItem: () => null, setItem() {} } }
});

// ---- 1. folder-store.ts ----
{
  assert.strictEqual(store.isSkippedFolderName('.git'), true);
  assert.strictEqual(store.isSkippedFolderName('.hidden'), true);
  assert.strictEqual(store.isSkippedFolderName('node_modules'), true);
  assert.strictEqual(store.isSkippedFolderName('docs'), false);

  assert.strictEqual(store.folderDirOf('docs/sub/a.md'), 'docs/sub');
  assert.strictEqual(store.folderDirOf('README.md'), '');

  // 相対パス解決とフォルダ外トラバーサル拒否
  assert.strictEqual(store.resolveFolderPath('docs/sub', './img.png'), 'docs/sub/img.png');
  assert.strictEqual(store.resolveFolderPath('docs/sub', '../images/logo.svg'), 'docs/images/logo.svg');
  assert.strictEqual(store.resolveFolderPath('docs', '../../secret.md'), null, 'フォルダ外への .. は null で拒否すること');

  // 自然順ソート（2_overview.md が 10_detail.md より先）
  const sorted = store.sortFolderFiles([
    { path: 'docs/sub/10_detail.md', name: '10_detail.md', isMarkdown: true },
    { path: 'docs/sub/2_overview.md', name: '2_overview.md', isMarkdown: true },
    { path: 'README.md', name: 'README.md', isMarkdown: true }
  ]);
  const idx2 = sorted.findIndex(f => f.name === '2_overview.md');
  const idx10 = sorted.findIndex(f => f.name === '10_detail.md');
  assert.ok(idx2 >= 0 && idx10 >= 0 && idx2 < idx10, '自然順ソートで 2_overview.md が 10_detail.md より前に来ること');
}

// ---- 2. folder-search.ts ----
{
  const md = [
    '# Top Title',
    '',
    '導入テキストにキーワード Lucivo が入っています。',
    '',
    '## 第 2 章 検索テスト',
    '',
    '```js',
    'const comment = "Lucivo in code";',
    '```',
    '',
    '本文にも LUCIVO（大文字小文字無視）がある。'
  ].join('\n');

  const indexed = search.indexMarkdownLines(md);
  assert.strictEqual(indexed.lines.length, 11);
  assert.strictEqual(indexed.headings.length, 2);
  assert.strictEqual(indexed.headings[0].text, 'Top Title');
  assert.strictEqual(indexed.headings[1].text, '第 2 章 検索テスト');

  const res = search.searchInIndexedFile('docs/spec.md', 'spec.md', indexed, 'lucivo');
  assert.ok(res && res.matches.length === 3, '大文字小文字を区別せず 3 件ヒットすること');
  assert.strictEqual(res.totalInFile, 3);
  assert.strictEqual(res.matches[0].line, 2);
  assert.strictEqual(res.matches[0].heading, 'Top Title');
  assert.strictEqual(res.matches[2].line, 10);
  assert.strictEqual(res.matches[2].heading, '第 2 章 検索テスト');
  assert.ok(res.matches[2].lineText.toLowerCase().includes('lucivo'));

  // 一致なしは null
  assert.strictEqual(search.searchInIndexedFile('docs/spec.md', 'spec.md', indexed, 'no-such-term'), null);
}

console.log('folder-logic.test.cjs: all assertions passed');
