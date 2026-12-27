/**
 * tests/museum-walk-core.test.cjs
 *
 * L1 単体テスト（分岐網羅・境界値・状態遷移・回帰テスト）:
 * - src/ts/ui/museum-light-setting.ts（描画軽さ設定の読込・保存・不正値/例外フォールバック: TC-PRESENTMODE-113）
 * - src/ts/modes/museum-walk/layout.ts（空間配置・全ブロック種別・高低差・スロープ補間: TC-PRESENTMODE-117）
 * - src/ts/modes/museum-walk/camera.ts（クランプ・補間・カメラ前進・スロープピッチ: TC-PRESENTMODE-115, 117）
 * - src/ts/modes/museum-walk/world-math.ts（3D 幾何・霞み・可視性・フレーム状態・0除算回帰）
 * - src/ts/modes/museum-walk/world.ts（DOM 構築・毎フレーム更新・外観切替・計測・画像プリロード）
 * 実行: node tests/museum-walk-core.test.cjs
 */
'use strict';

const assert = require('assert');
const { loadTsModule } = require('./helpers/load-ts.cjs');

let passed = 0;
const asyncTests = [];
function test(name, fn) {
  try {
    const ret = fn();
    if (ret && typeof ret.then === 'function') {
      asyncTests.push({ name, promise: ret });
    } else {
      passed += 1;
    }
  } catch (err) {
    err.message = `[${name}] ${err.message}`;
    throw err;
  }
}

/* ==========================================================================
   最小 DOM スタブ生成ヘルパー（world.ts テスト用）
   ========================================================================== */
function createClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...cs) => cs.forEach(c => set.add(c)),
    remove: (...cs) => cs.forEach(c => set.delete(c)),
    contains: c => set.has(c),
    toggle: (c, force) => {
      if (force === undefined) {
        if (set.has(c)) { set.delete(c); return false; }
        set.add(c); return true;
      }
      if (force) set.add(c); else set.delete(c);
      return Boolean(force);
    }
  };
}

