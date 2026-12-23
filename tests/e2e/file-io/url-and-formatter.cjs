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
  openWebPageWithSample
} = require('../helpers.cjs');


async function testUrlLoading(browser) {
  const sjisBuf = fs.readFileSync(path.join(ROOT_DIR, 'tests', 'fixtures', 'encoding', 'sjis-lf.md'));
  const sjisExpected = fs.readFileSync(path.join(ROOT_DIR, 'tests', 'fixtures', 'encoding', 'source.md'), 'utf8').replace(/\r\n?/g, '\n');

  const routeHandler = route => {
    const u = route.request().url();
    if (u === 'https://example.com/docs/guide.md') {
      return route.fulfill({
        status: 200,
        headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/markdown; charset=utf-8' },
        body: '# Remote Guide\n\nLoaded via URL parameter.\n'
      });
    }
    if (u === 'https://example.com/docs/sjis_note.md') {
      return route.fulfill({
        status: 200,
        headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/markdown' },
        body: sjisBuf
      });
    }
    return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'Not Found' });
  };

  // 1) ?url=... での UTF-8 読み込み
  const ctx1 = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const p1 = await ctx1.newPage();
  p1.consoleErrors = [];
  p1.on('console', m => { if (m.type() === 'error') p1.consoleErrors.push(m.text().slice(0, 200)); });
  p1.on('pageerror', e => p1.consoleErrors.push('pageerror: ' + e.message));
  await p1.route('https://example.com/**', routeHandler);
  await p1.goto(`${APP_URL}?mode=fast&url=${encodeURIComponent('https://example.com/docs/guide.md')}`);
  await p1.waitForFunction(() => document.getElementById('markdown-editor') && document.getElementById('markdown-editor').value.includes('# Remote Guide'), null, { timeout: 10000 });
  await waitRendered(p1);
  const queryRes = await p1.evaluate(() => ({
    val: document.getElementById('markdown-editor').value,
    readOnly: document.getElementById('markdown-editor').readOnly,
    title: document.title,
    h1: (document.querySelector('#standard-doc-container h1') || {}).textContent || ''
  }));
  await ctx1.close();

  // 2) #url=... での Shift_JIS 読み込み（decodeMarkdown 経由）
  const ctx2 = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const p2 = await ctx2.newPage();
  await p2.route('https://example.com/**', routeHandler);
  await p2.goto(`${APP_URL}#url=${encodeURIComponent('https://example.com/docs/sjis_note.md')}`);
  await p2.waitForFunction(() => document.getElementById('markdown-editor') && document.getElementById('markdown-editor').value.length > 0, null, { timeout: 10000 });
  await waitRendered(p2);
  // URL から開いた文書も、読み込み時に整える（FR-FILEIO-006）。期待する文書は source.md を同じ部品で整えたもの
  const hashRes = await p2.evaluate(src => ({
    val: document.getElementById('markdown-editor').value,
    readOnly: document.getElementById('markdown-editor').readOnly,
    title: document.title,
    expected: window.LucivoFormatter ? window.LucivoFormatter.format(src).text : null
  }), sjisExpected);
  await ctx2.close();

  // 3) 不正スキーム（javascript:）では通信せず警告トーストを出す
  const ctx3 = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const p3 = await ctx3.newPage();
  const blockedReqs = [];
  p3.on('request', r => { if (!r.url().startsWith('file:')) blockedReqs.push(r.url()); });
  await p3.goto(`${APP_URL}?url=${encodeURIComponent('javascript:alert(1)')}`);
  await p3.waitForFunction(() => (document.getElementById('toast-message') || {}).textContent.includes('http://'), null, { timeout: 5000 }).catch(() => {});
  const badScheme = await p3.evaluate(() => ({
    toast: (document.getElementById('toast-message') || {}).textContent || '',
    val: document.getElementById('markdown-editor').value
  }));
  await ctx3.close();

  // 4) 404 エラー時は失敗トーストを出してクラッシュしない
  const ctx4 = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const p4 = await ctx4.newPage();
  await p4.route('https://example.com/**', routeHandler);
  await p4.goto(`${APP_URL}?url=${encodeURIComponent('https://example.com/missing.md')}`);
  await p4.waitForFunction(() => (document.getElementById('toast-message') || {}).textContent.includes('読み込めませんでした'), null, { timeout: 5000 }).catch(() => {});
  const errRes = await p4.evaluate(() => ({
    toast: (document.getElementById('toast-message') || {}).textContent || '',
    val: document.getElementById('markdown-editor').value
  }));
  await ctx4.close();

  record('TC-FILEIO-050',
    queryRes.val === '# Remote Guide\n\nLoaded via URL parameter.\n'
    && queryRes.readOnly === true && queryRes.title === 'guide.md - Lucivo' && queryRes.h1 === 'Remote Guide'
    && p1.consoleErrors.length === 0
    && hashRes.expected !== null && hashRes.val === hashRes.expected && hashRes.val !== sjisExpected && hashRes.readOnly === true && hashRes.title === 'sjis_note.md - Lucivo'
    && blockedReqs.length === 0 && badScheme.val === '' && badScheme.toast.includes('http / https')
    && errRes.val === '' && errRes.toast.includes('読み込めませんでした'),
    JSON.stringify({ queryRes, hashTitle: hashRes.title, hashMatch: hashRes.val === hashRes.expected, formatted: hashRes.val !== sjisExpected, blockedReqs, badScheme, errRes, consoleErrors: p1.consoleErrors }));

  // Web 版サーバーを起動して、アドレスバー書き換え（replaceState）・blob 読み替え・URL ドロップ・表示状態パラメータを検証する
  const server = await startWebServer();
  try {
    const ghRoute = route => {
      const u = route.request().url();
      if (u === 'https://raw.githubusercontent.com/prankster-freedom/Lucivo/main/docs/guide.md') {
        return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/markdown; charset=utf-8' }, body: '# Blob Rewritten\n' });
      }
      if (u === 'https://raw.githubusercontent.com/prankster-freedom/Lucivo/v1.0/docs/raw.md') {
        return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/markdown; charset=utf-8' }, body: '# Raw Segment\n' });
      }
      if (u === 'https://example.com/docs/guide.md') {
        return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/markdown; charset=utf-8' }, body: '# Remote Guide\n' });
      }
      return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'Not Found' });
    };

    // TC-FILEIO-051: GitHub blob URL の読み替えと ?url= 反映・解除
    const blobUrl = 'https://github.com/prankster-freedom/Lucivo/blob/main/docs/guide.md?raw=true';
    const ctx41 = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const p41 = await ctx41.newPage();
    await p41.route('https://raw.githubusercontent.com/**', ghRoute);
    await mockWebSamples(p41);
    await p41.goto(`${server.url}?url=${encodeURIComponent(blobUrl)}`);
    await p41.waitForFunction(() => document.getElementById('markdown-editor')?.value.includes('# Blob Rewritten'), null, { timeout: 10000 });
    const blobLoadedUrl = await p41.evaluate(() => new URL(window.location.href).searchParams.get('url'));
    await p41.click('#btn-file-menu');
    await p41.click('#menu-sample-notation');
    await p41.waitForFunction(() => document.title === 'notation_sample.md - Lucivo', null, { timeout: 10000 });
    const sampleRawUrl = await p41.evaluate(() => new URL(window.location.href).searchParams.get('url'));
    await p41.click('#btn-file-menu');
    await p41.setInputFiles('#file-input', SAMPLE);
    await p41.waitForFunction(() => !new URL(window.location.href).searchParams.has('url'), null, { timeout: 10000 });
    const afterLocalHasUrl = await p41.evaluate(() => new URL(window.location.href).searchParams.has('url'));
    await ctx41.close();

    const ctx41Err = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const p41Err = await ctx41Err.newPage();
    await p41Err.route('https://raw.githubusercontent.com/**', ghRoute);
    await p41Err.goto(`${server.url}?url=${encodeURIComponent('https://github.com/prankster-freedom/Lucivo/blob/feature/x/docs/missing.md')}`);
    await p41Err.waitForFunction(() => (document.getElementById('toast-message')?.textContent || '').includes('raw URL'), null, { timeout: 5000 }).catch(() => {});
    const blobErrToast = await p41Err.evaluate(() => document.getElementById('toast-message')?.textContent || '');
    await ctx41Err.close();

    record('TC-FILEIO-051',
      blobLoadedUrl === blobUrl
        && Boolean(sampleRawUrl && sampleRawUrl.endsWith('/public/samples/notation_sample.md'))
        && afterLocalHasUrl === false
        && blobErrToast.includes('raw URL'),
      JSON.stringify({ blobLoadedUrl, sampleRawUrl, afterLocalHasUrl, blobErrToast }));

    // TC-FILEIO-052: 公開 URL のドラッグ&ドロップ
    const ctx42 = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const p42 = await ctx42.newPage();
    await p42.route('https://raw.githubusercontent.com/**', ghRoute);
    await p42.route('https://example.com/**', ghRoute);
    await p42.goto(server.url);
    await p42.waitForFunction(() => typeof renderApp === 'function');
    const dropTargetUrl = 'https://github.com/prankster-freedom/Lucivo/raw/v1.0/docs/raw.md';
    await p42.evaluate(u => {
      const dt = new DataTransfer();
      dt.setData('text/uri-list', u);
      dt.setData('text/plain', u);
      window.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    }, dropTargetUrl);
    await p42.waitForFunction(() => document.getElementById('markdown-editor')?.value.includes('# Raw Segment'), null, { timeout: 10000 });
    const urlAfterDrop = await p42.evaluate(() => new URL(window.location.href).searchParams.get('url'));

    // ファイルと URL 同時ドロップ時はファイル優先、?url= は外れる
    await p42.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(['# Local Drop\n'], 'local-drop.md', { type: 'text/markdown' }));
      dt.setData('text/uri-list', 'https://example.com/docs/guide.md');
      window.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    await p42.waitForFunction(() => document.title === 'local-drop.md - Lucivo', null, { timeout: 10000 });
    const afterMixedDrop = await p42.evaluate(() => ({
      val: document.getElementById('markdown-editor')?.value,
      hasUrl: new URL(window.location.href).searchParams.has('url')
    }));

    // 不正スキームのドロップは拒否
    await p42.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData('text/uri-list', 'javascript:alert(1)');
      window.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    await p42.waitForFunction(() => (document.getElementById('toast-message')?.textContent || '').includes('http / https'), null, { timeout: 5000 }).catch(() => {});
    const badDropToast = await p42.evaluate(() => document.getElementById('toast-message')?.textContent || '');
    await ctx42.close();

    record('TC-FILEIO-052',
      urlAfterDrop === dropTargetUrl && afterMixedDrop.val === '# Local Drop\n' && afterMixedDrop.hasUrl === false && badDropToast.includes('http / https'),
      JSON.stringify({ urlAfterDrop, afterMixedDrop, badDropToast }));

    // TC-WORKSPACE-030: URL パラメータによる表示状態の復元と同期
    const ctx43 = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const p43 = await ctx43.newPage();
    await p43.goto(`${server.url}?mode=visual&theme=dark&style=cards&tone=matcha-wagashi&view=code&bad=xxx`);
    await p43.waitForFunction(() => typeof renderApp === 'function');
    const restored = await p43.evaluate(() => ({
      isVisualMode: window.state.isVisualMode,
      appearance: window.state.appearance,
      style: window.state.infographicStyle,
      tone: window.state.tone,
      viewMode: window.state.viewMode,
      histLen: window.history.length
    }));
    await p43.click('#btn-mode-fast');
    await p43.click('#btn-theme-toggle');
    await p43.click('.view-mode-btn[data-view-mode="split"]');
    const afterToggle = await p43.evaluate(() => {
      const sp = new URL(window.location.href).searchParams;
      return {
        hasMode: sp.has('mode'),
        hasTheme: sp.has('theme'),
        hasView: sp.has('view'),
        style: sp.get('style'),
        tone: sp.get('tone'),
        histLen: window.history.length
      };
    });
    // #style=editorial&theme=invalid での復元（style 指定で自動的に visual、不正な theme は無視して light）
    await p43.goto(`${server.url}#style=editorial&theme=invalid`);
    await p43.waitForFunction(() => typeof renderApp === 'function');
    const hashState = await p43.evaluate(() => ({
      isVisualMode: window.state.isVisualMode,
      style: window.state.infographicStyle,
      appearance: window.state.appearance
    }));
    await ctx43.close();

    record('TC-WORKSPACE-030',
      restored.isVisualMode === true && restored.appearance === 'dark' && restored.style === 'cards'
      && restored.tone === 'matcha-wagashi' && restored.viewMode === 'editor'
      && afterToggle.hasMode === true && afterToggle.hasTheme === false && afterToggle.hasView === false
      && afterToggle.style === 'cards' && afterToggle.tone === 'matcha-wagashi'
      && afterToggle.histLen === restored.histLen
      && hashState.isVisualMode === true && hashState.style === 'editorial' && hashState.appearance === 'light',
      JSON.stringify({ restored, afterToggle, hashState }));

    // TC-FILEIO-053: 公開 URL 文書内の相対パス画像・Markdown リンク解決（#280）
    const svgBody = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#2563EB"/></svg>';
    const extraMd = '# Extra Sample\n\n![Flow](images/lucivo-flow.svg)\n\n[Next](notation_sample.md#target-sec)\n';
    const nextMd = '# Notation\n\n' + Array.from({ length: 30 }, (_, i) => `Paragraph ${i}\n`).join('\n') + '\n## Target Sec\n\nFound!\n';
    const ghRelRoute = route => {
      const u = route.request().url();
      if (u === 'https://raw.githubusercontent.com/prankster-freedom/Lucivo/main/public/samples/notation_sample_extra1.md') {
        return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/markdown; charset=utf-8' }, body: extraMd });
      }
      if (u === 'https://raw.githubusercontent.com/prankster-freedom/Lucivo/main/public/samples/images/lucivo-flow.svg') {
        return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'image/svg+xml' }, body: svgBody });
      }
      if (u === 'https://raw.githubusercontent.com/prankster-freedom/Lucivo/main/public/samples/notation_sample.md') {
        return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/markdown; charset=utf-8' }, body: nextMd });
      }
      return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'Not Found' });
    };
    const ctx44 = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const p44 = await ctx44.newPage();
    await p44.route('https://raw.githubusercontent.com/**', ghRelRoute);
    const startBlob = 'https://github.com/prankster-freedom/Lucivo/blob/main/public/samples/notation_sample_extra1.md';
    await p44.goto(`${server.url}?mode=fast&url=${encodeURIComponent(startBlob)}`);
    await p44.waitForFunction(() => document.querySelector('#standard-doc-container img[src*="raw.githubusercontent.com"]')?.complete, null, { timeout: 10000 });
    const relImg = await p44.evaluate(() => {
      const img = document.querySelector('#standard-doc-container img[src*="raw.githubusercontent.com"]');
      return { src: img?.getAttribute('src') || '', naturalWidth: img?.naturalWidth || 0 };
    });
    await p44.click('#standard-doc-container a[href="notation_sample.md#target-sec"]');
    await p44.waitForFunction(() => document.title === 'notation_sample.md - Lucivo', null, { timeout: 10000 });
    await p44.waitForFunction(() => document.getElementById('preview-scroll').scrollTop > 0, null, { timeout: 5000 }).catch(() => {});
    const relLink = await p44.evaluate(() => ({
      urlParam: new URL(window.location.href).searchParams.get('url'),
      scrollTop: document.getElementById('preview-scroll').scrollTop
    }));
    await ctx44.close();

    record('TC-FILEIO-053',
      relImg.src === 'https://raw.githubusercontent.com/prankster-freedom/Lucivo/main/public/samples/images/lucivo-flow.svg'
      && relImg.naturalWidth === 120
      && relLink.urlParam === 'https://github.com/prankster-freedom/Lucivo/blob/main/public/samples/notation_sample.md'
      && relLink.scrollTop > 0,
      JSON.stringify({ relImg, relLink }));

    // TC-FILEIO-054: GitHub tree URL からのフォルダ読み込み（#281）
    const treeJson = {
      truncated: false,
      tree: [
        { path: 'public/samples/README.md', type: 'blob' },
        { path: 'public/samples/guide.md', type: 'blob' },
        { path: 'public/samples/sub/detail.md', type: 'blob' },
        { path: 'public/samples/.hidden/secret.md', type: 'blob' },
        { path: 'public/samples/images/lucivo-flow.svg', type: 'blob' },
        { path: 'other/skip.md', type: 'blob' }
      ]
    };
    const treeUrl = 'https://github.com/prankster-freedom/Lucivo/tree/main/public/samples';
    const ctx45 = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const p45 = await ctx45.newPage();
    await p45.route('https://api.github.com/repos/**', route => route.fulfill({
      status: 200,
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
      body: JSON.stringify(treeJson)
    }));
    await p45.route('https://raw.githubusercontent.com/**', route => {
      const u = route.request().url();
      if (u.endsWith('/public/samples/README.md')) {
        return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/markdown; charset=utf-8' }, body: '# Samples Readme\n\n![Flow](images/lucivo-flow.svg)\n' });
      }
      if (u.endsWith('/public/samples/sub/detail.md')) {
        return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/markdown; charset=utf-8' }, body: '# Sub Detail\n' });
      }
      if (u.endsWith('/public/samples/images/lucivo-flow.svg')) {
        return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'image/svg+xml' }, body: svgBody });
      }
      return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'Not Found' });
    });
    await p45.goto(`${server.url}?mode=fast&url=${encodeURIComponent(treeUrl)}`);
    await p45.waitForFunction(() => document.title === 'README.md - Lucivo', null, { timeout: 10000 });
    await p45.waitForFunction(() => document.querySelector('#standard-doc-container img')?.complete, null, { timeout: 10000 });
    const treeInit = await p45.evaluate(() => ({
      items: Array.from(document.querySelectorAll('#folder-list .folder-list-item')).map(el => el.textContent.trim()),
      imgWidth: document.querySelector('#standard-doc-container img')?.naturalWidth || 0,
      urlParam: new URL(window.location.href).searchParams.get('url')
    }));
    await p45.click('#folder-list .folder-list-item[data-path="sub/detail.md"]');
    await p45.waitForFunction(() => document.title === 'detail.md - Lucivo', null, { timeout: 10000 });
    const afterSub = await p45.evaluate(() => ({
      val: document.getElementById('markdown-editor')?.value,
      urlParam: new URL(window.location.href).searchParams.get('url')
    }));
    await p45.click('#btn-folder-close');
    const afterCloseUrl = await p45.evaluate(() => new URL(window.location.href).searchParams.has('url'));
    await ctx45.close();

    // API 403 レート制限時のエラー通知
    const ctx45Err = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const p45Err = await ctx45Err.newPage();
    await p45Err.route('https://api.github.com/repos/**', route => route.fulfill({ status: 403, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' }));
    await p45Err.goto(`${server.url}?url=${encodeURIComponent(treeUrl)}`);
    await p45Err.waitForFunction(() => (document.getElementById('toast-message')?.textContent || '').includes('制限'), null, { timeout: 5000 }).catch(() => {});
    const rateToast = await p45Err.evaluate(() => document.getElementById('toast-message')?.textContent || '');
    await ctx45Err.close();

    // スラッシュ入りブランチ名の GitHub tree URL 解決（#370）
    const slashTreeUrl = 'https://github.com/prankster-freedom/Lucivo/tree/feature/Gemini-color-tones-review/doc/0.DTP';
    const ctx45Slash = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const p45Slash = await ctx45Slash.newPage();
    const slashApiHits = [];
    await p45Slash.route('https://api.github.com/repos/**', route => {
      const u = route.request().url();
      slashApiHits.push(u);
      if (u.includes('/git/matching-refs/heads/feature')) {
        return route.fulfill({
          status: 200,
          headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
          body: JSON.stringify([
            { ref: 'refs/heads/feature/pre-test' },
            { ref: 'refs/heads/feature/Gemini-color-tones-review' }
          ])
        });
      }
      if (u.includes('/git/trees/feature/Gemini-color-tones-review?recursive=1')) {
        return route.fulfill({
          status: 200,
          headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            truncated: false,
            tree: [
              { path: 'doc/0.DTP/README.md', type: 'blob' },
              { path: 'doc/0.DTP/notes.md', type: 'blob' }
            ]
          })
        });
      }
      return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' });
    });
    await p45Slash.route('https://raw.githubusercontent.com/**', route => {
      const u = route.request().url();
      if (u.includes('/feature/Gemini-color-tones-review/doc/0.DTP/README.md')) {
        return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/markdown; charset=utf-8' }, body: '# Slash Branch OK\n' });
      }
      return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'Not Found' });
    });
    await p45Slash.goto(`${server.url}?url=${encodeURIComponent(slashTreeUrl)}`);
    await p45Slash.waitForFunction(() => document.title === 'README.md - Lucivo', null, { timeout: 10000 });
    const slashResult = await p45Slash.evaluate(() => ({
      items: Array.from(document.querySelectorAll('#folder-list .folder-list-item')).map(el => el.textContent.trim()),
      val: document.getElementById('markdown-editor')?.value,
      urlParam: new URL(window.location.href).searchParams.get('url')
    }));
    await ctx45Slash.close();

    record('TC-FILEIO-054',
      treeInit.items.includes('README.md') && treeInit.items.includes('guide.md') && treeInit.items.includes('detail.md')
      && !treeInit.items.some(t => t.includes('secret') || t.includes('skip'))
      && treeInit.imgWidth === 120 && treeInit.urlParam === treeUrl
      && afterSub.val === '# Sub Detail\n' && afterSub.urlParam === treeUrl
      && afterCloseUrl === false
      && rateToast.includes('利用回数制限')
      && slashApiHits.some(u => u.includes('/git/matching-refs/heads/feature'))
      && slashResult.items.includes('README.md') && slashResult.items.includes('notes.md')
      && slashResult.val === '# Slash Branch OK\n' && slashResult.urlParam === slashTreeUrl,
      JSON.stringify({ treeInit, afterSub, afterCloseUrl, rateToast, slashResult }));

    // TC-FILEIO-055: 起動画面の公開 URL 貼り付け入力欄（スマホ幅 390px 含む、#373）
    const ctx50 = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p50 = await ctx50.newPage();
    let p50UnexpectedFetch = false;
    await p50.route('https://example.test/**', route => {
      if (route.request().url().endsWith('/mobile-url.md')) {
        return route.fulfill({
          status: 200,
          headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/markdown; charset=utf-8' },
          body: '# Mobile URL Opened\n'
        });
      }
      p50UnexpectedFetch = true;
      return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'Not Found' });
    });
    await p50.goto(`${server.url}?mode=fast`);
    await p50.waitForSelector('.empty-guide-url-form [data-empty-url-input]');
    const mobileLayout = await p50.evaluate(() => ({
      noOverflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
      formVisible: Boolean(document.querySelector('#standard-doc-container [data-empty-url-form]'))
    }));
    await p50.fill('#standard-doc-container [data-empty-url-input]', 'javascript:alert(1)');
    await p50.click('#standard-doc-container [data-empty-url-form] button[type="submit"]');
    await p50.waitForFunction(() => (document.getElementById('toast-message')?.textContent || '').includes('http / https'), null, { timeout: 5000 });
    const invalidToast50 = await p50.evaluate(() => document.getElementById('toast-message')?.textContent || '');
    const targetUrl50 = 'https://example.test/docs/mobile-url.md';
    await p50.fill('#standard-doc-container [data-empty-url-input]', targetUrl50);
    await p50.click('#standard-doc-container [data-empty-url-form] button[type="submit"]');
    await p50.waitForFunction(() => document.title === 'mobile-url.md - Lucivo', null, { timeout: 10000 });
    const loaded50 = await p50.evaluate(() => ({
      val: document.getElementById('markdown-editor')?.value,
      urlParam: new URL(window.location.href).searchParams.get('url')
    }));
    await ctx50.close();
    record('TC-FILEIO-055',
      mobileLayout.noOverflow && mobileLayout.formVisible && !p50UnexpectedFetch
      && invalidToast50.includes('http / https')
      && loaded50.val === '# Mobile URL Opened\n' && loaded50.urlParam === targetUrl50,
      JSON.stringify({ mobileLayout, invalidToast50, loaded50, p50UnexpectedFetch }));

    // TC-WORKSPACE-031: 狭い画面（< 1024px）でも view=canvas 等のカスタマイズ済み URL パラメータが保持される（#307）
    const ctx47 = await browser.newContext({ viewport: { width: 900, height: 800 } });
    const p47 = await ctx47.newPage();
    await p47.goto(server.url);
    await p47.waitForFunction(() => typeof renderApp === 'function', null, { timeout: 10000 });
    await p47.evaluate(() => {
      document.querySelector('.view-mode-btn[data-view-mode="canvas"]')?.click();
      document.getElementById('mode-visual-btn')?.click();
      document.querySelector('.info-style-btn[data-info-style="cards"]')?.click();
      document.querySelector('#tone-menu .tone-menu-item[data-tone-id="cobalt-workshop"]')?.click();
    });
    await waitRendered(p47);
    const sharedQuery = await p47.evaluate(() => window.location.search);
    await ctx47.close();
    record('TC-WORKSPACE-031',
      sharedQuery.includes('view=canvas') && !sharedQuery.includes('mode=')
      && sharedQuery.includes('style=cards') && sharedQuery.includes('tone=cobalt-workshop'),
      JSON.stringify({ sharedQuery }));

    // TC-FILEIO-048: 起動画面サムネイルカード（Web 版 9 枚・別タブ遷移 / スタンドアロン版 7 枚・戻る対応・3 モード帯上段配置、FR-FILEIO-001, FR-FILEIO-015）
    const ctx51 = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ja-JP' });
    const p51 = await ctx51.newPage();
    await mockWebSamples(p51);
    await p51.goto(server.url);
    await p51.waitForFunction(() => document.querySelectorAll('.empty-guide-sample-card').length === 9, null, { timeout: 10000 });
    await p51.evaluate(() => {
      document.querySelectorAll('.empty-guide-sample-thumb img').forEach(img => img.scrollIntoView({ block: 'center' }));
    });
    await p51.waitForFunction(
      () => Array.from(document.querySelectorAll('.empty-guide-sample-thumb img')).every(img => img.complete && img.naturalWidth > 0),
      null,
      { timeout: 10000 }
    ).catch(() => {});
    const webCards = await p51.evaluate(() => {
      const modesRect = document.querySelector('.empty-guide-modes')?.getBoundingClientRect();
      const samplesRect = document.querySelector('.empty-guide-samples')?.getBoundingClientRect();
      return {
        ids: Array.from(document.querySelectorAll('.empty-guide-sample-card')).map(c => c.getAttribute('data-sample-card')),
        thumbsOk: Array.from(document.querySelectorAll('.empty-guide-sample-thumb img')).every(img => img.complete && img.naturalWidth > 0),
        notationLinks: document.querySelectorAll('[data-sample-card="notation"] .empty-guide-sample-link').length,
        allBlankTarget: Array.from(document.querySelectorAll('.empty-guide-sample-link')).every(a => a.getAttribute('target') === '_blank'),
        visualHref: document.querySelector('[data-sample-card="visual"] .empty-guide-sample-link')?.getAttribute('href') || '',
        stageHref: document.querySelector('[data-sample-card="stage"] .empty-guide-sample-link')?.getAttribute('href') || '',
        museumHref: document.querySelector('[data-sample-card="color-museum"] .empty-guide-sample-link')?.getAttribute('href') || '',
        modesAboveSamples: Boolean(modesRect && samplesRect && modesRect.bottom <= samplesRect.top + 2)
      };
    });
    const [p51NotationTab] = await Promise.all([
      ctx51.waitForEvent('page'),
      p51.click('[data-sample-card="notation"] .empty-guide-sample-link')
    ]);
    await mockWebSamples(p51NotationTab);
    await p51NotationTab.waitForFunction(() => document.title === 'notation_sample.md - Lucivo', null, { timeout: 10000 });
    const webSampleUrl = await p51NotationTab.evaluate(() => new URL(window.location.href).searchParams.get('url') || '');
    await p51NotationTab.close();

    const [p51VisualTab] = await Promise.all([
      ctx51.waitForEvent('page'),
      p51.click('[data-sample-card="visual"] .empty-guide-sample-link')
    ]);
    await mockWebSamples(p51VisualTab);
    await p51VisualTab.waitForFunction(() => document.title === 'visual-sample.md - Lucivo' && document.getElementById('btn-visual-mode')?.classList.contains('is-active'), null, { timeout: 10000 });
    const visualOpened = await p51VisualTab.evaluate(() => ({
      isVisual: document.getElementById('btn-visual-mode')?.classList.contains('is-active') === true,
      hasModeParam: new URL(window.location.href).searchParams.get('mode') === 'visual'
    }));
    await p51VisualTab.close();
    await ctx51.close();

    // スマホ幅 390px で起動画面のカードが横はみ出ししないこと
    const ctx51Mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });
    const p51Mobile = await ctx51Mobile.newPage();
    await p51Mobile.goto(server.url);
    await p51Mobile.waitForFunction(() => document.querySelectorAll('.empty-guide-sample-card').length === 9, null, { timeout: 10000 });
    const narrowOverflow = await p51Mobile.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    await ctx51Mobile.close();

    const p51Dist = await openApp(browser, { viewport: { width: 1280, height: 900 }, locale: 'ja-JP' });
    await p51Dist.evaluate(() => {
      document.querySelectorAll('.empty-guide-sample-thumb img').forEach(img => img.scrollIntoView({ block: 'center' }));
    });
    await p51Dist.waitForFunction(
      () => Array.from(document.querySelectorAll('.empty-guide-sample-thumb img')).every(img => img.complete && img.naturalWidth > 0),
      null,
      { timeout: 10000 }
    ).catch(() => {});
    const distCards = await p51Dist.evaluate(() => ({
      ids: Array.from(document.querySelectorAll('.empty-guide-sample-card')).map(c => c.getAttribute('data-sample-card')),
      thumbsOk: Array.from(document.querySelectorAll('.empty-guide-sample-thumb img')).every(img => img.complete && img.naturalWidth > 0)
    }));
    await p51Dist.click('[data-sample-card="visual"] [data-empty-sample="visual-sample.md"]');
    await p51Dist.waitForFunction(() => document.title === 'visual-sample.md - Lucivo' && document.getElementById('btn-visual-mode')?.classList.contains('is-active'), null, { timeout: 10000 });
    await p51Dist.goBack();
    await p51Dist.waitForFunction(() => Boolean(document.querySelector('.empty-guide')), null, { timeout: 10000 });
    const distBackToGuide = await p51Dist.evaluate(() => Boolean(document.querySelector('.empty-guide')));
    await p51Dist.close();

    record('TC-FILEIO-048',
      JSON.stringify(webCards.ids) === JSON.stringify(['visual', 'stage', 'color-museum', 'git-graph', 'mermaid', 'plantuml', 'structurizr', 'math-plots', 'notation'])
        && webCards.thumbsOk
        && webCards.modesAboveSamples
        && webCards.notationLinks === 2
        && webCards.allBlankTarget
        && webCards.visualHref.includes('mode=visual')
        && webCards.stageHref.includes('present=stage') && webCards.stageHref.includes('theme=dark')
        && webCards.museumHref.includes('present=museum-walk') && webCards.museumHref.includes('theme=dark')
        && !narrowOverflow
        && visualOpened.isVisual && !visualOpened.hasModeParam
        && webSampleUrl.endsWith('/public/samples/notation_sample.md')
        && JSON.stringify(distCards.ids) === JSON.stringify(['visual', 'stage', 'git-graph', 'mermaid', 'plantuml', 'math-plots', 'notation'])
        && distCards.thumbsOk
        && distBackToGuide,
      JSON.stringify({ webCards, narrowOverflow, visualOpened, webSampleUrl, distCards, distBackToGuide }));

    // TC-STAGE-048: present=museum-walk による自動起動と Esc 復帰・スマホ抑止・スタンドアロン無視（FR-STAGE-009）
    const ctx52 = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ja-JP' });
    const p52 = await ctx52.newPage();
    await mockWebSamples(p52);
    const museumRaw = 'https://raw.githubusercontent.com/prankster-freedom/Lucivo/main/public/samples/color-museum-sample.md';
    await p52.goto(`${server.url}?url=${encodeURIComponent(museumRaw)}&mode=visual&theme=dark&present=museum-walk`);
    await p52.waitForFunction(() => document.documentElement.classList.contains('is-museum-walk'), null, { timeout: 15000 });
    const startedState = await p52.evaluate(() => ({
      appearance: document.body.getAttribute('data-appearance'),
      hasPresentParam: new URL(window.location.href).searchParams.has('present'),
      hasUrlParam: new URL(window.location.href).searchParams.get('url') === 'https://raw.githubusercontent.com/prankster-freedom/Lucivo/main/public/samples/color-museum-sample.md'
    }));
    await p52.keyboard.press('Escape');
    await p52.waitForFunction(() => !document.documentElement.classList.contains('is-museum-walk'), null, { timeout: 10000 });
    const afterEsc = await p52.evaluate(() => ({
      appearance: document.body.getAttribute('data-appearance'),
      isVisual: document.getElementById('btn-visual-mode')?.classList.contains('is-active') === true
    }));
    await ctx52.close();

    // スマホ端末（pointer: coarse + 幅 390px）でも起動すること（#397）
    const ctx52Mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'ja-JP' });
    const p52Mobile = await ctx52Mobile.newPage();
    await mockWebSamples(p52Mobile);
    await p52Mobile.goto(`${server.url}?url=${encodeURIComponent(museumRaw)}&mode=visual&theme=dark&present=museum-walk`);
    await p52Mobile.waitForFunction(() => document.documentElement.classList.contains('is-museum-walk'), null, { timeout: 20000 });
    const mobileStarted = await p52Mobile.evaluate(() => document.documentElement.classList.contains('is-museum-walk'));
    await ctx52Mobile.close();

    // スタンドアロン版では present=museum-walk を無視して通常表示になる
    const p52Dist = await openApp(browser, {
      url: `${APP_URL}?mode=visual&theme=dark&present=museum-walk`,
      viewport: { width: 1280, height: 900 },
      locale: 'ja-JP'
    });
    await p52Dist.waitForTimeout(400);
    const distIgnored = await p52Dist.evaluate(() => !document.documentElement.classList.contains('is-museum-walk'));
    await p52Dist.close();

    record('TC-STAGE-048',
      startedState.appearance === 'dark'
        && startedState.hasPresentParam === false
        && startedState.hasUrlParam
        && afterEsc.appearance === 'dark' && afterEsc.isVisual
        && mobileStarted
        && distIgnored,
      JSON.stringify({ startedState, afterEsc, mobileStarted, distIgnored }));
  } finally {
    await server.close();
  }
}


