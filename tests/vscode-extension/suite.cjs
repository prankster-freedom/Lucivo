// VS Code 拡張版の実機テスト（VS Code の拡張ホストの中で動く。テスト仕様: doc/4.test_spec/delivery.md TC-DELIVERY-029・030、doc/4.test_spec/pdf2md.md TC-PDF2MD-030）。
// tests/vscode-extension/run.cjs が、ビルドした拡張（dist-vscode/）とこのファイルを VS Code に渡して起動する
const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createSamplePdfBuffer } = require('../helpers/sample-pdf.cjs');

const EXTENSION_ID = 'miyabitones.lucivo';
const results = [];

function record(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${detail || ''}`);
}

async function waitFor(fn, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = fn();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return null;
}

async function run() {
  const folder = vscode.workspace.workspaceFolders[0].uri;
  const extension = vscode.extensions.getExtension(EXTENSION_ID);
  const sampleDoc = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(folder, 'sample.md'));
  const editor = await vscode.window.showTextDocument(sampleDoc);

  // TC-DELIVERY-029: コマンドでプレビューを開き、Webview の中の Lucivo が文書を描く（見出し 3 つ）
  await vscode.commands.executeCommand('lucivo.showPreviewToSide');
  const api = extension.isActive ? extension.exports : await extension.activate();
  const preview = api.preview;
  const first = await waitFor(() => preview.lastRendered && preview.lastRendered.fileName === 'sample.md' && preview.lastRendered);
  record('TC-DELIVERY-029', Boolean(first) && first.headingCount === 3 && Boolean(preview.panel) && preview.panel.title === 'Lucivo: sample.md',
    JSON.stringify({ rendered: first, title: preview.panel && preview.panel.title }));

  // TC-DELIVERY-030: エディタの書き換えと、表示する文書の切り替えにプレビューが追従する
  await editor.edit(edit => edit.insert(new vscode.Position(sampleDoc.lineCount, 0), '\n## 追加した見出し\n'));
  const edited = await waitFor(() => preview.lastRendered && preview.lastRendered.headingCount === 4 && preview.lastRendered);
  const otherDoc = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(folder, 'other.md'));
  await vscode.window.showTextDocument(otherDoc, vscode.ViewColumn.One);
  const switched = await waitFor(() => preview.lastRendered && preview.lastRendered.fileName === 'other.md' && preview.lastRendered);
  record('TC-DELIVERY-030', Boolean(edited) && Boolean(switched) && switched.headingCount === 1,
    JSON.stringify({ edited, switched }));

  // 書き換えた見本を保存しないで閉じる
  await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');

  // TC-PDF2MD-030: lucivo.convertPdfToMarkdown によるローカル出力とエディタ・プレビュー自動起動
  const pdfTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lucivo-vscode-pdf2md-'));
  try {
    const pdfPath = path.join(pdfTmpDir, 'vscode-demo.pdf');
    fs.writeFileSync(pdfPath, createSamplePdfBuffer());
    await vscode.commands.executeCommand('lucivo.convertPdfToMarkdown', vscode.Uri.file(pdfPath), { skipPagePrompt: true });

    const outDir = path.join(pdfTmpDir, 'vscode-demo_md');
    const mdFile = path.join(outDir, 'vscode-demo.md');
    const metaFile = path.join(outDir, 'metadata.json');
    const assetsDir = path.join(outDir, 'assets');

    const mdExists = fs.existsSync(mdFile);
    const metaExists = fs.existsSync(metaFile);
    const assetFiles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];
    const mdText = mdExists ? fs.readFileSync(mdFile, 'utf8') : '';
    const pdfRendered = await waitFor(
      () => preview.lastRendered && preview.lastRendered.fileName === 'vscode-demo.md' && preview.lastRendered
    );

    record(
      'TC-PDF2MD-030',
      mdExists &&
        metaExists &&
        assetFiles.some(n => n.endsWith('.jxl')) &&
        assetFiles.some(n => n.endsWith('.svg')) &&
        mdText.includes('# Chapter 1 Overview') &&
        mdText.includes('## Section 2 Architecture Diagram') &&
        Boolean(pdfRendered) &&
        pdfRendered.headingCount >= 2,
      JSON.stringify({
        mdExists,
        metaExists,
        assetFiles,
        rendered: pdfRendered
      })
    );
  } finally {
    fs.rmSync(pdfTmpDir, { recursive: true, force: true });
  }

  const outFile = process.env.LUCIVO_VSCODE_RESULT;
  if (outFile) fs.writeFileSync(outFile, JSON.stringify(results, null, 2), 'utf8');
  const failed = results.filter(r => !r.ok);
  if (failed.length) throw new Error(`${failed.length} 件失敗: ${failed.map(r => r.id).join(', ')}`);
}

module.exports = { run };
