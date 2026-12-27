/**
 * tests/mermaid-state-and-styles.test.cjs
 *
 * Mermaid 手動レイアウト状態・操作バー・SVG シーングラフおよび Visual スタイル描画プリミティブ／
 * プロファイル群（layout-state / action-bar / scene-graph / style-primitives / classic-profiles /
 * modern-profiles / sequence-profile）の L1+L2 単体・契約・回帰テスト。
 * 実行: node tests/mermaid-state-and-styles.test.cjs
 */
'use strict';

const assert = require('assert');
const { loadTsModule } = require('./helpers/load-ts.cjs');

// --- 軽量フェイク SVG/HTML DOM スタブ ---

function createStyleObj(attrMap) {
  const props = new Map();
  const priorities = new Map();
  return {
    setProperty(name, value, priority = '') {
      props.set(name.toLowerCase(), String(value));
      priorities.set(name.toLowerCase(), priority);
    },
    getPropertyValue(name) {
      return props.get(name.toLowerCase()) || '';
    },
    getPropertyPriority(name) {
      return priorities.get(name.toLowerCase()) || '';
    },
    removeProperty(name) {
      props.delete(name.toLowerCase());
      priorities.delete(name.toLowerCase());
    },
    _syncFromAttr() {
      const raw = attrMap.get('style') || '';
      raw.split(';').forEach(part => {
        const idx = part.indexOf(':');
        if (idx > 0) {
          const k = part.slice(0, idx).trim().toLowerCase();
          const v = part.slice(idx + 1).trim();
          if (k && v) props.set(k, v);
        }
      });
    }
  };
}

function createEl(tag, attrs = {}, opts = {}) {
  const attrMap = new Map();
  const style = createStyleObj(attrMap);
  let _innerHTML = '';
  let _textContent = opts.textContent || '';

  const el = {
    tagName: tag,
    parentNode: null,
    parentElement: null,
    children: [],
    style,
    onclick: null,
    isConnected: true,
    viewBox: opts.viewBox || null,
    getBBox: opts.getBBox || (() => { throw new Error('detached'); }),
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
      }
    },
    get className() {
      return attrMap.get('class') || '';
    },
    set className(v) {
      attrMap.set('class', String(v || ''));
    },
    get textContent() {
      if (_textContent) return _textContent;
      return el.children.map(ch => ch.textContent).join('');
    },
    set textContent(v) {
      _textContent = String(v || '');
    },
    get innerHTML() {
      return _innerHTML;
    },
    set innerHTML(v) {
      _innerHTML = String(v || '');
      el.children.forEach(ch => {
        ch.parentNode = null;
        ch.parentElement = null;
      });
      el.children = [];
      // action-bar のボタン検出用に data-mermaid-layout-* を軽量パース
      const btnRe = /<button\b([^>]*)>([\s\S]*?)<\/button>/g;
      let m;
      while ((m = btnRe.exec(_innerHTML)) !== null) {
        const btn = createEl('button');
        const attrStr = m[1];
        const attrRe = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
        let am;
        while ((am = attrRe.exec(attrStr)) !== null) {
          btn.setAttribute(am[1], am[2]);
        }
        btn.textContent = m[2];
        el.appendChild(btn);
      }
    },
    get firstChild() {
      return el.children[0] || null;
    },
    getAttribute(k) {
      return attrMap.has(k) ? attrMap.get(k) : null;
    },
    setAttribute(k, v) {
      attrMap.set(k, String(v));
      if (k === 'style') style._syncFromAttr();
    },
    removeAttribute(k) {
      attrMap.delete(k);
    },
    appendChild(child) {
      if (child.parentNode && child.parentNode.children) {
        const oldIdx = child.parentNode.children.indexOf(child);
        if (oldIdx >= 0) child.parentNode.children.splice(oldIdx, 1);
      }
      child.parentNode = el;
      child.parentElement = el;
      el.children.push(child);
      return child;
    },
    insertBefore(child, ref) {
      if (child.parentNode && child.parentNode.children) {
        const oldIdx = child.parentNode.children.indexOf(child);
        if (oldIdx >= 0) child.parentNode.children.splice(oldIdx, 1);
      }
      child.parentNode = el;
      child.parentElement = el;
      const idx = el.children.indexOf(ref);
      if (idx >= 0) el.children.splice(idx, 0, child);
      else el.children.push(child);
      return child;
    },
    insertAdjacentElement(pos, target) {
      const parent = el.parentElement;
      if (!parent) return target;
      const idx = parent.children.indexOf(el);
      if (idx < 0) return target;
      target.parentNode = parent;
      target.parentElement = parent;
      if (pos === 'beforebegin') parent.children.splice(idx, 0, target);
      else if (pos === 'afterend') parent.children.splice(idx + 1, 0, target);
      return target;
    },
    insertAdjacentHTML(_pos, html) {
      _innerHTML += String(html || '');
    },
    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === el) return true;
        cur = cur.parentElement;
      }
      return false;
    },
    closest(sel) {
      let cur = el;
      while (cur) {
        if (matchesSelectorList(cur, sel, null)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    querySelectorAll(sel) {
      const list = sel.split(',').map(s => s.trim()).filter(Boolean);
      const out = [];
      const seen = new Set();
      const addUnique = node => {
        if (!seen.has(node)) {
          seen.add(node);
          out.push(node);
        }
      };
      for (const single of list) {
        if (single.startsWith(':scope > ')) {
          const rest = single.slice(':scope > '.length).trim();
          for (const ch of el.children) {
            if (matchesCompound(ch, rest)) addUnique(ch);
          }
        } else {
          const tokens = single.split(/\s+/).filter(Boolean);
          const walk = node => {
            for (const ch of node.children) {
              if (matchesDescendantChain(ch, tokens, el)) addUnique(ch);
              walk(ch);
            }
          };
          walk(el);
        }
      }
      return out;
    },
    querySelector(sel) {
      return el.querySelectorAll(sel)[0] || null;
    }
  };
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
  }
  return el;
}

function matchesSelectorList(el, sel, root) {
  return sel.split(',').map(s => s.trim()).filter(Boolean).some(single => {
    const tokens = single.split(/\s+/).filter(Boolean);
    return matchesDescendantChain(el, tokens, root);
  });
}

function matchesDescendantChain(el, tokens, root) {
  if (!matchesCompound(el, tokens[tokens.length - 1])) return false;
  if (tokens.length === 1) return true;
  let cur = el.parentElement;
  let ti = tokens.length - 2;
  while (cur && cur !== root && ti >= 0) {
    if (matchesCompound(cur, tokens[ti])) ti--;
    cur = cur.parentElement;
  }
  return ti < 0;
}

