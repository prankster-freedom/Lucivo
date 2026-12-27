/**
 * tests/plantuml-layout-and-math.test.cjs
 *
 * PlantUML レイアウト・ルーティング・手動レイアウト幾何（usecase-metrics / usecase-routing /
 * package-grid / package-routing / manual-layout-math / manual-layout-scene / manual-layout /
 * layout / package-layout）の L1+L2 単体・回帰テスト。
 * 実行: node tests/plantuml-layout-and-math.test.cjs
 */
'use strict';

const assert = require('assert');
const { loadTsModule } = require('./helpers/load-ts.cjs');

// --- 軽量フェイク SVG/HTML DOM スタブ（manual-layout-scene / manual-layout 検証用） ---

function createFakeElement(tag, attrs = {}) {
  const attrMap = new Map();
  const listeners = new Map();
  let _innerHTML = '';
  const el = {
    tagName: tag,
    parentNode: null,
    parentElement: null,
    children: [],
    textContent: '',
    isConnected: true,
    classList: {
      add(...names) {
        const cur = new Set((attrMap.get('class') || '').split(/\s+/).filter(Boolean));
        names.forEach(n => cur.add(n));
        attrMap.set('class', Array.from(cur).join(' '));
      },
      remove(...names) {
        const cur = new Set((attrMap.get('class') || '').split(/\s+/).filter(Boolean));
        names.forEach(n => cur.delete(n));
        attrMap.set('class', Array.from(cur).join(' '));
      },
      contains(name) {
        return (attrMap.get('class') || '').split(/\s+/).includes(name);
      },
      [Symbol.iterator]() {
        return (attrMap.get('class') || '').split(/\s+/).filter(Boolean)[Symbol.iterator]();
      }
    },
    get className() {
      return attrMap.get('class') || '';
    },
    set className(v) {
      attrMap.set('class', String(v || ''));
    },
    get innerHTML() {
      return _innerHTML;
    },
    set innerHTML(v) {
      _innerHTML = String(v || '');
      if (_innerHTML === '') {
        el.children.forEach(ch => {
          ch.parentNode = null;
          ch.parentElement = null;
        });
        el.children = [];
      }
    },
    get outerHTML() {
      return '<svg-clone/>';
    },
    getAttribute(k) {
      return attrMap.has(k) ? attrMap.get(k) : null;
    },
    setAttribute(k, v) {
      attrMap.set(k, String(v));
    },
    removeAttribute(k) {
      attrMap.delete(k);
    },
    appendChild(child) {
      child.parentNode = el;
      child.parentElement = el;
      el.children.push(child);
      return child;
    },
    insertBefore(child, ref) {
      child.parentNode = el;
      child.parentElement = el;
      const idx = el.children.indexOf(ref);
      if (idx >= 0) el.children.splice(idx, 0, child);
      else el.children.push(child);
      return child;
    },
    addEventListener(type, fn) {
      const arr = listeners.get(type) || [];
      arr.push(fn);
      listeners.set(type, arr);
    },
    matches(sel) {
      return matchesSimpleSelector(el, sel);
    },
    closest(sel) {
      let cur = el;
      while (cur) {
        if (matchesSimpleSelector(cur, sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    querySelectorAll(sel) {
      const results = [];
      if (sel.startsWith(':scope > ')) {
        const sub = sel.slice(':scope > '.length).trim();
        for (const ch of el.children) {
          if (matchesSimpleSelector(ch, sub)) results.push(ch);
        }
        return results;
      }
      const walk = node => {
        for (const ch of node.children) {
          if (matchesSimpleSelector(ch, sel)) results.push(ch);
          walk(ch);
        }
      };
      walk(el);
      return results;
    },
    querySelector(sel) {
      return el.querySelectorAll(sel)[0] || null;
    },
    cloneTree() {
      const copy = createFakeElement(el.tagName);
      for (const [k, v] of attrMap.entries()) copy.setAttribute(k, v);
      copy.textContent = el.textContent;
      for (const ch of el.children) copy.appendChild(ch.cloneTree());
      return copy;
    }
  };
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
  }
  return el;
}

function matchesSimpleSelector(el, rawSel) {
  const parts = rawSel.split(',').map(s => s.trim()).filter(Boolean);
  if (parts.length > 1) return parts.some(p => matchesSimpleSelector(el, p));
  let s = rawSel.trim();
  const attrChecks = [];
  s = s.replace(/\[([^\]=]+)(?:="((?:\\.|[^"\\])*)")?\]/g, (_, name, val) => {
    attrChecks.push([name.trim(), val === undefined ? null : val.replace(/\\(.)/g, '$1')]);
    return '';
  });
  const classParts = s.split('.');
  const tag = classParts[0].trim();
  const classes = classParts.slice(1).filter(Boolean);
  if (tag && el.tagName.toLowerCase() !== tag.toLowerCase()) return false;
  for (const cls of classes) {
    if (!el.classList.contains(cls)) return false;
  }
  for (const [name, expected] of attrChecks) {
    const actual = el.getAttribute(name);
    if (actual === null) return false;
    if (expected !== null && actual !== expected) return false;
  }
  return true;
}

function createFakeDocument() {
  return {
    documentElement: { lang: 'ja', classList: { contains: () => false } },
    createElementNS(_ns, tag) {
      return createFakeElement(tag);
    },
    createElement(tag) {
      return createFakeElement(tag);
    }
  };
}

// --- 対象モジュール読み込み ---

const metrics = loadTsModule('src/ts/diagram/plantuml/usecase-metrics.ts');
const ucRouting = loadTsModule('src/ts/diagram/plantuml/usecase-routing.ts');
const pkgGrid = loadTsModule('src/ts/diagram/plantuml/package-grid.ts');
const pkgRouting = loadTsModule('src/ts/diagram/plantuml/package-routing.ts');
const manualMath = loadTsModule('src/ts/diagram/plantuml/manual-layout-math.ts');
const ucLayout = loadTsModule('src/ts/diagram/plantuml/layout.ts');
const pkgLayout = loadTsModule('src/ts/diagram/plantuml/package-layout.ts');
const fakeDoc = createFakeDocument();
const manualScene = loadTsModule('src/ts/diagram/plantuml/manual-layout-scene.ts', {
  globals: { document: fakeDoc, CSS: undefined }
});
const manualCtrl = loadTsModule('src/ts/diagram/plantuml/manual-layout.ts', {
  globals: { document: fakeDoc, CSS: undefined, window: {} }
});

let testCount = 0;
function test(_name, fn) {
  fn();
  testCount++;
}

// ============================================================================
// 1. usecase-metrics.ts
// ============================================================================

test('isWideChar: CJK / Hangul / fullwidth boundaries and ASCII rejection', () => {
  assert.strictEqual(metrics.isWideChar(0x2e7f), false);
  assert.strictEqual(metrics.isWideChar(0x2e80), true);
  assert.strictEqual(metrics.isWideChar(0x9fff), true);
  assert.strictEqual(metrics.isWideChar(0xa000), false);
  assert.strictEqual(metrics.isWideChar(0x3042), true); // あ
  assert.strictEqual(metrics.isWideChar(0xf900), true);
  assert.strictEqual(metrics.isWideChar(0xff08), true); // （
  assert.strictEqual(metrics.isWideChar(0xac00), true); // Hangul
  assert.strictEqual(metrics.isWideChar(0x41), false);  // A
});

