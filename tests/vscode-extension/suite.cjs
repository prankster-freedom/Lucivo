// VS Code 拡張版の実機テスト（VS Code の拡張ホストの中で動く。テスト仕様: doc/4.test_spec/delivery.md TC-DELIVERY-029・030）。
// tests/vscode-extension/run.cjs が、ビルドした拡張（dist-vscode/）とこのファイルを VS Code に渡して起動する
const vscode = require('vscode');
const fs = require('fs');

const EXTENSION_ID = 'prankster-freedom.lucivo';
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

  const outFile = process.env.LUCIVO_VSCODE_RESULT;
  if (outFile) fs.writeFileSync(outFile, JSON.stringify(results, null, 2), 'utf8');
  const failed = results.filter(r => !r.ok);
  if (failed.length) throw new Error(`${failed.length} 件失敗: ${failed.map(r => r.id).join(', ')}`);
}

module.exports = { run };
