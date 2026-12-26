const path = require('path');
const fs = require('fs');
const {
  ROOT_DIR,
  APP_DIR,
  APP_URL,
  SAMPLE,
  OUT_DIR,
  SHOT_DIR,
  CAPTURE_SHOTS,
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


function inspectSlabTemplates() {
  const root = document.getElementById('visual-stage-container');
  return Array.from(root.querySelectorAll('.exhibition-slab')).map(s => {
    const h2 = s.querySelector('h2');
    return {
      title: h2 ? (h2.querySelector('span:not(.exhibition-num-badge):not(.page-no-pill)')?.textContent ?? h2.textContent) : '(冒頭)',
      tpl: Array.from(s.classList).filter(c => c.startsWith('vs-tpl-')).map(c => c.slice(7)),
      vertical: !!s.querySelector('.vs-steps.is-vertical'),
      empty: s.children.length === 0
    };
  });
}

// 章ごとの文字とリンク・装飾の数（TC-VISUAL-012）。高速モードは h2 で区切って同じ形にまとめる
function inspectSlabContent(isVisual) {
  const norm = t => t.replace(/[\s:：]/g, '');
  const tags = ['a', 'code', 'strong', 'em', 'del'];
  const summarize = (title, nodes) => {
    const box = document.createElement('div');
    nodes.forEach(n => box.appendChild(n.cloneNode(true)));
    box.querySelectorAll('h2, .front-matter').forEach(el => el.remove());
    return { title, text: norm(box.textContent), counts: tags.map(t => box.querySelectorAll(t).length).join(',') };
  };
  const out = [];
  if (isVisual) {
    document.querySelectorAll('#visual-stage-container .exhibition-slab').forEach(s => {
      const h2 = s.querySelector('h2');
      out.push(summarize(h2 ? (h2.querySelector('span:not(.exhibition-num-badge):not(.page-no-pill)')?.textContent ?? h2.textContent) : '(冒頭)', [s]));
    });
  } else {
    let title = '(冒頭)', nodes = [];
    Array.from(document.getElementById('standard-doc-container').children).forEach(el => {
      if (el.tagName === 'H1') return;
      if (el.tagName === 'H2') {
        if (nodes.length) out.push(summarize(title, nodes));
        title = el.textContent.replace(/^\d+\.\s*/, '');
        nodes = [];
      } else {
        nodes.push(el);
      }
    });
    if (nodes.length) out.push(summarize(title, nodes));
  }
  return out;
}

// 雛形の割り付け・配色・視認性を調べる（TC-VISUAL-013〜017）。ページ内で実行する
function inspectTemplateLayout() {
  const root = document.getElementById('visual-stage-container');
  const cs = (el, pseudo) => getComputedStyle(el, pseudo || null);
  const slab = title => Array.from(root.querySelectorAll('.exhibition-slab')).find(s => {
    const h2 = s.querySelector('h2');
    return title === '(冒頭)' ? !h2 : h2 && (h2.querySelector('span:not(.exhibition-num-badge):not(.page-no-pill)')?.textContent ?? h2.textContent) === title;
  });
  // rgb() / rgba() / color(srgb …) を [r, g, b, a]（0〜255, 0〜1）にする
  const parse = c => {
    if (!c) return null;
    let m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(c);
    if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    m = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/.exec(c);
    if (m) return [+m[1] * 255, +m[2] * 255, +m[3] * 255, m[4] === undefined ? 1 : +m[4]];
    try {
      const cvs = document.createElement('canvas');
      cvs.width = cvs.height = 1;
      const ctx = cvs.getContext('2d');
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    } catch {}
    return null;
  };
  const over = (top, under) => top && under ? [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) : null;
  const lum = c => {
    const [r, g, b] = c.slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => a && b ? +((Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)).toFixed(2) : 0;
  const same = (a, b) => a && b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) < 2);
  const rows = items => {
    const tops = [];
    items.forEach(el => {
      const t = Math.round(el.getBoundingClientRect().top);
      const row = tops.find(r => Math.abs(r.top - t) < 4);
      if (row) row.n++; else tops.push({ top: t, n: 1 });
    });
    return tops.map(r => r.n);
  };

  const wrap = root.querySelector('.exhibition-wrap');
  const slabBg = s => parse(cs(s).backgroundColor);
  const s26 = slab('要点のカード'), s02 = slab('文字の装飾'), s27 = slab('手順'), s28 = slab('ステートメント'), lead = slab('(冒頭)');
  const cards = s26 ? Array.from(s26.querySelectorAll('.vs-points > li')) : [];
  const steps = s27 ? Array.from(s27.querySelectorAll('.vs-steps > li')) : [];
  const bq = s28 && s28.querySelector('blockquote.vs-quote');
  const cite = bq && bq.querySelector('.vs-quote-cite');
  const leadBox = lead && lead.querySelector('.vs-lead');
  const bodyP = root.querySelector('.vs-tpl-standard h4 ~ p');
  const cardBg = li => over(parse(cs(li).backgroundColor), slabBg(li.closest('.exhibition-slab')));
  return {
    points: {
      rows26: rows(cards),
      rows02: s02 ? rows(Array.from(s02.querySelectorAll('.vs-points > li'))) : [],
      titles: cards.map(li => (li.querySelector('.vs-point-title') || {}).textContent || null),
      colonFree: cards.every(li => !/^[\s:：]/.test(li.textContent.replace((li.querySelector('.vs-point-title') || {}).textContent || '', ''))),
      bands: cards.map(li => cs(li, '::after').backgroundColor)
    },
    steps: {
      tops: steps.map(li => Math.round(li.getBoundingClientRect().top)),
      lefts: steps.map(li => Math.round(li.getBoundingClientRect().left)),
      fills: steps.map(li => cs(li, '::before').backgroundColor),
      line: s27 ? { w: parseFloat(cs(s27.querySelector('.vs-steps'), '::before').width), h: parseFloat(cs(s27.querySelector('.vs-steps'), '::before').height) } : null
    },
    quote: bq && {
      borderLeft: parseFloat(cs(bq).borderLeftWidth),
      align: cs(bq).textAlign,
      size: parseFloat(cs(bq).fontSize),
      body: parseFloat(cs(bodyP).fontSize),
      mark: cs(bq, '::before').content,
      citeSmaller: !!cite && parseFloat(cs(cite).fontSize) < parseFloat(cs(bq.querySelector('p')).fontSize)
    },
    lead: leadBox && { size: parseFloat(cs(leadBox).fontSize), body: parseFloat(cs(bodyP).fontSize), bar: cs(leadBox, '::before').width },
    colors: {
      vars: [1, 2, 3, 4].map(i => cs(wrap).getPropertyValue(`--vs-c${i}`).trim().toUpperCase()),
      badge: parse(cs(root.querySelector('.exhibition-num-badge')).backgroundColor),
      bar: Array.from(root.querySelectorAll('.four-color-bar span')).map(sp => parse(cs(sp).backgroundColor)),
      firstBand: cards[0] ? parse(cs(cards[0], '::after').backgroundColor) : null
    },
    legibility: cards.length && steps.length && bq && leadBox ? {
      stepNum: steps.map(li => contrast(parse(cs(li, '::before').color), parse(cs(li, '::before').backgroundColor))),
      cite: cite ? contrast(parse(cs(cite).color), slabBg(s28)) : 0,
      leadText: contrast(parse(cs(leadBox).color), slabBg(lead)),
      cardTitle: cards.map(li => { const t = li.querySelector('.vs-point-title'); return t ? contrast(parse(cs(t).color), cardBg(li)) : 0; }),
      quoteText: contrast(parse(cs(bq).color), slabBg(s28)),
      cardBgDiffers: !same(cardBg(cards[0]), slabBg(s26)),
      lineDiffers: !same(over(parse(cs(s27.querySelector('.vs-steps'), '::before').backgroundColor), slabBg(s27)), slabBg(s27))
    } : null
  };
}