test('estimateTextWidth: wide, space, narrow, wide-ascii, regular-ascii, empty', () => {
  assert.strictEqual(metrics.estimateTextWidth('', 14), 0);
  const wNarrow = metrics.estimateTextWidth('iiii', 14);
  const wRegular = metrics.estimateTextWidth('aaaa', 14);
  const wWideAscii = metrics.estimateTextWidth('WWWW', 14);
  const wCjk = metrics.estimateTextWidth('ああああ', 14);
  assert.ok(wNarrow < wRegular && wRegular < wWideAscii && wWideAscii < wCjk);
  assert.strictEqual(metrics.estimateTextWidth(' ', 10), Math.ceil(3.4));
});

test('wrapText: empty, multiline paragraphs, short single line, long greedy English & CJK', () => {
  assert.deepStrictEqual(metrics.wrapText('', 100, 14), ['']);
  assert.deepStrictEqual(metrics.wrapText('  \n\n短文', 200, 14), ['', '', '短文']);
  const longEn = metrics.wrapText('alpha beta gamma delta epsilon zeta eta theta iota', 90, 14);
  assert.ok(longEn.length >= 3, 'long English text should wrap across 3+ lines');
  assert.ok(longEn.every(l => l.length > 0 && !l.endsWith(' ')));

  const longCjk = metrics.wrapText('非常に長い日本語のユースケース説明テキストを複数行へ確実に折り返すテスト', 100, 14);
  assert.ok(longCjk.length >= 3);
});

test('wrapText regression (Bug 1): opening parenthesis is never orphaned at end of line 1', () => {
  // 「注文処理（詳細確認）」: totalW ≈ 138 <= maxWidth(100)*1.85=185 -> 2行均等分割経路に入る
  const lines1 = metrics.wrapText('注文処理（詳細確認）', 100, 14);
  assert.strictEqual(lines1.length, 2);
  assert.ok(!lines1[0].endsWith('（'), `line1 must not end with opening paren: ${JSON.stringify(lines1)}`);
  assert.strictEqual(lines1[0], '注文処理');
  assert.strictEqual(lines1[1], '（詳細確認）');

  // 半角開き括弧も同様に行末に孤立させない
  const lines2 = metrics.wrapText('OrderTask(DetailView)', 110, 14);
  assert.strictEqual(lines2.length, 2);
  assert.ok(!lines2[0].endsWith('('), `line1 must not end with '(': ${JSON.stringify(lines2)}`);
  assert.strictEqual(lines2[0], 'OrderTask');
  assert.strictEqual(lines2[1], '(DetailView)');

  // 左側が短く（k=2 で leftLen=3）、開き括弧が直後に来るケースでも孤立させない
  const lines3 = metrics.wrapText('AB（詳細確認処理テスト）', 105, 14);
  assert.ok(!lines3[0].endsWith('（'), `line1 must not end with '（': ${JSON.stringify(lines3)}`);
});

test('measureUseCaseElement & formatRelationLabel: actor/usecase with/without stereotype', () => {
  const actorPlain = metrics.measureUseCaseElement({ id: 'A', kind: 'actor', label: '顧客', containerId: null, order: 0 });
  const actorStereo = metrics.measureUseCaseElement({ id: 'A2', kind: 'actor', label: '顧客', stereotype: 'external', containerId: null, order: 1 });
  assert.ok(actorPlain.width >= 76);
  assert.strictEqual(actorStereo.height - actorPlain.height, 16);

  const ucPlain = metrics.measureUseCaseElement({ id: 'U1', kind: 'usecase', label: '注文', containerId: null, order: 2 });
  const ucStereo = metrics.measureUseCaseElement({ id: 'U2', kind: 'usecase', label: '注文', stereotype: 'core-domain-service', containerId: null, order: 3 });
  assert.ok(ucPlain.width >= 148 && ucPlain.height >= 44);
  assert.ok(ucStereo.height > ucPlain.height);

  assert.deepStrictEqual(metrics.formatRelationLabel(undefined), []);
  assert.deepStrictEqual(metrics.formatRelationLabel(''), []);
  assert.deepStrictEqual(metrics.formatRelationLabel('<<include>>'), ['«include»']);
});

test('assignUseCaseLayers: empty, DAG, reverse arrow, undirected, self-loop, cycle fallback', () => {
  assert.deepStrictEqual(metrics.assignUseCaseLayers([], []), []);
  const mkRel = (from, to, startHead = 'none', endHead = 'arrow') => ({
    from, to, lineStyle: 'solid', startHead, endHead
  });
  const layers = metrics.assignUseCaseLayers(
    ['U1', 'U2', 'U3', 'U4'],
    [
      mkRel('U1', 'U2'),
      mkRel('U3', 'U2', 'arrow', 'none'), // 逆向き有向: U2 -> U3
      mkRel('U1', 'U4', 'none', 'none'),  // 無向: 層を進めない
      mkRel('U1', 'U1'),                  // 自己ループ無視
      mkRel('U1', 'OUTSIDE')              // 範囲外無視
    ]
  );
  assert.deepStrictEqual(layers, [['U1', 'U4'], ['U2'], ['U3']]);

  // 循環を含む場合は残余ノードを層 0 へフォールバック
  const cyclic = metrics.assignUseCaseLayers(['A', 'B'], [mkRel('A', 'B'), mkRel('B', 'A')]);
  assert.deepStrictEqual(cyclic, [['A', 'B']]);
});

test('classifyActors: primary vs secondary (incoming arrow, directionHint, actor-to-actor ignored)', () => {
  const actors = [
    { id: 'User', kind: 'actor', label: 'User', containerId: null, order: 0 },
    { id: 'PayGW', kind: 'actor', label: 'PayGW', containerId: null, order: 1 },
    { id: 'RightHint', kind: 'actor', label: 'RightHint', containerId: null, order: 2 },
    { id: 'Admin', kind: 'actor', label: 'Admin', containerId: null, order: 3 }
  ];
  const rels = [
    { from: 'User', to: 'UC1', lineStyle: 'solid', startHead: 'none', endHead: 'none' },
    { from: 'UC1', to: 'PayGW', lineStyle: 'solid', startHead: 'none', endHead: 'arrow' },
    { from: 'RightHint', to: 'UC1', lineStyle: 'solid', startHead: 'none', endHead: 'none', directionHint: 'left' },
    { from: 'Admin', to: 'User', lineStyle: 'solid', startHead: 'none', endHead: 'triangle' }
  ];
  const { primary, secondary } = metrics.classifyActors(actors, rels);
  assert.deepStrictEqual(primary.map(a => a.id), ['User', 'Admin']);
  assert.deepStrictEqual(secondary.map(a => a.id), ['PayGW', 'RightHint']);
});

// ============================================================================
// 2. usecase-routing.ts
// ============================================================================

test('clipPointToElement & clipPointToBox: center degeneracy, ellipse, actor rect, box edges', () => {
  const uc = { element: { id: 'U', kind: 'usecase', label: 'U', containerId: null, order: 0 }, x: 0, y: 0, width: 100, height: 50, cx: 50, cy: 25, lines: ['U'] };
  assert.deepStrictEqual(ucRouting.clipPointToElement(uc, 50, 25), { x: 50, y: 25 });
  const rightPt = ucRouting.clipPointToElement(uc, 200, 25);
  assert.ok(Math.abs(rightPt.x - 102) < 1e-6 && Math.abs(rightPt.y - 25) < 1e-6);

  const actor = { element: { id: 'A', kind: 'actor', label: 'A', containerId: null, order: 0 }, x: 10, y: 20, width: 80, height: 60, cx: 50, cy: 50, lines: ['A'] };
  const topPt = ucRouting.clipPointToElement(actor, 50, -100);
  assert.ok(Math.abs(topPt.x - 50) < 1e-6 && Math.abs(topPt.y - (20 - 4)) < 1e-6);

  const box = { x: 10, y: 20, width: 100, height: 60 };
  assert.deepStrictEqual(ucRouting.clipPointToBox(box, 60, 50), { x: 60, y: 50 });
  assert.deepStrictEqual(ucRouting.clipPointToBox(box, 200, 50), { x: 110, y: 50 });
});

