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


function inspectEdgeStyle(isVisual) {
  const root = document.querySelector(isVisual ? '#visual-stage-container' : '#standard-doc-container');
  return Array.from(root.querySelectorAll('[id^="diagram-frame-"]')).map(card => {
    const svg = card.querySelector('[data-stage-index] > svg');
    const active = card.querySelector('.edge-curve-btn.is-active');
    const paths = svg ? Array.from(svg.querySelectorAll('path.flowchart-link, path.transition, path.relation')).map(p => p.getAttribute('d') || '') : [];
    return {
      idx: card.id.replace('diagram-frame-', ''),
      type: svg ? svg.getAttribute('aria-roledescription') : null,
      picker: card.querySelectorAll('.edge-curve-btn').length,
      active: active ? active.getAttribute('data-curve') : null,
      pressed: active ? active.getAttribute('aria-pressed') : null,
      curved: paths.some(d => /C/.test(d)),
      sig: paths.join('|').slice(0, 200)
    };
  });
}

// クラス図の線の端の向き（DD-MERMAID-084）を調べる。ページ内で実行する。
// 記号（継承の三角形など）が付く端ごとに、端の区間が縦（x の差が 0.5px 未満）かを返す
function inspectClassEdgeEnds(isVisual) {
  const root = document.querySelector(isVisual ? '#visual-stage-container' : '#standard-doc-container');
  const svg = Array.from(root.querySelectorAll('[data-stage-index] > svg')).find(s => s.getAttribute('aria-roledescription') === 'classDiagram');
  if (!svg) return null;
  const ends = [];
  for (const p of svg.querySelectorAll('path.relation')) {
    const nums = (p.getAttribute('d') || '').match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) || [];
    const pts = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([+nums[i], +nums[i + 1]]);
    if (pts.length < 2) continue;
    const id = p.id.split('-').slice(-1)[0];
    if (p.getAttribute('marker-start')) ends.push({ id, end: 'start', dx: +Math.abs(pts[1][0] - pts[0][0]).toFixed(2) });
    if (p.getAttribute('marker-end')) {
      const n = pts.length;
      ends.push({ id, end: 'end', dx: +Math.abs(pts[n - 1][0] - pts[n - 2][0]).toFixed(2) });
    }
  }
  return { ends, vertical: ends.length > 0 && ends.every(e => e.dx < 0.5) };
}

async function testEdgeStyle(browser) {
  const page = await openApp(browser, { mode: 'fast' });
  await waitRendered(page);
  await loadSample(page);
  const byIdx = (list, idx) => list.find(c => c.idx === String(idx));

  // TC-MERMAID-060 既定: フローチャートとクラス図は直角、状態遷移図は曲線で選択があり、他の図種には選択がない
  const initial = await page.evaluate(inspectEdgeStyle, false);
  const flows = initial.filter(c => c.type === 'flowchart-v2');
  const states = initial.filter(c => c.type === 'stateDiagram');
  const classes = initial.filter(c => c.type === 'classDiagram');
  const others = initial.filter(c => !['flowchart-v2', 'stateDiagram', 'classDiagram'].includes(c.type));
  const isDefault = (c, curve, curved) => c.picker === 3 && c.active === curve && c.pressed === 'true' && c.curved === curved;
  record('TC-MERMAID-060', flows.length >= 3 && flows.every(c => isDefault(c, 'step', false))
    && states.length >= 1 && states.every(c => isDefault(c, 'smooth', true))
    && classes.length >= 1 && classes.every(c => isDefault(c, 'step', false))
    && others.every(c => c.picker === 0),
    JSON.stringify({ flows: flows.map(c => ({ idx: c.idx, active: c.active, curved: c.curved })), states: states.map(c => ({ idx: c.idx, active: c.active, curved: c.curved })), classes: classes.map(c => ({ idx: c.idx, active: c.active, curved: c.curved })), otherPickers: others.filter(c => c.picker).map(c => c.idx) }));
  // TC-MERMAID-066（高速モードの分）直角のクラス図で、記号が付く端の区間が縦になる。判定は Visual Stage の分と合わせて後で記録する
  const classEndsFast = await page.evaluate(inspectClassEdgeEnds, false);

  // TC-MERMAID-065 状態遷移図とクラス図も、図ごとに形状を変えられる
  const st = states[0].idx, cl = classes[0].idx;
  await page.click(`#standard-doc-container .edge-curve-btn[data-index="${st}"][data-curve="straight"]`);
  await waitRendered(page);
  await page.click(`#standard-doc-container .edge-curve-btn[data-index="${cl}"][data-curve="smooth"]`);
  await waitRendered(page);
  const changed = await page.evaluate(inspectEdgeStyle, false);
  record('TC-MERMAID-065', byIdx(changed, st).active === 'straight' && !byIdx(changed, st).curved && byIdx(changed, st).sig !== byIdx(initial, st).sig
    && byIdx(changed, cl).active === 'smooth' && byIdx(changed, cl).curved,
    JSON.stringify({ state: { active: byIdx(changed, st).active, curved: byIdx(changed, st).curved }, class: { active: byIdx(changed, cl).active, curved: byIdx(changed, cl).curved } }));
  await page.setInputFiles('#file-input', SAMPLE);
  await waitRendered(page);

  // TC-MERMAID-061 1 つの図だけ形状を変えられる
  const otherFlow = flows[1].idx;
  await page.click('#standard-doc-container .edge-curve-btn[data-index="0"][data-curve="smooth"]');
  await waitRendered(page);
  const smooth = await page.evaluate(inspectEdgeStyle, false);
  await page.click('#standard-doc-container .edge-curve-btn[data-index="0"][data-curve="straight"]');
  await waitRendered(page);
  const straight = await page.evaluate(inspectEdgeStyle, false);
  const s0 = byIdx(smooth, 0), t0 = byIdx(straight, 0), i0 = byIdx(initial, 0);
  record('TC-MERMAID-061', s0.active === 'smooth' && s0.curved && t0.active === 'straight' && !t0.curved && t0.sig !== i0.sig
    && byIdx(smooth, otherFlow).active === 'step' && byIdx(smooth, otherFlow).sig === byIdx(initial, otherFlow).sig,
    JSON.stringify({ smooth: { active: s0.active, curved: s0.curved }, straight: { active: t0.active, curved: t0.curved, differsFromStep: t0.sig !== i0.sig }, other: byIdx(smooth, otherFlow).active }));

  // TC-MERMAID-062 選択は Visual Stage でも保たれ、文書全体の矢印形状の切替はない
  await setMode(page, { style: 'shapes', appearance: 'light' });
  const visual = await page.evaluate(inspectEdgeStyle, true);
  const globalSwitch = await page.evaluate(() => document.querySelectorAll('.curve-option-btn, [data-curve-set]').length);
  record('TC-MERMAID-062', byIdx(visual, 0).active === 'straight' && !byIdx(visual, 0).curved && byIdx(visual, otherFlow).active === 'step' && globalSwitch === 0,
    JSON.stringify({ visual0: byIdx(visual, 0).active, visualOther: byIdx(visual, otherFlow).active, globalSwitch }));
  const card = await page.$('#visual-stage-container #diagram-frame-0');
  if (card) await captureShot(card, 'edge-shapes-light-00-straight.png');

  // TC-MERMAID-066 直角のクラス図は、継承の三角形などの記号が付く端で、線が箱に垂直に出入りする（高速モード・Visual Stage）
  const classEndsVisual = await page.evaluate(inspectClassEdgeEnds, true);
  record('TC-MERMAID-066', !!classEndsFast && classEndsFast.vertical && classEndsFast.ends.some(e => e.end === 'start')
    && !!classEndsVisual && classEndsVisual.vertical,
    JSON.stringify({ fast: classEndsFast, visual: classEndsVisual }));
  const classCard = await page.$(`#visual-stage-container #diagram-frame-${cl}`);
  if (classCard) await captureShot(classCard, 'edge-shapes-light-class-step.png');

  // TC-MERMAID-063 ファイルを読み込み直すと既定に戻る
  await setMode(page, { style: 'std', appearance: 'light' });
  await page.setInputFiles('#file-input', SAMPLE);
  await waitRendered(page);
  const reloaded = await page.evaluate(inspectEdgeStyle, false);
  record('TC-MERMAID-063', byIdx(reloaded, 0).active === 'step' && !byIdx(reloaded, 0).curved, JSON.stringify({ after: byIdx(reloaded, 0).active }));
  if (page.consoleErrors.length) record('TC-MERMAID-CONSOLE', false, JSON.stringify(page.consoleErrors));
  await page.close();
}


