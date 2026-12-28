const path = require('path');
const fs = require('fs');
const {
  ROOT_DIR,
  APP_DIR,
  APP_URL,
  SAMPLE,
  OUT_DIR,
  SHOT_DIR,
  captureShot,
  VISUAL_STYLES,
  MODES,
  SHOWCASE_SCENES,
  sceneCount,
  record,
  openApp,
  waitRendered,
  waitFrames,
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
  openWebPageWithSample,
  isWebKit
} = require('../helpers.cjs');


const coverChapters = n => Array.from({ length: n }, (_, i) => `## ${i + 1}. 章 ${i + 1}\n\n本文 ${i + 1}。\n`).join('\n');
const COVER_MD = [
  '---',
  'title: 表紙の題名',
  'description: 表紙のリード文 <img src=x onerror="window.__cxss=1">',
  'tags:',
  '  - Alpha',
  '  - "Beta"',
  '  - Gamma',
  '  - Delta',
  '  - Epsilon',
  'author:',
  '  title: 入れ子のキーは読まない',
  '---',
  '',
  coverChapters(4)
].join('\n');
const TABLE_RULE_MD = [
  '## 1. 列の判定',
  '',
  '| 名前 | 数値 | 揃え指定 | 混在 | ラベル |',
  '| ---- | ---- | :------: | ---- | ------ |',
  '| A    | 12   | 3        | 12   | 短い語 |',
  '| B    | 1,200 ms | 4    | abc  | 語     |',
  '| C    | —    | 5        | 7    | 長い説明の文章が入るセル |',
  ''
].join('\n');
const TONE_CHECK_MD = [
  '# トーンと外観の視認性テスト',
  '',
  '## 1. 手順型（横並びフロー）',
  '',
  '1. 企画: 方向性を決める',
  '2. 設計: 配色を組み合わせる',
  '3. 実装: 画面へ反映する',
  '4. 校正: 視認性を確かめる',
  '',
  '## 2. 解説＋図版とコード',
  '',
  '背景と図・バッジ・コード枠の調和を確認します。',
  '',
  '```mermaid',
  'flowchart LR',
  '  A[入力] --> B{判定}',
  '  B -->|OK| C[完了]',
  '```',
  '',
  '```js',
  'const tone = "checked";',
  '```'
].join('\n');

