// ミュージアム・ウォーク（TC-PRESENTMODE-101〜120、FR-PRESENTMODE-001）のテスト。tests/e2e.cjs が tests/e2e/modes/ のファイルを自動で集める（ARC-PRESENTMODE-008）。
// 共通の品質（始められる・エラーがない・スマホの幅ではみ出さない・Esc で戻る）は present-modes.cjs の関門で確かめる。ここでは体験の核心だけを確かめる。
// 確かめた場面のスクリーンショット（ゲラ）を SHOT_DIR に mw-*.png で残す（dtp の校正で使う）。
const { record, CAPTURE_SHOTS, captureShot, startWebServer, openWebPage, openWebPageWithSample, openStagePage, setDocument, waitRendered, waitFrames, isWebKit } = require('../helpers.cjs');

const MODE = 'museum-walk';

async function start(page, { settle: waitSettle = true } = {}) {
  await page.click('#btn-present-menu');
  await page.click(`#menu-present-${MODE}`);
  await page.waitForFunction(id => window.LucivoModes.get(id) && window.LucivoModes.get(id).info().active, MODE, { timeout: 30000 });
  if (waitSettle) await waitMuseumSettled(page);
}

const info = page => page.evaluate(id => window.LucivoModes.get(id).info(), MODE);
const walkTo = (page, z) => page.evaluate(([id, zz]) => window.LucivoModes.get(id).walkTo(zz), [MODE, z]);
const shot = (page, name) => captureShot(page, `mw-${name}.png`);

// ミュージアム・ウォークのカメラ（zoom, z, fov, x）は requestAnimationFrame で補間されるため、
// info() の値が収束するまで待つ（#341）
async function waitMuseumSettled(page, timeout = 15000) {
  await page.waitForFunction(id => {
    const m = window.LucivoModes.get(id);
    if (!m || !m.info) return false;
    const st = m.info();
    return Math.abs((st.zoom ?? 0) - (st.zoomTarget ?? 0)) < 0.005;
  }, MODE, { timeout }).catch(() => {});

  await page.evaluate(async id => {
    let stable = 0;
    let prev = '';
    let guard = 0;
    while (stable < 3 && guard < 90) {
      guard++;
      await new Promise(r => requestAnimationFrame(r));
      const st = window.LucivoModes.get(id).info();
      const sig = `${Math.round(st.z || 0)}:${Math.round(st.x || 0)}:${Math.round(st.fov || 0)}:${Math.round((st.zoom || 0) * 100)}`;
      if (sig === prev) stable++;
      else { stable = 0; prev = sig; }
    }
  }, MODE);
}

// 歩きは速度と摩擦で動き、1 コマの進みに上限（0.05 秒分）がある。毎秒のコマ数が少ない環境では、動きが実時間より遅れる。
// そのため、実時間の待ち（waitForTimeout）で位置を読むと、滑りの途中の値になる。位置が止まるまで待ってから読む（TC-PRESENTMODE-102）
async function settle(page, maxMs = 15000) {
  let last = (await info(page)).z;
  let still = 0;
  for (let t = 0; t < maxMs && still < 4; t += 250) {
    await page.waitForTimeout(250);
    const z = (await info(page)).z;
    still = Math.abs(z - last) < 0.2 ? still + 1 : 0;
    last = z;
  }
  return last;
}

// key を押し続け、条件を満たすか上限の時間になったら離す
async function holdUntil(page, key, done, maxMs = 15000) {
  await page.keyboard.down(key);
  for (let t = 0; t < maxMs; t += 100) {
    await page.waitForTimeout(100);
    if (done((await info(page)).z)) break;
  }
  await page.keyboard.up(key);
}

// 止まって左の壁を向いたとき、パーツの真ん中が正面に来る位置（横の距離 lateral のとき）
const readingZ = (part, lateral) => part.z - part.w / 2 + lateral;

