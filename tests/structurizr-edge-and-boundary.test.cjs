/**
 * tests/structurizr-edge-and-boundary.test.cjs
 *
 * Structurizr コアモジュールの L1+L2 境界・分岐・異常系・潜在バグ回帰テスト。
 * 対象:
 *   parser-state.ts, parser-directives.ts, parser-deployment.ts, parser-dynamic-view.ts,
 *   parser-pass2.ts, expression.ts, view-resolver-helpers.ts, deployment-view-resolver.ts,
 *   view-resolver.ts, renderer/shapes.ts
 * 実行: node tests/structurizr-edge-and-boundary.test.cjs
 */
'use strict';

const assert = require('assert');
const { loadTsModule } = require('./helpers/load-ts.cjs');

const { tokenizeStructurizrDsl } = loadTsModule('src/ts/diagram/structurizr/lexer.ts');
const { parseStructurizrDsl } = loadTsModule('src/ts/diagram/structurizr/parser.ts');
const {
  DslParserState,
  collectViewRulesFromTokens,
  mergeTags,
  parseAutoLayoutSpec,
  reconstructDirectiveExpression,
  splitTags
} = loadTsModule('src/ts/diagram/structurizr/parser-state.ts');
const { extractDynamicStepOrderPrefix } = loadTsModule('src/ts/diagram/structurizr/parser-dynamic-view.ts');
const {
  evaluateElementExpression,
  evaluateRelationshipExpression,
  isFilterExpressionSyntax,
  normalizeFilterExpression,
  parseElementExpression,
  parseFilterExpression,
  parseRelationshipExpression
} = loadTsModule('src/ts/diagram/structurizr/expression.ts');
const {
  buildAncestorsMap,
  buildBoundariesForNodes,
  buildImpliedRelationships,
  buildViewTitle,
  expandWildcard,
  findDrillDownViewKey,
  getEffectiveRules,
  isCouplingNeighborAllowedInView,
  isElementAllowedInView,
  isExternalInView,
  mergeStepTags
} = loadTsModule('src/ts/diagram/structurizr/view-resolver-helpers.ts');
const {
  buildDeploymentInstanceRelationships,
  collectDeploymentAncestorChain,
  expandDeploymentWildcard,
  resolveDeploymentView
} = loadTsModule('src/ts/diagram/structurizr/deployment-view-resolver.ts');
const {
  resolveAllStructurizrViews,
  resolveDynamicView,
  resolveFilteredView,
  resolveStructurizrView
} = loadTsModule('src/ts/diagram/structurizr/view-resolver.ts');
const { renderNodeShapeSvg } = loadTsModule('src/ts/diagram/structurizr/renderer/shapes.ts');

let passedCount = 0;

function test(name, fn) {
  try {
    fn();
    passedCount += 1;
  } catch (err) {
    err.message = `[${name}] ${err.message}`;
    throw err;
  }
}

function lineTokens(src) {
  return tokenizeStructurizrDsl(src).filter(t => t.type !== 'NEWLINE' && t.type !== 'EOF');
}

function makeEl(overrides) {
  return {
    id: overrides.id,
    identifier: overrides.identifier,
    kind: overrides.kind || 'softwareSystem',
    name: overrides.name || overrides.id,
    description: overrides.description,
    technology: overrides.technology,
    url: overrides.url,
    parentId: overrides.parentId,
    environment: overrides.environment,
    instanceOfId: overrides.instanceOfId,
    instances: overrides.instances,
    deploymentGroups: overrides.deploymentGroups,
    groupPath: overrides.groupPath || [],
    tags: overrides.tags || ['Element'],
    properties: overrides.properties || {},
    sourceOrder: overrides.sourceOrder ?? 1
  };
}

function makeRel(overrides) {
  return {
    id: overrides.id,
    identifier: overrides.identifier,
    sourceId: overrides.sourceId,
    destinationId: overrides.destinationId,
    description: overrides.description,
    technology: overrides.technology,
    url: overrides.url,
    tags: overrides.tags || ['Relationship'],
    properties: overrides.properties,
    implied: overrides.implied ?? false,
    sourceOrder: overrides.sourceOrder ?? 1
  };
}

// ============================================================================
// 1. parser-state.ts（比較演算子結合・ルール収集・autoLayout・DslParserState 境界）
// ============================================================================

test('parser-state: collectViewRulesFromTokens keeps quoted RHS after ==/!= as single rule (Bug 1 regression)', () => {
  const rules = [];
  collectViewRulesFromTokens(lineTokens('element.tag=="Web App"'), 'include', rules);
  assert.deepStrictEqual(rules.map(r => r.ref.value), ['element.tag==Web App']);

  const rules2 = [];
  collectViewRulesFromTokens(lineTokens('element.technology!="Spring Boot" api'), 'exclude', rules2);
  assert.deepStrictEqual(rules2.map(r => r.ref.value), ['element.technology!=Spring Boot', 'api']);

  const rules3 = [];
  collectViewRulesFromTokens(lineTokens('element.tag == "Web App" && element.type == "Software System"'), 'include', rules3);
  assert.deepStrictEqual(rules3.map(r => r.ref.value), ['element.tag==Web App && element.type==Software System']);

  const rulesEmpty = [];
  collectViewRulesFromTokens(lineTokens('element.technology==""'), 'exclude', rulesEmpty);
  assert.deepStrictEqual(rulesEmpty.map(r => r.ref.value), ['element.technology==']);
});

test('parser-state: end-to-end include element.tag=="Web App" resolves matching elements without warnings', () => {
  const ws = parseStructurizrDsl(`
    workspace {
      model {
        u = person "User"
        web = softwareSystem "Portal" "" "Web App"
        batch = softwareSystem "Batch" "" "Job"
        u -> web "uses"
        u -> batch "triggers"
      }
      views {
        systemLandscape "FilteredByQuotedTag" {
          include element.tag=="Web App"
          include u
        }
      }
    }
  `);
  assert.strictEqual(ws.warnings.length, 0);
  const views = resolveAllStructurizrViews(ws);
  assert.strictEqual(views.length, 1);
  assert.deepStrictEqual(views[0].nodes.map(n => n.element.identifier), ['u', 'web']);
});

test('parser-state: reconstructDirectiveExpression handles empty, single, spaced ==/!=, arrows, logicals', () => {
  assert.strictEqual(reconstructDirectiveExpression([]), '');
  assert.strictEqual(reconstructDirectiveExpression(lineTokens('"element.tag==Web App"')), 'element.tag==Web App');
  // 回帰: 空白あり `element.tag == "Web App"` が `element.tag ==Web App` に分裂しないこと
  assert.strictEqual(reconstructDirectiveExpression(lineTokens('element.tag == "Web App"')), 'element.tag==Web App');
  assert.strictEqual(reconstructDirectiveExpression(lineTokens('element.tag != "Legacy System"')), 'element.tag!=Legacy System');
  assert.strictEqual(reconstructDirectiveExpression(lineTokens('a -> b || c -> d')), 'a->b || c->d');
  // 引用符内の "->" は矢印結合しない
  const arrowRules = [];
  collectViewRulesFromTokens(lineTokens('"a" "->" "b"'), 'include', arrowRules);
  assert.deepStrictEqual(arrowRules.map(r => r.ref.value), ['a', '->', 'b']);
});

