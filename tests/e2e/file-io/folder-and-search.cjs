const path = require('path');
const fs = require('fs');
const {
  ROOT_DIR,
  APP_DIR,
  APP_URL,
  SAMPLE,
  OUT_DIR,
  SHOT_DIR,
  VISUAL_STYLES,
  MODES,
  SHOWCASE_SCENES,
  sceneCount,
  record,
  openApp,
  waitRendered,
  formattedForLoad,
  loadSample,
  selectVisualStyle,
  setMode,
  openStagePage,
  setDocument,
  scrollToSlab,
  seekLight,
  ENCODING_FIXTURE,
  FORMAT_FIXTURE,
  MD_MODES,
  startWebServer,
  mockWebSamples,
  openWebPageWithSample
} = require('../helpers.cjs');


const FOLDER_FIXTURE = path.join(ROOT_DIR, 'tests', 'fixtures', 'folder');

async function folderState(page) {
  return page.evaluate(() => {
    const root = document.getElementById(state.isVisualMode ? 'visual-stage-container' : 'standard-doc-container');
    const img = alt => root.querySelector(`img[alt="${alt}"]`);
    const loaded = alt => { const i = img(alt); return Boolean(i && i.complete && i.naturalWidth > 0); };
    return {
      paneShown: !document.getElementById('folder-pane').classList.contains('hidden'),
      railShown: !document.getElementById('btn-folder-show').classList.contains('hidden'),
      name: document.getElementById('folder-pane-name').textContent,
      items: Array.from(document.querySelectorAll('#folder-list > *')).map(e => (e.classList.contains('folder-list-dir') ? 'DIR ' : '') + e.textContent),
      current: Array.from(document.querySelectorAll('.folder-list-item.is-current')).map(e => e.dataset.path),
      title: document.title,
      saveName: document.getElementById('save-file-name').textContent,
      loaded: ['up', 'html', 'space', 'logo', '図'].filter(loaded),
      htmlWidth: img('html') ? Math.round(img('html').getBoundingClientRect().width) : null,
      missing: Array.from(root.querySelectorAll('.img-missing')).map(m => ({ path: m.querySelector('.img-missing-path').textContent, hint: (m.querySelector('.img-missing-hint') || {}).textContent || '' }))
    };
  });
}

