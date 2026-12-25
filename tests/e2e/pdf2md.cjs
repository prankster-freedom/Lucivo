// PDF to Markdown 変換パイプラインの E2E テスト（テスト仕様: doc/4.test_spec/pdf2md.md TC-PDF2MD-020〜022）
'use strict';

const fs = require('fs');
const path = require('path');
const {
  ROOT_DIR,
  record,
  openApp,
  waitRendered,
  startWebServer
} = require('./helpers.cjs');
const { createSamplePdfBuffer } = require('../helpers/sample-pdf.cjs');

function listZipEntryPaths(buf) {
  const bytes = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  const paths = [];
  let offset = 0;
  while (offset + 30 <= bytes.length) {
    const sig = bytes.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;
    const compSize = bytes.readUInt32LE(offset + 18);
    const nameLen = bytes.readUInt16LE(offset + 26);
    const extraLen = bytes.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const nameEnd = nameStart + nameLen;
    paths.push(bytes.subarray(nameStart, nameEnd).toString('utf8'));
    offset = nameEnd + extraLen + compSize;
  }
  return paths;
}

async function testPdf2Md(browser) {
  const samplePdfBuffer = createSamplePdfBuffer();
  const galleyDir = process.env.E2E_DTP_GALLEY_DIR
    ? path.resolve(ROOT_DIR, process.env.E2E_DTP_GALLEY_DIR)
    : null;
  if (galleyDir) {
    fs.mkdirSync(galleyDir, { recursive: true });
  }

  // Web 版（public/）の検証: TC-PDF2MD-020 & TC-PDF2MD-021
  const server = await startWebServer();
  const webPage = await openApp(browser, {
    url: server.url,
    viewport: { width: 1360, height: 900 },
    mode: 'fast'
  });
  try {
    await waitRendered(webPage);

    // TC-PDF2MD-020: Web 版「開く」メニューからの PDF 変換（既定 .jxl）・進行モーダル・仮想フォルダ即時プレビュー
    await webPage.click('#btn-file-menu');
    const openMenuState = await webPage.evaluate(() => {
      const openPdfBtn = document.getElementById('menu-open-pdf');
      const formatInMenu = Boolean(document.querySelector('#file-menu [data-pdf2md-format]'));
      return {
        openPdfVisible: Boolean(openPdfBtn && !openPdfBtn.classList.contains('hidden')),
        formatHiddenFromMenu: !formatInMenu
      };
    });

    if (galleyDir) {
      await webPage.screenshot({ path: path.join(galleyDir, '01-file-menu-web-light.png') });
    }

    await webPage.evaluate(() => document.getElementById('btn-file-menu').click());
    await webPage.setInputFiles('#pdf-input', {
      name: 'demo-spec.pdf',
      mimeType: 'application/pdf',
      buffer: samplePdfBuffer
    });

    await webPage.waitForSelector('#pdf2md-range-modal:not(.hidden)', { timeout: 10000 });
    const modalFormatState = await webPage.evaluate(() => {
      const formatRow = document.getElementById('pdf2md-format-row');
      const activePill = document.querySelector('#pdf2md-format-row [data-pdf2md-format].is-active');
      return {
        formatRowVisible: Boolean(formatRow && !formatRow.classList.contains('hidden')),
        defaultFormat: activePill ? activePill.getAttribute('data-pdf2md-format') : null
      };
    });
    await webPage.click('#pdf2md-range-start-btn');

    await webPage.waitForFunction(() => {
      const editor = document.getElementById('markdown-editor');
      const modal = document.getElementById('pdf2md-modal');
      const toast = document.getElementById('toast-message')?.textContent || '';
      const modalHidden = Boolean(modal && modal.classList.contains('hidden'));
      return modalHidden && ((editor && editor.value.includes('Chapter 1 Overview')) || /失敗|Failed/i.test(toast));
    }, null, { timeout: 45000 });
    await waitRendered(webPage);

    // ベクター図版（.svg）の非同期 blob: URL 解決・デコード完了を待つ
    await webPage.waitForFunction(() => {
      const imgs = Array.from(document.querySelectorAll('#standard-doc-container img'));
      return imgs.length >= 1 && imgs.some(img => img.complete && img.naturalWidth > 0);
    }, null, { timeout: 15000 });

    if (galleyDir) {
      await webPage.screenshot({ path: path.join(galleyDir, '02-converted-preview-light.png') });
      // Save メニュー開いた状態と進行モーダルのデザイン確認用ゲラも撮影
      await webPage.click('#btn-save-menu');
      await webPage.screenshot({ path: path.join(galleyDir, '03-save-menu-zip-light.png') });
      await webPage.click('#btn-save-menu');
      await webPage.evaluate(() => {
        document.getElementById('pdf2md-modal-filename').textContent = 'demo-spec.pdf';
        document.getElementById('pdf2md-progress-fill').style.width = '65%';
        document.getElementById('pdf2md-modal').classList.remove('hidden');
        document.getElementById('pdf2md-modal').classList.add('flex');
      });
      await webPage.screenshot({ path: path.join(galleyDir, '04-progress-modal-light.png') });
      await webPage.evaluate(() => document.getElementById('btn-theme-toggle').click());
      await waitRendered(webPage);
      await webPage.screenshot({ path: path.join(galleyDir, '05-progress-modal-dark.png') });
      await webPage.evaluate(() => {
        document.getElementById('pdf2md-modal').classList.add('hidden');
        document.getElementById('pdf2md-modal').classList.remove('flex');
      });
      await webPage.click('#btn-file-menu');
      await webPage.screenshot({ path: path.join(galleyDir, '06-file-menu-web-dark.png') });
      await webPage.click('#btn-file-menu');
      await webPage.click('#btn-theme-toggle');
      await waitRendered(webPage);
    }

    const tc020State = await webPage.evaluate(() => {
      const editorVal = document.getElementById('markdown-editor').value;
      const folderPane = document.getElementById('folder-pane');
      const folderTitle = document.getElementById('folder-pane-name')?.textContent || '';
      const imgs = Array.from(document.querySelectorAll('#standard-doc-container img'));
      return {
        hasH1: editorVal.includes('# Chapter 1 Overview'),
        hasBody: editorVal.includes('Reliable embedded text paragraph'),
        hasH2: editorVal.includes('## Section 2 Architecture Diagram'),
        hasJxlRef: editorVal.includes('.jxl"'),
        hasSvgRef: editorVal.includes('.svg"'),
        hasOcrAttrsInMd:
          editorVal.includes('data-ocr-status=') &&
          editorVal.includes('data-reason=') &&
          editorVal.includes('data-page=') &&
          editorVal.includes('data-bbox='),
        folderOpen: Boolean(folderPane && !folderPane.classList.contains('hidden')),
        folderTitle,
        svgDecoded: imgs.length >= 1 && imgs.some(img => img.complete && img.naturalWidth > 0),
        allAttrsPreserved: imgs.length >= 1 && imgs.every(img =>
          Boolean(img.getAttribute('data-ocr-status')) &&
          Boolean(img.getAttribute('data-reason')) &&
          Boolean(img.getAttribute('data-page')) &&
          Boolean(img.getAttribute('data-bbox'))
        )
      };
    });

    await webPage.click('#btn-save-menu');
    const [jxlDownload] = await Promise.all([
      webPage.waitForEvent('download', { timeout: 15000 }),
      webPage.click('#btn-save-pdf2md-zip')
    ]);
    const jxlZipEntries = listZipEntryPaths(fs.readFileSync(await jxlDownload.path()));

    record(
      'TC-PDF2MD-020',
      openMenuState.openPdfVisible &&
        openMenuState.formatHiddenFromMenu &&
        modalFormatState.formatRowVisible &&
        modalFormatState.defaultFormat === 'jxl' &&
        tc020State.hasH1 &&
        tc020State.hasBody &&
        tc020State.hasH2 &&
        tc020State.hasJxlRef &&
        tc020State.hasSvgRef &&
        tc020State.hasOcrAttrsInMd &&
        tc020State.folderOpen &&
        tc020State.folderTitle.includes('demo-spec') &&
        tc020State.svgDecoded &&
        tc020State.allAttrsPreserved &&
        jxlZipEntries.some(p => p.startsWith('assets/') && p.endsWith('.jxl')) &&
        jxlZipEntries.some(p => p.startsWith('assets/') && p.endsWith('.svg')) &&
        server.notFound.length === 0 &&
        webPage.consoleErrors.length === 0,
      JSON.stringify({
        openMenuState,
        modalFormatState,
        tc020State,
        jxlZipEntries,
        notFound: server.notFound,
        consoleErrors: webPage.consoleErrors
      })
    );

    // TC-PDF2MD-021: Web 版 .pdf ドラッグ&ドロップ変換・モーダル内 .webp 形式選択（ネイティブ画像描画）・変換結果 ZIP 一式ダウンロード保存
    const pdfBytesArray = Array.from(samplePdfBuffer);
    await webPage.evaluate(bytes => {
      const dt = new DataTransfer();
      const file = new File([new Uint8Array(bytes)], 'dropped-ocr.pdf', { type: 'application/pdf' });
      dt.items.add(file);
      const dropEvent = new DragEvent('drop', {
        bubbles: true,
        cancelable: true,
        dataTransfer: dt
      });
      window.dispatchEvent(dropEvent);
    }, pdfBytesArray);

    await webPage.waitForSelector('#pdf2md-range-modal:not(.hidden)', { timeout: 10000 });
    await webPage.click('#pdf2md-format-row [data-pdf2md-format="webp"]');
    await webPage.press('#pdf2md-range-input', 'Enter');

    await webPage.waitForFunction(() => {
      const editor = document.getElementById('markdown-editor');
      const modal = document.getElementById('pdf2md-modal');
      return (
        editor &&
        editor.value.includes('.webp"') &&
        modal &&
        modal.classList.contains('hidden')
      );
    }, null, { timeout: 45000 });
    await waitRendered(webPage);

    // .webp + .svg 全画像の非同期 blob: URL 解決・ネイティブ描画完了を待つ
    await webPage.waitForFunction(() => {
      const imgs = Array.from(document.querySelectorAll('#standard-doc-container img'));
      return imgs.length >= 2 && imgs.every(img => img.complete && img.naturalWidth > 0);
    }, null, { timeout: 15000 });

    await webPage.click('#btn-save-menu');
    const saveZipVisible = await webPage.evaluate(() => {
      const btn = document.getElementById('btn-save-pdf2md-zip');
      return Boolean(btn && !btn.classList.contains('hidden'));
    });

    const [download] = await Promise.all([
      webPage.waitForEvent('download', { timeout: 15000 }),
      webPage.click('#btn-save-pdf2md-zip')
    ]);
    const suggestedName = download.suggestedFilename();
    const downloadPath = await download.path();
    const zipBuffer = fs.readFileSync(downloadPath);
    const zipEntries = listZipEntryPaths(zipBuffer);

    const tc021State = await webPage.evaluate(() => {
      const editorVal = document.getElementById('markdown-editor').value;
      const imgs = Array.from(document.querySelectorAll('#standard-doc-container img'));
      const missingCount = document.querySelectorAll('#standard-doc-container .img-missing').length;
      return {
        editorVal,
        missingCount,
        allImagesDecoded: imgs.length >= 2 && imgs.every(img => img.complete && img.naturalWidth > 0),
        allAttrsPreserved: imgs.length >= 2 && imgs.every(img =>
          Boolean(img.getAttribute('data-ocr-status')) &&
          Boolean(img.getAttribute('data-reason')) &&
          Boolean(img.getAttribute('data-page')) &&
          Boolean(img.getAttribute('data-bbox'))
        )
      };
    });

    record(
      'TC-PDF2MD-021',
      saveZipVisible &&
        suggestedName === 'dropped-ocr-markdown.zip' &&
        tc021State.editorVal.includes('.webp"') &&
        /data-ocr-status="(?:pending|optional)"/.test(tc021State.editorVal) &&
        tc021State.missingCount === 0 &&
        tc021State.allImagesDecoded &&
        tc021State.allAttrsPreserved &&
        zipEntries.includes('dropped-ocr.md') &&
        zipEntries.includes('metadata.json') &&
        zipEntries.some(p => p.startsWith('assets/') && p.endsWith('.webp')) &&
        zipEntries.some(p => p.startsWith('assets/') && p.endsWith('.svg')) &&
        server.notFound.length === 0 &&
        webPage.consoleErrors.length === 0,
      JSON.stringify({
        saveZipVisible,
        suggestedName,
        zipEntries,
        missingCount: tc021State.missingCount,
        allImagesDecoded: tc021State.allImagesDecoded,
        notFound: server.notFound,
        consoleErrors: webPage.consoleErrors
      })
    );

    // TC-PDF2MD-023: ページ範囲指定モーダル（インライン検証・"2" 指定で 2 ページ目のみ変換・元ページ番号維持）
    await webPage.evaluate(bytes => {
      const dt = new DataTransfer();
      const file = new File([new Uint8Array(bytes)], 'page2-only.pdf', { type: 'application/pdf' });
      dt.items.add(file);
      window.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    }, pdfBytesArray);

    await webPage.waitForSelector('#pdf2md-range-modal:not(.hidden)', { timeout: 10000 });
    await webPage.fill('#pdf2md-range-input', '5-3');
    await webPage.click('#pdf2md-range-start-btn');
    await webPage.waitForSelector('#pdf2md-range-error:not(.hidden)', { timeout: 10000 });
    const inlineErrorState = await webPage.evaluate(() => ({
      modalStillOpen: !document.getElementById('pdf2md-range-modal')?.classList.contains('hidden'),
      errorText: document.getElementById('pdf2md-range-error')?.textContent?.trim() || ''
    }));

    await webPage.fill('#pdf2md-range-input', '2');
    await webPage.press('#pdf2md-range-input', 'Enter');

    await webPage.waitForFunction(() => {
      const editor = document.getElementById('markdown-editor');
      const modal = document.getElementById('pdf2md-modal');
      return (
        editor &&
        editor.value.includes('## Section 2 Architecture Diagram') &&
        !editor.value.includes('# Chapter 1 Overview') &&
        modal &&
        modal.classList.contains('hidden')
      );
    }, null, { timeout: 45000 });

    const tc023State = await webPage.evaluate(() => {
      const editorVal = document.getElementById('markdown-editor').value;
      return {
        hasPage1: editorVal.includes('# Chapter 1 Overview'),
        hasPage2: editorVal.includes('## Section 2 Architecture Diagram'),
        hasDataPage2: editorVal.includes('data-page="2"'),
        hasAssetP002: editorVal.includes('./assets/p002_')
      };
    });

    record(
      'TC-PDF2MD-023',
      inlineErrorState.modalStillOpen &&
        inlineErrorState.errorText.length > 0 &&
        !tc023State.hasPage1 &&
        tc023State.hasPage2 &&
        tc023State.hasDataPage2 &&
        tc023State.hasAssetP002 &&
        server.notFound.length === 0 &&
        webPage.consoleErrors.length === 0,
      JSON.stringify({ inlineErrorState, tc023State, notFound: server.notFound, consoleErrors: webPage.consoleErrors })
    );
  } finally {
    await webPage.close();
    await server.close();
  }

  // TC-PDF2MD-022: スタンドアロン版（dist/、file://）での PDF 変換 UI 非表示と安全拒否
  const standalonePage = await openApp(browser);
  try {
    await waitRendered(standalonePage);
    const pdfBytesArray = Array.from(samplePdfBuffer);
    const standaloneCheck = await standalonePage.evaluate(async bytes => {
      const openPdfHidden = document.getElementById('menu-open-pdf')?.classList.contains('hidden') ?? true;
      const formatRowHidden = document.getElementById('pdf2md-format-row')?.classList.contains('hidden') ?? true;
      const rangeModalHidden = document.getElementById('pdf2md-range-modal')?.classList.contains('hidden') ?? true;
      const saveZipHidden = document.getElementById('btn-save-pdf2md-zip')?.classList.contains('hidden') ?? true;
      const globalUndef = typeof window.LucivoPdf2Md === 'undefined';

      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(bytes)], 'standalone.pdf', { type: 'application/pdf' }));
      window.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      await new Promise(r => setTimeout(r, 250));

      const toastEl = document.getElementById('toast');
      const toastText = document.getElementById('toast-message')?.textContent?.trim() || '';
      const toastShown = Boolean(toastEl && !toastEl.classList.contains('opacity-0') && toastText.length > 0);
      const editorEmpty = document.getElementById('markdown-editor')?.value === '';
      return {
        openPdfHidden,
        formatRowHidden,
        rangeModalHidden,
        saveZipHidden,
        globalUndef,
        toastShown,
        toastText,
        editorEmpty
      };
    }, pdfBytesArray);

    record(
      'TC-PDF2MD-022',
      standaloneCheck.openPdfHidden &&
        standaloneCheck.formatRowHidden &&
        standaloneCheck.rangeModalHidden &&
        standaloneCheck.saveZipHidden &&
        standaloneCheck.globalUndef &&
        standaloneCheck.toastShown &&
        standaloneCheck.editorEmpty &&
        standalonePage.consoleErrors.length === 0,
      JSON.stringify({
        standaloneCheck,
        consoleErrors: standalonePage.consoleErrors
      })
    );
  } finally {
    await standalonePage.close();
  }
}

module.exports = { testPdf2Md };
