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
  waitForSettled
} = require('../helpers.cjs');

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
  const page = await openStagePage(browser, { mode: 'fast', layout: 'slide' });
  const showcaseMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'visual-sample.md'), 'utf8');

  // TC-STAGE-016 高速モードでは舞台演出を読み込まない
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await setDocument(page, showcaseMd);
  const fast = await page.evaluate(() => ({
    loaded: typeof LucivoStage !== 'undefined',
    script: !!document.querySelector('script[src*="stage.js"]'),
    canvases: document.querySelectorAll('.signal-light-canvas').length
  }));
  record('TC-STAGE-016', !fast.loaded && !fast.script && fast.canvases === 0, JSON.stringify(fast));

  await selectVisualStyle(page, 'shapes');
  await waitRendered(page);
  await page.waitForFunction(() => typeof LucivoStage !== 'undefined' && LucivoStage.lightPlans().length >= 5);

  // TC-STAGE-014 図が画面に入るまでは計算しない。入ると動き、外れると止まる
  await scrollToSlab(page, 9);
  await page.waitForFunction(() => LucivoStage.lightPlans()[0].plan);
  const visible = await page.evaluate(() => LucivoStage.lightPlans().map(f => ({ type: f.type, active: f.active, planned: !!f.plan })));

  // TC-STAGE-010 光は根のノードから、結線をたどって下流へ伝わる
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
  record('TC-STAGE-010', cascade.edges === 6 && cascade.wrong === 0 && cascade.unmatched === 0 && cascade.pulses >= 7, JSON.stringify(cascade));

  // TC-STAGE-012 走っている間は 2 層に描かれ、余韻の間は何も描かない
  await seekLight(page, 1.0);
  const lit = await page.evaluate(inspectLightPaint, 0);
  const headAlpha = await page.evaluate(inspectLightHead, { flowIndex: 0, edgeIndex: 2, t: 1.0 });
  await seekLight(page, cascade.cycle - 0.05);
  const dark = await page.evaluate(inspectLightPaint, 0);
  record('TC-STAGE-012', lit.back > 200 && lit.front > 50 && headAlpha > 100 && dark.back === 0 && dark.front === 0, JSON.stringify({ lit, headAlpha, dark }));

  // TC-STAGE-013 表示の倍率を変えても、光は線の上から外れない
  const aligned = {};
  await seekLight(page, 1.0);
  aligned.canvas = headAlpha;
  await page.click('.view-mode-btn[data-view-mode="split"]');
  // 組みの幅が変わると、ページの詰め方・分け方を決め直し、光の Canvas も置き直す（#503）。決め直しが終わるまで待つ
  await waitFrames(page, 3);
  await page.waitForFunction(() => !document.documentElement.dataset.pageFit, null, { timeout: 30000 });
  await seekLight(page, 1.0);
  aligned.split = await page.evaluate(inspectLightHead, { flowIndex: 0, edgeIndex: 2, t: 1.0 });
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await waitFrames(page, 3);
  await page.waitForFunction(() => !document.documentElement.dataset.pageFit, null, { timeout: 30000 });
  await selectScale(page, '#visual-stage-container [data-action="scale-actual"][data-index="0"]');
  await waitFrames(page, 3);
  aligned.actual = await page.evaluate(inspectLightHead, { flowIndex: 0, edgeIndex: 2, t: 1.0 });
  await page.click('#visual-stage-container [data-action="scale-fit"][data-index="0"]');
  await waitFrames(page, 2);
  await page.click('#visual-stage-container [data-action="zoom"][data-index="0"]');
  await page.waitForFunction(() => document.querySelectorAll('#zoom-canvas .signal-light-canvas').length === 2, null, { timeout: 5000 }).catch(() => {});
  aligned.zoomCanvases = await page.evaluate(() => document.querySelectorAll('#zoom-canvas .signal-light-canvas').length);
  await page.click('#zoom-close-btn');
  await waitFrames(page, 2);
  await page.evaluate(() => LucivoStage.seekLights(null));
  record('TC-STAGE-013', aligned.canvas > 100 && aligned.split > 100 && aligned.actual > 100 && aligned.zoomCanvases === 2, JSON.stringify(aligned));

  // TC-STAGE-019 光が走っている間のフレーム間隔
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
  record('TC-STAGE-019', frames.median <= 20, JSON.stringify(frames));

  await page.evaluate(() => { document.getElementById('preview-scroll').scrollTop = 0; });
  await page.waitForTimeout(350);
  const away = await page.evaluate(() => LucivoStage.lightPlans()[0].active);
  record('TC-STAGE-014', visible[0].active && visible[0].planned && !visible[3].planned && !visible[4].planned && !away, JSON.stringify({ visible, away }));

  // TC-STAGE-011 シーケンス図は時系列の順に 1 本ずつ流れ、長い図でも一巡の時間に上限がある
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
  record('TC-STAGE-011', sequence.edges >= 10 && sequence.ordered && sequence.noOverlap && sequence.cycle <= 13 + 0.25 + 2.2 + 0.01, JSON.stringify(sequence));

  // TC-STAGE-015 書き出す SVG に光が混ざらない（以前は CSS のない線が黒い塗りで書き出された）
  const exported = await page.evaluate(() => {
    const svgs = Array.from(document.querySelectorAll('#visual-stage-container .exhibition-viewport > svg'));
    return {
      svgs: svgs.length,
      beams: svgs.filter(s => /flow-beam/.test(s.outerHTML)).length,
      canvases: svgs.filter(s => s.querySelector('canvas')).length,
      cached: Array.from(svgCache.values()).filter(s => /flow-beam/.test(s)).length
    };
  });
  record('TC-STAGE-015', exported.svgs === 5 && exported.beams === 0 && exported.canvases === 0 && exported.cached === 0, JSON.stringify(exported));

  // TC-STAGE-018 手順の光は transform だけで動き、丸への到達と反応の時刻が合う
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
  record('TC-STAGE-018', stepsOk, JSON.stringify(steps));

  // TC-STAGE-020 見た目（目視確認用ゲラ: E2E_CAPTURE_SHOTS=1 指定時のみ全スタイル撮影）
  if (CAPTURE_SHOTS) {
    for (const appearance of ['light', 'dark']) {
      for (const style of VISUAL_STYLES) {
        await setMode(page, { style, appearance });
        await page.waitForFunction(() => typeof LucivoStage !== 'undefined' && LucivoStage.lightPlans().length >= 5);
        await scrollToSlab(page, 9);
        await page.waitForFunction(() => LucivoStage.lightPlans()[0].plan, null, { timeout: 60000 });
        await seekLight(page, 1.0);
        await captureShot(page.locator('#visual-stage-container .exhibition-viewport').first(), `light-${style}-${appearance}-flow.png`);
        await seekLight(page, 1.75);
        await captureShot(page.locator('#visual-stage-container .exhibition-viewport').first(), `light-${style}-${appearance}-arrival.png`);
        await page.evaluate(() => LucivoStage.seekLights(null));
        await scrollToSlab(page, 6);
        await page.waitForTimeout(1300);
        await captureShot(page.locator('#visual-stage-container .exhibition-slab:not(.is-continuation)').nth(6), `light-${style}-${appearance}-steps.png`);
      }
    }
  }
  // TC-STAGE-021 トグルボタンで全フローアニメーション（Canvas と手順リスト）を ON/OFF でき、モード切替でも保つ
  await scrollToSlab(page, 1);
  await waitFrames(page, 2);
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
  await page.waitForFunction(() => document.documentElement.classList.contains('is-animation-off'), null, { timeout: 3000 }).catch(() => {});
  await waitFrames(page, 2);
  const animOff = await toggleInspect();
  // Stage Show へ入っても OFF 状態を維持する
  await page.click('#btn-stage-show');
  await page.waitForFunction(() => window.LucivoStage && LucivoStage.showState().active);
  await waitFrames(page, 2);
  const animOffShow = await toggleInspect();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.documentElement.classList.contains('is-stage-show'), null, { timeout: 5000 }).catch(() => {});
  // 再びクリックで ON に復帰する
  await page.click('#btn-toggle-animation');
  await page.waitForFunction(() => !document.documentElement.classList.contains('is-animation-off'), null, { timeout: 3000 }).catch(() => {});
  await waitFrames(page, 2);
  const animRestored = await toggleInspect();
  record('TC-STAGE-021',
    animBefore.pressed === 'true' && !animBefore.offClass && animBefore.enabled && animBefore.visibleCanvases > 0 && animBefore.chevronAnim !== 'none'
    && animOff.pressed === 'false' && animOff.offClass && !animOff.enabled && animOff.visibleCanvases === 0
    && animOff.cometDisplay === 'none' && animOff.liDisplay === 'none' && animOff.chevronAnim === 'none'
    && animOffShow.pressed === 'false' && animOffShow.offClass && !animOffShow.enabled && animOffShow.visibleCanvases === 0
    && animRestored.pressed === 'true' && !animRestored.offClass && animRestored.enabled && animRestored.visibleCanvases > 0 && animRestored.chevronAnim !== 'none',
    JSON.stringify({ animBefore, animOff, animOffShow, animRestored }));

  if (page.consoleErrors.length) record('TC-STAGE-CONSOLE', false, JSON.stringify(page.consoleErrors));
  await page.context().close();

  // TC-STAGE-017 動きを減らす設定では光を出さない
  const calm = await openStagePage(browser, { reducedMotion: 'reduce', mode: 'visual' });
  await setDocument(calm, showcaseMd);
  await calm.waitForFunction(() => typeof LucivoStage !== 'undefined');
  await waitFrames(calm, 3);
  const reduced = await calm.evaluate(() => {
    const steps = document.querySelector('#visual-stage-container .vs-steps');
    return {
      canvases: document.querySelectorAll('.signal-light-canvas').length,
      comet: getComputedStyle(steps, '::after').display,
      chevron: getComputedStyle(steps.querySelector('.vs-step-chevron')).animationName
    };
  });
  record('TC-STAGE-017', reduced.canvases === 0 && reduced.comet === 'none' && reduced.chevron === 'none', JSON.stringify(reduced));
  await calm.context().close();
}