// 開く・保存のメニュー（TC-FILEIO-019）とフォルダを開く機能（TC-FILEIO-040〜043）
// Playwright は、日本語の名前のフォルダ・ファイルを入力欄に渡せない（止まる、または中身を読めない）ため、
// 入力欄の方式は英字の名前の tests/fixtures/folder で、日本語の名前は File System Access API を模したハンドルで確かめる
async function testFolder(browser) {
  const page = await openStagePage(browser, { mode: 'fast' });

  // TC-FILEIO-019: 「開く」と「保存」のメニュー。片方を開くと、もう片方は閉じる
  await page.click('#btn-file-menu');
  const openMenu = await page.evaluate(() => ({
    label: document.querySelector('#btn-file-menu span').textContent,
    items: Array.from(document.querySelectorAll('#file-menu [role="menuitem"]:not(.hidden)')).map(e => e.textContent.trim())
  }));
  await page.click('#btn-save-menu');
  const saveMenu = await page.evaluate(() => ({
    label: document.querySelector('#btn-save-menu span').textContent,
    // 見えている項目だけを数える
    items: Array.from(document.querySelectorAll('#save-menu [role="menuitem"]')).filter(e => e.getClientRects().length > 0).map(e => e.textContent.trim()),
    fileMenuClosed: document.getElementById('file-menu').classList.contains('hidden'),
    expanded: document.getElementById('btn-save-menu').getAttribute('aria-expanded')
  }));
  await page.keyboard.press('Escape');
  const saveClosed = await page.evaluate(() => document.getElementById('save-menu').classList.contains('hidden'));
  record('TC-FILEIO-019', openMenu.label === '開く' && openMenu.items.slice(0, 2).join() === 'ファイルを開く…,フォルダを開く…'
    && saveMenu.label === '保存' && saveMenu.items.join() === 'Markdown を保存（untitled.md）,印刷 / PDF として保存…'
    && saveMenu.fileMenuClosed && saveMenu.expanded === 'true' && saveClosed, JSON.stringify({ openMenu, saveMenu, saveClosed }));

  // TC-FILEIO-040: 入力欄の方式でフォルダを開き、一覧から開いた文書の相対パスの画像を表示する
  await page.evaluate(() => { preferFolderInput = true; });
  await page.click('#btn-file-menu');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#menu-open-folder')]);
  await chooser.setFiles(FOLDER_FIXTURE);
  await page.waitForFunction(() => openedFolder);
  const listed = await folderState(page);
  const toast = await page.evaluate(() => document.getElementById('toast-message').textContent);
  await page.click('.folder-list-item[data-path="docs/spec.md"]');
  await page.waitForFunction(() => document.title.startsWith('spec.md'));
  await page.waitForTimeout(500);
  const fast = await folderState(page);
  await page.click('#btn-visual-mode');
  await waitRendered(page);
  await page.waitForTimeout(500);
  const visual = await folderState(page);
  const imagesOk = s => s.loaded.join() === 'up,html,space' && s.missing.length === 2
    && s.missing[0].path === 'docs/missing.svg' && /見つかりません/.test(s.missing[0].hint)
    && s.missing[1].path === '../../outside.svg' && /フォルダの外/.test(s.missing[1].hint);
  record('TC-FILEIO-040', listed.paneShown && !listed.railShown && listed.name === 'folder'
    && listed.items.join('|') === 'memo.txt|README.md|DIR docs/|spec.md|DIR docs/sub/|2_overview.md|10_detail.md'
    && /「folder」を開きました。Markdown 5 件/.test(toast)
    && fast.title === 'spec.md - Lucivo' && fast.saveName === 'spec.md' && fast.current.join() === 'docs/spec.md'
    && imagesOk(fast) && fast.htmlWidth === 40 && imagesOk(visual),
  JSON.stringify({ listed, toast, fast, visual }));

  // TC-FILEIO-045: 文書の中の Markdown へのリンク。Lucivo の中で開き、#以降の見出しへ送る。フォルダにないファイルは知らせる
  await page.click('#btn-mode-fast');
  await waitRendered(page);
  const appUrl = page.url();
  await page.click('#standard-doc-container a:text-is("nothing")');
  await page.waitForTimeout(200);
  const notFound = await page.evaluate(() => ({ toast: document.getElementById('toast-message').textContent, title: document.title }));
  await page.click('#standard-doc-container a:text-is("overview")');
  await page.waitForFunction(() => document.title.startsWith('2_overview.md'));
  await page.waitForTimeout(900);
  const linked = await page.evaluate(() => {
    const scroller = document.getElementById('preview-scroll');
    const h = Array.from(scroller.querySelectorAll('h2')).find(x => x.textContent === 'Details');
    return {
      current: Array.from(document.querySelectorAll('.folder-list-item.is-current')).map(e => e.dataset.path),
      headingTop: h ? Math.round(h.getBoundingClientRect().top - scroller.getBoundingClientRect().top) : null,
      scrollTop: Math.round(scroller.scrollTop)
    };
  });
  record('TC-FILEIO-045', /「docs\/none\.md」はフォルダの中に見つかりません/.test(notFound.toast) && notFound.title === 'spec.md - Lucivo'
    && linked.current.join() === 'docs/sub/2_overview.md' && linked.scrollTop > 0 && linked.headingTop >= 0 && linked.headingTop < 120
    && page.url() === appUrl, JSON.stringify({ notFound, linked, url: page.url() === appUrl }));
  // 以降の確かめのため、spec.md に戻す
  await page.click('.folder-list-item[data-path="docs/spec.md"]');
  await page.waitForFunction(() => document.title.startsWith('spec.md'));
  await page.waitForTimeout(500);

  // TC-FILEIO-041: 一覧を隠す・戻す（隠したことを覚える）。フォルダを閉じる
  await page.click('#btn-folder-hide');
  const hidden = await folderState(page);
  const remembered = await page.evaluate(() => localStorage.getItem('lucivo.folderPaneCollapsed'));
  await page.click('#btn-folder-show');
  const shown = await folderState(page);
  await page.click('#btn-folder-close');
  await waitRendered(page);
  await page.waitForTimeout(300);
  const closed = await folderState(page);
  // フォルダを閉じた後の Markdown へのリンクは、画面を移さずに案内する
  await page.click('#standard-doc-container a:text-is("overview")');
  await page.waitForTimeout(200);
  const linkWithoutFolder = await page.evaluate(() => ({ toast: document.getElementById('toast-message').textContent, title: document.title }));
  record('TC-FILEIO-041', !hidden.paneShown && hidden.railShown && remembered === '1' && shown.paneShown && !shown.railShown
    && !closed.paneShown && !closed.railShown && closed.loaded.length === 0
    && closed.missing.some(m => m.path === '../images/logo.svg' && /フォルダを開く/.test(m.hint))
    && /フォルダを開く/.test(linkWithoutFolder.toast) && linkWithoutFolder.title === 'spec.md - Lucivo' && page.url() === appUrl,
  JSON.stringify({ hidden, remembered, shown, closed, linkWithoutFolder }));

  // TC-FILEIO-042: File System Access API の方式（模したハンドル）。日本語の名前、node_modules と隠しフォルダの除外、前回のフォルダ
  await page.evaluate(() => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"><rect width="30" height="30" fill="#6CC4C9"/></svg>';
    const file = (name, text, type) => ({ kind: 'file', name, getFile: async () => new File([text], name, { type }) });
    const dir = (name, children) => ({
      kind: 'directory', name,
      async *entries() { for (const c of children) yield [c.name, c]; },
      async getDirectoryHandle(n) { const c = children.find(x => x.name === n && x.kind === 'directory'); if (!c) throw new DOMException('', 'NotFoundError'); return c; },
      async getFileHandle(n) { const c = children.find(x => x.name === n && x.kind === 'file'); if (!c) throw new DOMException('', 'NotFoundError'); return c; },
      async queryPermission() { return 'granted'; },
      async requestPermission() { return 'granted'; }
    });
    window.__fakeRoot = dir('資料', [
      file('はじめに.md', '# はじめに\n\n![図](<画像/図 1.svg>)\n', 'text/markdown'),
      dir('画像', [file('図 1.svg', svg, 'image/svg+xml')]),
      dir('node_modules', [dir('pkg', [file('readme.md', '# x', 'text/markdown')])]),
      dir('.git', [file('HEAD.md', 'x', 'text/markdown')])
    ]);
    window.showDirectoryPicker = async () => window.__fakeRoot;
    preferFolderInput = false;
  });
  await page.click('#btn-file-menu');
  await page.click('#menu-open-folder');
  await page.waitForFunction(() => openedFolder && openedFolder.name === '資料');
  const fsListed = await folderState(page);
  // Visualモードの表紙に h1 が移るため、高速モードで確かめる
  await page.click('#btn-mode-fast');
  await page.click('.folder-list-item[data-path="はじめに.md"]');
  await page.waitForFunction(() => document.title.startsWith('はじめに.md'));
  await page.waitForTimeout(500);
  const fsOpened = await folderState(page);
  const recentItem = await page.evaluate(() => {
    const item = document.getElementById('menu-open-recent-folder');
    return item.classList.contains('hidden') ? null : item.textContent;
  });
  await page.click('#btn-folder-close');
  await page.click('#btn-file-menu');
  await page.click('#menu-open-recent-folder');
  await page.waitForFunction(() => openedFolder && openedFolder.name === '資料');
  const reopened = await folderState(page);
  record('TC-FILEIO-042', fsListed.items.join('|') === 'はじめに.md' && fsListed.name === '資料'
    && fsOpened.loaded.join() === '図' && fsOpened.current.join() === 'はじめに.md'
    && recentItem === '前回のフォルダ「資料」を開く' && reopened.paneShown,
  JSON.stringify({ fsListed, fsOpened, recentItem, reopened }));

  // TC-FILEIO-043: File System Access API が使えないとき（file:// で拒まれたなど）は、入力欄の方式に切り替える
  await page.evaluate(() => { window.showDirectoryPicker = async () => { throw new DOMException('blocked', 'SecurityError'); }; preferFolderInput = false; });
  await page.click('#btn-file-menu');
  const chooserPromise = page.waitForEvent('filechooser', { timeout: 5000 }).then(() => true, () => false);
  await page.click('#menu-open-folder');
  const fellBack = await chooserPromise;
  const prefer = await page.evaluate(() => preferFolderInput);
  const unexpected = page.consoleErrors.filter(e => !/ERR_FILE_NOT_FOUND|Failed to load resource|Not allowed to load local resource/.test(e));
  record('TC-FILEIO-043', fellBack && prefer && unexpected.length === 0, JSON.stringify({ fellBack, prefer, errors: unexpected }));

  // TC-FILEIO-047: フォルダ内文書の横断全文検索と該当箇所への移動・強調（FR-FILEIO-012, #331）
  await page.evaluate(() => {
    const file = (name, text, type) => ({ kind: 'file', name, getFile: async () => new File([text], name, { type }) });
    const dir = (name, children) => ({
      kind: 'directory', name,
      async *entries() { for (const c of children) yield [c.name, c]; },
      async getDirectoryHandle(n) { const c = children.find(x => x.name === n && x.kind === 'directory'); if (!c) throw new DOMException('', 'NotFoundError'); return c; },
      async getFileHandle(n) { const c = children.find(x => x.name === n && x.kind === 'file'); if (!c) throw new DOMException('', 'NotFoundError'); return c; },
      async queryPermission() { return 'granted'; },
      async requestPermission() { return 'granted'; }
    });
    // 該当箇所へのスクロールを確かめるため、前置きの段落でプレビューの高さを十分に超えさせる。
    // 18 段落では Chromium でもスクロールの余地が 300px 程度しかなく、書体や描画エンジンの差で文書が表示枠に収まると scrollTop が 0 のままになる
    const filler = Array.from({ length: 60 },(_, i) => `段落 ${i + 1}: 背景説明テキストです。`).join('\n\n');
    window.__searchRoot = dir('検索資料', [
      file('01-overview.md', `# 概要仕様\n\n## 1. 目的\n\n本システムは REQ-ALPHA-101 を満たします。\n`, 'text/markdown'),
      dir('specs', [
        file('02-detail.md', `# 詳細設計\n\n## 1. 前提\n\n${filler}\n\n## 2. 検索対象の章\n\nここで REQ-ALPHA-101 の詳細な振る舞いを定義します。\nさらに REQ-ALPHA-101 を検証します。\n`, 'text/markdown')
      ])
    ]);
    window.showDirectoryPicker = async () => window.__searchRoot;
    preferFolderInput = false;
  });
  await page.click('#btn-file-menu');
  await page.click('#menu-open-folder');
  await page.waitForFunction(() => openedFolder && openedFolder.name === '検索資料');

  await page.fill('#folder-search-input', 'REQ-ALPHA-101');
  await page.waitForFunction(() => {
    const items = document.querySelectorAll('#folder-search-results .folder-search-item');
    return items.length === 3;
  });

  const searchListState = await page.evaluate(() => ({
    status: document.getElementById('folder-search-status').textContent,
    listHidden: document.getElementById('folder-list').classList.contains('hidden'),
    resultsVisible: !document.getElementById('folder-search-results').classList.contains('hidden'),
    clearVisible: !document.getElementById('btn-folder-search-clear').classList.contains('hidden'),
    groups: Array.from(document.querySelectorAll('#folder-search-results .folder-search-file-group')).map(g => ({
      path: g.querySelector('.folder-search-file-path').textContent,
      count: g.querySelector('.folder-search-file-count').textContent
    })),
    items: Array.from(document.querySelectorAll('#folder-search-results .folder-search-item')).map(it => ({
      path: it.dataset.path,
      line: Number(it.dataset.line),
      heading: it.querySelector('.folder-search-item-heading').textContent,
      mark: it.querySelector('mark.folder-search-mark')?.textContent || ''
    }))
  }));

  // 2 つ目のファイル（specs/02-detail.md）の結果をクリックして文書が開き、該当箇所がハイライト・スクロールされることを確認
  await page.click('#folder-search-results .folder-search-item[data-path="specs/02-detail.md"]');
  await page.waitForFunction(() => document.title === '02-detail.md - Lucivo');
  await waitRendered(page);
  await page.waitForFunction(() => document.getElementById('preview-scroll').scrollTop > 0, null, { timeout: 5000 }).catch(() => {});

  const fastJumpState = await page.evaluate(() => {
    const std = document.getElementById('standard-doc-container');
    const marks = Array.from(std.querySelectorAll('mark.lucivo-search-hit'));
    const editor = document.getElementById('markdown-editor');
    const selectedText = editor.value.slice(editor.selectionStart, editor.selectionEnd);
    return {
      title: document.title,
      markCount: marks.length,
      markText: marks[0]?.textContent || '',
      selectedText,
      scrollTop: Math.round(document.getElementById('preview-scroll').scrollTop),
      scrollHeight: document.getElementById('preview-scroll').scrollHeight,
      clientHeight: document.getElementById('preview-scroll').clientHeight
    };
  });

  // Visualモードでも検索結果クリックで該当スラブへ移動・ハイライトされることを確認
  await page.click('#btn-visual-mode');
  await waitRendered(page);
  await page.waitForTimeout(300);
  await page.click('#folder-search-results .folder-search-item[data-path="specs/02-detail.md"]');
  await page.waitForTimeout(300);

  const visualJumpState = await page.evaluate(() => {
    const vis = document.getElementById('visual-stage-container');
    const marks = Array.from(vis.querySelectorAll('mark.lucivo-search-hit'));
    const activeSlab = marks[0]?.closest('.exhibition-slab');
    return {
      markCount: marks.length,
      slabStageNo: activeSlab?.getAttribute('data-stage-no') || ''
    };
  });

  // クリアボタンで通常一覧に戻り、プレビューのハイライトも消えることを確認
  await page.click('#btn-folder-search-clear');
  const clearedState = await page.evaluate(() => ({
    inputVal: document.getElementById('folder-search-input').value,
    listVisible: !document.getElementById('folder-list').classList.contains('hidden'),
    resultsHidden: document.getElementById('folder-search-results').classList.contains('hidden'),
    remainingMarks: document.querySelectorAll('mark.lucivo-search-hit').length
  }));

  record('TC-FILEIO-047',
    searchListState.status === '2 ファイル・3 件一致'
    && searchListState.listHidden && searchListState.resultsVisible && searchListState.clearVisible
    && searchListState.groups.length === 2
    && searchListState.items[1].path === 'specs/02-detail.md'
    && searchListState.items[1].heading === '2. 検索対象の章'
    && searchListState.items[1].mark === 'REQ-ALPHA-101'
    && fastJumpState.title === '02-detail.md - Lucivo'
    && fastJumpState.markCount === 2
    && fastJumpState.markText === 'REQ-ALPHA-101'
    && fastJumpState.selectedText === 'REQ-ALPHA-101'
    && fastJumpState.scrollTop > 0
    && visualJumpState.markCount === 2
    && visualJumpState.slabStageNo === '02'
    && clearedState.inputVal === ''
    && clearedState.listVisible && clearedState.resultsHidden && clearedState.remainingMarks === 0,
    JSON.stringify({ searchListState, fastJumpState, visualJumpState, clearedState })
  );
  await page.context().close();
}

