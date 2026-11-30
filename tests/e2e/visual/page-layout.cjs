// 画面の大きさによらない組み（FR-VISUAL-019, DD-VISUAL-115、#503）
// TC-VISUAL-073
const fs = require('fs');
const path = require('path');
const { openStagePage, setDocument, waitRendered, record, APP_DIR, SHOT_DIR } = require('../helpers.cjs');

const waitPageFit = page => page.waitForFunction(() => !document.documentElement.dataset.pageFit, null, { timeout: 30000 });

async function openVisualCanvas(page, md) {
  await setDocument(page, md);
  if (!(await page.evaluate(() => state.isVisualMode))) {
    await page.click('#btn-visual-mode');
    await waitRendered(page);
  }
  await page.evaluate(() => document.querySelector('[data-view-mode="canvas"]')?.click());
  await page.waitForTimeout(1000);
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
    // ページの中の文字の大きさ（組みの px）。拡縮しても組みの大きさは変わらない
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

  // 横 16:10: 解像度の違う 3 つの画面で、組みの幅（992px）・ページ数・各ページの文字数・詰める段階が同じ。表示の幅だけが変わる
  const sizes = [[1366, 768], [1920, 1080], [2560, 1440]];
  const wide = [];
  for (const [width, height] of sizes) {
    const page = await openStagePage(browser, { viewport: { width, height } });
    await openVisualCanvas(page, md);
    wide.push({ size: `${width}x${height}`, ...(await page.evaluate(inspectLayout)), errors: page.consoleErrors.length });
    if (width === 2560) await page.screenshot({ path: path.join(SHOT_DIR, 'page-layout-2560.png') });
    await page.close();
  }
  const ref = wide[0];
  const wideOk = wide.every(w => w.attr === '16:10' && w.pages > 0 && w.layoutW.every(x => x === 992)
    && w.pages === ref.pages && w.steps === ref.steps && sameList(w.chars, ref.chars) && sameList(w.bodyLayoutH, ref.bodyLayoutH) && w.bodyLayoutH.every(h => h > 0)
    && w.minGap >= 30 && w.maxGap <= 42 && w.overflowX <= 0 && w.errors === 0)
    // 広い画面ほど、ページ（文字・図・余白）が一様に大きく表示される
    && wide[0].visibleW < wide[1].visibleW && wide[1].visibleW < wide[2].visibleW
    && wide.every(w => Math.abs(w.visibleW - 992 * w.scale) <= 1.5);

  // 表示の幅だけが変わるとき（倍率が下限より上のまま）は、組み直さない（NFR-007）。ページの要素は同じまま、倍率だけが変わる
  const resized = await openStagePage(browser, { viewport: { width: 1920, height: 1080 } });
  await openVisualCanvas(resized, md);
  await resized.evaluate(() => document.querySelectorAll('#visual-stage-container .exhibition-wrap > *').forEach(el => { el.dataset.tc073 = '1'; }));
  const before = await resized.evaluate(inspectLayout);
  await resized.setViewportSize({ width: 2560, height: 1440 });
  await resized.waitForTimeout(1200);
  await waitPageFit(resized);
  const after = await resized.evaluate(inspectLayout);
  const kept = await resized.evaluate(() => {
    const all = Array.from(document.querySelectorAll('#visual-stage-container .exhibition-wrap > *'));
    return { total: all.length, marked: all.filter(el => el.dataset.tc073 === '1').length };
  });
  await resized.close();
  const resizeOk = after.scale > before.scale * 1.2 && after.pages === before.pages && after.steps === before.steps
    && kept.total === kept.marked && sameList(after.chars, before.chars);

  // 縦 10:16: スマホの縦持ちの幅の違う 2 つの画面で、組みの幅（390px）とページの分け方が同じ
  const portrait = [];
  for (const [width, height] of [[390, 844], [430, 932]]) {
    const page = await openStagePage(browser, { viewport: { width, height }, isMobile: true, hasTouch: true });
    await openVisualCanvas(page, md);
    portrait.push({ size: `${width}x${height}`, ...(await page.evaluate(inspectLayout)), errors: page.consoleErrors.length });
    await page.close();
  }
  const portraitOk = portrait.every(p => p.attr === '10:16' && p.pages > 0 && p.layoutW.every(x => x === 390) && p.scale >= 0.8
    && p.pages === portrait[0].pages && p.steps === portrait[0].steps && sameList(p.chars, portrait[0].chars)
    && p.overflowX <= 0 && p.errors === 0);

  // 下限（0.8）より狭い表示（スマホの横向きで 16:10）: 倍率は 0.8 に保ち、組みの幅を表示の幅に合わせて狭める
  const small = await openStagePage(browser, { viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true });
  await openVisualCanvas(small, md);
  const below = await small.evaluate(inspectLayout);
  await small.close();
  const belowOk = below.attr === '16:10' && below.layoutW.every(x => x < 992 && x === below.layoutW[0])
    && Math.abs(below.scale - 0.8) < 0.01 && Math.abs(below.layoutW[0] * 0.8 - below.visibleW) <= 1.5 && below.overflowX <= 0;

  const brief = list => list.map(({ chars, layoutW, ...rest }) => ({ ...rest, layoutW: Array.from(new Set(layoutW)), chars: chars.slice(0, 6) }));
  record('TC-VISUAL-073', wideOk && resizeOk && portraitOk && belowOk,
    JSON.stringify({ wideOk, resizeOk, portraitOk, belowOk, wide: brief(wide), resize: { before: before.scale, after: after.scale, kept }, portrait: brief(portrait), below: brief([below])[0] }));
}

module.exports = { testPageLayoutConstant };