function matchesCompound(el, sel) {
  let s = sel.trim();
  const negations = [];
  s = s.replace(/:not\(([^)]+)\)/g, (_, inner) => {
    negations.push(inner.trim());
    return '';
  });
  const attrChecks = [];
  s = s.replace(/\[([^\]^~=]+)(\^=|~=|=)?(?:"([^"]*)"|'([^']*)')?\]/g, (_, name, op, v1, v2) => {
    attrChecks.push([name.trim(), op || null, v1 !== undefined ? v1 : (v2 !== undefined ? v2 : null)]);
    return '';
  });
  const classParts = s.split('.');
  const tag = classParts[0].trim();
  const classes = classParts.slice(1).filter(Boolean);

  if (tag && el.tagName.toLowerCase() !== tag.toLowerCase()) return false;
  for (const cls of classes) {
    if (!el.classList.contains(cls)) return false;
  }
  for (const [name, op, expected] of attrChecks) {
    const actual = el.getAttribute(name);
    if (actual === null) return false;
    if (op === '=' && actual !== expected) return false;
    if (op === '^=' && !actual.startsWith(expected)) return false;
    if (op === '~=' && !actual.split(/\s+/).includes(expected)) return false;
  }
  for (const neg of negations) {
    if (matchesCompound(el, neg)) return false;
  }
  return true;
}

function createFakeDoc(lang = 'ja') {
  const docEl = createEl('html', { lang });
  docEl.lang = lang;
  docEl.dataset = {};
  return {
    documentElement: docEl,
    createElementNS(_ns, tag) {
      return createEl(tag);
    },
    createElement(tag) {
      return createEl(tag);
    }
  };
}

// --- モジュール読み込み ---

const fakeDoc = createFakeDoc('ja');
const browserGlobals = {
  document: fakeDoc,
  window: { location: { pathname: '/', search: '', hash: '' } },
  navigator: { language: 'ja' },
  localStorage: { getItem: () => null, setItem() {} }
};
const layoutState = loadTsModule('src/ts/diagram/mermaid/layout-state.ts');
const actionBar = loadTsModule('src/ts/diagram/mermaid/action-bar.ts', { globals: { document: fakeDoc } });
const actionBarNoDoc = loadTsModule('src/ts/diagram/mermaid/action-bar.ts', { globals: { document: undefined } });
const sceneGraph = loadTsModule('src/ts/diagram/mermaid/scene-graph.ts', { globals: { document: fakeDoc } });
const primitives = loadTsModule('src/ts/diagram/styles/style-primitives.ts', { globals: browserGlobals });
const classicProfiles = loadTsModule('src/ts/diagram/styles/classic-profiles.ts', { globals: browserGlobals });
const modernProfiles = loadTsModule('src/ts/diagram/styles/modern-profiles.ts', { globals: browserGlobals });
const sequenceProfile = loadTsModule('src/ts/diagram/styles/sequence-profile.ts', { globals: browserGlobals });
const themes = loadTsModule('src/ts/ui/themes.ts');

let testCount = 0;
function test(_name, fn) {
  fn();
  testCount++;
}

// ============================================================================
// 1. mermaid/layout-state.ts
// ============================================================================

test('layout-state: parseViewBoxString, nearestEntityId, distToSegment, waypoint operations', () => {
  assert.deepStrictEqual(layoutState.parseViewBoxString('0, -10 500 300'), { x: 0, y: -10, width: 500, height: 300 });
  assert.strictEqual(layoutState.parseViewBoxString('10 20 NaN 40'), null);
  assert.strictEqual(layoutState.parseViewBoxString(null), null);

  const nodes = new Map([['N1', { id: 'N1', cx: 100, cy: 100, width: 80, height: 40 }]]);
  const clusters = new Map([['C1', { id: 'C1', rect: { x: 50, y: 50, width: 200, height: 200 } }]]);
  // ノードがクラスターより優先されること
  assert.strictEqual(layoutState.nearestEntityId({ x: 100, y: 100 }, nodes, clusters), 'N1');
  // ノードから 32px 以上離れ、クラスター内ならクラスターを返すこと
  assert.strictEqual(layoutState.nearestEntityId({ x: 220, y: 220 }, nodes, clusters), 'C1');
  // どちらも 32px 以上遠ければ null
  assert.strictEqual(layoutState.nearestEntityId({ x: 400, y: 400 }, nodes, clusters), null);

  assert.strictEqual(layoutState.distToSegment({ x: 3, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 0 }), 5);
  assert.strictEqual(layoutState.distToSegment({ x: 50, y: 10 }, { x: 0, y: 0 }, { x: 100, y: 0 }), 10);

  assert.strictEqual(layoutState.findNearestWaypointIndex([{ x: 10, y: 10 }, { x: 40, y: 10 }], { x: 38, y: 12 }, 36), 1);
  assert.strictEqual(layoutState.findNearestWaypointIndex([{ x: 10, y: 10 }], { x: 100, y: 100 }, 36), -1);

  const ins0 = layoutState.insertWaypointAtNearestSegment({ x: 0, y: 0 }, { x: 100, y: 0 }, [], { x: 50.14, y: 20.16 });
  assert.deepStrictEqual(ins0, { next: [{ x: 50.1, y: 20.2 }], index: 0 });
  const ins1 = layoutState.insertWaypointAtNearestSegment({ x: 0, y: 0 }, { x: 200, y: 0 }, [{ x: 100, y: 0 }], { x: 150, y: 5 });
  assert.strictEqual(ins1.index, 1);
  assert.strictEqual(ins1.next.length, 2);

  const moved = layoutState.moveWaypointAt({ e1: [{ x: 10, y: 20 }] }, 'e1', 0, { x: 5.55, y: -2.25 });
  assert.deepStrictEqual(moved.e1, [{ x: 15.6, y: 17.8 }]);
  const movedOob = layoutState.moveWaypointAt({ e1: [{ x: 10, y: 20 }] }, 'e1', 9, { x: 5, y: 5 });
  assert.deepStrictEqual(movedOob.e1, [{ x: 10, y: 20 }]);

  const remBad = layoutState.removeWaypointAt({ e1: [{ x: 1, y: 2 }] }, 'e1', -1);
  assert.strictEqual(remBad.removed, false);
  const remLast = layoutState.removeWaypointAt({ e1: [{ x: 1, y: 2 }] }, 'e1', 0);
  assert.strictEqual(remLast.removed, true);
  assert.strictEqual(remLast.becameEmpty, true);
  assert.strictEqual(remLast.nextEdges.e1, undefined);
});

