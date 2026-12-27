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
  mockWebSamples,
  openWebPageWithSample,
  isWebKit
} = require('../helpers.cjs');


async function testFileLoading(browser) {
  const page = await openApp(browser, { mode: 'fast' });
  await waitRendered(page);

  // TC-FILEIO-010 起動直後の初期表示とブランドロゴ（Light / Dark 連動）
  const init = await page.evaluate(() => {
    const guideEl = document.querySelector('#standard-doc-container .empty-guide');
    const fav = document.getElementById('app-favicon');
    const hLight = document.querySelector('#header-brand-logo .brand-logo-light');
    const hDark = document.querySelector('#header-brand-logo .brand-logo-dark');
    const gLight = guideEl ? guideEl.querySelector('.empty-guide-logo .brand-logo-light') : null;
    const gDark = guideEl ? guideEl.querySelector('.empty-guide-logo .brand-logo-dark') : null;
    const guideIcons = guideEl ? guideEl.querySelectorAll('.empty-guide-card h4 svg.empty-guide-icon').length : 0;
    const featuredCard = guideEl ? guideEl.querySelector('.empty-guide-card-featured') : null;
    const styleIcons = document.querySelectorAll('#style-bar .info-style-btn svg').length;
    const howto = guideEl ? Array.from(guideEl.querySelectorAll('.empty-guide-howto-item')).map(li => ({ id: li.dataset.howto, icon: !!li.querySelector('svg'), text: li.textContent.trim() })) : [];
    const hasEmoji = /[🎨📋⭕📖⚡🎤💡]/u.test((guideEl ? guideEl.textContent : '') + (document.getElementById('style-bar')?.textContent || ''));
    return {
      editor: document.getElementById('markdown-editor').value,
      guide: !!guideEl,
      hasFastModeDesc: guideEl ? guideEl.textContent.includes('高速モード') : false,
      hasVisualModeDesc: guideEl ? guideEl.textContent.includes('Visualモード') : false,
      hasShowModeDesc: guideEl ? guideEl.textContent.includes('ステージ発表') : false,
      guideIcons,
      howto,
      hasFeaturedCard: !!featuredCard,
      styleIcons,
      hasEmoji,
      fastBtnActive: document.getElementById('btn-mode-fast') ? document.getElementById('btn-mode-fast').classList.contains('is-active') : false,
      favHref: fav ? fav.getAttribute('href') : '',
      headerLightVisible: !!hLight && getComputedStyle(hLight).display !== 'none' && hLight.naturalWidth > 0,
      headerDarkHidden: !!hDark && getComputedStyle(hDark).display === 'none',
      guideLightVisible: !!gLight && getComputedStyle(gLight).display !== 'none' && gLight.naturalWidth > 0,
      guideDarkHidden: !!gDark && getComputedStyle(gDark).display === 'none'
    };
  });
  await page.click('.view-mode-btn[data-view-mode="canvas"]');
  await page.waitForTimeout(200);
  const guideRowTops = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('#standard-doc-container .empty-guide-card'));
    const tops = cards.map(c => Math.round(c.getBoundingClientRect().top));
    return { count: tops.length, sameRow: tops.length === 3 && Math.max(...tops) - Math.min(...tops) <= 4 };
  });
  await page.click('.view-mode-btn[data-view-mode="split"]');
  await page.waitForTimeout(200);
  await page.click('#btn-theme-toggle');
  await waitRendered(page);
  const darkLogo = await page.evaluate(() => {
    const guideEl = document.querySelector('#standard-doc-container .empty-guide');
    const fav = document.getElementById('app-favicon');
    const hLight = document.querySelector('#header-brand-logo .brand-logo-light');
    const hDark = document.querySelector('#header-brand-logo .brand-logo-dark');
    const gLight = guideEl ? guideEl.querySelector('.empty-guide-logo .brand-logo-light') : null;
    const gDark = guideEl ? guideEl.querySelector('.empty-guide-logo .brand-logo-dark') : null;
    return {
      favHref: fav ? fav.getAttribute('href') : '',
      headerDarkVisible: !!hDark && getComputedStyle(hDark).display !== 'none' && hDark.naturalWidth > 0,
      headerLightHidden: !!hLight && getComputedStyle(hLight).display === 'none',
      guideDarkVisible: !!gDark && getComputedStyle(gDark).display !== 'none' && gDark.naturalWidth > 0,
      guideLightHidden: !!gLight && getComputedStyle(gLight).display === 'none'
    };
  });
  await page.click('#btn-theme-toggle');
  await waitRendered(page);
  record('TC-FILEIO-010',
    init.editor === '' && init.guide && init.hasFastModeDesc && init.hasVisualModeDesc && init.hasShowModeDesc
    && init.guideIcons === 3 && init.hasFeaturedCard && init.styleIcons === VISUAL_STYLES.length && !init.hasEmoji
    // 使い方（操作 → 結果）。PDF の項目は PDF 変換のある Web 版だけ（FR-FILEIO-001）
    && init.howto.map(h => h.id).filter(id => id !== 'pdf').join(',') === 'md,folder,menu'
    && init.howto.every(h => h.icon && h.text.length > 0)
    && init.howto.some(h => h.id === 'menu' && h.text.includes('PDF保存・印刷'))
    && guideRowTops.count === 3 && guideRowTops.sameRow && init.fastBtnActive
    && init.favHref === './assets/logos/light/favicon.svg'
    && init.headerLightVisible && init.headerDarkHidden && init.guideLightVisible && init.guideDarkHidden
    && darkLogo.favHref === './assets/logos/dark/favicon.svg'
    && darkLogo.headerDarkVisible && darkLogo.headerLightHidden && darkLogo.guideDarkVisible && darkLogo.guideLightHidden,
    JSON.stringify({ init, darkLogo }));

  // TC-WORKSPACE-032 ヘッダーと案内のロゴが正式版のトップページを開き、案内の「最新版はこちら」が公開リポジトリへのリンクになっている（#298）
  const repoLinks = await page.evaluate(() => {
    const repoUrl = 'https://github.com/prankster-freedom/Lucivo';
    const homeUrl = 'https://prankster-freedom.github.io/Lucivo/ja/';
    const describe = (a, expected) => a && { href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel'), ok: a.getAttribute('href') === expected && a.getAttribute('target') === '_blank' && /\bnoopener\b/.test(a.getAttribute('rel') || '') && /\bnoreferrer\b/.test(a.getAttribute('rel') || '') };
    const latest = document.querySelector('#standard-doc-container .empty-guide-latest');
    return {
      header: describe(document.querySelector('#header-brand-logo a.brand-link'), homeUrl),
      guideLogo: describe(document.querySelector('#standard-doc-container .empty-guide-logo a.brand-link'), homeUrl),
      latestText: latest ? latest.textContent.trim() : null,
      latest: describe(latest && latest.querySelector('a'), repoUrl)
    };
  });
  record('TC-WORKSPACE-032', !!(repoLinks.header && repoLinks.header.ok && repoLinks.guideLogo && repoLinks.guideLogo.ok && repoLinks.latest && repoLinks.latest.ok
    && /^最新版はこちら/.test(repoLinks.latestText || '')), JSON.stringify(repoLinks));

  // TC-WORKSPACE-033 案内に現在の版を表示し、「更新を確認」を押したときだけ最新リリースを問い合わせる
  {
    const appVersion = require('../../../package.json').version;
    const api = 'https://api.github.com/repos/prankster-freedom/Lucivo/releases/latest';
    const apiRequests = [];
    const onRequest = req => { if (req.url().startsWith('https://api.github.com/')) apiRequests.push(req.url()); };
    page.on('request', onRequest);
    let reply = null;
    await page.route(api, route => reply(route));
    const guideState = () => page.evaluate(() => {
      const p = document.querySelector('#standard-doc-container .empty-guide-update');
      const result = p && p.querySelector('.update-check-result');
      const link = result && result.querySelector('a');
      return {
        version: p ? (p.querySelector('.update-check-version') || {}).textContent : null,
        hasButton: !!(p && p.querySelector('button.btn-check-update')),
        state: result ? result.dataset.state : null,
        text: result ? result.textContent.trim() : null,
        href: link ? link.getAttribute('href') : null,
        target: link ? link.getAttribute('target') : null
      };
    });
    const clickAndWait = async state => {
      await page.click('#standard-doc-container .btn-check-update');
      await page.waitForFunction(s => {
        const r = document.querySelector('#standard-doc-container .update-check-result');
        return r && r.dataset.state === s;
      }, state, { timeout: 5000 }).catch(() => {});
      return guideState();
    };
    const before = await guideState();
    const requestsBefore = apiRequests.length;
    reply = route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tag_name: 'lucivo-v99.0.0', html_url: 'https://github.com/prankster-freedom/Lucivo/releases/tag/lucivo-v99.0.0' }) });
    const newer = await clickAndWait('newer');
    reply = route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tag_name: `lucivo-v${appVersion}`, html_url: 'https://github.com/prankster-freedom/Lucivo/releases' }) });
    const latest = await clickAndWait('latest');
    reply = route => route.fulfill({ status: 500, body: '' });
    const failed = await clickAndWait('error');
    // 版を描画し直しても、確認の結果を保つ（Visualモードの案内を含む）
    await page.evaluate(() => renderApp());
    await waitRendered(page);
    const afterRender = await guideState();

    // ヘッダー常設のヘルプリンクと「最新版確認」メニューおよび右側ボタンの配置順（#74）
    const helpAttr = await page.evaluate(() => {
      const a = document.getElementById('btn-header-help');
      const u = document.getElementById('btn-header-update');
      const m = document.getElementById('update-menu');
      const mi = document.getElementById('menu-check-update');
      const tools = [
        document.getElementById('btn-open-settings'),
        document.getElementById('btn-toggle-animation'),
        document.getElementById('btn-front-matter'),
        document.getElementById('btn-theme-toggle'),
        u,
        a
      ].filter(Boolean);
      const rightToLeftIds = tools
        .slice()
        .sort((x, y) => y.getBoundingClientRect().right - x.getBoundingClientRect().right)
        .map(el => el.id);
      const uRect = u ? u.getBoundingClientRect() : null;
      const uSpan = document.getElementById('header-update-label');
      const uSvg = u ? u.querySelector('svg') : null;
      return {
        helpHref: a ? a.getAttribute('href') : null,
        helpTarget: a ? a.getAttribute('target') : null,
        helpRel: a ? a.getAttribute('rel') : null,
        updateText: uSpan ? uSpan.textContent.trim() : '',
        updateMenuHiddenInitially: m ? m.classList.contains('hidden') : null,
        menuItemText: mi ? mi.textContent.trim() : '',
        updateIconAfterText: !!(uSpan && uSvg && uSpan.getBoundingClientRect().right <= uSvg.getBoundingClientRect().left + 1),
        updateSingleLine: !!(uRect && uRect.height <= 36),
        rightToLeftIds
      };
    });
    // 親ボタン「最新版確認」クリックだけではメニューが開くのみで通信は発生しない
    await page.click('#btn-header-update');
    const menuOpenedNoNet = await page.evaluate(() => ({
      opened: !document.getElementById('update-menu').classList.contains('hidden'),
      expanded: document.getElementById('btn-header-update').getAttribute('aria-expanded'),
      itemVisible: document.getElementById('menu-check-update').offsetParent !== null
    }));
    const reqsAfterMenuOpen = apiRequests.length;

    // メニューの「通信が発生します」をクリック → 更新あり（99.0.0）なら「更新あり」に変わる
    reply = route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tag_name: 'lucivo-v99.0.0', html_url: 'https://github.com/prankster-freedom/Lucivo/releases/tag/lucivo-v99.0.0' }) });
    await page.click('#menu-check-update');
    await page.waitForFunction(() => {
      const l = document.getElementById('header-update-label');
      return l && l.textContent.trim() === '更新あり';
    }, null, { timeout: 5000 }).catch(() => {});
    const afterNewerHeader = await page.evaluate(() => ({
      label: (document.getElementById('header-update-label') || {}).textContent?.trim() || '',
      menuClosed: document.getElementById('update-menu').classList.contains('hidden'),
      active: document.getElementById('btn-header-update').classList.contains('is-active')
    }));

    // 再度メニューを開き「通信が発生します」クリック → 更新なし（現行版）なら「更新なし」に変わる
    await page.click('#btn-header-update');
    reply = route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tag_name: `lucivo-v${appVersion}`, html_url: 'https://github.com/prankster-freedom/Lucivo/releases' }) });
    await page.click('#menu-check-update');
    await page.waitForFunction(() => {
      const l = document.getElementById('header-update-label');
      return l && l.textContent.trim() === '更新なし';
    }, null, { timeout: 5000 }).catch(() => {});
    const afterLatestHeader = await page.evaluate(() => ({
      label: (document.getElementById('header-update-label') || {}).textContent?.trim() || '',
      toast: (document.getElementById('toast-message') || {}).textContent || '',
      active: document.getElementById('btn-header-update').classList.contains('is-active')
    }));

    await page.unroute(api);
    page.off('request', onRequest);
    // 失敗の場合を模した応答（500）は、ブラウザ自身が読み込みの失敗をコンソールに出すため、TC-FILEIO-016 の対象から除く
    page.consoleErrors = page.consoleErrors.filter(e => !e.includes('status of 500'));
    const expectedRightOrder = 'btn-header-help,btn-header-update,btn-theme-toggle,btn-front-matter,btn-toggle-animation,btn-open-settings';
    record('TC-WORKSPACE-033',
      before.version === appVersion && before.hasButton && !before.state && requestsBefore === 0
      && newer.state === 'newer' && newer.text.includes('99.0.0') && newer.href === 'https://github.com/prankster-freedom/Lucivo/releases/tag/lucivo-v99.0.0' && newer.target === '_blank'
      && latest.state === 'latest' && latest.text.includes('最新版です') && latest.text.includes(appVersion)
      && failed.state === 'error' && failed.text.includes('確認できませんでした')
      && afterRender.state === 'error'
      && helpAttr.helpHref === 'https://prankster-freedom.github.io/Lucivo/preview/ja/?url=https%3A%2F%2Fgithub.com%2Fprankster-freedom%2FLucivo%2Fblob%2Fmain%2FREADME.md&view=canvas&layout=scroll&tone=spring-mist&mode=visual'
      && helpAttr.helpTarget === '_blank' && helpAttr.helpRel === 'noopener noreferrer'
      && helpAttr.updateText === '最新版確認' && helpAttr.updateMenuHiddenInitially === true
      && helpAttr.menuItemText === '通信が発生します' && helpAttr.updateIconAfterText && helpAttr.updateSingleLine
      && helpAttr.rightToLeftIds.join(',') === expectedRightOrder
      && menuOpenedNoNet.opened && menuOpenedNoNet.expanded === 'true' && menuOpenedNoNet.itemVisible
      && reqsAfterMenuOpen === 3
      && afterNewerHeader.label === '更新あり' && afterNewerHeader.menuClosed && afterNewerHeader.active
      && afterLatestHeader.label === '更新なし' && afterLatestHeader.toast.includes('最新版です') && !afterLatestHeader.active
      && apiRequests.length === 5,
      JSON.stringify({ appVersion, before, requestsBefore, newer, latest, failed, afterRender, helpAttr, menuOpenedNoNet, reqsAfterMenuOpen, afterNewerHeader, afterLatestHeader, requests: apiRequests.length }));
  }

  // TC-FILEIO-022 起動直後は編集でき、読み込む前の保存名は untitled.md
  const startEditable = await page.evaluate(() => !document.getElementById('markdown-editor').readOnly && document.getElementById('editor-lock').classList.contains('hidden'));
  await page.fill('#markdown-editor', '# 新しい文書\n');
  await page.click('#btn-save-menu');
  const [firstDownload] = await Promise.all([page.waitForEvent('download'), page.click('#btn-save-markdown')]);
  const firstName = firstDownload.suggestedFilename();
  const firstText = fs.readFileSync(await firstDownload.path(), 'utf8');
  await page.fill('#markdown-editor', '');
  await page.evaluate(() => { lastLoadedMarkdown = ''; renderApp(); });
  record('TC-FILEIO-022', startEditable && firstName === 'untitled.md' && firstText === '# 新しい文書\n', JSON.stringify({ startEditable, firstName, firstText }));

  // TC-FILEIO-011 メニューの開閉と同梱サンプル項目
  await page.click('#btn-file-menu');
  const menuState = await page.evaluate(() => ({
    opened: !document.getElementById('file-menu').classList.contains('hidden') && document.getElementById('btn-file-menu').getAttribute('aria-expanded') === 'true',
    // 前回のフォルダの項目（ハンドルを覚えたときだけ出る）と閉じたサブメニューの中は、表示中の項目だけを数える
    items: Array.from(document.querySelectorAll('#file-menu [role="menuitem"]:not(.hidden)')).filter(el => !el.closest('.file-menu-submenu.hidden')).map(el => el.textContent.trim())
  }));
  await page.mouse.click(20, 400);
  const closedByOutside = await page.evaluate(() => document.getElementById('file-menu').classList.contains('hidden'));
  await page.click('#btn-file-menu');
  await page.keyboard.press('Escape');
  const closedByEsc = await page.evaluate(() => document.getElementById('file-menu').classList.contains('hidden'));
  record('TC-FILEIO-011',
    menuState.opened && closedByOutside && closedByEsc
    && JSON.stringify(menuState.items) === JSON.stringify(['ファイルを開く…', 'フォルダを開く…', '2 つのファイルを比較…', 'Visualモードエフェクトサンプル', '入門者向けMarkdown / Mermaid記法サンプル', '発展・詳細記法サンプル', 'ミュージアム・ウォーク サンプル', '配色ミュージアム', '印刷・PDF の確認サンプル', 'C4 モデル図 — Structurizr DSL']),
    JSON.stringify({ ...menuState, closedByOutside, closedByEsc }));

  // TC-FILEIO-012 未編集の状態での読み込みと同梱サンプル選択
  await page.click('#btn-file-menu');
  await page.click('#menu-sample-visual');
  await page.waitForFunction(() => document.getElementById('markdown-editor').value.includes('# Lucivo 誌面雛形・ボリューム＆図表サイズ総合サンプル'));
  await waitRendered(page);
  const visualSampleValue = await page.evaluate(() => document.getElementById('markdown-editor').value);
  const visualSampleMatched = visualSampleValue === fs.readFileSync(path.join(APP_DIR, 'samples', 'visual-sample.md'), 'utf8').replace(/^\uFEFF/, '');
  await page.click('#btn-file-menu');
  await page.click('#menu-sample-notation');
  await page.waitForFunction(() => document.getElementById('markdown-editor').value.includes('\n# Lucivo サンプル文書'));
  await waitRendered(page);
  const notationSampleValue = await page.evaluate(() => document.getElementById('markdown-editor').value);
  const notationSampleMatched = notationSampleValue === fs.readFileSync(SAMPLE, 'utf8').replace(/^\uFEFF/, '');
  await page.click('#btn-file-menu');
  await page.click('#menu-sample-notation-extra-group');
  await page.click('#menu-sample-notation-extra-01');
  await page.waitForFunction(() => document.getElementById('markdown-editor').value.includes('# 見出しの詳細構文（ATX と Setext）'));
  await waitRendered(page);
  const extraSampleValue = await page.evaluate(() => document.getElementById('markdown-editor').value);
  const extraSampleMatched = extraSampleValue === fs.readFileSync(path.join(APP_DIR, 'samples', 'notation-extra-01-headings.md'), 'utf8').replace(/^\uFEFF/, '');
  await page.click('#btn-file-menu');
  await page.click('#menu-sample-museum-walk');
  await page.waitForFunction(() => document.getElementById('markdown-editor').value.includes('# 回遊する文書'));
  await waitRendered(page);
  const museumSampleValue = await page.evaluate(() => document.getElementById('markdown-editor').value);
  const museumSampleMatched = museumSampleValue === fs.readFileSync(path.join(APP_DIR, 'samples', 'museum-walk-sample.md'), 'utf8').replace(/^\uFEFF/, '');
  await page.evaluate(() => { document.getElementById('markdown-editor').value = ''; lastLoadedMarkdown = ''; renderApp(); });
  await waitRendered(page);
  const dialogOnFirstLoad = await loadSample(page);
  const after = await page.evaluate(() => ({
    h1: (document.querySelector('#standard-doc-container h1') || {}).textContent,
    cards: document.querySelectorAll('#standard-doc-container [data-stage-index]').length,
    inputCleared: document.getElementById('file-input').value === '',
    toast: document.getElementById('toast-message').textContent
  }));
  const editorValue = await page.evaluate(() => document.getElementById('markdown-editor').value);
  after.sameAsFile = editorValue === await formattedForLoad(page, fs.readFileSync(SAMPLE, 'utf8').replace(/^\uFEFF/, ''));
  record('TC-FILEIO-012',
    !dialogOnFirstLoad && visualSampleMatched && notationSampleMatched && extraSampleMatched && museumSampleMatched && after.sameAsFile && after.h1 === 'Lucivo サンプル文書' && after.cards > 0 && /読み込みました/.test(after.toast),
    JSON.stringify({ dialogOnFirstLoad, visualSampleMatched, notationSampleMatched, extraSampleMatched, ...after }));
  record('TC-FILEIO-015', after.inputCleared, `file-input.value cleared: ${after.inputCleared}`);

  // TC-FILEIO-020 読み込み直後は読み取り専用で、「閲覧 | 編集」の切り替えの「編集」で編集できる
  const editorLockState = () => ({
    readOnly: document.getElementById('markdown-editor').readOnly,
    lockShown: !document.getElementById('editor-lock').classList.contains('hidden'),
    viewActive: document.getElementById('btn-edit-lock').classList.contains('is-active') && document.getElementById('btn-edit-lock').getAttribute('aria-pressed') === 'true',
    editActive: document.getElementById('btn-edit-unlock').classList.contains('is-active') && document.getElementById('btn-edit-unlock').getAttribute('aria-pressed') === 'true',
    errBtnDisabled: document.getElementById('btn-test-err').disabled
  });
  const lockedEditor = await page.evaluate(editorLockState);
  const beforeType = await page.evaluate(() => document.getElementById('markdown-editor').value);
  await page.click('#markdown-editor');
  await page.keyboard.type('XYZ');
  const afterType = await page.evaluate(() => document.getElementById('markdown-editor').value);
  await page.click('#btn-edit-unlock');
  const unlockedEditor = await page.evaluate(editorLockState);
  record('TC-FILEIO-020', lockedEditor.readOnly && lockedEditor.lockShown && lockedEditor.viewActive && !lockedEditor.editActive && lockedEditor.errBtnDisabled && beforeType === afterType
    && !unlockedEditor.readOnly && unlockedEditor.lockShown && !unlockedEditor.viewActive && unlockedEditor.editActive && !unlockedEditor.errBtnDisabled,
    JSON.stringify({ lockedEditor, typedIgnored: beforeType === afterType, unlockedEditor }));

  // TC-FILEIO-023 「閲覧」を押すと読み取り専用に戻り、入力しても内容が変わらない。「編集」で再び編集できる
  await page.click('#btn-edit-lock');
  const relockedEditor = await page.evaluate(editorLockState);
  const beforeRelockType = await page.evaluate(() => document.getElementById('markdown-editor').value);
  await page.click('#markdown-editor');
  await page.keyboard.type('XYZ');
  const afterRelockType = await page.evaluate(() => document.getElementById('markdown-editor').value);
  await page.click('#btn-edit-unlock');
  const reunlockedEditor = await page.evaluate(editorLockState);
  record('TC-FILEIO-023', relockedEditor.readOnly && relockedEditor.viewActive && !relockedEditor.editActive && relockedEditor.errBtnDisabled && beforeRelockType === afterRelockType
    && !reunlockedEditor.readOnly && reunlockedEditor.editActive,
    JSON.stringify({ relockedEditor, typedIgnored: beforeRelockType === afterRelockType, reunlockedEditor }));

  // TC-FILEIO-013 編集後の読み込み：キャンセルで内容を保つ（TC-FILEIO-020 で編集できる状態にしてある）
  await page.fill('#markdown-editor', '# 編集中の文書');
  let dialogMessage = null;
  page.once('dialog', d => { dialogMessage = d.message(); d.dismiss(); });
  await page.setInputFiles('#file-input', SAMPLE);
  await page.waitForTimeout(500);
  const keep = await page.evaluate(() => document.getElementById('markdown-editor').value);
  record('TC-FILEIO-013', dialogMessage !== null && keep === '# 編集中の文書', JSON.stringify({ dialogMessage, keep }));

  // TC-FILEIO-014 編集後の読み込み：OK で置き換える
  let accepted = false;
  page.once('dialog', d => { accepted = true; d.accept(); });
  await page.setInputFiles('#file-input', SAMPLE);
  await page.waitForFunction(() => document.getElementById('markdown-editor').value.includes('\n# Lucivo サンプル文書'));
  const relocked = await page.evaluate(() => document.getElementById('markdown-editor').readOnly);
  record('TC-FILEIO-014', accepted && relocked, `dialog accepted and replaced: ${accepted}, read-only again: ${relocked}`);

  // TC-FILEIO-021 保存：読み込んだファイル名で、エディタの内容をダウンロードし、その後の読み込みで確認しない
  await page.click('#btn-edit-unlock');
  await page.fill('#markdown-editor', '---\ntitle: 保存のテスト\n---\n# 保存した文書\n');
  await page.click('#btn-save-menu');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btn-save-markdown')]);
  const savedText = fs.readFileSync(await download.path(), 'utf8');
  const savedName = download.suggestedFilename();
  let dialogAfterSave = false;
  const onDialogAfterSave = d => { dialogAfterSave = true; d.dismiss(); };
  page.on('dialog', onDialogAfterSave);
  await page.setInputFiles('#file-input', SAMPLE);
  await page.waitForFunction(() => document.getElementById('markdown-editor').value.includes('\n# Lucivo サンプル文書'));
  page.off('dialog', onDialogAfterSave);
  record('TC-FILEIO-021', savedName === 'notation_sample.md' && savedText === '---\ntitle: 保存のテスト\n---\n# 保存した文書\n' && !savedText.startsWith('\uFEFF') && !dialogAfterSave,
    JSON.stringify({ savedName, savedLength: savedText.length, dialogAfterSave }));

  // TC-FILEIO-017 埋め込みサンプルの削除
  const appJs = fs.readFileSync(path.join(APP_DIR, 'js', 'app.js'), 'utf8');
  const embedded = /SAMPLE_DOC|次世代インテリジェント分散基盤/.test(appJs);
  record('TC-FILEIO-017', !embedded, `embedded sample found: ${embedded}`);

  record('TC-FILEIO-016', page.url().startsWith('file://') && page.consoleErrors.length === 0, `url=${page.url().slice(0, 40)}... consoleErrors=${JSON.stringify(page.consoleErrors)}`);
  await page.close();
}

