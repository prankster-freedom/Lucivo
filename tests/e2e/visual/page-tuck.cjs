// 冊子で短い章を前の章のページへ追い込む（FR-VISUAL-015, DTP-VTPL-150, DD-VISUAL-117）
// TC-VISUAL-078
const { openStagePage, setDocument, waitRendered, record } = require('../helpers.cjs');

const waitPageFit = page => page.waitForFunction(() => !document.documentElement.dataset.pageFit, null, { timeout: 30000 });

const sentence = (tag, i) => `${tag}の第 ${i} 文で、冊子で短い章を前の章のページへ続けて組めるかを確かめます。`;
const para = (tag, from, n) => Array.from({ length: n }, (_, i) => sentence(tag, from + i)).join('');

// リード型にならないよう、短い章も段落を 3 つにする（リード型は段落 2 つ・160 字まで）
function buildFixture(shortA = '短い章 A') {
  return [
    '# 追い込みの試験', '',
    '## 長めの章', '',
    para('長め', 1, 4), '', para('長め', 10, 4), '', para('長め', 20, 4), '',
    `## ${shortA}`, '',
    para('A', 1, 1), '', para('A', 2, 1), '', para('A', 3, 1), '',
    '## 短い章 B', '',
    para('B', 1, 1), '', para('B', 2, 1), '', para('B', 3, 1), '',
    '## とても長い章', '',
    ...Array.from({ length: 14 }, (_, i) => [para('長大', i * 10, 5), '']).flat(),
    '## 短い章 C', '',
    para('C', 1, 1), '', para('C', 2, 1), '', para('C', 3, 1), '',
    '## リードの章', '',
    'Lucivo は Markdown を誌面にします。', '',
    '## 短い章 D', '',
    para('D', 1, 1), '', para('D', 2, 1), '', para('D', 3, 1), ''
  ].join('\n');
}

const inspect = () => {
  const wrap = document.querySelector('#visual-stage-container .exhibition-wrap');
  const title = el => {
    const h2 = el.querySelector(':scope > h2');
    if (!h2) return '';
    const copy = h2.cloneNode(true);
    copy.querySelectorAll('.exhibition-num-badge, .page-no-pill').forEach(n => n.remove());
    return (copy.textContent || '').replace(/\s+/g, ' ').trim();
  };
  const pages = Array.from(wrap.querySelectorAll(':scope > .exhibition-slab'));
  const normalH2 = wrap.querySelector(':scope > .exhibition-slab:not(.is-continuation) > h2');
  return {
    pages: pages.map(p => {
      const k = p.getBoundingClientRect().width / p.offsetWidth;
      const pad = parseFloat(getComputedStyle(p).paddingBottom) || 0;
      const kids = Array.from(p.children).filter(c => !c.matches('h2, .slab-actions, .page-continued, .vs-watermark-num'));
      const boxBottom = p.getBoundingClientRect().bottom - pad * k;
      const bottom = Math.max(0, ...kids.map(c => c.getBoundingClientRect().bottom));
      const tucked = Array.from(p.querySelectorAll(':scope > .exhibition-slab.is-pf-tucked'));
      return {
        title: title(p),
        tpl: Array.from(p.classList).find(c => c.startsWith('vs-tpl-')) || '',
        step: p.dataset.fitStep || '0',
        over: (bottom - boxBottom) / k,
        tucked: tucked.map(t => ({
          title: title(t),
          grid: Boolean(t.querySelector(':scope > .pf-two-col-grid > .pf-col:nth-child(2) > *')),
          h2: t.querySelector(':scope > h2').getBoundingClientRect().height / k,
          watermark: getComputedStyle(t, '::after').content,
          gap: (t.querySelector(':scope > h2').getBoundingClientRect().top - t.previousElementSibling.getBoundingClientRect().bottom) / k
        }))
      };
    }),
    normalH2: normalH2 ? normalH2.getBoundingClientRect().height / (normalH2.parentElement.getBoundingClientRect().width / normalH2.parentElement.offsetWidth) : 0,
    h2Count: wrap.querySelectorAll('.exhibition-slab:not(.is-continuation) > h2').length
  };
};

async function selectLayout(page, layout) {
  await page.evaluate(id => {
    document.querySelector('[data-view-mode="canvas"]')?.click();
    document.querySelector(`#layout-menu [data-layout-id="${id}"]`)?.click();
  }, layout);
  await page.waitForTimeout(800);
  await waitPageFit(page);
}