// 判定の境界を確かめる文書（TC-VISUAL-011）。h1 の直後に h2 を続け、空のスラブが出ないことも確かめる
function buildBoundaryMarkdown() {
  const ja = n => 'あ'.repeat(n);
  const list = (n, mark) => Array.from({ length: n }, (_, i) => `${mark === 'ol' ? `${i + 1}.` : '-'} 項目${i + 1}`).join('\n');
  return [
    '# 判定の境界',
    `## L160\n\n${ja(160)}`,
    `## L161\n\n${ja(161)}`,
    `## P3\n\n${ja(10)}\n\n${ja(10)}\n\n${ja(10)}`,
    `## U1\n\n${list(1)}`,
    `## U6\n\n${list(6)}`,
    `## U7\n\n${list(7)}`,
    '## UNEST\n\n- 項目\n  - 入れ子\n- 項目',
    '## UTASK\n\n- [x] 完了\n- [ ] 未完了',
    `## U101\n\n- ${ja(101)}\n- 項目`,
    `## O8\n\n${list(8, 'ol')}`,
    `## O9\n\n${list(9, 'ol')}`,
    '## Q3\n\n> 一\n>\n> 二\n>\n> 三',
    '## Q4\n\n> 一\n>\n> 二\n>\n> 三\n>\n> 四',
    `## Q241\n\n> ${ja(241)}`,
    `## P2U\n\n段落\n\n段落\n\n${list(2)}`,
    '## H3\n\n### 小見出し\n\n段落'
  ].join('\n\n');
}

