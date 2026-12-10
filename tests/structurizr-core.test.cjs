/**
 * tests/structurizr-core.test.cjs
 *
 * Structurizr（C4 モデル）コアモジュール（info-string / lexer / parser / view-resolver /
 * text-metrics / layout-engine / elk-layout / svg-renderer）の単体テスト（FR-STRUCTURIZR-001〜004, ARC-STRUCTURIZR-001〜005, TC-STRUCTURIZR-020〜025）。
 * 実行: node tests/structurizr-core.test.cjs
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

const { parseStructurizrInfoString } = loadTsModule('src/ts/diagram/structurizr/info-string.ts');
const { tokenizeStructurizrDsl } = loadTsModule('src/ts/diagram/structurizr/lexer.ts');
const { parseStructurizrDsl } = loadTsModule('src/ts/diagram/structurizr/parser.ts');
const { buildImpliedRelationships, resolveAllStructurizrViews } = loadTsModule('src/ts/diagram/structurizr/view-resolver.ts');
const { computeViewLayout } = loadTsModule('src/ts/diagram/structurizr/layout/layout-engine.ts');
const { ElkLayoutEngine } = loadTsModule('src/ts/diagram/structurizr/layout/elk-layout.ts');
const { moveNodeInViewLayout } = loadTsModule('src/ts/diagram/structurizr/layout/manual-geometry.ts');
const {
  applyWorkspaceJsonManualLayouts,
  serializeStructurizrWorkspaceJson
} = loadTsModule('src/ts/diagram/structurizr/workspace-json.ts');
const {
  resolveSafeRelativePath,
  resolveStructurizrIncludes
} = loadTsModule('src/ts/diagram/structurizr/include-resolver.ts');
const { renderStructurizrSvg } = loadTsModule('src/ts/diagram/structurizr/renderer/svg-renderer.ts');

async function runTests() {
  // 1. Info String 解析
  assert.strictEqual(parseStructurizrInfoString('mermaid'), null);
  assert.strictEqual(parseStructurizrInfoString(''), null);
  assert.deepStrictEqual(parseStructurizrInfoString('structurizr'), {
    lang: 'structurizr',
    initialViewKey: undefined
  });
  assert.deepStrictEqual(parseStructurizrInfoString('STRUCTURIZR-DSL view=Containers'), {
    lang: 'structurizr-dsl',
    initialViewKey: 'Containers'
  });
  assert.deepStrictEqual(parseStructurizrInfoString('structurizr view="System Context"'), {
    lang: 'structurizr',
    initialViewKey: 'System Context'
  });
  assert.deepStrictEqual(parseStructurizrInfoString('structurizr view=Containers layout="layouts/custom.workspace.json"'), {
    lang: 'structurizr',
    initialViewKey: 'Containers',
    layoutPath: 'layouts/custom.workspace.json'
  });

  // 2. Lexer（コメント・HEX カラー・エスケープ・行番号）
  const lexTokens = tokenizeStructurizrDsl([
    '// line comment',
    '# hash comment',
    '/* multi',
    '   comment */',
    'background #1168bd',
    'name "Hello \\"World\\"\\nLine2"'
  ].join('\n'));
  const wordsAndStrings = lexTokens.filter(t => t.type === 'WORD' || t.type === 'STRING');
  assert.strictEqual(wordsAndStrings[0].value, 'background');
  assert.strictEqual(wordsAndStrings[0].line, 5);
  assert.strictEqual(wordsAndStrings[1].value, '#1168bd');
  assert.strictEqual(wordsAndStrings[3].value, 'Hello "World"\nLine2');

  assert.throws(
    () => tokenizeStructurizrDsl('workspace {\n  name "unclosed'),
    err => err.name === 'StructurizrSyntaxError' && err.line === 2
  );

  // 3. 2 パス Parser（前方参照・ブロック内省略関係・グループ・スタイル・未対応構文安全スキップ）
  const sampleDsl = `
workspace "E-Commerce" "オンラインストア構成" {
  !identifiers flat
  !include extra.dsl

  model {
    u = person "顧客" "商品を購入する利用者" {
      -> web "ブラウザで利用" "HTTPS"
    }

    group "社内基盤" {
      shop = softwareSystem "EC プラットフォーム" "注文と在庫を管理" {
        group "フロントエンド" {
          web = container "Web アプリ" "SPA フロントエンド" "TypeScript / React" "Web" {
            properties {
              tier "edge"
            }
          }
        }
        api = container "API サーバー" "業務 API" "Go" {
          orderCtrl = component "注文コントローラ" "注文受付" "HTTP Handler"
          invSvc = component "在庫サービス" "在庫引当" "Domain Service"
          orderCtrl -> invSvc "在庫確認"
        }
        db = container "データベース" "注文・商品データ" "PostgreSQL" {
          tags "Database"
        }
        web -> orderCtrl "API 呼び出し" "JSON/HTTPS"
        invSvc -> db "SQL 読み書き" "TCP"
      }
    }

    group "空グループ" {
      unused = softwareSystem "未使用システム"
    }

    mail = softwareSystem "外部メール基盤" "通知メール送信" "External"
    api -> mail "注文確認メール送信" "SMTP"

    deploymentEnvironment "Production" {
      deploymentNode "AWS" {
        containerInstance web
      }
    }

    custom "LegacyDevice" "Hardware"
  }

  views {
    systemLandscape "Landscape" {
      include *
      exclude unused
      autoLayout tb 300 200
    }
    systemContext shop "Context" {
      include *
      autoLayout lr
    }
    container shop "Containers" {
      include *
      title "EC コンテナ構成"
      autoLayout tb
    }
    component api "Components" {
      include *
      autoLayout tb
    }
    dynamic shop "OrderFlow" {
      u -> web "注文する"
      autoLayout
    }
    theme https://static.structurizr.com/themes/default/theme.json
    styles {
      element "Database" {
        shape Cylinder
        background #2563EB
        color #FFFFFF
      }
      relationship "Relationship" {
        routing Orthogonal
        dashed true
      }
    }
  }
}
`;

  const ws = parseStructurizrDsl(sampleDsl);
  assert.strictEqual(ws.name, 'E-Commerce');
  assert.strictEqual(ws.views.length, 5);
  // 未対応構文が安全スキップされ警告収集されていること（dynamic / deploymentEnvironment は対応済みのため警告されない）
  assert.ok(ws.warnings.some(w => w.code === 'UNSUPPORTED_DIRECTIVE' && w.message.includes('!include')));
  assert.ok(ws.warnings.some(w => w.code === 'UNSUPPORTED_SYNTAX' && w.message.includes('custom')));
  assert.ok(!ws.warnings.some(w => w.message.includes('deploymentEnvironment')));
  assert.ok(!ws.warnings.some(w => w.message.includes('dynamic')));
  assert.ok(ws.warnings.some(w => w.code === 'THEME_IGNORED'));
  assert.strictEqual(ws.styles.elements.length, 1);
  assert.strictEqual(ws.styles.elements[0].shape, 'Cylinder');

  // 4. 暗黙的関係（Implied Relationships）と 5 種ビュー解決
  const implied = buildImpliedRelationships(ws.elements, ws.relationships);
  const byIdentifier = {};
  for (const el of Object.values(ws.elements)) {
    if (el.identifier) byIdentifier[el.identifier] = el;
  }
  // u -> web から u -> shop への暗黙的関係が生成されること
  assert.ok(implied.some(r => r.sourceId === byIdentifier.u.id && r.destinationId === byIdentifier.shop.id));
  // web -> orderCtrl から web -> api への暗黙的関係が生成されること
  assert.ok(implied.some(r => r.sourceId === byIdentifier.web.id && r.destinationId === byIdentifier.api.id));
  // invSvc -> db から api -> db への暗黙的関係が生成されること
  assert.ok(implied.some(r => r.sourceId === byIdentifier.api.id && r.destinationId === byIdentifier.db.id));
  // shop -> mail への暗黙的関係が生成されること
  assert.ok(implied.some(r => r.sourceId === byIdentifier.shop.id && r.destinationId === byIdentifier.mail.id));
  // 親子・自己関係が暗黙生成されないこと
  assert.ok(!implied.some(r => r.sourceId === r.destinationId));
  assert.ok(!implied.some(r => r.sourceId === byIdentifier.shop.id && r.destinationId === byIdentifier.api.id));

  const resolvedViews = resolveAllStructurizrViews(ws);
  assert.strictEqual(resolvedViews.length, 5);

  const landscape = resolvedViews[0];
  assert.strictEqual(landscape.spec.key, 'Landscape');
  // unused は exclude されているため含まれず、空グループも生成されないこと
  assert.ok(!landscape.nodes.some(n => n.element.identifier === 'unused'));
  assert.ok(!landscape.boundaries.some(b => b.label === '空グループ'));
  assert.ok(landscape.boundaries.some(b => b.label === '社内基盤'));

  const contextView = resolvedViews[1];
  assert.strictEqual(contextView.spec.key, 'Context');
  const shopInContext = contextView.nodes.find(n => n.element.identifier === 'shop');
  assert.ok(shopInContext);
  assert.strictEqual(shopInContext.drillDownViewKey, 'Containers');
  assert.ok(contextView.edges.some(e => e.sourceId === byIdentifier.u.id && e.destinationId === byIdentifier.shop.id && e.implied));
  assert.ok(contextView.edges.some(e => e.sourceId === byIdentifier.shop.id && e.destinationId === byIdentifier.mail.id && e.implied));

  const containerView = resolvedViews[2];
  assert.strictEqual(containerView.title, 'EC コンテナ構成');
  assert.ok(containerView.boundaries.some(b => b.kind === 'scope' && b.label === 'EC プラットフォーム'));
  assert.ok(containerView.boundaries.some(b => b.kind === 'group' && b.label === 'フロントエンド'));
  const apiInContainer = containerView.nodes.find(n => n.element.identifier === 'api');
  assert.strictEqual(apiInContainer.drillDownViewKey, 'Components');

  const componentView = resolvedViews[3];
  assert.ok(componentView.nodes.some(n => n.element.identifier === 'orderCtrl'));
  assert.ok(componentView.nodes.some(n => n.element.identifier === 'invSvc'));
  // 外部関係を持つ同システム他コンテナ web / db が含まれること
  assert.ok(componentView.nodes.some(n => n.element.identifier === 'web' && n.external));
  assert.ok(componentView.nodes.some(n => n.element.identifier === 'db' && n.external));

  // 5. views 省略時の既定 systemLandscape 自動生成
  const minimalWs = parseStructurizrDsl(`
workspace {
  model {
    a = person "User"
    b = softwareSystem "App"
    a -> b "Uses"
  }
}
`);
  assert.strictEqual(minimalWs.views.length, 1);
  assert.strictEqual(minimalWs.views[0].kind, 'systemLandscape');

  // 6. 致命的構文エラー（波括弧不一致）が行番号付きで例外を投げること
  assert.throws(
    () => parseStructurizrDsl('workspace {\n  model {\n    u = person "User"\n'),
    err => err.name === 'StructurizrSyntaxError' && err.line >= 1
  );

  // 7. manualLayout パススルー検証（Phase 2 手動座標で ELK を呼ばないこと）
  const manualView = {
    ...contextView,
    spec: {
      ...contextView.spec,
      manualLayout: {
        source: 'manual',
        width: 800,
        height: 500,
        nodes: { [byIdentifier.shop.id]: { x: 100, y: 120, width: 220, height: 110 } },
        edges: {}
      }
    }
  };
  let elkCalled = false;
  const fakeAutoEngine = {
    async layout() {
      elkCalled = true;
      throw new Error('Should not be called');
    }
  };
  const manualResult = await computeViewLayout(manualView, ws.styles, fakeAutoEngine);
  assert.strictEqual(elkCalled, false);
  assert.strictEqual(manualResult.source, 'manual');
  assert.strictEqual(manualResult.nodes[byIdentifier.shop.id].x, 100);

  // 8. ELK.js 実機レイアウト + SVG レンダリング検証（全 4 ビュー）
  const elkEngine = new ElkLayoutEngine();
  for (const rv of resolvedViews) {
    const layout = await computeViewLayout(rv, ws.styles, elkEngine);
    assert.strictEqual(layout.source, 'auto');
    assert.ok(layout.width >= 240 && layout.height >= 140, `layout dimensions valid for ${rv.spec.key}`);
    for (const node of rv.nodes) {
      const rect = layout.nodes[node.element.id];
      assert.ok(rect && rect.width > 0 && rect.height > 0, `node rect exists for ${node.element.name}`);
    }
    for (const boundary of rv.boundaries) {
      const rect = layout.nodes[boundary.id];
      assert.ok(rect && rect.width > 0 && rect.height > 0, `boundary rect exists for ${boundary.label}`);
    }
    const svg = renderStructurizrSvg(rv, layout, ws.styles);
    assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'));
    assert.ok(svg.includes('class="layer-boundaries"'));
    assert.ok(svg.includes('class="layer-edges"'));
    assert.ok(svg.includes('class="layer-nodes"'));
    assert.ok(svg.includes(`data-c4-view-key="${rv.spec.key}"`));
  }

  // Container ビューの SVG にカスタムスタイル（#2563EB, Cylinder）とドリルダウンバッジが含まれること
  const containerLayout = await computeViewLayout(containerView, ws.styles, elkEngine);
  const containerSvg = renderStructurizrSvg(containerView, containerLayout, ws.styles);
  assert.ok(containerSvg.includes('#2563EB'));
  assert.ok(containerSvg.includes('data-drilldown-view="Components"'));

  // 9. Phase 2a: !identifiers hierarchical（同名別親・group 非修飾・相対/上位/ドット修飾参照・views 内参照・式フィルタ識別）
  const hierDsl = `
workspace "Hierarchical Identifiers" {
  !identifiers hierarchical

  model {
    u = person "User" "利用者"

    sysA = softwareSystem "System A" {
      group "Frontend" {
        wa = container "Web App" "UI" "TypeScript" {
          -> api "Calls" "HTTPS"
        }
      }
      api = container "API A" "Backend A" "Go" {
        ctrl = component "Order Controller" "Handles orders"
        ctrl -> db "Reads" "SQL"
      }
      db = container "DB A" "Database A" "PostgreSQL" {
        tags "Database"
      }
      wa -> db "Direct Read"
    }

    sysB = softwareSystem "System B" {
      api = container "API B" "Backend B" "Rust"
    }

    u -> sysA.wa "Uses" "HTTPS"
    sysA.api -> sysB.api "Syncs" "gRPC"
  }

  views {
    systemContext sysA "SysAContext" {
      include *
      autoLayout lr
    }
    container sysA "SysAContainers" {
      include u sysA.wa sysA.api sysA.db
      exclude sysA.db
      autoLayout lr
    }
    component sysA.api "SysAApiComponents" {
      include *
      autoLayout tb
    }
  }
}
`;
  const hierWs = parseStructurizrDsl(hierDsl);
  assert.strictEqual(hierWs.warnings.length, 0, `unexpected warnings: ${JSON.stringify(hierWs.warnings)}`);
  const hierById = {};
  for (const el of Object.values(hierWs.elements)) {
    if (el.identifier) hierById[el.identifier] = el;
  }
  // group は階層識別子に含まれないこと（sysA.wa であり sysA.Frontend.wa ではない）
  assert.ok(hierById['sysA.wa'], 'sysA.wa should exist');
  assert.ok(hierById['sysA.api'], 'sysA.api should exist');
  assert.ok(hierById['sysA.api.ctrl'], 'sysA.api.ctrl should exist');
  assert.ok(hierById['sysB.api'], 'sysB.api should exist without duplicate warning');
  // 関係がすべて解決されていること（wa->api, ctrl->db, wa->db, u->sysA.wa, sysA.api->sysB.api）
  assert.strictEqual(hierWs.relationships.length, 5);
  assert.ok(hierWs.relationships.some(r => r.sourceId === hierById.u.id && r.destinationId === hierById['sysA.wa'].id));
  assert.ok(hierWs.relationships.some(r => r.sourceId === hierById['sysA.api'].id && r.destinationId === hierById['sysB.api'].id));
  assert.ok(hierWs.relationships.some(r => r.sourceId === hierById['sysA.api.ctrl'].id && r.destinationId === hierById['sysA.db'].id));
  // views の scope / include / exclude がドット修飾識別子で解決されていること
  const hierResolved = resolveAllStructurizrViews(hierWs);
  assert.strictEqual(hierResolved.length, 3);
  const sysAContainers = hierResolved[1];
  assert.ok(sysAContainers.nodes.some(n => n.element.identifier === 'sysA.wa'));
  assert.ok(sysAContainers.nodes.some(n => n.element.identifier === 'sysA.api'));
  assert.ok(!sysAContainers.nodes.some(n => n.element.identifier === 'sysA.db'), 'sysA.db should be excluded');
  const sysAApiComp = hierResolved[2];
  assert.strictEqual(sysAApiComp.spec.scopeElementId, hierById['sysA.api'].id);
  assert.ok(sysAApiComp.nodes.some(n => n.element.identifier === 'sysA.api.ctrl'));

  // 式フィルタ（element.tag==...）と同ビューのドット修飾識別子が両方警告なしで受理されること
  const exprFilterWs = parseStructurizrDsl(`
workspace {
  !identifiers hierarchical
  model {
    ss = softwareSystem "S" {
      wa = container "W"
      api = container "API" {
        tags "Core"
      }
    }
  }
  views {
    container ss "C" {
      include element.tag==Core ss.wa
    }
  }
}
`);
  assert.strictEqual(exprFilterWs.warnings.length, 0);
  assert.strictEqual(exprFilterWs.views[0].includes.length, 2);
  const exprFilterResolved = resolveAllStructurizrViews(exprFilterWs)[0];
  assert.strictEqual(exprFilterResolved.nodes.length, 2);

  // 10. Phase 2a: !const / !constant / !var 定数・変数展開と未定義保持
  const constDsl = `
!const ORG "Acme"
!constant PLATFORM "\${ORG} Cloud"
!var ENV "Staging"

workspace "\${PLATFORM}" "Environment: \${ENV} / \${UNDEFINED_VAR}" {
  !const PRIMARY_COLOR #0f766e

  model {
    u = person "\${ORG} User"
    s = softwareSystem "\${PLATFORM}" {
      !var ENV "Production"
      web = container "Web (\${ENV})" "Frontend" "TypeScript"
    }
    u -> web "Accesses \${ENV}"
  }

  views {
    container s "Main" {
      include *
      title "\${PLATFORM} - \${ENV}"
      autoLayout lr
    }
    styles {
      element "Container" {
        background \${PRIMARY_COLOR}
        color #ffffff
      }
    }
  }
}
`;
  const constWs = parseStructurizrDsl(constDsl);
  assert.strictEqual(constWs.warnings.length, 0, `unexpected const warnings: ${JSON.stringify(constWs.warnings)}`);
  assert.strictEqual(constWs.name, 'Acme Cloud');
  assert.strictEqual(constWs.description, 'Environment: Staging / ${UNDEFINED_VAR}');
  const constWeb = Object.values(constWs.elements).find(e => e.identifier === 'web');
  assert.strictEqual(constWeb.name, 'Web (Production)');
  assert.strictEqual(constWs.views[0].title, 'Acme Cloud - Production');
  assert.strictEqual(constWs.styles.elements[0].background, '#0f766e');

  // !const 再定義は警告を出し元の値を維持すること
  const dupConstWs = parseStructurizrDsl(`
!const APP "First"
!const APP "Second"
workspace "\${APP}" {
  model {
    s = softwareSystem "\${APP}"
  }
}
`);
  assert.strictEqual(dupConstWs.name, 'First');
  assert.ok(dupConstWs.warnings.some(w => w.code === 'DUPLICATE_IDENTIFIER'));

  // 11. Phase 2a: 内蔵 default テーマプリセットと styles 上書き優先順位・外部 URL 混在時の警告
  const themeDsl = `
workspace "Theme Test" {
  model {
    u = person "User"
    s = softwareSystem "Core" {
      db = container "DB" "Data" "PostgreSQL" {
        tags "Database"
      }
    }
    u -> db "Uses"
  }
  views {
    container s "Containers" {
      include *
      autoLayout lr
    }
    styles {
      element "Database" {
        shape Cylinder
        background #dc2626
        color #ffffff
      }
    }
    theme default
  }
}
`;
  const themeWs = parseStructurizrDsl(themeDsl);
  assert.strictEqual(themeWs.warnings.length, 0, `unexpected theme warnings: ${JSON.stringify(themeWs.warnings)}`);
  // theme default が先、ワークスペース styles が後に並ぶこと（styles の記述が theme より前でも上書きが効く）
  assert.ok(themeWs.styles.elements.some(s => s.tag === 'Person' && s.background === '#08427b'));
  assert.strictEqual(themeWs.styles.elements[themeWs.styles.elements.length - 1].tag, 'Database');
  const themeResolved = resolveAllStructurizrViews(themeWs)[0];
  const themeLayout = await computeViewLayout(themeResolved, themeWs.styles, elkEngine);
  const themeSvg = renderStructurizrSvg(themeResolved, themeLayout, themeWs.styles);
  assert.ok(themeSvg.includes('#08427b'), 'default theme Person color applied');
  assert.ok(themeSvg.includes('#dc2626'), 'workspace styles overrides default theme');

  // themes で default と外部 URL を混在指定した場合は default を適用しつつ外部 URL のみ警告
  const mixedThemeWs = parseStructurizrDsl(`
workspace "Mixed Theme" {
  model {
    u = person "User"
  }
  views {
    themes default https://example.com/custom-theme.json
  }
}
`);
  assert.ok(mixedThemeWs.styles.elements.some(s => s.tag === 'Person' && s.background === '#08427b'));
  assert.strictEqual(mixedThemeWs.warnings.length, 1);
  assert.strictEqual(mixedThemeWs.warnings[0].code, 'THEME_IGNORED');

  // 12. Phase 2b: 要素式フィルタ（tag AND/!=, type, parent, technology, properties, group, && / ||, 引用符付き式）
  const elExprDsl = `
workspace "Expressions Test" {
  model {
    u = person "User" {
      tags "Tag 1"
    }
    s1 = softwareSystem "System 1" {
      group "Frontend" {
        web = container "Web" "" "TypeScript" {
          tags "Core,Tier 1"
          properties {
            owner "team-a"
          }
        }
      }
      api = container "API" "" "Go" {
        tags "Core"
        properties {
          owner "team-a"
        }
      }
      worker = container "Worker" "" "Go" {
        tags "Batch"
        properties {
          owner "team-b"
        }
      }
    }
    s2 = softwareSystem "System 2" {
      extApi = container "External API" "" "Go" {
        tags "Core"
      }
    }
    u -> web "Uses"
    web -> api "Calls"
    api -> worker "Queues"
    api -> extApi "Integrates"
  }
  views {
    container s1 "TagAnd" {
      include "element.tag==Core,Tier 1"
    }
    container s1 "TypeAndParent" {
      include "element.type==Container && element.parent==s1"
      exclude element.tag==Batch
    }
    container s1 "TechOrGroup" {
      include "element.technology==Go || element.group==Frontend"
    }
    container s1 "PropAndNotTag" {
      include element.properties[owner]==team-a
      exclude "element.tag!=Tier 1"
    }
    container s1 "MultiSystemContainers" {
      include element.parent==s1 element.parent==s2
    }
    container s1 "CouplingBoth" {
      include ->api->
    }
    container s1 "CouplingAfferent" {
      include element==->api
    }
    container s1 "CouplingExpr" {
      include ->element.tag==Batch
    }
  }
}
`;
  const elExprWs = parseStructurizrDsl(elExprDsl);
  assert.strictEqual(elExprWs.warnings.length, 0, `unexpected warnings: ${JSON.stringify(elExprWs.warnings)}`);
  const elExprViews = Object.fromEntries(resolveAllStructurizrViews(elExprWs).map(v => [v.spec.key, v]));

  assert.deepStrictEqual(elExprViews.TagAnd.nodes.map(n => n.element.identifier), ['web']);
  assert.deepStrictEqual(elExprViews.TypeAndParent.nodes.map(n => n.element.identifier), ['web', 'api']);
  assert.deepStrictEqual(elExprViews.TechOrGroup.nodes.map(n => n.element.identifier), ['web', 'api', 'worker', 'extApi']);
  assert.deepStrictEqual(elExprViews.PropAndNotTag.nodes.map(n => n.element.identifier), ['web']);
  assert.deepStrictEqual(elExprViews.MultiSystemContainers.nodes.map(n => n.element.identifier), ['web', 'api', 'worker', 'extApi']);
  // ->api-> は api + web(流入) + worker(流出) + 外部システム s2(流出・C4 抽象度準拠)
  assert.deepStrictEqual(elExprViews.CouplingBoth.nodes.map(n => n.element.identifier), ['web', 'api', 'worker', 's2']);
  // element==->api は api + web(流入)
  assert.deepStrictEqual(elExprViews.CouplingAfferent.nodes.map(n => n.element.identifier), ['web', 'api']);
  // ->element.tag==Batch は worker + api(流入)
  assert.deepStrictEqual(elExprViews.CouplingExpr.nodes.map(n => n.element.identifier), ['api', 'worker']);

  // 13. Phase 2b: 関係式フィルタと記述順の逐次評価
  const relExprDsl = `
workspace "Relationship Expressions" {
  model {
    a = softwareSystem "A"
    b = softwareSystem "B"
    c = softwareSystem "C" {
      tags "Internal"
    }
    a -> b "Sync Call" "HTTPS" "Sync" {
      properties {
        protocol "http2"
      }
    }
    a -> c "Async Event" "Kafka" "Async"
    b -> c "DB Sync" "TCP" "Sync"
  }
  views {
    systemLandscape "ExcludeAsync" {
      include *
      exclude relationship.tag==Async
    }
    systemLandscape "OnlySyncViaWildcard" {
      include *
      exclude *->*
      include relationship.tag==Sync
    }
    systemLandscape "ExcludeThenReinclude" {
      include *
      exclude element.tag==Internal
      include c
      exclude a->b
    }
    systemLandscape "RelPropAndSource" {
      include *
      exclude *->*
      include "relationship.source==a && relationship.properties[protocol]==http2"
    }
  }
}
`;
  const relExprWs = parseStructurizrDsl(relExprDsl);
  assert.strictEqual(relExprWs.warnings.length, 0, `unexpected warnings: ${JSON.stringify(relExprWs.warnings)}`);
  const relExprViews = Object.fromEntries(resolveAllStructurizrViews(relExprWs).map(v => [v.spec.key, v]));

  // ExcludeAsync: 全 3 要素が残り、Async エッジのみ除外（残り 2 本）
  assert.strictEqual(relExprViews.ExcludeAsync.nodes.length, 3);
  assert.strictEqual(relExprViews.ExcludeAsync.edges.length, 2);
  assert.ok(relExprViews.ExcludeAsync.edges.every(e => !e.tags.includes('Async')));

  // OnlySyncViaWildcard: *->* で全関係除外後、Sync のみ復活（2 本）
  assert.strictEqual(relExprViews.OnlySyncViaWildcard.nodes.length, 3);
  assert.strictEqual(relExprViews.OnlySyncViaWildcard.edges.length, 2);

  // ExcludeThenReinclude: c が復活し、a->b のみ除外（残り a->c, b->c の 2 本）
  assert.strictEqual(relExprViews.ExcludeThenReinclude.nodes.length, 3);
  assert.strictEqual(relExprViews.ExcludeThenReinclude.edges.length, 2);
  assert.ok(relExprViews.ExcludeThenReinclude.edges.every(e => e.description !== 'Sync Call'));

  // RelPropAndSource: a->b（protocol=http2）の 1 本のみ
  assert.strictEqual(relExprViews.RelPropAndSource.edges.length, 1);
  assert.strictEqual(relExprViews.RelPropAndSource.edges[0].description, 'Sync Call');

  // 14. Phase 2b: filtered ビュー（公式 Cookbook 準拠: OR タグ判定・ベースビュー非表示・境界再構築・未定義 baseKey 警告）
  const filteredDsl = `
workspace "Filtered Views" {
  model {
    group "Group A" {
      a = softwareSystem "A" {
        tags "Tag 1"
      }
    }
    group "Group B" {
      b = softwareSystem "B" {
        tags "Tag 2"
      }
    }
    c = softwareSystem "C" {
      tags "Tag 3"
    }
    a -> b "A to B"
    b -> c "B to C"
  }
  views {
    systemLandscape "landscape" {
      include *
      autoLayout lr
    }
    filtered "landscape" include "Tag 1,Tag 2,Relationship" "landscape1" {
      title "Tag 1 & 2 Only"
      default
    }
    filtered "landscape" exclude "Tag 1" "landscape2"
    filtered "missingBase" include "Tag 1" "broken"
  }
}
`;
  const filteredWs = parseStructurizrDsl(filteredDsl);
  assert.strictEqual(filteredWs.warnings.length, 1);
  assert.strictEqual(filteredWs.warnings[0].code, 'UNKNOWN_REFERENCE');
  // ベースビュー "landscape" は公式仕様どおり一覧から隠れ、landscape1 と landscape2 の 2 件が表示される
  const filteredResolved = resolveAllStructurizrViews(filteredWs);
  assert.deepStrictEqual(filteredResolved.map(v => v.spec.key), ['landscape1', 'landscape2']);

  const f1 = filteredResolved[0];
  assert.strictEqual(f1.title, 'Tag 1 & 2 Only');
  assert.strictEqual(f1.spec.isDefault, true);
  assert.strictEqual(f1.spec.autoLayout.direction, 'lr');
  assert.deepStrictEqual(f1.nodes.map(n => n.element.identifier), ['a', 'b']);
  assert.strictEqual(f1.edges.length, 1);
  assert.strictEqual(f1.edges[0].description, 'A to B');
  assert.strictEqual(f1.boundaries.length, 2);

  const f2 = filteredResolved[1];
  assert.deepStrictEqual(f2.nodes.map(n => n.element.identifier), ['b', 'c']);
  assert.strictEqual(f2.edges.length, 1);
  assert.strictEqual(f2.edges[0].description, 'B to C');
  // Group A はノードが除外されたため境界も消えていること
  assert.deepStrictEqual(f2.boundaries.map(b => b.label), ['Group B']);

  // 15. Phase 2c (TC-STRUCTURIZR-024): dynamic ビュー（連番・並列 { { } { } }・明示順序・関係識別子束縛・継承・往復ラベル分離）
  const dynamicDsl = `
workspace "Dynamic Checkout" {
  !identifiers hierarchical

  model {
    customer = person "顧客"
    shop = softwareSystem "Shop" {
      web = container "Web UI" "SPA" "TypeScript"
      api = container "Order API" "REST" "Go" {
        ctrl = component "CheckoutCtrl"
        svc = component "OrderSvc"
        ctrl -> svc "注文検証"
      }
      db = container "Order DB" "PostgreSQL" "PostgreSQL" {
        tags "Database"
      }
      audit = container "Audit Queue" "Kafka" "Kafka"
      authRel = web -> api "注文リクエスト送信" "JSON / HTTPS"
      api -> db "在庫ロック" "SQL"
      api -> audit "監査ログ発行" "Kafka" {
        tags "Async"
      }
      api -> web "注文完了応答" "JSON / HTTPS"
    }
    pay = softwareSystem "Payment SaaS"
    shop.api -> pay "与信確保" "HTTPS"
    submitRel = customer -> shop.web "注文確定押下" "HTTPS"
  }

  views {
    dynamic shop "CheckoutFlow" "決済確定フロー" {
      submitRel
      web -> api "注文作成依頼" {
        {
          api -> db "在庫数をロック"
          db -> api "ロック完了"
        }
        {
          api -> pay
        }
      }
      api -> audit
      10: api -> web "注文番号返却"
      autoLayout lr
    }

    dynamic shop.api "ApiInternalFlow" {
      title "API 内部コンポーネントフロー"
      web -> ctrl "POST /orders"
      ctrl -> svc
      svc -> db "INSERT orders"
      autoLayout tb
    }

    dynamic * "SystemFlow" {
      customer -> shop "注文する"
      shop -> pay "決済する"
      autoLayout lr
    }

    component shop.api "ApiComponents" {
      include *
    }

    styles {
      relationship "Async" {
        color #d97706
        dashed true
      }
    }
  }
}
`;
  const dynWs = parseStructurizrDsl(dynamicDsl);
  assert.strictEqual(dynWs.warnings.length, 0, `unexpected dynamic warnings: ${JSON.stringify(dynWs.warnings)}`);
  const dynViews = Object.fromEntries(resolveAllStructurizrViews(dynWs).map(v => [v.spec.key, v]));

  const checkout = dynViews.CheckoutFlow;
  assert.ok(checkout);
  assert.strictEqual(checkout.title, '決済確定フロー');
  assert.strictEqual(checkout.subtitle, 'Dynamic');
  // ステップ順: 1(submitRel), 2(web->api), 並列1: 3(api->db)->4(db->api), 並列2: 3(api->pay), 合流後: 5(api->audit), 明示: 10(api->web)
  assert.deepStrictEqual(checkout.edges.map(e => e.stepOrder), ['1', '2', '3', '4', '3', '5', '10']);
  // モデル関係からの description / technology / tags 継承
  assert.strictEqual(checkout.edges[0].description, '注文確定押下');
  assert.strictEqual(checkout.edges[0].technology, 'HTTPS');
  assert.strictEqual(checkout.edges[1].description, '注文作成依頼'); // 上書き
  assert.strictEqual(checkout.edges[1].technology, 'JSON / HTTPS'); // モデルから継承
  assert.strictEqual(checkout.edges[4].description, '与信確保'); // 省略時はモデルから継承
  assert.ok(checkout.edges[5].tags.includes('Async')); // タグもモデル関係から継承
  // Shop の Software System 境界とドリルダウンが生成されること
  assert.ok(checkout.boundaries.some(b => b.kind === 'scope' && b.label === 'Shop'));
  const apiNodeInCheckout = checkout.nodes.find(n => n.element.identifier === 'shop.api');
  assert.strictEqual(apiNodeInCheckout.drillDownViewKey, 'ApiComponents');

  // 往復エッジ（web -> api と api -> web、api -> db と db -> api）を含む ELK レイアウトと SVG 描画検証
  const checkoutLayout = await computeViewLayout(checkout, dynWs.styles, elkEngine);
  const checkoutSvg = renderStructurizrSvg(checkout, checkoutLayout, dynWs.styles);
  assert.ok(checkoutSvg.includes('class="c4-step-badge"'));
  assert.ok(checkoutSvg.includes('data-step-order="1"'));
  assert.ok(checkoutSvg.includes('data-step-order="5"'));
  assert.ok(checkoutSvg.includes('data-step-order="10"'));
  assert.ok(checkoutSvg.includes('#d97706'), 'custom Async relationship color reflected');
  // ラベル位置が互いに衝突していないこと
  const labelPositions = checkout.edges.map(e => checkoutLayout.edges[e.id]?.labelPosition).filter(Boolean);
  assert.strictEqual(labelPositions.length, checkout.edges.length);
  for (let i = 0; i < labelPositions.length; i += 1) {
    for (let j = i + 1; j < labelPositions.length; j += 1) {
      const dist = Math.hypot(labelPositions[i].x - labelPositions[j].x, labelPositions[i].y - labelPositions[j].y);
      assert.ok(dist >= 20, `edge labels ${i} and ${j} should not overlap (dist=${dist})`);
    }
  }

  // Container スコープの dynamic ビュー（Component 境界）
  const apiInternal = dynViews.ApiInternalFlow;
  assert.strictEqual(apiInternal.title, 'API 内部コンポーネントフロー');
  assert.ok(apiInternal.boundaries.some(b => b.kind === 'scope' && b.label === 'Order API'));
  assert.deepStrictEqual(apiInternal.edges.map(e => e.stepOrder), ['1', '2', '3']);
  assert.strictEqual(apiInternal.edges[1].description, '注文検証');

  // ワイルドカード (*) スコープの dynamic ビュー（暗黙的関係 shop -> pay も継承可能）
  const sysFlow = dynViews.SystemFlow;
  assert.deepStrictEqual(sysFlow.edges.map(e => e.stepOrder), ['1', '2']);
  assert.strictEqual(sysFlow.boundaries.length, 0);

  // 16. Phase 2d (TC-STRUCTURIZR-025): deploymentEnvironment / deploymentGroup / deployment ビュー解決・式フィルタ・レイアウト検証
  const deploymentDsl = `
workspace "Cloud Deployment" {
  model {
    shop = softwareSystem "Shop" {
      web = container "Web UI" "SPA" "TypeScript"
      api = container "Order API" "REST" "Go" {
        ctrl = component "OrderCtrl"
      }
      db = container "Order DB" "Data" "PostgreSQL" {
        tags "Database"
      }
      web -> api "Calls API" "HTTPS"
      api -> db "Queries" "SQL"
    }
    extPay = softwareSystem "Payment SaaS" {
      tags "External"
    }
    api -> extPay "Charges card" "HTTPS"

    prod = deploymentEnvironment "Production" {
      az1 = deploymentGroup "AZ-1"
      az2 = deploymentGroup "AZ-2"

      aws = deploymentNode "AWS Cloud" "Cloud" "ap-northeast-1" {
        alb = infrastructureNode "ALB" "Load Balancer" "AWS ALB"

        webCluster = deploymentNode "Web Cluster" "" "ECS Fargate" "" 2 {
          web1 = containerInstance web az1,az2
        }

        az1Node = deploymentNode "Subnet AZ-1" {
          deploymentGroup az1
          api1 = containerInstance api
          db1 = containerInstance db
        }

        az2Node = deploymentNode "Subnet AZ-2" {
          deploymentGroup az2
          api2 = containerInstance api
          db2 = containerInstance db
        }

        standbyHost = deploymentNode "Cold Standby Host" "Empty VM" "EC2" {
          instances "1..2"
        }

        alb -> web1 "Forwards HTTPS" "HTTPS"
      }

      saasCloud = deploymentNode "Stripe Cloud" {
        payInst = softwareSystemInstance extPay az1,az2
      }
    }
  }

  views {
    deployment * prod "FullProd" {
      include *
      title "本番環境全体配置図"
      autoLayout lr
    }

    deployment shop "Production" "ShopScoped" {
      include *
      exclude standbyHost
      autoLayout tb
    }

    deployment * prod "InfraAndDbOnly" {
      include "element.type==InfrastructureNode || element.tag==Database"
      autoLayout lr
    }

    component api "ApiComponents" {
      include *
    }

    styles {
      element "Database" {
        shape Cylinder
        background #2563eb
        color #ffffff
      }
      element "Deployment Node" {
        border solid
      }
    }
  }
}
`;
  const depWs = parseStructurizrDsl(deploymentDsl);
  assert.strictEqual(depWs.warnings.length, 0, `unexpected deployment warnings: ${JSON.stringify(depWs.warnings)}`);
  const depViews = Object.fromEntries(resolveAllStructurizrViews(depWs).map(v => [v.spec.key, v]));

  const fullProd = depViews.FullProd;
  assert.ok(fullProd);
  assert.strictEqual(fullProd.title, '本番環境全体配置図');
  assert.strictEqual(fullProd.subtitle, 'Deployment (Production)');
  // 複合 deploymentNode（AWS Cloud, Web Cluster, Subnet AZ-1, Subnet AZ-2, Stripe Cloud）が境界になること
  const depBoundaries = fullProd.boundaries.filter(b => b.kind === 'deploymentNode');
  assert.deepStrictEqual(
    depBoundaries.map(b => b.label),
    ['AWS Cloud', 'Web Cluster', 'Subnet AZ-1', 'Subnet AZ-2', 'Stripe Cloud']
  );
  // 子を持たない Cold Standby Host は葉ノード（ResolvedNode）として描画されること
  assert.ok(fullProd.nodes.some(n => n.element.name === 'Cold Standby Host' && n.element.instances === '1..2'));
  assert.ok(fullProd.nodes.some(n => n.element.kind === 'infrastructureNode' && n.element.name === 'ALB'));
  // deploymentGroup 分離検証:
  // alb->web1(1) + web1->api1(1) + web1->api2(1) + api1->db1(1, az1同士のみ!) + api2->db2(1, az2同士のみ!) + api1->payInst(1) + api2->payInst(1) = 計 7 本
  // （api1 -> db2 や api2 -> db1 のクロス AZ 関係が生成されないこと！）
  assert.strictEqual(fullProd.edges.length, 7, `expected 7 edges, got ${fullProd.edges.length}`);
  // api1 インスタンスに ApiComponents へのドリルダウンが設定されていること
  const apiInstNode = fullProd.nodes.find(n => n.element.name === 'Order API');
  assert.strictEqual(apiInstNode.drillDownViewKey, 'ApiComponents');

  // ELK 複合レイアウト + SVG 描画（c4-boundary-deployment・×2 バッジ・Cylinder 継承）
  const fullProdLayout = await computeViewLayout(fullProd, depWs.styles, elkEngine);
  const fullProdSvg = renderStructurizrSvg(fullProd, fullProdLayout, depWs.styles);
  assert.ok(fullProdSvg.includes('c4-boundary-deployment'));
  assert.ok(fullProdSvg.includes('data-instances="2"'));
  assert.ok(fullProdSvg.includes('×2'));
  assert.ok(fullProdSvg.includes('#2563eb'), 'Database tag style inherited by containerInstance');

  // ShopScoped: standbyHost が除外され、外部システムインスタンス payInst は external=true として含まれること
  const shopScoped = depViews.ShopScoped;
  assert.ok(!shopScoped.nodes.some(n => n.element.name === 'Cold Standby Host'));
  const extPayNode = shopScoped.nodes.find(n => n.element.kind === 'softwareSystemInstance');
  assert.ok(extPayNode && extPayNode.external === true);

  // InfraAndDbOnly: 式フィルタ element.type==InfrastructureNode || element.tag==Database で ALB と DB インスタンス＋それらの親 deploymentNode のみが残ること
  const infraDb = depViews.InfraAndDbOnly;
  assert.strictEqual(infraDb.nodes.length, 3); // ALB, db1, db2
  assert.ok(infraDb.boundaries.some(b => b.label === 'AWS Cloud'));
  assert.ok(!infraDb.boundaries.some(b => b.label === 'Web Cluster'));

  // 14. TC-STRUCTURIZR-026: workspace.json 手動座標マッピング・複合境界算出・vertices・版ずれフォールバック
  const manualDsl = `
workspace "Manual Layout Spec" {
  !identifiers hierarchical
  model {
    u = person "利用者"
    sys = softwareSystem "注文システム" {
      group "Frontend" {
        web = container "Web UI" "SPA" "TS"
      }
      api = container "Order API" "REST" "Go" {
        tags "Core"
      }
      u -> web "アクセス" "HTTPS"
      web -> api "注文送信" "JSON"
    }
    ext = softwareSystem "決済基盤"
    sys.api -> ext "決済要求" "HTTPS"
  }
  views {
    container sys "Containers" {
      include *
      autoLayout tb
    }
    filtered "Containers" include "Element,Relationship" "FilteredContainers"
    systemContext sys "ContextDrift" {
      include *
      autoLayout lr
    }
  }
}
`;
  const manualWs = parseStructurizrDsl(manualDsl);
  const manualViews = resolveAllStructurizrViews(manualWs);
  const sampleWorkspaceJson = JSON.stringify({
    model: {
      people: [
        {
          id: '101',
          name: '利用者',
          properties: { 'structurizr.dsl.identifier': 'u' },
          relationships: [
            { id: '201', sourceId: '101', destinationId: '103', description: 'アクセス', technology: 'HTTPS' }
          ]
        }
      ],
      softwareSystems: [
        {
          id: '102',
          name: '注文システム',
          containers: [
            {
              id: '103',
              name: 'Web UI',
              relationships: [
                { id: '202', sourceId: '103', destinationId: '104', description: '注文送信', technology: 'JSON' }
              ]
            },
            {
              id: '104',
              name: 'Order API',
              relationships: [
                { id: '203', sourceId: '104', destinationId: '105', description: '決済要求', technology: 'HTTPS' }
              ]
            }
          ]
        },
        {
          id: '105',
          name: '決済基盤'
        }
      ]
    },
    views: {
      containerViews: [
        {
          key: 'Containers',
          dimensions: { width: 2800, height: 1800 },
          elements: [
            { id: '101', x: 1800, y: 120 },
            { id: '103', x: 1000, y: 500 },
            { id: '104', x: 300, y: 900 },
            { id: '105', x: 1800, y: 1200 }
          ],
          relationships: [
            { id: '202', vertices: [{ x: 600, y: 560 }, { x: 600, y: 820 }], position: 40 }
          ]
        }
      ],
      filteredViews: [
        {
          key: 'FilteredContainers',
          baseViewKey: 'Containers',
          mode: 'Include',
          tags: ['Element', 'Core']
        }
      ],
      systemContextViews: [
        {
          key: 'ContextDrift',
          // ext (105) が欠けている版ずれ JSON -> autoLayout へフォールバックすること
          elements: [
            { id: '101', x: 200, y: 200 },
            { id: '102', x: 800, y: 200 }
          ]
        }
      ]
    }
  });

  // 不正 JSON は例外を投げず 0 を返すこと
  assert.strictEqual(applyWorkspaceJsonManualLayouts(manualWs, manualViews, '{broken json'), 0);

  const appliedCount = applyWorkspaceJsonManualLayouts(manualWs, manualViews, sampleWorkspaceJson);
  assert.strictEqual(appliedCount, 1); // FilteredContainers のみ一覧に残る（Containers はベース秘匿、ContextDrift は欠落スキップ）

  // 秘匿されていない FilteredContainers に manualLayout が注入されていること
  const manualFilteredResolved = manualViews.find(v => v.spec.key === 'FilteredContainers');
  assert.ok(manualFilteredResolved && manualFilteredResolved.spec.manualLayout);
  const fLayout = await computeViewLayout(manualFilteredResolved, manualWs.styles, elkEngine);
  assert.strictEqual(fLayout.source, 'manual');
  const uNode = manualFilteredResolved.nodes.find(n => n.element.name === '利用者');
  const webNode = manualFilteredResolved.nodes.find(n => n.element.name === 'Web UI');
  const apiNode = manualFilteredResolved.nodes.find(n => n.element.name === 'Order API');
  assert.strictEqual(fLayout.nodes[uNode.element.id].x, 900); // 1800 * 0.5
  assert.strictEqual(fLayout.nodes[webNode.element.id].x, 500); // 1000 * 0.5
  assert.strictEqual(fLayout.nodes[apiNode.element.id].x, 150); // 300 * 0.5
  // 複合境界（scope: 注文システム、group: Frontend）の外接矩形が子ノードを包含していること
  const scopeBoundary = manualFilteredResolved.boundaries.find(b => b.kind === 'scope');
  const groupBoundary = manualFilteredResolved.boundaries.find(b => b.kind === 'group');
  assert.ok(scopeBoundary && fLayout.nodes[scopeBoundary.id]);
  assert.ok(groupBoundary && fLayout.nodes[groupBoundary.id]);
  assert.ok(fLayout.nodes[scopeBoundary.id].x < fLayout.nodes[apiNode.element.id].x);
  assert.ok(
    fLayout.nodes[scopeBoundary.id].x + fLayout.nodes[scopeBoundary.id].width
      > fLayout.nodes[webNode.element.id].x + fLayout.nodes[webNode.element.id].width
  );
  // 折れ線 vertices（2 頂点 + 始終点 = 4 点）が反映されていること
  const webToApiEdge = manualFilteredResolved.edges.find(e => e.sourceId === webNode.element.id && e.destinationId === apiNode.element.id);
  assert.strictEqual(fLayout.edges[webToApiEdge.id].points.length, 4);
  assert.deepStrictEqual(fLayout.edges[webToApiEdge.id].points[1], { x: 300, y: 280 });
  const manualSvg = renderStructurizrSvg(manualFilteredResolved, fLayout, manualWs.styles);
  assert.ok(manualSvg.includes('data-c4-layout-source="manual"'));

  // 版ずれビュー ContextDrift は manualLayout が undefined のまま autoLayout へフォールバックすること
  const driftView = manualViews.find(v => v.spec.key === 'ContextDrift');
  assert.ok(driftView && driftView.spec.manualLayout === undefined);
  const driftLayout = await computeViewLayout(driftView, manualWs.styles, elkEngine);
  assert.strictEqual(driftLayout.source, 'auto');

  // 15. TC-STRUCTURIZR-027: 要素ドラッグ座標更新（moveNodeInViewLayout）と workspace.json 往復シリアライズ検証
  // fLayout において uNode（利用者）を移動しても、未接続の web->api エッジの中間 vertices は保持され、
  // 続いて webNode を右方向へ大きく移動すると親境界（Frontend / 注文システム）の外接矩形が追従拡張されること
  const movedUserLayout = moveNodeInViewLayout(manualFilteredResolved, fLayout, uNode.element.id, { x: 1050, y: 180 });
  assert.strictEqual(movedUserLayout.source, 'manual');
  assert.strictEqual(movedUserLayout.nodes[uNode.element.id].x, 1050);
  assert.strictEqual(movedUserLayout.nodes[uNode.element.id].y, 180);
  // 未接続の webToApiEdge の 2 つの中間 vertices が保持されていること
  assert.strictEqual(movedUserLayout.edges[webToApiEdge.id].points.length, 4);
  assert.deepStrictEqual(movedUserLayout.edges[webToApiEdge.id].points[1], { x: 300, y: 280 });

  const oldGroupRight = movedUserLayout.nodes[groupBoundary.id].x + movedUserLayout.nodes[groupBoundary.id].width;
  const movedWebLayout = moveNodeInViewLayout(manualFilteredResolved, movedUserLayout, webNode.element.id, { x: 780, y: 340 });
  assert.strictEqual(movedWebLayout.nodes[webNode.element.id].x, 780);
  assert.strictEqual(movedWebLayout.nodes[webNode.element.id].y, 340);
  const newGroupRight = movedWebLayout.nodes[groupBoundary.id].x + movedWebLayout.nodes[groupBoundary.id].width;
  assert.ok(newGroupRight > oldGroupRight + 200, 'parent group boundary expanded to follow dragged child');

  // serializeStructurizrWorkspaceJson -> 新規パースした Workspace へ applyWorkspaceJsonManualLayouts で完全往復一致すること
  const exportedJson = serializeStructurizrWorkspaceJson(manualWs, manualViews, {
    FilteredContainers: movedUserLayout,
    ContextDrift: driftLayout
  });
  const roundTripWs = parseStructurizrDsl(manualDsl);
  const roundTripViews = resolveAllStructurizrViews(roundTripWs);
  const rtApplied = applyWorkspaceJsonManualLayouts(roundTripWs, roundTripViews, exportedJson);
  assert.strictEqual(rtApplied, 2); // FilteredContainers と ContextDrift の両方が再現されること

  const rtFiltered = roundTripViews.find(v => v.spec.key === 'FilteredContainers');
  assert.ok(rtFiltered && rtFiltered.spec.manualLayout);
  const rtUser = rtFiltered.nodes.find(n => n.element.name === '利用者');
  const rtWeb = rtFiltered.nodes.find(n => n.element.name === 'Web UI');
  const rtApi = rtFiltered.nodes.find(n => n.element.name === 'Order API');
  assert.strictEqual(rtFiltered.spec.manualLayout.nodes[rtUser.element.id].x, 1050);
  assert.strictEqual(rtFiltered.spec.manualLayout.nodes[rtUser.element.id].y, 180);
  assert.strictEqual(rtFiltered.spec.manualLayout.nodes[rtWeb.element.id].x, 500);
  assert.strictEqual(rtFiltered.spec.manualLayout.nodes[rtApi.element.id].x, 150);
  const rtWebApiEdge = rtFiltered.edges.find(e => e.sourceId === rtWeb.element.id && e.destinationId === rtApi.element.id);
  assert.strictEqual(rtFiltered.spec.manualLayout.edges[rtWebApiEdge.id].points.length, 4);
  assert.deepStrictEqual(rtFiltered.spec.manualLayout.edges[rtWebApiEdge.id].points[1], { x: 300, y: 280 });

  // deployment + dynamic を含む複合ワークスペースの往復検証
  const depRoundTripViews = resolveAllStructurizrViews(depWs);
  const depLayoutsByKey = {};
  for (const v of depRoundTripViews) {
    depLayoutsByKey[v.spec.key] = await computeViewLayout(v, depWs.styles, elkEngine);
  }
  const depExportedJson = serializeStructurizrWorkspaceJson(depWs, depRoundTripViews, depLayoutsByKey);
  const depReloadedWs = parseStructurizrDsl(deploymentDsl);
  const depReloadedViews = resolveAllStructurizrViews(depReloadedWs);
  const depApplied = applyWorkspaceJsonManualLayouts(depReloadedWs, depReloadedViews, depExportedJson);
  assert.strictEqual(depApplied, depReloadedViews.length);

  // 19. Person 形状の枠なし人型シルエット（透明ヒット領域＋頭・肩シルエット）とキャンバス文字色の検証
  const personIconSvg = renderStructurizrSvg(rtFiltered, movedUserLayout, roundTripWs.styles);
  assert.ok(personIconSvg.includes('<rect class="c4-person-hit"'), 'Person renders transparent hit rect without visible box');
  assert.ok(
    /<g class="c4-person-icon"><circle [^>]*fill="[^"]+"[^>]*\/><path [^>]*fill="[^"]+"[^>]*\/><\/g>/.test(personIconSvg),
    'Person renders sculpted head circle and shoulders path with theme fill'
  );
  assert.ok(personIconSvg.includes('fill="var(--c4-edge-label-text, #1E293B)"'), 'Person title uses canvas-adaptive text color');
  const personRect = movedUserLayout.nodes[rtUser.element.id];
  assert.ok(personRect.height >= 128, `Person box height (${personRect.height}) accommodates silhouette and text`);

  // 20. ドラッグ移動後の直交（Orthogonal）エッジ保持・未接続エッジ端点保持・Direct 指定時の直線維持
  const assertAllSegmentsOrthogonal = (points, label) => {
    assert.ok(points.length >= 2, `${label}: expected >= 2 points`);
    for (let i = 0; i < points.length - 1; i++) {
      const dx = Math.abs(points[i + 1].x - points[i].x);
      const dy = Math.abs(points[i + 1].y - points[i].y);
      assert.ok(
        dx < 0.2 || dy < 0.2,
        `${label}: segment ${i} is diagonal (${points[i].x},${points[i].y}) -> (${points[i + 1].x},${points[i + 1].y})`
      );
    }
  };

  const orthoDsl = `
    workspace "OrthoDrag" {
      model {
        u = person "User"
        web = softwareSystem "Web App"
        api = softwareSystem "API"
        db = softwareSystem "Database"
        u -> web "Uses"
        web -> api "Calls"
        api -> db "Reads" "SQL" "DirectEdge"
      }
      views {
        systemLandscape "Landscape" {
          include *
          autoLayout tb
        }
        styles {
          relationship "DirectEdge" {
            routing Direct
          }
        }
      }
    }
  `;
  const orthoWs = parseStructurizrDsl(orthoDsl);
  const orthoViews = resolveAllStructurizrViews(orthoWs);
  const orthoView = orthoViews[0];
  const orthoAutoLayout = await computeViewLayout(orthoView, orthoWs.styles, elkEngine);
  const orthoUser = orthoView.nodes.find(n => n.element.name === 'User');
  const orthoWeb = orthoView.nodes.find(n => n.element.name === 'Web App');
  const orthoApi = orthoView.nodes.find(n => n.element.name === 'API');
  const orthoDb = orthoView.nodes.find(n => n.element.name === 'Database');
  const uToWeb = orthoView.edges.find(e => e.sourceId === orthoUser.element.id && e.destinationId === orthoWeb.element.id);
  const webToApi = orthoView.edges.find(e => e.sourceId === orthoWeb.element.id && e.destinationId === orthoApi.element.id);
  const apiToDb = orthoView.edges.find(e => e.sourceId === orthoApi.element.id && e.destinationId === orthoDb.element.id);

  // User を斜めにドラッグ移動しても、接続エッジ (u->web) は直角を保ち、未接続エッジ (web->api) は元の端点・折れ点を完全保持すること
  const userStart = orthoAutoLayout.nodes[orthoUser.element.id];
  const draggedOrtho = moveNodeInViewLayout(
    orthoView,
    orthoAutoLayout,
    orthoUser.element.id,
    { x: userStart.x + 185, y: userStart.y + 70 },
    undefined,
    orthoWs.styles
  );
  assertAllSegmentsOrthogonal(draggedOrtho.edges[uToWeb.id].points, 'u->web after diagonal drag');
  assert.ok(draggedOrtho.edges[uToWeb.id].points.length >= 3, 'u->web has orthogonal bend points after diagonal drag');
  assert.deepStrictEqual(
    draggedOrtho.edges[webToApi.id].points,
    orthoAutoLayout.edges[webToApi.id].points,
    'unconnected edge preserves exact ELK endpoints and bends'
  );

  // Direct スタイル指定エッジに接続するノード (Database) を斜めに移動した場合は 2 点の直線のままになること
  const dbStart = draggedOrtho.nodes[orthoDb.element.id];
  const draggedDirect = moveNodeInViewLayout(
    orthoView,
    draggedOrtho,
    orthoDb.element.id,
    { x: dbStart.x + 210, y: dbStart.y + 85 },
    undefined,
    orthoWs.styles
  );
  assert.strictEqual(draggedDirect.edges[apiToDb.id].points.length, 2, 'Direct routing edge remains a 2-point straight segment');
  assertAllSegmentsOrthogonal(draggedDirect.edges[uToWeb.id].points, 'u->web stays orthogonal after moving unrelated node');

  // ドラッグ後の直交エッジが workspace.json 往復後も直交性を維持すること
  const orthoJson = serializeStructurizrWorkspaceJson(orthoWs, orthoViews, { Landscape: draggedOrtho });
  const orthoReloadWs = parseStructurizrDsl(orthoDsl);
  const orthoReloadViews = resolveAllStructurizrViews(orthoReloadWs);
  assert.strictEqual(applyWorkspaceJsonManualLayouts(orthoReloadWs, orthoReloadViews, orthoJson), 1);
  const reloadedUToWeb = orthoReloadViews[0].edges.find(
    e => e.description === 'Uses'
  );
  assertAllSegmentsOrthogonal(
    orthoReloadViews[0].spec.manualLayout.edges[reloadedUToWeb.id].points,
    'u->web after workspace.json round-trip'
  );
  // 21. TC-STRUCTURIZR-028: !elements / !element / !relationships / !relationship / !impliedRelationships 補助ディレクティブ検証
  const bulkDirectiveDsl = `
workspace "BulkDirectives" {
  !impliedRelationships false

  model {
    u = person "利用者"
    sys = softwareSystem "決済システム" {
      web = container "Web UI" "SPA" "TypeScript"
      api = container "Order API" "注文処理" "Go"
      worker = container "Worker" "非同期処理" "Go"
      db = container "DB" "永続化" "PostgreSQL"

      u -> web "利用する" "HTTPS"
      rApi = web -> api "API 呼び出し" "JSON"
      api -> worker "イベント発行" "AMQP" "Async"
      api -> db "読み書き" "SQL"
    }

    !elements element.type==Container {
      tag "Service"
      properties {
        tier "app"
      }
    }

    !elements element.tag==Service && element.technology==Go {
      tags "GoRuntime,Observable"
      description "Go ベースのマイクロサービス"
      url "https://internal.example/go-service"
      properties {
        runtime "go1.24"
      }
    }

    !element web {
      tag "Frontend"
      technology "React 19"
    }

    !relationships relationship.tag==Async {
      tag "EventDriven"
      technology "Kafka"
      properties {
        delivery "at-least-once"
      }
    }

    !relationships web -> api {
      description "REST API 呼び出し"
      properties {
        auth "JWT"
      }
    }

    !relationship rApi {
      tag "CriticalPath"
    }
  }

  views {
    systemContext sys "Context" {
      include *
      autoLayout lr
    }
    container sys "Containers" {
      include *
      autoLayout lr
    }
    filtered "Containers" include "GoRuntime" "GoOnly"
    styles {
      element "GoRuntime" {
        background #0EA5E9
        color #FFFFFF
      }
      relationship "EventDriven" {
        dashed true
      }
    }
  }
}
`;
  const bulkWs = parseStructurizrDsl(bulkDirectiveDsl);
  assert.strictEqual(bulkWs.warnings.length, 0, `unexpected warnings: ${JSON.stringify(bulkWs.warnings)}`);
  assert.strictEqual(bulkWs.impliedRelationships, false);

  const bulkWeb = Object.values(bulkWs.elements).find(e => e.identifier === 'web');
  const bulkApi = Object.values(bulkWs.elements).find(e => e.identifier === 'api');
  const bulkWorker = Object.values(bulkWs.elements).find(e => e.identifier === 'worker');
  const bulkDb = Object.values(bulkWs.elements).find(e => e.identifier === 'db');
  const bulkUser = Object.values(bulkWs.elements).find(e => e.identifier === 'u');

  assert.ok(bulkWeb.tags.includes('Service') && bulkWeb.tags.includes('Frontend'));
  assert.strictEqual(bulkWeb.technology, 'React 19');
  assert.strictEqual(bulkWeb.properties.tier, 'app');

  assert.ok(bulkApi.tags.includes('Service') && bulkApi.tags.includes('GoRuntime') && bulkApi.tags.includes('Observable'));
  assert.strictEqual(bulkApi.description, 'Go ベースのマイクロサービス');
  assert.strictEqual(bulkApi.url, 'https://internal.example/go-service');
  assert.strictEqual(bulkApi.properties.runtime, 'go1.24');

  assert.ok(bulkWorker.tags.includes('GoRuntime'));
  assert.ok(bulkDb.tags.includes('Service') && !bulkDb.tags.includes('GoRuntime'));
  assert.ok(!bulkUser.tags.includes('Service'));

  const relWebApi = bulkWs.relationships.find(r => r.sourceId === bulkWeb.id && r.destinationId === bulkApi.id);
  const relApiWorker = bulkWs.relationships.find(r => r.sourceId === bulkApi.id && r.destinationId === bulkWorker.id);
  assert.strictEqual(relWebApi.description, 'REST API 呼び出し');
  assert.strictEqual(relWebApi.properties.auth, 'JWT');
  assert.ok(relWebApi.tags.includes('CriticalPath'));
  assert.ok(relApiWorker.tags.includes('EventDriven'));
  assert.strictEqual(relApiWorker.technology, 'Kafka');
  assert.strictEqual(relApiWorker.properties.delivery, 'at-least-once');

  const bulkViews = resolveAllStructurizrViews(bulkWs);
  const bulkContext = bulkViews.find(v => v.spec.key === 'Context');
  // !impliedRelationships false により u -> web から u -> sys の暗黙的関係が生成されないこと
  assert.strictEqual(bulkContext.edges.length, 0, '!impliedRelationships false disables implied edges');
  const bulkGoOnly = bulkViews.find(v => v.spec.key === 'GoOnly');
  assert.ok(bulkGoOnly, 'filtered view referencing tag added by !elements resolves');
  assert.deepStrictEqual(
    bulkGoOnly.nodes.map(n => n.element.identifier).sort(),
    ['api', 'worker']
  );

  // 未定義識別子・不正式の警告確認
  const bulkWarnWs = parseStructurizrDsl(`
workspace "BulkWarn" {
  model {
    a = softwareSystem "A"
    !element nonexistent { tag "X" }
    !relationship noRel { tag "Y" }
    !elements element.unknown==1 { tag "Z" }
  }
}
`);
  assert.ok(bulkWarnWs.warnings.some(w => w.code === 'UNKNOWN_REFERENCE' && w.message.includes('nonexistent')));
  assert.ok(bulkWarnWs.warnings.some(w => w.code === 'UNKNOWN_REFERENCE' && w.message.includes('noRel')));
  assert.ok(bulkWarnWs.warnings.some(w => w.code === 'UNSUPPORTED_SYNTAX'));

  // 21. TC-STRUCTURIZR-029: ローカル !include / !docs / !adrs 前処理・パストラバーサル防止・循環検知・単一ファイルフォールバック
  assert.deepStrictEqual(resolveSafeRelativePath('arch', './model/core.dsl'), { ok: true, path: 'arch/model/core.dsl' });
  assert.deepStrictEqual(resolveSafeRelativePath('arch/sub', '../shared.dsl'), { ok: true, path: 'arch/shared.dsl' });
  assert.strictEqual(resolveSafeRelativePath('arch', '../../etc/passwd').ok, false);
  assert.strictEqual(resolveSafeRelativePath('arch', '../../etc/passwd').reason, 'traversal');
  assert.strictEqual(resolveSafeRelativePath('arch', '/etc/passwd').reason, 'absolute_path');
  assert.strictEqual(resolveSafeRelativePath('arch', 'C:\\secret.dsl').reason, 'absolute_path');
  assert.strictEqual(resolveSafeRelativePath('arch', 'https://example.com/x.dsl').reason, 'external_url');

  const virtualFiles = {
    'arch/model/core.dsl': [
      'u = person "利用者"',
      '!include ./systems.dsl',
      'u -> app "利用"'
    ].join('\n'),
    'arch/model/systems.dsl': 'app = softwareSystem "業務アプリ" "メイン機能"',
    'arch/fragments/01-extra.dsl': 'ext = softwareSystem "外部決済"',
    'arch/fragments/02-rel.dsl': 'app -> ext "決済要求"',
    'arch/docs/01-overview.md': '# システム概要\n\n全体構成の説明です。',
    'arch/adrs/0001-use-c4.md': '# 1. C4 モデルを採用する\n\n意思決定記録です。',
    'arch/cycle-a.dsl': '!include cycle-b.dsl',
    'arch/cycle-b.dsl': '!include cycle-a.dsl'
  };
  let readCallLog = [];
  const virtualResolver = {
    baseDir: 'arch',
    async readFile(resolvedPath) {
      readCallLog.push(resolvedPath);
      return Object.prototype.hasOwnProperty.call(virtualFiles, resolvedPath) ? virtualFiles[resolvedPath] : null;
    },
    async listDir(resolvedDir) {
      const prefix = resolvedDir ? `${resolvedDir}/` : '';
      return Object.keys(virtualFiles)
        .filter(k => k.startsWith(prefix) && !k.slice(prefix.length).includes('/'))
        .map(k => k.slice(prefix.length))
        .sort();
    }
  };

  const includeRootDsl = [
    'workspace "Modular" {',
    '  !docs docs',
    '  !adrs adrs',
    '  // !include should-not-run.dsl',
    '  /* !include also-ignored.dsl */',
    '  model {',
    '    !include "model/core.dsl"',
    '    !include fragments',
    '  }',
    '  views {',
    '    systemLandscape "Landscape" {',
    '      include *',
    '      autoLayout lr',
    '    }',
    '  }',
    '}'
  ].join('\n');

  const incRes = await resolveStructurizrIncludes(includeRootDsl, virtualResolver);
  assert.strictEqual(incRes.warnings.length, 0, `unexpected include warnings: ${JSON.stringify(incRes.warnings)}`);
  assert.deepStrictEqual(incRes.includedPaths, [
    'arch/model/core.dsl',
    'arch/model/systems.dsl',
    'arch/fragments/01-extra.dsl',
    'arch/fragments/02-rel.dsl'
  ]);
  assert.strictEqual(incRes.docs.length, 2);
  assert.strictEqual(incRes.docs[0].kind, 'docs');
  assert.strictEqual(incRes.docs[0].title, 'システム概要');
  assert.strictEqual(incRes.docs[1].kind, 'adrs');
  assert.strictEqual(incRes.docs[1].title, '1. C4 モデルを採用する');

  const incWs = parseStructurizrDsl(incRes.source);
  assert.strictEqual(incWs.warnings.length, 0);
  assert.strictEqual(Object.keys(incWs.elements).length, 3);
  assert.strictEqual(incWs.relationships.length, 2);

  // セキュリティ（外部 URL・パストラバーサル・循環参照）の安全なスキップ検証
  readCallLog = [];
  const secDsl = [
    'workspace "Sec" {',
    '  !include https://evil.example/remote.dsl',
    '  !include ../../etc/passwd',
    '  !include cycle-a.dsl',
    '  !include missing.dsl',
    '  model { a = softwareSystem "A" }',
    '}'
  ].join('\n');
  const secRes = await resolveStructurizrIncludes(secDsl, virtualResolver);
  assert.ok(!readCallLog.some(p => p.includes('evil.example') || p.includes('passwd')), 'external URL and traversal never read');
  assert.ok(secRes.warnings.some(w => w.message.includes('外部 URL')));
  assert.ok(secRes.warnings.some(w => w.message.includes('選択フォルダ外')));
  assert.ok(secRes.warnings.some(w => w.message.includes('循環 !include')));
  assert.ok(secRes.warnings.some(w => w.code === 'UNKNOWN_REFERENCE' && w.message.includes('missing.dsl')));
  const secWs = parseStructurizrDsl(secRes.source);
  assert.strictEqual(Object.keys(secWs.elements).length, 1);

  // 単一ファイル開時（resolver なし）の安全スキップ＋案内警告検証
  const singleRes = await resolveStructurizrIncludes('workspace "S" {\n  !include model/core.dsl\n  !docs docs\n  model { a = softwareSystem "A" }\n}');
  assert.strictEqual(singleRes.warnings.length, 2);
  assert.ok(singleRes.warnings.every(w => w.code === 'UNSUPPORTED_DIRECTIVE' && w.message.includes('フォルダを開いた状態')));

  console.log('PASS: structurizr-core.test.cjs (all assertions passed)');
}

runTests().catch(err => {
  console.error(err);
  process.exit(1);
});