test('layout-state: resolveTargetPositions, pair offsets, computeManualViewBox, filterApplicableInitialLayout', () => {
  const nodes = new Map([
    ['A', { id: 'A', cx: 10, cy: 20, initialCx: 10, initialCy: 20, width: 80, height: 40 }],
    ['B', { id: 'B', cx: 100, cy: 20, initialCx: 100, initialCy: 20, width: 80, height: 40 }]
  ]);
  const clusters = new Map([
    ['C1', { id: 'C1', rect: { x: 0, y: 0, width: 200, height: 100 }, childNodeIds: ['A', 'B'] }]
  ]);
  const movedNode = layoutState.resolveTargetPositions(nodes, clusters, { kind: 'node', id: 'A' }, {}, { x: 15, y: -5 });
  assert.deepStrictEqual(movedNode.A, { x: 25, y: 15 });
  const movedCluster = layoutState.resolveTargetPositions(nodes, clusters, { kind: 'cluster', id: 'C1' }, { A: { x: 10, y: 20 } }, { x: 10, y: 10 });
  assert.deepStrictEqual(movedCluster.A, { x: 20, y: 30 });
  assert.deepStrictEqual(movedCluster.B, { x: 110, y: 30 });

  const edges = [
    { key: 'e0', index: 0, srcId: 'A', dstId: 'B' },
    { key: 'e1', index: 1, srcId: 'B', dstId: 'A' },
    { key: 'e2', index: 2, srcId: 'A', dstId: null }
  ];
  const groups = layoutState.buildEdgePairGroups(edges);
  assert.strictEqual(layoutState.computeParallelEdgeOffset(edges[0], groups), -7);
  assert.strictEqual(layoutState.computeParallelEdgeOffset(edges[1], groups), 7);
  assert.strictEqual(layoutState.computeParallelEdgeOffset(edges[2], groups), 0);

  const vb = layoutState.computeManualViewBox(
    { x: 0, y: 0, width: 300, height: 200 },
    nodes.values(),
    clusters.values(),
    { e0: [{ x: 400, y: -50 }] },
    20
  );
  assert.strictEqual(vb.y, -70);
  assert.strictEqual(vb.x + vb.width, 420);

  assert.strictEqual(layoutState.hasAnyManualChange(nodes, { A: { x: 10.2, y: 20.1 } }, {}), false);
  assert.strictEqual(layoutState.hasAnyManualChange(nodes, { A: { x: 12, y: 20 } }, {}), true);
  assert.strictEqual(layoutState.hasAnyManualChange(nodes, {}, { e0: [{ x: 50, y: 50 }] }), true);

  assert.deepStrictEqual(layoutState.filterApplicableInitialLayout(null, new Set(['A']), new Set(['e0'])), {
    positions: {}, edgeWaypoints: {}, hasManualLayout: false
  });
  const filtered = layoutState.filterApplicableInitialLayout(
    {
      v: 1,
      diagram: 'flowchart',
      nodes: { A: { x: 11.15, y: 22.25 }, GHOST: { x: 99, y: 99 } },
      edges: { e0: { waypoints: [{ x: 1, y: 2 }] }, eMissing: { waypoints: [{ x: 3, y: 4 }] } }
    },
    new Set(['A']),
    new Set(['e0'])
  );
  assert.strictEqual(filtered.hasManualLayout, true);
  assert.deepStrictEqual(filtered.positions, { A: { x: 11.2, y: 22.3 } });
  assert.deepStrictEqual(filtered.edgeWaypoints, { e0: [{ x: 1, y: 2 }] });
});

test('resolveClusterEdgeWaypoints regression (Bug 8): translates waypoints for childClusterIds & nested cluster edges', () => {
  const clusters = new Map([
    ['Outer', { childNodeIds: ['N1'], childClusterIds: ['SubA', 'SubB'] }],
    ['SubA', { childNodeIds: ['N2'], childClusterIds: ['Deep'] }],
    ['SubB', { childNodeIds: ['N3'], childClusterIds: [] }],
    ['Deep', { childNodeIds: ['N4'], childClusterIds: [] }]
  ]);
  const edges = [
    { key: 'node-to-cluster', index: 0, srcId: 'N1', dstId: 'SubA' },
    { key: 'cluster-to-cluster', index: 1, srcId: 'SubA', dstId: 'SubB' },
    { key: 'deep-internal', index: 2, srcId: 'N4', dstId: 'SubB' },
    { key: 'outer-to-outside', index: 3, srcId: 'SubA', dstId: 'External' },
    { key: 'outer-self-child', index: 4, srcId: 'Outer', dstId: 'N1' }
  ];
  const baseEdges = {
    'node-to-cluster': [{ x: 10, y: 20 }],
    'cluster-to-cluster': [{ x: 30, y: 40 }],
    'deep-internal': [{ x: 50, y: 60 }],
    'outer-to-outside': [{ x: 70, y: 80 }],
    'outer-self-child': [{ x: 90, y: 100 }]
  };
  const next = layoutState.resolveClusterEdgeWaypoints(clusters, edges, 'Outer', baseEdges, { x: 15, y: -5 });
  assert.deepStrictEqual(next['node-to-cluster'], [{ x: 25, y: 15 }]);
  assert.deepStrictEqual(next['cluster-to-cluster'], [{ x: 45, y: 35 }]);
  assert.deepStrictEqual(next['deep-internal'], [{ x: 65, y: 55 }]);
  assert.deepStrictEqual(next['outer-self-child'], [{ x: 105, y: 95 }]);
  // クラスタ外へ向かうエッジは移動させない
  assert.deepStrictEqual(next['outer-to-outside'], [{ x: 70, y: 80 }]);

  // 存在しないクラスタ ID は無変更クローンを返す
  const untouched = layoutState.resolveClusterEdgeWaypoints(clusters, edges, 'Missing', baseEdges, { x: 10, y: 10 });
  assert.deepStrictEqual(untouched['node-to-cluster'], [{ x: 10, y: 20 }]);
});

