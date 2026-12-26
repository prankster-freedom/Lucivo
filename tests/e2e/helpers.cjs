// Lucivo のブラウザ動作確認スクリプト（テスト仕様: doc/4.test_spec/）
// 使い方: node tests/e2e.cjs
// 出力: work/test/（結果 JSON と図の画像。git 管理外）
const path = require('path');
const fs = require('fs');
const { chromium, webkit } = require('playwright');

const E2E_BROWSER = (process.env.E2E_BROWSER || 'chromium').toLowerCase();
if (E2E_BROWSER !== 'chromium' && E2E_BROWSER !== 'webkit') {
  console.error(`未対応の E2E_BROWSER です: ${process.env.E2E_BROWSER}（chromium または webkit を指定してください）`);
  process.exit(1);
}
const isWebKit = E2E_BROWSER === 'webkit';

const ROOT_DIR = path.resolve(__dirname, '../..');
// file:// で開く E2E はスタンドアロン版（dist/）を検査し、Web 版のテストは public/ をサーバーで配る（doc/2.ARCHITECTURE.md 6.1）
const APP_DIR = path.join(ROOT_DIR, 'dist');
const WEB_DIR = path.join(ROOT_DIR, 'public');
if (process.env.E2E_LIST_ONLY !== '1' && !fs.existsSync(path.join(APP_DIR, 'index.html'))) {
  console.error('dist/index.html がありません。先に npm run build:standalone を実行してください。');
  process.exit(1);
}
const { pathToFileURL } = require('url');
const APP_URL = pathToFileURL(path.join(APP_DIR, 'index.html')).href;
const SAMPLE = path.join(APP_DIR, 'samples', 'notation_sample.md');
const OUT_DIR = process.env.E2E_OUT_DIR ? path.resolve(ROOT_DIR, process.env.E2E_OUT_DIR) : path.join(ROOT_DIR, 'work', 'test');
const SHOT_DIR = path.join(OUT_DIR, 'shots');
// 目視確認用ゲラ画像の撮影は明示指定（E2E_CAPTURE_SHOTS=1）時のみ行い、通常 CI の実行時間と資源消費を削減する
const CAPTURE_SHOTS = process.env.E2E_CAPTURE_SHOTS === '1';
const ALL_STYLES_E2E = process.env.E2E_ALL_STYLES === '1' || CAPTURE_SHOTS;
const VISUAL_STYLES = [
  'glassmorphism', 'bento', 'neumorphism', 'cyberpunk', 'cottagecore',
  'pixel', 'minimalism', 'japandi', 'wabisabi',
  'shapes', 'cards', 'circles', 'editorial', 'swiss', 'synthwave', 'deco'
];
// Mermaid 描画 E2E の代表スタイル群（全 16 スタイルのテーマ定義・既定外観・WCAG 契約は L1 themes-and-cache.test.cjs で網羅）。
// 全 34 モード（16 スタイル×Light/Dark＋std）を回す場合は E2E_ALL_STYLES=1 または E2E_CAPTURE_SHOTS=1 を指定する
const CORE_DIAGRAM_STYLES = [
  'minimalism', 'shapes', 'cards', 'circles', 'editorial', 'swiss', 'synthwave', 'deco'
];
const MODES = [
  { style: 'std', appearance: 'light' }, { style: 'std', appearance: 'dark' },
  ...VISUAL_STYLES.map(style => ({ style, appearance: 'light' })),
  // Dark の Visual Stage は全スタイル確かめる
  ...VISUAL_STYLES.map(style => ({ style, appearance: 'dark' }))
];
const DIAGRAM_MODES = ALL_STYLES_E2E
  ? MODES
  : [
    { style: 'std', appearance: 'light' }, { style: 'std', appearance: 'dark' },
    ...CORE_DIAGRAM_STYLES.map(style => ({ style, appearance: 'light' })),
    ...CORE_DIAGRAM_STYLES.map(style => ({ style, appearance: 'dark' }))
  ];

