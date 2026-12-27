/**
 * tests/render-pipeline-plan.test.cjs
 *
 * 描画パイプライン（src/ts/ui/render-pipeline-plan.ts / render-pipeline-interactions.ts / render-pipeline-diagrams.ts）の
 * L1+L2 単体・結合テスト（分岐網羅・I/F境界・非同期シーケンス例外・契約検証・回帰テスト）。
 * 実行: node tests/render-pipeline-plan.test.cjs
 */
'use strict';

const assert = require('assert');
const { loadTsModule } = require('./helpers/load-ts.cjs');

let testCount = 0;
const asyncTests = [];

function test(name, fn) {
  try {
    fn();
    testCount += 1;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

function asyncTest(name, fn) {
  asyncTests.push({ name, fn });
}

/* ==========================================================================
   Part 1: src/ts/ui/render-pipeline-plan.ts（L1 純粋計画・差分・ハッシュ）
   ========================================================================== */
const plan = loadTsModule('src/ts/ui/render-pipeline-plan.ts');
const { fnv1aHash } = loadTsModule('src/ts/utils/hash.ts');

test('htmlTagBalance: 開閉タグ・voidタグ・コメント・自己終了タグ（属性付き回帰含む）', () => {
  assert.strictEqual(plan.htmlTagBalance(''), 0);
  assert.strictEqual(plan.htmlTagBalance('plain text'), 0);
  assert.strictEqual(plan.htmlTagBalance('<div><p>hello</p></div>'), 0);
  assert.strictEqual(plan.htmlTagBalance('<details><summary>A</summary>'), 1);
  assert.strictEqual(plan.htmlTagBalance('</details>'), -1);
  assert.strictEqual(plan.htmlTagBalance('<div><span>'), 2);
  // void タグはカウントしない
  assert.strictEqual(plan.htmlTagBalance('<br><hr><img src="a.png"><input type="text">'), 0);
  // 属性なし自己終了タグ
  assert.strictEqual(plan.htmlTagBalance('<div/><svg/>'), 0);
  // 回帰テスト: 属性付き自己終了タグで貪欲正規表現が末尾 / を吸わず 0 を返す
  assert.strictEqual(plan.htmlTagBalance('<svg viewBox="0 0 10 10" />'), 0);
  assert.strictEqual(plan.htmlTagBalance('<div class="box"/>'), 0);
  assert.strictEqual(plan.htmlTagBalance('<custom-el data-a="1" data-b="2" />'), 0);
  // 属性値内に / を含む通常の開きタグは +1（自己終了と誤認しない）
  assert.strictEqual(plan.htmlTagBalance('<a href="https://example.com/">'), 1);
  assert.strictEqual(plan.htmlTagBalance('<div title="a/b">'), 1);
  // コメント除去（ネスト再構成や --!> 終了にも対応）
  assert.strictEqual(plan.htmlTagBalance('<!-- <div> -->'), 0);
  assert.strictEqual(plan.htmlTagBalance('<!--<!-- <div> -->-->'), 0);
  assert.strictEqual(plan.htmlTagBalance('<!-- <div> --!><span></span>'), 0);
});

test('tokenFootnoteSig: 非対象・ネストトークン（tokens/items/header/rows）の署名生成', () => {
  assert.strictEqual(plan.tokenFootnoteSig(null), '');
  assert.strictEqual(plan.tokenFootnoteSig({ type: 'paragraph', raw: 'no footnote' }), '');
  // raw に [^ を含むが footnoteRef トークンが無い場合は空文字
  assert.strictEqual(plan.tokenFootnoteSig({ type: 'paragraph', raw: 'literal [^1]', tokens: [{ type: 'text', raw: 'literal [^1]' }] }), '');
  // 直接・ネスト・リスト・表（header / rows）すべて走査される
  const tableToken = {
    type: 'table',
    raw: '| a[^1] |\n|---|\n| b[^2] |',
    header: [{ tokens: [{ type: 'footnoteRef', id: 'f1', num: 1, occ: 1, seg: 0 }] }],
    rows: [[{ tokens: [{ type: 'footnoteRef', id: 'f2', num: 2, occ: 1, seg: 1 }] }]]
  };
  assert.strictEqual(plan.tokenFootnoteSig(tableToken), '\0fn:f1:1:1:0,f2:2:1:1');

  const listToken = {
    type: 'list',
    raw: '- item[^x]',
    items: [{ tokens: [{ type: 'paragraph', tokens: [{ type: 'footnoteRef', id: 'x', num: 3, occ: 2 }] }] }]
  };
  assert.strictEqual(plan.tokenFootnoteSig(listToken), '\0fn:x:3:2:0');
});

test('スロットハッシュ・環境キー・Hero構造キー: 各パラメータへの感度と決定性', () => {
  const baseEnv = {
    appearance: 'light',
    palette: 'default',
    tone: 'neutral',
    infographicStyle: 'shapes',
    isVisualMode: false
  };
  const m1 = plan.buildMermaidSlotHash('graph TD; A-->B', 'a.json', 'd1', 'f:dir', 'smooth', baseEnv);
  assert.strictEqual(m1, plan.buildMermaidSlotHash('graph TD; A-->B', 'a.json', 'd1', 'f:dir', 'smooth', baseEnv));
  assert.notStrictEqual(m1, plan.buildMermaidSlotHash('graph TD; A-->C', 'a.json', 'd1', 'f:dir', 'smooth', baseEnv));
  assert.notStrictEqual(m1, plan.buildMermaidSlotHash('graph TD; A-->B', 'a.json', 'd1', 'f:dir', 'linear', baseEnv));
  assert.notStrictEqual(m1, plan.buildMermaidSlotHash('graph TD; A-->B', 'a.json', 'd1', 'f:dir', 'smooth', { ...baseEnv, isVisualMode: true }));

  const s1 = plan.buildStructurizrSlotHash('workspace {}', 'v1', 'ws.json', 'f:dir', baseEnv);
  assert.notStrictEqual(s1, plan.buildStructurizrSlotHash('workspace {}', 'v2', 'ws.json', 'f:dir', baseEnv));

  const p1 = plan.buildPlantUmlSlotHash('usecase', '@startuml\n@enduml', undefined, 'p1', baseEnv);
  assert.notStrictEqual(p1, plan.buildPlantUmlSlotHash('package', '@startuml\n@enduml', undefined, 'p1', baseEnv));
  assert.strictEqual(
    plan.buildPlantUmlSlotHash(undefined, '@startuml\n@enduml', undefined, undefined, baseEnv),
    plan.buildPlantUmlSlotHash('usecase', '@startuml\n@enduml', undefined, undefined, baseEnv)
  );

  const g1 = plan.buildGitGraphSlotHash('mermaid', 'main', 'gitGraph\n commit', '111', baseEnv);
  assert.notStrictEqual(g1, plan.buildGitGraphSlotHash('commands', 'main', 'gitGraph\n commit', '111', baseEnv));
  assert.notStrictEqual(g1, plan.buildGitGraphSlotHash('mermaid', 'main', 'gitGraph\n commit', '101', baseEnv));

  const stdEnvA = plan.buildStdEnvKey({ ...baseEnv, openedFolderName: 'docs', currentFolderPath: 'sub/a.md', currentRemoteFetchUrl: null });
  const stdEnvB = plan.buildStdEnvKey({ ...baseEnv, openedFolderName: null, currentFolderPath: 'sub/a.md', currentRemoteFetchUrl: null });
  assert.notStrictEqual(stdEnvA, stdEnvB);

  const visEnvA = plan.buildVisEnvKey({
    ...baseEnv,
    ambientEffectsEnabled: true,
    showFrontMatter: false,
    currentFileName: 'doc.md',
    lang: 'ja'
  });
  const visEnvB = plan.buildVisEnvKey({
    ...baseEnv,
    ambientEffectsEnabled: false,
    showFrontMatter: false,
    currentFileName: 'doc.md',
    lang: 'ja'
  });
  assert.notStrictEqual(visEnvA, visEnvB);

  // buildHeroStructKey はアジェンダのタイトル文言変更だけでは変わらず（その場更新可能）、番号や件数変化で変わる
  const hk1 = plan.buildHeroStructKey('Title', 'k: v', [{ target: '01', no: '01', title: 'Intro' }], 2);
  const hk2 = plan.buildHeroStructKey('Title', 'k: v', [{ target: '01', no: '01', title: 'Overview' }], 2);
  const hk3 = plan.buildHeroStructKey('Title', 'k: v', [{ target: '01', no: '02', title: 'Overview' }], 2);
  assert.strictEqual(hk1, hk2);
  assert.notStrictEqual(hk1, hk3);
});

test('computePrefixSuffixDiff: 空・一致・挿入・削除・置換・重複要素の境界と不変条件', () => {
  const cases = [
    [[], []],
    [['A', 'B'], ['A', 'B']],
    [['A', 'C'], ['A', 'B', 'C']],
    [['A', 'B', 'C'], ['A', 'C']],
    [['A', 'B'], ['A', 'B', 'C']],
    [['A', 'B'], ['X', 'A', 'B']],
    [['A', 'A'], ['A', 'A', 'A']],
    [['A', 'A', 'A'], ['A', 'A']],
    [['A', 'B'], ['C', 'D']]
  ];

  for (const [prevKeys, nextKeys] of cases) {
    const prev = prevKeys.map(key => ({ key }));
    const next = nextKeys.map(matchKey => ({ matchKey }));
    const d = plan.computePrefixSuffixDiff(prev, next);
    assert.ok(d.prefix >= 0 && d.suffix >= 0);
    assert.ok(d.prefix + d.suffix <= Math.min(prev.length, next.length), 'prefix と suffix が重ならないこと');
    assert.ok(d.removedStart <= d.removedEnd && d.addedStart <= d.addedEnd);
    const rebuilt = [
      ...prevKeys.slice(0, d.prefix),
      ...nextKeys.slice(d.addedStart, d.addedEnd),
      ...prevKeys.slice(d.removedEnd)
    ];
    assert.deepStrictEqual(rebuilt, nextKeys);
  }
});

test('buildStdBlockGroups: フロントマター・HTML跨ぎ・属性付き自己終了タグ・図キャッシュミス・不均衡フォールバック', () => {
  const tokens = [
    { type: 'space', raw: '\n' },
    { type: 'heading', depth: 1, raw: '# Hello\n', srcLine: 1 },
    { type: 'html', raw: '<details><summary>S</summary>\n' },
    { type: 'space', raw: '\n' },
    { type: 'paragraph', raw: 'inside details' },
    { type: 'html', raw: '</details>\n' },
    // 回帰: 属性付き自己終了タグが htmlDepth を残さず単一グループでフラッシュされること
    { type: 'html', raw: '<svg viewBox="0 0 10 10" />\n' },
    { type: 'lucivoDiagram', raw: '```mermaid```', __mermaid: { index: 0, hash: 'h0', curve: 'smooth' } },
    { type: 'lucivoDiagram', raw: '```mermaid```', __mermaid: { index: 1, hash: 'h1' } },
    { type: 'lucivoDiagram', raw: '```structurizr```', __structurizr: { index: 2, contentHash: 's2', initialViewKey: 'v1' } },
    { type: 'lucivoDiagram', raw: '```plantuml```', __plantuml: { index: 3, contentHash: 'p3' } },
    { type: 'lucivoDiagram', raw: '```gitgraph```', __gitgraph: { index: 4, hash: 'g4', optsSig: '111' } }
  ];
  const cached = new Set(['h0-std']);
  const groups = plan.buildStdBlockGroups(tokens, '<dl>fm</dl>', 7, key => cached.has(key));
  assert.ok(Array.isArray(groups));
  // frontMatter + H1 + details(4 tokens) + svg + 5 diagrams = 9 groups
  assert.strictEqual(groups.length, 9);
  assert.strictEqual(groups[0].isFrontMatter, true);
  assert.deepStrictEqual(groups[1].headingLines, [1]);
  assert.strictEqual(groups[2].tokens.length, 4, '<details> 内の space/paragraph/閉じタグが 1 グループに統合されること');
  assert.strictEqual(groups[3].tokens.length, 1, '属性付き自己終了 <svg ... /> が 1 グループで完結すること');
  // Mermaid 0 はキャッシュヒット -> stableKey === matchKey
  assert.strictEqual(groups[4].matchKey, groups[4].stableKey);
  // Mermaid 1 / GitGraph 4 はキャッシュミス -> miss:generation:index
  assert.strictEqual(groups[5].matchKey, 'miss:7:1');
  assert.strictEqual(groups[8].matchKey, 'miss:7:4');

  // 不均衡 HTML（開きっぱなし / 閉じ過多）は null フォールバック
  assert.strictEqual(plan.buildStdBlockGroups([{ type: 'html', raw: '<div>' }], '', 1, () => true), null);
  assert.strictEqual(plan.buildStdBlockGroups([{ type: 'html', raw: '</div>' }], '', 1, () => true), null);
});

test('buildVisSlabGroups: H1剥離・H2章分割・アジェンダ抽出・生HTML見出し/後置H1フォールバック', () => {
  const parseNo = text => {
    const m = /^(\d+)\.\s*(.*)$/.exec(text);
    return m ? { headingNo: m[1].padStart(2, '0'), title: m[2] } : { headingNo: null, title: text };
  };
  const extractText = tok => tok.text || '';

  const tokens = [
    { type: 'space', raw: '\n' },
    { type: 'heading', depth: 1, text: 'Doc Title', raw: '# Doc Title\n', srcLine: 1 },
    { type: 'paragraph', raw: 'Lead paragraph\n' },
    { type: 'heading', depth: 2, text: '1. Chapter One', raw: '## 1. Chapter One\n', srcLine: 5 },
    { type: 'html', raw: '<div class="badge" />\n' },
    { type: 'lucivoDiagram', raw: '```mermaid```', __mermaid: { index: 0, hash: 'mh0' } },
    { type: 'heading', depth: 2, text: 'Second Chapter', raw: '## Second Chapter\n', srcLine: 12 },
    { type: 'heading', depth: 1, text: 'Later H1', raw: '# Later H1\n', srcLine: 14 }
  ];
  const res = plan.buildVisSlabGroups(tokens, '<dl>fm</dl>', 3, 'vis-shapes', () => false, extractText, parseNo);
  assert.ok(res !== null);
  assert.strictEqual(res.h1Title, 'Doc Title');
  assert.deepStrictEqual(res.agenda, [
    { target: '01', no: '01', title: 'Chapter One' },
    { target: '02', no: null, title: 'Second Chapter' }
  ]);
  assert.strictEqual(res.groups.length, 3);
  assert.strictEqual(res.groups[0].stripFirstH1, true);
  assert.deepStrictEqual(res.groups[0].headingLines, [], '剥離した先頭 H1 は headingLines に含めないこと');
  assert.strictEqual(res.groups[1].stageNo, 1);
  assert.ok(res.groups[1].matchKey.includes('miss:3:0'));
  assert.strictEqual(res.groups[2].stageNo, 2);
  assert.deepStrictEqual(res.groups[2].headingLines, [12, 14], '2 回目の H1 は通常見出しとして残ること');

  // フォールバック条件: 生 HTML に <h2> / <h1> が含まれる場合
  assert.strictEqual(
    plan.buildVisSlabGroups([{ type: 'html', raw: '<H2>Raw</H2>' }], '', 1, 'vis-shapes', () => true, extractText, parseNo),
    null
  );
  // フォールバック条件: 先頭 H1 が H2 より後に出現する場合
  assert.strictEqual(
    plan.buildVisSlabGroups([
      { type: 'heading', depth: 2, text: 'Sec', raw: '## Sec\n', srcLine: 1 },
      { type: 'heading', depth: 1, text: 'Late H1', raw: '# Late H1\n', srcLine: 3 }
    ], '', 1, 'vis-shapes', () => true, extractText, parseNo),
    null
  );
  // フォールバック条件: 未閉鎖 HTML
  assert.strictEqual(
    plan.buildVisSlabGroups([{ type: 'html', raw: '<section>' }], '', 1, 'vis-shapes', () => true, extractText, parseNo),
    null
  );
});

test('pickClosestDirtyBlockIndex: 可視領域優先・中心距離・境界条件', () => {
  assert.strictEqual(plan.pickClosestDirtyBlockIndex([], 0, 800), 0);
  assert.strictEqual(plan.pickClosestDirtyBlockIndex([{ rectTop: 100, rectBottom: 200 }], 0, 800), 0);
  assert.strictEqual(plan.pickClosestDirtyBlockIndex([{ rectTop: 100, rectBottom: 200 }, { rectTop: 300, rectBottom: 400 }], 500, 500), 0);
  assert.strictEqual(plan.pickClosestDirtyBlockIndex([null, null], 0, 800), 0);
  // 画面内（idx 2）は画面外で中心に近いもの（idx 1）より優先
  assert.strictEqual(
    plan.pickClosestDirtyBlockIndex([
      null,
      { rectTop: -100, rectBottom: -10 },
      { rectTop: 700, rectBottom: 900 }
    ], 0, 800),
    2
  );
  // 画面内に複数ある場合は上端（rectTop - vpTop）が最も小さいもの
  assert.strictEqual(
    plan.pickClosestDirtyBlockIndex([
      { rectTop: 300, rectBottom: 500 },
      { rectTop: 50, rectBottom: 200 },
      { rectTop: -40, rectBottom: 40 } // clamp されて dist=0 が最優先
    ], 0, 800),
    2
  );
  // すべて画面外のときはビューポート中心（400）に最も近いもの
  assert.strictEqual(
    plan.pickClosestDirtyBlockIndex([
      { rectTop: -1000, rectBottom: -900 },
      { rectTop: 900, rectBottom: 1000 },
      { rectTop: 2000, rectBottom: 2100 }
    ], 0, 800),
    1
  );
});

test('replacePlantUmlSequenceBlockByHash: LF/CRLF・複数同一ブロック・チルダ・非変換・info string 境界（回帰）', () => {
  const bodyLf = '@startuml\nAlice -> Bob: Hi\n@enduml';
  const targetHash = fnv1aHash(bodyLf);
  const convertOk = () => ({ convertible: true, mermaidCode: 'sequenceDiagram\n  Alice->>Bob: Hi' });

  // 1. LF 基本置換 + 同一ブロックが 2 つある場合は先頭のみ置換
  const dupSrc = `\`\`\`plantuml\n${bodyLf}\n\`\`\`\n\n\`\`\`puml\n${bodyLf}\n\`\`\`\n`;
  const rDup = plan.replacePlantUmlSequenceBlockByHash(dupSrc, targetHash, convertOk);
  assert.strictEqual(rDup.replaced, true);
  assert.strictEqual(
    rDup.nextSrc,
    `\`\`\`mermaid\nsequenceDiagram\n  Alice->>Bob: Hi\n\`\`\`\n\n\`\`\`puml\n${bodyLf}\n\`\`\`\n`
  );

  // 2. 回帰テスト: CRLF 改行コードの文書でも LF ハッシュと一致して置換でき、CRLF を維持する
  const crlfBody = '@startuml\r\nAlice -> Bob: Hi\r\n@enduml';
  const crlfSrc = `Before\r\n  ~~~PLANTUML id=seq1\r\n${crlfBody}\r\n  ~~~\r\nAfter\r\n`;
  const rCrlf = plan.replacePlantUmlSequenceBlockByHash(crlfSrc, targetHash, trimmed => {
    assert.strictEqual(trimmed, bodyLf, 'convert へ渡される本文は LF 正規化されていること');
    return convertOk();
  });
  assert.strictEqual(rCrlf.replaced, true);
  assert.strictEqual(
    rCrlf.nextSrc,
    'Before\r\n  ~~~mermaid\r\nsequenceDiagram\r\n  Alice->>Bob: Hi\r\n  ~~~\r\nAfter\r\n'
  );

  // 3. 変換不可・空文字列・ハッシュ不一致・類似言語名（plantuml2）では変更しない
  const rNoConv = plan.replacePlantUmlSequenceBlockByHash(dupSrc, targetHash, () => ({ convertible: false }));
  assert.strictEqual(rNoConv.replaced, false);
  assert.strictEqual(rNoConv.nextSrc, dupSrc);

  const rEmpty = plan.replacePlantUmlSequenceBlockByHash('', targetHash, convertOk);
  assert.strictEqual(rEmpty.replaced, false);
  assert.strictEqual(rEmpty.nextSrc, '');

  const otherLang = `\`\`\`plantuml2\n${bodyLf}\n\`\`\`\n`;
  const rOther = plan.replacePlantUmlSequenceBlockByHash(otherLang, targetHash, convertOk);
  assert.strictEqual(rOther.replaced, false);
  assert.strictEqual(rOther.nextSrc, otherLang);
});

/* ==========================================================================
   Part 2: src/ts/ui/render-pipeline-interactions.ts（L2 DOM/Browser 契約・回帰）
   ========================================================================== */
function createInteractionsHarness(opts = {}) {
  const createdUrls = [];
  const revokedUrls = [];
  const downloaded = [];
  const toastEl = { classList: { remove: () => {}, add: () => {} } };
  const toastMsgEl = { textContent: '' };
  const editorEl = opts.editor || null;
  let lastImage = null;
  let lastCanvasCtx = null;

  const URLStub = {
    createObjectURL: blob => {
      const u = `blob:mock-${createdUrls.length + 1}`;
      createdUrls.push({ url: u, blob });
      return u;
    },
    revokeObjectURL: url => { revokedUrls.push(url); }
  };

  class MockImage {
    constructor() {
      this.onload = null;
      this.onerror = null;
      lastImage = this;
    }
    set src(val) {
      this._src = val;
      if (opts.imageError) {
        if (this.onerror) this.onerror(new Error('load failed'));
      } else if (this.onload) {
        this.onload();
      }
    }
    get src() { return this._src; }
  }

  class MockBlob {
    constructor(parts, bag) { this.parts = parts; this.type = bag && bag.type; }
  }

  class MockXMLSerializer {
    serializeToString(el) { return el._serialized || '<svg/>'; }
  }

  const doc = {
    documentElement: {
      lang: 'ja',
      dataset: {},
      getAttribute: name => (name === 'lang' ? 'ja' : null),
      classList: { contains: () => false, add: () => {}, remove: () => {} }
    },
    body: { appendChild: () => {}, removeChild: () => {} },
    getElementById: id => {
      if (id === 'toast') return toastEl;
      if (id === 'toast-message') return toastMsgEl;
      if (id === 'markdown-editor') return editorEl;
      return null;
    },
    createElement: tag => {
      if (tag === 'canvas') {
        const ctx = opts.nullCtx ? null : {
          fillStyle: '',
          fillRectCalls: [],
          drawImageCalls: [],
          fillRect(...args) { this.fillRectCalls.push(args); },
          drawImage(...args) { this.drawImageCalls.push(args); }
        };
        lastCanvasCtx = ctx;
        return {
          width: 0,
          height: 0,
          getContext: () => ctx,
          toBlob: cb => cb(opts.nullBlob ? null : new MockBlob(['png'], { type: 'image/png' }))
        };
      }
      if (tag === 'a') {
        const a = {
          href: '',
          download: '',
          click() { downloaded.push({ href: this.href, download: this.download }); },
          remove() {}
        };
        return a;
      }
      return { style: { setProperty: () => {} }, classList: { add: () => {}, remove: () => {} } };
    }
  };

  const win = {
    URL: URLStub,
    confirm: opts.confirm || (() => true),
    LucivoStructurizr: opts.LucivoStructurizr,
    LucivoPlantUml: opts.LucivoPlantUml
  };

  const mod = loadTsModule('src/ts/ui/render-pipeline-interactions.ts', {
    globals: {
      window: win,
      document: doc,
      URL: URLStub,
      Image: MockImage,
      Blob: MockBlob,
      XMLSerializer: MockXMLSerializer,
      setTimeout: () => 1,
      clearTimeout: () => {}
    }
  });

  return {
    mod,
    createdUrls,
    revokedUrls,
    downloaded,
    toastMsgEl,
    getLastImage: () => lastImage,
    getLastCanvasCtx: () => lastCanvasCtx
  };
}

function makeMockSvg(classes = [], serialized = '<svg/>') {
  const set = new Set(classes);
  return {
    classList: { contains: c => set.has(c) },
    getBoundingClientRect: () => ({ width: 400, height: 300 }),
    _serialized: serialized
  };
}

test('downloadDiagramPng: 0埋めファイル名（idx=0 -> 01, idx=9 -> 10 回帰）・エラー/null時のURL解放', () => {
  // idx=0 => diagram-01.png
  const h1 = createInteractionsHarness();
  h1.mod.downloadDiagramPng(makeMockSvg(), '0');
  assert.strictEqual(h1.downloaded.length, 1);
  assert.strictEqual(h1.downloaded[0].download, 'diagram-01.png');
  assert.strictEqual(h1.toastMsgEl.textContent, 'Diagram 01 PNG (高解像度) をダウンロード');
  assert.deepStrictEqual(h1.revokedUrls, ['blob:mock-2', 'blob:mock-1']);

  // 回帰テスト: idx=9 => diagram-10.png（旧バグ: diagram-010.png）
  const h2 = createInteractionsHarness();
  h2.mod.downloadDiagramPng(makeMockSvg(), '9');
  assert.strictEqual(h2.downloaded[0].download, 'diagram-10.png');
  assert.strictEqual(h2.toastMsgEl.textContent, 'Diagram 10 PNG (高解像度) をダウンロード');

  // 非数値 idx => 安全に diagram-01.png
  const hBad = createInteractionsHarness();
  hBad.mod.downloadDiagramPng(makeMockSvg(), 'invalid');
  assert.strictEqual(hBad.downloaded[0].download, 'diagram-01.png');

  // 回帰テスト: image.onerror でも blobURL が必ず revokeObjectURL される
  const hErr = createInteractionsHarness({ imageError: true });
  hErr.mod.downloadDiagramPng(makeMockSvg(), '0');
  assert.strictEqual(hErr.downloaded.length, 0);
  assert.deepStrictEqual(hErr.revokedUrls, ['blob:mock-1']);

  // 回帰テスト: canvas.getContext('2d') === null で例外を投げず blobURL を解放する
  const hNullCtx = createInteractionsHarness({ nullCtx: true });
  hNullCtx.mod.downloadDiagramPng(makeMockSvg(), '0');
  assert.strictEqual(hNullCtx.downloaded.length, 0);
  assert.deepStrictEqual(hNullCtx.revokedUrls, ['blob:mock-1']);

  // 回帰テスト: canvas.toBlob(cb => cb(null)) で例外を投げず blobURL を解放する
  const hNullBlob = createInteractionsHarness({ nullBlob: true });
  hNullBlob.mod.downloadDiagramPng(makeMockSvg(), '0');
  assert.strictEqual(hNullBlob.downloaded.length, 0);
  assert.deepStrictEqual(hNullBlob.revokedUrls, ['blob:mock-1']);

  // Structurizr / PlantUML の専用シリアライザ委譲
  let usedC4 = false;
  const hC4 = createInteractionsHarness({
    LucivoStructurizr: { serializeExportSvg: () => { usedC4 = true; return '<svg data-c4="1"/>'; } }
  });
  hC4.mod.downloadDiagramPng(makeMockSvg(['lucivo-c4-svg']), '2');
  assert.strictEqual(usedC4, true);
  assert.strictEqual(hC4.downloaded[0].download, 'diagram-03.png');
});

test('bindViewportInteractionsWithRerender: SVG 書き出し番号回帰・PlantUML 変換（CRLF・readOnly 確認）', () => {
  const bodyLf = '@startuml\nAlice -> Bob: Hello\n@enduml';
  const hash = fnv1aHash(bodyLf);
  const editor = {
    value: `\`\`\`plantuml\r\n@startuml\r\nAlice -> Bob: Hello\r\n@enduml\r\n\`\`\`\r\n`,
    readOnly: true
  };
  let confirmResult = false;
  let rerenderCount = 0;
  const h = createInteractionsHarness({
    editor,
    confirm: () => confirmResult
  });

  const svgBtn = {
    getAttribute: k => (k === 'data-index' ? '9' : null),
    onclick: null
  };
  const pumlBtn = {
    getAttribute: k => (k === 'data-puml-seq-hash' ? hash : null),
    onclick: null
  };
  const vp9 = { querySelector: sel => (sel === 'svg' ? makeMockSvg() : null) };
  const scope = {
    querySelectorAll: sel => {
      if (sel === '[data-action="svg"]') return [svgBtn];
      if (sel === '.lucivo-puml-convert-btn') return [pumlBtn];
      return [];
    },
    querySelector: sel => (sel === '[data-stage-index="9"]' ? vp9 : null)
  };

  h.mod.bindViewportInteractionsWithRerender(scope, scope, () => { rerenderCount += 1; });

  // SVG ダウンロード: idx=9 -> diagram-10.svg
  svgBtn.onclick();
  assert.strictEqual(h.downloaded.length, 1);
  assert.strictEqual(h.downloaded[0].download, 'diagram-10.svg');
  assert.strictEqual(h.toastMsgEl.textContent, 'Diagram 10 SVGをダウンロード');

  // readOnly 確認でキャンセル時は置換も再描画も行わない
  pumlBtn.onclick();
  assert.strictEqual(rerenderCount, 0);
  assert.ok(editor.value.includes('```plantuml'));

  // 確認 OK で CRLF の PlantUML ブロックを Mermaid へ置換し再描画を呼ぶ
  confirmResult = true;
  pumlBtn.onclick();
  assert.strictEqual(rerenderCount, 1);
  assert.ok(editor.value.includes('```mermaid\r\nsequenceDiagram'));
});

/* ==========================================================================
   Part 3: src/ts/ui/render-pipeline-diagrams.ts（L2 非同期オーケストレーション・回帰）
   ========================================================================== */
function createDiagramsHarness(opts = {}) {
  const statusHistory = [];
  const toastHistory = [];
  let rafCount = 0;
  const removedIds = [];
  const renderIds = [];

  const rootEl = {
    lang: 'ja',
    dataset: { visualLayout: 'slide', pageRatio: '16:10' },
    style: { setProperty: () => {}, removeProperty: () => {}, getPropertyValue: () => '' },
    getAttribute: name => (name === 'lang' ? 'ja' : null),
    classList: { contains: c => c === 'is-stage-show', add: () => {}, remove: () => {} }
  };

  const viewports = new Map();
  const makeViewport = idx => {
    const slab = {
      nodeType: 1,
      tagName: 'SECTION',
      classList: { contains: c => c === 'exhibition-slab', add: () => {}, remove: () => {} },
      parentElement: null,
      closest: sel => (sel.includes('.exhibition-slab') ? slab : null),
      querySelectorAll: () => []
    };
    const frame = {
      id: `diagram-frame-${idx}`,
      closest: () => null,
      querySelector: () => null,
      querySelectorAll: () => []
    };
    const svgEl = {
      tagName: 'svg',
      dataset: {},
      style: { setProperty: () => {}, removeProperty: () => {} },
      getAttribute: () => null,
      setAttribute: () => {},
      querySelector: () => null,
      querySelectorAll: () => [],
      getBoundingClientRect: () => ({ width: 400, height: 200 })
    };
    const vp = {
      _html: '',
      get innerHTML() { return this._html; },
      set innerHTML(val) { this._html = String(val); },
      classList: { contains: () => false, add: () => {}, remove: () => {}, toggle: () => false },
      dataset: { stageIndex: String(idx) },
      closest: sel => {
        if (sel === `#diagram-frame-${idx}`) return frame;
        if (sel.includes('.exhibition-slab-split')) return null;
        if (sel.includes('.exhibition-slab')) return slab;
        return null;
      },
      querySelector: sel => (sel.includes('svg') ? svgEl : null),
      querySelectorAll: () => [],
      getBoundingClientRect: () => ({ top: 100, bottom: 300, width: 400, height: 200 }),
      scrollWidth: 400,
      clientWidth: 400,
      scrollHeight: 200,
      clientHeight: 200,
      _slab: slab
    };
    return vp;
  };

  const wrap = {
    children: [],
    clientWidth: 992,
    classList: { contains: () => false, toggle: () => false, add: () => {}, remove: () => {} },
    parentElement: { style: { getPropertyValue: () => '', setProperty: () => {} } }
  };

  const activeContainer = {
    querySelector: sel => {
      const m = /^\[data-stage-index="(\d+)"\]$/.exec(sel);
      if (!m) return null;
      const idx = Number(m[1]);
      if (!viewports.has(idx)) {
        const vp = makeViewport(idx);
        vp._slab.parentElement = wrap;
        wrap.children.push(vp._slab);
        viewports.set(idx, vp);
      }
      return viewports.get(idx);
    }
  };

  const doc = {
    documentElement: rootEl,
    fonts: null,
    head: {
      appendChild: node => {
        if (opts.failLibraryLoad && node && typeof node.onerror === 'function') {
          node.onerror();
        }
      }
    },
    createElement: tag => ({ tagName: tag.toUpperCase(), style: {}, classList: { add: () => {}, remove: () => {} } }),
    getElementById: id => {
      if (id === 'telemetry-pill') return { className: '', classList: { add: () => {} } };
      if (id === 'telemetry-dot') return { className: '' };
      if (id === 'telemetry-status') return { set textContent(v) { statusHistory.push(v); } };
      if (id === 'toast') return { classList: { remove: () => {}, add: () => {} } };
      if (id === 'toast-message') return { set textContent(v) { toastHistory.push(v); } };
      if (id.startsWith('dmermaid-render-')) return { remove: () => { removedIds.push(id); } };
      return null;
    },
    querySelector: sel => (sel === '#visual-stage-container .exhibition-wrap' ? wrap : null),
    dispatchEvent: () => true
  };

  const mermaidGlobal = opts.failLibraryLoad ? undefined : {
    initialize: () => {},
    render: async (id, code) => {
      renderIds.push(id);
      if (opts.onMermaidRender) return opts.onMermaidRender(id, code);
      return { svg: `<svg id="${id}"><g/></svg>` };
    }
  };

  const win = {
    innerHeight: 800,
    addEventListener: () => {},
    mermaid: mermaidGlobal,
    LucivoMermaidLayout: opts.failLibraryLoad ? undefined : { mountBlock: () => {} },
    LucivoStructurizr: opts.structurizr || undefined,
    LucivoPlantUml: opts.plantuml || undefined,
    scheduler: { yield: () => Promise.resolve() }
  };

  const mod = loadTsModule('src/ts/ui/render-pipeline-diagrams.ts', {
    globals: {
      window: win,
      document: doc,
      mermaid: mermaidGlobal,
      requestAnimationFrame: () => { rafCount += 1; return rafCount; },
      cancelAnimationFrame: () => {},
      setTimeout: fn => { if (typeof fn === 'function' && fn.length === 0) { /* noop for toast timer */ } return 1; },
      clearTimeout: () => {},
      console: { ...console, error: () => {}, warn: () => {} }
    }
  });

  // state / runtime はバンドル内の同一インスタンスを操作できないため、runtime.renderGeneration 制御は
  // scheduleDiagramHydration の generation 引数と初回 generation=0（初期値）の整合で検証する
  return {
    mod,
    rootEl,
    activeContainer,
    viewports,
    statusHistory,
    toastHistory,
    renderIds,
    removedIds,
    getRafCount: () => rafCount
  };
}

asyncTest('scheduleDiagramHydration: dirtyBlocks 空時は即座に Ready ステータスへ遷移', async () => {
  const h = createDiagramsHarness();
  h.mod.scheduleDiagramHydration({
    cachedKeys: new Map(),
    mermaidBlocks: [{ index: 0 }, { index: 1 }],
    dirtyBlocks: [],
    activeContainer: h.activeContainer,
    generation: 0,
    isVisual: true,
    onRerender: () => {}
  });
  assert.strictEqual(h.statusHistory[h.statusHistory.length - 1], '• 2/2 Diagrams Ready');
});

asyncTest('processDirtyBlocks: Structurizr onRendered（Visual モード）で requestPageFit が呼ばれる（回帰）', async () => {
  let mountedOpts = null;
  const h = createDiagramsHarness({
    structurizr: {
      mountBlock: async o => {
        mountedOpts = o;
        o.onRendered(o.viewportEl.querySelector('svg'), 'SystemContext');
      }
    }
  });

  h.mod.scheduleDiagramHydration({
    cachedKeys: new Map(),
    mermaidBlocks: [{ index: 0, kind: 'structurizr' }],
    dirtyBlocks: [{
      index: 0,
      kind: 'structurizr',
      code: 'workspace {}',
      cacheKey: 'c4-0',
      initialViewKey: 'SystemContext'
    }],
    activeContainer: h.activeContainer,
    generation: 0,
    isVisual: true,
    onRerender: () => {}
  });

  await new Promise(resolve => setImmediate(resolve));
  assert.ok(mountedOpts !== null, 'LucivoStructurizr.mountBlock が呼ばれること');
  // requestPageFit(stageViewport) が呼ばれると pageFit='pending' かつ rAF が 1 回以上予約される
  assert.strictEqual(h.rootEl.dataset.pageFit, 'pending', 'Structurizr onRendered が Visual モードで requestPageFit を起動すること');
  assert.ok(h.getRafCount() >= 1);
  assert.strictEqual(h.statusHistory[h.statusHistory.length - 1], '• All Diagrams Verified');
});

asyncTest('processDirtyBlocks: 同一ミリ秒内の連続 Mermaid 描画でも renderId が単調増加し衝突しない（回帰）', async () => {
  const origDateNow = Date.now;
  Date.now = () => 1700000000000;
  try {
    const h = createDiagramsHarness();
    h.mod.scheduleDiagramHydration({
      cachedKeys: new Map(),
      mermaidBlocks: [{ index: 0, kind: 'mermaid' }, { index: 0, kind: 'mermaid' }],
      dirtyBlocks: [
        { index: 0, kind: 'mermaid', code: 'graph TD\nA-->B', cacheKey: 'm-key-1', modeTag: 'std' },
        { index: 0, kind: 'mermaid', code: 'graph TD\nA-->C', cacheKey: 'm-key-2', modeTag: 'std' }
      ],
      activeContainer: h.activeContainer,
      generation: 0,
      isVisual: false,
      onRerender: () => {}
    });

    await new Promise(resolve => setImmediate(resolve));
    assert.strictEqual(h.renderIds.length, 2);
    assert.notStrictEqual(h.renderIds[0], h.renderIds[1], '同一 ms でも renderId が重複しないこと');
    assert.ok(/^mermaid-render-0-\d+$/.test(h.renderIds[0]));
    assert.ok(/^mermaid-render-0-\d+$/.test(h.renderIds[1]));
  } finally {
    Date.now = origDateNow;
  }
});

asyncTest('processDirtyBlocks: Mermaid 構文エラー時に一時 DOM を削除し LKG フォールバック / エラー表示する', async () => {
  let attempt = 0;
  const h = createDiagramsHarness({
    onMermaidRender: async id => {
      attempt += 1;
      if (attempt === 1) return { svg: `<svg id="${id}"><g>ok</g></svg>` };
      throw new Error('syntax error');
    }
  });

  // 1 回目成功（LKG に保存）→ 2 回目失敗（同一 index/modeTag で LKG 復元 + Visual requestPageFit）
  h.mod.scheduleDiagramHydration({
    cachedKeys: new Map(),
    mermaidBlocks: [{ index: 0, kind: 'mermaid' }],
    dirtyBlocks: [
      { index: 0, kind: 'mermaid', code: 'graph TD\nA-->B', cacheKey: 'm-ok', modeTag: 'vis-shapes' },
      { index: 0, kind: 'mermaid', code: 'broken', cacheKey: 'm-broken', modeTag: 'vis-shapes' }
    ],
    activeContainer: h.activeContainer,
    generation: 0,
    isVisual: true,
    onRerender: () => {}
  });

  await new Promise(resolve => setImmediate(resolve));
  assert.strictEqual(h.removedIds.length, 1, '失敗時に一時要素 d<renderId> が除去されること');
  assert.ok(h.removedIds[0].startsWith('dmermaid-render-0-'));
  assert.ok(h.viewports.get(0).innerHTML.includes('<g>ok</g>'), '直前の正常 SVG (LKG) が復元されること');
  assert.ok(h.toastHistory.some(msg => msg.includes('直前の正常状態')));
});

asyncTest('processDirtyBlocks: ライブラリ読込失敗時はエラーメッセージを描画し世代不一致は結果を破棄する', async () => {
  // ライブラリ読込失敗
  const hFail = createDiagramsHarness({ failLibraryLoad: true });
  hFail.mod.scheduleDiagramHydration({
    cachedKeys: new Map(),
    mermaidBlocks: [{ index: 0, kind: 'mermaid' }],
    dirtyBlocks: [{ index: 0, kind: 'mermaid', code: 'graph TD\nA-->B', cacheKey: 'm-fail', modeTag: 'std' }],
    activeContainer: hFail.activeContainer,
    generation: 0,
    isVisual: false,
    onRerender: () => {}
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(hFail.viewports.get(0).innerHTML.includes('Mermaid を読み込めませんでした'));

  // 世代不一致（generation=99 !== runtime.renderGeneration(0)）: 描画せず DOM 未変更
  const hStale = createDiagramsHarness();
  hStale.mod.scheduleDiagramHydration({
    cachedKeys: new Map(),
    mermaidBlocks: [{ index: 0, kind: 'mermaid' }],
    dirtyBlocks: [{ index: 0, kind: 'mermaid', code: 'graph TD\nA-->B', cacheKey: 'm-stale', modeTag: 'std' }],
    activeContainer: hStale.activeContainer,
    generation: 99,
    isVisual: false,
    onRerender: () => {}
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.strictEqual(hStale.renderIds.length, 0, '古い世代のジョブは mermaid.render を実行せず破棄されること');
});

async function runAsync() {
  for (const item of asyncTests) {
    try {
      await item.fn();
      testCount += 1;
    } catch (err) {
      console.error(`FAIL: ${item.name}`);
      throw err;
    }
  }
  console.log(`PASS: tests/render-pipeline-plan.test.cjs (${testCount} tests)`);
}

runAsync().catch(err => {
  console.error(err);
  process.exit(1);
});