test('layout-state: store lifecycle, bundle merge, initial layout priority, export bundle JSON', () => {
  layoutState.clearMermaidLayoutSessionEdits();
  assert.strictEqual(layoutState.resolveBundleKey('  my-id  ', 2), 'my-id');
  assert.strictEqual(layoutState.resolveBundleKey('', 3), 'diagram-3');
  assert.strictEqual(layoutState.resolveBundleKey(undefined, undefined), 'diagram-0');
  assert.strictEqual(layoutState.resolveTargetLayoutFileName('sub/custom.json', 'a.md'), 'custom.json');
  assert.strictEqual(layoutState.resolveTargetLayoutFileName(undefined, 'spec.md'), 'spec.lucivo-layout.json');

  const inlineCode = layoutState.buildInlineUpdatedCode(
    'flowchart TD\n  A --> B',
    layoutState.buildDiagramExportLayout('flowchart', [{ id: 'A', cx: 10, cy: 20 }], {})
  );
  const extJson = JSON.stringify({
    v: 1,
    diagrams: {
      'd0': { v: 1, diagram: 'flowchart', nodes: { A: { x: 200, y: 200 } } },
      'd1': { v: 1, diagram: 'state', nodes: { S1: { x: 50, y: 50 } } }
    }
  });

  // 優先度: inline のみ -> external -> session
  const rInline = layoutState.resolveInitialLayout('sess-1', undefined, 'd0', inlineCode);
  assert.strictEqual(rInline.nodes.A.x, 10);
  const rExternal = layoutState.resolveInitialLayout('sess-1', extJson, 'd0', inlineCode);
  assert.strictEqual(rExternal.nodes.A.x, 200);

  layoutState.mergeExternalBundleIntoTarget('spec.lucivo-layout.json', extJson);
  const sessionVal = { v: 1, diagram: 'flowchart', nodes: { A: { x: 333, y: 444 } } };
  layoutState.saveLayoutToStores('sess-1', 'spec.lucivo-layout.json', 'd0', sessionVal);
  const rSession = layoutState.resolveInitialLayout('sess-1', extJson, 'd0', inlineCode);
  assert.strictEqual(rSession.nodes.A.x, 333);

  // d1 が消えずに残ってエクスポートされること
  const exported = JSON.parse(layoutState.exportTargetBundleJson('spec.lucivo-layout.json', 'd0', sessionVal));
  assert.strictEqual(exported.diagrams.d0.nodes.A.x, 333);
  assert.strictEqual(exported.diagrams.d1.nodes.S1.x, 50);

  layoutState.clearLayoutFromStores('sess-1', 'spec.lucivo-layout.json', 'd0');
  assert.strictEqual(layoutState.resolveInitialLayout('sess-1', undefined, 'd0', 'flowchart TD\n A-->B'), null);
  layoutState.clearMermaidLayoutSessionEdits();
});

// ============================================================================
// 2. mermaid/action-bar.ts
// ============================================================================

test('action-bar: isEn, uiText, buildActionBarMarkup (VS Code vs Web / ja vs en), DOM lifecycle & click handlers', () => {
  assert.strictEqual(actionBarNoDoc.isEn(), false);
  assert.strictEqual(actionBar.isEn(), false);
  assert.strictEqual(actionBar.uiText('日本語', 'English', true), 'English');
  assert.strictEqual(actionBar.uiText('日本語', 'English', false), '日本語');

  const jaWeb = actionBar.buildActionBarMarkup(false, false);
  assert.ok(jaWeb.includes('Markdown に反映') && jaWeb.includes('配置リセット'));
  const enVscode = actionBar.buildActionBarMarkup(true, true);
  assert.ok(enVscode.includes('Apply to Editor') && enVscode.includes('Reset layout'));

  const frame = createEl('div');
  const viewport = createEl('div');
  frame.appendChild(viewport);
  const bar1 = actionBar.ensureActionBarElement(frame, viewport);
  assert.strictEqual(frame.children[0], bar1);
  assert.strictEqual(actionBar.ensureActionBarElement(frame, viewport), bar1);

  const calls = [];
  actionBar.renderMermaidLayoutActionBar(bar1, true, false, {
    onReset: () => calls.push('reset'),
    onExport: () => calls.push('export'),
    onApply: () => calls.push('apply')
  });
  assert.strictEqual(bar1.classList.contains('hidden'), false);
  let stopped = 0;
  const fakeEv = { stopPropagation() { stopped++; } };
  bar1.querySelector('[data-mermaid-layout-reset]').onclick(fakeEv);
  bar1.querySelector('[data-mermaid-layout-export]').onclick(fakeEv);
  bar1.querySelector('[data-mermaid-layout-apply]').onclick(fakeEv);
  assert.deepStrictEqual(calls, ['reset', 'export', 'apply']);
  assert.strictEqual(stopped, 3);

  actionBar.renderMermaidLayoutActionBar(bar1, false, false, { onReset() {}, onExport() {}, onApply() {} });
  assert.strictEqual(bar1.classList.contains('hidden'), true);
  assert.strictEqual(bar1.innerHTML, '');

  bar1.classList.remove('hidden');
  actionBar.clearActionBarElement(frame);
  assert.strictEqual(bar1.classList.contains('hidden'), true);
});

// ============================================================================
// 3. mermaid/scene-graph.ts
// ============================================================================