// 同梱サンプルの画像と、サンプルの間のリンク（TC-FILEIO-046）
async function testSampleLinks(browser) {
  const page = await openStagePage(browser, { mode: 'fast' });
  await page.click('[data-empty-sample="notation_sample_extra1.md"]');
  await page.waitForFunction(() => document.title.startsWith('notation_sample_extra1.md'));
  await waitRendered(page);
  await page.waitForTimeout(500);
  const images = await page.evaluate(() => Array.from(document.querySelectorAll('#standard-doc-container img')).map(i => ({
    src: i.getAttribute('src'), loaded: i.complete && i.naturalWidth > 0, width: Math.round(i.getBoundingClientRect().width)
  })));
  // 同じ文書の中の見出しへのリンク
  await page.click('#standard-doc-container a:text-is("この文書の「2. リンクと参照リンク」")');
  const headingTop = text => page.evaluate(t => {
    const scroller = document.getElementById('preview-scroll');
    const h = Array.from(scroller.querySelectorAll('h2')).find(x => x.textContent.trim() === t);
    return h ? Math.round(h.getBoundingClientRect().top - scroller.getBoundingClientRect().top) : null;
  }, text);
  // 文書の末尾から先頭近くまで滑らかにスクロールするため、届くまで待つ
  const waitHeading = t => page.waitForFunction(text => {
    const scroller = document.getElementById('preview-scroll');
    const h = Array.from(scroller.querySelectorAll('h2')).find(x => x.textContent.trim() === text);
    const top = h ? h.getBoundingClientRect().top - scroller.getBoundingClientRect().top : -1;
    return top >= 0 && top < 120;
  }, t, { timeout: 5000 }).catch(() => null);
  await waitHeading('2. リンクと参照リンク（Reference Links）');
  const selfTop = await headingTop('2. リンクと参照リンク（Reference Links）');
  // 別のサンプルの見出しへのリンク
  await page.click('#standard-doc-container a:text-is("記法サンプルの「6. 表」")');
  await page.waitForFunction(() => document.title.startsWith('notation_sample.md'));
  await waitRendered(page);
  await waitHeading('6. 表');
  const otherTop = await headingTop('6. 表');
  const url = page.url();
  record('TC-FILEIO-046', images.length === 2 && images.every(i => i.loaded && i.src === 'samples/images/lucivo-flow.svg') && images[1].width === 320
    && selfTop !== null && selfTop >= 0 && selfTop < 120 && otherTop !== null && otherTop >= 0 && otherTop < 120
    && url.split('?')[0].endsWith('/dist/index.html') && page.consoleErrors.length === 0,
  JSON.stringify({ images, selfTop, otherTop, url: url.slice(-30), errors: page.consoleErrors }));
  await page.context().close();
}

module.exports = {
  testFolder,
  testSampleLinks
};
