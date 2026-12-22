const path = require('path');
const fs = require('fs');
const {
  ROOT_DIR,
  APP_DIR,
  APP_URL,
  SAMPLE,
  OUT_DIR,
  SHOT_DIR,
  VISUAL_STYLES,
  MODES,
  SHOWCASE_SCENES,
  sceneCount,
  record,
  openApp,
  waitRendered,
  formattedForLoad,
  loadSample,
  selectVisualStyle,
  setMode,
  selectScale,
  openStagePage,
  setDocument,
  scrollToSlab,
  seekLight,
  ENCODING_FIXTURE,
  FORMAT_FIXTURE,
  MD_MODES,
  startWebServer,
  openWebPageWithSample
} = require('../helpers.cjs');


function inspectPdf(buffer) {
  const text = buffer.toString('latin1');
  const box = /\/MediaBox\s*\[\s*[\d.]+\s+[\d.]+\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(text);
  return {
    pages: (text.match(/\/Type\s*\/Page\b(?!s)/g) || []).length,
    landscape: box ? parseFloat(box[1]) > parseFloat(box[2]) : null
  };
}

// TC-MARKDOWN-021 コールアウト、TC-VISUAL-035 定義リスト型、TC-VISUAL-064 印刷・PDF の配布資料（FR-MARKDOWN-005、FR-VISUAL-011、FR-VISUAL-016）
async function testCalloutsGlossaryPrint(browser) {
  const page = await openStagePage(browser, { mode: 'fast' });
  const extraMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'notation_sample_extra1.md'), 'utf8');
  // 同梱サンプルとして開いた扱いにする（11 章の画像を samples フォルダから読む。DD-FILEIO-053）
  await page.evaluate(() => { currentSampleFile = 'notation_sample_extra1.md'; });
  await setDocument(page, extraMd);

  // TC-MARKDOWN-021 5 種類のコールアウト（高速モード・Visualモード × Light・Dark）。種類外・同じ行に文字が続く引用は通常の引用のまま
  const inspectAlerts = () => {
    const root = document.querySelector(state.isVisualMode ? '#visual-stage-container' : '#standard-doc-container');
    const alerts = Array.from(root.querySelectorAll('.md-alert'));
    const cs = el => getComputedStyle(el);
    return {
      types: alerts.map(a => a.className.replace('md-alert md-alert-', '')),
      labels: alerts.map(a => a.querySelector('.md-alert-title').textContent),
      shownLabels: alerts.map(a => cs(a.querySelector('.md-alert-title')).textTransform),
      markerLeft: alerts.some(a => /\[!/.test(a.textContent)),
      icons: alerts.every(a => { const i = a.querySelector('.md-alert-icon'); return i && cs(i).maskImage.includes('alert-') && cs(i).width === cs(i).height; }),
      borderColors: [...new Set(alerts.map(a => cs(a).borderLeftColor))].length,
      roles: alerts.every(a => a.getAttribute('role') === 'note'),
      importantList: alerts[2] ? alerts[2].querySelectorAll('li').length : 0,
      plainQuotes: Array.from(root.querySelectorAll('blockquote')).filter(b => /^\[!(NOTE|HINT)\]/.test(b.textContent.trim())).length
    };
  };
  const alertModes = [];
  for (const mode of [{ style: 'std', appearance: 'light' }, { style: 'std', appearance: 'dark' }, { style: 'cards', appearance: 'light' }, { style: 'editorial', appearance: 'dark' }]) {
    await setMode(page, mode);
    alertModes.push({ mode: `${mode.style}-${mode.appearance}`, ...(await page.evaluate(inspectAlerts)) });
  }
  await page.evaluate(() => Array.from(document.querySelectorAll('#visual-stage-container .md-alert')).pop().closest('.exhibition-slab').scrollIntoView());
  await page.waitForTimeout(300);
  await page.locator('#visual-stage-container .md-alert').first().locator('xpath=ancestor::section[1]').screenshot({ path: path.join(SHOT_DIR, 'md-alerts-editorial-dark.png') });
  // コールアウトだけの章は、ステートメント型にしない
  await setMode(page, { style: 'cards', appearance: 'light' });
  await setDocument(page, '# 題名\n\n## 注意\n\n> [!WARNING]\n> 電源を切ってから作業します。\n');
  const onlyAlertTpl = await page.evaluate(() => document.querySelector('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no="01"]').className);
  const expectedTypes = ['note', 'tip', 'important', 'warning', 'caution'];
  const alertOk = alertModes.every(m => JSON.stringify(m.types) === JSON.stringify(expectedTypes)
    && JSON.stringify(m.labels) === JSON.stringify(['Note', 'Tip', 'Important', 'Warning', 'Caution'])
    && m.shownLabels.every(t => t === 'uppercase') && !m.markerLeft && m.icons && m.borderColors === 5 && m.roles
    && m.importantList === 2 && m.plainQuotes === 2)
    && /vs-tpl-standard/.test(onlyAlertTpl) && page.consoleErrors.length === 0;
  record('TC-MARKDOWN-021', alertOk, JSON.stringify({ alertModes, onlyAlertTpl, consoleErrors: page.consoleErrors }));

  // TC-VISUAL-035 定義リスト型: ダッシュ区切りだけを用語集にし、7 項目以上は広い版面で 2 段にする
  const glossaryMd = [
    '# 用語', '', '## 3 項目', '', '- **Slab** — 1 章を載せる面', '- **Scene** – 発表で 1 度に映す単位', '- **Signal `Light`** ― 図の構造に沿って伝わる光', '',
    '## コロン区切り', '', '- **Slab**: 1 章を載せる面', '- **Scene**: 発表で 1 度に映す単位', '',
    '## 8 項目', '', '用語の一覧です。', '', ...Array.from({ length: 8 }, (_, i) => `- **Term ${i + 1}** — 説明 ${i + 1}`), '',
    '## 入れ子', '', '- **Slab** — 面', '  - 入れ子の項目', '- **Scene** — 単位', ''
  ].join('\n');
  await setDocument(page, glossaryMd);
  const inspectGlossary = () => {
    const slabs = Array.from(document.querySelectorAll('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no]'));
    const tpl = s => Array.from(s.classList).find(c => c.startsWith('vs-tpl-')).slice(7);
    const dl = slabs[0].querySelector('dl.vs-glossary');
    const dl8 = slabs[2].querySelector('dl.vs-glossary');
    const cs = el => getComputedStyle(el);
    return {
      tpls: slabs.map(tpl),
      terms: dl ? Array.from(dl.querySelectorAll('dt')).map(d => d.textContent) : [],
      defs: dl ? Array.from(dl.querySelectorAll('dd')).map(d => d.textContent) : [],
      termCode: dl ? !!dl.querySelector('dt code') : false,
      termFont: dl ? cs(dl.querySelector('dt')).fontFamily : '',
      twoUp: dl8 ? dl8.classList.contains('is-two-up') : false,
      intro: slabs[2].querySelector(':scope > p') ? true : false,
      cols8: dl8 ? cs(dl8).gridTemplateColumns.split(' ').length : 0,
      rowCols: dl ? cs(dl.querySelector('.vs-gloss-row')).gridTemplateColumns.split(' ').length : 0
    };
  };
  await page.evaluate(() => document.querySelector('[data-layout-id="scroll"]').click());
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await page.waitForTimeout(300);
  const glossaryWide = await page.evaluate(inspectGlossary);
  await page.locator('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no="03"]').screenshot({ path: path.join(SHOT_DIR, 'vtpl-glossary-two-up.png') });
  await page.click('.view-mode-btn[data-view-mode="split"]');
  // Split 表示（版面 52rem 未満）は 1 段、スマートフォンの幅（版面 36rem 未満）は用語の下に説明を置く 1 列
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.waitForTimeout(300);
  const glossaryNarrow = await page.evaluate(inspectGlossary);
  await page.setViewportSize({ width: 560, height: 900 });
  await page.waitForTimeout(300);
  const glossaryPhone = await page.evaluate(inspectGlossary);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.evaluate(() => document.querySelector('[data-layout-id="slide"]').click());
  await page.waitForTimeout(400);
  await page.waitForFunction(() => !document.documentElement.dataset.pageFit, null, { timeout: 30000 });
  const glossaryOk = JSON.stringify(glossaryWide.tpls) === JSON.stringify(['glossary', 'points', 'glossary', 'standard'])
    && JSON.stringify(glossaryWide.terms) === JSON.stringify(['Slab', 'Scene', 'Signal Light'])
    && JSON.stringify(glossaryWide.defs) === JSON.stringify(['1 章を載せる面', '発表で 1 度に映す単位', '図の構造に沿って伝わる光'])
    && glossaryWide.termCode && /JetBrains Mono/.test(glossaryWide.termFont) && glossaryWide.intro
    && glossaryWide.twoUp && glossaryWide.cols8 === 2 && glossaryWide.rowCols === 2
    && glossaryNarrow.cols8 === 1 && glossaryNarrow.rowCols === 2
    && glossaryPhone.cols8 === 1 && glossaryPhone.rowCols === 1;
  record('TC-VISUAL-035', glossaryOk, JSON.stringify({ glossaryWide, glossaryNarrow, glossaryPhone }));

  // TC-VISUAL-064 印刷: 刷らないものを隠し、Visualモードは表紙と章を A4 横に 1 ページずつ、高速モードは A4 縦で刷る
  const printMd = '---\ntitle: 印刷の確認\n---\n# 印刷の確認\n\n## 第 1 章\n\n短い導入の文です。\n\n## 第 2 章\n\n- **A**: 一つ目\n- **B**: 二つ目\n\n## 第 3 章\n\n```js\nconst a = 1;\n```\n\n## 第 4 章\n\n1. 手順 1\n2. 手順 2\n3. 手順 3\n';
  await setDocument(page, printMd);
  // スポットライトを当てた状態から刷る。印刷の直前（beforeprint）に減光を外す
  await page.click('.vs-tpl-points li');
  await page.emulateMedia({ media: 'print' });
  const printed = await page.evaluate(() => {
    window.dispatchEvent(new Event('beforeprint'));
    const cs = sel => { const el = document.querySelector(sel); return el ? getComputedStyle(el) : null; };
    // 祖先で隠したものも含めて、描画される箱があるか
    const shown = sel => { const el = document.querySelector(sel); return !!el && el.getClientRects().length > 0; };
    const wrapChildren = Array.from(document.querySelectorAll('.exhibition-wrap > *'));
    const stepsEl = document.querySelector('.exhibition-slab .vs-steps');
    const stepLiEl = document.querySelector('.exhibition-slab .vs-steps > li');
    return {
      hidden: ['header', '#pane-editor', '#telemetry-pill', '.slab-actions', '.vs-code-copy-btn'].filter(shown),
      preview: shown('#visual-stage-container'),
      pageNames: [...new Set(wrapChildren.map(el => getComputedStyle(el).page))],
      breaks: wrapChildren.map(el => getComputedStyle(el).breakBefore),
      scrollOverflow: cs('#preview-scroll').overflowY,
      animation: cs('.exhibition-slab').animationName,
      dimmed: document.querySelectorAll('.has-spotlight, .is-spotlight').length,
      stepsGlowDisplay: stepsEl ? getComputedStyle(stepsEl, '::after').display : null,
      stepItemGlowDisplay: stepLiEl ? getComputedStyle(stepLiEl, '::after').display : null
    };
  });
  // media を null に戻す。'screen' を指定したままだと page.pdf() も画面の CSS で出力される
  await page.emulateMedia({ media: null });
  const visualPdf = inspectPdf(await page.pdf({ preferCSSPageSize: true }));
  await setMode(page, { style: 'std', appearance: 'light' });
  const fastPdf = inspectPdf(await page.pdf({ preferCSSPageSize: true }));
  // 保存メニューの「印刷 / PDF として保存…」でブラウザの印刷を開く
  await page.evaluate(() => { window.__printCalls = 0; window.print = () => { window.__printCalls++; }; });
  await page.click('#btn-save-menu');
  await page.click('#menu-print');
  const printCalls = await page.evaluate(() => ({ calls: window.__printCalls, menuClosed: document.getElementById('save-menu').classList.contains('hidden') }));
  const printOk = printed.hidden.length === 0 && printed.preview && JSON.stringify(printed.pageNames) === '["lucivo-visual"]'
    && JSON.stringify(printed.breaks) === JSON.stringify(['auto', 'page', 'page', 'page', 'page']) && printed.scrollOverflow === 'visible'
    && printed.animation === 'none' && printed.dimmed === 0
    && printed.stepsGlowDisplay === 'none' && printed.stepItemGlowDisplay === 'none'
    && visualPdf.pages === 5 && visualPdf.landscape === true && fastPdf.pages >= 1 && fastPdf.landscape === false
    && printCalls.calls === 1 && printCalls.menuClosed;
  record('TC-VISUAL-064', printOk, JSON.stringify({ printed, visualPdf, fastPdf, printCalls }));

  // TC-VISUAL-066 改ページ: 版面は 16:10（A4 横の用紙との差は余白で合わせる）。図のある章も 1 ページに収まり、
  // 見出しと札だけが前のページに残らない。見出しの下に数行分が残らなければ、見出しごと次のページへ送る（FR-VISUAL-016, DD-VISUAL-084、DD-VISUAL-085）
  const tallFlow = ['```mermaid', 'flowchart TD', '  A[開始] --> B[手順 1] --> C[手順 2] --> D[手順 3] --> E[手順 4] --> F[手順 5] --> G[手順 6] --> H[終了]', '```'].join('\n');
  const pagingMd = [1, 2, 3].map(n => `## 第 ${n} 章\n\n図の前の短い説明です。\n\n${tallFlow}\n`).join('\n')
    + '\n## 第 4 章\n\n' + Array.from({ length: 6 }, (_, k) => `### 節 ${k + 1}\n\n` + '本文の段落です。'.repeat(40)).join('\n\n') + '\n';
  // 高速モード: 見出しの後ろに、数行分の高さの透明な箱があり、同じ量の負の余白で打ち消す
  await setDocument(page, pagingMd);
  await page.emulateMedia({ media: 'print' });
  const keep = await page.evaluate(() => {
    const h = document.querySelector('#standard-doc-container h3');
    const after = getComputedStyle(h, '::after');
    return { height: parseFloat(after.height), marginBottom: parseFloat(after.marginBottom), breakInside: getComputedStyle(h).breakInside };
  });
  await page.emulateMedia({ media: null });
  await setMode(page, { style: 'shapes', appearance: 'light' });
  // TC-VISUAL-066〜068 は、ページの箱を使わないとき（縦スクロール scroll。#308）の印刷の詰め方（DD-VISUAL-082〜089）を確かめる。
  // ページ区切り用途の印刷は、画面のページを 1 対 1 で刷る（DD-VISUAL-108）ため、TC-VISUAL-056 / 062 / 074 で確かめる
  await page.evaluate(() => document.querySelector('[data-layout-id="scroll"]').click());
  await waitRendered(page);
  const slabCount = await page.evaluate(() => document.querySelectorAll('#visual-stage-container .exhibition-slab').length);
  for (let i = 0; i < slabCount; i++) await scrollToSlab(page, i);
  await page.waitForFunction(() => document.querySelectorAll('#visual-stage-container .exhibition-viewport > svg').length >= 3, null, { timeout: 30000 });
  await waitRendered(page);
  const pageBox = buffer => {
    const box = /\/MediaBox\s*\[\s*[\d.]+\s+[\d.]+\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(buffer.toString('latin1'));
    return box ? +(parseFloat(box[1]) / parseFloat(box[2])).toFixed(3) : null;
  };
  const a4Buffer = await page.pdf({ preferCSSPageSize: true });
  const a4 = { ...inspectPdf(a4Buffer), ratio: pageBox(a4Buffer) };
  // 保存メニューの印刷の項目は 1 つ（用紙を選ぶ項目は置かない）
  const printItems = await page.evaluate(() => Array.from(document.querySelectorAll('#save-menu [role="menuitem"]')).filter(e => /印刷/.test(e.textContent)).length);
  // 図の 3 章は 1 章 1 ページ。長文の第 4 章だけが複数ページにまたがる
  const pagingOk = Math.abs(keep.height - 32 * 96 / 25.4) < 1 && Math.abs(keep.marginBottom + keep.height) < 1 && keep.breakInside === 'avoid'
    && slabCount === 4 && a4.ratio === 1.415 && a4.pages >= 4 && a4.pages <= 6 && printItems === 1;
  // Visualモード: 章の中の小見出しは、ページの約 1/3（60mm）が残らなければ送る。1 ページに収まる表は途中で分けない
  await page.emulateMedia({ media: 'print' });
  const visualKeep = await page.evaluate(() => {
    const h = document.querySelector('#visual-stage-container .exhibition-slab h3');
    return { height: parseFloat(getComputedStyle(h, '::after').height) };
  });
  await page.emulateMedia({ media: null });
  // 表紙: 目次の項目の多い表紙（目次に載る上限の 15 章）でも、題名と目次が 1 ページ目に収まる。15 章目は表のある章
  const coverMd = '---\ntitle: 表紙と目次の確認\ndescription: 章の多い文書で、目次が表紙のページに収まることを確かめる\n---\n\n'
    + Array.from({ length: 14 }, (_, k) => `## 第 ${k + 1} 章の少し長めの題名\n\n短い本文です。\n`).join('\n')
    + '\n## 表のある章\n\n短い本文です。\n\n| 列 A | 列 B |\n| :-- | :-- |\n' + Array.from({ length: 8 }, (_, k) => `| 行 ${k + 1} | 値 ${k + 1} |`).join('\n') + '\n';
  await setDocument(page, coverMd);
  await page.emulateMedia({ media: 'print' });
  const tableBreak = await page.evaluate(() => getComputedStyle(document.querySelector('#visual-stage-container .exhibition-slab table')).breakInside);
  await page.emulateMedia({ media: null });
  const coverPdf = inspectPdf(await page.pdf({ preferCSSPageSize: true }));
  const coverAgenda = await page.evaluate(() => document.querySelectorAll('#visual-stage-container .vs-cover-agenda > li').length);
  const coverOk = coverAgenda === 15 && coverPdf.pages === 16 && Math.abs(visualKeep.height - 60 * 96 / 25.4) < 1 && tableBreak === 'avoid';
  record('TC-VISUAL-066', pagingOk && coverOk, JSON.stringify({ keep, slabCount, a4, printItems, visualKeep, coverAgenda, coverPdf, tableBreak }));

  // TC-VISUAL-067 印刷・PDF の確認サンプル（samples/print-sample.md。受け入れテストと共用）を Visualモードの PDF にすると 18 ページ。
  // 小見出しの送りが効かない、表紙の目次が送られる、白紙のページが付く、のどれでもページ数が変わる。
  // 1 ページに収まる表（15 行以下）だけを分けない（FR-VISUAL-016, DD-VISUAL-085、DD-VISUAL-086）
  const printSample = fs.readFileSync(path.join(APP_DIR, 'samples', 'print-sample.md'), 'utf8');
  await setDocument(page, printSample);
  const sampleSlabs = await page.evaluate(() => document.querySelectorAll('#visual-stage-container .exhibition-slab').length);
  for (let i = 0; i < sampleSlabs; i++) await scrollToSlab(page, i);
  await page.waitForFunction(() => document.querySelectorAll('#visual-stage-container .exhibition-viewport > svg').length >= 1, null, { timeout: 30000 });
  await waitRendered(page);
  await page.emulateMedia({ media: 'print' });
  const sampleTables = await page.evaluate(() => Array.from(document.querySelectorAll('#visual-stage-container .exhibition-slab table'))
    .map(t => ({ rows: t.querySelectorAll('tbody > tr').length, breakInside: getComputedStyle(t).breakInside })));
  // 1 ページに収まる表紙と章は、発表と同じくページの上下中央に置く（枠を版面の高さにし、中身を上下中央にそろえる。DD-VISUAL-087）
  const centered = await page.evaluate(() => ['.exhibition-hero', '.exhibition-slab'].map(sel => {
    const cs = getComputedStyle(document.querySelector(`#visual-stage-container ${sel}`));
    return { display: cs.display, justify: cs.justifyContent, minHeightMm: Math.round(parseFloat(cs.minHeight) * 25.4 / 96) };
  }));
  await page.emulateMedia({ media: null });
  const samplePdf = inspectPdf(await page.pdf({ preferCSSPageSize: true }));
  const sampleAgenda = await page.evaluate(() => document.querySelectorAll('#visual-stage-container .vs-cover-agenda > li').length);
  const printTitleProp = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--print-doc-title').trim());
  const sampleOk = samplePdf.pages === 18 && samplePdf.landscape && sampleAgenda === 10
    && printTitleProp.includes('印刷・PDF の確認サンプル')
    && JSON.stringify(sampleTables) === JSON.stringify([{ rows: 3, breakInside: 'avoid' }, { rows: 8, breakInside: 'avoid' }, { rows: 30, breakInside: 'auto' }])
    && centered.every(c => c.display === 'flex' && c.justify === 'center' && c.minHeightMm === 172);
  record('TC-VISUAL-067', sampleOk, JSON.stringify({ samplePdf, sampleAgenda, printTitleProp, sampleTables, centered }));

  // TC-VISUAL-068 印刷の 1 ページ収容（#261, FR-VISUAL-016, DD-VISUAL-089）:
  // visual-sample.md を狭幅の Split 表示（1060x800、画面上は STAGE 09 が .is-stacked になる条件）から刷っても、
  // STAGE 05（7項目標準リスト）と STAGE 09（解説＋図版型）がそれぞれ 1 ページに収まり、Canvas 表示と同じ 25 ページになること。
  // 横長図の STAGE 10 は印刷でも全幅 1 段組みを維持する。
  await page.click('.view-mode-btn[data-view-mode="split"]');
  await page.setViewportSize({ width: 1060, height: 800 });
  const visualSampleMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'visual-sample.md'), 'utf8');
  await setDocument(page, visualSampleMd);
  const vsSlabs = await page.evaluate(() => document.querySelectorAll('#visual-stage-container .exhibition-slab').length);
  for (let i = 0; i < vsSlabs; i++) await scrollToSlab(page, i);
  await page.waitForFunction(() => document.querySelectorAll('#visual-stage-container .exhibition-viewport > svg').length >= 5, null, { timeout: 30000 });
  await waitRendered(page);

  const splitScreenState = await page.evaluate(() => {
    const s9 = document.querySelector('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no="09"]');
    const s10 = document.querySelector('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no="10"]');
    return {
      s9ScreenStacked: s9 ? s9.classList.contains('is-stacked') : false,
      s9PrintStacked: s9 ? s9.hasAttribute('data-print-stacked') : null,
      s10PrintStacked: s10 ? s10.hasAttribute('data-print-stacked') : null
    };
  });

  await page.setViewportSize({ width: 1047, height: 654 });
  await page.emulateMedia({ media: 'print' });
  const printFitMetrics = await page.evaluate(() => {
    const pxToMm = px => +(px * 25.4 / 96).toFixed(1);
    const measureMm = sel => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const prev = el.style.minHeight;
      el.style.minHeight = '0';
      const mm = pxToMm(el.getBoundingClientRect().height);
      el.style.minHeight = prev;
      return mm;
    };
    const s9Body = document.querySelector('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no="09"] .exhibition-slab-body');
    const s10Body = document.querySelector('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no="10"] .exhibition-slab-body');
    return {
      stage05Mm: measureMm('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no="05"]'),
      stage09Mm: measureMm('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no="09"]'),
      stage10Mm: measureMm('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no="10"]'),
      s9Cols: s9Body ? getComputedStyle(s9Body).gridTemplateColumns.split(/\s+/).length : 0,
      s10Cols: s10Body ? getComputedStyle(s10Body).gridTemplateColumns.split(/\s+/).length : 0
    };
  });
  await page.locator('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no="05"]').screenshot({ path: path.join(SHOT_DIR, 'vtpl-print-stage05.png') });
  await page.locator('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no="09"]').screenshot({ path: path.join(SHOT_DIR, 'vtpl-print-stage09.png') });
  await page.locator('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no="10"]').screenshot({ path: path.join(SHOT_DIR, 'vtpl-print-stage10.png') });
  await page.emulateMedia({ media: null });

  const vsPdfSplit = inspectPdf(await page.pdf({ preferCSSPageSize: true }));
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await page.waitForTimeout(200);
  const vsPdfCanvas = inspectPdf(await page.pdf({ preferCSSPageSize: true }));

  const vtpl37Ok = splitScreenState.s9ScreenStacked === true
    && splitScreenState.s9PrintStacked === false
    && splitScreenState.s10PrintStacked === true
    && printFitMetrics.stage05Mm !== null && printFitMetrics.stage05Mm <= 173
    && printFitMetrics.stage09Mm !== null && printFitMetrics.stage09Mm <= 173
    && printFitMetrics.stage10Mm !== null && printFitMetrics.stage10Mm <= 173
    && printFitMetrics.s9Cols === 2
    && printFitMetrics.s10Cols === 1
    && vsPdfSplit.pages === 25 && vsPdfSplit.landscape === true
    && vsPdfCanvas.pages === 25 && vsPdfCanvas.landscape === true;
  record('TC-VISUAL-068', vtpl37Ok, JSON.stringify({ splitScreenState, printFitMetrics, vsPdfSplit, vsPdfCanvas }));

  await page.evaluate(() => document.querySelector('[data-layout-id="slide"]').click());
  await page.context().close();
}

