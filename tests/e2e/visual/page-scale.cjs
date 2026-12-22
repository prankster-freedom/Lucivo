// ページ単位の表示倍率（FR-VISUAL-018, DD-VISUAL-113、#500）と、それ以外の常に横幅に合わせる表示（FR-MARKDOWN-010, DD-MARKDOWN-072）
// TC-VISUAL-069〜071、TC-MARKDOWN-061・062
const { openStagePage, setDocument, waitRendered, record } = require('../helpers.cjs');

const MD = [
  '# 表示倍率の試験', '',
  '## 章 1', '', '本文の段落です。表示倍率の試験に使います。', '',
  '## 章 2', '', '- 項目 A', '- 項目 B', '- 項目 C', '',
  '## 章 3', '', '短い本文です。', ''
].join('\n');

const waitPageFit = page => page.waitForFunction(() => !document.documentElement.dataset.pageFit, null, { timeout: 30000 });
const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;

async function openVisual(page) {
  await setDocument(page, MD);
  if (!(await page.evaluate(() => state.isVisualMode))) {
    await page.click('#btn-visual-mode');
    await waitRendered(page);
  }
  // Canvas エリア = プレビューの全幅（Split では枠が画面の半分になるため、Canvas で測る）
  await page.click('[data-view-mode="canvas"]');
  await page.waitForTimeout(500);
  await waitPageFit(page);
}

async function chooseLayout(page, id) {
  await page.evaluate(layoutId => document.querySelector(`#layout-menu [data-layout-id="${layoutId}"]`).click(), id);
  await page.waitForTimeout(500);
  await waitPageFit(page);
}

async function chooseScale(page, id) {
  await page.click('#btn-scale-menu');
  await page.click(`#scale-menu [data-scale-id="${id}"]`);
  await page.waitForTimeout(400);
  await waitPageFit(page);
}

// ページ区切り用途の寸法と、Canvas エリア（#preview-scroll）・コンテナの余白
const measureVisual = page => page.evaluate(() => {
  const scroller = document.getElementById('preview-scroll');
  const host = document.getElementById('visual-stage-container');
  const wrap = host.querySelector('.exhibition-wrap');
  const first = wrap.querySelector(':scope > :is(.exhibition-hero, .exhibition-slab)');
  const hs = getComputedStyle(host);
  const fr = first.getBoundingClientRect();
  return {
    scale: document.documentElement.dataset.pageScale || null,
    wrapW: Math.round(wrap.getBoundingClientRect().width),
    pageW: Math.round(fr.width),
    pageH: Math.round(fr.height),
    ratio: fr.width / fr.height,
    areaW: scroller.clientWidth,
    areaH: Math.round(scroller.getBoundingClientRect().height),
    padX: (parseFloat(hs.paddingLeft) || 0) + (parseFloat(hs.paddingRight) || 0),
    padY: (parseFloat(hs.paddingTop) || 0) + (parseFloat(hs.paddingBottom) || 0),
    overflowX: scroller.scrollWidth > scroller.clientWidth
  };
});