async function testMuseumWalk(browser) {
  const server = await startWebServer();
  try {
    const page = await openWebPageWithSample(browser, server);
    const scriptBefore = await page.evaluate(() => Array.from(document.scripts).some(s => /museum-walk\.js/.test(s.src)));

    // TC-PRESENTMODE-101: Markdown の構成から、表紙の門・章の門・広間・小部屋・壁のパーツを作る。Visualモードの DOM は書き換えない
    await start(page);
    const built = await page.evaluate(id => {
      const i = window.LucivoModes.get(id).info();
      const vs = document.getElementById('visual-stage-container');
      // 版面の比率で分けた続きのページ（題の複製を持つ）は、章に数えない（ARC-VISUAL-012）
      const slabs = vs.querySelectorAll('.exhibition-wrap > .exhibition-slab:not(.is-continuation) h2').length;
      const figures = Array.from(vs.querySelectorAll('[data-stage-index]')).filter(vp => vp.querySelector('svg')).length;
      const quotes = Array.from(vs.querySelectorAll('blockquote, .md-alert')).filter(q => !q.parentElement.closest('blockquote, .md-alert')).length;
      const imgs = Array.from(document.querySelectorAll('#museum-walk .mw-fig-layer img'));
      const root = document.getElementById('museum-walk');
      const ids = Array.from(root.querySelectorAll('[id]')).map(n => n.id);
      return {
        cover: i.gates[0] && i.gates[0].cover ? i.gates[0].title : null,
        heroTitle: (vs.querySelector('.vs-cover-title') || { textContent: '' }).textContent.trim(),
        chapterGates: i.gates.filter(g => !g.cover).length,
        slabs,
        halls: i.sections.filter(s => s.name === 'hall').length,
        stands: i.stands,
        figures,
        alcoves: i.sections.filter(s => s.name === 'alcove').length,
        quotes,
        kinds: Array.from(new Set(i.parts.map(p => p.kind))).sort(),
        signs: i.parts.filter(p => p.kind === 'number').length,
        imagesLoaded: imgs.length > 0 && imgs.every(img => img.complete && img.naturalWidth > 0),
        images: imgs.length,
        idsInside: ids,
        // 区間が途切れなく並ぶ
        contiguous: i.sections.every((s, k) => k === 0 || s.from === i.sections[k - 1].to),
        lights: document.documentElement.classList.contains('is-museum-walk')
      };
    }, MODE);
    await walkTo(page, (await info(page)).start);
    await shot(page, 'cover');
    record('TC-PRESENTMODE-101', !scriptBefore && built.cover === built.heroTitle && built.chapterGates === built.slabs && built.halls === built.figures
      && built.stands === built.figures && built.alcoves === built.quotes && ['body', 'bullet', 'h3', 'number'].every(k => built.kinds.includes(k))
      && built.signs === built.slabs && built.imagesLoaded && built.idsInside.length === 0 && built.contiguous && built.lights && page.consoleErrors.length === 0,
    JSON.stringify({ scriptBefore, ...built, errors: page.consoleErrors }));

    // TC-PRESENTMODE-108: 長い題名の表紙で、題名が語の途中で折り返さない（#156）
    const title = await page.evaluate(() => {
      const el = document.querySelector('#museum-walk .mw-gate.is-cover .mw-title');
      const cs = getComputedStyle(el);
      // 題名は 3D 変換の中にあり、文字の位置が傾く。変換の外に同じ書体・幅の複製を置いて、行の切れ目を測る
      const copy = document.createElement('div');
      copy.textContent = el.textContent;
      copy.style.cssText = `position:fixed;left:0;top:0;visibility:hidden;width:${el.offsetWidth}px;font:${cs.font};letter-spacing:${cs.letterSpacing};overflow-wrap:${cs.overflowWrap};line-break:${cs.lineBreak};word-break:${cs.wordBreak};text-wrap:${cs.textWrap}`;
      document.body.appendChild(copy);
      const node = copy.firstChild;
      const text = node.textContent;
      const range = document.createRange();
      const tops = [];
      for (let k = 0; k < text.length; k++) {
        range.setStart(node, k);
        range.setEnd(node, k + 1);
        const r = range.getClientRects()[0];
        tops.push(r ? Math.round(r.top) : null);
      }
      // 行の切れ目（隣り合う文字の top が違う位置）が、語の中にないこと
      const words = ['ボリューム', '雛形', '総合', 'サンプル', '図表', 'サイズ', 'Lucivo'];
      const broken = [];
      words.forEach(w => {
        let from = text.indexOf(w);
        while (from >= 0) {
          for (let k = from + 1; k < from + w.length; k++) if (tops[k] !== null && tops[k - 1] !== null && tops[k] !== tops[k - 1]) broken.push(`${w}@${k}`);
          from = text.indexOf(w, from + 1);
        }
      });
      copy.remove();
      return { text, lines: new Set(tops.filter(t => t !== null)).size, wordBreak: cs.wordBreak, textWrap: cs.textWrap, broken };
    });
    const titlePhraseOk = isWebKit
      ? title.wordBreak === 'normal'
      : (title.wordBreak === 'auto-phrase' && title.broken.length === 0);
    record('TC-PRESENTMODE-108', title.text.length > 20 && title.lines >= 2 && title.textWrap === 'balance' && titlePhraseOk, JSON.stringify(title));

    // TC-PRESENTMODE-102: 歩く（押し続ける・1 回押し・ホイール・後ろへ）。門を通り抜けると、今いる章の表示が変わる。止まると左の壁を向き、G で正面に戻る
    const i0 = await info(page);
    const g1 = i0.gates[1];
    // 門のすぐ手前から、門を通り抜けるまで押し続け、滑りが止まってから位置を読む（待ちは実時間でなく、位置が止まるまで）
    await walkTo(page, g1.z + 120);
    const zoneBefore = await page.textContent('#museum-walk .mw-zone');
    await holdUntil(page, 'ArrowUp', z => z < g1.z - 60);
    await settle(page);
    const afterHold = await info(page);
    const zoneAfter = await page.textContent('#museum-walk .mw-zone');
    const zTap0 = afterHold.z;
    await page.keyboard.press('ArrowRight');
    const zTap1 = await settle(page);
    await page.mouse.move(700, 450);
    await page.mouse.wheel(0, -400);
    const zWheel = await settle(page);
    await page.mouse.wheel(0, 200);
    const zWheelBack = await settle(page);
    await holdUntil(page, 'ArrowDown', z => z > zWheelBack + 100);
    const zBack = await settle(page);
    const body = i0.parts.find(p => p.kind === 'body' && p.z < g1.z);
    await walkTo(page, readingZ(body, 512));
    const stopped = await info(page);
    await shot(page, 'wall');
    await page.keyboard.press('g');
    await walkTo(page, readingZ(body, 512));
    const noGaze = await info(page);
    await page.keyboard.press('g');
    record('TC-PRESENTMODE-102', afterHold.z < g1.z && zoneAfter !== zoneBefore && /01/.test(zoneAfter) && zTap1 < zTap0 - 50 && zWheel < zTap1 - 200 && zWheelBack > zWheel && zBack > zWheelBack
      && stopped.yaw > 40 && !noGaze.gaze && Math.abs(noGaze.yaw) < 5,
    JSON.stringify({ g1: g1.z, afterHold: afterHold.z, zoneBefore, zoneAfter, zTap0, zTap1, zWheel, zWheelBack, zBack, stoppedYaw: stopped.yaw, noGazeYaw: noGaze.yaw }));

    // TC-PRESENTMODE-103: 広間の立体図と小部屋の銘板（ゲラ）。T で外観を切り替え（図板と図の色も追従）、R で入口へ戻る（#129）
    const hall = i0.sections.find(s => s.name === 'hall');
    await walkTo(page, hall.from - 200);
    await shot(page, 'hall');
    const asides = i0.parts.filter(p => p.kind === 'aside');
    const aside = asides[0];
    await walkTo(page, readingZ(aside, 229));
    await shot(page, 'alcove');
    const asideChecks = [];
    for (let k = 0; k < asides.length; k++) {
      const a = asides[k];
      await walkTo(page, readingZ(a, 229));
      const fit = await page.evaluate(idx => {
        const target = document.querySelectorAll('#museum-walk .mw-aside')[idx];
        const r = target.getBoundingClientRect();
        return { idx, left: r.left, right: r.right, top: r.top, bottom: r.bottom, len: (target.textContent || '').trim().length };
      }, k);
      asideChecks.push(fit);
    }
    const longestIdx = asideChecks.reduce((best, cur, idx, arr) => (cur.len > arr[best].len ? idx : best), 0);
    await walkTo(page, readingZ(asides[longestIdx], 229));
    await shot(page, 'alcove-long');
    const allAsidesFit = asideChecks.every(r => r.left >= 0 && r.right <= 1440 && r.top >= 0 && r.bottom <= 900);
    const zoneStyle = await page.evaluate(() => {
      const z = document.querySelector('#museum-walk .mw-zone');
      const cs = getComputedStyle(z);
      return { bg: cs.backgroundColor, radius: cs.borderRadius };
    });
    const standBefore = await page.evaluate(() => ({
      frameLight: document.querySelector('#museum-walk .mw-fig-frame')?.classList.contains('is-light') ?? null,
      imgSrc: document.querySelector('#museum-walk .mw-fig-layer img')?.getAttribute('src') || ''
    }));
    const first = (await info(page)).appearance;
    await page.keyboard.press('t');
    await page.waitForFunction(({ wantLight, prevSrc }) => {
      const frame = document.querySelector('#museum-walk .mw-fig-frame');
      const img = document.querySelector('#museum-walk .mw-fig-layer img');
      return !!frame && frame.classList.contains('is-light') === wantLight && !!img && img.getAttribute('src') !== prevSrc && img.complete && img.naturalWidth > 0;
    }, { wantLight: first !== 'light', prevSrc: standBefore.imgSrc }, { timeout: 30000 });
    await walkTo(page, hall.from - 200);
    const standAfter = await page.evaluate(() => ({
      frameLight: document.querySelector('#museum-walk .mw-fig-frame')?.classList.contains('is-light') ?? null,
      imgSrc: document.querySelector('#museum-walk .mw-fig-layer img')?.getAttribute('src') || ''
    }));
    await shot(page, first === 'light' ? 'hall-dark' : 'hall-light');
    await walkTo(page, readingZ(body, 512));
    const toggled = await page.evaluate(id => ({ appearance: window.LucivoModes.get(id).info().appearance, cls: document.getElementById('museum-walk').classList.contains('is-light') }), MODE);
    await shot(page, toggled.appearance === 'light' ? 'wall-light' : 'wall-dark');
    // 現在のプレビュー外観（light）に合わせて開始し、T で dark に切替、終了時に本体外観（light）を維持し、
    // 本体を dark にして再起動すると dark で始まることを確かめる
    await page.keyboard.press('Escape');
    await page.waitForFunction(id => !window.LucivoModes.get(id).info().active, MODE, { timeout: 5000 });
    const hostAfterExit = await page.evaluate(() => state.appearance);
    await page.click('#btn-theme-toggle');
    await waitRendered(page);
    await start(page);
    const reopenedAppearance = (await info(page)).appearance;
    await page.keyboard.press('r');
    await page.waitForTimeout(200);
    const atEntrance = await info(page);
    await page.keyboard.press('Escape');
    await page.waitForFunction(id => !window.LucivoModes.get(id).info().active, MODE, { timeout: 5000 });
    await page.click('#btn-theme-toggle');
    await waitRendered(page);
    await start(page);
    record('TC-PRESENTMODE-103', first === 'light' && toggled.appearance === 'dark' && toggled.cls === false
      && hostAfterExit === 'light' && reopenedAppearance === 'dark'
      && standBefore.frameLight === true && standAfter.frameLight === false
      && standAfter.imgSrc !== standBefore.imgSrc && allAsidesFit && zoneStyle.bg !== 'rgba(0, 0, 0, 0)' && zoneStyle.radius !== '0px'
      && atEntrance.z === atEntrance.start,
    JSON.stringify({ first, toggled, hostAfterExit, reopenedAppearance, standBefore, standAfter, asideChecks, allAsidesFit, zoneStyle, z: atEntrance.z, start: atEntrance.start }));

    // TC-PRESENTMODE-104: Esc で終えると、重ねと付けたクラスが消える（元の表示に戻ることは TC-PRESENTMODE-004 で確かめる）
    await page.keyboard.press('Escape');
    await page.waitForFunction(id => !window.LucivoModes.get(id).info().active, MODE, { timeout: 5000 }).catch(() => {});
    const ended = await page.evaluate(id => ({
      active: window.LucivoModes.get(id).info().active,
      overlay: !!document.getElementById('museum-walk'),
      cls: document.documentElement.classList.contains('is-museum-walk')
    }), MODE);

    // 文書が空のときは、始めずに知らせる
    await setDocument(page, '');
    await page.click('#btn-present-menu');
    await page.click(`#menu-present-${MODE}`);
    await page.waitForFunction(() => /ミュージアム・ウォークで見せる文書がありません/.test(document.getElementById('toast-message').textContent), null, { timeout: 5000 }).catch(() => {});
    const empty = await page.evaluate(id => ({
      active: window.LucivoModes.get(id).info().active,
      overlay: !!document.getElementById('museum-walk'),
      toast: document.getElementById('toast-message').textContent
    }), MODE);
    record('TC-PRESENTMODE-104', !ended.active && !ended.overlay && !ended.cls && !empty.active && !empty.overlay && /見せる文書がありません/.test(empty.toast) && page.consoleErrors.length === 0,
      JSON.stringify({ ended, empty, errors: page.consoleErrors }));
    await page.context().close();

    // TC-PRESENTMODE-105: スマホの縦長の画面では、止まったときの向きと立つ位置を壁寄りに補正する。右上の ✕ で終えられる
    const phone = await openWebPageWithSample(browser, server);
    await phone.setViewportSize({ width: 390, height: 844 });
    await waitFrames(phone, 3);
    await start(phone);
    const pi = await info(phone);
    const pBody = pi.parts.find(p => p.kind === 'body' && p.z < pi.gates[1].z);
    await walkTo(phone, readingZ(pBody, 590));
    const portrait = await info(phone);
    await shot(phone, 'portrait-wall');
    const pHall = pi.sections.find(s => s.name === 'hall');
    await walkTo(phone, pHall.from - 200);
    await shot(phone, 'portrait-hall');
    const exitBox = await phone.locator('#museum-walk .mw-exit').boundingBox();
    await phone.click('#museum-walk .mw-exit');
    await phone.waitForFunction(id => !window.LucivoModes.get(id).info().active, MODE, { timeout: 5000 }).catch(() => {});
    const phoneEnded = await phone.evaluate(id => !window.LucivoModes.get(id).info().active && !document.getElementById('museum-walk'), MODE);
    record('TC-PRESENTMODE-105', portrait.yaw >= 48 && portrait.x >= 200 && !!exitBox && exitBox.width >= 40 && exitBox.x + exitBox.width <= 390 && phoneEnded && phone.consoleErrors.length === 0,
      JSON.stringify({ yaw: portrait.yaw, x: portrait.x, exitBox, phoneEnded, errors: phone.consoleErrors }));
    await phone.context().close();

    // TC-PRESENTMODE-106: 動きを減らす設定では、門を通り抜ける瞬間の光と、パーツが壁から滑り出す動きを出さない
    const reduced = await openWebPageWithSample(browser, server, { reducedMotion: 'reduce' });
    await start(reduced);
    const ri = await info(reduced);
    const rPart = ri.parts.find(p => p.kind === 'body' && p.z < ri.gates[1].z);
    // 現れる途中（パーツの手前 2000px）と、門の真上
    await walkTo(reduced, rPart.z + 2000);
    const sliding = await reduced.evaluate(() => Array.from(document.querySelectorAll('#museum-walk .mw-body')).filter(n => n.style.display !== 'none').map(n => n.style.transform));
    await walkTo(reduced, ri.gates[1].z + 10);
    const flash = await reduced.evaluate(() => getComputedStyle(document.querySelector('#museum-walk .mw-flash')).opacity);
    record('TC-PRESENTMODE-106', ri.reducedMotion && sliding.length > 0 && sliding.every(t => /translate3d\(0px, 0px, 0px\)/.test(t)) && Number(flash) === 0 && reduced.consoleErrors.length === 0,
      JSON.stringify({ reducedMotion: ri.reducedMotion, sliding: sliding.slice(0, 2), flash, errors: reduced.consoleErrors }));
    await reduced.context().close();

    // TC-PRESENTMODE-107: スマホ（pointer: coarse）の縦長・横長およびデスクトップでもメニュー項目が有効であること（#397）
    const checkRestricted = async viewport => {
      const ctx = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
      const p = await ctx.newPage();
      await p.goto(server.url, { waitUntil: 'load' });
      await waitRendered(p);
      await p.click('#btn-present-menu');
      const state = await p.evaluate(id => {
        const btn = document.getElementById(`menu-present-${id}`);
        return {
          disabled: !!btn && btn.disabled,
          ariaDisabled: btn ? btn.getAttribute('aria-disabled') : null,
          text: btn ? btn.textContent.trim() : '',
          coarse: window.matchMedia('(pointer: coarse)').matches
        };
      }, MODE);
      await ctx.close();
      return state;
    };
    const mobilePort = await checkRestricted({ width: 390, height: 844 });
    const mobileLand = await checkRestricted({ width: 891, height: 411 });
    const desktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const desktop = await desktopCtx.newPage();
    await desktop.goto(server.url, { waitUntil: 'load' });
    await waitRendered(desktop);
    await desktop.click('#btn-present-menu');
    const desktopState = await desktop.evaluate(id => {
      const btn = document.getElementById(`menu-present-${id}`);
      return { disabled: !!btn && btn.disabled, text: btn ? btn.textContent.trim() : '' };
    }, MODE);
    await desktopCtx.close();
    const mw7Ok = mobilePort.coarse && !mobilePort.disabled && mobilePort.ariaDisabled === null && !/スマホ非対応/.test(mobilePort.text)
      && mobileLand.coarse && !mobileLand.disabled && mobileLand.ariaDisabled === null && !/スマホ非対応/.test(mobileLand.text)
      && !desktopState.disabled && !/スマホ非対応/.test(desktopState.text);
    record('TC-PRESENTMODE-107', mw7Ok, JSON.stringify({ mobilePort, mobileLand, desktopState }));

    // TC-PRESENTMODE-109: 展示への近寄り・離れる・戻り・歩き出し自動リセット・調整パネル・動きを減らす設定（#275）
    const zoomPage = await openWebPageWithSample(browser, server);
    await zoomPage.evaluate(() => window.history.replaceState(null, '', `${window.location.pathname}?museum-tune=1`));
    await start(zoomPage);
    const zi = await info(zoomPage);
    const zBody = zi.parts.find(p => p.kind === 'body' && p.z < zi.gates[1].z);
    const zHall = zi.sections.find(s => s.name === 'hall');

    await walkTo(zoomPage, readingZ(zBody, 512));
    const beforeZoom = await info(zoomPage);
    await zoomPage.keyboard.press('+');
    await zoomPage.keyboard.press('Control++');
    await zoomPage.keyboard.press('+');
    await zoomPage.keyboard.press('+');
    await zoomPage.keyboard.press('+');
    await walkTo(zoomPage, readingZ(zBody, 512));
    await waitMuseumSettled(zoomPage);
    const afterZoomIn = await info(zoomPage);
    await shot(zoomPage, 'wall-zoom');

    // Ctrl+ホイール下回しで離れる、上回しで近寄る
    await zoomPage.evaluate(() => {
      const root = document.getElementById('museum-walk');
      root.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, ctrlKey: true, bubbles: true, cancelable: true }));
      root.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, ctrlKey: true, bubbles: true, cancelable: true }));
    });
    await waitMuseumSettled(zoomPage);
    const afterWheelOut = await info(zoomPage);
    await zoomPage.evaluate(() => {
      const root = document.getElementById('museum-walk');
      root.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true }));
    });
    await waitMuseumSettled(zoomPage);
    const afterWheelIn = await info(zoomPage);

    // 0 キーで既定距離に戻る
    await zoomPage.keyboard.press('Control+0');
    await waitMuseumSettled(zoomPage);
    const afterResetKey = await info(zoomPage);

    // 再び近寄ってから、歩き出し（ArrowUp）で自動で 0 に戻る
    await zoomPage.keyboard.press('+');
    await zoomPage.keyboard.press('+');
    await waitMuseumSettled(zoomPage);
    const beforeWalkReset = await info(zoomPage);
    await zoomPage.keyboard.press('ArrowUp');
    await waitMuseumSettled(zoomPage);
    const afterWalkReset = await info(zoomPage);

    // 広間で近寄っても中央を保ったまま視野が寄る（立体図の脇を通り抜けない）
    await walkTo(zoomPage, zHall.from - 200);
    await zoomPage.keyboard.press('+');
    await zoomPage.keyboard.press('+');
    await zoomPage.keyboard.press('+');
    await walkTo(zoomPage, zHall.from - 200);
    await waitMuseumSettled(zoomPage);
    const hallZoom = await info(zoomPage);
    await shot(zoomPage, 'hall-zoom');

    // 調整パネル（C）に「近寄り」「歩き」「構え」の独立項目がある（#275, #293, #294, #295）
    await zoomPage.keyboard.press('c');
    const panelInfo = await zoomPage.evaluate(() => {
      const p = document.querySelector('#museum-walk .mw-panel');
      const headings = Array.from(p ? p.querySelectorAll('h4') : []).map(h => h.textContent.trim());
      const box = p ? p.querySelector('textarea')?.value || '' : '';
      let parsed = null;
      try { parsed = JSON.parse(box); } catch (_) { /* ignore */ }
      return {
        visible: !!p && !p.hidden,
        headings,
        hasZoomKeys: box.includes('"zoomShiftX"') && box.includes('"zoomBob"'),
        hasIndependentValues: !!parsed
          && parsed.wheelSpeed === 4.8
          && parsed.zoomWheelStep === 0.225
          && parsed.bob === 6
          && parsed.bobStep === 95
          && parsed.zoomBob === 18
          && parsed.zoomBobSpeed === 4.5
      };
    });
    // 歩き中に上下揺れ（walkBob）が発生することを確認（#294, #341）
    await zoomPage.keyboard.press('c');
    await zoomPage.waitForFunction(() => {
      const p = document.querySelector('#museum-walk .mw-panel');
      return !p || p.hidden;
    }, null, { timeout: 3000 }).catch(() => {});
    await zoomPage.keyboard.down('ArrowUp');
    // 揺れは正弦波のように動くため、条件を満たした時点の値をそのまま採る（あとで読み直すと、ゼロ付近の値になることがある）
    const bobHandle = await zoomPage.waitForFunction(id => {
      const st = window.LucivoModes.get(id).info();
      return Math.abs((st.zoom ?? 0) - (st.zoomTarget ?? 0)) < 0.005 && Math.abs(st.bob) > 0.2 ? st.bob : false;
    }, MODE, { timeout: 8000 }).catch(() => null);
    const walkBobSample = bobHandle ? await bobHandle.jsonValue() : (await info(zoomPage)).bob;
    await zoomPage.keyboard.up('ArrowUp');
    const zoomErrors = zoomPage.consoleErrors.slice();
    await zoomPage.context().close();

    // reducedMotion 時はズーム・歩行とも上下揺れ 0 かつ即座に切り替わる
    const rmZoom = await openWebPageWithSample(browser, server, { reducedMotion: 'reduce' });
    await start(rmZoom);
    const rmI = await info(rmZoom);
    const rmBody = rmI.parts.find(p => p.kind === 'body' && p.z < rmI.gates[1].z);
    await walkTo(rmZoom, readingZ(rmBody, 512));
    await rmZoom.keyboard.press('+');
    await rmZoom.waitForFunction(id => {
      const st = window.LucivoModes.get(id).info();
      return st.zoom === st.zoomTarget && st.zoom > 0;
    }, MODE, { timeout: 5000 }).catch(() => {});
    const rmAfter = await info(rmZoom);
    await rmZoom.keyboard.down('ArrowUp');
    await rmZoom.waitForTimeout(150);
    const rmWalkBob = (await info(rmZoom)).bob;
    await rmZoom.keyboard.up('ArrowUp');
    await rmZoom.context().close();

    const mw9Ok = afterZoomIn.zoomTarget === 1 && afterZoomIn.zoom > 0.9
      && afterZoomIn.x < beforeZoom.x - 50 && afterZoomIn.x >= -390
      && afterZoomIn.fov > beforeZoom.fov + 100
      && afterWheelOut.zoomTarget < afterZoomIn.zoomTarget
      && afterWheelIn.zoomTarget > afterWheelOut.zoomTarget
      && afterResetKey.zoomTarget === 0
      && beforeWalkReset.zoomTarget > 0 && afterWalkReset.zoomTarget === 0
      && Math.abs(hallZoom.x) < 20 && hallZoom.fov > 900
      && panelInfo.visible && panelInfo.headings.includes('近寄り') && panelInfo.hasZoomKeys && panelInfo.hasIndependentValues
      && Math.abs(walkBobSample) > 0.2
      && zoomErrors.length === 0
      && rmAfter.zoom === rmAfter.zoomTarget && rmAfter.zoom > 0 && rmAfter.bob === 0 && rmWalkBob === 0;
    record('TC-PRESENTMODE-109', mw9Ok, JSON.stringify({
      beforeZoom: { x: beforeZoom.x, fov: beforeZoom.fov },
      afterZoomIn: { x: afterZoomIn.x, fov: afterZoomIn.fov, zoom: afterZoomIn.zoom, zoomTarget: afterZoomIn.zoomTarget },
      afterWheelOut: afterWheelOut.zoomTarget,
      afterWheelIn: afterWheelIn.zoomTarget,
      afterResetKey: afterResetKey.zoomTarget,
      beforeWalkReset: beforeWalkReset.zoomTarget,
      afterWalkReset: afterWalkReset.zoomTarget,
      hallZoom: { x: hallZoom.x, fov: hallZoom.fov },
      panelInfo,
      walkBobSample,
      zoomErrors,
      rmAfter: { zoom: rmAfter.zoom, zoomTarget: rmAfter.zoomTarget, bob: rmAfter.bob, rmWalkBob }
    }));

    // TC-PRESENTMODE-110: 空間の起伏・段差スロープとカメラ高さ追従（#306）
    const elevPage = await openWebPageWithSample(browser, server);
    await start(elevPage);
    const ei = await info(elevPage);
    const elevs = ei.sections.map(s => s.elev);
    const maxElev = Math.max(...elevs);
    const maxIdx = elevs.indexOf(maxElev);
    const lastElev = elevs[elevs.length - 1];
    const rampCount = await elevPage.locator('#museum-walk .mw-ramp').count();
    const riserCount = await elevPage.locator('#museum-walk .mw-riser').count();
    // 最初の段差境目（下り）のスロープ途中と、最も深い区間へ移動してカメラ y の追従を確認
    const firstStepIdx = ei.sections.findIndex((s, idx) => idx < ei.sections.length - 1 && s.elev !== ei.sections[idx + 1].elev);
    const s0 = ei.sections[firstStepIdx];
    const s1 = ei.sections[firstStepIdx + 1];
    const midRampZ = s1.elev > s0.elev ? s0.to - 100 : s0.to + 100;
    await walkTo(elevPage, midRampZ);
    const atRamp = await info(elevPage);
    const deepestSec = ei.sections[maxIdx];
    await walkTo(elevPage, (deepestSec.from + deepestSec.to) / 2);
    const atDeepest = await info(elevPage);
    await shot(elevPage, 'elevation-deep');
    // R キーで入口へ戻すと y === 0 に戻る
    await elevPage.keyboard.press('r');
    const backStart = await info(elevPage);
    const mw10Ok = elevs[0] === 0
      && maxElev > 100 && maxElev <= 360
      && maxIdx > 0 && maxIdx < elevs.length - 1
      && lastElev < maxElev
      && rampCount > 0 && riserCount === rampCount
      && atRamp.y > Math.min(s0.elev, s1.elev) && atRamp.y < Math.max(s0.elev, s1.elev)
      && Math.abs(atDeepest.y - deepestSec.elev) < 1
      && backStart.y === 0
      && elevPage.consoleErrors.length === 0;
    record('TC-PRESENTMODE-110', mw10Ok, JSON.stringify({
      elevsCount: elevs.length,
      startElev: elevs[0],
      maxElev,
      maxIdx,
      lastElev,
      rampCount,
      riserCount,
      atRampY: atRamp.y,
      atDeepestY: atDeepest.y,
      deepestElev: deepestSec.elev,
      backStartY: backStart.y,
      errors: elevPage.consoleErrors
    }));
    await elevPage.context().close();
  } finally {
    await server.close();
  }
}