async function testSignalLightDpr(browser) {
  // TC-STAGE-022 高 DPI での devicePixelRatio 上限 2 と 1 枚 800 万画素制限（DD-STAGE-032）
  const hiDpiCtx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 3 });
  const hiDpiPage = await hiDpiCtx.newPage();
  await hiDpiPage.goto(`${APP_URL}?layout=scroll`);
  await hiDpiPage.waitForFunction(() => typeof renderApp === 'function');
  await selectVisualStyle(hiDpiPage, 'shapes');
  await setDocument(hiDpiPage, '## Flow\n\n```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n');
  await hiDpiPage.waitForFunction(() => typeof LucivoStage !== 'undefined' && LucivoStage.lightPlans().length >= 1 && LucivoStage.lightPlans()[0].plan && LucivoStage.lightPlans()[0].back.width > 0);
  const dprNormal = await hiDpiPage.evaluate(() => {
    const flow = LucivoStage.lightPlans()[0];
    const rect = flow.svg.getBoundingClientRect();
    const w = Math.ceil(rect.width);
    const h = Math.ceil(rect.height);
    return {
      rawDpr: window.devicePixelRatio,
      w,
      h,
      backW: flow.back.width,
      backH: flow.back.height,
      frontW: flow.front.width,
      frontH: flow.front.height,
      expectedW: Math.round(w * 2),
      expectedH: Math.round(h * 2)
    };
  });
  const dprOversized = await hiDpiPage.evaluate(async () => {
    const flow = LucivoStage.lightPlans()[0];
    flow.svg.style.setProperty('flex-shrink', '0', 'important');
    flow.svg.style.setProperty('max-width', 'none', 'important');
    flow.svg.style.setProperty('max-height', 'none', 'important');
    flow.svg.style.setProperty('width', '3200px', 'important');
    flow.svg.style.setProperty('height', '2800px', 'important');
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50))));
    const rect = flow.svg.getBoundingClientRect();
    const w = Math.ceil(rect.width);
    const h = Math.ceil(rect.height);
    const limit = Math.sqrt(8000000 / Math.max(1, w * h));
    return {
      w,
      h,
      limit,
      backW: flow.back.width,
      backH: flow.back.height,
      frontW: flow.front.width,
      frontH: flow.front.height,
      expectedW: Math.round(w * limit),
      expectedH: Math.round(h * limit),
      pixels: flow.back.width * flow.back.height
    };
  });
  await hiDpiCtx.close();
  record(
    'TC-STAGE-022',
    dprNormal.rawDpr === 3
      && dprNormal.backW === dprNormal.expectedW
      && dprNormal.backH === dprNormal.expectedH
      && dprNormal.frontW === dprNormal.expectedW
      && dprNormal.frontH === dprNormal.expectedH
      && dprOversized.w === 3200
      && dprOversized.h === 2800
      && dprOversized.limit < 1
      && Math.abs(dprOversized.backW - dprOversized.expectedW) <= 1
      && Math.abs(dprOversized.backH - dprOversized.expectedH) <= 1
      && dprOversized.frontW === dprOversized.backW
      && dprOversized.frontH === dprOversized.backH
      && dprOversized.pixels <= 8010000,
    JSON.stringify({ dprNormal, dprOversized })
  );
}


module.exports = {
  testSignalLight,
  testSignalLightDpr,
  inspectLightHead
};
