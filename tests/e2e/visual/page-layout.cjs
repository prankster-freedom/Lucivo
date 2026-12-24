// 全端末でのページ割り完全一致（FR-VISUAL-019, DD-VISUAL-115, #503, #519）
// TC-VISUAL-073
const fs = require('fs');
const path = require('path');
const { openStagePage, setDocument, waitRendered, waitFrames, captureShot, record, APP_DIR } = require('../helpers.cjs');

const waitPageFit = page => page.waitForFunction(() => !document.documentElement.dataset.pageFit, null, { timeout: 30000 });

async function openVisualCanvas(page, md, layoutId = 'slide') {
  await setDocument(page, md);
  if (!(await page.evaluate(() => state.isVisualMode))) {
    await page.click('#btn-visual-mode');
    await waitRendered(page);
  }
  await page.evaluate(id => {
    document.querySelector('[data-view-mode="canvas"]')?.click();
    document.querySelector(`#layout-menu [data-layout-id="${id}"]`)?.click();
  }, layoutId);
  await waitFrames(page, 3);
  await waitPageFit(page);
}

// ページごとの組みの幅・倍率・詰める段階・文字（1 ページに入る文字数と切れ目を比べる）と、ページの間の空き
const inspectLayout = () => {
  const scroller = document.getElementById('preview-scroll');
  const host = document.getElementById('visual-stage-container');
  const pages = Array.from(host.querySelectorAll('.exhibition-wrap > :is(.exhibition-hero, .exhibition-slab):not(.vs-endcard)'));
  const rects = pages.map(p => p.getBoundingClientRect());
  const text = p => (p.textContent || '').replace(/\s+/g, '');
  const gaps = rects.slice(1).map((r, i) => Math.round(r.top - rects[i].bottom));
  return {
    layout: document.documentElement.dataset.visualLayout || null,
    attr: document.documentElement.dataset.pageRatio || null,
    pages: pages.length,
    layoutW: pages.map(p => p.offsetWidth),
    visibleW: rects.length ? Math.round(rects[0].width) : 0,
    scale: rects.length ? rects[0].width / pages[0].offsetWidth : 0,
    steps: pages.map(p => p.dataset.fitStep || '0').join(''),
    chars: pages.map(p => text(p).length),
    minGap: gaps.length ? Math.min(...gaps) : null,
    maxGap: gaps.length ? Math.max(...gaps) : null,
    overflowX: scroller.scrollWidth - scroller.clientWidth,
    bodyLayoutH: pages.slice(1, 4).map(p => {
      const el = Array.from(p.children).find(c => c.tagName !== 'H2' && c.offsetHeight > 0);
      return el ? el.offsetHeight : null;
    }),
    vars: ['--page-layout-width', '--page-view-scale'].map(n => host.style.getPropertyValue(n))
  };
};

