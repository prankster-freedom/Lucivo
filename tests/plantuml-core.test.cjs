/**
 * tests/plantuml-core.test.cjs
 *
 * PlantUML ユースケース図コアモジュール（detector / parser / layout / renderer）の単体テスト
 * （FR-PLANTUML-001〜003, ARC-PLANTUML-001〜003, TC-PLANTUML-020〜023）。
 * 実行: node tests/plantuml-core.test.cjs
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

const {
  isPlantUmlInfoString,
  parsePlantUmlInfoString,
  isPlantUmlUseCaseDiagram,
  isPlantUmlPackageDiagram,
  detectPlantUmlDiagramKind
} = loadTsModule('src/ts/diagram/plantuml/detector.ts');
const { parsePlantUmlUseCase } = loadTsModule('src/ts/diagram/plantuml/parser.ts');
const { layoutPlantUmlUseCase } = loadTsModule('src/ts/diagram/plantuml/layout.ts');
const { renderPlantUmlUseCaseSvg, sanitizeCssColor } = loadTsModule('src/ts/diagram/plantuml/renderer.ts');
const { parsePlantUmlPackage } = loadTsModule('src/ts/diagram/plantuml/package-parser.ts');
const { layoutPlantUmlPackage } = loadTsModule('src/ts/diagram/plantuml/package-layout.ts');
const { renderPlantUmlPackageSvg } = loadTsModule('src/ts/diagram/plantuml/package-renderer.ts');
const {
  parsePlantUmlInlineLayoutComment,
  upsertPlantUmlInlineLayoutComment,
  replacePlantUmlBlockInMarkdown,
  parseExternalLayoutJson,
  serializeExternalLayoutBundle
} = loadTsModule('src/ts/diagram/layout-core/persistence.ts');
const { isPlantUmlSequenceDiagram, convertPlantUmlSequenceToMermaid } = loadTsModule('src/ts/diagram/plantuml/sequence-converter.ts');

function runTests() {
  // TC-PLANTUML-020: 言語判定とユースケース図／非ユースケース図判別
  assert.strictEqual(isPlantUmlInfoString('plantuml'), true);
  assert.strictEqual(isPlantUmlInfoString('PLANTUML'), true);
  assert.strictEqual(isPlantUmlInfoString('puml'), true);
  assert.strictEqual(isPlantUmlInfoString('mermaid'), false);
  assert.strictEqual(isPlantUmlInfoString('structurizr'), false);
  assert.strictEqual(isPlantUmlInfoString(''), false);

  assert.strictEqual(isPlantUmlUseCaseDiagram(`
@startuml
left to right direction
actor "ユーザー" as User
rectangle "Lucivo" {
  usecase "ファイルを開く" as UC1
  User -- UC1
}
@enduml
`), true);

  assert.strictEqual(isPlantUmlUseCaseDiagram(`
@startuml
:顧客: --> (商品を購入する)
(商品を購入する) ..> (決済する) : <<include>>
@enduml
`), true);

  // シーケンス図は false
  assert.strictEqual(isPlantUmlUseCaseDiagram(`
@startuml
autonumber
actor "ユーザー" as User
participant "Lucivo システム" as App
User -> App: アプリを開く
App --> User: 初期画面を表示
@enduml
`), false);

  // クラス図・状態図・アクティビティ図・ガントチャートは false
  assert.strictEqual(isPlantUmlUseCaseDiagram(`@startuml\nclass User {\n  +id: string\n}\n@enduml`), false);
  assert.strictEqual(isPlantUmlUseCaseDiagram(`@startuml\n[*] --> Active\nActive --> [*]\n@enduml`), false);
  assert.strictEqual(isPlantUmlUseCaseDiagram(`@startuml\nstart\n:処理A;\nstop\n@enduml`), false);
  assert.strictEqual(isPlantUmlUseCaseDiagram(`@startgantt\n[Task A] lasts 5 days\n@endgantt`), false);

  // TC-PLANTUML-021: パーサー・ネスト境界・関係線・ノート・未対応構文スキップ・構文エラー
  const sampleUml = `
@startuml
' コメント行
/' ブロック
   コメント '/
title EC サイト ユースケース図
left to right direction
skinparam actorStyle awesome
!include common.puml

actor "顧客" as Customer
actor "管理者" as Admin
Admin --|> Customer
:決済ゲートウェイ: as PayGW <<external>>

rectangle "EC システム" as EC {
  usecase "商品を検索する" as UC_Search
  usecase "注文を確定する" as UC_Order #E0F2FE
  package "認証" {
    (ログインする) as UC_Login
  }
}

Customer -- UC_Search
Customer -- UC_Order
UC_Order ..> UC_Login : <<include>>
UC_Order --> PayGW : 決済依頼

note right of UC_Order : 在庫引当を同時に実施
note bottom of Customer
  ゲスト利用も一部可能
end note
@enduml
`;
  const model = parsePlantUmlUseCase(sampleUml);
  assert.strictEqual(model.title, 'EC サイト ユースケース図');
  assert.strictEqual(model.direction, 'LR');
  assert.strictEqual(model.elements.filter(e => e.kind === 'actor').length, 3);
  assert.strictEqual(model.elements.filter(e => e.kind === 'usecase').length, 3);
  assert.strictEqual(model.containers.length, 2);
  const authPkg = model.containers.find(c => c.kind === 'package');
  assert.ok(authPkg && authPkg.parentId === 'EC', 'package should be nested inside EC rectangle');
  assert.strictEqual(model.relations.length, 5);
  assert.strictEqual(model.notes.length, 2);
  assert.strictEqual(model.warnings.length, 2, 'skinparam and !include should be recorded as warnings');

  // 波括弧不一致は行番号付きエラー
  assert.throws(
    () => parsePlantUmlUseCase('@startuml\nrectangle "Sys" {\n  usecase "A" as A\n@enduml'),
    err => err.name === 'PlantUmlSyntaxError' && err.line >= 1
  );
  assert.throws(
    () => parsePlantUmlUseCase('@startuml\nusecase "A" as A\n}\n@enduml'),
    err => err.name === 'PlantUmlSyntaxError' && err.line === 3
  );

  // TC-PLANTUML-022: 依存ゼロレイアウト（LR / TB / 主副アクター / ネスト境界内包）
  const lrLayout = layoutPlantUmlUseCase(model);
  assert.ok(lrLayout.width >= 320 && lrLayout.height >= 180);
  const customerPos = lrLayout.elements.find(e => e.element.id === 'Customer');
  const orderPos = lrLayout.elements.find(e => e.element.id === 'UC_Order');
  const payGwPos = lrLayout.elements.find(e => e.element.id === 'PayGW');
  const ecBox = lrLayout.containers.find(c => c.container.id === 'EC');
  assert.ok(customerPos && orderPos && payGwPos && ecBox);
  assert.ok(customerPos.cx < orderPos.cx, 'primary actor should be placed to the left of use cases');
  assert.ok(orderPos.cx < payGwPos.cx, 'secondary actor receiving arrow should be placed to the right');
  assert.ok(
    orderPos.x >= ecBox.x && orderPos.x + orderPos.width <= ecBox.x + ecBox.width,
    'use case should be inside its parent container horizontally'
  );
  assert.ok(
    orderPos.y >= ecBox.y && orderPos.y + orderPos.height <= ecBox.y + ecBox.height,
    'use case should be inside its parent container vertically'
  );

  // TB 方向レイアウト
  const tbModel = parsePlantUmlUseCase(`
@startuml
top to bottom direction
actor User
rectangle "App" {
  usecase "Login" as L
  usecase "Dashboard" as D
  L ..> D : <<include>>
}
User -- L
@enduml
`);
  const tbLayout = layoutPlantUmlUseCase(tbModel);
  const tbUser = tbLayout.elements.find(e => e.element.id === 'User');
  const tbLogin = tbLayout.elements.find(e => e.element.id === 'L');
  assert.ok(tbUser && tbLogin && tbUser.cy < tbLogin.cy, 'in TB mode actor should be above use cases');

  // TC-PLANTUML-023: SVG レンダラー・色サニタイズ・XSS 防止
  const svg = renderPlantUmlUseCaseSvg(model, lrLayout, 'test1');
  assert.ok(svg.includes('class="lucivo-puml-svg"'));
  assert.ok(svg.includes('aria-roledescription="plantuml-usecase"'));
  assert.ok(svg.includes('class="puml-actor"'));
  assert.ok(svg.includes('class="puml-usecase"'));
  assert.ok(svg.includes('class="puml-container puml-container-package"'));
  assert.ok(svg.includes('class="puml-note"'));
  assert.ok(svg.includes('«include»'), '<<include>> should be formatted with guillemets');
  assert.ok(svg.includes('var(--puml-uc-stroke'));

  assert.strictEqual(sanitizeCssColor('#2563EB'), '#2563EB');
  assert.strictEqual(sanitizeCssColor('rgb(10, 20, 30)'), 'rgb(10, 20, 30)');
  assert.strictEqual(sanitizeCssColor('red; background:url(javascript:alert(1))'), undefined);

  const xssModel = parsePlantUmlUseCase('@startuml\nusecase "<script>alert(1)</script>" as X\n@enduml');
  const xssSvg = renderPlantUmlUseCaseSvg(xssModel, layoutPlantUmlUseCase(xssModel), 'xss');
  assert.ok(!xssSvg.includes('<script>'), 'HTML tags in labels must be escaped');

  // 均等折り返し（1 文字落ち防止）とアクター重心配置・S 字ベジェ曲線
  const kumieModel = parsePlantUmlUseCase(`
@startuml
left to right direction
actor 開発者 as Dev
actor "AI エージェント" as Agent
actor "Git リモート" as Remote
rectangle Kumie {
  usecase "リポジトリを登録する\\n（ベア＋パーシャルクローン）" as UC1
  usecase "Worktree を作成・削除する" as UC2
  usecase "スパースチェックアウトを編集・適用する" as UC3
  usecase "作業主体・タスク・状態を割り当てる" as UC4
  usecase "作業状況を一望する" as UC5
  usecase "自分の状態を申告する" as UC6
  usecase "作業文脈を取得する" as UC7
  usecase "共有掲示板を読み書きする" as UC8
  usecase "Orphan ブランチを閲覧する" as UC9
}
Dev --> UC1
Dev --> UC2
Dev --> UC3
Dev --> UC4
Dev --> UC5
Agent --> UC6
Agent --> UC7
Agent --> UC8
UC1 --> Remote
UC5 --> Remote
UC9 --> Remote
@enduml
`);
  const kumieLayout = layoutPlantUmlUseCase(kumieModel);
  const uc3Pos = kumieLayout.elements.find(e => e.element.id === 'UC3');
  assert.ok(uc3Pos && uc3Pos.lines.every(l => l.length >= 3), 'wrapped lines should not leave orphan 1-2 char tail');
  const devPos = kumieLayout.elements.find(e => e.element.id === 'Dev');
  const agentPos = kumieLayout.elements.find(e => e.element.id === 'Agent');
  const remotePos = kumieLayout.elements.find(e => e.element.id === 'Remote');
  assert.ok(devPos && agentPos && remotePos);
  assert.ok(devPos.cy < agentPos.cy, 'Dev connected to upper UCs should be placed above Agent');
  assert.ok(kumieLayout.relations.some(r => r.c1x !== undefined && r.c2x !== undefined), 'LR actor-usecase edges should use cubic S-curves');

  // TC-PLANTUML-024: シーケンス図判定・Mermaid 変換・未対応文法検出
  const seqSrc = `
@startuml
title 全体シーケンス
autonumber
actor 開発者 as Dev
participant Kumie as S
== 初期化 ==
Dev -> S: リポジトリ URL を登録
S --> Dev: 構成を作成
alt 正常系
  Dev -> S: 作業開始
else 異常系
  S --> Dev: エラー表示
end
@enduml
`;
  assert.strictEqual(isPlantUmlSequenceDiagram(seqSrc), true);
  assert.strictEqual(isPlantUmlSequenceDiagram(sampleUml), false);
  const convOk = convertPlantUmlSequenceToMermaid(seqSrc);
  assert.strictEqual(convOk.convertible, true);
  assert.strictEqual(convOk.unsupported.length, 0);
  assert.ok(convOk.mermaidCode.includes('sequenceDiagram'));
  assert.ok(convOk.mermaidCode.includes('actor Dev as 開発者'));
  assert.ok(convOk.mermaidCode.includes('participant S as Kumie'));
  assert.ok(convOk.mermaidCode.includes('Note over Dev,S: 初期化'));
  assert.ok(convOk.mermaidCode.includes('Dev->>S: リポジトリ URL を登録'));
  assert.ok(convOk.mermaidCode.includes('S-->>Dev: 構成を作成'));

  const seqUnsupported = `
@startuml
skinparam backgroundColor #EEE
participant A
database DB
A -> DB: query
@enduml
`;
  assert.strictEqual(isPlantUmlSequenceDiagram(seqUnsupported), true);
  const convNg = convertPlantUmlSequenceToMermaid(seqUnsupported);
  assert.strictEqual(convNg.convertible, false);
  assert.strictEqual(convNg.mermaidCode, null);
  assert.strictEqual(convNg.unsupported.length, 2);

  // TC-PLANTUML-020 拡張: info-string 解析（layout= / id=）とパッケージ図判別
  const pumlInfo = parsePlantUmlInfoString('plantuml layout=arch.lucivo-layout.json id=pkg1');
  assert.deepStrictEqual(pumlInfo, {
    lang: 'plantuml',
    layoutPath: 'arch.lucivo-layout.json',
    diagramId: 'pkg1'
  });
  assert.strictEqual(parsePlantUmlInfoString('puml').lang, 'puml');
  assert.strictEqual(parsePlantUmlInfoString('mermaid'), null);

  const samplePkgUml = `
@startuml
title アーキテクチャ パッケージ構成
skinparam packageStyle folder

package "Presentation" as UI <<layer>> {
  class MarkdownView
  component [PreviewPane] as Preview
}

package "Domain" as Domain {
  namespace "Diagram" as Diag {
    interface Renderer
    class PackageLayout #E0F2FE
  }
  package "EmptySub" as EmptySub
}

UI ..> Domain : <<import>>
MarkdownView --> Renderer : uses
PackageLayout ..|> Renderer
note right of Domain : 依存ゼロ設計
@enduml
`;

  assert.strictEqual(isPlantUmlPackageDiagram(samplePkgUml), true);
  assert.strictEqual(detectPlantUmlDiagramKind(samplePkgUml), 'package');
  assert.strictEqual(detectPlantUmlDiagramKind(sampleUml), 'usecase');
  assert.strictEqual(detectPlantUmlDiagramKind(seqSrc), null);
  assert.strictEqual(
    detectPlantUmlDiagramKind(`@startuml\npackage domain {\n  class User {\n    +id: string\n  }\n}\n@enduml`),
    null,
    'class diagram with member body should not be misclassified as package diagram'
  );

  // TC-PLANTUML-025: パッケージ図パーサー
  const pkgModel = parsePlantUmlPackage(samplePkgUml);
  assert.strictEqual(pkgModel.title, 'アーキテクチャ パッケージ構成');
  assert.strictEqual(pkgModel.direction, 'TB');
  assert.strictEqual(pkgModel.containers.length, 4);
  const diagCont = pkgModel.containers.find(c => c.id === 'Diag');
  assert.ok(diagCont && diagCont.parentId === 'Domain' && diagCont.kind === 'namespace');
  assert.strictEqual(pkgModel.elements.length, 4);
  assert.strictEqual(pkgModel.relations.length, 3);
  assert.strictEqual(pkgModel.notes.length, 1);
  assert.strictEqual(pkgModel.warnings.length, 1);

  assert.throws(() => parsePlantUmlPackage('@startuml\npackage "A" {\n  class X\n@enduml'), err => err.line === 4);
  assert.throws(() => parsePlantUmlPackage('@startuml\n}\n@enduml'), err => err.line === 2);

  // TC-PLANTUML-026: パッケージ図自動レイアウト（TB / LR・多段ネスト内包・空パッケージ）
  const pkgLayoutTb = layoutPlantUmlPackage(pkgModel);
  assert.ok(pkgLayoutTb.width > 200 && pkgLayoutTb.height > 200);
  const domainBox = pkgLayoutTb.containers.find(c => c.container.id === 'Domain');
  const diagBox = pkgLayoutTb.containers.find(c => c.container.id === 'Diag');
  const emptyBox = pkgLayoutTb.containers.find(c => c.container.id === 'EmptySub');
  const rendererEl = pkgLayoutTb.elements.find(e => e.element.id === 'Renderer');
  assert.ok(domainBox && diagBox && emptyBox && rendererEl);
  assert.strictEqual(emptyBox.isEmpty, true);
  assert.ok(
    diagBox.x >= domainBox.x && diagBox.y >= domainBox.y
    && diagBox.x + diagBox.width <= domainBox.x + domainBox.width
    && diagBox.y + diagBox.height <= domainBox.y + domainBox.height,
    'Domain container must enclose nested Diag namespace'
  );
  assert.ok(
    rendererEl.x >= diagBox.x && rendererEl.y >= diagBox.y
    && rendererEl.x + rendererEl.width <= diagBox.x + diagBox.width
    && rendererEl.y + rendererEl.height <= diagBox.y + diagBox.height,
    'Diag namespace must enclose Renderer element'
  );

  const pkgModelLr = parsePlantUmlPackage(`@startuml\nleft to right direction\npackage A { class X }\npackage B { class Y }\nA ..> B\n@enduml`);
  const pkgLayoutLr = layoutPlantUmlPackage(pkgModelLr);
  const aBox = pkgLayoutLr.containers.find(c => c.container.id === 'A');
  const bBox = pkgLayoutLr.containers.find(c => c.container.id === 'B');
  assert.ok(aBox && bBox && aBox.x < bBox.x, 'LR layout should place A left of B');

  // タブ右側に刺さるパッケージ間矢印がタブ上端ではなく本体上辺へピタッと着地すること
  const uiToDomain = pkgLayoutTb.relations.find(r => r.relation.from === 'UI' && r.relation.to === 'Domain');
  assert.ok(uiToDomain, 'UI -> Domain relation should exist');
  assert.ok(
    Math.abs(uiToDomain.y2 - (domainBox.y + domainBox.tabHeight)) < 1,
    `UI -> Domain arrow should land on Domain body top (${domainBox.y + domainBox.tabHeight}), got ${uiToDomain.y2}`
  );

  // TC-PLANTUML-027: パッケージ図 SVG レンダラーと論理 ID・XSS 防止
  const pkgSvg = renderPlantUmlPackageSvg(pkgModel, pkgLayoutTb, 'pkgtest');
  assert.ok(pkgSvg.includes('aria-roledescription="plantuml-package"'));
  assert.ok(pkgSvg.includes('data-lucivo-cluster-id="Domain"'));
  assert.ok(pkgSvg.includes('data-lucivo-cluster-drag="Domain"'));
  assert.ok(pkgSvg.includes('data-lucivo-node-id="MarkdownView"'));
  assert.ok(pkgSvg.includes('data-lucivo-note-id="note_1"'));
  assert.ok(pkgSvg.includes('class="puml-note-link"'));
  assert.ok(pkgSvg.includes('data-lucivo-edge-key="UI-&gt;Domain#0"') || pkgSvg.includes('data-lucivo-edge-key="UI->Domain#0"'));
  assert.ok(pkgSvg.includes('class="puml-pkg-tab"'));
  assert.ok(pkgSvg.includes('var(--puml-boundary-stroke'));

  const xssPkgModel = parsePlantUmlPackage('@startuml\npackage "<script>alert(1)</script>" as P {\n  class "<b>X</b>" as X #red;background:url(evil)\n}\n@enduml');
  const xssPkgSvg = renderPlantUmlPackageSvg(xssPkgModel, layoutPlantUmlPackage(xssPkgModel), 'xsspkg');
  assert.ok(!xssPkgSvg.includes('<script>'));
  assert.ok(!xssPkgSvg.includes('url(evil)'));

  // TC-PLANTUML-028: PlantUML 手動レイアウト二層永続化（' lucivo-layout: / JSON / フェンス置換）
  const layoutPayload = {
    v: 1,
    diagram: 'plantuml-package',
    nodes: { MarkdownView: { x: 180.5, y: 140.2 } },
    edges: { 'UI->Domain#0': { waypoints: [{ x: 250, y: 210 }] } }
  };
  const updatedPuml = upsertPlantUmlInlineLayoutComment(samplePkgUml, layoutPayload);
  assert.ok(updatedPuml.includes("' lucivo-layout: "));
  assert.ok(updatedPuml.indexOf("' lucivo-layout:") < updatedPuml.indexOf('@enduml'), 'inline comment should be placed before @enduml');
  const parsedBack = parsePlantUmlInlineLayoutComment(updatedPuml);
  assert.deepStrictEqual(parsedBack, layoutPayload);

  const clearedPuml = upsertPlantUmlInlineLayoutComment(updatedPuml, null);
  assert.strictEqual(parsePlantUmlInlineLayoutComment(clearedPuml), null);

  const sampleMd = `# Doc\n\n\`\`\`plantuml id=pkg1\n${samplePkgUml.trim()}\n\`\`\`\n`;
  const replacedMd = replacePlantUmlBlockInMarkdown(sampleMd, samplePkgUml.trim(), updatedPuml);
  assert.strictEqual(replacedMd.replaced, true);
  assert.ok(replacedMd.nextMarkdown.includes("' lucivo-layout:"));

  const bundleJson = serializeExternalLayoutBundle({ pkg1: layoutPayload });
  const parsedFromBundle = parseExternalLayoutJson(bundleJson, 'pkg1');
  assert.deepStrictEqual(parsedFromBundle, layoutPayload);

  console.log('plantuml-core.test.cjs: ALL PASS');
}

runTests();