test('parser-state: splitTags / mergeTags / parseAutoLayoutSpec boundaries', () => {
  assert.deepStrictEqual(splitTags([' A , B ', 'B, ,C']), ['A', 'B', 'C']);
  assert.deepStrictEqual(mergeTags(['Element'], ['', 'Element', 'Custom']), ['Element', 'Custom']);

  assert.deepStrictEqual(parseAutoLayoutSpec([]), { direction: 'tb' });
  assert.deepStrictEqual(parseAutoLayoutSpec(lineTokens('LR 400 200')), {
    direction: 'lr',
    rankSeparation: 400,
    nodeSeparation: 200
  });
  assert.deepStrictEqual(parseAutoLayoutSpec(lineTokens('300 120')), {
    direction: 'tb',
    rankSeparation: 300,
    nodeSeparation: 120
  });
  assert.deepStrictEqual(parseAutoLayoutSpec(lineTokens('bt -10 abc')), { direction: 'bt' });
});

test('parser-state: DslParserState expandConstants, block errors, env identifier dedup & hierarchical resolution', () => {
  const state = new DslParserState(tokenizeStructurizrDsl('workspace {'));
  assert.strictEqual(state.expandConstants('${A}'), '${A}');
  state.constants.set('ENV', 'prod');
  assert.strictEqual(state.expandConstants('plain'), 'plain');
  assert.strictEqual(state.expandConstants('${ENV}-${MISSING}'), 'prod-${MISSING}');

  // unclosed block throws StructurizrSyntaxError
  const sSkip = new DslParserState(tokenizeStructurizrDsl('inner { a b'));
  sSkip.next(); // inner
  sSkip.next(); // {
  assert.throws(
    () => sSkip.skipBlockBody(1, 1),
    err => err.name === 'StructurizrSyntaxError' && err.line === 1
  );

  // expectClosingBrace error
  const sBrace = new DslParserState(tokenizeStructurizrDsl('foo'));
  assert.throws(
    () => sBrace.expectClosingBrace(3, 2),
    err => err.name === 'StructurizrSyntaxError' && err.line === 3
  );

  // enterNamedBlock missing '{' error
  const sNamed = new DslParserState(tokenizeStructurizrDsl('model\nother'));
  const kw = sNamed.next();
  assert.throws(
    () => sNamed.enterNamedBlock(kw, () => {}),
    err => err.name === 'StructurizrSyntaxError'
  );

  // registerEnvElementIdentifier duplicate warning & hierarchical lookup
  const sEnv = new DslParserState(tokenizeStructurizrDsl(''));
  sEnv.identifierMode = 'hierarchical';
  sEnv.envIdentifierMaps.set('Prod', new Map());
  const tokA = { type: 'WORD', value: 'nodeA', line: 10, column: 3 };
  assert.strictEqual(sEnv.registerEnvElementIdentifier('Prod', tokA, ['env', 'cluster'], 'el-1'), 'env.cluster.nodeA');
  assert.strictEqual(sEnv.registerEnvElementIdentifier('Prod', tokA, ['env', 'cluster'], 'el-2'), undefined);
  assert.strictEqual(sEnv.warnings[0].code, 'DUPLICATE_IDENTIFIER');
  assert.strictEqual(sEnv.resolveIdentifier('nodeA', ['env', 'cluster'], 'Prod'), 'el-1');
  assert.strictEqual(sEnv.resolveIdentifier('nodeA', ['env', 'cluster']), 'el-1');
  assert.strictEqual(sEnv.registerEnvElementIdentifier('Prod', undefined, [], 'el-3'), undefined);
});

// ============================================================================
// 2. parser-directives.ts（ディレクティブ・一括更新・properties 異常系/境界）
// ============================================================================

test('parser-directives: invalid !identifiers, !impliedRelationships, !const/!var and unknown directive warnings', () => {
  const ws = parseStructurizrDsl(`
    workspace {
      !identifiers bogus { ignored }
      !impliedRelationships maybe { ignored }
      !constant BAD!NAME "v"
      !constant ONLY_KEY
      !const LOCKED "first"
      !const LOCKED "second"
      !var MUT "v1"
      !var MUT "v2" "extra"
      !unknownDir arg { nested }
      !elements {
        tag "Orphan"
      }
      model {
        s = softwareSystem "\${LOCKED}-\${MUT}"
      }
    }
  `);
  const codes = ws.warnings.map(w => w.code);
  assert.ok(codes.includes('UNSUPPORTED_DIRECTIVE'));
  assert.ok(codes.includes('DUPLICATE_IDENTIFIER'));
  const sys = Object.values(ws.elements).find(e => e.identifier === 's');
  assert.strictEqual(sys.name, 'first-v2 extra');
  assert.strictEqual(ws.impliedRelationships, true);
});

test('parser-directives: !elements / !element / !relationships / !relationship with newline braces, nested !var & warnings', () => {
  const ws = parseStructurizrDsl(`
    workspace {
      model {
        a = softwareSystem "A" "" "Core"
        b = softwareSystem "B" "" "Edge"
        r1 = a -> b "calls"
      }
      !elements element.tag == "Core"
      {
        !var OWNER "platform"
        tag "Tier1"
        description "Core desc"
        technology "Go"
        url "https://core.example"
        properties
        {
          !var IGNORED_IN_PROPS "x"
          owner "\${OWNER}"
          emptyValKey
        }
        unknownProp "ignored" { inner }
      }
      !relationship r1 {
        tags "Sync"
        description "Updated call"
        technology "gRPC"
        url "https://rpc.example"
        properties {
          timeout "5s"
        }
      }
      !element missingEl { tag "X" }
      !relationship missingRel { tag "Y" }
      !elements bad==expr==invalid { tag "Z" }
      !relationships bad==rel==invalid { tag "W" }
    }
  `);
  const elA = Object.values(ws.elements).find(e => e.identifier === 'a');
  assert.ok(elA.tags.includes('Tier1'));
  assert.strictEqual(elA.description, 'Core desc');
  assert.strictEqual(elA.technology, 'Go');
  assert.strictEqual(elA.url, 'https://core.example');
  assert.strictEqual(elA.properties.owner, 'platform');
  assert.strictEqual(elA.properties.emptyValKey, undefined);

  const rel = ws.relationships[0];
  assert.ok(rel.tags.includes('Sync'));
  assert.strictEqual(rel.description, 'Updated call');
  assert.strictEqual(rel.technology, 'gRPC');
  assert.strictEqual(rel.url, 'https://rpc.example');
  assert.strictEqual(rel.properties.timeout, '5s');

  const warnCodes = ws.warnings.map(w => w.code);
  assert.strictEqual(warnCodes.filter(c => c === 'UNKNOWN_REFERENCE').length, 2);
  assert.ok(warnCodes.filter(c => c === 'UNSUPPORTED_SYNTAX').length >= 3);
});

test('parser-directives: unclosed bulk mutation and properties blocks throw StructurizrSyntaxError', () => {
  assert.throws(
    () => parseStructurizrDsl('workspace { !element a { tag "X" '),
    err => err.name === 'StructurizrSyntaxError'
  );
  assert.throws(
    () => parseStructurizrDsl('workspace { model { a = softwareSystem "A" { properties { k "v" '),
    err => err.name === 'StructurizrSyntaxError'
  );
});

// ============================================================================
// 3. parser-deployment.ts（singular tag・scopePath・グループ・異常系）
// ============================================================================