const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function testPageLayoutConstant(browser) {
  const md = fs.readFileSync(path.join(APP_DIR, 'samples', 'visual-sample.md'), 'utf8');

  // 1. slide (992px): PC 3 解像度 + スマホ縦横 2 画面の計 5 画面で、組みの幅（992px）・ページ数・文字数・段階が 100% 一致し、
  // 縮小下限リフローを起こさず visibleW = 992 * scale になること
  const slideViewports = [
    { width: 1366, height: 768, mobile: false },
    { width: 1920, height: 1080, mobile: false },
    { width: 2560, height: 1440, mobile: false },
    { width: 390, height: 844, mobile: true },
    { width: 915, height: 412, mobile: true }
  ];
  const slideRuns = [];
  for (const vp of slideViewports) {
    const page = await openStagePage(browser, {
      viewport: { width: vp.width, height: vp.height },
      ...(vp.mobile ? { isMobile: true, hasTouch: true } : {})
    });
    await openVisualCanvas(page, md, 'slide');
    slideRuns.push({ size: `${vp.width}x${vp.height}`, ...(await page.evaluate(inspectLayout)), errors: page.consoleErrors.length });
    if (vp.width === 2560) await captureShot(page, 'page-layout-2560.png');
    await page.close();
  }
  const refSlide = slideRuns[0];
  const slideOk = slideRuns.every(w => w.layout === 'slide' && w.attr === '16:10' && w.pages > 0 && w.layoutW.every(x => x === 992)
    && w.pages === refSlide.pages && w.steps === refSlide.steps && sameList(w.chars, refSlide.chars)
    && sameList(w.bodyLayoutH, refSlide.bodyLayoutH) && w.bodyLayoutH.every(h => h > 0)
    && w.minGap >= 8 && w.overflowX <= 0 && w.errors === 0
    && Math.abs(w.visibleW - 992 * w.scale) <= 1.5)
    && slideRuns[0].visibleW < slideRuns[1].visibleW && slideRuns[1].visibleW < slideRuns[2].visibleW
    && slideRuns[3].scale < 0.5 && slideRuns[4].scale < 0.8;

  // 2. 表示の幅だけが変わるときは、DOM を組み直さず倍率だけが変わる（NFR-007）
  const resized = await openStagePage(browser, { viewport: { width: 1920, height: 1080 } });
  await openVisualCanvas(resized, md, 'slide');
  await resized.evaluate(() => document.querySelectorAll('#visual-stage-container .exhibition-wrap > *').forEach(el => { el.dataset.tc073 = '1'; }));
  const before = await resized.evaluate(inspectLayout);
  await resized.setViewportSize({ width: 2560, height: 1440 });
  await resized.waitForFunction(prevScale => {
    const p = document.querySelector('#visual-stage-container .exhibition-wrap > :is(.exhibition-hero, .exhibition-slab):not(.vs-endcard)');
    return !!p && (p.getBoundingClientRect().width / p.offsetWidth) > prevScale * 1.15;
  }, before.scale, { timeout: 10000 }).catch(() => {});
  await waitPageFit(resized);
  const after = await resized.evaluate(inspectLayout);
  const kept = await resized.evaluate(() => {
    const all = Array.from(document.querySelectorAll('#visual-stage-container .exhibition-wrap > *'));
    return { total: all.length, marked: all.filter(el => el.dataset.tc073 === '1').length };
  });
  await resized.close();
  const resizeOk = after.scale > before.scale * 1.2 && after.pages === before.pages && after.steps === before.steps
    && kept.total === kept.marked && sameList(after.chars, before.chars);

  // 3. 冊子 3 用途（a4-portrait-1col: 760px, a4-portrait-2col: 760px, a4-landscape-2col: 1152px）も
  // PC（1920×1080）とスマホ（390×844）で組みの幅・ページ数・段階・各ページ文字数が 100% 一致すること
  const bookletSpecs = [
    { id: 'a4-portrait-1col', ratio: '10:16', baseW: 760 },
    { id: 'a4-portrait-2col', ratio: '10:16', baseW: 760 },
    { id: 'a4-landscape-2col', ratio: '16:10', baseW: 1152 }
  ];
  const pcPage = await openStagePage(browser, { viewport: { width: 1920, height: 1080 } });
  const phonePage = await openStagePage(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await openVisualCanvas(pcPage, md, 'slide');
  await openVisualCanvas(phonePage, md, 'slide');
  const bookletResults = [];
  for (const spec of bookletSpecs) {
    for (const p of [pcPage, phonePage]) {
      await p.evaluate(id => document.querySelector(`#layout-menu [data-layout-id="${id}"]`)?.click(), spec.id);
      await waitFrames(p, 3);
      await waitPageFit(p);
    }
    const pcRes = await pcPage.evaluate(inspectLayout);
    const phRes = await phonePage.evaluate(inspectLayout);
    const ok = pcRes.layout === spec.id && phRes.layout === spec.id
      && pcRes.attr === spec.ratio && phRes.attr === spec.ratio
      && pcRes.layoutW.every(x => x === spec.baseW) && phRes.layoutW.every(x => x === spec.baseW)
      && pcRes.pages === phRes.pages && pcRes.steps === phRes.steps && sameList(pcRes.chars, phRes.chars)
      && Math.abs(pcRes.visibleW - spec.baseW * pcRes.scale) <= 1.5
      && Math.abs(phRes.visibleW - spec.baseW * phRes.scale) <= 1.5
      && pcRes.overflowX <= 0 && phRes.overflowX <= 0;
    bookletResults.push({ id: spec.id, ok, pages: pcRes.pages, baseW: spec.baseW, pcScale: +pcRes.scale.toFixed(3), phScale: +phRes.scale.toFixed(3) });
  }
  const bookletErrors = pcPage.consoleErrors.length + phonePage.consoleErrors.length;
  await pcPage.close();
  await phonePage.close();
  const bookletOk = bookletResults.every(r => r.ok) && bookletErrors === 0;

  const brief = list => list.map(({ chars, layoutW, ...rest }) => ({ ...rest, layoutW: Array.from(new Set(layoutW)), chars: chars.slice(0, 6) }));
  record('TC-VISUAL-073', slideOk && resizeOk && bookletOk,
    JSON.stringify({ slideOk, resizeOk, bookletOk, slide: brief(slideRuns), resize: { before: before.scale, after: after.scale, kept }, booklets: bookletResults, bookletErrors }));
}

// 主要モード間の状態遷移と 2 段組み組版維持（#549, TC-VISUAL-075）
async function testModeStateTransitions(browser) {
  const md = fs.readFileSync(path.join(APP_DIR, 'samples', 'visual-sample.md'), 'utf8');
  const page = await openStagePage(browser, { viewport: { width: 1440, height: 900 } });
  page.on('dialog', d => d.accept());

  const readState = () => page.evaluate(() => ({
    isVisual: state.isVisualMode,
    viewMode: state.viewMode,
    appearance: state.appearance,
    layout: document.documentElement.dataset.visualLayout || null,
    stateLayout: state.visualLayout,
    attr: document.documentElement.dataset.pageRatio || null,
    twoColCount: document.querySelectorAll('#visual-stage-container .pf-two-col-grid').length,
    slabs: document.querySelectorAll('#visual-stage-container .exhibition-slab').length,
    readOnly: (document.getElementById('markdown-editor')).readOnly
  }));

  const appendParagraphViaInput = async (extraText) => {
    await page.evaluate(extra => {
      const ed = document.getElementById('markdown-editor');
      ed.value += extra;
      ed.dispatchEvent(new Event('input', { bubbles: true }));
    }, extraText);
    await page.waitForTimeout(400);
    await waitRendered(page);
  };

  const replaceHeadingViaInput = async (from, to) => {
    await page.evaluate(([f, t]) => {
      const ed = document.getElementById('markdown-editor');
      ed.value = ed.value.replace(f, t);
      ed.dispatchEvent(new Event('input', { bubbles: true }));
    }, [from, to]);
    await page.waitForTimeout(400);
    await waitRendered(page);
  };

  const perLayout = {};
  for (const layoutId of ['a4-portrait-2col', 'a4-landscape-2col']) {
    await page.click('#btn-file-menu');
    await page.click('#menu-sample-visual');
    await waitFrames(page, 2);
    await waitRendered(page);
    if (!(await page.evaluate(() => state.isVisualMode))) {
      await page.click('#btn-visual-mode');
      await waitRendered(page);
    }
    await page.evaluate(id => {
      document.querySelector('[data-view-mode="canvas"]')?.click();
      document.querySelector(`#layout-menu [data-layout-id="${id}"]`)?.click();
    }, layoutId);
    await waitFrames(page, 3);
    await waitPageFit(page);
    const base = await readState();

    // (1) Canvas -> Code -> 編集ボタン押下 -> 末尾に標準章を追記（差分描画）-> Canvas 復帰
    await page.click('[data-view-mode="editor"]');
    await waitFrames(page, 2);
    await page.click('#btn-edit-unlock');
    const unlocked = await page.evaluate(() => !(document.getElementById('markdown-editor')).readOnly);
    await appendParagraphViaInput('\n\n## 状態遷移追加章\n\n第1段落です。十分に標準章となるテキストを含めます。\n\n第2段落です。2段組みの対象になることを確認します。\n');
    await page.click('[data-view-mode="canvas"]');
    await waitFrames(page, 3);
    await waitPageFit(page);
    const afterIncremental = await readState();

    // (2) Code -> 先頭タイトル変更（全体再描画）-> Canvas 復帰
    await page.click('[data-view-mode="editor"]');
    await waitFrames(page, 2);
    await replaceHeadingViaInput('# ', '# 変更後: ');
    await page.click('[data-view-mode="canvas"]');
    await waitFrames(page, 3);
    await waitPageFit(page);
    const afterFull = await readState();

    // (3) Code -> 編集 -> Split 復帰 -> Canvas 復帰
    await page.click('[data-view-mode="editor"]');
    await waitFrames(page, 2);
    await appendParagraphViaInput('\nさらに追記した段落です。\n');
    await page.click('[data-view-mode="split"]');
    await waitFrames(page, 3);
    await waitPageFit(page);
    const afterSplit = await readState();
    await page.click('[data-view-mode="canvas"]');
    await waitFrames(page, 3);
    await waitPageFit(page);
    const afterSplitToCanvas = await readState();

    // (4) Code -> 高速モード往復・外観 Dark 切替 -> Canvas 復帰
    await page.click('[data-view-mode="editor"]');
    await waitFrames(page, 2);
    await page.click('#btn-mode-fast');
    await waitRendered(page);
    await page.click('#btn-visual-mode');
    await waitRendered(page);
    await page.click('#btn-theme-toggle');
    await waitRendered(page);
    await page.click('[data-view-mode="canvas"]');
    await waitFrames(page, 3);
    await waitPageFit(page);
    const afterModeToggle = await readState();
    // Light に戻しておく
    await page.click('#btn-theme-toggle');
    await waitRendered(page);
    await waitPageFit(page);

    // (5) Code -> 編集 -> そのままステージ発表起動 -> Escape 終了 -> Canvas 復帰
    await page.click('[data-view-mode="editor"]');
    await waitFrames(page, 2);
    await appendParagraphViaInput('\n発表前追記。\n');
    await page.click('#btn-stage-show');
    await page.waitForFunction(() => document.documentElement.classList.contains('is-stage-show'), null, { timeout: 10000 }).catch(() => {});
    await waitPageFit(page);
    const duringShow = await readState();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.documentElement.classList.contains('is-stage-show'), null, { timeout: 10000 }).catch(() => {});
    await page.click('[data-view-mode="canvas"]');
    await waitFrames(page, 3);
    await waitPageFit(page);
    const afterShow = await readState();

    const ok = base.twoColCount > 0
      && unlocked
      && afterIncremental.layout === layoutId && afterIncremental.stateLayout === layoutId
      && afterIncremental.twoColCount >= base.twoColCount
      && afterFull.layout === layoutId && afterFull.stateLayout === layoutId
      && afterFull.twoColCount >= base.twoColCount
      && afterSplit.viewMode === 'split' && afterSplit.layout === layoutId && afterSplit.twoColCount >= base.twoColCount
      && afterSplitToCanvas.viewMode === 'canvas' && afterSplitToCanvas.twoColCount >= base.twoColCount
      && afterModeToggle.isVisual && afterModeToggle.appearance === 'dark' && afterModeToggle.layout === layoutId && afterModeToggle.twoColCount >= base.twoColCount
      && duringShow.layout === 'slide' && duringShow.twoColCount === 0
      && afterShow.layout === layoutId && afterShow.stateLayout === layoutId && afterShow.twoColCount >= base.twoColCount;

    perLayout[layoutId] = {
      ok,
      baseCols: base.twoColCount,
      incCols: afterIncremental.twoColCount,
      fullCols: afterFull.twoColCount,
      splitCols: afterSplit.twoColCount,
      modeCols: afterModeToggle.twoColCount,
      showCols: duringShow.twoColCount,
      afterShowCols: afterShow.twoColCount
    };
  }

  const errors = page.consoleErrors.slice();
  await page.close();
  const allOk = Object.values(perLayout).every(r => r.ok) && errors.length === 0;
  record('TC-VISUAL-075', allOk, JSON.stringify({ perLayout, errors }));
}

module.exports = { testPageLayoutConstant, testModeStateTransitions };