// TC-VISUAL-016・017（16 スタイル × Light/Dark の配色・視認性検証）用の図なし軽量文書。
// notation_sample.md 全文（大量の Mermaid 図入り）のまま 32 回再描画するのを防ぎ、雛形と配色契約だけを高速検証する
function buildTemplateColorFixture() {
  return [
    '# 配色と視認性の検証',
    'Visualモードの雛形と 16 スタイルの配色・コントラスト比を検証するための軽量フィクスチャです。',
    '## 1. 見出しと段落\n\n#### 小見出し\n\n標準スラブの本文テキストです。',
    '## 2. 文字の装飾\n\n- **太字**: 強調\n- *斜体*: 補足\n- `コード`: 識別子\n- ~~取消~~: 変更履歴',
    '## 26. 要点のカード\n\n短い箇条書きだけの章は、Visualモードでは要点のカードで表示されます。\n\n- **軽快**: 高速モードは、起動から閲覧まで待たせません\n- **展示品質**: Visualモードは、講演や展示にそのまま使える誌面に整えます\n- **記法はそのまま**: 独自の記法を使わず、標準の Markdown だけで書けます',
    '## 27. 手順\n\n短い番号付きリストだけの章は、手順の図で表示されます。\n\n1. Markdown を開く\n2. Visualモードに切り替える\n3. スタイルを選ぶ\n4. 画像や HTML に書き出す',
    '## 28. ステートメント\n\n> 構文に、光と舞台を。\n>\n> — Lucivo のフィロソフィー'
  ].join('\n\n');
}

const VTPL_COLORS = {
  glassmorphism: ['#5B5CE6', '#22A8C4', '#D95B96', '#8B6CE0'],
  bento: ['#3B6FD8', '#2A9AC4', '#2F9E78', '#D69A32'],
  neumorphism: ['#5B7CFA', '#469DA0', '#D47E66', '#8872D6'],
  cyberpunk: ['#18A4BC', '#D63A7E', '#8A4FD4', '#D6952E'],
  cottagecore: ['#7A9468', '#C87D65', '#CCA254', '#9682A4'],
  pixel: ['#D44B3A', '#3A6FD4', '#38995C', '#D49E32'],
  minimalism: ['#18181B', '#52525B', '#8E8E98', '#C4C4CC'],
  japandi: ['#5C6E58', '#B08968', '#3D3C38', '#D4BC9E'],
  wabisabi: ['#5E6B52', '#8C6248', '#3B3834', '#B5523C'],
  shapes: ['#E29578', '#EBB453', '#6CC4C9', '#9CCB86'],
  cards: ['#E29578', '#E6B34B', '#A3B4E4', '#6DB1B4'],
  circles: ['#D45D53', '#7EA6BF', '#ECB674', '#7D9763'],
  editorial: ['#D68C8C', '#8FA876', '#C9A66B', '#8FA3B8'],
  swiss: ['#D52B1E', '#1A1A1A', '#2F6DB5', '#D9A21F'],
  synthwave: ['#D6249F', '#7B2FF7', '#0E8FB0', '#F2702A'],
  deco: ['#1B2A4A', '#B08D3C', '#1F5C4A', '#8A2F3E']
};