function createMockNode(tagName) {
  const attrs = new Map();
  const styles = new Map();
  const listeners = new Map();
  const children = [];
  let innerHTMLVal = '';
  let removed = false;

  const style = {
    cssText: '',
    width: '',
    height: '',
    transform: '',
    display: '',
    opacity: '',
    fontSize: '',
    background: '',
    setProperty(k, v) { styles.set(k, String(v)); },
    getPropertyValue(k) { return styles.get(k) || ''; }
  };

  const node = {
    tagName: tagName.toUpperCase(),
    className: '',
    textContent: '',
    src: '',
    alt: '',
    decoding: '',
    width: 0,
    height: 0,
    naturalWidth: 0,
    naturalHeight: 0,
    complete: true,
    scrollWidth: 100,
    clientWidth: 100,
    offsetHeight: 200,
    dataset: {},
    style,
    classList: createClassList(),
    children,
    get firstElementChild() { return children[0] || null; },
    get innerHTML() { return innerHTMLVal; },
    set innerHTML(val) {
      innerHTMLVal = String(val);
      children.length = 0;
      // 門テンプレートと進捗バー・画像タグの最小生成
      if (innerHTMLVal.includes('mw-no')) {
        const label = createMockNode('div');
        label.className = 'mw-label';
        const no = createMockNode('div');
        no.className = 'mw-no';
        const title = createMockNode('div');
        title.className = 'mw-title';
        title.scrollWidth = 300;
        title.clientWidth = 100;
        title.offsetHeight = 400;
        label.appendChild(no);
        label.appendChild(title);
        children.push(label);
      } else if (innerHTMLVal === '<i></i>') {
        children.push(createMockNode('i'));
      } else if (/<img\b/i.test(innerHTMLVal)) {
        const matches = [...innerHTMLVal.matchAll(/<img\b[^>]*src="([^"]+)"[^>]*>/gi)];
        for (const m of matches) {
          const img = createMockNode('img');
          img.setAttribute('src', m[1]);
          img.src = m[1];
          img.naturalWidth = 640;
          img.naturalHeight = 480;
          img.complete = !m[0].includes('data-async');
          if (!m[0].includes('data-no-decode')) {
            img.decode = () => Promise.resolve();
          }
          if (m[0].includes('width="')) img.setAttribute('width', '100');
          children.push(img);
        }
      }
    },
    appendChild(child) {
      children.push(child);
      return child;
    },
    remove() { removed = true; },
    get _removed() { return removed; },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    hasAttribute(k) { return attrs.has(k); },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    removeEventListener(ev, fn) {
      const list = listeners.get(ev);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatch(ev) {
      for (const fn of (listeners.get(ev) || []).slice()) fn();
    },
    querySelector(sel) {
      const cls = sel.startsWith('.') ? sel.slice(1) : null;
      const walk = list => {
        for (const c of list) {
          if (cls && c.className.split(/\s+/).includes(cls)) return c;
          if (!cls && c.tagName === sel.toUpperCase()) return c;
          const found = walk(c.children || []);
          if (found) return found;
        }
        return null;
      };
      return walk(children);
    },
    querySelectorAll(sel) {
      const out = [];
      const walk = list => {
        for (const c of list) {
          if (c.tagName === sel.toUpperCase()) out.push(c);
          walk(c.children || []);
        }
      };
      walk(children);
      return out;
    },
    getContext(type) {
      if (type !== '2d') return null;
      return { drawn: false, drawImage() { this.drawn = true; } };
    }
  };
  return node;
}

function createMockWorldEnv(lang = 'ja') {
  const createdImages = [];
  class MockImage {
    constructor() {
      this.decoding = '';
      this.naturalWidth = 800;
      this.naturalHeight = 600;
      this._listeners = new Map();
      this._src = '';
      createdImages.push(this);
    }
    addEventListener(ev, fn) {
      if (!this._listeners.has(ev)) this._listeners.set(ev, []);
      this._listeners.get(ev).push(fn);
    }
    set src(v) {
      this._src = v;
      for (const fn of (this._listeners.get('load') || []).slice()) fn();
    }
    get src() { return this._src; }
  }
  const doc = {
    documentElement: { lang },
    createElement: tag => createMockNode(tag)
  };
  return {
    globals: {
      document: doc,
      window: { devicePixelRatio: 2 },
      Image: MockImage,
      HTMLImageElement: undefined
    },
    doc,
    createdImages
  };
}

/* ==========================================================================
   1. museum-light-setting.ts
   ========================================================================== */
test('museum-light-setting: 読込・保存・auto 削除・不正値/例外フォールバック', () => {
  const storage = new Map();
  const mockLocalStorage = {
    getItem: k => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k)
  };
  const light = loadTsModule('src/ts/ui/museum-light-setting.ts', {
    globals: { window: {}, localStorage: mockLocalStorage }
  });

  assert.strictEqual(light.loadMuseumLightChoice(), 'auto');
  light.saveMuseumLightChoice('3');
  assert.strictEqual(light.loadMuseumLightChoice(), '3');
  light.saveMuseumLightChoice('auto');
  assert.strictEqual(storage.has(light.MUSEUM_LIGHT_KEY), false, 'auto 保存時はキーを削除すること');
  storage.set(light.MUSEUM_LIGHT_KEY, 'invalid-val');
  assert.strictEqual(light.loadMuseumLightChoice(), 'auto', '不正値は auto へフォールバックすること');

  // localStorage 例外時も安全
  const brokenLight = loadTsModule('src/ts/ui/museum-light-setting.ts', {
    globals: {
      window: {},
      localStorage: {
        getItem() { throw new Error('blocked'); },
        setItem() { throw new Error('blocked'); },
        removeItem() { throw new Error('blocked'); }
      }
    }
  });
  assert.strictEqual(brokenLight.loadMuseumLightChoice(), 'auto');
  brokenLight.saveMuseumLightChoice('2');
  brokenLight.saveMuseumLightChoice('auto');
});

/* ==========================================================================
   2. museum-walk/layout.ts & camera.ts: 全ブロック種別・高低差・スロープ境界
   ========================================================================== */