async function testPageTuck(browser) {
  const page = await openStagePage(browser, { viewport: { width: 1600, height: 900 }, style: 'shapes' });
  await setDocument(page, buildFixture());
  if (!(await page.evaluate(() => state.isVisualMode))) {
    await page.click('#btn-visual-mode');
    await waitRendered(page);
  }
  const results = {};
  for (const layout of ['a4-portrait-1col', 'a4-portrait-2col', 'a4-landscape-2col', 'slide']) {
    await selectLayout(page, layout);
    results[layout] = await page.evaluate(inspect);
  }
  // 印刷: 追い込んだページも画面のページと 1 対 1 で刷る（PDF のページの数が画面のページの数と同じ。FR-VISUAL-016）
  await selectLayout(page, 'a4-portrait-2col');
  const screenPages = await page.evaluate(() => document.querySelectorAll('#visual-stage-container .exhibition-wrap > :is(.exhibition-hero, .exhibition-slab):not(.vs-endcard)').length);
  await page.emulateMedia({ media: 'print' });
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  await page.emulateMedia({ media: 'screen' });
  await waitPageFit(page);
  const pdfPages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  // 冊子で短い章の本文を書き換えても、追い込みを保ち、章を重複させない
  await setDocument(page, buildFixture('短い章 A（改）'));
  await page.waitForTimeout(800);
  await waitPageFit(page);
  const edited = await page.evaluate(inspect);
  // ミュージアム・ウォークの章の読み取りでも、追い込んだ章は独立した章として読む
  const outlineCount = await page.evaluate(() => {
    const wrap = document.querySelector('#visual-stage-container .exhibition-wrap');
    return wrap.querySelectorAll(':scope > .exhibition-slab:not(.is-continuation), :scope > .exhibition-slab > .exhibition-slab.is-pf-tucked').length;
  });

  const tuckedTitles = r => r.pages.flatMap(p => p.tucked.map(t => t.title));
  const recvOf = (r, t) => (r.pages.find(p => p.tucked.some(x => x.title === t)) || {}).title || '';
  const booklets = ['a4-portrait-1col', 'a4-portrait-2col', 'a4-landscape-2col'];
  const bookletOk = booklets.every(l => {
    const r = results[l];
    const titles = tuckedTitles(r);
    return titles.includes('短い章 A') && titles.includes('短い章 B')
      && recvOf(r, '短い章 A') === '長めの章' && recvOf(r, '短い章 B') === '長めの章'
      && !titles.includes('リードの章') && !titles.includes('とても長い章')
      // リード型のページは受けない
      && recvOf(r, '短い章 D') === ''
      && r.pages.every(p => p.over <= 1)
      && r.pages.flatMap(p => p.tucked).every(t => t.watermark === 'none' && Math.abs(t.h2 - r.normalH2) <= 1.5 && t.gap > 20)
      && r.h2Count === 7;
  });
  const twoColOk = ['a4-portrait-2col', 'a4-landscape-2col'].every(l => results[l].pages.flatMap(p => p.tucked).some(t => t.grid));
  const slideOk = tuckedTitles(results.slide).length === 0 && results.slide.h2Count === 7;
  const editedTitles = tuckedTitles(edited);
  const editOk = editedTitles.includes('短い章 A（改）') && editedTitles.includes('短い章 B') && edited.h2Count === 7 && edited.pages.every(p => p.over <= 1);
  const printOk = pdfPages === screenPages && tuckedTitles(results['a4-portrait-2col']).length > 0;
  const ok = bookletOk && twoColOk && slideOk && editOk && printOk && outlineCount === 7 && page.consoleErrors.length === 0;
  record('TC-VISUAL-078', ok, JSON.stringify({
    layouts: Object.fromEntries(Object.entries(results).map(([k, r]) => [k, r.pages.map(p => `${p.title}[${p.tpl.replace('vs-tpl-', '')} s${p.step} over${Math.round(p.over)}]${p.tucked.map(t => ` +${t.title}(h2 ${Math.round(t.h2)}/${Math.round(r.normalH2)} gap${Math.round(t.gap)}${t.grid ? ' 2col' : ''} wm:${t.watermark})`).join('')}`)])),
    edited: editedTitles, outlineCount, pdfPages, screenPages, errors: page.consoleErrors.slice(0, 3)
  }));
  await page.context().close();
}

module.exports = { testPageTuck, buildFixture };
