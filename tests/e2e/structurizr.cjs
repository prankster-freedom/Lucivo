// Structurizr（C4 モデル）描画・ビュー切替・ドリルダウン・ステージ発表・全ビュー印刷・
// スタンドアロン版フォールバックの E2E テスト（FR-STRUCTURIZR-001〜004, ARC-STRUCTURIZR-001〜007）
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

const MULTI_VIEW_MD = `# C4 Architecture Demo

## 概要

\`\`\`structurizr view=Containers
workspace "E-Commerce" "EC プラットフォーム構成" {
  !include ignored.dsl

  model {
    u = person "顧客" "商品を購入する利用者" {
      -> web "ブラウザで利用" "HTTPS"
    }
    shop = softwareSystem "EC プラットフォーム" "注文と在庫を管理" {
      group "フロント" {
        web = container "Web アプリ" "SPA" "TypeScript"
      }
      api = container "API サーバー" "業務 API" "Go" {
        ctrl = component "注文コントローラ" "注文受付" "HTTP"
        svc = component "在庫サービス" "引当処理" "Domain"
        ctrl -> svc "在庫確認"
      }
      db = container "DB" "注文データ" "PostgreSQL" {
        tags "Database"
      }
      web -> ctrl "API 呼出" "JSON"
      svc -> db "読み書き" "SQL"
    }
    mail = softwareSystem "外部メール基盤" "メール配信"
    api -> mail "注文確認メール送信" "SMTP"
  }

  views {
    systemContext shop "Context" {
      include *
      autoLayout tb
    }
    container shop "Containers" {
      include *
      title "EC コンテナ構成"
      autoLayout lr
    }
    component api "Components" {
      include *
      autoLayout tb
    }
    theme https://static.structurizr.com/themes/default/theme.json
    styles {
      element "Database" {
        shape Cylinder
        background #2563EB
        color #FFFFFF
      }
    }
  }
}
\`\`\`
`;

const SINGLE_VIEW_MD = `# Single View C4

\`\`\`structurizr-dsl
workspace "Simple" {
  model {
    u = person "User"
    s = softwareSystem "App"
    u -> s "Uses"
  }
}
\`\`\`
`;

const SYNTAX_ERROR_MD = `# Broken C4

\`\`\`structurizr
workspace "Broken" {
  model {
    u = person "User"
\`\`\`
`;

async function waitStructurizrReady(page) {
  await page.waitForFunction(() => {
    const status = document.getElementById('telemetry-status');
    const done = status && !/Rendering/.test(status.textContent || '');
    const hasOutput = Boolean(document.querySelector('svg.lucivo-c4-svg, .c4-error-panel'));
    return done && hasOutput;
  }, null, { timeout: 30000 });
  await page.waitForTimeout(200);
}

