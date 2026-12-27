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
} = require('./helpers.cjs');


// TC-WORKSPACE-013, 014 Split 表示の編集位置への追従（FR-WORKSPACE-003）。スクロールを即座に終えるため、動きを減らす設定で開く
async function testEditFollow(browser) {
  const page = await openStagePage(browser, { reducedMotion: 'reduce', mode: 'fast' });
  const md = fs.readFileSync(SAMPLE, 'utf8');
  await setDocument(page, md);
  // カーソルを置いてキー操作のイベントを送り、追従の後のプレビューの状態を返す
  const caretAt = async (needle, offset = 0, scrollFirst = null) => {
    return page.evaluate(async ({ needle, offset, scrollFirst }) => {
      const editor = document.getElementById('markdown-editor');
      const scroller = document.getElementById('preview-scroll');
      if (scrollFirst !== null) scroller.scrollTop = scrollFirst;
      const pos = needle === null ? 0 : editor.value.indexOf(needle) + offset;
      editor.focus();
      editor.setSelectionRange(pos, pos);
      editor.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown', bubbles: true }));
      await new Promise(r => { setTimeout(r, 250); });
      const top = el => Math.round(el.getBoundingClientRect().top - scroller.getBoundingClientRect().top);
      const heads = Array.from(document.querySelectorAll('#standard-doc-container h2, #visual-stage-container .exhibition-slab[data-stage-id]'));
      const visible = heads.find(h => Math.abs(top(h) - 16) <= 2);
      return { scrollTop: Math.round(scroller.scrollTop), at: visible ? visible.textContent.trim().slice(0, 24) : null };
    }, { needle, offset, scrollFirst });
  };
  // 見出しの data-src-line が元の行と一致する（コードブロックの中の # は数えない）
  const lines = await page.evaluate(() => {
    const src = document.getElementById('markdown-editor').value.split('\n');
    return Array.from(document.querySelectorAll('#standard-doc-container [data-src-line]')).map(h => ({ line: Number(h.dataset.srcLine), src: src[Number(h.dataset.srcLine)] || '', text: h.textContent.trim() }));
  });
  const linesOk = lines.length > 20 && lines.every(l => /^#{1,6}\s/.test(l.src) && l.src.replace(/^#+\s*/, '').trim() === l.text);
  const toSection12 = await caretAt('## 12.', 8);
  const sameSection = await caretAt('## 12.', 40, 0);
  const toSection3 = await caretAt('## 3.', 3);
  const toFrontMatter = await caretAt(null);
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  const inCanvas = await caretAt('## 20.', 3, 0);
  await page.click('.view-mode-btn[data-view-mode="split"]');
  record('TC-WORKSPACE-013', linesOk && /^12\./.test(toSection12.at || '') && sameSection.scrollTop === 0 && /^3\./.test(toSection3.at || '')
    && toFrontMatter.scrollTop === 0 && inCanvas.scrollTop === 0 && page.consoleErrors.length === 0,
  JSON.stringify({ linesOk, sample: lines.slice(0, 3), toSection12, sameSection, toSection3, toFrontMatter, inCanvas }));

  // TC-WORKSPACE-014 Visualモードは章の上端へ送り、同じ章の小見出しの間では送り直さない。コードブロックの中の # は見出しにしない
  await setMode(page, { style: 'shapes', appearance: 'light' });
  const showcaseMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'visual-sample.md'), 'utf8');
  await setDocument(page, showcaseMd);
  const toSlab13 = await caretAt('### 13.2', 5);
  const withinSlab = await caretAt('### 13.3', 5, 0);
  const toSlab14 = await caretAt('## 14.', 5);
  const extraMd = fs.readFileSync(path.join(APP_DIR, 'samples', 'notation_sample_extra1.md'), 'utf8');
  await setMode(page, { style: 'std', appearance: 'light' });
  // 同梱サンプルとして開いた扱いにする（11 章の画像を samples フォルダから読む。DD-FILEIO-053）
  await page.evaluate(() => { currentSampleFile = 'notation_sample_extra1.md'; });
  await setDocument(page, extraMd);
  const inCodeBlock = await caretAt('# チルダによるコードブロック', 3);
  record('TC-WORKSPACE-014', /^13/.test(toSlab13.at || '') && withinSlab.scrollTop === 0 && /^14/.test(toSlab14.at || '')
    && /^6\./.test(inCodeBlock.at || '') && page.consoleErrors.length === 0,
  JSON.stringify({ toSlab13, withinSlab, toSlab14, inCodeBlock }));

  // TC-WORKSPACE-015 Split 表示の逆向き追従（プレビュー → エディタ）
  await setDocument(page, md);
  const reverseFast = await page.evaluate(async () => {
    const editor = document.getElementById('markdown-editor');
    const scroller = document.getElementById('preview-scroll');
    editor.setSelectionRange(0, 0);
    editor.scrollTop = 0;
    const h12 = Array.from(document.querySelectorAll('#standard-doc-container h2')).find(h => h.textContent.includes('12.'));
    const p12 = h12 ? h12.nextElementSibling : null;
    if (!h12 || !p12) return { ok: false };
    h12.scrollIntoView();
    const previewTopBefore = Math.round(scroller.scrollTop);
    p12.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r => { setTimeout(r, 100); });
    const caretPos = editor.selectionStart;
    const expectedPos = editor.value.indexOf('## 12.');
    const previewTopAfter = Math.round(scroller.scrollTop);
    // ボタン操作では動かない
    editor.setSelectionRange(0, 0);
    const btn = document.querySelector('#standard-doc-container .diagram-controls button');
    if (btn) btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r => { setTimeout(r, 50); });
    const afterBtnPos = editor.selectionStart;
    return { ok: caretPos === expectedPos && editor.scrollTop > 0 && previewTopAfter === previewTopBefore && afterBtnPos === 0, caretPos, expectedPos, editorScrollTop: Math.round(editor.scrollTop), previewTopBefore, previewTopAfter, afterBtnPos };
  });
  await setMode(page, { style: 'shapes', appearance: 'light' });
  await setDocument(page, showcaseMd);
  const reverseVisual = await page.evaluate(async () => {
    const editor = document.getElementById('markdown-editor');
    editor.setSelectionRange(0, 0);
    const slab14 = document.querySelector('#visual-stage-container .exhibition-slab[data-stage-no="14"]');
    const bodyEl = slab14 ? (slab14.querySelector('p') || slab14) : null;
    if (!bodyEl) return { ok: false };
    bodyEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r => { setTimeout(r, 100); });
    const caretPos = editor.selectionStart;
    const expectedPos = editor.value.indexOf('## 14.');
    return { ok: caretPos === expectedPos && editor.scrollTop > 0, caretPos, expectedPos, editorScrollTop: Math.round(editor.scrollTop) };
  });
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  const reverseCanvas = await page.evaluate(() => {
    const editor = document.getElementById('markdown-editor');
    editor.setSelectionRange(0, 0);
    const slab13 = document.querySelector('#visual-stage-container .exhibition-slab[data-stage-no="13"]');
    if (slab13) slab13.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return editor.selectionStart === 0;
  });
  record('TC-WORKSPACE-015', reverseFast.ok && reverseVisual.ok && reverseCanvas && page.consoleErrors.length === 0,
    JSON.stringify({ reverseFast, reverseVisual, reverseCanvas }));
  await page.context().close();
}

