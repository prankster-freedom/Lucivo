// VS Code 拡張版の Webview の中の Lucivo（テスト仕様: doc/4.test_spec/delivery.md TC-DELIVERY-027・028）。
// 実際の Webview と同じく、アセットと文書を https: の URL から配り、拡張と同じ HTML（<base>・CSP）で開く。
// acquireVsCodeApi は、送ったメッセージを記録する代わりのものにする（実機の確認は tests/vscode-extension/）
const path = require('path');
const fs = require('fs');
const { ROOT_DIR, SHOT_DIR, record } = require('./helpers.cjs');
const { buildWebviewHtml } = require('../../vscode-extension/src/webview-html.cjs');

const ORIGIN = 'https://lucivo-webview.test';
const APP_DIR = path.join(ROOT_DIR, 'vscode-extension', 'media', 'app');
const DOCS_DIR = path.join(ROOT_DIR, 'tests', 'vscode-extension', 'fixtures', 'docs');
const CONTENT_TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.md': 'text/markdown', '.txt': 'text/plain' };

function serveFile(route, baseDir, relPath) {
  const file = path.join(baseDir, decodeURIComponent(relPath));
  if (!file.startsWith(baseDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: CONTENT_TYPES[path.extname(file)] || 'application/octet-stream' });
}

async function openWebview(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  const errors = [];
  const external = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const html = buildWebviewHtml(fs.readFileSync(path.join(APP_DIR, 'index.html'), 'utf8'), { baseUri: `${ORIGIN}/app/`, cspSource: ORIGIN });
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) {
      external.push(url.href);
      return route.abort();
    }
    if (url.pathname === '/webview.html') return route.fulfill({ status: 200, body: html, contentType: 'text/html' });
    if (url.pathname.startsWith('/app/')) return serveFile(route, APP_DIR, url.pathname.slice('/app/'.length));
    if (url.pathname.startsWith('/docs/')) return serveFile(route, DOCS_DIR, url.pathname.slice('/docs/'.length));
    return route.fulfill({ status: 404, body: '' });
  });
  await page.addInitScript(() => {
    window.__vscodeMessages = [];
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', e => window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
    window.acquireVsCodeApi = () => ({ postMessage: message => window.__vscodeMessages.push(message) });
  });
  await page.goto(`${ORIGIN}/webview.html`);
  return { ctx, page, errors, external };
}

async function postDocument(page, fileName) {
  const text = fs.readFileSync(path.join(DOCS_DIR, fileName), 'utf8');
  await page.evaluate(([text, fileName, baseUrl]) => {
    window.postMessage({ type: 'document', text, fileName, baseUrl }, '*');
  }, [text, fileName, `${ORIGIN}/docs/${fileName}`]);
}