test('layout & camera: 全ブロック種別（heading/body/image-only/note/plate/bullet/figure/work/quote）の空間配置', () => {
  const layoutMod = loadTsModule('src/ts/modes/museum-walk/layout.ts');
  const cameraMod = loadTsModule('src/ts/modes/museum-walk/camera.ts');

  assert.strictEqual(cameraMod.clamp(15, 0, 10), 10);
  assert.strictEqual(cameraMod.clamp(-5, 0, 10), 0);
  assert.strictEqual(cameraMod.lerp(0, 100, 0.25), 25);
  assert.strictEqual(cameraMod.smooth(0, 1, 0), 0);
  assert.strictEqual(cameraMod.smooth(0, 1, 1), 1);

  const longParagraph = 'A'.repeat(layoutMod.LAYOUT.noteMax + 20);
  const outline = {
    title: '', // 空タイトル時は 'MUSEUM WALK' フォールバック
    sub: 'Subtitle <A & B>',
    intro: [
      { kind: 'heading', html: '<h3>Intro Heading</h3>' },
      { kind: 'body', html: '<p><img src="fig.png" alt=""></p>' }, // image-only 図
      { kind: 'body', html: '<p>Short note 1</p>' }, // 1つ目の添え文（noteOpen = false -> true）
      { kind: 'body', html: '<p>Short note 2</p>' }, // 2つ目の添え文（列折り返し確認）
      { kind: 'body', html: `<p>${longParagraph}</p>` }, // noteMax 超過 → 通常本文
      { kind: 'plate', html: '<table><tr><td>Table</td></tr></table>' }
    ],
    chapters: [
      {
        no: '01',
        title: 'Chapter <1> & "One"',
        blocks: [
          { kind: 'heading', html: '<h3>List & Exhibits</h3>' },
          { kind: 'bullet', listId: 1, html: '<p>Bullet 1</p>' },
          { kind: 'bullet', listId: 1, html: '<p>Bullet 2</p>' },
          { kind: 'bullet', listId: 1, html: '<p>Bullet 3 wrap</p>' }, // wallBottom 超過で新列へ折り返し
          { kind: 'bullet', listId: 2, html: '<p>Other list</p>' }, // 別 listId
          { kind: 'figure', figure: 0, html: '' },
          { kind: 'work', work: 0, html: '' },
          { kind: 'work', work: 99, html: '' } // 存在しない work 添字は空タイトル
        ]
      },
      {
        no: '02',
        title: 'Quotes & Elevation',
        blocks: [
          { kind: 'quote', label: 'Short', html: '<p>Short quote</p>' },
          { kind: 'quote', label: 'Tall', html: '<p>Very tall quote</p>' }, // small 化＋幅拡張ループ
          { kind: 'figure', figure: 1, html: '' },
          { kind: 'quote', label: 'End', html: '<p>Another alcove</p>' },
          { kind: 'figure', figure: 2, html: '' },
          { kind: 'body', html: '<p>Closing paragraph</p>' }
        ]
      }
    ],
    figures: [{}, {}, {}],
    works: [{ title: 'Animated Artwork' }]
  };

  // measure: 種類・small・w に応じて高さを変え、列折り返しや quote の small/幅拡張をすべて踏む
  const measure = (kind, html, w, _label, small) => {
    if (kind === 'aside' && html.includes('Very tall')) {
      if (!small) return 500; // > asideMaxH (380)
      return w < 700 ? 450 : 320; // 幅を広げると収まる
    }
    if (kind === 'body' && html.includes('Short note 2')) return 500; // note 列折り返し
    if (kind === 'bullet') return 260; // 箇条書き階段の折り返し
    return 180;
  };

  const plan = layoutMod.layout(outline, measure);

  // 表紙・章のゲート（HTML エスケープ含む）
  assert.strictEqual(plan.gates[0].title, 'MUSEUM WALK', '空タイトルは MUSEUM WALK になること');
  assert.strictEqual(plan.gates.length, 3);
  const ch1Sign = plan.parts.find(p => p.kind === 'number' && p.html.includes('01'));
  assert.ok(ch1Sign && ch1Sign.html.includes('&lt;1&gt; &amp; &quot;One&quot;'), '章題が HTML エスケープされること');

  // 広間・小部屋・展示スタンド
  assert.ok(plan.sections.some(s => s.name === 'hall'), '広間セクションが生成されること');
  assert.ok(plan.sections.some(s => s.name === 'alcove'), '小部屋セクションが生成されること');
  assert.strictEqual(plan.stands.length, 5);
  assert.strictEqual(plan.stands[0].label, 'EXHIBIT 01');
  assert.strictEqual(plan.stands[1].caption, 'Animated Artwork');
  assert.strictEqual(plan.stands[2].caption, '', '欠損 work 添字では空 caption になること');

  // quote の small 化と幅拡張
  const tallQuote = plan.parts.find(p => p.kind === 'aside' && p.label === 'Tall');
  assert.ok(tallQuote && tallQuote.small === true && tallQuote.w > layoutMod.LAYOUT.width.aside);

  // 谷型の高低差（上昇・下降の双方が生成される）
  const spans = layoutMod.rampSpans(plan);
  assert.ok(spans.length >= 2, '複数セクション間でスロープ区間が生成されること');
  let hasDown = false;
  let hasUp = false;
  for (let i = 0; i < plan.sections.length - 1; i++) {
    const a = plan.sections[i];
    const b = plan.sections[i + 1];
    if (b.elev > a.elev) {
      hasDown = true;
      const mid = (a.to + (a.to - layoutMod.rampLengthFor(a, b))) / 2;
      const midElev = layoutMod.elevationAt(plan, mid);
      assert.ok(midElev > a.elev && midElev < b.elev, '下りスロープ中央で滑らかに補間されること');
    } else if (b.elev < a.elev) {
      hasUp = true;
      const mid = (a.to + layoutMod.rampLengthFor(a, b) + a.to) / 2;
      const midElev = layoutMod.elevationAt(plan, mid);
      assert.ok(midElev < a.elev && midElev > b.elev, '上りスロープ中央で滑らかに補間されること');
    }
  }
  assert.ok(hasDown && hasUp, '谷型起伏で下りと上りの両方のスロープが発生すること');

  // 平坦区間・終端外・空セクション・zoneAt・tintAt
  assert.strictEqual(layoutMod.elevationAt(plan, plan.sections[0].from - 10), plan.sections[0].elev);
  assert.strictEqual(layoutMod.elevationAt({ ...plan, sections: [] }, 0), 0);
  assert.strictEqual(layoutMod.zoneAt(plan, plan.start), 0);
  assert.strictEqual(layoutMod.zoneAt(plan, plan.end), plan.gates.length);
  assert.strictEqual(layoutMod.tintAt(plan, plan.start), layoutMod.TINTS[0]);

  // スロープ長さクランプ
  const s1 = { from: 0, to: -1000, half: 360, ceil: 400, elev: 0 };
  const s2 = { from: -1000, to: -2000, half: 360, ceil: 400, elev: 120 };
  assert.strictEqual(layoutMod.rampLengthFor(s1, s2), layoutMod.RAMP_LEN);
  assert.strictEqual(layoutMod.rampLengthFor(s1, { from: -1000, to: -1050, half: 360, ceil: 400, elev: 120 }), 60);

  // カメラ direct() のスロープ通過
  const C = cameraMod.defaultCamera();
  const cam = {
    z: (spans[0].near + spans[0].far) / 2,
    vz: 300,
    x: 0,
    y: 0,
    bob: 0,
    elev: 0,
    yaw: 0,
    pitch: 0,
    basePitch: 0,
    lookYaw: 0,
    lookPitch: 0,
    bobPhase: 0,
    zoom: 0,
    zoomTarget: 0
  };
  for (let i = 0; i < 10; i++) cameraMod.direct(cam, 0.016, plan, C, false, false);
  assert.ok(Number.isFinite(cam.pitch) && Number.isFinite(cam.elev));
  const sec = cameraMod.sectionAt(plan, plan.sections[0].from + 10);
  assert.ok(sec && sec.from <= plan.sections[0].from + 10);
});