test('parser-deployment: parseInstanceBlock supports singular tag and passes identifierScope to handleDirective (Bug 6 regression)', () => {
  const ws = parseStructurizrDsl(`
    workspace {
      !identifiers hierarchical
      model {
        sys = softwareSystem "Shop" {
          api = container "API" "Backend" "Go"
        }
        prod = deploymentEnvironment "Production" {
          aws = deploymentNode "AWS" {
            !element appNode {
              tags "DirectScoped"
            }
            appNode = deploymentNode "ECS" {
              instances "2"
              ci = containerInstance sys.api {
                tag "SingularTag"
                tags "PluralTag"
                description "Custom inst desc"
                deploymentGroup "Blue"
                properties
                {
                  zone "ap-northeast-1a"
                }
                !element prod.aws.appNode.ci {
                  tags "InstScoped"
                }
                unknownInstKey "skip" { nested }
              }
            }
          }
        }
      }
    }
  `);
  const appNode = Object.values(ws.elements).find(e => e.identifier === 'prod.aws.appNode');
  assert.ok(appNode, 'appNode should exist');
  assert.strictEqual(appNode.instances, '2');
  assert.ok(appNode.tags.includes('DirectScoped'), 'directive inside deploymentBody should resolve scoped identifier');

  const ci = Object.values(ws.elements).find(e => e.identifier === 'prod.aws.appNode.ci');
  assert.ok(ci, 'containerInstance should exist');
  assert.ok(ci.tags.includes('SingularTag'), 'singular tag in parseInstanceBlock should be accepted');
  assert.ok(ci.tags.includes('PluralTag'));
  assert.ok(ci.tags.includes('InstScoped'));
  assert.strictEqual(ci.description, 'Custom inst desc');
  assert.deepStrictEqual(ci.deploymentGroups, ['Blue']);
  assert.strictEqual(ci.properties.zone, 'ap-northeast-1a');

  // unknownInstKey のみ UNSUPPORTED_SYNTAX（tag に対して警告が出ないこと）
  const unsupported = ws.warnings.filter(w => w.code === 'UNSUPPORTED_SYNTAX');
  assert.strictEqual(unsupported.length, 1);
  assert.ok(unsupported[0].message.includes('unknownInstKey'));
});

test('parser-deployment: deploymentEnvironment dedup, group, shorthand/bound rels, missing instance target & unclosed blocks', () => {
  const ws = parseStructurizrDsl(`
    workspace {
      model {
        sys = softwareSystem "Shop"
        dup = softwareSystem "Dup"
        dup = deploymentEnvironment "Production" {
          dg1 = deploymentGroup "Primary"
          group "Region"
          {
            n1 = deploymentNode "Node1" {
              deploymentGroup dg1
              inf = infrastructureNode "LB" "Load Balancer" "ALB" {
                -> si "forwards"
              }
              si = softwareSystemInstance sys {
                -> inf "health"
              }
              rBound = -> inf "fromNode"
              rExplicit = n1 -> inf "explicit"
              containerInstance { skipped }
            }
          }
          unknownTopStmt "x"
        }
        deploymentEnvironment "production"
        {
          n2 = deploymentNode "Node2"
        }
      }
    }
  `);
  const nodes = Object.values(ws.elements).filter(e => e.environment === 'Production');
  assert.ok(nodes.some(n => n.name === 'Node1'));
  assert.ok(nodes.some(n => n.name === 'Node2'));
  assert.ok(ws.warnings.some(w => w.code === 'DUPLICATE_IDENTIFIER'));
  assert.ok(ws.warnings.some(w => w.code === 'UNKNOWN_REFERENCE'));
  assert.ok(ws.warnings.some(w => w.code === 'UNSUPPORTED_SYNTAX'));
  assert.ok(ws.relationships.some(r => r.identifier === 'rBound'));
  assert.ok(ws.relationships.some(r => r.identifier === 'rExplicit'));

  assert.throws(
    () => parseStructurizrDsl('workspace { model { deploymentEnvironment "P" { deploymentNode "N" { '),
    err => err.name === 'StructurizrSyntaxError'
  );
  assert.throws(
    () => parseStructurizrDsl('workspace { model { s = softwareSystem "S"\n deploymentEnvironment "P" { softwareSystemInstance s { description "x" '),
    err => err.name === 'StructurizrSyntaxError'
  );
});

// ============================================================================
// 4. parser-dynamic-view.ts（url / tag 処理・予約語・並列ブロック・順序接頭辞）
// ============================================================================

test('parser-dynamic-view: url in trailing block sets step.url and url in view body skips cleanly without shifting step order (Bug 4 regression)', () => {
  const ws = parseStructurizrDsl(`
    workspace {
      model {
        u = person "User"
        api = softwareSystem "API"
        db = softwareSystem "DB"
        r1 = u -> api "Calls" "HTTPS" {
          url "https://base.example/r1"
        }
        r2 = api -> db "Queries" "SQL"
      }
      views {
        dynamic * "Flow" "Main flow" {
          url "https://ignored-view-url.example"
          title "Explicit Dynamic Title"
          description "Overridden desc"
          autoLayout lr
          default
          animation { u }
          u -> api "Step 1" {
            url "https://step1.example"
            tag "Step1Tag"
            description "Step 1 overridden"
            technology "HTTP/2"
            properties {
              sla "100ms"
            }
          }
          r2 {
            url
            tags "DbStep"
            properties
            {
              retries "3"
            }
          }
        }
      }
    }
  `);
  const dynSpec = ws.views.find(v => v.key === 'Flow');
  assert.ok(dynSpec);
  assert.strictEqual(dynSpec.title, 'Explicit Dynamic Title');
  assert.strictEqual(dynSpec.isDefault, true);
  assert.strictEqual(dynSpec.dynamicSteps.length, 2);
  // view 本体の `url` がステップとして誤消費されず、ステップ番号が "1", "2" であること
  assert.strictEqual(dynSpec.dynamicSteps[0].order, '1');
  assert.strictEqual(dynSpec.dynamicSteps[0].url, 'https://step1.example');
  assert.ok(dynSpec.dynamicSteps[0].tags.includes('Step1Tag'));
  assert.strictEqual(dynSpec.dynamicSteps[0].description, 'Step 1 overridden');
  assert.strictEqual(dynSpec.dynamicSteps[0].technology, 'HTTP/2');
  assert.strictEqual(dynSpec.dynamicSteps[1].order, '2');
  assert.strictEqual(dynSpec.dynamicSteps[1].properties.retries, '3');

  // 解決されたエッジにも url が反映されること
  const resolved = resolveDynamicView(ws, dynSpec, ws.relationships);
  assert.strictEqual(resolved.edges[0].url, 'https://step1.example');

  // view 本体の url / animation / 引数なし url は UNSUPPORTED_SYNTAX（UNKNOWN_REFERENCE でないこと）
  assert.strictEqual(ws.warnings.filter(w => w.code === 'UNKNOWN_REFERENCE').length, 0);
  assert.strictEqual(ws.warnings.filter(w => w.code === 'UNSUPPORTED_SYNTAX').length, 3);
});

test('parser-dynamic-view: extractDynamicStepOrderPrefix, parallel branches, trailing nested steps & error paths', () => {
  const p1 = extractDynamicStepOrderPrefix(lineTokens('1.2a: u -> api'));
  assert.strictEqual(p1.explicitOrder, '1.2a');
  assert.strictEqual(p1.stepTokens[0].value, 'u');

  const p2 = extractDynamicStepOrderPrefix(lineTokens('3:u -> api'));
  assert.strictEqual(p2.explicitOrder, '3');
  assert.strictEqual(p2.stepTokens[0].value, 'u');

  const p3 = extractDynamicStepOrderPrefix(lineTokens('u -> api'));
  assert.strictEqual(p3.explicitOrder, undefined);

  const ws = parseStructurizrDsl(`
    workspace {
      model {
        u = person "User"
        a = softwareSystem "A"
        b = softwareSystem "B"
        c = softwareSystem "C"
      }
      views {
        dynamic
        {
          1:
          u ->
          {
            u -> a "branch1-step1"
            a -> b "branch1-step2"
          }
          {
            u -> c "branch2-step1"
          }
          5: a -> c "jump" {
            !var X "ok"
            {
              c -> b "nested-parallel"
            }
            b -> u "return"
          }
          2: c -> u "back-order"
          a -> u "after-all"
        }
      }
    }
  `);
  const dyn = ws.views[0];
  assert.deepStrictEqual(
    dyn.dynamicSteps.map(s => s.order),
    ['1', '2', '1', '5', '6', '7', '2', '8']
  );
  assert.ok(ws.warnings.some(w => w.code === 'UNSUPPORTED_SYNTAX'));
  assert.ok(ws.warnings.some(w => w.code === 'UNKNOWN_REFERENCE'));

  assert.throws(
    () => parseStructurizrDsl('workspace { views { dynamic * "K" { u -> a '),
    err => err.name === 'StructurizrSyntaxError'
  );
  assert.throws(
    () => parseStructurizrDsl('workspace { views { dynamic * "K" { u -> a { tags "x" '),
    err => err.name === 'StructurizrSyntaxError'
  );
});