async function testPageScale(browser) {
  // 横長の画面（2000 x 900）
  const page = await openStagePage(browser, { viewport: { width: 2000, height: 900 }, layout: 'slide' });
  await openVisual(page);

  // TC-VISUAL-069 ボタンの並びと出る条件
  const ui = await page.evaluate(() => {
    const layout = document.getElementById('btn-layout-menu');
    const scale = document.getElementById('btn-scale-menu');
    const visible = el => Boolean(el) && !el.classList.contains('hidden') && el.getBoundingClientRect().width > 0;
    return {
      noRatioBtn: !document.getElementById('btn-ratio-menu'),
      adjacent: layout.nextElementSibling === scale,
      sameClass: layout.className === scale.className,
      visibleOnPage: visible(scale),
      choice: scale.dataset.scale,
      items: Array.from(document.querySelectorAll('#scale-menu .tone-menu-item')).map(i => i.getAttribute('data-scale-id'))
    };
  });
  await chooseLayout(page, 'scroll');
  const visibleOnScroll = await page.evaluate(() => {
    const el = document.getElementById('btn-scale-menu');
    return !el.classList.contains('hidden') && el.getBoundingClientRect().width > 0;
  });
  await chooseLayout(page, 'slide');
  // 幅 640px 未満（スマホの縦持ち）では、スタイルバーに収まらないため 1 つにまとめたボタンを出す（#502, #519）。横スクロールは出ない
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  const phone = await page.evaluate(() => {
    const shown = id => {
      const el = document.getElementById(id);
      return Boolean(el) && getComputedStyle(el).display !== 'none';
    };
    const bar = document.getElementById('style-bar');
    return {
      separate: ['btn-layout-menu', 'btn-scale-menu'].some(shown),
      combined: shown('btn-view-menu'),
      barOverflow: bar.scrollWidth - bar.clientWidth
    };
  });
  await page.click('#btn-view-menu');
  const sections = await page.evaluate(() => ({
    headings: Array.from(document.querySelectorAll('#view-menu [data-view-section]')).filter(e => !e.classList.contains('hidden')).map(e => e.getAttribute('data-view-section')),
    items: Array.from(document.querySelectorAll('#view-menu .tone-menu-item')).filter(e => !e.classList.contains('hidden')).length
  }));
  await page.click('#view-menu [data-view-kind="scale"][data-view-id="width"]');
  await page.waitForTimeout(300);
  const chosen = await page.evaluate(() => ({ scale: document.documentElement.dataset.pageScale, menuOpen: !document.getElementById('view-menu').classList.contains('hidden') }));
  await page.click('#btn-view-menu');
  await page.click('#view-menu [data-view-kind="scale"][data-view-id="fit"]');
  await page.waitForTimeout(300);
  // 縦スクロール（scroll）にすると、メニューは誌面の 1 節（5 項目）だけになる
  await page.click('#btn-view-menu');
  await page.click('#view-menu [data-view-kind="layout"][data-view-id="scroll"]');
  await page.waitForTimeout(300);
  await page.click('#btn-view-menu');
  const scrollSections = await page.evaluate(() => ({
    headings: Array.from(document.querySelectorAll('#view-menu [data-view-section]')).filter(e => !e.classList.contains('hidden')).map(e => e.getAttribute('data-view-section')),
    items: Array.from(document.querySelectorAll('#view-menu .tone-menu-item')).filter(e => !e.classList.contains('hidden')).length
  }));
  await page.click('#view-menu [data-view-kind="layout"][data-view-id="slide"]');
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 2000, height: 900 });
  await page.waitForTimeout(400);
  await waitPageFit(page);
  const wideCombined = await page.evaluate(() => getComputedStyle(document.getElementById('btn-view-menu')).display !== 'none');
  record('TC-VISUAL-069',
    ui.noRatioBtn && ui.adjacent && ui.sameClass && ui.visibleOnPage && ui.choice === 'fit'
      && JSON.stringify(ui.items) === JSON.stringify(['fit', 'width', 'height']) && !visibleOnScroll
      && !phone.separate && phone.combined && phone.barOverflow <= 0
      && JSON.stringify(sections.headings) === JSON.stringify(['layout', 'scale']) && sections.items === 8
      && chosen.scale === 'width' && !chosen.menuOpen
      && JSON.stringify(scrollSections.headings) === JSON.stringify(['layout']) && scrollSections.items === 5 && !wideCombined,
    JSON.stringify({ ui, visibleOnScroll, phone, sections, chosen, scrollSections, wideCombined }));

  // TC-VISUAL-070 Fit・1:n・n:1 の寸法（横長のエリア）
  const fit = await measureVisual(page);
  await chooseScale(page, 'width');
  const width = await measureVisual(page);
  await chooseScale(page, 'height');
  const height = await measureVisual(page);
  const fitExpect = Math.min(fit.areaW - fit.padX, (fit.areaH - 32) * 1.6);
  const wideOk = fit.scale === 'fit' && near(fit.wrapW, fitExpect, 2) && near(fit.ratio, 1.6, 0.02) && fit.pageH <= fit.areaH && fit.wrapW > 992
    && width.scale === 'width' && near(width.wrapW, width.areaW) && width.padX === 0 && near(width.ratio, 1.6, 0.02) && !width.overflowX
    && height.scale === 'height' && near(height.wrapW, height.areaH * 1.6, 2) && near(height.pageH, height.areaH, 2) && height.padX === 0 && !height.overflowX;
  // 縦に長い（16:10 より縦長の）エリアでも slide は 16:10 を維持し、Fit は幅で止まり、n:1 は横にスクロールする
  await page.setViewportSize({ width: 1300, height: 1400 });
  await page.waitForTimeout(500);
  await waitPageFit(page);
  const tallHeight = await measureVisual(page);
  await chooseScale(page, 'fit');
  const tallFit = await measureVisual(page);
  const tallOk = near(tallFit.wrapW, tallFit.areaW - tallFit.padX, 2) && tallFit.wrapW < (tallFit.areaH - 32) * 1.6 && !tallFit.overflowX
    && near(tallHeight.wrapW, tallHeight.areaH * 1.6, 2) && tallHeight.wrapW > tallHeight.areaW && tallHeight.overflowX;
  record('TC-VISUAL-070', wideOk && tallOk && page.consoleErrors.length === 0,
    JSON.stringify({ fit, width, height, tallHeight, tallFit, errors: page.consoleErrors }));

  // TC-VISUAL-071 保存と復元、A4縦 冊子（10:16）でも同じ考え方で合う
  await page.setViewportSize({ width: 2000, height: 900 });
  await chooseScale(page, 'width');
  const stored = await page.evaluate(() => localStorage.getItem('lucivo-page-scale'));
  await page.reload();
  await page.waitForFunction(() => typeof renderApp === 'function' && document.getElementById('telemetry-status'));
  await openVisual(page);
  const restored = await measureVisual(page);
  const label = await page.evaluate(() => document.getElementById('btn-scale-menu').dataset.scale);
  await chooseLayout(page, 'a4-portrait-1col');
  const portraitWidth = await measureVisual(page);
  await chooseScale(page, 'height');
  const portraitHeight = await measureVisual(page);
  await chooseLayout(page, 'slide');
  await chooseScale(page, 'fit');
  const storedAfterFit = await page.evaluate(() => localStorage.getItem('lucivo-page-scale'));
  record('TC-VISUAL-071',
    stored === 'width' && restored.scale === 'width' && label === 'width' && near(restored.wrapW, restored.areaW)
      && near(portraitWidth.wrapW, portraitWidth.areaW) && near(portraitWidth.ratio, 0.625, 0.02)
      && near(portraitHeight.wrapW, portraitHeight.areaH * 0.625, 2) && near(portraitHeight.pageH, portraitHeight.areaH, 2)
      && storedAfterFit === null,
    JSON.stringify({ stored, restored, label, portraitWidth, portraitHeight, storedAfterFit }));
  await page.close();
}

