// PDF のフッター右端のロゴのリンク（FR-VISUAL-016, DD-VISUAL-114、#504）
// TC-VISUAL-072
const fs = require('fs');
const path = require('path');
const { openStagePage, setDocument, waitRendered, record, APP_DIR } = require('../helpers.cjs');

const BRAND_URL = 'https://prankster-freedom.github.io/Lucivo/';
const countPdfPages = raw => (raw.match(/\/Type\s*\/Page[^s]/g) || []).length;
const countBrandLinks = raw => (raw.match(/\/URI\s*\(https:\/\/prankster-freedom\.github\.io\/Lucivo\/\)/g) || []).length;

async function testPrintBrandLink(browser) {
  const page = await openStagePage(browser, { viewport: { width: 1600, height: 900 }, mode: 'fast' });
  const md = fs.readFileSync(path.join(APP_DIR, 'samples', 'print-sample.md'), 'utf8');
  await setDocument(page, md);
  // 高速モードの PDF: ロゴのリンクは入らない
  await page.emulateMedia({ media: 'print' });
  const fastPdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
  await page.emulateMedia({ media: 'screen' });

  await page.click('#btn-visual-mode');
  await waitRendered(page);
  await page.evaluate(() => document.querySelector('#layout-menu [data-layout-id="slide"]')?.click());
  await page.waitForTimeout(800);
  await page.waitForFunction(() => !document.documentElement.dataset.pageFit, null, { timeout: 30000 });
  const screen = await page.evaluate(() => {
    const el = document.getElementById('print-brand-link');
    return { exists: Boolean(el), display: el ? getComputedStyle(el).display : null, href: el ? el.getAttribute('href') : null };
  });
  await page.emulateMedia({ media: 'print' });
  const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
  await page.emulateMedia({ media: 'screen' });
  const pages = countPdfPages(pdf);
  const links = countBrandLinks(pdf);
  record('TC-VISUAL-072',
    screen.exists && screen.display === 'none' && screen.href === BRAND_URL
      && pages > 1 && links === pages
      && countBrandLinks(fastPdf) === 0
      && page.consoleErrors.length === 0,
    JSON.stringify({ screen, pages, links, fastLinks: countBrandLinks(fastPdf), errors: page.consoleErrors }));
  await page.close();
}

module.exports = { testPrintBrandLink };