test('scene-graph: parseViewBox, ancestorTranslateOffset, buildSceneGraph, applyPositionsToScene', () => {
  const svgAttr = createEl('svg', { viewBox: '10 20 300 200' });
  assert.deepStrictEqual(sceneGraph.parseViewBox(svgAttr), { x: 10, y: 20, width: 300, height: 200 });
  const svgBaseVal = createEl('svg', {}, { viewBox: { baseVal: { x: 5, y: 6, width: 400, height: 250 } } });
  assert.deepStrictEqual(sceneGraph.parseViewBox(svgBaseVal), { x: 5, y: 6, width: 400, height: 250 });
  const svgFallback = createEl('svg');
  assert.deepStrictEqual(sceneGraph.parseViewBox(svgFallback), { x: 0, y: 0, width: 600, height: 400 });

  const svg = createEl('svg', { viewBox: '0 0 400 300' });
  const rootG = createEl('g', { transform: 'translate(10, 20)' });
  const nodesG = createEl('g', { class: 'nodes' });
  const n1 = createEl('g', { class: 'node', 'data-lucivo-node-id': 'A', transform: 'translate(50, 60)' });
  n1.appendChild(createEl('rect', { x: '-40', y: '-20', width: '80', height: '40' }));
  const n2 = createEl('g', { class: 'node', 'data-lucivo-node-id': 'B', transform: 'translate(220, 60)' });
  n2.appendChild(createEl('circle', { cx: '0', cy: '0', r: '20' }));
  nodesG.appendChild(n1);
  nodesG.appendChild(n2);

  const clusterG = createEl('g', { class: 'cluster', 'data-lucivo-cluster-id': 'C1' });
  clusterG.appendChild(createEl('rect', { class: 'outer', x: '0', y: '20', width: '300', height: '120' }));
  const lblG = createEl('g', { class: 'cluster-label' });
  lblG.appendChild(createEl('foreignObject', { width: '60', height: '20' }));
  clusterG.appendChild(lblG);

  const edgePath = createEl('path', {
    class: 'flowchart-link',
    'data-lucivo-edge-key': 'A->B#0',
    d: 'M 100 80 L 210 80',
    'marker-end': 'url(#arrow)'
  });
  const edgeLabel = createEl('g', { class: 'edgeLabel', transform: 'translate(155, 80)' }, { textContent: 'go' });

  rootG.appendChild(clusterG);
  rootG.appendChild(nodesG);
  rootG.appendChild(edgePath);
  rootG.appendChild(edgeLabel);
  svg.appendChild(rootG);

  const adapter = {
    kind: 'flowchart',
    supportsClusters: true,
    edgeSelector: 'path.flowchart-link',
    defaultCurve: 'step',
    clusterPadding: { top: 30, right: 20, bottom: 20, left: 20 },
    detectNodeShape: el => (el.querySelector('circle') ? 'circle' : 'rect'),
    shouldForceVerticalEnds: () => false
  };

  const scene = sceneGraph.buildSceneGraph(svg, adapter);
  assert.strictEqual(scene.nodes.size, 2);
  assert.strictEqual(scene.nodes.get('A').cx, 60); // 10 + 50
  assert.strictEqual(scene.nodes.get('B').shape, 'circle');
  assert.strictEqual(scene.clusters.size, 1);
  assert.deepStrictEqual(scene.clusters.get('C1').childNodeIds.sort(), ['A', 'B']);
  assert.strictEqual(scene.edges.length, 1);
  assert.strictEqual(scene.edges[0].srcId, 'A');
  assert.strictEqual(scene.edges[0].dstId, 'B');
  assert.strictEqual(scene.edges[0].hasTextLabel, true);

  const ep = sceneGraph.getEdgeEndpointsCenter(scene, 'A->B#0');
  assert.ok(ep && ep.srcPt.x === 60 && ep.dstPt.x === 230);
  assert.strictEqual(sceneGraph.getEdgeEndpointsCenter(scene, 'nonexistent'), null);

  // 手動移動適用 -> クラスター再計算・エッジ再配線・viewBox 拡張・ヒットパス生成
  sceneGraph.applyPositionsToScene(
    scene,
    { A: { x: 500, y: 400 } },
    { 'A->B#0': [{ x: 350, y: 250 }] },
    'smooth',
    sceneGraph.defaultSyncClusterDecorations,
    true
  );
  assert.strictEqual(svg.getAttribute('data-lucivo-layout-source'), 'manual');
  assert.notStrictEqual(edgePath.getAttribute('d'), 'M 100 80 L 210 80');
  assert.ok(svg.querySelector('g.lucivo-edge-hits path.lucivo-edge-hit'));

  sceneGraph.renderEdgeHandles(scene, 'A->B#0', { 'A->B#0': [{ x: 350, y: 250 }] });
  assert.strictEqual(svg.querySelectorAll('circle.lucivo-edge-handle').length, 1);
  sceneGraph.renderEdgeHandles(scene, null, {});
  assert.strictEqual(svg.querySelectorAll('circle.lucivo-edge-handle').length, 0);

  // 自動復帰で初期 viewBox と初期 d が復元されること
  sceneGraph.applyPositionsToScene(scene, {}, {}, 'smooth', sceneGraph.defaultSyncClusterDecorations, false);
  assert.strictEqual(svg.getAttribute('viewBox'), '0 0 400 300');
  assert.strictEqual(edgePath.getAttribute('d'), 'M 100 80 L 210 80');
});

test('syncModalSceneInitialGeometry regression (Bug 9): copies initialViewBox from cardScene to modalScene', () => {
  const cardScene = {
    svgEl: createEl('svg', { viewBox: '0 0 800 600' }),
    initialViewBox: { x: 0, y: 0, width: 400, height: 300 },
    nodes: new Map([['A', { initialCx: 50, initialCy: 60 }]]),
    clusters: new Map([['C1', { initialRect: { x: 10, y: 20, width: 200, height: 100 } }]]),
    edges: [{ initialD: 'M 0 0 L 10 10', initialLabelTransform: 'translate(5, 5)' }]
  };
  const modalScene = {
    svgEl: createEl('svg', { viewBox: '-50 -20 900 700' }),
    initialViewBox: { x: -50, y: -20, width: 900, height: 700 },
    nodes: new Map([['A', { initialCx: 400, initialCy: 300 }]]),
    clusters: new Map([['C1', { initialRect: { x: 100, y: 100, width: 500, height: 400 } }]]),
    edges: [{ initialD: 'M 99 99 L 200 200', initialLabelTransform: 'translate(150, 150)' }]
  };

  sceneGraph.syncModalSceneInitialGeometry(cardScene, modalScene);
  assert.deepStrictEqual(modalScene.initialViewBox, { x: 0, y: 0, width: 400, height: 300 });
  assert.notStrictEqual(modalScene.initialViewBox, cardScene.initialViewBox, 'must be a shallow clone, not same reference');
  assert.strictEqual(modalScene.nodes.get('A').initialCx, 50);
  assert.deepStrictEqual(modalScene.clusters.get('C1').initialRect, { x: 10, y: 20, width: 200, height: 100 });
  assert.strictEqual(modalScene.edges[0].initialD, 'M 0 0 L 10 10');
  assert.strictEqual(modalScene.edges[0].initialLabelTransform, 'translate(5, 5)');
});

// ============================================================================
// 4. styles/style-primitives.ts
// ============================================================================

test('syncClusterDecorations regression (Bug 12): updates japandi kamoi & cyberpunk hud + deco/state/label', () => {
  const cluster = createEl('g', { class: 'cluster' });
  const outer = createEl('rect', { class: 'outer', x: '0', y: '0', width: '100', height: '80' });
  const deco = createEl('rect', { class: 'deco-inner-frame', x: '4', y: '4', width: '92', height: '72' });
  const kamoi = createEl('line', { class: 'jp-cluster-kamoi', x1: '10', y1: '4', x2: '90', y2: '4' });
  const hud = createEl('path', { class: 'cp-cluster-hud', d: 'M4 14 V4 H14 M86 76 H96 V66' });
  const labelG = createEl('g', { class: 'cluster-label' });
  labelG.appendChild(createEl('rect', { class: 'vs-cluster-pill-bg' }));
  labelG.appendChild(createEl('foreignObject', { width: '80', height: '20' }));
  cluster.appendChild(outer);
  cluster.appendChild(deco);
  cluster.appendChild(kamoi);
  cluster.appendChild(hud);
  cluster.appendChild(labelG);

  primitives.syncClusterDecorations(cluster, { x: 20, y: 30, width: 240, height: 160 });
  assert.strictEqual(outer.getAttribute('x'), '20');
  assert.strictEqual(outer.getAttribute('width'), '240');
  assert.strictEqual(deco.getAttribute('x'), '24');
  assert.strictEqual(deco.getAttribute('width'), '232');
  // Japandi 鴨居ラインが新しい rect に追従すること
  assert.strictEqual(kamoi.getAttribute('x1'), '30');
  assert.strictEqual(kamoi.getAttribute('y1'), '34');
  assert.strictEqual(kamoi.getAttribute('x2'), '250');
  assert.strictEqual(kamoi.getAttribute('y2'), '34');
  // Cyberpunk HUD が新しい rect に追従すること
  assert.strictEqual(hud.getAttribute('d'), 'M24 44 V34 H34 M246 186 H256 V176');
  assert.strictEqual(labelG.getAttribute('transform'), 'translate(34, 19)');

  // 境界値: width/height <= 24 のときは kamoi / hud を破壊的に上書きしないこと
  primitives.syncClusterDecorations(cluster, { x: 0, y: 0, width: 24, height: 24 });
  assert.strictEqual(kamoi.getAttribute('x2'), '250');
  assert.strictEqual(hud.getAttribute('d'), 'M24 44 V34 H34 M246 186 H256 V176');

  // statediagram-cluster の rect.inner と中央揃え見出しの追従
  const stateCluster = createEl('g', { class: 'statediagram-cluster' });
  const stateOuter = createEl('rect', { class: 'outer' });
  const stateInner = createEl('rect', { class: 'inner' });
  const stateLbl = createEl('g', { class: 'cluster-label' });
  stateLbl.appendChild(createEl('foreignObject', { width: '60', height: '20' }));
  stateCluster.appendChild(stateOuter);
  stateCluster.appendChild(stateInner);
  stateCluster.appendChild(stateLbl);
  primitives.syncClusterDecorations(stateCluster, { x: 10, y: 20, width: 200, height: 100 });
  assert.strictEqual(stateInner.getAttribute('y'), '48');
  assert.strictEqual(stateInner.getAttribute('height'), '72');
  assert.strictEqual(stateLbl.getAttribute('transform'), 'translate(80, 24)');
});