async function testStructurizr(browser) {
  const srv = await startWebServer();
  try {
    // Web 版（/ja/）: TC-STRUCTURIZR-010〜014
    const page = await openApp(browser, { url: srv.url, viewport: { width: 1440, height: 960 }, mode: 'fast' });
    try {
      // TC-STRUCTURIZR-010: 初期ビュー指定（view=Containers）、タブ切替、ドリルダウン＆パンくず、暗黙的関係、警告バッジ
      await setDocument(page, MULTI_VIEW_MD);
      await waitStructurizrReady(page);

      const initialState = await page.evaluate(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        const tabs = Array.from(document.querySelectorAll('#standard-doc-container .c4-view-tab')).map(el => ({
          text: el.textContent.trim(),
          active: el.classList.contains('is-active')
        }));
        const warnBadge = document.querySelector('#standard-doc-container .c4-warning-badge');
        const drillBadge = svg && svg.querySelector('.c4-drilldown-badge[data-drilldown-view="Components"]');
        return {
          viewKey: svg ? svg.getAttribute('data-c4-view-key') : null,
          tabCount: tabs.length,
          activeTab: tabs.find(t => t.active)?.text || null,
          hasWarnBadge: Boolean(warnBadge),
          warnText: warnBadge ? warnBadge.textContent.trim() : '',
          hasDrillBadge: Boolean(drillBadge),
          hasCustomStyleColor: svg ? svg.outerHTML.includes('#2563EB') : false
        };
      });

      // 警告バッジクリックで詳細展開
      await page.click('#standard-doc-container .c4-warning-badge');
      const warnItems = await page.locator('#standard-doc-container .c4-warning-item').count();

      // ドリルダウン（Containers -> Components）とパンくず戻り
      await page.click('#standard-doc-container .c4-drilldown-badge[data-drilldown-view="Components"]');
      await page.waitForFunction(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        return svg && svg.getAttribute('data-c4-view-key') === 'Components';
      });
      const hasBreadcrumb = await page.locator('#standard-doc-container .c4-breadcrumb-btn').isVisible();
      await page.click('#standard-doc-container .c4-breadcrumb-btn');
      await page.waitForFunction(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        return svg && svg.getAttribute('data-c4-view-key') === 'Containers';
      });

      // タブ切替で Context へ移り、暗黙的関係（c4-edge-implied）が描画されていることを確認
      await page.click('#standard-doc-container .c4-view-tab >> nth=0');
      await page.waitForFunction(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        return svg && svg.getAttribute('data-c4-view-key') === 'Context';
      });
      const impliedCount = await page.locator('#standard-doc-container svg.lucivo-c4-svg g.c4-edge-implied').count();

      const ok43 = initialState.viewKey === 'Containers'
        && initialState.tabCount === 3
        && initialState.activeTab === 'EC コンテナ構成'
        && initialState.hasWarnBadge
        && warnItems >= 2
        && initialState.hasDrillBadge
        && initialState.hasCustomStyleColor
        && hasBreadcrumb
        && impliedCount >= 1
        && page.consoleErrors.length === 0;
      record('TC-STRUCTURIZR-010', ok43, JSON.stringify({ initialState, warnItems, hasBreadcrumb, impliedCount, errors: page.consoleErrors }));

      // TC-STRUCTURIZR-011: Expand モーダル内ビュー切替・SVG インライン実色エクスポート・単一ビュー時タブ非表示・致命的構文エラー
      const exportSvgStr = await page.evaluate(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        return window.LucivoStructurizr.serializeExportSvg(svg);
      });
      const exportResolved = exportSvgStr.includes('xmlns="http://www.w3.org/2000/svg"')
        && !/style="[^"]*var\(--c4-/.test(exportSvgStr);

      await page.click('#standard-doc-container [data-action="zoom"]');
      await page.waitForFunction(() => !document.getElementById('zoom-modal').classList.contains('hidden'));
      await page.waitForSelector('#zoom-c4-bar .c4-view-tab');
      await page.click('#zoom-c4-bar .c4-view-tab >> nth=1');
      await page.waitForFunction(() => {
        const svg = document.querySelector('#zoom-canvas svg.lucivo-c4-svg');
        return svg && svg.getAttribute('data-c4-view-key') === 'Containers';
      });
      const modalSwitched = await page.evaluate(() =>
        document.querySelector('#zoom-canvas svg.lucivo-c4-svg')?.getAttribute('data-c4-view-key') === 'Containers'
      );
      await page.click('#zoom-close-btn');

      // 単一ビュー時は切替タブを非表示
      await setDocument(page, SINGLE_VIEW_MD);
      await waitStructurizrReady(page);
      const singleViewState = await page.evaluate(() => ({
        hasSvg: Boolean(document.querySelector('#standard-doc-container svg.lucivo-c4-svg')),
        barHidden: document.querySelector('#standard-doc-container .lucivo-structurizr-bar')?.classList.contains('hidden') ?? false,
        tabCount: document.querySelectorAll('#standard-doc-container .c4-view-tab').length
      }));

      // 致命的構文エラー時は行番号付きエラーパネルを表示
      await setDocument(page, SYNTAX_ERROR_MD);
      await waitStructurizrReady(page);
      const errorText = await page.locator('#standard-doc-container .c4-error-panel').textContent();
      const hasErrorPanel = Boolean(errorText && /行目|line/i.test(errorText));

      const ok44 = exportResolved && modalSwitched && singleViewState.hasSvg && singleViewState.barHidden && singleViewState.tabCount === 0 && hasErrorPanel;
      record('TC-STRUCTURIZR-011', ok44, JSON.stringify({ exportResolved, modalSwitched, singleViewState, hasErrorPanel }));

      // TC-STRUCTURIZR-012: 全ビュー印刷コンテナ（ensureAllViewsRendered）と @media print 切替
      await setDocument(page, MULTI_VIEW_MD);
      await waitStructurizrReady(page);
      await page.evaluate(() => window.LucivoStructurizr.ensureAllViewsRendered());
      const printItems = await page.evaluate(() =>
        Array.from(document.querySelectorAll('#standard-doc-container .lucivo-structurizr-print-item')).map(el => ({
          key: el.getAttribute('data-print-view-key'),
          hasSvg: Boolean(el.querySelector('svg.lucivo-c4-svg'))
        }))
      );
      await page.emulateMedia({ media: 'print' });
      const printVisibility = await page.evaluate(() => {
        const vp = document.querySelector('#standard-doc-container .lucivo-structurizr-card > .diagram-viewport');
        const bar = document.querySelector('#standard-doc-container .lucivo-structurizr-card > .lucivo-structurizr-bar');
        const printAll = document.querySelector('#standard-doc-container .lucivo-structurizr-card > .lucivo-structurizr-print-all');
        return {
          vpHidden: vp ? getComputedStyle(vp).display === 'none' : false,
          barHidden: bar ? getComputedStyle(bar).display === 'none' : false,
          printAllShown: printAll ? getComputedStyle(printAll).display === 'block' : false
        };
      });
      await page.emulateMedia({ media: 'screen' });
      const ok45 = printItems.length === 3
        && printItems.every(i => i.hasSvg)
        && printVisibility.vpHidden
        && printVisibility.barHidden
        && printVisibility.printAllShown;
      record('TC-STRUCTURIZR-012', ok45, JSON.stringify({ printItems, printVisibility }));

      // TC-STRUCTURIZR-013: Visual モード + ステージ発表でのビュー切替（ボタン & [ / ] & Shift+ArrowRight）
      await setMode(page, { style: 'shapes', appearance: 'dark' });
      await waitStructurizrReady(page);
      await page.click('#btn-stage-show');
      await page.waitForFunction(() => document.documentElement.classList.contains('is-stage-show'));
      // 表紙から 1 章（Structurizr 図のあるシーン）へ送る
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(250);
      const stageBefore = await page.evaluate(() => ({
        sceneIdx: window.LucivoStage.showState().index,
        controlsVisible: !document.querySelector('#stage-hud .stage-c4-controls')?.classList.contains('hidden'),
        label: document.querySelector('#stage-hud .stage-c4-label')?.textContent?.trim() || '',
        viewKey: document.querySelector('.exhibition-slab.is-scene svg.lucivo-c4-svg')?.getAttribute('data-c4-view-key') || ''
      }));

      // ] キーで次のビューへ切替（スライド自体は進まないこと）
      await page.keyboard.press(']');
      await page.waitForTimeout(200);
      const stageAfterBracket = await page.evaluate(() => ({
        sceneIdx: window.LucivoStage.showState().index,
        label: document.querySelector('#stage-hud .stage-c4-label')?.textContent?.trim() || '',
        viewKey: document.querySelector('.exhibition-slab.is-scene svg.lucivo-c4-svg')?.getAttribute('data-c4-view-key') || ''
      }));

      // Shift+ArrowLeft で前のビューへ戻る（スライド自体は戻らないこと）
      await page.keyboard.press('Shift+ArrowLeft');
      await page.waitForTimeout(200);
      const stageAfterShiftLeft = await page.evaluate(() => ({
        sceneIdx: window.LucivoStage.showState().index,
        viewKey: document.querySelector('.exhibition-slab.is-scene svg.lucivo-c4-svg')?.getAttribute('data-c4-view-key') || ''
      }));

      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.documentElement.classList.contains('is-stage-show'));

      const ok46 = stageBefore.controlsVisible
        && stageBefore.viewKey === 'Containers'
        && stageAfterBracket.sceneIdx === stageBefore.sceneIdx
        && stageAfterBracket.viewKey === 'Components'
        && stageAfterShiftLeft.sceneIdx === stageBefore.sceneIdx
        && stageAfterShiftLeft.viewKey === 'Containers'
        && srv.notFound.length === 0
        && page.consoleErrors.length === 0;
      record('TC-STRUCTURIZR-013', ok46, JSON.stringify({ stageBefore, stageAfterBracket, stageAfterShiftLeft, notFound: srv.notFound, errors: page.consoleErrors }));

      // TC-STRUCTURIZR-015: Phase 2a（!identifiers hierarchical・!const/!constant/!var・theme default＋styles 上書き）
      const PHASE2A_MD = `# Phase 2a Structurizr

\`\`\`structurizr view=Containers
!const APP_NAME "Order Hub"
!constant DB_COLOR #dc2626

workspace "\${APP_NAME}" {
  !identifiers hierarchical

  model {
    u = person "顧客" "利用者"
    ss = softwareSystem "\${APP_NAME}" {
      wa = container "Web UI" "SPA" "TypeScript"
      api = container "Order API" "Backend" "Go" {
        ctrl = component "Order Controller" "HTTP Handler"
      }
      db = container "Order DB" "PostgreSQL" "PostgreSQL" {
        tags "Database"
      }
      wa -> api "API 呼出" "HTTPS"
      api.ctrl -> db "SQL"
    }
    u -> ss.wa "アクセス" "HTTPS"
  }

  views {
    container ss "Containers" {
      include u ss.wa ss.api ss.db
      title "\${APP_NAME} Containers"
      autoLayout lr
    }
    component ss.api "ApiComponents" {
      include *
      autoLayout tb
    }
    theme default
    styles {
      element "Database" {
        shape Cylinder
        background \${DB_COLOR}
        color #ffffff
      }
    }
  }
}
\`\`\`
`;
      await setMode(page, { style: 'std', appearance: 'light' });
      await setDocument(page, PHASE2A_MD);
      await waitStructurizrReady(page);

      const p2aState = await page.evaluate(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        const warnBadge = document.querySelector('#standard-doc-container .c4-warning-badge');
        const activeTab = document.querySelector('#standard-doc-container .c4-view-tab.is-active');
        const drillBadge = svg && svg.querySelector('.c4-drilldown-badge[data-drilldown-view="ApiComponents"]');
        return {
          viewKey: svg ? svg.getAttribute('data-c4-view-key') : null,
          hasWarnBadge: Boolean(warnBadge),
          activeTabText: activeTab ? activeTab.textContent.trim() : '',
          hasDefaultThemePersonColor: svg ? svg.outerHTML.toLowerCase().includes('#08427b') : false,
          hasOverrideDbColor: svg ? svg.outerHTML.toLowerCase().includes('#dc2626') : false,
          hasDrillBadge: Boolean(drillBadge)
        };
      });

      await page.click('#standard-doc-container .c4-drilldown-badge[data-drilldown-view="ApiComponents"]');
      await page.waitForFunction(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        return svg && svg.getAttribute('data-c4-view-key') === 'ApiComponents';
      });
      const drilledOk = await page.evaluate(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        return Boolean(svg && svg.textContent && svg.textContent.includes('Order Controller'));
      });

      const ok48 = p2aState.viewKey === 'Containers'
        && !p2aState.hasWarnBadge
        && p2aState.activeTabText === 'Order Hub Containers'
        && p2aState.hasDefaultThemePersonColor
        && p2aState.hasOverrideDbColor
        && p2aState.hasDrillBadge
        && drilledOk
        && page.consoleErrors.length === 0;
      record('TC-STRUCTURIZR-015', ok48, JSON.stringify({ p2aState, drilledOk, errors: page.consoleErrors }));

      // TC-STRUCTURIZR-016: Phase 2b（filtered ビュー・ベースビュー非表示・式フィルタ）
      const PHASE2B_MD = `# Phase 2b Structurizr

\`\`\`structurizr
workspace "Phase 2b Filter Demo" {
  model {
    u = person "顧客" {
      tags "Frontend"
    }
    shop = softwareSystem "Shop" {
      web = container "Web UI" "SPA" "TypeScript" {
        tags "Frontend,Core"
      }
      api = container "Order API" "REST" "Go" {
        tags "Core"
      }
      worker = container "Async Worker" "Batch" "Go" {
        tags "AsyncWorker"
      }
    }
    u -> web "Browse" "HTTPS" "Sync"
    web -> api "Order" "HTTPS" "Sync"
    api -> worker "Notify" "Queue" "Async"
  }

  views {
    container shop "BaseContainers" {
      include *
      autoLayout lr
    }
    filtered "BaseContainers" include "Core,Relationship" "FilteredCore" {
      title "Core Only"
      default
    }
    container shop "SyncOnly" {
      include *
      exclude relationship.tag==Async
      title "Sync Only"
      autoLayout lr
    }
    container shop "ApiCoupling" {
      include ->api->
      title "API Neighbors"
      autoLayout lr
    }
  }
}
\`\`\`
`;
      await setDocument(page, PHASE2B_MD);
      await waitStructurizrReady(page);

      const p2bInitial = await page.evaluate(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        const tabTexts = Array.from(document.querySelectorAll('#standard-doc-container .c4-view-tab'))
          .map(t => t.textContent.trim());
        const warnBadge = document.querySelector('#standard-doc-container .c4-warning-badge');
        const text = svg ? (svg.textContent || '') : '';
        return {
          viewKey: svg ? svg.getAttribute('data-c4-view-key') : null,
          tabTexts,
          hasWarnBadge: Boolean(warnBadge),
          hasWeb: text.includes('Web UI'),
          hasApi: text.includes('Order API'),
          hasWorker: text.includes('Async Worker'),
          hasCustomer: text.includes('顧客')
        };
      });

      // SyncOnly タブへ切替（Async エッジのみ除外され、Async Worker ノード自体は残る）
      await page.click('#standard-doc-container .c4-view-tab[data-c4-view-idx="1"]');
      await page.waitForFunction(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        return svg && svg.getAttribute('data-c4-view-key') === 'SyncOnly';
      });
      const p2bSync = await page.evaluate(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        const text = svg ? (svg.textContent || '') : '';
        return {
          hasWorker: text.includes('Async Worker'),
          hasNotifyEdge: text.includes('Notify'),
          hasOrderEdge: text.includes('Order')
        };
      });

      // ApiCoupling タブへ切替（->api-> により Web UI / Order API / Async Worker のみ表示され、顧客は含まれない）
      await page.click('#standard-doc-container .c4-view-tab[data-c4-view-idx="2"]');
      await page.waitForFunction(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        return svg && svg.getAttribute('data-c4-view-key') === 'ApiCoupling';
      });
      const p2bCoupling = await page.evaluate(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        const text = svg ? (svg.textContent || '') : '';
        return {
          hasWeb: text.includes('Web UI'),
          hasApi: text.includes('Order API'),
          hasWorker: text.includes('Async Worker'),
          hasCustomer: text.includes('顧客')
        };
      });

      const ok49 = !p2bInitial.hasWarnBadge
        && p2bInitial.viewKey === 'FilteredCore'
        && p2bInitial.tabTexts.length === 3
        && p2bInitial.tabTexts[0] === 'Core Only'
        && p2bInitial.tabTexts[1] === 'Sync Only'
        && p2bInitial.tabTexts[2] === 'API Neighbors'
        && p2bInitial.hasWeb && p2bInitial.hasApi && !p2bInitial.hasWorker && !p2bInitial.hasCustomer
        && p2bSync.hasWorker && !p2bSync.hasNotifyEdge && p2bSync.hasOrderEdge
        && p2bCoupling.hasWeb && p2bCoupling.hasApi && p2bCoupling.hasWorker && !p2bCoupling.hasCustomer
        && page.consoleErrors.length === 0;
      record('TC-STRUCTURIZR-016', ok49, JSON.stringify({ p2bInitial, p2bSync, p2bCoupling, errors: page.consoleErrors }));

      // TC-STRUCTURIZR-017: Phase 2c（dynamic ビュー・並列ステップ・番号バッジ・往復ラベル非重複・SVG 実色展開）
      const PHASE2C_MD = `# Phase 2c Dynamic View
 
\`\`\`structurizr
workspace "Dynamic Demo" {
  model {
    customer = person "顧客"
    shop = softwareSystem "EC 基盤" {
      web = container "Web ストア" "SPA" "TypeScript"
      api = container "注文 API" "REST" "Go"
      db = container "在庫 DB" "PostgreSQL" "PostgreSQL" {
        tags "Database"
      }
    }
    pay = softwareSystem "決済 SaaS"

    submitRel = customer -> web "注文ボタンを押す" "HTTPS"
    web -> api "注文作成リクエスト" "JSON / HTTPS"
    api -> db "在庫引当" "SQL"
    api -> pay "カード与信確保" "HTTPS" {
      tags "Payment"
    }
    api -> web "注文完了レスポンス" "JSON / HTTPS"
  }

  views {
    dynamic shop "OrderFlow" {
      title "注文確定フロー（Dynamic）"
      submitRel
      web -> api "注文作成を依頼" {
        {
          api -> db
        }
        {
          api -> pay
        }
      }
      api -> web "注文番号を返却"
      autoLayout lr
    }

    styles {
      element "Database" {
        shape Cylinder
        background #2563eb
        color #ffffff
      }
      relationship "Payment" {
        color #dc2626
        dashed false
      }
    }
  }
}
\`\`\`
`;
      await setDocument(page, PHASE2C_MD);
      await waitStructurizrReady(page);

      const p2cState = await page.evaluate(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        const warnBadge = document.querySelector('#standard-doc-container .c4-warning-badge');
        const stepOrders = svg
          ? Array.from(svg.querySelectorAll('.c4-step-badge')).map(el => el.getAttribute('data-step-order'))
          : [];
        const labelRects = svg
          ? Array.from(svg.querySelectorAll('.c4-edge-label')).map(el => {
              const r = el.getBoundingClientRect();
              return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
            })
          : [];
        let hasLabelOverlap = false;
        for (let i = 0; i < labelRects.length; i += 1) {
          for (let j = i + 1; j < labelRects.length; j += 1) {
            const a = labelRects[i];
            const b = labelRects[j];
            const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (overlapX > 1 && overlapY > 1) {
              hasLabelOverlap = true;
            }
          }
        }
        const exported = svg ? window.LucivoStructurizr.serializeExportSvg(svg) : '';
        return {
          viewKey: svg ? svg.getAttribute('data-c4-view-key') : null,
          hasWarnBadge: Boolean(warnBadge),
          stepOrders,
          labelCount: labelRects.length,
          hasLabelOverlap,
          hasInheritedDesc: svg ? (svg.textContent || '').includes('在庫引当') : false,
          hasPaymentColor: svg ? svg.outerHTML.toLowerCase().includes('#dc2626') : false,
          exportClean: exported.includes('c4-step-badge') && !/var\(--c4-/.test(exported)
        };
      });

      const ok50 = p2cState.viewKey === 'OrderFlow'
        && !p2cState.hasWarnBadge
        && JSON.stringify(p2cState.stepOrders) === JSON.stringify(['1', '2', '3', '3', '4'])
        && p2cState.labelCount === 5
        && !p2cState.hasLabelOverlap
        && p2cState.hasInheritedDesc
        && p2cState.hasPaymentColor
        && p2cState.exportClean
        && page.consoleErrors.length === 0;
      record('TC-STRUCTURIZR-017', ok50, JSON.stringify({ p2cState, errors: page.consoleErrors }));

      // TC-STRUCTURIZR-018: Phase 2d（deployment ビュー・多段入れ子 deploymentNode・instances バッジ・関係複製・ドリルダウン）
      const PHASE2D_MD = `# Phase 2d Deployment View

\`\`\`structurizr
workspace "Deployment E2E" {
  model {
    shop = softwareSystem "EC 基盤" {
      web = container "Web ストア" "SPA" "TypeScript"
      api = container "注文 API" "REST" "Go" {
        ctrl = component "注文コントローラ" "HTTP Handler"
      }
      db = container "注文 DB" "PostgreSQL" "PostgreSQL" {
        tags "Database"
      }
      web -> api "API 呼出" "HTTPS"
      api -> db "SQL 実行" "TCP"
    }

    prod = deploymentEnvironment "Production" {
      deploymentNode "AWS Cloud" "本番クラウド" "ap-northeast-1" {
        alb = infrastructureNode "ALB" "L7 ロードバランサ" "AWS ALB"

        deploymentNode "App Cluster" "" "ECS Fargate" "" 3 {
          webInst = containerInstance web
          apiInst = containerInstance api
        }

        deploymentNode "RDS" "" "Multi-AZ" {
          dbInst = containerInstance db
        }

        alb -> webInst "HTTPS 転送" "HTTPS"
      }
    }
  }

  views {
    deployment shop prod "ProdDeploy" {
      include *
      title "本番環境配置図"
      autoLayout lr
    }

    component api "ApiComponents" {
      include *
      autoLayout tb
    }

    styles {
      element "Database" {
        shape Cylinder
        background #2563eb
        color #ffffff
      }
    }
  }
}
\`\`\`
`;
      await setDocument(page, PHASE2D_MD);
      await waitStructurizrReady(page);

      const p2dInitial = await page.evaluate(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        const warnBadge = document.querySelector('#standard-doc-container .c4-warning-badge');
        const depBoundaryCount = svg ? svg.querySelectorAll('g.c4-boundary-deployment').length : 0;
        const instBadge = svg ? svg.querySelector('.c4-instances-badge[data-instances="3"]') : null;
        const edgeCount = svg ? svg.querySelectorAll('g.c4-edge').length : 0;
        const drillBadge = svg ? svg.querySelector('.c4-drilldown-badge[data-drilldown-view="ApiComponents"]') : null;
        const exported = svg ? window.LucivoStructurizr.serializeExportSvg(svg) : '';
        return {
          viewKey: svg ? svg.getAttribute('data-c4-view-key') : null,
          hasWarnBadge: Boolean(warnBadge),
          depBoundaryCount,
          hasInstBadge: Boolean(instBadge && (instBadge.textContent || '').includes('×3')),
          edgeCount,
          hasDbCylinderColor: svg ? svg.outerHTML.toLowerCase().includes('#2563eb') : false,
          hasDrillBadge: Boolean(drillBadge),
          exportClean: exported.includes('c4-boundary-deployment') && !/var\(--c4-/.test(exported)
        };
      });

      // containerInstance から下位 Component ビューへドリルダウンできること
      await page.click('#standard-doc-container .c4-drilldown-badge[data-drilldown-view="ApiComponents"]');
      await page.waitForFunction(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        return svg && svg.getAttribute('data-c4-view-key') === 'ApiComponents';
      });
      const p2dDrilled = await page.evaluate(() => {
        const svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        return Boolean(svg && (svg.textContent || '').includes('注文コントローラ'));
      });

      const ok51 = p2dInitial.viewKey === 'ProdDeploy'
        && !p2dInitial.hasWarnBadge
        && p2dInitial.depBoundaryCount === 3
        && p2dInitial.hasInstBadge
        && p2dInitial.edgeCount === 3
        && p2dInitial.hasDbCylinderColor
        && p2dInitial.hasDrillBadge
        && p2dInitial.exportClean
        && p2dDrilled
        && page.consoleErrors.length === 0;
      record('TC-STRUCTURIZR-018', ok51, JSON.stringify({ p2dInitial, p2dDrilled, errors: page.consoleErrors }));

      // TC-STRUCTURIZR-019: Phase 2e — フォルダ開時の workspace.json 手動座標再現・layout= 指定・版ずれフォールバック
      const folderDslBlock = [
        'workspace "FolderC4" {',
        '  model {',
        '    user = person "利用者"',
        '    app = softwareSystem "基幹システム"',
        '    legacy = softwareSystem "旧基盤"',
        '    user -> app "操作する" "HTTPS"',
        '    app -> legacy "連携" "Batch"',
        '  }',
        '  views {',
        '    systemContext app "Context" {',
        '      include user app',
        '      autoLayout lr',
        '    }',
        '    systemLandscape "DriftLandscape" {',
        '      include *',
        '      autoLayout tb',
        '    }',
        '  }',
        '}'
      ].join('\n');

      const folderMd = [
        '# Folder Manual Layout Test',
        '',
        '```structurizr view=Context',
        folderDslBlock,
        '```',
        '',
        '```structurizr view=Context layout="layouts/alt-layout.json"',
        folderDslBlock,
        '```'
      ].join('\n');

      const defaultWsJson = JSON.stringify({
        model: {
          people: [
            {
              id: '1',
              name: '利用者',
              relationships: [{ id: '10', sourceId: '1', destinationId: '2', description: '操作する', technology: 'HTTPS' }]
            }
          ],
          softwareSystems: [
            { id: '2', name: '基幹システム' },
            { id: '3', name: '旧基盤' }
          ]
        },
        views: {
          systemContextViews: [
            {
              key: 'Context',
              // autoLayout lr とは逆方向に user を右側 (x=1400)、app を左側 (x=200) に配置し、下側へ迂回する頂点を付与
              elements: [
                { id: '1', x: 1400, y: 200 },
                { id: '2', x: 200, y: 200 }
              ],
              relationships: [
                { id: '10', vertices: [{ x: 900, y: 800 }] }
              ]
            }
          ],
          systemLandscapeViews: [
            {
              key: 'DriftLandscape',
              // legacy (id: '3') が欠落しているため autoLayout へフォールバックすべきビュー
              elements: [
                { id: '1', x: 200, y: 200 },
                { id: '2', x: 900, y: 200 }
              ]
            }
          ]
        }
      });

      const altWsJson = JSON.stringify({
        views: {
          systemContextViews: [
            {
              key: 'Context',
              // 識別子直接指定 & user を下側 (y=1200)、app を上側 (y=160) に配置
              elements: [
                { id: 'user', x: 300, y: 1200 },
                { id: 'app', x: 300, y: 160 }
              ]
            }
          ]
        }
      });

      await page.evaluate(({ mdText, wsJsonText, altJsonText }) => {
        const makeFile = (name, text, type) => ({
          kind: 'file',
          name,
          getFile: async () => new File([text], name, { type, lastModified: 1700000000000 })
        });
        const makeDir = (name, children) => ({
          kind: 'directory',
          name,
          async *entries() { for (const c of children) yield [c.name, c]; },
          async getDirectoryHandle(n) {
            const c = children.find(x => x.name === n && x.kind === 'directory');
            if (!c) throw new DOMException('', 'NotFoundError');
            return c;
          },
          async getFileHandle(n) {
            const c = children.find(x => x.name === n && x.kind === 'file');
            if (!c) throw new DOMException('', 'NotFoundError');
            return c;
          },
          async queryPermission() { return 'granted'; },
          async requestPermission() { return 'granted'; }
        });
        window.__c4FolderRoot = makeDir('c4-project', [
          makeFile('architecture.md', mdText, 'text/markdown'),
          makeFile('workspace.json', wsJsonText, 'application/json'),
          makeDir('layouts', [
            makeFile('alt-layout.json', altJsonText, 'application/json')
          ])
        ]);
        window.showDirectoryPicker = async () => window.__c4FolderRoot;
      }, { mdText: folderMd, wsJsonText: defaultWsJson, altJsonText: altWsJson });

      await setMode(page, { style: 'std', appearance: 'light' });
      await page.click('#btn-file-menu');
      await page.click('#menu-open-folder');
      await page.waitForFunction(() => Boolean(document.querySelector('.folder-list-item[data-path="architecture.md"]')));
      await page.click('.folder-list-item[data-path="architecture.md"]');
      await page.waitForFunction(() => {
        const s0 = document.querySelector('#diagram-frame-0 [data-stage-index] > svg.lucivo-c4-svg');
        const s1 = document.querySelector('#diagram-frame-1 [data-stage-index] > svg.lucivo-c4-svg');
        return document.title.startsWith('architecture.md') && Boolean(s0 && s1);
      });
      await waitStructurizrReady(page);

      const p2eManualState = await page.evaluate(() => {
        const svg1 = document.querySelector('#diagram-frame-0 [data-stage-index] > svg.lucivo-c4-svg');
        const svg2 = document.querySelector('#diagram-frame-1 [data-stage-index] > svg.lucivo-c4-svg');
        const nodeBoxX = (svg, labelText) => {
          const node = Array.from(svg.querySelectorAll('.c4-node')).find(g => (g.textContent || '').includes(labelText));
          if (!node) return null;
          const shape = node.querySelector('rect, path, circle, ellipse, polygon');
          return shape ? node.getBBox() : null;
        };
        const u1 = svg1 ? nodeBoxX(svg1, '利用者') : null;
        const a1 = svg1 ? nodeBoxX(svg1, '基幹システム') : null;
        const edgePath1 = svg1?.querySelector('.c4-edge path')?.getAttribute('d') || '';
        const u2 = svg2 ? nodeBoxX(svg2, '利用者') : null;
        const a2 = svg2 ? nodeBoxX(svg2, '基幹システム') : null;
        return {
          source1: svg1?.getAttribute('data-c4-layout-source') || null,
          source2: svg2?.getAttribute('data-c4-layout-source') || null,
          userRightOfAppIn1: Boolean(u1 && a1 && u1.x > a1.x + 200),
          edge1HasBendNearY400: /400/.test(edgePath1),
          userBelowAppIn2: Boolean(u2 && a2 && u2.y > a2.y + 200)
        };
      });

      // 第 1 カードで版ずれビュー DriftLandscape タブへ切り替え -> auto フォールバック確認
      const firstCardDriftTab = page.locator('#diagram-frame-0 .c4-view-tab', { hasText: 'System Landscape' });
      await firstCardDriftTab.click();
      await page.waitForFunction(() => {
        const svg = document.querySelector('#diagram-frame-0 svg.lucivo-c4-svg');
        return svg && svg.getAttribute('data-c4-view-key') === 'DriftLandscape';
      });
      const p2eFallbackSource = await page.evaluate(() => {
        const svg = document.querySelector('#diagram-frame-0 svg.lucivo-c4-svg');
        return svg ? svg.getAttribute('data-c4-layout-source') : null;
      });

      // 後続テストに影響しないようフォルダを閉じておく
      const closeFolderBtn = page.locator('#btn-folder-close');
      if (await closeFolderBtn.isVisible()) {
        await closeFolderBtn.click();
      }

      const ok52 = p2eManualState.source1 === 'manual'
        && p2eManualState.source2 === 'manual'
        && p2eManualState.userRightOfAppIn1
        && p2eManualState.edge1HasBendNearY400
        && p2eManualState.userBelowAppIn2
        && p2eFallbackSource === 'auto'
        && page.consoleErrors.length === 0;
      record('TC-STRUCTURIZR-019', ok52, JSON.stringify({ p2eManualState, p2eFallbackSource, errors: page.consoleErrors }));

      // TC-STRUCTURIZR-030: キャンバス要素ドラッグによる座標変更・複合境界追従・Expand同期・workspace.json保存・配置リセット
      const dragSingleViewMd = [
        '# Canvas Drag Test',
        '',
        '```structurizr',
        'workspace "DragTest" {',
        '  model {',
        '    actor = person "運用担当者"',
        '    sys = softwareSystem "監視プラットフォーム" {',
        '      ui = container "管理コンソール" "Web" "TypeScript"',
        '      collector = container "メトリクス収集器" "Agent" "Go"',
        '      actor -> ui "閲覧する" "HTTPS"',
        '      ui -> collector "取得する" "gRPC"',
        '    }',
        '  }',
        '  views {',
        '    container sys "OpsContainers" {',
        '      include *',
        '      autoLayout lr',
        '    }',
        '  }',
        '}',
        '```'
      ].join('\n');

      await setDocument(page, dragSingleViewMd);
      await waitStructurizrReady(page);

      const beforeDrag = await page.evaluate(() => {
        const frame = document.getElementById('diagram-frame-0');
        const bar = frame?.querySelector(':scope > .lucivo-structurizr-bar');
        const svg = frame?.querySelector('[data-stage-index] > svg.lucivo-c4-svg');
        const node = Array.from(svg?.querySelectorAll('.c4-node') || []).find(g => (g.textContent || '').includes('管理コンソール'));
        const boundaryRect = svg?.querySelector('.c4-boundary-scope rect');
        const r = node?.getBoundingClientRect();
        const svgBBox = node ? node.getBBox() : null;
        return {
          barHidden: Boolean(bar?.classList.contains('hidden')),
          layoutSource: svg?.getAttribute('data-c4-layout-source') || null,
          cx: r ? r.left + r.width / 2 : 0,
          cy: r ? r.top + r.height / 2 : 0,
          svgX: svgBBox ? svgBBox.x : 0,
          svgY: svgBBox ? svgBBox.y : 0,
          boundaryBottom: boundaryRect ? (Number(boundaryRect.getAttribute('y')) + Number(boundaryRect.getAttribute('height'))) : 0,
          edgePath: svg?.querySelector('.c4-edge path')?.getAttribute('d') || ''
        };
      });

      // カード上の「管理コンソール」ノードを右へ +160px、下へ +150px ドラッグ
      await page.mouse.move(beforeDrag.cx, beforeDrag.cy);
      await page.mouse.down();
      await page.mouse.move(beforeDrag.cx + 160, beforeDrag.cy + 150, { steps: 6 });
      await page.mouse.up();

      const afterCardDrag = await page.evaluate(() => {
        const frame = document.getElementById('diagram-frame-0');
        const bar = frame?.querySelector(':scope > .lucivo-structurizr-bar');
        const svg = frame?.querySelector('[data-stage-index] > svg.lucivo-c4-svg');
        const node = Array.from(svg?.querySelectorAll('.c4-node') || []).find(g => (g.textContent || '').includes('管理コンソール'));
        const boundaryRect = svg?.querySelector('.c4-boundary-scope rect');
        const svgBBox = node ? node.getBBox() : null;
        return {
          barVisible: Boolean(bar && !bar.classList.contains('hidden')),
          hasResetBtn: Boolean(bar?.querySelector('[data-c4-layout-reset]')),
          hasExportBtn: Boolean(bar?.querySelector('[data-c4-layout-export]')),
          layoutSource: svg?.getAttribute('data-c4-layout-source') || null,
          svgX: svgBBox ? svgBBox.x : 0,
          svgY: svgBBox ? svgBBox.y : 0,
          boundaryBottom: boundaryRect ? (Number(boundaryRect.getAttribute('y')) + Number(boundaryRect.getAttribute('height'))) : 0,
          edgePath: svg?.querySelector('.c4-edge path')?.getAttribute('d') || ''
        };
      });

      // Expand モーダルを開き、モーダル上でも編集座標とアクションバーが同期し、モーダル内ドラッグも背面カードへ反映されることを確認
      await page.click('#diagram-frame-0 [data-action="zoom"]');
      await page.waitForFunction(() => {
        const modal = document.getElementById('zoom-modal');
        return modal && !modal.classList.contains('hidden') && Boolean(document.querySelector('#zoom-canvas svg.lucivo-c4-svg'));
      });
      const modalDragStart = await page.evaluate(() => {
        const modalSvg = document.querySelector('#zoom-canvas svg.lucivo-c4-svg');
        const modalBar = document.getElementById('zoom-c4-bar');
        const actorNode = Array.from(modalSvg?.querySelectorAll('.c4-node') || []).find(g => (g.textContent || '').includes('運用担当者'));
        const r = actorNode?.getBoundingClientRect();
        const cardActor = Array.from(document.querySelectorAll('#diagram-frame-0 [data-stage-index] > svg.lucivo-c4-svg .c4-node'))
          .find(g => (g.textContent || '').includes('運用担当者'));
        return {
          modalBarVisible: Boolean(modalBar && !modalBar.classList.contains('hidden')),
          modalSource: modalSvg?.getAttribute('data-c4-layout-source') || null,
          cx: r ? r.left + r.width / 2 : 0,
          cy: r ? r.top + r.height / 2 : 0,
          cardActorYBefore: cardActor ? cardActor.getBBox().y : 0
        };
      });

      await page.mouse.move(modalDragStart.cx, modalDragStart.cy);
      await page.mouse.down();
      await page.mouse.move(modalDragStart.cx, modalDragStart.cy + 120, { steps: 5 });
      await page.mouse.up();
      await page.click('#zoom-close-btn');

      const afterModalDrag = await page.evaluate(() => {
        const cardActor = Array.from(document.querySelectorAll('#diagram-frame-0 [data-stage-index] > svg.lucivo-c4-svg .c4-node'))
          .find(g => (g.textContent || '').includes('運用担当者'));
        return {
          cardActorYAfter: cardActor ? cardActor.getBBox().y : 0
        };
      });

      // workspace.json 保存ボタンをクリックしてダウンロードされる JSON を検証
      const [wsDownload] = await Promise.all([
        page.waitForEvent('download'),
        page.click('#diagram-frame-0 [data-c4-layout-export]')
      ]);
      const dlFilename = wsDownload.suggestedFilename();
      const dlPath = await wsDownload.path();
      const dlContent = dlPath ? fs.readFileSync(dlPath, 'utf8') : '';
      const dlParsed = dlContent ? JSON.parse(dlContent) : null;
      const dlElements = dlParsed?.views?.containerViews?.[0]?.elements || [];

      // 配置リセットで初期座標（source="auto"）および単一ビュー時のバー非表示へ復帰することを確認
      await page.click('#diagram-frame-0 [data-c4-layout-reset]');
      const afterReset = await page.evaluate(() => {
        const frame = document.getElementById('diagram-frame-0');
        const bar = frame?.querySelector(':scope > .lucivo-structurizr-bar');
        const svg = frame?.querySelector('[data-stage-index] > svg.lucivo-c4-svg');
        const node = Array.from(svg?.querySelectorAll('.c4-node') || []).find(g => (g.textContent || '').includes('管理コンソール'));
        const svgBBox = node ? node.getBBox() : null;
        return {
          barHidden: Boolean(bar?.classList.contains('hidden')),
          layoutSource: svg?.getAttribute('data-c4-layout-source') || null,
          svgX: svgBBox ? svgBBox.x : 0,
          svgY: svgBBox ? svgBBox.y : 0
        };
      });

      // 多ビュー図でノードをドラッグせずにダブルクリックした際、既存のドリルダウンが阻害されないことも確認
      await setDocument(page, MULTI_VIEW_MD);
      await waitStructurizrReady(page);
      await page.dblclick('#diagram-frame-0 [data-stage-index] > svg.lucivo-c4-svg .c4-node[data-drilldown-view="Components"]');
      await page.waitForFunction(() => {
        const svg = document.querySelector('#diagram-frame-0 [data-stage-index] > svg.lucivo-c4-svg');
        return svg && svg.getAttribute('data-c4-view-key') === 'Components';
      });
      const dblClickDrilled = await page.evaluate(() => {
        const svg = document.querySelector('#diagram-frame-0 [data-stage-index] > svg.lucivo-c4-svg');
        return svg?.getAttribute('data-c4-view-key') === 'Components';
      });

      const ok53 = beforeDrag.barHidden
        && beforeDrag.layoutSource === 'auto'
        && afterCardDrag.barVisible
        && afterCardDrag.hasResetBtn
        && afterCardDrag.hasExportBtn
        && afterCardDrag.layoutSource === 'manual'
        && afterCardDrag.svgX > beforeDrag.svgX + 40
        && afterCardDrag.svgY > beforeDrag.svgY + 40
        && afterCardDrag.boundaryBottom > beforeDrag.boundaryBottom + 30
        && afterCardDrag.edgePath !== beforeDrag.edgePath
        && modalDragStart.modalBarVisible
        && modalDragStart.modalSource === 'manual'
        && afterModalDrag.cardActorYAfter > modalDragStart.cardActorYBefore + 30
        && dlFilename === 'workspace.json'
        && dlElements.length === 3
        && afterReset.barHidden
        && afterReset.layoutSource === 'auto'
        && Math.abs(afterReset.svgX - beforeDrag.svgX) <= 2
        && Math.abs(afterReset.svgY - beforeDrag.svgY) <= 2
        && dblClickDrilled
        && page.consoleErrors.length === 0;
      record('TC-STRUCTURIZR-030', ok53, JSON.stringify({
        beforeDrag,
        afterCardDrag,
        modalDragStart,
        afterModalDrag,
        dlFilename,
        dlCount: dlElements.length,
        afterReset,
        dblClickDrilled,
        errors: page.consoleErrors
      }));

      // TC-STRUCTURIZR-031: フォルダ開時のローカル !include（入れ子展開）・!docs・!adrs 表示と外部URL／単一ファイル安全スキップ
      const includeMd = [
        '# Modular Structurizr Include Test',
        '',
        '```structurizr',
        'workspace "IncludeProject" {',
        '  !docs docs',
        '  !adrs adrs',
        '  model {',
        '    !include model/core.dsl',
        '  }',
        '  views {',
        '    systemLandscape "Landscape" {',
        '      include *',
        '      autoLayout lr',
        '    }',
        '  }',
        '}',
        '```',
        '',
        '```structurizr',
        'workspace "SecurityGuard" {',
        '  !include https://example.com/blocked.dsl',
        '  !include ../../etc/passwd',
        '  model {',
        '    a = softwareSystem "SafeNode"',
        '  }',
        '}',
        '```'
      ].join('\n');

      await page.evaluate(({ mdText }) => {
        const makeFile = (name, text, type) => ({
          kind: 'file',
          name,
          getFile: async () => new File([text], name, { type, lastModified: 1700000000000 })
        });
        const makeDir = (name, children) => ({
          kind: 'directory',
          name,
          async *entries() { for (const c of children) yield [c.name, c]; },
          async getDirectoryHandle(n) {
            const c = children.find(x => x.name === n && x.kind === 'directory');
            if (!c) throw new DOMException('', 'NotFoundError');
            return c;
          },
          async getFileHandle(n) {
            const c = children.find(x => x.name === n && x.kind === 'file');
            if (!c) throw new DOMException('', 'NotFoundError');
            return c;
          },
          async queryPermission() { return 'granted'; },
          async requestPermission() { return 'granted'; }
        });
        window.__c4IncludeRoot = makeDir('c4-include-project', [
          makeFile('modular.md', mdText, 'text/markdown'),
          makeDir('model', [
            makeFile('core.dsl', 'u = person "運用者"\n!include ./systems.dsl\nu -> app "監視する" "HTTPS"', 'text/plain'),
            makeFile('systems.dsl', 'app = softwareSystem "監視基盤" "メトリクス収集"', 'text/plain')
          ]),
          makeDir('docs', [
            makeFile('01-overview.md', '# アーキテクチャ概要\n\nローカルドキュメント本文です。', 'text/markdown')
          ]),
          makeDir('adrs', [
            makeFile('0001-local-include.md', '# 1. ローカル分割を採用\n\nADR 本文です。', 'text/markdown')
          ])
        ]);
        window.showDirectoryPicker = async () => window.__c4IncludeRoot;
      }, { mdText: includeMd });

      await setMode(page, { style: 'std', appearance: 'light' });
      await page.click('#btn-file-menu');
      await page.click('#menu-open-folder');
      await page.waitForFunction(() => Boolean(document.querySelector('.folder-list-item[data-path="modular.md"]')));
      await page.click('.folder-list-item[data-path="modular.md"]');
      await page.waitForFunction(() => {
        const s0 = document.querySelector('#diagram-frame-0 [data-stage-index] > svg.lucivo-c4-svg');
        const s1 = document.querySelector('#diagram-frame-1 [data-stage-index] > svg.lucivo-c4-svg');
        return document.title.startsWith('modular.md') && Boolean(s0 && s1);
      });
      await waitStructurizrReady(page);

      // Docs/ADRs バッジをクリックしてパネルを展開
      await page.click('#diagram-frame-0 [data-c4-docs-toggle]');
      await page.waitForSelector('#diagram-frame-0 .c4-docs-panel');

      const includeState = await page.evaluate(() => {
        const f0 = document.querySelector('#diagram-frame-0');
        const f1 = document.querySelector('#diagram-frame-1');
        const svg0Text = f0?.querySelector('svg.lucivo-c4-svg')?.textContent || '';
        const docsItems = Array.from(f0?.querySelectorAll('.c4-docs-item') || []).map(el => ({
          kind: el.getAttribute('data-c4-doc-kind'),
          path: el.getAttribute('data-c4-doc-path'),
          text: el.textContent || ''
        }));
        const f0HasWarn = Boolean(f0?.querySelector('.c4-warning-badge'));
        const f1WarnText = f1?.querySelector('.c4-warning-badge')?.textContent || '';
        const f1SvgText = f1?.querySelector('svg.lucivo-c4-svg')?.textContent || '';
        return {
          hasIncludedPerson: svg0Text.includes('運用者'),
          hasIncludedSystem: svg0Text.includes('監視基盤'),
          f0HasWarn,
          docsCount: docsItems.length,
          hasDocOverview: docsItems.some(d => d.kind === 'docs' && d.text.includes('アーキテクチャ概要')),
          hasAdrRecord: docsItems.some(d => d.kind === 'adrs' && d.text.includes('ローカル分割を採用')),
          f1HasWarn: Boolean(f1WarnText),
          f1RenderedSafe: f1SvgText.includes('SafeNode')
        };
      });

      const ok54 = includeState.hasIncludedPerson
        && includeState.hasIncludedSystem
        && !includeState.f0HasWarn
        && includeState.docsCount === 2
        && includeState.hasDocOverview
        && includeState.hasAdrRecord
        && includeState.f1HasWarn
        && includeState.f1RenderedSafe
        && page.consoleErrors.length === 0;
      record('TC-STRUCTURIZR-031', ok54, JSON.stringify({ includeState, errors: page.consoleErrors }));
      await page.click('#btn-folder-close');

      // TC-STRUCTURIZR-032: !elements / !element / !relationships / !relationship 補助ディレクティブによる一括属性・スタイル反映
      const bulkDirectiveMd = [
        '# Structurizr Bulk Directives E2E',
        '',
        '```structurizr',
        'workspace "BulkE2E" {',
        '  model {',
        '    u = person "利用者"',
        '    sys = softwareSystem "注文システム" {',
        '      web = container "Web UI" "SPA" "TypeScript"',
        '      api = container "Order API" "注文API" "Go"',
        '      worker = container "Order Worker" "非同期処理" "Go"',
        '      u -> web "アクセス" "HTTPS"',
        '      web -> api "注文送信" "JSON"',
        '      api -> worker "ジョブ投入" "AMQP" "Async"',
        '    }',
        '    !elements element.type==Container && element.technology==Go {',
        '      tag "GoService"',
        '      description "Go コンテナ"',
        '    }',
        '    !relationships relationship.tag==Async {',
        '      tag "AsyncFlow"',
        '      technology "Kafka"',
        '    }',
        '  }',
        '  views {',
        '    container sys "Containers" {',
        '      include *',
        '      autoLayout lr',
        '    }',
        '    styles {',
        '      element "GoService" {',
        '        background #0EA5E9',
        '        color #FFFFFF',
        '      }',
        '      relationship "AsyncFlow" {',
        '        dashed true',
        '      }',
        '    }',
        '  }',
        '}',
        '```'
      ].join('\n');

      await setDocument(page, bulkDirectiveMd);
      await page.waitForFunction(() => {
        const svg = document.querySelector('#standard-doc-container #diagram-frame-0 svg.lucivo-c4-svg');
        return svg && svg.getAttribute('data-c4-view-key') === 'Containers' && /Order\s*Worker/.test(svg.textContent || '');
      }, null, { timeout: 30000 });
      await waitStructurizrReady(page);
      const bulkE2eState = await page.evaluate(() => {
        const frame = document.querySelector('#standard-doc-container #diagram-frame-0');
        const svg = frame?.querySelector('svg.lucivo-c4-svg');
        const hasWarn = Boolean(frame?.querySelector('.c4-warning-badge'));
        const goStyledNodes = Array.from(svg?.querySelectorAll('.c4-node rect, .c4-node path') || [])
          .filter(el => (el.getAttribute('fill') || '').toLowerCase() === '#0ea5e9').length;
        const svgText = svg?.textContent || '';
        const hasDashedEdge = Boolean(svg?.querySelector('.c4-edge path[stroke-dasharray]'));
        return {
          hasWarn,
          goStyledNodes,
          hasUpdatedDesc: /Go\s*コンテナ/.test(svgText),
          hasUpdatedTech: svgText.includes('Kafka'),
          hasDashedEdge
        };
      });

      const ok55 = !bulkE2eState.hasWarn
        && bulkE2eState.goStyledNodes >= 2
        && bulkE2eState.hasUpdatedDesc
        && bulkE2eState.hasUpdatedTech
        && bulkE2eState.hasDashedEdge
        && page.consoleErrors.length === 0;
      record('TC-STRUCTURIZR-032', ok55, JSON.stringify({ bulkE2eState, errors: page.consoleErrors }));
    } finally {
      await page.close();
    }

    // TC-STRUCTURIZR-014: スタンドアロン版（dist/index.html, file://）フォールバック表示 & elkjs 非同梱確認
    const standalonePage = await openApp(browser, { viewport: { width: 1280, height: 900 }, mode: 'fast' });
    try {
      await setDocument(standalonePage, MULTI_VIEW_MD);
      const standaloneState = await standalonePage.evaluate(() => {
        const notice = document.querySelector('#standard-doc-container .lucivo-structurizr-standalone-notice');
        const code = document.querySelector('#standard-doc-container pre > code.language-structurizr');
        const c4Svg = document.querySelector('#standard-doc-container svg.lucivo-c4-svg');
        return {
          hasNotice: Boolean(notice),
          noticeText: notice ? notice.textContent.trim() : '',
          hasCodeBlock: Boolean(code),
          hasC4Svg: Boolean(c4Svg),
          hasGlobal: Boolean(window.LucivoStructurizr)
        };
      });
      const bundleAbsentInDist = !fs.existsSync(path.join(APP_DIR, 'js', 'structurizr.js'));
      const ok47 = standaloneState.hasNotice
        && standaloneState.noticeText.includes('Structurizr DSL')
        && standaloneState.hasCodeBlock
        && !standaloneState.hasC4Svg
        && !standaloneState.hasGlobal
        && bundleAbsentInDist
        && standalonePage.consoleErrors.length === 0;
      record('TC-STRUCTURIZR-014', ok47, JSON.stringify({ standaloneState, bundleAbsentInDist, errors: standalonePage.consoleErrors }));
    } finally {
      await standalonePage.close();
    }
  } finally {
    await srv.close();
  }
}

module.exports = { testStructurizr };
