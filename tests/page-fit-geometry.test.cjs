/**
 * tests/page-fit-geometry.test.cjs
 *
 * ページ組版（src/ts/ui/page-fit-geometry.ts / page-fit-dom.ts / page-fit-split.ts / page-fit.ts）の
 * L1 単体テスト（分岐網羅・境界値・状態遷移・回帰テスト）。
 * 実行: node tests/page-fit-geometry.test.cjs
 */
'use strict';

const assert = require('assert');
const { loadTsModule } = require('./helpers/load-ts.cjs');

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
   最小 DOM スタブ生成ヘルパー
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
    },
    toString: () => Array.from(set).join(' '),
    _set: set
  };
}

function createStyle() {
  const map = new Map();
  return {
    getPropertyValue: name => map.get(name) ?? '',
    setProperty: (name, val) => { map.set(name, String(val)); },
    removeProperty: name => { map.delete(name); },
    get size() { return map.size; },
    _map: map
  };
}

function createMockElement(tagName, opts = {}) {
  const classes = createClassList(opts.classes || []);
  const style = createStyle();
  const attrs = new Map(Object.entries(opts.attrs || {}));
  const dataset = { ...(opts.dataset || {}) };
  let rect = opts.rect || { top: 0, bottom: 100, left: 0, right: 200, width: 200, height: 100 };

  const el = {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    classList: classes,
    get className() { return classes.toString(); },
    set className(val) {
      classes._set.clear();
      String(val || '').split(/\s+/).filter(Boolean).forEach(c => classes._set.add(c));
    },
    style,
    dataset,
    parentElement: null,
    parentNode: null,
    childNodes: [],
    get children() { return this.childNodes.filter(n => n.nodeType === 1); },
    get firstChild() { return this.childNodes[0] || null; },
    get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; },
    get previousElementSibling() {
      if (!this.parentElement) return null;
      const kids = this.parentElement.children;
      const idx = kids.indexOf(this);
      return idx > 0 ? kids[idx - 1] : null;
    },
    get nextElementSibling() {
      if (!this.parentElement) return null;
      const kids = this.parentElement.children;
      const idx = kids.indexOf(this);
      return idx >= 0 && idx + 1 < kids.length ? kids[idx + 1] : null;
    },
    get isConnected() {
      if (opts.connected !== undefined) return opts.connected;
      return this._connected !== false;
    },
    _connected: opts.connected !== false,
    offsetWidth: opts.offsetWidth ?? 992,
    offsetHeight: opts.offsetHeight ?? 620,
    clientWidth: opts.clientWidth ?? 992,
    clientHeight: opts.clientHeight ?? 620,
    clientTop: opts.clientTop ?? 0,
    get textContent() {
      if (opts.textContent !== undefined && this.childNodes.length === 0) return opts.textContent;
      return this.childNodes.map(n => (n.nodeType === 3 ? n.data : n.textContent)).join('');
    },
    set textContent(val) {
      this.childNodes = val ? [createMockText(String(val), this)] : [];
      opts.textContent = undefined;
    },
    getBoundingClientRect: () => ({ ...rect }),
    _setRect: next => { rect = { ...rect, ...next }; },
    getAttribute: name => {
      if (name === 'style') return style._map.size ? 'set' : null;
      return attrs.has(name) ? attrs.get(name) : null;
    },
    setAttribute: (name, val) => { attrs.set(name, String(val)); },
    removeAttribute: name => {
      if (name === 'style') style._map.clear();
      attrs.delete(name);
    },
    appendChild(child) {
      if (child && child._isFragment) {
        for (const c of [...child.childNodes]) this.appendChild(c);
        return child;
      }
      if (child.parentNode && child.parentNode !== this) {
        const idx = child.parentNode.childNodes.indexOf(child);
        if (idx >= 0) child.parentNode.childNodes.splice(idx, 1);
      }
      if (!this.childNodes.includes(child)) this.childNodes.push(child);
      child.parentNode = this;
      child.parentElement = this;
      return child;
    },
    insertBefore(child, ref) {
      if (child.parentNode) {
        const oldIdx = child.parentNode.childNodes.indexOf(child);
        if (oldIdx >= 0) child.parentNode.childNodes.splice(oldIdx, 1);
      }
      const idx = ref ? this.childNodes.indexOf(ref) : -1;
      if (idx >= 0) this.childNodes.splice(idx, 0, child);
      else this.childNodes.push(child);
      child.parentNode = this;
      child.parentElement = this;
      return child;
    },
    after(node) {
      if (!this.parentNode) return;
      const idx = this.parentNode.childNodes.indexOf(this);
      if (idx >= 0) {
        this.parentNode.childNodes.splice(idx + 1, 0, node);
        node.parentNode = this.parentNode;
        node.parentElement = this.parentElement;
      }
    },
    remove() {
      if (this.parentNode) {
        const idx = this.parentNode.childNodes.indexOf(this);
        if (idx >= 0) this.parentNode.childNodes.splice(idx, 1);
        this.parentNode = null;
        this.parentElement = null;
      }
      this._connected = false;
    },
    normalize() {
      const merged = [];
      for (const n of this.childNodes) {
        if (n.nodeType === 3 && merged.length && merged[merged.length - 1].nodeType === 3) {
          merged[merged.length - 1].data += n.data;
        } else {
          merged.push(n);
        }
      }
      this.childNodes = merged;
    },
    cloneNode(deep = false) {
      const clone = createMockElement(this.tagName, {
        classes: Array.from(classes._set),
        dataset: { ...this.dataset },
        attrs: Object.fromEntries(attrs.entries()),
        rect: { ...rect },
        offsetWidth: this.offsetWidth,
        offsetHeight: this.offsetHeight,
        clientWidth: this.clientWidth,
        clientHeight: this.clientHeight
      });
      if (deep) {
        for (const ch of this.childNodes) {
          clone.appendChild(ch.nodeType === 3 ? createMockText(ch.data) : ch.cloneNode(true));
        }
      }
      return clone;
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    matches(sel) {
      return sel.split(',').some(part => matchSimpleSelector(this, part.trim()));
    },
    closest(sel) {
      let cur = this;
      while (cur) {
        if (cur.matches(sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll(sel) {
      const parts = sel.split(',').map(s => s.trim()).filter(Boolean);
      const out = [];
      const seen = new Set();
      for (const part of parts) {
        const matches = querySingleSelector(this, part);
        for (const m of matches) {
          if (!seen.has(m)) { seen.add(m); out.push(m); }
        }
      }
      return out;
    }
  };

  return el;
}

function createMockText(data, parent = null) {
  return {
    nodeType: 3,
    data: String(data),
    parentNode: parent,
    parentElement: parent,
    remove() {
      if (this.parentNode) {
        const idx = this.parentNode.childNodes.indexOf(this);
        if (idx >= 0) this.parentNode.childNodes.splice(idx, 1);
        this.parentNode = null;
        this.parentElement = null;
      }
    }
  };
}

function matchSimpleSelector(el, sel) {
  if (!el || el.nodeType !== 1) return false;
  let rest = sel;
  const notMatch = rest.match(/:not\(([^)]+)\)/);
  if (notMatch) {
    if (matchSimpleSelector(el, notMatch[1].trim())) return false;
    rest = rest.replace(notMatch[0], '');
  }
  const attrMatches = [...rest.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)];
  for (const am of attrMatches) {
    const attrName = am[1];
    const expected = am[2];
    let actual;
    if (attrName.startsWith('data-')) {
      const camel = attrName.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      actual = el.dataset[camel];
    } else {
      actual = el.getAttribute(attrName);
    }
    if (expected === undefined) {
      if (actual === undefined || actual === null) return false;
    } else if (String(actual) !== expected) {
      return false;
    }
    rest = rest.replace(am[0], '');
  }
  const classMatches = [...rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map(m => m[1]);
  for (const cls of classMatches) {
    if (!el.classList.contains(cls)) return false;
  }
  rest = rest.replace(/\.[a-zA-Z0-9_-]+/g, '');
  const tag = rest.trim();
  if (tag && tag !== '*' && el.tagName !== tag.toUpperCase()) return false;
  return true;
}

function querySingleSelector(root, sel) {
  if (sel.startsWith(':scope > ')) {
    const chain = sel.slice(':scope > '.length).split(' > ').map(s => s.trim());
    let cur = [root];
    for (const part of chain) {
      const next = [];
      for (const node of cur) {
        for (const ch of node.children) {
          if (matchSimpleSelector(ch, part)) next.push(ch);
        }
      }
      cur = next;
    }
    return cur;
  }
  const out = [];
  const walk = node => {
    for (const ch of node.children) {
      if (matchSimpleSelector(ch, sel)) out.push(ch);
      walk(ch);
    }
  };
  walk(root);
  return out;
}

/* ==========================================================================
   Part 1: src/ts/ui/page-fit-geometry.ts（純粋計算）
   ========================================================================== */
const geom = loadTsModule('src/ts/ui/page-fit-geometry.ts');

test('stepZoomForLayout: 全用途・全段階と未知レイアウト・境界値のクランプ', () => {
  assert.strictEqual(geom.stepZoomForLayout('slide', 0), 1);
  assert.strictEqual(geom.stepZoomForLayout('slide', 2), 0.93);
  assert.strictEqual(geom.stepZoomForLayout('slide', 3), 0.86);
  assert.strictEqual(geom.stepZoomForLayout('a4-portrait-1col', 2), 0.92);
  assert.strictEqual(geom.stepZoomForLayout('a4-portrait-2col', 3), 0.85);
  assert.strictEqual(geom.stepZoomForLayout('a4-landscape-2col', 3), 0.85);
  // 未知レイアウトは slide にフォールバック
  assert.strictEqual(geom.stepZoomForLayout('unknown', 3), 0.86);
  // 境界値・異常値
  assert.strictEqual(geom.stepZoomForLayout('slide', 99), 0.86);
  assert.strictEqual(geom.stepZoomForLayout('slide', -1), 1);
  assert.strictEqual(geom.stepZoomForLayout('slide', 2.9), 0.93);
  assert.strictEqual(geom.stepZoomForLayout('slide', Number.NaN), 1);
  assert.strictEqual(geom.stepZoomForLayout('slide', Infinity), 1);
});

test('padBottomForLayout: 全用途・境界値のクランプ', () => {
  assert.strictEqual(geom.padBottomForLayout('slide', 0), 32);
  assert.strictEqual(geom.padBottomForLayout('slide', 1), 22);
  assert.strictEqual(geom.padBottomForLayout('a4-landscape-2col', 0), 28);
  assert.strictEqual(geom.padBottomForLayout('a4-landscape-2col', 3), 20);
  assert.strictEqual(geom.padBottomForLayout('unknown', 0), 32);
  assert.strictEqual(geom.padBottomForLayout('slide', -5), 32);
  assert.strictEqual(geom.padBottomForLayout('slide', 50), 22);
  assert.strictEqual(geom.padBottomForLayout('slide', Number.NaN), 32);
});

test('ratioForLayout / parseRatioValue / baseWidthForLayout: 用途別比率と基準幅', () => {
  assert.strictEqual(geom.ratioForLayout(null), null);
  assert.strictEqual(geom.ratioForLayout('scroll'), null);
  assert.strictEqual(geom.ratioForLayout('slide'), '16:10');
  assert.strictEqual(geom.ratioForLayout('a4-portrait-1col'), '10:16');
  assert.strictEqual(geom.ratioForLayout('a4-portrait-2col'), '10:16');
  assert.strictEqual(geom.ratioForLayout('a4-landscape-2col'), '16:10');

  assert.strictEqual(geom.parseRatioValue('16:10'), 1.6);
  assert.strictEqual(geom.parseRatioValue('10:16'), 0.625);
  assert.strictEqual(geom.parseRatioValue('4:3'), 4 / 3);
  assert.strictEqual(geom.parseRatioValue(null), 1.6);
  assert.strictEqual(geom.parseRatioValue(undefined), 1.6);
  assert.strictEqual(geom.parseRatioValue('bad'), 1.6);
  assert.strictEqual(geom.parseRatioValue('0:10'), 1.6);
  assert.strictEqual(geom.parseRatioValue('16:0'), 1.6);
  assert.strictEqual(geom.parseRatioValue('-16:10'), 1.6);
  assert.strictEqual(geom.parseRatioValue('Infinity:10'), 1.6);

  assert.strictEqual(geom.baseWidthForLayout('slide'), 992);
  assert.strictEqual(geom.baseWidthForLayout('a4-portrait-1col'), 760);
  assert.strictEqual(geom.baseWidthForLayout('a4-portrait-2col'), 760);
  assert.strictEqual(geom.baseWidthForLayout('a4-landscape-2col'), 1152);
  assert.strictEqual(geom.baseWidthForLayout('other'), 992);
});

test('isTwoColBookletLayout / isBookletLayout / shouldCenterForLayout / normalizePageScale', () => {
  assert.strictEqual(geom.isTwoColBookletLayout('a4-portrait-2col'), true);
  assert.strictEqual(geom.isTwoColBookletLayout('a4-landscape-2col'), true);
  assert.strictEqual(geom.isTwoColBookletLayout('a4-portrait-1col'), false);
  assert.strictEqual(geom.isTwoColBookletLayout('slide'), false);

  assert.strictEqual(geom.isBookletLayout('a4-portrait-1col'), true);
  assert.strictEqual(geom.isBookletLayout('a4-portrait-2col'), true);
  assert.strictEqual(geom.isBookletLayout('a4-landscape-2col'), true);
  assert.strictEqual(geom.isBookletLayout('slide'), false);
  assert.strictEqual(geom.isBookletLayout('scroll'), false);

  assert.strictEqual(geom.shouldCenterForLayout('a4-portrait-1col', true), true);
  assert.strictEqual(geom.shouldCenterForLayout('a4-portrait-1col', false), false);
  assert.strictEqual(geom.shouldCenterForLayout('slide', false), true);
  assert.strictEqual(geom.shouldCenterForLayout('scroll', false), false);

  assert.strictEqual(geom.normalizePageScale('fit'), 'fit');
  assert.strictEqual(geom.normalizePageScale('width'), 'width');
  assert.strictEqual(geom.normalizePageScale('height'), 'height');
  assert.strictEqual(geom.normalizePageScale('invalid'), 'fit');
  assert.strictEqual(geom.normalizePageScale(null), 'fit');
  assert.strictEqual(geom.normalizePageScale(123), 'fit');
});

test('computePageWidth / computePageLayout: モード別算出・最小幅クランプ・ゼロ/負値ガード', () => {
  // height はマージンを引かない、fit/width は PAGE_VIEW_MARGIN*2 (32px) を引く
  assert.strictEqual(geom.computePageWidth('height', 1.6, 500), 800);
  assert.strictEqual(geom.computePageWidth('fit', 1.6, 500), Math.floor((500 - 32) * 1.6));
  assert.strictEqual(geom.computePageWidth('width', 1.6, 500), Math.floor((500 - 32) * 1.6));
  // 最小幅 240px クランプ
  assert.strictEqual(geom.computePageWidth('fit', 1.6, 40), geom.PAGE_MIN_WIDTH);
  // ゼロ・負値・非有限値
  assert.strictEqual(geom.computePageWidth('fit', 1.6, 0), 0);
  assert.strictEqual(geom.computePageWidth('fit', 1.6, -100), 0);
  assert.strictEqual(geom.computePageWidth('fit', 0, 500), 0);
  assert.strictEqual(geom.computePageWidth('fit', 1.6, Number.NaN), 0);

  assert.deepStrictEqual(geom.computePageLayout(496, 992), { width: 992, scale: 0.5 });
  assert.deepStrictEqual(geom.computePageLayout(0, 992), { width: 992, scale: 1 });
  assert.deepStrictEqual(geom.computePageLayout(500, 0), { width: 0, scale: 1 });
  assert.deepStrictEqual(geom.computePageLayout(-10, 992), { width: 992, scale: 1 });
  assert.deepStrictEqual(geom.computePageLayout(Number.NaN, 992), { width: 992, scale: 1 });
});

test('computePrintZoom: A4 横/縦の倍率計算と offsetHeight===0 等の回帰ガード', () => {
  const mm = 96 / 25.4;
  // 16:10 (992 x 620)
  const expectedLand = Math.min((277 * mm) / 992, (172 * mm) / 620) * 0.995;
  assert.ok(Math.abs(geom.computePrintZoom('16:10', 992, 620) - expectedLand) < 1e-9);
  assert.ok(Math.abs(geom.computePrintZoom(undefined, 992, 620) - expectedLand) < 1e-9);
  // 10:16 (760 x 1216)
  const expectedPort = Math.min((173 * mm) / 760, (276 * mm) / 1216) * 0.995;
  assert.ok(Math.abs(geom.computePrintZoom('10:16', 760, 1216) - expectedPort) < 1e-9);

  // 回帰テスト: offsetHeight === 0 や 0/負値/NaN/Infinity で Infinity/NaN にならず 1 を返す
  assert.strictEqual(geom.computePrintZoom('16:10', 992, 0), 1);
  assert.strictEqual(geom.computePrintZoom('16:10', 0, 620), 1);
  assert.strictEqual(geom.computePrintZoom('16:10', 0, 0), 1);
  assert.strictEqual(geom.computePrintZoom('10:16', -100, 620), 1);
  assert.strictEqual(geom.computePrintZoom('10:16', 760, Number.NaN), 1);
  assert.strictEqual(geom.computePrintZoom('16:10', Infinity, 620), 1);
});

test('estimateStartStep / computeShrinkZoomExtra: 段階見積りと縮小下限・ゼロ除算ガード', () => {
  assert.strictEqual(geom.estimateStartStep(95, 100), 1); // 0.95 >= 0.93
  assert.strictEqual(geom.estimateStartStep(90, 100), 2); // 0.86 <= 0.90 < 0.93
  assert.strictEqual(geom.estimateStartStep(80, 100), 3); // 0.78 <= 0.80 < 0.86
  assert.strictEqual(geom.estimateStartStep(50, 100), geom.STEP_MAX);
  assert.strictEqual(geom.estimateStartStep(100, 0), geom.STEP_MAX);
  assert.strictEqual(geom.estimateStartStep(50, 100, 1.92), 1); // 0.96 >= 0.93

  assert.ok(Math.abs(geom.computeShrinkZoomExtra(1, 500, 1000) - 0.485) < 1e-9);
  assert.strictEqual(geom.computeShrinkZoomExtra(1, 50, 1000), 0.1); // 下限 0.1
  // ゼロ除算・異常値ガード
  assert.strictEqual(geom.computeShrinkZoomExtra(0.8, 500, 0), 0.8);
  assert.strictEqual(geom.computeShrinkZoomExtra(0.8, 0, 1000), 0.1);
  assert.strictEqual(geom.computeShrinkZoomExtra(0, 500, 1000), 0.485);
  assert.ok(Number.isFinite(geom.computeShrinkZoomExtra(Number.NaN, Number.NaN, Number.NaN)));
});

test('computeLineSplitLimit: 行グルーピング・孤立行回避・行間半分加算・境界条件', () => {
  // 4 行構成（各行 height=16, containerHeight=80 => lineH=20, half=2）
  const fourLines = [
    { top: 0, bottom: 16, width: 100, height: 16 },
    { top: 20, bottom: 36, width: 100, height: 16 },
    { top: 40, bottom: 56, width: 100, height: 16 },
    { top: 60, bottom: 76, width: 100, height: 16 }
  ];
  // limit=45: 行 0(16+2=18<=45), 行 1(36+2=38<=45), 行 2(56+2=58>45) => fit=2, 残り 2 >= minLines(2)
  assert.strictEqual(geom.computeLineSplitLimit(fourLines, 80, 45, 2), 36.5);

  // 孤立行防止: limit=70 だと 3 行収まるが残り 1 行 < minLines(2) なので fit=2 にクランプ
  assert.strictEqual(geom.computeLineSplitLimit(fourLines, 80, 70, 2), 36.5);

  // 収まる行数が minLines 未満なら null
  assert.strictEqual(geom.computeLineSplitLimit(fourLines, 80, 30, 2), null);

  // 全体行数が minLines*2 未満（3 行で minLines=2）なら null
  assert.strictEqual(geom.computeLineSplitLimit(fourLines.slice(0, 3), 60, 45, 2), null);

  // minLines=1 の場合は 2 行以上あれば分割可能
  assert.strictEqual(geom.computeLineSplitLimit(fourLines.slice(0, 2), 40, 25, 1), 16.5);

  // 同一行の複数インライン rect・順不同・ゼロサイズ rect の統合とソート
  const inlineRects = [
    { top: 0, bottom: 0, width: 0, height: 0 }, // 無視される
    { top: 40, bottom: 56, width: 50, height: 16 }, // 3 行目（順不同）
    { top: 0, bottom: 16, width: 40, height: 16 }, // 1 行目 前半
    { top: 1, bottom: 15, width: 60, height: 14 }, // 1 行目 後半（同ライン統合）
    { top: 20, bottom: 36, width: 80, height: 16 }, // 2 行目
    { top: 60, bottom: 76, width: 80, height: 16 }, // 4 行目
    { top: 2, bottom: 17, width: 20, height: 15 } // 1 行目への非隣接マージ
  ];
  assert.strictEqual(geom.computeLineSplitLimit(inlineRects, 80, 45, 2), 36.5);
});

test('computeImageFitDimensions: 縮小可否の境界・拡大禁止・scale/zoom 補正', () => {
  // ゼロ寸法 -> null
  assert.strictEqual(geom.computeImageFitDimensions(0, 200, 100, 400, 1, 1), null);
  assert.strictEqual(geom.computeImageFitDimensions(300, 0, 100, 400, 1, 1), null);
  // room = 219 - 100 - 1 = 118 < 200 * 0.6 (120) -> null
  assert.strictEqual(geom.computeImageFitDimensions(300, 200, 100, 219, 1, 1), null);
  // room = 148 - 100 - 1 = 47 < IMAGE_MIN_PX(48) * 1 -> null（高さ 60 の画像で 0.6 倍=36 は満たすが 48px 未満）
  assert.strictEqual(geom.computeImageFitDimensions(100, 60, 100, 148, 1, 1), null);
  // 縮小して収まる（room = 250 - 100 - 0.5 = 149.5, s = 149.5/200。scale=1 換算で常に 1px マージン）
  assert.deepStrictEqual(
    geom.computeImageFitDimensions(400, 200, 100, 250, 0.5, 1),
    { widthPx: Math.floor((400 * (149.5 / 200)) / 0.5), maxHeightPx: Math.floor(149.5 / 0.5) }
  );
  // room >= imgHeight のとき s=1（元サイズより拡大しない）
  assert.deepStrictEqual(
    geom.computeImageFitDimensions(400, 200, 100, 400, 0, 0),
    { widthPx: 400, maxHeightPx: 299 }
  );
});

test('computeFigureMinArea / computeFigureRemainingHeight: 下限保証とゼロ倍率ガード', () => {
  assert.strictEqual(geom.computeFigureMinArea(500, 1, 1), 200);
  assert.strictEqual(geom.computeFigureMinArea(500, 0.5, 0.8), 500);
  // scale/zoom が 0 や NaN でも Infinity にならない
  assert.strictEqual(geom.computeFigureMinArea(500, 0, 1), 200);
  assert.strictEqual(geom.computeFigureMinArea(500, 1, 0), 200);
  assert.strictEqual(geom.computeFigureMinArea(500, Number.NaN, -1), 200);

  // remaining > minArea
  assert.strictEqual(geom.computeFigureRemainingHeight(600, 100, 220, 200, 30, 1, 1, 150), 402);
  // remaining < minArea => minArea にクランプ
  assert.strictEqual(geom.computeFigureRemainingHeight(200, 100, 220, 200, 30, 1, 1, 180), 180);
  // ゼロ倍率でも有限値
  assert.ok(Number.isFinite(geom.computeFigureRemainingHeight(600, 100, 220, 200, 30, 0, 0, 150)));
});

test('computeSplitStartIndex: 図の残り確保・小見出し孤立防止・先頭要素クランプ', () => {
  // 通常要素の分割位置
  assert.strictEqual(geom.computeSplitStartIndex(2, 5, false, 500, 400, 400, false), 2);
  // 図で残り領域 >= 0.4 * bodyH (160) -> 図を残して idx+1 から送る
  assert.strictEqual(geom.computeSplitStartIndex(1, 5, true, 500, 340, 400, false), 2);
  // 図でも残り領域不足 -> 図自体を送る（直前が小見出しなら小見出しごと送る）
  assert.strictEqual(geom.computeSplitStartIndex(2, 5, true, 500, 400, 400, true), 1);
  // 直前が小見出し -> start--
  assert.strictEqual(geom.computeSplitStartIndex(2, 5, false, 500, 400, 400, true), 1);
  // idx=0 かつ複数要素 -> start=1 にクランプ（無限ループ防止）
  assert.strictEqual(geom.computeSplitStartIndex(0, 3, false, 500, 400, 400, false), 1);
  // idx=0 かつ単一要素 -> 分割不可 (0)
  assert.strictEqual(geom.computeSplitStartIndex(0, 1, false, 500, 400, 400, false), 0);
  // idx=1 かつ直前が小見出し -> start-- で 0 になり分割不可
  assert.strictEqual(geom.computeSplitStartIndex(1, 3, false, 500, 400, 400, true), 0);
});

test('mayTuckFit: 追い込み判定の境界値と slabZoom===0 等の回帰ガード', () => {
  // head*2 + body*(recvZoom/slabZoom) <= free*1.05
  // 20*2 + 100*(1/1) = 140 <= 140*1.05 (147)
  assert.strictEqual(geom.mayTuckFit(140, 20, 100, 1, 1), true);
  // 20*2 + 100*(1/0.5) = 240 > 147
  assert.strictEqual(geom.mayTuckFit(140, 20, 100, 1, 0.5), false);
  // 正確な境界: 40 + 107 = 147 <= 140 * 1.05 (147)
  assert.strictEqual(geom.mayTuckFit(140, 20, 107, 1, 1), true);
  assert.strictEqual(geom.mayTuckFit(140, 20, 108, 1, 1), false);

  // 回帰テスト: free <= 0 / zoom <= 0 / NaN / Infinity
  assert.strictEqual(geom.mayTuckFit(0, 20, 50, 1, 1), false);
  assert.strictEqual(geom.mayTuckFit(-10, 20, 50, 1, 1), false);
  assert.strictEqual(geom.mayTuckFit(200, 20, 50, 1, 0), false);
  assert.strictEqual(geom.mayTuckFit(200, 20, 50, 0, 1), false);
  assert.strictEqual(geom.mayTuckFit(200, 20, 50, 1, -1), false);
  assert.strictEqual(geom.mayTuckFit(200, 20, 50, -1, 1), false);
  assert.strictEqual(geom.mayTuckFit(200, 20, 50, Number.NaN, 1), false);
  assert.strictEqual(geom.mayTuckFit(Infinity, 20, 50, 1, 1), false);
});

test('computeViewportDistance: 画面上・画面内・画面下の距離算出', () => {
  assert.strictEqual(geom.computeViewportDistance(-200, -50, 800), 50);
  assert.strictEqual(geom.computeViewportDistance(950, 1200, 800), 150);
  assert.strictEqual(geom.computeViewportDistance(-10, 100, 800), 0);
  assert.strictEqual(geom.computeViewportDistance(200, 600, 800), 0);
  assert.strictEqual(geom.computeViewportDistance(700, 900, 800), 0);
});

/* ==========================================================================
   Part 2: src/ts/ui/page-fit-dom.ts（DOM スタブ上の状態遷移・回帰検証）
   ========================================================================== */
function setupMockEnv(layout = 'slide', ratio = '16:10') {
  const rootEl = createMockElement('html', {
    dataset: { visualLayout: layout, pageRatio: ratio }
  });
  const doc = {
    documentElement: rootEl,
    _byId: new Map(),
    getElementById: id => doc._byId.get(id) || null,
    querySelector: () => null,
    createElement: tag => createMockElement(tag),
    dispatchEvent: () => true
  };
  const win = {
    innerHeight: 800,
    addEventListener: () => {}
  };
  return { rootEl, doc, win };
}

test('page-fit-dom: zoomOf の --page-zoom-extra: 0/空白/負値/NaN 回帰テスト', () => {
  const { doc, win } = setupMockEnv('slide', '16:10');
  const pfDom = loadTsModule('src/ts/ui/page-fit-dom.ts', {
    globals: { document: doc, window: win }
  });

  const page = createMockElement('section', { classes: ['exhibition-slab'], dataset: { fitStep: '2' } });
  // 未設定: stepZoom('slide', 2) = 0.93 * 1
  assert.strictEqual(pfDom.zoomOf(page), 0.93);
  // 正常な縮小係数
  page.style.setProperty('--page-zoom-extra', '0.5');
  assert.ok(Math.abs(pfDom.zoomOf(page) - 0.465) < 1e-9);
  // 回帰: '0' は truthy 文字列だが 0 を返さず 1 にフォールバックする
  page.style.setProperty('--page-zoom-extra', '0');
  assert.strictEqual(pfDom.zoomOf(page), 0.93);
  assert.ok(pfDom.zoomOf(page) > 0);
  // 空白・負値・NaN も安全に 1 にフォールバック
  page.style.setProperty('--page-zoom-extra', '   ');
  assert.strictEqual(pfDom.zoomOf(page), 0.93);
  page.style.setProperty('--page-zoom-extra', '-0.5');
  assert.strictEqual(pfDom.zoomOf(page), 0.93);
  page.style.setProperty('--page-zoom-extra', 'not-a-number');
  assert.strictEqual(pfDom.zoomOf(page), 0.93);
});

test('page-fit-dom: pageScale パスキャッシュ状態遷移とゼロ幅ガード', () => {
  const { doc, win } = setupMockEnv('slide', '16:10');
  const pfDom = loadTsModule('src/ts/ui/page-fit-dom.ts', {
    globals: { document: doc, window: win }
  });

  const p1 = createMockElement('section', {
    classes: ['exhibition-slab'],
    offsetWidth: 1000,
    rect: { top: 0, bottom: 500, width: 500, height: 500 }
  });
  const p2 = createMockElement('section', {
    classes: ['exhibition-slab'],
    offsetWidth: 1000,
    rect: { top: 0, bottom: 500, width: 800, height: 500 }
  });
  const tucked = createMockElement('section', {
    classes: ['exhibition-slab', 'is-pf-tucked'],
    offsetWidth: 1000,
    rect: { top: 0, bottom: 200, width: 250, height: 200 }
  });

  pfDom.beginPageScalePass();
  assert.strictEqual(pfDom.pageScale(p1), 0.5);
  // パス中は 2 枚目の通常ページもキャッシュ値 0.5 を返す
  assert.strictEqual(pfDom.pageScale(p2), 0.5);
  // 追い込み章（is-pf-tucked）はキャッシュを使わず実測する
  assert.strictEqual(pfDom.pageScale(tucked), 0.25);
  // リセット後は再計測される
  pfDom.resetPassPageScale();
  assert.strictEqual(pfDom.pageScale(p2), 0.8);
  pfDom.endPageScalePass();
  assert.strictEqual(pfDom.pageScale(p1), 0.5);

  // offsetWidth=0 や rect.width=0 でも 0 ではなく 1 を返す（ゼロ除算防止）
  const zeroRect = createMockElement('section', {
    classes: ['exhibition-slab'],
    offsetWidth: 1000,
    rect: { top: 0, bottom: 0, width: 0, height: 0 }
  });
  assert.strictEqual(pfDom.pageScale(zeroRect), 1);
});

test('page-fit-dom: 続きページ連鎖・isBodyChild・soleImage・fullCodeText・スクロールアンカー', () => {
  const { doc, win } = setupMockEnv('a4-portrait-1col', '10:16');
  const pfDom = loadTsModule('src/ts/ui/page-fit-dom.ts', {
    globals: { document: doc, window: win }
  });

  const wrap = createMockElement('div', { classes: ['exhibition-wrap'] });
  const p1 = createMockElement('section', { classes: ['exhibition-slab'], offsetWidth: 760, rect: { top: -100, bottom: 100, width: 380, height: 200 } });
  const p2 = createMockElement('section', { classes: ['exhibition-slab', 'is-continuation'], offsetWidth: 760, rect: { top: 100, bottom: 300, width: 380, height: 200 } });
  const p3 = createMockElement('section', { classes: ['exhibition-slab', 'is-continuation'], offsetWidth: 760, rect: { top: 300, bottom: 500, width: 380, height: 200 } });
  const p4 = createMockElement('section', { classes: ['exhibition-slab'], offsetWidth: 760, rect: { top: 500, bottom: 700, width: 380, height: 200 } });
  wrap.appendChild(p1);
  wrap.appendChild(p2);
  wrap.appendChild(p3);
  wrap.appendChild(p4);

  assert.strictEqual(pfDom.firstPageOf(p3), p1);
  assert.deepStrictEqual(pfDom.continuationsOf(p1), [p2, p3]);
  assert.deepStrictEqual(pfDom.continuationsOf(p4), []);

  // isBodyChild
  assert.strictEqual(pfDom.isBodyChild(createMockElement('h2')), false);
  assert.strictEqual(pfDom.isBodyChild(createMockElement('div', { classes: ['slab-actions'] })), false);
  assert.strictEqual(pfDom.isBodyChild(createMockElement('p')), true);

  // soleImage
  const img = createMockElement('img');
  assert.strictEqual(pfDom.soleImage(img), img);
  const pWithImg = createMockElement('p');
  pWithImg.appendChild(createMockElement('img'));
  assert.ok(pfDom.soleImage(pWithImg) !== null);
  const pWithTextAndImg = createMockElement('p');
  pWithTextAndImg.appendChild(createMockText('caption'));
  pWithTextAndImg.appendChild(createMockElement('img'));
  assert.strictEqual(pfDom.soleImage(pWithTextAndImg), null);

  // fullCodeText: 分割された 3 つの <pre> を元の順序で結合
  const pre1 = createMockElement('pre', { dataset: { pfId: '10' } });
  const c1 = createMockElement('code'); c1.textContent = 'line1\n'; pre1.appendChild(c1);
  const pre2 = createMockElement('pre', { dataset: { pfId: '11', pfSplit: '10' } });
  const c2 = createMockElement('code'); c2.textContent = 'line2\n'; pre2.appendChild(c2);
  const pre3 = createMockElement('pre', { dataset: { pfSplit: '11' } });
  const c3 = createMockElement('code'); c3.textContent = 'line3'; pre3.appendChild(c3);
  p1.appendChild(pre1); p2.appendChild(pre2); p3.appendChild(pre3);
  assert.strictEqual(pfDom.fullCodeText(pre2), 'line1\nline2\nline3');

  // captureScrollAnchor / restoreScrollAnchor
  const scroller = createMockElement('div', { rect: { top: 50, bottom: 650, width: 800, height: 600 } });
  scroller.scrollTop = 200;
  doc._byId.set('preview-scroll', scroller);
  const anchor = pfDom.captureScrollAnchor(wrap);
  assert.ok(anchor !== null);
  assert.strictEqual(anchor.page, p1); // p1.bottom=100 > top=50
  // ページが下へ 40px ずれたら scrollTop も +40 補正される
  p1._setRect({ top: -60, bottom: 140 });
  pfDom.restoreScrollAnchor(anchor);
  assert.strictEqual(scroller.scrollTop, 240);
});

/* ==========================================================================
   Part 3: src/ts/ui/page-fit-split.ts（PRE 分割バグ回帰・分割/復元ロジック）
   ========================================================================== */
function createRangeStub(charBottomFn) {
  let targetNode = null;
  let startOffset = 0;
  let endNode = null;
  let endOffset = 0;
  const recorded = { setStartCalls: [] };
  const range = {
    _recorded: recorded,
    selectNodeContents(node) {
      targetNode = node;
      startOffset = 0;
      endNode = node;
      endOffset = node.nodeType === 3 ? node.data.length : node.childNodes.length;
    },
    setStart(node, offset) {
      targetNode = node;
      startOffset = offset;
      recorded.setStartCalls.push({ node, offset });
    },
    setEnd(node, offset) {
      endNode = node;
      endOffset = offset;
    },
    getBoundingClientRect() {
      if (targetNode && targetNode.nodeType === 3) {
        if (endOffset - startOffset === 1) {
          const b = charBottomFn(targetNode, startOffset);
          return { top: b - 16, bottom: b, width: 8, height: 16 };
        }
        let maxB = -Infinity;
        for (let i = startOffset; i < endOffset; i++) {
          const b = charBottomFn(targetNode, i);
          if (b > maxB) maxB = b;
        }
        return maxB === -Infinity ? { top: 0, bottom: 0, width: 0, height: 0 } : { top: 0, bottom: maxB, width: 100, height: maxB };
      }
      return { top: 0, bottom: 0, width: 0, height: 0 };
    },
    getClientRects() {
      return [];
    },
    extractContents() {
      const frag = { _isFragment: true, childNodes: [], get firstChild() { return this.childNodes[0] || null; } };
      // targetNode 以降をホストから切り出す最小実装
      const host = endNode;
      const tailText = targetNode.data.slice(startOffset);
      targetNode.data = targetNode.data.slice(0, startOffset);
      if (tailText.length > 0) {
        frag.childNodes.push(createMockText(tailText));
      }
      // targetNode より後の兄弟ノードも移動
      let cur = targetNode;
      while (cur && cur.parentNode && cur.parentNode !== host) cur = cur.parentNode;
      const idx = host.childNodes.indexOf(cur);
      if (idx >= 0) {
        const after = host.childNodes.splice(idx + 1);
        for (const n of after) frag.childNodes.push(n);
      }
      return frag;
    }
  };
  return range;
}

function createTreeWalkerStub(root) {
  const texts = [];
  const collect = n => {
    for (const ch of n.childNodes) {
      if (ch.nodeType === 3) texts.push(ch);
      else if (ch.nodeType === 1) collect(ch);
    }
  };
  collect(root);
  let pos = 0;
  return {
    nextNode: () => (pos < texts.length ? texts[pos++] : null)
  };
}

test('page-fit-split: PRE 分割で lo===0 かつ先頭文字が改行のとき index 0 で分割される（回帰）', () => {
  const { doc, win } = setupMockEnv('slide', '16:10');
  let lastRange = null;
  const charBottomMap = new Map();
  doc.createTreeWalker = root => createTreeWalkerStub(root);
  doc.createRange = () => {
    lastRange = createRangeStub((node, i) => charBottomMap.get(node)(i));
    return lastRange;
  };
  const pfSplit = loadTsModule('src/ts/ui/page-fit-split.ts', {
    globals: { document: doc, window: win, NodeFilter: { SHOW_TEXT: 4 } }
  });

  // <pre><code><span>const a = 1;</span>\nconst b = 2;\n</code></pre>
  const pre = createMockElement('pre', { rect: { top: 100, bottom: 260, width: 500, height: 160 } });
  const code = createMockElement('code');
  const span = createMockElement('span');
  const t1 = createMockText('const a = 1;');
  const t2 = createMockText('\nconst b = 2;\n');
  span.appendChild(t1);
  code.appendChild(span);
  code.appendChild(t2);
  pre.appendChild(code);

  // t1 は limit(200) 内に収まり、t2 の先頭文字 '\n'（index 0）から既に limit を超えている
  charBottomMap.set(t1, () => 180);
  charBottomMap.set(t2, () => 220);

  const target = createMockElement('section', { classes: ['exhibition-slab', 'is-continuation'] });
  const didSplit = pfSplit.splitIn([pre], 200, target, 300, false);
  assert.strictEqual(didSplit, true);
  // 旧バグでは lastIndexOf('\n', -1) === 0 => lo=1 となり '\n' が前ページに残っていた
  assert.strictEqual(t2.data, '', 'あふれた先頭改行が前ページに残らないこと');
  const clonedPre = target.querySelector('pre');
  assert.ok(clonedPre !== null);
  assert.strictEqual(clonedPre.querySelector('code').textContent, '\nconst b = 2;\n');
  // setStart が offset=0 で呼ばれたことを確認
  const extractStart = lastRange._recorded.setStartCalls[lastRange._recorded.setStartCalls.length - 1];
  assert.strictEqual(extractStart.node, t2);
  assert.strictEqual(extractStart.offset, 0);
});

test('page-fit-split: PRE 分割で途中行があふれるときは直前の改行位置（行頭）に揃える', () => {
  const { doc, win } = setupMockEnv('slide', '16:10');
  const charBottomMap = new Map();
  doc.createTreeWalker = root => createTreeWalkerStub(root);
  doc.createRange = () => createRangeStub((node, i) => charBottomMap.get(node)(i));
  const pfSplit = loadTsModule('src/ts/ui/page-fit-split.ts', {
    globals: { document: doc, window: win, NodeFilter: { SHOW_TEXT: 4 } }
  });

  const pre = createMockElement('pre', { rect: { top: 100, bottom: 260, width: 500, height: 160 } });
  const code = createMockElement('code');
  const t = createMockText('line1\nline2\nline3');
  code.appendChild(t);
  pre.appendChild(code);

  // line1 (0..5) は 150、line2 (6..11) の途中 '2'(idx=10) で limit=200 を超えるケース
  charBottomMap.set(t, i => (i < 10 ? 180 : 220));

  const target = createMockElement('section', { classes: ['exhibition-slab', 'is-continuation'] });
  const didSplit = pfSplit.splitIn([pre], 200, target, 300, false);
  assert.strictEqual(didSplit, true);
  assert.strictEqual(t.data, 'line1\n');
  assert.strictEqual(target.querySelector('pre').querySelector('code').textContent, 'line2\nline3');
});

test('page-fit-split: splitIn の小見出し孤立回避・shrinkToFit 下限・finalizeGroup・mergeNode', () => {
  const { doc, win } = setupMockEnv('slide', '16:10');
  const pfSplit = loadTsModule('src/ts/ui/page-fit-split.ts', {
    globals: { document: doc, window: win, NodeFilter: { SHOW_TEXT: 4 } }
  });

  // splitIn: 小見出し H3 + あふれる div -> H3 ごと次ページへ送る
  const p0 = createMockElement('div', { rect: { top: 0, bottom: 100, width: 400, height: 100 } });
  const h3 = createMockElement('h3', { rect: { top: 110, bottom: 140, width: 400, height: 30 } });
  const block = createMockElement('div', { rect: { top: 150, bottom: 250, width: 400, height: 100 } });
  const target = createMockElement('section', { classes: ['exhibition-slab', 'is-continuation'] });
  assert.strictEqual(pfSplit.splitIn([p0, h3, block], 145, target, 300, false), true);
  assert.deepStrictEqual(target.children, [h3, block]);

  // shrinkToFit: 4 ラウンド以内に縮小して 0.1 下限で停止
  const page = createMockElement('section', {
    classes: ['exhibition-slab'],
    offsetWidth: 992,
    clientHeight: 200,
    rect: { top: 0, bottom: 200, width: 992, height: 200 }
  });
  const tall = createMockElement('div', { rect: { top: 50, bottom: 5000, width: 800, height: 4950 } });
  page.appendChild(tall);
  pfSplit.shrinkToFit(page);
  assert.strictEqual(page.style.getPropertyValue('--page-zoom-extra'), '0.1000');

  // finalizeGroup: ページ番号・ピル・続き表記・脚注の最終ページ移動
  const g1 = createMockElement('section', { classes: ['exhibition-slab'] });
  const h2_1 = createMockElement('h2'); g1.appendChild(h2_1);
  const fn = createMockElement('div', { classes: ['lucivo-footnotes'] }); g1.appendChild(fn);
  const g2 = createMockElement('section', { classes: ['exhibition-slab', 'is-continuation'] });
  const h2_2 = createMockElement('h2'); g2.appendChild(h2_2);
  const actions = createMockElement('div', { classes: ['slab-actions'] }); g2.appendChild(actions);
  pfSplit.addPill(g1);
  pfSplit.addPill(g2);
  pfSplit.finalizeGroup([g1, g2]);
  assert.strictEqual(g1.dataset.pageNo, '1');
  assert.strictEqual(g2.dataset.pageNo, '2');
  assert.strictEqual(g1.dataset.pageCount, '2');
  assert.strictEqual(h2_1.querySelector('.page-no-pill').textContent, '1 / 2');
  assert.strictEqual(h2_2.querySelector('.page-no-pill').textContent, '2 / 2');
  assert.ok(g1.querySelector(':scope > .page-continued') !== null);
  assert.strictEqual(g2.querySelector(':scope > .page-continued'), null);
  assert.strictEqual(fn.parentElement, g2, '脚注は最終ページへ移動すること');
  assert.strictEqual(g2.children[g2.children.length - 1], actions, '脚注は .slab-actions の前に挿入されること');

  // mergeNode: pfDrop 破棄・pfSplit 結合
  const wrap = createMockElement('div');
  const origP = createMockElement('p', { dataset: { pfId: '42' } });
  origP.appendChild(createMockText('Hello '));
  wrap.appendChild(origP);
  const dropEl = createMockElement('thead', { dataset: { pfDrop: '1' } });
  const splitP = createMockElement('p', { dataset: { pfSplit: '42' } });
  splitP.appendChild(createMockText('World'));
  const aliases = new Map();
  pfSplit.mergeNode(dropEl, wrap, wrap, aliases);
  pfSplit.mergeNode(splitP, wrap, wrap, aliases);
  assert.strictEqual(origP.textContent, 'Hello World');
  assert.strictEqual(wrap.children.includes(dropEl), false);
});

test('page-fit: updatePageSize は offsetHeight===0 を無視し正の高さでのみ --page-print-zoom を設定する（回帰）', () => {
  const { rootEl, doc, win } = setupMockEnv('slide', '16:10');
  // is-stage-show により effectiveLayout() === 'slide'（isPageBoxActive() === true）を強制
  rootEl.classList.add('is-stage-show');
  const host = createMockElement('div');
  const wrap = createMockElement('div', { classes: ['exhibition-wrap'], clientWidth: 992 });
  const slab = createMockElement('section', {
    classes: ['exhibition-slab'],
    offsetWidth: 992,
    offsetHeight: 0,
    rect: { top: 0, bottom: 0, width: 992, height: 0 }
  });
  wrap.appendChild(slab);
  host.appendChild(wrap);
  doc.querySelector = sel => (sel === '#visual-stage-container .exhibition-wrap' ? wrap : null);
  doc.fonts = null;
  win.requestAnimationFrame = () => 1;
  win.cancelAnimationFrame = () => {};
  win.CustomEvent = class CustomEvent {
    constructor(type) { this.type = type; }
  };

  const pf = loadTsModule('src/ts/ui/page-fit.ts', {
    globals: {
      document: doc,
      window: win,
      CustomEvent: win.CustomEvent,
      requestAnimationFrame: win.requestAnimationFrame,
      cancelAnimationFrame: win.cancelAnimationFrame,
      performance: { now: () => 0 }
    }
  });

  pf.requestPageFit('all');
  pf.flushPageFit();
  assert.strictEqual(pf.isPageBoxActive(), true);
  assert.strictEqual(host.style.getPropertyValue('--page-print-zoom'), '', 'offsetHeight===0 では --page-print-zoom を設定しないこと');
  assert.notStrictEqual(host.style.getPropertyValue('--page-height'), '0px', 'offsetHeight===0 では --page-height: 0px を書き込まないこと');

  // 正の高さになった後は有限な倍率と --page-height が書き込まれる
  slab.offsetHeight = 620;
  slab._setRect({ top: 0, bottom: 620, width: 992, height: 620 });
  pf.requestPageFit('all');
  pf.flushPageFit();
  const zoomVal = Number(host.style.getPropertyValue('--page-print-zoom'));
  assert.ok(Number.isFinite(zoomVal) && zoomVal > 0, `有限かつ正の --page-print-zoom が設定されること (got ${zoomVal})`);
  assert.strictEqual(host.style.getPropertyValue('--page-height'), '620px');
});

test('splitIn: 低倍率（0.36）でもレイアウト座標 0.7px 超過の要素を等倍と同様に次ページへ送る（#609 回帰）', () => {
  const { doc } = setupMockEnv('slide', '16:10');
  const pfSplit = loadTsModule('src/ts/ui/page-fit-split.ts', { globals: { document: doc } });

  const runWithScale = (scale) => {
    const limit = 597 * scale;
    const bodyH = 500 * scale;
    const target = createMockElement('section');
    const item1 = createMockElement('div', {
      rect: { top: 100 * scale, bottom: 549.86 * scale, width: 920 * scale, height: 449.86 * scale }
    });
    const item2 = createMockElement('div', {
      rect: { top: 549.86 * scale, bottom: 597.7 * scale, width: 920 * scale, height: 47.84 * scale }
    });
    const moved = pfSplit.splitIn([item1, item2], limit, target, bodyH, false, scale);
    return { moved, movedCount: target.children.length };
  };

  const at1 = runWithScale(1);
  const atMobile = runWithScale(0.36);
  assert.strictEqual(at1.moved, true, '等倍では 0.7px 超過要素が分割されること');
  assert.strictEqual(at1.movedCount, 1);
  assert.deepStrictEqual(atMobile, at1, '倍率 0.36 でも等倍と同一の分割結果になること');
});

test('page-fit-geometry: computeLineSplitLimit / computeImageFitDimensions は scale に応じて端数補正を連動する（#609 回帰）', () => {
  const geo = loadTsModule('src/ts/ui/page-fit-geometry.ts');
  const scale = 0.36;
  const rects = [0, 1, 2, 3].map(i => ({
    top: (i * 20) * scale,
    bottom: (i * 20 + 16) * scale,
    width: 100 * scale,
    height: 16 * scale
  }));
  const lim1 = geo.computeLineSplitLimit(
    [0, 1, 2, 3].map(i => ({ top: i * 20, bottom: i * 20 + 16, width: 100, height: 16 })),
    80,
    45,
    2,
    1
  );
  const limS = geo.computeLineSplitLimit(rects, 80 * scale, 45 * scale, 2, scale);
  assert.ok(lim1 !== null && limS !== null);
  assert.ok(Math.abs(limS - lim1 * scale) < 1e-6, `computeLineSplitLimit が scale に対して線形であること (${limS} vs ${lim1 * scale})`);

  const img1 = geo.computeImageFitDimensions(400, 300, 100, 340, 1, 1);
  const imgS = geo.computeImageFitDimensions(400 * scale, 300 * scale, 100 * scale, 340 * scale, scale, 1);
  assert.deepStrictEqual(imgS, img1, 'computeImageFitDimensions が scale によらず同一寸法を返すこと');
});

console.log(`PASS: tests/page-fit-geometry.test.cjs (${testCount} tests)`);