// ============================================================================
// 5. parser-pass2.ts（失敗インスタンス識別子掃除・Pass 2 各種検証）
// ============================================================================

test('parser-pass2: failed instance resolution removes dangling identifier so include emits UNKNOWN_REFERENCE (Bug 5 regression)', () => {
  const ws = parseStructurizrDsl(`
    workspace {
      model {
        sys = softwareSystem "Shop" {
          api = container "API"
        }
        deploymentEnvironment "Prod" {
          deploymentNode "Host" {
            brokenMissing = containerInstance nonExistent
            brokenWrongKind = containerInstance sys
            validInst = containerInstance api
          }
        }
        deploymentEnvironment "Staging" {
          deploymentNode "Host2" {
            sharedId = containerInstance api
          }
        }
        deploymentEnvironment "BrokenEnv" {
          deploymentNode "Host3" {
            sharedId = containerInstance nonExistent2
          }
        }
      }
      views {
        deployment * "Prod" "ProdDep" {
          include brokenMissing
          include brokenWrongKind
          include validInst
        }
        deployment * "Staging" "StgDep" {
          include sharedId
        }
      }
    }
  `);
  // brokenMissing / brokenWrongKind は state.elements に残っていないこと
  const ids = Object.values(ws.elements).map(e => e.identifier).filter(Boolean);
  assert.ok(!ids.includes('brokenMissing'));
  assert.ok(!ids.includes('brokenWrongKind'));
  assert.ok(ids.includes('validInst'));

  // include brokenMissing / include brokenWrongKind の両方で UNKNOWN_REFERENCE 警告が出ること
  const includeUnknowns = ws.warnings.filter(
    w => w.code === 'UNKNOWN_REFERENCE' && w.message.includes('include 対象')
  );
  assert.strictEqual(includeUnknowns.length, 2);
  assert.ok(includeUnknowns.some(w => w.message.includes('brokenMissing')));
  assert.ok(includeUnknowns.some(w => w.message.includes('brokenWrongKind')));

  // Staging の有効な sharedId は維持されること
  const stgView = ws.views.find(v => v.key === 'StgDep');
  assert.strictEqual(stgView.includes.length, 1);
});

test('parser-pass2: duplicate view keys, invalid scopes, unknown refs, exclude-only view & default fallback view', () => {
  const ws = parseStructurizrDsl(`
    workspace "Demo" {
      model {
        u = person "User"
        s = softwareSystem "Sys"
        r1 = u -> s "uses"
        r1 = s -> u "dup rel id"
        u -> missingDst "bad"
        missingSrc -> u "bad"
      }
      views {
        systemLandscape "Dup" { exclude u }
        systemLandscape "Dup" { include * }
        systemLandscape "Dup" { include * }
        systemContext missingScope "Skipped1" { include * }
        deployment u "Prod" "BadDepScope" { include * }
        deployment * "NoSuchEnv" "BadDepEnv" { include * }
        dynamic u "BadDynScope" { u -> s }
        dynamic * "DynUnknowns" {
          missingRel
          missingSrc -> u
          u -> missingDst
        }
        filtered "NoSuchBase" include "Tag" "SkippedFiltered"
      }
    }
  `);
  const keys = ws.views.map(v => v.key);
  assert.deepStrictEqual(keys, ['Dup', 'Dup-2', 'Dup-3', 'DynUnknowns']);
  // exclude のみのビューには先頭に include * が補完されること
  assert.deepStrictEqual(ws.views[0].rules[0], { action: 'include', expression: '*' });
  assert.ok(ws.warnings.some(w => w.code === 'DUPLICATE_IDENTIFIER'));
  assert.ok(ws.warnings.filter(w => w.code === 'UNKNOWN_REFERENCE').length >= 8);
  assert.ok(ws.warnings.filter(w => w.code === 'UNSUPPORTED_SYNTAX').length >= 2);

  // views が 0 件のときは既定 SystemLandscape ビューが自動生成される
  const emptyViewsWs = parseStructurizrDsl('workspace "AutoDefault" { model { u = person "U" } }');
  assert.strictEqual(emptyViewsWs.views.length, 1);
  assert.strictEqual(emptyViewsWs.views[0].key, 'SystemLandscape');
  assert.strictEqual(emptyViewsWs.views[0].title, 'AutoDefault');
});

// ============================================================================
// 6. expression.ts（要素式・関係式・論理結合・正規化・評価の分岐網羅）
// ============================================================================

test('expression: parseElementExpression, parseRelationshipExpression, parseFilterExpression boundaries', () => {
  assert.strictEqual(parseElementExpression('   '), null);
  assert.strictEqual(parseRelationshipExpression('   '), null);
  assert.strictEqual(parseFilterExpression(''), null);
  assert.deepStrictEqual(parseRelationshipExpression('*'), { type: 'all' });

  // element atoms
  assert.deepStrictEqual(parseElementExpression('element==*'), { type: 'all' });
  assert.strictEqual(parseElementExpression('element=='), null);
  assert.strictEqual(parseElementExpression('->'), null);
  assert.strictEqual(parseElementExpression('element.type==unknownKind'), null);
  assert.deepStrictEqual(parseElementExpression('element.type==custom'), {
    type: 'elType',
    negated: false,
    unsupportedType: 'custom'
  });
  assert.strictEqual(parseElementExpression('element.tag== , '), null);
  assert.strictEqual(parseElementExpression('element.unknown==foo'), null);
  assert.strictEqual(parseElementExpression('a->b->c'), null);

  // bracket-protected logical split
  const propAnd = parseElementExpression('element.properties[a&&b]==1 && element.group!=Legacy');
  assert.strictEqual(propAnd.type, 'logical');
  assert.strictEqual(propAnd.op, '&&');
  assert.strictEqual(propAnd.left.name, 'a&&b');
  assert.strictEqual(propAnd.right.type, 'elGroup');
  assert.strictEqual(propAnd.right.negated, true);

  // relationship atoms
  assert.deepStrictEqual(parseRelationshipExpression('relationship==*'), { type: 'all' });
  assert.deepStrictEqual(parseRelationshipExpression('relationship==* -> *'), { type: 'all' });
  assert.deepStrictEqual(parseRelationshipExpression('relationship==a->*'), {
    type: 'endpoints',
    sourceRef: 'a',
    destRef: undefined
  });
  assert.strictEqual(parseRelationshipExpression('relationship==a->'), null);
  assert.strictEqual(parseRelationshipExpression('relationship==invalid'), null);
  assert.deepStrictEqual(parseRelationshipExpression('relationship.source==a'), { type: 'endpoints', sourceRef: 'a' });
  assert.deepStrictEqual(parseRelationshipExpression('relationship.destination==b'), { type: 'endpoints', destRef: 'b' });
  assert.strictEqual(parseRelationshipExpression('relationship.tag== , '), null);
  assert.deepStrictEqual(parseRelationshipExpression('relationship.properties[k]!=v'), {
    type: 'relProperty',
    negated: true,
    name: 'k',
    value: 'v'
  });
  assert.strictEqual(isFilterExpressionSyntax('plainId'), false);
  assert.strictEqual(isFilterExpressionSyntax('a->b'), true);
});

