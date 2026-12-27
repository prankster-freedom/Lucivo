/**
 * tests/ui-visual-and-assets.test.cjs
 *
 * UI（VISUAL / WORKSPACE）領域の L1 単体テスト（分岐網羅・境界値）:
 * - src/ts/ui/asset-url.ts（アセット基点ホワイトリスト・URL 解決）
 * - src/ts/ui/visual-stage.ts（フロントマター表紙メタ解析・表紙/エンドカード HTML 生成・XSS ガード・
 *   見出し番号抽出・スラブ雛形判定・定義リスト/リード/2段組み判定・各種正規表現境界）
 * 実行: node tests/ui-visual-and-assets.test.cjs
 */
'use strict';

const assert = require('assert');
const { loadTsModule } = require('./helpers/load-ts.cjs');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (err) {
    err.message = `[${name}] ${err.message}`;
    throw err;
  }
}

/* ==========================================================================
   1. src/ts/ui/asset-url.ts
   ========================================================================== */
test('asset-url: getAssetBase / assetUrl のホワイトリスト・境界値', () => {
  const noDoc = loadTsModule('src/ts/ui/asset-url.ts', { globals: { document: undefined } });
  assert.strictEqual(noDoc.getAssetBase(), './');
  assert.strictEqual(noDoc.assetUrl('./vendor/a.js'), './vendor/a.js');
  assert.strictEqual(noDoc.assetUrl('vendor/a.js'), './vendor/a.js');

  const noDocEl = loadTsModule('src/ts/ui/asset-url.ts', { globals: { document: { documentElement: null } } });
  assert.strictEqual(noDocEl.getAssetBase(), './');

  const parentBase = loadTsModule('src/ts/ui/asset-url.ts', {
    globals: { document: { documentElement: { getAttribute: k => (k === 'data-asset-base' ? '../' : null) } } }
  });
  assert.strictEqual(parentBase.getAssetBase(), '../');
  assert.strictEqual(parentBase.assetUrl('./vendor/mermaid.js'), '../vendor/mermaid.js');
  assert.strictEqual(parentBase.assetUrl('assets/logo.svg'), '../assets/logo.svg');

  // ホワイトリスト外の基点（例: https://evil.example/ や ../../）は ./ へフォールバック
  for (const untrusted of ['../../', 'https://evil.example/', '/abs/', '']) {
    const mod = loadTsModule('src/ts/ui/asset-url.ts', {
      globals: { document: { documentElement: { getAttribute: () => untrusted } } }
    });
    assert.strictEqual(mod.getAssetBase(), './', `未許可基点 ${untrusted} は ./ へフォールバックすること`);
  }
});

/* ==========================================================================
   2. src/ts/ui/visual-stage.ts
   ========================================================================== */
const vs = loadTsModule('src/ts/ui/visual-stage.ts', {
  globals: {
    Node: { TEXT_NODE: 3 },
    document: { documentElement: { dataset: {}, lang: 'ja', getAttribute: () => null, style: { setProperty() {} } } },
    window: undefined
  }
});

function makeEl(tagName, opts = {}) {
  const children = opts.children || [];
  const textContent = opts.textContent !== undefined ? opts.textContent : children.map(c => c.textContent || '').join('');
  return {
    tagName: tagName.toUpperCase(),
    nodeName: tagName.toUpperCase(),
    nodeType: 1,
    textContent,
    children,
    firstChild: opts.firstChild !== undefined ? opts.firstChild : (children[0] || null),
    nextSibling: opts.nextSibling || null,
    querySelector: opts.querySelector || (() => null)
  };
}

