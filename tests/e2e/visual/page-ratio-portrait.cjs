// A4 冊子（1段・2段）、5 種の誌面用途メニュー・URL 同期、ステージ発表連動（FR-VISUAL-014〜016, DTP-VTPL-150, DD-VISUAL-100〜116, #438, #519）
// TC-VISUAL-059〜063, TC-VISUAL-074
const fs = require('fs');
const path = require('path');
const { openStagePage, setDocument, waitRendered, waitFrames, record, APP_DIR, APP_URL, CAPTURE_SHOTS, captureShot } = require('../helpers.cjs');

const waitPageFit = page => page.waitForFunction(() => !document.documentElement.dataset.pageFit, null, { timeout: 30000 });

async function openVisual(page, md) {
  await setDocument(page, md);
  const isVisual = await page.evaluate(() => state.isVisualMode);
  if (!isVisual) {
    await page.click('#btn-visual-mode');
    await waitRendered(page);
  }
  await waitFrames(page, 3);
  await waitPageFit(page);
}

async function reopen(page, query) {
  const target = APP_URL + query;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await page.goto(target);
      await page.waitForFunction(() => typeof renderApp === 'function' && document.getElementById('telemetry-status'));
      await page.evaluate(() => (document.fonts ? document.fonts.ready.then(() => true) : true));
      await waitFrames(page, 2);
      await page.waitForFunction(() => Boolean(document.getElementById('telemetry-status')));
      return page;
    } catch (err) {
      if (!/crashed/i.test(String(err && err.message)) || attempt === 3) throw err;
      const ctx = page.context();
      const prevErrors = page.consoleErrors || [];
      await page.close().catch(() => {});
      const next = await ctx.newPage();
      next.consoleErrors = prevErrors;
      next.on('console', m => { if (m.type() === 'error') next.consoleErrors.push(m.text().slice(0, 200)); });
      next.on('pageerror', e => next.consoleErrors.push('pageerror: ' + e.message));
      page = next;
    }
  }
  return page;
}

async function selectLayout(page, id) {
  await page.click('#btn-layout-menu');
  await page.click(`#layout-menu [data-layout-id="${id}"]`);
  await waitFrames(page, 3);
  await waitPageFit(page);
}

const countPages = () => document.querySelectorAll('#visual-stage-container .exhibition-wrap > :is(.exhibition-hero, .exhibition-slab):not(.vs-endcard)').length;

// 各ページの縦横比・あふれ・組みの幅（基準幅で組んで transform で拡縮するため、あふれは組みの px で測る）
const inspectBooklet = () => {
  const scroller = document.getElementById('preview-scroll');
  const sr = scroller.getBoundingClientRect();
  const pages = Array.from(document.querySelectorAll('#visual-stage-container .exhibition-wrap > :is(.exhibition-hero, .exhibition-slab):not(.vs-endcard)'));
  return {
    layout: document.documentElement.dataset.visualLayout || null,
    attr: document.documentElement.dataset.pageRatio || null,
    viewH: scroller.clientHeight,
    pages: pages.map((p, i) => {
      const r = p.getBoundingClientRect();
      const k = r.width / p.offsetWidth;
      const kids = Array.from(p.children).filter(c => c.tagName !== 'H2' && !c.matches('.front-matter, .slab-actions, .page-continued, .vs-cover-texture, .vs-watermark-num'));
      const last = kids[kids.length - 1];
      const pad = parseFloat(getComputedStyle(p).paddingBottom) || 0;
      const h2 = p.querySelector(':scope > h2');
      const badge = h2 && h2.querySelector('.exhibition-num-badge');
      const pill = h2 && h2.querySelector('.page-no-pill');
      return {
        i,
        offsetWidth: p.offsetWidth,
        ratio: r.width / r.height,
        width: r.width,
        height: r.height,
        over: last ? (last.getBoundingClientRect().bottom - r.bottom) / k + pad : 0,
        offCenter: Math.abs((r.left - sr.left) - (sr.right - r.right - (scroller.offsetWidth - scroller.clientWidth))),
        pillOnBadgeRow: badge && pill ? Math.abs(pill.getBoundingClientRect().top - badge.getBoundingClientRect().top) / k <= 10 : null,
        h2Height: h2 ? h2.getBoundingClientRect().height : 0,
        isStd: p.classList.contains('vs-tpl-standard'),
        centerPad: p.style.getPropertyValue('--page-center-pad') || ''
      };
    })
  };
};