test('expression: normalizeFilterExpression and evaluateElementExpression / evaluateRelationshipExpression', () => {
  const map = { sys: 'el-1', api: 'el-2', db: 'el-3' };
  const resolveId = r => map[r];

  const n1 = normalizeFilterExpression('->api-> && element.parent==sys', resolveId, 'element');
  assert.strictEqual(n1.normalized, '->el-2-> && element.parent==el-1');
  assert.strictEqual(n1.issues.length, 0);

  const n2 = normalizeFilterExpression('element.type==custom || element.parent==ghost || ghostId', resolveId, 'element');
  assert.strictEqual(n2.issues.length, 3);
  assert.ok(n2.issues.some(i => i.code === 'UNSUPPORTED_SYNTAX'));
  assert.strictEqual(n2.issues.filter(i => i.code === 'UNKNOWN_REFERENCE').length, 2);

  const n3 = normalizeFilterExpression('ghostSrc->ghostDst && relationship.technology!=HTTP', resolveId, 'relationship');
  assert.strictEqual(n3.issues.length, 2);

  const n4 = normalizeFilterExpression('element.unknown==1', resolveId);
  assert.strictEqual(n4.normalized, undefined);
  assert.strictEqual(n4.issues[0].code, 'UNSUPPORTED_SYNTAX');

  const elements = {
    'el-1': makeEl({ id: 'el-1', identifier: 'sys', kind: 'softwareSystem', tags: ['Element', 'Core'], properties: { env: 'prod' }, groupPath: ['Org', 'Platform'] }),
    'el-2': makeEl({ id: 'el-2', identifier: 'api', kind: 'container', parentId: 'el-1', technology: 'Go', tags: ['Element', 'API'], properties: { env: 'prod' }, groupPath: ['Org', 'Backend'] }),
    'el-3': makeEl({ id: 'el-3', identifier: 'db', kind: 'container', parentId: 'el-1', technology: 'PostgreSQL', tags: ['Element', 'DB'] })
  };
  const rels = [
    makeRel({ id: 'r1', sourceId: 'el-2', destinationId: 'el-3', technology: 'SQL', tags: ['Relationship', 'Sync'], properties: { proto: 'tcp' } }),
    makeRel({ id: 'r2', sourceId: 'el-1', destinationId: 'el-2', technology: 'HTTP', tags: ['Relationship', 'Async'] })
  ];

  // element evaluation: technology, properties, group (leaf & fullPath), coupling, unsupportedType, identifier lookup
  const evalEl = exprStr => Array.from(evaluateElementExpression(parseElementExpression(exprStr), elements, rels, () => true)).sort();
  assert.deepStrictEqual(evalEl('element.technology==go'), ['el-2']);
  assert.deepStrictEqual(evalEl('element.technology=='), ['el-1']);
  assert.deepStrictEqual(evalEl('element.properties[env]==prod && element.tag!=API'), ['el-1']);
  assert.deepStrictEqual(evalEl('element.group==Org/Platform'), ['el-1']);
  assert.deepStrictEqual(evalEl('element.group==Backend'), ['el-2']);
  assert.deepStrictEqual(evalEl('element.type==custom'), []);
  assert.deepStrictEqual(evalEl('api'), ['el-2']);
  assert.deepStrictEqual(evalEl('missing'), []);
  assert.deepStrictEqual(evalEl('->api->'), ['el-1', 'el-2', 'el-3']);

  // relationship evaluation: endpoints, missing endpoint, tag, technology, property, && / ||
  const evalRel = exprStr => Array.from(evaluateRelationshipExpression(parseRelationshipExpression(exprStr), elements, rels)).sort();
  assert.deepStrictEqual(evalRel('*->*'), ['r1', 'r2']);
  assert.deepStrictEqual(evalRel('api->db'), ['r1']);
  assert.deepStrictEqual(evalRel('ghost->db'), []);
  assert.deepStrictEqual(evalRel('api->ghost'), []);
  assert.deepStrictEqual(evalRel('relationship.tag==Sync && relationship.technology==sql'), ['r1']);
  assert.deepStrictEqual(evalRel('relationship.properties[proto]==tcp || relationship.tag==Async'), ['r1', 'r2']);
});

// ============================================================================
// 7. view-resolver-helpers.ts（循環祖先・暗黙関係集約・ワイルドカード・ドリルダウン）
// ============================================================================

test('view-resolver-helpers: buildAncestorsMap cycle guard & buildImpliedRelationships aggregation', () => {
  // 循環 parentId でも無限ループせず終了すること
  const cyclic = {
    a: makeEl({ id: 'a', parentId: 'b' }),
    b: makeEl({ id: 'b', parentId: 'a' })
  };
  const anc = buildAncestorsMap(cyclic);
  assert.deepStrictEqual(anc.get('a'), ['a', 'b']);

  const elements = {
    s1: makeEl({ id: 's1', kind: 'softwareSystem' }),
    c1: makeEl({ id: 'c1', kind: 'container', parentId: 's1' }),
    s2: makeEl({ id: 's2', kind: 'softwareSystem' }),
    c2: makeEl({ id: 'c2', kind: 'container', parentId: 's2' }),
    s3: makeEl({ id: 's3', kind: 'softwareSystem' }),
    c3: makeEl({ id: 'c3', kind: 'container', parentId: 's3' }),
    dep1: makeEl({ id: 'dep1', kind: 'deploymentNode', environment: 'Prod' }),
    dep2: makeEl({ id: 'dep2', kind: 'deploymentNode', environment: 'Prod' })
  };
  const explicit = [
    makeRel({ id: 'r1', sourceId: 'c1', destinationId: 'c2', description: 'D1', technology: 'HTTP', sourceOrder: 1 }),
    makeRel({ id: 'r2', sourceId: 'c1', destinationId: 'c2', description: 'D2', technology: 'gRPC', sourceOrder: 2 }),
    makeRel({ id: 'r3', sourceId: 'c1', destinationId: 'c2', description: 'D3', technology: 'HTTP', sourceOrder: 3 }),
    makeRel({ id: 'r4', sourceId: 'c1', destinationId: 'c3', description: 'A', technology: 'SQL', sourceOrder: 4 }),
    makeRel({ id: 'r5', sourceId: 'c1', destinationId: 'c3', description: 'B', technology: 'SQL', sourceOrder: 5 }),
    makeRel({ id: 'rDep', sourceId: 'dep1', destinationId: 'dep2', description: 'DepRel', sourceOrder: 6 })
  ];
  const implied = buildImpliedRelationships(elements, explicit);
  const s1ToS2 = implied.find(r => r.sourceId === 's1' && r.destinationId === 's2');
  assert.strictEqual(s1ToS2.description, 'D1 (+2)');
  assert.strictEqual(s1ToS2.technology, undefined);

  const s1ToS3 = implied.find(r => r.sourceId === 's1' && r.destinationId === 's3');
  assert.strictEqual(s1ToS3.description, 'A / B');
  assert.strictEqual(s1ToS3.technology, 'SQL');

  assert.strictEqual(implied.some(r => r.sourceId === 'dep1'), false);
});