test('computeUseCaseBounds & placeUseCaseNotes: empty fallback, 4 directions, overlap shift, floating', () => {
  assert.deepStrictEqual(ucRouting.computeUseCaseBounds([], [], []), { x: 0, y: 0, width: 200, height: 120 });

  const uc = { element: { id: 'U1', kind: 'usecase', label: 'U1', containerId: null, order: 0 }, x: 100, y: 100, width: 160, height: 50, cx: 180, cy: 125, lines: ['U1'] };
  const cont = { container: { id: 'C1', kind: 'rectangle', label: 'Sys', parentId: null, order: 0 }, depth: 0, x: 80, y: 60, width: 220, height: 120 };
  const elMap = new Map([['U1', uc]]);
  const contMap = new Map([['C1', cont]]);

  const notes = [
    { text: '右ノート1', position: 'right', targetId: 'U1' },
    { text: '右ノート2', position: 'right', targetId: 'U1' },
    { text: '左ノート', position: 'left', targetId: 'U1' },
    { text: '上ノート', position: 'top', targetId: 'C1' },
    { text: '下ノート', position: 'bottom', targetId: 'C1' },
    { text: '浮遊ノート', position: 'floating' }
  ];
  const placed = ucRouting.placeUseCaseNotes(notes, [uc], [cont], elMap, contMap);
  assert.strictEqual(placed.length, 6);
  // 同じ右側に配置された2つ目のノートは1つ目の下へずれて重ならないこと
  assert.ok(placed[1].y >= placed[0].y + placed[0].height + 12);
  assert.ok(placed[2].x + placed[2].width < uc.x);
  assert.ok(placed[3].y + placed[3].height < cont.y);
  assert.ok(placed[4].y > cont.y + cont.height);
  assert.strictEqual(placed[5].anchorX, undefined);
});

test('routeUseCaseRelations regression (Bug 2a): bidirectional edges separate to opposite sides', () => {
  const u1 = { element: { id: 'U1', kind: 'usecase', label: 'U1', containerId: null, order: 0 }, x: 0, y: 100, width: 150, height: 50, cx: 75, cy: 125, lines: ['U1'] };
  const u2 = { element: { id: 'U2', kind: 'usecase', label: 'U2', containerId: null, order: 1 }, x: 300, y: 100, width: 150, height: 50, cx: 375, cy: 125, lines: ['U2'] };
  const elMap = new Map([['U1', u1], ['U2', u2]]);
  const rels = [
    { from: 'U1', to: 'U2', lineStyle: 'solid', startHead: 'none', endHead: 'arrow', label: 'req' },
    { from: 'U2', to: 'U1', lineStyle: 'dashed', startHead: 'none', endHead: 'arrow', label: 'res' }
  ];
  const routed = ucRouting.routeUseCaseRelations(rels, 'LR', elMap, new Map());
  assert.strictEqual(routed.length, 2);
  assert.strictEqual(routed[0].curved, true);
  assert.strictEqual(routed[1].curved, true);
  // 制御点が一致せず、中点 y=125 の反対側に分離されていること
  assert.notStrictEqual(routed[0].cy, routed[1].cy);
  assert.ok((routed[0].cy - 125) * (routed[1].cy - 125) < 0, `control points must lie on opposite sides: ${routed[0].cy}, ${routed[1].cy}`);
  assert.ok(Math.abs(routed[0].cy - routed[1].cy) >= 30);
});

test('routeUseCaseRelations: LR actor-usecase cubic S-curve, same-column bend, missing endpoint skipped', () => {
  const actor = { element: { id: 'A', kind: 'actor', label: 'A', containerId: null, order: 0 }, x: 0, y: 0, width: 80, height: 80, cx: 40, cy: 40, lines: ['A'] };
  const u1 = { element: { id: 'U1', kind: 'usecase', label: 'U1', containerId: null, order: 1 }, x: 200, y: 100, width: 150, height: 50, cx: 275, cy: 125, lines: ['U1'] };
  const u2 = { element: { id: 'U2', kind: 'usecase', label: 'U2', containerId: null, order: 2 }, x: 200, y: 260, width: 150, height: 50, cx: 275, cy: 285, lines: ['U2'] };
  const elMap = new Map([['A', actor], ['U1', u1], ['U2', u2]]);
  const routed = ucRouting.routeUseCaseRelations([
    { from: 'A', to: 'U1', lineStyle: 'solid', startHead: 'none', endHead: 'none' },
    { from: 'U1', to: 'U2', lineStyle: 'dashed', startHead: 'none', endHead: 'arrow' },
    { from: 'MISSING', to: 'U1', lineStyle: 'solid', startHead: 'none', endHead: 'none' }
  ], 'LR', elMap, new Map());
  assert.strictEqual(routed.length, 2);
  assert.ok(routed[0].c1x !== undefined && routed[0].c2x !== undefined && routed[0].curved);
  assert.strictEqual(routed[1].curved, true);
  assert.ok(Math.abs(routed[1].cx - 275) > 30);
});

// ============================================================================
// 3. package-grid.ts
// ============================================================================

test('package-grid: measurements, topological ranks with cycle, ancestor projection with loop guard', () => {
  assert.ok(pkgGrid.measurePackageTextWidth('日本語', 13) > pkgGrid.measurePackageTextWidth('ABC', 13));
  assert.deepStrictEqual(pkgGrid.measureRelationLabelDims(undefined), { labelWidth: 0, labelHeight: 0 });
  const lbl = pkgGrid.measureRelationLabelDims('calls\nasync');
  assert.ok(lbl.labelWidth > 0 && lbl.labelHeight > 30);

  const tabW = pkgGrid.computeTabWidth({ id: 'p', kind: 'package', label: 'a', stereotype: 'service', parentId: null, order: 0 });
  assert.ok(tabW >= 96);

  const boxGeneric = pkgGrid.measureElementBox({ id: 'e1', kind: 'generic', label: 'A', containerId: null, order: 0 });
  const boxTyped = pkgGrid.measureElementBox({ id: 'e2', kind: 'component', label: 'A', containerId: null, order: 1 });
  assert.ok(boxTyped.height >= boxGeneric.height);

  // サイクルを含むトポロジカルランク付けが無限ループせず全ノードへランク付与すること
  const ranks = pkgGrid.assignTopologicalRanks(
    ['A', 'B', 'C', 'D'],
    [
      { from: 'A', to: 'B' },
      { from: 'B', to: 'C' },
      { from: 'C', to: 'A' }, // 3-cycle
      { from: 'B', to: 'D' },
      { from: 'A', to: 'A' }, // self-loop
      { from: 'A', to: 'B' }  // duplicate
    ]
  );
  assert.strictEqual(ranks.size, 4);
  assert.ok(ranks.get('D') > ranks.get('B'));

  // projectToDirectChild の多段射影と循環保護
  const parentOf = new Map([['e1', 'sub'], ['sub', 'root'], ['root', null]]);
  assert.strictEqual(pkgGrid.projectToDirectChild('e1', 'root', parentOf), 'sub');
  assert.strictEqual(pkgGrid.projectToDirectChild('e1', null, parentOf), 'root');
  assert.strictEqual(pkgGrid.projectToDirectChild('e1', 'other', parentOf), null);

  const cyclicParent = new Map([['x', 'y'], ['y', 'x']]);
  assert.strictEqual(pkgGrid.projectToDirectChild('x', null, cyclicParent), null);
});

