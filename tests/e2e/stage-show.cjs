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
  openWebPageWithSample,
  waitForSettled
} = require('./helpers.cjs');

function inspectLightHead({ flowIndex, edgeIndex, t }) {
  const flow = LucivoStage.lightPlans()[flowIndex];
  const edge = flow.plan.edges[edgeIndex];
  const index = Math.round((t - edge.start) * edge.speed / (edge.length / edge.count));
  const m = flow.svg.getScreenCTM();
  const x = edge.points[index * 2];
  const y = edge.points[index * 2 + 1];
  const rect = flow.front.getBoundingClientRect();
  const scale = flow.front.width / rect.width;
  const px = Math.round((m.a * x + m.e - rect.left) * scale);
  const py = Math.round((m.d * y + m.f - rect.top) * scale);
  const pixels = flow.front.getContext('2d').getImageData(px - 2, py - 2, 5, 5).data;
  let alpha = 0;
  for (let i = 3; i < pixels.length; i += 4) alpha = Math.max(alpha, pixels[i]);
  return alpha;
}

function inspectLightPaint(flowIndex) {
  const flow = LucivoStage.lightPlans()[flowIndex];
  const painted = canvas => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 8) count++;
    return count;
  };
  return { back: painted(flow.back), front: painted(flow.front) };
}

async function testSignalLight(browser) {
  const page = await openStagePage(browser);
  const showcaseMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'visual-sample.md'), 'utf8');

  // TC-LIGHT-007 高速モードでは舞台演出を読み込まない
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await setDocument(page, showcaseMd);
  const fast = await page.evaluate(() => ({
    loaded: typeof LucivoStage !== 'undefined',
    script: !!document.querySelector('script[src*="stage.js"]'),
    canvases: document.querySelectorAll('.signal-light-canvas').length
  }));
  record('TC-LIGHT-007', !fast.loaded && !fast.script && fast.canvases === 0, JSON.stringify(fast));

  await selectVisualStyle(page, 'shapes');
  await waitRendered(page);
  await page.waitForFunction(() => typeof LucivoStage !== 'undefined' && LucivoStage.lightPlans().length >= 5);

  // TC-LIGHT-005 図が画面に入るまでは計算しない。入ると動き、外れると止まる
  await scrollToSlab(page, 9);
  await page.waitForFunction(() => LucivoStage.lightPlans()[0].plan);
  const visible = await page.evaluate(() => LucivoStage.lightPlans().map(f => ({ type: f.type, active: f.active, planned: !!f.plan })));

  // TC-LIGHT-001 光は根のノードから、結線をたどって下流へ伝わる
  const cascade = await page.evaluate(() => {
    const { plan } = LucivoStage.lightPlans()[0];
    const hit = e => e.start + e.length / e.speed;
    const wrong = plan.edges.filter(e => {
      const incoming = plan.edges.filter(i => i.to === e.from);
      if (e.from < 0) return true;
      if (!incoming.length) return Math.abs(e.start - plan.edges[0].start) > 0.001;
      return Math.abs(e.start - Math.min(...incoming.map(hit))) > 0.001;
    }).length;
    return { edges: plan.edges.length, wrong, unmatched: plan.edges.filter(e => e.to < 0).length, cycle: plan.cycle, pulses: plan.pulses.length };
  });
  record('TC-LIGHT-001', cascade.edges === 6 && cascade.wrong === 0 && cascade.unmatched === 0 && cascade.pulses >= 7, JSON.stringify(cascade));

  // TC-LIGHT-003 走っている間は 2 層に描かれ、余韻の間は何も描かない
  await seekLight(page, 1.0);
  const lit = await page.evaluate(inspectLightPaint, 0);
  const headAlpha = await page.evaluate(inspectLightHead, { flowIndex: 0, edgeIndex: 2, t: 1.0 });
  await seekLight(page, cascade.cycle - 0.05);
  const dark = await page.evaluate(inspectLightPaint, 0);
  record('TC-LIGHT-003', lit.back > 200 && lit.front > 50 && headAlpha > 100 && dark.back === 0 && dark.front === 0, JSON.stringify({ lit, headAlpha, dark }));

  // TC-LIGHT-004 表示の倍率を変えても、光は線の上から外れない
  const aligned = {};
  await seekLight(page, 1.0);
  aligned.canvas = headAlpha;
  await page.click('.view-mode-btn[data-view-mode="split"]');
  await page.waitForTimeout(500);
  aligned.split = await page.evaluate(inspectLightHead, { flowIndex: 0, edgeIndex: 2, t: 1.0 });
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await page.waitForTimeout(400);
  await selectScale(page, '#visual-stage-container [data-action="scale-actual"][data-index="0"]');
  await page.waitForTimeout(400);
  aligned.actual = await page.evaluate(inspectLightHead, { flowIndex: 0, edgeIndex: 2, t: 1.0 });
  await page.click('#visual-stage-container [data-action="scale-fit"][data-index="0"]');
  await page.waitForTimeout(300);
  await page.click('#visual-stage-container [data-action="zoom"][data-index="0"]');
  await page.waitForTimeout(400);
  aligned.zoomCanvases = await page.evaluate(() => document.querySelectorAll('#zoom-canvas .signal-light-canvas').length);
  await page.click('#zoom-close-btn');
  await page.waitForTimeout(200);
  await page.evaluate(() => LucivoStage.seekLights(null));
  record('TC-LIGHT-004', aligned.canvas > 100 && aligned.split > 100 && aligned.actual > 100 && aligned.zoomCanvases === 2, JSON.stringify(aligned));

  // TC-LIGHT-010 光が走っている間のフレーム間隔
  const frames = await page.evaluate(() => new Promise(resolve => {
    const gaps = [];
    let last = performance.now();
    const step = t => {
      gaps.push(t - last);
      last = t;
      if (gaps.length < 150) requestAnimationFrame(step);
      else {
        gaps.sort((a, b) => a - b);
        resolve({ median: gaps[75], p95: gaps[142] });
      }
    };
    requestAnimationFrame(step);
  }));
  record('TC-LIGHT-010', frames.median <= 20, JSON.stringify(frames));

  await page.evaluate(() => { document.getElementById('preview-scroll').scrollTop = 0; });
  await page.waitForTimeout(350);
  const away = await page.evaluate(() => LucivoStage.lightPlans()[0].active);
  record('TC-LIGHT-005', visible[0].active && visible[0].planned && !visible[3].planned && !visible[4].planned && !away, JSON.stringify({ visible, away }));

  // TC-LIGHT-002 シーケンス図は時系列の順に 1 本ずつ流れ、長い図でも一巡の時間に上限がある
  await scrollToSlab(page, 11);
  // 版面の比率で分けた章は、続きのページの図も含めて数える（DD-VISUAL-105）
  await page.evaluate(() => {
    const first = document.querySelectorAll('#visual-stage-container .exhibition-slab:not(.is-continuation)')[11];
    const pages = [first];
    for (let n = first.nextElementSibling; n && n.classList.contains('is-continuation'); n = n.nextElementSibling) pages.push(n);
    pages.flatMap(p => Array.from(p.querySelectorAll('.exhibition-viewport')))[1].scrollIntoView({ block: 'center' });
  });
  await page.waitForFunction(() => LucivoStage.lightPlans()[3].plan);
  const sequence = await page.evaluate(() => {
    const { plan } = LucivoStage.lightPlans()[3];
    const starts = plan.edges.map(e => e.start);
    return {
      edges: plan.edges.length,
      ordered: starts.every((s, i) => i === 0 || s > starts[i - 1]),
      noOverlap: plan.edges.every((e, i) => i === 0 || e.start >= plan.edges[i - 1].start + plan.edges[i - 1].length / plan.edges[i - 1].speed),
      cycle: plan.cycle
    };
  });
  record('TC-LIGHT-002', sequence.edges >= 10 && sequence.ordered && sequence.noOverlap && sequence.cycle <= 13 + 0.25 + 2.2 + 0.01, JSON.stringify(sequence));

  // TC-LIGHT-006 書き出す SVG に光が混ざらない（以前は CSS のない線が黒い塗りで書き出された）
  const exported = await page.evaluate(() => {
    const svgs = Array.from(document.querySelectorAll('#visual-stage-container .exhibition-viewport > svg'));
    return {
      svgs: svgs.length,
      beams: svgs.filter(s => /flow-beam/.test(s.outerHTML)).length,
      canvases: svgs.filter(s => s.querySelector('canvas')).length,
      cached: Array.from(svgCache.values()).filter(s => /flow-beam/.test(s)).length
    };
  });
  record('TC-LIGHT-006', exported.svgs === 5 && exported.beams === 0 && exported.canvases === 0 && exported.cached === 0, JSON.stringify(exported));

  // TC-LIGHT-009 手順の光は transform だけで動き、丸への到達と反応の時刻が合う
  const steps = await page.evaluate(() => {
    const slabs = document.querySelectorAll('#visual-stage-container .exhibition-slab');
    const horizontal = slabs[6].querySelector('.vs-steps');
    const vertical = slabs[7].querySelector('.vs-steps.is-vertical');
    const items = Array.from(horizontal.children);
    const seconds = v => parseFloat(v);
    const animation = horizontal.getAnimations({ subtree: true }).find(a => a.animationName === 'vs-comet-run');
    const properties = animation ? Array.from(new Set(animation.effect.getKeyframes().flatMap(k => Object.keys(k)))).filter(k => !['offset', 'computedOffset', 'easing', 'composite'].includes(k)) : [];
    return {
      name: getComputedStyle(horizontal, '::after').animationName,
      verticalName: getComputedStyle(vertical, '::after').animationName,
      duration: seconds(getComputedStyle(horizontal, '::after').animationDuration),
      receiveDelays: items.map(li => seconds(getComputedStyle(li, '::after').animationDelay)),
      chevronDelays: items.slice(1).map(li => seconds(getComputedStyle(li.querySelector('.vs-step-chevron')).animationDelay)),
      properties
    };
  });
  const stepsOk = steps.name === 'vs-comet-run' && steps.verticalName === 'vs-comet-run-vertical'
    && Math.abs(steps.duration - 3 / 0.7) < 0.01
    && JSON.stringify(steps.receiveDelays) === '[0,1,2,3]'
    && JSON.stringify(steps.chevronDelays) === '[0.5,1.5,2.5]'
    && steps.properties.every(p => ['transform', 'opacity'].includes(p));
  record('TC-LIGHT-009', stepsOk, JSON.stringify(steps));

  // TC-LIGHT-011 見た目（4 スタイル × Light / Dark）
  for (const appearance of ['light', 'dark']) {
    for (const style of VISUAL_STYLES) {
      await setMode(page, { style, appearance });
      await page.waitForFunction(() => typeof LucivoStage !== 'undefined' && LucivoStage.lightPlans().length >= 5);
      await scrollToSlab(page, 9);
      await page.waitForFunction(() => LucivoStage.lightPlans()[0].plan);
      await seekLight(page, 1.0);
      await page.locator('#visual-stage-container .exhibition-viewport').first().screenshot({ path: path.join(SHOT_DIR, `light-${style}-${appearance}-flow.png`) });
      await seekLight(page, 1.75);
      await page.locator('#visual-stage-container .exhibition-viewport').first().screenshot({ path: path.join(SHOT_DIR, `light-${style}-${appearance}-arrival.png`) });
      await page.evaluate(() => LucivoStage.seekLights(null));
      await scrollToSlab(page, 6);
      await page.waitForTimeout(1300);
      await page.locator('#visual-stage-container .exhibition-slab:not(.is-continuation)').nth(6).screenshot({ path: path.join(SHOT_DIR, `light-${style}-${appearance}-steps.png`) });
    }
  }
  // TC-LIGHT-012 トグルボタンで全フローアニメーション（Canvas と手順リスト）を ON/OFF でき、モード切替でも保つ
  await scrollToSlab(page, 1);
  await page.waitForTimeout(300);
  const toggleInspect = () => page.evaluate(() => {
    const btn = document.getElementById('btn-toggle-animation');
    const steps = document.querySelector('#visual-stage-container .vs-steps');
    const stepLi = steps ? steps.querySelector('li') : null;
    const chev = steps ? steps.querySelector('.vs-step-chevron') : null;
    const canvases = Array.from(document.querySelectorAll('.signal-light-canvas'));
    return {
      pressed: btn ? btn.getAttribute('aria-pressed') : null,
      offClass: document.documentElement.classList.contains('is-animation-off'),
      enabled: LucivoStage.isLightsEnabled(),
      canvases: canvases.length,
      visibleCanvases: canvases.filter(c => getComputedStyle(c).display !== 'none').length,
      cometDisplay: steps ? getComputedStyle(steps, '::after').display : null,
      liDisplay: stepLi ? getComputedStyle(stepLi, '::after').display : null,
      chevronAnim: chev ? getComputedStyle(chev).animationName : null
    };
  });
  const animBefore = await toggleInspect();
  await page.click('#btn-toggle-animation');
  await page.waitForTimeout(250);
  const animOff = await toggleInspect();
  // Stage Show へ入っても OFF 状態を維持する
  await page.click('#btn-stage-show');
  await page.waitForFunction(() => window.LucivoStage && LucivoStage.showState().active);
  await page.waitForTimeout(250);
  const animOffShow = await toggleInspect();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  // 再びクリックで ON に復帰する
  await page.click('#btn-toggle-animation');
  await page.waitForTimeout(350);
  const animRestored = await toggleInspect();
  record('TC-LIGHT-012',
    animBefore.pressed === 'true' && !animBefore.offClass && animBefore.enabled && animBefore.visibleCanvases > 0 && animBefore.chevronAnim !== 'none'
    && animOff.pressed === 'false' && animOff.offClass && !animOff.enabled && animOff.visibleCanvases === 0
    && animOff.cometDisplay === 'none' && animOff.liDisplay === 'none' && animOff.chevronAnim === 'none'
    && animOffShow.pressed === 'false' && animOffShow.offClass && !animOffShow.enabled && animOffShow.visibleCanvases === 0
    && animRestored.pressed === 'true' && !animRestored.offClass && animRestored.enabled && animRestored.visibleCanvases > 0 && animRestored.chevronAnim !== 'none',
    JSON.stringify({ animBefore, animOff, animOffShow, animRestored }));

  if (page.consoleErrors.length) record('TC-LIGHT-CONSOLE', false, JSON.stringify(page.consoleErrors));
  await page.context().close();

  // TC-LIGHT-008 動きを減らす設定では光を出さない
  const calm = await openStagePage(browser, { reducedMotion: 'reduce' });
  await calm.click('#btn-visual-mode');
  await setDocument(calm, showcaseMd);
  await calm.waitForFunction(() => typeof LucivoStage !== 'undefined');
  await calm.waitForTimeout(400);
  const reduced = await calm.evaluate(() => {
    const steps = document.querySelector('#visual-stage-container .vs-steps');
    return {
      canvases: document.querySelectorAll('.signal-light-canvas').length,
      comet: getComputedStyle(steps, '::after').display,
      chevron: getComputedStyle(steps.querySelector('.vs-step-chevron')).animationName
    };
  });
  record('TC-LIGHT-008', reduced.canvases === 0 && reduced.comet === 'none' && reduced.chevron === 'none', JSON.stringify(reduced));
  await calm.context().close();
}