test('view-resolver-helpers: expandWildcard, allow predicates, findDrillDownViewKey, boundaries, titles, rules, tags', () => {
  const elements = {
    p: makeEl({ id: 'p', kind: 'person', sourceOrder: 1 }),
    s1: makeEl({ id: 's1', kind: 'softwareSystem', name: 'Sys1', sourceOrder: 2 }),
    c1: makeEl({ id: 'c1', kind: 'container', name: 'C1', parentId: 's1', sourceOrder: 3 }),
    c2: makeEl({ id: 'c2', kind: 'container', name: 'C2', parentId: 's1', sourceOrder: 4 }),
    comp1: makeEl({ id: 'comp1', kind: 'component', parentId: 'c1', groupPath: ['G1', 'G2'], sourceOrder: 5 }),
    s2: makeEl({ id: 's2', kind: 'softwareSystem', name: 'ExtSys', sourceOrder: 6 }),
    ci1: makeEl({ id: 'ci1', kind: 'containerInstance', instanceOfId: 'c1', environment: 'Prod', sourceOrder: 7 })
  };
  const rels = [
    makeRel({ id: 'r1', sourceId: 'comp1', destinationId: 'c2' }),
    makeRel({ id: 'r2', sourceId: 'comp1', destinationId: 's2' }),
    makeRel({ id: 'r3', sourceId: 'comp1', destinationId: 's1' })
  ];

  // missing scope returns empty set
  assert.strictEqual(expandWildcard({ key: 'v', kind: 'systemContext', includes: [], excludes: [] }, elements, rels).size, 0);
  assert.strictEqual(expandWildcard({ key: 'v', kind: 'container', scopeElementId: 'missing', includes: [], excludes: [] }, elements, rels).size, 0);
  assert.strictEqual(expandWildcard({ key: 'v', kind: 'component', scopeElementId: 'missing', includes: [], excludes: [] }, elements, rels).size, 0);

  // component wildcard includes comp1, sibling c2, external s2, excludes parent s1
  const compView = { key: 'CompV', kind: 'component', scopeElementId: 'c1', includes: ['*'], excludes: [] };
  const expanded = expandWildcard(compView, elements, rels);
  assert.deepStrictEqual(Array.from(expanded).sort(), ['c2', 'comp1', 's2']);

  // predicates across view kinds
  assert.strictEqual(isExternalInView(elements.s1, { key: 'L', kind: 'systemLandscape', includes: [], excludes: [] }), false);
  assert.strictEqual(isExternalInView(elements.s2, { key: 'SC', kind: 'systemContext', scopeElementId: 's1', includes: [], excludes: [] }), true);
  assert.strictEqual(isElementAllowedInView(elements.c1, { key: 'D', kind: 'dynamic', includes: [], excludes: [] }, elements), false);
  assert.strictEqual(isCouplingNeighborAllowedInView(elements.c2, compView, elements), true);
  assert.strictEqual(isCouplingNeighborAllowedInView(elements.s1, compView, elements), false);
  assert.strictEqual(isCouplingNeighborAllowedInView(elements.p, { key: 'D', kind: 'dynamic', includes: [], excludes: [] }, elements), false);

  // findDrillDownViewKey: hidden base redirects to filtered; instanceOfId needs elements
  const views = [
    { key: 'ContBase', kind: 'container', scopeElementId: 's1', includes: [], excludes: [] },
    { key: 'ContFiltered', kind: 'filtered', filter: { baseKey: 'ContBase', mode: 'include', tags: ['Element'] }, includes: [], excludes: [] },
    { key: 'CompBase', kind: 'component', scopeElementId: 'c1', includes: [], excludes: [] }
  ];
  const hidden = new Set(['ContBase']);
  assert.strictEqual(findDrillDownViewKey(elements.s1, 'Land', views, hidden, elements), 'ContFiltered');
  assert.strictEqual(findDrillDownViewKey(elements.ci1, 'Dep', views, hidden, elements), 'CompBase');
  assert.strictEqual(findDrillDownViewKey(elements.p, 'Land', views, hidden, elements), undefined);

  // boundaries: container scope without technology & nested groups
  const nodes = [{ element: elements.comp1, external: false }];
  const bounds = buildBoundariesForNodes(nodes, compView, elements);
  assert.strictEqual(bounds[0].sublabel, '[Container]');
  assert.strictEqual(bounds.length, 3); // scope + G1 + G2
  assert.strictEqual(nodes[0].boundaryId, bounds[2].id);

  // buildViewTitle fallback branches
  const minWs = { name: undefined, elements, relationships: [], views: [], styles: { elements: [], relationships: [] }, warnings: [] };
  assert.strictEqual(buildViewTitle({ key: 'K', kind: 'systemLandscape', includes: [], excludes: [] }, minWs).title, 'System Landscape');
  assert.strictEqual(buildViewTitle({ key: 'K', kind: 'systemLandscape', title: 'Custom', includes: [], excludes: [] }, minWs).title, 'Custom');

  // getEffectiveRules legacy fallback & mergeStepTags
  assert.deepStrictEqual(
    getEffectiveRules({ key: 'K', kind: 'systemLandscape', includes: ['*'], excludes: ['p'] }),
    [{ action: 'include', expression: '*' }, { action: 'exclude', expression: 'p' }]
  );
  assert.deepStrictEqual(mergeStepTags(['Implied', 'Sync'], ['Async', 'Sync', '']), ['Relationship', 'Sync', 'Async']);
});

// ============================================================================
// 8. deployment-view-resolver.ts（循環 parentId ガード・グループ・フィルタ）
// ============================================================================

test('deployment-view-resolver: collectDescendants terminates cleanly on cyclic parentId (Bug 3 regression)', () => {
  const elements = {
    dnA: makeEl({ id: 'dnA', kind: 'deploymentNode', name: 'NodeA', parentId: 'dnB', environment: 'Prod', sourceOrder: 1 }),
    dnB: makeEl({ id: 'dnB', kind: 'deploymentNode', name: 'NodeB', parentId: 'dnA', environment: 'Prod', sourceOrder: 2 }),
    dnSelf: makeEl({ id: 'dnSelf', kind: 'deploymentNode', name: 'Self', parentId: 'dnSelf', environment: 'Prod', sourceOrder: 3 }),
    leaf: makeEl({ id: 'leaf', kind: 'infrastructureNode', name: 'LB', parentId: 'dnA', environment: 'Prod', sourceOrder: 4 })
  };
  const ws = {
    name: 'CyclicDep',
    elements,
    relationships: [],
    views: [],
    styles: { elements: [], relationships: [] },
    warnings: []
  };
  const viewInc = {
    key: 'DepInc',
    kind: 'deployment',
    environment: 'Prod',
    includes: ['dnA', 'dnSelf'],
    excludes: ['dnA'],
    rules: [
      { action: 'include', expression: 'dnA' },
      { action: 'include', expression: 'dnSelf' },
      { action: 'exclude', expression: 'dnA' }
    ]
  };
  const resolved = resolveDeploymentView(ws, viewInc, []);
  // dnA, dnB, leaf は循環を安全に抜けて除外され、dnSelf のみ残る
  assert.deepStrictEqual(resolved.nodes.map(n => n.element.id), ['dnSelf']);
  // collectDeploymentAncestorChain も自身を含めず循環で安全に停止する
  assert.deepStrictEqual(collectDeploymentAncestorChain(elements.dnA, elements).map(e => e.id), ['dnB']);
  assert.deepStrictEqual(collectDeploymentAncestorChain(elements.dnSelf, elements), []);
});