// 機能追加分（TC-PRESENTMODE-111〜114, 118, 119）は独立コンテキストで完結するため別スイートへ分離し、testMuseumWalk の CI タイムアウトを防ぐ（#513）
async function testMuseumWalkFeatures(browser) {
  const server = await startWebServer();
  try {
    // TC-PRESENTMODE-111: 長い概要文の表紙の門と、広間の額縁の札（#386, #388）
    const longDeckDoc = [
      '---',
      'title: 長い概要文の確認',
      'description: Lucivo のカラートーンを、ポスター・窓・風景・色面・図に仕立てて歩いて巡る展示サンプル。色の一覧ではなく、色が誌面や空間でどう働き、人の心をどう動かすかを問いかける。',
      '---',
      '',
      '# 長い概要文の確認',
      '',
      '導入の文。',
      '',
      '## 章',
      '',
      '### 見出し',
      '',
      '```mermaid',
      'flowchart TB',
      '  A[はじめ] --> B[つぎ]',
      '```'
    ].join('\n');
    const deckPage = await openWebPage(browser, server);
    await setDocument(deckPage, longDeckDoc);
    await start(deckPage);
    const deck = await deckPage.evaluate(() => {
      const sub = document.querySelector('#museum-walk .mw-gate.is-cover .mw-sub');
      const label = sub && sub.closest('.mw-label');
      if (!sub || !label) return null;
      const innerW = label.clientWidth - 140;
      return {
        subW: sub.offsetWidth, innerW,
        overflowX: sub.scrollWidth > sub.clientWidth + 1,
        lines: Math.round(sub.clientHeight / parseFloat(getComputedStyle(sub).lineHeight)),
        clamp: getComputedStyle(sub).webkitLineClamp
      };
    });
    const di = await info(deckPage);
    const hallSec = di.sections.find(s => s.name === 'hall');
    await walkTo(deckPage, hallSec.from - 200);
    await shot(deckPage, 'long-deck-hall');
    // 札（::before）の下端と、図の画像（ノードの層は 2 倍の大きさで組み、scale(0.5) で置く）の上端は、額縁の中の位置で比べる。
    // 札は left/top 64/44px・字の高さ 32px（2 倍の組み）で、図は padTop（STAND.padTop）の 2 倍だけ下から始まる
    const stand = await deckPage.evaluate(() => {
      const frame = document.querySelector('#museum-walk .mw-fig-frame');
      const img = document.querySelector('#museum-walk .mw-fig-layer img');
      const before = getComputedStyle(frame, '::before');
      const labelBottom = parseFloat(before.top) + parseFloat(before.fontSize);
      return frame && img ? { labelBottom, imgTop: parseFloat(img.style.top) } : null;
    });
    const mw11Ok = !!deck && deck.subW <= deck.innerW * 0.85 && !deck.overflowX && deck.lines <= 3 && String(deck.clamp) === '3'
      && !!stand && stand.imgTop - stand.labelBottom >= 40
      && deckPage.consoleErrors.length === 0;
    record('TC-PRESENTMODE-111', mw11Ok, JSON.stringify({ deck, stand, errors: deckPage.consoleErrors }));
    await deckPage.context().close();

    // TC-PRESENTMODE-112: 図（画像だけの段落）は広く置き、続く短い文章は、図の隣の列に小さく添える（#423）
    // あわせて、小見出し直後に画像＋説明文が同一段落にある場合も実寸で割り付けられ、別列に分離されること（#385）
    const longPara = '長い段落の文。'.repeat(30);
    const mixedCaption = '図の下に続く説明文です。画像の高さが正しく測られていれば、この段落は小見出しと同じ列に収まらず新しい列の先頭へ移ります。'.repeat(2);
    const figureDoc = [
      '# 図と添える文章',
      '',
      '導入の文。',
      '',
      '## 章',
      '',
      // 画像は試験のサーバーの絶対 URL で書く（ページは /ja/ にあり、Web 版の配布物には samples/ がない。ARC-DELIVERY-007、ARC-DELIVERY-009）
      `![プリズム](${server.rootUrl}samples/images/color-museum-prism.svg)`,
      '',
      '短い一文。',
      '',
      'もうひとつの短い一文。',
      '',
      longPara,
      '',
      '## 画像付き段落の割り付け',
      '',
      '### 作品の解説',
      '',
      `![作品](${server.rootUrl}samples/images/color-museum-prism.svg) ${mixedCaption}`
    ].join('\n');
    const figPage = await openWebPage(browser, server);
    await setDocument(figPage, figureDoc);
    await figPage.waitForFunction(() => {
      const imgs = Array.from(document.querySelectorAll('img')).filter(i => /color-museum-prism\.svg/.test(i.getAttribute('src') || ''));
      return imgs.length >= 2 && imgs.every(img => img.complete && img.naturalWidth > 0);
    }, null, { timeout: 15000 });
    await start(figPage);
    const fi = await info(figPage);
    const inChapter = fi.parts.filter(p => p.kind === 'body' && p.z <= fi.gates[1].z && p.z > fi.gates[2].z);
    const fig = inChapter.find(p => p.w === 1000);
    const notes = inChapter.filter(p => p.small);
    const longPart = inChapter.find(p => !p.small && p.w === 660 && p !== fig);
    const figStandsAlone = !!fig && inChapter.indexOf(fig) === inChapter.findIndex(p => p.w === 1000);
    const ch2H3 = fi.parts.find(p => p.kind === 'h3' && p.z <= fi.gates[2].z);
    const ch2Mixed = fi.parts.find(p => p.kind === 'body' && p.z <= fi.gates[2].z);
    const mixedSplitToNewCol = !!ch2H3 && !!ch2Mixed && ch2Mixed.z < ch2H3.z && ch2Mixed.y === ch2H3.y;
    await figPage.context().close();
    const plainPage = await openWebPage(browser, server);
    await setDocument(plainPage, ['# 画像なし', '', '導入の文。', '', '## 章', '', '短い一文。', '', 'もうひとつの短い一文。'].join('\n'));
    await start(plainPage);
    const plainInfo = await info(plainPage);
    const plainSmall = plainInfo.parts.filter(p => p.small).length;
    await plainPage.context().close();
    const mw12Ok = figStandsAlone && notes.length === 2 && notes.every(n => n.w === 600 && n.z < fig.z)
      && notes[0].z === notes[1].z && !!longPart && longPart.y !== undefined && mixedSplitToNewCol && plainSmall === 0;
    record('TC-PRESENTMODE-112', mw12Ok, JSON.stringify({ fig, notes, longPart, ch2H3, ch2Mixed, mixedSplitToNewCol, plainSmall }));

    // TC-PRESENTMODE-113: 描画の軽さの段階が、URL → 保存 → 端末の既定の順に決まる（#426）
    const lightDoc = ['# 軽さの確認', '', '導入の文。', '', '## 章', '', '本文の文。'].join('\n');
    const measureLightCases = async (ctxOptions, cases) => {
      const ctx = await browser.newContext(ctxOptions);
      const p = await ctx.newPage();
      await p.goto(server.url, { waitUntil: 'load' });
      await waitRendered(p);
      await setDocument(p, lightDoc);
      const out = {};
      for (const [key, hash, saved] of cases) {
        await p.evaluate(([h, s]) => {
          if (s === undefined) localStorage.removeItem('lucivo-museum-walk-light');
          else localStorage.setItem('lucivo-museum-walk-light', s);
          window.history.replaceState(null, '', window.location.pathname + (h || ''));
        }, [hash, saved]);
        await start(p, { settle: false });
        const i = await info(p);
        out[key] = { lightness: i.lightness, render: i.render };
        await p.keyboard.press('Escape');
        await p.waitForFunction(id => !window.LucivoModes.get(id).info().active, MODE, { timeout: 5000 });
      }
      await ctx.close();
      return out;
    };
    const pcOpts = { viewport: { width: 1440, height: 900 } };
    const phoneOpts = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
    const lv = {
      ...(await measureLightCases(pcOpts, [
        ['pcDefault', ''],
        ['url2', '#museum-light=2'],
        ['url4', '#museum-light=4'],
        ['urlBad', '#museum-light=9'],
        ['alias', '#museum-mem'],
        ['saved2', '', '2'],
        ['savedBad', '', '7'],
        ['urlBeatsSaved', '#museum-light=1', '4']
      ])),
      ...(await measureLightCases(phoneOpts, [
        ['phoneDefault', ''],
        ['phoneUrl1', '#museum-light=1']
      ]))
    };
    const mw13Ok = lv.pcDefault.lightness === 1 && lv.pcDefault.render.fog1 === 7000 && lv.pcDefault.render.flat === 7000
      && lv.pcDefault.render.tile === 1000
      && lv.phoneDefault.lightness === 3 && lv.phoneDefault.render.fog1 === 2500 && lv.phoneDefault.render.flat === 1500
      && lv.url2.lightness === 2 && lv.url2.render.fog1 === 5000
      && lv.url4.lightness === 4 && lv.url4.render.fog1 === 1800 && lv.url4.render.flat === 900 && lv.url4.render.tile === 500
      && lv.urlBad.lightness === 1 && lv.alias.lightness === 3
      && lv.saved2.lightness === 2 && lv.savedBad.lightness === 1
      && lv.urlBeatsSaved.lightness === 1 && lv.phoneUrl1.lightness === 1;
    record('TC-PRESENTMODE-113', mw13Ok, JSON.stringify(lv));

    // TC-PRESENTMODE-114: 「その他（アプリ設定）」から、描画の軽さを選べる。選んだ段階は保存され、次の開始に効く（#426）
    const setCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ja-JP' });
    const setPage = await setCtx.newPage();
    await setPage.goto(server.url, { waitUntil: 'load' });
    await waitRendered(setPage);
    const readSetting = () => setPage.evaluate(() => {
      const sel = document.getElementById('setting-museum-light');
      return {
        hidden: document.getElementById('setting-museum-light-section').hidden,
        value: sel.value,
        saved: localStorage.getItem('lucivo-museum-walk-light'),
        options: Array.from(sel.options).map(o => o.value)
      };
    });
    const initial = await readSetting();
    await setPage.click('#btn-open-settings');
    await setPage.selectOption('#setting-museum-light', '4');
    const chose4 = await readSetting();
    const toast = await setPage.evaluate(() => (document.getElementById('toast-message') || {}).textContent || '');
    await setPage.selectOption('#setting-museum-light', 'auto');
    const choseAuto = await readSetting();
    await setPage.selectOption('#setting-museum-light', '2');
    await setPage.reload({ waitUntil: 'load' });
    await waitRendered(setPage);
    const afterReload = await readSetting();
    // 保存した段階で、ミュージアム・ウォークが始まる（URL の指定なし）。URL の指定は、保存した段階より優先する
    await setDocument(setPage, ['# 設定の確認', '', '導入の文。', '', '## 章', '', '本文の文。'].join('\n'));
    await start(setPage, { settle: false });
    const startedWith = (await info(setPage)).lightness;
    await setPage.context().close();
    // スタンドアロン版（dist/）には、ミュージアム・ウォークがないため、この節を出さない
    const standalone = await openStagePage(browser);
    const standaloneState = await standalone.evaluate(() => {
      const sec = document.getElementById('setting-museum-light-section');
      return { present: !!sec, hidden: sec ? sec.hidden : null };
    });
    await standalone.context().close();
    const mw14Ok = !initial.hidden && initial.value === 'auto' && initial.saved === null
      && JSON.stringify(initial.options) === JSON.stringify(['auto', '1', '2', '3', '4'])
      && chose4.value === '4' && chose4.saved === '4' && /とても軽い/.test(toast)
      && choseAuto.value === 'auto' && choseAuto.saved === null
      && afterReload.value === '2' && afterReload.saved === '2'
      && startedWith === 2
      && standaloneState.present && standaloneState.hidden === true;
    record('TC-PRESENTMODE-114', mw14Ok, JSON.stringify({ initial, chose4, toast, choseAuto, afterReload, startedWith, standaloneState }));

    // TC-PRESENTMODE-118: 壁の小見出しの文節・均等折り返し（#389）
    const h3Page = await openWebPage(browser, server);
    await setDocument(h3Page, [
      '# 小見出し折り返し',
      '',
      '導入の文。',
      '',
      '## 章',
      '',
      '### 同じ型紙に、ちがう色を',
      '',
      '本文。',
      '',
      '### 配色は、順番に組み立てる',
      '',
      '本文。'
    ].join('\n'));
    await start(h3Page);
    const h3Info = await info(h3Page);
    const firstH3 = h3Info.parts.find(p => p.kind === 'h3');
    if (firstH3) await walkTo(h3Page, firstH3.z + 500);
    const h3Checks = await h3Page.evaluate(() => {
      const measureEl = el => {
        const cs = getComputedStyle(el);
        const copy = document.createElement('div');
        copy.textContent = el.textContent;
        const w = el.offsetWidth || parseFloat(cs.width) || 1720;
        copy.style.cssText = `position:fixed;left:0;top:0;visibility:hidden;width:${w}px;font:${cs.font};letter-spacing:${cs.letterSpacing};overflow-wrap:${cs.overflowWrap};line-break:${cs.lineBreak};word-break:${cs.wordBreak};text-wrap:${cs.textWrap}`;
        document.body.appendChild(copy);
        const node = copy.firstChild;
        const text = node ? node.textContent : '';
        const range = document.createRange();
        const lineCounts = new Map();
        for (let k = 0; k < text.length; k++) {
          range.setStart(node, k);
          range.setEnd(node, k + 1);
          const r = range.getClientRects()[0];
          const top = r ? Math.round(r.top) : -1;
          lineCounts.set(top, (lineCounts.get(top) || 0) + 1);
        }
        copy.remove();
        return {
          text,
          wordBreak: cs.wordBreak,
          textWrap: cs.textWrap,
          lineBreak: cs.lineBreak,
          lines: [...lineCounts.values()]
        };
      };
      const heads = [...document.querySelectorAll('#museum-walk .mw-h3')].map(measureEl);
      const shadows = [...document.querySelectorAll('#museum-walk .mw-h3shadow')].map(measureEl);
      return { heads, shadows };
    });
    const h3Errors = h3Page.consoleErrors.slice();
    await h3Page.context().close();
    const expectedWordBreak = isWebKit ? 'normal' : 'auto-phrase';
    const minCharsPerLine = isWebKit ? 2 : 3;
    const mw18Ok = h3Checks.heads.length === 2
      && h3Checks.shadows.length === 2
      && h3Checks.heads.every(h => h.wordBreak === expectedWordBreak && h.textWrap === 'balance' && h.lines.length >= 2 && h.lines.every(c => c >= minCharsPerLine))
      && h3Checks.shadows.every((s, idx) => s.wordBreak === expectedWordBreak && s.textWrap === 'balance' && JSON.stringify(s.lines) === JSON.stringify(h3Checks.heads[idx].lines))
      && h3Errors.length === 0;
    record('TC-PRESENTMODE-118', mw18Ok, JSON.stringify({ h3Checks, h3Errors }));

    // TC-PRESENTMODE-119: 広間の縦長・横長流れ図でノード層が額縁の内側に収まる（#387）
    const standPage = await openWebPage(browser, server);
    await setDocument(standPage, [
      '# 立体図の額縁収容',
      '',
      '導入の文。',
      '',
      '## 縦長と横長の図',
      '',
      '```mermaid',
      'flowchart TB',
      '  A[一段目] --> B[二段目]',
      '  B --> C[三段目]',
      '  C --> D[四段目]',
      '```',
      '',
      '```mermaid',
      'flowchart TB',
      '  R[ルート] --> N1[要素一]',
      '  R --> N2[要素二]',
      '  R --> N3[要素三]',
      '  R --> N4[要素四]',
      '```'
    ].join('\n'));
    await standPage.keyboard.press('Escape');
    await standPage.evaluate(() => {
      if (state.appearance !== 'dark') document.getElementById('btn-theme-toggle')?.click();
    });
    await waitRendered(standPage);
    await start(standPage);
    const standInfo = await info(standPage);
    const standHalls = standInfo.sections.filter(s => s.name === 'hall');
    const measureHalls = async () => {
      const out = [];
      for (let idx = 0; idx < standHalls.length; idx++) {
        await walkTo(standPage, standHalls[idx].from - 200);
        const box = await standPage.evaluate(k => {
          const frame = document.querySelectorAll('#museum-walk .mw-fig-frame')[k];
          const layer = document.querySelectorAll('#museum-walk .mw-fig-layer.is-nodes')[k];
          const img = layer && layer.querySelector('img');
          if (!frame || !img) return null;
          const fr = frame.getBoundingClientRect();
          const ir = img.getBoundingClientRect();
          return {
            frame: { left: fr.left, right: fr.right, top: fr.top, bottom: fr.bottom },
            img: { left: ir.left, right: ir.right, top: ir.top, bottom: ir.bottom }
          };
        }, idx);
        out.push(box);
      }
      return out;
    };
    const darkHalls = await measureHalls();
    const prevNodeSrc = await standPage.evaluate(() => document.querySelector('#museum-walk .mw-fig-layer.is-nodes img')?.getAttribute('src') || '');
    await standPage.keyboard.press('t');
    await standPage.waitForFunction(prev => {
      const frame = document.querySelector('#museum-walk .mw-fig-frame');
      const img = document.querySelector('#museum-walk .mw-fig-layer.is-nodes img');
      return !!frame && frame.classList.contains('is-light') && !!img && img.getAttribute('src') !== prev && img.complete && img.naturalWidth > 0;
    }, prevNodeSrc, { timeout: 10000 });
    const lightHalls = await measureHalls();
    const standErrors = standPage.consoleErrors.slice();
    await standPage.context().close();
    const fitsFrameAndViewport = b => !!b
      && b.img.left >= b.frame.left - 2 && b.img.right <= b.frame.right + 2
      && b.img.top >= b.frame.top - 2 && b.img.bottom <= b.frame.bottom + 2
      && b.img.left >= 0 && b.img.right <= 1440 && b.img.top >= 0 && b.img.bottom <= 900;
    const mw19Ok = standHalls.length === 2
      && darkHalls.every(fitsFrameAndViewport)
      && lightHalls.every(fitsFrameAndViewport)
      && standErrors.length === 0;
    record('TC-PRESENTMODE-119', mw19Ok, JSON.stringify({ darkHalls, lightHalls, standErrors }));
  } finally {
    await server.close();
  }
}

