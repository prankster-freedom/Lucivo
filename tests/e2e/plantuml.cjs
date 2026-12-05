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
          const fallbackNotice = fallback ? fallback.querySelector('.lucivo-plantuml-fallback-notice')?.textContent?.trim() : '';
          const fallbackCode = fallback ? fallback.querySelector('code.language-plantuml')?.textContent : '';
          return {
            hasSvg: Boolean(svg),
            actors,
            usecases,
            containers,
            notes,
            hasWarnBadge: Boolean(warnBadge),
            hasFallback: Boolean(fallback),
            fallbackNotice,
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
          && fastState.fallbackNotice.includes('ユースケース図のみ')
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
  } finally {
    await webServer.close();
  }
}

module.exports = { testPlantUml };