test('style-primitives: applyGroupedNodeShadow, eachVisualNode, paint*, fixMarkerScale', () => {
  // 全直下子要素がターゲットなら g.nodes に直接 filter 付与
  const svg1 = createEl('svg');
  const nodesLayer = createEl('g', { class: 'nodes' });
  const g1 = createEl('g', { class: 'node' });
  const g2 = createEl('g', { class: 'node' });
  nodesLayer.appendChild(g1);
  nodesLayer.appendChild(g2);
  svg1.appendChild(nodesLayer);
  primitives.applyGroupedNodeShadow(svg1, new Set([g1, g2]), 'url(#sh)');
  assert.strictEqual(nodesLayer.getAttribute('filter'), 'url(#sh)');

  // 一部のみターゲットなら vis-shadow-group へ集約
  const svg2 = createEl('svg');
  const layer2 = createEl('g', { class: 'nodes' });
  const a = createEl('g', { class: 'node' });
  const b = createEl('g', { class: 'node' });
  const outside = createEl('g', { class: 'node' });
  layer2.appendChild(a);
  layer2.appendChild(b);
  svg2.appendChild(layer2);
  svg2.appendChild(outside);
  primitives.applyGroupedNodeShadow(svg2, new Set([a, outside]), 'url(#sh2)');
  const shadowGroup = layer2.querySelector('g.vis-shadow-group');
  assert.ok(shadowGroup && shadowGroup.getAttribute('filter') === 'url(#sh2)');
  assert.strictEqual(a.parentElement, shadowGroup);
  assert.strictEqual(outside.getAttribute('filter'), 'url(#sh2)');

  // eachVisualNode は高さ <= 10 の細い rect ノードをスキップ
  const thin = createEl('g', { class: 'node' });
  thin.appendChild(createEl('rect', { class: 'basic', height: '6', width: '60' }));
  const normal = createEl('g', { class: 'node' });
  const normalRect = createEl('rect', { class: 'basic', height: '40', width: '100' });
  const fo = createEl('foreignObject');
  const foRect = createEl('rect', { width: '10', height: '10' });
  const foSpan = createEl('span', {}, { textContent: 'hi' });
  const userSpan = createEl('span', { style: 'color: red' }, { textContent: 'keep' });
  fo.appendChild(foRect);
  fo.appendChild(foSpan);
  fo.appendChild(userSpan);
  normal.appendChild(normalRect);
  normal.appendChild(fo);
  const svg3 = createEl('svg');
  svg3.appendChild(thin);
  svg3.appendChild(normal);
  const visited = [];
  primitives.eachVisualNode(svg3, (g, _s, idx) => visited.push([g, idx]));
  assert.strictEqual(visited.length, 1);
  assert.strictEqual(visited[0][0], normal);

  primitives.paintNodeShapes(normal, '#FFF', '#000', '2px', '8');
  assert.strictEqual(normalRect.getAttribute('rx'), '8');
  assert.strictEqual(foRect.style.getPropertyValue('fill'), ''); // foreignObject 内は塗らない
  primitives.paintNodeLabels(normal, '#111', 700);
  assert.strictEqual(foSpan.style.getPropertyValue('color'), '#111');
  assert.strictEqual(userSpan.style.getPropertyValue('color'), 'red'); // ユーザー指定色保護

  // fixMarkerScale: 未補正マーカーは userSpaceOnUse + 1.6倍、既補正マーカーは不変
  const marker1 = createEl('marker', { markerWidth: '10', markerHeight: '5' });
  const marker2 = createEl('marker', { markerUnits: 'userSpaceOnUse', markerWidth: '10', markerHeight: '5' });
  svg3.appendChild(marker1);
  svg3.appendChild(marker2);
  primitives.fixMarkerScale(svg3);
  assert.strictEqual(marker1.getAttribute('markerUnits'), 'userSpaceOnUse');
  assert.strictEqual(marker1.getAttribute('viewBox'), '0 0 10 5');
  assert.strictEqual(marker1.getAttribute('markerWidth'), '16');
  assert.strictEqual(marker2.getAttribute('markerWidth'), '10');
});

// ============================================================================
// 5. styles/classic-profiles.ts
// ============================================================================