// TC-WORKSPACE-020 スタイルバーは Visualモードのときだけ表示する（FR-MERMAID-002, DD-WORKSPACE-070）
// TC-MERMAID-015: 構文エラーの図を描いても、Mermaid のエラーの図が body に残らない（DD-MERMAID-030）

async function testStyleBar(browser) {
  const page = await openStagePage(browser);
  await setDocument(page, fs.readFileSync(SAMPLE, 'utf8'));
  const barState = () => page.evaluate(() => {
    const bar = document.getElementById('style-bar');
    const workspace = document.getElementById('workspace-main');
    return {
      visual: state.isVisualMode,
      style: state.infographicStyle,
      barShown: getComputedStyle(bar).display !== 'none',
      workspaceTop: Math.round(workspace.getBoundingClientRect().top)
    };
  });
  const initialVisual = await barState();
  // Visualモードでスタイルを押しても、モードは Visualモードのまま
  await selectVisualStyle(page, 'cards');
  await waitRendered(page);
  const styled = await barState();
  await page.click('#btn-mode-fast');
  await waitRendered(page);
  const backToFast = await barState();
  // 高速モードからキーボードの 3 でスタイルを選ぶと、Visualモードに切り替わり、スタイルバーが現れる（ランキング 3 位: cards）
  await page.locator('#btn-mode-fast').focus();
  await page.keyboard.press('3');
  await waitRendered(page);
  const byKey = await barState();
  // 狭い幅（360px・412px・768px）でスタイルバーに横スクロールが出ず、プルダウン・色見本・アイコンになること（#406）
  const inspectMobileBar = () => page.evaluate(() => {
    const bar = document.getElementById('style-bar');
    const vis = el => !!el && getComputedStyle(el).display !== 'none';
    return {
      barScroll: bar ? bar.scrollWidth : 9999,
      barClient: bar ? bar.clientWidth : 0,
      pillsHidden: !vis(document.querySelector('#style-bar .pill-container')),
      mobileStyleShown: vis(document.getElementById('btn-mobile-style')),
      toneNameHidden: !vis(document.getElementById('active-tone-name')),
      layoutNameHidden: !vis(document.getElementById('active-layout-name')),
      layoutIconShown: vis(document.getElementById('active-layout-icon'))
    };
  });
  await page.setViewportSize({ width: 360, height: 844 });
  const mob360 = await inspectMobileBar();
  await captureShot(page, 'mobile-stylebar-360.png');
  await page.click('#btn-mobile-style');
  const styleMenuOpened = await page.evaluate(() => !document.getElementById('mobile-style-menu').classList.contains('hidden'));
  await page.keyboard.press('Escape');
  const styleMenuEscaped = await page.evaluate(() => document.getElementById('mobile-style-menu').classList.contains('hidden') && document.activeElement?.id === 'btn-mobile-style');
  await page.click('#btn-mobile-style');
  await page.click('#mobile-style-menu [data-mobile-style="editorial"]');
  await waitRendered(page);
  const mobStyled = await page.evaluate(() => ({
    style: state.infographicStyle,
    label: document.getElementById('mobile-style-name')?.textContent?.trim()
  }));
  await page.setViewportSize({ width: 412, height: 915 });
  const mob412 = await inspectMobileBar();
  await page.setViewportSize({ width: 768, height: 1024 });
  const mob768 = await inspectMobileBar();
  await page.setViewportSize({ width: 1440, height: 900 });
  record('TC-WORKSPACE-020', initialVisual.visual && initialVisual.style === 'minimalism' && initialVisual.barShown
    && styled.visual && styled.style === 'cards' && styled.barShown
    && !backToFast.visual && !backToFast.barShown && initialVisual.workspaceTop > backToFast.workspaceTop
    && byKey.visual && byKey.style === 'cards' && byKey.barShown
    && mob360.barScroll <= mob360.barClient && mob360.pillsHidden && mob360.mobileStyleShown
    && mob360.toneNameHidden && mob360.layoutNameHidden && mob360.layoutIconShown
    && styleMenuOpened && styleMenuEscaped
    && mobStyled.style === 'editorial' && Boolean(mobStyled.label)
    && mob412.barScroll <= mob412.barClient
    && mob768.barScroll <= mob768.barClient
    && page.consoleErrors.length === 0,
  JSON.stringify({ initialVisual, styled, backToFast, byKey, mob360, styleMenuOpened, styleMenuEscaped, mobStyled, mob412, mob768, errors: page.consoleErrors }));

  // TC-WORKSPACE-021 トーン刷新とその他メニュー化（#221）＋案 B 見本の Light / Dark 連動
  await page.click('#btn-tone-menu');
  const toneMenuInfo = await page.evaluate(() => {
    const menu = document.getElementById('tone-menu');
    const items = menu ? Array.from(menu.querySelectorAll('.tone-menu-item')) : [];
    const coralStrip = menu?.querySelector('.tone-menu-item[data-tone-id="coral-shallows"] .tone-swatch-strip');
    const coralChips = coralStrip ? Array.from(coralStrip.querySelectorAll('.tone-swatch-chip')).map(el => el.textContent?.trim()) : [];
    return {
      opened: !!menu && !menu.classList.contains('hidden'),
      itemCount: items.length,
      firstFiveIds: items.slice(0, 5).map(el => el.getAttribute('data-tone-id')),
      swatchCount: document.querySelectorAll('#active-tone-swatches .tone-swatch-chip').length,
      coralChips,
      lightBg: coralStrip ? getComputedStyle(coralStrip).backgroundColor : ''
    };
  });
  await page.click('.tone-menu-item[data-tone-id="matcha-wagashi"]');
  await waitRendered(page);
  const afterTone = await page.evaluate(() => {
    const wrap = document.querySelector('#visual-stage-container .exhibition-wrap');
    const c1 = wrap ? getComputedStyle(wrap).getPropertyValue('--vs-c1').trim().toLowerCase() : '';
    const toneName = document.getElementById('active-tone-name')?.textContent?.trim() || '';
    const settingsBtnText = document.getElementById('btn-open-settings')?.textContent?.trim() || '';
    const oldPaletteCount = document.querySelectorAll('.palette-option-btn, #active-palette-name').length;
    const hasFormatToggle = !!document.getElementById('setting-format-on-load');
    return { c1, toneName, settingsBtnText, oldPaletteCount, hasFormatToggle };
  });
  // Dark モード切替時にメニュー見本の背景色も Dark 用へ連動すること
  await page.click('#btn-theme-toggle');
  await waitRendered(page);
  const darkMenuBg = await page.evaluate(() => {
    const coralStrip = document.querySelector('#tone-menu .tone-menu-item[data-tone-id="coral-shallows"] .tone-swatch-strip');
    return coralStrip ? getComputedStyle(coralStrip).backgroundColor : '';
  });
  await page.click('#btn-theme-toggle');
  await waitRendered(page);
  // 既定のスタイル準拠に戻す
  await page.click('#btn-tone-menu');
  await page.click('.tone-menu-item[data-tone-id="default"]');
  await waitRendered(page);
  const diag41Ok = toneMenuInfo.opened && toneMenuInfo.itemCount === 38 && toneMenuInfo.swatchCount === 4
    && JSON.stringify(toneMenuInfo.firstFiveIds) === JSON.stringify(['default', 'coral-shallows', 'cotton-candy', 'morning-window', 'spring-mist'])
    && JSON.stringify(toneMenuInfo.coralChips) === JSON.stringify(['A', 'B', 'C', 'D', 'G', 'H', 'I'])
    && toneMenuInfo.lightBg !== darkMenuBg && Boolean(darkMenuBg)
    && afterTone.c1 === '#7d9763' && afterTone.toneName === '抹茶と和三盆'
    && afterTone.settingsBtnText === 'その他' && afterTone.oldPaletteCount === 0 && afterTone.hasFormatToggle;
  record('TC-WORKSPACE-021', diag41Ok, JSON.stringify({ toneMenuInfo, darkMenuBg, afterTone }));
  await page.context().close();
}