test('package-grid: optimizeLayerOrders, splitBalancedChunks, layoutSiblingItems TB & LR', () => {
  // 2 層交差解消: rank0=[A,B], rank1=[C,D] で A->D, B->C のとき rank1 が [D,C] に並び替わる
  const byRank = new Map([
    [0, [{ id: 'A', order: 0 }, { id: 'B', order: 1 }]],
    [1, [{ id: 'C', order: 0 }, { id: 'D', order: 1 }]]
  ]);
  pkgGrid.optimizeLayerOrders([0, 1], byRank, [{ from: 'A', to: 'D' }, { from: 'B', to: 'C' }]);
  assert.deepStrictEqual(byRank.get(1).map(x => x.id), ['D', 'C']);

  // splitBalancedChunks: 5件は 3+2 に均等分割、幅超過時も複数チャンク分割
  const five = Array.from({ length: 5 }, (_, i) => ({ id: `n${i}`, width: 120, height: 50 }));
  assert.deepStrictEqual(pkgGrid.splitBalancedChunks(five, 'TB').map(c => c.length), [3, 2]);
  const wideThree = Array.from({ length: 3 }, (_, i) => ({ id: `w${i}`, width: 400, height: 50 }));
  assert.ok(pkgGrid.splitBalancedChunks(wideThree, 'TB').length >= 2);
  const tallThree = Array.from({ length: 3 }, (_, i) => ({ id: `t${i}`, width: 120, height: 300 }));
  assert.ok(pkgGrid.splitBalancedChunks(tallThree, 'LR').length >= 2);

  // layoutSiblingItems: empty / TB / LR + ラベル付きエッジによるギャップ拡大
  assert.deepStrictEqual(pkgGrid.layoutSiblingItems([], [], 'TB'), { width: 0, height: 0, placements: [] });
  const items = [
    { kind: 'element', id: 'A', width: 128, height: 48, order: 0 },
    { kind: 'element', id: 'B', width: 128, height: 48, order: 1 }
  ];
  const tbNoLabel = pkgGrid.layoutSiblingItems(items, [{ from: 'A', to: 'B' }], 'TB');
  const tbLabeled = pkgGrid.layoutSiblingItems(items, [{ from: 'A', to: 'B', labelWidth: 160, labelHeight: 40 }], 'TB');
  assert.ok(tbLabeled.height > tbNoLabel.height);

  const lrNoLabel = pkgGrid.layoutSiblingItems(items, [{ from: 'A', to: 'B' }], 'LR');
  const lrLabeled = pkgGrid.layoutSiblingItems(items, [{ from: 'A', to: 'B', labelWidth: 160, labelHeight: 40 }], 'LR');
  assert.ok(lrLabeled.width > lrNoLabel.width);
});

// ============================================================================
// 4. package-routing.ts
// ============================================================================

test('package-routing: clipRectPoint, boxesOverlap, tabbed clip, segHitsBox, quadPoint', () => {
  const r = { x: 10, y: 20, width: 100, height: 60 };
  assert.deepStrictEqual(pkgRouting.clipRectPoint(r, 60, 50), { x: 60, y: 20 });
  assert.deepStrictEqual(pkgRouting.clipRectPoint(r, 300, 50), { x: 110, y: 50 });

  assert.strictEqual(pkgRouting.boxesOverlap({ x: 0, y: 0, width: 20, height: 20 }, { x: 24, y: 0, width: 20, height: 20 }, 6), true);
  assert.strictEqual(pkgRouting.boxesOverlap({ x: 0, y: 0, width: 20, height: 20 }, { x: 30, y: 0, width: 20, height: 20 }, 6), false);

  assert.strictEqual(pkgRouting.isTabbedPackageKind('package'), true);
  assert.strictEqual(pkgRouting.isTabbedPackageKind('folder'), true);
  assert.strictEqual(pkgRouting.isTabbedPackageKind('namespace'), true);
  assert.strictEqual(pkgRouting.isTabbedPackageKind('frame'), false);

  // タブ付きパッケージの上辺タブ領域へクリップした場合はタブ上端へ再クリップされること
  const pc = {
    container: { id: 'P1', kind: 'package', label: 'Pkg', parentId: null, order: 0 },
    x: 100, y: 100, width: 200, height: 140, depth: 0, tabWidth: 120, tabHeight: 28, isEmpty: false
  };
  const pcMap = new Map([['P1', pc]]);
  const boxMap = new Map([['P1', { x: 100, y: 100, width: 200, height: 140 }]]);
  const ptOnTab = pkgRouting.clipPackageEntityPoint('P1', 140, 0, pcMap, boxMap);
  assert.strictEqual(ptOnTab.y, 100);
  const ptRightOfTab = pkgRouting.clipPackageEntityPoint('P1', 270, 0, pcMap, boxMap);
  assert.strictEqual(ptRightOfTab.y, 128);

  // segHitsBox & quadPoint
  assert.strictEqual(pkgRouting.segHitsBox(0, 50, 100, 50, { x: 40, y: 20, width: 20, height: 60 }, 2), true);
  assert.strictEqual(pkgRouting.segHitsBox(0, 50, 100, 50, { x: 40, y: 20, width: 3, height: 60 }, 2), false); // shrunk box degenerate
  assert.strictEqual(pkgRouting.segHitsBox(0, 5, 100, 5, { x: 40, y: 20, width: 20, height: 60 }, 2), false);
  assert.deepStrictEqual(pkgRouting.quadPoint({ x: 0, y: 0 }, { x: 50, y: 100 }, { x: 100, y: 0 }, 0.5), { x: 50, y: 50 });
});

test('package-routing regression (Bug 2b): bidirectional package edges separate cleanly', () => {
  const eA = { element: { id: 'A', kind: 'component', label: 'A', containerId: null, order: 0 }, x: 40, y: 100, width: 120, height: 50, lines: ['A'], cx: 100, cy: 125 };
  const eB = { element: { id: 'B', kind: 'component', label: 'B', containerId: null, order: 1 }, x: 340, y: 100, width: 120, height: 50, lines: ['B'], cx: 400, cy: 125 };
  const boxMap = new Map([
    ['A', { x: 40, y: 100, width: 120, height: 50 }],
    ['B', { x: 340, y: 100, width: 120, height: 50 }]
  ]);
  const parentOf = new Map([['A', null], ['B', null]]);
  const rels = [
    { from: 'A', to: 'B', lineStyle: 'solid', startHead: 'none', endHead: 'arrow', label: 'forward' },
    { from: 'B', to: 'A', lineStyle: 'dashed', startHead: 'none', endHead: 'arrow', label: 'backward' }
  ];
  const routed = pkgRouting.routePackageRelations(rels, [], [eA, eB], boxMap, parentOf, { minX: 40, minY: 100, maxX: 460, maxY: 150 });
  assert.strictEqual(routed.length, 2);
  assert.strictEqual(routed[0].curved, true);
  assert.strictEqual(routed[1].curved, true);
  assert.notStrictEqual(routed[0].cy, routed[1].cy);
  assert.ok((routed[0].cy - 125) * (routed[1].cy - 125) < 0, `expected opposite sides, got ${routed[0].cy} & ${routed[1].cy}`);
});