// Markdown の整形（TC-FILEIO-033〜037、FR-FILEIO-006）。messy.md を開くと messy.expected.md になる
async function testFormatter(browser) {
  const page = await openStagePage(browser, { mode: 'fast' });
  const dialogs = [];
  page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  const expected = fs.readFileSync(path.join(FORMAT_FIXTURE, 'messy.expected.md'), 'utf8');
  const raw = fs.readFileSync(path.join(FORMAT_FIXTURE, 'messy.md'), 'utf8');

  // TC-FILEIO-037: 起動しただけでは、整形の部品（js/formatter.js）を読み込まない（NFR-006）
  const atStartup = await page.evaluate(() => ({
    script: Array.from(document.scripts).some(s => /formatter\.js/.test(s.src)),
    global: typeof window.LucivoFormatter !== 'undefined'
  }));

  // TC-FILEIO-033: ファイルを開くと整えて表示し、整えた内容を読み込んだ状態（編集していない）として扱う
  const open = async (file, title) => {
    await page.click('#btn-file-menu');
    await page.setInputFiles('#file-input', file);
    await page.waitForFunction(t => document.title === `${t} - Lucivo`, title);
    await waitRendered(page);
    return page.evaluate(() => ({
      value: document.getElementById('markdown-editor').value,
      dirty: document.getElementById('markdown-editor').value !== lastLoadedMarkdown,
      toast: document.getElementById('toast-message').textContent,
      h1: (document.querySelector('#standard-doc-container h1') || {}).textContent,
      h2: (document.querySelector('#standard-doc-container h2') || {}).textContent,
      // 最初の表（引用の外の表）の本体の行の数
      rows: (document.querySelector('#standard-doc-container > table, #standard-doc-container .table-wrap table, #standard-doc-container table') || { querySelectorAll: () => [] }).querySelectorAll('tbody tr').length,
      br: document.querySelectorAll('#standard-doc-container p br').length
    }));
  };
  const formatted = await open(path.join(FORMAT_FIXTURE, 'messy.md'), 'messy.md');
  record('TC-FILEIO-033', formatted.value === expected && !formatted.dirty && /を読み込みました。.*を整えました$/.test(formatted.toast)
    && formatted.h1 === '見出しの空白がない' && formatted.h2 === '空白が多い見出し' && formatted.rows === 2 && formatted.br === 2 && !atStartup.script,
  JSON.stringify({ sameAsExpected: formatted.value === expected, dirty: formatted.dirty, toast: formatted.toast, h1: formatted.h1, h2: formatted.h2, rows: formatted.rows, br: formatted.br }));

  // TC-FILEIO-034: 整えた文書をもう一度整えても変わらない（何度開いても同じ結果になる）
  const again = await page.evaluate(text => window.LucivoFormatter.format(text), expected);
  record('TC-FILEIO-034', !again.changed && again.text === expected, JSON.stringify({ changed: again.changed, fixes: again.fixes, tables: again.tables }));

  // TC-FILEIO-035: 設定で読み込み時の整形を止めると、開いた文書をそのまま表示する。止めた設定はブラウザに残る
  await page.click('#btn-open-settings');
  const toggleBefore = await page.isChecked('#setting-format-on-load');
  await page.uncheck('#setting-format-on-load');
  await page.click('#btn-close-settings');
  await page.reload();
  await page.waitForFunction(() => typeof renderApp === 'function');
  const toggleAfterReload = await page.evaluate(() => document.getElementById('setting-format-on-load').checked);
  const plain = await open(path.join(FORMAT_FIXTURE, 'messy.md'), 'messy.md');
  record('TC-FILEIO-035', toggleBefore && !toggleAfterReload && plain.value === raw && !plain.dirty && /を読み込みました$/.test(plain.toast),
    JSON.stringify({ toggleBefore, toggleAfterReload, sameAsRaw: plain.value === raw, toast: plain.toast }));

  // TC-FILEIO-036: 設定の「今の文書を整える」で、エディタの文書を整える。整えた内容は保存していない編集として扱う
  await page.click('#btn-open-settings');
  await page.click('#btn-format-now');
  await page.waitForFunction(t => document.getElementById('markdown-editor').value === t, expected, { timeout: 10000 }).catch(() => {});
  const manual = await page.evaluate(() => ({
    value: document.getElementById('markdown-editor').value,
    dirty: document.getElementById('markdown-editor').value !== lastLoadedMarkdown,
    toast: document.getElementById('toast-message').textContent,
    modalClosed: document.getElementById('settings-modal').classList.contains('hidden')
  }));
  record('TC-FILEIO-036', manual.value === expected && manual.dirty && /を整えました（保存すると反映されます）$/.test(manual.toast) && manual.modalClosed,
    JSON.stringify({ sameAsExpected: manual.value === expected, dirty: manual.dirty, toast: manual.toast, modalClosed: manual.modalClosed }));

  // TC-FILEIO-037: 同梱サンプルは、読み込み時の整形をオンにしていても整えない（DD-FILEIO-083）
  await page.click('#btn-open-settings');
  await page.check('#setting-format-on-load');
  await page.click('#btn-close-settings');
  const sampleFile = 'notation-extra-01-headings.md';
  await page.click('#btn-file-menu');
  await page.click('#menu-sample-notation-extra-group');
  await page.click(`[data-sample-file="${sampleFile}"]`);
  await page.waitForFunction(t => document.title === `${t} - Lucivo`, sampleFile);
  await waitRendered(page);
  const sampleValue = await page.evaluate(() => document.getElementById('markdown-editor').value);
  const sampleRaw = fs.readFileSync(path.join(APP_DIR, 'samples', sampleFile), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  record('TC-FILEIO-037', sampleValue === sampleRaw && !atStartup.global && dialogs.length === 1,
    JSON.stringify({ sameAsFile: sampleValue === sampleRaw, startupGlobal: atStartup.global, dialogs }));
  await page.context().close();
}

// TC-MARKDOWN-027 GFM の脚注（FR-MARKDOWN-008）。高速モードは文書の末尾に、Visualモードは参照した章の末尾に一覧を置く

module.exports = {
  testUrlLoading,
  testFormatter
};