async function testDiagramPanZoom(browser) {
  const page = await openStagePage(browser, { mode: 'fast' });
  // 0: 横に長く、Fit でもスクロール表示になる図。1: 小さな図
  const chain = Array.from({ length: 28 }, (_, i) => `  N${i}[工程 ${i}] --> N${i + 1}[工程 ${i + 1}]`).join('\n');
  const md = `# 図\n\n\`\`\`mermaid\nflowchart LR\n${chain}\n\`\`\`\n\n## 小さな図\n\n\`\`\`mermaid\nflowchart TD\n  A --> B\n\`\`\`\n`;
  await setDocument(page, md);
  const vpSel = i => `#preview-scroll [data-stage-index="${i}"]`;
  const vpState = i => page.evaluate(sel => {
    const vp = document.querySelector(sel);
    const svg = vp.querySelector(':scope > svg');
    const frame = vp.closest('[id^="diagram-frame-"]');
    // ページ単位のページは transform で拡縮して表示する（#503, DD-VISUAL-115）。幅は組みの px で測る
    const k = vp.offsetWidth ? vp.getBoundingClientRect().width / vp.offsetWidth : 1;
    return {
      k,
      scrollLeft: Math.round(vp.scrollLeft),
      scrollable: vp.scrollWidth > vp.clientWidth + 1,
      pannable: vp.classList.contains('is-pannable'),
      panning: vp.classList.contains('is-panning'),
      cursor: getComputedStyle(vp).cursor,
      zoomed: vp.classList.contains('is-zoomed'),
      width: Math.round(svg.getBoundingClientRect().width / k),
      vbWidth: Math.round(svg.viewBox.baseVal.width),
      activeScale: Array.from(frame.querySelectorAll('.scale-btn.is-active')).map(b => b.dataset.action)
    };
  }, vpSel(i));
  const center = async i => {
    const box = await page.locator(vpSel(i)).boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  const rows = [];
  for (const mode of ['fast', 'visual']) {
    if (mode === 'visual') {
      await page.click('#btn-visual-mode');
      await waitRendered(page);
      await page.locator(vpSel(0)).scrollIntoViewIfNeeded();
    }
    // TC-MERMAID-046: スクロール表示の図をつかんで左へ 300px 動かすと、図の右側が見える。
    // Fit は図全体を枠に収める（NFR-005）ため、100% に切り替えてスクロール表示にする
    await selectScale(page, `#preview-scroll [data-action="scale-actual"][data-index="0"]`);
    await page.locator(vpSel(0)).scrollIntoViewIfNeeded();
    await page.waitForTimeout(100);
    // ノード直上は要素ドラッグ（FR-MERMAID-011）が優先されるため、背景余白をつかんでパンする
    const vpBox0 = await page.locator(vpSel(0)).boundingBox();
    const c = { x: vpBox0.x + vpBox0.width / 2, y: vpBox0.y + 8 };
    await page.mouse.move(c.x, c.y);
    const before = await vpState(0);
    await page.mouse.down();
    await page.mouse.move(c.x - 150, c.y, { steps: 5 });
    await page.mouse.move(c.x - 300, c.y, { steps: 5 });
    const during = await vpState(0);
    await page.mouse.up();
    const after = await vpState(0);
    // スクロール表示にならない小さな図は、つかめない
    const small = await center(1);
    await page.mouse.move(small.x, small.y);
    const smallState = await vpState(1);
    // 後のテスト（TC-MERMAID-047 など）のため、Fit に戻す
    await page.click(`#preview-scroll [data-action="scale-fit"][data-index="0"]`);
    rows.push({ mode, before, during, after, smallState, pass: before.scrollable && before.pannable && before.cursor === 'grab'
      && during.panning && during.cursor === 'grabbing' && Math.abs(after.scrollLeft - before.scrollLeft - 300 / before.k) <= 3
      && !after.panning && !smallState.scrollable && !smallState.pannable && smallState.cursor !== 'grab' });
  }
  record('TC-MERMAID-046', rows.every(r => r.pass), JSON.stringify(rows));

  // 図の上にカーソルを置いてから Ctrl + ホイールを回す（拡大・縮小でスクロールすると、カーソルの下の要素が変わるため）
  const ctrlWheelOn = async (i, deltaY, times = 1) => {
    for (let k = 0; k < times; k++) {
      await page.locator(vpSel(i)).scrollIntoViewIfNeeded();
      const s = await page.locator(`${vpSel(i)} > svg`).boundingBox();
      await page.mouse.move(s.x + Math.min(s.width / 2, 20), s.y + s.height / 2);
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, deltaY);
      await page.keyboard.up('Control');
    }
    await page.waitForTimeout(100);
  };
  // TC-MERMAID-047: Ctrl + ホイールで、その図だけが拡大・縮小し、上限と下限で止まる。スクロール表示の図では、カーソルの下の点が保たれる
  const zoomRows = [];
  for (const mode of ['visual', 'fast']) {
    if (mode === 'fast') {
      await page.click('#btn-mode-fast');
      await waitRendered(page);
    }
    const start = await vpState(1);
    const other = await vpState(0);
    await ctrlWheelOn(1, -300);
    const zoomedIn = await vpState(1);
    await ctrlWheelOn(1, -500, 12);
    const maxed = await vpState(1);
    await ctrlWheelOn(1, 500, 20);
    const minned = await vpState(1);
    const otherAfter = await vpState(0);
    // 0 の図（スクロール表示）の、表示枠の中央の点で拡大する
    await page.locator(vpSel(0)).scrollIntoViewIfNeeded();
    const vbox = await page.locator(vpSel(0)).boundingBox();
    const box = await page.locator(`${vpSel(0)} > svg`).boundingBox();
    const px = vbox.x + vbox.width / 2;
    const py = box.y + box.height / 2;
    const fx = (px - box.x) / box.width;
    await page.mouse.move(px, py);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -300);
    await page.keyboard.up('Control');
    await page.waitForTimeout(100);
    const box2 = await page.locator(`${vpSel(0)} > svg`).boundingBox();
    const anchorDx = Math.round(Math.abs(box2.x + box2.width * fx - px));
    const anchorDy = Math.round(Math.abs(box2.y + box2.height / 2 - py));
    const anchorGrew = box2.width > box.width * 1.3;
    // プレビューのスクロールが端に達したときは、縦方向の点を保てない（スクロールできる範囲までしか動かせない）
    const atScrollEdge = await page.evaluate(sel => {
      const sc = findScrollParent(document.querySelector(sel));
      return sc.scrollTop <= 0 || sc.scrollTop >= sc.scrollHeight - sc.clientHeight - 1;
    }, vpSel(0));
    const pageZoom = await page.evaluate(() => window.visualViewport.scale);
    zoomRows.push({ mode, start, zoomedIn, maxed, minned, anchorDx, anchorDy, anchorGrew, atScrollEdge, pageZoom,
      pass: zoomedIn.zoomed && zoomedIn.width > start.width * 1.4 && zoomedIn.activeScale.length === 0
        && Math.abs(maxed.width - maxed.vbWidth * 4) <= 3 && Math.abs(minned.width - minned.vbWidth * 0.25) <= 2
        && otherAfter.width === other.width && !otherAfter.zoomed
        && anchorGrew && anchorDx <= 3 && (anchorDy <= 3 || atScrollEdge) && pageZoom === 1 });
    // 次のモードの確認のため、倍率を戻す
    await page.click(`#preview-scroll [data-action="scale-fit"][data-index="0"]`);
    await page.click(`#preview-scroll [data-action="scale-fit"][data-index="1"]`);
  }
  record('TC-MERMAID-047', zoomRows.every(r => r.pass), JSON.stringify(zoomRows));

  // TC-MERMAID-048: Fit / 1:1 を選ぶと Ctrl + ホイールの倍率を解除する。ホイールだけ（Ctrl なし）では倍率を変えない。発表中は受け付けない
  const fitState = await vpState(1);
  await ctrlWheelOn(1, -300);
  const zoomedForFit = await vpState(1);
  await page.click(`#preview-scroll [data-action="scale-fit"][data-index="1"]`);
  const backToFit = await vpState(1);
  await ctrlWheelOn(1, -300);
  await selectScale(page, `#preview-scroll [data-action="scale-actual"][data-index="1"]`);
  const backToActual = await vpState(1);
  await page.click(`#preview-scroll [data-action="scale-fit"][data-index="1"]`);
  const plainBefore = await vpState(1);
  const b = await center(1);
  await page.mouse.move(b.x, b.y);
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(100);
  const plainAfter = await vpState(1);
  await page.evaluate(() => document.documentElement.classList.add('is-stage-show'));
  const showBefore = await vpState(1);
  await page.locator(vpSel(1)).scrollIntoViewIfNeeded();
  const b2 = await center(1);
  await page.mouse.move(b2.x, b2.y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -300);
  await page.keyboard.up('Control');
  const showAfter = await vpState(1);
  await page.evaluate(() => document.documentElement.classList.remove('is-stage-show'));
  record('TC-MERMAID-048', zoomedForFit.zoomed && !backToFit.zoomed && backToFit.width === fitState.width && backToFit.activeScale.join() === 'scale-fit'
    && !backToActual.zoomed && Math.abs(backToActual.width - backToActual.vbWidth) <= 2 && backToActual.activeScale.join() === 'scale-actual'
    && !plainAfter.zoomed && plainAfter.width === plainBefore.width && !showAfter.zoomed && showAfter.width === showBefore.width
    && page.consoleErrors.length === 0,
  JSON.stringify({ fitState, zoomedForFit, backToFit, backToActual, plainBefore, plainAfter, showBefore, showAfter, errors: page.consoleErrors }));
  await page.context().close();
}