async function testVscodeWebview(browser) {
  if (!fs.existsSync(path.join(APP_DIR, 'index.html'))) {
    record('TC-DELIVERY-027', false, 'vscode-extension/media/app/ がありません（node tools/build-app.cjs --prod --channel vscode）');
    record('TC-DELIVERY-028', false, 'vscode-extension/media/app/ がありません');
    return;
  }
  const { ctx, page, errors, external } = await openWebview(browser);
  try {
    await page.waitForFunction(() => window.__vscodeMessages.some(m => m.type === 'ready'), null, { timeout: 20000 });
    await postDocument(page, 'sample.md');
    await page.waitForFunction(() => document.querySelector('#visual-stage-container svg[id^="mermaid"], #visual-stage-container .diagram-card svg')
      && window.__vscodeMessages.some(m => m.type === 'rendered'), null, { timeout: 30000 });
    await page.waitForFunction(() => {
      const img = document.querySelector('#preview-scroll img[alt="ロゴ"]');
      return img && img.complete && img.naturalWidth > 0;
    }, null, { timeout: 10000 }).catch(() => {});

    // TC-DELIVERY-027: 既定で Visualモード・縦スクロールで文書を受け取って描き、相対パスの画像を文書の URL を基準に読み、CSP の違反とエラーを起こさない
    const render = await page.evaluate(() => {
      const img = document.querySelector('#preview-scroll img[alt="ロゴ"]');
      const rendered = window.__vscodeMessages.filter(m => m.type === 'rendered').pop();
      const visContainer = document.getElementById('visual-stage-container');
      const wrap = visContainer?.querySelector('.exhibition-wrap');
      return {
        h1: document.querySelector('#preview-scroll h1')?.textContent.trim(),
        isVisualMode: Boolean(window.state && window.state.isVisualMode),
        visualLayout: window.state ? window.state.visualLayout : null,
        htmlVisualLayout: document.documentElement.dataset.visualLayout || null,
        singlePageWrap: Boolean(wrap && wrap.classList.contains('is-single-page')),
        mermaid: Boolean(document.querySelector('#visual-stage-container svg[id^="mermaid"], #visual-stage-container .diagram-card svg')),
        imgSrc: img ? img.getAttribute('src') : null,
        imgLoaded: Boolean(img && img.naturalWidth > 0),
        rendered,
        title: document.title,
        csp: window.__cspViolations
      };
    });
    record('TC-DELIVERY-027',
      render.h1 === 'VS Code 拡張版の確認'
        && render.isVisualMode && render.visualLayout === 'scroll'
        && render.htmlVisualLayout === 'scroll' && render.singlePageWrap
        && render.mermaid && render.imgLoaded
        && render.imgSrc === 'https://lucivo-webview.test/docs/images/logo.svg'
        && render.rendered && render.rendered.headingCount === 3
        && render.csp.length === 0 && errors.length === 0 && external.length === 0,
      JSON.stringify({ ...render, errors: errors.slice(0, 5), external: external.slice(0, 5) }));

    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOT_DIR, 'vscode-webview.png') });

    // TC-DELIVERY-028: ファイル操作・保存・Lucivo 側のエディタ・更新確認・計測の設定を出さず、相対パスの .md へのリンクは拡張へ渡す
    const hidden = await page.evaluate(() => {
      const shown = id => {
        const el = document.getElementById(id);
        return Boolean(el) && getComputedStyle(el).display !== 'none' && !el.hidden;
      };
      return {
        openMenu: shown('open-menu-wrap'),
        mobileFile: shown('mobile-file-wrap'),
        saveMenu: shown('save-menu-wrap'),
        editor: shown('pane-editor'),
        viewPills: shown('desktop-view-pills'),
        update: shown('header-update-wrap'),
        analytics: shown('setting-analytics-section'),
        preview: shown('pane-preview'),
        channel: document.documentElement.getAttribute('data-channel')
      };
    });
    await page.click('#preview-scroll a[href="other.md"]');
    await page.waitForFunction(() => window.__vscodeMessages.some(m => m.type === 'openLink'), null, { timeout: 5000 }).catch(() => {});
    const link = await page.evaluate(() => ({
      message: window.__vscodeMessages.find(m => m.type === 'openLink') || null,
      h1: document.querySelector('#preview-scroll h1')?.textContent.trim()
    }));
    const allHidden = !hidden.openMenu && !hidden.mobileFile && !hidden.saveMenu && !hidden.editor && !hidden.viewPills && !hidden.update && !hidden.analytics;
    record('TC-DELIVERY-028',
      hidden.channel === 'vscode' && hidden.preview && allHidden
        && link.message && link.message.href === 'other.md' && link.h1 === 'VS Code 拡張版の確認',
      JSON.stringify({ hidden, link }));

    // TC-DELIVERY-036: ステージ発表モードの開始・終了で stageShow メッセージを拡張へ送る（#586）
    await page.click('#btn-stage-show');
    await page.waitForFunction(() => window.__vscodeMessages.some(m => m.type === 'stageShow' && m.active === true), null, { timeout: 10000 });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__vscodeMessages.some(m => m.type === 'stageShow' && m.active === false), null, { timeout: 10000 });
    const stageMessages = await page.evaluate(() => window.__vscodeMessages.filter(m => m.type === 'stageShow'));
    record('TC-DELIVERY-036',
      stageMessages.length === 2 && stageMessages[0].active === true && stageMessages[1].active === false,
      JSON.stringify({ stageMessages }));

    // TC-DELIVERY-038: エディタ行追従（revealLine）、プレビュークリック逆方向通知（revealEditorLine）、syncConfig=off 抑止（#653）
    const longMd = [
      '# 位置連動テスト',
      '',
      ...Array.from({ length: 18 }, (_, i) => `導入の段落 ${i + 1}。スクロール検証のための本文テキストです。`),
      '',
      '## 第2章 見出し',
      '',
      ...Array.from({ length: 18 }, (_, i) => `第2章の段落 ${i + 1}。スクロール検証のための本文テキストです。`),
      '',
      '## 第3章 見出し',
      '',
      ...Array.from({ length: 18 }, (_, i) => `第3章の段落 ${i + 1}。スクロール検証のための本文テキストです。`)
    ].join('\n');
    await page.evaluate(([text, baseUrl]) => {
      window.postMessage({ type: 'document', text, fileName: 'sync-test.md', baseUrl }, '*');
    }, [longMd, `${ORIGIN}/docs/sync-test.md`]);
    await page.waitForFunction(() => window.__vscodeMessages.some(m => m.type === 'rendered' && m.fileName === 'sync-test.md'), null, { timeout: 10000 });

    const syncInfo = await page.evaluate(() => {
      const headings = Array.from(document.querySelectorAll('#preview-scroll [data-src-line]'));
      const scroller = document.getElementById('preview-scroll');
      return {
        initialTop: scroller ? scroller.scrollTop : -1,
        lines: headings.map(h => Number(h.dataset.srcLine))
      };
    });
    const lastHeadingLine = syncInfo.lines[syncInfo.lines.length - 1];
    await page.evaluate(line => {
      window.postMessage({ type: 'revealLine', line, source: 'selection' }, '*');
    }, lastHeadingLine);
    await page.waitForFunction(() => {
      const scroller = document.getElementById('preview-scroll');
      return scroller && scroller.scrollTop > 100;
    }, null, { timeout: 5000 }).catch(() => {});
    const scrolledTop = await page.evaluate(() => document.getElementById('preview-scroll')?.scrollTop ?? -1);

    // プレビューの第2章見出し（先頭スラブ見出し）をクリックすると revealEditorLine が送信される
    const firstChapterLine = syncInfo.lines[0];
    await page.click(`#preview-scroll [data-src-line="${firstChapterLine}"]`);
    await page.waitForFunction(() => window.__vscodeMessages.some(m => m.type === 'revealEditorLine'), null, { timeout: 5000 }).catch(() => {});
    const clickMsg = await page.evaluate(() => window.__vscodeMessages.filter(m => m.type === 'revealEditorLine').pop() || null);

    // syncConfig: off にすると revealLine・クリックともに反応しない
    await page.evaluate(() => {
      window.postMessage({ type: 'syncConfig', mode: 'off' }, '*');
    });
    const beforeOffCount = await page.evaluate(() => window.__vscodeMessages.filter(m => m.type === 'revealEditorLine').length);
    const beforeOffTop = await page.evaluate(() => document.getElementById('preview-scroll')?.scrollTop ?? -1);
    // 現在位置と異なる見出し行へ revealLine を送り、page.click() の自動スクロールと分離して無移動を確認する
    const offTargetLine = beforeOffTop < 100 ? lastHeadingLine : 0;
    await page.evaluate(line => {
      window.postMessage({ type: 'revealLine', line, source: 'selection', force: true }, '*');
    }, offTargetLine);
    await page.waitForTimeout(150);
    const afterRevealOffTop = await page.evaluate(() => document.getElementById('preview-scroll')?.scrollTop ?? -1);

    await page.click(`#preview-scroll [data-src-line="${lastHeadingLine}"]`);
    await page.waitForTimeout(150);
    const afterOff = await page.evaluate(() => ({
      count: window.__vscodeMessages.filter(m => m.type === 'revealEditorLine').length,
      top: document.getElementById('preview-scroll')?.scrollTop ?? -1
    }));

    record('TC-DELIVERY-038',
      syncInfo.lines.length >= 2
        && scrolledTop > 100
        && Boolean(clickMsg && clickMsg.line === firstChapterLine)
        && afterRevealOffTop === beforeOffTop
        && afterOff.count === beforeOffCount,
      JSON.stringify({ syncInfo, scrolledTop, clickMsg, beforeOffCount, beforeOffTop, offTargetLine, afterRevealOffTop, afterOff }));

    // TC-DELIVERY-039: VS Code 拡張版 Webview でのスタイル別見出し書体・Structurizr C4 図・設定 [hidden] 表示制御（#673, #602）
    const bundledAssets = {
      circlesCss: fs.existsSync(path.join(APP_DIR, 'vendor', 'style-fonts', 'circles.css')),
      editorialCss: fs.existsSync(path.join(APP_DIR, 'vendor', 'style-fonts', 'editorial.css')),
      minimalismCss: fs.existsSync(path.join(APP_DIR, 'vendor', 'style-fonts', 'minimalism.css')),
      fontLicenses: fs.existsSync(path.join(APP_DIR, 'vendor', 'style-fonts', 'THIRD_PARTY_LICENSES.txt')),
      structurizrJs: fs.existsSync(path.join(APP_DIR, 'js', 'structurizr.js')),
      structurizrLicenses: fs.existsSync(path.join(APP_DIR, 'js', 'STRUCTURIZR_LICENSES.txt'))
    };

    const c4Md = [
      '# VS Code C4 モデル確認',
      '',
      '```structurizr',
      'workspace "VS Code C4" {',
      '  model {',
      '    u = person "利用者"',
      '    sys = softwareSystem "システム" {',
      '      web = container "Web UI" "SPA"',
      '      api = container "API" "REST"',
      '      web -> api "呼び出し"',
      '    }',
      '    u -> web "閲覧"',
      '  }',
      '  views {',
      '    systemContext sys "Context" { include * autoLayout }',
      '    container sys "Containers" { include * autoLayout }',
      '  }',
      '}',
      '```'
    ].join('\n');
    await page.evaluate(([text, baseUrl]) => {
      window.postMessage({ type: 'document', text, fileName: 'c4-test.md', baseUrl }, '*');
    }, [c4Md, `${ORIGIN}/docs/c4-test.md`]);
    await page.waitForFunction(() => document.querySelector('#visual-stage-container svg.lucivo-c4-svg'), null, { timeout: 20000 });

    const c4Before = await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll('#visual-stage-container .lucivo-c4-view-btn'));
      return {
        hasGlobal: Boolean(window.LucivoStructurizr),
        hasSvg: Boolean(document.querySelector('#visual-stage-container svg.lucivo-c4-svg')),
        tabCount: tabs.length,
        activeKey: tabs.find(b => b.getAttribute('aria-selected') === 'true')?.dataset.viewKey || null
      };
    });
    const secondTab = page.locator('#visual-stage-container .lucivo-c4-view-btn').nth(1);
    if (await secondTab.count()) await secondTab.click();
    await page.waitForFunction(() => {
      const active = document.querySelector('#visual-stage-container .lucivo-c4-view-btn[aria-selected="true"]');
      return active && active.dataset.viewKey === 'Containers';
    }, null, { timeout: 10000 }).catch(() => {});
    const c4AfterKey = await page.evaluate(() =>
      document.querySelector('#visual-stage-container .lucivo-c4-view-btn[aria-selected="true"]')?.dataset.viewKey || null
    );

    // スタイル別見出し書体（circles・editorial）の遅延読み込み確認
    await page.evaluate(() => {
      document.querySelector('.info-style-btn[data-info-style="circles"]')?.click();
    });
    await page.waitForFunction(() => document.documentElement.classList.contains('has-style-font-circles'), null, { timeout: 10000 }).catch(() => {});
    await page.evaluate(() => {
      document.querySelector('.info-style-btn[data-info-style="editorial"]')?.click();
    });
    await page.waitForFunction(() => document.documentElement.classList.contains('has-style-font-editorial'), null, { timeout: 10000 }).catch(() => {});

    const fontsAndSettings = await page.evaluate(() => {
      const styleCacheEl = document.getElementById('setting-style-cache-section');
      const analyticsEl = document.getElementById('setting-analytics-section');
      const museumEl = document.getElementById('setting-museum-light-section');
      return {
        circlesClass: document.documentElement.classList.contains('has-style-font-circles'),
        editorialClass: document.documentElement.classList.contains('has-style-font-editorial'),
        circlesLink: Boolean(document.querySelector('link[data-style-font-href$="vendor/style-fonts/circles.css"]')),
        editorialLink: Boolean(document.querySelector('link[data-style-font-href$="vendor/style-fonts/editorial.css"]')),
        styleCacheDisplay: styleCacheEl ? getComputedStyle(styleCacheEl).display : null,
        analyticsDisplay: analyticsEl ? getComputedStyle(analyticsEl).display : null,
        museumDisplay: museumEl ? getComputedStyle(museumEl).display : null,
        csp: window.__cspViolations
      };
    });

    const allBundled = Object.values(bundledAssets).every(Boolean);
    record('TC-DELIVERY-039',
      allBundled
        && c4Before.hasGlobal && c4Before.hasSvg && c4Before.tabCount === 2 && c4AfterKey === 'Containers'
        && fontsAndSettings.circlesClass && fontsAndSettings.editorialClass
        && fontsAndSettings.circlesLink && fontsAndSettings.editorialLink
        && fontsAndSettings.styleCacheDisplay === 'flex'
        && fontsAndSettings.analyticsDisplay === 'none'
        && fontsAndSettings.museumDisplay === 'none'
        && fontsAndSettings.csp.length === 0 && errors.length === 0 && external.length === 0,
      JSON.stringify({ bundledAssets, c4Before, c4AfterKey, fontsAndSettings, errors: errors.slice(0, 5), external: external.slice(0, 5) }));
  } finally {
    await ctx.close();
  }
}

module.exports = { testVscodeWebview };