test('deployment-view-resolver: deployment groups, explicit override, scoped wildcard, exclude *, title fallback', () => {
  const elements = {
    sys1: makeEl({ id: 'sys1', kind: 'softwareSystem', name: 'Core' }),
    c1: makeEl({ id: 'c1', kind: 'container', name: 'API', parentId: 'sys1' }),
    c2: makeEl({ id: 'c2', kind: 'container', name: 'DB', parentId: 'sys1' }),
    sysExt: makeEl({ id: 'sysExt', kind: 'softwareSystem', name: 'Ext' }),
    dn1: makeEl({ id: 'dn1', kind: 'deploymentNode', name: 'Cloud', environment: 'Prod', sourceOrder: 1 }),
    i1: makeEl({ id: 'i1', kind: 'containerInstance', name: 'API', parentId: 'dn1', environment: 'Prod', instanceOfId: 'c1', deploymentGroups: ['G1'], tags: ['Element', 'Blue'], sourceOrder: 2 }),
    i2: makeEl({ id: 'i2', kind: 'containerInstance', name: 'DB', parentId: 'dn1', environment: 'Prod', instanceOfId: 'c2', deploymentGroups: ['G1'], tags: ['Element', 'Blue'], sourceOrder: 3 }),
    i2OtherGroup: makeEl({ id: 'i2OtherGroup', kind: 'containerInstance', name: 'DB-Other', parentId: 'dn1', environment: 'Prod', instanceOfId: 'c2', deploymentGroups: ['G2'], tags: ['Element', 'Green'], sourceOrder: 4 }),
    iExt: makeEl({ id: 'iExt', kind: 'softwareSystemInstance', name: 'Ext', parentId: 'dn1', environment: 'Prod', instanceOfId: 'sysExt', deploymentGroups: ['G1'], tags: ['Element', 'Blue'], sourceOrder: 5 })
  };
  const staticRels = [
    makeRel({ id: 'sr1', sourceId: 'c1', destinationId: 'c2', description: 'SQL', tags: ['Relationship', 'Implied'] }),
    makeRel({ id: 'sr2', sourceId: 'c1', destinationId: 'sysExt', description: 'Webhook', tags: ['Relationship'] })
  ];
  const explicitRels = [
    makeRel({ id: 'er1', sourceId: 'i1', destinationId: 'iExt', description: 'ExplicitOverride', tags: ['Relationship', 'Override'] })
  ];

  const derived = buildDeploymentInstanceRelationships(elements, staticRels, explicitRels);
  // i1->i2 は同グループ G1 なので導出、i1->i2OtherGroup は異グループ G2 なので導出されない、i1->iExt は明示関係があるためスキップ
  assert.strictEqual(derived.length, 1);
  assert.strictEqual(derived[0].sourceId, 'i1');
  assert.strictEqual(derived[0].destinationId, 'i2');
  assert.ok(!derived[0].tags.includes('Implied'));

  const ws = {
    name: 'MyWS',
    elements,
    relationships: [...staticRels, ...explicitRels],
    views: [],
    styles: { elements: [], relationships: [] },
    warnings: []
  };

  // scoped wildcard marks out-of-scope neighbor iExt as external
  const scopedView = {
    key: 'DepScoped',
    kind: 'deployment',
    scopeElementId: 'sys1',
    environment: 'Prod',
    includes: ['*'],
    excludes: [],
    rules: [
      { action: 'include', expression: '*' },
      { action: 'exclude', expression: 'element.tag==Green' },
      { action: 'exclude', expression: 'relationship.tag==Override' }
    ]
  };
  const res = resolveDeploymentView(ws, scopedView, staticRels);
  assert.strictEqual(res.title, 'Core - Deployment (Prod)');
  assert.strictEqual(res.nodes.find(n => n.element.id === 'iExt').external, true);
  assert.strictEqual(res.nodes.find(n => n.element.id === 'i1').external, false);
  assert.strictEqual(res.nodes.some(n => n.element.id === 'i2OtherGroup'), false);
  assert.strictEqual(res.edges.some(e => e.id === 'er1'), false);
  assert.strictEqual(res.edges.some(e => e.sourceId === 'i1' && e.destinationId === 'i2'), true);

  // exclude * clears everything
  const cleared = resolveDeploymentView(ws, {
    key: 'DepClear',
    kind: 'deployment',
    environment: 'Prod',
    includes: ['*'],
    excludes: ['*'],
    rules: [{ action: 'include', expression: '*' }, { action: 'exclude', expression: '*' }]
  }, staticRels);
  assert.strictEqual(cleared.nodes.length, 0);
  assert.strictEqual(cleared.edges.length, 0);

  // expandDeploymentWildcard with '*' scope returns all env elements
  const allEnv = Object.values(elements).filter(e => e.environment === 'Prod');
  assert.strictEqual(expandDeploymentWildcard({ key: 'W', kind: 'deployment', environment: 'Prod', includes: [], excludes: [] }, allEnv, elements, []).size, allEnv.length);
});

// ============================================================================
// 9. view-resolver.ts（filtered/dynamic ドリルダウン回帰・境界・impliedRelationships: false）
// ============================================================================

test('view-resolver: resolveFilteredView and resolveDynamicView preserve drillDownViewKey on deployment instances (Bug 2 regression)', () => {
  const ws = parseStructurizrDsl(`
    workspace "DrillDownTest" {
      model {
        sys = softwareSystem "Shop" {
          api = container "API" {
            ctrl = component "Controller"
          }
        }
        deploymentEnvironment "Prod" {
          deploymentNode "AWS" {
            si = softwareSystemInstance sys {
              tags "Visible"
            }
            ci = containerInstance api {
              tags "Visible"
            }
          }
        }
      }
      views {
        container sys "SysContainers" { include * }
        component api "ApiComponents" { include * }
        deployment * "Prod" "ProdDep" { include * }
        filtered "ProdDep" include "Visible" "ProdFiltered"
        dynamic * "DynInst" {
          si -> ci "routes"
        }
      }
    }
  `);

  const views = resolveAllStructurizrViews(ws);
  // ProdDep は filtered ベースビューなので隠蔽され、ProdFiltered が公開される
  const filteredDep = views.find(v => v.spec.key === 'ProdFiltered');
  assert.ok(filteredDep, 'ProdFiltered should be resolved');
  const fSi = filteredDep.nodes.find(n => n.element.identifier === 'si');
  const fCi = filteredDep.nodes.find(n => n.element.identifier === 'ci');
  assert.strictEqual(fSi.drillDownViewKey, 'SysContainers');
  assert.strictEqual(fCi.drillDownViewKey, 'ApiComponents');

  const dynInst = views.find(v => v.spec.key === 'DynInst');
  assert.ok(dynInst, 'DynInst should be resolved');
  const dSi = dynInst.nodes.find(n => n.element.identifier === 'si');
  const dCi = dynInst.nodes.find(n => n.element.identifier === 'ci');
  assert.strictEqual(dSi.drillDownViewKey, 'SysContainers');
  assert.strictEqual(dCi.drillDownViewKey, 'ApiComponents');
});