function luminance(c) {
  const m = (c || '').match(/[\d.]+/g);
  if (!m) return null;
  const [r, g, b] = m.map(Number);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

const STAGE_QUALITY_STYLE_MD = [
  '# スタイル別図品質の検証',
  '',
  '## フローチャート',
  '',
  '```mermaid',
  'flowchart TD',
  '  A[入力] --> B[処理]',
  '  B --> C[出力]',
  '```',
  '',
  '## クラス図',
  '',
  '```mermaid',
  'classDiagram',
  '  class Document {',
  '    +String title',
  '    +render()',
  '  }',
  '  class Stage',
  '  Document --> Stage',
  '```',
  '',
  '## シーケンス図',
  '',
  '```mermaid',
  'sequenceDiagram',
  '  participant U as 利用者',
  '  participant A as Lucivo',
  '  U->>A: Markdown を開く',
  '  A-->>U: プレビューを表示',
  '```',
  '',
  '## マインドマップ',
  '',
  '```mermaid',
  'mindmap',
  '  root((Lucivo))',
  '    Markdown',
  '      見出し',
  '      表',
  '    Mermaid',
  '      フローチャート',
  '      シーケンス図',
  '    表示モード',
  '      通常モード',
  '      Visual Stage',
  '```',
  '',
  '## タイムライン',
  '',
  '```mermaid',
  'timeline',
  '  title Web 技術の歩み',
  '  1991 : WWW の公開',
  '  1995 : JavaScript の登場',
  '  2008 : HTML5 の草案',
  '  2014 : HTML5 の勧告',
  '```',
  '',
  '## 円グラフ',
  '',
  '```mermaid',
  'pie title 利用ブラウザの割合',
  '  "Chrome" : 62',
  '  "Safari" : 20',
  '  "Edge" : 12',
  '  "その他" : 6',
  '```'
].join('\n');

// TC-MERMAID-016, 017, 023, 024: 安全性、Visual Stage の細部と Dark
async function testVisualStageQuality(browser) {
  const page = await openApp(browser, { mode: 'fast' });
  await waitRendered(page);

  // TC-MERMAID-016 Mermaid の図の中の HTML とクリック時のスクリプト呼び出しが無効
  const mermaidXss = await page.evaluate(async () => {
    const ed = document.getElementById('markdown-editor');
    ed.value = '# 図の安全性\n\n```mermaid\nflowchart TD\n  A["<img src=x onerror=window.__mxss=1>"] --> B\n  click A call alert(1)\n  click B "javascript:window.__mxss=2"\n```\n';
    renderApp();
    return true;
  });
  await waitRendered(page);
  await waitFrames(page, 2);
  const mx = await page.evaluate(() => {
    const svg = document.querySelector('#standard-doc-container [data-stage-index="0"] svg');
    const handlers = svg ? Array.from(svg.querySelectorAll('*')).filter(el => Array.from(el.attributes).some(a => /^on/i.test(a.name))).length : -1;
    return { svg: !!svg, imgs: svg ? svg.querySelectorAll('img').length : -1, eventHandlers: handlers, jsLinks: svg ? svg.querySelectorAll('a[href^="javascript"], a[*|href^="javascript"]').length : -1, xss: !!window.__mxss };
  });
  // Mermaid の strict は、HTML タグを文字にせず、DOMPurify で危険な属性を取り除く。img 要素は残るが、イベント属性は残らない。
  // テストで書いた img（src=x）の読み込みエラーはコンソールに出るため、ここまでのエラーは集計から外す
  page.consoleErrors = page.consoleErrors.filter(e => !/ERR_FILE_NOT_FOUND|Failed to load resource|Not allowed to load local resource/.test(e));
  record('TC-MERMAID-016', mermaidXss && mx.svg && mx.eventHandlers === 0 && mx.jsLinks === 0 && !mx.xss, JSON.stringify(mx));

  // TC-MERMAID-017 Visual Stage の見出しの文字は HTML として解釈されない
  await page.evaluate(() => {
    const ed = document.getElementById('markdown-editor');
    ed.value = '# &lt;img src=x onerror="window.__hxss=1"&gt;\n\n## &lt;img src=x onerror="window.__hxss=2"&gt;\n\n本文\n';
  });
  await setMode(page, { style: 'shapes', appearance: 'light' });
  await waitFrames(page, 2);
  const hx = await page.evaluate(() => {
    const root = document.getElementById('visual-stage-container');
    return { imgs: root.querySelectorAll('img').length, heroText: (root.querySelector('.exhibition-hero h1') || {}).textContent, xss: !!window.__hxss };
  });
  record('TC-MERMAID-017', hx.imgs === 0 && !hx.xss && /<img src=x/.test(hx.heroText || ''), JSON.stringify(hx));

  // 以降は samples/notation_sample.md で確かめる
  await setMode(page, { style: 'std', appearance: 'light' });
  await loadSample(page);

  // TC-MERMAID-043 小さな図は 1.5 倍までしか拡大しない。1:1 は元の大きさ
  const scale = await page.evaluate(() => {
    const svg = document.querySelector('#standard-doc-container [data-stage-index="0"] > svg');
    return +(svg.getBoundingClientRect().width / svg.viewBox.baseVal.width).toFixed(2);
  });
  await selectScale(page, '#standard-doc-container [data-action="scale-actual"][data-index="0"]');
  const actual = await page.evaluate(() => {
    const svg = document.querySelector('#standard-doc-container [data-stage-index="0"] > svg');
    return { width: svg.getBoundingClientRect().width, vb: svg.viewBox.baseVal.width };
  });
  record('TC-MERMAID-043', scale <= 1.51 && scale >= 1.2 && Math.abs(actual.width - actual.vb) <= 2, JSON.stringify({ fitScale: scale, actual }));

  // TC-MERMAID-023 Visual Stage の細部: Cards の帯と文字、Circles のキャメル色の文字、ヒーローの固定文言、Dark の表の区切り線
  await setMode(page, { style: 'cards', appearance: 'light' });
  const cards = await page.evaluate(() => {
    const svg = document.querySelector('#visual-stage-container [data-stage-index="0"] svg');
    return Array.from(svg.querySelectorAll('g.node')).map(g => {
      const cap = Array.from(g.querySelectorAll('rect')).find(r => /vis-cap/.test(r.style.fill || ''));
      const label = g.querySelector(':scope > .label');
      if (!cap || !label) return null;
      // ラベルの枠（行の高さを含む箱）の中心が帯より下にあり、枠と帯の重なりが 2px 以内であること
      const box = (label.querySelector('foreignObject div, text') || label).getBoundingClientRect();
      const capBottom = cap.getBoundingClientRect().bottom;
      return { overlap: +(capBottom - box.top).toFixed(1), centerBelow: (box.top + box.bottom) / 2 > capBottom };
    }).filter(v => v !== null);
  });
  await setMode(page, { style: 'circles', appearance: 'light' });
  const camel = await page.evaluate(() => {
    const svg = document.querySelector('#visual-stage-container [data-stage-index="0"] svg');
    const node = Array.from(svg.querySelectorAll('g.node')).find(g => {
      const shape = g.querySelector('rect, polygon');
      return shape && getComputedStyle(shape).fill === 'rgb(236, 182, 116)';
    });
    const text = node && node.querySelector('.nodeLabel, foreignObject span, text');
    return { found: !!node, color: text ? getComputedStyle(text).color : null, hero: document.querySelector('#visual-stage-container').textContent.includes('EDITORIAL INFOGRAPHIC STUDIO') };
  });
  await setMode(page, { style: 'shapes', appearance: 'dark' });
  const table = await page.evaluate(() => {
    const td = document.querySelector('#visual-stage-container .exhibition-slab td');
    const slab = td.closest('.exhibition-slab');
    // Visualモードの表は横の罫線で組む（DTP-VTPL-110）。区切り線は行の下端の線で調べる
    return { border: getComputedStyle(td).borderBottomColor, style: getComputedStyle(td).borderBottomStyle, slab: getComputedStyle(slab).backgroundColor };
  });
  const detail = {
    cardsMaxOverlap: Math.max(...cards.map(c => c.overlap)), cardsCenterBelow: cards.every(c => c.centerBelow), cardsCount: cards.length,
    camelText: camel.color, camelLum: camel.color && +luminance(camel.color).toFixed(2), fixedHero: camel.hero, table
  };
  record('TC-MERMAID-023', cards.length >= 3 && detail.cardsCenterBelow && detail.cardsMaxOverlap <= 2 && camel.found && detail.camelLum < 0.4 && !camel.hero && table.style !== 'none' && table.border !== table.slab, JSON.stringify(detail));

  // TC-MERMAID-049 Visual Stage の自動 2 段組みレイアウトと 1 段組みへの自動フォールバック（FR-MERMAID-006, DD-MERMAID-060〜062）
  await setMode(page, { style: 'shapes', appearance: 'light' });
  const setLayout038 = async id => {
    await page.evaluate(layoutId => document.querySelector(`#layout-menu [data-layout-id="${layoutId}"]`).click(), id);
    await waitFrames(page, 2);
    await page.waitForFunction(() => !document.documentElement.dataset.pageFit, null, { timeout: 30000 });
  };
  await setLayout038('scroll');
  const splitCheck = await page.evaluate(() => {
    const root = document.getElementById('visual-stage-container');
    const slabs = Array.from(root.querySelectorAll('.exhibition-slab'));
    const findSlab = titleRe => slabs.find(s => { const h2 = s.querySelector('h2'); return h2 && titleRe.test(h2.textContent); });
    const inspectSlab = s => {
      const isSplit = s.classList.contains('exhibition-slab-split');
      const isStacked = s.classList.contains('is-stacked');
      const prose = s.querySelector('.exhibition-slab-prose');
      const fig = s.querySelector('.exhibition-slab-figure');
      const vp = s.querySelector('.exhibition-viewport');
      const pr = prose ? prose.getBoundingClientRect() : null;
      const fr = fig ? fig.getBoundingClientRect() : null;
      return {
        isSplit,
        isStacked,
        sideBySide: !!(pr && fr && fr.left >= pr.right - 2 && Math.abs(fr.top - pr.top) < 40),
        stackedPos: !!(pr && fr && fr.top >= pr.bottom - 2),
        overflow: vp ? vp.scrollWidth > vp.clientWidth + 1 : false
      };
    };
    return {
      flow9: inspectSlab(findSlab(/フローチャート$/)),
      state12: inspectSlab(findSlab(/^STAGE \d+状態遷移図$/)),
      bigFlow23: inspectSlab(findSlab(/大きなフローチャート/)),
      bigState24: inspectSlab(findSlab(/大きな状態遷移図/)),
      textOnly1: inspectSlab(findSlab(/見出しと段落/)),
      diagOnly10: inspectSlab(findSlab(/シーケンス図/)),
      twoDiags25: inspectSlab(findSlab(/図の中の数式/))
    };
  });
  const firstSplitSlab = await page.$('#visual-stage-container .exhibition-slab-split:not(.is-stacked)');
  if (firstSplitSlab) await captureShot(firstSplitSlab, 'slab-split-shapes-light.png');

  // TC-MERMAID-050 2 段組みの右カラムの図のカードで、札（INFOGRAPHIC // 01）が 1 行に収まる（#153）
  await page.waitForFunction(() => document.querySelector('#visual-stage-container .exhibition-slab-split:not(.is-stacked) .exhibition-diagram-header'), null, { timeout: 5000 });
  const tag = await page.evaluate(() => {
    const slab = document.querySelector('#visual-stage-container .exhibition-slab-split:not(.is-stacked)');
    const header = slab.querySelector('.exhibition-diagram-header');
    const label = header.querySelector(':scope > div:first-child > span:last-child');
    const cs = getComputedStyle(label);
    const range = document.createRange();
    range.selectNodeContents(label);
    return { text: label.textContent.trim(), lines: range.getClientRects().length, whiteSpace: cs.whiteSpace, height: +label.getBoundingClientRect().height.toFixed(1), fontSize: parseFloat(cs.fontSize) };
  });
  record('TC-MERMAID-050', tag.lines === 1 && tag.whiteSpace === 'nowrap' && tag.height <= tag.fontSize * 2, JSON.stringify(tag));

  // TC-MERMAID-051 2 段組みの解説の置き方と、図の拡大の上限（DTP-VTPL-060, DD-MERMAID-063, #146）
  // 章の高さが中身で決まる表示（縦スクロール scroll）で確かめる。ページ区切り用途では、章が版面の比率の箱になり、
  // 図の高さは版面の残りで決まるため（DD-VISUAL-103）、画面より長い図の上限は働かない
  const proseFit = await page.evaluate(() => {
    const root = document.getElementById('visual-stage-container');
    const slabs = Array.from(root.querySelectorAll('.exhibition-slab'));
    const findSlab = titleRe => slabs.find(s => { const h2 = s.querySelector('h2'); return h2 && titleRe.test(h2.textContent); });
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const measure = s => {
      const body = s.querySelector('.exhibition-slab-body').getBoundingClientRect();
      const prose = s.querySelector('.exhibition-slab-prose');
      const svg = s.querySelector('.exhibition-viewport > svg');
      const boxes = Array.from(prose.children).map(el => el.getBoundingClientRect());
      const round = v => +v.toFixed(1);
      return {
        stacked: s.classList.contains('is-stacked'),
        lead: !!prose.querySelector(':scope > .vs-lead'),
        above: round(Math.min(...boxes.map(b => b.top)) - body.top),
        below: round(body.bottom - Math.max(...boxes.map(b => b.bottom))),
        svgH: round(svg.getBoundingClientRect().height),
        naturalH: round(svg.viewBox.baseVal.height)
      };
    };
    window.__measureSplitProse = title => measure(findSlab(new RegExp(title)));
    return { rem, state12: measure(findSlab(/^STAGE \d+状態遷移図$/)), flow9: measure(findSlab(/フローチャート$/)), bigFlow23: measure(findSlab(/大きなフローチャート/)) };
  });
  // 画面より長い図（24 章）は、Canvas 表示の幅で 2 段組みになる。content-visibility: auto で画面外の間は 2 段組み再判定を省略するため、対象スラブへスクロールしてから確かめる
  await page.click('[data-view-mode="canvas"]');
  await waitRendered(page);
  await page.evaluate(() => {
    const slab = Array.from(document.querySelectorAll('#visual-stage-container .exhibition-slab'))
      .find(s => /大きな状態遷移図/.test(s.querySelector('h2')?.textContent || ''));
    if (slab) slab.scrollIntoView({ block: 'center' });
  });
  await page.waitForFunction(() => { const m = window.__measureSplitProse('大きな状態遷移図'); return !m.stacked && m.svgH > 0; }, null, { timeout: 30000 }).catch(() => {});
  proseFit.bigState24 = await page.evaluate(() => window.__measureSplitProse('大きな状態遷移図'));
  await page.click('[data-view-mode="split"]');
  await waitRendered(page);
  await setLayout038('slide');
  const offsetCap = 18 * proseFit.rem;
  const heightCap = 30 * proseFit.rem;
  // 上の空きは下の空きと同じ（中央）か、上限（--split-prose-offset）で止まる
  const centered = m => !m.stacked && (m.above <= offsetCap + 1) && (Math.abs(m.above - m.below) <= 2 || (Math.abs(m.above - offsetCap) <= 1 && m.below > m.above));
  // 等倍の幅は 1px 単位に切り上げるため、高さは 1% まで大きくなる
  const fitCapped = m => m.svgH <= Math.max(m.naturalH, heightCap) * 1.01 + 1;
  record('TC-MERMAID-051',
    proseFit.state12.lead && !proseFit.flow9.lead
      && centered(proseFit.state12) && centered(proseFit.flow9) && centered(proseFit.bigState24)
      && proseFit.state12.above > 20 && Math.abs(proseFit.bigState24.above - offsetCap) <= 1
      && fitCapped(proseFit.state12) && fitCapped(proseFit.flow9)
      && proseFit.bigFlow23.stacked && proseFit.bigFlow23.above <= 1,
    JSON.stringify(proseFit));

  // 9 章の図を 1:1 に切り替えると 1 段組み（is-stacked）になり、Fit に戻すと 2 段組みに戻る
  await selectScale(page, '#visual-stage-container [data-action="scale-actual"][data-index="0"]');
  const actualStacked = await page.evaluate(() => {
    const s = document.querySelector('#visual-stage-container #diagram-frame-0').closest('.exhibition-slab');
    const pr = s.querySelector('.exhibition-slab-prose').getBoundingClientRect();
    const fr = s.querySelector('.exhibition-slab-figure').getBoundingClientRect();
    return s.classList.contains('is-stacked') && fr.top >= pr.bottom - 2;
  });
  await page.click('#visual-stage-container [data-action="scale-fit"][data-index="0"]');

  // 縦スクロール（scroll）では画面幅 767px 以下で 1 段組み（上下配置）になる
  await setLayout038('scroll');
  const viewH038 = isWebKit ? 1200 : 16000;
  await page.setViewportSize({ width: 640, height: viewH038 });
  const narrowStacked = await page.evaluate(() => {
    const s = document.querySelector('#visual-stage-container #diagram-frame-0').closest('.exhibition-slab');
    const pr = s.querySelector('.exhibition-slab-prose').getBoundingClientRect();
    const fr = s.querySelector('.exhibition-slab-figure').getBoundingClientRect();
    return fr.top >= pr.bottom - 2;
  });
  await page.setViewportSize({ width: 1300, height: viewH038 });
  await setLayout038('slide');

  const splitOk = splitCheck.flow9.isSplit && !splitCheck.flow9.isStacked && splitCheck.flow9.sideBySide && !splitCheck.flow9.overflow
    && splitCheck.state12.isSplit && !splitCheck.state12.isStacked && splitCheck.state12.sideBySide && !splitCheck.state12.overflow
    && splitCheck.bigFlow23.isSplit && splitCheck.bigFlow23.isStacked && splitCheck.bigFlow23.stackedPos
    && splitCheck.bigState24.isSplit && splitCheck.bigState24.isStacked && splitCheck.bigState24.stackedPos
    && !splitCheck.textOnly1.isSplit && !splitCheck.diagOnly10.isSplit && !splitCheck.twoDiags25.isSplit
    && actualStacked && narrowStacked;
  record('TC-MERMAID-049', splitOk, JSON.stringify({ ...splitCheck, actualStacked, narrowStacked }));

  // TC-MERMAID-029 ガント・タイムライン・ジャーニーの文字が読める大きさで、日付や登場人物の色が崩れない（#149）
  const readable = await page.evaluate(() => {
    const root = document.getElementById('visual-stage-container');
    const svgOf = type => Array.from(root.querySelectorAll('[data-stage-index] > svg')).find(s => s.getAttribute('aria-roledescription') === type);
    // 文字の大きさは、図そのものの大きさ（表示の倍率を掛ける前）で調べる。表示の倍率は画面の幅で変わるため
    const shown = (svg, selector) => Array.from(svg.querySelectorAll(selector)).filter(el => el.textContent.trim() && getComputedStyle(el).display !== 'none')
      .map(el => parseFloat(getComputedStyle(el).fontSize));
    const min = list => +Math.min(...list).toFixed(1);
    const gantt = svgOf('gantt');
    const timeline = svgOf('timeline');
    const journey = svgOf('journey');
    // 見えている日付同士が重ならない
    const ticks = Array.from(gantt.querySelectorAll('g.grid .tick text')).filter(t => getComputedStyle(t).display !== 'none').map(t => t.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    const tickOverlap = ticks.some((r, i) => i > 0 && r.left < ticks[i - 1].right - 0.5);
    // バーの中の作業名は、バーの幅に収まる
    const taskOverflow = Array.from(gantt.querySelectorAll('text.taskText')).some(t => {
      const tr = t.getBoundingClientRect();
      return !Array.from(gantt.querySelectorAll('rect.task')).some(rect => { const r = rect.getBoundingClientRect(); return tr.left >= r.left - 1 && tr.right <= r.right + 1 && tr.top >= r.top - 1 && tr.bottom <= r.bottom + 1; });
    });
    const chroma = color => { const v = color.match(/[\d.]+/g).slice(0, 3).map(Number); return (Math.max(...v) - Math.min(...v)) / 255; };
    const box = svg => { const b = svg.getBBox(); const v = svg.viewBox.baseVal; return +((b.width * b.height) / (v.width * v.height)).toFixed(2); };
    return {
      ganttTask: min(shown(gantt, 'text.taskText, text.taskTextOutsideRight, text.taskTextOutsideLeft, text.sectionTitle')),
      ganttTick: min(shown(gantt, 'g.grid .tick text')),
      tickCount: ticks.length, tickOverlap, taskOverflow,
      timelineText: min(shown(timeline, 'text, tspan')),
      timelineFill: box(timeline),
      journeyText: min(shown(journey, 'foreignObject div.label')),
      journeyFill: box(journey),
      actorChroma: +Math.max(...Array.from(journey.querySelectorAll('circle[class^="actor-"]')).map(c => chroma(getComputedStyle(c).fill))).toFixed(2)
    };
  });
  record('TC-MERMAID-029', readable.ganttTask >= 15 && readable.ganttTick >= 12 && readable.tickCount >= 8 && !readable.tickOverlap && !readable.taskOverflow
    && readable.timelineText >= 17 && readable.journeyText >= 17 && readable.timelineFill >= 0.8 && readable.journeyFill >= 0.8 && readable.actorChroma <= 0.5, JSON.stringify(readable));

  // TC-MERMAID-030 4 象限チャートの点の名前が点と重ならず、4 つの象限の塗りが見分けられる（#151）
  const quadrant = await page.evaluate(() => {
    const root = document.getElementById('visual-stage-container');
    const svg = Array.from(root.querySelectorAll('[data-stage-index] > svg')).find(s => s.getAttribute('aria-roledescription') === 'quadrantChart');
    const points = Array.from(svg.querySelectorAll('g.data-point')).map(g => {
      const c = g.querySelector('circle').getBoundingClientRect();
      const t = g.querySelector('text').getBoundingClientRect();
      return { overlap: !(t.left >= c.right - 0.5 || t.right <= c.left + 0.5 || t.top >= c.bottom - 0.5 || t.bottom <= c.top + 0.5), near: Math.hypot((t.left + t.right) / 2 - (c.left + c.right) / 2, (t.top + t.bottom) / 2 - (c.top + c.bottom) / 2) < 80 };
    });
    const frame = svg.getBoundingClientRect();
    const fills = Array.from(svg.querySelectorAll('g.quadrant rect')).map(r => getComputedStyle(r).fill);
    const rgb = color => color.match(/[\d.]+/g).slice(0, 3).map(Number);
    const pairs = [];
    fills.forEach((a, i) => fills.slice(i + 1).forEach(b => pairs.push(Math.hypot(...rgb(a).map((v, k) => v - rgb(b)[k])))));
    return {
      points: points.length, overlap: points.some(p => p.overlap), near: points.every(p => p.near),
      inside: Array.from(svg.querySelectorAll('g.data-point text')).every(t => { const r = t.getBoundingClientRect(); return r.left >= frame.left - 1 && r.right <= frame.right + 1; }),
      quadrants: fills.length, minDistance: Math.round(Math.min(...pairs))
    };
  });
  record('TC-MERMAID-030', quadrant.points === 3 && !quadrant.overlap && quadrant.near && quadrant.inside && quadrant.quadrants === 4 && quadrant.minDistance >= 20, JSON.stringify(quadrant));

  // TC-MERMAID-024・027・028: 全 16 スタイル × Light/Dark の検証は検査対象の 6 図のみを含む軽量フィクスチャへ切り替えて実行する
  await setDocument(page, STAGE_QUALITY_STYLE_MD);

  const evalPieChart = () => page.evaluate(() => {
    const root = document.getElementById('visual-stage-container');
    const svg = Array.from(root.querySelectorAll('[data-stage-index] > svg')).find(s => s.getAttribute('aria-roledescription') === 'pie');
    const rgb = color => color.match(/[\d.]+/g).slice(0, 3).map(Number);
    const lum = color => { const [r, g, b] = rgb(color).map(c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
    const dist = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
    const slices = Array.from(svg.querySelectorAll('path.pieCircle'));
    const fills = slices.map(p => getComputedStyle(p).fill);
    const texts = Array.from(svg.querySelectorAll('text.slice')).map(t => getComputedStyle(t).fill);
    const pairs = [];
    fills.forEach((a, i) => fills.slice(i + 1).forEach(b => pairs.push(dist(a, b))));
    const swatches = Array.from(svg.querySelectorAll('g.legend rect')).map(rect => { const cs = getComputedStyle(rect); return { width: parseFloat(cs.strokeWidth), differs: cs.stroke !== cs.fill && cs.stroke !== 'none' }; });
    return {
      slices: fills.length,
      minDistance: Math.round(Math.min(...pairs)),
      opacity: Math.min(...slices.map(p => parseFloat(getComputedStyle(p).opacity))),
      minTextContrast: +Math.min(...fills.map((f, i) => contrast(f, texts[i]))).toFixed(2),
      swatchOutlined: swatches.length === fills.length && swatches.every(s => s.width >= 1 && s.differs)
    };
  });

  // TC-MERMAID-024 Dark の Visual Stage: カード背景が暗く、背景の上の線・文字が明るい（全スタイル）
  const rows = [];
  const pieDarkRows = [];
  for (const style of VISUAL_STYLES) {
    await setMode(page, { style, appearance: 'dark' });
    const colors = await page.evaluate(() => {
      const root = document.getElementById('visual-stage-container');
      const card = root.querySelector('.exhibition-diagram-card');
      const cs = getComputedStyle(card);
      const bg = (cs.backgroundImage + ' ' + cs.backgroundColor).match(/rgba?\([^)]+\)/g) || [];
      const opaque = bg.filter(c => { const a = c.match(/[\d.]+/g); return a.length < 4 || +a[3] > 0.5; });
      const svgOf = type => Array.from(root.querySelectorAll('[data-stage-index] > svg')).find(s => s.getAttribute('aria-roledescription') === type);
      const flow = svgOf('flowchart-v2'), cls = svgOf('classDiagram'), seq = svgOf('sequence');
      const edge = flow.querySelector('path.flowchart-link');
      const clsText = cls.querySelector('.nodeLabel, text');
      const lifeline = seq.querySelector('line[class~="200"], line[id^="actor"]');
      const msg = seq.querySelector('text.messageText');
      return {
        bg: opaque,
        edge: getComputedStyle(edge).stroke,
        classText: getComputedStyle(clsText).color === 'rgb(0, 0, 0)' ? getComputedStyle(clsText).fill : getComputedStyle(clsText).color,
        lifeline: getComputedStyle(lifeline).stroke,
        message: getComputedStyle(msg).fill
      };
    });
    const round2 = v => +v.toFixed(2);
    const r = {
      bgLum: round2(colors.bg.reduce((sum, c) => sum + luminance(c), 0) / colors.bg.length),
      edgeLum: round2(luminance(colors.edge)),
      classTextLum: round2(luminance(colors.classText)),
      lifelineLum: round2(luminance(colors.lifeline)),
      messageLum: round2(luminance(colors.message))
    };
    // Circles の結線はパレットの色（暗めの色を含む）のため、明るさは判定しない
    const edgeOk = style === 'circles' || r.edgeLum > 0.5;
    rows.push({ style, ok: r.bgLum < 0.3 && edgeOk && r.classTextLum > 0.6 && r.lifelineLum > 0.4 && r.messageLum > 0.6, ...r });
    const pie = await evalPieChart();
    pieDarkRows.push({ style, appearance: 'dark', ok: pie.slices === 4 && pie.minDistance >= 40 && pie.minTextContrast >= 3 && pie.swatchOutlined, ...pie });
  }
  record('TC-MERMAID-024', rows.every(r => r.ok), JSON.stringify(rows));

  // TC-MERMAID-027 Light の Visualモードのマインドマップ・タイムラインの枝の色が、誌面の淡い調子にそろう（全スタイル。#148）
  const PALETTE_FIRST = {
    glassmorphism: 'rgb(91, 92, 230)', bento: 'rgb(59, 111, 216)', neumorphism: 'rgb(91, 124, 250)',
    cyberpunk: 'rgb(24, 164, 188)', cottagecore: 'rgb(122, 148, 104)', pixel: 'rgb(212, 75, 58)',
    minimalism: 'rgb(24, 24, 27)', japandi: 'rgb(92, 110, 88)', wabisabi: 'rgb(94, 107, 82)',
    shapes: 'rgb(226, 149, 120)', cards: 'rgb(226, 149, 120)', circles: 'rgb(212, 93, 83)', editorial: 'rgb(214, 140, 140)',
    swiss: 'rgb(213, 43, 30)', synthwave: 'rgb(214, 36, 159)', deco: 'rgb(27, 42, 74)'
  };
  const branchRows = [];
  const pieLightRows = [];
  for (const style of VISUAL_STYLES) {
    await setMode(page, { style, appearance: 'light' });
    const r = await page.evaluate(() => {
      const root = document.getElementById('visual-stage-container');
      const svgOf = type => Array.from(root.querySelectorAll('[data-stage-index] > svg')).find(s => s.getAttribute('aria-roledescription') === type);
      // 彩度の目安: RGB の最大と最小の差（0〜1）。蛍光の黄緑（rgb(212, 247, 48) など）は 0.8 前後になる
      const chroma = color => { const v = color.match(/[\d.]+/g).slice(0, 3).map(Number); return (Math.max(...v) - Math.min(...v)) / 255; };
      const fills = (svg, selector) => Array.from(svg.querySelectorAll(selector)).map(el => getComputedStyle(el).fill).filter(f => /^rgb/.test(f));
      const mind = svgOf('mindmap');
      const time = svgOf('timeline');
      const mindFills = fills(mind, '.mindmap-node:not(.section-root) :is(rect, path, circle, polygon)');
      const timeFills = fills(time, '.timeline-node :is(rect, path, circle, polygon)');
      const rootShape = mind.querySelector('.section-root :is(rect, path, circle, polygon)');
      return {
        mindCount: mindFills.length, timeCount: timeFills.length,
        maxChroma: +Math.max(...mindFills.map(chroma), ...timeFills.map(chroma)).toFixed(2),
        distinct: new Set(mindFills).size,
        rootFill: getComputedStyle(rootShape).fill
      };
    });
    branchRows.push({ style, ok: r.mindCount >= 6 && r.timeCount >= 4 && r.maxChroma <= 0.5 && r.distinct >= 2 && r.rootFill === PALETTE_FIRST[style], ...r });
    const pie = await evalPieChart();
    pieLightRows.push({ style, appearance: 'light', ok: pie.slices === 4 && pie.minDistance >= 40 && pie.minTextContrast >= 3 && pie.swatchOutlined && pie.opacity === 1, ...pie });
  }
  record('TC-MERMAID-027', branchRows.every(r => r.ok), JSON.stringify(branchRows));

  // TC-MERMAID-028 円グラフの扇同士・凡例の色見本・扇の上の文字が見分けられる（全スタイル × Light / Dark。#150）
  const pieRows = [...pieLightRows, ...pieDarkRows];
  record('TC-MERMAID-028', pieRows.every(r => r.ok), JSON.stringify(pieRows));

  if (page.consoleErrors.length) record('TC-MERMAID-CONSOLE', false, JSON.stringify(page.consoleErrors));
  await page.close();
}


const SCALE_MD = [
  '# 倍率', '',
  '## 縦長の図', '',
  '```mermaid', 'flowchart TD',
  '  A[開始] --> B[手順 1] --> C[手順 2] --> D[手順 3] --> E[手順 4] --> F[手順 5] --> G[手順 6] --> H[手順 7] --> I[手順 8] --> J[終了]',
  '```', '',
  '## 横長の図', '',
  '```mermaid', 'flowchart LR',
  '  A[開始] --> B[手順 1] --> C[手順 2] --> D[手順 3] --> E[手順 4] --> F[手順 5] --> G[終了]',
  '```', ''
].join('\n');

// TC-MERMAID-044・045 図の倍率（Fit / 1:n / n:1 / 100%）と、Expand の画面の倍率（FR-MERMAID-004, DD-MERMAID-064）
async function testDiagramScaleModes(browser) {
  const page = await openStagePage(browser, { viewport: { width: 1600, height: 900 } });
  await setDocument(page, SCALE_MD);
  await setMode(page, { style: 'shapes', appearance: 'light' });
  await page.click('[data-view-mode="canvas"]');
  for (const i of [0, 1]) await scrollToSlab(page, i);
  await page.waitForFunction(() => document.querySelectorAll('#visual-stage-container .exhibition-viewport > svg').length >= 2, null, { timeout: 30000 });
  await waitRendered(page);

  const measure = idx => page.evaluate(i => {
    const vp = document.querySelector(`#visual-stage-container [data-stage-index="${i}"]`);
    const svg = vp.querySelector(':scope > svg');
    const cs = getComputedStyle(vp);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const r = svg.getBoundingClientRect();
    const picker = vp.parentElement.querySelector('.scale-picker');
    const toggle = picker.querySelector('.scale-more-toggle');
    const round = v => +v.toFixed(1);
    // 版面の比率のページでは、描画領域の高さを page-fit.ts がページの残りの高さで上書きし（DD-VISUAL-103）、
    // 詰める段階の zoom で画面上の大きさが縮む。画面上の大きさにそろえて比べる
    const k = vp.offsetWidth ? vp.getBoundingClientRect().width / vp.offsetWidth : 1;
    const pageArea = parseFloat(vp.style.getPropertyValue('--fit-area-height'));
    return {
      w: round(r.width), h: round(r.height), vbW: round(svg.viewBox.baseVal.width),
      cw: round((vp.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) * k),
      areaH: round(pageArea ? pageArea * k : Math.max(16 * rem, window.innerHeight - 12 * rem)),
      // ページは transform で拡縮して表示する（#503）。組みの px の値は、画面の px にそろえる
      k: +k.toFixed(4),
      fitMax: (parseFloat(svg.style.getPropertyValue('--fit-max-width')) || 1e9) * k,
      scrolls: vp.scrollWidth > vp.clientWidth + 1,
      fit: vp.classList.contains('is-scale-fit'),
      active: Array.from(picker.querySelectorAll('.scale-btn.is-active')).map(b => b.dataset.action),
      toggle: toggle.textContent.trim(), toggleActive: toggle.classList.contains('is-active'),
      menuOpen: !picker.querySelector('.scale-menu').hidden, expanded: toggle.getAttribute('aria-expanded')
    };
  }, idx);
  const sel = (idx, action) => `#visual-stage-container [data-action="${action}"][data-index="${idx}"]`;

  const tallFit = await measure(0);
  await page.click(sel(0, 'scale-width'));
  const tallWidth = await measure(0);
  // プルダウンの開閉: 開くボタンで開き、Esc で閉じる
  await page.evaluate(() => document.querySelectorAll('#visual-stage-container .scale-more-toggle')[1].click());
  const menuOpened = await measure(1);
  await page.keyboard.press('Escape');
  const menuClosed = await measure(1);
  await selectScale(page, sel(1, 'scale-height'));
  const wideHeight = await measure(1);
  await selectScale(page, sel(1, 'scale-actual'));
  const wideActual = await measure(1);
  await page.click(sel(1, 'scale-fit'));
  // 図の光の Canvas は、図の大きさが変わった次のコマで配置し直されるため、待ってから測る
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const wideFit = await measure(1);
  const near = (a, b, tol = 2) => Math.abs(a - b) <= tol;
  const inline = {
    tallFit: tallFit.fit && tallFit.active.join() === 'scale-fit' && tallFit.w <= tallFit.cw + 1 && tallFit.h <= tallFit.areaH + 2 && !tallFit.scrolls,
    tallWidth: tallWidth.active.join() === 'scale-width' && near(tallWidth.w, Math.min(tallWidth.cw, tallWidth.fitMax)) && tallWidth.h > tallFit.h,
    menu: menuOpened.menuOpen && menuOpened.expanded === 'true' && !menuClosed.menuOpen && menuClosed.expanded === 'false',
    wideHeight: near(wideHeight.h, wideHeight.areaH) && wideHeight.scrolls && wideHeight.toggle === 'n:1 ▾' && wideHeight.toggleActive && !wideHeight.menuOpen,
    wideActual: near(wideActual.w, wideActual.vbW * wideActual.k) && wideActual.toggle === '100% ▾' && wideActual.active.join() === 'scale-actual',
    wideFit: wideFit.w <= wideFit.cw + 1 && wideFit.h <= wideFit.areaH + 2 && !wideFit.scrolls && wideFit.toggle === '▾' && !wideFit.toggleActive
  };
  record('TC-MERMAID-044', Object.values(inline).every(Boolean) && page.consoleErrors.length === 0,
    JSON.stringify({ inline, tallFit, tallWidth, wideHeight, wideActual, wideFit, errors: page.consoleErrors }));

  // Expand の画面: 同じ部品があり、描画領域（#zoom-viewport の内側）に対して倍率を合わせる
  const zoomMeasure = () => page.evaluate(() => {
    const vp = document.getElementById('zoom-viewport');
    const svg = document.querySelector('#zoom-canvas svg');
    const cs = getComputedStyle(vp);
    const r = svg.getBoundingClientRect();
    const round = v => +v.toFixed(1);
    return {
      open: !document.getElementById('zoom-modal').classList.contains('hidden'),
      w: round(r.width), h: round(r.height), vbW: round(svg.viewBox.baseVal.width),
      cw: round(vp.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)),
      ch: round(vp.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)),
      active: Array.from(document.querySelectorAll('#zoom-scale-picker .scale-btn.is-active')).map(b => b.dataset.action),
      menuOpen: !document.querySelector('#zoom-scale-picker .scale-menu').hidden
    };
  });
  await page.click('#visual-stage-container [data-action="zoom"][data-index="0"]');
  await page.waitForTimeout(300);
  const zTallFit = await zoomMeasure();
  await page.click('#zoom-close-btn');
  await page.click('#visual-stage-container [data-action="zoom"][data-index="1"]');
  await page.waitForTimeout(300);
  const zFit = await zoomMeasure();
  await page.click('#zoom-scale-picker [data-action="scale-width"]');
  const zWidth = await zoomMeasure();
  await selectScale(page, '#zoom-scale-picker [data-action="scale-height"]');
  const zHeight = await zoomMeasure();
  await selectScale(page, '#zoom-scale-picker [data-action="scale-actual"]');
  const zActual = await zoomMeasure();
  // プルダウンを開いて Esc を押すと、プルダウンだけが閉じ、Expand の画面は開いたまま
  await page.click('#zoom-scale-picker .scale-more-toggle');
  await page.keyboard.press('Escape');
  const zEsc = await zoomMeasure();
  await page.click('#zoom-close-btn');
  const zoom = {
    tallFit: zTallFit.open && zTallFit.active.join() === 'scale-fit' && near(zTallFit.h, zTallFit.ch, 3) && zTallFit.w <= zTallFit.cw + 2,
    fit: zFit.active.join() === 'scale-fit' && near(zFit.w, zFit.cw, 3) && zFit.h <= zFit.ch + 2,
    width: zWidth.active.join() === 'scale-width' && near(zWidth.w, zWidth.cw, 3),
    height: zHeight.active.join() === 'scale-height' && near(zHeight.h, zHeight.ch, 3) && zHeight.w > zHeight.cw,
    actual: zActual.active.join() === 'scale-actual' && near(zActual.w, zActual.vbW, 2),
    esc: zEsc.open && !zEsc.menuOpen
  };
  record('TC-MERMAID-045', Object.values(zoom).every(Boolean) && page.consoleErrors.length === 0,
    JSON.stringify({ zoom, zTallFit, zFit, zWidth, zHeight, zActual, errors: page.consoleErrors }));
  await page.context().close();
}

// TC-MERMAID-071: Mermaid gitGraph の独自 SVG レンダリングと HEAD / ID 表示切替（#561）
async function testGitGraphRendering(browser) {
  const page = await openApp(browser, { mode: 'fast' });
  await waitRendered(page);
  const md = [
    '# Git Graph Test',
    '',
    '## Branching',
    '',
    '```mermaid',
    'gitGraph',
    '  commit id: "init"',
    '  commit id: "setup"',
    '  branch feature/auth',
    '  commit id: "login"',
    '  checkout main',
    '  commit id: "hotfix"',
    '  checkout feature/auth',
    '  commit id: "oauth"',
    '  checkout main',
    '  merge feature/auth id: "M1" tag: "v1.0"',
    '```'
  ].join('\n');

  await setDocument(page, md);
  await waitRendered(page);

  const inspect = (isVisual) => page.evaluate((vis) => {
    const root = document.querySelector(vis ? '#visual-stage-container' : '#standard-doc-container');
    const card = root && root.querySelector('.lucivo-gitgraph-card');
    if (!card) return null;
    const svg = card.querySelector('svg.lucivo-gitgraph-svg');
    const headBtn = card.querySelector('.gitgraph-opt-btn[data-gitgraph-opt="head"]');
    const idBtn = card.querySelector('.gitgraph-opt-btn[data-gitgraph-opt="id"]');
    return {
      hasSvg: Boolean(svg),
      guides: svg ? svg.querySelectorAll('.gitgraph-track-guides line').length : 0,
      commits: svg ? svg.querySelectorAll('.gitgraph-commit').length : 0,
      refs: svg ? Array.from(svg.querySelectorAll('.gitgraph-ref')).map(el => el.getAttribute('data-ref-name')) : [],
      headCount: svg ? svg.querySelectorAll('.gitgraph-head').length : 0,
      idCount: svg ? svg.querySelectorAll('.gitgraph-commit-id').length : 0,
      headPressed: headBtn ? headBtn.getAttribute('aria-pressed') : null,
      idPressed: idBtn ? idBtn.getAttribute('aria-pressed') : null
    };
  }, isVisual);

  const initial = await inspect(false);

  // HEAD 非表示へ切替
  await page.click('#standard-doc-container .gitgraph-opt-btn[data-gitgraph-opt="head"]');
  await waitRendered(page);
  const afterHideHead = await inspect(false);

  // コミット ID 非表示へ切替
  await page.click('#standard-doc-container .gitgraph-opt-btn[data-gitgraph-opt="id"]');
  await waitRendered(page);
  const afterHideBoth = await inspect(false);

  // ID のみ再表示して Visual モードへ切替（設定引き継ぎ確認）
  await page.click('#standard-doc-container .gitgraph-opt-btn[data-gitgraph-opt="id"]');
  await waitRendered(page);
  await setMode(page, { style: 'shapes', appearance: 'light' });
  await waitRendered(page);
  const visualState = await inspect(true);

  // Expand モーダルにも現在の表示状態（HEAD なし・ID あり）が反映されること
  await page.click('#visual-stage-container .lucivo-gitgraph-card [data-action="zoom"]');
  await page.waitForSelector('#zoom-modal:not(.hidden)', { timeout: 5000 });
  const zoomInfo = await page.evaluate(() => {
    const svg = document.querySelector('#zoom-canvas svg.lucivo-gitgraph-svg');
    return {
      hasSvg: Boolean(svg),
      headCount: svg ? svg.querySelectorAll('.gitgraph-head').length : -1,
      idCount: svg ? svg.querySelectorAll('.gitgraph-commit-id').length : -1
    };
  });
  await page.click('#zoom-close-btn');

  const ok = Boolean(
    initial
    && initial.hasSvg
    && initial.guides === 2
    && initial.commits === 6
    && initial.refs.includes('main')
    && initial.refs.includes('feature/auth')
    && initial.headCount === 1
    && initial.idCount === 6
    && initial.headPressed === 'true'
    && initial.idPressed === 'true'
    && afterHideHead && afterHideHead.headCount === 0 && afterHideHead.headPressed === 'false' && afterHideHead.idCount === 6
    && afterHideBoth && afterHideBoth.headCount === 0 && afterHideBoth.idCount === 0 && afterHideBoth.idPressed === 'false'
    && visualState && visualState.hasSvg && visualState.headCount === 0 && visualState.idCount === 6 && visualState.headPressed === 'false'
    && zoomInfo.hasSvg && zoomInfo.headCount === 0 && zoomInfo.idCount === 6
    && page.consoleErrors.length === 0
  );
  record('TC-MERMAID-071', ok, JSON.stringify({ initial, afterHideHead, afterHideBoth, visualState, zoomInfo, errors: page.consoleErrors }));
  await page.context().close();
}

// TC-MERMAID-073: Git コマンド列（sh git-graph）による Git グラフ描画・ステップ再生・孤立コミット切替（#562）
async function testGitCommandGraphPlayer(browser) {
  const page = await openApp(browser, { mode: 'fast' });
  await waitRendered(page);
  const md = [
    '# Git Command Graph Test',
    '',
    '```sh git-graph',
    '# Create branch and commits',
    'git commit -m "Initial"',
    'git switch -c feat',
    'git commit -m "Feat work"',
    'git switch main',
    'git commit -m "Main hotfix"',
    '',
    '# Rebase onto main',
    'git switch feat',
    'git rebase main',
    '```',
    '',
    '```sh',
    'echo "plain shell block must stay code"',
    '```'
  ].join('\n');

  await setDocument(page, md);
  await waitRendered(page);

  const inspect = (isVisual) => page.evaluate((vis) => {
    const root = document.querySelector(vis ? '#visual-stage-container' : '#standard-doc-container');
    const card = root && root.querySelector('.lucivo-gitgraph-cmd-card');
    const plainCode = root && root.querySelector('pre code.language-sh');
    if (!card) return { hasCard: false, hasPlainCode: Boolean(plainCode) };
    const svg = card.querySelector('svg.lucivo-gitgraph-svg');
    const counter = card.querySelector('[data-step-counter]');
    const currentCmd = card.querySelector('.gitgraph-cmd-item.is-current .gitgraph-cmd-code');
    const orphanBtn = card.querySelector('.gitgraph-opt-btn[data-gitgraph-opt="orphan"]');
    const playerEl = card.querySelector('.gitgraph-player');
    const storyboardEl = card.querySelector('.gitgraph-storyboard');
    const commits = svg ? Array.from(svg.querySelectorAll('.gitgraph-commit')).map(el => ({
      id: el.getAttribute('data-commit-id'),
      orphan: el.getAttribute('data-orphan') === '1'
    })) : [];
    return {
      hasCard: true,
      hasPlainCode: Boolean(plainCode),
      hasSvg: Boolean(svg),
      svgWidth: svg ? svg.getAttribute('width') : null,
      counterText: counter ? counter.textContent.trim() : null,
      currentCmdText: currentCmd ? currentCmd.textContent.trim() : null,
      commits,
      orphanCount: commits.filter(c => c.orphan).length,
      orphanPressed: orphanBtn ? orphanBtn.getAttribute('aria-pressed') : null,
      hasEmptyState: Boolean(svg && svg.querySelector('.gitgraph-empty-state')),
      storyboardItems: storyboardEl ? storyboardEl.querySelectorAll('.gitgraph-storyboard-item').length : 0,
      storyboardDisplay: storyboardEl ? getComputedStyle(storyboardEl).display : null,
      playerDisplay: playerEl ? getComputedStyle(playerEl).display : null
    };
  }, isVisual);

  const initial = await inspect(false);

  // Step 0（最初）へ移動
  await page.click('#standard-doc-container .lucivo-gitgraph-cmd-card [data-ctrl="first"]');
  const atStep0 = await inspect(false);

  // 1 ステップ進む（Step 1: git commit -m "Initial"）
  await page.click('#standard-doc-container .lucivo-gitgraph-cmd-card [data-ctrl="next"]');
  const atStep1 = await inspect(false);

  // 最後（Step 7: rebase 後）へ移動
  await page.click('#standard-doc-container .lucivo-gitgraph-cmd-card [data-ctrl="last"]');
  const atLast = await inspect(false);

  // 孤立コミット非表示へ切替
  await page.click('#standard-doc-container .lucivo-gitgraph-cmd-card .gitgraph-opt-btn[data-gitgraph-opt="orphan"]');
  await waitRendered(page);
  const afterHideOrphan = await inspect(false);

  // Visual モードへ切替（設定・ステップ位置が維持されること）
  await setMode(page, { style: 'shapes', appearance: 'light' });
  await waitRendered(page);
  const visualState = await inspect(true);

  // A4 縦レイアウト時はアニメーションプレイヤーが隠れ、空行区切りのストーリーボード（2 コマ）が表示されること
  await page.evaluate(() => { document.documentElement.dataset.visualLayout = 'a4-portrait-1col'; });
  const a4State = await inspect(true);

  const ok = Boolean(
    initial && initial.hasCard && initial.hasPlainCode && initial.hasSvg
    && initial.counterText === '7 / 7'
    && initial.orphanCount === 1
    && initial.orphanPressed === 'true'
    && initial.storyboardItems === 2 && initial.storyboardDisplay === 'none'
    && atStep0 && atStep0.counterText === '0 / 7' && atStep0.commits.length === 0 && atStep0.hasEmptyState
    && atStep0.currentCmdText === 'git commit -m "Initial"'
    && atStep0.svgWidth === initial.svgWidth
    && atStep1 && atStep1.counterText === '1 / 7' && atStep1.commits.length === 1 && atStep1.currentCmdText === 'git switch -c feat'
    && atLast && atLast.counterText === '7 / 7' && atLast.orphanCount === 1
    && afterHideOrphan && afterHideOrphan.orphanPressed === 'false' && afterHideOrphan.orphanCount === 0
    && visualState && visualState.hasCard && visualState.hasSvg && visualState.orphanPressed === 'false' && visualState.counterText === '7 / 7'
    && a4State && a4State.storyboardItems === 2 && a4State.storyboardDisplay === 'flex' && a4State.playerDisplay === 'none'
    && page.consoleErrors.length === 0
  );
  record('TC-MERMAID-073', ok, JSON.stringify({ initial, atStep0, atStep1, atLast, afterHideOrphan, visualState, a4State, errors: page.consoleErrors }));
  await page.context().close();
}

// TC-MERMAID-075〜078: Mermaid 図の手動レイアウト調整・4図種対応・二層永続化・Visual/Expand/発表連携（FR-MERMAID-011）
async function testMermaidManualLayout(browser) {
  const srv = await startWebServer();
  const page = await openApp(browser, { url: srv.url, viewport: { width: 1440, height: 960 }, mode: 'fast' });
  try {
    const dragLocatorBy = async (locator, dx, dy) => {
      await locator.scrollIntoViewIfNeeded();
      await page.waitForTimeout(80);
      const box = await locator.boundingBox();
      if (!box) throw new Error('drag target has no boundingBox');
      const sx = box.x + box.width / 2;
      const sy = box.y + box.height / 2;
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      await page.mouse.move(sx + dx, sy + dy, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(120);
    };

    const getNodeTranslate = (containerSel, nodeId) => page.evaluate(({ sel, id }) => {
      const el = document.querySelector(`${sel} g.node[data-lucivo-node-id="${id}"]`);
      if (!el) return null;
      const m = /translate\(\s*([-\d.]+)(?:[\s,]+([-\d.]+))?\s*\)/.exec(el.getAttribute('transform') || '');
      return m ? { x: parseFloat(m[1]), y: parseFloat(m[2] || '0') } : null;
    }, { sel: containerSel, id: nodeId });

    const getFirstEdgeD = (containerSel) => page.evaluate((sel) => {
      const p = document.querySelector(`${sel} path.flowchart-link, ${sel} path.transition, ${sel} path.relation`);
      return p ? (p.getAttribute('d') || '') : '';
    }, containerSel);

    // --- TC-MERMAID-075: フローチャート＋サブグラフのノードドラッグ・クラスターグループドラッグ・リセット ---
    const flowMd = [
      '# Flowchart Manual Layout',
      '',
      '```mermaid',
      'flowchart TD',
      '  subgraph sg1[処理グループ]',
      '    A[入力] --> B[変換]',
      '  end',
      '  B --> C[出力]',
      '```'
    ].join('\n');

    await setDocument(page, flowMd);
    await waitRendered(page);
    await page.waitForFunction(() => Boolean(document.querySelector('#standard-doc-container g.node[data-lucivo-node-id="A"]')));

    const barInitiallyHidden = await page.evaluate(() => {
      const bar = document.querySelector('#standard-doc-container .lucivo-mermaid-layout-bar');
      return Boolean(bar && bar.classList.contains('hidden'));
    });

    const beforeA = await getNodeTranslate('#standard-doc-container', 'A');
    const beforeEdge = await getFirstEdgeD('#standard-doc-container');
    await dragLocatorBy(page.locator('#standard-doc-container g.node[data-lucivo-node-id="A"]'), 90, 40);
    const afterDragA = await getNodeTranslate('#standard-doc-container', 'A');
    const afterEdge = await getFirstEdgeD('#standard-doc-container');

    const barShownAfterDrag = await page.evaluate(() => {
      const bar = document.querySelector('#standard-doc-container .lucivo-mermaid-layout-bar');
      return Boolean(bar && !bar.classList.contains('hidden'));
    });

    // クラスター見出しドラッグで配下ノード A・B が同時に移動し、クラスター枠も追従する
    const beforeGroup = await page.evaluate(() => {
      const parseTr = id => {
        const el = document.querySelector(`#standard-doc-container g.node[data-lucivo-node-id="${id}"]`);
        const m = el && /translate\(\s*([-\d.]+)(?:[\s,]+([-\d.]+))?\s*\)/.exec(el.getAttribute('transform') || '');
        return m ? { x: parseFloat(m[1]), y: parseFloat(m[2] || '0') } : null;
      };
      const rect = document.querySelector('#standard-doc-container g.cluster > rect');
      return {
        A: parseTr('A'),
        B: parseTr('B'),
        rectX: rect ? parseFloat(rect.getAttribute('x') || '0') : null
      };
    });
    await dragLocatorBy(page.locator('#standard-doc-container g.cluster .cluster-label').first(), 60, 0);
    const afterGroup = await page.evaluate(() => {
      const parseTr = id => {
        const el = document.querySelector(`#standard-doc-container g.node[data-lucivo-node-id="${id}"]`);
        const m = el && /translate\(\s*([-\d.]+)(?:[\s,]+([-\d.]+))?\s*\)/.exec(el.getAttribute('transform') || '');
        return m ? { x: parseFloat(m[1]), y: parseFloat(m[2] || '0') } : null;
      };
      const rect = document.querySelector('#standard-doc-container g.cluster > rect');
      return {
        A: parseTr('A'),
        B: parseTr('B'),
        rectX: rect ? parseFloat(rect.getAttribute('x') || '0') : null
      };
    });

    // 矢印（エッジ）を直接ドラッグして経由点生成・経路変更・ハンドル表示を確認し、ダブルクリックで経由点削除できること
    const edgeHitLoc = page.locator('#standard-doc-container path.lucivo-edge-hit').first();
    const edgeBeforeDrag = await getFirstEdgeD('#standard-doc-container');
    await dragLocatorBy(edgeHitLoc, 65, 20);
    const edgeAfterDrag = await getFirstEdgeD('#standard-doc-container');
    const handleCountAfterDrag = await page.locator('#standard-doc-container circle.lucivo-edge-handle').count();
    await page.locator('#standard-doc-container circle.lucivo-edge-handle').first().dblclick();
    await page.waitForTimeout(100);
    const handleCountAfterDblClick = await page.locator('#standard-doc-container circle.lucivo-edge-handle').count();

    // 配置リセットで初期座標へ復帰し操作バーが再び非表示になる
    await page.click('#standard-doc-container [data-mermaid-layout-reset]');
    await page.waitForTimeout(100);
    const afterResetA = await getNodeTranslate('#standard-doc-container', 'A');
    const barHiddenAfterReset = await page.evaluate(() => {
      const bar = document.querySelector('#standard-doc-container .lucivo-mermaid-layout-bar');
      return Boolean(bar && bar.classList.contains('hidden'));
    });

    const ok75 = Boolean(
      barInitiallyHidden
      && beforeA && afterDragA && Math.abs(afterDragA.x - beforeA.x) > 25
      && beforeEdge !== afterEdge
      && barShownAfterDrag
      && beforeGroup.A && afterGroup.A && (afterGroup.A.x - beforeGroup.A.x) > 15
      && beforeGroup.B && afterGroup.B && (afterGroup.B.x - beforeGroup.B.x) > 15
      && beforeGroup.rectX !== null && afterGroup.rectX !== null && (afterGroup.rectX - beforeGroup.rectX) > 15
      && edgeBeforeDrag !== edgeAfterDrag
      && handleCountAfterDrag >= 1
      && handleCountAfterDblClick === 0
      && afterResetA && Math.abs(afterResetA.x - beforeA.x) <= 1.5 && Math.abs(afterResetA.y - beforeA.y) <= 1.5
      && barHiddenAfterReset
      && page.consoleErrors.length === 0
    );
    record('TC-MERMAID-075', ok75, JSON.stringify({
      barInitiallyHidden, beforeA, afterDragA, edgeChanged: beforeEdge !== afterEdge,
      barShownAfterDrag, beforeGroup, afterGroup,
      edgeWaypointChanged: edgeBeforeDrag !== edgeAfterDrag,
      handleCountAfterDrag, handleCountAfterDblClick,
      afterResetA, barHiddenAfterReset,
      errors: page.consoleErrors
    }));

    // --- TC-MERMAID-076: stateDiagram-v2 / classDiagram / erDiagram ドラッグ対応と sequenceDiagram 非ドラッグ保護 ---
    const multiTypesMd = [
      '# Multi Diagram Types',
      '',
      '```mermaid',
      'stateDiagram-v2',
      '  state Active {',
      '    Idle --> Running',
      '  }',
      '  Running --> Done',
      '```',
      '',
      '```mermaid',
      'classDiagram',
      '  class Animal {',
      '    +String name',
      '  }',
      '  class Dog {',
      '    +bark()',
      '  }',
      '  Animal <|-- Dog',
      '```',
      '',
      '```mermaid',
      'erDiagram',
      '  CUSTOMER ||--o{ ORDER : places',
      '```',
      '',
      '```mermaid',
      'sequenceDiagram',
      '  Alice->>Bob: Hello',
      '```'
    ].join('\n');

    await setDocument(page, multiTypesMd);
    await waitRendered(page);
    await page.waitForFunction(() => document.querySelectorAll('#standard-doc-container [id^="diagram-frame-"] svg').length === 4);

    // 0: stateDiagram-v2
    const stateNodeSel = '#standard-doc-container #diagram-frame-0 g.node[data-lucivo-node-id="Idle"]';
    const stateBefore = await getNodeTranslate('#standard-doc-container #diagram-frame-0', 'Idle');
    await dragLocatorBy(page.locator(stateNodeSel), 70, 30);
    const stateAfter = await getNodeTranslate('#standard-doc-container #diagram-frame-0', 'Idle');

    // 1: classDiagram（直角 step の垂直端点制約が維持されることも検証）
    await page.click('#standard-doc-container #diagram-frame-1 .edge-curve-btn[data-curve="step"]');
    await page.waitForTimeout(100);
    const classNodeSel = '#standard-doc-container #diagram-frame-1 g.node[data-lucivo-node-id="Dog"]';
    const classBefore = await getNodeTranslate('#standard-doc-container #diagram-frame-1', 'Dog');
    await dragLocatorBy(page.locator(classNodeSel), 80, 20);
    const classAfter = await getNodeTranslate('#standard-doc-container #diagram-frame-1', 'Dog');
    const classVerticalEndsOk = await page.evaluate(() => {
      const p = document.querySelector('#standard-doc-container #diagram-frame-1 path.relation');
      if (!p) return false;
      const d = p.getAttribute('d') || '';
      const nums = (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
      if (nums.length < 6) return false;
      const startVertical = Math.abs(nums[0] - nums[2]) < 1.5;
      const endVertical = Math.abs(nums[nums.length - 4] - nums[nums.length - 2]) < 1.5;
      return startVertical && endVertical;
    });

    // 2: erDiagram
    const erNodeSel = '#standard-doc-container #diagram-frame-2 g.node[data-lucivo-node-id="ORDER"]';
    const erBefore = await getNodeTranslate('#standard-doc-container #diagram-frame-2', 'ORDER');
    await dragLocatorBy(page.locator(erNodeSel), 70, 30);
    const erAfter = await getNodeTranslate('#standard-doc-container #diagram-frame-2', 'ORDER');

    // 3: sequenceDiagram（非ドラッグ保護）
    const seqState = await page.evaluate(() => {
      const frame = document.querySelector('#standard-doc-container #diagram-frame-3');
      if (!frame) return null;
      return {
        stampedNodes: frame.querySelectorAll('[data-lucivo-node-id]').length,
        hasLayoutBar: Boolean(frame.querySelector('.lucivo-mermaid-layout-bar'))
      };
    });

    const ok76 = Boolean(
      stateBefore && stateAfter && Math.abs(stateAfter.x - stateBefore.x) > 15
      && classBefore && classAfter && Math.abs(classAfter.x - classBefore.x) > 15
      && classVerticalEndsOk
      && erBefore && erAfter && Math.abs(erAfter.x - erBefore.x) > 15
      && seqState && seqState.stampedNodes === 0 && !seqState.hasLayoutBar
      && page.consoleErrors.length === 0
    );
    record('TC-MERMAID-076', ok76, JSON.stringify({
      stateBefore, stateAfter, classBefore, classAfter, classVerticalEndsOk,
      erBefore, erAfter, seqState, errors: page.consoleErrors
    }));

    // --- TC-MERMAID-077: インライン保存・部分適用・Markdown単位一括JSON保存（<base>.lucivo-layout.json）・自動復元＆明示layout=・不正フォールバック ---
    const persistMd = [
      '# Persist Test',
      '',
      '```mermaid',
      'flowchart LR',
      '  A[開始] --> B[終了]',
      '```',
      '',
      '```mermaid',
      'flowchart TD',
      '  P[入力] --> Q[出力]',
      '```'
    ].join('\n');

    await setDocument(page, persistMd);
    await waitRendered(page);
    await page.waitForFunction(() => Boolean(
      document.querySelector('#standard-doc-container #diagram-frame-0 g.node[data-lucivo-node-id="A"]')
      && document.querySelector('#standard-doc-container #diagram-frame-1 g.node[data-lucivo-node-id="P"]')
    ));

    const persistBeforeA = await getNodeTranslate('#standard-doc-container #diagram-frame-0', 'A');
    await dragLocatorBy(page.locator('#standard-doc-container #diagram-frame-0 g.node[data-lucivo-node-id="A"]'), 90, 50);
    const persistDraggedA = await getNodeTranslate('#standard-doc-container #diagram-frame-0', 'A');

    await dragLocatorBy(page.locator('#standard-doc-container #diagram-frame-1 g.node[data-lucivo-node-id="P"]'), 70, 40);
    const persistDraggedP = await getNodeTranslate('#standard-doc-container #diagram-frame-1', 'P');

    // JSON ダウンロード検証（2図が 1 つの <base>.lucivo-layout.json にまとめて書き出されること）
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#standard-doc-container #diagram-frame-0 [data-mermaid-layout-export]')
    ]);
    const dlFilename = download.suggestedFilename();
    const dlPath = await download.path();
    const dlJson = dlPath ? JSON.parse(fs.readFileSync(dlPath, 'utf8')) : null;

    // Markdown 反映（confirm を承認してエディタへ %% lucivo-layout: を書き戻し）
    page.once('dialog', d => d.accept());
    await page.click('#standard-doc-container #diagram-frame-0 [data-mermaid-layout-apply]');
    await page.waitForFunction(() => {
      const ed = document.getElementById('markdown-editor');
      return Boolean(ed && ed.value.includes('%% lucivo-layout:'));
    });
    const updatedMdText = await page.evaluate(() => document.getElementById('markdown-editor').value);
    await waitRendered(page);
    const restoredAfterInlineA = await getNodeTranslate('#standard-doc-container #diagram-frame-0', 'A');

    // ノード C を追加しても既存ノード A の手動座標が部分適用される
    const addedNodeMd = updatedMdText.replace('  A[開始] --> B[終了]', '  A[開始] --> B[終了]\n  B --> C[追加]');
    await setDocument(page, addedNodeMd);
    await waitRendered(page);
    const partialA = await getNodeTranslate('#standard-doc-container #diagram-frame-0', 'A');
    const hasNewNodeC = await page.evaluate(() => Boolean(document.querySelector('#standard-doc-container #diagram-frame-0 g.node[data-lucivo-node-id="C"]')));

    // フォルダ開きで (1) layout= 未指定の同名 architecture.lucivo-layout.json 自動一括復元
    // (2) 明示 layout= 優先、(3) 不正 JSON 安全フォールバックをまとめて検証
    const folderMd = [
      '# Architecture Diagrams',
      '',
      '```mermaid',
      'flowchart LR',
      '  A[開始] --> B[終了]',
      '```',
      '',
      '```mermaid id="sub-flow"',
      'flowchart TD',
      '  P[入力] --> Q[出力]',
      '```',
      '',
      '```mermaid layout="layouts/broken.layout.json"',
      'flowchart LR',
      '  X[左] --> Y[右]',
      '```'
    ].join('\n');
    const autoSidecarJson = JSON.stringify({
      v: 1,
      diagrams: {
        'diagram-0': { v: 1, diagram: 'flowchart', nodes: { A: { x: 420, y: 180 } } },
        'sub-flow': { v: 1, diagram: 'flowchart', nodes: { P: { x: 310, y: 140 } } }
      }
    });

    await page.evaluate(({ mdText, sidecarJson }) => {
      const makeFile = (name, text, type) => ({
        kind: 'file',
        name,
        getFile: async () => new File([text], name, { type, lastModified: 1700000000000 })
      });
      const makeDir = (name, children) => ({
        kind: 'directory',
        name,
        async *entries() { for (const c of children) yield [c.name, c]; },
        async getDirectoryHandle(n) {
          const c = children.find(x => x.name === n && x.kind === 'directory');
          if (!c) throw new DOMException('', 'NotFoundError');
          return c;
        },
        async getFileHandle(n) {
          const c = children.find(x => x.name === n && x.kind === 'file');
          if (!c) throw new DOMException('', 'NotFoundError');
          return c;
        },
        async queryPermission() { return 'granted'; },
        async requestPermission() { return 'granted'; }
      });
      window.__mermaidFolderRoot = makeDir('mermaid-project', [
        makeFile('architecture.md', mdText, 'text/markdown'),
        makeFile('architecture.lucivo-layout.json', sidecarJson, 'application/json'),
        makeDir('layouts', [
          makeFile('broken.layout.json', '{not valid json', 'application/json')
        ])
      ]);
      window.showDirectoryPicker = async () => window.__mermaidFolderRoot;
    }, { mdText: folderMd, sidecarJson: autoSidecarJson });

    await page.click('#btn-file-menu');
    await page.click('#menu-open-folder');
    await page.waitForFunction(() => Boolean(document.querySelector('.folder-list-item[data-path="architecture.md"]')));
    await page.click('.folder-list-item[data-path="architecture.md"]');
    await page.waitForFunction(() => document.title.startsWith('architecture.md'));
    await waitRendered(page);

    // フォルダで開いた architecture.md 上で JSON 保存すると architecture.lucivo-layout.json が書き出されること
    const [folderDl] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#standard-doc-container #diagram-frame-0 [data-mermaid-layout-export]')
    ]);
    const folderDlFilename = folderDl.suggestedFilename();

    const externalState = await page.evaluate(() => {
      const parseTr = (frameSel, id) => {
        const el = document.querySelector(`${frameSel} g.node[data-lucivo-node-id="${id}"]`);
        const m = el && /translate\(\s*([-\d.]+)(?:[\s,]+([-\d.]+))?\s*\)/.exec(el.getAttribute('transform') || '');
        return m ? { x: parseFloat(m[1]), y: parseFloat(m[2] || '0') } : null;
      };
      return {
        frame0A: parseTr('#standard-doc-container #diagram-frame-0', 'A'),
        frame0BarVisible: !document.querySelector('#standard-doc-container #diagram-frame-0 .lucivo-mermaid-layout-bar')?.classList.contains('hidden'),
        frame1P: parseTr('#standard-doc-container #diagram-frame-1', 'P'),
        frame1BarVisible: !document.querySelector('#standard-doc-container #diagram-frame-1 .lucivo-mermaid-layout-bar')?.classList.contains('hidden'),
        frame2HasX: Boolean(document.querySelector('#standard-doc-container #diagram-frame-2 g.node[data-lucivo-node-id="X"]')),
        frame2BarHidden: Boolean(document.querySelector('#standard-doc-container #diagram-frame-2 .lucivo-mermaid-layout-bar')?.classList.contains('hidden'))
      };
    });

    const ok77 = Boolean(
      persistBeforeA && persistDraggedA && Math.abs(persistDraggedA.x - persistBeforeA.x) > 20
      && persistDraggedP
      && dlFilename.endsWith('.lucivo-layout.json')
      && dlJson && dlJson.v === 1 && dlJson.diagrams && dlJson.diagrams['diagram-0']?.nodes?.A && dlJson.diagrams['diagram-1']?.nodes?.P
      && updatedMdText.includes('%% lucivo-layout:')
      && restoredAfterInlineA && Math.abs(restoredAfterInlineA.x - persistDraggedA.x) <= 2
      && partialA && Math.abs(partialA.x - persistDraggedA.x) <= 2 && hasNewNodeC
      && folderDlFilename === 'architecture.lucivo-layout.json'
      && externalState.frame0A && Math.abs(externalState.frame0A.x - 420) <= 2 && externalState.frame0BarVisible
      && externalState.frame1P && Math.abs(externalState.frame1P.x - 310) <= 2 && externalState.frame1BarVisible
      && externalState.frame2HasX && externalState.frame2BarHidden
      && page.consoleErrors.length === 0
    );
    record('TC-MERMAID-077', ok77, JSON.stringify({
      persistBeforeA, persistDraggedA, dlFilename, folderDlFilename,
      dlKeys: dlJson?.diagrams ? Object.keys(dlJson.diagrams) : [],
      restoredAfterInlineA, partialA, hasNewNodeC, externalState, errors: page.consoleErrors
    }));

    // --- TC-MERMAID-078: Visual モード（deco 装飾枠追従）・Expand モーダル双方向同期・発表中ドラッグ無効 ---
    await setDocument(page, flowMd);
    await setMode(page, { style: 'deco', appearance: 'light' });
    await waitRendered(page);
    await page.waitForFunction(() => Boolean(document.querySelector('#visual-stage-container g.node[data-lucivo-node-id="A"]')));

    const decoBefore = await page.evaluate(() => {
      const inner = document.querySelector('#visual-stage-container g.cluster rect.deco-inner-frame');
      const outer = document.querySelector('#visual-stage-container g.cluster > rect');
      return {
        innerW: inner ? parseFloat(inner.getAttribute('width') || '0') : null,
        outerW: outer ? parseFloat(outer.getAttribute('width') || '0') : null
      };
    });
    await dragLocatorBy(page.locator('#visual-stage-container g.node[data-lucivo-node-id="A"]'), 120, 0);
    const decoAfter = await page.evaluate(() => {
      const inner = document.querySelector('#visual-stage-container g.cluster rect.deco-inner-frame');
      const outer = document.querySelector('#visual-stage-container g.cluster > rect');
      return {
        innerW: inner ? parseFloat(inner.getAttribute('width') || '0') : null,
        outerW: outer ? parseFloat(outer.getAttribute('width') || '0') : null
      };
    });

    // Expand モーダルでドラッグすると背面カード側も同期する
    await page.click('#visual-stage-container [data-action="zoom"]');
    await page.waitForFunction(() => !document.getElementById('zoom-modal').classList.contains('hidden'));
    await page.waitForSelector('#zoom-canvas g.node[data-lucivo-node-id="C"]');
    const cardBeforeModalC = await getNodeTranslate('#visual-stage-container', 'C');
    await dragLocatorBy(page.locator('#zoom-canvas g.node[data-lucivo-node-id="C"]'), 80, 40);
    await page.click('#zoom-close-btn');
    await page.waitForFunction(() => document.getElementById('zoom-modal').classList.contains('hidden'));
    const cardAfterModalC = await getNodeTranslate('#visual-stage-container', 'C');

    // 発表モード（#btn-stage-show）中はドラッグを無効化する
    await page.click('#btn-stage-show');
    await page.waitForFunction(() => document.documentElement.classList.contains('is-stage-show'));
    const nodeCLoc = page.locator('#visual-stage-container g.node[data-lucivo-node-id="C"]');
    if (!(await nodeCLoc.isVisible())) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(250);
    }
    const beforeShowC = await getNodeTranslate('#visual-stage-container', 'C');
    await dragLocatorBy(nodeCLoc, 70, 0);
    const afterShowC = await getNodeTranslate('#visual-stage-container', 'C');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.documentElement.classList.contains('is-stage-show'));

    const decoSynced = decoBefore.innerW !== null && decoAfter.innerW !== null && decoAfter.outerW !== null
      && Math.abs((decoAfter.outerW - decoAfter.innerW) - 10) <= 2;

    const ok78 = Boolean(
      decoSynced
      && cardBeforeModalC && cardAfterModalC && Math.abs(cardAfterModalC.x - cardBeforeModalC.x) > 15
      && beforeShowC && afterShowC
      && Math.abs(afterShowC.x - beforeShowC.x) <= 0.5 && Math.abs(afterShowC.y - beforeShowC.y) <= 0.5
      && page.consoleErrors.length === 0
    );
    record('TC-MERMAID-078', ok78, JSON.stringify({
      decoBefore, decoAfter, decoSynced, cardBeforeModalC, cardAfterModalC,
      beforeShowC, afterShowC, errors: page.consoleErrors
    }));
  } finally {
    await page.context().close();
    await srv.close();
  }
}

module.exports = {
  testEdgeStyle,
  testDiagramPanZoom,
  testVisualStageQuality,
  testDiagramScaleModes,
  testGitGraphRendering,
  testGitCommandGraphPlayer,
  testMermaidManualLayout
};
