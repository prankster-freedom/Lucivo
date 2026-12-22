// PlantUML ユースケース図描画・非ユースケース図フォールバック・警告/構文エラー・
// SVG 実色エクスポート・スタンドアロン版動作の E2E テスト
// （FR-PLANTUML-001〜003, ARC-PLANTUML-001〜003, TC-PLANTUML-010〜011）
const fs = require('fs');
const path = require('path');
const {
  APP_DIR,
  record,
  openApp,
  setDocument,
  setMode,
  startWebServer
} = require('./helpers.cjs');

const MIXED_PLANTUML_MD = `# PlantUML Use Case Demo

## ユースケース図

\`\`\`plantuml
@startuml
title Lucivo ユースケース図
left to right direction
skinparam actorStyle awesome

actor "ユーザー" as User
actor "外部認証" as Auth

rectangle "Lucivo" {
  usecase "文書を閲覧する" as UC_View
  usecase "認証する" as UC_Auth
  UC_View ..> UC_Auth : <<include>>
}

User -- UC_View
UC_Auth --> Auth
note right of UC_View : 高速・Visual 両対応
@enduml
\`\`\`

## シーケンス図（描画対象外）

\`\`\`plantuml
@startuml
autonumber
actor "ユーザー" as User
participant "システム" as App
User -> App: リクエスト送信
App --> User: レスポンス返却
@enduml
\`\`\`
`;

const BROKEN_USECASE_MD = `# Broken PlantUML Use Case

\`\`\`plantuml
@startuml
actor User
rectangle "Broken" {
  usecase "Login" as L
@enduml
\`\`\`
`;

const UNSUPPORTED_SEQ_MD = `# Unsupported PlantUML Sequence

\`\`\`plantuml
@startuml
skinparam backgroundColor #FFFFFF
participant Client
database DB
Client -> DB: SELECT 1
@enduml
\`\`\`
`;