test('layout: 単一セクション文書では assignElevations が早期 return し elev=0 を維持する', () => {
  const layoutMod = loadTsModule('src/ts/modes/museum-walk/layout.ts');
  const plan = layoutMod.layout(
    { title: 'Minimal', intro: [], chapters: [], figures: [], works: [] },
    () => 100
  );
  assert.strictEqual(plan.sections.length, 1);
  assert.strictEqual(plan.sections[0].elev, 0);
  assert.deepStrictEqual(layoutMod.rampSpans(plan), []);
});

/* ==========================================================================
   3. museum-walk/world-math.ts: 純粋幾何・霞み・可視性・潜在バグ回帰テスト
   ========================================================================== */
test('world-math: computeFogAlpha・perspectiveFor・standLayerTransform・partTransform・computeStillWorkSize', () => {
  const wm = loadTsModule('src/ts/modes/museum-walk/world-math.ts');

  // computeFogAlpha: 境界（< fog0, 中間各ストップ, > fog1, fog1===fog0 防御）
  assert.strictEqual(wm.computeFogAlpha(0, 900, 7000), 0);
  assert.strictEqual(wm.computeFogAlpha(900, 900, 7000), 0);
  assert.strictEqual(wm.computeFogAlpha(7000, 900, 7000), 1);
  assert.strictEqual(wm.computeFogAlpha(99999, 900, 7000), 1);
  const midFog = wm.computeFogAlpha(3950, 900, 7000);
  assert.ok(midFog > 0.2 && midFog < 0.88);
  assert.strictEqual(wm.computeFogAlpha(100, 100, 100), 0);

  // perspectiveFor: 下限 0.45・上限 1.0 のクランプ
  assert.strictEqual(wm.perspectiveFor(1000, 100), 450);
  assert.strictEqual(wm.perspectiveFor(1000, 2000), 1000);

  // standGeometry 通常 + 回帰テスト 1（width/height が 0・負数・NaN でも NaN/Infinity を出さない）
  const gNormal = wm.standGeometry({ width: 1100, height: 520 });
  assert.strictEqual(gNormal.iw, 1100);
  assert.strictEqual(gNormal.ih, 520);
  for (const bad of [{ width: 0, height: 500 }, { width: -10, height: 0 }, { width: NaN, height: Infinity }]) {
    const g = wm.standGeometry(bad);
    assert.ok(
      Number.isFinite(g.iw) && Number.isFinite(g.ih) && Number.isFinite(g.fw) && Number.isFinite(g.fh) && g.iw > 0,
      `異常サイズ ${JSON.stringify(bad)} でも有限の正寸法を返すこと`
    );
  }

  // standLayerTransform: dz=0 vs dz>0（透視縮小倍率 m）
  const tf0 = wm.standLayerTransform(gNormal, -1000, 0, 50);
  const tfNodes = wm.standLayerTransform(gNormal, -1000, 210, 50);
  assert.ok(tf0.includes('scale(0.500000)'));
  assert.ok(tfNodes.includes('scale(0.350000)'), 'dz=210, refDist=700 で m=0.7 -> scale=0.35 になること');

  // partTransform: 左壁・右壁・reducedMotion
  const leftNormal = wm.partTransform({ side: 'L', half: 520, y: -100, z: -500, w: 660 }, 20, 0.5, false);
  const leftReduced = wm.partTransform({ side: 'L', half: 520, y: -100, z: -500, w: 660 }, 20, 0.5, true);
  const rightNormal = wm.partTransform({ side: 'R', half: 520, y: -400, z: -900, w: 720 }, 110, 0, false);
  assert.ok(leftNormal.includes('rotateY(90deg)') && leftNormal.includes('translate3d(45px, 14px, 0)'));
  assert.ok(leftReduced.includes('translate3d(0px, 0px, 0)'));
  assert.ok(rightNormal.includes('rotateY(-90deg)') && rightNormal.includes('translate3d(-90px, 28px, 0)'));

  // computeStillWorkSize: dpr 上限 2・STILL_MAX_PX 上限・最小 1px
  assert.deepStrictEqual(wm.computeStillWorkSize(400, 200, 3), { width: 800, height: 400 });
  assert.deepStrictEqual(wm.computeStillWorkSize(1000, 500, 2), { width: 1200, height: 600 });
  assert.deepStrictEqual(wm.computeStillWorkSize(0, 0, 0), { width: 1, height: 1 });

  // computeEmotionSpherePos: 4 象限すべてが有限座標になる
  for (const tone of wm.EMOTION_TONES) {
    const pos = wm.computeEmotionSpherePos(tone, 360, 240, 340);
    assert.ok(Number.isFinite(pos.px) && Number.isFinite(pos.py) && Number.isFinite(pos.pz));
  }
});

