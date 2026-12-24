// VS Code 拡張版 PDF to Markdown 変換用 Webview ホスト（DD-PDF2MD-086）
// 一時的な変換専用 Webview（Chromium Canvas 2D）で pdfjs-dist の page.render() と WASM エンコードを
// 実行し、メインの Markdown プレビュー Webview の厳格な CSP を一切緩めずに高品質な切り出し画像を生成する。
'use strict';

const fs = require('fs');
const path = require('path');
const {
  writeSingleVirtualFile,
  writeVirtualFilesToDirectory,
  sanitizeDirBaseName,
  chooseUniqueOutputDir
} = require('./pdf2md-host.cjs');

const RUNNER_VIEW_TYPE = 'lucivo.pdf2mdRunner';

const escapeAttr = value => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function buildPdf2MdRunnerCsp(cspSource) {
  return [
    "default-src 'none'",
    `script-src ${cspSource} 'wasm-unsafe-eval'`,
    `worker-src ${cspSource} blob:`,
    `connect-src ${cspSource}`,
    `img-src ${cspSource} data: blob:`,
    "style-src 'unsafe-inline'"
  ].join('; ');
}

function buildPdf2MdRunnerHtml({ scriptUri, cspSource, title = 'Lucivo: PDF Conversion' }) {
  return [
    '<!DOCTYPE html>',
    '<html lang="ja">',
    '<head>',
    '  <meta charset="UTF-8" />',
    `  <meta http-equiv="Content-Security-Policy" content="${escapeAttr(buildPdf2MdRunnerCsp(cspSource))}" />`,
    `  <title>${escapeAttr(title)}</title>`,
    '  <style>',
    '    body { margin: 0; padding: 24px; font-family: var(--vscode-font-family, sans-serif); font-size: 13px; color: var(--vscode-foreground, #ccc); background: var(--vscode-editor-background, #1e1e1e); }',
    '  </style>',
    '</head>',
    '<body>',
    `  <div id="status">${escapeAttr(title)}</div>`,
    `  <script src="${escapeAttr(scriptUri)}"></script>`,
    '</body>',
    '</html>'
  ].join('\n');
}

/**
 * 一時的な変換専用 Webview 上で PDF を変換し、ローカルフォルダへ書き出す。
 */
async function convertPdfViaWebview(vscode, context, pdfFilePath, options = {}) {
  const sourceName = path.basename(pdfFilePath);
  const baseName = sanitizeDirBaseName(pdfFilePath);
  const pdfDirPath = path.dirname(pdfFilePath);
  const outputDir = options.outputDir || chooseUniqueOutputDir(pdfDirPath, baseName);
  const defaultImageFormat = options.defaultImageFormat === 'webp' ? 'webp' : 'jxl';

  // 変換開始時点で出力ディレクトリを作成し、各ページのアセットを逐次書き出せるようにする
  await fs.promises.mkdir(outputDir, { recursive: true });

  const assetDirUri = vscode.Uri.joinPath(context.extensionUri, 'out', 'pdf2md');
  const pdfDirUri = vscode.Uri.file(pdfDirPath);
  const pdfUri = vscode.Uri.file(pdfFilePath);

  const panel = vscode.window.createWebviewPanel(
    RUNNER_VIEW_TYPE,
    `Lucivo: Converting ${sourceName}`,
    { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
    {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [assetDirUri, pdfDirUri]
    }
  );

  let cancelSub = null;
  try {
    const assetBaseUrl = panel.webview.asWebviewUri(assetDirUri).toString().replace(/\/?$/, '/');
    const scriptUri = panel.webview.asWebviewUri(
      vscode.Uri.joinPath(assetDirUri, 'pdf2md-webview.js')
    ).toString();
    const pdfUrl = panel.webview.asWebviewUri(pdfUri).toString();

    const result = await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        fn(value);
      };

      if (options.cancellationToken && typeof options.cancellationToken.onCancellationRequested === 'function') {
        cancelSub = options.cancellationToken.onCancellationRequested(() => {
          try {
            void panel.webview.postMessage({ type: 'cancel' });
          } catch (_) {
            // 破棄済みは無視
          }
          const abortErr = new Error('Cancelled');
          abortErr.name = 'AbortError';
          finish(reject, abortErr);
        });
      }

      panel.onDidDispose(() => {
        const abortErr = new Error('Cancelled');
        abortErr.name = 'AbortError';
        finish(reject, abortErr);
      });

      panel.webview.onDidReceiveMessage(msg => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ready') {
          void panel.webview.postMessage({
            type: 'convert',
            pdfUrl,
            sourceName,
            defaultImageFormat,
            wasmBaseUrl: assetBaseUrl,
            cMapUrl: `${assetBaseUrl}cmaps/`,
            standardFontDataUrl: `${assetBaseUrl}standard_fonts/`,
            pages: Array.isArray(options.pages) ? options.pages : undefined,
            pageRange: options.pageRange && typeof options.pageRange === 'object' ? options.pageRange : undefined
          });
          return;
        }
        if (msg.type === 'asset' && msg.file && typeof msg.assetId === 'number') {
          void writeSingleVirtualFile(outputDir, msg.file)
            .then(() => {
              if (settled) return;
              try {
                void panel.webview.postMessage({ type: 'assetAck', assetId: msg.assetId });
              } catch (_) {
                // 破棄済みは無視
              }
            })
            .catch(err => {
              if (settled) return;
              const message = String(err && err.message ? err.message : err);
              try {
                void panel.webview.postMessage({ type: 'assetAck', assetId: msg.assetId, error: message });
              } catch (_) {
                // 破棄済みは無視
              }
            });
          return;
        }
        if (msg.type === 'progress' && typeof options.onProgress === 'function') {
          options.onProgress(msg.progress);
          return;
        }
        if (msg.type === 'result') {
          finish(resolve, msg.result);
          return;
        }
        if (msg.type === 'error') {
          const err = new Error(msg.message || 'PDF conversion failed');
          err.name = msg.name || 'Error';
          finish(reject, err);
        }
      });

      panel.webview.html = buildPdf2MdRunnerHtml({
        scriptUri,
        cspSource: panel.webview.cspSource,
        title: `Lucivo: Converting ${sourceName}…`
      });
    });

    return await writeVirtualFilesToDirectory(outputDir, result);
  } finally {
    if (cancelSub && typeof cancelSub.dispose === 'function') {
      cancelSub.dispose();
    }
    try {
      panel.dispose();
    } catch (_) {
      // 既に破棄済みなら無視
    }
  }
}

module.exports = {
  buildPdf2MdRunnerCsp,
  buildPdf2MdRunnerHtml,
  convertPdfViaWebview
};