// TC-PRESENTMODE-120: 題名のある画像（作品）を、図と同じく広間の中央に額装して立てる。動く画像は、広間でも動く（#390）
async function testMuseumWalkWorks(browser) {
  const server = await startWebServer();
  try {
    // 画像は試験のサーバーの絶対 URL で書く（ページは /ja/ にあり、Web 版の配布物には samples/ がない。TC-PRESENTMODE-112 と同じ）
    const poster = `${server.rootUrl}samples/images/color-museum/poster-tea.svg`;
    const doc = [
      '# 作品の広間',
      '',
      '導入の文。',
      '',
      '## 章',
      '',
      '### 作品',
      '',
      // 題名のある画像と、同じ段落に続く解説（解説は広間の先の壁へ）
      `![冬の茶会 のポスター](${poster} "《冬の茶会》")`,
      '<span>作品の解説の文。</span>',
      '',
      // 題名のない画像は、壁に掛ける
      `![題名のない画像](${poster})`,
      '',
      // 画像より前に文字がある段落は、題名があっても作品にしない
      `前に文字がある ![前置き](${poster} "前置きのある画像")`,
      '',
      '```mermaid',
      'flowchart LR',
      '  A[はじめ] --> B[つぎ]',
      '```'
    ].join('\n');
    const page = await openWebPage(browser, server);
    await setDocument(page, doc);
    await start(page);
    const wi = await info(page);
    const halls = wi.sections.filter(s => s.name === 'hall');
    const work = wi.exhibits.find(e => e.kind === 'work');
    const workHall = work ? halls.find(h => h.from >= work.z && h.to <= work.z) : null;
    // 題名のない画像は、壁の図（幅 1000px）。解説は、作品の広間と壁の図の間の、ふつうの本文（幅 660px）
    const wallImage = wi.parts.find(p => p.kind === 'body' && p.w === 1000);
    const commentary = workHall && wallImage ? wi.parts.filter(p => p.kind === 'body' && p.w === 660 && p.z < workHall.to && p.z > wallImage.z).length : 0;
    await walkTo(page, workHall ? workHall.from - 200 : wi.start);
    await waitMuseumSettled(page);
    const stand = await page.evaluate(() => {
      const frame = document.querySelector('#museum-walk .mw-fig-frame.mw-work');
      const img = frame && frame.querySelector('img.mw-work-img');
      if (!frame || !img) return null;
      const fr = frame.getBoundingClientRect();
      const ir = img.getBoundingClientRect();
      return {
        label: frame.dataset.label,
        caption: (frame.querySelector('span') || { textContent: '' }).textContent,
        src: img.getAttribute('src'),
        loaded: img.complete && img.naturalWidth > 0,
        layers: document.querySelectorAll('#museum-walk .mw-fig-layer').length,
        inFrame: ir.left >= fr.left - 2 && ir.right <= fr.right + 2 && ir.top >= fr.top - 2 && ir.bottom <= fr.bottom + 2,
        inView: ir.left >= 0 && ir.right <= innerWidth && ir.top >= 0 && ir.bottom <= innerHeight,
        willChange: getComputedStyle(img).willChange
      };
    });
    await shot(page, 'work-hall');
    // 動く画像（SVG の CSS アニメーション）が、広間でも動く: 間を置いた 2 枚の画像が違う
    const imgLoc = page.locator('#museum-walk .mw-work-img');
    const frameA = await imgLoc.screenshot();
    await page.waitForTimeout(900);
    const frameB = await imgLoc.screenshot();
    const moving = Buffer.compare(frameA, frameB) !== 0;
    // T で外観を切り替えると、額縁が追従し、画像は元の src のまま
    await page.keyboard.press('t');
    await page.waitForFunction(() => document.querySelector('#museum-walk .mw-work.is-light'), null, { timeout: 15000 });
    const light = await page.evaluate(() => document.querySelector('#museum-walk .mw-work-img').getAttribute('src'));
    // 外観を替えた直後は、額縁の描き直し（タイルのラスタライズ）が間に合わず、ゲラの中央が抜けることがある。撮影時のみ少し待ってから撮る
    if (CAPTURE_SHOTS) {
      await page.waitForTimeout(1500);
      await shot(page, 'work-hall-light');
    }
    const mw20Ok = halls.length === 2 && wi.exhibits.length === 2 && wi.exhibits.map(e => e.kind).join() === 'work,figure'
      && !!work && work.caption === '《冬の茶会》' && work.label === 'EXHIBIT 01' && wi.exhibits[1].label === 'EXHIBIT 02'
      && commentary === 1 && !!wallImage
      && !!stand && stand.label === 'EXHIBIT 01' && stand.caption === '《冬の茶会》' && stand.src === poster && stand.loaded
      && stand.inFrame && stand.inView && stand.willChange === 'transform'
      && moving && light === poster;
    // 最も軽い段階（4）では、動く画像を掛けず、大きさを抑えた静止画（<canvas>）にする（スマホで描き直しが間に合わないため）
    await page.keyboard.press('Escape');
    await page.waitForFunction(id => !window.LucivoModes.get(id).info().active, MODE, { timeout: 15000 });
    await page.evaluate(() => localStorage.setItem('lucivo-museum-walk-light', '4'));
    await start(page);
    const li = await info(page);
    const lightHall = li.sections.filter(s => s.name === 'hall')[0];
    await walkTo(page, lightHall.from - 200);
    await page.waitForFunction(() => {
      const c = document.querySelector('#museum-walk .mw-work canvas.mw-work-img');
      return !!c && c.dataset.drawn === '1';
    }, null, { timeout: 15000 });
    const still = await page.evaluate(() => {
      const c = document.querySelector('#museum-walk .mw-work canvas.mw-work-img');
      const fr = c.closest('.mw-work').getBoundingClientRect();
      const r = c.getBoundingClientRect();
      const px = c.getContext('2d').getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data;
      return {
        still: window.LucivoModes.get('museum-walk').info().render.still,
        imgs: document.querySelectorAll('#museum-walk .mw-work img').length,
        width: c.width, height: c.height, painted: px[3] > 0,
        inFrame: r.left >= fr.left - 2 && r.right <= fr.right + 2 && r.top >= fr.top - 2 && r.bottom <= fr.bottom + 2
      };
    });
    await shot(page, 'work-hall-still');
    const stillOk = still.still === true && still.imgs === 0 && still.width > 0 && still.width <= 1200 && still.painted && still.inFrame;
    record('TC-PRESENTMODE-120', mw20Ok && stillOk && page.consoleErrors.length === 0,
      JSON.stringify({ exhibits: wi.exhibits, halls: halls.length, commentary, wallImage, stand, moving, light, still, errors: page.consoleErrors }));
    await page.context().close();
  } finally {
    await server.close();
  }
}