test('world-math: フレーム状態計算（進捗0除算回帰・フラッシュ・遮蔽・タイル/パーツ/門）', () => {
  const wm = loadTsModule('src/ts/modes/museum-walk/world-math.ts');

  // 回帰テスト 2: 極短区間（start - end <= 520）でも NaN にならず [0, 1] に収まる
  assert.strictEqual(wm.computeProgressRatio(-300, -500, -300), 0);
  assert.strictEqual(wm.computeProgressRatio(-300, -500, -400), 1);
  assert.strictEqual(wm.computeProgressRatio(0, -1520, -500), 0.5);

  // computeGateFlash
  const flash = wm.computeGateFlash(
    [{ z: -1000, tint: '1,2,3' }, { z: -2000, tint: '4,5,6' }],
    -1000
  );
  assert.strictEqual(flash.flashA, 1);
  assert.strictEqual(flash.flashTint, '1,2,3');
  assert.strictEqual(wm.computeGateFlash([{ z: -1000, tint: '1,2,3' }], 0).flashA, 0);

  // computeBehindGateFactor / computeBehindStandFactor
  assert.ok(wm.computeBehindGateFactor([{ z: -500 }], 0, -1000, 0.04) < 0.1);
  assert.strictEqual(wm.computeBehindGateFactor([{ z: -500 }], -600, -1000, 0.04), 1);
  assert.ok(wm.computeBehindStandFactor([{ frame: true, key: 100, z: -500 }], 0, -1000) < 0.2);
  assert.strictEqual(wm.computeBehindStandFactor([{ frame: false, key: 100, z: -500 }], 0, -1000), 1);

  // computeTileFrameState: 不可視 / 可視（wall, flat）
  assert.strictEqual(wm.computeTileFrameState({ near: -9000, far: -10000, wall: false, flat: false }, 0, 0, 900, 7000, 7000).vis, false);
  const visFlat = wm.computeTileFrameState({ near: 0, far: -500, wall: false, flat: true }, 0, 0, 450, 2500, 1500);
  assert.strictEqual(visFlat.vis, true);
  assert.ok(visFlat.key >= 0 && visFlat.key <= 40);

  // computePartFrameState & computeGateFrameState
  const pHidden = wm.computePartFrameState({ kind: 'body', side: 'L', half: 520, y: 0, z: -9000, w: 660 }, 0, 0, 900, 7000, 1, false);
  assert.strictEqual(pHidden.vis, false);
  const pVis = wm.computePartFrameState({ kind: 'body', side: 'L', half: 520, y: 0, z: -1200, w: 660 }, 0, 0, 900, 7000, 1, false);
  assert.strictEqual(pVis.vis, true);
  assert.ok(pVis.transform.includes('rotateY(90deg)'));

  assert.strictEqual(wm.computeGateFrameState({ z: 100 }, 0, 900, 7000, 1, 1).visible, false);
  assert.strictEqual(wm.computeGateFrameState({ z: -500 }, 0, 900, 7000, 1, 1).visible, true);
});