test('package-routing: obstacle detour, note placement fallbacks, and label collision resolution', () => {
  const eA = { element: { id: 'A', kind: 'generic', label: 'A', containerId: null, order: 0 }, x: 40, y: 100, width: 100, height: 50, lines: ['A'], cx: 90, cy: 125 };
  const eBlock = { element: { id: 'M', kind: 'generic', label: 'M', containerId: null, order: 1 }, x: 200, y: 90, width: 100, height: 70, lines: ['M'], cx: 250, cy: 125 };
  const eC = { element: { id: 'C', kind: 'generic', label: 'C', containerId: null, order: 2 }, x: 360, y: 100, width: 100, height: 50, lines: ['C'], cx: 410, cy: 125 };
  const boxMap = new Map([
    ['A', { x: 40, y: 100, width: 100, height: 50 }],
    ['M', { x: 200, y: 90, width: 100, height: 70 }],
    ['C', { x: 360, y: 100, width: 100, height: 50 }]
  ]);
  const routed = pkgRouting.routePackageRelations(
    [{ from: 'A', to: 'C', lineStyle: 'solid', startHead: 'none', endHead: 'arrow', label: 'detour' }],
    [],
    [eA, eBlock, eC],
    boxMap,
    new Map([['A', null], ['M', null], ['C', null]]),
    { minX: 40, minY: 90, maxX: 460, maxY: 160 }
  );
  assert.strictEqual(routed.length, 1);
  assert.strictEqual(routed[0].curved, true);
  assert.strictEqual(
    pkgRouting.countCurveObstacleHits(
      { x: routed[0].x1, y: routed[0].y1 },
      { x: routed[0].cx, y: routed[0].cy },
      { x: routed[0].x2, y: routed[0].y2 },
      true,
      [{ x: 200, y: 90, width: 100, height: 70 }]
    ),
    0
  );

  // ラベル同士の重なり解消
  const overlapping = [
    { relation: { from: 'A', to: 'C' }, x1: 140, y1: 125, x2: 360, y2: 125, cx: 250, cy: 125, labelX: 250, labelY: 125, labelLines: ['L1'], labelWidth: 80, labelHeight: 24, curved: false },
    { relation: { from: 'A', to: 'C' }, x1: 140, y1: 125, x2: 360, y2: 125, cx: 250, cy: 125, labelX: 250, labelY: 125, labelLines: ['L2'], labelWidth: 80, labelHeight: 24, curved: false }
  ];
  pkgRouting.resolvePackageLabelCollisions(overlapping, [eBlock]);
  assert.strictEqual(
    pkgRouting.boxesOverlap(
      { x: overlapping[0].labelX - 40, y: overlapping[0].labelY - 12, width: 80, height: 24 },
      { x: overlapping[1].labelX - 40, y: overlapping[1].labelY - 12, width: 80, height: 24 },
      0
    ),
    false
  );

  // ノート配置（4方向と浮遊）
  const notes = pkgRouting.placePackageNotes(
    [
      { text: '右注記', position: 'right', targetId: 'A' },
      { text: '浮遊注記', position: 'floating' }
    ],
    boxMap,
    Array.from(boxMap.values()),
    { minX: 40, minY: 90, maxX: 460, maxY: 160 },
    90
  );
  assert.strictEqual(notes.length, 2);
  assert.ok(notes[0].anchorX !== undefined);
  assert.strictEqual(notes[1].anchorX, undefined);
});

// ============================================================================
// 5. manual-layout-math.ts, manual-layout-scene.ts, manual-layout.ts
// ============================================================================

test('manual-layout-math: viewBox parse, cluster geometry, bottom-up sort, descendant walk, payload', () => {
  assert.deepStrictEqual(manualMath.parseViewBoxString('10, 20 300 200'), { x: 10, y: 20, width: 300, height: 200 });
  assert.deepStrictEqual(manualMath.parseViewBoxString('bad'), { x: 0, y: 0, width: 600, height: 400 });
  assert.deepStrictEqual(manualMath.parseViewBoxString(null), { x: 0, y: 0, width: 600, height: 400 });

  assert.strictEqual(manualMath.computeClusterRectFromBody(0, 0, 0, 100, 'package', 28), null);
  assert.strictEqual(manualMath.computeClusterRectFromBody(0, 0, NaN, 100, 'package', 28), null);
  assert.deepStrictEqual(
    manualMath.computeClusterRectFromBody(10, 48, 200, 100, 'package', 28),
    { x: 10, y: 20, width: 200, height: 128 }
  );

  const gTab = manualMath.computeClusterDomGeometry({ x: 10, y: 20, width: 200, height: 128 }, 'package', 100, 28);
  assert.strictEqual(gTab.mode, 'tabbed');
  assert.ok(gTab.tabPath && gTab.tabPath.startsWith('M 10 48'));
  const gFrame = manualMath.computeClusterDomGeometry({ x: 10, y: 20, width: 200, height: 128 }, 'frame', 100, 28);
  assert.strictEqual(gFrame.mode, 'frame');
  const gPlain = manualMath.computeClusterDomGeometry({ x: 10, y: 20, width: 200, height: 128 }, 'cloud', 100, 28);
  assert.strictEqual(gPlain.mode, 'plain');
  assert.ok(gPlain.hit && gPlain.hit.height === 28);

  const clusters = new Map([
    ['root', { id: 'root', parentId: null, isEmpty: false, childNodeIds: ['n1'], childClusterIds: ['sub', 'emptyC'] }],
    ['sub', { id: 'sub', parentId: 'root', isEmpty: false, childNodeIds: ['n2'], childClusterIds: [] }],
    ['emptyC', { id: 'emptyC', parentId: 'root', isEmpty: true, childNodeIds: [], childClusterIds: [] }]
  ]);
  const desc = manualMath.collectClusterDescendantIds(clusters, 'root');
  assert.deepStrictEqual(desc.nodeIds, ['n1', 'n2']);
  assert.deepStrictEqual(desc.emptyClusterIds, ['emptyC']);
  assert.strictEqual(manualMath.sortClustersBottomUp(clusters)[2].id, 'root');

  assert.strictEqual(manualMath.computeParentClusterRect([], 100, 28), null);
  const parentRect = manualMath.computeParentClusterRect([{ x: 50, y: 80, width: 100, height: 40 }], 120, 28);
  assert.strictEqual(parentRect.x, 26);
  assert.strictEqual(parentRect.y, 28);

  assert.strictEqual(manualMath.buildManualLayoutPayload([], [], [], new Map()), null);
  const payload = manualMath.buildManualLayoutPayload(
    [{ id: 'N1', cx: 10.14, cy: 20.16, moved: true }, { id: 'N2', cx: 0, cy: 0, moved: false }],
    [{ id: 'Note1', cx: 30, cy: 40, moved: true }],
    [{ id: 'E1', isEmpty: true, rect: { x: 0, y: 0, width: 100, height: 60 }, moved: true }],
    new Map([['e1', [{ x: 5.55, y: 6.66 }]], ['empty', []]])
  );
  assert.strictEqual(payload.diagram, 'plantuml-package');
  assert.deepStrictEqual(payload.nodes, {
    N1: { x: 10.1, y: 20.2 },
    Note1: { x: 30, y: 40 },
    E1: { x: 50, y: 30 }
  });
  assert.deepStrictEqual(payload.edges, { e1: { waypoints: [{ x: 5.6, y: 6.7 }] } });

  assert.strictEqual(manualMath.resolveExportLayoutFileName('dir/custom.json', 'a.md'), 'custom.json');
  assert.strictEqual(manualMath.resolveExportLayoutFileName(undefined, 'doc.md'), 'doc.lucivo-layout.json');
  assert.deepStrictEqual(manualMath.translateWaypointAt([{ x: 1, y: 2 }, { x: 3, y: 4 }], 1, 10, -5), [{ x: 1, y: 2 }, { x: 13, y: -1 }]);
});