// 向き（yaw）が止まるまで待つ。向きは ease で少しずつ追いつくため
// 実時間ではなくコマ（requestAnimationFrame）で待つ。並列で動かすとコマが遅くなり、実時間の間隔では
// 1 コマも進まないうちに「止まった」と誤って判定するため。6 コマごとに比べ、3 回続けて変わらなければ止まったとみなす
async function waitInfoSettled(page, key, maxMs = 30000) {
  await page.evaluate(([id, k, max]) => new Promise(resolve => {
    const m = window.LucivoModes.get(id);
    const t0 = performance.now();
    let last = m.info()[k];
    let frames = 0;
    let still = 0;
    const tick = () => {
      if (++frames % 6 === 0) {
        const v = m.info()[k];
        still = Math.abs(v - last) < 0.05 ? still + 1 : 0;
        last = v;
      }
      if (still >= 3 || performance.now() - t0 > max) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), [MODE, key, maxMs]);
  return info(page);
}
const waitYawSettled = page => waitInfoSettled(page, 'yaw');

// TC-PRESENTMODE-115: 見回しの量（マウスと指で別々）と、見回せる範囲（左右対称に約 100 度）（#434）
async function testMuseumWalkLook(browser) {
  const server = await startWebServer();
  try {
    // PC: マウスのドラッグ
    const page = await openWebPageWithSample(browser, server);
    await start(page);
    const pi = await info(page);
    const body = pi.parts.find(p => p.kind === 'body' && p.z < pi.gates[1].z);
    await walkTo(page, readingZ(body, 590));
    await waitYawSettled(page);
    const mouseDrag = async dx => {
      await page.mouse.move(700, 450);
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(700 + dx * i / 10, 450);
      await page.mouse.up();
      return waitYawSettled(page);
    };
    const m0 = await info(page);
    const m1 = await mouseDrag(100);
    const mouseStep = m1.userYaw - m0.userYaw;
    // 後ろ寄りに向いたとき、画面の端（後ろ側）にも壁が描かれ、背景（mw-view）の黒が見えないこと
    const hitAt = x => page.evaluate(xx => { const el = document.elementFromPoint(xx, 450); return el ? String(el.className) : ''; }, x);
    const left = await mouseDrag(2400);
    const leftEdge = await hitAt(150);
    await shot(page, 'look-left-100');
    const right = await mouseDrag(-4000);
    const rightEdge = await hitAt(1290);
    await shot(page, 'look-right-100');
    const pcErrors = page.consoleErrors.slice();
    await page.context().close();

    // スマホ: 指のスワイプ（CDP で送る）
    // 狭い画面ではファイルのメニューが隠れるため、広い画面で文書を開いてから縦長にする（TC-PRESENTMODE-105 と同じ）
    const phone = await openWebPageWithSample(browser, server, { hasTouch: true });
    await phone.setViewportSize({ width: 390, height: 844 });
    await waitFrames(phone, 3);
    await start(phone);
    const qi = await info(phone);
    const qBody = qi.parts.find(p => p.kind === 'body' && p.z < qi.gates[1].z);
    await walkTo(phone, readingZ(qBody, 590));
    await waitYawSettled(phone);
    const cdp = await phone.context().newCDPSession(phone);
    const touchDrag = async dx => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 150, y: 420 }] });
      for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 150 + dx * i / 10, y: 420 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      return waitYawSettled(phone);
    };
    const t0 = await info(phone);
    const t1 = await touchDrag(50);
    const touchStep = t1.userYaw - t0.userYaw;
    // 300px で 180 度回る。基本の向きによらず端まで届かせるため、同じ向きに何回かスワイプする
    await touchDrag(-300);
    await touchDrag(-300);
    const tRight = await touchDrag(-300);
    await touchDrag(300);
    await touchDrag(300);
    const tLeft = await touchDrag(300);
    await shot(phone, 'look-phone-left');
    // 本文の真横（手前の端から幅の 70% 奥）へ進み、左いっぱいまで見回す。真横に立つその本文が、薄くなっていないこと
    await walkTo(phone, qBody.z - qBody.w * 0.7);
    await touchDrag(300);
    const beside = await touchDrag(300);
    const besideOpacity = await phone.evaluate(z => {
      const els = [...document.querySelectorAll('.mw-part.mw-body')].filter(el => el.style.transform.includes(`, ${z}px)`));
      return els.length ? Math.min(...els.map(el => (getComputedStyle(el).display === 'none' ? 0 : Number(getComputedStyle(el).opacity)))) : -1;
    }, qBody.z);
    await shot(phone, 'look-phone-beside');
    const phoneErrors = phone.consoleErrors.slice();
    await phone.context().close();

    const near = (a, b, tol) => Math.abs(a - b) <= tol;
    const result = {
      mouseStep, touchStep, left: left.yaw, right: right.yaw, leftEdge, rightEdge,
      tRight: tRight.yaw, tLeft: tLeft.yaw, tZ: [t0.z, tLeft.z], besideYaw: beside.yaw, besideOpacity, pcErrors, phoneErrors
    };
    record('TC-PRESENTMODE-115', near(mouseStep, 12, 0.5) && near(touchStep, 30, 1)
      && near(left.yaw, 100, 1) && near(right.yaw, -100, 1)
      && /mw-wall/.test(leftEdge) && /mw-wall/.test(rightEdge)
      && near(tRight.yaw, -100, 1) && near(tLeft.yaw, 100, 1)
      && Math.abs(tLeft.z - t0.z) < 1
      && besideOpacity >= 0.95
      && pcErrors.length === 0 && phoneErrors.length === 0, JSON.stringify(result));
  } finally {
    await server.close();
  }
}