/* ==========================================================================
   4. museum-walk/world.ts: DOM 構築・更新・外観切替・計測・プリロード
   ========================================================================== */
test('world: buildWorld / updateWorld / updateStandAppearance / createMeasurer / fogA', () => {
  const layoutMod = loadTsModule('src/ts/modes/museum-walk/layout.ts');
  const env = createMockWorldEnv('en');
  const worldMod = loadTsModule('src/ts/modes/museum-walk/world.ts', { globals: env.globals });

  const outline = {
    title: 'World Test',
    sub: 'Sub Title',
    intro: [{ kind: 'body', html: '<p>Hello <img src="a.png"></p>' }],
    chapters: [
      {
        no: '01',
        title: 'Exhibits',
        blocks: [
          { kind: 'figure', figure: 0, html: '' },
          { kind: 'figure', figure: 1, html: '' },
          { kind: 'work', work: 0, html: '' },
          { kind: 'quote', label: 'Note', html: '<p>Quoted</p>' }
        ]
      }
    ],
    figures: [{}, {}],
    works: [{ title: 'Work 1' }]
  };

  const root = env.doc.createElement('div');
  const sizes = new Map([['a.png', { w: 320, h: 240 }]]);
  const measurer = worldMod.createMeasurer(root, sizes);
  const measuredH = measurer.measure('body', '<p><img src="a.png"><img src="b.png" width="50"></p>', 660, 'lbl', true);
  assert.strictEqual(measuredH, 100);
  measurer.dispose();

  const plan = layoutMod.layout(outline, () => 180);
  const figures = [
    { width: 800, height: 400, isEmotionMap: false, layers: [{ role: 'lines', url: 'lines.svg' }, { role: 'nodes', url: 'nodes.svg' }] },
    { width: 800, height: 400, isEmotionMap: true, layers: [] }
  ];
  const works = [{ src: 'work.svg', alt: 'Art', width: 600, height: 400 }];

  // RenderLevel 4 (still: true -> canvas 生成) で構築
  const refs = worldMod.buildWorld(root, plan, figures, 'dark', worldMod.RENDER_LEVELS[4], works);
  assert.ok(refs.tiles.length > 0);
  assert.ok(refs.stands.length >= 4, '通常図(枠+2層) + 感情マップ + 作品が生成されること');
  assert.strictEqual(refs.gates.length, 2);
  assert.ok(worldMod.fogA(0) === 0 && worldMod.fogA(9999) === 1);

  // 外観切替（dark -> light）
  worldMod.updateStandAppearance(refs, figures, 'light');
  assert.strictEqual(refs.stands[0].el.classList.contains('is-light'), true);

  // 毎フレーム更新（通常位置 → 門通過位置 → 終端・reducedMotion）
  worldMod.updateWorld(refs, plan, { x: 0, y: 0, z: plan.start, yaw: 0, pitch: 0, bob: 0 }, 800, false);
  assert.strictEqual(refs.zoneKey, 0);
  worldMod.updateWorld(refs, plan, { x: 0, y: 0, z: plan.gates[0].z, yaw: 60, pitch: -5, bob: 2 }, 800, false);
  assert.strictEqual(refs.zoneKey, 1);
  assert.strictEqual(refs.zone.textContent, 'World Test');
  worldMod.updateWorld(refs, plan, { x: 0, y: 0, z: plan.end, yaw: 0, pitch: 0, bob: 0 }, 800, true);
  assert.strictEqual(refs.flash.style.opacity, '0', 'reducedMotion ではフラッシュ opacity=0 であること');
  assert.strictEqual(refs.bar.style.width, '100.00%');

  // RenderLevel 1 (still: false -> <img> 生成、ja 突き当たり壁) も検証
  const envJa = createMockWorldEnv('ja');
  const worldModJa = loadTsModule('src/ts/modes/museum-walk/world.ts', { globals: envJa.globals });
  const refsJa = worldModJa.buildWorld(envJa.doc.createElement('div'), plan, figures, 'light', worldModJa.RENDER_LEVELS[1], works);
  assert.ok(refsJa.stands.length >= 4);
});