const blockOrder = () => Array.from(document.querySelectorAll('#visual-stage-container .exhibition-wrap > .exhibition-slab')).map(p => {
  const blocks = [];
  p.querySelectorAll('h3, p, li, tr, pre, figure, details, dt').forEach(el => blocks.push(el.tagName + ':' + (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30)));
  return blocks.join('\n');
});

const pageList = () => Array.from(document.querySelectorAll('#visual-stage-container .exhibition-wrap > :is(.exhibition-hero, .exhibition-slab):not(.vs-endcard)'))
  .map(p => `${p.dataset.fitStep || '-'}|${p.dataset.pageNo || ''}/${p.dataset.pageCount || ''}`).join(',');

// ページ割りが落ち着くまで待ってから、ページ割りを返す。
// data-page-fit が外れた後も、画像の読み込みや遅れて終わる描画でページ割りが決め直されることがあるため（DD-VISUAL-106）、
// 画像の読み込みを待ち、0.5 秒あけて 2 回続けて同じページ割りになるまで待つ。最終的に食い違う不具合は、この待ちでも食い違ったまま残る
async function settledPageList(page) {
  await page.waitForFunction(() => Array.from(document.querySelectorAll('#visual-stage-container img')).every(img => img.complete), null, { timeout: 30000 });
  let prev = null;
  for (let i = 0; i < 20; i++) {
    await waitPageFit(page);
    const cur = await page.evaluate(pageList);
    if (cur === prev) return cur;
    prev = cur;
    await page.waitForTimeout(500);
  }
  return prev;
}

function buildTwoColBookletFixture() {
  const lines = [
    '---',
    'title: 冊子 2 段組み組版の検証',
    'description: A4縦・A4横 2段組み冊子での順次組版・均等バランス・広幅テーブル退避を確認する試験資料',
    'tags: ["Booklet", "2-Column", "DTP"]',
    '---',
    '',
    '# 冊子 2 段組み組版の検証',
    '',
    '## 1ページ収容の標準章',
    ''
  ];
  for (let i = 1; i <= 6; i++) {
    lines.push(`第 ${i} 段落です。冊子の 2 段組みレイアウトでは、1 ページに収まる章でも左右 2 段へバランスよく段落が割り振られ、新聞や技術雑誌のように引き締まった紙面になります。`, '');
  }
  lines.push('## 複数ページ連続の標準章', '');
  lines.push('### 番号付きリストの継続', '');
  for (let i = 1; i <= 36; i++) {
    lines.push(`${i}. 冊子の手順項目 ${i}: 左段から右段、さらに次ページの左段へと番号を維持したまま順次流し込まれます。`);
  }
  lines.push('', '### 小表の分割とヘッダー維持', '', '| 項番 | 分類 | 内容説明 |', '| --- | --- | --- |');
  for (let i = 1; i <= 28; i++) {
    lines.push(`| ${i} | 区分 ${(i % 4) + 1} | 冊子段内に収まる 3 列の表の行 ${i} です。 |`);
  }
  lines.push('', '### コードと長文数式の段幅収容', '', '```ts');
  for (let i = 1; i <= 50; i++) {
    lines.push(`export const line${i} = formatColumn(${i}, "booklet");`);
  }
  lines.push('```', '');
  lines.push('$$\\sum_{k=1}^{n} \\left( \\frac{a_k + b_k}{1 + c_k^2} + \\frac{d_k \\cdot e_k}{\\sqrt{1 + f_k^2 + g_k^2}} + \\frac{h_k}{1 + k^2} \\right) = \\int_{0}^{\\infty} e^{-x^2} \\cos(\\omega x)\\,dx$$', '');
  lines.push('## 広幅7列表を含む標準章', '');
  lines.push('段幅を超える多列の表を含む章は、文字潰れを防ぐため 1 段組みへ自動フォールバックします。', '');
  lines.push('| 列1 | 列2 | 列3 | 列4 | 列5 | 列6 | 列7 |', '| --- | --- | --- | --- | --- | --- | --- |');
  for (let i = 1; i <= 6; i++) {
    lines.push(`| 項目名${i} | 仕様区分${i} | 基準値${i}00px | 最小値${i}0px | 最大値${i}000px | 判定結果○ | 備考テキスト${i} |`);
  }
  lines.push('', '## 専用雛形の要点カード章', '');
  lines.push('- **要点 A**: 専用雛形はそのまま維持される');
  lines.push('- **要点 B**: 2 段組みグリッドで二重ラップしない');
  lines.push('- **要点 C**: カードグリッドの視認性を保つ');
  lines.push('- **要点 D**: スライド・冊子とも美しく表示する', '');
  return lines.join('\n');
}

