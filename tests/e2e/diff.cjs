// 意味的 Markdown 差分表示（DIFF）の E2E テスト
// （FR-DIFF-001〜008, ARC-DIFF-001〜006, TC-DIFF-010〜016）
const crypto = require('crypto');
const {
  record,
  openApp,
  setDocument,
  startWebServer
} = require('./helpers.cjs');

async function openDiffViaApi(page, leftText, rightText, leftLabel = 'before.md', rightLabel = 'after.md') {
  await page.evaluate(
    async ({ l, r, ll, rl }) => {
      await window.openMarkdownDiff({
        sourceKind: 'local',
        title: `${ll} ↔ ${rl}`,
        left: { text: l, label: ll, subLabel: 'UTF-8', baseUrl: null },
        right: { text: r, label: rl, subLabel: 'UTF-8', baseUrl: null }
      });
    },
    { l: leftText, r: rightText, ll: leftLabel, rl: rightLabel }
  );
  await page.waitForSelector('#diff-overlay:not(.hidden) .diff-shell', { timeout: 10000 });
}

function formatErrSuffix(page) {
  return page.consoleErrors && page.consoleErrors.length > 0
    ? `, consoleErrors=${page.consoleErrors.length}(${page.consoleErrors[0]})`
    : '';
}

async function testDiff(browser) {
  // TC-DIFF-010: js/diff.js 遅延ロード・比較モーダル廃止・メインヘッダー維持・見出しバッジ非重なり・Esc 復帰
  {
    const page = await openApp(browser);
    try {
      const diffLoadedInitially = await page.evaluate(() =>
        Array.from(document.querySelectorAll('script[src]')).some(s => /diff\.js/.test(s.getAttribute('src') || ''))
      );
      const modalAndMenuRemoved = await page.evaluate(() => (
        !document.getElementById('menu-compare-files')
        && !document.getElementById('mobile-menu-compare-files')
        && !document.getElementById('diff-compare-modal')
      ));
      await openDiffViaApi(
        page,
        '# Long Heading Title For Badge Overlap Regression Check\n\nOld text.\n',
        '# Long Heading Title For Badge Overlap Regression Check\n\nNew text.\n'
      );
      const layoutCheck = await page.evaluate(() => {
        const header = document.getElementById('main-header');
        const logo = document.getElementById('header-brand-logo');
        const overlay = document.getElementById('diff-overlay');
        const headingEl = overlay?.querySelector('.diff-pane-cell.has-heading-chip .diff-md-content');
        const chipEl = overlay?.querySelector('.diff-heading-status-chip');
        const hRect = header ? header.getBoundingClientRect() : null;
        const lRect = logo ? logo.getBoundingClientRect() : null;
        const oRect = overlay ? overlay.getBoundingClientRect() : null;
        const hdRect = headingEl ? headingEl.getBoundingClientRect() : null;
        const chRect = chipEl ? chipEl.getBoundingClientRect() : null;
        const headerVisible = Boolean(hRect && hRect.height >= 40 && lRect && lRect.width > 0);
        const overlayBelowHeader = Boolean(hRect && oRect && oRect.top >= hRect.bottom - 1);
        const chipNotOverlapping = Boolean(hdRect && chRect && hdRect.right <= chRect.left + 1);
        return {
          diffLoadedAfter: Boolean(window.LucivoDiff && window.LucivoDiff.isOpen()),
          headerVisible,
          overlayBelowHeader,
          chipNotOverlapping
        };
      });
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => {
        const el = document.getElementById('diff-overlay');
        return el && el.classList.contains('hidden');
      });
      const noErr = page.consoleErrors.length === 0;
      record(
        'TC-DIFF-010',
        !diffLoadedInitially && modalAndMenuRemoved && layoutCheck.diffLoadedAfter
          && layoutCheck.headerVisible && layoutCheck.overlayBelowHeader && layoutCheck.chipNotOverlapping && noErr,
        `初期未読込=${!diffLoadedInitially}, モーダル廃止=${modalAndMenuRemoved}, ${JSON.stringify(layoutCheck)}${formatErrSuffix(page)}`
      );
    } finally {
      await page.close();
    }
  }

  // TC-DIFF-011: 構文非破壊インライン差分・数式差分・タスクチェック差分と Light/Dark・言語連動
  {
    const page = await openApp(browser);
    try {
      const leftMd = '# Spec\n\nUse `alpha()` and $x + 1$ for old behavior.\n\n- [ ] Task item\n';
      const rightMd = '# Spec\n\nUse `beta()` and $x + 2$ for new behavior.\n\n- [x] Task item\n';
      await openDiffViaApi(page, leftMd, rightMd);
      const check = await page.evaluate(() => {
        const overlay = document.getElementById('diff-overlay');
        const text = overlay ? overlay.textContent || '' : '';
        const html = overlay ? overlay.innerHTML || '' : '';
        const hasLeakedTag = /data-diff-start|<span data-diff/.test(text) || /&lt;span data-diff/.test(html);
        const delMarks = overlay ? overlay.querySelectorAll('mark.diff-inline-del').length : 0;
        const insMarks = overlay ? overlay.querySelectorAll('mark.diff-inline-ins').length : 0;
        const mathDel = overlay ? overlay.querySelectorAll('.lucivo-math.diff-math-del').length : 0;
        const mathIns = overlay ? overlay.querySelectorAll('.lucivo-math.diff-math-ins').length : 0;
        const taskDel = overlay ? overlay.querySelectorAll('li.diff-task-changed-del').length : 0;
        const taskIns = overlay ? overlay.querySelectorAll('li.diff-task-changed-ins').length : 0;
        const katexErr = overlay ? overlay.querySelectorAll('.katex-error').length : 0;
        const hasCode = overlay ? overlay.querySelectorAll('code').length >= 2 : false;
        return { hasLeakedTag, delMarks, insMarks, mathDel, mathIns, taskDel, taskIns, katexErr, hasCode };
      });
      // view-controls.ts の setAppearance -> window.LucivoDiff.refreshTheme() 経路を実操作で検証する
      await page.evaluate(() => document.getElementById('btn-theme-toggle')?.click());
      await page.waitForFunction(
        () => document.getElementById('diff-overlay')?.getAttribute('data-appearance') === 'dark',
        null,
        { timeout: 5000 }
      );
      const appearance = await page.evaluate(() => document.getElementById('diff-overlay')?.getAttribute('data-appearance'));
      // 言語切替時に onLangChange -> refreshDiffLang() が連動することを検証する
      await page.evaluate(() => document.querySelector('#lang-menu [data-lang-option="en"]')?.click());
      await page.waitForFunction(
        () => (document.getElementById('diff-btn-toc')?.textContent || '').trim() === 'Outline',
        null,
        { timeout: 5000 }
      );
      const enTocLabel = await page.evaluate(() => (document.getElementById('diff-btn-toc')?.textContent || '').trim());
      await page.evaluate(() => document.querySelector('#lang-menu [data-lang-option="ja"]')?.click());
      const noErr = page.consoleErrors.length === 0;
      record(
        'TC-DIFF-011',
        !check.hasLeakedTag && check.delMarks > 0 && check.insMarks > 0
          && check.mathDel > 0 && check.mathIns > 0 && check.taskDel > 0 && check.taskIns > 0
          && check.katexErr === 0 && check.hasCode && appearance === 'dark' && enTocLabel === 'Outline' && noErr,
        `${JSON.stringify(check)}, theme=${appearance}, enToc=${enTocLabel}${formatErrSuffix(page)}`
      );
    } finally {
      await page.close();
    }
  }

  // TC-DIFF-012: 体裁変更のみバナー表示と厳密比較切替
  {
    const page = await openApp(browser);
    try {
      const leftMd = '# Format\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n- item1\n- item2\n';
      const rightMd = '# Format\n\n| A   | B   |\n| --- | --- |\n| 1   | 2   |\n\n* item1\n* item2\n';
      await openDiffViaApi(page, leftMd, rightMd);
      const hasBanner = await page.locator('.diff-format-only-banner').isVisible();
      await page.click('.diff-format-only-banner button');
      await page.waitForTimeout(150);
      const bannerAfterStrict = await page.locator('.diff-format-only-banner').count();
      const changesAfterStrict = await page.locator('#diff-overlay [data-diff-change="1"]').count();
      const noErr = page.consoleErrors.length === 0;
      record(
        'TC-DIFF-012',
        hasBanner && bannerAfterStrict === 0 && changesAfterStrict > 0 && noErr,
        `バナー=${hasBanner}, 厳密後バナー=${bannerAfterStrict}, 厳密後差分=${changesAfterStrict}${formatErrSuffix(page)}`
      );
    } finally {
      await page.close();
    }
  }

  // TC-DIFF-013: 章変更目次・フィルタ・前後ジャンプ・同期スクロール切替・モバイルトップバー非溢れ
  {
    const page = await openApp(browser);
    try {
      const leftMd = '# Ch1\n\nSame.\n\n# Ch2\n\nOld text.\n\n# Ch3\n\nKeep.\n';
      const rightMd = '# Ch1\n\nSame.\n\n# Ch2\n\nNew text.\n\n# Ch3\n\nKeep.\n\n# Ch4\n\nAdded section.\n';
      await openDiffViaApi(page, leftMd, rightMd);
      const tocBefore = await page.locator('.diff-toc-item').count();
      await page.click('#diff-toggle-changed-only');
      await page.waitForTimeout(100);
      const tocFiltered = await page.locator('.diff-toc-item').count();
      await page.click('#diff-btn-next');
      const counterText = (await page.locator('#diff-jump-counter').textContent()) || '';
      await page.click('#diff-toggle-sync-scroll');
      await page.waitForTimeout(100);
      const indepCount = await page.locator('.diff-split-independent').count();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(150);
      const mobileTopbarOverflow = await page.evaluate(() => {
        const bar = document.querySelector('#diff-overlay .diff-topbar');
        return bar ? bar.scrollWidth > bar.clientWidth + 2 : true;
      });
      const noErr = page.consoleErrors.length === 0;
      record(
        'TC-DIFF-013',
        tocBefore === 4 && tocFiltered === 2 && /^1\/\d+$/.test(counterText.trim())
          && indepCount === 1 && !mobileTopbarOverflow && noErr,
        `toc前=${tocBefore}, フィルタ後=${tocFiltered}, counter=${counterText.trim()}, indep=${indepCount}, mobileOverflow=${mobileTopbarOverflow}${formatErrSuffix(page)}`
      );
    } finally {
      await page.close();
    }
  }

  // TC-DIFF-014: フロントマター・表セル比較＆行高さ同期・並列コード行内差分・図表・数式・セクション非圧縮
  {
    const page = await openApp(browser);
    try {
      const leftMd = [
        '---',
        'title: Doc v1',
        '---',
        '',
        '# Rich',
        '',
        '| Key | Val |',
        '| --- | --- |',
        '| k1 | 100 |',
        '| k2 | 200 |',
        '',
        '```js',
        'const a = 1;',
        'const b = 2;',
        '```',
        '',
        '```mermaid',
        'flowchart LR',
        '  A --> B',
        '```',
        '',
        '$$',
        'E = mc^2',
        '$$'
      ].join('\n');
      const rightMd = [
        '---',
        'title: Doc v2',
        '---',
        '',
        '# Rich',
        '',
        '| Key | Val |',
        '| --- | --- |',
        '| k1 | 100 |',
        '| k2 | 999 with a much longer explanation to test row height alignment |',
        '',
        '```js',
        'const a = 1;',
        'const b = 3;',
        '```',
        '',
        '```mermaid',
        'flowchart LR',
        '  A --> C',
        '```',
        '',
        '$$',
        'E = mc^2 + p',
        '$$'
      ].join('\n');
      await openDiffViaApi(page, leftMd, rightMd);
      await page.waitForFunction(
        () => document.querySelectorAll('#diff-overlay .diff-diagram-slot svg').length >= 2,
        null,
        { timeout: 15000 }
      );
      const stats = await page.evaluate(() => {
        const root = document.getElementById('diff-overlay');
        const sections = Array.from(root.querySelectorAll('.diff-section'));
        const clippedSections = sections.filter(s => s.scrollHeight > s.clientHeight + 2).length;
        const lTrs = root.querySelectorAll('.diff-pair-row.is-table-diff .is-left .diff-table tr');
        const rTrs = root.querySelectorAll('.diff-pair-row.is-table-diff .is-right .diff-table tr');
        let maxRowDiff = 0;
        for (let i = 0; i < Math.min(lTrs.length, rTrs.length); i++) {
          maxRowDiff = Math.max(maxRowDiff, Math.abs(lTrs[i].getBoundingClientRect().height - rTrs[i].getBoundingClientRect().height));
        }
        return {
          fmCards: root.querySelectorAll('.diff-fm-card').length,
          changedCells: root.querySelectorAll('.diff-table td.diff-cell-del, .diff-table td.diff-cell-ins').length,
          codeDiffLines: root.querySelectorAll('.diff-code-line.is-delete, .diff-code-line.is-insert').length,
          codeInlineMarks: root.querySelectorAll('.diff-code-text mark.diff-inline-del, .diff-code-text mark.diff-inline-ins').length,
          svgs: root.querySelectorAll('.diff-diagram-slot svg').length,
          details: root.querySelectorAll('details.diff-source-details').length,
          katex: root.querySelectorAll('.katex').length,
          clippedSections,
          maxRowDiff: Math.round(maxRowDiff)
        };
      });
      const noErr = page.consoleErrors.length === 0;
      record(
        'TC-DIFF-014',
        stats.fmCards >= 2 && stats.changedCells >= 2 && stats.codeDiffLines >= 2 && stats.codeInlineMarks >= 2
          && stats.svgs >= 2 && stats.details >= 2 && stats.katex >= 2
          && stats.clippedSections === 0 && stats.maxRowDiff <= 2 && noErr,
        `${JSON.stringify(stats)}${formatErrSuffix(page)}`
      );
    } finally {
      await page.close();
    }
  }

  // TC-DIFF-015: 2 ファイル同時 D&D 起動と左右入替
  {
    const page = await openApp(browser);
    try {
      await page.evaluate(async () => {
        const dt = new DataTransfer();
        dt.items.add(new File(['# Left\n\nOne'], 'left-drop.md', { type: 'text/markdown' }));
        dt.items.add(new File(['# Right\n\nTwo'], 'right-drop.md', { type: 'text/markdown' }));
        const ev = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true });
        window.dispatchEvent(ev);
      });
      await page.waitForSelector('#diff-overlay:not(.hidden) .diff-pane-header', { timeout: 10000 });
      const beforeLabels = await page.locator('.diff-pane-header .diff-pane-label').allTextContents();
      await page.click('#diff-btn-swap');
      await page.waitForTimeout(150);
      const afterLabels = await page.locator('.diff-pane-header .diff-pane-label').allTextContents();
      const noErr = page.consoleErrors.length === 0;
      record(
        'TC-DIFF-015',
        beforeLabels[0] === 'left-drop.md' && beforeLabels[1] === 'right-drop.md' &&
        afterLabels[0] === 'right-drop.md' && afterLabels[1] === 'left-drop.md' && noErr,
        `前=${beforeLabels.join('|')}, 後=${afterLabels.join('|')}${formatErrSuffix(page)}`
      );
    } finally {
      await page.close();
    }
  }

  // TC-DIFF-016: GitHub Commit Diff URL（#diff-<sha256>）読込とファイル切替
  {
    const server = await startWebServer();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ja-JP' });
    const page = await context.newPage();
    page.consoleErrors = [];
    page.on('console', m => { if (m.type() === 'error') page.consoleErrors.push(m.text().slice(0, 200)); });
    page.on('pageerror', e => page.consoleErrors.push('pageerror: ' + e.message));
    try {
      const targetHash = crypto.createHash('sha256').update('docs/guide.md').digest('hex');
      const commitSha = '418a2a2a5466af93faf2a89d8c4a906467364a0e';
      const parentSha = '1111111111111111111111111111111111111111';
      await page.route('https://api.github.com/**', async route => {
        await route.fulfill({
          status: 200,
          headers: { 'Access-Control-Allow-Origin': '*' },
          contentType: 'application/json',
          body: JSON.stringify({
            sha: commitSha,
            parents: [{ sha: parentSha }],
            commit: { message: 'Update docs' },
            files: [
              { filename: 'README.md', status: 'modified', additions: 1, deletions: 1 },
              { filename: 'docs/guide.md', status: 'modified', additions: 2, deletions: 1 }
            ]
          })
        });
      });
      await page.route('https://raw.githubusercontent.com/**', async route => {
        const url = route.request().url();
        const isBefore = url.includes(parentSha);
        const body = url.includes('docs/guide.md')
          ? (isBefore ? '# Guide\n\nOld guide line.' : '# Guide\n\nNew guide line.\n\nExtra.')
          : (isBefore ? '# Readme\n\nOld.' : '# Readme\n\nNew.');
        await route.fulfill({
          status: 200,
          headers: { 'Access-Control-Allow-Origin': '*' },
          contentType: 'text/plain; charset=utf-8',
          body
        });
      });

      const ghUrl = `https://github.com/example/repo/commit/${commitSha}#diff-${targetHash}`;
      const appUrl = `${server.url}?url=${encodeURIComponent(ghUrl)}`;
      await page.goto(appUrl);
      await page.waitForSelector('#diff-overlay:not(.hidden) #diff-file-selector', { timeout: 15000 });
      const initialSelected = await page.locator('#diff-file-selector').inputValue();
      await page.selectOption('#diff-file-selector', 'README.md');
      await page.waitForFunction(
        () => (document.querySelector('.diff-pane-header.is-right .diff-pane-label')?.textContent || '') === 'README.md',
        null,
        { timeout: 10000 }
      );
      const switchedSelected = await page.locator('#diff-file-selector').inputValue();
      const noErr = page.consoleErrors.length === 0;
      record(
        'TC-DIFF-016',
        initialSelected === 'docs/guide.md' && switchedSelected === 'README.md' && noErr,
        `初期選択=${initialSelected}, 切替後=${switchedSelected}${formatErrSuffix(page)}`
      );
    } finally {
      await context.close().catch(() => {});
      await server.close();
    }
  }
}

module.exports = { testDiff };
