// 使い方: リポジトリ直下で `npm run build` 後に
//   node <このファイル> <outdir> [style] [appearance] [width]
// REPO は環境変数 LUCIVO_REPO（未指定時はカレントディレクトリ）。
// Chromium は環境変数 CHROMIUM_PATH があればそれを使う（未指定時は Playwright 既定）。
const path = require('path');
const fs = require('fs');
const REPO = path.resolve(process.env.LUCIVO_REPO || process.cwd());
const { chromium } = require(path.join(REPO, 'node_modules', 'playwright'));
const APP_URL = 'file://' + path.join(REPO, 'public', 'ja', 'index.html');
const SAMPLE = path.join(REPO, 'public', 'samples', 'visual-sample.md');
const OUT = process.argv[2];
const STYLE = process.argv[3] || 'bento';
const APPEAR = process.argv[4] || 'light';
const W = +(process.argv[5] || 1440);
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const page = await browser.newPage({ viewport: { width: W, height: 1200 }, deviceScaleFactor: 1 });
  await page.goto(APP_URL);
  await page.addStyleTag({ content: '#telemetry-pill, .slab-actions { visibility: hidden !important; }' });
  await page.waitForFunction(() => typeof renderApp === 'function');
  const md = fs.readFileSync(SAMPLE, 'utf8');
  await page.evaluate(t => { document.getElementById('markdown-editor').value = t; lastLoadedMarkdown = t; renderApp(); }, md);
  await page.click('[data-view-mode="canvas"]').catch(() => {});
  if (APPEAR === 'dark' && (await page.evaluate(() => state.appearance)) !== 'dark') await page.click('#btn-theme-toggle');
  await page.click('#btn-visual-mode');
  const pill = page.locator(`.info-style-btn[data-info-style="${STYLE}"]`);
  if (await pill.isVisible()) await pill.click();
  else { await page.click('#btn-mobile-style'); await page.click(`#mobile-style-menu [data-mobile-style="${STYLE}"]`); }
  await page.waitForTimeout(800);
  if ((await page.evaluate(() => state.appearance)) !== APPEAR) await page.click('#btn-theme-toggle');
  await page.waitForTimeout(2500);
  await page.mouse.move(5, 5);
  const cover = page.locator('#visual-stage-container .vs-cover').first();
  await cover.screenshot({ path: path.join(OUT, `00-cover.png`) });
  const slabs = page.locator('#visual-stage-container .exhibition-wrap > .exhibition-slab');
  const n = await slabs.count();
  for (let i = 0; i < n; i++) {
    const s = slabs.nth(i);
    await s.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await s.screenshot({ path: path.join(OUT, `${String(i + 1).padStart(2, '0')}.png`) });
  }
  console.log('slabs', n);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