function inspectShow() {
  const root = document.getElementById('visual-stage-container');
  const rect = root.getBoundingClientRect();
  const wrap = root.querySelector('.exhibition-wrap');
  const wrapRect = wrap ? wrap.getBoundingClientRect() : null;
  const shown = Array.from(root.querySelectorAll('.exhibition-wrap > *')).filter(el => getComputedStyle(el).display !== 'none');
  return {
    ...LucivoStage.showState(),
    htmlClass: document.documentElement.classList.contains('is-stage-show'),
    covers: rect.left === 0 && rect.top === 0 && rect.width === innerWidth && rect.height === innerHeight,
    wrapRatio: wrapRect && wrapRect.height > 0 ? +(wrapRect.width / wrapRect.height).toFixed(3) : 0,
    // シーンは、表紙と各ページ（版面の比率で分けた続きのページを含む。DD-VISUAL-107）とエンドカード
    pages: wrap ? wrap.querySelectorAll(':scope > .exhibition-hero, :scope > .exhibition-slab').length : 0,
    topElement: document.elementFromPoint(20, 20).closest('#visual-stage-container, #stage-hud') !== null,
    shown: shown.length,
    tpl: shown[0] ? shown[0].className : '',
    scrollTop: root.scrollTop,
    overflow: root.scrollHeight - root.clientHeight,
    appearance: state.appearance,
    viewMode: state.viewMode,
    isVisual: state.isVisualMode,
    count: document.querySelector('.stage-hud-count').textContent
  };
}

async function pressUntil(page, predicate, limit = 80) {
  for (let i = 0; i < limit; i++) {
    if (await page.evaluate(predicate)) return true;
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(40);
  }
  return false;
}