test('visual-stage: readCoverMeta の YAML スカラー・配列・ブロック・入れ子除外・上限スライス', () => {
  assert.deepStrictEqual(vs.readCoverMeta(''), {
    title: '', description: '', tags: [], author: '', date: '', closing: '', url: ''
  });

  const yaml1 = [
    'title: "Lucivo Spec" # inline comment',
    'description: |',
    '  Line one',
    '  Line two',
    'tags: [Design, "Architecture", Test, Extra1, Extra2]',
    'author: Alice',
    'date: 2026-12-27',
    'closing: Thank you!',
    'url: https://example.com/docs#top'
  ].join('\n');
  const m1 = vs.readCoverMeta(yaml1);
  assert.strictEqual(m1.title, 'Lucivo Spec');
  assert.strictEqual(m1.description, 'Line one Line two');
  assert.deepStrictEqual(m1.tags, ['Design', 'Architecture', 'Test', 'Extra1'], 'tags は最大 4 件に制限されること');
  assert.strictEqual(m1.author, 'Alice');
  assert.strictEqual(m1.date, '2026-12-27');
  assert.strictEqual(m1.closing, 'Thank you!');
  assert.strictEqual(m1.url, 'https://example.com/docs#top');

  // ブロックリスト tags・カンマ区切り tags・入れ子マップ（author: の次行インデント）無視
  const yaml2 = [
    'tags:',
    '  - Alpha',
    '  - "Beta"',
    'author:',
    '  name: NestedIgnored',
    'date: >'
  ].join('\n');
  const m2 = vs.readCoverMeta(yaml2);
  assert.deepStrictEqual(m2.tags, ['Alpha', 'Beta']);
  assert.strictEqual(m2.author, '', '入れ子マップの author は無視されること');
  assert.strictEqual(m2.date, '', 'ブロックスカラー指定の date は単一スカラーでないため無視されること');

  const m3 = vs.readCoverMeta('tags: One, Two, Three');
  assert.deepStrictEqual(m3.tags, ['One', 'Two', 'Three']);
});

test('visual-stage: buildCoverHtml & buildVisualHeroAndEndCard（エスケープ・目次列数・XSS URL ガード）', () => {
  const meta = {
    title: 'Doc',
    description: 'Desc <script>',
    tags: ['Tag1', 'Tag2'],
    author: 'Bob',
    date: '2026-12-27',
    closing: 'Fin',
    url: 'https://example.com'
  };
  const agenda3 = [
    { no: '01', title: 'Intro', target: '1' },
    { no: '02', title: 'Body', target: '2' },
    { no: '03', title: 'End', target: '3' }
  ];
  const html2Col = vs.buildCoverHtml('Title & <Co>', meta, agenda3, 1);
  assert.ok(html2Col.includes('Title &amp; &lt;Co&gt;'));
  assert.ok(html2Col.includes('Desc &lt;script&gt;'));
  assert.ok(html2Col.includes('3 SECTIONS'));
  assert.ok(html2Col.includes('1 FIGURE'));
  assert.ok(html2Col.includes('--vs-rows: 2;'), '3〜6 件は 2 列レイアウトになること');

  const agenda7 = Array.from({ length: 7 }, (_, i) => ({ no: String(i + 1), title: `S${i + 1}` }));
  const html3Col = vs.buildCoverHtml('T', { ...meta, tags: [], description: '', author: '', date: '' }, agenda7, 2);
  assert.ok(html3Col.includes('--vs-rows: 3;'), '7〜15 件は 3 列レイアウトになること');
  assert.ok(html3Col.includes('2 FIGURES'));

  // agenda 最小未満（2件）は目次を出力しない
  const htmlNoAgenda = vs.buildCoverHtml('T', { ...meta, tags: [], description: '', author: '', date: '' }, agenda3.slice(0, 2), 0);
  assert.ok(!htmlNoAgenda.includes('vs-cover-agenda'));

  // buildVisualHeroAndEndCard: 安全 URL は <a>、javascript: は <span> に降格（XSS 防止）
  const safePair = vs.buildVisualHeroAndEndCard('Hero', 'closing: Bye\nurl: mailto:a@example.com', agenda3, 1);
  assert.ok(safePair.endCardHtml.includes('<a class="vs-endcard-url" href="mailto:a@example.com"'));

  const xssPair = vs.buildVisualHeroAndEndCard('Hero', 'url: javascript:alert(1)', [], 0);
  assert.ok(!xssPair.endCardHtml.includes('<a '), 'javascript: URL はリンクにしないこと');
  assert.ok(xssPair.endCardHtml.includes('<span class="vs-endcard-url">javascript:alert(1)</span>'));

  const noEndCard = vs.buildVisualHeroAndEndCard('Hero', 'title: OnlyTitle', [], 0);
  assert.strictEqual(noEndCard.endCardHtml, '');
});

test('visual-stage: parseVisualHeadingNumber の番号抽出境界', () => {
  assert.deepStrictEqual(vs.parseVisualHeadingNumber('1. 概要'), { headingNo: '1', title: '概要' });
  assert.deepStrictEqual(vs.parseVisualHeadingNumber('  02.   Architecture  '), { headingNo: '02', title: 'Architecture' });
  assert.deepStrictEqual(vs.parseVisualHeadingNumber('Overview'), { headingNo: null, title: 'Overview' });
  assert.deepStrictEqual(vs.parseVisualHeadingNumber(''), { headingNo: null, title: '' });
});

