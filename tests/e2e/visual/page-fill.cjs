// 続きのページの下に無駄な余白を残さない分け方（DD-VISUAL-104。段落の行分割と画像の縮小）
// TC-VISUAL-076
const { openStagePage, setDocument, waitRendered, record } = require('../helpers.cjs');

const waitPageFit = page => page.waitForFunction(() => !document.documentElement.dataset.pageFit, null, { timeout: 30000 });

// 比率どおりの固有の大きさを持つ SVG 画像（data URI）
const svgImg = (w, h, width) => `<img src="data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#7DD3FC"/></svg>`)}" width="${width}" alt="画像">`;

const sentence = i => `これは第 ${i} 文で、ページ下の空きを埋めるために段落を行の途中で分けられることを確かめます。`;
const para = (from, n) => Array.from({ length: n }, (_, i) => sentence(from + i)).join('');

function buildFixture() {
  return [
    '# 余白の試験', '',
    '## 段落の章', '',
    para(1, 9), '', para(20, 9), '', para(40, 9), '', para(60, 9), '',
    '## 画像の章', '',
    para(100, 3), '',
    svgImg(1200, 1200, 800), '',
    para(120, 4), ''
  ].join('\n');
}

const inspect = () => {
  const wrap = document.querySelector('#visual-stage-container .exhibition-wrap');
  const pages = Array.from(wrap.querySelectorAll(':scope > .exhibition-slab'));
  return pages.map(p => {
    const k = p.getBoundingClientRect().width / p.offsetWidth;
    const pad = parseFloat(getComputedStyle(p).paddingBottom) || 0;
    const kids = Array.from(p.querySelectorAll(':scope > *, :scope > .vs-two-col-body > *'))
      .filter(c => !c.matches('h2, .slab-actions, .page-continued, .vs-two-col-body, .vs-watermark-num'));
    const r = p.getBoundingClientRect();
    const boxBottom = r.bottom - pad * k;
    const h2 = p.querySelector(':scope > h2');
    const bodyTop = h2 ? h2.getBoundingClientRect().bottom : r.top;
    const bottom = Math.max(bodyTop, ...kids.map(c => c.getBoundingClientRect().bottom));
    return {
      title: (p.querySelector(':scope > h2')?.textContent || '').replace(/\s+/g, ' ').trim(),
      no: p.dataset.pageNo || null,
      count: p.dataset.pageCount || null,
      gap: (boxBottom - bottom) / (boxBottom - bodyTop),
      over: (bottom - boxBottom) / k,
      split: p.querySelectorAll('p[data-pf-split]').length,
      imgFit: p.querySelectorAll('img[data-pf-img-fit]').length,
      text: (p.textContent || '').replace(/\s+/g, '')
    };
  });
};

async function testPageFill(browser) {
  const page = await openStagePage(browser, { viewport: { width: 1600, height: 900 } });
  const md = buildFixture();
  await setDocument(page, md);
  if (!(await page.evaluate(() => state.isVisualMode))) {
    await page.click('#btn-visual-mode');
    await waitRendered(page);
  }
  const results = {};
  for (const layout of ['slide', 'a4-portrait-1col']) {
    await page.evaluate(id => {
      document.querySelector('[data-view-mode="canvas"]')?.click();
      document.querySelector(`#layout-menu [data-layout-id="${id}"]`)?.click();
    }, layout);
    await page.waitForTimeout(800);
    await waitPageFit(page);
    results[layout] = await page.evaluate(inspect);
  }
  // 縦スクロールへ戻すと、分けた段落と縮めた画像が元に戻る
  await page.evaluate(() => document.querySelector('#layout-menu [data-layout-id="scroll"]')?.click());
  await page.waitForTimeout(600);
  await waitPageFit(page);
  const restored = await page.evaluate(() => ({
    pfMarks: document.querySelectorAll('#visual-stage-container [data-pf-split], #visual-stage-container [data-pf-img-fit], #visual-stage-container img[style]').length,
    paras: Array.from(document.querySelectorAll('#visual-stage-container .exhibition-slab p')).filter(p => (p.textContent || '').includes('第 1 文')).length
  }));

  const slide = results.slide;
  const paraPages = slide.filter(p => p.title.includes('段落の章'));
  const imgPages = slide.filter(p => p.title.includes('画像の章'));
  const midGapsOk = Object.values(results).every(pages => pages
    .filter(p => p.count && Number(p.no) < Number(p.count))
    .every(p => p.gap < 0.15));
  const noOverflow = Object.values(results).every(pages => pages.every(p => p.over <= 1));
  const ok = paraPages.length >= 2
    && paraPages.some(p => p.split > 0)
    && imgPages.some(p => p.imgFit === 1)
    && midGapsOk && noOverflow
    && restored.pfMarks === 0 && restored.paras === 1
    && (await page.evaluate(() => document.documentElement.dataset.visualLayout)) === 'scroll'
    && page.consoleErrors.length === 0;
  record('TC-VISUAL-076', ok, JSON.stringify({
    pages: Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.map(p => `${p.title.slice(-6)} ${p.no || 1}/${p.count || 1} gap${Math.round(p.gap * 100)}% split${p.split} img${p.imgFit}`)])),
    restored, errors: page.consoleErrors.slice(0, 3)
  }));
  await page.context().close();
}

// TC-VISUAL-077 読み込みの遅い画像の章を、読み込み後に決め直す（DD-VISUAL-106）
async function testSlowImageRefit(browser) {
  const page = await openStagePage(browser, { viewport: { width: 1600, height: 900 } });
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900"><rect width="1200" height="900" fill="#7DD3FC"/></svg>';
  await page.route('https://slow-image.test/**', async route => {
    await new Promise(r => setTimeout(r, 2500));
    await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg });
  });
  const md = ['# 遅い画像', '', '## 遅い画像の章', '', para(200, 6), '', '<img src="https://slow-image.test/a.svg" width="800" alt="遅い画像">', '', para(220, 6), ''].join('\n');
  await setDocument(page, md);
  if (!(await page.evaluate(() => state.isVisualMode))) {
    await page.click('#btn-visual-mode');
    await waitRendered(page);
  }
  await page.evaluate(() => {
    document.querySelector('[data-view-mode="canvas"]')?.click();
    document.querySelector('#layout-menu [data-layout-id="slide"]')?.click();
  });
  await page.waitForTimeout(500);
  await waitPageFit(page);
  const before = await page.evaluate(() => {
    const img = document.querySelector('#visual-stage-container img[alt="遅い画像"]');
    return { complete: img ? img.complete : null };
  });
  await page.waitForFunction(() => {
    const img = document.querySelector('#visual-stage-container img[alt="遅い画像"]');
    return img && img.complete && img.naturalWidth > 0;
  }, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await waitPageFit(page);
  const pages = (await page.evaluate(inspect)).filter(p => p.title.includes('遅い画像の章'));
  const imgH = await page.evaluate(() => document.querySelector('#visual-stage-container img[alt="遅い画像"]').getBoundingClientRect().height);
  const ok = before.complete === false && imgH > 50 && pages.length >= 2 && pages.every(p => p.over <= 1)
    && page.consoleErrors.filter(e => !/slow-image\.test/.test(e)).length === 0;
  record('TC-VISUAL-077', ok, JSON.stringify({ before, imgH: Math.round(imgH), pages: pages.map(p => `${p.no || 1}/${p.count || 1} over${Math.round(p.over)} gap${Math.round(p.gap * 100)}%`), errors: page.consoleErrors.slice(0, 3) }));
  await page.context().close();
}

module.exports = { testPageFill, testSlowImageRefit };