test('world: preloadPartImages（画像なし / complete + decode / load・error 非同期イベント）', async () => {
  const env = createMockWorldEnv('ja');
  const worldMod = loadTsModule('src/ts/modes/museum-walk/world.ts', { globals: env.globals });
  const root = env.doc.createElement('div');

  // 画像なしは即空 Map
  const emptySizes = await worldMod.preloadPartImages(root, { title: 'T', intro: [{ kind: 'body', html: '<p>text</p>' }], chapters: [], figures: [], works: [] });
  assert.strictEqual(emptySizes.size, 0);

  // complete + decode あり / decode なし / 非同期 load イベント
  const outline = {
    title: 'T',
    intro: [
      { kind: 'body', html: '<p><img src="done.png"><img src="nodecode.png" data-no-decode="1"></p>' }
    ],
    chapters: [
      { no: '01', title: 'C1', blocks: [{ kind: 'body', html: '<p><img src="async.png" data-async="1"></p>' }] }
    ],
    figures: [],
    works: []
  };
  const promise = worldMod.preloadPartImages(root, outline, 500);
  // 非同期画像に load イベントを発火
  const measureBox = root.children[root.children.length - 1];
  const asyncImg = measureBox.querySelectorAll('img').find(i => i.src === 'async.png');
  assert.ok(asyncImg);
  asyncImg.dispatch('load');

  const sizes = await promise;
  assert.deepStrictEqual(sizes.get('done.png'), { w: 640, h: 480 });
  assert.deepStrictEqual(sizes.get('nodecode.png'), { w: 640, h: 480 });
  assert.deepStrictEqual(sizes.get('async.png'), { w: 640, h: 480 });
});

(async () => {
  for (const item of asyncTests) {
    try {
      await item.promise;
      passed += 1;
    } catch (err) {
      err.message = `[${item.name}] ${err.message}`;
      throw err;
    }
  }
  console.log(`museum-walk-core.test.cjs: ${passed} tests passed`);
})().catch(err => {
  console.error(err);
  process.exit(1);
});