test('computeExpandedViewBox & expandViewBoxToFit regression (Bug 4): edge waypoints expand viewBox', () => {
  const initial = { x: 0, y: 0, width: 400, height: 300 };
  const expanded = manualMath.computeExpandedViewBox(
    initial,
    [{ x: 50, y: 50, width: 100, height: 40 }],
    [],
    [],
    28,
    [{ x: -60, y: 420 }, { x: 520, y: -40 }]
  );
  assert.strictEqual(expanded.x, -88);
  assert.strictEqual(expanded.y, -68);
  assert.strictEqual(expanded.x + expanded.width, 548);
  assert.strictEqual(expanded.y + expanded.height, 448);

  // expandViewBoxToFit も waypointsByEdge の経由点を viewBox に反映すること
  const svg = createFakeElement('svg', { viewBox: '0 0 400 300', width: '400', height: '300' });
  const scene = manualScene.buildPkgSceneGraph(svg);
  manualScene.expandViewBoxToFit(scene, new Map([['edge-0', [{ x: 600, y: 450 }]]]));
  const vb = manualMath.parseViewBoxString(svg.getAttribute('viewBox'));
  assert.ok(vb.x + vb.width >= 628 && vb.y + vb.height >= 478, `expected expanded viewBox, got ${svg.getAttribute('viewBox')}`);
});

test('buildPkgSceneGraph regression (Bug 7): works when global CSS is undefined and resolves note link', () => {
  const svg = createFakeElement('svg', { viewBox: '0 0 500 300' });
  const noteG = createFakeElement('g', {
    class: 'puml-note',
    'data-lucivo-note-id': 'note-"1"\\a',
    'data-width': '120',
    'data-height': '40',
    'data-note-target': 'N1',
    transform: 'translate(200, 100)'
  });
  const noteLink = createFakeElement('line', {
    class: 'puml-note-link',
    'data-note-link': 'note-"1"\\a'
  });
  svg.appendChild(noteG);
  svg.appendChild(noteLink);

  const scene = manualScene.buildPkgSceneGraph(svg);
  assert.strictEqual(scene.notes.size, 1);
  assert.strictEqual(scene.notes.get('note-"1"\\a').linkEl, noteLink);
});

test('PlantUmlPackageLayoutController.mountExpandModal regression (Bug 5): preserves initialD & initialLabelTransform for Reset', () => {
  const svg = createFakeElement('svg', { viewBox: '0 0 500 300', width: '500', height: '300' });
  const n1 = createFakeElement('g', {
    class: 'puml-pkg-node',
    'data-lucivo-node-id': 'N1',
    'data-width': '100',
    'data-height': '40',
    transform: 'translate(40, 40)'
  });
  const n2 = createFakeElement('g', {
    class: 'puml-pkg-node',
    'data-lucivo-node-id': 'N2',
    'data-width': '100',
    'data-height': '40',
    transform: 'translate(300, 40)'
  });
  const edgeG = createFakeElement('g', {
    class: 'puml-pkg-edge',
    'data-lucivo-edge-key': 'N1->N2#0',
    'data-lucivo-edge-src': 'N1',
    'data-lucivo-edge-dst': 'N2'
  });
  const origD = 'M 140 60 Q 220 20 300 60';
  const origLabelTr = 'translate(220, 40)';
  const edgePath = createFakeElement('path', { class: 'puml-pkg-edge-path', d: origD });
  const edgeLabel = createFakeElement('g', { class: 'puml-pkg-edge-label', transform: origLabelTr });
  edgeG.appendChild(edgePath);
  edgeG.appendChild(edgeLabel);
  svg.appendChild(n1);
  svg.appendChild(n2);
  svg.appendChild(edgeG);

  const frameEl = createFakeElement('div');
  const viewportEl = createFakeElement('div');
  frameEl.appendChild(viewportEl);
  viewportEl.appendChild(svg);

  // インラインコメントで初期編集済み状態を再現（primaryScene の DOM は編集後 d に書き換わる）
  const editedCode = "@startuml\npackage P {\n  [N1]\n  [N2]\n}\nN1 --> N2\n' lucivo-layout: {\"v\":1,\"diagram\":\"plantuml-package\",\"nodes\":{\"N1\":{\"x\":90,\"y\":180}}}\n@enduml";
  const ctrl = manualCtrl.mountPlantUmlPackageManualLayout({
    frameEl,
    viewportEl,
    svgEl: svg,
    code: editedCode,
    sessionKey: 'pkg-expand-reset-test'
  });
  // primary DOM のエッジ d は移動後の経路に変わっている
  assert.notStrictEqual(edgePath.getAttribute('d'), origD);

  // Expand モーダルを開く（編集済み SVG のクローンを挿入する挙動をシミュレート）
  const zoomBar = createFakeElement('div');
  const zoomCanvas = createFakeElement('div');
  Object.defineProperty(zoomCanvas, 'innerHTML', {
    get: () => '',
    set: () => {
      zoomCanvas.children = [];
      zoomCanvas.appendChild(svg.cloneTree());
    }
  });
  let zoomSvg = null;
  ctrl.mountExpandModal(zoomBar, zoomCanvas, s => { zoomSvg = s; });
  assert.ok(zoomSvg);

  // Expand モーダルで配置リセットを実行 -> エッジ d とラベル transform が元の初期値に戻ること
  ctrl.resetLayout();
  const zoomEdgePath = zoomSvg.querySelector('path.puml-pkg-edge-path');
  const zoomEdgeLabel = zoomSvg.querySelector('g.puml-pkg-edge-label');
  assert.strictEqual(zoomEdgePath.getAttribute('d'), origD);
  assert.strictEqual(zoomEdgeLabel.getAttribute('transform'), origLabelTr);
  manualCtrl.clearPlantUmlSessionEdits();
});

// ============================================================================
// 6. layout.ts & package-layout.ts
// ============================================================================

test('layoutPlantUmlUseCase regression (Bug 6): actor column height estimate matches gap=36', () => {
  // アクター 4 名・ユースケース 1 件で、アクター列の方が中央エリアより確実に高いケース
  const actors = ['A1', 'A2', 'A3', 'A4'].map((id, i) => ({
    id, kind: 'actor', label: id, containerId: null, order: i
  }));
  const uc = { id: 'U1', kind: 'usecase', label: '単一処理', containerId: null, order: 10 };
  const model = {
    direction: 'LR',
    containers: [],
    elements: [...actors, uc],
    relations: actors.map(a => ({ from: a.id, to: 'U1', lineStyle: 'solid', startHead: 'none', endHead: 'none' })),
    notes: []
  };
  const layout = ucLayout.layoutPlantUmlUseCase(model);
  const placedActors = layout.elements
    .filter(e => e.element.kind === 'actor')
    .sort((a, b) => a.y - b.y);
  assert.strictEqual(placedActors.length, 4);
  for (let i = 1; i < placedActors.length; i++) {
    const gap = placedActors[i].y - (placedActors[i - 1].y + placedActors[i - 1].height);
    assert.strictEqual(gap, 36);
  }
  // アクター列の垂直中央と中央ユースケースの垂直中央が一致する（見積り 32 だと 12px 分ズレる）
  const actorTop = placedActors[0].y;
  const actorBottom = placedActors[3].y + placedActors[3].height;
  const actorMidY = (actorTop + actorBottom) / 2;
  const placedUc = layout.elements.find(e => e.element.id === 'U1');
  assert.ok(Math.abs(placedUc.cy - actorMidY) <= 1, `expected UC center (${placedUc.cy}) aligned with actor column mid (${actorMidY})`);
});