// TC-VISUAL-030, 031: Visualモードの表紙と誌面の表（FR-VISUAL-003, FR-VISUAL-005）
async function testCoverAndTables(browser) {
  const page = await openStagePage(browser, { layout: 'slide' });
  await selectVisualStyle(page, 'shapes');
  await waitRendered(page);

  // TC-VISUAL-030 表紙（フロントマターの題名・リード文・タグと目次）
  await setDocument(page, COVER_MD);
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await waitFrames(page, 2);
  const cover = await page.evaluate(() => {
    const hero = document.querySelector('#visual-stage-container .exhibition-hero');
    const items = Array.from(hero.querySelectorAll('.vs-cover-agenda-item'));
    const rect = el => el.getBoundingClientRect();
    const h2 = document.querySelector('#visual-stage-container .exhibition-slab h2');
    return {
      title: hero.querySelector('h1').textContent.trim(),
      eyebrow: (hero.querySelector('.vs-cover-eyebrow') || {}).textContent,
      deck: (hero.querySelector('.vs-cover-deck') || {}).textContent,
      imgs: hero.querySelectorAll('img').length,
      xss: !!window.__cxss,
      agenda: items.map(b => [b.querySelector('.vs-cover-agenda-no')?.textContent || '', b.querySelector('.vs-cover-agenda-title').textContent]),
      // 4 項目は 2 列 × 2 行。列の上から下へ読む（1 の下に 2、1 の右に 3）
      columnMajor: items.length === 4 && Math.abs(rect(items[1]).left - rect(items[0]).left) < 2 && rect(items[1]).top > rect(items[0]).top
        && rect(items[2]).left > rect(items[0]).right && Math.abs(rect(items[2]).top - rect(items[0]).top) < 2,
      titleRatio: +(parseFloat(getComputedStyle(hero.querySelector('h1')).fontSize) / parseFloat(getComputedStyle(h2).fontSize)).toFixed(2)
    };
  });
  // 目次の 3 番目を押すと 3 章の先頭までスクロールする
  await page.click('#visual-stage-container .vs-cover-agenda-item[data-stage-target="03"]');
  await page.waitForFunction(() => {
    const slab = document.querySelector('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-id="03"]');
    const scroller = document.getElementById('preview-scroll');
    if (!slab || !scroller) return false;
    const offset = Math.round(slab.getBoundingClientRect().top - scroller.getBoundingClientRect().top);
    const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
    return scroller.scrollTop > 0 && (Math.abs(offset) <= 40 || atBottom);
  }, null, { timeout: 10000 }).catch(() => {});
  const jump = await page.evaluate(() => {
    const slab = document.querySelector('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-id="03"]');
    const scroller = document.getElementById('preview-scroll');
    // 短い文書では最下部までしかスクロールできないため、その場合は最下部に着いていればよい
    return {
      offset: Math.round(slab.getBoundingClientRect().top - scroller.getBoundingClientRect().top),
      scrolled: scroller.scrollTop > 0,
      atBottom: scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
    };
  });
  // 発表の表紙では目次を出さない
  await page.click('#btn-stage-show');
  await page.waitForFunction(() => window.LucivoStage && LucivoStage.showState().active);
  await waitRendered(page);
  await waitFrames(page, 3);
  const inShow = await page.evaluate(() => ({
    agenda: getComputedStyle(document.querySelector('.vs-cover-agenda')).display,
    deck: getComputedStyle(document.querySelector('.vs-cover-deck')).display
  }));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.LucivoStage && !LucivoStage.showState().active);
  await waitRendered(page);
  // 章の数の境界（2 章・15 章・16 章）と、h1 がフロントマターの題名より優先されること
  const agendaCount = async md => {
    await setDocument(page, md);
    return page.evaluate(() => ({
      items: document.querySelectorAll('#visual-stage-container .vs-cover-agenda-item').length,
      title: (document.querySelector('#visual-stage-container .exhibition-hero h1') || {}).textContent
    }));
  };
  const c2 = await agendaCount(`---\ntitle: 題\n---\n\n${coverChapters(2)}`);
  const c15 = await agendaCount(`---\ntitle: 題\n---\n\n${coverChapters(15)}`);
  const c16 = await agendaCount(`---\ntitle: 題\n---\n\n# 本文の題名\n\n${coverChapters(16)}`);
  const coverOk = cover.title === '表紙の題名' && /Alpha.*Beta.*Gamma.*Delta/.test(cover.eyebrow || '') && !/Epsilon/.test(cover.eyebrow)
    && /<img src=x/.test(cover.deck || '') && cover.imgs === 0 && !cover.xss
    && JSON.stringify(cover.agenda) === JSON.stringify([['1', '章 1'], ['2', '章 2'], ['3', '章 3'], ['4', '章 4']])
    && cover.columnMajor && cover.titleRatio >= 1.3 && jump.scrolled && (Math.abs(jump.offset) <= 40 || jump.atBottom)
    && inShow.agenda === 'none' && inShow.deck !== 'none'
    && c2.items === 0 && c15.items === 15 && c16.items === 0 && c16.title.trim() === '本文の題名';
  record('TC-VISUAL-030', coverOk, JSON.stringify({ cover, jump, inShow, c2, c15, c16 }));

  // TC-VISUAL-031 誌面の表（罫線・数値の列・短いラベルの列）
  const vtplMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'visual-sample.md'), 'utf8');
  await setDocument(page, vtplMd);
  await page.click('.view-mode-btn[data-view-mode="split"]');
  await waitFrames(page, 2);
  const tableRule = await page.evaluate(() => {
    const slab = document.querySelectorAll('#visual-stage-container .exhibition-slab:not(.is-continuation)')[12];
    // 版面の比率で続きのページに分けた章は、続きのページの表も見る（複製した表は除く。DD-VISUAL-105）
    const pages = [slab];
    for (let n = slab.nextElementSibling; n && n.classList.contains('is-continuation'); n = n.nextElementSibling) pages.push(n);
    const [wide, num] = pages.flatMap(p => Array.from(p.querySelectorAll('table:not([data-pf-clone])')));
    const cs = el => getComputedStyle(el);
    const probe = document.createElement('span');
    probe.style.color = getComputedStyle(slab.closest('.exhibition-wrap')).getPropertyValue('--vs-c1').trim();
    slab.appendChild(probe);
    const c1 = cs(probe).color;
    probe.remove();
    // 文字の行の数（Range の矩形の上端の種類）
    const lines = el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set(Array.from(range.getClientRects()).map(r => Math.round(r.top))).size;
    };
    const cells = Array.from(wide.querySelectorAll('th, td'));
    const col = (table, n) => Array.from(table.querySelectorAll(`tr > :nth-child(${n})`));
    // 版面の比率のページで詰めた章は、本文に zoom が掛かり、画面上の幅と線の太さが縮む（DD-VISUAL-102）。
    // 線の太さは画面の画素に丸められる（2px × 0.75 → 1 画素）ため、詰めていないときは 2px、詰めたときは 1 画素以上で見る
    const k = wide.offsetWidth ? wide.getBoundingClientRect().width / wide.offsetWidth : 1;
    // ページの拡縮（transform。#503, DD-VISUAL-115）は線の太さの計算値を変えないため、zoom の分（z）だけで見る
    const host = wide.closest('.exhibition-slab');
    const pageK = host && host.offsetWidth ? host.getBoundingClientRect().width / host.offsetWidth : 1;
    const z = k / pageK;
    const headWidth = cs(wide.querySelector('th')).borderBottomWidth;
    const headRuleOk = Math.abs(z - 1) < 0.01 ? headWidth === '2px' : parseFloat(headWidth) * z >= 0.99;
    return {
      minCellWidth: Math.round(Math.min(...cells.map(c => c.getBoundingClientRect().width / k))),
      noVertical: cells.every(c => parseFloat(cs(c).borderLeftWidth) === 0 && parseFloat(cs(c).borderRightWidth) === 0),
      headRule: [headRuleOk ? '2px' : headWidth, cs(wide.querySelector('th')).borderBottomColor, c1],
      headZoom: +k.toFixed(3),
      labelOneLine: col(wide, 2).slice(1).map(td => [td.classList.contains('vs-label'), lines(td)]),
      numCols: [1, 2, 3, 4, 5].map(n => col(num, n).every(c => c.classList.contains('vs-num'))),
      numAlign: col(num, 2).map(c => cs(c).textAlign),
      tabular: /tabular-nums/.test(cs(col(num, 3)[1]).fontVariantNumeric),
      firstColWeight: cs(col(num, 1)[1]).fontWeight
    };
  });
  await captureShot(page.locator('#visual-stage-container .exhibition-slab:not(.is-continuation)').nth(12), 'vtpl-editorial-table.png');
  await setDocument(page, TABLE_RULE_MD);
  const rule = await page.evaluate(() => {
    const t = document.querySelector('#visual-stage-container table');
    const cls = n => Array.from(t.querySelectorAll(`tbody tr > :nth-child(${n})`)).map(c => [c.classList.contains('vs-num'), c.classList.contains('vs-label')]);
    const alignedCell = t.querySelector('tbody tr > :nth-child(3)');
    const mixedCell = t.querySelector('tbody tr > :nth-child(4)');
    return {
      name: cls(1),
      value: cls(2),
      aligned: cls(3),
      mixed: cls(4),
      label: cls(5),
      alignedTabular: /tabular-nums/.test(getComputedStyle(alignedCell).fontVariantNumeric),
      mixedTabular: /tabular-nums/.test(getComputedStyle(mixedCell).fontVariantNumeric)
    };
  });
  // 高速モードの表は変えない
  await page.click('#btn-mode-fast');
  await waitRendered(page);
  const fast = await page.evaluate(() => {
    const t = document.querySelector('#standard-doc-container table');
    return { marked: t.querySelectorAll('.vs-num, .vs-label').length, thFont: getComputedStyle(t.querySelector('th')).fontFamily, tdLeft: getComputedStyle(t.querySelector('td')).borderLeftWidth };
  });
  const all = (rows, i, v) => rows.every(r => r[i] === v);
  const tableOk = tableRule.minCellWidth >= 60 && tableRule.noVertical && tableRule.headRule[0] === '2px' && tableRule.headRule[1] === tableRule.headRule[2]
    && tableRule.labelOneLine.every(([label, n]) => label && n === 1)
    && JSON.stringify(tableRule.numCols) === JSON.stringify([false, true, true, true, true])
    && tableRule.numAlign.every(a => a === 'right') && tableRule.tabular && +tableRule.firstColWeight >= 600
    && all(rule.name, 0, false) && all(rule.value, 0, true) && all(rule.aligned, 0, false) && all(rule.mixed, 0, false)
    && rule.alignedTabular && rule.mixedTabular
    && all(rule.mixed, 1, true) && all(rule.label, 1, false)
    && fast.marked === 0 && /JetBrains Mono/.test(fast.thFont) && parseFloat(fast.tdLeft) >= 1;
  record('TC-VISUAL-031', tableOk, JSON.stringify({ tableRule, rule, fast }));

  // TC-VISUAL-046（スラブ画像エクスポート）は、0.2.0 で章の画像化の操作部を外したため保留（CR-001）
  // TC-VISUAL-047 章の画像化の操作部を出さない（DD-VISUAL-074）
  await page.click('#btn-visual-mode');
  await waitRendered(page);
  const visualSlabs = await page.locator('#visual-stage-container .exhibition-slab').count();
  const visualActions = await page.locator('#visual-stage-container .slab-actions, #visual-stage-container .btn-copy-slab, #visual-stage-container .btn-export-slab').count();
  await page.click('#btn-mode-fast');
  await waitRendered(page);
  const fastActions = await page.locator('#standard-doc-container .slab-actions').count();
  record('TC-VISUAL-047', visualSlabs > 0 && visualActions === 0 && fastActions === 0, JSON.stringify({ visualSlabs, visualActions, fastActions }));

  // TC-VISUAL-032 KPI メトリクス・ショーケース（FR-VISUAL-006, DD-VISUAL-042）
  await page.click('#btn-visual-mode');
  const SHOWCASE_EXT_MD = [
    '---',
    'title: Lucivo 新規訴求ショーケース',
    'description: KPI メトリクス・タイムライン・比較ペア・コードショーケースの検証',
    'author: Lucivo Design Team',
    'date: 2026-11-08',
    'tags: [Showcase, Metrics]',
    '---',
    '',
    '## 1. KPI メトリクス',
    '',
    '- **120 ms**: 初回描画のレスポンス時間',
    '- **99.9%**: オフライン環境での再現率',
    '- **4.2倍**: プレゼン準備の速度向上',
    '',
    '## 2. 通常の要点カード',
    '',
    '- **高速描画**: 待ち時間ゼロのプレビュー',
    '- **展示品質**: カンファレンス登壇に耐える組版',
    '',
    '## 3. ロードマップ（タイムライン）',
    '',
    '- **2026 Q1**: コア描画エンジンと4大スタイルの確立',
    '- **2026 Q3**: シグナル・ライトとステージ発表の統合',
    '- **2027 Q1**: KPIショーケースと質疑待機幕の展開',
    '',
    '## 4. 従来方式との比較（Before / After）',
    '',
    '- **Before**: スライド作成ツールへ手動で図表を貼り直し、修正のたびに二重管理が発生する',
    '- **After**: Markdown原稿をそのまま展示品質のステージ発表へ昇華し、単一ソースで完結する',
    '',
    '## 5. コード・ショーケースと図版',
    '',
    '```javascript',
    'const stage = LucivoStage.enterShow();',
    '```',
    '',
    '```mermaid',
    'flowchart LR',
    '  A[Markdown] --> B[Stage]',
    '```'
  ].join('\n');
  await setDocument(page, SHOWCASE_EXT_MD);
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await waitFrames(page, 2);

  const vtpl18 = await page.evaluate(() => {
    const slabs = document.querySelectorAll('#visual-stage-container .exhibition-slab');
    const metricSlab = slabs[0];
    const normalSlab = slabs[1];
    const metricItems = Array.from(metricSlab.querySelectorAll('.vs-points > li.vs-metric-item'));
    const metricVals = Array.from(metricSlab.querySelectorAll('.vs-point-title.vs-metric-value'));
    const normalTitle = normalSlab.querySelector('.vs-point-title');
    const metricFontPx = metricVals[0] ? parseFloat(getComputedStyle(metricVals[0]).fontSize) : 0;
    const unitEls = Array.from(metricSlab.querySelectorAll('.vs-point-title.vs-metric-value .vs-metric-unit'));
    const unitFontPx = unitEls[0] ? parseFloat(getComputedStyle(unitEls[0]).fontSize) : 0;
    const metricDisplayOk = metricVals.every(el => {
      const cs = getComputedStyle(el);
      return cs.display === 'inline-block' && parseFloat(cs.marginRight) >= 6;
    });
    const normalFontPx = normalTitle ? parseFloat(getComputedStyle(normalTitle).fontSize) : 0;
    const tabular = metricVals.every(el => /tabular-nums/.test(getComputedStyle(el).fontVariantNumeric));
    const barAfter = metricVals.every(el => parseFloat(getComputedStyle(el, '::after').height) >= 2);
    const normalHasMetric = normalSlab.querySelectorAll('.vs-metric-item, .vs-metric-value').length;
    return {
      tpl: metricSlab.classList.contains('vs-tpl-points'),
      metricCount: metricItems.length,
      valCount: metricVals.length,
      unitCount: unitEls.length,
      metricFontPx,
      unitFontPx,
      metricDisplayOk,
      normalFontPx,
      tabular,
      barAfter,
      normalHasMetric
    };
  });
  await captureShot(page.locator('#visual-stage-container .exhibition-slab:not(.is-continuation)').nth(0), 'vtpl-kpi-metrics.png');
  const vtpl18Ok = vtpl18.tpl && vtpl18.metricCount === 3 && vtpl18.valCount === 3 && vtpl18.unitCount === 3
    && vtpl18.metricFontPx >= vtpl18.normalFontPx * 1.4 && vtpl18.unitFontPx > 0 && vtpl18.unitFontPx <= vtpl18.metricFontPx * 0.7
    && vtpl18.metricDisplayOk && vtpl18.tabular && vtpl18.barAfter && vtpl18.normalHasMetric === 0;
  record('TC-VISUAL-032', vtpl18Ok, JSON.stringify(vtpl18));

  // TC-VISUAL-033 タイムライン・ロードマップ修飾（FR-VISUAL-007）と Before / After 比較ペアカード修飾（FR-VISUAL-008）
  const vtpl19 = await page.evaluate(() => {
    const slabs = document.querySelectorAll('#visual-stage-container .exhibition-slab');
    const timelineSlab = slabs[2];
    const compareSlab = slabs[3];
    const tlList = timelineSlab.querySelector('ul.vs-points');
    const tlItems = Array.from(timelineSlab.querySelectorAll('.vs-timeline-item'));
    const tlBadges = Array.from(timelineSlab.querySelectorAll('.vs-timeline-badge'));
    const cmpList = compareSlab.querySelector('ul.vs-points');
    const beforeCard = compareSlab.querySelector('li.vs-compare-before');
    const afterCard = compareSlab.querySelector('li.vs-compare-after');
    return {
      tlHasClass: tlList && tlList.classList.contains('vs-points-timeline'),
      tlCount: tlItems.length,
      tlBadgeCount: tlBadges.length,
      tlBadgeRadius: tlBadges[0] ? parseFloat(getComputedStyle(tlBadges[0]).borderTopLeftRadius) : 0,
      // バッジは本文と別の行にある。本文の書き出しの上端が、バッジの下端より下にあること（#147）
      tlBadgeOwnLine: tlItems.length > 0 && tlItems.every(li => {
        const badge = li.querySelector('.vs-timeline-badge');
        const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node && (badge.contains(node) || !node.textContent.trim())) node = walker.nextNode();
        if (!node) return false;
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getClientRects()[0].top >= badge.getBoundingClientRect().bottom - 1;
      }),
      cmpHasClass: cmpList && cmpList.classList.contains('vs-points-compare'),
      hasBefore: Boolean(beforeCard),
      hasAfter: Boolean(afterCard),
      beforeBorderStyle: beforeCard ? getComputedStyle(beforeCard).borderTopStyle : '',
      afterBandHeight: afterCard ? parseFloat(getComputedStyle(afterCard, '::after').height) : 0
    };
  });
  await captureShot(page.locator('#visual-stage-container .exhibition-slab:not(.is-continuation)').nth(2), 'vtpl-timeline-cards.png');
  await captureShot(page.locator('#visual-stage-container .exhibition-slab:not(.is-continuation)').nth(3), 'vtpl-compare-cards.png');
  const vtpl19Ok = vtpl19.tlHasClass && vtpl19.tlCount === 3 && vtpl19.tlBadgeCount === 3 && vtpl19.tlBadgeRadius >= 10 && vtpl19.tlBadgeOwnLine
    && vtpl19.cmpHasClass && vtpl19.hasBefore && vtpl19.hasAfter
    && vtpl19.beforeBorderStyle === 'dashed' && vtpl19.afterBandHeight >= 5;
  record('TC-VISUAL-033', vtpl19Ok, JSON.stringify(vtpl19));

  // TC-VISUAL-038 章の中の小見出し（h1・h3〜h6）が本文に対して階層を持つ（DTP-004, #160）
  const headingScale = await page.evaluate(() => {
    const slab = document.querySelectorAll('#visual-stage-container .exhibition-slab:not(.is-continuation)')[2];
    const body = document.createElement('div');
    body.innerHTML = '<p>本文</p><h1>H1</h1><h3>H3</h3><h4>H4</h4><h5>H5</h5><h6>H6</h6>';
    slab.appendChild(body);
    const px = el => parseFloat(getComputedStyle(el).fontSize);
    const m = (el, side) => parseFloat(getComputedStyle(el)[side]);
    const base = px(body.querySelector('p'));
    const h = tag => body.querySelector(tag);
    const out = {
      h1: +(px(h('h1')) / base).toFixed(2), h3: +(px(h('h3')) / base).toFixed(2), h4: +(px(h('h4')) / base).toFixed(2),
      h5: +(px(h('h5')) / base).toFixed(2), h6: +(px(h('h6')) / base).toFixed(2),
      h3SpaceAbove: m(h('h3'), 'marginTop'), h3SpaceBelow: m(h('h3'), 'marginBottom'),
      h4SpaceAbove: m(h('h4'), 'marginTop'), h4SpaceBelow: m(h('h4'), 'marginBottom')
    };
    body.remove();
    return out;
  });
  record('TC-VISUAL-038', headingScale.h3 >= 1.2 && headingScale.h1 === headingScale.h3 && headingScale.h4 >= 1.05 && headingScale.h4 < headingScale.h3
    && headingScale.h5 >= 1 && headingScale.h6 >= 1 && headingScale.h3SpaceAbove > headingScale.h3SpaceBelow * 2 && headingScale.h4SpaceAbove > headingScale.h4SpaceBelow * 2,
  JSON.stringify(headingScale));

  // TC-VISUAL-034 コード・ショーケース（FR-VISUAL-010, #262）と表紙スペックバッジ・ドットマトリクス透かし（FR-VISUAL-004）
  const readCodeBlockColors = () => page.evaluate(() => {
    const pre = document.querySelector('#visual-stage-container .exhibition-slab pre.vs-code-block');
    const code = pre && pre.querySelector('code');
    const toRgb = str => {
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, 1, 1);
      ctx.fillStyle = str;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
    };
    const lum = ([r, g, b]) => [r, g, b].map(v => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const bgStr = pre ? getComputedStyle(pre).backgroundColor : '';
    const fgStr = code ? getComputedStyle(code).color : '';
    const bgLum = bgStr ? lum(toRgb(bgStr)) : -1;
    const fgLum = fgStr ? lum(toRgb(fgStr)) : -1;
    const ratio = bgLum >= 0 && fgLum >= 0 ? (Math.max(bgLum, fgLum) + 0.05) / (Math.min(bgLum, fgLum) + 0.05) : 0;
    return { preBg: bgStr, preColor: fgStr, bgLum: +bgLum.toFixed(3), ratio: +ratio.toFixed(2) };
  });
  const vtpl20Before = await page.evaluate(() => {
    const hero = document.querySelector('#visual-stage-container .exhibition-hero.vs-cover');
    const texture = hero && hero.querySelector('.vs-cover-texture');
    const pills = hero ? Array.from(hero.querySelectorAll('.vs-cover-spec-pill')).map(p => [p.dataset.specKind, p.dataset.specLabel]) : [];
    const pre = document.querySelector('#visual-stage-container .exhibition-slab pre.vs-code-block');
    const caret = pre && pre.querySelector('.vs-code-caret');
    const copyBtn = pre && pre.querySelector('.vs-code-copy-btn');
    const maskOf = el => {
      if (!el) return '';
      const s = getComputedStyle(el);
      return (s.maskImage && s.maskImage !== 'none' ? s.maskImage : s.webkitMaskImage) || '';
    };
    return {
      textureMask: /dot-matrix-texture\.svg/.test(maskOf(texture)),
      pills,
      codeLang: pre ? pre.getAttribute('data-code-lang') : null,
      caretMask: /rounded-caret-glyph\.svg/.test(maskOf(caret)),
      copyLabelBefore: copyBtn ? copyBtn.getAttribute('data-copy-label') : null
    };
  });
  const vtpl20LightCode = await readCodeBlockColors();
  // Dark 外観では暗色コンソール枠を維持することを確認（#262）
  await setMode(page, { style: 'shapes', appearance: 'dark' });
  const vtpl20DarkCode = await readCodeBlockColors();
  await setMode(page, { style: 'shapes', appearance: 'light' });

  await page.click('#visual-stage-container .vs-code-copy-btn');
  await waitFrames(page, 2);
  const vtpl20After = await page.evaluate(() => {
    const copyBtn = document.querySelector('#visual-stage-container .vs-code-copy-btn');
    return {
      copyLabelAfter: copyBtn ? copyBtn.getAttribute('data-copy-label') : null,
      isCopied: copyBtn ? copyBtn.classList.contains('is-copied') : false,
      toast: document.getElementById('toast-message').textContent
    };
  });
  const vtpl20Ok = vtpl20Before.textureMask
    && JSON.stringify(vtpl20Before.pills) === JSON.stringify([['author', 'Lucivo Design Team'], ['date', '2026-11-08'], ['stages', '5 SECTIONS'], ['figures', '1 FIGURE']])
    && vtpl20Before.codeLang === 'JS' && vtpl20Before.caretMask && vtpl20Before.copyLabelBefore === 'Copy'
    && vtpl20LightCode.bgLum > 0.7 && vtpl20LightCode.ratio >= 7
    && vtpl20DarkCode.preBg === 'rgb(15, 23, 42)' && vtpl20DarkCode.preColor === 'rgb(226, 232, 240)'
    && vtpl20After.copyLabelAfter === 'Copied' && vtpl20After.isCopied && /コードをクリップボードにコピー/.test(vtpl20After.toast);
  record('TC-VISUAL-034', vtpl20Ok, JSON.stringify({ vtpl20Before, vtpl20LightCode, vtpl20DarkCode, vtpl20After }));

  // TC-VISUAL-045 コードブロックのテーマ連動シンタックスハイライト（FR-I18N-001, DTP-VTPL-038, #330）
  const SYNTAX_TEST_MD = [
    '# シンタックスハイライト確認',
    '',
    '## 1. TypeScript / JSON / HTML',
    '',
    '```typescript',
    '// サンプル関数',
    'export async function computeScore(items: Item[], scale = 1.5): Promise<number> {',
    '  const label = "Lucivo";',
    '  return items.length * scale;',
    '}',
    '```',
    '',
    '```json',
    '{"name": "lucivo", "version": 1, "active": true}',
    '```',
    '',
    '```html',
    '<!-- コメント -->',
    '<section class="slab" data-id="01">Hello</section>',
    '```'
  ].join('\n');

  await selectVisualStyle(page, 'shapes');
  await setDocument(page, SYNTAX_TEST_MD);
  await waitFrames(page, 2);

  const inspectSyntaxColors = selector => page.evaluate(sel => {
    const root = document.querySelector(sel);
    const codes = Array.from(root.querySelectorAll('pre > code'));
    const tsCode = codes[0];
    const jsonCode = codes[1];
    const htmlCode = codes[2];
    const colorOf = (el, cls) => {
      const sp = el ? el.querySelector(`.${cls}`) : null;
      return sp ? getComputedStyle(sp).color : '';
    };
    return {
      tsText: tsCode ? tsCode.textContent.trim() : '',
      tsHasKw: Boolean(tsCode && tsCode.querySelector('.hl-kw')),
      tsHasFn: Boolean(tsCode && tsCode.querySelector('.hl-fn')),
      tsHasStr: Boolean(tsCode && tsCode.querySelector('.hl-str')),
      tsHasNum: Boolean(tsCode && tsCode.querySelector('.hl-num')),
      tsHasCmt: Boolean(tsCode && tsCode.querySelector('.hl-cmt')),
      tsHasType: Boolean(tsCode && tsCode.querySelector('.hl-type')),
      jsonHasAttr: Boolean(jsonCode && jsonCode.querySelector('.hl-attr')),
      jsonHasStr: Boolean(jsonCode && jsonCode.querySelector('.hl-str')),
      jsonHasNum: Boolean(jsonCode && jsonCode.querySelector('.hl-num')),
      htmlHasKw: Boolean(htmlCode && htmlCode.querySelector('.hl-kw')),
      htmlHasAttr: Boolean(htmlCode && htmlCode.querySelector('.hl-attr')),
      htmlHasCmt: Boolean(htmlCode && htmlCode.querySelector('.hl-cmt')),
      kwColor: colorOf(tsCode, 'hl-kw'),
      strColor: colorOf(tsCode, 'hl-str'),
      numColor: colorOf(tsCode, 'hl-num'),
      cmtColor: colorOf(tsCode, 'hl-cmt'),
      fnColor: colorOf(tsCode, 'hl-fn'),
      baseColor: tsCode ? getComputedStyle(tsCode).color : ''
    };
  }, selector);

  const shapesLightSyntax = await inspectSyntaxColors('#visual-stage-container');
  await selectVisualStyle(page, 'circles');
  await waitRendered(page);
  const circlesLightSyntax = await inspectSyntaxColors('#visual-stage-container');
  await setMode(page, { style: 'circles', appearance: 'dark' });
  await waitFrames(page, 2);
  const circlesDarkSyntax = await inspectSyntaxColors('#visual-stage-container');
  await setMode(page, { style: 'std', appearance: 'light' });
  await waitFrames(page, 2);
  const fastLightSyntax = await inspectSyntaxColors('#standard-doc-container');

  // 元の SHOWCASE_EXT_MD に戻して後続テストへ影響させない
  await setMode(page, { style: 'shapes', appearance: 'light' });
  await setDocument(page, SHOWCASE_EXT_MD);
  await waitFrames(page, 2);

  const vtpl39Ok = shapesLightSyntax.tsHasKw && shapesLightSyntax.tsHasFn && shapesLightSyntax.tsHasStr
    && shapesLightSyntax.tsHasNum && shapesLightSyntax.tsHasCmt && shapesLightSyntax.tsHasType
    && shapesLightSyntax.jsonHasAttr && shapesLightSyntax.jsonHasStr && shapesLightSyntax.jsonHasNum
    && shapesLightSyntax.htmlHasKw && shapesLightSyntax.htmlHasAttr && shapesLightSyntax.htmlHasCmt
    // トークン種類ごとに異なる色が塗られ、単色ではないこと
    && new Set([shapesLightSyntax.kwColor, shapesLightSyntax.strColor, shapesLightSyntax.numColor, shapesLightSyntax.cmtColor, shapesLightSyntax.fnColor]).size >= 4
    // Visual モードのテーマ（shapes -> circles）切替、および Light -> Dark 切替でキーワード色が連動して変わること
    && shapesLightSyntax.kwColor !== circlesLightSyntax.kwColor
    && circlesLightSyntax.kwColor !== circlesDarkSyntax.kwColor
    // 高速モードでもシンタックスハイライトが効いていること
    && fastLightSyntax.tsHasKw && fastLightSyntax.kwColor !== fastLightSyntax.strColor;
  record('TC-VISUAL-045', vtpl39Ok, JSON.stringify({ shapesLightSyntax, circlesLightSyntax, circlesDarkSyntax, fastLightSyntax }));

  // TC-VISUAL-036 数式の補足グラフとラスター画像変換（FR-VISUAL-012, DD-VISUAL-090〜094）
  const MATH_PLOT_TEST_MD = [
    '## 1. 数式の補足グラフ（インラインとブロック）',
    '',
    'インライン数式の正弦波 $y = \\sin(x)$ と二次関数 $f(x) = x^2 - 4x + 3$ には補足グラフが併記され、定数式 $E = mc^2$ は数式のみのまま表示されます。',
    '',
    '$$',
    '\\begin{aligned}',
    'y &= e^{-0.3x}\\sin(2x) \\\\',
    'y &= e^{-0.3x} \\\\',
    'y &= -e^{-0.3x}',
    '\\end{aligned}',
    '$$',
    '',
    '$$',
    'f(x) = \\frac{\\sin(x)}{x} \\quad (-4\\pi \\le x \\le 4\\pi)',
    '$$',
    '',
    '$$',
    '\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}',
    '$$',
    ''
  ].join('\n');

  await selectVisualStyle(page, 'shapes');
  await setDocument(page, MATH_PLOT_TEST_MD);
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await page.waitForFunction(() => document.querySelectorAll('#visual-stage-container img.vs-math-plot-img').length === 4);
  await waitFrames(page, 2);

  const mathPlotVisual = await page.evaluate(() => {
    const root = document.getElementById('visual-stage-container');
    const allMath = Array.from(root.querySelectorAll('.lucivo-math'));
    const inlinePlots = Array.from(root.querySelectorAll('.lucivo-math.is-inline-plot'));
    const blockPlots = Array.from(root.querySelectorAll('.lucivo-math.is-block-plot'));
    const plainMath = allMath.filter(el => !el.classList.contains('has-math-plot'));
    const checkImg = el => {
      const img = el.querySelector('img.vs-math-plot-img');
      const formula = el.querySelector('.vs-math-formula .katex');
      if (!img || !formula) return null;
      const fr = formula.getBoundingClientRect();
      const ir = img.getBoundingClientRect();
      return {
        isPng: /^data:image\/png;base64,/.test(img.getAttribute('src') || ''),
        srcLen: (img.getAttribute('src') || '').length,
        complete: img.complete,
        naturalW: img.naturalWidth,
        naturalH: img.naturalHeight,
        sideBySide: ir.left >= fr.right - 2,
        srcHead: (img.getAttribute('src') || '').slice(0, 120)
      };
    };
    return {
      totalMath: allMath.length,
      inlineCount: inlinePlots.length,
      blockCount: blockPlots.length,
      plainCount: plainMath.length,
      plainNoImg: plainMath.every(el => !el.querySelector('img') && !!el.querySelector('.katex')),
      inlines: inlinePlots.map(checkImg),
      blocks: blockPlots.map(checkImg)
    };
  });

  // 高速モードに切り替えると、ラスター画像は出ず通常の数式のみになる
  await page.click('#btn-mode-fast');
  await waitRendered(page);
  const mathPlotStandard = await page.evaluate(() => {
    const root = document.getElementById('standard-doc-container');
    return {
      totalMath: root.querySelectorAll('.lucivo-math .katex').length,
      plotImgs: root.querySelectorAll('img.vs-math-plot-img, .has-math-plot').length
    };
  });

  // 再度 Visualモードに切り替えて別スタイル（circles）を選ぶと、ラスター画像の配色（Data URL）が切り替わる
  await page.click('#btn-visual-mode');
  await waitRendered(page);
  const firstSrcShapes = await page.evaluate(() => {
    const img = document.querySelector('#visual-stage-container .lucivo-math.is-block-plot img.vs-math-plot-img');
    return img ? img.getAttribute('src') : '';
  });
  const plotSlab = page.locator('#visual-stage-container .exhibition-slab').first();
  await captureShot(plotSlab, 'vtpl-math-raster-plot.png');

  await selectVisualStyle(page, 'circles');
  await waitRendered(page);
  const firstSrcCircles = await page.evaluate(() => {
    const img = document.querySelector('#visual-stage-container .lucivo-math.is-block-plot img.vs-math-plot-img');
    return img ? img.getAttribute('src') : '';
  });

  // 区分的関数（cases）・立方根・底付き対数・床関数・max/min・asinh・erf・sigmoid の拡充確認（#527）
  const MATH_PLOT_EXTRA_MD = [
    '## 2. 拡充記法の確認',
    '',
    'インラインの底付き対数 $y = \\log_2(x)$、床関数 $y = \\lfloor x \\rfloor$、最大値 $y = \\max(0, x)$ と除外式 $y = x_{n+1}$。',
    '',
    '$$',
    'f(x) = \\begin{cases} x^2 & x \\ge 0 \\\\ -x & x < 0 \\end{cases}',
    '$$',
    '',
    '$$',
    'y = \\begin{cases} 1 & x \\ge 0 \\\\ 0 & \\text{otherwise} \\end{cases}',
    '$$',
    '',
    '$$',
    'y = \\sqrt[3]{x}',
    '$$',
    '',
    '$$',
    'y = \\operatorname{asinh}(x)',
    '$$',
    '',
    '$$',
    'y = \\operatorname{erf}(x)',
    '$$',
    '',
    '$$',
    'y = \\operatorname{sigmoid}(x)',
    '$$',
    ''
  ].join('\n');

  await setDocument(page, MATH_PLOT_EXTRA_MD);
  await page.waitForFunction(() => document.querySelectorAll('#visual-stage-container img.vs-math-plot-img').length === 9, null, { timeout: 15000 });
  const extraStats = await page.evaluate(() => {
    const root = document.getElementById('visual-stage-container');
    const all = Array.from(root.querySelectorAll('.lucivo-math'));
    const inlines = Array.from(root.querySelectorAll('.lucivo-math.is-inline-plot img.vs-math-plot-img'));
    const blocks = Array.from(root.querySelectorAll('.lucivo-math.is-block-plot img.vs-math-plot-img'));
    const plain = all.filter(el => !el.classList.contains('has-math-plot'));
    return {
      total: all.length,
      inlines: inlines.length,
      blocks: blocks.length,
      plain: plain.length,
      allComplete: [...inlines, ...blocks].every(img => img.complete && img.naturalWidth > 100)
    };
  });

  const vtpl25Ok = mathPlotVisual.totalMath === 6
    && mathPlotVisual.inlineCount === 2
    && mathPlotVisual.blockCount === 2
    && mathPlotVisual.plainCount === 2
    && mathPlotVisual.plainNoImg
    && mathPlotVisual.inlines.every(r => r && r.isPng && r.complete && r.naturalW === 312 && r.naturalH === 168 && r.sideBySide)
    && mathPlotVisual.blocks.every(r => r && r.isPng && r.complete && r.naturalW === 680 && r.naturalH === 400 && r.sideBySide)
    && mathPlotStandard.totalMath === 6
    && mathPlotStandard.plotImgs === 0
    && firstSrcShapes.length > 500
    && firstSrcCircles.length > 500
    && firstSrcShapes !== firstSrcCircles
    && extraStats.total === 10
    && extraStats.inlines === 3
    && extraStats.blocks === 6
    && extraStats.plain === 1
    && extraStats.allComplete;
  record('TC-VISUAL-036', vtpl25Ok, JSON.stringify({ mathPlotVisual, mathPlotStandard, styleChanged: firstSrcShapes !== firstSrcCircles, extraStats }));

  // TC-VISUAL-037 Visual モードの組版ディティール（見出し折り返し・標準リスト装飾・複数リスト並列グリッド）
  const detailsMd = [
    '# 組版ディティール確認',
    '',
    '## 【文書量比較】箇条書きの項目数・文字量が多い場合（標準リストへの自動切替）',
    '',
    '長文リストは標準リストで表示されます。',
    '',
    '- 項目1: 自動フォールバックの確認用長文アイテムです',
    '- 項目2: 自動フォールバックの確認用長文アイテムです',
    '- 項目3: 自動フォールバックの確認用長文アイテムです',
    '- 項目4: 自動フォールバックの確認用長文アイテムです',
    '- 項目5: 自動フォールバックの確認用長文アイテムです',
    '- 項目6: 自動フォールバックの確認用長文アイテムです',
    '- 項目7: 自動フォールバックの確認用長文アイテムです',
    '',
    '## リスト',
    '',
    '- 箇条書き',
    '  - 入れ子の箇条書き',
    '- 箇条書き2',
    '',
    '1. 番号付きリスト',
    '2. 番号付きリスト2',
    '',
    '- [x] 完了したタスク',
    '- [ ] 未完了のタスク'
  ].join('\n');
  await setDocument(page, detailsMd);
  const vtpl26 = await page.evaluate(() => {
    const coverTitle = document.querySelector('#visual-stage-container .vs-cover-title');
    const slabs = document.querySelectorAll('#visual-stage-container .exhibition-slab');
    const h2 = slabs[0] ? slabs[0].querySelector('h2') : null;
    const h2Cs = h2 ? getComputedStyle(h2) : null;
    const p = slabs[0] ? slabs[0].querySelector('p') : null;
    const pCs = p ? getComputedStyle(p) : null;
    const fallbackUl = slabs[0] ? slabs[0].querySelector('ul') : null;
    const li = fallbackUl ? fallbackUl.querySelector('li') : null;
    const listSlab = slabs[1];
    const cards = listSlab ? Array.from(listSlab.querySelectorAll('.vs-list-grid > .vs-list-card')) : [];
    const cardTops = cards.map(c => Math.round(c.getBoundingClientRect().top));
    const sameRow = cardTops.length === 3 && Math.max(...cardTops) - Math.min(...cardTops) <= 4;
    const stdOl = listSlab ? listSlab.querySelector('ol') : null;
    const chk = listSlab ? listSlab.querySelector('input[type="checkbox"]') : null;
    return {
      wordBreak: h2Cs ? h2Cs.wordBreak : '',
      textWrap: h2Cs ? h2Cs.textWrap : '',
      coverPalt: coverTitle ? /"palt"/.test(getComputedStyle(coverTitle).fontFeatureSettings) : false,
      h2Palt: h2Cs ? /"palt"/.test(h2Cs.fontFeatureSettings) : false,
      pPalt: pCs ? /"palt"/.test(pCs.fontFeatureSettings) : true,
      pTextWrap: pCs ? pCs.textWrap : '',
      liTextWrap: li ? getComputedStyle(li).textWrap : '',
      fallbackListStyle: fallbackUl ? getComputedStyle(fallbackUl).listStyleType : '',
      olListStyle: stdOl ? getComputedStyle(stdOl).listStyleType : '',
      chkAppearance: chk ? getComputedStyle(chk).appearance : '',
      cardCount: cards.length,
      sameRow
    };
  });
  const vtpl26Ok = (isWebKit ? vtpl26.wordBreak === 'normal' : vtpl26.wordBreak === 'auto-phrase') && vtpl26.textWrap === 'balance'
    && vtpl26.coverPalt && vtpl26.h2Palt && !vtpl26.pPalt
    && vtpl26.pTextWrap === 'pretty' && vtpl26.liTextWrap === 'pretty'
    && vtpl26.fallbackListStyle === 'none' && vtpl26.olListStyle === 'none'
    && vtpl26.chkAppearance === 'none' && vtpl26.cardCount === 3 && vtpl26.sameRow;
  record('TC-VISUAL-037', vtpl26Ok, JSON.stringify(vtpl26));

  // TC-VISUAL-039 要点カード型の主役カード修飾（FR-VISUAL-009, DD-VISUAL-023, DTP-VTPL-031, RGH-149）
  const FEATURED_TEST_MD = [
    '# 主役カード確認',
    '',
    '## 1. 単一主役カード',
    '',
    '- **軽快**: 高速モードはミリ秒単位でプレビューします',
    '- ★ **展示品質**: Visualモードは大画面での講演に耐える品格を提供します',
    '- **記法そのまま**: プレーンな Markdown だけで美しく組版されます',
    '',
    '## 2. 複数主役とKPI共存',
    '',
    '- **★ 第一主役**: 太字の中に記号を置いた指定',
    '- ★ **99.9%**: 稼働率を誇るKPI主役カード',
    '- ★ 第三主役: 太字のない通常の箇条書きの主役指定',
    '- 通常項目: 主役ではない通常の脇役カード',
    ''
  ].join('\n');

  await selectVisualStyle(page, 'shapes');
  await setDocument(page, FEATURED_TEST_MD);
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await waitFrames(page, 2);

  const vtpl30Visual = await page.evaluate(() => {
    const slabs = document.querySelectorAll('#visual-stage-container .exhibition-slab');
    const s1 = slabs[0];
    const s2 = slabs[1];
    const s1Items = Array.from(s1.querySelectorAll('.vs-points > li'));
    const s2Items = Array.from(s2.querySelectorAll('.vs-points > li'));

    // スラブ1の判定
    const s1Featured = s1Items.map(li => li.classList.contains('vs-point-featured'));
    const s1TitleTexts = s1Items.map(li => {
      const t = li.querySelector('.vs-point-title');
      return t ? t.textContent.trim() : '';
    });
    const s1NoStarInText = s1Items.every(li => !/[★☆]/.test(li.textContent));
    const s1FeaturedCs = s1Items[1] ? getComputedStyle(s1Items[1]) : null;
    const s1FeaturedTitleCs = s1Items[1] ? getComputedStyle(s1Items[1].querySelector('.vs-point-title')) : null;

    // スラブ2の判定
    const s2Featured = s2Items.map(li => li.classList.contains('vs-point-featured'));
    const s2Metric = s2Items.map(li => li.classList.contains('vs-metric-item'));
    const s2NoStarInText = s2Items.every(li => !/[★☆]/.test(li.textContent));
    const s2Texts = s2Items.map(li => li.textContent);
    const s2KpiValueCs = s2Items[1] ? getComputedStyle(s2Items[1].querySelector('.vs-point-title.vs-metric-value')) : null;

    return {
      s1Count: s1Items.length,
      s1Featured,
      s1TitleTexts,
      s1NoStarInText,
      s1FeaturedColor: s1FeaturedCs ? s1FeaturedCs.color : '',
      s1FeaturedTitleColor: s1FeaturedTitleCs ? s1FeaturedTitleCs.color : '',
      s1FeaturedBg: s1FeaturedCs ? s1FeaturedCs.backgroundColor : '',
      s2Count: s2Items.length,
      s2Featured,
      s2Metric,
      s2NoStarInText,
      s2Texts,
      s2KpiValueColor: s2KpiValueCs ? s2KpiValueCs.color : '',
      s2KpiBg: s2Items[1] ? getComputedStyle(s2Items[1]).backgroundColor : ''
    };
  });

  // ゲラ用スクリーンショット
  const s1Locator = page.locator('#visual-stage-container .exhibition-slab:not(.is-continuation)').nth(0);
  await captureShot(s1Locator, 'vtpl-featured-card.png');
  const s2Locator = page.locator('#visual-stage-container .exhibition-slab:not(.is-continuation)').nth(1);
  await captureShot(s2Locator, 'vtpl-featured-multiple-kpi.png');

  // 高速モードでの検証
  await page.click('#btn-mode-fast');
  await waitRendered(page);
  const vtpl30Fast = await page.evaluate(() => {
    const featuredCount = document.querySelectorAll('.vs-point-featured').length;
    const allText = document.getElementById('standard-doc-container').textContent;
    const starMatches = allText.match(/[★☆]/g) || [];
    return {
      featuredCount,
      starCount: starMatches.length
    };
  });

  // 主役カードの文字色は背景色に応じて自動選択される（#404）。固定の白ではなく、背景に対して WCAG の 4.5:1 以上あることを確かめる
  const luminanceOf = (css) => {
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(css || '');
    if (!m) return NaN;
    const [r, g, b] = [m[1], m[2], m[3]].map(v => {
      const c = Number(v) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrastOf = (fg, bg) => {
    const a = luminanceOf(fg);
    const b = luminanceOf(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  vtpl30Visual.s1Contrast = contrastOf(vtpl30Visual.s1FeaturedColor, vtpl30Visual.s1FeaturedBg);
  vtpl30Visual.s1TitleContrast = contrastOf(vtpl30Visual.s1FeaturedTitleColor, vtpl30Visual.s1FeaturedBg);
  vtpl30Visual.s2KpiContrast = contrastOf(vtpl30Visual.s2KpiValueColor, vtpl30Visual.s2KpiBg);

  const vtpl30Ok = vtpl30Visual.s1Count === 3
    && JSON.stringify(vtpl30Visual.s1Featured) === JSON.stringify([false, true, false])
    && vtpl30Visual.s1TitleTexts[1] === '展示品質'
    && vtpl30Visual.s1NoStarInText
    && vtpl30Visual.s1Contrast >= 4.5
    && vtpl30Visual.s1TitleContrast >= 4.5
    && vtpl30Visual.s2Count === 4
    && JSON.stringify(vtpl30Visual.s2Featured) === JSON.stringify([true, true, true, false])
    && vtpl30Visual.s2Metric[1] === true
    && vtpl30Visual.s2NoStarInText
    && vtpl30Visual.s2KpiContrast >= 4.5
    && vtpl30Fast.featuredCount === 0
    && vtpl30Fast.starCount === 4;

  record('TC-VISUAL-039', vtpl30Ok, JSON.stringify({ vtpl30Visual, vtpl30Fast }));

  // TC-VISUAL-040 アンビエント・グラデーション＆有機的揺らぎ演出（FR-VISUAL-013, DD-VISUAL-041, DD-VISUAL-024, DTP-VTPL-096, #202）
  const AMBIENT_TEST_MD = [
    '---',
    'title: Lucivo Ambient Stage Showcase',
    'description: 半透明・すりガラス・水・光・炎・日光の多層グラデーションと有機的揺らぎ表現の検証',
    'tags: [Ambient, Glass, Organic, Light]',
    '---',
    '',
    '## 1. 要点カードと主役カードのガラス反射',
    '',
    '- **すりガラス拡散**: 柔らかな半透明ベールとエッジハイライトを重ねます',
    '- ★ **主役カードの光彩**: 色ベタの主役カードに斜めガラスシアーと立体光彩を添えます',
    '- **可読性の維持**: 文字のコントラスト比と印刷時の視認性を損ないません',
    '',
    '## 2. ステートメントと光だまり',
    '',
    '> 静かな紙面に、光と水と風の揺らぎを。',
    '>',
    '> — Lucivo Visual Stage',
    ''
  ].join('\n');

  await page.click('#btn-visual-mode');
  await selectVisualStyle(page, 'shapes');
  await setDocument(page, AMBIENT_TEST_MD);
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await waitFrames(page, 2);

  // 1) 初期状態（既定 OFF）の確認
  const ambientDefaultOff = await page.evaluate(() => {
    const chk = document.getElementById('setting-ambient-effects');
    const wrap = document.querySelector('#visual-stage-container .exhibition-wrap');
    const slab = document.querySelector('#visual-stage-container .exhibition-slab');
    const beforeContent = slab ? getComputedStyle(slab, '::before').content : '';
    return {
      checked: chk ? chk.checked : null,
      htmlClass: document.documentElement.classList.contains('has-ambient-effects'),
      wrapClass: wrap ? wrap.classList.contains('has-ambient-effects') : null,
      slabBeforeNone: beforeContent === 'none' || beforeContent === '""' && parseFloat(getComputedStyle(slab, '::before').opacity) === 0
    };
  });

  // 2) その他モーダルを開いて ON に切り替え
  await page.click('#btn-open-settings');
  await waitFrames(page, 2);
  await page.check('#setting-ambient-effects');
  await page.click('#btn-close-settings');
  await waitFrames(page, 2);

  const styleMasks = {};
  for (const st of VISUAL_STYLES) {
    await selectVisualStyle(page, st);
    await waitFrames(page, 2);
    styleMasks[st] = await page.evaluate(() => {
      const slab = document.querySelector('#visual-stage-container .exhibition-slab');
      if (!slab) return '';
      const s = getComputedStyle(slab, '::before');
      return (s.maskImage && s.maskImage !== 'none' ? s.maskImage : s.webkitMaskImage) || '';
    });
    if (st === 'shapes' || st === 'editorial') {
      await captureShot(page.locator('#visual-stage-container .exhibition-wrap'), `vtpl-ambient-${st}-light.png`);
    }
  }

  await selectVisualStyle(page, 'shapes');
  await waitFrames(page, 2);
  const ambientOnState = await page.evaluate(() => {
    const wrap = document.querySelector('#visual-stage-container .exhibition-wrap');
    const hero = document.querySelector('#visual-stage-container .exhibition-hero.vs-cover');
    const slab = document.querySelector('#visual-stage-container .exhibition-slab');
    const quote = document.querySelector('#visual-stage-container blockquote.vs-quote');
    const heroAfter = hero ? getComputedStyle(hero, '::after') : null;
    const heroMask = heroAfter ? ((heroAfter.maskImage && heroAfter.maskImage !== 'none' ? heroAfter.maskImage : heroAfter.webkitMaskImage) || '') : '';
    const quoteCs = quote ? getComputedStyle(quote) : null;
    const quoteFilter = quoteCs ? (quoteCs.backdropFilter || quoteCs.webkitBackdropFilter || 'none') : '';
    const quoteBgImg = quoteCs ? (quoteCs.backgroundImage || 'none') : 'none';
    return {
      htmlClass: document.documentElement.classList.contains('has-ambient-effects'),
      wrapClass: wrap ? wrap.classList.contains('has-ambient-effects') : false,
      storage: localStorage.getItem('lucivo:ambient-effects'),
      heroSheerMask: /backdrop-light-sweep-foreground\.svg/.test(heroMask),
      heroBlend: heroAfter ? heroAfter.mixBlendMode : '',
      slabIsolation: slab ? getComputedStyle(slab).isolation : '',
      quoteStaticVeil: quoteFilter === 'none' && quoteBgImg !== 'none',
      quoteBorderLeft: quoteCs ? parseFloat(quoteCs.borderLeftWidth) : -1
    };
  });

  // Dark モードでのゲラ撮影
  await setMode(page, { style: 'shapes', appearance: 'dark' });
  await captureShot(page.locator('#visual-stage-container .exhibition-wrap'), 'vtpl-ambient-shapes-dark.png');
  await setMode(page, { style: 'shapes', appearance: 'light' });

  // 3) OFF に戻して解除を確認
  await page.click('#btn-open-settings');
  await waitFrames(page, 2);
  await page.uncheck('#setting-ambient-effects');
  await page.click('#btn-close-settings');
  await waitFrames(page, 2);

  const ambientOffAfter = await page.evaluate(() => ({
    htmlClass: document.documentElement.classList.contains('has-ambient-effects'),
    wrapClass: document.querySelector('#visual-stage-container .exhibition-wrap')?.classList.contains('has-ambient-effects') || false,
    storage: localStorage.getItem('lucivo:ambient-effects')
  }));

  const vtpl31Ok = ambientDefaultOff.checked === false
    && !ambientDefaultOff.htmlClass
    && !ambientDefaultOff.wrapClass
    && ambientDefaultOff.slabBeforeNone
    && ambientOnState.htmlClass
    && ambientOnState.wrapClass
    && ambientOnState.storage === '1'
    && ambientOnState.heroSheerMask
    && ambientOnState.heroBlend === 'soft-light'
    && ambientOnState.slabIsolation === 'isolate'
    && ambientOnState.quoteStaticVeil
    && ambientOnState.quoteBorderLeft === 0
    && /organic-light-bleed\.svg/.test(styleMasks.shapes)
    && /organic-water-undulation\.svg/.test(styleMasks.cards)
    && /organic-flame-flicker\.svg/.test(styleMasks.circles)
    && /organic-sunlight-komorebi-soft\.svg/.test(styleMasks.editorial)
    // 新しい 3 スタイル（DTP-003）: スイスは揺らぎの幕を出さず、シンセウェイヴは地平線のグリッド、アールデコは扇を幕で薄める
    && /linear-gradient/.test(styleMasks.synthwave)
    && /radial-gradient/.test(styleMasks.deco)
    && !ambientOffAfter.htmlClass
    && !ambientOffAfter.wrapClass
    && ambientOffAfter.storage === '0';

  record('TC-VISUAL-040', vtpl31Ok, JSON.stringify({ ambientDefaultOff, ambientOnState, styleMasks: Object.keys(styleMasks).reduce((a, k) => ({ ...a, [k]: /organic-[a-z-]+/.exec(styleMasks[k])?.[0] || '' }), {}), ambientOffAfter }));

  // TC-VISUAL-041 章番号の透かしあしらい（#217）
  const readWatermark = () => page.evaluate(() => {
    const slab = document.querySelector('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-no]');
    const cs = slab ? getComputedStyle(slab, '::after') : null;
    const h2 = slab ? slab.querySelector('h2') : null;
    return cs ? {
      no: slab.getAttribute('data-stage-no'),
      content: cs.content,
      position: cs.position,
      zIndex: cs.zIndex,
      h2ZIndex: h2 ? getComputedStyle(h2).zIndex : null,
      pointerEvents: cs.pointerEvents,
      userSelect: cs.userSelect,
      fontSize: parseFloat(cs.fontSize),
      opacity: parseFloat(cs.opacity)
    } : null;
  });
  await setMode(page, { style: 'shapes', appearance: 'light' });
  const wmLight = await readWatermark();
  await setMode(page, { style: 'shapes', appearance: 'dark' });
  const wmDark = await readWatermark();
  const wmOk = Boolean(wmLight && wmDark
    && wmLight.content.includes(wmLight.no)
    && wmLight.position === 'absolute'
    && wmLight.zIndex === '0'
    && wmLight.pointerEvents === 'none'
    && wmLight.userSelect === 'none'
    && wmLight.fontSize >= 72
    && wmLight.opacity > 0.03 && wmLight.opacity <= 0.1
    && wmDark.opacity > wmLight.opacity && wmDark.opacity <= 0.12);
  record('TC-VISUAL-041', wmOk, JSON.stringify({ wmLight, wmDark }));

  // TC-VISUAL-042 表の評価記号バッジ化（#215）
  const badgeMd = [
    '# 比較表', '',
    '## 機能比較', '',
    '| 項目 | A案 | B案 | C案 |',
    '| :--- | :-: | :-: | :--- |',
    '| 速度 | ○ | × | △ |',
    '| 安定 | ◎ | ✓ | ✗ |',
    '| 汎用 | ◯ | そのまま | — |',
    '| 備考 | ○（注記あり） | そのまま | — |'
  ].join('\n');
  await setMode(page, { style: 'shapes', appearance: 'light' });
  await setDocument(page, badgeMd);
  const readBadges = () => page.evaluate(() => {
    const badges = Array.from(document.querySelectorAll('#visual-stage-container .vs-symbol-badge')).map(el => {
      const cs = getComputedStyle(el);
      return {
        text: el.textContent,
        kind: el.getAttribute('data-vs-badge'),
        radius: parseFloat(cs.borderRadius),
        borderWidth: parseFloat(cs.borderTopWidth),
        bg: cs.backgroundColor,
        color: cs.color
      };
    });
    const noteCell = Array.from(document.querySelectorAll('#visual-stage-container td')).find(td => td.textContent.includes('注記あり'));
    return { badges, noteHasBadge: Boolean(noteCell && noteCell.querySelector('.vs-symbol-badge')) };
  });
  const badgeLight = await readBadges();
  await page.evaluate(() => document.querySelector('#tone-menu .tone-menu-item[data-tone-id="cobalt-workshop"]')?.click());
  const badgeTone = await readBadges();
  await page.evaluate(() => document.querySelector('#tone-menu .tone-menu-item[data-tone-id="default"]')?.click());
  await setMode(page, { style: 'shapes', appearance: 'dark' });
  const badgeDark = await readBadges();
  await setMode(page, { style: 'std', appearance: 'light' });
  const badgeFastCount = await page.evaluate(() => document.querySelectorAll('#standard-doc-container .vs-symbol-badge').length);
  const badgeOk = badgeLight.badges.length === 7
    && badgeLight.badges.map(b => `${b.text}:${b.kind}`).join(',') === '○:good,×:bad,△:warn,◎:good,✓:good,✗:bad,◯:good'
    && badgeLight.badges.every(b => b.radius > 0 && b.radius <= 12 && b.borderWidth === 0)
    && !badgeLight.noteHasBadge
    && badgeTone.badges[0].bg !== badgeLight.badges[0].bg
    && badgeTone.badges[0].color !== badgeLight.badges[0].color
    && badgeDark.badges.length === 7
    && badgeDark.badges[0].bg !== badgeLight.badges[0].bg
    && badgeFastCount === 0;
  record('TC-VISUAL-042', badgeOk, JSON.stringify({ badgeLight: { count: badgeLight.badges.length, noteHasBadge: badgeLight.noteHasBadge, sample: badgeLight.badges[0] }, badgeToneSample: badgeTone.badges[0], badgeDarkSample: badgeDark.badges[0], badgeFastCount }));

  // TC-VISUAL-043 長い標準章の 2 段組み（FR-VISUAL-014, DD-VISUAL-059, #233, #263, #352）
  const longPara = 'これは本文が長い標準章の段組み表示を検証するための日本語の段落です。広い画面では 2 段組みに切り替えて 1 行を短くし、左右の視線移動を減らして読みやすくします。'.repeat(2);
  const twoColMd = [
    '# 2 段組みのテスト',
    '',
    '## 第 1 章 長文の章',
    '',
    longPara,
    '',
    longPara,
    '',
    '```js',
    'const twoColumns = true;',
    '```',
    '',
    '$$s_{\\text{fit}} = \\min\\left(\\frac{W_{\\text{avail}}}{W_{\\text{svg}}},\\; \\frac{H_{\\text{avail}}}{H_{\\text{svg}}},\\; 1.0\\right) \\cdot \\alpha_{\\text{margin}} + \\beta_{\\text{offset}} + \\gamma_{\\text{scale}}$$',
    '',
    longPara,
    '',
    longPara,
    '',
    '## 第 2 章 短い章',
    '',
    '短い導入の段落です。',
    '',
    'もう一つの短い段落です。',
    '',
    '## 第 3 章 列の多い表を含む長文の章',
    '',
    longPara,
    '',
    longPara,
    '',
    longPara,
    '',
    '| No. | トーン名 | ID | 区分 | 技法 | 印象 | パレット |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    '| 1 | 朝霧 | `morning-mist` | 淡い | トーンオントーン | 静かな朝の空気 | `#E9EFF4` `#51505D` |',
    '',
    '## 第 4 章 列の少ない表を含む長文の章',
    '',
    longPara,
    '',
    longPara,
    '',
    longPara,
    '',
    '| 項目 | 値 |',
    '| --- | --- |',
    '| 間隔 | 広め |'
  ].join('\n');
  await setMode(page, { style: 'shapes', appearance: 'light' });
  // 長文の CSS 2 段組み（.vs-two-col-body）は、縦スクロール（scroll）の広画面で使う。ページ区切り用途では解除する（DD-VISUAL-059, DD-VISUAL-109）
  await page.evaluate(() => document.querySelector('[data-layout-id="scroll"]').click());
  await setDocument(page, twoColMd);
  await page.waitForFunction(() => !!document.querySelector('#visual-stage-container .lucivo-math .katex'), null, { timeout: 10000 });
  const readTwoCol = () => page.evaluate(() => {
    const slabs = Array.from(document.querySelectorAll('#visual-stage-container .exhibition-slab'));
    const body = slabs[0]?.querySelector('.vs-two-col-body');
    const pre = body?.querySelector('pre');
    const math = body?.querySelector('.lucivo-math[data-display="true"]');
    const katex = math?.querySelector('.katex');
    const wideTableBody = slabs[2]?.querySelector('.vs-two-col-body');
    const narrowTableBody = slabs[3]?.querySelector('.vs-two-col-body');
    const narrowTableEl = narrowTableBody?.querySelector('table');
    const narrowTableWrap = narrowTableEl?.parentElement;
    return {
      longHasClass: slabs[0]?.classList.contains('vs-long-prose') ?? false,
      shortHasClass: slabs[1]?.classList.contains('vs-long-prose') ?? false,
      hasBody: !!body,
      columnCount: body ? getComputedStyle(body).columnCount : null,
      preColumnSpan: pre ? getComputedStyle(pre).columnSpan : null,
      mathColumnSpan: math ? getComputedStyle(math).columnSpan : null,
      mathFits: math && katex ? katex.scrollWidth <= math.clientWidth + 1 : false,
      mathClient: math ? math.clientWidth : 0,
      mathScroll: katex ? katex.scrollWidth : 0,
      mathScaled: katex ? katex.style.fontSize : '',
      wideTableHasClass: slabs[2]?.classList.contains('vs-has-wide-table') ?? false,
      wideTableColCount: wideTableBody ? getComputedStyle(wideTableBody).columnCount : null,
      narrowTableHasClass: slabs[3]?.classList.contains('vs-has-wide-table') ?? false,
      narrowTableColCount: narrowTableBody ? getComputedStyle(narrowTableBody).columnCount : null,
      narrowTableFits: narrowTableEl && narrowTableWrap ? narrowTableEl.scrollWidth <= narrowTableWrap.clientWidth + 1 : false
    };
  });
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await waitFrames(page, 2);
  const twoColWideCanvas = await readTwoCol();
  // #707: 1600px・Canvas・縦スクロールのまま別文書を開いた直後（リサイズ・誌面切替なし）でも幅広の表が即座に 1 段へ戻ること
  await setMode(page, { style: 'minimalism', appearance: 'light' });
  await setDocument(page, '# 仮文書\n\n短い本文。');
  await waitFrames(page, 1);
  await setDocument(page, twoColMd);
  await waitFrames(page, 2);
  const twoColImmediateOpen = await readTwoCol();
  await setMode(page, { style: 'shapes', appearance: 'light' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await waitFrames(page, 2);
  const twoColNarrowCanvas = await readTwoCol();
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.click('.view-mode-btn[data-view-mode="split"]');
  await waitFrames(page, 2);
  const twoColWideSplit = await readTwoCol();
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await page.emulateMedia({ media: 'print' });
  const twoColPrint = await readTwoCol();
  await page.emulateMedia({ media: null });
  await page.evaluate(() => document.querySelector('[data-layout-id="slide"]').click());
  await waitFrames(page, 2);
  await page.waitForFunction(() => !document.documentElement.dataset.pageFit, null, { timeout: 30000 });
  const twoColPaged = await readTwoCol();
  await setMode(page, { style: 'std', appearance: 'light' });
  const twoColFastCount = await page.evaluate(() => document.querySelectorAll('#standard-doc-container .vs-two-col-body').length);
  const twoColOk = twoColWideCanvas.longHasClass && !twoColWideCanvas.shortHasClass && twoColWideCanvas.hasBody
    && twoColWideCanvas.columnCount === '2' && twoColWideCanvas.preColumnSpan === 'none'
    && twoColWideCanvas.mathColumnSpan === 'none' && twoColWideCanvas.mathFits
    && twoColWideCanvas.wideTableHasClass && twoColWideCanvas.wideTableColCount === 'auto'
    && !twoColWideCanvas.narrowTableHasClass && twoColWideCanvas.narrowTableColCount === '2'
    && twoColWideCanvas.narrowTableFits
    && twoColImmediateOpen.wideTableHasClass && twoColImmediateOpen.wideTableColCount === 'auto'
    && !twoColImmediateOpen.narrowTableHasClass && twoColImmediateOpen.narrowTableColCount === '2'
    && twoColNarrowCanvas.columnCount === 'auto'
    && !twoColNarrowCanvas.wideTableHasClass
    && twoColWideSplit.columnCount === 'auto'
    && twoColPrint.columnCount === 'auto'
    && twoColPaged.columnCount === 'auto'
    && twoColFastCount === 0;
  record('TC-VISUAL-043', twoColOk, JSON.stringify({ twoColWideCanvas, twoColImmediateOpen, twoColNarrowCanvas, twoColWideSplit, twoColPrint, twoColPaged, twoColFastCount }));

  if (page.consoleErrors.length) record('TC-VISUAL-CONSOLE2', false, JSON.stringify(page.consoleErrors));
  await page.context().close();
}

// TC-VISUAL-024, 045(トーン): 全トーン × Light / Dark の視認性と配色連動
async function testVisualTones(browser) {
  const page = await openStagePage(browser, { layout: 'slide' });

  // TC-VISUAL-024 全トーン × Light / Dark の手順型視認性（#258）と Dark 背景・トーン調和（#260）
  await setMode(page, { style: 'shapes', appearance: 'light' });
  await setDocument(page, TONE_CHECK_MD);
  const toneIds = [
    'default',
    'coral-shallows', 'celadon-folio', 'poppy-mobile', 'parchment-sage',
    'vermilion-press', 'afterglow-neon', 'gilded-navy',
    'cotton-candy', 'spring-mist', 'lavender-apricot', 'dried-rose',
    'peach-blossom', 'lime-aqua-dune', 'lemon-meringue', 'lilac-snow',
    'cobalt-workshop', 'morning-window', 'blush-chambray', 'butterfly-sketch',
    'matcha-wagashi', 'terracotta-courtyard',
    'nordic-frost', 'sea-glass-shore', 'amber-sunset',
    'midnight-library', 'black-blossom', 'cyber-prism'
  ];
  const toneResults = [];
  const shotTargets = new Set(['midnight-library:light', 'amber-sunset:light', 'matcha-wagashi:light', 'default:dark', 'midnight-library:dark', 'amber-sunset:dark', 'matcha-wagashi:dark', 'default:light']);
  for (const appearance of ['light', 'dark']) {
    await setMode(page, { style: 'shapes', appearance });
    for (const tid of toneIds) {
      await page.evaluate(id => {
        const btn = document.querySelector(`#tone-menu .tone-menu-item[data-tone-id="${id}"]`);
        if (btn) btn.click();
      }, tid);
      try {
        await waitRendered(page);
      } catch (err) {
        const diag = await page.evaluate(() => ({
          status: document.getElementById('telemetry-status')?.textContent || '',
          tone: typeof state !== 'undefined' ? state.tone : null,
          appearance: typeof state !== 'undefined' ? state.appearance : null,
          gen: typeof runtime !== 'undefined' ? runtime.renderGeneration : null
        })).catch(e => ({ evalErr: String(e) }));
        throw new Error(`${err.message} (appearance=${appearance}, tid=${tid}, diag=${JSON.stringify(diag)}, consoleErrors=${JSON.stringify(page.consoleErrors)})`);
      }
      const metrics = await page.evaluate(() => {
        if (!window.__lucivoToneProbeCanvas) {
          const c = document.createElement('canvas');
          c.width = c.height = 1;
          window.__lucivoToneProbeCanvas = c;
        }
        const ctx = window.__lucivoToneProbeCanvas.getContext('2d', { willReadFrequently: true });
        const toRgb = (str, base = '#FFFFFF') => {
          ctx.fillStyle = base;
          ctx.fillRect(0, 0, 1, 1);
          ctx.fillStyle = str;
          ctx.fillRect(0, 0, 1, 1);
          return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
        };
        const lum = ([r, g, b]) => [r, g, b].map(v => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
        const ratio = (a, b) => {
          const l1 = lum(a), l2 = lum(b);
          return +(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
        };
        const slab = document.querySelector('#visual-stage-container .exhibition-slab:not(.is-continuation)[data-stage-id="01"]');
        const slabBg = getComputedStyle(slab).backgroundColor;
        const slabRgb = toRgb(slabBg);
        const items = Array.from(slab.querySelectorAll('.vs-steps > li'));
        const stepNumRatios = items.map(li => {
          const cs = getComputedStyle(li, '::before');
          return ratio(toRgb(cs.color, cs.backgroundColor), toRgb(cs.backgroundColor, slabBg));
        });
        const chevron = slab.querySelector('.vs-step-chevron');
        const chevronCs = chevron ? getComputedStyle(chevron) : null;
        const cometCs = getComputedStyle(slab.querySelector('.vs-steps'), '::after');
        const badge = slab.querySelector('.exhibition-num-badge');
        const badgeCs = badge ? getComputedStyle(badge) : null;
        const badgeRatio = badgeCs ? ratio(toRgb(badgeCs.color, badgeCs.backgroundColor), toRgb(badgeCs.backgroundColor, slabBg)) : 0;
        const chevronRatio = chevronCs ? ratio(toRgb(chevronCs.backgroundColor, slabBg), slabRgb) : 0;
        return {
          slabBg,
          stepNumRatios,
          minStepRatio: Math.min(...stepNumRatios),
          badgeRatio,
          chevronZ: chevronCs ? Number(chevronCs.zIndex) : 0,
          cometZ: Number(cometCs.zIndex || 0),
          chevronRatio
        };
      });
      if (shotTargets.has(`${tid}:${appearance}`)) {
        await captureShot(page.locator('#visual-stage-container .exhibition-wrap'), `vtpl-tone-${tid}-${appearance}.png`);
      }
      toneResults.push({ tone: tid, appearance, ...metrics });
    }
  }
  // トーンを default に戻す
  await page.evaluate(() => {
    const btn = document.querySelector('#tone-menu .tone-menu-item[data-tone-id="default"]');
    if (btn) btn.click();
  });
  await setMode(page, { style: 'shapes', appearance: 'light' });
  const darkSlabSet = new Set(toneResults.filter(r => r.appearance === 'dark' && r.tone !== 'default').map(r => r.slabBg));
  const toneBad = toneResults.filter(r =>
    r.minStepRatio < 4.5 || r.badgeRatio < 4.5 || r.chevronZ <= r.cometZ || r.chevronRatio < 2.2
  );
  record('TC-VISUAL-024', toneResults.length === toneIds.length * 2 && toneBad.length === 0 && darkSlabSet.size >= 15,
    JSON.stringify(toneBad.length ? { toneBad, darkSlabs: darkSlabSet.size } : { checked: toneResults.length, minStepAcrossAll: Math.min(...toneResults.map(r => r.minStepRatio)), minBadgeAcrossAll: Math.min(...toneResults.map(r => r.badgeRatio)), minChevronAcrossAll: Math.min(...toneResults.map(r => r.chevronRatio)), darkSlabs: darkSlabSet.size }));

  // TC-VISUAL-079 カラートーン選択時の Mermaid 配色連動（#311）とインラインコードカラーコードスウォッチ（#312）
  {
    const TONE_DIAG_MD = [
      '# Tone & Swatch Check',
      '',
      '## Diagram & Swatch Check',
      '',
      '| Role | Code |',
      '| :--- | :--- |',
      '| Hex | `#F3A78B` |',
      '| RGB | `rgb(15, 23, 42)` |',
      '| HSL | `hsl(210, 80%, 50%)` |',
      '| Unsafe | `#fff;background:url(x)` |',
      '',
      '```css',
      '.box { color: #F3A78B; }',
      '```',
      '',
      '```mermaid',
      'flowchart LR',
      '  A[開始] --> B[処理]',
      '```'
    ].join('\n');
    await setMode(page, { style: 'shapes', appearance: 'light' });
    await setDocument(page, TONE_DIAG_MD);
    const readToneDiag = async () => {
      await page.locator('#visual-stage-container .exhibition-viewport').first().scrollIntoViewIfNeeded();
      await page.waitForFunction(() => Boolean(document.querySelector('#visual-stage-container .exhibition-viewport svg linearGradient[id*="vis-g-amber-"]')), null, { timeout: 5000 }).catch(() => {});
      return page.evaluate(() => {
        const card = document.querySelector('#visual-stage-container .exhibition-diagram-card');
        const svg = document.querySelector('#visual-stage-container .exhibition-viewport svg');
        const stop = svg ? svg.querySelector('linearGradient[id*="vis-g-amber-"] stop') : null;
        const nodeRect = svg ? svg.querySelector('.node rect, .node polygon') : null;
        const swatches = Array.from(document.querySelectorAll('#visual-stage-container code .lucivo-color-swatch')).map(s => s.style.backgroundColor);
        const preSwatches = document.querySelectorAll('#visual-stage-container pre code .lucivo-color-swatch').length;
        const codeTexts = Array.from(document.querySelectorAll('#visual-stage-container p code, #visual-stage-container td code')).map(c => ({
          text: c.textContent,
          hasSwatch: Boolean(c.querySelector('.lucivo-color-swatch'))
        }));
        return {
          cardBgImage: card ? getComputedStyle(card).backgroundImage : null,
          gradStop: stop ? stop.getAttribute('stop-color') : null,
          nodeFill: nodeRect ? getComputedStyle(nodeRect).fill : null,
          swatches,
          preSwatches,
          codeTexts
        };
      });
    };
    const defLight = await readToneDiag();
    await page.evaluate(() => document.querySelector('#tone-menu .tone-menu-item[data-tone-id="cobalt-workshop"]')?.click());
    await waitRendered(page);
    const cobaltLight = await readToneDiag();
    await setMode(page, { style: 'shapes', appearance: 'dark' });
    const cobaltDark = await readToneDiag();
    await page.evaluate(() => document.querySelector('#tone-menu .tone-menu-item[data-tone-id="default"]')?.click());
    await waitRendered(page);
    const defDark = await readToneDiag();
    await setMode(page, { style: 'shapes', appearance: 'light' });
    const unsafeHasSwatch = defLight.codeTexts.find(c => c.text.includes('url('))?.hasSwatch ?? true;
    record('TC-VISUAL-079',
      defLight.swatches.length === 3 && defLight.preSwatches === 0 && !unsafeHasSwatch
      && defLight.gradStop !== cobaltLight.gradStop
      && defDark.gradStop !== cobaltDark.gradStop
      && defLight.cardBgImage !== cobaltLight.cardBgImage
      && defDark.cardBgImage !== cobaltDark.cardBgImage
      && page.consoleErrors.length === 0,
      JSON.stringify({ defLight, cobaltLight, defDark, cobaltDark, errors: page.consoleErrors }));
  }

  if (page.consoleErrors.length) record('TC-VISUAL-CONSOLE2', false, JSON.stringify(page.consoleErrors));
  await page.context().close();
}

// TC-VISUAL-050, TC-WORKSPACE-036, TC-VISUAL-025, TC-VISUAL-044: 縦スクロール・キーマップ・見出し声色・語とノードの光連動
async function testVisualLayoutAndFonts(browser) {
  const page = await openStagePage(browser);

  // TC-VISUAL-050 Visualモードのスライド（16:10）と縦スクロール（scroll）の切替・スマホ狭幅文字サイズ・URL 連携・印刷保護（#308, #519）
  {
    await setMode(page, { style: 'shapes', appearance: 'light' });
    await setDocument(page, TONE_CHECK_MD + '\n\n## 3. 標準段落\n\nスマートフォンと PC での縦スクロール本文サイズを確かめるための段落です。\n\n本文の 2 つ目の段落です。\n\n本文の 3 つ目の段落です。\n');
    const beforeLayout = await page.evaluate(() => {
      const wrap = document.querySelector('#visual-stage-container .exhibition-wrap');
      return {
        stateLayout: state.visualLayout,
        hasSingleClass: wrap?.classList.contains('is-single-page') ?? false,
        btnLabel: document.getElementById('active-layout-name')?.textContent?.trim() || ''
      };
    });
    await page.click('#btn-layout-menu');
    await page.click('#layout-menu .tone-menu-item[data-layout-id="scroll"]');
    await waitRendered(page);
    const scrollLight = await page.evaluate(() => {
      const wrap = document.querySelector('#visual-stage-container .exhibition-wrap');
      const slab = wrap?.querySelector('.exhibition-slab');
      const proseP = wrap?.querySelector('.vs-tpl-standard p');
      const wcs = wrap ? getComputedStyle(wrap) : null;
      const scs = slab ? getComputedStyle(slab) : null;
      return {
        stateLayout: state.visualLayout,
        layoutAttr: document.documentElement.dataset.visualLayout || null,
        hasSingleClass: wrap?.classList.contains('is-single-page') ?? false,
        btnLabel: document.getElementById('active-layout-name')?.textContent?.trim() || '',
        pcFontPx: proseP ? parseFloat(getComputedStyle(proseP).fontSize) : 0,
        wrapGap: wcs ? wcs.rowGap || wcs.gap : null,
        wrapRadius: wcs ? wcs.borderTopLeftRadius : null,
        slabRadius: scs ? scs.borderTopLeftRadius : null,
        localStorageHasLayout: Object.keys(localStorage).some(k => /layout/i.test(k))
      };
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await waitFrames(page, 2);
    const mobileScrollFontPx = await page.evaluate(() => {
      const proseP = document.querySelector('#visual-stage-container .vs-tpl-standard p');
      return proseP ? parseFloat(getComputedStyle(proseP).fontSize) : 0;
    });
    await page.setViewportSize({ width: 1600, height: 900 });
    await waitFrames(page, 2);
    await captureShot(page.locator('#visual-stage-container .exhibition-wrap'), 'vtpl-single-page-light.png');
    await setMode(page, { style: 'shapes', appearance: 'dark' });
    await captureShot(page.locator('#visual-stage-container .exhibition-wrap'), 'vtpl-single-page-dark.png');
    // 印刷メディアではページ出力向けに wrap の border/overflow がリセットされる
    await page.emulateMedia({ media: 'print' });
    const printSingle = await page.evaluate(() => {
      const wrap = document.querySelector('#visual-stage-container .exhibition-wrap');
      const wcs = wrap ? getComputedStyle(wrap) : null;
      return { overflow: wcs ? wcs.overflow : null, radius: wcs ? wcs.borderTopLeftRadius : null };
    });
    await page.emulateMedia({ media: 'screen' });
    // 既定（slide）へ戻す
    await page.click('#btn-layout-menu');
    await page.click('#layout-menu .tone-menu-item[data-layout-id="slide"]');
    await setMode(page, { style: 'shapes', appearance: 'light' });
    // URL パラメータ ?layout=scroll の復元と、廃止された旧 ?layout=single の無視確認（Web サーバー経由）
    const layoutServer = await startWebServer();
    let urlLayoutCheck = null;
    let legacyIgnoredCheck = null;
    try {
      const lCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const lPage = await lCtx.newPage();
      await lPage.goto(`${layoutServer.url}?layout=scroll`);
      await lPage.waitForFunction(() => typeof renderApp === 'function' && state.visualLayout === 'scroll', null, { timeout: 10000 });
      urlLayoutCheck = await lPage.evaluate(() => ({
        isVisualMode: state.isVisualMode,
        visualLayout: state.visualLayout,
        search: window.location.search
      }));
      await lPage.goto(`${layoutServer.url}?layout=single`);
      await lPage.waitForFunction(() => typeof renderApp === 'function', null, { timeout: 10000 });
      legacyIgnoredCheck = await lPage.evaluate(() => ({
        isVisualMode: state.isVisualMode,
        visualLayout: state.visualLayout
      }));
      await lCtx.close();
    } finally {
      await layoutServer.close();
    }
    record('TC-VISUAL-050',
      beforeLayout.stateLayout === 'scroll' && beforeLayout.hasSingleClass && beforeLayout.btnLabel === '縦スクロール'
      && scrollLight.stateLayout === 'scroll' && scrollLight.layoutAttr === 'scroll' && scrollLight.hasSingleClass && scrollLight.btnLabel === '縦スクロール'
      && Math.abs(scrollLight.pcFontPx - 16) <= 0.5 && Math.abs(mobileScrollFontPx - 15) <= 0.5
      && (scrollLight.wrapGap === '0px' || scrollLight.wrapGap === 'normal')
      && scrollLight.slabRadius === '0px' && !scrollLight.localStorageHasLayout
      && printSingle.overflow === 'visible' && printSingle.radius === '0px'
      && urlLayoutCheck && urlLayoutCheck.isVisualMode && urlLayoutCheck.visualLayout === 'scroll'
      && legacyIgnoredCheck && legacyIgnoredCheck.visualLayout === 'scroll' && legacyIgnoredCheck.isVisualMode
      && page.consoleErrors.length === 0,
      JSON.stringify({ beforeLayout, scrollLight, mobileScrollFontPx, printSingle, urlLayoutCheck, legacyIgnoredCheck, errors: page.consoleErrors }));
  }

  // TC-WORKSPACE-036 一元化キーマップ（#288）: ヘルプ自動生成・IME変換中ガード・Esc優先順位
  {
    const keymapCheck = await page.evaluate(() => {
      const list = document.getElementById('shortcut-normal-list');
      const items = list ? list.children.length : 0;
      const beforeMode = state.isVisualMode;
      // IME 変換中（isComposing: true）の 'm' は無視される
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', isComposing: true, bubbles: true }));
      const afterCompose = state.isVisualMode;
      return { items, modeUnchangedOnCompose: beforeMode === afterCompose };
    });
    record('TC-WORKSPACE-036',
      keymapCheck.items >= 6 && keymapCheck.modeUnchangedOnCompose && page.consoleErrors.length === 0,
      JSON.stringify({ keymapCheck, errors: page.consoleErrors }));
  }

  // TC-VISUAL-025 スタイル別見出し書体（声色）の切替と配布先出し分け（#218, DTP-004, DD-VISUAL-042）
  // 1) スタンドアロン版（dist/）: 書体ファイルを含めず、スタイル切替でも style-fonts 読み込みやエラーが起きない
  const standaloneNoFontDir = !fs.existsSync(path.join(APP_DIR, 'vendor', 'style-fonts'));
  await setMode(page, { style: 'circles', appearance: 'light' });
  await setMode(page, { style: 'editorial', appearance: 'light' });
  const standaloneLinks = await page.evaluate(() => document.querySelectorAll('link[data-style-font-href]').length);
  await setMode(page, { style: 'shapes', appearance: 'light' });

  // 2) Web 版（public/）: 初期表示で style-fonts を読み込まず、Circles / Editorial 選択時に遅延読み込みして見出しのみ声色を替える
  const fontServer = await startWebServer();
  let webFontCheck = null;
  try {
    const webCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const webPage = await webCtx.newPage();
    const styleFontRequests = [];
    const webErrors = [];
    webPage.on('request', req => {
      if (req.url().includes('/vendor/style-fonts/')) styleFontRequests.push(req.url().split('/vendor/style-fonts/')[1]);
    });
    webPage.on('console', m => { if (m.type() === 'error') webErrors.push(m.text().slice(0, 200)); });
    webPage.on('pageerror', e => webErrors.push('pageerror: ' + e.message));

    await webPage.goto(`${fontServer.url}?style=shapes`);
    await webPage.waitForFunction(() => typeof renderApp === 'function' && document.getElementById('telemetry-status'));
    const VOICE_MD = [
      '---',
      'title: スタイル別見出し書体の声色サンプル',
      'description: 4 つのスタイルの人物像に合わせた見出しの声色と、共通本文の読みやすさを確認します。',
      'tags: [Typography, Voice, Persona]',
      '---',
      '',
      '# スタイル別見出し書体の声色サンプル',
      '',
      '## 第 1 章 見出しの声色と本文の調和',
      '',
      '本文はすべてのスタイルで読みやすい共通書体のまま保ち、表紙の題名・章見出し・小見出しだけ人物像に合わせて切り替えます。',
      '',
      '### 小見出し（h3）の見え方',
      '',
      '見出しと本文の対比によって、各スタイルの個性が自然に際立ちます。'
    ].join('\n');
    await setMode(webPage, { style: 'shapes', appearance: 'light' });
    await setDocument(webPage, VOICE_MD);
    await webPage.click('.view-mode-btn[data-view-mode="canvas"]');
    await waitFrames(webPage, 2);

    const initialRequests = styleFontRequests.length;
    const readVoice = () => webPage.evaluate(() => {
      const cover = document.querySelector('#visual-stage-container .vs-cover-title');
      const h2 = document.querySelector('#visual-stage-container .exhibition-slab h2');
      const h3 = document.querySelector('#visual-stage-container .exhibition-slab h3');
      const p = document.querySelector('#visual-stage-container .exhibition-slab p');
      return {
        coverFont: cover ? getComputedStyle(cover).fontFamily : '',
        coverWeight: cover ? getComputedStyle(cover).fontWeight : '',
        h2Font: h2 ? getComputedStyle(h2).fontFamily : '',
        h2Weight: h2 ? getComputedStyle(h2).fontWeight : '',
        h3Font: h3 ? getComputedStyle(h3).fontFamily : '',
        bodyFont: p ? getComputedStyle(p).fontFamily : '',
        hasCircles: document.documentElement.classList.contains('has-style-font-circles'),
        hasEditorial: document.documentElement.classList.contains('has-style-font-editorial'),
        circlesLoaded: document.fonts ? document.fonts.check('800 16px "M PLUS Rounded 1c"', '見出し') : false,
        editorialLoaded: document.fonts ? document.fonts.check('700 16px "Noto Serif JP"', '見出し') : false,
        minimalismLoaded: document.fonts ? document.fonts.check('500 16px "IBM Plex Sans JP"', '見出し') : false
      };
    });

    const voices = {};
    for (const st of VISUAL_STYLES) {
      await selectVisualStyle(webPage, st);
      if (st === 'circles' || st === 'editorial' || st === 'deco' || st === 'minimalism') {
        await webPage.waitForFunction(cls => document.documentElement.classList.contains(cls), `has-style-font-${st}`, { timeout: 10000 });
      }
      await waitFrames(webPage, 2);
      voices[st] = await readVoice();
      await captureShot(webPage.locator('#visual-stage-container .exhibition-wrap'), `vtpl-heading-font-${st}.png`);
    }
    webFontCheck = { initialRequests, totalStyleFontRequests: styleFontRequests.length, voices, webErrors };
    await webCtx.close();
  } finally {
    await fontServer.close();
  }

  const vtpl36Ok = standaloneNoFontDir
    && standaloneLinks === 0
    && webFontCheck
    && webFontCheck.initialRequests === 0
    && webFontCheck.totalStyleFontRequests >= 4
    && webFontCheck.webErrors.length === 0
    && /Plus Jakarta Sans/.test(webFontCheck.voices.shapes.h2Font)
    && webFontCheck.voices.shapes.h2Weight === '800'
    && /Inter/.test(webFontCheck.voices.cards.h2Font)
    && webFontCheck.voices.cards.h2Weight === '700'
    && /M PLUS Rounded 1c/.test(webFontCheck.voices.circles.coverFont)
    && /M PLUS Rounded 1c/.test(webFontCheck.voices.circles.h2Font)
    && /M PLUS Rounded 1c/.test(webFontCheck.voices.circles.h3Font)
    && webFontCheck.voices.circles.circlesLoaded
    && /Noto Serif JP/.test(webFontCheck.voices.editorial.coverFont)
    && /Noto Serif JP/.test(webFontCheck.voices.editorial.h2Font)
    && /Noto Serif JP/.test(webFontCheck.voices.editorial.h3Font)
    && webFontCheck.voices.editorial.editorialLoaded
    // 新しい 3 スタイル（DTP-003）: スイスは Inter、シンセウェイヴは Plus Jakarta Sans、アールデコは editorial と同じ明朝
    && /Inter/.test(webFontCheck.voices.swiss.h2Font)
    && /Plus Jakarta Sans/.test(webFontCheck.voices.synthwave.h2Font)
    && /Noto Serif JP/.test(webFontCheck.voices.deco.h2Font)
    // ミニマリズム（RGH-162）: 見出しは IBM Plex Sans JP（Web 版のみ遅延読込）で、本文は共通書体のまま
    && /IBM Plex Sans JP/.test(webFontCheck.voices.minimalism.coverFont)
    && /IBM Plex Sans JP/.test(webFontCheck.voices.minimalism.h2Font)
    && webFontCheck.voices.minimalism.minimalismLoaded
    && VISUAL_STYLES.every(st =>
      !/M PLUS Rounded 1c|Noto Serif JP|IBM Plex Sans JP/.test(webFontCheck.voices[st].bodyFont)
    );
  record('TC-VISUAL-025', vtpl36Ok, JSON.stringify({ standaloneNoFontDir, standaloneLinks, webFontCheck }));

  // TC-VISUAL-044 解説＋図版型の語とノードの光連動（#213, FR-MERMAID-006, DD-VISUAL-060）
  const splitLinkMd = [
    '# 光連動テスト',
    '',
    '## 物語の流れ',
    '',
    '主人公が言葉の光を追いかけ、図書館へたどり着く。',
    '',
    '```mermaid',
    'flowchart TD',
    '  A[言葉の光] --> B[閉館後の図書館]',
    '```'
  ].join('\n');
  await setMode(page, { style: 'shapes', appearance: 'light' });
  await setDocument(page, splitLinkMd);
  await page.waitForFunction(() => !!document.querySelector('#visual-stage-container .exhibition-slab-split .vs-term-link'), null, { timeout: 30000 });
  const initTerms = await page.evaluate(() => {
    const links = Array.from(document.querySelectorAll('#visual-stage-container .vs-term-link'));
    const cs = links[0] ? getComputedStyle(links[0]) : null;
    return {
      terms: links.map(el => el.dataset.term),
      bg: cs ? cs.backgroundColor : '',
      deco: cs ? cs.textDecorationLine : '',
      litCount: document.querySelectorAll('#visual-stage-container .is-term-lit').length
    };
  });
  await page.locator('#visual-stage-container .vs-term-link').first().hover();
  const hoverLink = await page.evaluate(() => ({
    linkLit: document.querySelector('#visual-stage-container .vs-term-link')?.classList.contains('is-term-lit') ?? false,
    nodeLit: document.querySelector('#visual-stage-container [data-term-node="言葉の光"]')?.classList.contains('is-term-lit') ?? false
  }));
  await page.locator('#visual-stage-container [data-term-node="言葉の光"]').first().hover();
  const hoverNode = await page.evaluate(() => ({
    linkLit: document.querySelector('#visual-stage-container .vs-term-link')?.classList.contains('is-term-lit') ?? false,
    nodeLit: document.querySelector('#visual-stage-container [data-term-node="言葉の光"]')?.classList.contains('is-term-lit') ?? false
  }));
  await page.locator('#visual-stage-container .vs-term-link').first().click();
  await page.mouse.move(10, 10);
  const pinnedLit = await page.evaluate(() => document.querySelectorAll('#visual-stage-container .is-term-lit').length);
  await page.keyboard.press('Escape');
  const clearedLit = await page.evaluate(() => document.querySelectorAll('#visual-stage-container .is-term-lit').length);
  // ステージ発表でも効くことを確認する
  await page.click('#btn-stage-show');
  await page.waitForFunction(() => document.documentElement.classList.contains('is-stage-show'), null, { timeout: 15000 });
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => !!document.querySelector('.exhibition-slab-split .vs-term-link'), null, { timeout: 15000 });
  await page.locator('.exhibition-slab-split .vs-term-link').first().click();
  const stageLit = await page.evaluate(() => ({
    linkLit: document.querySelector('.exhibition-slab-split .vs-term-link')?.classList.contains('is-term-lit') ?? false,
    nodeLit: document.querySelector('.exhibition-slab-split [data-term-node="言葉の光"]')?.classList.contains('is-term-lit') ?? false
  }));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.documentElement.classList.contains('is-stage-show'), null, { timeout: 15000 });
  await setMode(page, { style: 'std', appearance: 'light' });
  const fastLinks = await page.evaluate(() => document.querySelectorAll('#standard-doc-container .vs-term-link').length);
  const vtpl38Ok = JSON.stringify(initTerms.terms) === JSON.stringify(['言葉の光'])
    && initTerms.bg === 'rgba(0, 0, 0, 0)' && initTerms.deco === 'none' && initTerms.litCount === 0
    && hoverLink.linkLit && hoverLink.nodeLit
    && hoverNode.linkLit && hoverNode.nodeLit
    && pinnedLit === 2 && clearedLit === 0
    && stageLit.linkLit && stageLit.nodeLit
    && fastLinks === 0;
  record('TC-VISUAL-044', vtpl38Ok, JSON.stringify({ initTerms, hoverLink, hoverNode, pinnedLit, clearedLit, stageLit, fastLinks }));

  if (page.consoleErrors.length) record('TC-VISUAL-CONSOLE2', false, JSON.stringify(page.consoleErrors));
  await page.context().close();
}


module.exports = {
  testCoverAndTables,
  testVisualTones,
  testVisualLayoutAndFonts
};