// TC-FILEIO-050: 公開 URL パラメータ（?url=... / #url=...）からの Markdown 読み込み（FR-FILEIO-013, DD-FILEIO-070）

async function testTitleAndDrop(browser) {
  const page = await openStagePage(browser);
  const initialTitle = await page.title();
  await loadSample(page);
  const loadedTitle = await page.title();
  // loadSample はメニューを開いたままにするため、閉じてから開き直す
  await page.evaluate(() => closeFileMenu());
  await page.click('#btn-file-menu');
  await page.click('#menu-sample-visual');
  await page.waitForFunction(() => document.title.startsWith('visual-sample.md'));
  const sampleTitle = await page.title();
  record('TC-WORKSPACE-025', /^Lucivo Markdown Presenter/.test(initialTitle) && loadedTitle === 'notation_sample.md - Lucivo' && sampleTitle === 'visual-sample.md - Lucivo',
    JSON.stringify({ initialTitle, loadedTitle, sampleTitle }));

  // ファイルを持った DataTransfer を作り、ドラッグの出入りとドロップを起こす
  const makeTransfer = files => page.evaluateHandle(list => {
    const dt = new DataTransfer();
    list.forEach(f => dt.items.add(new File([f.text], f.name, { type: f.type })));
    return dt;
  }, files);
  const overlayShown = () => page.evaluate(() => {
    const o = document.getElementById('drop-overlay');
    return o.classList.contains('is-shown') && o.getAttribute('aria-hidden') === 'false';
  });
  const dropped = '# ドロップした文書\n\n本文\n';
  // ちょうど 2 ファイルの同時ドロップは FR-DIFF-005（TC-DIFF-015）で差分モードを起動するため、ここでは 3 ファイルで先頭開きを検証する
  const dt = await makeTransfer([{ name: 'dropped.md', type: 'text/markdown', text: dropped }, { name: 'second.md', type: 'text/markdown', text: '# 2 つ目\n' }, { name: 'third.md', type: 'text/markdown', text: '# 3 つ目\n' }]);
  await page.dispatchEvent('#preview-scroll', 'dragenter', { dataTransfer: dt });
  // 子要素へ移ったとき（dragenter → dragleave の順に起きる）も、表示を消さない
  await page.dispatchEvent('#markdown-editor', 'dragenter', { dataTransfer: dt });
  await page.dispatchEvent('#preview-scroll', 'dragleave', { dataTransfer: dt });
  const shownWhileDragging = await overlayShown();
  await page.dispatchEvent('#markdown-editor', 'dragleave', { dataTransfer: dt });
  const hiddenAfterLeave = !(await overlayShown());
  await page.dispatchEvent('#preview-scroll', 'dragenter', { dataTransfer: dt });
  await page.dispatchEvent('#preview-scroll', 'drop', { dataTransfer: dt });
  await page.waitForFunction(text => document.getElementById('markdown-editor').value === text, dropped);
  await waitRendered(page);
  const afterDrop = await page.evaluate(() => ({
    overlayHidden: !document.getElementById('drop-overlay').classList.contains('is-shown'),
    title: document.title,
    h1: (document.querySelector('#preview-scroll h1') || {}).textContent,
    readOnly: document.getElementById('markdown-editor').readOnly,
    toast: document.getElementById('toast-message').textContent
  }));
  // 編集した後のドロップは、ファイル選択と同じく確認する
  await page.click('#btn-edit-unlock');
  await page.fill('#markdown-editor', '# 編集中');
  let dialogMessage = null;
  page.once('dialog', d => { dialogMessage = d.message(); d.dismiss(); });
  const dt2 = await makeTransfer([{ name: 'other.md', type: 'text/markdown', text: '# 別の文書\n' }]);
  await page.dispatchEvent('#preview-scroll', 'drop', { dataTransfer: dt2 });
  await page.waitForTimeout(300);
  const keptAfterCancel = await page.evaluate(() => document.getElementById('markdown-editor').value);
  record('TC-FILEIO-025', shownWhileDragging && hiddenAfterLeave && afterDrop.overlayHidden && afterDrop.title === 'dropped.md - Lucivo'
    && afterDrop.h1 === 'ドロップした文書' && afterDrop.readOnly && /読み込みました/.test(afterDrop.toast)
    && /other\.md/.test(dialogMessage || '') && keptAfterCancel === '# 編集中',
  JSON.stringify({ shownWhileDragging, hiddenAfterLeave, ...afterDrop, dialogMessage, keptAfterCancel }));

  // 開けないファイルは読み込まず、知らせる。ファイルでないもの（文字列）のドラッグでは受け付けの表示を出さない
  await setDocument(page, '# そのまま\n');
  const dt3 = await makeTransfer([{ name: 'image.png', type: 'image/png', text: 'x' }]);
  await page.dispatchEvent('#preview-scroll', 'drop', { dataTransfer: dt3 });
  await page.waitForTimeout(200);
  const rejected = await page.evaluate(() => ({ editor: document.getElementById('markdown-editor').value, toast: document.getElementById('toast-message').textContent }));
  const textTransfer = await page.evaluateHandle(() => { const t = new DataTransfer(); t.setData('text/plain', 'abc'); return t; });
  await page.dispatchEvent('#preview-scroll', 'dragenter', { dataTransfer: textTransfer });
  const shownForText = await overlayShown();
  record('TC-FILEIO-026', rejected.editor === '# そのまま\n' && /\.md/.test(rejected.toast) && !shownForText && page.consoleErrors.length === 0,
    JSON.stringify({ ...rejected, shownForText, errors: page.consoleErrors }));

  // TC-FILEIO-028 フォルダのドラッグ&ドロップ（Chromium: File System Access API / WebKit: webkitGetAsEntry フォールバック / 同時ドロップ優先）
  await page.evaluate(() => {
    const file = (name, text, type) => ({ kind: 'file', name, getFile: async () => new File([text], name, { type }) });
    const dir = (name, children) => ({
      kind: 'directory', name,
      async *entries() { for (const c of children) yield [c.name, c]; },
      async getDirectoryHandle(n) { const c = children.find(x => x.name === n && x.kind === 'directory'); if (!c) throw new DOMException('', 'NotFoundError'); return c; },
      async getFileHandle(n) { const c = children.find(x => x.name === n && x.kind === 'file'); if (!c) throw new DOMException('', 'NotFoundError'); return c; }
    });
    window.__fakeHandleDir = dir('ドロップ資料', [
      file('README.md', '# ドロップフォルダのREADME\n', 'text/markdown'),
      file('note.txt', 'テキストメモ', 'text/plain')
    ]);
    window.__origGetAsFileSystemHandle = DataTransferItem.prototype.getAsFileSystemHandle;
    window.__origWebkitGetAsEntry = DataTransferItem.prototype.webkitGetAsEntry;
    DataTransferItem.prototype.getAsFileSystemHandle = async function() {
      return window.__mockHandle !== undefined ? window.__mockHandle : (window.__origGetAsFileSystemHandle ? window.__origGetAsFileSystemHandle.call(this) : null);
    };
    DataTransferItem.prototype.webkitGetAsEntry = function() {
      return window.__mockEntry !== undefined ? window.__mockEntry : (window.__origWebkitGetAsEntry ? window.__origWebkitGetAsEntry.call(this) : null);
    };
    window.__mockHandle = window.__fakeHandleDir;
    window.__mockEntry = null;
  });

  const dtFolderHandle = await page.evaluateHandle(() => {
    const dt = new DataTransfer();
    dt.items.add(new File([''], 'placeholder.txt'));
    return dt;
  });

  await page.dispatchEvent('#preview-scroll', 'drop', { dataTransfer: dtFolderHandle });
  await page.waitForFunction(() => openedFolder && openedFolder.name === 'ドロップ資料');
  const handleDropState = await page.evaluate(() => ({
    opened: !!openedFolder,
    name: openedFolder ? openedFolder.name : null,
    files: openedFolder ? openedFolder.files.map(f => f.name) : [],
    paneShown: !document.getElementById('folder-pane').classList.contains('hidden'),
    toast: document.getElementById('toast-message').textContent
  }));

  // 一旦フォルダを閉じる
  await page.click('#btn-folder-close');
  await page.waitForTimeout(200);

  // WebKit 方式（webkitGetAsEntry）のフォルダドロップ
  await page.evaluate(() => {
    window.__mockHandle = null; // getAsFileSystemHandle を null にしてフォールバックさせる
    window.__mockEntry = {
      isFile: false,
      isDirectory: true,
      name: 'エントリフォルダ',
      createReader() {
        let read = false;
        return {
          readEntries(resolve) {
            if (read) return resolve([]);
            read = true;
            resolve([
              {
                isFile: true,
                isDirectory: false,
                name: 'index.md',
                file(cb) { cb(new File(['# Entry Index'], 'index.md', { type: 'text/markdown' })); }
              }
            ]);
          }
        };
      }
    };
  });

  const dtFolderEntry = await page.evaluateHandle(() => {
    const dt = new DataTransfer();
    dt.items.add(new File([''], 'placeholder.txt'));
    return dt;
  });

  await page.dispatchEvent('#preview-scroll', 'drop', { dataTransfer: dtFolderEntry });
  await page.waitForFunction(() => openedFolder && openedFolder.name === 'エントリフォルダ');
  const entryDropState = await page.evaluate(() => ({
    opened: !!openedFolder,
    name: openedFolder ? openedFolder.name : null,
    files: openedFolder ? openedFolder.files.map(f => f.name) : [],
    paneShown: !document.getElementById('folder-pane').classList.contains('hidden'),
    toast: document.getElementById('toast-message').textContent
  }));

  // フォルダとファイルが同時にドロップされたときはフォルダが優先される
  await page.click('#btn-folder-close');
  await page.waitForTimeout(200);

  await page.evaluate(() => {
    const file = (name, text, type) => ({ kind: 'file', name, getFile: async () => new File([text], name, { type }) });
    const dir = (name, children) => ({
      kind: 'directory', name,
      async *entries() { for (const c of children) yield [c.name, c]; },
      async getDirectoryHandle(n) { const c = children.find(x => x.name === n && x.kind === 'directory'); if (!c) throw new DOMException('', 'NotFoundError'); return c; },
      async getFileHandle(n) { const c = children.find(x => x.name === n && x.kind === 'file'); if (!c) throw new DOMException('', 'NotFoundError'); return c; }
    });
    window.__mockHandle = dir('同時ドロップフォルダ', [file('doc.md', '# Doc', 'text/markdown')]);
    window.__mockEntry = null;
  });

  const dtMixed = await page.evaluateHandle(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['# Single'], 'single-file.md', { type: 'text/markdown' }));
    return dt;
  });

  await page.dispatchEvent('#preview-scroll', 'drop', { dataTransfer: dtMixed });
  await page.waitForFunction(() => openedFolder && openedFolder.name === '同時ドロップフォルダ');
  const mixedDropState = await page.evaluate(() => ({
    opened: !!openedFolder,
    name: openedFolder ? openedFolder.name : null
  }));

  // プロトタイプを元に戻す
  await page.evaluate(() => {
    DataTransferItem.prototype.getAsFileSystemHandle = window.__origGetAsFileSystemHandle;
    DataTransferItem.prototype.webkitGetAsEntry = window.__origWebkitGetAsEntry;
    delete window.__mockHandle;
    delete window.__mockEntry;
  });

  const folderDropOk = handleDropState.opened && handleDropState.name === 'ドロップ資料'
    && handleDropState.files.includes('README.md') && handleDropState.paneShown
    && entryDropState.opened && entryDropState.name === 'エントリフォルダ'
    && entryDropState.files.includes('index.md') && entryDropState.paneShown
    && mixedDropState.opened && mixedDropState.name === '同時ドロップフォルダ';

  record('TC-FILEIO-028', folderDropOk, JSON.stringify({ handleDropState, entryDropState, mixedDropState }));

  // TC-FILEIO-029 本物のドロップと同じく、drop の処理で最初に待った後に dataTransfer の中身が空になるときも、
  // ファイルとフォルダを開ける（#69）。ページの中で作った DataTransfer は待った後も読めるため、読めなくなる形を模す
  await page.evaluate(() => {
    window.__protectedDrop = (files, mockHandle) => {
      const dt = new DataTransfer();
      files.forEach(f => dt.items.add(new File([f.text], f.name, { type: f.type })));
      const realItems = Array.from(dt.items);
      const realFiles = Array.from(dt.files);
      let protectedMode = false;
      const fake = {
        types: ['Files'],
        dropEffect: 'copy',
        get items() { return protectedMode ? [] : realItems; },
        get files() { return protectedMode ? [] : realFiles; }
      };
      const ev = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'dataTransfer', { value: fake });
      window.__mockHandle = mockHandle;
      window.__mockEntry = null;
      // drop の処理が最初に await した直後（同期の部分が終わった後）に、中身を読めなくする
      queueMicrotask(() => { protectedMode = true; });
      document.getElementById('preview-scroll').dispatchEvent(ev);
    };
    DataTransferItem.prototype.getAsFileSystemHandle = async function() {
      return window.__mockHandle !== undefined ? window.__mockHandle : null;
    };
    DataTransferItem.prototype.webkitGetAsEntry = function() {
      return window.__mockEntry !== undefined ? window.__mockEntry : null;
    };
  });
  await page.evaluate(() => { document.getElementById('markdown-editor').value = ''; lastLoadedMarkdown = ''; });
  await page.evaluate(() => window.__protectedDrop([{ name: 'protected.md', type: 'text/markdown', text: '# 保護されたドロップ\n' }], null));
  const protectedFile = await page.waitForFunction(() => document.title === 'protected.md - Lucivo', null, { timeout: 3000 }).then(() => true, () => false);
  const protectedFileState = await page.evaluate(() => ({
    title: document.title,
    editor: document.getElementById('markdown-editor').value,
    toast: document.getElementById('toast-message').textContent
  }));
  await page.evaluate(() => {
    const file = (name, text, type) => ({ kind: 'file', name, getFile: async () => new File([text], name, { type }) });
    const dir = (name, children) => ({
      kind: 'directory', name,
      async *entries() { for (const c of children) yield [c.name, c]; },
      async getDirectoryHandle(n) { const c = children.find(x => x.name === n && x.kind === 'directory'); if (!c) throw new DOMException('', 'NotFoundError'); return c; },
      async getFileHandle(n) { const c = children.find(x => x.name === n && x.kind === 'file'); if (!c) throw new DOMException('', 'NotFoundError'); return c; }
    });
    window.__protectedDrop([{ name: 'placeholder.txt', type: 'text/plain', text: '' }], dir('保護フォルダ', [file('a.md', '# A', 'text/markdown')]));
  });
  const protectedFolder = await page.waitForFunction(() => openedFolder && openedFolder.name === '保護フォルダ', null, { timeout: 3000 }).then(() => true, () => false);
  await page.evaluate(() => {
    DataTransferItem.prototype.getAsFileSystemHandle = window.__origGetAsFileSystemHandle;
    DataTransferItem.prototype.webkitGetAsEntry = window.__origWebkitGetAsEntry;
    delete window.__mockHandle;
    delete window.__mockEntry;
  });
  record('TC-FILEIO-029', protectedFile && protectedFileState.editor === '# 保護されたドロップ\n' && protectedFolder && page.consoleErrors.length === 0,
    JSON.stringify({ protectedFile, protectedFileState, protectedFolder, errors: page.consoleErrors }));
  await page.context().close();
}