const BASELINE_PATH = path.join(ROOT_DIR, 'tests', 'visual-baseline.json');
const TARGET_STAGE_NOS = ['01', '03', '04', '06', '08', '09', '10', '12', '13', '14', '15', '16', '17'];

async function extractVisualFingerprint(page) {
  return page.evaluate((stageNos) => {
    // 版面の比率のページ割り（DD-VISUAL-106）を処理しきってから測る
    if (window.LucivoPageFit) window.LucivoPageFit.flush();
    const cvs = document.createElement('canvas');
    cvs.width = 1;
    cvs.height = 1;
    const ctx = cvs.getContext('2d', { willReadFrequently: true });
    function normRgba(cssColor) {
      if (!cssColor || cssColor === 'none' || cssColor === 'transparent') return [0, 0, 0, 0];
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#00000000';
      ctx.fillStyle = cssColor;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    }

    function boxesOverlap(a, b) {
      const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      return ix * iy > 1;
    }

    function computeRowCounts(rects) {
      if (!rects.length) return [];
      const sorted = rects.slice().sort((a, b) => a.y - b.y || a.x - b.x);
      const rows = [];
      for (const r of sorted) {
        const last = rows[rows.length - 1];
        if (last && Math.abs(r.y - last.y) <= 8) {
          last.count++;
        } else {
          rows.push({ y: r.y, count: 1 });
        }
      }
      return rows.map(r => r.count);
    }

    const slabs = {};
    const targets = [];
    const hero = document.querySelector('#visual-stage-container .exhibition-hero');
    if (hero) targets.push(['hero', hero]);
    for (const no of stageNos) {
      const el = document.querySelector(`#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no="${no}"]`);
      if (el) targets.push([`STAGE_${no}`, el]);
    }

    for (const [key, slab] of targets) {
      const sr = slab.getBoundingClientRect();
      const scs = getComputedStyle(slab);
      const entry = {
        w: Math.round(sr.width),
        h: Math.round(sr.height),
        bg: normRgba(scs.backgroundColor),
        overflowCount: 0,
        overlapCount: 0
      };

      const itemEls = Array.from(slab.querySelectorAll('.vs-points > li, .vs-steps > li, .vs-glossary > dt'));
      if (itemEls.length > 0) {
        const itemRects = itemEls.map(el => {
          const r = el.getBoundingClientRect();
          return {
            x: Math.round(r.left - sr.left),
            y: Math.round(r.top - sr.top),
            w: Math.round(r.width),
            h: Math.round(r.height),
            _raw: r
          };
        });
        entry.rowCounts = computeRowCounts(itemRects);
        entry.items = itemRects.map(({ x, y, w, h }) => ({ x, y, w, h }));

        const siblings = Array.from(slab.querySelectorAll('.vs-points > li, .vs-steps > li'));
        for (let i = 0; i < siblings.length; i++) {
          const ra = siblings[i].getBoundingClientRect();
          for (let j = i + 1; j < siblings.length; j++) {
            const rb = siblings[j].getBoundingClientRect();
            if (boxesOverlap(ra, rb)) entry.overlapCount++;
          }
        }
      }

      const badge = slab.querySelector('.exhibition-stage-badge');
      const heading = slab.querySelector('h1, h2');
      if (badge && heading) {
        const br = badge.getBoundingClientRect();
        const hr = heading.getBoundingClientRect();
        if (boxesOverlap(br, hr)) entry.overlapCount++;
        const bcs = getComputedStyle(badge);
        entry.badge = { bg: normRgba(bcs.backgroundColor), color: normRgba(bcs.color) };
      }
      if (heading) {
        const hcs = getComputedStyle(heading);
        entry.heading = {
          color: normRgba(hcs.color),
          fontSize: Math.round(parseFloat(hcs.fontSize)),
          fontWeight: hcs.fontWeight
        };
      }

      const firstCard = slab.querySelector('.vs-points > li');
      if (firstCard) {
        const ccs = getComputedStyle(firstCard);
        entry.card = { bg: normRgba(ccs.backgroundColor), borderTop: normRgba(ccs.borderTopColor) };
      }
      const pre = slab.querySelector('pre');
      if (pre) {
        const pcs = getComputedStyle(pre);
        entry.code = { bg: normRgba(pcs.backgroundColor), border: normRgba(pcs.borderTopColor) };
      }
      const th = slab.querySelector('table thead th');
      if (th) {
        const tcs = getComputedStyle(th);
        entry.th = { borderBottom: normRgba(tcs.borderBottomColor) };
      }

      const maskTarget = slab.querySelector('.exhibition-hero-emblem, .vs-card-ornament, .vs-step-chevron');
      if (maskTarget) {
        const mcs = getComputedStyle(maskTarget);
        const maskVal = mcs.maskImage || mcs.webkitMaskImage || 'none';
        entry.hasMask = maskVal !== 'none';
      } else if (slab.querySelector('blockquote.vs-quote')) {
        const qcs = getComputedStyle(slab.querySelector('blockquote.vs-quote'), '::before');
        const maskVal = qcs.maskImage || qcs.webkitMaskImage || 'none';
        entry.hasMask = maskVal !== 'none';
      }

      const children = Array.from(slab.children).filter(c => {
        const cs = getComputedStyle(c);
        return cs.display !== 'none' && cs.position !== 'absolute';
      });
      for (const ch of children) {
        const cr = ch.getBoundingClientRect();
        if (cr.width > 0 && cr.height > 0) {
          if (cr.right > sr.right + 1 || cr.bottom > sr.bottom + 1) {
            entry.overflowCount++;
          }
        }
      }

      slabs[key] = entry;
    }
    return slabs;
  }, TARGET_STAGE_NOS);
}