async function testStageShow(browser) {
  const page = await openStagePage(browser);
  const showcaseMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'visual-sample.md'), 'utf8');
  await setDocument(page, showcaseMd);

  // TC-SHOW-001 高速モード・Light・Split から 1 回の操作で発表を始める
  await page.click('#btn-stage-show');
  await page.waitForFunction(() => typeof LucivoStage !== 'undefined' && LucivoStage.showState().active);
  await waitRendered(page);
  await page.waitForTimeout(900);
  const entered = await page.evaluate(inspectShow);
  await page.screenshot({ path: path.join(SHOT_DIR, 'show-dark-00-hero.png') });
  // シーンの数は、ページ割り（版面の比率で分けた続きのページ）で決まるため、書体などの環境で変わりうる。発表の中の数を使う
  const SCENES = entered.scenes;
  const countText = n => `${String(n).padStart(2, '0')} / ${String(SCENES).padStart(2, '0')}`;
  record('TC-SHOW-001', entered.htmlClass && entered.covers && Math.abs(entered.wrapRatio - 1.6) <= 0.02 && entered.topElement
    && entered.scenes === entered.pages && entered.scenes >= SHOWCASE_SCENES && entered.shown === 1
    && /exhibition-hero/.test(entered.tpl) && entered.appearance === 'dark' && entered.viewMode === 'canvas' && entered.isVisual && entered.count === countText(1), JSON.stringify(entered));

  // TC-SHOW-002 ページ送り（→ / Space / ← / End / Home）
  await page.keyboard.press('ArrowRight');
  const second = await page.evaluate(inspectShow);
  await page.keyboard.press(' ');
  const third = await page.evaluate(inspectShow);
  await page.keyboard.press('ArrowLeft');
  const back = await page.evaluate(inspectShow);
  await page.keyboard.press('End');
  const last = await page.evaluate(inspectShow);
  await page.keyboard.press('Home');
  const first = await page.evaluate(inspectShow);
  record('TC-SHOW-002', second.index === 1 && third.index === 2 && back.index === 1 && last.index === SCENES - 1 && first.index === 0 && first.shown === 1,
    JSON.stringify([second.index, third.index, back.index, last.index, first.index]));

  // TC-SHOW-026 シーン（ページ）は舞台の左右の中央に置き、画面に収める。背の低い章は、題を上に置いたまま、
  // 本文をページの残りの高さの上下中央に置く（ページの組みのまま。DTP-SHOW-020, DTP-VTPL-150）
  const centered = [];
  for (let i = 1; i <= 4; i++) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(900);
    centered.push(await page.evaluate(() => {
      const wrap = document.querySelector('#visual-stage-container .exhibition-wrap');
      const scene = Array.from(wrap.children).find(c => c.classList.contains('is-scene') && getComputedStyle(c).display !== 'none');
      const s = scene.getBoundingClientRect();
      const h2 = scene.querySelector(':scope > h2');
      return {
        left: Math.round(s.left), right: Math.round(innerWidth - s.right), top: Math.round(s.top), bottom: Math.round(innerHeight - s.bottom),
        ratio: +(s.width / s.height).toFixed(3),
        h2Top: h2 ? Math.round((h2.getBoundingClientRect().top - s.top) / (s.width / scene.offsetWidth)) : null,
        short: parseFloat(scene.style.getPropertyValue('--page-center-pad') || '0') > 0
      };
    }));
  }
  await page.screenshot({ path: path.join(SHOT_DIR, 'show-dark-centered.png') });
  await page.keyboard.press('Home');
  await page.waitForTimeout(600);
  record('TC-SHOW-026', centered.some(c => c.short)
    && centered.every(c => Math.abs(c.left - c.right) <= 2 && c.top >= 0 && c.bottom >= 0 && Math.abs(c.ratio - 1.6) <= 0.02),
    JSON.stringify(centered));

  // TC-SHOW-003 要点カード・手順は 1 項目ずつ見せる
  await pressUntil(page, () => document.querySelector('.is-scene.vs-tpl-points'));
  await page.waitForTimeout(800);
  const builtCount = () => document.querySelectorAll('.is-scene .is-built').length;
  const pointBuilds = [await page.evaluate(builtCount)];
  await page.screenshot({ path: path.join(SHOT_DIR, 'show-dark-points-0.png') });
  await page.keyboard.press('ArrowRight');
  pointBuilds.push(await page.evaluate(builtCount));
  await page.keyboard.press('ArrowRight');
  pointBuilds.push(await page.evaluate(builtCount));
  await page.keyboard.press('ArrowLeft');
  pointBuilds.push(await page.evaluate(builtCount));
  await page.waitForTimeout(500);
  const hiddenCard = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.is-scene .vs-points > li:not(.is-built)')).opacity));
  await pressUntil(page, () => document.querySelector('.is-scene.vs-tpl-steps'));
  await page.waitForTimeout(800);
  const stepCircle = await page.evaluate(() => {
    const li = document.querySelector('.is-scene .vs-steps > li:not(.is-built)');
    return { opacity: getComputedStyle(li).opacity, circle: getComputedStyle(li, '::before').backgroundColor };
  });
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(SHOT_DIR, 'show-dark-steps-2.png') });
  record('TC-SHOW-003', JSON.stringify(pointBuilds) === '[0,1,2,1]' && hiddenCard < 0.2 && stepCircle.opacity === '1' && !/, 0\)$/.test(stepCircle.circle),
    JSON.stringify({ pointBuilds, hiddenCard, stepCircle }));

  // TC-SHOW-005 図は舞台の高さに収まり、操作部品は隠れ、光も図に重なる
  await pressUntil(page, () => document.querySelector('.is-scene.vs-tpl-split'));
  await waitForSettled(page, { selector: '#visual-stage-container', frames: 4 });
  await seekLight(page, 1.0);
  const diagram = await page.evaluate(() => {
    const scene = document.querySelector('.is-scene');
    const svg = scene.querySelector('.exhibition-viewport > svg');
    const rect = svg.getBoundingClientRect();
    return {
      bottom: rect.bottom,
      width: rect.width,
      // 文字の下限はなく、図全体が表示枠の幅に収まる（NFR-005）
      fitsWidth: rect.right <= svg.parentElement.getBoundingClientRect().right + 1 && svg.parentElement.scrollWidth <= svg.parentElement.clientWidth + 1,
      // ページの組みを変えないよう札は残し、操作部品だけを見せない（DD-VISUAL-107）
      header: getComputedStyle(scene.querySelector('.exhibition-diagram-header')).display,
      buttonsHidden: Array.from(scene.querySelectorAll('.exhibition-diagram-header button')).every(b => getComputedStyle(b).visibility === 'hidden'),
      fitsHeight: rect.bottom <= innerHeight,
      overflow: document.getElementById('visual-stage-container').scrollHeight - innerHeight
    };
  });
  const flowHead = await page.evaluate(inspectLightHead, { flowIndex: 0, edgeIndex: 2, t: 1.0 });
  await page.screenshot({ path: path.join(SHOT_DIR, 'show-dark-split.png') });
  await page.evaluate(() => LucivoStage.seekLights(null));

  // 横長最大化ブラウザ相当（1920x945）でも、意図的な長尺スライド（13〜15枚目 = index 12〜14）以外（11枚目の split 等）が 1 画面に収まる（#76）
  const widePage = await openStagePage(browser, { viewport: { width: 1920, height: 945 } });
  await setDocument(widePage, showcaseMd);
  await widePage.click('#btn-stage-show');
  await widePage.waitForFunction(() => window.LucivoStage && LucivoStage.showState().active);
  await waitRendered(widePage);
  const wideOverflows = [];
  const cappedInShow = [];
  const wideScenes = await widePage.evaluate(() => LucivoStage.showState().scenes);
  for (let i = 0; i < wideScenes; i++) {
    if (i > 0) {
      await widePage.keyboard.press('b');
      await widePage.waitForFunction(() => document.documentElement.classList.contains('is-stage-curtain'), null, { timeout: 5000 });
      await widePage.click(`[data-curtain-scene="${i}"]`);
      await widePage.waitForFunction(target => !document.documentElement.classList.contains('is-stage-curtain') && LucivoStage.showState().index === target, i, { timeout: 5000 });
    }
    await widePage.waitForTimeout(180);
    const st = await widePage.evaluate(() => {
      const root = document.getElementById('visual-stage-container');
      const cur = document.querySelector('#visual-stage-container .exhibition-wrap > .is-scene');
      const h = cur ? ((cur.querySelector('h1, h2') || {}).textContent || '').trim().slice(0, 24) : '';
      // 2 段組みの図の拡大の上限（DD-MERMAID-063）は、発表では使わない。図の幅は fitSceneDiagrams が決める（DD-STAGE-043, #146）
      const splitSvg = cur && cur.classList.contains('exhibition-slab-split') ? cur.querySelector('.exhibition-viewport > svg') : null;
      return { overflow: root.scrollHeight - root.clientHeight, h, splitMaxWidth: splitSvg ? getComputedStyle(splitSvg).maxWidth : null };
    });
    // ページの組みのまま一様に拡大するため、どのシーンも舞台からあふれない（長い章は続きのページに分かれている）
    if (st.overflow > 0) {
      wideOverflows.push({ slide: i + 1, ...st });
    }
    if (st.splitMaxWidth && st.splitMaxWidth !== 'none') cappedInShow.push({ slide: i + 1, ...st });
  }
  await widePage.context().close();

  // WQHD（2560x1440）でもシーケンス図・クラス図・ER 図・円グラフ・4 象限・XY チャートが 1 画面に収まる
  const notationMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'notation_sample.md'), 'utf8');
  const wqhdPage = await openStagePage(browser, { viewport: { width: 2560, height: 1440 } });
  await setDocument(wqhdPage, notationMd);
  await wqhdPage.click('#btn-stage-show');
  await wqhdPage.waitForFunction(() => window.LucivoStage && LucivoStage.showState().active);
  await waitRendered(wqhdPage);
  const targetScenes = await wqhdPage.evaluate(() => {
    const types = new Set(['sequence', 'classDiagram', 'er', 'pie', 'quadrantChart', 'xychart']);
    return Array.from(document.querySelectorAll('#visual-stage-container .exhibition-wrap > section'))
      .map((s, idx) => ({ idx, type: s.querySelector('svg')?.getAttribute('aria-roledescription') || '' }))
      .filter(x => types.has(x.type));
  });
  const wqhdOverflows = [];
  for (const t of targetScenes) {
    await wqhdPage.keyboard.press('b');
    await wqhdPage.waitForFunction(() => document.documentElement.classList.contains('is-stage-curtain'), null, { timeout: 5000 });
    await wqhdPage.click(`[data-curtain-scene="${t.idx}"]`);
    await wqhdPage.waitForFunction(target => !document.documentElement.classList.contains('is-stage-curtain') && LucivoStage.showState().index === target, t.idx, { timeout: 5000 });
    await wqhdPage.waitForTimeout(180);
    const overflow = await wqhdPage.evaluate(() => {
      const root = document.getElementById('visual-stage-container');
      return root.scrollHeight - root.clientHeight;
    });
    if (overflow > 0) wqhdOverflows.push({ ...t, overflow });
  }
  await wqhdPage.context().close();

  // 2 段組みの図の拡大の上限（DD-MERMAID-063）は、ページ単位の表示と同じく発表でも使う（ページの組みのまま見せる。cappedInShow は記録のみ）
  record('TC-SHOW-005', diagram.header !== 'none' && diagram.buttonsHidden && diagram.fitsHeight && diagram.fitsWidth && flowHead > 100 && wideOverflows.length === 0 && targetScenes.length >= 6 && wqhdOverflows.length === 0,
    JSON.stringify({ diagram, flowHead, wideOverflows, cappedInShow, wqhdOverflows }));

  // TC-SHOW-004 1 ページに収まらない章は、続きのページ（1 シーンずつ）で見せ、シーンの中はスクロールしない（DTP-SHOW-020, DD-VISUAL-107）
  await page.keyboard.press('Home');
  await pressUntil(page, () => {
    const s = document.querySelector('#visual-stage-container .exhibition-wrap > .is-scene');
    return s && s.dataset.pageNo === '1';
  });
  await waitForSettled(page, { selector: '#visual-stage-container', frames: 4 });
  const tall = await page.evaluate(() => {
    const s = document.querySelector('#visual-stage-container .exhibition-wrap > .is-scene');
    const root = document.getElementById('visual-stage-container');
    return { index: LucivoStage.showState().index, no: s.dataset.pageNo, count: s.dataset.pageCount, overflow: root.scrollHeight - root.clientHeight };
  });
  await page.screenshot({ path: path.join(SHOT_DIR, 'show-dark-tall.png') });
  await page.keyboard.press('ArrowRight');
  await waitForSettled(page, { selector: '#visual-stage-container', frames: 4 });
  const nextPage = await page.evaluate(() => {
    const s = document.querySelector('#visual-stage-container .exhibition-wrap > .is-scene');
    const root = document.getElementById('visual-stage-container');
    return { index: LucivoStage.showState().index, no: s.dataset.pageNo, cont: s.classList.contains('is-continuation'), pill: s.querySelector('.page-no-pill')?.textContent, scrollTop: root.scrollTop, overflow: root.scrollHeight - root.clientHeight };
  });
  await page.screenshot({ path: path.join(SHOT_DIR, 'show-dark-continued.png') });
  record('TC-SHOW-004', tall.no === '1' && Number(tall.count) >= 2 && tall.overflow === 0
    && nextPage.index === tall.index + 1 && nextPage.no === '2' && nextPage.cont && nextPage.pill === `2 / ${tall.count}` && nextPage.scrollTop === 0 && nextPage.overflow === 0,
    JSON.stringify({ tall, nextPage }));

  // TC-SHOW-007 発表中に明暗を切り替えても、シーンを保つ
  await page.keyboard.press('Home');
  await pressUntil(page, () => document.querySelector('.is-scene.vs-tpl-split'));
  const beforeToggle = await page.evaluate(inspectShow);
  await page.keyboard.press('t');
  await waitRendered(page);
  await page.waitForTimeout(900);
  const afterToggle = await page.evaluate(inspectShow);
  await page.screenshot({ path: path.join(SHOT_DIR, 'show-light-split.png') });
  await page.keyboard.press('t');
  await waitRendered(page);
  await page.waitForTimeout(500);
  record('TC-SHOW-007', beforeToggle.index === afterToggle.index && afterToggle.appearance === 'light' && afterToggle.shown === 1 && afterToggle.scenes === SCENES, JSON.stringify({ before: beforeToggle.appearance, after: afterToggle.appearance, index: afterToggle.index }));

  // TC-SHOW-006 自動進行（項目ごとの送りと、最後の章から先頭への巡回）
  await page.keyboard.press('Home');
  await pressUntil(page, () => document.querySelector('.is-scene.vs-tpl-points'));
  await page.keyboard.press('a');
  await page.waitForTimeout(2900);
  const autoBuild = await page.evaluate(builtCount);
  await page.keyboard.press('a');
  const autoOff = await page.evaluate(() => LucivoStage.showState().auto);

  // TC-SHOW-008 終了すると元の状態に戻り、発表した章を表示する
  await pressUntil(page, () => document.querySelector('.is-scene.vs-tpl-quote'));
  const quoteIndex = await page.evaluate(() => LucivoStage.showState().index);
  await page.keyboard.press('Escape');
  await waitRendered(page);
  await page.waitForTimeout(500);
  const exited = await page.evaluate(i => {
    const scroller = document.getElementById('preview-scroll').getBoundingClientRect();
    const target = state.isVisualMode
      ? document.querySelectorAll('.exhibition-wrap > .exhibition-hero, .exhibition-wrap > .exhibition-slab')[i]
      : document.querySelectorAll('#standard-doc-container h2')[Math.max(0, i - 1)];
    const rect = target ? target.getBoundingClientRect() : null;
    return {
      active: LucivoStage.showState().active,
      htmlClass: document.documentElement.classList.contains('is-stage-show'),
      appearance: state.appearance,
      viewMode: state.viewMode,
      isVisual: state.isVisualMode,
      leftovers: document.querySelectorAll('.is-scene, .is-built, .is-building').length,
      sceneInView: rect ? (rect.top < scroller.bottom && rect.bottom > scroller.top) : false,
      rootFont: getComputedStyle(document.documentElement).fontSize
    };
  }, quoteIndex);
  record('TC-SHOW-008', !exited.active && !exited.htmlClass && exited.appearance === 'light' && exited.viewMode === 'split' && !exited.isVisual && exited.leftovers === 0 && exited.sceneInView && exited.rootFont === '16px', JSON.stringify(exited));

  // 短い文書で、自動進行が最後の章から先頭へ戻ること
  await setDocument(page, '# 題名\n\n## 一\n\n短い章です。\n');
  await page.click('#btn-stage-show');
  await page.waitForFunction(() => window.LucivoStage && LucivoStage.showState().active);
  await page.keyboard.press('End');
  await page.keyboard.press('a');
  await page.waitForTimeout(7400);
  const looped = await page.evaluate(() => LucivoStage.showState());
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  record('TC-SHOW-006', autoBuild >= 1 && !autoOff && looped.index === 0 && looped.auto, JSON.stringify({ autoBuild, autoOff, looped }));

  // TC-SHOW-009 章のない文書では発表を始めず、元の表示を保つ
  await setDocument(page, '');
  await page.click('#btn-stage-show');
  await page.waitForTimeout(400);
  const empty = await page.evaluate(() => ({
    active: LucivoStage.showState().active,
    htmlClass: document.documentElement.classList.contains('is-stage-show'),
    appearance: state.appearance,
    viewMode: state.viewMode,
    toast: document.getElementById('toast-message').textContent
  }));
  record('TC-SHOW-009', !empty.active && !empty.htmlClass && empty.appearance === 'light' && empty.viewMode === 'split' && /発表する章がありません/.test(empty.toast), JSON.stringify(empty));

  // TC-SHOW-010 見た目（全シーン）
  await setDocument(page, showcaseMd);
  await page.click('#btn-stage-show');
  await page.waitForFunction(() => window.LucivoStage && LucivoStage.showState().active);
  await waitRendered(page);
  const allScenes = await page.evaluate(() => LucivoStage.showState().scenes);
  for (let i = 0; i < allScenes; i++) {
    await page.waitForTimeout(950);
    await page.screenshot({ path: path.join(SHOT_DIR, `show-scene-${String(i).padStart(2, '0')}.png`) });
    // 項目の送りとスクロールを含めて、次の章へ進むまで送る
    for (let n = 0; n < 12 && await page.evaluate(() => LucivoStage.showState().index) <= i; n++) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(350);
    }
  }
  await page.keyboard.press('Escape');

  // TC-SHOW-027 ステージ発表のエンドカード（#212）
  await setMode(page, { style: 'shapes', appearance: 'light' });
  const endCardMd = [
    '---',
    'title: 夜を編む図書館',
    'author: ひかりのしおり',
    'closing: ありがとうございました',
    'url: https://example.com/',
    '---',
    '# 夜を編む図書館', '',
    '## 第 1 章', '',
    '本文です。'
  ].join('\n');
  await setDocument(page, endCardMd);
  const endCardNormal = await page.evaluate(() => {
    const el = document.querySelector('#visual-stage-container .vs-endcard');
    return { exists: Boolean(el), display: el ? getComputedStyle(el).display : null };
  });
  await page.click('#btn-stage-show');
  await page.waitForFunction(() => document.documentElement.classList.contains('is-stage-show'));
  await page.keyboard.press('End');
  await page.waitForTimeout(300);
  const endCardShow = await page.evaluate(() => {
    const st = LucivoStage.showState();
    const el = document.querySelector('#visual-stage-container .vs-endcard.is-scene');
    const link = el ? el.querySelector('a.vs-endcard-url') : null;
    return {
      scenes: st.scenes,
      index: st.index,
      display: el ? getComputedStyle(el).display : null,
      closing: el ? el.querySelector('.vs-endcard-closing')?.textContent : null,
      meta: el ? el.querySelector('.vs-endcard-meta')?.textContent : null,
      href: link ? link.getAttribute('href') : null
    };
  });
  await page.keyboard.press('Escape');
  // 不正なスキームの URL はリンク化しない
  await setDocument(page, endCardMd.replace('https://example.com/', 'javascript:alert(1)'));
  const unsafeLinkCount = await page.evaluate(() => document.querySelectorAll('#visual-stage-container a.vs-endcard-url').length);
  const endCardOk = endCardNormal.exists && endCardNormal.display === 'none'
    && endCardShow.scenes === 3 && endCardShow.index === 2
    && endCardShow.display === 'flex'
    && endCardShow.closing === 'ありがとうございました'
    && endCardShow.meta === '夜を編む図書館 ／ ひかりのしおり'
    && endCardShow.href === 'https://example.com/'
    && unsafeLinkCount === 0;
  record('TC-SHOW-027', endCardOk, JSON.stringify({ endCardNormal, endCardShow, unsafeLinkCount }));

  if (page.consoleErrors.length) record('TC-SHOW-CONSOLE', false, JSON.stringify(page.consoleErrors));
  await page.context().close();
}

