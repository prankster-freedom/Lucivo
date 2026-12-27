/**
 * tests/i18n.test.cjs
 *
 * src/ts/i18n/（index.ts / ja.ts / en.ts）の L1 単体テスト。
 * 辞書整合・言語判定優先順位・フォールバック・URL/Storage 同期・状態遷移・
 * 変数展開境界・URL/サンプル解決・applyStaticI18n・回帰テストを検証する
 * （FR-I18N-001〜003, ARC-I18N-001〜004, DD-I18N-010〜070, TC-I18N-013）。
 * 実行: node tests/i18n.test.cjs
 */
'use strict';

const assert = require('assert');
const path = require('path');
const esbuild = require('esbuild');
const { loadTsModule } = require('./helpers/load-ts.cjs');

const ROOT = path.resolve(__dirname, '..');

let testCount = 0;
function test(name, fn) {
  try {
    fn();
    testCount += 1;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

/* ==========================================================================
   最小 DOM / ブラウザ環境モック生成ヘルパー
   ========================================================================== */
function createStorage(initial = {}, opts = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      if (opts.throwOnGet) throw new Error('storage get blocked');
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      if (opts.throwOnSet) throw new Error('storage set blocked');
      map.set(key, String(value));
    },
    _map: map
  };
}

function createClassList(initial = []) {
  const set = new Set(initial);
  return {
    toggle(name, force) {
      if (force === undefined) {
        if (set.has(name)) { set.delete(name); return false; }
        set.add(name); return true;
      }
      if (force) set.add(name); else set.delete(name);
      return Boolean(force);
    },
    contains(name) { return set.has(name); },
    _set: set
  };
}

function createMockElement(opts = {}) {
  const attrs = new Map(Object.entries(opts.attrs || {}));
  return {
    id: opts.id || '',
    textContent: opts.textContent || '',
    innerHTML: opts.innerHTML || '',
    title: opts.title || '',
    placeholder: opts.placeholder || '',
    alt: opts.alt || '',
    href: opts.href || '',
    lang: opts.lang || '',
    classList: createClassList(opts.classes || []),
    getAttribute(name) { return attrs.has(name) ? attrs.get(name) : null; },
    setAttribute(name, val) { attrs.set(name, String(val)); },
    _attrs: attrs
  };
}

function createMockDocument(opts = {}) {
  const docEl = opts.noDocumentElement
    ? null
    : createMockElement({
        lang: opts.htmlLang || '',
        attrs: opts.pageLang !== undefined && opts.pageLang !== null
          ? { 'data-page-lang': opts.pageLang }
          : {}
      });
  const selectorMap = new Map(Object.entries(opts.selectors || {}));
  const idMap = new Map(Object.entries(opts.ids || {}));
  if (opts.canonical) {
    selectorMap.set('link[rel="canonical"]', [opts.canonical]);
  }
  return {
    documentElement: docEl,
    querySelector(sel) {
      const list = selectorMap.get(sel);
      return list && list.length > 0 ? list[0] : null;
    },
    querySelectorAll(sel) {
      return selectorMap.get(sel) || [];
    },
    getElementById(id) {
      return idMap.get(id) || null;
    }
  };
}

function loadI18nWithEnv(env = {}) {
  const globals = {};
  if ('window' in env) globals.window = env.window;
  else globals.window = undefined;
  if ('document' in env) globals.document = env.document;
  else globals.document = undefined;
  if ('navigator' in env) globals.navigator = env.navigator;
  else globals.navigator = undefined;
  return loadTsModule('src/ts/i18n/index.ts', { globals });
}

