/**
 * tests/mermaid-layout.test.cjs
 *
 * 図表4軸直交コア（info-string / registry）および Mermaid 手動レイアウト共通基盤
 * （persistence / geometry）の単体テスト
 * （FR-MERMAID-011, ARC-MERMAID-007〜008, DD-MERMAID-100〜104, TC-MERMAID-074）。
 * 実行: node tests/mermaid-layout.test.cjs
 */
'use strict';

const assert = require('assert');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');

function loadTsModule(relPath) {
  const built = esbuild.buildSync({
    entryPoints: [path.join(ROOT, relPath)],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false
  });
  const code = built.outputFiles[0].text;
  const mod = { exports: {} };
  const fn = new Function('module', 'exports', 'require', code);
  fn(mod, mod.exports, require);
  return mod.exports;
}

const { parseFenceInfoString, parseMermaidInfoString } = loadTsModule('src/ts/diagram/core/info-string.ts');
const { detectDiagramBlock } = loadTsModule('src/ts/diagram/core/registry.ts');
const {
  deriveLucivoLayoutFileName,
  parseInlineLayoutComment,
  upsertInlineLayoutComment,
  parseExternalLayoutBundle,
  parseExternalLayoutJson,
  serializeExternalLayoutBundle,
  serializeExternalLayoutJson,
  replaceMermaidBlockInMarkdown
} = loadTsModule('src/ts/diagram/layout-core/persistence.ts');
const {
  parseSvgTranslate,
  replaceSvgTranslate,
  clipPointToNodeBoundary,
  computeEdgePoints,
  computeEdgePointsWithWaypoints,
  serializeEdgePath,
  pointAlongPath,
  computeClusterBoundingRect
} = loadTsModule('src/ts/diagram/layout-core/geometry.ts');