function diffFingerprints(baseline, current) {
  const diffs = [];
  for (const [modeKey, baseSlabs] of Object.entries(baseline)) {
    const curSlabs = current[modeKey];
    if (!curSlabs) {
      diffs.push(`[${modeKey}] missing mode snapshot`);
      continue;
    }
    for (const [slabKey, b] of Object.entries(baseSlabs)) {
      const c = curSlabs[slabKey];
      if (!c) {
        diffs.push(`[${modeKey} / ${slabKey}] missing slab`);
        continue;
      }
      if (c.overflowCount !== 0) diffs.push(`[${modeKey} / ${slabKey}] overflowCount=${c.overflowCount}`);
      if (c.overlapCount !== 0) diffs.push(`[${modeKey} / ${slabKey}] overlapCount=${c.overlapCount}`);
      if (JSON.stringify(b.rowCounts || []) !== JSON.stringify(c.rowCounts || [])) {
        diffs.push(`[${modeKey} / ${slabKey}] rowCounts expected ${JSON.stringify(b.rowCounts)} got ${JSON.stringify(c.rowCounts)}`);
      }
      if (Boolean(b.hasMask) !== Boolean(c.hasMask)) {
        diffs.push(`[${modeKey} / ${slabKey}] hasMask expected ${b.hasMask} got ${c.hasMask}`);
      }
      const hTol = Math.max(4, Math.round(b.h * 0.01));
      if (Math.abs(b.w - c.w) > 4 || Math.abs(b.h - c.h) > hTol) {
        diffs.push(`[${modeKey} / ${slabKey}] size expected ${b.w}x${b.h} got ${c.w}x${c.h}`);
      }
      const checkRgba = (label, ba, ca) => {
        if (!ba || !ca) return;
        for (let i = 0; i < 4; i++) {
          if (Math.abs(ba[i] - ca[i]) > 3) {
            diffs.push(`[${modeKey} / ${slabKey} / ${label}] rgba[${i}] expected ${ba[i]} got ${ca[i]}`);
            break;
          }
        }
      };
      checkRgba('bg', b.bg, c.bg);
      if (b.badge && c.badge) {
        checkRgba('badge.bg', b.badge.bg, c.badge.bg);
        checkRgba('badge.color', b.badge.color, c.badge.color);
      }
      if (b.heading && c.heading) {
        checkRgba('heading.color', b.heading.color, c.heading.color);
        if (Math.abs(b.heading.fontSize - c.heading.fontSize) > 4) {
          diffs.push(`[${modeKey} / ${slabKey} / heading.fontSize] expected ${b.heading.fontSize} got ${c.heading.fontSize}`);
        }
        if (String(b.heading.fontWeight) !== String(c.heading.fontWeight)) {
          diffs.push(`[${modeKey} / ${slabKey} / heading.fontWeight] expected ${b.heading.fontWeight} got ${c.heading.fontWeight}`);
        }
      }
      if (b.card && c.card) {
        checkRgba('card.bg', b.card.bg, c.card.bg);
        checkRgba('card.borderTop', b.card.borderTop, c.card.borderTop);
      }
      if (b.code && c.code) {
        checkRgba('code.bg', b.code.bg, c.code.bg);
        checkRgba('code.border', b.code.border, c.code.border);
      }
      if (b.th && c.th) {
        checkRgba('th.borderBottom', b.th.borderBottom, c.th.borderBottom);
      }
    }
  }
  return diffs;
}

