// 公開 URL の文書を切り替えたときの、ブラウザの「戻る」「進む」（FR-FILEIO-013, DD-FILEIO-070、#505）
// TC-FILEIO-057
const { APP_URL, record } = require('../helpers.cjs');

const BASE = 'https://example.com/docs/';
const DOCS = {
  'a.md': '# Doc A\n\n[to B](b.md)\n',
  'b.md': '# Doc B\n\n[to C](c.md)\n',
  'c.md': '# Doc C\n\nlast\n'
};

async function openMockedPage(browser) {
  const context = await browser.newContext({ viewport: { width: 1300, height: 900 }, locale: 'ja-JP' });
  const page = await context.newPage();
  page.consoleErrors = [];
  page.on('console', m => { if (m.type() === 'error') page.consoleErrors.push(m.text().slice(0, 200)); });
  page.on('pageerror', e => page.consoleErrors.push('pageerror: ' + e.message));
  await page.route('https://example.com/**', route => {
    const name = route.request().url().slice(BASE.length);
    if (DOCS[name]) {
      return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/markdown; charset=utf-8' }, body: DOCS[name] });
    }
    return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'Not Found' });
  });
  return page;
}

const h1 = page => page.evaluate(() => (document.querySelector('#standard-doc-container h1')?.textContent || '').trim());
const urlParam = page => page.evaluate(() => new URL(location.href).searchParams.get('url'));
const historyLength = page => page.evaluate(() => history.length);
const waitH1 = (page, text) => page.waitForFunction(t => (document.querySelector('#standard-doc-container h1')?.textContent || '').trim() === t, text, { timeout: 15000 });

async function testUrlHistory(browser) {
  const page = await openMockedPage(browser);
  await page.goto(`${APP_URL}?mode=fast&url=${encodeURIComponent(BASE + 'a.md')}`);
  await waitH1(page, 'Doc A');
  const startLen = await historyLength(page);
  const startUrl = await urlParam(page);

  // 文書内のリンクで b.md、続けて c.md を開く: 履歴が 1 つずつ増える
  await page.click('#standard-doc-container a[href="b.md"]');
  await waitH1(page, 'Doc B');
  const afterB = { len: await historyLength(page), url: await urlParam(page) };
  await page.click('#standard-doc-container a[href="c.md"]');
  await waitH1(page, 'Doc C');
  const afterC = { len: await historyLength(page), url: await urlParam(page) };

  // 「戻る」を 2 回: c → b → a
  await page.goBack();
  await waitH1(page, 'Doc B');
  const back1 = { h1: await h1(page), url: await urlParam(page) };
  await page.goBack();
  await waitH1(page, 'Doc A');
  const back2 = { h1: await h1(page), url: await urlParam(page), len: await historyLength(page) };
  // 「進む」を 2 回: b → c
  await page.goForward();
  await waitH1(page, 'Doc B');
  const fwd1 = { h1: await h1(page), url: await urlParam(page) };
  await page.goForward();
  await waitH1(page, 'Doc C');
  const fwd2 = { h1: await h1(page), url: await urlParam(page) };

  const linkOk = startUrl === BASE + 'a.md'
    && afterB.len === startLen + 1 && afterB.url === BASE + 'b.md'
    && afterC.len === startLen + 2 && afterC.url === BASE + 'c.md'
    && back1.h1 === 'Doc B' && back1.url === BASE + 'b.md'
    && back2.h1 === 'Doc A' && back2.url === BASE + 'a.md' && back2.len === startLen + 2
    && fwd1.h1 === 'Doc B' && fwd1.url === BASE + 'b.md'
    && fwd2.h1 === 'Doc C' && fwd2.url === BASE + 'c.md';
  await page.context().close();

  // 起動画面から URL のフォームで開いて「戻る」: 起動画面に戻る
  const guide = await openMockedPage(browser);
  await guide.goto(`${APP_URL}?mode=fast`);
  await guide.waitForSelector('[data-empty-url-form]');
  const guideLen = await historyLength(guide);
  await guide.fill('[data-empty-url-input]', BASE + 'a.md');
  await guide.click('[data-empty-url-form] button[type="submit"]');
  await waitH1(guide, 'Doc A');
  const opened = { len: await historyLength(guide), url: await urlParam(guide) };
  await guide.goBack();
  await guide.waitForSelector('[data-empty-url-form]', { timeout: 15000 });
  const backToGuide = { url: await urlParam(guide), guide: (await guide.locator('[data-empty-url-form]').count()) > 0 };
  await guide.goForward();
  await waitH1(guide, 'Doc A');
  const forwardAgain = { h1: await h1(guide), url: await urlParam(guide) };
  const guideOk = opened.len === guideLen + 1 && opened.url === BASE + 'a.md'
    && backToGuide.url === null && backToGuide.guide
    && forwardAgain.h1 === 'Doc A' && forwardAgain.url === BASE + 'a.md';
  const errors = [...page.consoleErrors, ...guide.consoleErrors];
  await guide.context().close();

  record('TC-FILEIO-057', linkOk && guideOk && errors.length === 0,
    JSON.stringify({ startLen, startUrl, afterB, afterC, back1, back2, fwd1, fwd2, guideLen, opened, backToGuide, forwardAgain, errors }));
}

module.exports = { testUrlHistory };