// ウィンドウのタイトル（TC-WORKSPACE-025）とファイルのドロップ（TC-FILEIO-025、TC-FILEIO-026）

function hasHost(html, targetHost) {
  const urls = html.match(/https?:\/\/[^\s"'<>]+/gi) || [];
  return urls.some(raw => {
    try {
      const host = new URL(raw).hostname.toLowerCase();
      return host === targetHost || host.endsWith(`.${targetHost}`);
    } catch {
      return false;
    }
  });
}

async function testWebAnalytics(browser) {
  // 計測は言語別のページ（/ja/・/en/）で行い、ルートの転送用のページには含めない（FR-WORKSPACE-010, FR-I18N-001）
  const webHtmls = ['ja', 'en'].map(lang => fs.readFileSync(path.join(ROOT_DIR, 'public', lang, 'index.html'), 'utf8'));
  const rootHtml = fs.readFileSync(path.join(ROOT_DIR, 'public', 'index.html'), 'utf8');
  const distHtml = fs.readFileSync(path.join(APP_DIR, 'index.html'), 'utf8');
  const hasGtmInWeb = webHtmls.every(html => html.includes('GTM-KMQ3KLNT') && html.includes("'gtm.start'"))
    && !rootHtml.includes('GTM-KMQ3KLNT') && !hasHost(rootHtml, 'googletagmanager.com');
  const noGtmInDist = !distHtml.includes('GTM-KMQ3KLNT')
    && !distHtml.includes('LUCIVO_WEB_ANALYTICS_START')
    && !hasHost(distHtml, 'googletagmanager.com');

  const srv = await startWebServer();
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  let gtmRequestCount = 0;
  // GTM 外部通信はオフライン環境でも失敗しないよう空応答でモック
  await page.route('https://www.googletagmanager.com/**', route => {
    gtmRequestCount += 1;
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
  await page.goto(`${srv.url}?mode=visual&style=cards&tone=warm`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof renderApp === 'function');
  // スタイルとトーンを切り替えても、E2E (navigator.webdriver=true) およびローカルビルドではカスタムイベントを送らない
  await selectVisualStyle(page, 'editorial');
  await page.click('#btn-tone-menu');
  await page.click('.tone-menu-item[data-tone-id="matcha-wagashi"]');
  const events = await page.evaluate(() => (window.dataLayer || []).filter(item =>
    item && ['design_style_select', 'tone_select', 'present_mode_select'].includes(item.event)
  ));

  // その他（アプリ設定）から計測セクションの表示・リンク・オプトアウト切替を確認
  await page.click('#btn-open-settings');
  const settingsBefore = await page.evaluate(() => {
    const sec = document.getElementById('setting-analytics-section');
    const styleCacheSec = document.getElementById('setting-style-cache-section');
    const toggle = document.getElementById('setting-analytics-enabled');
    const readmeLink = document.getElementById('setting-analytics-readme-link');
    const googleLink = document.getElementById('setting-analytics-google-link');
    let hasGoogleLink = false;
    if (googleLink) {
      try {
        hasGoogleLink = new URL(googleLink.getAttribute('href') || '').hostname === 'policies.google.com';
      } catch {
        hasGoogleLink = false;
      }
    }
    return {
      sectionVisible: !!sec && !sec.hidden && getComputedStyle(sec).display !== 'none',
      styleCacheHidden: !!styleCacheSec && styleCacheSec.hidden === true && getComputedStyle(styleCacheSec).display === 'none',
      checked: !!toggle && toggle.checked,
      hasReadmeLink: !!readmeLink && (readmeLink.getAttribute('href') || '').includes('README'),
      hasGoogleLink
    };
  });
  await page.click('#setting-analytics-enabled');
  const optOutStored = await page.evaluate(() => ({
    stored: window.localStorage.getItem('lucivo-analytics-opt-out'),
    gaDisabled: window['ga-disable-G-WJ131YM4CX'] === true
  }));

  // リロード前は E2E（http://127.0.0.1・navigator.webdriver=true）のため初回読み込み時点から GTM リクエストが発生しないこと
  const gtmCountBeforeReload = gtmRequestCount;
  const noGtmOnLocalE2e = gtmCountBeforeReload === 0;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof renderApp === 'function');
  const afterReload = await page.evaluate(() => ({
    hasDataLayer: typeof window.dataLayer !== 'undefined',
    gaDisabled: window['ga-disable-G-WJ131YM4CX'] === true
  }));
  const noGtmAfterOptOut = gtmRequestCount === 0 && !afterReload.hasDataLayer && afterReload.gaDisabled;
  // TC-WORKSPACE-043: Web 版「Lucivo について」モーダル（広い画面・狭い画面・英語切替・サードパーティライセンス到達）
  await page.click('#btn-open-settings');
  await page.click('#btn-open-about');
  const webAbout = await page.evaluate(async () => {
    const aboutOpen = !document.getElementById('about-modal').classList.contains('hidden');
    const settingsClosed = document.getElementById('settings-modal').classList.contains('hidden');
    const versionText = (document.getElementById('about-version')?.textContent || '').trim();
    const tpHref = document.getElementById('about-third-party-link')?.getAttribute('href') || '';
    const tpRes = await fetch(tpHref).catch(() => null);
    const hasLinks = ['#about-license-link', '#about-readme-link', '#about-issues-link', '#about-security-link']
      .every(sel => !!document.querySelector(sel));
    return { aboutOpen, settingsClosed, versionOk: versionText.length > 0, tpHref, tpOk: !!tpRes && tpRes.ok, hasLinks };
  });
  await page.keyboard.press('Escape');
  const webAboutClosedByEsc = await page.evaluate(() => document.getElementById('about-modal').classList.contains('hidden'));

  // 狭い画面の「その他」メニューから開き、英語切替も確認
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#btn-more-menu');
  await page.click('#menu-more-about');
  const narrowAboutEn = await page.evaluate(() => {
    const opened = !document.getElementById('about-modal').classList.contains('hidden');
    window.LucivoI18n.setLang('en');
    const enTitle = (document.getElementById('about-modal-title')?.textContent || '').trim();
    return { opened, enTitle };
  });

  await ctx.close();
  if (typeof srv.close === 'function') await srv.close();
  else if (srv.server) await new Promise(r => srv.server.close(r));

  // スタンドアロン版（file://）では計測設定セクション自体を非表示にし、「Lucivo について」モーダルは開けること
  const distCtx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const distPage = await distCtx.newPage();
  await distPage.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await distPage.waitForFunction(() => typeof renderApp === 'function');
  await distPage.click('#btn-open-settings');
  const distAnalyticsHidden = await distPage.evaluate(() => {
    const sec = document.getElementById('setting-analytics-section');
    const styleCacheSec = document.getElementById('setting-style-cache-section');
    return !!sec && sec.hidden === true && getComputedStyle(sec).display === 'none'
      && !!styleCacheSec && styleCacheSec.hidden === true && getComputedStyle(styleCacheSec).display === 'none';
  });
  await distPage.click('#btn-open-about');
  const distAbout = await distPage.evaluate(() => ({
    aboutOpen: !document.getElementById('about-modal').classList.contains('hidden'),
    tpHref: document.getElementById('about-third-party-link')?.getAttribute('href') || ''
  }));
  const distTpExists = fs.existsSync(path.join(APP_DIR, 'THIRD_PARTY_LICENSES.txt'));
  await distCtx.close();

  const optOutOk = settingsBefore.sectionVisible
    && settingsBefore.styleCacheHidden
    && settingsBefore.checked
    && settingsBefore.hasReadmeLink
    && settingsBefore.hasGoogleLink
    && optOutStored.stored === '1'
    && optOutStored.gaDisabled
    && noGtmOnLocalE2e
    && noGtmAfterOptOut
    && distAnalyticsHidden;

  record('TC-WORKSPACE-040',
    hasGtmInWeb && noGtmInDist && events.length === 0 && optOutOk && errors.length === 0,
    JSON.stringify({ hasGtmInWeb, noGtmInDist, eventsCount: events.length, gtmRequestCount, noGtmOnLocalE2e, optOutOk, settingsBefore, optOutStored, afterReload, distAnalyticsHidden, errors }));

  const aboutOk = webAbout.aboutOpen
    && webAbout.settingsClosed
    && webAbout.versionOk
    && webAbout.tpHref === '../THIRD_PARTY_LICENSES.txt'
    && webAbout.tpOk
    && webAbout.hasLinks
    && webAboutClosedByEsc
    && narrowAboutEn.opened
    && narrowAboutEn.enTitle === 'About Lucivo'
    && distAbout.aboutOpen
    && distAbout.tpHref === './THIRD_PARTY_LICENSES.txt'
    && distTpExists;
  record('TC-WORKSPACE-043', aboutOk && errors.length === 0,
    JSON.stringify({ webAbout, webAboutClosedByEsc, narrowAboutEn, distAbout, distTpExists, errors }));
}


// TC-WORKSPACE-022, 034, 016: 狭い画面のヘッダー・Web 版の更新確認非表示・Split 境目ドラッグ（#88, #89, #82）
async function testResponsiveAndWebUi(browser) {
  // TC-WORKSPACE-022: 狭い画面（390px / 768px）ではみ出しなし・初期表示 Canvas・メニュー統合
  const narrowCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const narrowPage = await narrowCtx.newPage();
  await narrowPage.goto(APP_URL);
  await narrowPage.waitForFunction(() => typeof renderApp === 'function');
  const mobileInit = await narrowPage.evaluate(() => {
    const vis = id => {
      const el = document.getElementById(id);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none';
    };
    const mark = document.querySelector('.brand-mark-light');
    const full = document.querySelector('.brand-logo-light');
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      viewMode: state.viewMode,
      editorHidden: document.getElementById('pane-editor').classList.contains('hidden'),
      markVisible: !!(mark && getComputedStyle(mark).display !== 'none'),
      fullHidden: !!(full && getComputedStyle(full).display === 'none'),
      mobileFile: vis('btn-mobile-file'),
      mobileView: vis('btn-mobile-view'),
      stageShow: vis('btn-stage-show'),
      presentMenu: vis('btn-present-menu'),
      moreMenu: vis('btn-more-menu'),
      help: vis('btn-header-help'),
      desktopFileHidden: !vis('btn-file-menu'),
      desktopSaveHidden: !vis('btn-save-menu'),
      desktopSettingsHidden: !vis('btn-open-settings')
    };
  });
  await narrowPage.click('#btn-present-menu');
  const presentOpened = await narrowPage.evaluate(() => ({
    menuOpen: !document.getElementById('present-menu').classList.contains('hidden'),
    hasStage: !!document.getElementById('menu-present-stage')
  }));
  await narrowPage.click('#btn-more-menu');
  const moreHasUpdateOnFile = await narrowPage.evaluate(() => {
    const item = document.getElementById('menu-more-update');
    return !document.getElementById('more-menu').classList.contains('hidden') && !item.classList.contains('hidden');
  });
  await captureShot(narrowPage, 'mobile-header-390.png');
  await narrowPage.setViewportSize({ width: 375, height: 844 });
  const narrow375Ok = await narrowPage.evaluate(() => {
    const help = document.getElementById('btn-header-help');
    return document.documentElement.scrollWidth <= window.innerWidth
      && !!help && help.getBoundingClientRect().right <= window.innerWidth;
  });
  await narrowPage.setViewportSize({ width: 360, height: 844 });
  const narrow360JaOk = await narrowPage.evaluate(() => {
    const help = document.getElementById('btn-header-help');
    return document.documentElement.scrollWidth <= window.innerWidth
      && !!help && help.getBoundingClientRect().right <= window.innerWidth;
  });
  await captureShot(narrowPage, 'mobile-header-360.png');
  await narrowPage.setViewportSize({ width: 390, height: 844 });
  await narrowPage.click('#btn-mobile-file');
  const mobileMenuSamples = await narrowPage.evaluate(() =>
    Array.from(document.querySelectorAll('#mobile-file-menu [data-mobile-sample]'))
      .filter(el => !el.closest('.file-menu-submenu.hidden'))
      .map(el => el.getAttribute('data-mobile-sample'))
  );
  const mobileSubmenuCount = await narrowPage.evaluate(() =>
    document.querySelectorAll('#mobile-menu-sample-notation-extra-submenu [data-mobile-sample]').length
  );
  const mobileSampleOrderOk = JSON.stringify(mobileMenuSamples) === JSON.stringify([
    'menu-sample-visual',
    'menu-sample-notation',
    'menu-sample-museum-walk',
    'menu-sample-color-museum',
    'menu-sample-print',
    'menu-sample-structurizr'
  ]) && !!await narrowPage.$('#mobile-menu-sample-notation-extra-group') && mobileSubmenuCount === 17;
  const mobileColorMuseumTargetOk = await narrowPage.evaluate(() => {
    const btn = document.querySelector('#mobile-file-menu [data-mobile-sample="menu-sample-color-museum"]');
    const target = document.getElementById('menu-sample-color-museum');
    return !!btn && !!target && target.getAttribute('data-sample-file') === 'color-museum-sample.md';
  });
  await narrowPage.click('[data-mobile-sample="menu-sample-print"]');
  await narrowPage.waitForFunction(() => document.title === 'print-sample.md - Lucivo', null, { timeout: 10000 });
  await narrowPage.setViewportSize({ width: 390, height: 320 });
  await narrowPage.click('#btn-mobile-file');
  const mobileMenuScrollable = await narrowPage.evaluate(() => {
    const m = document.getElementById('mobile-file-menu');
    return !!m && getComputedStyle(m).overflowY === 'auto' && m.scrollHeight > m.clientHeight;
  });
  await narrowPage.setViewportSize({ width: 390, height: 844 });
  await narrowPage.click('[data-mobile-sample="menu-sample-notation"]');
  await narrowPage.waitForFunction(() => document.title === 'notation_sample.md - Lucivo', null, { timeout: 10000 });
  await narrowPage.click('#btn-mobile-view');
  await narrowPage.click('[data-mobile-view-mode="editor"]');
  const mobileEditorBtns = await narrowPage.evaluate(() => ({
    viewMode: state.viewMode,
    lockVisible: !document.getElementById('editor-lock').classList.contains('hidden'),
    testCacheHidden: getComputedStyle(document.getElementById('btn-test-cache')).display === 'none',
    testErrHidden: getComputedStyle(document.getElementById('btn-test-err')).display === 'none'
  }));
  await narrowPage.setViewportSize({ width: 768, height: 1024 });
  const tabletOverflow = await narrowPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  await narrowCtx.close();

  // 中間幅（1024px〜1279px）と広い画面（1280px）の検証（#408）
  const midCtx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const midPage = await midCtx.newPage();
  await midPage.goto(APP_URL);
  await midPage.waitForFunction(() => typeof renderApp === 'function');
  const checkHeaderLayout = () => midPage.evaluate(() => {
    const vis = id => {
      const el = document.getElementById(id);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none';
    };
    const help = document.getElementById('btn-header-help');
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      helpRight: help ? help.getBoundingClientRect().right : 99999,
      fileBtn: vis('btn-file-menu'),
      saveBtn: vis('btn-save-menu'),
      desktopView: vis('desktop-view-pills'),
      stageShow: vis('btn-stage-show'),
      moreBtn: vis('btn-more-menu'),
      helpBtn: vis('btn-header-help'),
      settingsBtn: vis('btn-open-settings'),
      animBtn: vis('btn-toggle-animation'),
      yamlBtn: vis('btn-front-matter'),
      themeBtn: vis('btn-theme-toggle'),
      langWrap: vis('header-lang-wrap'),
      updateWrap: vis('header-update-wrap')
    };
  });
  const mid1024Ja = await checkHeaderLayout();
  await captureShot(midPage, 'tablet-header-1024.png');
  await midPage.setViewportSize({ width: 1100, height: 768 });
  const mid1100Ja = await checkHeaderLayout();
  await midPage.setViewportSize({ width: 1280, height: 800 });
  const wide1280Ja = await checkHeaderLayout();
  await captureShot(midPage, 'desktop-header-1280.png');
  // 英語表示でも 360px / 1024px / 1280px で収まることを確かめる
  await midPage.click('#btn-lang-menu');
  await midPage.click('#menu-lang-en');
  const wide1280En = await checkHeaderLayout();
  await midPage.setViewportSize({ width: 1024, height: 768 });
  const mid1024En = await checkHeaderLayout();
  await midPage.setViewportSize({ width: 360, height: 844 });
  const narrow360En = await midPage.evaluate(() => {
    const help = document.getElementById('btn-header-help');
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      helpRight: help ? help.getBoundingClientRect().right : 99999
    };
  });
  const narrow360EnOk = narrow360En.scrollWidth <= narrow360En.innerWidth && narrow360En.helpRight <= narrow360En.innerWidth;
  await midCtx.close();

  const isMidOk = s => s.scrollWidth <= s.innerWidth && s.helpRight <= s.innerWidth
    && s.fileBtn && s.saveBtn && s.desktopView && s.stageShow && s.moreBtn && s.helpBtn
    && !s.settingsBtn && !s.animBtn && !s.yamlBtn && !s.themeBtn && !s.langWrap && !s.updateWrap;
  const isWideOk = s => s.scrollWidth <= s.innerWidth && s.helpRight <= s.innerWidth
    && s.fileBtn && s.saveBtn && s.desktopView && s.stageShow && !s.moreBtn && s.helpBtn
    && s.settingsBtn && s.animBtn && s.yamlBtn && s.themeBtn && s.langWrap && s.updateWrap;

  record('TC-WORKSPACE-022',
    mobileInit.scrollWidth <= mobileInit.innerWidth
    && mobileInit.viewMode === 'canvas' && mobileInit.editorHidden
    && mobileInit.markVisible && mobileInit.fullHidden
    && mobileInit.mobileFile && mobileInit.mobileView && mobileInit.stageShow
    && mobileInit.presentMenu && mobileInit.moreMenu && mobileInit.help
    && mobileInit.desktopFileHidden && mobileInit.desktopSaveHidden && mobileInit.desktopSettingsHidden
    && presentOpened.menuOpen && presentOpened.hasStage
    && moreHasUpdateOnFile
    && mobileEditorBtns.viewMode === 'editor' && mobileEditorBtns.lockVisible
    && mobileEditorBtns.testCacheHidden && mobileEditorBtns.testErrHidden
    && mobileSampleOrderOk && mobileColorMuseumTargetOk && mobileMenuScrollable
    && narrow375Ok && narrow360JaOk && narrow360EnOk && tabletOverflow
    && isMidOk(mid1024Ja) && isMidOk(mid1100Ja) && isMidOk(mid1024En)
    && isWideOk(wide1280Ja) && isWideOk(wide1280En),
    JSON.stringify({
      mobileInit, presentOpened, moreHasUpdateOnFile, mobileEditorBtns,
      mobileSampleOrderOk, mobileColorMuseumTargetOk, mobileMenuScrollable,
      narrow375Ok, narrow360JaOk, narrow360En, tabletOverflow,
      mid1024Ja, mid1100Ja, mid1024En, wide1280Ja, wide1280En
    })
  );

  // TC-WORKSPACE-034: Web 版（http://）では「最新版確認」ボタン・起動時案内の「更新を確認」を出さない
  const http = require('http');
  const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
  const server = http.createServer((req, res) => {
    const rel = ((req.url || '/').split('?')[0].replace(/^\/+/, '')) || 'index.html';
    const fp = path.join(APP_DIR, decodeURIComponent(rel));
    if (!fp.startsWith(APP_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404); res.end('Not found'); return;
    }
    res.writeHead(200, { 'Content-Type': mime[path.extname(fp)] || 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const webCtx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const webPage = await webCtx.newPage();
  await webPage.goto(`http://127.0.0.1:${port}/`);
  await webPage.waitForFunction(() => typeof renderApp === 'function');
  const webWide = await webPage.evaluate(() => {
    const headerWrap = document.getElementById('header-update-wrap');
    const guideBtn = document.querySelector('.btn-check-update');
    const guideResult = document.querySelector('.update-check-result');
    const latestP = document.querySelector('.empty-guide-latest');
    const latestLink = latestP ? latestP.querySelector('a') : null;
    return {
      headerUpdateHidden: !!headerWrap && getComputedStyle(headerWrap).display === 'none',
      guideUpdateBtnHidden: !!guideBtn && getComputedStyle(guideBtn).display === 'none',
      guideResultHidden: !!guideResult && getComputedStyle(guideResult).display === 'none',
      versionShown: (document.querySelector('.update-check-version')?.textContent || '').trim(),
      latestText: (latestP?.textContent || '').trim(),
      latestHref: latestLink ? latestLink.getAttribute('href') : ''
    };
  });
  await webPage.setViewportSize({ width: 390, height: 844 });
  const webNarrow = await webPage.evaluate(() => {
    const moreUpdate = document.getElementById('menu-more-update');
    return {
      moreUpdateHidden: !!moreUpdate && getComputedStyle(moreUpdate).display === 'none'
    };
  });
  await webCtx.close();
  server.close();
  record('TC-WORKSPACE-034',
    webWide.headerUpdateHidden && webWide.guideUpdateBtnHidden && webWide.guideResultHidden
    && webWide.versionShown.length > 0 && /^スタンドアロン版はこちら/.test(webWide.latestText)
    && webWide.latestHref === 'https://github.com/prankster-freedom/Lucivo/releases'
    && webNarrow.moreUpdateHidden,
    JSON.stringify({ webWide, webNarrow })
  );

  // TC-WORKSPACE-023: スマホ幅（390px）の Visualモードで、見出し・図の操作バー・右下の表示が崩れない（#152）
  const phoneServer = await startWebServer();
  try {
    const phonePage = await openWebPageWithSample(browser, phoneServer);
    await phonePage.setViewportSize({ width: 390, height: 844 });
    await phonePage.evaluate(() => {
      if (!state.isVisualMode) document.getElementById('btn-visual-mode').click();
      document.querySelector('[data-view-mode="canvas"]').click();
      document.querySelector('#layout-menu [data-layout-id="scroll"]').click();
    });
    await phonePage.waitForFunction(() => document.querySelector('#visual-stage-container .exhibition-diagram-header'), null, { timeout: 15000 });
    await phonePage.waitForTimeout(800);
    const phone = await phonePage.evaluate(() => {
      const slabs = Array.from(document.querySelectorAll('#visual-stage-container .exhibition-slab'));
      // 見出し: STAGE バッジが見出しの文字より上の行にあり、文字がスラブの幅いっぱいに組まれる
      const headings = slabs.map(s => s.querySelector('h2')).filter(h => h && h.querySelector('.exhibition-num-badge')).map(h => {
        const badge = h.querySelector('.exhibition-num-badge').getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(h);
        const textRects = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.top >= badge.bottom - 1);
        const slabRect = h.closest('.exhibition-slab').getBoundingClientRect();
        return { badgeAbove: textRects.length > 0, textLeft: textRects.length ? Math.min(...textRects.map(r => r.left)) - slabRect.left : -1 };
      });
      // 操作バー: ボタンがカードの右端を超えない
      const bars = slabs.map(s => ({ s, header: s.querySelector('.exhibition-diagram-header') })).filter(x => x.header).map(({ s, header }) => {
        const card = header.closest('.exhibition-diagram-card').getBoundingClientRect();
        const rights = Array.from(header.querySelectorAll('button')).map(b => b.getBoundingClientRect().right);
        return Math.round(Math.max(...rights) - card.right);
      });
      const tele = document.getElementById('telemetry-pill').getBoundingClientRect();
      return { headingCount: headings.length, headingsOk: headings.every(h => h.badgeAbove && h.textLeft < 40), bars, teleWidth: Math.round(tele.width), docOverflow: document.documentElement.scrollWidth - innerWidth };
    });
    await captureShot(phonePage, 'mobile-visual-390.png');
    record('TC-WORKSPACE-023', phone.headingCount >= 10 && phone.headingsOk && phone.bars.length >= 3 && phone.bars.every(o => o <= 0) && phone.teleWidth <= 40 && phone.docOverflow <= 0, JSON.stringify(phone));
    await phonePage.context().close();
  } finally {
    phoneServer.close();
  }

  // TC-WORKSPACE-016: Split 表示で境目をドラッグして幅比率を変更・20〜80% クランプ・リロード復元（#82）
  const splitCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const splitPage = await splitCtx.newPage();
  await splitPage.goto(APP_URL);
  await splitPage.waitForFunction(() => typeof renderApp === 'function');
  const beforeSplit = await splitPage.evaluate(() => ({
    resizerVisible: !document.getElementById('split-resizer').classList.contains('hidden'),
    editorWidth: document.getElementById('pane-editor').getBoundingClientRect().width
  }));
  const box = await splitPage.locator('#split-resizer').boundingBox();
  await splitPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await splitPage.mouse.down();
  await splitPage.mouse.move(box.x + 250, box.y + box.height / 2, { steps: 5 });
  await splitPage.mouse.up();
  const afterDrag = await splitPage.evaluate(() => ({
    editorWidth: document.getElementById('pane-editor').getBoundingClientRect().width,
    pct: localStorage.getItem('lucivo:splitRatio')
  }));
  // 20〜80% クランプ確認（右端近くへドラッグしても 80% を超えない）
  const box2 = await splitPage.locator('#split-resizer').boundingBox();
  await splitPage.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2);
  await splitPage.mouse.down();
  await splitPage.mouse.move(1400, box2.y + box2.height / 2, { steps: 4 });
  await splitPage.mouse.up();
  const clamped = await splitPage.evaluate(() => localStorage.getItem('lucivo:splitRatio'));
  // 適度な比率へ戻してからリロードで復元確認
  await splitPage.evaluate(() => localStorage.setItem('lucivo:splitRatio', '55'));
  await splitPage.reload();
  await splitPage.waitForFunction(() => typeof renderApp === 'function');
  const afterReload = await splitPage.evaluate(() => ({
    pctVar: document.getElementById('pane-editor').style.getPropertyValue('--split-editor-pct'),
    editorWidth: document.getElementById('pane-editor').getBoundingClientRect().width
  }));
  await splitPage.click('[data-view-mode="canvas"]');
  const resizerHiddenInCanvas = await splitPage.evaluate(() => document.getElementById('split-resizer').classList.contains('hidden'));
  await splitCtx.close();
  record('TC-WORKSPACE-016',
    beforeSplit.resizerVisible
    && afterDrag.editorWidth > beforeSplit.editorWidth + 150
    && parseFloat(clamped) === 80
    && afterReload.pctVar === '55%'
    && afterReload.editorWidth > 700
    && resizerHiddenInCanvas,
    JSON.stringify({ beforeSplit, afterDrag, clamped, afterReload, resizerHiddenInCanvas })
  );
}

// TC-WORKSPACE-024 操作系のディテール（#200, DTP-006）。キーボードの輪郭・メニューの開き方・押下・選択色・スクロールバー

async function testInteractionDetails(browser) {
  const page = await openApp(browser, { mode: 'fast' });
  await waitRendered(page);
  await loadSample(page);
  // 1. outline を消したまま代わりの輪郭を持たない :focus-visible の定義がない（境目のつまみは ::after のアクセントの線で示すため除く）
  const bareFocus = await page.evaluate(() => {
    const out = [];
    const walk = rules => Array.from(rules).forEach(r => {
      if (r.cssRules && !r.selectorText) walk(r.cssRules);
      else if (r.selectorText && r.selectorText.includes(':focus-visible') && r.style.outlineStyle === 'none'
        && !/split-resizer/.test(r.selectorText)) out.push(r.selectorText);
    });
    Array.from(document.styleSheets).forEach(s => { try { walk(s.cssRules); } catch (e) { /* 別オリジン */ } });
    return out;
  });
  // 2. メニューを開くと、押したボタンの側から開く（不透明度と拡大の遷移）。キーボードで移った項目に内側の輪郭が出る
  // 開いた直後の遷移を取りこぼさないよう、ボタンの処理と同じく hidden を外した同じタスクの中で調べる
  const openMenu = () => page.evaluate(() => {
    const m = document.getElementById('file-menu');
    // 閉じた状態（display: none）のスタイルを確定させてから開く
    m.classList.add('hidden');
    void getComputedStyle(m).display;
    m.classList.remove('hidden');
    const props = m.getAnimations().map(a => a.transitionProperty);
    return { props, origin: getComputedStyle(m).transformOrigin, right: getComputedStyle(document.getElementById('more-menu')).transformOrigin };
  });
  const menu = await openMenu();
  // キーボードの Tab 操作でメニュー先頭の項目へ移ると Chromium・Safari 双方で :focus-visible になる
  await page.evaluate(() => document.getElementById('btn-file-menu').focus());
  await page.keyboard.press('Tab');
  const ring = await page.evaluate(() => {
    const el = document.activeElement;
    const s = getComputedStyle(el);
    return { cls: el.className, visible: el.matches(':focus-visible'), style: s.outlineStyle, width: s.outlineWidth, offset: s.outlineOffset, color: s.outlineColor, accent: getComputedStyle(document.body).getPropertyValue('--accent').trim() };
  });
  const closeMenus = () => page.evaluate(() => document.querySelectorAll('.file-menu').forEach(m => m.classList.add('hidden')));
  await closeMenus();
  // 動きを減らす設定では、メニューは遷移なしで開く
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const stillProps = (await openMenu()).props.length;
  await closeMenus();
  await page.emulateMedia({ reducedMotion: null });
  // 3. 押した瞬間にわずかに沈む
  const pill = page.locator('.pill-btn').first();
  const box = await pill.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // 押した直後は遷移（0.15s）の途中のため、沈み切るのを待つ。遅い CI では固定待ち（300ms）の後も
  // 遷移の途中（0.972 など）を読むことがあったため、期待する状態への遷移を待つ（上限 3s。届かなければ下の判定で不合格）
  await pill.evaluate(el => new Promise(resolve => {
    const until = performance.now() + 3000;
    const tick = () => (getComputedStyle(el).scale === '0.97' || performance.now() > until) ? resolve() : requestAnimationFrame(tick);
    tick();
  }));
  const pressed = await pill.evaluate(el => getComputedStyle(el).scale);
  await page.mouse.up();
  // 4. 選択色とスクロールバー（高速モードと Visualモード）
  const paint = mode => page.evaluate(m => {
    const p = document.querySelector(m === 'visual' ? '#visual-stage-container .exhibition-slab p' : '#standard-doc-container p');
    const sel = getComputedStyle(p, '::selection').backgroundColor;
    return { sel, scrollbar: getComputedStyle(document.body).scrollbarColor, width: getComputedStyle(document.getElementById('preview-scroll')).scrollbarWidth };
  }, mode);
  await setMode(page, { style: 'std', appearance: 'light' });
  const fast = await paint('std');
  await setMode(page, { style: 'shapes', appearance: 'dark' });
  const visual = await paint('visual');
  const defaultBlue = /rgba?\(0, 120, 215|rgb\(51, 144, 255|rgb\(173, 214, 255/;
  const ok = bareFocus.length === 0
    && menu.props.includes('opacity') && menu.props.includes('scale') && /^0(%|px) 0(%|px)/.test(menu.origin) && /^100% 0(%|px)/.test(menu.right)
    && /file-menu-item/.test(ring.cls) && ring.visible && ring.style === 'solid' && ring.width === '2px' && ring.offset === '-2px'
    && stillProps === 0 && pressed === '0.97'
    && !defaultBlue.test(fast.sel) && fast.sel !== visual.sel && /rgb\(131, 145, 166\)/.test(fast.scrollbar) && /rgb\(100, 116, 139\)/.test(visual.scrollbar)
    && fast.width === 'thin' && page.consoleErrors.length === 0;
  record('TC-WORKSPACE-024', ok, JSON.stringify({ bareFocus, menu, ring, stillProps, pressed, fast, visual, errors: page.consoleErrors }));
  await page.close();
}

async function testEditorHighlightAndColorPicker(browser) {
  const page = await openApp(browser, { mode: 'fast' });
  await waitRendered(page);
  await setMode(page, { style: 'std', appearance: 'light' });

  const sampleMd = '# 見出し\n**太字** `code` [link](https://example.com) #2563EB\n```js\nconst x = 1;\n```\n';
  await page.fill('#markdown-editor', sampleMd);
  await page.waitForFunction(() => {
    const bd = document.getElementById('markdown-editor-backdrop');
    return bd && bd.querySelector('.ed-hl-heading') && bd.querySelector('.ed-hl-color');
  }, null, { timeout: 5000 });

  const hlCheck = await page.evaluate(() => {
    const ed = document.getElementById('markdown-editor');
    const bd = document.getElementById('markdown-editor-backdrop');
    return {
      textMatch: bd.textContent === ed.value,
      heading: Boolean(bd.querySelector('.ed-hl-heading')),
      strong: Boolean(bd.querySelector('.ed-hl-strong')),
      code: Boolean(bd.querySelector('.ed-hl-code')),
      link: Boolean(bd.querySelector('.ed-hl-link')),
      color: Boolean(bd.querySelector('.ed-hl-color')),
      fence: Boolean(bd.querySelector('.ed-hl-fence')),
      codeLine: Boolean(bd.querySelector('.ed-hl-code-line'))
    };
  });

  // 1. 末尾へ新規カラーコード挿入
  await page.evaluate(() => {
    const ed = document.getElementById('markdown-editor');
    ed.focus();
    ed.setSelectionRange(ed.value.length, ed.value.length);
  });
  await page.click('#btn-editor-color-picker');
  await page.waitForSelector('#editor-color-popover:not(.hidden)');
  await page.click('.editor-color-preset[data-preset-color="#059669"]');
  const afterInsert = await page.evaluate(() => ({
    val: document.getElementById('markdown-editor').value,
    popoverHidden: document.getElementById('editor-color-popover').classList.contains('hidden')
  }));

  // 2. 既存カラーコードの検出と置換
  await page.evaluate(() => {
    const ed = document.getElementById('markdown-editor');
    const pos = ed.value.indexOf('#2563EB') + 3;
    ed.focus();
    ed.setSelectionRange(pos, pos);
  });
  await page.click('#btn-editor-color-picker');
  await page.waitForSelector('#editor-color-popover:not(.hidden)');
  const detectedHex = await page.inputValue('#editor-color-hex');
  await page.fill('#editor-color-hex', '#DC2626');
  await page.click('#btn-color-apply');
  const afterReplace = await page.evaluate(() => document.getElementById('markdown-editor').value);

  // 3. 選択テキストへの文字色装飾とプレビュー反映
  await page.evaluate(() => {
    const ed = document.getElementById('markdown-editor');
    const start = ed.value.indexOf('見出し');
    ed.focus();
    ed.setSelectionRange(start, start + 3);
  });
  await page.click('#btn-editor-color-picker');
  await page.waitForSelector('#editor-color-popover:not(.hidden)');
  await page.click('.editor-color-preset[data-preset-color="#7C3AED"]');
  await page.waitForFunction(() => {
    const span = document.querySelector('#standard-doc-container h1 span');
    return Boolean(span && span.getAttribute('style') && span.getAttribute('style').includes('color'));
  }, null, { timeout: 5000 });
  const afterSpan = await page.evaluate(() => ({
    val: document.getElementById('markdown-editor').value,
    previewText: document.querySelector('#standard-doc-container h1 span')?.textContent || ''
  }));

  // 4. 読み取り専用時の色ピッカー無効化と編集解除後の有効化
  await loadSample(page);
  await page.keyboard.press('Escape');
  const disabledWhenReadOnly = await page.evaluate(() => document.getElementById('btn-editor-color-picker').disabled);
  await page.click('#btn-edit-unlock');
  const enabledAfterUnlock = await page.evaluate(() => !document.getElementById('btn-editor-color-picker').disabled);

  const ok = hlCheck.textMatch && hlCheck.heading && hlCheck.strong && hlCheck.code
    && hlCheck.link && hlCheck.color && hlCheck.fence && hlCheck.codeLine
    && afterInsert.val.endsWith('#059669') && afterInsert.popoverHidden
    && detectedHex === '#2563EB'
    && afterReplace.includes('#DC2626') && !afterReplace.includes('#2563EB')
    && afterSpan.val.includes('<span style="color: #7C3AED">見出し</span>')
    && afterSpan.previewText === '見出し'
    && disabledWhenReadOnly && enabledAfterUnlock
    && page.consoleErrors.length === 0;

  record('TC-WORKSPACE-045', ok, JSON.stringify({
    hlCheck,
    afterInsertPopoverHidden: afterInsert.popoverHidden,
    detectedHex,
    replaced: afterReplace.includes('#DC2626'),
    previewText: afterSpan.previewText,
    disabledWhenReadOnly,
    enabledAfterUnlock,
    errors: page.consoleErrors
  }));
  await page.close();
}

// TC-WORKSPACE-046 スタイルごとの既定の外観（FR-WORKSPACE-004）。選んだスタイルの既定へ切り替わり、手動の切替は次の選択まで保たれる
async function testStyleDefaultAppearance(browser) {
  const page = await openStagePage(browser);
  await setDocument(page, fs.readFileSync(SAMPLE, 'utf8'));
  const appearance = () => page.evaluate(() => ({ state: state.appearance, body: document.body.dataset.appearance }));
  const pick = async style => {
    await selectVisualStyle(page, style);
    await waitRendered(page);
    return appearance();
  };
  const initial = await appearance();
  const results = {};
  for (const style of ['glassmorphism', 'cyberpunk', 'synthwave', 'japandi', 'cards', 'swiss']) {
    results[style] = await pick(style);
  }
  // 手動で Light に切り替えた外観は、同じスタイルを保つ間は残り、次にスタイルを選ぶと既定へ戻る
  await pick('synthwave');
  await page.click('#btn-theme-toggle');
  await waitRendered(page);
  const manualLight = await appearance();
  const backToDark = await pick('cyberpunk');
  // キーボードの 1〜7 でも既定が適用される（順番は VISUAL_STYLE_KEYS 先頭の glassmorphism が 1）
  await page.locator('#btn-mode-fast').focus();
  await page.keyboard.press('2');
  await waitRendered(page);
  const byKey = await page.evaluate(() => ({ style: state.infographicStyle, appearance: state.appearance }));
  const darkStyles = ['glassmorphism', 'cyberpunk', 'synthwave'];
  const ok = initial.state === 'light'
    && Object.entries(results).every(([style, r]) => r.state === (darkStyles.includes(style) ? 'dark' : 'light') && r.body === r.state)
    && manualLight.state === 'light' && backToDark.state === 'dark'
    && byKey.appearance === (darkStyles.includes(byKey.style) ? 'dark' : 'light')
    && page.consoleErrors.length === 0;
  record('TC-WORKSPACE-046', ok, JSON.stringify({ initial, results, manualLight, backToDark, byKey, errors: page.consoleErrors }));
  await page.context().close();
}

module.exports = {
  testEditFollow,
  testStyleBar,
  testStyleDefaultAppearance,
  testWebAnalytics,
  testResponsiveAndWebUi,
  testInteractionDetails,
  testEditorHighlightAndColorPicker
};