// 図のドラッグ移動（TC-MERMAID-046）と Ctrl + ホイールの拡大・縮小（TC-MERMAID-047、TC-MERMAID-048）

const ENCODING_CASES = [
  ['utf8-lf.md', 'UTF-8'], ['utf8-crlf.md', 'UTF-8'], ['utf8-cr.md', 'UTF-8'], ['utf8-mixed.md', 'UTF-8'],
  ['utf8-bom-crlf.md', 'UTF-8 (BOM)'], ['utf16le-bom-crlf.md', 'UTF-16LE'],
  ['sjis-crlf.md', 'Shift_JIS'], ['sjis-lf.md', 'Shift_JIS'], ['eucjp-lf.md', 'EUC-JP'], ['iso2022jp-lf.md', 'ISO-2022-JP']
];

async function testEncoding(browser) {
  const page = await openStagePage(browser, { mode: 'fast' });
  // 文字コードの判定だけを確かめるため、読み込み時の整形（FR-FILEIO-006）は止める。整形は testFormatter で確かめる
  await page.evaluate(() => localStorage.setItem('lucivo.formatOnLoad', '0'));
  const expected = fs.readFileSync(path.join(ENCODING_FIXTURE, 'source.md'), 'utf8');
  const dialogs = [];
  page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });

  // TC-FILEIO-030: 文字コードを判定して読み、改行コードを LF にそろえる。編集していなければ、次のファイルを開くときに確認しない
  const rows = [];
  for (const [name, encoding] of ENCODING_CASES) {
    await page.click('#btn-file-menu');
    await page.setInputFiles('#file-input', path.join(ENCODING_FIXTURE, name));
    await page.waitForFunction(n => document.title === `${n} - Lucivo`, name);
    await waitRendered(page);
    const r = await page.evaluate(() => ({
      value: document.getElementById('markdown-editor').value,
      dirty: document.getElementById('markdown-editor').value !== lastLoadedMarkdown,
      toast: document.getElementById('toast-message').textContent,
      h1: (document.querySelector('#standard-doc-container h1') || {}).textContent,
      cell: (document.querySelector('#standard-doc-container td:last-child') || {}).textContent,
      svg: document.querySelectorAll('#standard-doc-container [data-stage-index] > svg').length
    }));
    const utf8 = encoding.startsWith('UTF-8');
    rows.push({ name, ok: r.value === expected && !r.dirty && r.h1 === '文字コードの確認' && r.cell === '日本語の表' && r.svg === 1
      && (utf8 ? /を読み込みました$/.test(r.toast) : r.toast.includes(`${encoding} として読み込みました（保存は UTF-8 になります）`)),
    toast: r.toast, sameText: r.value === expected, dirty: r.dirty });
  }
  record('TC-FILEIO-030', rows.every(r => r.ok) && dialogs.length === 0, JSON.stringify({ failed: rows.filter(r => !r.ok), dialogs }));

  // TC-FILEIO-031: Shift_JIS で読んだ文書の保存は UTF-8（BOM なし）で、元の文字コードと違うことを知らせる
  await page.click('#btn-file-menu');
  await page.setInputFiles('#file-input', path.join(ENCODING_FIXTURE, 'sjis-crlf.md'));
  await page.waitForFunction(() => document.title === 'sjis-crlf.md - Lucivo');
  await page.click('#btn-save-menu');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btn-save-markdown')]);
  const saved = fs.readFileSync(await download.path());
  const saveToast = await page.evaluate(() => document.getElementById('toast-message').textContent);
  record('TC-FILEIO-031', saved.toString('utf8') === expected && saved[0] !== 0xEF && /UTF-8 で保存しました（元は Shift_JIS）/.test(saveToast),
    JSON.stringify({ sameText: saved.toString('utf8') === expected, bytes: saved.length, saveToast }));

  // TC-FILEIO-032: フォルダの一覧から開いた Shift_JIS・EUC-JP の文書も、同じく判定して読む
  await page.evaluate(() => { preferFolderInput = true; });
  await page.click('#btn-file-menu');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#menu-open-folder')]);
  await chooser.setFiles(ENCODING_FIXTURE);
  await page.waitForFunction(() => openedFolder);
  const folderRows = [];
  for (const [name, encoding] of [['sjis-crlf.md', 'Shift_JIS'], ['eucjp-lf.md', 'EUC-JP']]) {
    await page.click(`.folder-list-item[data-path="${name}"]`);
    // 直前に同じファイルを開いていてもタイトルは同じなので、読み込みのトーストを待つ
    await page.waitForFunction(n => document.getElementById('toast-message').textContent.startsWith(`「${n}」を`), name);
    folderRows.push(await page.evaluate(([enc, text]) => ({
      ok: document.getElementById('markdown-editor').value === text && document.getElementById('toast-message').textContent.includes(`${enc} として読み込みました`),
      toast: document.getElementById('toast-message').textContent
    }), [encoding, expected]));
  }
  record('TC-FILEIO-032', folderRows.every(r => r.ok) && dialogs.length === 0 && page.consoleErrors.length === 0,
    JSON.stringify({ folderRows, dialogs, errors: page.consoleErrors }));
  await page.context().close();
}