async function captureShot(target, filename, opts = {}) {
  if (!CAPTURE_SHOTS || !target) return false;
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  await target.screenshot({ path: path.join(SHOT_DIR, filename), ...opts });
  return true;
}

// samples/visual-sample.md の発表のシーン数（表紙 + 前書き + 17 章）。章を増減したらここだけを直す
const SHOWCASE_SCENES = 19;
const sceneCount = n => `${String(n).padStart(2, '0')} / ${String(SHOWCASE_SCENES).padStart(2, '0')}`;

// スイートは並列に流れるため、どのスイートの記録かを AsyncLocalStorage で引き継ぐ（tests/e2e.cjs が設定する）
const { AsyncLocalStorage } = require('async_hooks');
const suiteContext = new AsyncLocalStorage();
const results = [];
function record(id, ok, detail) {
  if (typeof ok !== 'boolean') {
    throw new TypeError(`record(${id}): 第 2 引数 ok は boolean である必要があります（受け取った型: ${typeof ok}）`);
  }
  if (arguments.length > 3) {
    throw new TypeError(`record(${id}): 引数は最大 3 個（id, ok, detail）です（受け取った数: ${arguments.length}）`);
  }
  const suite = suiteContext.getStore();
  results.push({ id, ok, detail, suite });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${detail || ''}${suite ? ` [${suite}]` : ''}`);
}

async function gotoWithCrashRetry(context, createPageFn, targetUrl) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    const page = await createPageFn();
    try {
      await page.goto(targetUrl);
      await page.waitForFunction(() => typeof renderApp === 'function' && document.getElementById('telemetry-status'));
      await page.evaluate(() => (document.fonts ? document.fonts.ready.then(() => true) : true));
      await page.waitForTimeout(300);
      await page.waitForFunction(() => Boolean(document.getElementById('telemetry-status')));
      return page;
    } catch (err) {
      lastErr = err;
      await page.close().catch(() => {});
      if (!/crashed/i.test(String(err && err.message))) throw err;
    }
  }
  throw lastErr;
}

function buildTestUrl(baseUrl, opts = {}) {
  const { mode, layout, style, theme } = opts;
  if (!mode && !layout && !style && !theme) return baseUrl;
  const u = new URL(baseUrl);
  if (mode) u.searchParams.set('mode', mode);
  if (layout) u.searchParams.set('layout', layout);
  if (style) u.searchParams.set('style', style);
  if (theme) u.searchParams.set('theme', theme);
  return u.toString();
}

async function openApp(browser, opts = {}) {
  const context = await browser.newContext({
    viewport: opts.viewport || { width: 1300, height: isWebKit ? 1200 : 16000 },
    locale: opts.locale || 'ja-JP'
  });
  const makePage = async () => {
    const p = await context.newPage();
    p.consoleErrors = [];
    p.on('console', m => { if (m.type() === 'error') p.consoleErrors.push(m.text().slice(0, 200)); });
    p.on('pageerror', e => p.consoleErrors.push('pageerror: ' + e.message));
    return p;
  };
  const page = await gotoWithCrashRetry(context, makePage, buildTestUrl(opts.url || APP_URL, opts));
  const origClose = page.close.bind(page);
  page.close = async () => {
    await origClose().catch(() => {});
    await context.close().catch(() => {});
  };
  return page;
}

async function waitRendered(page) {
  await page.waitForFunction(
    () => !/Rendering/.test(document.getElementById('telemetry-status').textContent),
    null,
    { timeout: 90000, polling: 50 }
  );
  await page.waitForFunction(
    () => {
      if (typeof state === 'undefined' || !state.isVisualMode) return true;
      const wrap = document.querySelector('#visual-stage-container .exhibition-wrap');
      if (!wrap) return true;
      return wrap.getAttribute('data-style-pack') === state.infographicStyle;
    },
    null,
    { timeout: 5000, polling: 50 }
  ).catch(() => {});
  // 実ペイントフレーム（2 rAF）の確定を待ってから短い余裕を置く（固定 300ms 連打を削減）
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
  await page.waitForTimeout(100);
}

// 冪等な外観切替（暗黙の既定値に依存した無条件トグルを防ぐ）
async function ensureAppearance(page, appearance) {
  const current = await page.evaluate(() => state.appearance);
  if (current !== appearance) {
    await page.click('#btn-theme-toggle');
    await waitRendered(page);
  }
}

// 冪等なフロントマター表示切替（現在状態を確認してから必要な場合のみ操作する）
async function ensureFrontMatter(page, enabled) {
  const pressed = await page.evaluate(() => document.getElementById('btn-front-matter')?.getAttribute('aria-pressed') === 'true');
  if (pressed !== Boolean(enabled)) {
    await page.click('#btn-front-matter');
    await waitRendered(page);
  }
}

// 「ファイルを開く…」で開いた文書は、読み込み時に整える（FR-FILEIO-006）。開いた後の内容と比べるときは、
// 同じ整形の部品で整えた文書と比べる（整形の部品を読み込んでいないときは、そのままの文書と比べる）
async function formattedForLoad(page, text) {
  return page.evaluate(t => (window.LucivoFormatter ? window.LucivoFormatter.format(t).text : t), text);
}

async function loadSample(page) {
  let dialog = false;
  const onDialog = d => { dialog = true; d.accept(); };
  page.on('dialog', onDialog);
  await page.click('#btn-file-menu');
  await page.setInputFiles('#file-input', SAMPLE);
  await page.waitForFunction(() => document.getElementById('markdown-editor').value.length > 0);
  page.off('dialog', onDialog);
  await waitRendered(page);
  return dialog;
}

// Visualモードのスタイルを選ぶ。スタイルバーは Visualモードのときだけ表示されるため、先に Visualモードにする（DD-WORKSPACE-070）
// 画面幅に応じてピルが折りたたまれている場合はドロップダウンメニュー（#btn-mobile-style）経由で選ぶ
async function selectVisualStyle(page, style) {
  if (!(await page.evaluate(() => state.isVisualMode))) await page.click('#btn-visual-mode');
  const pill = page.locator(`.info-style-btn[data-info-style="${style}"]`);
  if (await pill.isVisible()) {
    await pill.click();
  } else {
    await page.click('#btn-mobile-style');
    await page.click(`#mobile-style-menu [data-mobile-style="${style}"]`);
  }
}

