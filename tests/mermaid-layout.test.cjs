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
const { loadTsModule } = require('./helpers/load-ts.cjs');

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

  // 8. core/registry.ts: 全組み込み detector・カスタム登録/上書き・優先順位・未知言語
  {
    const reg = loadTsModule('src/ts/diagram/core/registry.ts');

    // mermaid 通常・layoutPath/diagramId 付き・gitGraph 自動振り分け
    const mBasic = reg.detectDiagramBlock('mermaid', '  flowchart TD\n  A-->B  ');
    assert.strictEqual(mBasic.kind, 'mermaid');
    assert.strictEqual(mBasic.hashSeed, 'flowchart TD\n  A-->B');

    const mLayout = reg.detectDiagramBlock('mermaid layout=layouts/a.json id=d1', 'flowchart LR\nA-->B');
    assert.strictEqual(mLayout.kind, 'mermaid');
    assert.strictEqual(mLayout.meta.layoutPath, 'layouts/a.json');
    assert.strictEqual(mLayout.meta.diagramId, 'd1');
    assert.ok(mLayout.hashSeed.includes('layouts/a.json') && mLayout.hashSeed.includes('d1'));

    const mGit = reg.detectDiagramBlock('mermaid', 'gitGraph\n  commit');
    assert.strictEqual(mGit.kind, 'gitgraph');
    assert.strictEqual(mGit.meta.gitGraphMode, 'mermaid');

    // gitgraph-commands（mainBranchName あり/なし）
    const gCmd1 = reg.detectDiagramBlock('sh git-graph', 'git commit -m "init"');
    assert.strictEqual(gCmd1.kind, 'gitgraph');
    assert.strictEqual(gCmd1.meta.gitGraphMode, 'commands');
    assert.strictEqual(gCmd1.meta.gitGraphMainBranch, undefined);

    const gCmd2 = reg.detectDiagramBlock('bash git-graph main=trunk', 'git commit -m "init"');
    assert.strictEqual(gCmd2.meta.gitGraphMainBranch, 'trunk');
    assert.ok(gCmd2.hashSeed.includes('trunk'));

    // structurizr（initialViewKey / layoutPath あり/なし）
    const s1 = reg.detectDiagramBlock('structurizr', 'workspace {}');
    assert.strictEqual(s1.kind, 'structurizr');
    const s2 = reg.detectDiagramBlock('structurizr view=SystemContext layout=l.json', 'workspace {}');
    assert.strictEqual(s2.meta.initialViewKey, 'SystemContext');
    assert.strictEqual(s2.meta.layoutPath, 'l.json');

    // plantuml（有効種別 / 不正構文 null / layout+id）
    const p1 = reg.detectDiagramBlock('plantuml', '@startuml\nactor User\nusecase "Login" as UC1\nUser --> UC1\n@enduml');
    assert.strictEqual(p1.kind, 'plantuml');
    assert.strictEqual(p1.meta.plantUmlKind, 'usecase');
    const p2 = reg.detectDiagramBlock('plantuml layout=p.json id=p1', '@startuml\npackage "Core" {\n  [API]\n}\n@enduml');
    assert.strictEqual(p2.meta.layoutPath, 'p.json');
    assert.strictEqual(p2.meta.diagramId, 'p1');
    assert.strictEqual(reg.detectDiagramBlock('plantuml', 'not valid plantuml'), null);

    // 未知言語
    assert.strictEqual(reg.detectDiagramBlock('javascript', 'const x = 1;'), null);
    assert.strictEqual(reg.detectDiagramBlock(null, 'x'), null);
    assert.strictEqual(reg.detectDiagramBlock(undefined, 'x'), null);

    // registerDiagramDetector: 新規登録・優先評価・同一 id 上書き
    reg.registerDiagramDetector({
      id: 'custom-x',
      detect(lang, code) {
        return lang === 'custom-x' ? { kind: 'mermaid', code: `v1:${code}`, hashSeed: 'v1', meta: {} } : null;
      }
    });
    assert.strictEqual(reg.detectDiagramBlock('custom-x', 'body').code, 'v1:body');
    reg.registerDiagramDetector({
      id: 'custom-x',
      detect(lang, code) {
        return lang === 'custom-x' ? { kind: 'mermaid', code: `v2:${code}`, hashSeed: 'v2', meta: {} } : null;
      }
    });
    assert.strictEqual(reg.detectDiagramBlock('custom-x', 'body').code, 'v2:body', '同一 id 再登録で上書きされること');
  }

  // 9. core/svg-path-math.ts: 座標パース・ポリライン・輝度・SVG パスシフト・範囲・異常 SVG 回帰
  {
    const pm = loadTsModule('src/ts/diagram/core/svg-path-math.ts');

    // parseTranslate（通常・単一引数・指数表記/+符号回帰・不正入力）
    assert.deepStrictEqual(pm.parseTranslate('translate(12.5, -30)'), { x: 12.5, y: -30 });
    assert.deepStrictEqual(pm.parseTranslate('translate(10)'), { x: 10, y: 0 });
    assert.deepStrictEqual(pm.parseTranslate('translate(+1e2, -5e-1)'), { x: 100, y: -0.5 });
    assert.strictEqual(pm.parseTranslate('translate(--5, 10)'), null);
    assert.strictEqual(pm.parseTranslate('scale(2)'), null);
    assert.strictEqual(pm.parseTranslate(null), null);

    // parsePolylinePoints / serializePolylinePoints
    const pts = pm.parsePolylinePoints('M 0,0 L 10,20 L 30 40');
    assert.strictEqual(pts.length, 3);
    assert.strictEqual(pm.serializePolylinePoints(pts), 'M0,0L10,20L30,40');
    assert.strictEqual(pm.parsePolylinePoints('M 0,0 C 1,2 3,4 5,6'), null, '曲線コマンドを含む場合は null');
    assert.strictEqual(pm.parsePolylinePoints('M 0,0'), null, '1 点のみは null');
    assert.strictEqual(pm.parsePolylinePoints(''), null);

    // relativeLuminance
    assert.strictEqual(pm.relativeLuminance('#000000'), 0);
    assert.ok(Math.abs(pm.relativeLuminance('#ffffff') - 1) < 1e-6);
    assert.ok(Math.abs(pm.relativeLuminance('rgb(255, 255, 255)') - 1) < 1e-6);
    assert.strictEqual(pm.relativeLuminance('invalid'), null);
    assert.strictEqual(pm.relativeLuminance(''), null);

    // shiftPathD: 全絶対コマンド + 相対コマンド保持 + ゼロ移動 + 切り詰め異常 SVG 回帰
    assert.strictEqual(pm.shiftPathD('M 1 2', 0, 0), 'M 1 2');
    assert.strictEqual(pm.shiftPathD('', 10, 10), '');
    const shifted = pm.shiftPathD('M 10 20 L 30 40 H 50 V 60 C 1 2 3 4 5 6 S 7 8 9 10 Q 11 12 13 14 T 15 16 A 5 5 0 0 1 20 30 l 5 5 Z', 100, -10);
    assert.ok(!shifted.includes('NaN'));
    assert.ok(shifted.startsWith('M 110 10 L 130 30 H 150 V 50'));
    assert.ok(shifted.includes('A 5 5 0 0 1 120 20 l 5 5 Z'));
    for (const truncated of ['M 10', 'C 1 2 3', 'Q 1 2', 'A 5 5 0 0 1 20']) {
      assert.ok(!pm.shiftPathD(truncated, 10, 10).includes('NaN'), `切り詰めパス ${truncated} で NaN を混入しないこと`);
    }

    // getPathXRange
    const r1 = pm.getPathXRange('M 10 20 L 50 60 C 5 15 60 70 30 40 Q 0 100 80 5 Z');
    assert.deepStrictEqual(r1, { minX: 0, maxX: 80, minY: 5, maxY: 100 });
    assert.strictEqual(pm.getPathXRange('Z'), null);
    assert.strictEqual(pm.getPathXRange(''), null);
  }

  console.log('mermaid-layout unit tests passed (TC-MERMAID-074)');
}

runTests();