test('visual-stage: glossaryParts / isGlossaryList / isLeadProse / detectSlabTemplate / shouldUseTwoColumnProse', () => {
  const makeGlossaryLi = (term, desc, hasBlocker = false) => {
    const restNode = { nodeType: 3, textContent: ` — ${desc}` };
    const headNode = { nodeName: 'STRONG', textContent: term, nextSibling: restNode };
    return makeEl('LI', {
      textContent: `${term} — ${desc}`,
      firstChild: headNode,
      querySelector: () => (hasBlocker ? {} : null)
    });
  };

  assert.ok(vs.glossaryParts(makeGlossaryLi('Term', 'Desc')));
  assert.strictEqual(vs.glossaryParts(makeEl('LI', { textContent: 'Plain item' })), null);

  const gItems = [makeGlossaryLi('Term1', 'Desc1'), makeGlossaryLi('Term2', 'Desc2')];
  assert.strictEqual(vs.isGlossaryList(gItems), true);
  assert.strictEqual(vs.isGlossaryList([gItems[0]]), false, '2 件未満は glossary にしない');
  assert.strictEqual(vs.isGlossaryList([gItems[0], makeGlossaryLi('Term2', 'Desc2', true)]), false, 'ブロッカー含有は除外');

  // isLeadProse & detectSlabTemplate
  const shortP = makeEl('P', { textContent: 'Short lead paragraph.' });
  const longP = makeEl('P', { textContent: 'あ'.repeat(200) });
  assert.strictEqual(vs.isLeadProse([shortP]), true);
  assert.strictEqual(vs.isLeadProse([longP]), false);

  assert.strictEqual(vs.detectSlabTemplate([shortP], 1), 'standard', 'slot ありは standard');
  assert.strictEqual(vs.detectSlabTemplate([], 0), 'standard', '空要素は standard');
  assert.strictEqual(vs.detectSlabTemplate([shortP], 0), 'lead');
  assert.strictEqual(vs.detectSlabTemplate([makeEl('UL', { children: gItems })], 0), 'glossary');

  const plainItems = [makeEl('LI', { textContent: 'Point A' }), makeEl('LI', { textContent: 'Point B' })];
  assert.strictEqual(vs.detectSlabTemplate([makeEl('UL', { children: plainItems })], 0), 'points');
  assert.strictEqual(vs.detectSlabTemplate([shortP, makeEl('OL', { children: plainItems })], 0), 'steps');

  const quoteEl = makeEl('BLOCKQUOTE', { children: [makeEl('P', { textContent: 'Wise quote.' })] });
  assert.strictEqual(vs.detectSlabTemplate([quoteEl], 0), 'quote');
  assert.strictEqual(vs.detectSlabTemplate([longP], 0), 'standard');

  // shouldUseTwoColumnProse: 段落 3 件以上かつ 420 字以上・図表なし
  const prose3 = [
    makeEl('P', { textContent: 'A'.repeat(160) }),
    makeEl('P', { textContent: 'B'.repeat(160) }),
    makeEl('P', { textContent: 'C'.repeat(160) })
  ];
  assert.strictEqual(vs.shouldUseTwoColumnProse(prose3), true);
  assert.strictEqual(vs.shouldUseTwoColumnProse([shortP, shortP]), false);

  // 正規表現契約
  assert.strictEqual(vs.METRIC_TITLE_RE.test('99.9%'), true);
  assert.strictEqual(vs.METRIC_TITLE_RE.test('120 ms'), true);
  assert.strictEqual(vs.METRIC_TITLE_RE.test('Overview'), false);
  assert.strictEqual(vs.TIMELINE_TITLE_RE.test('2026 Q4'), true);
  assert.strictEqual(vs.TIMELINE_TITLE_RE.test('Phase 2'), true);
  assert.strictEqual(vs.TIMELINE_TITLE_RE.test('v1.13.0'), true);
  assert.strictEqual(vs.COMPARE_BEFORE_RE.test('従来方式: 手動'), true);
  assert.strictEqual(vs.COMPARE_AFTER_RE.test('Lucivo: 自動'), true);
  assert.strictEqual(vs.NUMERIC_CELL.test('+1,234.5%'), true);
  assert.strictEqual(vs.EMPTY_CELL.test('N/A'), true);
});

console.log(`ui-visual-and-assets.test.cjs: ${passed} tests passed`);