// 表示モードの切替（Visual Stage はスタイルバーのボタン、通常モードは高速モードボタンで戻す）
async function setMode(page, { style, appearance }) {
  // スタイルを選ぶとそのスタイルの既定の外観に切り替わるため、外観の指定はスタイルの選択のあとに行う
  const isVisual = await page.evaluate(() => state.isVisualMode);
  if (style === 'std') {
    if (isVisual) await page.click('#btn-mode-fast');
  } else {
    await selectVisualStyle(page, style);
  }
  const current = await page.evaluate(() => state.appearance);
  if (current !== appearance) await page.click('#btn-theme-toggle');
  await waitRendered(page);
}

async function openStagePage(browser, opts = {}) {
  const { url, mode, layout, style, theme, ...contextOptions } = opts;
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, ...contextOptions });
  const makePage = async () => {
    const p = await context.newPage();
    p.consoleErrors = [];
    p.on('console', m => { if (m.type() === 'error') p.consoleErrors.push(m.text().slice(0, 200)); });
    p.on('pageerror', e => p.consoleErrors.push('pageerror: ' + e.message));
    return p;
  };
  return gotoWithCrashRetry(context, makePage, buildTestUrl(url || APP_URL, { mode, layout, style, theme }));
}

async function setDocument(page, md) {
  await page.evaluate(text => {
    document.getElementById('markdown-editor').value = text;
    lastLoadedMarkdown = text;
    renderApp();
  }, md);
  await waitRendered(page);
}