async function testVisualBaseline(browser) {
  const page = await openStagePage(browser, { viewport: { width: 1400, height: 900 }, layout: 'slide' });
  const visualSampleMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'visual-sample.md'), 'utf8');
  await setDocument(page, visualSampleMd);

  const current = {};
  for (const viewMode of ['canvas', 'split']) {
    await page.click(`.view-mode-btn[data-view-mode="${viewMode}"]`);
    await waitRendered(page);
    for (const style of VISUAL_STYLES) {
      for (const appearance of ['light', 'dark']) {
        await setMode(page, { style, appearance });
        await page.evaluate(() => Promise.all(
          document.getAnimations()
            .filter(a => a instanceof CSSTransition)
            .map(a => a.finished.catch(() => {}))
        ));
        current[`${viewMode}-${style}-${appearance}`] = await extractVisualFingerprint(page);
      }
    }
  }

  if (process.env.UPDATE_VISUAL_BASELINE === '1') {
    fs.writeFileSync(BASELINE_PATH, JSON.stringify(current, null, 2) + '\n', 'utf8');
    record('TC-VISUAL-026', true, `Updated visual baseline (${Object.keys(current).length} views)`);
  } else if (!fs.existsSync(BASELINE_PATH)) {
    record('TC-VISUAL-026', false, 'tests/visual-baseline.json not found; run npm run test:update-baseline');
  } else {
    const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
    const diffs = diffFingerprints(baseline, current);
    record('TC-VISUAL-026', diffs.length === 0, diffs.length === 0 ? `Matched ${Object.keys(current).length} views` : JSON.stringify(diffs.slice(0, 20)));
  }

  await page.context().close();
}


module.exports = {
  testCalloutsGlossaryPrint,
  testVisualBaseline
};