test('layoutPlantUmlUseCase: TB mode with nested container, free use cases, actors, title, notes', () => {
  const model = {
    title: 'TB システム',
    direction: 'TB',
    containers: [
      { id: 'Outer', kind: 'rectangle', label: 'Outer', parentId: null, order: 0 },
      { id: 'Inner', kind: 'package', label: 'Inner', parentId: 'Outer', order: 1 }
    ],
    elements: [
      { id: 'Act1', kind: 'actor', label: 'Act1', containerId: null, order: 0 },
      { id: 'Act2', kind: 'actor', label: 'Act2', containerId: null, order: 1 },
      { id: 'U1', kind: 'usecase', label: 'U1', containerId: 'Outer', order: 2 },
      { id: 'U2', kind: 'usecase', label: 'U2', containerId: 'Inner', order: 3 },
      { id: 'UFree', kind: 'usecase', label: 'UFree', containerId: null, order: 4 }
    ],
    relations: [
      { from: 'Act1', to: 'U1', lineStyle: 'solid', startHead: 'none', endHead: 'arrow' },
      { from: 'U1', to: 'U2', lineStyle: 'dashed', startHead: 'none', endHead: 'arrow', label: '<<include>>' }
    ],
    notes: [{ text: '補足', position: 'right', targetId: 'U1' }]
  };
  const layout = ucLayout.layoutPlantUmlUseCase(model);
  assert.ok(layout.width >= 320 && layout.height >= 180);
  assert.ok(layout.titleY !== undefined && layout.titleLines.length === 1);
  assert.strictEqual(layout.containers.length, 2);
  assert.strictEqual(layout.elements.length, 5);
  assert.strictEqual(layout.relations.length, 2);
  assert.strictEqual(layout.notes.length, 1);
  // TB モードではアクターがコンテナより上に配置される
  const actY = layout.elements.find(e => e.element.id === 'Act1').y;
  const outerY = layout.containers.find(c => c.container.id === 'Outer').y;
  assert.ok(actY < outerY);
});

test('layoutPlantUmlPackage regression (Bug 3): left/top note shift updates diagramBounds before relation routing', () => {
  // 3段縦並び（TB）で左側にノートを付け、shiftAll が大きく右方向へシフトされる状況で A -> C（B を迂回）をルーティング
  const model = {
    title: 'シフト後ルーティング',
    direction: 'TB',
    containers: [
      { id: 'EmptyPkg', kind: 'package', label: 'Empty', parentId: null, order: 10 }
    ],
    elements: [
      { id: 'A', kind: 'component', label: 'TopService', containerId: null, order: 0 },
      { id: 'B', kind: 'component', label: 'MiddleBlockerService', containerId: null, order: 1 },
      { id: 'C', kind: 'component', label: 'BottomService', containerId: null, order: 2 }
    ],
    relations: [
      { from: 'A', to: 'B', lineStyle: 'solid', startHead: 'none', endHead: 'arrow' },
      { from: 'B', to: 'C', lineStyle: 'solid', startHead: 'none', endHead: 'arrow' },
      { from: 'A', to: 'C', lineStyle: 'dashed', startHead: 'none', endHead: 'arrow', label: 'skip-middle' }
    ],
    notes: [
      { text: '非常に横幅の広い左側ノートで全体を右へ大きくシフトさせる', position: 'left', targetId: 'A' }
    ]
  };
  const layout = pkgLayout.layoutPlantUmlPackage(model);
  const elA = layout.elements.find(e => e.element.id === 'A');
  const elB = layout.elements.find(e => e.element.id === 'B');
  const skipRel = layout.relations.find(r => r.relation.from === 'A' && r.relation.to === 'C');
  assert.ok(elA.x > 100, `expected right shift from left note, got A.x=${elA.x}`);
  assert.ok(skipRel && skipRel.curved);
  // 迂回曲線が障害物 B に衝突していないこと
  const hitsB = pkgRouting.countCurveObstacleHits(
    { x: skipRel.x1, y: skipRel.y1 },
    { x: skipRel.cx, y: skipRel.cy },
    { x: skipRel.x2, y: skipRel.y2 },
    true,
    [{ x: elB.x, y: elB.y, width: elB.width, height: elB.height }]
  );
  assert.strictEqual(hitsB, 0);
  // すべての要素・ノートが正のキャンバス範囲内にあること
  assert.ok(layout.notes.every(n => n.x >= 0 && n.y >= 0));
  assert.ok(layout.width > 0 && layout.height > 0);
});

// =========================================================================
// 7. manual-layout-scene.ts: シーングラフ・リセット・Expand 同期・ドラッグ解決回帰
// =========================================================================

function createMockSvgEl(tag, initialAttrs = {}) {
  const attrs = new Map(Object.entries(initialAttrs));
  const children = [];
  let innerHtml = '';
  const el = {
    tagName: tag,
    children,
    get innerHTML() { return innerHtml; },
    set innerHTML(v) { innerHtml = String(v); children.length = 0; },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    appendChild(child) { children.push(child); return child; },
    querySelector(sel) {
      if (sel.includes('g.lucivo-edge-hits')) return children.find(c => c.getAttribute('class') === 'lucivo-edge-hits') || null;
      if (sel.includes('g.lucivo-edge-handles')) return children.find(c => c.getAttribute('class') === 'lucivo-edge-handles') || null;
      if (sel.includes('puml-pkg-body')) return children.find(c => c.getAttribute('class') === 'puml-pkg-body') || null;
      if (sel.includes('puml-pkg-tab')) return children.find(c => c.getAttribute('class') === 'puml-pkg-tab') || null;
      if (sel.includes('puml-pkg-header-hit')) return children.find(c => c.getAttribute('class') === 'puml-pkg-header-hit') || null;
      if (sel.includes('puml-pkg-title')) return children.find(c => c.getAttribute('class') === 'puml-pkg-title') || null;
      return null;
    },
    closest(sel) {
      if (sel === '[data-lucivo-edge-handle]' && attrs.has('data-lucivo-edge-handle')) return el;
      if (sel === '[data-lucivo-edge-hit]' && attrs.has('data-lucivo-edge-hit')) return el;
      if (sel === 'g.puml-note[data-lucivo-note-id]' && attrs.has('data-lucivo-note-id')) return el;
      if (sel === 'g.puml-pkg-node[data-lucivo-node-id]' && attrs.has('data-lucivo-node-id')) return el;
      if (sel === '[data-lucivo-cluster-drag]' && attrs.has('data-lucivo-cluster-drag')) return el;
      return null;
    },
    _attrs: attrs
  };
  return el;
}