async function waitFrames(page, frames = 2) {
  await page.evaluate(n => new Promise(resolve => {
    let left = Math.max(1, n);
    const step = () => {
      if (--left <= 0) resolve();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), frames).catch(() => {});
}

async function scrollToSlab(page, index) {
  await page.evaluate(i => document.querySelectorAll('#visual-stage-container .exhibition-slab:not(.is-continuation)')[i].scrollIntoView({ block: 'start' }), index);
  await waitFrames(page, 2);
  await page.waitForTimeout(100);
}

async function seekLight(page, t) {
  await page.evaluate(async v => {
    LucivoStage.seekLights(v);
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, t);
}


const ENCODING_FIXTURE = path.join(ROOT_DIR, 'tests', 'fixtures', 'encoding');
const FORMAT_FIXTURE = path.join(ROOT_DIR, 'tests', 'fixtures', 'format');
const MD_MODES = [
  { style: 'std', appearance: 'light' }, { style: 'std', appearance: 'dark' },
  { style: 'shapes', appearance: 'light' }, { style: 'shapes', appearance: 'dark' }
];

// Web 版（public/）を GitHub Pages と同じように配る。フォルダへのリクエストには、その index.html を返す。
// url は日本語版のページ（/ja/）、rootUrl はルートの転送用のページ（/）を指す（doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-009）。
// notFound には、見つからなかったリクエストのパスを貯める（言語別のページの相対パスの確認に使う）
async function startWebServer() {
  const http = require('http');
  const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.md': 'text/markdown; charset=utf-8', '.png': 'image/png', '.wasm': 'application/wasm', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
  const notFound = [];
  const server = http.createServer((req, res) => {
    const rel = (req.url || '/').split(/[?#]/)[0].replace(/^\/+/, '');
    let fp = path.join(WEB_DIR, decodeURIComponent(rel));
    if (fp.startsWith(WEB_DIR) && fs.existsSync(fp) && fs.statSync(fp).isDirectory()) fp = path.join(fp, 'index.html');
    if (!fp.startsWith(WEB_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      notFound.push('/' + rel);
      res.writeHead(404); res.end('Not found'); return;
    }
    res.writeHead(200, { 'Content-Type': mime[path.extname(fp)] || 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const rootUrl = `http://127.0.0.1:${server.address().port}/`;
  return { url: `${rootUrl}ja/`, rootUrl, notFound, close: () => new Promise(resolve => server.close(resolve)) };
}

// Web 版で GitHub 上のサンプル（raw.githubusercontent.com/.../public/samples/...）を読むリクエストを、
// 実通信せずに手元の public/samples/ で応答する（FR-FILEIO-015, ARC-DELIVERY-007）
async function mockWebSamples(page) {
  await page.route('https://raw.githubusercontent.com/prankster-freedom/Lucivo/*/public/samples/**', route => {
    const reqUrl = route.request().url();
    const match = reqUrl.match(/\/public\/samples\/([^?#]+)/);
    if (!match) return route.fulfill({ status: 404, body: 'Not Found' });
    const relPath = decodeURIComponent(match[1]);
    const fp = path.join(WEB_DIR, 'samples', relPath);
    if (!fp.startsWith(path.join(WEB_DIR, 'samples')) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'Not Found' });
    }
    const ext = path.extname(fp).toLowerCase();
    const contentType = ext === '.svg' ? 'image/svg+xml'
      : ext === '.png' ? 'image/png'
      : ext === '.webp' ? 'image/webp'
      : 'text/markdown; charset=utf-8';
    return route.fulfill({
      status: 200,
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': contentType },
      body: fs.readFileSync(fp)
    });
  });
}

async function openWebPage(browser, server, contextOptions = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ja-JP', ...contextOptions });
  const page = await context.newPage();
  page.consoleErrors = [];
  page.on('console', m => { if (m.type() === 'error') page.consoleErrors.push(m.text().slice(0, 200)); });
  page.on('pageerror', e => page.consoleErrors.push('pageerror: ' + e.message));
  await page.goto(server.url);
  await page.waitForFunction(() => typeof renderApp === 'function' && document.getElementById('telemetry-status'));
  await waitRendered(page);
  return page;
}

async function openWebPageWithSample(browser, server, contextOptions = {}, sampleName = 'visual-sample.md') {
  const page = await openWebPage(browser, server, contextOptions);
  await page.click('#btn-file-menu');
  await page.setInputFiles('#file-input', path.join(APP_DIR, 'samples', sampleName));
  await page.waitForFunction(n => document.title === `${n} - Lucivo`, sampleName);
  await waitRendered(page);
  return page;
}

// 図の倍率を選ぶ。n:1・100% はプルダウンの中にあるため、先に開く（DD-MERMAID-064）
async function selectScale(page, selector) {
  // 利用者と同じく、部品が見えている状態で開く（開いた後のスクロールで、プルダウンが閉じないように）
  await page.$eval(selector, el => el.closest('.scale-picker').scrollIntoView({ block: 'center' }));
  const inMenu = await page.$eval(selector, el => !!el.closest('.scale-menu') && el.closest('.scale-menu').hidden);
  if (inMenu) await page.$eval(selector, el => el.closest('.scale-more').querySelector('.scale-more-toggle').click());
  await page.click(selector);
}

// 有限アニメーション／トランジションの完了と、対象要素のスクロール位置・矩形座標が連続 N フレーム変化しないことを待つ（#341）
async function waitForSettled(page, { selector = '#preview-scroll', frames = 3, timeout = 15000 } = {}) {
  await page.waitForFunction(
    ({ sel }) => {
      const finiteRunning = document.getAnimations().some(a => {
        if (a.playState !== 'running') return false;
        const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
        return t && t.iterations !== Infinity;
      });
      return !finiteRunning && Boolean(document.querySelector(sel) || document.scrollingElement);
    },
    { sel: selector },
    { timeout }
  ).catch(() => {});

  await page.evaluate(async ({ sel, requiredFrames }) => {
    const el = document.querySelector(sel) || document.scrollingElement;
    let stable = 0;
    let prev = '';
    let guard = 0;
    while (stable < requiredFrames && guard < 240) {
      guard++;
      await new Promise(r => requestAnimationFrame(r));
      const rect = el ? el.getBoundingClientRect() : { top: 0, left: 0, width: 0, height: 0 };
      const sig = el
        ? `${Math.round(el.scrollTop)}:${Math.round(el.scrollLeft)}:${Math.round(rect.top)}:${Math.round(rect.left)}:${el.style.transform || ''}`
        : '';
      if (sig === prev) stable++;
      else { stable = 0; prev = sig; }
    }
  }, { sel: selector, requiredFrames: frames });
}

module.exports = {
  E2E_BROWSER,
  isWebKit,
  chromium,
  webkit,
  gotoWithCrashRetry,
  selectScale,
  waitForSettled,
  waitFrames,
  ENCODING_FIXTURE,
  FORMAT_FIXTURE,
  MD_MODES,
  startWebServer,
  mockWebSamples,
  openWebPage,
  openWebPageWithSample,
  openStagePage,
  setDocument,
  scrollToSlab,
  seekLight,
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
  DIAGRAM_MODES,
  SHOWCASE_SCENES,
  sceneCount,
  results,
  record,
  suiteContext,
  openApp,
  waitRendered,
  ensureAppearance,
  ensureFrontMatter,
  formattedForLoad,
  loadSample,
  selectVisualStyle,
  setMode
};