// TC-FILEIO-038: ローカルファイルの外部更新の自動反映（FR-FILEIO-014, DD-FILEIO-090, #282）
async function testAutoReload(browser) {
  const page = await openApp(browser, { mode: 'fast' });
  await page.setViewportSize({ width: 1400, height: 900 });
  await waitRendered(page);

  // FR-FILEIO-014 は File System Access API（showOpenFilePicker）を持つ Chromium 系限定。
  // Safari / WebKit では API 非対応のため <input type="file"> へフォールバックし、エラーなく読み込めることを確かめる
  if (isWebKit) {
    const hasPicker = await page.evaluate(() => typeof window.showOpenFilePicker === 'function');
    await page.click('#btn-file-menu');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 5000 }),
      page.click('#menu-open-markdown')
    ]);
    await chooser.setFiles(SAMPLE);
    await page.waitForFunction(() => document.title === 'notation_sample.md - Lucivo', null, { timeout: 10000 });
    await waitRendered(page);
    const fallbackState = await page.evaluate(async () => ({
      watched: await window.checkWatchedFileNow(),
      bannerHidden: document.getElementById('external-update-banner').classList.contains('hidden')
    }));
    record('TC-FILEIO-038',
      !hasPicker && fallbackState.watched === false && fallbackState.bannerHidden && page.consoleErrors.length === 0,
      JSON.stringify({ webkitFallback: true, hasPicker, fallbackState, errors: page.consoleErrors }));
    await page.context().close();
    return;
  }

  // 擬似 FileSystemFileHandle で showOpenFilePicker をモック
  await page.evaluate(() => {
    window.__mockFileState = {
      text: '# Initial Doc\n\n' + Array.from({ length: 80 }, (_, i) => `Paragraph ${i}\n`).join('\n'),
      lastModified: 1000
    };
    window.showOpenFilePicker = async () => [{
      kind: 'file',
      name: 'live-note.md',
      async getFile() {
        const s = window.__mockFileState;
        const buf = new TextEncoder().encode(s.text).buffer;
        return {
          name: 'live-note.md',
          lastModified: s.lastModified,
          size: buf.byteLength,
          async arrayBuffer() { return buf; }
        };
      }
    }];
  });

  await page.click('#btn-file-menu');
  await page.click('#menu-open-markdown');
  await page.waitForFunction(() => document.title === 'live-note.md - Lucivo', null, { timeout: 10000 });
  await waitRendered(page);

  // スクロールした状態で外部更新（未編集時 → スクロール位置を保って自動反映）
  const beforeScroll = await page.evaluate(() => {
    const sc = document.getElementById('preview-scroll');
    sc.scrollTop = 240;
    window.__mockFileState = {
      text: '# Updated Externally\n\n' + Array.from({ length: 80 }, (_, i) => `Updated ${i}\n`).join('\n'),
      lastModified: 2000
    };
    return { top: sc.scrollTop, sh: sc.scrollHeight, ch: sc.clientHeight, h1: document.querySelector('#standard-doc-container h1')?.textContent || '' };
  });
  await page.evaluate(() => window.checkWatchedFileNow());
  await page.waitForFunction(() => document.getElementById('markdown-editor').value.startsWith('# Updated Externally'), null, { timeout: 5000 });
  const autoRes = await page.evaluate(() => {
    const sc = document.getElementById('preview-scroll');
    return {
      val: document.getElementById('markdown-editor').value.slice(0, 24),
      scrollTop: sc.scrollTop,
      sh: sc.scrollHeight,
      ch: sc.clientHeight,
      bannerHidden: document.getElementById('external-update-banner').classList.contains('hidden'),
      toast: document.getElementById('toast-message').textContent
    };
  });

  // 編集中（未保存変更あり）に外部更新 → 上書きせず確認モーダルとバナー表示、「編集を続ける」→ バナーの「読み込み直す」で反映（#297）
  await page.click('#btn-edit-unlock');
  await page.evaluate(() => {
    const ed = document.getElementById('markdown-editor');
    ed.value = '# Local Unsaved Edit\n';
    window.__mockFileState = { text: '# Updated While Dirty\n', lastModified: 3000 };
  });
  await page.evaluate(() => window.checkWatchedFileNow());
  const dirtyRes = await page.evaluate(() => ({
    val: document.getElementById('markdown-editor').value,
    bannerShown: !document.getElementById('external-update-banner').classList.contains('hidden'),
    // 表示のときは flex（子の項目が横に並ぶ）、隠すときは none。display は CSS の定義順に頼らない
    bannerDisplay: getComputedStyle(document.getElementById('external-update-banner')).display,
    modalShown: !document.getElementById('external-conflict-modal').classList.contains('hidden')
  }));
  await page.click('#btn-conflict-keep');
  const afterKeep = await page.evaluate(() => ({
    val: document.getElementById('markdown-editor').value,
    modalHidden: document.getElementById('external-conflict-modal').classList.contains('hidden'),
    bannerStillShown: !document.getElementById('external-update-banner').classList.contains('hidden')
  }));
  await page.click('#btn-external-reload');
  await page.waitForFunction(() => document.getElementById('markdown-editor').value === '# Updated While Dirty\n', null, { timeout: 5000 });
  const manualReload = await page.evaluate(() => ({
    val: document.getElementById('markdown-editor').value,
    bannerHidden: document.getElementById('external-update-banner').classList.contains('hidden'),
    bannerDisplay: getComputedStyle(document.getElementById('external-update-banner')).display
  }));

  // 設定で自動反映をオフにすると、外部更新しても自動反映されない
  await page.click('#btn-open-settings');
  await page.uncheck('#setting-auto-reload');
  await page.click('#btn-close-settings');
  await page.evaluate(() => {
    window.__mockFileState = { text: '# Should Not Reload\n', lastModified: 4000 };
  });
  const checkedWhenOff = await page.evaluate(() => window.checkWatchedFileNow());
  const offVal = await page.evaluate(() => document.getElementById('markdown-editor').value);
  await page.click('#btn-open-settings');
  await page.check('#setting-auto-reload');
  await page.click('#btn-close-settings');

  record('TC-FILEIO-038',
    autoRes.val.startsWith('# Updated Externally') && autoRes.scrollTop > 0 && autoRes.bannerHidden && autoRes.toast.includes('外部更新を反映しました')
    && dirtyRes.val === '# Local Unsaved Edit\n' && dirtyRes.bannerShown && dirtyRes.bannerDisplay === 'flex' && dirtyRes.modalShown
    && afterKeep.val === '# Local Unsaved Edit\n' && afterKeep.modalHidden && afterKeep.bannerStillShown
    && manualReload.val === '# Updated While Dirty\n' && manualReload.bannerHidden && manualReload.bannerDisplay === 'none'
    && checkedWhenOff === false && offVal === '# Updated While Dirty\n'
    && page.consoleErrors.length === 0,
    JSON.stringify({ beforeScroll, autoRes, dirtyRes, afterKeep, manualReload, checkedWhenOff, offVal, errors: page.consoleErrors }));
  await page.context().close();
}

// TC-WORKSPACE-040: Web 版の利用状況計測とスタンドアロン版・E2E の抑止（FR-WORKSPACE-010, #321）

module.exports = {
  testFileLoading,
  testTitleAndDrop,
  testEncoding,
  testAutoReload
};