test('manual-layout-scene: parseViewBox / readClusterRectFromDom / applyClusterRectToDom / recompute / reset / copy / dragTarget', () => {
  const sceneMod = loadTsModule('src/ts/diagram/plantuml/manual-layout-scene.ts', {
    globals: {
      document: {
        createElementNS: (_ns, tag) => createMockSvgEl(tag)
      }
    }
  });

  // parseViewBox
  const svgEl = createMockSvgEl('svg', { viewBox: '0 0 600 400' });
  assert.deepStrictEqual(sceneMod.parseViewBox(svgEl), { x: 0, y: 0, width: 600, height: 400 });

  // readClusterRectFromDom / applyClusterRectToDom (folder / frame / rect)
  const clusterEl = createMockSvgEl('g');
  const bodyRect = createMockSvgEl('rect', { class: 'puml-pkg-body', x: '20', y: '44', width: '200', height: '120' });
  const tabRect = createMockSvgEl('rect', { class: 'puml-pkg-tab', x: '20', y: '20', width: '80', height: '24' });
  const titleEl = createMockSvgEl('text', { class: 'puml-pkg-title', x: '28', y: '36' });
  clusterEl.appendChild(bodyRect);
  clusterEl.appendChild(tabRect);
  clusterEl.appendChild(titleEl);

  const readFolder = sceneMod.readClusterRectFromDom(clusterEl, 'folder', 24);
  assert.deepStrictEqual(readFolder, { x: 20, y: 20, width: 200, height: 144 });
  assert.strictEqual(sceneMod.readClusterRectFromDom(createMockSvgEl('g'), 'folder', 24), null);

  // シーングラフ構築（ノード・ノート・空/非空クラスタ・エッジ）
  const makeScene = () => {
    const sEl = createMockSvgEl('svg', { viewBox: '0 0 600 400' });
    const n1El = createMockSvgEl('g');
    const n2El = createMockSvgEl('g');
    const noteEl = createMockSvgEl('g');
    const noteLinkEl = createMockSvgEl('line');
    const pathEl = createMockSvgEl('path', { d: 'M 100 100 L 300 100' });
    const labelEl = createMockSvgEl('g', { transform: 'translate(200, 100)' });

    const cBody = createMockSvgEl('rect', { class: 'puml-pkg-body', x: '10', y: '34', width: '240', height: '140' });
    const cTab = createMockSvgEl('rect', { class: 'puml-pkg-tab', x: '10', y: '10', width: '90', height: '24' });
    const cTitle = createMockSvgEl('text', { class: 'puml-pkg-title' });
    const cEl = createMockSvgEl('g');
    cEl.appendChild(cBody);
    cEl.appendChild(cTab);
    cEl.appendChild(cTitle);

    const emptyBody = createMockSvgEl('rect', { class: 'puml-pkg-body', x: '400', y: '50', width: '100', height: '80' });
    const emptyEl = createMockSvgEl('g');
    emptyEl.appendChild(emptyBody);

    return {
      svgEl: sEl,
      initialViewBox: { x: 0, y: 0, width: 600, height: 400 },
      nodes: new Map([
        ['N1', { id: 'N1', el: n1El, cx: 100, cy: 100, width: 80, height: 40, initialCx: 100, initialCy: 100, moved: false, parentClusterId: 'C1' }],
        ['N2', { id: 'N2', el: n2El, cx: 300, cy: 100, width: 80, height: 40, initialCx: 300, initialCy: 100, moved: false, parentClusterId: null }]
      ]),
      notes: new Map([
        ['NOTE1', { id: 'NOTE1', el: noteEl, linkEl: noteLinkEl, targetId: 'N1', cx: 100, cy: 240, width: 100, height: 40, initialCx: 100, initialCy: 240, moved: false }]
      ]),
      clusters: new Map([
        ['C1', { id: 'C1', el: cEl, kind: 'folder', rect: { x: 10, y: 10, width: 240, height: 164 }, initialRect: { x: 10, y: 10, width: 240, height: 164 }, tabWidth: 90, tabHeight: 24, moved: false, isEmpty: false, parentClusterId: null, childNodeIds: ['N1'], childClusterIds: [] }],
        ['C_EMPTY', { id: 'C_EMPTY', el: emptyEl, kind: 'rect', rect: { x: 400, y: 50, width: 100, height: 80 }, initialRect: { x: 400, y: 50, width: 100, height: 80 }, tabWidth: 0, tabHeight: 0, moved: false, isEmpty: true, parentClusterId: null, childNodeIds: [], childClusterIds: [] }]
      ]),
      edges: [
        { key: 'N1->N2#0', srcId: 'N1', dstId: 'N2', pathEl, labelEl, initialD: 'M 100 100 L 300 100', initialLabelTransform: 'translate(200, 100)' }
      ]
    };
  };

  const srcScene = makeScene();
  const targetScene = makeScene();

  // ノード移動 + ウェイポイント追加 → 再計算・エッジ/ハンドル・ノートリンク・Expand 同期
  srcScene.nodes.get('N1').cx = 160;
  srcScene.nodes.get('N1').cy = 140;
  srcScene.nodes.get('N1').moved = true;
  srcScene.clusters.get('C_EMPTY').rect.x = 450;
  srcScene.clusters.get('C_EMPTY').moved = true;
  const wps = new Map([['N1->N2#0', [{ x: 230, y: 180 }]]]);

  sceneMod.copySceneStateToTarget(srcScene, targetScene, wps);
  assert.strictEqual(targetScene.nodes.get('N1').cx, 160, 'Expand 同期でノード座標がコピーされること');
  assert.strictEqual(targetScene.clusters.get('C_EMPTY').rect.x, 450, '空クラスタ座標もコピーされること');
  assert.ok(targetScene.edges[0].pathEl.getAttribute('d').includes('Q') || targetScene.edges[0].pathEl.getAttribute('d').includes('C') || targetScene.edges[0].pathEl.getAttribute('d').includes('L'));
  assert.ok(targetScene.notes.get('NOTE1').linkEl.getAttribute('x1') !== null);
  assert.ok(targetScene.svgEl.querySelector(':scope > g.lucivo-edge-handles').children.length === 1);

  // resetScenePositions: 初期座標・viewBox・エッジパスへ完全復元
  sceneMod.resetScenePositions(targetScene, new Map());
  assert.strictEqual(targetScene.nodes.get('N1').cx, 100);
  assert.strictEqual(targetScene.nodes.get('N1').moved, false);
  assert.strictEqual(targetScene.edges[0].pathEl.getAttribute('d'), 'M 100 100 L 300 100');
  assert.strictEqual(targetScene.svgEl.getAttribute('viewBox'), '0 0 600 400');

  // getEntityBox: ノード / クラスタ / 未知 ID
  assert.ok(sceneMod.getEntityBox(srcScene, 'N1'));
  assert.ok(sceneMod.getEntityBox(srcScene, 'C1'));
  assert.strictEqual(sceneMod.getEntityBox(srcScene, 'UNKNOWN'), null);

  // resolveDragTargetFromElement: 全 5 種別 + 非数値/負数 wp-index 回帰
  assert.deepStrictEqual(
    sceneMod.resolveDragTargetFromElement(createMockSvgEl('circle', { 'data-lucivo-edge-handle': 'e1', 'data-lucivo-wp-index': '2' })),
    { kind: 'edge-handle', id: 'e1', waypointIndex: 2 }
  );
  assert.deepStrictEqual(
    sceneMod.resolveDragTargetFromElement(createMockSvgEl('circle', { 'data-lucivo-edge-handle': 'e1', 'data-lucivo-wp-index': 'bad' })),
    { kind: 'edge-handle', id: 'e1', waypointIndex: 0 },
    '非数値 wp-index は 0 に正規化されること'
  );
  assert.deepStrictEqual(
    sceneMod.resolveDragTargetFromElement(createMockSvgEl('circle', { 'data-lucivo-edge-handle': 'e1', 'data-lucivo-wp-index': '-3' })),
    { kind: 'edge-handle', id: 'e1', waypointIndex: 0 },
    '負数 wp-index は 0 に正規化されること'
  );
  assert.deepStrictEqual(
    sceneMod.resolveDragTargetFromElement(createMockSvgEl('path', { 'data-lucivo-edge-hit': 'e1' })),
    { kind: 'edge', id: 'e1' }
  );
  assert.deepStrictEqual(
    sceneMod.resolveDragTargetFromElement(createMockSvgEl('g', { 'data-lucivo-note-id': 'NOTE1' })),
    { kind: 'node', id: 'NOTE1' }
  );
  assert.deepStrictEqual(
    sceneMod.resolveDragTargetFromElement(createMockSvgEl('g', { 'data-lucivo-node-id': 'N1' })),
    { kind: 'node', id: 'N1' }
  );
  assert.deepStrictEqual(
    sceneMod.resolveDragTargetFromElement(createMockSvgEl('rect', { 'data-lucivo-cluster-drag': 'C1' })),
    { kind: 'cluster', id: 'C1' }
  );
  assert.strictEqual(sceneMod.resolveDragTargetFromElement(createMockSvgEl('div')), null);
});

console.log(`PASS: tests/plantuml-layout-and-math.test.cjs (${testCount} tests)`);