async function testPageRatioPortrait(browser) {
  const visualMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'visual-sample.md'), 'utf8');

  // TC-VISUAL-059 A4縦 冊子（1段）の版面（スマホ 390×844 と PC 1440×900 で同一の 760px 基準幅・上詰め）
  const phone = await openStagePage(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, url: APP_URL + '?mode=visual&layout=a4-portrait-1col&style=japandi' });
  await openVisual(phone, visualMd);
  await phone.evaluate(() => document.querySelector('[data-view-mode="canvas"]')?.click());
  await waitFrames(phone, 3);
  await waitPageFit(phone);
  const pf = await phone.evaluate(inspectBooklet);
  const phonePageList = await phone.evaluate(pageList);
  await captureShot(phone, 'page-ratio-portrait-phone.png');
  if (CAPTURE_SHOTS) {
    const els = await phone.$$('#visual-stage-container .exhibition-wrap > :is(.exhibition-hero, .exhibition-slab):not(.vs-endcard)');
    for (let i = 0; i < Math.min(els.length, 8); i++) {
      await els[i].scrollIntoViewIfNeeded();
      await captureShot(els[i], `page-ratio-portrait-${String(i).padStart(2, '0')}.png`);
    }
  }
  const phoneErrors = phone.consoleErrors.filter(e => !/ERR_FILE_NOT_FOUND/.test(e));
  await phone.context().close();

  let page = await openStagePage(browser, { viewport: { width: 1440, height: 900 }, url: APP_URL + '?mode=visual&layout=a4-portrait-1col&style=japandi' });
  await openVisual(page, visualMd);
  await page.evaluate(() => document.querySelector('[data-view-mode="canvas"]')?.click());
  await waitFrames(page, 3);
  await waitPageFit(page);
  const pcPortraitList = await page.evaluate(pageList);
  const stdPages = pf.pages.filter(p => p.isStd);
  const pills = pf.pages.filter(p => p.pillOnBadgeRow !== null);
  const portraitOk = pf.layout === 'a4-portrait-1col' && pf.attr === '10:16' && pf.pages.length > 0
    && pf.pages.every(p => p.offsetWidth === 760 && Math.abs(p.ratio - 0.625) < 0.01 && p.over <= 1 && p.offCenter <= 3 && p.height <= pf.viewH)
    && stdPages.length > 0 && stdPages.every(p => p.centerPad === '')
    && phonePageList === pcPortraitList
    && (pills.length === 0 || pills.every(p => p.pillOnBadgeRow))
    && pf.pages.every(p => p.h2Height <= p.height * 0.2)
    && phoneErrors.length === 0;
  record('TC-VISUAL-059', portraitOk, JSON.stringify({
    layout: pf.layout, attr: pf.attr, pages: pf.pages.length, sameAsPc: phonePageList === pcPortraitList,
    bad: pf.pages.filter(p => p.offsetWidth !== 760 || Math.abs(p.ratio - 0.625) >= 0.01 || p.over > 1 || p.offCenter > 3 || p.height > pf.viewH),
    stdCentered: stdPages.filter(p => p.centerPad !== '').length,
    consoleErrors: phoneErrors
  }));

  // TC-VISUAL-060 5 種の誌面用途メニューと URL 同期（#btn-ratio-menu 廃止・旧 ratio 無視）
  page = await reopen(page, '?mode=visual');
  await openVisual(page, visualMd);
  await page.evaluate(() => document.querySelector('[data-view-mode="canvas"]')?.click());
  await waitFrames(page, 3);
  await waitPageFit(page);
  const defaultInfo = await page.evaluate(() => ({
    noRatioBtn: !document.getElementById('btn-ratio-menu') && !document.getElementById('ratio-menu'),
    layout: document.documentElement.dataset.visualLayout || null,
    attr: document.documentElement.dataset.pageRatio || null,
    search: location.search,
    iconShown: Boolean(document.querySelector('#active-layout-icon svg'))
  }));
  await page.click('#btn-layout-menu');
  const menu = await page.evaluate(() => Array.from(document.querySelectorAll('#layout-menu .tone-menu-item')).map(b => ({
    id: b.getAttribute('data-layout-id'),
    checked: b.getAttribute('aria-checked'),
    hasIcon: Boolean(b.querySelector('svg')),
    label: b.textContent.trim()
  })));
  await captureShot(page, 'page-ratio-menu.png');
  await page.click('#layout-menu [data-layout-id="a4-portrait-1col"]');
  await waitFrames(page, 3);
  await waitPageFit(page);
  const chosenP1 = await page.evaluate(() => ({
    layout: document.documentElement.dataset.visualLayout || null,
    attr: document.documentElement.dataset.pageRatio || null,
    search: location.search,
    checked: document.querySelector('#layout-menu [data-layout-id="a4-portrait-1col"]').getAttribute('aria-checked'),
    menuOpen: !document.getElementById('layout-menu').classList.contains('hidden')
  }));
  await selectLayout(page, 'a4-landscape-2col');
  const chosenL2 = await page.evaluate(inspectBooklet);
  const chosenL2Search = await page.evaluate(() => location.search);
  await selectLayout(page, 'scroll');
  const chosenScroll = await page.evaluate(() => ({
    layout: document.documentElement.dataset.visualLayout || null,
    attr: document.documentElement.dataset.pageRatio || null,
    search: location.search,
    scaleHidden: document.getElementById('btn-scale-menu').classList.contains('hidden')
  }));
  page = await reopen(page, '?mode=visual&layout=a4-portrait-2col');
  await openVisual(page, visualMd);
  const fromUrl = await page.evaluate(() => ({
    layout: document.documentElement.dataset.visualLayout || null,
    attr: document.documentElement.dataset.pageRatio || null,
    choice: state.visualLayout
  }));
  page = await reopen(page, '?mode=visual&ratio=10:16&layout=4:3');
  await openVisual(page, visualMd);
  const badUrlInitial = await page.evaluate(() => ({
    layout: document.documentElement.dataset.visualLayout || null,
    attr: document.documentElement.dataset.pageRatio || null,
    choice: state.visualLayout
  }));
  await page.evaluate(() => document.querySelector('[data-view-mode="canvas"]')?.click());
  const badUrlAfterSync = await page.evaluate(() => location.search);
  const expectedIds = 'scroll,a4-portrait-1col,a4-portrait-2col,a4-landscape-2col,slide';
  const chooseOk = defaultInfo.noRatioBtn && defaultInfo.layout === 'scroll' && defaultInfo.attr === null
    && !/[?&]layout=/.test(defaultInfo.search) && defaultInfo.iconShown
    && menu.length === 5 && menu.map(m => m.id).join(',') === expectedIds && menu.every(m => m.hasIcon) && menu[0].checked === 'true'
    && chosenP1.layout === 'a4-portrait-1col' && chosenP1.attr === '10:16' && /[?&]layout=a4-portrait-1col(&|$)/.test(chosenP1.search) && chosenP1.checked === 'true' && !chosenP1.menuOpen
    && chosenL2.layout === 'a4-landscape-2col' && chosenL2.attr === '16:10' && /[?&]layout=a4-landscape-2col(&|$)/.test(chosenL2Search)
    && chosenL2.pages.every(p => p.offsetWidth === 1152 && Math.abs(p.ratio - 1.6) < 0.016 && p.over <= 1)
    && chosenScroll.layout === 'scroll' && chosenScroll.attr === null && !/[?&]layout=/.test(chosenScroll.search) && chosenScroll.scaleHidden
    && fromUrl.layout === 'a4-portrait-2col' && fromUrl.attr === '10:16' && fromUrl.choice === 'a4-portrait-2col'
    && badUrlInitial.layout === 'scroll' && badUrlInitial.attr === null && badUrlInitial.choice === 'scroll' && !/[?&](ratio|layout)=/.test(badUrlAfterSync);
  record('TC-VISUAL-060', chooseOk, JSON.stringify({
    defaultInfo, menu: menu.map(m => m.id), chosenP1, chosenL2Bad: chosenL2.pages.filter(p => p.over > 1).length, chosenScroll, fromUrl, badUrlInitial, badUrlAfterSync
  }));

  // TC-VISUAL-061 冊子・縦スクロール閲覧中のステージ発表連動（発表中は常に slide 16:10 / 992px で投影し、終了時に元の用途へ復帰）
  page = await reopen(page, '?mode=visual&layout=a4-portrait-2col');
  await openVisual(page, visualMd);
  await page.evaluate(() => document.querySelector('[data-view-mode="canvas"]')?.click());
  await waitFrames(page, 3);
  await waitPageFit(page);
  const beforeShowBooklet = await page.evaluate(() => ({
    layout: document.documentElement.dataset.visualLayout || null,
    attr: document.documentElement.dataset.pageRatio || null,
    offsetWidth: document.querySelector('#visual-stage-container .exhibition-wrap > .exhibition-slab')?.offsetWidth || 0,
    twoColCount: document.querySelectorAll('#visual-stage-container .pf-two-col-grid').length
  }));
  await page.evaluate(() => window.LucivoStage.enterShow());
  await page.waitForFunction(() => document.documentElement.classList.contains('is-stage-show') && window.LucivoStage && window.LucivoStage.showState().scenes > 0, null, { timeout: 10000 }).catch(() => {});
  await waitFrames(page, 3);
  await page.keyboard.press('ArrowRight');
  await waitFrames(page, 3);
  const duringShow = await page.evaluate(() => {
    const st = window.LucivoStage.showState();
    const scene = document.querySelector('#visual-stage-container .exhibition-wrap > .is-scene');
    const r = scene.getBoundingClientRect();
    return {
      scenes: st.scenes,
      layout: document.documentElement.dataset.visualLayout || null,
      attr: document.documentElement.dataset.pageRatio || null,
      offsetWidth: scene.offsetWidth,
      ratio: r.width / r.height,
      twoColCount: document.querySelectorAll('#visual-stage-container .pf-two-col-grid').length,
      left: r.left,
      right: innerWidth - r.right,
      top: r.top,
      bottom: r.bottom,
      vh: innerHeight
    };
  });
  await captureShot(page, 'page-ratio-portrait-stage.png');
  await page.evaluate(() => window.LucivoStage.exitShow());
  await page.waitForFunction(() => !document.documentElement.classList.contains('is-stage-show'), null, { timeout: 5000 }).catch(() => {});
  await waitPageFit(page);
  const afterShowBooklet = await page.evaluate(() => ({
    layout: document.documentElement.dataset.visualLayout || null,
    attr: document.documentElement.dataset.pageRatio || null,
    stateLayout: state.visualLayout,
    offsetWidth: document.querySelector('#visual-stage-container .exhibition-wrap > .exhibition-slab')?.offsetWidth || 0,
    twoColCount: document.querySelectorAll('#visual-stage-container .pf-two-col-grid').length
  }));

  // scroll からのステージ発表と復帰も確認
  await selectLayout(page, 'scroll');
  await page.evaluate(() => window.LucivoStage.enterShow());
  await page.waitForFunction(() => document.documentElement.classList.contains('is-stage-show') && window.LucivoStage && window.LucivoStage.showState().scenes > 0, null, { timeout: 10000 }).catch(() => {});
  await waitFrames(page, 3);
  const duringShowFromScroll = await page.evaluate(() => ({
    layout: document.documentElement.dataset.visualLayout || null,
    attr: document.documentElement.dataset.pageRatio || null,
    offsetWidth: document.querySelector('#visual-stage-container .exhibition-wrap > .is-scene')?.offsetWidth || 0
  }));
  await page.evaluate(() => window.LucivoStage.exitShow());
  await page.waitForFunction(() => !document.documentElement.classList.contains('is-stage-show'), null, { timeout: 5000 }).catch(() => {});
  await waitPageFit(page);
  const afterShowScroll = await page.evaluate(() => ({
    layout: document.documentElement.dataset.visualLayout || null,
    attr: document.documentElement.dataset.pageRatio || null,
    isSingle: document.querySelector('#visual-stage-container .exhibition-wrap')?.classList.contains('is-single-page') ?? false
  }));

  const showOk = beforeShowBooklet.layout === 'a4-portrait-2col' && beforeShowBooklet.attr === '10:16' && beforeShowBooklet.offsetWidth === 760 && beforeShowBooklet.twoColCount > 0
    && duringShow.layout === 'slide' && duringShow.attr === '16:10' && duringShow.offsetWidth === 992 && duringShow.twoColCount === 0
    && Math.abs(duringShow.ratio - 1.6) < 0.016 && Math.abs(duringShow.left - duringShow.right) <= 2 && duringShow.top >= 0 && duringShow.bottom <= duringShow.vh
    && afterShowBooklet.layout === 'a4-portrait-2col' && afterShowBooklet.attr === '10:16' && afterShowBooklet.stateLayout === 'a4-portrait-2col' && afterShowBooklet.offsetWidth === 760 && afterShowBooklet.twoColCount === beforeShowBooklet.twoColCount
    && duringShowFromScroll.layout === 'slide' && duringShowFromScroll.attr === '16:10' && duringShowFromScroll.offsetWidth === 992
    && afterShowScroll.layout === 'scroll' && afterShowScroll.attr === null && afterShowScroll.isSingle;
  record('TC-VISUAL-061', showOk, JSON.stringify({ beforeShowBooklet, duringShow, afterShowBooklet, duringShowFromScroll, afterShowScroll }));

  // TC-VISUAL-062 A4縦 冊子の印刷: A4 縦（595 × 842pt）に画面のページと 1 対 1 で刷る
  await selectLayout(page, 'a4-portrait-1col');
  const printPages = await page.evaluate(countPages);
  await page.emulateMedia({ media: 'print' });
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const printAttr = await page.evaluate(() => document.documentElement.dataset.pageRatio || null);
  await page.emulateMedia({ media: 'screen' });
  const raw = pdf.toString('latin1');
  const pdfPages = (raw.match(/\/Type\s*\/Page[^s]/g) || []).length;
  const boxes = [...new Set((raw.match(/\/MediaBox\s*\[[^\]]+\]/g) || []).map(b => b.replace(/\s+/g, ' ')))];
  const portraitBox = boxes.length > 0 && boxes.every(b => { const n = b.match(/[\d.]+/g).map(Number); return Math.round(n[2]) === 595 && Math.round(n[3]) === 842; });
  record('TC-VISUAL-062', pdfPages === printPages && portraitBox && printAttr === '10:16', JSON.stringify({ pdfPages, printPages, boxes, printAttr }));

  // TC-VISUAL-063 誌面用途を切り替えても初めから開いたときと同じページ割りになり、2段組み冊子を経由して scroll に戻しても本文の並びが完全一致する
  const extraMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'notation_sample_extra1.md'), 'utf8');
  page = await reopen(page, '?mode=visual&layout=a4-portrait-1col');
  await openVisual(page, extraMd);
  const fresh = await settledPageList(page);
  page = await reopen(page, '?mode=visual');
  await openVisual(page, extraMd);
  await selectLayout(page, 'a4-portrait-1col');
  const switched = await settledPageList(page);
  const continuations = await page.evaluate(() => document.querySelectorAll('#visual-stage-container .exhibition-wrap > .is-continuation').length);
  await selectLayout(page, 'a4-portrait-2col');
  const twoColGridOnBooklet = await page.evaluate(() => document.querySelectorAll('#visual-stage-container .pf-two-col-grid').length);
  await selectLayout(page, 'scroll');
  const twoColGridAfterRestore = await page.evaluate(() => document.querySelectorAll('#visual-stage-container .pf-two-col-grid').length);
  const restored = await page.evaluate(blockOrder);
  await setDocument(page, extraMd);
  await waitFrames(page, 2);
  const original = await page.evaluate(blockOrder);
  const misordered = original.map((x, i) => (x === restored[i] ? null : i)).filter(i => i !== null);
  const switchOk = fresh === switched && continuations > 0 && twoColGridOnBooklet > 0 && twoColGridAfterRestore === 0 && original.length > 0 && misordered.length === 0;
  record('TC-VISUAL-063', switchOk, JSON.stringify({ samePages: fresh === switched, pages: fresh.split(',').length, switchedPages: switched.split(',').length, ...(fresh === switched ? {} : { fresh, switched }), continuations, twoColGridOnBooklet, twoColGridAfterRestore, misordered }));

  // TC-VISUAL-074 冊子 2 段組み（a4-portrait-2col / a4-landscape-2col）の順次組版・均等バランス・広幅表退避・印刷（DD-VISUAL-116）
  const bookletMd = buildTwoColBookletFixture();
  const verifyTwoColBooklet = async (layoutId, shotPrefix, expectLandscapePdf) => {
    page = await reopen(page, `?mode=visual&layout=${layoutId}`);
    await openVisual(page, bookletMd);
    await page.evaluate(() => document.querySelector('[data-view-mode="canvas"]')?.click());
    await waitFrames(page, 3);
    await waitPageFit(page);

    if (CAPTURE_SHOTS) {
      const slabs = await page.$$('#visual-stage-container .exhibition-wrap > :is(.exhibition-hero, .exhibition-slab):not(.vs-endcard)');
      for (let i = 0; i < slabs.length; i++) {
        await slabs[i].scrollIntoViewIfNeeded();
        await captureShot(slabs[i], `${shotPrefix}-${String(i).padStart(2, '0')}.png`);
      }
    }

    const metrics = await page.evaluate(() => {
      const wrap = document.querySelector('#visual-stage-container .exhibition-wrap');
      const allPages = Array.from(wrap.querySelectorAll(':scope > :is(.exhibition-hero, .exhibition-slab):not(.vs-endcard)'));
      const overCount = allPages.filter(p => {
        const r = p.getBoundingClientRect();
        const k = r.width / p.offsetWidth;
        const kids = Array.from(p.children).filter(c => c.tagName !== 'H2' && !c.matches('.front-matter, .slab-actions, .page-continued, .vs-cover-texture, .vs-watermark-num'));
        const last = kids[kids.length - 1];
        const pad = parseFloat(getComputedStyle(p).paddingBottom) || 0;
        return last && ((last.getBoundingClientRect().bottom - r.bottom) / k + pad) > 1.5;
      }).length;

      // 冊子で前の章のページへ追い込んだ章（.is-pf-tucked、DD-VISUAL-117）も、その章のページとして数える
      const groupOf = title => Array.from(wrap.querySelectorAll(':scope > .exhibition-slab, :scope > .exhibition-slab > .exhibition-slab.is-pf-tucked')).filter(
        s => (s.querySelector(':scope > h2 > span:last-of-type')?.textContent || '').trim() === title
      );
      // 章のページの中の要素のうち、追い込んだ別の章の中のものを除く
      const own = (s, sel) => Array.from(s.querySelectorAll(sel)).filter(el => el.closest('.exhibition-slab') === s);

      // 1. 1ページ収容の標準章: 左右2段とも非空でバランスしている
      const singleGrp = groupOf('1ページ収容の標準章');
      const singleGrid = singleGrp[0]?.querySelector(':scope > .pf-two-col-grid');
      const singleCols = singleGrid ? Array.from(singleGrid.querySelectorAll(':scope > .pf-col')) : [];
      const colHeights = singleCols.map(c => c.offsetHeight);
      const balanced = singleGrp.length === 1 && singleCols.length === 2
        && singleCols.every(c => c.children.length >= 2)
        && Math.min(...colHeights) >= Math.max(...colHeights) * 0.35;

      // 2. 複数ページ連続の標準章: 2ページ以上に分かれ、<ol start>、<table> thead、コード全文コピー、長文数式段幅収容
      const multiGrp = groupOf('複数ページ連続の標準章');
      const multiAllTwoCol = multiGrp.length >= 2 && multiGrp.every(s => s.querySelectorAll(':scope > .pf-two-col-grid > .pf-col').length === 2);
      const ols = multiGrp.flatMap(s => own(s, 'ol'));
      const olStarts = ols.map(ol => Number(ol.getAttribute('start') || 1));
      const olCounts = ols.map(ol => ol.querySelectorAll(':scope > li:not(.is-pf-split-item)').length);
      const expectedOlStarts = [];
      let acc = 1;
      olCounts.forEach((n, idx) => { expectedOlStarts.push(idx === 0 ? 1 : acc); acc += n; });
      const olOk = olCounts.reduce((a, b) => a + b, 0) === 36 && JSON.stringify(olStarts) === JSON.stringify(expectedOlStarts);

      const tables = multiGrp.flatMap(s => own(s, 'table'));
      const tableOk = tables.length >= 1 && tables.every(t => t.querySelectorAll('thead').length === 1)
        && tables.reduce((n, t) => n + t.querySelectorAll('tbody > tr').length, 0) === 28;

      const math = multiGrp.map(s => own(s, '.lucivo-math[data-display="true"]')[0]).find(Boolean);
      const katex = math?.querySelector('.katex');
      const mathFits = Boolean(math && katex && katex.scrollWidth <= math.clientWidth + 1);

      let copied = '';
      const pres = multiGrp.flatMap(s => own(s, 'pre'));
      const lastPre = pres[pres.length - 1];
      const origWrite = navigator.clipboard && navigator.clipboard.writeText;
      if (navigator.clipboard) navigator.clipboard.writeText = t => { copied = t; return Promise.resolve(); };
      lastPre?.querySelector('.vs-code-copy-btn')?.click();
      if (navigator.clipboard && origWrite) navigator.clipboard.writeText = origWrite;
      const codeLines = copied ? copied.split('\n').filter(Boolean).length : pres.map(p => p.querySelector('code')?.textContent || '').join('\n').split('\n').filter(Boolean).length;

      // 3. 広幅7列表を含む標準章 & 専用雛形章: 2段組みにせず 1 段を維持
      const wideGrp = groupOf('広幅7列表を含む標準章');
      const wideFallbackOk = wideGrp.length >= 1 && wideGrp.every(s => !s.querySelector('.pf-two-col-grid'));
      const tplGrp = groupOf('専用雛形の要点カード章');
      const tplKeptOk = tplGrp.length === 1 && !tplGrp[0].querySelector('.pf-two-col-grid') && Boolean(tplGrp[0].querySelector('.vs-points'));

      return {
        pageCount: allPages.length,
        overCount,
        balanced,
        colHeights,
        multiPages: multiGrp.length,
        multiAllTwoCol,
        olOk,
        tableOk,
        mathFits,
        codeLines,
        wideFallbackOk,
        tplKeptOk
      };
    });

    await page.emulateMedia({ media: 'print' });
    const pdfBuf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    await page.emulateMedia({ media: 'screen' });
    const pdfRaw = pdfBuf.toString('latin1');
    const pdfPageCount = (pdfRaw.match(/\/Type\s*\/Page[^s]/g) || []).length;
    const mediaBoxes = [...new Set((pdfRaw.match(/\/MediaBox\s*\[[^\]]+\]/g) || []).map(b => b.replace(/\s+/g, ' ')))];
    const pdfSizeOk = mediaBoxes.length > 0 && mediaBoxes.every(b => {
      const n = b.match(/[\d.]+/g).map(Number);
      return expectLandscapePdf
        ? (Math.round(n[2]) === 842 && Math.round(n[3]) === 595)
        : (Math.round(n[2]) === 595 && Math.round(n[3]) === 842);
    });

    const ok = metrics.overCount === 0 && metrics.balanced && metrics.multiAllTwoCol
      && metrics.olOk && metrics.tableOk && metrics.mathFits && metrics.codeLines === 50
      && metrics.wideFallbackOk && metrics.tplKeptOk
      && pdfPageCount === metrics.pageCount && pdfSizeOk;
    return { layoutId, ok, ...metrics, pdfPageCount, mediaBoxes };
  };

  const p2Res = await verifyTwoColBooklet('a4-portrait-2col', 'booklet-portrait-2col', false);
  const l2Res = await verifyTwoColBooklet('a4-landscape-2col', 'booklet-landscape-2col', true);
  const tc074Errors = page.consoleErrors.filter(e => !/ERR_FILE_NOT_FOUND/.test(e));
  record('TC-VISUAL-074', p2Res.ok && l2Res.ok && tc074Errors.length === 0, JSON.stringify({ p2Res, l2Res, consoleErrors: tc074Errors }));

  await page.context().close();
}

module.exports = { testPageRatioPortrait };
