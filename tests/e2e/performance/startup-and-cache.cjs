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


async function testStartupAndCache(browser) {
  const page = await openApp(browser, { mode: 'fast' });
  await waitRendered(page);
  const libs = () => page.evaluate(() => ({
    mermaid: !!window.mermaid,
    katex: !!window.katex,
    tailwindCdn: !!document.querySelector('script[src*="cdn.tailwindcss.com"]') || typeof window.tailwind !== 'undefined',
    tailwindCss: !!document.querySelector('link[href$="css/tailwind.css"]'),
    headerFlex: getComputedStyle(document.querySelector('header')).display,
    menuHidden: getComputedStyle(document.getElementById('file-menu')).display
  }));
  const atStart = await libs();
  await page.evaluate(() => { document.getElementById('markdown-editor').value = '# 図も数式もない文書\n\n本文です。'; renderApp(); });
  await waitRendered(page);
  const plain = await libs();
  // loadSample はエディタが空でなくなるのを待つため、読み込みの前に空に戻す
  await page.evaluate(() => { document.getElementById('markdown-editor').value = ''; lastLoadedMarkdown = ''; renderApp(); });
  await loadSample(page);
  await page.waitForFunction(() => window.katex && document.querySelector('#standard-doc-container .lucivo-math .katex'));
  const withSample = await libs();
  record('TC-PERFORMANCE-001', !atStart.mermaid && !atStart.katex && !atStart.tailwindCdn && atStart.tailwindCss && atStart.headerFlex === 'flex' && atStart.menuHidden === 'none'
    && !plain.mermaid && !plain.katex && withSample.mermaid && withSample.katex, JSON.stringify({ atStart, plain, withSample }));

  // TC-PERFORMANCE-002 キャッシュから表示するときは、Fit の計算と数式の描画をやり直さない
  const timing = await page.evaluate(() => {
    const before = { fit: fitCache.size, math: mathCache.size };
    let computed = 0;
    const orig = window.getComputedStyle;
    window.getComputedStyle = function (...args) { computed++; return orig.apply(this, args); };
    const t0 = performance.now();
    renderApp();
    const ms = performance.now() - t0;
    window.getComputedStyle = orig;
    return { before, after: { fit: fitCache.size, math: mathCache.size }, getComputedStyleCalls: computed, renderMs: +ms.toFixed(1) };
  });
  record('TC-PERFORMANCE-002', timing.before.fit >= 18 && timing.before.math >= 5 && timing.after.fit === timing.before.fit && timing.after.math === timing.before.math && timing.getComputedStyleCalls === 0,
    JSON.stringify(timing));

  // TC-PERFORMANCE-003 長い文書の追従は描画時に作った見出し一覧を引き、入力・移動ごとに querySelectorAll をやり直さない
  await page.setViewportSize({ width: 1280, height: 800 });
  const longMd = Array.from({ length: 200 }, (_, i) => `## ${i + 1}. 見出し ${i + 1}\n\n${'本文行\n'.repeat(18)}`).join('\n');
  await page.evaluate(md => {
    const editor = document.getElementById('markdown-editor');
    editor.value = md;
    renderApp();
  }, longMd);
  await waitRendered(page);
  await page.click('.view-mode-btn[data-view-mode="split"]');
  const followPerf = await page.evaluate(async () => {
    const editor = document.getElementById('markdown-editor');
    const scroller = document.getElementById('preview-scroll');
    const container = document.getElementById('standard-doc-container');
    let qsaCalls = 0;
    const origQsa = container.querySelectorAll.bind(container);
    container.querySelectorAll = function (sel) {
      if (sel === '[data-src-line]') qsaCalls++;
      return origQsa(sel);
    };
    const pos150 = editor.value.indexOf('## 150.');
    const pos199 = editor.value.indexOf('## 199.');
    editor.focus();
    const t0 = performance.now();
    editor.setSelectionRange(pos150 + 3, pos150 + 3);
    editor.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown', bubbles: true }));
    await new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); });
    const at150 = Math.round(scroller.scrollTop);
    // 同じ見出し区間のまま 1 文字入力・BackSpace をシミュレート（250ms の再描画待ち前）
    const editPos = pos150 + 12;
    editor.setSelectionRange(editPos, editPos);
    editor.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: 'a', bubbles: true }));
    editor.value = editor.value.slice(0, editPos) + 'a' + editor.value.slice(editPos);
    editor.setSelectionRange(editPos + 1, editPos + 1);
    editor.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'a', bubbles: true }));
    await new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); });
    editor.setSelectionRange(pos199 + 3, pos199 + 3);
    editor.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown', bubbles: true }));
    await new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(r)); });
    const ms = performance.now() - t0;
    const at199 = Math.round(scroller.scrollTop);
    container.querySelectorAll = origQsa;
    return { qsaCalls, at150, at199, followMs: +ms.toFixed(1) };
  });
  record('TC-PERFORMANCE-003', followPerf.qsaCalls === 0 && followPerf.at150 > 0 && followPerf.at199 > followPerf.at150, JSON.stringify(followPerf));

  // TC-PERFORMANCE-004 図のキャッシュが上限（200件）を超えず、最近使った項目が残る（LRU）
  const cacheLimit = await page.evaluate(() => {
    svgCache.clear();
    fitCache.clear();
    for (let i = 0; i < 205; i++) {
      svgCache.set(`k-${i}`, `<svg>${i}</svg>`);
      fitCache.set(`k-${i}`, { minWidth: i, maxWidth: i + 10 });
      if (i === 100) {
        svgCache.get('k-0');
        fitCache.get('k-0');
      }
    }
    return {
      svgSize: svgCache.size,
      fitSize: fitCache.size,
      keptHot: svgCache.has('k-0') && fitCache.has('k-0'),
      evictedOld: !svgCache.has('k-1') && !fitCache.has('k-1'),
      keptLatest: svgCache.has('k-204') && fitCache.has('k-204')
    };
  });
  record('TC-PERFORMANCE-004', cacheLimit.svgSize === 200 && cacheLimit.fitSize === 200 && cacheLimit.keptHot && cacheLimit.evictedOld && cacheLimit.keptLatest,
    JSON.stringify(cacheLimit));

  // TC-PERFORMANCE-005 可視領域の図を優先し、図と図の間でメインスレッドへ制御を返す（#236）
  await page.setViewportSize({ width: 1280, height: 800 });
  const multiDiagramMd = Array.from({ length: 10 }, (_, i) => [
    `## ${i + 1}. 図セクション ${i + 1}`, '',
    '説明文のダミー段落です。画面の高さを十分に超える長さにするための本文です。\n\n'.repeat(10),
    '```mermaid',
    `flowchart LR`,
    `  A${i}[開始${i}] --> B${i}[処理${i}] --> C${i}[完了${i}]`,
    '```', ''
  ].join('\n')).join('\n');
  await page.evaluate(md => {
    const editor = document.getElementById('markdown-editor');
    editor.blur();
    editor.value = md;
    renderApp();
  }, multiDiagramMd);
  await waitRendered(page);
  const asyncOrder = await page.evaluate(async () => {
    const scroller = document.getElementById('preview-scroll');
    // 末尾へスクロールした状態でキャッシュを空にし、再描画の順番と割り込みを測る
    scroller.scrollTop = scroller.scrollHeight;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    svgCache.clear();
    const order = [];
    let yieldsObserved = 0;
    const origRender = mermaid.render.bind(mermaid);
    mermaid.render = async function (id, src) {
      const m = /^mermaid-render-(\d+)-/.exec(id);
      if (m) order.push(Number(m[1]));
      setTimeout(() => { yieldsObserved++; }, 0);
      return origRender(id, src);
    };
    renderApp();
    // すべて描き終えるまで待つ
    const start = performance.now();
    while (order.length < 10 && performance.now() - start < 15000) {
      await new Promise(r => setTimeout(r, 30));
    }
    mermaid.render = origRender;
    // 描画途中にモードを切り替えても古い描画結果が残らないことを確認
    svgCache.clear();
    renderApp();
    await new Promise(r => setTimeout(r, 10));
    document.getElementById('btn-visual-mode').click();
    const start2 = performance.now();
    while (document.querySelectorAll('#visual-stage-container [data-stage-index] > svg').length < 10 && performance.now() - start2 < 15000) {
      await new Promise(r => setTimeout(r, 50));
    }
    const visSvgs = document.querySelectorAll('#visual-stage-container [data-stage-index] > svg').length;
    const stdChildren = document.getElementById('standard-doc-container').children.length;
    return { order, first: order[0], yieldsObserved, visSvgs, stdChildren };
  });
  record('TC-PERFORMANCE-005', asyncOrder.order.length === 10 && asyncOrder.first >= 7 && asyncOrder.yieldsObserved >= 1 && asyncOrder.visSvgs === 10 && asyncOrder.stdChildren === 0,
    JSON.stringify(asyncOrder));

  // TC-PERFORMANCE-006 長い文書で画面外ブロックのレイアウトと描画を省き、印刷時は解除する（#238）
  await setMode(page, { style: 'std', appearance: 'light' });
  await page.evaluate(md => {
    const editor = document.getElementById('markdown-editor');
    editor.value = md;
    renderApp();
  }, longMd);
  await waitRendered(page);
  const cvScreen = await page.evaluate(() => {
    const root = document.getElementById('standard-doc-container');
    const first = root.children[0];
    const later = root.children[30];
    return {
      hasClass: root.classList.contains('has-content-visibility'),
      firstCv: first ? getComputedStyle(first).contentVisibility : null,
      laterCv: later ? getComputedStyle(later).contentVisibility : null,
      laterCis: later ? getComputedStyle(later).containIntrinsicBlockSize : null
    };
  });
  await page.emulateMedia({ media: 'print' });
  const cvPrint = await page.evaluate(() => {
    const later = document.getElementById('standard-doc-container').children[30];
    return later ? getComputedStyle(later).contentVisibility : null;
  });
  await page.emulateMedia({ media: null });
  await page.evaluate(() => {
    const editor = document.getElementById('markdown-editor');
    editor.value = '# 短い文書\n\n段落 1\n\n段落 2';
    renderApp();
  });
  await waitRendered(page);
  const cvShort = await page.evaluate(() => document.getElementById('standard-doc-container').classList.contains('has-content-visibility'));
  record('TC-PERFORMANCE-006', cvScreen.hasClass && cvScreen.firstCv === 'visible' && cvScreen.laterCv === 'auto'
    && Boolean(cvScreen.laterCis && cvScreen.laterCis !== 'none') && cvPrint === 'visible' && !cvShort,
    JSON.stringify({ cvScreen, cvPrint, cvShort }));

  // TC-PERFORMANCE-007 高速モードの差分ブロック再描画: 未変更 DOM を保持し、全体再描画と innerHTML が一致する（#235）
  const sampleMd = fs.readFileSync(SAMPLE, 'utf8');
  await page.evaluate(md => {
    const editor = document.getElementById('markdown-editor');
    editor.value = md;
    renderApp();
  }, sampleMd);
  await waitRendered(page);
  const incResult = await page.evaluate(() => {
    const editor = document.getElementById('markdown-editor');
    const root = document.getElementById('standard-doc-container');
    const figBefore = root.querySelector('.diagram-frame');
    const tblBefore = root.querySelector('.table-container');
    const mathBefore = root.querySelector('.lucivo-math');
    const headings = root.querySelectorAll('h2[data-src-line]');
    const lastH2Before = headings[headings.length - 1];
    const lastLineBefore = Number(lastH2Before?.dataset.srcLine || 0);

    // 先頭側の 1 段落に 1 行追記して差分再描画
    const targetText = '## 1. 見出しと段落\n';
    const edited = editor.value.replace(targetText, `${targetText}\n差分再描画テストの追記行です。\n`);
    editor.value = edited;
    const tPatch = performance.now();
    renderApp();
    const patchMs = performance.now() - tPatch;

    const figAfter = root.querySelector('.diagram-frame');
    const tblAfter = root.querySelector('.table-container');
    const mathAfter = root.querySelector('.lucivo-math');
    const headingsAfter = root.querySelectorAll('h2[data-src-line]');
    const lastH2After = headingsAfter[headingsAfter.length - 1];
    const lastLineAfter = Number(lastH2After?.dataset.srcLine || 0);
    const patchHtml = root.innerHTML;
    const hasEditedText = root.textContent.includes('差分再描画テストの追記行です。');

    // 空文書を経由して差分キャッシュを破棄し、同じ編集後文書を全体再描画して DOM 一致を確認
    editor.value = '';
    renderApp();
    editor.value = edited;
    const tFull = performance.now();
    renderApp();
    const fullMs = performance.now() - tFull;
    const fullHtml = root.innerHTML;

    return {
      sameFig: figBefore !== null && figBefore === figAfter,
      sameTbl: tblBefore !== null && tblBefore === tblAfter,
      sameMath: mathBefore !== null && mathBefore === mathAfter,
      sameLastH2: lastH2Before !== null && lastH2Before === lastH2After,
      lineDelta: lastLineAfter - lastLineBefore,
      hasEditedText,
      htmlExactMatch: patchHtml === fullHtml,
      patchMs: +patchMs.toFixed(1),
      fullMs: +fullMs.toFixed(1)
    };
  });
  record('TC-PERFORMANCE-007', incResult.sameFig && incResult.sameTbl && incResult.sameMath && incResult.sameLastH2
    && incResult.lineDelta === 2 && incResult.hasEditedText && incResult.htmlExactMatch,
    JSON.stringify(incResult));
  if (page.consoleErrors.length) record('TC-PERFORMANCE-CONSOLE', false, JSON.stringify(page.consoleErrors));
  await page.close();
}


module.exports = {
  testStartupAndCache
};
