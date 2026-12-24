/**
 * tests/museum-walk-core.test.cjs
 *
 * L1 単体テスト:
 * - src/ts/ui/museum-light-setting.ts（描画軽さ設定の localStorage 読込・保存・不正値フォールバック: TC-PRESENTMODE-113）
 * - src/ts/modes/museum-walk/layout.ts（空間レイアウト配置・スロープ区間計算: TC-PRESENTMODE-117）
 * - src/ts/modes/museum-walk/camera.ts（クランプ・補間・カメラ前進・スロープピッチ・視点角度制限: TC-PRESENTMODE-115, 117）
 */
'use strict';

const assert = require('assert');
const { loadTsModule } = require('./helpers/load-ts.cjs');

// ---- 1. museum-light-setting.ts ----
{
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
}

// ---- 2. museum-walk/layout.ts & camera.ts ----
{
  const layoutMod = loadTsModule('src/ts/modes/museum-walk/layout.ts');
  const cameraMod = loadTsModule('src/ts/modes/museum-walk/camera.ts');

  assert.strictEqual(cameraMod.clamp(15, 0, 10), 10);
  assert.strictEqual(cameraMod.clamp(-5, 0, 10), 0);
  assert.strictEqual(cameraMod.lerp(0, 100, 0.25), 25);
  assert.strictEqual(cameraMod.smooth(0, 1, 0), 0);
  assert.strictEqual(cameraMod.smooth(0, 1, 1), 1);

  const outline = {
    title: 'Gallery Test',
    sub: 'Sub',
    intro: [{ kind: 'body', html: '<p>Cover Intro</p>' }],
    chapters: [
      { no: '01', title: 'Chapter 1', blocks: [{ kind: 'body', html: '<p>Intro</p>' }] },
      { no: '02', title: 'Chapter 2', blocks: [{ kind: 'body', html: '<p>Second</p>' }] },
      { no: '03', title: 'Chapter 3', blocks: [{ kind: 'body', html: '<p>Third</p>' }] }
    ],
    figures: [],
    works: []
  };
  const measure = () => 180;
  const plan = layoutMod.layout(outline, measure);

  assert.ok(plan.sections.length >= 1, 'セクションが 1 つ以上生成されること');
  assert.ok(Number.isFinite(plan.end) && Math.abs(plan.end) > 0, 'ギャラリー奥行きが非ゼロの有限値であること');
  assert.ok(plan.gates.length >= 3, '表紙＋各章のゲートが配置されること');

  // スロープ長さ（-z 方向へ進むため from > to。60〜RAMP_LEN にクランプ）
  const s1 = { from: 0, to: -1000, half: 360, ceil: 400, elev: 0 };
  const s2 = { from: -1000, to: -2000, half: 360, ceil: 400, elev: 120 };
  assert.strictEqual(layoutMod.rampLengthFor(s1, s2), layoutMod.RAMP_LEN, '十分な長さのセクション間は RAMP_LEN になること');
  const shortSec = { from: -1000, to: -1050, half: 360, ceil: 400, elev: 120 };
  assert.strictEqual(layoutMod.rampLengthFor(s1, shortSec), 60, '短いセクションでは最小値 60 にクランプされること');

  // カメラ設定と前進・スロープ通過時のピッチ追従
  const C = cameraMod.defaultCamera();
  assert.ok(typeof C.stride === 'number' && C.stride > 0);
  const cam = {
    z: 0,
    vz: 300,
    x: 0,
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
  const spans = layoutMod.rampSpans(plan);
  if (spans.length > 0) {
    // スロープ中央へ移動し direct() を数フレーム回す
    cam.z = (spans[0].near + spans[0].far) / 2;
    for (let i = 0; i < 10; i++) {
      cameraMod.direct(cam, 0.016, plan, C, false, false);
    }
    assert.ok(Number.isFinite(cam.pitch) && Number.isFinite(cam.elev), 'スロープ上でピッチ・高度が有限値で計算されること');
  }
  const sec = cameraMod.sectionAt(plan, plan.sections[0].from + 10);
  assert.ok(sec && sec.from <= plan.sections[0].from + 10);
}

console.log('museum-walk-core.test.cjs: all assertions passed');