function loadMutableI18nBundle() {
  const result = esbuild.buildSync({
    stdin: {
      contents: `
        export { ja } from './src/ts/i18n/ja';
        export { en } from './src/ts/i18n/en';
        export { t, setLang, getLang } from './src/ts/i18n/index';
      `,
      resolveDir: ROOT,
      loader: 'ts'
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node'
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', result.outputFiles[0].text);
  fn(require, mod, mod.exports);
  return mod.exports;
}

function extractPlaceholders(str) {
  const matches = str.match(/\{[^{}]+\}/g) || [];
  return Array.from(new Set(matches)).sort();
}

/* ==========================================================================
   1. 辞書整合（ja / en キー一致・非空・プレースホルダ整合）
   ========================================================================== */
test('ja / en 辞書のキー集合・非空・プレースホルダ集合が完全一致する', () => {
  const { ja } = loadTsModule('src/ts/i18n/ja.ts');
  const { en } = loadTsModule('src/ts/i18n/en.ts');

  const jaKeys = Object.keys(ja).sort();
  const enKeys = Object.keys(en).sort();
  assert.deepStrictEqual(enKeys, jaKeys, 'en 辞書のキー集合が ja 辞書と完全一致すること');
  assert.ok(jaKeys.length > 50, '十分な数の辞書キーが定義されていること');

  for (const k of jaKeys) {
    assert.strictEqual(typeof ja[k], 'string', `ja[${k}] が文字列であること`);
    assert.strictEqual(typeof en[k], 'string', `en[${k}] が文字列であること`);
    assert.ok(ja[k].length > 0, `ja[${k}] が空でないこと`);
    assert.ok(en[k].length > 0, `en[${k}] が空でないこと`);
    assert.deepStrictEqual(
      extractPlaceholders(en[k]),
      extractPlaceholders(ja[k]),
      `キー ${k} のプレースホルダ集合が ja/en で一致すること`
    );
  }
});

/* ==========================================================================
   2. ブラウザ言語判定（detectBrowserLang）の分岐・境界
   ========================================================================== */
test('detectBrowserLang: navigator 未定義時は ja を返す', () => {
  const i18n = loadI18nWithEnv({ navigator: undefined });
  assert.strictEqual(i18n.detectBrowserLang(), 'ja');
});

test('detectBrowserLang: navigator.language の ja / en / 境界値判定', () => {
  assert.strictEqual(loadI18nWithEnv({ navigator: { language: 'ja' } }).detectBrowserLang(), 'ja');
  assert.strictEqual(loadI18nWithEnv({ navigator: { language: 'ja-JP' } }).detectBrowserLang(), 'ja');
  assert.strictEqual(loadI18nWithEnv({ navigator: { language: 'JA' } }).detectBrowserLang(), 'ja');
  assert.strictEqual(loadI18nWithEnv({ navigator: { language: 'en-US' } }).detectBrowserLang(), 'en');
  assert.strictEqual(loadI18nWithEnv({ navigator: { language: 'fr-FR' } }).detectBrowserLang(), 'en');
  // 単語境界 (\b) により 'japanese' は ja と誤判定しない
  assert.strictEqual(loadI18nWithEnv({ navigator: { language: 'japanese' } }).detectBrowserLang(), 'en');
});

test('detectBrowserLang: language が空のとき navigator.languages[0] へフォールバックする', () => {
  assert.strictEqual(
    loadI18nWithEnv({ navigator: { language: '', languages: ['ja-JP', 'en-US'] } }).detectBrowserLang(),
    'ja'
  );
  assert.strictEqual(
    loadI18nWithEnv({ navigator: { language: '', languages: ['en-GB'] } }).detectBrowserLang(),
    'en'
  );
  assert.strictEqual(
    loadI18nWithEnv({ navigator: { language: '', languages: [] } }).detectBrowserLang(),
    'en'
  );
  assert.strictEqual(
    loadI18nWithEnv({ navigator: { language: '', languages: null } }).detectBrowserLang(),
    'en'
  );
});

/* ==========================================================================
   3. ページ言語取得（getPageLang）と初期言語検出優先順位（detectInitialLang）
   ========================================================================== */
test('getPageLang: document / documentElement / data-page-lang の境界値', () => {
  assert.strictEqual(loadI18nWithEnv({ document: undefined }).getPageLang(), null);
  assert.strictEqual(loadI18nWithEnv({ document: createMockDocument({ noDocumentElement: true }) }).getPageLang(), null);
  assert.strictEqual(loadI18nWithEnv({ document: createMockDocument({ pageLang: null }) }).getPageLang(), null);
  assert.strictEqual(loadI18nWithEnv({ document: createMockDocument({ pageLang: 'fr' }) }).getPageLang(), null);
  assert.strictEqual(loadI18nWithEnv({ document: createMockDocument({ pageLang: 'ja' }) }).getPageLang(), 'ja');
  assert.strictEqual(loadI18nWithEnv({ document: createMockDocument({ pageLang: 'en' }) }).getPageLang(), 'en');
});

test('detectInitialLang: 優先順位（data-page-lang > ?lang= > #lang= > localStorage > navigator）', () => {
  const storageJa = createStorage({ 'lucivo-lang': 'ja' });
  const storageEn = createStorage({ 'lucivo-lang': 'en' });

  // 1) data-page-lang が最優先
  assert.strictEqual(
    loadI18nWithEnv({
      document: createMockDocument({ pageLang: 'ja' }),
      window: { location: { search: '?lang=en', hash: '#lang=en' }, localStorage: storageEn },
      navigator: { language: 'en-US' }
    }).detectInitialLang(),
    'ja'
  );

  // 2) URL ?lang=（大文字小文字吸収）が #lang= / storage / navigator より優先
  assert.strictEqual(
    loadI18nWithEnv({
      document: createMockDocument(),
      window: { location: { search: '?foo=1&lang=EN', hash: '#lang=ja' }, localStorage: storageJa },
      navigator: { language: 'ja-JP' }
    }).detectInitialLang(),
    'en'
  );
  assert.strictEqual(
    loadI18nWithEnv({
      document: createMockDocument(),
      window: { location: { search: '?lang=ja', hash: '#lang=en' }, localStorage: storageEn },
      navigator: { language: 'en-US' }
    }).detectInitialLang(),
    'ja'
  );

  // 3) ?lang= が不正・未指定のとき #lang= を採用
  assert.strictEqual(
    loadI18nWithEnv({
      document: createMockDocument(),
      window: { location: { search: '?lang=fr', hash: '#section=1&lang=EN' }, localStorage: storageJa },
      navigator: { language: 'ja-JP' }
    }).detectInitialLang(),
    'en'
  );
  assert.strictEqual(
    loadI18nWithEnv({
      document: createMockDocument(),
      window: { location: { search: '', hash: '#lang=ja' }, localStorage: storageEn },
      navigator: { language: 'en-US' }
    }).detectInitialLang(),
    'ja'
  );

  // 4) URL に有効値がないとき localStorage を採用
  assert.strictEqual(
    loadI18nWithEnv({
      document: createMockDocument(),
      window: { location: { search: '?lang=xx', hash: '#lang=yy' }, localStorage: storageEn },
      navigator: { language: 'ja-JP' }
    }).detectInitialLang(),
    'en'
  );

  // 5) localStorage が不正値・未保存のとき navigator へフォールバック
  assert.strictEqual(
    loadI18nWithEnv({
      document: createMockDocument(),
      window: {
        location: { search: '', hash: 'no-hash-prefix' },
        localStorage: createStorage({ 'lucivo-lang': 'de' })
      },
      navigator: { language: 'ja-JP' }
    }).detectInitialLang(),
    'ja'
  );
});

test('detectInitialLang: location / localStorage が例外を送出しても安全にフォールバックする', () => {
  const brokenWindow = {
    get location() { throw new Error('location blocked'); },
    localStorage: createStorage({}, { throwOnGet: true })
  };
  const i18n = loadI18nWithEnv({
    window: brokenWindow,
    document: undefined,
    navigator: { language: 'en-US' }
  });
  assert.strictEqual(i18n.detectInitialLang(), 'en');
});

/* ==========================================================================
   4. initI18n / getLang / setLang / onLangChange / syncHtmlLang の状態遷移
   ========================================================================== */
test('initI18n と getLang: 初回自動初期化・冪等性・html[lang] 同期', () => {
  const doc = createMockDocument({ pageLang: 'en' });
  const i18n = loadI18nWithEnv({
    document: doc,
    window: { location: { search: '', hash: '' }, localStorage: createStorage() },
    navigator: { language: 'ja-JP' }
  });

  // 未初期化での getLang() は initI18n() を自動実行する
  assert.strictEqual(i18n.getLang(), 'en');
  assert.strictEqual(doc.documentElement.lang, 'en');

  // data-page-lang を変えても既初期化済みなら initI18n() は現在言語を維持する
  doc.documentElement.setAttribute('data-page-lang', 'ja');
  assert.strictEqual(i18n.initI18n(), 'en');
  assert.strictEqual(doc.documentElement.getAttribute('data-page-lang'), 'en');
});

test('setLang: 言語切替・canonical URL 書き換え・storage 永続化・リスナー通知と解除', () => {
  const canonical = createMockElement({ href: 'https://prankster-freedom.github.io/Lucivo/ja/' });
  const doc = createMockDocument({ pageLang: 'ja', canonical });
  const storage = createStorage();
  const win = { location: { search: '', hash: '' }, localStorage: storage };
  const i18n = loadI18nWithEnv({ document: doc, window: win, navigator: { language: 'ja-JP' } });

  // window.LucivoI18n グローバル公開の契約確認
  assert.ok(win.LucivoI18n, 'window.LucivoI18n が公開されること');
  assert.strictEqual(typeof win.LucivoI18n.getLang, 'function');
  assert.strictEqual(typeof win.LucivoI18n.setLang, 'function');
  assert.strictEqual(typeof win.LucivoI18n.t, 'function');
  assert.strictEqual(typeof win.LucivoI18n.onLangChange, 'function');
  assert.strictEqual(typeof win.LucivoI18n.applyStaticI18n, 'function');

  const events = [];
  const off1 = i18n.onLangChange(() => { throw new Error('listener boom'); });
  const off2 = i18n.onLangChange(lang => { events.push(lang); });

  i18n.initI18n();
  assert.strictEqual(i18n.getLang(), 'ja');

  // 同一言語再設定では通知しない
  i18n.setLang('ja');
  assert.deepStrictEqual(events, []);
  assert.strictEqual(storage._map.get(i18n.LANG_STORAGE_KEY), 'ja');

  // 英語へ切替: リスナー例外耐性・canonical 更新・data-page-lang 更新・storage 更新
  i18n.setLang('en');
  assert.deepStrictEqual(events, ['en']);
  assert.strictEqual(doc.documentElement.lang, 'en');
  assert.strictEqual(doc.documentElement.getAttribute('data-page-lang'), 'en');
  assert.strictEqual(canonical.href, 'https://prankster-freedom.github.io/Lucivo/en/');
  assert.strictEqual(storage._map.get(i18n.LANG_STORAGE_KEY), 'en');

  // persist: false / notify: false の制御
  i18n.setLang('ja', { persist: false, notify: false });
  assert.strictEqual(i18n.getLang(), 'ja');
  assert.strictEqual(storage._map.get(i18n.LANG_STORAGE_KEY), 'en', 'persist: false で storage を書き換えないこと');
  assert.deepStrictEqual(events, ['en'], 'notify: false でリスナー通知しないこと');

  // 不正言語値は 'ja' に正規化され、解除済みリスナーには通知されない
  off1();
  off2();
  i18n.setLang('en');
  assert.deepStrictEqual(events, ['en'], '購読解除後は通知されないこと');
  i18n.setLang('fr');
  assert.strictEqual(i18n.getLang(), 'ja', 'en 以外は ja へ正規化されること');
});

test('setLang: canonical なし・localStorage.setItem 例外時でも安全に動作する', () => {
  const doc = createMockDocument({ pageLang: 'ja' });
  const i18n = loadI18nWithEnv({
    document: doc,
    window: { location: { search: '', hash: '' }, localStorage: createStorage({}, { throwOnSet: true }) }
  });
  i18n.setLang('en');
  assert.strictEqual(i18n.getLang(), 'en');
  assert.strictEqual(doc.documentElement.getAttribute('data-page-lang'), 'en');
});

/* ==========================================================================
   5. t(key, vars) の補間・フォールバック・潜在バグ回帰テスト
   ========================================================================== */
test('t(): 通常取得・{var} 展開・数値 0 / 空文字・未知プレースホルダ保持', () => {
  const i18n = loadI18nWithEnv();
  i18n.setLang('ja', { persist: false, notify: false });
  const jaSample = i18n.t('menu.saveMarkdownWithName', { name: 'visual-sample.md' });
  assert.ok(jaSample.includes('visual-sample.md') && !jaSample.includes('{name}'));

  i18n.setLang('en', { persist: false, notify: false });
  const enSample = i18n.t('menu.saveMarkdownWithName', { name: 'visual-sample.en.md' });
  assert.ok(enSample.includes('visual-sample.en.md') && !enSample.includes('{name}'));

  // 未知キーはそのまま返却（vars 指定ありでも未知プレースホルダは保持）
  assert.strictEqual(i18n.t('nonexistent.testMissingKey', { count: 42 }), 'nonexistent.testMissingKey');
  assert.strictEqual(i18n.t('count={count}, keep={other}', { count: 0 }), 'count=0, keep={other}');
  assert.strictEqual(i18n.t('empty=[{v}]', { v: '' }), 'empty=[]');
});

test('t() 回帰1: Object.prototype キーで関数返却やクラッシュをせずキー文字列を返す', () => {
  const i18n = loadI18nWithEnv();
  i18n.setLang('en', { persist: false, notify: false });
  for (const protoKey of ['toString', 'constructor', 'valueOf', 'hasOwnProperty']) {
    assert.strictEqual(i18n.t(protoKey), protoKey, `${protoKey} で関数ではなくキー文字列を返すこと`);
    assert.strictEqual(i18n.t(protoKey, { x: 1 }), protoKey, `${protoKey} + vars でクラッシュしないこと`);
  }
});

test('t() 回帰2: 置換値に別プレースホルダが含まれていても二重置換されない', () => {
  const i18n = loadI18nWithEnv();
  i18n.setLang('en', { persist: false, notify: false });
  const rendered = i18n.t('file={name}, n={count}', { name: 'report_{count}.md', count: 7 });
  assert.strictEqual(
    rendered,
    'file=report_{count}.md, n=7',
    '先の置換結果に含まれる {count} が後続キーで再置換されないこと'
  );
});

test('t(): 英語辞書キー欠落時に ja 辞書へフォールバックして {var} を展開する', () => {
  const { ja, en, t, setLang } = loadMutableI18nBundle();
  setLang('en', { persist: false, notify: false });
  const savedEnVal = en['menu.saveMarkdownWithName'];
  try {
    delete en['menu.saveMarkdownWithName'];
    const fallbackJa = t('menu.saveMarkdownWithName', { name: 'fallback.md' });
    assert.strictEqual(
      fallbackJa,
      ja['menu.saveMarkdownWithName'].split('{name}').join('fallback.md'),
      '現在の言語辞書にキーが欠落していても ja 辞書へフォールバックして {var} を展開すること'
    );
  } finally {
    en['menu.saveMarkdownWithName'] = savedEnVal;
  }
});

/* ==========================================================================
   6. URL / サンプルファイル名解決関数
   ========================================================================== */
test('getReadmeViewerUrl / getHomeUrl: 明示引数および現在言語デフォルト', () => {
  const i18n = loadI18nWithEnv();
  i18n.setLang('ja', { persist: false, notify: false });
  assert.strictEqual(i18n.getHomeUrl(), 'https://prankster-freedom.github.io/Lucivo/ja/');
  assert.strictEqual(i18n.getHomeUrl('en'), 'https://prankster-freedom.github.io/Lucivo/en/');
  assert.ok(i18n.getReadmeViewerUrl().includes('/preview/ja/?url='));
  assert.ok(i18n.getReadmeViewerUrl().includes(encodeURIComponent('README.md')));
  assert.ok(i18n.getReadmeViewerUrl('en').includes('/preview/en/?url='));
  assert.ok(i18n.getReadmeViewerUrl('en').includes(encodeURIComponent('README.en.md')));
});

test('resolveSampleFileName / getSampleBaseFileName: 日英解決・二重 .en.md 防止・非 .md 保持', () => {
  const i18n = loadI18nWithEnv();
  i18n.setLang('en', { persist: false, notify: false });

  assert.strictEqual(i18n.resolveSampleFileName('visual-sample.md'), 'visual-sample.en.md');
  assert.strictEqual(i18n.resolveSampleFileName('visual-sample.en.md', 'en'), 'visual-sample.en.md');
  assert.strictEqual(i18n.resolveSampleFileName('visual-sample.EN.MD', 'en'), 'visual-sample.en.md');
  assert.strictEqual(i18n.resolveSampleFileName('visual-sample.en.md', 'ja'), 'visual-sample.md');
  assert.strictEqual(i18n.resolveSampleFileName('notes.txt', 'en'), 'notes.txt');

  assert.strictEqual(i18n.getSampleBaseFileName('visual-sample.en.md'), 'visual-sample.md');
  assert.strictEqual(i18n.getSampleBaseFileName('visual-sample.EN.MD'), 'visual-sample.md');
  assert.strictEqual(i18n.getSampleBaseFileName('visual-sample.md'), 'visual-sample.md');
  assert.strictEqual(i18n.getSampleBaseFileName('notes.txt'), 'notes.txt');
});

/* ==========================================================================
   7. applyStaticI18n: 全属性・導線リンク・言語切替 UI 同期・境界
   ========================================================================== */
test('applyStaticI18n: 全 data-i18n-* 属性・導線 URL・言語切替 UI を日英で同期する', () => {
  const { ja } = loadTsModule('src/ts/i18n/ja.ts');
  const { en } = loadTsModule('src/ts/i18n/en.ts');
  const sampleKey = Object.keys(ja)[0];

  const elText = createMockElement({ attrs: { 'data-i18n': sampleKey } });
  const elTextEmpty = createMockElement({ textContent: 'keep', attrs: { 'data-i18n': '' } });
  const elHtmlValid = createMockElement({ attrs: { 'data-i18n-html': sampleKey } });
  const elHtmlInvalid = createMockElement({ innerHTML: 'safe', attrs: { 'data-i18n-html': 'toString' } });
  const elTitle = createMockElement({ attrs: { 'data-i18n-title': sampleKey } });
  const elAria = createMockElement({ attrs: { 'data-i18n-aria-label': sampleKey } });
  const elPlaceholder = createMockElement({ attrs: { 'data-i18n-placeholder': sampleKey } });
  const elAlt = createMockElement({ attrs: { 'data-i18n-alt': sampleKey } });
  const elReadme = createMockElement();
  const elBrand = createMockElement();
  const elParenOpen = createMockElement();
  const elParenClose = createMockElement();
  const elLangLabel = createMockElement();
  const elBtnJa = createMockElement({ attrs: { 'data-lang-option': 'ja' } });
  const elBtnEn = createMockElement({ attrs: { 'data-lang-option': 'en' } });

  const doc = createMockDocument({
    selectors: {
      '[data-i18n]': [elText, elTextEmpty],
      '[data-i18n-html]': [elHtmlValid, elHtmlInvalid],
      '[data-i18n-title]': [elTitle],
      '[data-i18n-aria-label]': [elAria],
      '[data-i18n-placeholder]': [elPlaceholder],
      '[data-i18n-alt]': [elAlt],
      '#btn-header-help, #setting-analytics-readme-link, #about-readme-link': [elReadme],
      '.brand-link': [elBrand],
      '[data-lang-option]': [elBtnJa, elBtnEn]
    },
    ids: {
      'save-file-paren-open': elParenOpen,
      'save-file-paren-close': elParenClose,
      'header-lang-label': elLangLabel
    }
  });

  const i18n = loadI18nWithEnv({ document: doc });

  // 英語反映
  i18n.setLang('en', { persist: false, notify: false });
  i18n.applyStaticI18n();
  assert.strictEqual(elText.textContent, en[sampleKey]);
  assert.strictEqual(elTextEmpty.textContent, 'keep', '空キーの data-i18n は上書きしないこと');
  assert.strictEqual(elHtmlValid.innerHTML, en[sampleKey]);
  assert.strictEqual(elHtmlInvalid.innerHTML, 'safe', 'Object.prototype キーの data-i18n-html は拒否すること');
  assert.strictEqual(elTitle.title, en[sampleKey]);
  assert.strictEqual(elAria.getAttribute('aria-label'), en[sampleKey]);
  assert.strictEqual(elPlaceholder.placeholder, en[sampleKey]);
  assert.strictEqual(elAlt.alt, en[sampleKey]);
  assert.strictEqual(elReadme.href, i18n.getReadmeViewerUrl('en'));
  assert.strictEqual(elBrand.href, i18n.getHomeUrl('en'));
  assert.strictEqual(elParenOpen.textContent, ' (');
  assert.strictEqual(elParenClose.textContent, ')');
  assert.strictEqual(elLangLabel.textContent, 'EN');
  assert.strictEqual(elBtnJa.classList.contains('is-active'), false);
  assert.strictEqual(elBtnJa.getAttribute('aria-checked'), 'false');
  assert.strictEqual(elBtnEn.classList.contains('is-active'), true);
  assert.strictEqual(elBtnEn.getAttribute('aria-checked'), 'true');

  // 日本語反映
  i18n.setLang('ja', { persist: false, notify: false });
  i18n.applyStaticI18n(doc);
  assert.strictEqual(elText.textContent, ja[sampleKey]);
  assert.strictEqual(elHtmlValid.innerHTML, ja[sampleKey]);
  assert.strictEqual(elParenOpen.textContent, '（');
  assert.strictEqual(elParenClose.textContent, '）');
  assert.strictEqual(elLangLabel.textContent, '日本語');
  assert.strictEqual(elBtnJa.classList.contains('is-active'), true);
  assert.strictEqual(elBtnJa.getAttribute('aria-checked'), 'true');
  assert.strictEqual(elBtnEn.classList.contains('is-active'), false);
  assert.strictEqual(elBtnEn.getAttribute('aria-checked'), 'false');
});

test('applyStaticI18n: 任意 UI 要素（括弧・言語ラベル）が存在しない DOM でも例外にならない', () => {
  const emptyDoc = createMockDocument();
  const i18n = loadI18nWithEnv({ document: emptyDoc });
  i18n.setLang('ja', { persist: false, notify: false });
  i18n.applyStaticI18n();
  assert.strictEqual(i18n.getLang(), 'ja');
});

console.log(`i18n.test.cjs: ${testCount} tests passed`);