async function testPlantUml(browser) {
  const webServer = await startWebServer();
  try {
    // TC-PLANTUML-010: Web 版でのユースケース図描画・非ユースケース図フォールバック・警告バッジ・Visual 切替
    {
      const page = await openApp(browser, { url: webServer.url });
      try {
        await setDocument(page, MIXED_PLANTUML_MD);
        await page.waitForSelector('.lucivo-puml-svg', { timeout: 10000 });

        const fastState = await page.evaluate(() => {
          const svg = document.querySelector('.lucivo-puml-svg');
          const actors = svg ? svg.querySelectorAll('.puml-actor').length : 0;
          const usecases = svg ? svg.querySelectorAll('.puml-usecase').length : 0;
          const containers = svg ? svg.querySelectorAll('.puml-container').length : 0;
          const notes = svg ? svg.querySelectorAll('.puml-note').length : 0;
          const warnBadge = document.querySelector('.puml-warning-badge');
          const fallback = document.querySelector('.lucivo-plantuml-fallback');
          const convertBtn = fallback ? fallback.querySelector('.lucivo-puml-convert-btn') : null;
          const fallbackCode = fallback ? fallback.querySelector('code.language-plantuml')?.textContent : '';
          return {
            hasSvg: Boolean(svg),
            actors,
            usecases,
            containers,
            notes,
            hasWarnBadge: Boolean(warnBadge),
            hasFallback: Boolean(fallback),
            hasConvertBtn: Boolean(convertBtn),
            hasParticipantInCode: Boolean(fallbackCode && fallbackCode.includes('participant'))
          };
        });

        // 警告バッジクリックで一覧展開を確認
        await page.click('.puml-warning-badge');
        const warnExpanded = await page.evaluate(() => {
          const list = document.querySelector('.puml-warning-list');
          return Boolean(list && !list.hidden && list.textContent && list.textContent.includes('skinparam'));
        });

        // Visualモード切替でも再描画されること
        await setMode(page, { style: 'circles', appearance: 'light' });
        await page.waitForSelector('#visual-stage-container .lucivo-puml-svg', { timeout: 10000 });
        const hasVisualSvg = await page.evaluate(() => Boolean(document.querySelector('#visual-stage-container .lucivo-puml-svg')));

        const ok = fastState.hasSvg
          && fastState.actors === 2
          && fastState.usecases === 2
          && fastState.containers === 1
          && fastState.notes === 1
          && fastState.hasWarnBadge
          && warnExpanded
          && fastState.hasFallback
          && fastState.hasConvertBtn
          && fastState.hasParticipantInCode
          && hasVisualSvg
          && page.consoleErrors.length === 0;

        record(
          'TC-PLANTUML-010',
          'PlantUML ユースケース図描画・非ユースケース図フォールバック・警告バッジ（Web 版）',
          ok,
          JSON.stringify({ ...fastState, warnExpanded, hasVisualSvg, errors: page.consoleErrors })
        );
      } finally {
        await page.close();
      }
    }

    // TC-PLANTUML-011: SVG 実色エクスポート・構文エラーパネル・スタンドアロン版動作
    {
      const webPage = await openApp(browser, { url: webServer.url });
      let exportOk = false;
      let syntaxErrorOk = false;
      let webErrors = [];
      try {
        await setDocument(webPage, MIXED_PLANTUML_MD);
        await webPage.waitForSelector('.lucivo-puml-svg', { timeout: 10000 });
        exportOk = await webPage.evaluate(() => {
          const svg = document.querySelector('.lucivo-puml-svg');
          if (!svg || !window.LucivoPlantUml) return false;
          const exported = window.LucivoPlantUml.serializeExportSvg(svg);
          return exported.includes('<svg') && !exported.includes('var(--puml-');
        });

        await setDocument(webPage, BROKEN_USECASE_MD);
        await webPage.waitForSelector('.puml-error-panel', { timeout: 10000 });
        syntaxErrorOk = await webPage.evaluate(() => {
          const panel = document.querySelector('.puml-error-panel');
          return Boolean(panel && /Line\s+\d+/.test(panel.textContent || ''));
        });
        webErrors = [...webPage.consoleErrors];
      } finally {
        await webPage.close();
      }

      // スタンドアロン版（file://）でも描画できること
      const hasStandaloneBundle = fs.existsSync(path.join(APP_DIR, 'js', 'plantuml.js'));
      const standalonePage = await openApp(browser);
      let standaloneState = { hasSvg: false, hasFallback: false, errors: [] };
      try {
        await setDocument(standalonePage, MIXED_PLANTUML_MD);
        await standalonePage.waitForSelector('.lucivo-puml-svg', { timeout: 10000 });
        standaloneState = await standalonePage.evaluate(() => ({
          hasSvg: Boolean(document.querySelector('.lucivo-puml-svg')),
          hasFallback: Boolean(document.querySelector('.lucivo-plantuml-fallback')),
          errors: []
        }));
        standaloneState.errors = [...standalonePage.consoleErrors];
      } finally {
        await standalonePage.close();
      }

      const ok = exportOk
        && syntaxErrorOk
        && webErrors.length === 0
        && hasStandaloneBundle
        && standaloneState.hasSvg
        && standaloneState.hasFallback
        && standaloneState.errors.length === 0;

      record(
        'TC-PLANTUML-011',
        'PlantUML SVG 実色エクスポート・構文エラー表示・スタンドアロン版動作（NFR-008）',
        ok,
        JSON.stringify({ exportOk, syntaxErrorOk, webErrors, hasStandaloneBundle, standaloneState })
      );
    }

    // TC-PLANTUML-012: シーケンス図の読み取り専用確認付き Mermaid 変換＆未対応文法警告
    {
      const page = await openApp(browser, { url: webServer.url });
      try {
        await setDocument(page, MIXED_PLANTUML_MD);
        await page.waitForSelector('.lucivo-puml-convert-btn', { timeout: 10000 });

        // 読み取り専用状態にする
        await page.evaluate(() => {
          const ed = document.getElementById('markdown-editor');
          if (ed) ed.readOnly = true;
        });

        // 1 回目: confirm をキャンセル → 読み取り専用・原文のまま
        page.once('dialog', async d => { await d.dismiss(); });
        await page.click('.lucivo-puml-convert-btn');
        const afterCancel = await page.evaluate(() => {
          const ed = document.getElementById('markdown-editor');
          return {
            readOnly: ed.readOnly,
            stillPlantUml: ed.value.includes('participant "システム" as App') && !ed.value.includes('```mermaid')
          };
        });

        // 2 回目: confirm を OK → 編集モードへ切替＋```mermaid へ変換＋Mermaid SVG 描画
        page.once('dialog', async d => { await d.accept(); });
        await page.click('.lucivo-puml-convert-btn');
        await page.waitForFunction(() => {
          const ed = document.getElementById('markdown-editor');
          return ed && !ed.readOnly && ed.value.includes('```mermaid') && ed.value.includes('sequenceDiagram');
        }, { timeout: 10000 });
        await page.waitForSelector('svg[aria-roledescription="sequence"]', { timeout: 10000 });
        const afterAccept = await page.evaluate(() => ({
          readOnly: document.getElementById('markdown-editor').readOnly,
          hasMermaidSeqSvg: Boolean(document.querySelector('svg[aria-roledescription="sequence"]'))
        }));

        // 3 回目: 未対応文法ありのシーケンス図 → 警告表示・変換ボタンなし
        await setDocument(page, UNSUPPORTED_SEQ_MD);
        await page.waitForSelector('.lucivo-plantuml-seq-unsupported', { timeout: 10000 });
        const unsupportedState = await page.evaluate(() => ({
          hasWarning: Boolean(document.querySelector('.lucivo-plantuml-seq-unsupported .lucivo-puml-unsupported-summary')),
          hasConvertBtn: Boolean(document.querySelector('.lucivo-puml-convert-btn')),
          warnItemCount: document.querySelectorAll('.lucivo-puml-unsupported-list li').length
        }));

        const ok = afterCancel.readOnly
          && afterCancel.stillPlantUml
          && !afterAccept.readOnly
          && afterAccept.hasMermaidSeqSvg
          && unsupportedState.hasWarning
          && !unsupportedState.hasConvertBtn
          && unsupportedState.warnItemCount >= 2
          && page.consoleErrors.length === 0;

        record(
          'TC-PLANTUML-012',
          'PlantUML シーケンス図の未対応警告と読み取り専用確認付き Mermaid 変換（Web 版）',
          ok,
          JSON.stringify({ afterCancel, afterAccept, unsupportedState, errors: page.consoleErrors })
        );
      } finally {
        await page.close();
      }
    }

    // TC-PLANTUML-013: PlantUML パッケージ図描画・多段ネスト・実色エクスポート（Web 版）
    const PACKAGE_DEMO_MD = `# PlantUML Package Diagram Demo

\`\`\`plantuml id=pkg-arch
@startuml
title モジュール構成図
package "Presentation" as UI {
  class ViewController
  component [PreviewPane] as Preview
}
package "Domain" as Domain {
  namespace "Core" as Core {
    interface LayoutEngine
    class PackageLayout
  }
  package "EmptyPkg" as EmptyPkg
}
UI ..> Domain : <<import>>
ViewController --> LayoutEngine
PackageLayout ..|> LayoutEngine
note right of Domain : 依存ゼロ描画
@enduml
\`\`\`
`;

    {
      const page = await openApp(browser, { url: webServer.url });
      try {
        await setDocument(page, PACKAGE_DEMO_MD);
        await page.waitForSelector('svg[aria-roledescription="plantuml-package"]', { timeout: 10000 });

        const pkgState = await page.evaluate(() => {
          const svg = document.querySelector('svg[aria-roledescription="plantuml-package"]');
          if (!svg) return { hasSvg: false };
          const clusters = svg.querySelectorAll('g.puml-pkg-cluster[data-lucivo-cluster-id]').length;
          const nodes = svg.querySelectorAll('g.puml-pkg-node[data-lucivo-node-id]').length;
          const edges = svg.querySelectorAll('g.puml-pkg-edge[data-lucivo-edge-key]').length;
          const tabs = svg.querySelectorAll('.puml-pkg-tab').length;
          const notes = svg.querySelectorAll('.puml-note').length;
          const exported = window.LucivoPlantUml ? window.LucivoPlantUml.serializeExportSvg(svg) : '';
          return {
            hasSvg: true,
            clusters,
            nodes,
            edges,
            tabs,
            notes,
            exportClean: exported.includes('<svg') && !exported.includes('var(--puml-') && !exported.includes('lucivo-edge-hits')
          };
        });

        const ok = pkgState.hasSvg
          && pkgState.clusters === 4
          && pkgState.nodes === 4
          && pkgState.edges === 3
          && pkgState.tabs >= 3
          && pkgState.notes === 1
          && pkgState.exportClean
          && page.consoleErrors.length === 0;

        record(
          'TC-PLANTUML-013',
          'PlantUML パッケージ図の描画・多段ネスト・実色エクスポート（Web 版）',
          ok,
          JSON.stringify({ ...pkgState, errors: page.consoleErrors })
        );
      } finally {
        await page.close();
      }
    }

    // TC-PLANTUML-014: PlantUML パッケージ図の手動レイアウト調整・インライン保存/復元・Expand 同期・リセット
    {
      const page = await openApp(browser, { url: webServer.url });
      try {
        await setDocument(page, PACKAGE_DEMO_MD);
        await page.waitForSelector('svg[aria-roledescription="plantuml-package"]', { timeout: 10000 });

        // 初期状態では操作バー非表示
        const barInitiallyHidden = await page.evaluate(() => {
          const bar = document.querySelector('.lucivo-plantuml-card .lucivo-mermaid-layout-bar');
          return Boolean(bar && bar.classList.contains('hidden'));
        });

        // 1. 要素ノード（ViewController）をドラッグ移動
        const beforeNode = await page.evaluate(() => {
          const el = document.querySelector('g.puml-pkg-node[data-lucivo-node-id="ViewController"]');
          const rect = el.getBoundingClientRect();
          return {
            transform: el.getAttribute('transform'),
            cx: rect.left + rect.width / 2,
            cy: rect.top + rect.height / 2
          };
        });

        await page.mouse.move(beforeNode.cx, beforeNode.cy);
        await page.mouse.down();
        await page.mouse.move(beforeNode.cx + 60, beforeNode.cy + 30, { steps: 6 });
        await page.mouse.up();

        const afterNode = await page.evaluate(() => {
          const el = document.querySelector('g.puml-pkg-node[data-lucivo-node-id="ViewController"]');
          const bar = document.querySelector('.lucivo-plantuml-card .lucivo-mermaid-layout-bar');
          return {
            transform: el ? el.getAttribute('transform') : '',
            barVisible: Boolean(bar && !bar.classList.contains('hidden'))
          };
        });

        // 1b. ノート（note_1）もドラッグ移動でき、アンカー破線が追従すること
        const beforeNote = await page.evaluate(() => {
          const el = document.querySelector('g.puml-note[data-lucivo-note-id="note_1"]');
          const link = document.querySelector('line.puml-note-link[data-note-link="note_1"]');
          const rect = el.getBoundingClientRect();
          return {
            transform: el.getAttribute('transform'),
            linkX2: link ? link.getAttribute('x2') : '',
            cx: rect.left + rect.width / 2,
            cy: rect.top + rect.height / 2
          };
        });

        await page.mouse.move(beforeNote.cx, beforeNote.cy);
        await page.mouse.down();
        await page.mouse.move(beforeNote.cx + 45, beforeNote.cy - 25, { steps: 6 });
        await page.mouse.up();

        const afterNote = await page.evaluate(() => {
          const el = document.querySelector('g.puml-note[data-lucivo-note-id="note_1"]');
          const link = document.querySelector('line.puml-note-link[data-note-link="note_1"]');
          return {
            transform: el ? el.getAttribute('transform') : '',
            linkX2: link ? link.getAttribute('x2') : ''
          };
        });

        // 2. 「Markdown に反映」を押して `' lucivo-layout:` が書き戻されることを確認
        await page.evaluate(() => {
          const ed = document.getElementById('markdown-editor');
          if (ed) ed.readOnly = false;
        });
        await page.click('.lucivo-plantuml-card .mermaid-layout-apply-btn');
        await page.waitForFunction(() => {
          const ed = document.getElementById('markdown-editor');
          return ed && ed.value.includes("' lucivo-layout:");
        }, { timeout: 10000 });

        const savedMd = await page.evaluate(() => document.getElementById('markdown-editor').value);
        const hasInlineComment = savedMd.includes("' lucivo-layout:") && savedMd.includes('"plantuml-package"') && savedMd.includes('"note_1"');

        // 3. セッション編集をクリアして再描画してもインラインコメントから位置が復元されること
        await page.evaluate(() => {
          window.LucivoPlantUml?.clearSessionEdits?.();
        });
        await setDocument(page, savedMd);
        await page.waitForSelector('svg[aria-roledescription="plantuml-package"]', { timeout: 10000 });
        const restored = await page.evaluate(() => {
          const el = document.querySelector('g.puml-pkg-node[data-lucivo-node-id="ViewController"]');
          const noteEl = document.querySelector('g.puml-note[data-lucivo-note-id="note_1"]');
          return {
            nodeTransform: el ? el.getAttribute('transform') : '',
            noteTransform: noteEl ? noteEl.getAttribute('transform') : ''
          };
        });

        // 4. リセットボタンで初期配置に戻ること
        await page.click('.lucivo-plantuml-card .mermaid-layout-reset-btn');
        const afterReset = await page.evaluate(() => {
          const el = document.querySelector('g.puml-pkg-node[data-lucivo-node-id="ViewController"]');
          const noteEl = document.querySelector('g.puml-note[data-lucivo-note-id="note_1"]');
          const bar = document.querySelector('.lucivo-plantuml-card .lucivo-mermaid-layout-bar');
          return {
            transform: el ? el.getAttribute('transform') : '',
            noteTransform: noteEl ? noteEl.getAttribute('transform') : '',
            barHidden: Boolean(bar && bar.classList.contains('hidden'))
          };
        });

        const ok = barInitiallyHidden
          && afterNode.transform !== beforeNode.transform
          && afterNode.barVisible
          && afterNote.transform !== beforeNote.transform
          && afterNote.linkX2 !== beforeNote.linkX2
          && hasInlineComment
          && restored.nodeTransform === afterNode.transform
          && restored.noteTransform === afterNote.transform
          && afterReset.transform === beforeNode.transform
          && afterReset.noteTransform === beforeNote.transform
          && afterReset.barHidden
          && page.consoleErrors.length === 0;

        record(
          'TC-PLANTUML-014',
          'PlantUML パッケージ図の手動レイアウト調整・インライン保存/復元・Expand 同期・リセット（Web 版）',
          ok,
          JSON.stringify({
            barInitiallyHidden,
            beforeTransform: beforeNode.transform,
            afterTransform: afterNode.transform,
            beforeNote,
            afterNote,
            barVisible: afterNode.barVisible,
            hasInlineComment,
            restored,
            afterReset,
            errors: page.consoleErrors
          })
        );
      } finally {
        await page.close();
      }
    }
  } finally {
    await webServer.close();
  }
}

module.exports = { testPlantUml };