// TC-SHOW-011, 012: 発表の俯瞰（ライトテーブル）と光のポインター（FR-STAGE-003, FR-STAGE-004）
async function testStageOverviewPointer(browser) {
  const page = await openStagePage(browser);
  const showcaseMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'visual-sample.md'), 'utf8');
  await setDocument(page, showcaseMd);
  await page.click('#btn-stage-show');
  await page.waitForFunction(() => window.LucivoStage && LucivoStage.showState().active);
  await waitRendered(page);
  await page.waitForTimeout(1000);
  await pressUntil(page, () => LucivoStage.showState().index === 4);
  await page.waitForTimeout(2000);
  await page.evaluate(() => new Promise(resolve => { requestAnimationFrame(() => requestAnimationFrame(resolve)); }));

  // TC-SHOW-011 俯瞰: 開くまでの時間、並び、光の停止、選択の移動、拡大して入る、元のシーンへ戻る
  const openMs = await page.evaluate(() => new Promise(resolve => {
    const t0 = performance.now();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true }));
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(+(performance.now() - t0).toFixed(1))));
  }));
  await page.waitForTimeout(700);
  const grid = await page.evaluate(() => {
    const tiles = Array.from(document.querySelectorAll('#visual-stage-container .exhibition-wrap > *'));
    const rects = tiles.map(t => t.getBoundingClientRect());
    return {
      ...LucivoStage.showState(),
      htmlClass: document.documentElement.classList.contains('is-stage-overview'),
      visible: tiles.filter(t => getComputedStyle(t).display !== 'none').length,
      columns: new Set(rects.map(r => Math.round(r.left))).size,
      inside: rects.every(r => r.left >= 0 && r.right <= innerWidth + 1),
      // 升目は、ページの形（16:10。DD-VISUAL-107）
      aspect: rects.every(r => Math.abs(r.width / r.height - 1.6) < 0.03),
      selectedClass: tiles.findIndex(t => t.classList.contains('is-ov-selected')),
      lightsOff: LucivoStage.lightPlans().every(p => !p.active),
      count: document.querySelector('.stage-hud-count').textContent
    };
  });
  await page.screenshot({ path: path.join(SHOT_DIR, 'show-overview.png') });
  const moves = [];
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowUp', 'End', 'Home', 'ArrowLeft']) {
    await page.keyboard.press(key);
    moves.push(await page.evaluate(() => LucivoStage.showState().selected));
  }
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1000);
  const entered = await page.evaluate(inspectShow);
  // 縮小図をクリックして入る。図のあるシーン（10: 解説＋図版型）では、光がまた流れる
  await page.keyboard.press('o');
  await page.waitForTimeout(700);
  await page.locator('#visual-stage-container .exhibition-wrap > *').nth(10).click();
  await page.waitForTimeout(1200);
  const clicked = await page.evaluate(() => ({
    ...LucivoStage.showState(),
    lightsOn: LucivoStage.lightPlans().some(p => p.active)
  }));
  // Escape で、開く前のシーンへ戻る（発表は続く）
  await page.keyboard.press('o');
  await page.waitForTimeout(500);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1000);
  const escaped = await page.evaluate(inspectShow);
  // シーンの数と列の数は、ページ割り（続きのページ）で変わるため、発表の中の値から期待値を作る
  const scenesInShow = grid.scenes;
  const cols = grid.columns;
  const overviewOk = openMs < 800 && grid.overview && grid.htmlClass && grid.visible === scenesInShow && scenesInShow >= SHOWCASE_SCENES && cols >= 4 && cols <= 6 && grid.inside && grid.aspect
    && grid.selected === 4 && grid.selectedClass === 4 && grid.lightsOff && grid.count === `05 / ${String(scenesInShow).padStart(2, '0')}`
    && JSON.stringify(moves) === JSON.stringify([5, 5 + cols, 5, scenesInShow - 1, 0, 0])
    && !entered.overview && entered.index === 1 && entered.shown === 1 && entered.active
    && !clicked.overview && clicked.index === 10 && clicked.lightsOn
    && !escaped.overview && escaped.active && escaped.index === 10 && escaped.shown === 1;
  record('TC-SHOW-011', overviewOk, JSON.stringify({ openMs, grid, moves, entered: entered.index, clicked, escaped: escaped.index }));

  // TC-SHOW-012 光のポインター: マウスに追従し、レイアウトを読まない。俯瞰と終了で消える
  await page.keyboard.press('l');
  await page.mouse.move(200, 200);
  await page.evaluate(() => {
    window.__layoutReads = 0;
    const count = (obj, name) => {
      const orig = obj[name];
      obj[name] = function (...args) { window.__layoutReads++; return orig.apply(this, args); };
      return () => { obj[name] = orig; };
    };
    window.__restoreReads = [count(Element.prototype, 'getBoundingClientRect'), count(window, 'getComputedStyle'), count(Element.prototype, 'getClientRects')];
  });
  await page.mouse.move(820, 460, { steps: 30 });
  await page.waitForTimeout(150);
  const follow = await page.evaluate(() => {
    window.__restoreReads.forEach(restore => restore());
    const layer = document.querySelector('.stage-pointer');
    return {
      reads: window.__layoutReads,
      pointer: LucivoStage.showState().pointer,
      display: getComputedStyle(layer).display,
      px: layer.style.getPropertyValue('--px'),
      py: layer.style.getPropertyValue('--py'),
      dot: layer.firstElementChild.style.transform,
      cursor: getComputedStyle(document.getElementById('visual-stage-container')).cursor
    };
  });
  await page.screenshot({ path: path.join(SHOT_DIR, 'show-pointer.png') });
  // Light モードでのポインターの視認性（暖色クリムゾン #E11D48 の芯）と案内文の ? 表記を確認
  await page.keyboard.press('t');
  await waitRendered(page);
  await page.waitForTimeout(300);
  const lightPointer = await page.evaluate(() => {
    const dot = document.querySelector('.stage-pointer-dot');
    const hint = document.querySelector('.stage-hint');
    return {
      dotBg: dot ? getComputedStyle(dot).backgroundColor : '',
      dotShadow: dot ? getComputedStyle(dot).boxShadow : '',
      hintHasQuestion: hint ? /\?.*ショートカット一覧/.test(hint.textContent) : false
    };
  });
  // 発表中に ? でショートカット一覧が開き、Escape で発表を終了せずにモーダルだけ閉じること
  await page.keyboard.press('?');
  await page.waitForTimeout(150);
  const showModalOpen = await page.evaluate(() => {
    const m = document.getElementById('shortcut-modal');
    return m && !m.classList.contains('hidden') && parseInt(getComputedStyle(m).zIndex, 10) >= 80 && LucivoStage.showState().active;
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const showModalClosedStillActive = await page.evaluate(() => {
    const m = document.getElementById('shortcut-modal');
    return m && m.classList.contains('hidden') && LucivoStage.showState().active;
  });
  await page.keyboard.press('t');
  await waitRendered(page);
  await page.waitForTimeout(300);
  await page.keyboard.press('o');
  await page.waitForTimeout(500);
  const inOverview = await page.evaluate(() => ({ pointer: LucivoStage.showState().pointer, display: getComputedStyle(document.querySelector('.stage-pointer')).display }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  await page.keyboard.press('l');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const afterExit = await page.evaluate(() => ({ active: LucivoStage.showState().active, pointer: LucivoStage.showState().pointer, htmlClass: document.documentElement.className }));
  const pointerOk = follow.reads === 0 && follow.pointer && follow.display === 'block' && follow.px === '820px' && follow.py === '460px'
    && /translate3d\(820px, 460px/.test(follow.dot) && follow.cursor === 'none'
    && lightPointer.dotBg === 'rgb(225, 29, 72)' && lightPointer.hintHasQuestion
    && showModalOpen && showModalClosedStillActive
    && !inOverview.pointer && inOverview.display === 'none'
    && !afterExit.active && !afterExit.pointer && !/is-stage-(pointer|overview|show)/.test(afterExit.htmlClass);
  record('TC-SHOW-012', pointerOk, JSON.stringify({ follow, lightPointer, showModalOpen, showModalClosedStillActive, inOverview, afterExit }));

  // TC-SHOW-013 キーボードナビゲーション（通常閲覧時の操作・ヘルプ開閉・エディタ優先）
  // 1. ? キーでショートカットヘルプモーダルを開閉
  await page.keyboard.press('?');
  await page.waitForTimeout(150);
  const modalOpen = await page.evaluate(() => {
    const m = document.getElementById('shortcut-modal');
    return m && !m.classList.contains('hidden') && m.classList.contains('flex');
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const modalClosed = await page.evaluate(() => {
    const m = document.getElementById('shortcut-modal');
    return m && m.classList.contains('hidden');
  });

  // 2. M キーでモード切替（高速モード ⇔ Visualモード）
  const initMode = await page.evaluate(() => state.isVisualMode);
  await page.keyboard.press('m');
  await page.waitForTimeout(200);
  const toggledMode = await page.evaluate(() => state.isVisualMode);
  await page.keyboard.press('m');
  await page.waitForTimeout(200);
  const revertedMode = await page.evaluate(() => state.isVisualMode);

  // 3. 数字キー 1〜4 で Visual スタイル切替
  await page.keyboard.press('3');
  await page.waitForTimeout(200);
  const style3 = await page.evaluate(() => ({ isVis: state.isVisualMode, style: state.infographicStyle }));
  await page.keyboard.press('1');
  await page.waitForTimeout(200);
  const style1 = await page.evaluate(() => ({ isVis: state.isVisualMode, style: state.infographicStyle }));

  // 4. J / K キーで #preview-scroll が確実に次章・前章へスクロールすること
  // スタイルの切り替えで描き直したページ割り（DD-VISUAL-106）が終わってから確かめる（終わる前は章の位置が動く）
  await page.waitForFunction(() => !document.documentElement.dataset.pageFit, null, { timeout: 30000 });
  await page.evaluate(() => { document.getElementById('preview-scroll').scrollTop = 0; lastNavTargetTop = null; });
  await page.waitForTimeout(100);
  const scrollBefore = await page.evaluate(() => document.getElementById('preview-scroll').scrollTop);
  // キーを押したあと、決まった時間ではなく、スクロールが落ち着くまで待つ（なめらかなスクロールは、遅い環境では 600ms を超えることがある）。
  // 落ち着いたとは、300ms の間 scrollTop が変わらないこと（最大 3 秒）。失敗したときに、キーが無視されたのか、遅いだけなのかを見分けられるよう、経過を残す
  const navTimeline = [];
  const pressAndSettle = async key => {
    await page.keyboard.press(key);
    const samples = await page.evaluate(() => new Promise(resolve => {
      const el = document.getElementById('preview-scroll');
      const t0 = performance.now();
      const list = [[0, Math.round(el.scrollTop), Math.round(el.scrollHeight)]];
      let last = el.scrollTop;
      let stableSince = t0;
      const tick = () => {
        const now = performance.now();
        const top = el.scrollTop;
        if (top !== last) { last = top; stableSince = now; list.push([Math.round(now - t0), Math.round(top), Math.round(el.scrollHeight)]); }
        if ((now - stableSince >= 300 && now - t0 >= 400) || now - t0 >= 3000) {
          list.push([Math.round(now - t0), Math.round(top), Math.round(el.scrollHeight), document.documentElement.dataset.pageFit || '']);
          resolve(list);
          return;
        }
        setTimeout(tick, 30);
      };
      setTimeout(tick, 30);
    }));
    navTimeline.push({ key, samples });
    return samples[samples.length - 1][1];
  };
  const scrollAfterJ1 = await pressAndSettle('j');
  const scrollAfterJ2 = await pressAndSettle('j');
  const scrollAfterK = await pressAndSettle('k');
  // ] / [ も J / K と同じく次章・前章へ移り、ショートカット一覧に載っていること（FR-STAGE-008, DD-WORKSPACE-091）
  const scrollAfterBracketR = await pressAndSettle(']');
  const scrollAfterBracketL = await pressAndSettle('[');
  const modalListsBrackets = await page.evaluate(() => {
    const keys = Array.from(document.querySelectorAll('#shortcut-modal kbd')).map(k => k.textContent.trim());
    return keys.includes('[') && keys.includes(']');
  });
  const guideHasQuestion = await page.evaluate(() => /\?.*ショートカット一覧/.test(EMPTY_GUIDE_HTML));
  // F5 キーはブラウザのページ更新と競合しないよう捕捉しないこと（defaultPrevented === false かつ発表が起動しないこと）
  const f5NotIntercepted = await page.evaluate(() => {
    const ev = new KeyboardEvent('keydown', { key: 'F5', cancelable: true, bubbles: true });
    const notPrevented = document.dispatchEvent(ev);
    const modalText = document.getElementById('shortcut-modal')?.textContent || '';
    return notPrevented && !ev.defaultPrevented && !LucivoStage.showState().active && !/\bF5\b/.test(modalText);
  });

  // 5. エディタフォーカス時はキーボードショートカットが発火しないこと（文字入力優先）
  await page.focus('#markdown-editor');
  await page.keyboard.type('m1234');
  await page.waitForTimeout(100);
  const editorValAfter = await page.evaluate(() => document.getElementById('markdown-editor').value);
  const editorStyle = await page.evaluate(() => state.infographicStyle);

  const show13Ok = modalOpen && modalClosed
    && toggledMode !== initMode && revertedMode === initMode
    && style3.isVis && style3.style === 'circles'
    && style1.isVis && style1.style === 'shapes'
    && scrollBefore === 0 && scrollAfterJ1 > scrollBefore && scrollAfterJ2 > scrollAfterJ1 && scrollAfterK < scrollAfterJ2
    && scrollAfterBracketR > scrollAfterK && scrollAfterBracketL < scrollAfterBracketR && modalListsBrackets
    && guideHasQuestion && f5NotIntercepted
    && editorValAfter.includes('m1234') && editorStyle === 'shapes';
  record('TC-SHOW-013', show13Ok, JSON.stringify({ modalOpen, modalClosed, toggledMode, style3, style1, scrollBefore, scrollAfterJ1, scrollAfterJ2, scrollAfterK, scrollAfterBracketR, scrollAfterBracketL, modalListsBrackets, guideHasQuestion, f5NotIntercepted, editorValAfter: editorValAfter.slice(-10), ...(show13Ok ? {} : { navTimeline }) }));

  // TC-SHOW-014 幕間・質疑（Q&A）スタンバイカーテン（FR-STAGE-005）と自動進行ループ待機パルス（FR-STAGE-006）
  await setDocument(page, showcaseMd);
  await page.click('#btn-stage-show');
  await page.waitForFunction(() => window.LucivoStage && LucivoStage.showState().active);
  await waitRendered(page);
  await page.waitForTimeout(400);
  // B キーで幕間を開く
  await page.keyboard.press('b');
  await page.waitForTimeout(250);
  const curtainOpen = await page.evaluate(() => {
    const c = document.querySelector('#stage-hud .stage-curtain');
    const orbit = document.querySelector('#stage-hud .stage-curtain-orbit');
    const pills = document.querySelectorAll('#stage-hud .stage-curtain-pill');
    const s = orbit ? getComputedStyle(orbit) : null;
    const mask = s ? ((s.maskImage && s.maskImage !== 'none' ? s.maskImage : s.webkitMaskImage) || '') : '';
    return {
      state: LucivoStage.showState().curtain,
      htmlClass: document.documentElement.classList.contains('is-stage-curtain'),
      display: c ? getComputedStyle(c).display : 'none',
      orbitMask: /luminous-orbit\.svg/.test(mask),
      pillCount: pills.length,
      lightsOff: LucivoStage.lightPlans().every(p => !p.active)
    };
  });
  await page.screenshot({ path: path.join(SHOT_DIR, 'show-curtain-qa.png') });
  // 章番号ピル（08）をクリックすると幕が閉じて該当シーン（index: 8）へ直接移動する
  await page.click('#stage-hud .stage-curtain-pill[data-curtain-scene="8"]');
  await page.waitForTimeout(300);
  const afterPillJump = await page.evaluate(() => ({
    curtain: LucivoStage.showState().curtain,
    index: LucivoStage.showState().index,
    active: LucivoStage.showState().active
  }));
  // Q キーで再度開き、Escape で発表を終了せずに幕間だけ閉じることを確認
  await page.keyboard.press('q');
  await page.waitForTimeout(200);
  const qOpened = await page.evaluate(() => LucivoStage.showState().curtain);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const escClosedCurtainOnly = await page.evaluate(() => ({
    curtain: LucivoStage.showState().curtain,
    active: LucivoStage.showState().active,
    index: LucivoStage.showState().index
  }));
  // 最終シーンから自動進行で先頭へ巡回したときに is-stage-ambient（Vivo アンビエント・パルス）が付くことを確認
  await page.keyboard.press('End');
  await page.evaluate(() => {
    const s = document.getElementById('visual-stage-container');
    if (s) s.scrollTop = s.scrollHeight;
  });
  await page.keyboard.press('a');
  await page.waitForFunction(() => LucivoStage.showState().index === 0 && LucivoStage.showState().autoLooped, null, { timeout: 10000 });
  const ambientScenes = await page.evaluate(() => LucivoStage.showState().scenes);
  const ambientState = await page.evaluate(() => ({
    autoLooped: LucivoStage.showState().autoLooped,
    ambientClass: document.documentElement.classList.contains('is-stage-ambient'),
    titleAnim: getComputedStyle(document.querySelector('.is-scene .vs-cover-title')).animationName
  }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const show14Ok = curtainOpen.state && curtainOpen.htmlClass && curtainOpen.display === 'flex'
    && curtainOpen.orbitMask && curtainOpen.pillCount === ambientScenes && ambientScenes >= SHOWCASE_SCENES && curtainOpen.lightsOff
    && !afterPillJump.curtain && afterPillJump.index === 8 && afterPillJump.active
    && qOpened && !escClosedCurtainOnly.curtain && escClosedCurtainOnly.active && escClosedCurtainOnly.index === 8
    && ambientState.autoLooped && ambientState.ambientClass && ambientState.titleAnim === 'lucivo-ambient-breathe';
  record('TC-SHOW-014', show14Ok, JSON.stringify({ curtainOpen, afterPillJump, qOpened, escClosedCurtainOnly, ambientState }));

  // TC-SHOW-029 円形拡大鏡（FR-STAGE-007, DTP-SHOW-085, NFR-007）
  await page.click('#btn-stage-show');
  await page.waitForFunction(() => typeof LucivoStage !== 'undefined' && LucivoStage.showState().active);
  await page.keyboard.press('o');
  await page.waitForTimeout(500);
  await page.locator('#visual-stage-container .exhibition-wrap > *').nth(10).click();
  await page.waitForTimeout(900);
  await page.keyboard.press('m');
  await page.waitForTimeout(400);
  await page.mouse.move(320, 260);
  await page.evaluate(() => {
    window.__magLayoutReads = 0;
    const count = (obj, name) => {
      const orig = obj[name];
      obj[name] = function (...args) { window.__magLayoutReads++; return orig.apply(this, args); };
      return () => { obj[name] = orig; };
    };
    window.__restoreMagReads = [count(Element.prototype, 'getBoundingClientRect'), count(window, 'getComputedStyle'), count(Element.prototype, 'getClientRects')];
  });
  await page.mouse.move(780, 440, { steps: 30 });
  await page.waitForTimeout(200);
  const magFollow = await page.evaluate(() => {
    window.__restoreMagReads.forEach(restore => restore());
    const layer = document.querySelector('.stage-magnifier');
    const st = LucivoStage.showState();
    return {
      reads: window.__magLayoutReads,
      on: st.magnifier,
      size: st.magnifierSize,
      zoom: st.magnifierZoom,
      htmlClass: document.documentElement.classList.contains('is-stage-magnifier'),
      display: layer ? getComputedStyle(layer).display : 'none',
      cursor: getComputedStyle(document.getElementById('visual-stage-container')).cursor,
      fallback: st.magnifierFallback,
      fallbackReason: st.magnifierFallbackReason,
      hasCanvasOrFallback: Boolean(layer && (layer.querySelector('.stage-magnifier-canvas') || layer.querySelector('.stage-magnifier-fallback')))
    };
  });
  await page.screenshot({ path: path.join(SHOT_DIR, 'show-magnifier.png') });
  await page.mouse.move(760, 430);
  await page.keyboard.press('3');
  await page.click('#stage-hud [data-mag-zoom="2"]');
  await page.waitForTimeout(100);
  const magPresets = await page.evaluate(() => {
    const st = LucivoStage.showState();
    return { size: st.magnifierSize, zoom: st.magnifierZoom };
  });
  const beforeClickIdx = await page.evaluate(() => LucivoStage.showState().index);
  await page.mouse.click(780, 440);
  await page.waitForTimeout(150);
  const afterClickIdx = await page.evaluate(() => LucivoStage.showState().index);
  await page.keyboard.press('l');
  await page.waitForTimeout(100);
  const magOffByPointer = await page.evaluate(() => {
    const st = LucivoStage.showState();
    return { pointer: st.pointer, magnifier: st.magnifier };
  });
  await page.keyboard.press('m');
  await page.waitForTimeout(150);
  await page.keyboard.press('o');
  await page.waitForTimeout(300);
  const magOffByOverview = await page.evaluate(() => {
    const st = LucivoStage.showState();
    return { overview: st.overview, magnifier: st.magnifier };
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const mag29Ok = magFollow.on && magFollow.htmlClass && magFollow.display === 'block'
    && magFollow.cursor === 'none' && magFollow.reads === 0
    && magFollow.size === 1 && magFollow.zoom === 1 && magFollow.hasCanvasOrFallback
    && magPresets.size === 2 && magPresets.zoom === 2
    && afterClickIdx !== beforeClickIdx
    && magOffByPointer.pointer && !magOffByPointer.magnifier
    && magOffByOverview.overview && !magOffByOverview.magnifier;
  record('TC-SHOW-029', mag29Ok, JSON.stringify({ magFollow, magPresets, beforeClickIdx, afterClickIdx, magOffByPointer, magOffByOverview }));

  if (page.consoleErrors.length) record('TC-SHOW-CONSOLE2', false, JSON.stringify(page.consoleErrors));
  await page.context().close();

  // TC-SHOW-025 HUD の操作説明とボタンの文字サイズ・重なり防止（#124）
  const desktopPage = await openStagePage(browser, { width: 1440, height: 900 });
  const sampleMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'visual-sample.md'), 'utf8');
  await setDocument(desktopPage, sampleMd);
  await desktopPage.click('#btn-stage-show');
  await desktopPage.waitForFunction(() => typeof LucivoStage !== 'undefined' && LucivoStage.showState().active);
  const desktopHud = await desktopPage.evaluate(() => {
    const hud = document.getElementById('stage-hud');
    const hint = hud.querySelector('.stage-hint');
    const btn = hud.querySelector('.stage-hud-actions button');
    return {
      hudFont: parseFloat(getComputedStyle(hud).fontSize),
      hintFont: parseFloat(getComputedStyle(hint).fontSize),
      btnFont: parseFloat(getComputedStyle(btn).fontSize)
    };
  });
  await desktopPage.context().close();

  const mobileLandCtx = await browser.newContext({ viewport: { width: 891, height: 411 }, hasTouch: true, isMobile: true });
  const mobileLandPage = await mobileLandCtx.newPage();
  await mobileLandPage.goto(APP_URL, { waitUntil: 'load' });
  await waitRendered(mobileLandPage);
  await setDocument(mobileLandPage, sampleMd);
  await mobileLandPage.click('#btn-stage-show');
  await mobileLandPage.waitForFunction(() => typeof LucivoStage !== 'undefined' && LucivoStage.showState().active);
  const mobileLandHud = await mobileLandPage.evaluate(() => {
    const hud = document.getElementById('stage-hud');
    const hint = hud.querySelector('.stage-hint');
    const bar = hud.querySelector('.stage-hud-bar');
    const btn = hud.querySelector('.stage-hud-actions button');
    const actions = hud.querySelector('.stage-hud-actions');
    const hintRect = hint.getBoundingClientRect();
    const barRect = bar.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    const actionsRect = actions.getBoundingClientRect();
    return {
      rootFont: parseFloat(getComputedStyle(document.documentElement).fontSize),
      hudFont: parseFloat(getComputedStyle(hud).fontSize),
      hintFont: parseFloat(getComputedStyle(hint).fontSize),
      btnFont: parseFloat(getComputedStyle(btn).fontSize),
      btnHeight: btnRect.height,
      rightMargin: window.innerWidth - actionsRect.right,
      bottomMargin: window.innerHeight - actionsRect.bottom,
      noOverlap: hintRect.bottom <= barRect.top + 1
    };
  });
  await mobileLandCtx.close();

  const mobilePortCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const mobilePortPage = await mobilePortCtx.newPage();
  await mobilePortPage.goto(APP_URL, { waitUntil: 'load' });
  await waitRendered(mobilePortPage);
  await setDocument(mobilePortPage, sampleMd);
  await mobilePortPage.click('#btn-stage-show');
  await mobilePortPage.waitForFunction(() => typeof LucivoStage !== 'undefined' && LucivoStage.showState().active);
  const mobilePortHud = await mobilePortPage.evaluate(() => {
    const hud = document.getElementById('stage-hud');
    const hint = hud.querySelector('.stage-hint');
    const bar = hud.querySelector('.stage-hud-bar');
    const btn = hud.querySelector('.stage-hud-actions button');
    const actions = hud.querySelector('.stage-hud-actions');
    const hintRect = hint.getBoundingClientRect();
    const barRect = bar.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    const actionsRect = actions.getBoundingClientRect();
    return {
      hudFont: parseFloat(getComputedStyle(hud).fontSize),
      hintFont: parseFloat(getComputedStyle(hint).fontSize),
      btnFont: parseFloat(getComputedStyle(btn).fontSize),
      btnHeight: btnRect.height,
      bottomMargin: window.innerHeight - actionsRect.bottom,
      noOverlap: hintRect.bottom <= barRect.top + 1
    };
  });
  await mobilePortCtx.close();

  const show25Ok = desktopHud.hudFont >= 13 && desktopHud.hintFont >= 13 && desktopHud.btnFont >= 13
    && mobileLandHud.hudFont >= 14 && mobileLandHud.hintFont >= 14 && mobileLandHud.btnFont >= 14
    && mobileLandHud.btnHeight >= 36 && mobileLandHud.rightMargin >= 60 && mobileLandHud.bottomMargin >= 20 && mobileLandHud.noOverlap
    && mobilePortHud.hudFont >= 14 && mobilePortHud.hintFont >= 14 && mobilePortHud.btnFont >= 14
    && mobilePortHud.btnHeight >= 36 && mobilePortHud.bottomMargin >= 44 && mobilePortHud.noOverlap;
  record('TC-SHOW-025', show25Ok, JSON.stringify({ desktopHud, mobileLandHud, mobilePortHud }));

  // TC-SHOW-028 スマホの左右スワイプで送り戻す（#436、FR-STAGE-002、DD-STAGE-046）
  const swipeCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const swipePage = await swipeCtx.newPage();
  const swipeErrors = [];
  swipePage.on('pageerror', e => swipeErrors.push(e.message));
  await swipePage.goto(APP_URL, { waitUntil: 'load' });
  await waitRendered(swipePage);
  await setDocument(swipePage, ['# スワイプ', '', '## 第 1 章', '', '一。', '', '## 第 2 章', '', '二。', '', '## 第 3 章', '', '三。'].join('\n'));
  await swipePage.click('#btn-stage-show');
  await swipePage.waitForFunction(() => typeof LucivoStage !== 'undefined' && LucivoStage.showState().active);
  await swipePage.waitForTimeout(600);
  const cdp = await swipeCtx.newCDPSession(swipePage);
  const sceneIndex = () => swipePage.evaluate(() => LucivoStage.showState().index);
  const touchDrag = async (x0, y0, x1, y1) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
    for (let i = 1; i <= 6; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 6, y: y0 + (y1 - y0) * i / 6 }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await swipePage.waitForTimeout(700);
    return sceneIndex();
  };
  const swipeStart = await sceneIndex();
  // タップで次へ進む既存の操作が残っていることを、指の動きを送る前に確かめる。
  // CDP で送ったドラッグの直後の 1 回目のタップは、Chromium の試験の環境ではクリックにならないため（実機の挙動は実機で確かめる）
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 420 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await swipePage.waitForTimeout(700);
  const afterTap = await sceneIndex();
  const afterLeft = await touchDrag(300, 420, 120, 430);
  const afterLeft2 = await touchDrag(300, 420, 120, 430);
  const afterRight = await touchDrag(90, 420, 290, 410);
  const afterShort = await touchDrag(200, 420, 170, 420);
  const afterVertical = await touchDrag(200, 300, 260, 600);
  const touchAction = await swipePage.evaluate(() => getComputedStyle(document.getElementById('visual-stage-container')).touchAction);
  await swipeCtx.close();
  const swipeResult = { swipeStart, afterTap, afterLeft, afterLeft2, afterRight, afterShort, afterVertical, touchAction, swipeErrors };
  record('TC-SHOW-028', swipeStart === 0 && afterTap === 1 && afterLeft === 2 && afterLeft2 === 3 && afterRight === 2
    && afterShort === 2 && afterVertical === 2 && touchAction === 'pan-y' && swipeErrors.length === 0, JSON.stringify(swipeResult));
}

// TC-UI-001〜003: 狭い画面のヘッダー・Web 版の更新確認非表示・Split 境目ドラッグ（#88, #89, #82）

module.exports = {
  testSignalLight,
  testStageShow,
  testStageOverviewPointer
};
