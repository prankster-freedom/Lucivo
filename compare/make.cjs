// 改善前／改善後のゲラを左右に並べた比較画像を作る（work/dtp_review/compare/ に出力）
const path = require('path');
const { chromium } = require('playwright');
const G = path.resolve(__dirname, '../galley');
const pairs = [
  ['1-表紙', 'bento-before/00-cover.png', 'bento-r4/00-cover.png'],
  ['2-KPIカード4個', 'bento-before/05.png', 'bento-r4/05.png'],
  ['3-要点カード3個', 'bento-before/04.png', 'bento-r4/04.png'],
  ['4-解説と図版', 'bento-before/10.png', 'bento-r4/10.png'],
  ['5-用語集', 'bento-before/22.png', 'bento-r4/23.png'],
  ['6-ステートメント', 'bento-before/09.png', 'bento-r4/09.png']
];
(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const page = await browser.newPage({ viewport: { width: 2000, height: 760 }, deviceScaleFactor: 1 });
  const fs = require('fs');
  const uri = f => 'data:image/png;base64,' + fs.readFileSync(path.join(G, f)).toString('base64');
  for (const [name, a, b] of pairs) {
    const html = `<body style="margin:0;background:#222;font:bold 22px sans-serif;color:#fff;display:flex;gap:16px;padding:16px">
      <div style="flex:1"><div style="margin-bottom:8px">改善前</div><img src="${uri(a)}" style="width:100%"></div>
      <div style="flex:1"><div style="margin-bottom:8px;color:#7CF">改善後</div><img src="${uri(b)}" style="width:100%"></div></body>`;
    await page.setContent(html);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(__dirname, `${name}.png`), fullPage: true });
  }
  await browser.close();
})();