async function testVisualTemplates(browser) {
  const page = await openApp(browser, { mode: 'fast' });
  await waitRendered(page);
  await loadSample(page);
  // 読み込み後もファイルメニューが開いたままで、スタイルバーのクリックを遮るため閉じる
  await page.keyboard.press('Escape');

  // TC-VISUAL-018 高速モードには雛形のクラスがない
  const stdVs = await page.evaluate(() => Array.from(document.querySelectorAll('#standard-doc-container *'))
    .filter(el => Array.from(el.classList).some(c => c.startsWith('vs-'))).length);
  record('TC-VISUAL-018', stdVs === 0, `vs- クラス ${stdVs} 個`);
  const stdContent = await page.evaluate(inspectSlabContent, false);

  await setMode(page, { style: 'shapes', appearance: 'light' });

  // TC-VISUAL-010 サンプルの雛形の判定
  const expected = { '(冒頭)': 'lead', '文字の装飾': 'points', '要点のカード': 'points', '手順': 'steps', 'ステートメント': 'quote',
    'フローチャート': 'split', '状態遷移図': 'split', '大きなフローチャート': 'split', '大きな状態遷移図': 'split' };
  const sampleTpl = await page.evaluate(inspectSlabTemplates);
  const tplWrong = sampleTpl.filter(s => s.tpl.length !== 1 || s.tpl[0] !== (expected[s.title] || 'standard'));
  record('TC-VISUAL-010', sampleTpl.length >= 29 && tplWrong.length === 0, tplWrong.length ? JSON.stringify(tplWrong) : `${sampleTpl.length} 章`);

  // TC-VISUAL-012 内容の保持（雛形のある章）
  const visContent = await page.evaluate(inspectSlabContent, true);
  const contentRows = ['(冒頭)', '文字の装飾', '要点のカード', '手順', 'ステートメント'].map(title => {
    const a = stdContent.find(r => r.title === title), b = visContent.find(r => r.title === title);
    return { title, ok: !!(a && b && a.text === b.text && a.counts === b.counts), std: a && a.counts, vis: b && b.counts };
  });
  record('TC-VISUAL-012', contentRows.every(r => r.ok), JSON.stringify(contentRows));

  // TC-VISUAL-019 Visualモードの再描画で計算後のスタイルを調べない
  const timing = await page.evaluate(() => {
    let computed = 0;
    const orig = window.getComputedStyle;
    window.getComputedStyle = function (...args) { computed++; return orig.apply(this, args); };
    const t0 = performance.now();
    renderApp();
    const ms = performance.now() - t0;
    window.getComputedStyle = orig;
    return { getComputedStyleCalls: computed, renderMs: +ms.toFixed(1) };
  });
  record('TC-VISUAL-019', timing.getComputedStyleCalls === 0, JSON.stringify(timing));
  await waitRendered(page);

  // TC-VISUAL-013〜015 の割り付け（コンテナ幅に応じた折り返しは縦スクロール scroll で確かめる）
  const chooseLayout = async id => {
    await page.evaluate(layoutId => document.querySelector(`#layout-menu [data-layout-id="${layoutId}"]`).click(), id);
    await waitFrames(page, 2);
    await page.waitForFunction(() => !document.documentElement.dataset.pageFit, null, { timeout: 30000 });
  };
  await chooseLayout('scroll');
  const split = await page.evaluate(inspectTemplateLayout);
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await waitFrames(page, 2);
  const canvas = await page.evaluate(inspectTemplateLayout);
  const viewH = isWebKit ? 1200 : 16000;
  await page.setViewportSize({ width: 480, height: viewH });
  await waitFrames(page, 3);
  const narrow = await page.evaluate(inspectTemplateLayout);
  await page.setViewportSize({ width: 1300, height: viewH });
  await page.click('.view-mode-btn[data-view-mode="split"]');
  await chooseLayout('slide');

  const allOnes = r => r.length > 0 && r.every(n => n === 1);
  const distinctNeighbors = list => list.length > 1 && list.every((c, i) => i === 0 || c !== list[i - 1]);
  const p = canvas.points;
  const pointsOk = JSON.stringify(canvas.points.rows26) === '[3]' && JSON.stringify(split.points.rows26) === '[3]'
    && JSON.stringify(canvas.points.rows02) === '[4]' && JSON.stringify(split.points.rows02) === '[2,2]'
    && allOnes(narrow.points.rows26) && narrow.points.rows26.length === 3 && allOnes(narrow.points.rows02) && narrow.points.rows02.length === 4
    && p.titles.every(Boolean) && p.colonFree && distinctNeighbors(p.bands);
  record('TC-VISUAL-013', pointsOk, JSON.stringify({ split: split.points, canvas: canvas.points, narrow: { rows26: narrow.points.rows26, rows02: narrow.points.rows02 } }));

  const s = canvas.steps, n = narrow.steps;
  const horizontal = s.tops.length === 4 && s.tops.every(t => t === s.tops[0]) && s.lefts.every((l, i) => i === 0 || l > s.lefts[i - 1]) && s.line && s.line.w > 100 && s.line.h === 2;
  const vertical = n.lefts.length === 4 && n.lefts.every(l => l === n.lefts[0]) && n.tops.every((t, i) => i === 0 || t > n.tops[i - 1]) && n.line && n.line.w === 2;
  record('TC-VISUAL-014', horizontal && vertical && distinctNeighbors(s.fills), JSON.stringify({ canvas: s, narrow: n }));

  const q = canvas.quote, l = canvas.lead;
  record('TC-VISUAL-015', !!(q && l) && q.borderLeft === 0 && q.align === 'center' && q.size > q.body && /“/.test(q.mark) && q.citeSmaller
    && l.size > l.body && l.bar === '4px', JSON.stringify({ quote: q, lead: l }));

  // TC-VISUAL-021 ベクター装飾素材の描画確認（FR-VISUAL-002, DD-VISUAL-017, DD-VISUAL-034）
  const motifs = await page.evaluate(() => {
    const root = document.getElementById('visual-stage-container');
    const cs = (el, p) => getComputedStyle(el, p || null);
    const maskOf = (el, p) => {
      const s = cs(el, p);
      return (s.maskImage && s.maskImage !== 'none' ? s.maskImage : s.webkitMaskImage) || '';
    };
    const isOpaque = c => !!c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c);
    const slab = title => Array.from(root.querySelectorAll('.exhibition-slab')).find(s => {
      const h2 = s.querySelector('h2');
      return h2 && (h2.querySelector('span:not(.exhibition-num-badge):not(.page-no-pill)')?.textContent ?? h2.textContent) === title;
    });
    const emblem = root.querySelector('.exhibition-hero-emblem');
    const eb = emblem ? emblem.getBoundingClientRect() : { width: 0, height: 0 };
    const leadEl = root.querySelector('.vs-lead');
    const s26 = slab('要点のカード'), s27 = slab('手順'), s28 = slab('ステートメント');
    const ornaments = s26 ? Array.from(s26.querySelectorAll('.vs-points > li > .vs-card-ornament')) : [];
    const stepItems = s27 ? Array.from(s27.querySelectorAll('.vs-steps > li')) : [];
    const chevrons = s27 ? Array.from(s27.querySelectorAll('.vs-steps > li > .vs-step-chevron')) : [];
    const bq = s28 && s28.querySelector('blockquote.vs-quote');
    return {
      emblem: {
        mask: /hero-prism\.svg/.test(maskOf(emblem)),
        size: Boolean(emblem && emblem.offsetWidth >= 20 && emblem.offsetHeight >= 20 && eb.width > 0 && eb.height > 0),
        bg: cs(emblem).backgroundImage !== 'none'
      },
      leadSpark: leadEl ? {
        mask: /flow-spark\.svg/.test(maskOf(leadEl, '::after')),
        bg: isOpaque(cs(leadEl, '::after').backgroundColor)
      } : null,
      ornaments: {
        count: ornaments.length,
        mask: ornaments.every(el => /card-corner-ornament\.svg/.test(maskOf(el))),
        size: ornaments.every(el => { const r = el.getBoundingClientRect(); return el.offsetWidth >= 20 && el.offsetHeight >= 20 && r.width > 0 && r.height > 0; }),
        bg: ornaments.every(el => isOpaque(cs(el).backgroundColor))
      },
      chevrons: {
        firstHasNone: stepItems.length === 4 && !stepItems[0].querySelector('.vs-step-chevron'),
        count: chevrons.length,
        mask: chevrons.every(el => /step-arrow\.svg/.test(maskOf(el))),
        size: chevrons.every(el => { const r = el.getBoundingClientRect(); return el.offsetWidth >= 12 && el.offsetHeight >= 12 && r.width > 0 && r.height > 0; }),
        bg: chevrons.every(el => isOpaque(cs(el).backgroundColor))
      },
      quote: bq ? {
        mask: /quote-watermark\.svg/.test(maskOf(bq, '::before')),
        bg: isOpaque(cs(bq, '::before').backgroundColor),
        flourishMask: /quote-end-flourish\.svg/.test(maskOf(bq, '::after')),
        flourishBg: isOpaque(cs(bq, '::after').backgroundColor)
      } : null
    };
  });
  const motifsOk = motifs.emblem.mask && motifs.emblem.size && motifs.emblem.bg
    && !!(motifs.leadSpark && motifs.leadSpark.mask && motifs.leadSpark.bg)
    && motifs.ornaments.count === 3 && motifs.ornaments.mask && motifs.ornaments.size && motifs.ornaments.bg
    && motifs.chevrons.firstHasNone && motifs.chevrons.count === 3 && motifs.chevrons.mask && motifs.chevrons.size && motifs.chevrons.bg
    && !!(motifs.quote && motifs.quote.mask && motifs.quote.bg && motifs.quote.flourishMask && motifs.quote.flourishBg);
  record('TC-VISUAL-021', motifsOk, JSON.stringify(motifs));

  // TC-VISUAL-022 動的ステージ演出（スポットライト・ステージ集中）の動作確認（FR-VISUAL-002, DD-VISUAL-018, DD-VISUAL-035）
  const s26Loc = page.locator('#visual-stage-container .vs-tpl-points').last();
  await s26Loc.locator('.vs-points > li:nth-child(1)').click();
  await page.waitForFunction(() => {
    const slabs = document.querySelectorAll('#visual-stage-container .vs-tpl-points');
    const items = slabs[slabs.length - 1]?.querySelectorAll('.vs-points > li');
    return items && items.length > 1 && parseFloat(getComputedStyle(items[1]).opacity) < 0.7;
  }, null, { timeout: 3000 }).catch(() => {});
  await captureShot(s26Loc, 'vtpl-spotlight-points.png');
  const ptSpot = await page.evaluate(() => {
    const slabs = document.querySelectorAll('#visual-stage-container .vs-tpl-points');
    const ul = slabs[slabs.length - 1].querySelector('.vs-points');
    const items = Array.from(ul.children);
    return {
      hasSpot: ul.classList.contains('has-spotlight'),
      firstSpot: items[0].classList.contains('is-spotlight'),
      secondDim: parseFloat(getComputedStyle(items[1]).opacity) < 0.7
    };
  });
  await s26Loc.locator('.vs-points > li:nth-child(1)').click();
  const ptCleared = await page.evaluate(() => !document.querySelector('#visual-stage-container .vs-points.has-spotlight'));

  await page.click('#visual-stage-container .vs-tpl-steps .vs-steps > li:nth-child(3)');
  await page.waitForFunction(() => {
    const items = document.querySelectorAll('#visual-stage-container .vs-tpl-steps .vs-steps > li');
    return items.length > 3 && parseFloat(getComputedStyle(items[3]).opacity) < 0.7;
  }, null, { timeout: 3000 }).catch(() => {});
  const s27Slab = await page.$('#visual-stage-container .vs-tpl-steps');
  if (s27Slab) await captureShot(s27Slab, 'vtpl-spotlight-steps.png');
  const stSpot = await page.evaluate(() => {
    const ol = document.querySelector('#visual-stage-container .vs-tpl-steps .vs-steps');
    const items = Array.from(ol.children);
    return {
      hasSpot: ol.classList.contains('has-spotlight'),
      reached: items.map(li => li.classList.contains('is-reached')),
      spotIdx: items.findIndex(li => li.classList.contains('is-spotlight')),
      fourthDim: parseFloat(getComputedStyle(items[3]).opacity) < 0.7
    };
  });

  await s26Loc.locator('.exhibition-num-badge').click();
  // 減光は opacity の 0.28 秒のトランジション。光の描画で忙しいとトランジションの開始が遅れるため、
  // 一定時間後の値ではなく、落ち着くのを待ってから調べる（最大 3 秒）
  await page.waitForFunction(() => {
    const slabs = document.querySelectorAll('#visual-stage-container .vs-tpl-points');
    const other = slabs[slabs.length - 1].previousElementSibling;
    return parseFloat(getComputedStyle(other).opacity) < 0.7;
  }, null, { timeout: 3000 }).catch(() => {});
  const stageSpot = await page.evaluate(() => {
    const wrap = document.querySelector('#visual-stage-container .exhibition-wrap');
    const slabs = document.querySelectorAll('#visual-stage-container .vs-tpl-points');
    const target = slabs[slabs.length - 1];
    const other = target.previousElementSibling;
    return {
      wrapFocus: wrap.classList.contains('has-stage-focus'),
      slabFocus: target.classList.contains('is-stage-focused'),
      otherDim: parseFloat(getComputedStyle(other).opacity) < 0.7
    };
  });

  await page.keyboard.press('Escape');
  const allCleared = await page.evaluate(() => document.querySelectorAll('#visual-stage-container .has-spotlight, #visual-stage-container .is-spotlight, #visual-stage-container .is-reached, #visual-stage-container .has-stage-focus, #visual-stage-container .is-stage-focused').length === 0);
  const spotOk = ptSpot.hasSpot && ptSpot.firstSpot && ptSpot.secondDim && ptCleared
    && stSpot.hasSpot && JSON.stringify(stSpot.reached) === '[true,true,true,false]' && stSpot.spotIdx === 2 && stSpot.fourthDim
    && stageSpot.wrapFocus && stageSpot.slabFocus && stageSpot.otherDim && allCleared;
  record('TC-VISUAL-022', spotOk, JSON.stringify({ ptSpot, ptCleared, stSpot, stageSpot, allCleared }));

  // TC-VISUAL-016・017・020 スタイル別の配色、視認性、画像（図を含まない軽量フィクスチャで 16 スタイル × Light/Dark を全検証する）
  await setDocument(page, buildTemplateColorFixture());
  const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const near = (a, hex) => !!a && hexRgb(hex).every((v, i) => Math.abs(v - a[i]) < 2);
  const colorRows = [], legRows = [];
  for (const appearance of ['light', 'dark']) {
    for (const style of VISUAL_STYLES) {
      await setMode(page, { style, appearance });
      const r = await page.evaluate(inspectTemplateLayout);
      const want = VTPL_COLORS[style];
      if (appearance === 'light') {
        const c = r.colors;
        colorRows.push({ style, ok: c.vars.join() === want.join() && near(c.badge, want[0]) && c.bar.length === 4 && c.bar.every((b, i) => near(b, want[i])) && near(c.firstBand, want[0]), vars: c.vars });
      }
      const g = r.legibility;
      const ok = !!g && g.stepNum.every(v => v >= 3) && g.cite >= 3 && g.leadText >= 4.5
        && g.cardTitle.every(v => v >= 4.5) && g.quoteText >= 4.5 && g.cardBgDiffers && g.lineDiffers;
      legRows.push({ tag: `${style}-${appearance}`, ok, ...g });
      if (CAPTURE_SHOTS && appearance === 'light') {
        const handle = await page.evaluateHandle(t => Array.from(document.querySelectorAll('#visual-stage-container .exhibition-slab')).find(sl => {
          const h2 = sl.querySelector('h2');
          return h2 && (h2.querySelector('span:not(.exhibition-num-badge):not(.page-no-pill)')?.textContent ?? h2.textContent) === t;
        }), '要点のカード');
        const el = handle.asElement();
        if (el) await captureShot(el, `vtpl-${style}-${appearance}-s26.png`);
      }
    }
  }
  record('TC-VISUAL-016', colorRows.length === VISUAL_STYLES.length && colorRows.every(r => r.ok), JSON.stringify(colorRows));
  const legFailed = legRows.filter(r => !r.ok);
  record('TC-VISUAL-017', legRows.length === VISUAL_STYLES.length * 2 && legFailed.length === 0, JSON.stringify(legFailed.length ? legFailed : legRows.map(r => ({ tag: r.tag, stepNum: r.stepNum, cite: r.cite }))));

  // TC-VISUAL-011 判定の境界（スタイル・外観は最後のまま）
  await setDocument(page, buildBoundaryMarkdown());
  const bTpl = await page.evaluate(inspectSlabTemplates);
  const bExpected = { L160: 'lead', L161: 'standard', P3: 'standard', U1: 'standard', U6: 'points', U7: 'standard', UNEST: 'standard', UTASK: 'standard',
    U101: 'standard', O8: 'steps', O9: 'standard', Q3: 'quote', Q4: 'standard', Q241: 'standard', P2U: 'standard', H3: 'standard' };
  const bWrong = bTpl.filter(r => r.tpl.length !== 1 || r.tpl[0] !== bExpected[r.title] || r.empty);
  const o8 = bTpl.find(r => r.title === 'O8');
  record('TC-VISUAL-011', bTpl.length === Object.keys(bExpected).length && bWrong.length === 0 && !!o8 && o8.vertical,
    bWrong.length ? JSON.stringify(bWrong) : `${bTpl.length} 章`);

  // TC-VISUAL-023 samples/visual-sample.md の検証（FR-MERMAID-006, FR-VISUAL-001）。光の演出は TC-LIGHT で確かめる
  const vtplMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'visual-sample.md'), 'utf8');
  await setMode(page, { style: 'std', appearance: 'light' });
  await setDocument(page, vtplMd);

  await setMode(page, { style: 'shapes', appearance: 'light' });
  const showcase = await page.evaluate(() => {
    const root = document.getElementById('visual-stage-container');
    // 章を位置で探すため、続きのページ（版面の比率のページ割り。縦長の画面は 10:16）を除く
    const slabs = Array.from(root.querySelectorAll('.exhibition-slab:not(.is-continuation)'));
    const tpls = slabs.map(s => Array.from(s.classList).filter(c => c.startsWith('vs-tpl-')).map(c => c.slice(7))[0]);
    const splitStd = slabs[9];
    const splitWide = slabs[10];
    const wrap = root.querySelector('.exhibition-wrap');
    const slab12 = slabs[12];
    const tableWrap = slab12 ? slab12.querySelector('.table-container') : null;
    const tableEl = slab12 ? slab12.querySelector('table') : null;
    const tableContained = !!(slab12 && tableWrap && tableEl
      && tableWrap.getBoundingClientRect().right <= slab12.getBoundingClientRect().right + 1);
    const specPills = Array.from(root.querySelectorAll('.vs-cover-spec-pill')).map(el => el.getAttribute('data-spec-label'));
    const hasMetrics = slabs[4] ? slabs[4].querySelectorAll('.vs-metric-item .vs-metric-value').length === 4 : false;
    // 章を続きのページに分けたとき（DD-VISUAL-105）、コードは続きのページにあることがある
    const withConts = s => {
      const list = [s];
      for (let n = s.nextElementSibling; n && n.classList.contains('is-continuation'); n = n.nextElementSibling) list.push(n);
      return list;
    };
    const hasCodeShowcase = slabs[13] ? withConts(slabs[13]).some(p => !!p.querySelector('pre.vs-code-block .vs-code-copy-btn')) : false;
    const hasTimeline = slabs[14] ? !!slabs[14].querySelector('ul.vs-points-timeline .vs-timeline-badge') : false;
    const hasCompare = slabs[15] ? !!(slabs[15].querySelector('.vs-compare-before') && slabs[15].querySelector('.vs-compare-after')) : false;
    // 16 章: 用語集（FR-VISUAL-011）、17 章: コールアウト（FR-MARKDOWN-005）
    const glossaryRows = slabs[16] ? slabs[16].querySelectorAll('dl.vs-glossary > .vs-gloss-row > dt + dd').length : 0;
    const calloutTypes = slabs[17] ? Array.from(slabs[17].querySelectorAll('.md-alert')).map(a => a.className.replace('md-alert md-alert-', '')) : [];
    return {
      slabCount: slabs.length,
      tpls,
      split9Stacked: splitStd ? splitStd.classList.contains('is-stacked') : true,
      split10Stacked: splitWide ? splitWide.classList.contains('is-stacked') : false,
      split10Contained: splitWide && wrap ? splitWide.getBoundingClientRect().width <= wrap.getBoundingClientRect().width + 1 : false,
      tableContained,
      specPills,
      hasMetrics,
      hasCodeShowcase,
      hasTimeline,
      hasCompare,
      glossaryRows,
      calloutTypes
    };
  });
  // STAGE 10（横に広い図）で、1:1 は実寸（viewBox の幅）で表示され、Fit と大きさが変わること。
  // 幅は組みの px で測る（ページは transform で拡縮して表示する。#503）。Fit と 1:1 のどちらが大きいかは、
  // ページの組みの幅（下限の倍率では表示より広く組む）で変わるため、大小は問わない
  const svgLayoutWidth = () => page.evaluate(() => {
    const svg = document.querySelector('#visual-stage-container [data-stage-index="1"] > svg');
    if (!svg) return { width: 0, vb: 0 };
    const vp = svg.parentElement;
    const k = vp.offsetWidth ? vp.getBoundingClientRect().width / vp.offsetWidth : 1;
    return { width: svg.getBoundingClientRect().width / k, vb: svg.viewBox.baseVal.width };
  });
  const wideFitWidth = (await svgLayoutWidth()).width;
  await selectScale(page, '#visual-stage-container [data-action="scale-actual"][data-index="1"]');
  const wideActual = await svgLayoutWidth();
  await page.click('#visual-stage-container [data-action="scale-fit"][data-index="1"]');
  const scaleWideOk = Math.abs(wideActual.width - wideFitWidth) > 10 && Math.abs(wideActual.width - wideActual.vb) <= 2;

  // Canvas 表示（全幅プレビュー）で STAGE 12 の 7 列テーブルが横スクロールなしでスラブ内に 100% 収まることも確認する
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await waitFrames(page, 2);
  const canvasTableFits = await page.evaluate(() => {
    const slab12 = document.querySelectorAll('#visual-stage-container .exhibition-slab:not(.is-continuation)')[12];
    const tableWrap = slab12 ? slab12.querySelector('.table-container') : null;
    const tableEl = slab12 ? slab12.querySelector('table') : null;
    return !!(slab12 && tableWrap && tableEl
      && tableWrap.scrollWidth <= tableWrap.clientWidth + 1
      && tableEl.getBoundingClientRect().right <= slab12.getBoundingClientRect().right + 1);
  });
  await captureShot(page.locator('#visual-stage-container .exhibition-slab:not(.is-continuation)').nth(12), 'vtpl-showcase-wide-table.png');
  await page.click('.view-mode-btn[data-view-mode="split"]');
  await waitFrames(page, 2);

  const showcaseExpectedTpls = ['lead', 'lead', 'standard', 'points', 'points', 'standard', 'steps', 'steps', 'quote', 'split', 'split', 'standard', 'standard', 'standard', 'points', 'points', 'glossary', 'standard'];
  const showcaseOk = showcase.slabCount === 18
    && showcase.glossaryRows === 8
    && JSON.stringify(showcase.calloutTypes) === JSON.stringify(['tip', 'important', 'warning'])
    && JSON.stringify(showcase.tpls) === JSON.stringify(showcaseExpectedTpls)
    && !showcase.split9Stacked
    && showcase.split10Stacked
    && showcase.split10Contained
    && showcase.tableContained
    && showcase.specPills.length === 4
    && showcase.hasMetrics
    && showcase.hasCodeShowcase
    && showcase.hasTimeline
    && showcase.hasCompare
    && canvasTableFits
    && scaleWideOk;
  record('TC-VISUAL-023', showcaseOk, JSON.stringify({ wideFitWidth, wideActual, canvasTableFits, ...showcase }));

  if (CAPTURE_SHOTS) {
    const showcaseShots = [
      [6, 'vtpl-showcase-steps-flow.png'],
      [9, 'vtpl-showcase-split-flow.png'],
      [10, 'vtpl-showcase-wide-diagram.png'],
      [11, 'vtpl-showcase-tall-diagrams.png']
    ];
    for (const [idx, fname] of showcaseShots) {
      const loc = page.locator('#visual-stage-container .exhibition-slab:not(.is-continuation)').nth(idx);
      await captureShot(loc, fname);
    }
  }

  if (page.consoleErrors.length) record('TC-VISUAL-CONSOLE', false, JSON.stringify(page.consoleErrors));
  await page.close();
}

module.exports = {
  testVisualTemplates
};