test('classic-profiles regression (Bug 11a & 11b): polygon whitespace split & NaN card dimensions guard', () => {
  // Bug 11a: 前後空白・連続空白を含む 4 頂点ダイヤ polygon が aqua グラデーションになること
  const svg = createEl('svg');
  const gDiamond = createEl('g', { class: 'node' });
  const poly4 = createEl('polygon', { points: '  0,10   20,0   40,10   20,20  ' });
  gDiamond.appendChild(poly4);
  const gHex = createEl('g', { class: 'node' });
  const poly6 = createEl('polygon', { points: '0,10 10,0 30,0 40,10 30,20 10,20' });
  gHex.appendChild(poly6);
  const gStart = createEl('g', { class: 'node' }, { textContent: 'Start' });
  gStart.appendChild(createEl('rect', { class: 'basic', width: '100', height: '40' }));
  const gEnd = createEl('g', { class: 'node' }, { textContent: '終了' });
  gEnd.appendChild(createEl('rect', { class: 'basic', width: '100', height: '40' }));
  const gMid = createEl('g', { class: 'node' }, { textContent: '処理' });
  gMid.appendChild(createEl('rect', { class: 'basic', width: '100', height: '40' }));
  svg.appendChild(gStart);
  svg.appendChild(gDiamond);
  svg.appendChild(gHex);
  svg.appendChild(gEnd);
  svg.appendChild(gMid);

  classicProfiles.decorateVisualShapes(svg, 'u1');
  assert.strictEqual(poly4.style.getPropertyValue('fill'), 'url(#vis-g-aqua-u1)');
  assert.strictEqual(poly6.style.getPropertyValue('fill'), 'url(#vis-g-coral-u1)');
  assert.strictEqual(gStart.querySelector('rect').style.getPropertyValue('fill'), '#FFFFFF');
  assert.strictEqual(gEnd.querySelector('rect').style.getPropertyValue('fill'), 'url(#vis-g-lime-u1)');
  assert.strictEqual(gMid.querySelector('rect').style.getPropertyValue('fill'), 'url(#vis-g-amber-u1)');

  // Bug 11b: width="NaN" / height="auto" / x="bad" では cap や stepText を生成せず早期リターンすること
  let idxCalls = 0;
  const badWidths = [
    { x: '0', y: '0', width: 'NaN', height: '40' },
    { x: '0', y: '0', width: '100', height: 'auto' },
    { x: 'bad', y: '0', width: '100', height: '40' },
    { x: '0', y: '0', width: '10', height: '40' }
  ];
  for (const attrs of badWidths) {
    const gBad = createEl('g', { class: 'node' });
    gBad.appendChild(createEl('rect', { class: 'basic', ...attrs }));
    classicProfiles.decorateVisualCardNode(gBad, 'u1', ['url(#c1)'], n => String(n), () => idxCalls++);
    assert.strictEqual(gBad.querySelector('text'), null, `must not append stepText for ${JSON.stringify(attrs)}`);
  }
  assert.strictEqual(idxCalls, 0);

  // 正常カードは cap rect と stepText を追加すること
  const gGood = createEl('g', { class: 'node' });
  gGood.appendChild(createEl('rect', { class: 'basic', x: '-50', y: '-25', width: '100', height: '50' }));
  const lbl = createEl('g', { class: 'label' });
  gGood.appendChild(lbl);
  classicProfiles.decorateVisualCardNode(gGood, 'u1', ['url(#c1)'], n => String.fromCharCode(65 + n), () => idxCalls++);
  assert.strictEqual(idxCalls, 1);
  assert.strictEqual(gGood.querySelector('text').textContent, 'A');
  assert.ok(lbl.getAttribute('transform').includes('translate(0,'));
});

test('classic-profiles: cards, circles, editorial, swiss, synthwave, deco smoke & ornaments', () => {
  const buildMiniFlowSvg = () => {
    const svg = createEl('svg');
    svg.appendChild(createEl('defs'));
    const cluster = createEl('g', { class: 'cluster' });
    cluster.appendChild(createEl('rect', { class: 'outer', x: '0', y: '0', width: '220', height: '140' }));
    svg.appendChild(cluster);
    const nodes = createEl('g', { class: 'nodes' });
    for (let i = 0; i < 2; i++) {
      const g = createEl('g', { class: 'node', transform: `translate(${i * 120}, 20)` }, { textContent: i === 0 ? 'Start' : 'Step' });
      g.appendChild(createEl('rect', { class: 'basic', x: '-40', y: '-20', width: '80', height: '40' }));
      g.appendChild(createEl('text', {}, { textContent: `N${i}` }));
      nodes.appendChild(g);
    }
    svg.appendChild(nodes);
    svg.appendChild(createEl('path', { class: 'flowchart-link' }));
    return svg;
  };

  const sCards = buildMiniFlowSvg();
  classicProfiles.decorateVisualCards(sCards, 'c');
  assert.strictEqual(sCards.querySelectorAll('g.node text').length, 4); // 元2 + stepLabel 2

  const sCircles = buildMiniFlowSvg();
  classicProfiles.decorateVisualCircles(sCircles, 'ci');
  assert.strictEqual(sCircles.querySelector('path.flowchart-link').style.getPropertyValue('stroke-dasharray'), '0 9');

  const sEd = buildMiniFlowSvg();
  classicProfiles.decorateVisualEditorial(sEd, 'ed');
  assert.strictEqual(sEd.querySelector('path.flowchart-link').style.getPropertyValue('stroke'), '#8FA876');

  const sSw = buildMiniFlowSvg();
  classicProfiles.decorateVisualSwiss(sSw, 'sw');
  assert.strictEqual(sSw.querySelector('g.node rect').getAttribute('rx'), '0');

  const sSynth = buildMiniFlowSvg();
  classicProfiles.decorateVisualSynthwave(sSynth, 'sy');
  assert.strictEqual(sSynth.querySelectorAll('line.sw-node-laser').length, 2);

  const sDeco = buildMiniFlowSvg();
  classicProfiles.decorateVisualDeco(sDeco, 'de');
  assert.ok(sDeco.querySelector('rect.deco-inner-frame'));
  assert.strictEqual(sDeco.querySelectorAll('rect.deco-node-inset').length, 2);
});

// ============================================================================
// 6. styles/modern-profiles.ts
// ============================================================================