// TC-PRESENTMODE-116: スマホのピンチで近寄る・離れる（#437）
async function testMuseumWalkPinch(browser) {
  const server = await startWebServer();
  try {
    const phone = await openWebPageWithSample(browser, server, { hasTouch: true });
    await phone.setViewportSize({ width: 390, height: 844 });
    await waitFrames(phone, 3);
    await start(phone);
    const qi = await info(phone);
    const qBody = qi.parts.find(p => p.kind === 'body' && p.z < qi.gates[1].z);
    await walkTo(phone, readingZ(qBody, 590));
    await waitYawSettled(phone);
    const cdp = await phone.context().newCDPSession(phone);
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) });
    // 画面の真ん中（195, 420）を中心に、指の間隔を from から to へ変える。release が偽なら指を置いたままにする
    const pinchGesture = async (from, to, release = true) => {
      const pts = d => [[0, 195 - d / 2, 420], [1, 195 + d / 2, 420]];
      await touch('touchStart', [pts(from)[0]]);
      await touch('touchStart', pts(from));
      for (let i = 1; i <= 10; i++) await touch('touchMove', pts(from + (to - from) * i / 10));
      if (release) await touch('touchEnd', []);
      await waitFrames(phone, 3);
      return info(phone);
    };
    const swipe = async (dx, dy) => {
      await touch('touchStart', [[0, 150, 420]]);
      for (let i = 1; i <= 10; i++) await touch('touchMove', [[0, 150 + dx * i / 10, 420 + dy * i / 10]]);
      await touch('touchEnd', []);
      return waitYawSettled(phone);
    };
    const p0 = await info(phone);
    // 間隔を 2 倍に広げると、zoomPinch（0.75）だけ近寄る。指を離しても保つ
    const out = await pinchGesture(80, 160);
    await waitMuseumSettled(phone);
    const kept = await info(phone);
    await shot(phone, 'pinch-in');
    // 限度: 大きく広げても zoomMax（1）、大きく狭めても zoomMin（-0.5）で止まる
    const max = await pinchGesture(40, 320);
    const min = await pinchGesture(320, 20);
    // ピンチのあと、1 本だけ離して残った指を動かしても、見回し・歩行に使わない。
    // CDP の touchEnd は、載せた指だけを離す（指 1 を離し、指 0 を残す）
    await pinchGesture(100, 100, false);
    await touch('touchEnd', [[1, 245, 420]]);
    for (let i = 1; i <= 10; i++) await touch('touchMove', [[0, 145 + 10 * i, 420 - 10 * i]]);
    await touch('touchEnd', []);
    const leftover = await waitYawSettled(phone);
    // 全部の指を離したあとの 1 本指は、今までどおり見回す（50px で 30 度）
    const look = await swipe(50, 0);
    // 上へのスワイプで歩き出すと、既定の距離（0）へ戻る
    await swipe(0, -150);
    const walked = await info(phone);
    const errors = phone.consoleErrors.slice();
    await phone.context().close();

    const near = (a, b, tol) => Math.abs(a - b) <= tol;
    const result = {
      out: out.zoomTarget, kept: [kept.zoomTarget, kept.zoom], max: max.zoomTarget, min: min.zoomTarget,
      yaw: [p0.userYaw, out.userYaw, min.userYaw, leftover.userYaw, look.userYaw], z: [p0.z, out.z, min.z, leftover.z],
      walked: [walked.zoomTarget, walked.z], errors
    };
    record('TC-PRESENTMODE-116', near(out.zoomTarget, 0.75, 0.02)
      && near(kept.zoomTarget, 0.75, 0.02) && near(kept.zoom, 0.75, 0.02)
      && near(max.zoomTarget, 1, 0.001) && near(min.zoomTarget, -0.5, 0.001)
      && near(out.userYaw, p0.userYaw, 0.01) && near(min.userYaw, p0.userYaw, 0.01) && near(leftover.userYaw, p0.userYaw, 0.01)
      && near(out.z, p0.z, 1) && near(min.z, p0.z, 1) && near(leftover.z, p0.z, 1)
      && near(look.userYaw - leftover.userYaw, 30, 1)
      && walked.zoomTarget === 0 && walked.z < p0.z - 50
      && errors.length === 0, JSON.stringify(result));
  } finally {
    await server.close();
  }
}

