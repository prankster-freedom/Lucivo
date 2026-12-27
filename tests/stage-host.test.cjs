/**
 * tests/stage-host.test.cjs
 *
 * STAGE ドメイン（src/ts/stage/*）の StageHost 契約分離・@ts-nocheck 廃止・暗黙結合排除の単体テスト
 * （FR-STAGE-001, FR-STAGE-002, ARC-STAGE-010, DD-STAGE-015, TC-STAGE-023, #488）。
 * 実行: node tests/stage-host.test.cjs
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadTsModule, ROOT } = require('./helpers/load-ts.cjs');

const STAGE_DIR = path.join(ROOT, 'src', 'ts', 'stage');

function loadStageBundle() {
  return loadTsModule('src/ts/stage/index.ts');
}

function run() {
  const tsFiles = fs.readdirSync(STAGE_DIR).filter(f => f.endsWith('.ts'));
  assert.ok(tsFiles.includes('contract.ts'), 'src/ts/stage/contract.ts が存在すること');

  for (const file of tsFiles) {
    const src = fs.readFileSync(path.join(STAGE_DIR, file), 'utf8');
    // 1. @ts-nocheck の完全排除
    assert.ok(!/@ts-nocheck/.test(src), `${file} に @ts-nocheck が残っていないこと`);
    // 2. 本体内部グローバル（state, getEffectiveVisualPalette, updateSlabSplit 等）やヘッダー DOM .click() の排除
    assert.ok(!/\bwindow\.state\b/.test(src), `${file} が window.state を直接参照しないこと`);
    assert.ok(!/\bgetEffectiveVisualPalette\b/.test(src), `${file} が getEffectiveVisualPalette を暗黙参照しないこと`);
    assert.ok(!/btn-visual-mode|btn-mode-fast|btn-theme-toggle|data-view-mode/.test(src), `${file} がヘッダー切替ボタンを直接操作しないこと`);
    // 3. src/ts/ui/* への逆方向 import がないこと（別バンドル独立性の維持）
    assert.ok(!/from\s+['"]\.\.\/ui\//.test(src), `${file} が ../ui/* を直接 import しないこと`);
  }

  // 4. app.ts から stage.js 用の旧グローバル公開が除去されていること
  const appSrc = fs.readFileSync(path.join(ROOT, 'src', 'ts', 'app.ts'), 'utf8');
  for (const legacyGlobal of [
    'hexToRgba',
    'getEffectiveVisualPalette',
    'updateSlabSplit',
    'updateAllSlabSplits',
    'clearVisualStageSpotlight',
    'showToast',
    'isModalOpen',
    'setModalOpen',
    'updatePannable'
  ]) {
    assert.ok(
      !new RegExp(`\\(window as any\\)\\.${legacyGlobal}\\s*=`).test(appSrc),
      `app.ts に旧グローバル window.${legacyGlobal} が残っていないこと`
    );
  }

  // 5. StageHost 契約注入（configure）と LucivoStageApi の動作検証
  const { stageApi } = loadStageBundle();
  assert.strictEqual(typeof stageApi.configure, 'function', 'configure(host) が公開されていること');

  const calls = [];
  let snap = {
    appearance: 'light',
    viewMode: 'split',
    isVisualMode: false,
    visualLayout: 'slide',
    infographicStyle: 'shapes'
  };
  let docEmpty = true;
  const mockHost = {
    getSnapshot: () => ({ ...snap }),
    setVisualMode: isVisual => { calls.push(['setVisualMode', isVisual]); snap.isVisualMode = isVisual; },
    setViewMode: mode => { calls.push(['setViewMode', mode]); snap.viewMode = mode; },
    setAppearance: app => { calls.push(['setAppearance', app]); snap.appearance = app; },
    restoreVisualLayout: layout => { calls.push(['restoreVisualLayout', layout]); snap.visualLayout = layout; },
    enterShowView: () => {
      calls.push(['enterShowView']);
      snap.isVisualMode = true;
      snap.viewMode = 'canvas';
      snap.appearance = 'dark';
    },
    restoreShowView: target => {
      calls.push(['restoreShowView', target]);
      snap.visualLayout = target.visualLayout;
      snap.isVisualMode = target.isVisualMode;
      snap.viewMode = target.viewMode;
      snap.appearance = target.appearance;
    },
    getPalette: () => ['#112233', '#445566', '#778899', '#AABBCC'],
    isDocumentEmpty: () => docEmpty,
    updateSlabSplit: () => calls.push(['updateSlabSplit']),
    updateAllSlabSplits: () => calls.push(['updateAllSlabSplits']),
    clearSpotlight: () => calls.push(['clearSpotlight']),
    flushPageFit: () => calls.push(['flushPageFit']),
    isModalOpen: () => false,
    setModalOpen: (id, open) => calls.push(['setModalOpen', id, open]),
    toast: msg => calls.push(['toast', msg]),
    lang: () => 'en'
  };

  stageApi.configure(mockHost);
  assert.strictEqual(stageApi.isLightsEnabled(), true);
  assert.strictEqual(stageApi.toggleLights(false), false);
  assert.strictEqual(stageApi.toggleLights(true), true);

  // 空文書のときはモード遷移を起こさず英語メッセージを host.toast へ通知する
  stageApi.enterShow();
  assert.deepStrictEqual(calls, [['toast', 'No chapters to present']], '空文書時はモードを変えず StageHost.toast のみ呼ぶこと');
  assert.strictEqual(stageApi.showState().active, false);

  // 非空文書時は個別の setVisualMode/setAppearance ではなく enterShowView 一括契約を呼ぶこと（DOM 未構築環境ではシーン 0 件で restoreShowView へ戻る）
  calls.length = 0;
  docEmpty = false;
  global.document = {
    documentElement: {
      lang: 'en',
      classList: { add: () => {}, remove: () => {}, contains: () => false }
    },
    getElementById: () => null
  };
  try {
    stageApi.enterShow();
    assert.strictEqual(calls[0][0], 'enterShowView', '発表開始時は enterShowView を最初に 1 回呼ぶこと');
    assert.ok(calls.some(c => c[0] === 'restoreShowView'), 'シーン不在時は restoreShowView で一括復元すること');
    assert.ok(!calls.some(c => c[0] === 'setVisualMode' || c[0] === 'setAppearance'), '個別遷移を重複呼び出ししないこと');
  } finally {
    delete global.document;
  }

  // 6. stage-lights-math.ts: グラフ探索・閉路・シーケンス・コメット区間・点灯判定・回帰 (#686)
  const lightsMath = loadTsModule('src/ts/stage/stage-lights-math.ts');

  const rects = [
    { x: 0, y: 0, w: 100, h: 50 },
    { x: 200, y: 0, w: 100, h: 50 }
  ];
  assert.strictEqual(lightsMath.nearestNode(rects, 50, 25), 0, '矩形内部は距離 0 で一致すること');
  assert.strictEqual(lightsMath.nearestNode(rects, 195, 25), 1, 'nodeReach 以内の最近傍ノードを返すこと');
  assert.strictEqual(lightsMath.nearestNode(rects, 500, 500), -1, 'nodeReach 外は -1 を返すこと');

  // DAG 最短到達時間 + 閉路シード + 未接続エッジ (from < 0, to < 0)
  const makeEdge = (from, to, length) => ({
    from, to, length, count: 10, points: new Float32Array(22),
    start: 0, depth: 0, speed: 230, tail: 100, color: '#fff'
  });
  const dagEdges = [
    makeEdge(0, 1, 230),   // 0->1: 1.0s
    makeEdge(0, 2, 115),   // 0->2: 0.5s
    makeEdge(2, 1, 46),    // 2->1: 0.5 + 0.2 = 0.7s (< 1.0s で最短更新)
    makeEdge(1, 3, 230),   // 1->3: 0.7 + 1.0 = 1.7s
    makeEdge(-1, -1, 100)  // 孤立エッジ: start=0, depth=0
  ];
  const arr = lightsMath.scheduleGraph(dagEdges, 230);
  assert.strictEqual(arr.get(0), 0);
  assert.ok(Math.abs(arr.get(1) - 0.7) < 1e-6, '最短到達経路で arrival が更新されること');
  assert.ok(Math.abs(arr.get(3) - 1.7) < 1e-6);

  // 純粋閉路（根なし）でも先頭エッジをシードにして無限ループせずスケジュール完了する
  const cycleEdges = [makeEdge(10, 11, 230), makeEdge(11, 10, 230)];
  const cycleArr = lightsMath.scheduleGraph(cycleEdges, 0); // speed<=0 フォールバックも検証
  assert.strictEqual(cycleArr.get(10), 0);
  assert.strictEqual(cycleArr.get(11), 1);

  // scheduleSequence: 順次加算 + sequenceGap
  const seqEdges = [makeEdge(0, 1, 230), makeEdge(1, 2, 115)];
  lightsMath.scheduleSequence(seqEdges, 230, 0.1);
  assert.strictEqual(seqEdges[0].start, 0);
  assert.strictEqual(seqEdges[0].depth, 0);
  assert.ok(Math.abs(seqEdges[1].start - 1.1) < 1e-6);
  assert.strictEqual(seqEdges[1].depth, 1);

  // cometSpan: 開始前・走行中・終点通過後の尾減衰・終了後・回帰 (#686 非正パラメータ)
  const eRun = makeEdge(0, 1, 200);
  eRun.start = 1;
  eRun.speed = 100;
  eRun.tail = 50;
  eRun.count = 10;
  assert.strictEqual(lightsMath.cometSpan(eRun, 1.0), null, '開始前は null');
  const midSpan = lightsMath.cometSpan(eRun, 2.0); // travelled=100
  assert.ok(midSpan && midSpan.strength === 1 && midSpan.first === 3 && midSpan.last === 5);
  const tailSpan = lightsMath.cometSpan(eRun, 3.25); // travelled=225 > 200, strength=0.5
  assert.ok(tailSpan && Math.abs(tailSpan.strength - 0.5) < 1e-6);
  assert.strictEqual(lightsMath.cometSpan(eRun, 3.5), null, '尾が抜けきったら null');
  for (const bad of [{ length: 0 }, { count: 0 }, { tail: 0 }, { speed: 0 }, { length: -10 }]) {
    assert.strictEqual(lightsMath.cometSpan({ ...eRun, ...bad }, 2.0), null, '非正寸法で 0 除算・NaN を起こさず null を返すこと (#686)');
  }

  // isLit: エッジ点灯 / パルス点灯 / 余韻消灯
  const plan = {
    edges: [eRun],
    pulses: [{ time: 5.0, rect: rects[0], color: '#fff', ignition: false }],
    cycle: 6.0
  };
  assert.strictEqual(lightsMath.isLit(plan, 2.0), true);
  assert.strictEqual(lightsMath.isLit(plan, 4.0), false);
  assert.strictEqual(lightsMath.isLit(plan, 5.2, 0.8), true);
  assert.strictEqual(lightsMath.isLit(plan, 5.9, 0.8), false);

  // 7. stage-show-math.ts: 進行状態遷移・クランプ回帰 (#687)・スワイプ・滞在時間・倍率
  const showMath = loadTsModule('src/ts/stage/stage-show-math.ts');

  // clampSceneTarget: 空シーン・負数・範囲外・'end'・NaN 回帰 (#687)
  assert.strictEqual(showMath.clampSceneTarget(0, 0, 0, () => 0), null, '空シーンでは null を返すこと');
  assert.deepStrictEqual(showMath.clampSceneTarget(-5, -2, 3, () => 4), { index: 0, build: 0 });
  assert.deepStrictEqual(showMath.clampSceneTarget(99, 99, 3, () => 4), { index: 2, build: 4 });
  assert.deepStrictEqual(showMath.clampSceneTarget(1, 'end', 3, i => i + 2), { index: 1, build: 3 });
  assert.deepStrictEqual(showMath.clampSceneTarget(NaN, NaN, 2, () => 1), { index: 0, build: 0 });

  // computeNextAction: build -> scroll -> scene -> loop -> noop
  assert.deepStrictEqual(
    showMath.computeNextAction({ build: 0, buildCount: 2, canScrollForward: false, index: 0, sceneCount: 3, loop: false }),
    { type: 'build', build: 1 }
  );
  assert.deepStrictEqual(
    showMath.computeNextAction({ build: 2, buildCount: 2, canScrollForward: true, index: 0, sceneCount: 3, loop: false }),
    { type: 'scroll', direction: 1 }
  );
  assert.deepStrictEqual(
    showMath.computeNextAction({ build: 2, buildCount: 2, canScrollForward: false, index: 0, sceneCount: 3, loop: false }),
    { type: 'scene', index: 1, build: 0, autoLooped: false }
  );
  assert.deepStrictEqual(
    showMath.computeNextAction({ build: 0, buildCount: 0, canScrollForward: false, index: 2, sceneCount: 3, loop: true }),
    { type: 'scene', index: 0, build: 0, autoLooped: true }
  );
  assert.deepStrictEqual(
    showMath.computeNextAction({ build: 0, buildCount: 0, canScrollForward: false, index: 2, sceneCount: 3, loop: false }),
    { type: 'noop' }
  );

  // computePrevAction: build -> scroll -> prev scene('end') -> noop
  assert.deepStrictEqual(showMath.computePrevAction({ build: 2, canScrollBackward: false, index: 1 }), { type: 'build', build: 1 });
  assert.deepStrictEqual(showMath.computePrevAction({ build: 0, canScrollBackward: true, index: 1 }), { type: 'scroll', direction: -1 });
  assert.deepStrictEqual(showMath.computePrevAction({ build: 0, canScrollBackward: false, index: 1 }), { type: 'scene', index: 0, build: 'end', autoLooped: false });
  assert.deepStrictEqual(showMath.computePrevAction({ build: 0, canScrollBackward: false, index: 0 }), { type: 'noop' });

  // computeSceneDwellMs
  assert.strictEqual(showMath.computeSceneDwellMs({ hasScene: false, build: 0, buildCount: 0, lightCycleSeconds: [] }), 7000);
  assert.strictEqual(showMath.computeSceneDwellMs({ hasScene: true, build: 0, buildCount: 2, lightCycleSeconds: [10] }), 2400);
  assert.strictEqual(showMath.computeSceneDwellMs({ hasScene: true, build: 2, buildCount: 2, lightCycleSeconds: [0, 9] }), 9800);

  // classifySwipeDirection & computePageStageScale
  assert.strictEqual(showMath.classifySwipeDirection(-80, 10), 'next');
  assert.strictEqual(showMath.classifySwipeDirection(80, 10), 'prev');
  assert.strictEqual(showMath.classifySwipeDirection(-30, 0), null, 'minDx 未満は無視');
  assert.strictEqual(showMath.classifySwipeDirection(-80, 70), null, '縦成分が大きい斜め動きは無視');
  assert.strictEqual(showMath.computePageStageScale(0, 100, 1000, 800), null);
  assert.ok(Math.abs(showMath.computePageStageScale(880, 850, 1000, 1000) - 1) < 1e-6);

  console.log('stage-host.test.cjs: all assertions passed');
}

run();