function runTests() {
  // 1. info-string 解析（軸1: DD-MERMAID-100）
  {
    const parsed = parseFenceInfoString('mermaid layout=./arch.layout.json id=flow-main');
    assert.strictEqual(parsed.lang, 'mermaid');
    assert.strictEqual(parsed.attrs.layout, './arch.layout.json');
    assert.strictEqual(parsed.attrs.id, 'flow-main');

    const quoted = parseMermaidInfoString('mermaid layout="./dir with space/a.layout.json" id="er-1"');
    assert.strictEqual(quoted.layoutPath, './dir with space/a.layout.json');
    assert.strictEqual(quoted.diagramId, 'er-1');

    const plain = parseMermaidInfoString('mermaid');
    assert.strictEqual(plain.layoutPath, undefined);
    assert.strictEqual(plain.diagramId, undefined);
  }

  // 2. レジストリ検出（軸1・軸4: ARC-MERMAID-007）
  {
    const m = detectDiagramBlock('mermaid layout=demo.layout.json id=d1', 'flowchart TD\n  A --> B');
    assert.ok(m);
    assert.strictEqual(m.kind, 'mermaid');
    assert.strictEqual(m.meta.layoutPath, 'demo.layout.json');
    assert.strictEqual(m.meta.diagramId, 'd1');

    const g = detectDiagramBlock('mermaid', 'gitGraph\n  commit');
    assert.ok(g);
    assert.strictEqual(g.kind, 'gitgraph');

    const gc = detectDiagramBlock('bash git-graph', 'git commit -m "init"');
    assert.ok(gc);
    assert.strictEqual(gc.kind, 'gitgraph');
    assert.strictEqual(gc.meta.gitGraphMode, 'commands');

    const plainCode = detectDiagramBlock('bash', 'echo hello');
    assert.strictEqual(plainCode, null);
  }

  // 3. インラインレイアウトコメント往復・安全フォールバック（DD-MERMAID-104）
  {
    const base = 'flowchart TD\n  A[開始] --> B[処理]';
    const layout = { v: 1, diagram: 'flowchart', nodes: { A: { x: 100.25, y: 40.76 }, B: { x: 260, y: 120 } } };
    const updated = upsertInlineLayoutComment(base, layout);
    assert.ok(updated.includes('%% lucivo-layout:'));
    const restored = parseInlineLayoutComment(updated);
    assert.deepStrictEqual(restored, {
      v: 1,
      diagram: 'flowchart',
      nodes: { A: { x: 100.3, y: 40.8 }, B: { x: 260, y: 120 } }
    });

    // 再上書きしても重複コメントができないこと
    const updated2 = upsertInlineLayoutComment(updated, { v: 1, diagram: 'flowchart', nodes: { A: { x: 50, y: 50 } } });
    assert.strictEqual((updated2.match(/%% lucivo-layout:/g) || []).length, 1);

    // null 指定でコメントを綺麗に除去できること
    const cleared = upsertInlineLayoutComment(updated2, null);
    assert.strictEqual(cleared, base);

    // 不正 JSON コメントでは例外を出さず null を返すこと
    assert.strictEqual(parseInlineLayoutComment('flowchart TD\n  A --> B\n%% lucivo-layout: {broken'), null);
  }

  // 4. 外部サイドカー JSON 解析・命名規則・複数図バンドル（DD-MERMAID-104）
  {
    assert.strictEqual(deriveLucivoLayoutFileName('architecture.md'), 'architecture.lucivo-layout.json');
    assert.strictEqual(deriveLucivoLayoutFileName('docs/design.markdown'), 'design.lucivo-layout.json');
    assert.strictEqual(deriveLucivoLayoutFileName(''), 'untitled.lucivo-layout.json');
    assert.strictEqual(deriveLucivoLayoutFileName(undefined), 'untitled.lucivo-layout.json');

    const single = serializeExternalLayoutJson({ v: 1, diagram: 'er', nodes: { USER: { x: 10, y: 20 } } });
    assert.deepStrictEqual(parseExternalLayoutJson(single), { v: 1, diagram: 'er', nodes: { USER: { x: 10, y: 20 } } });

    const multiJson = serializeExternalLayoutBundle({
      'diagram-1': { v: 1, diagram: 'state', nodes: { Idle: { x: 10, y: 20 } } },
      'diagram-0': { v: 1, diagram: 'flowchart', nodes: { A: { x: 30, y: 40 } } }
    });
    const parsedBundle = parseExternalLayoutBundle(multiJson);
    assert.deepStrictEqual(Object.keys(parsedBundle), ['diagram-0', 'diagram-1']);
    assert.deepStrictEqual(parseExternalLayoutJson(multiJson, 'diagram-0'), { v: 1, diagram: 'flowchart', nodes: { A: { x: 30, y: 40 } } });
    assert.deepStrictEqual(parseExternalLayoutJson(multiJson, 'diagram-1'), { v: 1, diagram: 'state', nodes: { Idle: { x: 10, y: 20 } } });

    const bundle = serializeExternalLayoutJson({ v: 1, diagram: 'class', nodes: { Order: { x: 30, y: 40 } } }, 'cls-1');
    assert.deepStrictEqual(parseExternalLayoutJson(bundle, 'cls-1'), { v: 1, diagram: 'class', nodes: { Order: { x: 30, y: 40 } } });
    assert.strictEqual(parseExternalLayoutJson(bundle, 'unknown-id'), null);
    assert.strictEqual(parseExternalLayoutJson('{invalid json'), null);
    assert.deepStrictEqual(parseExternalLayoutBundle('{invalid json'), {});
  }

  // 5. Markdown 内対象 Mermaid ブロックのみの安全置換（他ブロック保持・CRLF 維持）
  {
    const md = [
      '# Title',
      '',
      '```mermaid',
      'flowchart TD',
      '  A --> B',
      '```',
      '',
      '```mermaid',
      'flowchart LR',
      '  X --> Y',
      '```'
    ].join('\r\n');
    const res = replaceMermaidBlockInMarkdown(md, 'flowchart TD\n  A --> B', 'flowchart TD\n  A --> B\n%% lucivo-layout: {"v":1,"nodes":{"A":{"x":10,"y":20}}}');
    assert.strictEqual(res.replaced, true);
    assert.ok(res.nextMarkdown.includes('%% lucivo-layout: {"v":1,"nodes":{"A":{"x":10,"y":20}}}'));
    assert.ok(res.nextMarkdown.includes('X --> Y'), '別ブロックは変更されない');
    assert.ok(res.nextMarkdown.includes('\r\n'), '元の改行コード CRLF が維持される');

    // 存在しないブロックは replaced: false を返す
    const notFound = replaceMermaidBlockInMarkdown(md, 'flowchart TD\n  NOT_FOUND --> Z', 'flowchart TD\n  Z --> Z');
    assert.strictEqual(notFound.replaced, false);
    assert.strictEqual(notFound.nextMarkdown, md);
  }

  // 6. 形状別外周クリップ（rect / diamond / circle）とエッジ再配線（DD-MERMAID-103）
  {
    const rect = { x: 0, y: 0, width: 100, height: 60 }; // center (50, 30)
    const pRect = clipPointToNodeBoundary(rect, 'rect', { x: 150, y: 30 });
    assert.deepStrictEqual(pRect, { x: 100, y: 30 });

    // ひし形: 右下45度方向では外周上 |dx|/50 + |dy|/30 = 1 を満たす
    const pDiamond = clipPointToNodeBoundary(rect, 'diamond', { x: 100, y: 60 });
    const normDiamond = Math.abs(pDiamond.x - 50) / 50 + Math.abs(pDiamond.y - 30) / 30;
    assert.ok(Math.abs(normDiamond - 1) < 0.05, `diamond boundary mismatch: ${JSON.stringify(pDiamond)}`);

    // 円: (dx/r)^2 + (dy/r)^2 = 1
    const circle = { x: 0, y: 0, width: 100, height: 100 };
    const pCircle = clipPointToNodeBoundary(circle, 'circle', { x: 150, y: 150 });
    const dist = Math.hypot(pCircle.x - 50, pCircle.y - 50);
    assert.ok(Math.abs(dist - 50) < 0.5, `circle boundary mismatch: ${JSON.stringify(pCircle)}`);

    // step / smooth / straight 経路算出
    const src = { x: 0, y: 0, width: 100, height: 50 };
    const dst = { x: 220, y: 120, width: 100, height: 50 };

    const straightPts = computeEdgePoints(src, 'rect', dst, 'rect', 'straight');
    assert.strictEqual(straightPts.length, 2);
    assert.ok(serializeEdgePath(straightPts, 'straight').startsWith('M'));

    const smoothPts = computeEdgePoints(src, 'rect', dst, 'rect', 'smooth');
    assert.ok(smoothPts.length >= 2);
    assert.ok(serializeEdgePath(smoothPts, 'smooth').includes('C'));

    const stepPts = computeEdgePoints(src, 'rect', dst, 'rect', 'step');
    assert.ok(stepPts.length >= 3);
    const mid = pointAlongPath(stepPts, 0.5);
    assert.ok(Number.isFinite(mid.x) && Number.isFinite(mid.y));

    // classDiagram の直角（forceVerticalEnds: true）では始点・終点区間が垂直（dx = 0）
    const classPts = computeEdgePoints(src, 'rect', dst, 'rect', 'step', { forceVerticalEnds: true });
    assert.ok(classPts.length >= 4);
    assert.strictEqual(classPts[0].x, classPts[1].x, 'クラス図 step の始点区間は垂直であること');
    assert.strictEqual(classPts[classPts.length - 1].x, classPts[classPts.length - 2].x, 'クラス図 step の終点区間は垂直であること');

    // 手動経由点（waypoints）付き配線: straight / smooth（多点 Catmull-Rom）/ step / classDiagram 垂直端点
    const wps = [{ x: 140, y: 10 }, { x: 200, y: 90 }];
    const wpStraight = computeEdgePointsWithWaypoints(src, 'rect', dst, 'rect', wps, 'straight');
    assert.strictEqual(wpStraight.length, 4);
    assert.ok(serializeEdgePath(wpStraight, 'smooth').includes('C'), '4点以上の smooth は3次ベジェ曲線で補間されること');

    const wpStepClass = computeEdgePointsWithWaypoints(src, 'rect', dst, 'rect', wps, 'step', { forceVerticalEnds: true });
    assert.ok(wpStepClass.length >= 4);
    assert.strictEqual(wpStepClass[0].x, wpStepClass[1].x, '経由点付きクラス図 step でも始点区間は垂直であること');
    assert.strictEqual(wpStepClass[wpStepClass.length - 1].x, wpStepClass[wpStepClass.length - 2].x, '経由点付きクラス図 step でも終点区間は垂直であること');

    // エッジ経由点のみ（nodes が空）のレイアウトもインライン＆外部バンドルで往復保存・復元できること
    const edgeOnlyLayout = { v: 1, diagram: 'flowchart', nodes: {}, edges: { 'A->B#0': { waypoints: [{ x: 150.24, y: 80.76 }] } } };
    const edgeOnlyInline = upsertInlineLayoutComment('flowchart LR\n  A --> B', edgeOnlyLayout);
    assert.deepStrictEqual(parseInlineLayoutComment(edgeOnlyInline), {
      v: 1,
      diagram: 'flowchart',
      nodes: {},
      edges: { 'A->B#0': { waypoints: [{ x: 150.2, y: 80.8 }] } }
    });
    const edgeBundleJson = serializeExternalLayoutBundle({ 'diagram-0': edgeOnlyLayout });
    assert.deepStrictEqual(parseExternalLayoutJson(edgeBundleJson, 'diagram-0'), {
      v: 1,
      diagram: 'flowchart',
      nodes: {},
      edges: { 'A->B#0': { waypoints: [{ x: 150.2, y: 80.8 }] } }
    });
  }

  // 7. SVG translate ヘルパーとクラスター外接矩形計算
  {
    assert.deepStrictEqual(parseSvgTranslate('translate(12.5, -30)'), { x: 12.5, y: -30 });
    assert.strictEqual(replaceSvgTranslate('translate(1, 2) scale(1)', 10.24, 20.76), 'translate(10.2, 20.8) scale(1)');

    const box = computeClusterBoundingRect(
      [{ x: 100, y: 100, width: 80, height: 40 }, { x: 220, y: 160, width: 80, height: 40 }],
      { top: 36, right: 20, bottom: 20, left: 20 }
    );
    assert.deepStrictEqual(box, { x: 80, y: 64, width: 240, height: 156 });
  }

  console.log('mermaid-layout unit tests passed (TC-MERMAID-074)');
}

runTests();