test('modern-profiles: all 9 profiles contract, node ornaments & cluster ornaments', () => {
  const expectedOrnaments = {
    glassmorphism: { fn: modernProfiles.decorateVisualGlassmorphism, nodeOrn: 'line.gm-node-specular' },
    bento: { fn: modernProfiles.decorateVisualBento, nodeOrn: 'rect.bento-node-chip' },
    neumorphism: { fn: modernProfiles.decorateVisualNeumorphism, nodeOrn: 'rect.nm-node-bevel' },
    cyberpunk: { fn: modernProfiles.decorateVisualCyberpunk, nodeOrn: 'path.cp-node-hud', clusterOrn: 'path.cp-cluster-hud' },
    cottagecore: { fn: modernProfiles.decorateVisualCottagecore, nodeOrn: 'rect.cc-node-stitch' },
    pixel: { fn: modernProfiles.decorateVisualPixel, nodeOrn: 'rect.px-node-shadow' },
    minimalism: { fn: modernProfiles.decorateVisualMinimalism, nodeOrn: 'line.mn-node-index' },
    japandi: { fn: modernProfiles.decorateVisualJapandi, nodeOrn: 'line.jp-node-joinery', clusterOrn: 'line.jp-cluster-kamoi' },
    wabisabi: { fn: modernProfiles.decorateVisualWabisabi, nodeOrn: 'path.ws-node-kintsugi' }
  };

  assert.strictEqual(Object.keys(modernProfiles.MODERN_STYLE_CONFIGS).length, 9);

  for (const [key, spec] of Object.entries(expectedOrnaments)) {
    const svg = createEl('svg');
    const cluster = createEl('g', { class: 'cluster' });
    cluster.appendChild(createEl('rect', { class: 'outer', x: '10', y: '10', width: '200', height: '120' }));
    svg.appendChild(cluster);
    const nodes = createEl('g', { class: 'nodes' });
    for (let i = 0; i < 2; i++) {
      const g = createEl('g', { class: 'node' });
      g.appendChild(createEl('rect', { class: 'basic', x: '0', y: '0', width: '100', height: '44' }));
      g.appendChild(createEl('text', {}, { textContent: `N${i}` }));
      nodes.appendChild(g);
    }
    svg.appendChild(nodes);
    svg.appendChild(createEl('path', { class: 'flowchart-link' }));

    spec.fn(svg, key);
    assert.strictEqual(svg.querySelectorAll(spec.nodeOrn).length, 2, `${key} should attach ${spec.nodeOrn}`);
    if (spec.clusterOrn) {
      assert.ok(svg.querySelector(spec.clusterOrn), `${key} should attach ${spec.clusterOrn}`);
    }
  }
});

// ============================================================================
// 7. styles/sequence-profile.ts
// ============================================================================

test('sequence-profile regression (Bug 10): dark visualSpec.nodeBg gets readable light actor text while preserving light/named styles', () => {
  const buildSeqSvg = () => {
    const svg = createEl('svg');
    const r1 = createEl('rect', { class: 'actor', name: 'Alice' });
    const r2 = createEl('rect', { class: 'actor', name: 'Bob' });
    const t1 = createEl('text', { class: 'actor' });
    const ts1 = createEl('tspan', {}, { textContent: 'Alice' });
    t1.appendChild(ts1);
    const man = createEl('g', { class: 'actor-man' });
    const manText = createEl('text', { class: 'actor' }, { textContent: 'User' });
    man.appendChild(manText);
    const lifeline = createEl('line', { class: 'actor-line 200', id: 'actor0' });
    const act = createEl('rect', { class: 'activation0' });
    const msg0 = createEl('line', { class: 'messageLine0' });
    const msg1 = createEl('line', { class: 'messageLine1' });
    const seqNum = createEl('text', { class: 'sequenceNumber' }, { textContent: '1' });
    const fo = createEl('foreignObject', { y: '50' });
    const foDiv = createEl('div');
    fo.appendChild(foDiv);

    [r1, r2, t1, man, lifeline, act, msg0, msg1, seqNum, fo].forEach(c => svg.appendChild(c));
    return { svg, r1, t1, ts1, manText, lifeline, msg1, fo, foDiv };
  };

  // 1. Dark spec（nodeBg = #1E293B, nodeText = #F1F5F9）を使うスタイルでは明るい文字色になること
  for (const styleMode of ['cottagecore', 'japandi', 'wabisabi', 'bento', 'cards', 'editorial', 'glassmorphism', 'neumorphism']) {
    const { svg, r1, t1, ts1, manText } = buildSeqSvg();
    sequenceProfile.decorateVisualSequence(svg, styleMode, themes.VISUAL_THEMES_DARK[styleMode], 'dk');
    assert.strictEqual(r1.style.getPropertyValue('fill'), '#1E293B');
    assert.strictEqual(t1.style.getPropertyValue('fill'), '#F1F5F9', `${styleMode} dark actor text must contrast with #1E293B`);
    assert.strictEqual(ts1.style.getPropertyValue('fill'), '#F1F5F9');
    assert.strictEqual(manText.style.getPropertyValue('fill'), ''); // .actor-man 内はスキップ
  }

  // 2. Dark spec でも固定明背景スタイル（swiss / pixel / minimalism / shapes / deco）は暗い文字色を維持
  for (const styleMode of ['swiss', 'pixel', 'minimalism', 'shapes']) {
    const { svg, t1 } = buildSeqSvg();
    sequenceProfile.decorateVisualSequence(svg, styleMode, themes.VISUAL_THEMES_DARK[styleMode], 'dk');
    assert.strictEqual(t1.style.getPropertyValue('fill'), '#1E293B', `${styleMode} has fixed light box so text must stay #1E293B`);
  }
  {
    const { svg, t1 } = buildSeqSvg();
    sequenceProfile.decorateVisualSequence(svg, 'deco', themes.VISUAL_THEMES_DARK.deco, 'dk');
    assert.strictEqual(t1.style.getPropertyValue('fill'), '#1B2A4A');
  }

  // 3. 固定暗背景スタイル（circles / synthwave / cyberpunk）は白文字 + 700
  for (const styleMode of ['circles', 'synthwave', 'cyberpunk']) {
    const { svg, t1 } = buildSeqSvg();
    sequenceProfile.decorateVisualSequence(svg, styleMode, themes.VISUAL_THEMES[styleMode], 'lt');
    assert.strictEqual(t1.style.getPropertyValue('fill'), '#FFFFFF');
    assert.strictEqual(t1.style.getPropertyValue('font-weight'), '700');
  }

  // 4. Light モード（明るい nodeBg）では従来通り #1E293B を維持 + styleSequenceDiagram 連携検証
  {
    const { svg, t1, lifeline, msg1, fo, foDiv } = buildSeqSvg();
    const spec = themes.VISUAL_THEMES.japandi;
    sequenceProfile.decorateVisualSequence(svg, 'japandi', spec, 'lt');
    assert.strictEqual(t1.style.getPropertyValue('fill'), '#1E293B');
    assert.strictEqual(lifeline.style.getPropertyValue('stroke'), spec.lifeline);
    assert.strictEqual(msg1.style.getPropertyValue('stroke-dasharray'), '6 4');
    assert.ok(parseFloat(fo.getAttribute('y')) < 50);
    assert.strictEqual(foDiv.style.getPropertyValue('color'), spec.nodeText);
  }

  // 5. visualSpec.nodeBg 未指定（フォールバック #FFFFFF）では暗文字 #1E293B を維持
  {
    const { svg, t1 } = buildSeqSvg();
    sequenceProfile.decorateVisualSequence(svg, 'cards', {
      nodeStroke: '#333', nodeText: '#F1F5F9', lifeline: '#999', activationBg: '#111', activationBorder: '#222', edgeStroke: '#444'
    }, 'fb');
    assert.strictEqual(t1.style.getPropertyValue('fill'), '#1E293B');
  }
});

console.log(`PASS: tests/mermaid-state-and-styles.test.cjs (${testCount} tests)`);