// 上下の向き（pitch）が止まるまで待つ
const waitPitchSettled = page => waitInfoSettled(page, 'pitch');

// TC-PRESENTMODE-117: スロープを通るとき、足元へ向けて戻す（前進と後退で別々の角度、#435）
async function testMuseumWalkRamp(browser) {
  const server = await startWebServer();
  try {
    // key を押し続けて、z が until を越えるまで歩く（前へは z が減り、後ろへは増える）。その間の pitch の最小値を、毎コマ取る。
    // shotName を渡すと、pitch が shotAt を下回ったところで、画面をゲラに残す。
    // 毎コマ info() を呼ぶと、パーツの一覧まで作って重く、並列で動く他のスイートのコマを遅くする。
    // そのため、歩く間は、世界の要素（.mw-world）の transform から、向き（rotateX）と位置（最後の translate3d の z）だけを読む
    const pass = async (page, key, from, until, shotName = '', shotAt = -30) => {
      const fwd = key === 'ArrowUp';
      await walkTo(page, from);
      await settle(page);
      await waitPitchSettled(page);
      await page.evaluate(() => {
        const world = document.querySelector('.mw-world');
        window.__mwCam = () => {
          const t = world.style.transform;
          const pitch = parseFloat(/rotateX\(([^)]+)deg\)/.exec(t)[1]);
          const z = -parseFloat(/translate3d\([^,]+,[^,]+,([^)]+)px\)$/.exec(t)[1]);
          return { pitch, z };
        };
        window.__mwMin = 0;
        const tick = () => {
          window.__mwMin = Math.min(window.__mwMin, window.__mwCam().pitch);
          window.__mwRaf = requestAnimationFrame(tick);
        };
        window.__mwRaf = requestAnimationFrame(tick);
      });
      await page.keyboard.down(key);
      if (CAPTURE_SHOTS && shotName) {
        await page.waitForFunction(a => window.__mwMin < a, shotAt, { polling: 'raf', timeout: 60000 });
        await shot(page, shotName);
      }
      await page.waitForFunction(([f, u]) => (f ? window.__mwCam().z < u : window.__mwCam().z > u), [fwd, until], { polling: 'raf', timeout: 60000 });
      await page.keyboard.up(key);
      await settle(page);
      // 位置が止まって見えても、わずかな速さが残ることがある。速さが 0 になってから向きを読む
      await page.waitForFunction(id => window.LucivoModes.get(id).info().vel === 0, MODE, { polling: 250, timeout: 60000 });
      const end = await waitPitchSettled(page);
      const min = await page.evaluate(() => { cancelAnimationFrame(window.__mwRaf); return window.__mwMin; });
      return { min, endPitch: end.pitch, z: end.z };
    };
    // 広間・小部屋の見上げと重ならないよう、真ん中あたりのスロープを使う
    const pickRamp = i => i.ramps[Math.floor(i.ramps.length / 2)];

    // 手前の 650px は、向け始め（rampLead: 400）と、歩く速さに達するまでの分
    const page = await openWebPageWithSample(browser, server);
    await start(page);
    const r = pickRamp(await info(page));
    const fwd = await pass(page, 'ArrowUp', r.near + 650, r.far - 250, 'ramp-forward');
    const back = await pass(page, 'ArrowDown', r.far - 650, r.near + 250, 'ramp-back', -22);
    // スロープの途中で止まると、足元を見たまま残らず、水平へ戻る
    const stop = await pass(page, 'ArrowUp', r.near + 650, (r.near + r.far) / 2);

    // 動きを減らす設定では、足元へ向けない。設定は始めるときに読むため、いったん終えて、設定を変えてから始め直す
    await page.keyboard.press('Escape');
    await page.waitForFunction(id => !window.LucivoModes.get(id).info().active, MODE, { timeout: 5000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await start(page);
    const rm = await pass(page, 'ArrowUp', r.near + 650, r.far - 250);
    const reducedOn = (await info(page)).reducedMotion;
    const errors = page.consoleErrors.slice();
    await page.context().close();

    const result = { ramp: r, fwd, back, stop, rm, reducedOn, errors };
    record('TC-PRESENTMODE-117', fwd.min < -35 && fwd.min >= -40.5
      && back.min < -26 && back.min >= -30.5 && back.min > fwd.min + 5
      && fwd.endPitch > -1 && back.endPitch > -1 && stop.endPitch > -1
      && reducedOn === true && rm.min > -0.5
      && errors.length === 0, JSON.stringify(result));
  } finally {
    await server.close();
  }
}

