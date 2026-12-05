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
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const STAGE_DIR = path.join(ROOT, 'src', 'ts', 'stage');

function loadStageBundle() {
  const result = esbuild.buildSync({
    entryPoints: [path.join(STAGE_DIR, 'index.ts')],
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

  console.log('stage-host.test.cjs: all assertions passed');
}

run();