// TC-MARKDOWN-061 高速モード・TC-MARKDOWN-062 Visualモードの縦スクロール（scroll）は、常に Canvas エリアの横幅に合わせる
async function testFitWidthAlways(browser) {
  const page = await openStagePage(browser, { viewport: { width: 2000, height: 900 }, mode: 'fast' });
  await setDocument(page, MD);
  await page.click('[data-view-mode="canvas"]');
  await waitRendered(page);
  const measureFast = () => page.evaluate(() => {
    const scroller = document.getElementById('preview-scroll');
    const wrapper = document.getElementById('standard-doc-wrapper');
    const ws = getComputedStyle(wrapper);
    const card = document.getElementById('standard-doc-container');
    return {
      card: Math.round(card.getBoundingClientRect().width),
      areaW: scroller.clientWidth,
      gutter: (parseFloat(ws.paddingLeft) || 0) + (parseFloat(ws.paddingRight) || 0),
      maxWidth: getComputedStyle(card).maxWidth,
      hasSetting: Boolean(document.getElementById('setting-preview-width')),
      overflowX: scroller.scrollWidth > scroller.clientWidth
    };
  });
  const fast = await measureFast();
  // Split: プレビュー枠の幅に合う
  await page.click('[data-view-mode="split"]');
  await page.waitForTimeout(500);
  const split = await measureFast();
  // 画面を狭めても、横にはみ出さず枠に合う
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.waitForTimeout(400);
  const narrow = await measureFast();
  record('TC-MARKDOWN-061',
    near(fast.card, fast.areaW - fast.gutter) && fast.card > 1500 && fast.maxWidth === 'none' && !fast.hasSetting && !fast.overflowX
      && near(split.card, split.areaW - split.gutter) && split.areaW < 1200 && !split.overflowX
      && near(narrow.card, narrow.areaW - narrow.gutter) && !narrow.overflowX
      && page.consoleErrors.length === 0,
    JSON.stringify({ fast, split, narrow, errors: page.consoleErrors }));

  await page.setViewportSize({ width: 2000, height: 900 });
  await page.click('[data-view-mode="canvas"]');
  await page.click('#btn-visual-mode');
  await waitRendered(page);
  await page.evaluate(() => document.querySelector('[data-layout-id="scroll"]').click());
  await page.waitForTimeout(600);
  const scroll = await page.evaluate(() => {
    const scroller = document.getElementById('preview-scroll');
    const host = document.getElementById('visual-stage-container');
    const wrap = host.querySelector('.exhibition-wrap');
    const hs = getComputedStyle(host);
    return {
      wrapW: Math.round(wrap.getBoundingClientRect().width),
      areaW: scroller.clientWidth,
      padX: (parseFloat(hs.paddingLeft) || 0) + (parseFloat(hs.paddingRight) || 0),
      isSingle: wrap.classList.contains('is-single-page'),
      pageRatioAttr: document.documentElement.dataset.pageRatio || null,
      overflowX: scroller.scrollWidth > scroller.clientWidth
    };
  });
  record('TC-MARKDOWN-062',
    scroll.isSingle && scroll.pageRatioAttr === null && near(scroll.wrapW, scroll.areaW - scroll.padX) && scroll.wrapW > 992 && !scroll.overflowX
      && page.consoleErrors.length === 0,
    JSON.stringify({ scroll, errors: page.consoleErrors }));
  await page.close();
}

module.exports = { testPageScale, testFitWidthAlways };