module.exports = {
  suites: [
    // 歩いて向きが変わるのを、コマの進みで待つ。並列で他の重いスイートと重なるとコマが遅くなり、互いに時間切れになるため、直列で流す
    { name: 'testMuseumWalkRamp', tcPrefix: ['TC-PRESENTMODE-117'], fn: testMuseumWalkRamp, timeoutMs: 300000, serial: true },
    { name: 'testMuseumWalkPinch', tcPrefix: ['TC-PRESENTMODE-116'], fn: testMuseumWalkPinch, timeoutMs: 180000 },
    { name: 'testMuseumWalk', tcPrefix: ['TC-PRESENTMODE-101', 'TC-PRESENTMODE-102', 'TC-PRESENTMODE-103', 'TC-PRESENTMODE-104', 'TC-PRESENTMODE-105', 'TC-PRESENTMODE-106', 'TC-PRESENTMODE-107', 'TC-PRESENTMODE-108', 'TC-PRESENTMODE-109', 'TC-PRESENTMODE-110'], fn: testMuseumWalk, timeoutMs: 420000 },
    { name: 'testMuseumWalkFeatures', tcPrefix: ['TC-PRESENTMODE-111', 'TC-PRESENTMODE-112', 'TC-PRESENTMODE-113', 'TC-PRESENTMODE-114', 'TC-PRESENTMODE-118', 'TC-PRESENTMODE-119'], fn: testMuseumWalkFeatures, timeoutMs: 360000 },
    { name: 'testMuseumWalkLook', tcPrefix: ['TC-PRESENTMODE-115'], fn: testMuseumWalkLook, timeoutMs: 300000 },
    { name: 'testMuseumWalkWorks', tcPrefix: ['TC-PRESENTMODE-120'], fn: testMuseumWalkWorks, timeoutMs: 120000 }
  ]
};