test('view-resolver: resolveFilteredView missing base, resolveDynamicView scope boundary kinds & impliedRelationships=false', () => {
  const elements = {
    u: makeEl({ id: 'u', kind: 'person', sourceOrder: 1 }),
    s: makeEl({ id: 's', kind: 'softwareSystem', name: 'Sys', sourceOrder: 2 }),
    c: makeEl({ id: 'c', kind: 'container', name: 'Api', parentId: 's', sourceOrder: 3 }),
    comp: makeEl({ id: 'comp', kind: 'component', name: 'Ctrl', parentId: 'c', sourceOrder: 4 })
  };
  const rels = [
    makeRel({ id: 'r1', sourceId: 'u', destinationId: 'comp', description: 'Calls', url: 'https://base-rel.example', properties: { a: '1', b: '2' } })
  ];
  const ws = {
    name: 'TestWS',
    impliedRelationships: false,
    elements,
    relationships: rels,
    views: [],
    styles: { elements: [], relationships: [] },
    warnings: []
  };

  // missing base view returns empty ResolvedView
  const brokenFiltered = resolveFilteredView(ws, {
    key: 'F0',
    kind: 'filtered',
    filter: { baseKey: 'DoesNotExist', mode: 'include', tags: ['X'] },
    includes: [],
    excludes: []
  }, rels);
  assert.strictEqual(brokenFiltered.nodes.length, 0);

  // dynamic view with container scope -> component boundary; missing step endpoint skipped; baseRel url/properties merged
  const dynComp = resolveDynamicView(ws, {
    key: 'DynComp',
    kind: 'dynamic',
    scopeElementId: 'c',
    includes: [],
    excludes: [],
    dynamicSteps: [
      { order: '1', sourceId: 'u', destinationId: 'comp', relationshipId: 'r1', tags: ['Extra'], properties: { b: 'override' }, sourceOrder: 1 },
      { order: '2', sourceId: 'u', destinationId: 'ghost', tags: [], sourceOrder: 2 }
    ]
  }, rels);
  assert.strictEqual(dynComp.edges.length, 1);
  assert.strictEqual(dynComp.edges[0].url, 'https://base-rel.example');
  assert.deepStrictEqual(dynComp.edges[0].properties, { a: '1', b: 'override' });
  assert.strictEqual(dynComp.boundaries.some(b => b.kind === 'scope'), true);

  // impliedRelationships: false suppresses u -> s implied edge in systemLandscape
  const land = resolveStructurizrView(ws, {
    key: 'Land',
    kind: 'systemLandscape',
    includes: ['*'],
    excludes: [],
    rules: [{ action: 'include', expression: '*' }]
  });
  assert.strictEqual(land.edges.length, 0);

  // exclude * then re-include single element + relationship expression include/exclude
  const ws2 = { ...ws, impliedRelationships: true };
  const toggled = resolveStructurizrView(ws2, {
    key: 'Land2',
    kind: 'systemLandscape',
    includes: ['*'],
    excludes: [],
    rules: [
      { action: 'include', expression: '*' },
      { action: 'exclude', expression: '*' },
      { action: 'include', expression: 'u' },
      { action: 'include', expression: 's' },
      { action: 'exclude', expression: '*->*' },
      { action: 'include', expression: 'u->s' }
    ]
  });
  assert.strictEqual(toggled.nodes.length, 2);
  assert.strictEqual(toggled.edges.length, 1);
});

// ============================================================================
// 10. renderer/shapes.ts（全 14 形状 + default + 寸法境界 + commonAttrs 分岐）
// ============================================================================

test('renderer/shapes: renders all 14 shapes + unknown default with valid SVG primitives', () => {
  const rect = { x: 10, y: 20, width: 220, height: 120 };
  const baseStyle = { fill: '#1168bd', stroke: '#0b4884' };

  const allShapes = [
    ['Person', '<circle', '<path'],
    ['Robot', 'rx="12"', 'rx="6"'],
    ['Cylinder', '<path', '<ellipse'],
    ['Pipe', '<path', '<ellipse'],
    ['WebBrowser', '<line', 'rx="8"'],
    ['MobileDevicePortrait', 'rx="14"', 'rx="6"'],
    ['MobileDeviceLandscape', 'rx="14"', 'rx="6"'],
    ['Hexagon', '<polygon', 'points="'],
    ['Circle', '<circle', 'r="60"'],
    ['Ellipse', '<ellipse', 'rx="110"'],
    ['Folder', '<path', 'Q '],
    ['Component', 'width="14"', 'height="9"'],
    ['Box', '<rect', 'rx="2"'],
    ['RoundedBox', '<rect', 'rx="10"']
  ];

  for (const [shape, token1, token2] of allShapes) {
    const svg = renderNodeShapeSvg(shape, rect, baseStyle);
    assert.ok(svg.includes(token1), `${shape} should include ${token1}`);
    assert.ok(svg.includes(token2), `${shape} should include ${token2}`);
    assert.ok(svg.includes('fill="#1168bd"'), `${shape} should include fill`);
    assert.ok(!svg.includes('stroke-dasharray'), `${shape} should omit dasharray when unset`);
    assert.ok(!svg.includes('opacity="1.00"'), `${shape} should omit opacity when unset`);
  }

  // unknown fallback -> RoundedBox
  const fallbackSvg = renderNodeShapeSvg('UnknownShape', rect, baseStyle);
  assert.ok(fallbackSvg.includes('rx="10"'));
});

test('renderer/shapes: commonAttrs dasharray/opacity and clamp boundary dimensions', () => {
  // commonAttrs: dasharray + opacity < 1 vs opacity === 1 vs opacity === 0
  const dashed = renderNodeShapeSvg('Box', { x: 0, y: 0, width: 100, height: 60 }, {
    fill: '#fff',
    stroke: '#000',
    strokeDasharray: '6 4',
    opacity: 0.5
  });
  assert.ok(dashed.includes('stroke-dasharray="6 4"'));
  assert.ok(dashed.includes('opacity="0.50"'));

  const opaque = renderNodeShapeSvg('Box', { x: 0, y: 0, width: 100, height: 60 }, {
    fill: '#fff',
    stroke: '#000',
    opacity: 1
  });
  assert.ok(!opaque.includes('opacity="1.00"'));

  const zeroOp = renderNodeShapeSvg('Box', { x: 0, y: 0, width: 100, height: 60 }, {
    fill: '#fff',
    stroke: '#000',
    opacity: 0
  });
  assert.ok(zeroOp.includes('opacity="0.00"'));

  // Tiny & huge dimensions to exercise Math.min / Math.max clamps
  const tiny = { x: 0, y: 0, width: 10, height: 10 };
  const huge = { x: 0, y: 0, width: 400, height: 400 };
  assert.ok(renderNodeShapeSvg('Robot', tiny, { fill: '#111', stroke: '#222' }).includes('height="48"'));
  assert.ok(renderNodeShapeSvg('Cylinder', tiny, { fill: '#111', stroke: '#222' }).includes('ry="8"'));
  assert.ok(renderNodeShapeSvg('Cylinder', huge, { fill: '#111', stroke: '#222' }).includes('ry="14"'));
  assert.ok(renderNodeShapeSvg('Pipe', tiny, { fill: '#111', stroke: '#222' }).includes('rx="8"'));
  assert.ok(renderNodeShapeSvg('Pipe', huge, { fill: '#111', stroke: '#222' }).includes('rx="14"'));
  assert.ok(renderNodeShapeSvg('MobileDevicePortrait', tiny, { fill: '#111', stroke: '#222' }).includes('width="10" height="10"'));
  assert.ok(renderNodeShapeSvg('Component', tiny, { fill: '#111', stroke: '#222' }).includes('width="12"'));
  assert.ok(renderNodeShapeSvg('Hexagon', tiny, { fill: '#111', stroke: '#222' }).includes('1.6,0'));
  assert.ok(renderNodeShapeSvg('Hexagon', huge, { fill: '#111', stroke: '#222' }).includes('24,0'));
  assert.ok(renderNodeShapeSvg('Folder', tiny, { fill: '#111', stroke: '#222' }).includes('<path'));
  assert.ok(renderNodeShapeSvg('Folder', huge, { fill: '#111', stroke: '#222' }).includes('L 72 12'));
  assert.ok(renderNodeShapeSvg('Circle', { x: 0, y: 0, width: 80, height: 120 }, { fill: '#111', stroke: '#222' }).includes('r="40"'));
});

console.log(`PASS: tests/structurizr-edge-and-boundary.test.cjs (${passedCount} tests)`);
