/**
 * tests/themes-and-cache.test.cjs
 *
 * L1 単体テスト:
 * - src/ts/utils/color.ts（混色・相対輝度・WCAG コントラスト比・インク色選択）
 * - src/ts/ui/themes.ts（全 16 スタイル定義・既定外観・全カラートーン定義と WCAG 整合: TC-WORKSPACE-021, 046, TC-VISUAL-024）
 * - src/ts/ui/library-loader.ts（LruCache 上限 200 件・LRU 退避・ヒット昇格: TC-PERFORMANCE-004）
 * - src/ts/ui/keymap.ts（ショートカット定義・IME 変換中ガード・Escape 優先順位スタック: TC-WORKSPACE-036）
 */
'use strict';

const assert = require('assert');
const { loadTsModule } = require('./helpers/load-ts.cjs');

const color = loadTsModule('src/ts/utils/color.ts');
const themes = loadTsModule('src/ts/ui/themes.ts', {
  globals: { window: {}, localStorage: { getItem: () => null, setItem() {} } }
});
const loader = loadTsModule('src/ts/ui/library-loader.ts', {
  globals: { window: {}, document: { documentElement: { dataset: {} } } }
});

// ---- 1. color.ts ----
{
  assert.strictEqual(color.contrastRatio('#FFFFFF', '#000000') > 20.9, true);
  assert.strictEqual(color.contrastRatio('#888888', '#888888'), 1);
  assert.strictEqual(color.pickContrastInk('#FFFFFF'), '#0F172A');
  assert.strictEqual(color.pickContrastInk('#0F172A'), '#FFFFFF');
  assert.strictEqual(color.hexToRgba('#FF0080', 0.5), 'rgba(255, 0, 128, 0.5)');
  assert.strictEqual(color.mixHex('#000000', '#FFFFFF', 0.5).toLowerCase(), '#808080');
}

// ---- 2. themes.ts: 全 16 Visual スタイルと全カラートーン整合 ----
{
  assert.strictEqual(themes.VISUAL_STYLE_KEYS.length, 16, 'Visual スタイル数は 16 であること');
  assert.ok(themes.VISUAL_STYLE_KEYS.includes(themes.DEFAULT_VISUAL_STYLE));

  for (const style of themes.VISUAL_STYLE_KEYS) {
    const light = themes.VISUAL_THEMES[style];
    const dark = themes.VISUAL_THEMES_DARK[style];
    assert.ok(light && dark, `${style}: Light/Dark 両テーマが定義されていること`);
    const defApp = themes.getDefaultAppearance(style);
    assert.ok(defApp === 'light' || defApp === 'dark', `${style}: 既定外観が light/dark であること`);
  }
  // 暗背景スタイルの既定外観は dark、明背景スタイルは light
  assert.strictEqual(themes.getDefaultAppearance('minimalism'), 'light');
  assert.strictEqual(themes.getDefaultAppearance('cyberpunk'), 'dark');
  assert.strictEqual(themes.getDefaultAppearance('synthwave'), 'dark');

  // カラートーン定義の一意性と配色コントラスト自動計算の破綻なし
  if (Array.isArray(themes.COLOR_TONES)) {
    assert.ok(themes.COLOR_TONES.length >= 20, 'COLOR_TONES が定義されていること');
    const seen = new Set();
    for (const tone of themes.COLOR_TONES) {
      assert.ok(tone.id && !seen.has(tone.id), `tone.id 重複または空: ${tone.id}`);
      seen.add(tone.id);
      if (Array.isArray(tone.colors)) {
        for (const hex of tone.colors) {
          if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
            const ink = color.pickContrastInk(hex);
            assert.ok(color.contrastRatio(hex, ink) >= 4.5, `${tone.id} ${hex} の自動インク色コントラストが 4.5 未満`);
          }
        }
      }
    }
  }
}

// ---- 3. LruCache（TC-PERFORMANCE-004）----
{
  assert.strictEqual(loader.DIAGRAM_CACHE_LIMIT, 200);
  const cache = new loader.LruCache(3);
  cache.set('a', 1);
  cache.set('b', 2);
  cache.set('c', 3);
  // 'a' にアクセスして最新へ昇格させる
  assert.strictEqual(cache.get('a'), 1);
  cache.set('d', 4);
  assert.strictEqual(cache.size, 3);
  assert.strictEqual(cache.has('b'), false, '最も古い未使用キー b が退避されること');
  assert.strictEqual(cache.has('a'), true, '直近参照キー a は残ること');
  assert.strictEqual(cache.has('d'), true);

  // 上限 200 件の境界確認
  const capCache = new loader.LruCache(loader.DIAGRAM_CACHE_LIMIT);
  for (let i = 0; i < 250; i++) capCache.set(`k${i}`, i);
  assert.strictEqual(capCache.size, 200);
  assert.strictEqual(capCache.has('k0'), false);
  assert.strictEqual(capCache.has('k249'), true);
}

// ---- 4. keymap.ts: ショートカット定義・IME ガード・Escape 優先順位（TC-WORKSPACE-036）----
{
  const listeners = new Map();
  const mockDoc = {
    activeElement: null,
    documentElement: { classList: { contains: () => false } },
    addEventListener(ev, fn) { listeners.set(ev, fn); },
    getElementById: () => null,
    querySelector: () => null
  };
  const keymap = loadTsModule('src/ts/ui/keymap.ts', {
    globals: {
      window: { addEventListener() {} },
      document: mockDoc,
      localStorage: { getItem: () => null, setItem() {} }
    }
  });
  assert.ok(keymap.NORMAL_SHORTCUT_BINDINGS.length >= 6, '通常ショートカット定義が 6 件以上あること');

  const log = [];
  keymap.registerEscapeHandler('low', 10, () => { log.push('low'); return true; });
  keymap.registerEscapeHandler('high', 50, () => { log.push('high'); return true; });
  keymap.registerEscapeHandler('top', 90, () => { log.push('top-noop'); return false; });
  keymap.registerShortcutAction('m', () => { log.push('action-m'); return true; });
  keymap.setupGlobalKeymap();

  const onKeydown = listeners.get('keydown');
  assert.strictEqual(typeof onKeydown, 'function');

  // IME 変換中は無視されること
  let prevented = false;
  onKeydown({ key: 'm', isComposing: true, ctrlKey: false, metaKey: false, altKey: false, preventDefault() { prevented = true; } });
  assert.deepStrictEqual(log, [], 'IME 変換中はショートカットが発火しないこと');
  assert.strictEqual(prevented, false);

  // 通常時は m が発火
  onKeydown({ key: 'm', isComposing: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() { prevented = true; } });
  assert.deepStrictEqual(log, ['action-m']);

  // Escape は優先度降順（90=false → 50=true で停止し 10 は呼ばれない）
  log.length = 0;
  onKeydown({ key: 'Escape', isComposing: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {} });
  assert.deepStrictEqual(log, ['top-noop', 'high'], 'Escape 優先順位スタックが降順で消費されること');
}

console.log('themes-and-cache.test.cjs: all assertions passed');
