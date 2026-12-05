/**
 * tests/analytics.test.cjs
 *
 * src/ts/ui/analytics.ts（Web 版の GA4 利用状況計測、#321）の単体テスト（TC-WORKSPACE-041, TC-WORKSPACE-042）。
 * 実行: node tests/analytics.test.cjs
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');

function loadAnalyticsModule(versionString) {
  const built = esbuild.buildSync({
    entryPoints: [path.join(ROOT, 'src', 'ts', 'ui', 'analytics.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
    define: {
      __LUCIVO_VERSION__: JSON.stringify(versionString)
    }
  });
  const code = built.outputFiles[0].text;
  const mod = { exports: {} };
  const fakeWindow = {
    location: { protocol: 'https:', hostname: 'prankster-freedom.github.io' },
    dataLayer: []
  };
  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    require,
    console,
    window: fakeWindow,
    navigator: { webdriver: false }
  });
  return { exports: mod.exports, window: fakeWindow };
}

// 1. getReleaseChannel の判定（URL ではなくビルド埋め込み版番号から判定）
{
  const { exports: mod } = loadAnalyticsModule('0.12.0');
  assert.strictEqual(mod.getReleaseChannel('0.12.0'), null);
  assert.strictEqual(mod.getReleaseChannel('0.12.0 (build id: 123456)'), 'production');
  assert.strictEqual(mod.getReleaseChannel('0.12.0-canary (build id: 123456)'), 'preview');
  assert.strictEqual(mod.getReleaseChannel(''), null);
}

// 2. 正式版（production）では https: かつ !webdriver のときだけ dataLayer へ送信
{
  const { exports: mod, window: win } = loadAnalyticsModule('0.12.0 (build id: 987654)');
  assert.strictEqual(mod.trackWebEvent('design_style_select', { design_style: 'cards' }), true);
  assert.strictEqual(win.dataLayer.length, 1);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(win.dataLayer[0])), {
    event: 'design_style_select',
    release_channel: 'production',
    design_style: 'cards'
  });
}

// 3. プレビュー版（preview）では release_channel: 'preview' で送信
{
  const { exports: mod, window: win } = loadAnalyticsModule('0.12.0-canary (build id: 987654)');
  assert.strictEqual(mod.trackWebEvent('tone_select', { tone: 'warm' }), true);
  assert.strictEqual(mod.trackWebEvent('present_mode_select', { present_mode: 'museum-walk' }), true);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(win.dataLayer)), [
    { event: 'tone_select', release_channel: 'preview', tone: 'warm' },
    { event: 'present_mode_select', release_channel: 'preview', present_mode: 'museum-walk' }
  ]);
}

// 4. ローカル開発版・file://（スタンドアロン版）・webdriver（E2E）では送信しない
{
  const { exports: devMod, window: devWin } = loadAnalyticsModule('0.12.0');
  assert.strictEqual(devMod.trackWebEvent('design_style_select', { design_style: 'shapes' }), false);
  assert.strictEqual(devWin.dataLayer.length, 0);

  const { exports: prodMod, window: prodWin } = loadAnalyticsModule('0.12.0 (build id: 111)');
  assert.strictEqual(
    prodMod.trackWebEvent('tone_select', { tone: 'forest' }, {
      version: '0.12.0 (build id: 111)',
      protocol: 'file:',
      webdriver: false
    }),
    false
  );
  assert.strictEqual(
    prodMod.trackWebEvent('tone_select', { tone: 'forest' }, {
      version: '0.12.0 (build id: 111)',
      protocol: 'https:',
      webdriver: true
    }),
    false
  );
  assert.strictEqual(prodWin.dataLayer.length, 0);
}

// 5. HTML のひな形（src/index.html。Web 版の言語別のページの元）に GTM スニペット（gtm.start）が含まれること
{
  const indexHtml = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('<!-- LUCIVO_WEB_ANALYTICS_START -->'));
  assert.ok(indexHtml.includes('GTM-KMQ3KLNT'));
  assert.ok(indexHtml.includes("'gtm.start'"));
  assert.ok(indexHtml.includes("event: 'gtm.js'"));
}

// 6. tone_select で tone / tone_id / appearance を送信できること、および selectTone の実装確認
{
  const { exports: mod, window: win } = loadAnalyticsModule('0.14.0 (build id: 222)');
  assert.strictEqual(
    mod.trackWebEvent('tone_select', {
      tone: 'morning-window',
      tone_id: '001-morning-window',
      appearance: 'dark'
    }),
    true
  );
  assert.deepStrictEqual(JSON.parse(JSON.stringify(win.dataLayer)), [
    {
      event: 'tone_select',
      release_channel: 'production',
      tone: 'morning-window',
      tone_id: '001-morning-window',
      appearance: 'dark'
    }
  ]);

  const vcSrc = fs.readFileSync(path.join(ROOT, 'src', 'ts', 'ui', 'view-controls.ts'), 'utf8');
  assert.ok(vcSrc.includes("tone_id: toneEntry.analyticsId"));
  assert.ok(vcSrc.includes("appearance: state.appearance"));
}

// 7. tools/check-tones.cjs の整合性検査（正常系・重複・廃止済み ID 再利用・不一致）
{
  const { validateTones } = require('../tools/check-tones.cjs');
  const realRes = validateTones();
  assert.deepStrictEqual(realRes.errors, []);

  // 番号重複
  const dupNumRes = validateTones({
    stock: [
      { file: '01-a.md', number: 1, id: 'a', analyticsId: '001-a' },
      { file: '01-b.md', number: 1, id: 'b', analyticsId: '001-b' }
    ],
    retiredData: { retired: [] },
    productTones: [{ id: 'default', analyticsId: '000-default' }]
  });
  assert.ok(dupNumRes.errors.some(e => e.includes('通し番号 1 が重複')));

  // 廃止済み ID 再利用
  const retiredReuseRes = validateTones({
    stock: [{ file: '02-old-tone.md', number: 2, id: 'old-tone', analyticsId: '002-old-tone' }],
    retiredData: { retired: [{ number: 2, id: 'old-tone', analyticsId: '002-old-tone', retiredAt: '2026-11-23' }] },
    productTones: [{ id: 'default', analyticsId: '000-default' }]
  });
  assert.ok(retiredReuseRes.errors.some(e => e.includes('廃止済み番号 2')));
  assert.ok(retiredReuseRes.errors.some(e => e.includes('廃止済み ID "old-tone"')));

  // 製品の analyticsId 不一致
  const mismatchRes = validateTones({
    stock: [{ file: '01-morning-window.md', number: 1, id: 'morning-window', analyticsId: '001-morning-window' }],
    retiredData: { retired: [] },
    productTones: [{ id: 'morning-window', analyticsId: '999-morning-window' }]
  });
  assert.ok(mismatchRes.errors.some(e => e.includes('analyticsId がストック定義と一致しません')));
}

// 7. オプトアウト設定による計測抑止と ga-disable フラグ・HTML スニペット確認
{
  const { exports: mod, window: win } = loadAnalyticsModule('0.20.0 (build id: 555)');
  const store = new Map();
  const mockStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: k => { store.delete(k); }
  };
  assert.strictEqual(mod.isAnalyticsOptedOut(mockStorage), false);
  mod.setAnalyticsOptedOut(true, mockStorage, win);
  assert.strictEqual(mod.isAnalyticsOptedOut(mockStorage), true);
  assert.strictEqual(store.get(mod.ANALYTICS_OPT_OUT_KEY), '1');
  assert.strictEqual(win[`ga-disable-${mod.GA_MEASUREMENT_ID}`], true);

  assert.strictEqual(
    mod.trackWebEvent('design_style_select', { design_style: 'cards' }, {
      version: '0.20.0 (build id: 555)',
      protocol: 'https:',
      webdriver: false,
      optedOut: mod.isAnalyticsOptedOut(mockStorage)
    }),
    false
  );
  assert.strictEqual(win.dataLayer.length, 0);

  mod.setAnalyticsOptedOut(false, mockStorage, win);
  assert.strictEqual(mod.isAnalyticsOptedOut(mockStorage), false);
  assert.strictEqual(win[`ga-disable-${mod.GA_MEASUREMENT_ID}`], false);

  const indexHtml = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('lucivo-analytics-opt-out'));
  assert.ok(indexHtml.includes('ga-disable-G-WJ131YM4CX'));
}

// 8. 公開先許可リスト（https://prankster-freedom.github.io）以外での送信抑止と HTML GTM スニペット実行検証
{
  const { exports: prodMod, window: prodWin } = loadAnalyticsModule('0.20.0 (build id: 555)');
  for (const blocked of [
    { protocol: 'http:', hostname: 'prankster-freedom.github.io' },
    { protocol: 'https:', hostname: '127.0.0.1' },
    { protocol: 'https:', hostname: 'localhost' },
    { protocol: 'https:', hostname: '[::1]' },
    { protocol: 'https:', hostname: 'example.com' }
  ]) {
    assert.strictEqual(
      prodMod.trackWebEvent('design_style_select', { design_style: 'cards' }, {
        version: '0.20.0 (build id: 555)',
        protocol: blocked.protocol,
        hostname: blocked.hostname,
        webdriver: false
      }),
      false,
      `should block ${blocked.protocol}//${blocked.hostname}`
    );
  }
  assert.strictEqual(prodWin.dataLayer.length, 0);

  // src/index.html の LUCIVO_WEB_ANALYTICS ブロックのインラインスクリプトを実実行して検証
  const indexHtml = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');
  const snippetMatch = indexHtml.match(/<!-- LUCIVO_WEB_ANALYTICS_START -->[\s\S]*?<script>([\s\S]*?)<\/script>[\s\S]*?<!-- LUCIVO_WEB_ANALYTICS_END -->/);
  assert.ok(snippetMatch, 'LUCIVO_WEB_ANALYTICS script block should exist');
  const snippetCode = snippetMatch[1];

  const runGtmSnippet = ({ protocol, hostname, webdriver = false, optedOut = false }) => {
    const appended = [];
    const win = {
      location: { protocol, hostname },
      localStorage: { getItem: k => (k === 'lucivo-analytics-opt-out' && optedOut ? '1' : null) }
    };
    const doc = {
      createElement: tag => ({ tag }),
      head: { appendChild: el => { appended.push(el); } }
    };
    vm.runInNewContext(snippetCode, {
      window: win,
      navigator: { webdriver },
      document: doc
    });
    return { win, appended };
  };

  // 公開先（https://prankster-freedom.github.io）かつ非 webdriver・未オプトアウトのみ GTM を読み込む
  const allowed = runGtmSnippet({ protocol: 'https:', hostname: 'prankster-freedom.github.io' });
  assert.strictEqual(allowed.appended.length, 1);
  assert.strictEqual(allowed.appended[0].src, 'https://www.googletagmanager.com/gtm.js?id=GTM-KMQ3KLNT');
  assert.strictEqual(allowed.appended[0].async, true);
  assert.ok(Array.isArray(allowed.win.dataLayer) && allowed.win.dataLayer.length === 1);
  assert.strictEqual(allowed.win.dataLayer[0].event, 'gtm.js');

  // 非許可ホスト・http:・file:・webdriver では GTM を読み込まず dataLayer も初期化しない
  for (const blocked of [
    { protocol: 'http:', hostname: '127.0.0.1' },
    { protocol: 'http:', hostname: 'localhost' },
    { protocol: 'http:', hostname: '[::1]' },
    { protocol: 'http:', hostname: 'prankster-freedom.github.io' },
    { protocol: 'https:', hostname: '127.0.0.1' },
    { protocol: 'https:', hostname: 'example.com' },
    { protocol: 'file:', hostname: '' },
    { protocol: 'https:', hostname: 'prankster-freedom.github.io', webdriver: true }
  ]) {
    const res = runGtmSnippet(blocked);
    assert.strictEqual(res.appended.length, 0, `GTM should not load for ${JSON.stringify(blocked)}`);
    assert.strictEqual(res.win.dataLayer, undefined, `dataLayer should stay undefined for ${JSON.stringify(blocked)}`);
  }

  // オプトアウト時は公開先でも GTM を読み込まず ga-disable を設定する
  const optedOutRes = runGtmSnippet({ protocol: 'https:', hostname: 'prankster-freedom.github.io', optedOut: true });
  assert.strictEqual(optedOutRes.appended.length, 0);
  assert.strictEqual(optedOutRes.win.dataLayer, undefined);
  assert.strictEqual(optedOutRes.win['ga-disable-G-WJ131YM4CX'], true);
}

// 9. trackFeatureSelect（feature_select）の送信・runWithoutFeatureTracking の抑止・各 UI ハンドラ結線確認
{
  const { exports: mod, window: win } = loadAnalyticsModule('1.1.0-canary (build id: 777)');
  assert.strictEqual(mod.trackFeatureSelect('visual_layout', 'a4-portrait-2col'), true);
  assert.strictEqual(mod.trackFeatureSelect('editor_lock', 'edit'), true);
  assert.strictEqual(mod.trackFeatureSelect('print', 'a4-portrait-2col'), true);
  assert.strictEqual(mod.trackFeatureSelect('language', 'en'), true);

  // runWithoutFeatureTracking 内は feature_select を抑止し、ネストや例外後も正常復帰する
  const suppressedResult = mod.runWithoutFeatureTracking(() => {
    const inner = mod.runWithoutFeatureTracking(() => mod.trackFeatureSelect('view_mode', 'canvas'));
    assert.strictEqual(inner, false);
    return mod.trackFeatureSelect('appearance', 'dark');
  });
  assert.strictEqual(suppressedResult, false);

  assert.throws(() => {
    mod.runWithoutFeatureTracking(() => {
      assert.strictEqual(mod.trackFeatureSelect('stage_mode', 'visual'), false);
      throw new Error('boom');
    });
  }, /boom/);

  // 例外終了後は通常どおり送信可能に戻る
  assert.strictEqual(mod.trackFeatureSelect('stage_mode', 'visual'), true);

  assert.deepStrictEqual(JSON.parse(JSON.stringify(win.dataLayer)), [
    { event: 'feature_select', release_channel: 'preview', feature_name: 'visual_layout', feature_value: 'a4-portrait-2col' },
    { event: 'feature_select', release_channel: 'preview', feature_name: 'editor_lock', feature_value: 'edit' },
    { event: 'feature_select', release_channel: 'preview', feature_name: 'print', feature_value: 'a4-portrait-2col' },
    { event: 'feature_select', release_channel: 'preview', feature_name: 'language', feature_value: 'en' },
    { event: 'feature_select', release_channel: 'preview', feature_name: 'stage_mode', feature_value: 'visual' }
  ]);

  // 各 UI モジュールに想定どおりの計測呼び出しと内部切替抑止が入っていること
  const vcSrc = fs.readFileSync(path.join(ROOT, 'src', 'ts', 'ui', 'view-controls.ts'), 'utf8');
  assert.ok(vcSrc.includes("trackFeatureSelect('visual_layout', next)"));
  assert.ok(vcSrc.includes("trackFeatureSelect('page_scale', next)"));
  assert.ok(vcSrc.includes("trackFeatureSelect('appearance', next)"));
  assert.ok(vcSrc.includes("trackFeatureSelect('stage_mode', isVisual ? 'visual' : 'fast')"));
  assert.ok(vcSrc.includes("trackFeatureSelect('view_mode', mode)"));

  const fmSrc = fs.readFileSync(path.join(ROOT, 'src', 'ts', 'ui', 'file-menu.ts'), 'utf8');
  assert.ok(fmSrc.includes("trackFeatureSelect('editor_lock', 'edit')"));
  assert.ok(fmSrc.includes("trackFeatureSelect('editor_lock', 'readonly')"));
  assert.ok(fmSrc.includes("trackFeatureSelect('print', state.isVisualMode ? normalizeVisualLayout(state.visualLayout) : 'fast')"));
  assert.ok(fmSrc.includes("trackFeatureSelect('language', next)"));
  assert.ok(!fmSrc.includes("'file_action'"));

  const pmSrc = fs.readFileSync(path.join(ROOT, 'src', 'ts', 'ui', 'present-modes.ts'), 'utf8');
  assert.ok(pmSrc.includes('runWithoutFeatureTracking('));

  const shSrc = fs.readFileSync(path.join(ROOT, 'src', 'ts', 'ui', 'stage-host.ts'), 'utf8');
  assert.ok(shSrc.includes('runWithoutFeatureTracking('));
  assert.ok(shSrc.includes("trackWebEvent('present_mode_select', { present_mode: 'stage-show' })"));
}

console.log('analytics.test.cjs: all assertions passed');
